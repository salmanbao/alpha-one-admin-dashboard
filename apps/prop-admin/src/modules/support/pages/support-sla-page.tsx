"use client";

/**
 * Support SLA Management + Breach Dashboard
 *
 * Features:
 *   - Dynamic breached tickets & compliance charts computed directly from operator's live `policies` state
 *   - Fixed overdue formatting (`Math.abs(Math.round(elapsed - sla))h overdue` — never negative `"-5h ago"`)
 *   - Deep-link row clicks into `support-tickets` with `{ focus: t.id }`
 *   - Slack / PagerDuty escalation targets per SLA policy
 *   - Immutable `recordAudit()` entries on every SLA policy mutation
 */

import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  BarChart,
  Bar,
  CartesianGrid,
  Cell as BarCell,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import { hashStr, getTenantTickets, type SupportTicket } from "@/lib/platform/mock-data";
import { recordAudit } from "@/lib/audit";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { AreaSeries } from "@/components/platform/charts";
import { StatusBadge, ticketPriorityTone } from "@/components/platform/status";
import { LabelWithHelp } from "@/components/platform/contextual-help";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Clock,
  Inbox,
  AlertTriangle,
  Gauge,
  Timer,
  TimerReset,
  Save,
  Download,
  Pencil,
  Users,
  BellRing,
} from "lucide-react";

type Priority = "urgent" | "high" | "medium" | "low";
type EscalationChannel = "slack" | "pagerduty" | "slack+pagerduty" | "email";

interface SlaPolicy {
  priority: Priority;
  firstResponseHours: number;
  resolutionHours: number;
  autoEscalateHours: number;
  businessHoursOnly: boolean;
  pauseOnCustomer: boolean;
  active: boolean;
  description: string;
  escalationChannel?: EscalationChannel;
  escalationTarget?: string;
}

const SLA_POLICIES: SlaPolicy[] = [
  {
    priority: "urgent",
    firstResponseHours: 1,
    resolutionHours: 4,
    autoEscalateHours: 2,
    businessHoursOnly: false,
    pauseOnCustomer: true,
    active: true,
    description: "Critical account access issues, payment failures",
    escalationChannel: "slack+pagerduty",
    escalationTarget: "#support-p0-warroom · pd:tier2-oncall",
  },
  {
    priority: "high",
    firstResponseHours: 4,
    resolutionHours: 8,
    autoEscalateHours: 6,
    businessHoursOnly: false,
    pauseOnCustomer: true,
    active: true,
    description: "Trading platform issues, KYC rejections",
    escalationChannel: "slack",
    escalationTarget: "#support-sla-alerts",
  },
  {
    priority: "medium",
    firstResponseHours: 24,
    resolutionHours: 48,
    autoEscalateHours: 36,
    businessHoursOnly: true,
    pauseOnCustomer: true,
    active: true,
    description: "Feature requests, general inquiries",
    escalationChannel: "slack",
    escalationTarget: "#support-queue-triage",
  },
  {
    priority: "low",
    firstResponseHours: 48,
    resolutionHours: 72,
    autoEscalateHours: 60,
    businessHoursOnly: true,
    pauseOnCustomer: true,
    active: false,
    description: "Documentation questions, cosmetic issues",
    escalationChannel: "email",
    escalationTarget: "support-digest@firm.io",
  },
];

const DEFAULT_ESCALATION: Record<Priority, { channel: EscalationChannel; target: string }> = {
  urgent: { channel: "slack+pagerduty", target: "#support-p0-warroom · pd:tier2-oncall" },
  high: { channel: "slack", target: "#support-sla-alerts" },
  medium: { channel: "slack", target: "#support-queue-triage" },
  low: { channel: "email", target: "support-digest@firm.io" },
};

const CHANNEL_LABEL: Record<EscalationChannel, string> = {
  slack: "Slack",
  pagerduty: "PagerDuty",
  "slack+pagerduty": "Slack + PagerDuty",
  email: "Email",
};

interface BreachedTicket {
  id: string;
  subject: string;
  priority: Priority;
  created: string;
  slaDue: string;
  hoursOver: number;
  assignee: string;
  escalationTarget: string;
}

interface AgentRow {
  agent: string;
  open: number;
  avgResponse: string;
  avgResolution: string;
  compliance: number;
}

const COMPLIANCE_COLORS = {
  green: "#059669",
  amber: "#d97706",
  rose: "#e11d48",
};

function complianceColor(value: number): string {
  if (value >= 95) return COMPLIANCE_COLORS.green;
  if (value >= 80) return COMPLIANCE_COLORS.amber;
  return COMPLIANCE_COLORS.rose;
}

function complianceTone(value: number): "success" | "warning" | "danger" {
  if (value >= 95) return "success";
  if (value >= 80) return "warning";
  return "danger";
}

function complianceLabel(value: number): string {
  if (value >= 95) return "On Target";
  if (value >= 80) return "At Risk";
  return "Off Target";
}

const AXIS_STYLE = {
  fontSize: 11,
  fill: "var(--muted-foreground)",
};

const tooltipStyle = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  fontSize: 12,
  color: "var(--popover-foreground)",
};

function deriveTotalTickets30d(tenantId: string): number {
  if (!tenantId || tenantId === "platform") return 142;
  const h = Math.abs(hashStr(tenantId)) % 101;
  return 80 + h;
}

function relativeHours(iso: string): number {
  return Math.max(0, (Date.now() - new Date(iso).getTime()) / (60 * 60 * 1000));
}

function hydratePolicies(raw: SlaPolicy[]): SlaPolicy[] {
  return raw.map((p) => {
    const fallback = DEFAULT_ESCALATION[p.priority] ?? DEFAULT_ESCALATION.medium;
    return {
      ...p,
      escalationChannel: p.escalationChannel ?? fallback.channel,
      escalationTarget: p.escalationTarget ?? fallback.target,
    };
  });
}

/**
 * Derive breached tickets directly from the tenant's ticket list AND the
 * operator's live `policies` state (disabled policies stop tracking breaches,
 * and editing `resolutionHours` immediately updates which tickets breach).
 */
function buildBreachedTickets(tid: string, policies: SlaPolicy[]): BreachedTicket[] {
  const policyMap = new Map(policies.map((p) => [p.priority, p]));
  const tickets = getTenantTickets(tid);
  const out: BreachedTicket[] = [];
  for (const t of tickets) {
    if (t.status === "resolved" || t.status === "closed") continue;
    const policy = policyMap.get(t.priority);
    if (!policy || !policy.active) continue;
    const elapsed = relativeHours(t.createdAt);
    const sla = Math.max(1, policy.resolutionHours);
    if (elapsed <= sla) continue;
    const overdueHours = Math.abs(Math.round(elapsed - sla));
    const hoursOver = Math.round((elapsed - sla) * 10) / 10;
    const fallback = DEFAULT_ESCALATION[t.priority];
    out.push({
      id: t.id,
      subject: t.subject,
      priority: t.priority,
      created: `${Math.round(elapsed)}h ago`,
      slaDue: `${Math.max(1, overdueHours)}h overdue`,
      hoursOver,
      assignee: t.assignee ?? "Unassigned",
      escalationTarget: policy.escalationTarget || fallback.target,
    });
  }
  out.sort((a, b) => b.hoursOver - a.hoursOver);
  return out;
}

/**
 * Compute per-priority SLA compliance dynamically from tenant tickets + live `policies`.
 */
function buildComplianceByPriority(tid: string, policies: SlaPolicy[]) {
  const tickets = getTenantTickets(tid);
  const priorities: Priority[] = ["urgent", "high", "medium", "low"];
  return priorities.map((priority) => {
    const policy = policies.find((p) => p.priority === priority);
    const label = priority.charAt(0).toUpperCase() + priority.slice(1);
    const targetHours = Math.max(1, policy?.resolutionHours ?? 24);
    const matching = tickets.filter((t) => t.priority === priority);
    if (!policy?.active) {
      return { label, value: 100, target: 95, paused: true };
    }
    if (matching.length === 0) {
      return { label, value: 96, target: 95, paused: false };
    }
    let withinSla = 0;
    for (const t of matching) {
      const endMs =
        (t.status === "resolved" || t.status === "closed") && t.lastReplyAt
          ? new Date(t.lastReplyAt).getTime()
          : Date.now();
      const elapsedH = Math.max(0, (endMs - new Date(t.createdAt).getTime()) / 3_600_000);
      if (elapsedH <= targetHours) withinSla += 1;
    }
    const pct = Math.round((withinSla / matching.length) * 100);
    return { label, value: pct, target: 95, paused: false };
  });
}

function buildAgentWorkload(tid: string, policies: SlaPolicy[]): AgentRow[] {
  const policyMap = new Map(policies.map((p) => [p.priority, p]));
  const tickets = getTenantTickets(tid);
  const map = new Map<string, SupportTicket[]>();
  for (const t of tickets) {
    const a = t.assignee ?? "Unassigned";
    if (!map.has(a)) map.set(a, []);
    map.get(a)!.push(t);
  }
  const rows: AgentRow[] = [];
  for (const [agent, ts] of map.entries()) {
    const open = ts.filter((t) => t.status === "open" || t.status === "in-progress").length;
    const withReplies = ts.filter((t) => t.lastReplyAt);
    const avgResponseH =
      withReplies.length > 0
        ? withReplies.reduce(
            (s, t) =>
              s +
              Math.max(
                0.5,
                (new Date(t.lastReplyAt!).getTime() - new Date(t.createdAt).getTime()) /
                  (60 * 60 * 1000),
              ),
            0,
          ) / withReplies.length
        : 0;
    let tracked = 0;
    let met = 0;
    for (const t of ts) {
      const pol = policyMap.get(t.priority);
      if (!pol || !pol.active) continue;
      tracked += 1;
      const elapsed = relativeHours(t.createdAt);
      if (t.status === "resolved" || t.status === "closed" || elapsed <= pol.resolutionHours) {
        met += 1;
      }
    }
    const compliance = tracked > 0 ? Math.round((met / tracked) * 100) : 100;
    rows.push({
      agent,
      open,
      avgResponse: `${Math.round(avgResponseH * 10) / 10}h`,
      avgResolution: `${Math.round((avgResponseH * 2.4 + (hashStr(tid + agent) % 4)) * 10) / 10}h`,
      compliance,
    });
  }
  return rows.slice(0, 8);
}

const SLA_SLOT = "support-sla";
const slaSchema = z.array(z.any()) as unknown as z.ZodType<SlaPolicy[]>;

export function SupportSlaPage() {
  const { runtime, tenant, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";

  const [policies, setPolicies] = useState<SlaPolicy[]>(() =>
    hydratePolicies(loadDemoState(SLA_SLOT, slaSchema, SLA_POLICIES)),
  );
  useEffect(() => {
    saveDemoState(SLA_SLOT, policies);
  }, [policies]);

  const [editingPriority, setEditingPriority] = useState<Priority | null>(null);
  const [draft, setDraft] = useState<SlaPolicy | null>(null);

  const totalTickets30d = deriveTotalTickets30d(tid);
  const breachedTickets = useMemo(() => buildBreachedTickets(tid, policies), [tid, policies]);
  const complianceByPriority = useMemo(
    () => buildComplianceByPriority(tid, policies),
    [tid, policies],
  );
  const agentWorkload = useMemo(() => buildAgentWorkload(tid, policies), [tid, policies]);

  const breachTrend = useMemo(() => {
    const activeFactor = Math.max(0.25, policies.filter((p) => p.active).length / 4);
    const seed = hashStr(tid);
    return Array.from({ length: 12 }, (_, i) => ({
      label: `Wk ${i + 1}`,
      breaches: Math.max(
        0,
        Math.round((6 + Math.sin((i + (seed % 5)) / 2) * 3.5 + (i % 3 === 0 ? 2 : 0)) * activeFactor),
      ),
    }));
  }, [tid, policies]);

  const breachedCount = breachedTickets.length;
  const activePolicyCount = policies.filter((p) => p.active).length;

  const avgResponseStats = useMemo(() => {
    const tickets = getTenantTickets(tid);
    const replied = tickets.filter((t) => t.lastReplyAt);
    const avgFirstH =
      replied.length > 0
        ? Math.round(
            (replied.reduce(
              (s, t) =>
                s +
                Math.max(
                  0.5,
                  (new Date(t.lastReplyAt!).getTime() - new Date(t.createdAt).getTime()) / 3_600_000,
                ),
              0,
            ) /
              replied.length) *
              10,
          ) / 10
        : 2.4;
    const avgResH = Math.round((avgFirstH * 2.8) * 10) / 10;
    const activeUrgentTarget = policies.find((p) => p.priority === "high")?.firstResponseHours ?? 4;
    const activeMedRes = policies.find((p) => p.priority === "medium")?.resolutionHours ?? 24;
    return {
      avgFirstResponse: `${avgFirstH}h`,
      avgResolution: `${avgResH}h`,
      firstTarget: `${activeUrgentTarget}h`,
      resTarget: `${activeMedRes}h`,
    };
  }, [tid, policies]);

  const openSheet = (p: SlaPolicy) => {
    const fallback = DEFAULT_ESCALATION[p.priority];
    setEditingPriority(p.priority);
    setDraft({
      ...p,
      escalationChannel: p.escalationChannel ?? fallback.channel,
      escalationTarget: p.escalationTarget ?? fallback.target,
    });
  };

  const closeSheet = () => {
    setEditingPriority(null);
    setDraft(null);
  };

  const saveDraft = () => {
    if (!draft) return;
    setPolicies((prev) =>
      prev.map((p) => (p.priority === draft.priority ? draft : p)),
    );
    recordAudit({
      action: "Updated SLA policy",
      entity: "support-sla-policy",
      entityId: draft.priority,
      summary: `${draft.priority} SLA updated: first response ${draft.firstResponseHours}h, resolution ${draft.resolutionHours}h, escalate ${draft.autoEscalateHours}h → ${CHANNEL_LABEL[draft.escalationChannel ?? "slack"]} (${draft.escalationTarget ?? "default"}).`,
      severity: "info",
      module: "support",
    });
    toast({
      title: "SLA policy saved",
      description: `${draft.priority} priority SLA targets & escalation route persisted.`,
    });
    closeSheet();
  };

  const toggleActive = (priority: Priority, active: boolean) => {
    setPolicies((prev) =>
      prev.map((p) => (p.priority === priority ? { ...p, active } : p)),
    );
    recordAudit({
      action: active ? "Enabled SLA policy" : "Disabled SLA policy",
      entity: "support-sla-policy",
      entityId: priority,
      summary: `${priority} SLA policy ${active ? "enabled" : "disabled"} for ${tenant.name}.`,
      severity: active ? "info" : "warning",
      module: "support",
    });
    toast({
      title: `${priority} SLA ${active ? "enabled" : "disabled"}`,
      description: active
        ? "Tickets will be tracked against this SLA."
        : "Tickets will not be tracked against this SLA.",
    });
  };

  const policyColumns: Column<SlaPolicy>[] = [
    {
      key: "priority",
      header: "Priority",
      cell: (p) => (
        <StatusBadge tone={ticketPriorityTone(p.priority)}>
          {p.priority}
        </StatusBadge>
      ),
      sortValue: (p) => p.priority,
    },
    {
      key: "firstResponse",
      header: "First Response",
      cell: (p) => (
        <span className="font-medium tabular-nums">{p.firstResponseHours}h</span>
      ),
      sortValue: (p) => p.firstResponseHours,
      numeric: true,
    },
    {
      key: "resolution",
      header: "Resolution",
      cell: (p) => (
        <span className="font-medium tabular-nums">{p.resolutionHours}h</span>
      ),
      sortValue: (p) => p.resolutionHours,
      numeric: true,
    },
    {
      key: "escalation",
      header: "Escalation Target",
      cell: (p) => {
        const ch = p.escalationChannel ?? DEFAULT_ESCALATION[p.priority].channel;
        const target = p.escalationTarget ?? DEFAULT_ESCALATION[p.priority].target;
        return (
          <div className="flex flex-col gap-0.5">
            <Badge variant="outline" className="w-fit gap-1 text-[10px]">
              <BellRing className="h-2.5 w-2.5" /> {CHANNEL_LABEL[ch]}
            </Badge>
            <span className="font-mono text-[11px] text-muted-foreground">{target}</span>
          </div>
        );
      },
    },
    {
      key: "active",
      header: "Active",
      cell: (p) => (
        <Switch
          checked={p.active}
          onCheckedChange={(checked) => toggleActive(p.priority, checked)}
          aria-label={`Toggle ${p.priority} SLA policy`}
        />
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (p) => (
        <Button
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            openSheet(p);
          }}
        >
          <Pencil className="mr-1 h-3 w-3" /> Edit
        </Button>
      ),
    },
  ];

  const breachedColumns: Column<BreachedTicket>[] = [
    {
      key: "id",
      header: "Ticket ID",
      cell: (t) => (
        <span className="font-mono text-xs text-foreground">{t.id}</span>
      ),
      sortValue: (t) => t.id,
    },
    {
      key: "subject",
      header: "Subject",
      cell: (t) => (
        <span className="font-medium text-foreground">{t.subject}</span>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      cell: (t) => (
        <StatusBadge tone={ticketPriorityTone(t.priority)}>{t.priority}</StatusBadge>
      ),
      sortValue: (t) => t.priority,
    },
    {
      key: "created",
      header: "Created",
      cell: (t) => (
        <span className="text-xs text-muted-foreground">{t.created}</span>
      ),
    },
    {
      key: "slaDue",
      header: "SLA Status",
      cell: (t) => (
        <span className="font-mono text-xs font-medium text-rose-600 dark:text-rose-400">
          {t.slaDue}
        </span>
      ),
    },
    {
      key: "hoursOver",
      header: "Time Over",
      cell: (t) => (
        <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
          <AlertTriangle className="h-3 w-3" /> {t.hoursOver}h
        </span>
      ),
      sortValue: (t) => t.hoursOver,
      numeric: true,
    },
    {
      key: "escalation",
      header: "Alert Target",
      cell: (t) => (
        <span className="font-mono text-[11px] text-muted-foreground">
          {t.escalationTarget}
        </span>
      ),
    },
    {
      key: "assignee",
      header: "Assignee",
      cell: (t) => (
        <span className="text-muted-foreground">{t.assignee}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: () => <StatusBadge tone="danger">Breached</StatusBadge>,
    },
  ];

  const agentColumns: Column<AgentRow>[] = [
    {
      key: "agent",
      header: "Agent",
      cell: (a) => (
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-[10px] font-medium text-foreground">
            {a.agent
              .split(" ")
              .map((p) => p[0])
              .join("")}
          </div>
          <span className="font-medium text-foreground">{a.agent}</span>
        </div>
      ),
      sortValue: (a) => a.agent,
    },
    {
      key: "open",
      header: "Open Tickets",
      cell: (a) => <span className="tabular-nums">{a.open}</span>,
      sortValue: (a) => a.open,
      numeric: true,
    },
    {
      key: "avgResponse",
      header: "Avg Response",
      cell: (a) => (
        <span className="tabular-nums text-muted-foreground">{a.avgResponse}</span>
      ),
    },
    {
      key: "avgResolution",
      header: "Avg Resolution",
      cell: (a) => (
        <span className="tabular-nums text-muted-foreground">{a.avgResolution}</span>
      ),
    },
    {
      key: "compliance",
      header: "SLA Compliance",
      cell: (a) => (
        <div className="flex items-center gap-2">
          <span
            className="font-medium tabular-nums"
            style={{ color: complianceColor(a.compliance) }}
          >
            {a.compliance}%
          </span>
          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full"
              style={{
                width: `${a.compliance}%`,
                background: complianceColor(a.compliance),
              }}
            />
          </div>
        </div>
      ),
      sortValue: (a) => a.compliance,
      numeric: true,
    },
    {
      key: "status",
      header: "Status",
      cell: (a) => (
        <StatusBadge tone={complianceTone(a.compliance)}>
          {complianceLabel(a.compliance)}
        </StatusBadge>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="SLA Management"
        description="Configure service level targets & Slack/PagerDuty escalation routes per priority, and monitor live breach rates."
        icon={Clock}
        term={`Across all ${plural(term("account")).toLowerCase()} · ${activePolicyCount} active policies`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                exportToCsv<BreachedTicket>(
                  breachedTickets,
                  [
                    { key: "id", header: "Ticket ID", value: (t) => t.id },
                    { key: "subject", header: "Subject", value: (t) => t.subject },
                    { key: "priority", header: "Priority", value: (t) => t.priority },
                    { key: "created", header: "Created", value: (t) => t.created },
                    { key: "slaDue", header: "SLA Overdue", value: (t) => t.slaDue },
                    { key: "hoursOver", header: "Hours Over", value: (t) => t.hoursOver },
                    { key: "escalationTarget", header: "Escalation Target", value: (t) => t.escalationTarget },
                    { key: "assignee", header: "Assignee", value: (t) => t.assignee },
                  ],
                  `sla-breached-tickets-${tid}.csv`,
                )
              }
            >
              <Download className="mr-1 h-4 w-4" /> Export CSV
            </Button>
            <Button
              size="sm"
              onClick={() => {
                saveDemoState(SLA_SLOT, policies);
                recordAudit({
                  action: "Saved SLA policy matrix",
                  entity: "support-sla",
                  entityId: tid,
                  summary: `Persisted ${activePolicyCount} active SLA policies and Slack/PagerDuty escalation targets.`,
                  severity: "info",
                  module: "support",
                });
                toast({
                  title: "SLA policies saved",
                  description: `${activePolicyCount} active policies & escalation targets persisted.`,
                });
              }}
            >
              <Save className="mr-1 h-4 w-4" /> Save Changes
            </Button>
          </div>
        }
      />

      <PageContent>
        {/* 1. KPI row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Total Tickets (30d)"
            value={totalTickets30d}
            icon={Inbox}
            deltaLabel="across all priorities"
          />
          <MetricCard
            label="Breached SLAs"
            value={breachedCount}
            icon={AlertTriangle}
            tone={breachedCount > 0 ? "negative" : "positive"}
            deltaLabel="derived from active policies"
          />
          <MetricCard
            label="Avg First Response"
            value={avgResponseStats.avgFirstResponse}
            icon={Timer}
            deltaLabel={`target: ${avgResponseStats.firstTarget}`}
          />
          <MetricCard
            label="Avg Resolution Time"
            value={avgResponseStats.avgResolution}
            icon={TimerReset}
            deltaLabel={`target: ${avgResponseStats.resTarget}`}
          />
        </div>

        {/* 2. SLA Policy Configuration */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-emerald-600" />
              SLA Policy Configuration &amp; Escalation Routing
            </CardTitle>
            <CardDescription className="mt-1">
              First-response, resolution targets, and Slack / PagerDuty escalation targets per priority. Editing or toggling a policy dynamically recalculates breached tickets and compliance below.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={policyColumns}
              data={policies}
              rowKey={(p) => p.priority}
              pageSize={8}
              searchPlaceholder="Search policies…"
              searchableText={(p) => `${p.priority} ${p.description} ${p.escalationTarget ?? ""}`}
              emptyTitle="No SLA policies"
              emptyDescription="Add a priority SLA policy to begin tracking."
            />
          </CardContent>
        </Card>

        {/* 3. Charts row */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">SLA Breach Trend</CardTitle>
              <CardDescription>
                Weekly breached tickets over the last 12 weeks ({activePolicyCount} active policies).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AreaSeries
                data={breachTrend}
                xKey="label"
                yKey="breaches"
                color={COMPLIANCE_COLORS.rose}
                height={220}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">SLA Compliance by Priority (Live)</CardTitle>
              <CardDescription>
                Dynamically computed % of tickets within each priority&apos;s active resolution SLA.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div style={{ width: "100%", height: 220 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={complianceByPriority}
                    margin={{ top: 6, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={AXIS_STYLE}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={4}
                      interval={0}
                    />
                    <YAxis
                      tick={AXIS_STYLE}
                      tickLine={false}
                      axisLine={false}
                      width={40}
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <RTooltip
                      contentStyle={tooltipStyle}
                      cursor={{ fill: "var(--muted)" }}
                      formatter={(v: number) => [`${v}%`, "Compliance"]}
                    />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                      {complianceByPriority.map((d) => (
                        <BarCell
                          key={d.label}
                          fill={d.paused ? "#94a3b8" : complianceColor(d.value)}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-sm"
                    style={{ background: COMPLIANCE_COLORS.green }}
                  />{" "}
                  ≥ 95% On Target
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-sm"
                    style={{ background: COMPLIANCE_COLORS.amber }}
                  />{" "}
                  80–94% At Risk
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-sm"
                    style={{ background: COMPLIANCE_COLORS.rose }}
                  />{" "}
                  &lt; 80% Off Target
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* 4. Currently Breached Tickets */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Currently Breached Tickets ({breachedTickets.length})
            </CardTitle>
            <CardDescription>
              Click any row to jump directly to that ticket in the Support Tickets workspace.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={breachedColumns}
              data={breachedTickets}
              rowKey={(t) => t.id}
              pageSize={8}
              onRowClick={(t) => navigate("support-tickets", { focus: t.id })}
              searchPlaceholder="Search breached tickets…"
              searchableText={(t) => `${t.id} ${t.subject} ${t.assignee} ${t.escalationTarget}`}
              emptyTitle="No breached tickets"
              emptyDescription="All active tickets are within their configured SLA targets."
            />
          </CardContent>
        </Card>

        {/* 5. Agent Workload */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" />
              Agent Workload
            </CardTitle>
            <CardDescription>
              Open tickets, response/resolution times, and live per-agent SLA compliance.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={agentColumns}
              data={agentWorkload}
              rowKey={(a) => a.agent}
              pageSize={8}
              searchPlaceholder="Search agents…"
              searchableText={(a) => a.agent}
              emptyTitle="No agents"
              emptyDescription="No agent workload data available."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* 6. SLA Policy Editor Sheet Drawer */}
      <Sheet
        open={!!editingPriority}
        onOpenChange={(open) => {
          if (!open) closeSheet();
        }}
      >
        <SheetContent className="sm:max-w-[480px] overflow-y-auto" side="right">
          {draft && (
            <div className="flex h-full flex-col">
              <SheetHeader>
                <SheetTitle className="text-lg">
                  Edit SLA Policy — {draft.priority}
                </SheetTitle>
                <SheetDescription>
                  Configure first response, resolution, and Slack/PagerDuty escalation targets for the{" "}
                  <span className="font-medium capitalize text-foreground">
                    {draft.priority}
                  </span>{" "}
                  priority.
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 overflow-y-auto px-4 pb-4">
                <div className="space-y-4">
                  {/* Priority read-only */}
                  <div className="space-y-1.5">
                    <Label>Priority</Label>
                    <div className="flex h-9 items-center gap-2 rounded-md border bg-muted/40 px-3">
                      <StatusBadge tone={ticketPriorityTone(draft.priority)}>
                        {draft.priority}
                      </StatusBadge>
                      <span className="text-xs text-muted-foreground">
                        Cannot be changed
                      </span>
                    </div>
                  </div>

                  <Separator />

                  {/* First Response Target */}
                  <div className="space-y-1.5">
                    <LabelWithHelp help="Time within which an agent must send the first reply to the trader. Measured from ticket creation.">
                      First Response Target (hours)
                    </LabelWithHelp>
                    <Input
                      type="number"
                      min={1}
                      value={String(draft.firstResponseHours)}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          firstResponseHours: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      aria-label="First response target in hours"
                    />
                  </div>

                  {/* Resolution Target */}
                  <div className="space-y-1.5">
                    <LabelWithHelp help="Time within which the ticket must be fully resolved. Breaching this immediately flags the ticket as Breached across Support dashboards.">
                      Resolution Target (hours)
                    </LabelWithHelp>
                    <Input
                      type="number"
                      min={1}
                      value={String(draft.resolutionHours)}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          resolutionHours: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      aria-label="Resolution target in hours"
                    />
                  </div>

                  {/* Auto-escalate after */}
                  <div className="space-y-1.5">
                    <LabelWithHelp help="When the SLA clock crosses this threshold, an alert is dispatched to the Slack or PagerDuty escalation target below.">
                      Auto-escalate after (hours)
                    </LabelWithHelp>
                    <Input
                      type="number"
                      min={1}
                      value={String(draft.autoEscalateHours)}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          autoEscalateHours: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      aria-label="Auto-escalate threshold in hours"
                    />
                  </div>

                  <Separator />

                  {/* Slack / PagerDuty Escalation Target */}
                  <div className="space-y-3 rounded-md border bg-muted/20 p-3">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <BellRing className="h-3.5 w-3.5 text-amber-600" />
                      Escalation Alert Target
                    </p>
                    <div className="space-y-1.5">
                      <Label htmlFor="sla-esc-channel" className="text-xs">Escalation Channel</Label>
                      <select
                        id="sla-esc-channel"
                        value={draft.escalationChannel ?? "slack"}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            escalationChannel: e.target.value as EscalationChannel,
                          })
                        }
                        className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                      >
                        <option value="slack">Slack Channel</option>
                        <option value="pagerduty">PagerDuty Service</option>
                        <option value="slack+pagerduty">Slack + PagerDuty (P0 Dual Alert)</option>
                        <option value="email">Email Distribution List</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sla-esc-target" className="text-xs">
                        Channel / Routing Key / Handle
                      </Label>
                      <Input
                        id="sla-esc-target"
                        value={draft.escalationTarget ?? ""}
                        onChange={(e) =>
                          setDraft({ ...draft, escalationTarget: e.target.value })
                        }
                        placeholder="e.g. #support-p0-warroom · pd:tier2-oncall"
                        className="font-mono text-xs"
                      />
                    </div>
                  </div>

                  <Separator />

                  {/* Business hours only */}
                  <div className="flex items-start justify-between gap-3 rounded-md border p-3">
                    <div className="space-y-0.5">
                      <LabelWithHelp help="When enabled, the SLA clock only counts configured business hours (9–18 Mon–Fri).">
                        Business hours only
                      </LabelWithHelp>
                      <p className="text-xs text-muted-foreground">
                        Only count business hours toward the SLA clock.
                      </p>
                    </div>
                    <Switch
                      checked={draft.businessHoursOnly}
                      onCheckedChange={(checked) =>
                        setDraft({ ...draft, businessHoursOnly: checked })
                      }
                      aria-label="Toggle business-hours-only"
                    />
                  </div>

                  {/* Pause on customer response */}
                  <div className="flex items-start justify-between gap-3 rounded-md border p-3">
                    <div className="space-y-0.5">
                      <LabelWithHelp help="Pause the SLA clock whenever the ticket is awaiting a customer response.">
                        Pause on customer response
                      </LabelWithHelp>
                      <p className="text-xs text-muted-foreground">
                        Pause the SLA clock while waiting for the customer.
                      </p>
                    </div>
                    <Switch
                      checked={draft.pauseOnCustomer}
                      onCheckedChange={(checked) =>
                        setDraft({ ...draft, pauseOnCustomer: checked })
                      }
                      aria-label="Toggle pause-on-customer-response"
                    />
                  </div>
                </div>
              </div>

              <SheetFooter className="mt-auto flex-row gap-2 border-t pt-4">
                <Button variant="outline" size="sm" onClick={closeSheet}>
                  Cancel
                </Button>
                <Button size="sm" onClick={saveDraft}>
                  <Save className="mr-1 h-3 w-3" /> Save Policy
                </Button>
              </SheetFooter>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
