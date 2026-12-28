"use client";

/**
 * Audit Log Page — Cross-tenant platform audit trail and compliance checks.
 */

import { useState, useMemo, useEffect } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import { getPlatformAudit } from "@/lib/platform/mock-data";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { toast } from "@/hooks/use-toast";
import { recordAudit, useConsoleStore, type AuditRecord } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import { downloadText } from "./bundle-utils";
import {
  ScrollText,
  Search,
  Download,
  ShieldCheck,
  Building2,
  Settings,
  AlertTriangle,
  Clock,
  FileText,
  X,
  CheckCircle2,
  Eye,
  Edit2,
  Trash2,
  Key,
  Lock,
  Plus,
  Globe,
  ShieldAlert,
  DollarSign,
  HardDrive,
  Rocket,
  Plug,
  Gauge,
  RotateCcw,
  Copy,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

interface UnifiedAuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: string;
  action: string;
  target: string;
  targetType: string;
  details: string;
  region: string;
  severity: "info" | "warning" | "critical";
  tenantId?: string;
}

const SEED_AUDIT_EVENTS: UnifiedAuditEvent[] = [
  { id: "evt-001", timestamp: "2026-10-08T14:32:15Z", actor: "Marcus Vance", actorRole: "Platform Admin", action: "tenant.update", target: "Alpha Capital", targetType: "Tenant", details: "Updated billing plan from Scale to Enterprise", region: "us-east-1", severity: "info", tenantId: "tenant-alpha" },
  { id: "evt-002", timestamp: "2026-10-08T14:28:42Z", actor: "Sarah Chen", actorRole: "Security Officer", action: "user.suspend", target: "david.park@pfaas.io", targetType: "User", details: "Suspended user due to inactivity policy (30 days)", region: "us-east-1", severity: "warning" },
  { id: "evt-003", timestamp: "2026-10-08T14:15:00Z", actor: "James Rodriguez", actorRole: "Billing Admin", action: "billing.payout", target: "Beta Trading", targetType: "Tenant", details: "Initiated payout of $28,900.00 USD", region: "us-east-1", severity: "info", tenantId: "tenant-beta" },
  { id: "evt-004", timestamp: "2026-10-08T13:55:23Z", actor: "Marcus Vance", actorRole: "Platform Admin", action: "module.enable", target: "Analytics", targetType: "Module", details: "Enabled Analytics module for Gamma Futures tenant", region: "eu-west-1", severity: "info", tenantId: "tenant-gamma" },
  { id: "evt-005", timestamp: "2026-10-08T13:42:18Z", actor: "Emily Kim", actorRole: "Tenant Operator", action: "support.ticket", target: "TC-2847", targetType: "Ticket", details: "Resolved support ticket #2847 - Account verification", region: "us-east-1", severity: "info" },
  { id: "evt-006", timestamp: "2026-10-08T13:30:00Z", actor: "Sarah Chen", actorRole: "Security Officer", action: "security.breach", target: "acct-beta-7", targetType: "Account", details: "Max drawdown exceeded - automatic breach triggered for Beta Trading", region: "us-east-2", severity: "critical", tenantId: "tenant-beta" },
  { id: "evt-007", timestamp: "2026-10-08T13:15:45Z", actor: "System", actorRole: "Automated", action: "system.backup", target: "Alpha Capital DB", targetType: "Database", details: "Scheduled backup completed successfully", region: "us-east-1", severity: "info", tenantId: "tenant-alpha" },
  { id: "evt-008", timestamp: "2026-10-08T12:58:30Z", actor: "Marcus Vance", actorRole: "Platform Admin", action: "tenant.create", target: "Gamma Futures", targetType: "Tenant", details: "Created new tenant with Enterprise L4 plan", region: "us-east-1", severity: "info", tenantId: "tenant-gamma" },
  { id: "evt-009", timestamp: "2026-10-08T12:45:00Z", actor: "James Rodriguez", actorRole: "Billing Admin", action: "billing.invoice", target: "Alpha Capital", targetType: "Tenant", details: "Generated monthly invoice #INV-2026-10-045", region: "us-east-1", severity: "info", tenantId: "tenant-alpha" },
  { id: "evt-010", timestamp: "2026-10-08T12:30:15Z", actor: "Lisa Thompson", actorRole: "Support Agent", action: "support.ticket", target: "TC-2848", targetType: "Ticket", details: "Created support ticket - Withdrawal request inquiry", region: "us-east-1", severity: "info" },
  { id: "evt-011", timestamp: "2026-10-08T12:15:00Z", actor: "Sarah Chen", actorRole: "Security Officer", action: "security.audit", target: "Platform Audit Log", targetType: "System", details: "Exported audit log for compliance review Q3 2026", region: "us-east-1", severity: "info" },
  { id: "evt-012", timestamp: "2026-10-08T11:55:22Z", actor: "Anna Martinez", actorRole: "Tenant Operator", action: "tenant.update", target: "Gamma Futures", targetType: "Tenant", details: "Updated tenant branding colors and logo", region: "eu-central-1", severity: "info", tenantId: "tenant-gamma" },
];

const actionIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  "tenant.update": Edit2,
  "tenant.create": Plus,
  "tenant.delete": Trash2,
  "tenant.export": Download,
  "tenant.purge": Trash2,
  "tenant.restore": RotateCcw,
  "user.suspend": ShieldAlert,
  "user.activate": CheckCircle2,
  "billing.payout": DollarSign,
  "billing.invoice": FileText,
  "module.enable": Globe,
  "module.disable": X,
  "security.breach": AlertTriangle,
  "security.audit": ShieldCheck,
  "security.audit_export": Download,
  "support.ticket": ScrollText,
  "system.backup": HardDrive,
  "settings.update": Settings,
  "auth.login": Key,
  "auth.logout": Lock,
  "auth.failed": AlertTriangle,
  "go_live.run_started": Rocket,
  "go_live.tenant_registered": Building2,
  "go_live.plan_set": DollarSign,
  "go_live.kyc_selected": ShieldCheck,
  "go_live.connectors_set": Plug,
  "go_live.risk_defaults_set": Gauge,
  "go_live.completed": Rocket,
};

const ACTION_ICON_TONE = (action: string): string => {
  if (/(delete|purge|disable|breach|failed)/.test(action)) {
    return "bg-rose-500/15 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300";
  }
  if (/(suspend|completed|warning)/.test(action)) {
    return "bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300";
  }
  if (/(create|update|enable|restore|activate|backup|login)/.test(action)) {
    return "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300";
  }
  return "bg-muted text-foreground";
};

interface ComplianceRule {
  id: string;
  name: string;
  description: string;
  severity: "high" | "medium" | "low";
  test: (evt: UnifiedAuditEvent) => boolean;
}

const COMPLIANCE_RULES: ComplianceRule[] = [
  {
    id: "payout-threshold",
    name: "High-value payout review",
    description: "Flags payouts of $10,000+ for MLRO review before settlement.",
    severity: "high",
    test: (evt) => {
      if (evt.action !== "billing.payout") return false;
      const m = evt.details.match(/\$([\d,]+)/);
      return m ? Number(m[1].replace(/,/g, "")) >= 10_000 : false;
    },
  },
  {
    id: "critical-escalation",
    name: "Critical event escalation",
    description: "Critical-severity events auto-escalate to the on-call security officer.",
    severity: "high",
    test: (evt) => evt.severity === "critical",
  },
  {
    id: "cross-region-change",
    name: "Cross-region configuration change",
    description: "Tenant or module changes outside the primary region require review.",
    severity: "medium",
    test: (evt) => evt.region.startsWith("eu-") && /^(tenant|module)\./.test(evt.action),
  },
  {
    id: "plan-change",
    name: "Billing plan modification",
    description: "Subscription plan changes are flagged for revenue-recognition audit.",
    severity: "medium",
    test: (evt) =>
      evt.action === "tenant.update" && evt.details.toLowerCase().includes("billing plan"),
  },
  {
    id: "audit-export",
    name: "Audit log export",
    description: "Every compliance export is itself an auditable disclosure event.",
    severity: "low",
    test: (evt) =>
      evt.action.includes("audit") && evt.details.toLowerCase().includes("export"),
  },
];

const COMPLIANCE_RULES_KEY = "pfaas:platform:complianceRules";
const PAGE_SIZE = 15;

function loadComplianceRuleOverrides(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const stored = window.localStorage.getItem(COMPLIANCE_RULES_KEY);
    if (stored) return JSON.parse(stored) as Record<string, boolean>;
  } catch {
    /* ignore corrupt storage */
  }
  return {};
}

function saveComplianceRuleOverrides(overrides: Record<string, boolean>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COMPLIANCE_RULES_KEY, JSON.stringify(overrides));
  } catch {
    /* ignore quota errors */
  }
}

function mapConsoleRecord(r: AuditRecord): UnifiedAuditEvent {
  return {
    id: r.id,
    timestamp: new Date(r.at).toISOString(),
    actor: r.actor,
    actorRole: "Console Operator",
    action: r.action,
    target: r.target ?? "platform",
    targetType: r.tenantId && r.tenantId !== "platform" ? "Tenant" : "System",
    details: r.detail ?? r.action,
    region: "global",
    severity: r.severity,
    tenantId: r.tenantId,
  };
}

export function AuditLogPage() {
  const { user, navigate, router } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  const tenants = useTenants().filter((t) => t.id !== "platform");
  const consoleStore = useConsoleStore();

  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [tenantFilter, setTenantFilter] = useState<string>(router.params.tenant ?? "all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [ruleOverrides, setRuleOverrides] = useState<Record<string, boolean>>({});
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [inspectedEvent, setInspectedEvent] = useState<UnifiedAuditEvent | null>(null);

  useEffect(() => {
    setRuleOverrides(loadComplianceRuleOverrides());
  }, []);

  useEffect(() => {
    setTenantFilter(router.params.tenant ?? "all");
  }, [router.params.tenant]);

  const {
    data: platformSeed,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => getPlatformAudit(), { delayMs: 350 }), []);

  const auditEvents = useMemo<UnifiedAuditEvent[]>(() => {
    const map = new Map<string, UnifiedAuditEvent>();
    for (const r of consoleStore.audit) {
      map.set(r.id, mapConsoleRecord(r));
    }
    for (const e of platformSeed ?? []) {
      if (!map.has(e.id)) {
        map.set(e.id, {
          id: e.id,
          timestamp: e.timestamp,
          actor: e.actor,
          actorRole: "Platform Operator",
          action: e.action,
          target: e.entityId ?? e.entity,
          targetType: e.entity,
          details: e.summary,
          region: "us-east-1",
          severity:
            e.severity === "critical" || e.severity === "warning" ? e.severity : "info",
          tenantId: e.tenantId,
        });
      }
    }
    for (const s of SEED_AUDIT_EVENTS) {
      if (!map.has(s.id)) map.set(s.id, s);
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
  }, [consoleStore.audit, platformSeed]);

  const tenantNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of tenants) m.set(t.id, t.name);
    return m;
  }, [tenants]);

  const resolveTenantId = useMemo(() => {
    return (evt: UnifiedAuditEvent): string | null => {
      if (evt.tenantId && evt.tenantId !== "platform") return evt.tenantId;
      const hay = `${evt.target} ${evt.details}`.toLowerCase();
      for (const t of tenants) {
        const short = t.id.replace(/^tenant-/, "").toLowerCase();
        if (
          hay.includes(t.name.toLowerCase()) ||
          hay.includes(t.id.toLowerCase()) ||
          (short.length >= 4 && hay.includes(short))
        ) {
          return t.id;
        }
      }
      return null;
    };
  }, [tenants]);

  const isRuleEnabled = (ruleId: string) => ruleOverrides[ruleId] ?? true;

  const toggleRule = (rule: ComplianceRule) => {
    if (!canManage) return;
    const nextEnabled = !isRuleEnabled(rule.id);
    setRuleOverrides((prev) => {
      const next = { ...prev, [rule.id]: nextEnabled };
      saveComplianceRuleOverrides(next);
      return next;
    });
    recordAudit({
      actor: user.name,
      action: nextEnabled ? "audit.compliance_rule_enabled" : "audit.compliance_rule_disabled",
      target: rule.id,
      severity: nextEnabled ? "info" : "warning",
      detail: `${nextEnabled ? "Enabled" : "Disabled"} automated compliance rule "${rule.name}".`,
    });
    toast({
      title: nextEnabled ? "Rule enabled" : "Rule disabled",
      description: `"${rule.name}" ${nextEnabled ? "is now actively flagging events" : "paused"}.`,
    });
  };

  const flagsByEvent = useMemo(() => {
    const map = new Map<string, ComplianceRule[]>();
    for (const evt of auditEvents) {
      const matches = COMPLIANCE_RULES.filter(
        (r) => (ruleOverrides[r.id] ?? true) && r.test(evt),
      );
      if (matches.length > 0) map.set(evt.id, matches);
    }
    return map;
  }, [auditEvents, ruleOverrides]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditEvents.filter((evt) => {
      if (
        q &&
        !(
          evt.id.toLowerCase().includes(q) ||
          evt.actor.toLowerCase().includes(q) ||
          evt.action.toLowerCase().includes(q) ||
          evt.target.toLowerCase().includes(q) ||
          evt.details.toLowerCase().includes(q) ||
          evt.region.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      if (actionFilter !== "all" && evt.action !== actionFilter) return false;
      if (severityFilter !== "all" && evt.severity !== severityFilter) return false;
      if (tenantFilter !== "all" && resolveTenantId(evt) !== tenantFilter) return false;
      if (flaggedOnly && !(flagsByEvent.get(evt.id)?.length)) return false;
      if (dateFrom && evt.timestamp.slice(0, 10) < dateFrom) return false;
      if (dateTo && evt.timestamp.slice(0, 10) > dateTo) return false;
      return true;
    });
  }, [
    auditEvents,
    search,
    actionFilter,
    severityFilter,
    tenantFilter,
    resolveTenantId,
    flaggedOnly,
    flagsByEvent,
    dateFrom,
    dateTo,
  ]);

  useEffect(() => {
    setPage(1);
  }, [search, actionFilter, severityFilter, tenantFilter, flaggedOnly, dateFrom, dateTo]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pagedEvents = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page],
  );

  const actions = useMemo(
    () => Array.from(new Set(auditEvents.map((e) => e.action))).sort(),
    [auditEvents],
  );

  const stats = useMemo(
    () => ({
      total: auditEvents.length,
      critical: auditEvents.filter((e) => e.severity === "critical").length,
      warning: auditEvents.filter((e) => e.severity === "warning").length,
      actors: new Set(auditEvents.map((e) => e.actor)).size,
      flagged: flagsByEvent.size,
    }),
    [auditEvents, flagsByEvent],
  );

  const streamWindowLabel = useMemo(() => {
    if (auditEvents.length === 0) return "No events";
    const newest = auditEvents[0].timestamp.slice(0, 10);
    const oldest = auditEvents[auditEvents.length - 1].timestamp.slice(0, 10);
    return oldest === newest ? `${newest} UTC` : `${oldest} to ${newest} UTC`;
  }, [auditEvents]);

  const enabledRuleCount = COMPLIANCE_RULES.filter((r) => isRuleEnabled(r.id)).length;

  const resetAllFilters = () => {
    setSearch("");
    setActionFilter("all");
    setSeverityFilter("all");
    setTenantFilter("all");
    setDateFrom("");
    setDateTo("");
    setFlaggedOnly(false);
  };

  const applySavedFilter = (preset: {
    severity?: string;
    action?: string;
    search?: string;
    flagged?: boolean;
  }) => {
    resetAllFilters();
    if (preset.severity) setSeverityFilter(preset.severity);
    if (preset.action) setActionFilter(preset.action);
    if (preset.search) setSearch(preset.search);
    if (preset.flagged) setFlaggedOnly(true);
  };

  const downloadEventJson = (evt: UnifiedAuditEvent) => {
    const matchedRules = COMPLIANCE_RULES.filter(
      (r) => (ruleOverrides[r.id] ?? true) && r.test(evt),
    ).map((r) => ({ id: r.id, name: r.name, severity: r.severity }));
    const payload = JSON.stringify({ ...evt, matchedComplianceRules: matchedRules }, null, 2);
    downloadText(payload, `audit-event-${evt.id}.json`, "application/json");
    recordAudit({
      actor: user.name,
      action: "security.audit_export",
      target: evt.id,
      severity: "info",
      detail: `Exported single audit event ${evt.id} (${evt.action}).`,
    });
    toast({ title: "Event exported", description: `Downloaded audit-event-${evt.id}.json.` });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Event ID", value: (e) => e.id },
        { key: "timestamp", header: "Timestamp", value: (e) => e.timestamp },
        { key: "actor", header: "Actor", value: (e) => e.actor },
        { key: "actorRole", header: "Role", value: (e) => e.actorRole },
        { key: "action", header: "Action", value: (e) => e.action },
        { key: "target", header: "Target", value: (e) => e.target },
        { key: "targetType", header: "Target Type", value: (e) => e.targetType },
        { key: "region", header: "Region", value: (e) => e.region },
        { key: "severity", header: "Severity", value: (e) => e.severity },
        { key: "details", header: "Details", value: (e) => e.details },
      ],
      `audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "audit-log.export",
      target: "audit-log",
      severity: "info",
      detail: `Exported ${filtered.length} audit events to CSV.`,
    });
  };

  const handleExportComplianceCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Event ID", value: (e) => e.id },
        { key: "timestamp", header: "Timestamp", value: (e) => e.timestamp },
        { key: "actor", header: "Actor", value: (e) => e.actor },
        { key: "action", header: "Action", value: (e) => e.action },
        { key: "target", header: "Target", value: (e) => e.target },
        { key: "severity", header: "Severity", value: (e) => e.severity },
        { key: "details", header: "Details", value: (e) => e.details },
        {
          key: "flags",
          header: "Compliance Flags",
          value: (e) => (flagsByEvent.get(e.id) ?? []).map((f) => f.name).join("; "),
        },
      ],
      `compliance-audit-report-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "audit-log.compliance-report",
      target: "audit-log",
      severity: "info",
      detail: `Generated compliance audit report CSV for ${filtered.length} events.`,
    });
  };

  const hasActiveFilters =
    Boolean(search) ||
    actionFilter !== "all" ||
    severityFilter !== "all" ||
    tenantFilter !== "all" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    flaggedOnly;

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  stats.critical > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.critical > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {stats.critical > 0
                  ? `${stats.critical} critical event${stats.critical === 1 ? "" : "s"} in stream`
                  : `${stats.total} immutable events indexed`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Platform Audit Log
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Unified immutable trail combining live console actions, platform audit events, and automated compliance rule flagging.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("model-audit-log")}
              className="h-8 px-2.5 text-xs whitespace-nowrap"
            >
              Model History
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              onClick={handleExportComplianceCsv}
              disabled={filtered.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Compliance Report
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={platformSeed !== undefined}
          loadingLabel="Loading audit events…"
        >
          {/* ══ ZONE 2: 4-Column Clickable KPI Strip ══ */}
          <section
            aria-label="Audit stream metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={resetAllFilters}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                !hasActiveFilters ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Events</span>
                <ScrollText className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.total}
              </p>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">
                Window: {streamWindowLabel}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setSeverityFilter((s) => (s === "critical" ? "all" : "critical"))
              }
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                severityFilter === "critical"
                  ? "border-primary ring-1 ring-primary/30"
                  : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Critical Events</span>
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.critical}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click to filter critical stream
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setSeverityFilter((s) => (s === "warning" ? "all" : "warning"))
              }
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                severityFilter === "warning"
                  ? "border-primary ring-1 ring-primary/30"
                  : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Warnings</span>
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.warning}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click to filter warning events
              </p>
            </button>

            <button
              type="button"
              onClick={() => setFlaggedOnly((v) => !v)}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                flaggedOnly ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Flagged by Rules</span>
                <ShieldCheck className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.flagged}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {stats.actors} unique actors indexed
              </p>
            </button>
          </section>

          {/* Compliance badges */}
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300"
            >
              <CheckCircle2 className="me-1 h-3 w-3" /> SOC 2 Type II
            </Badge>
            <Badge
              variant="outline"
              className="border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:text-amber-300"
            >
              <Lock className="me-1 h-3 w-3" /> SEC Rule 17a-4 WORM
            </Badge>
            <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary">
              <Globe className="me-1 h-3 w-3" /> GDPR Compliant
            </Badge>
            <Badge variant="outline" className="text-muted-foreground">
              <Clock className="me-1 h-3 w-3" /> Retention: 7 years
            </Badge>
          </div>

          {/* Automated compliance rules */}
          <Card className="min-w-0">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                  Automated compliance checks
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {enabledRuleCount}/{COMPLIANCE_RULES.length} rules active ·{" "}
                    <span
                      className={
                        stats.flagged > 0
                          ? "font-semibold text-amber-800 dark:text-amber-300"
                          : ""
                      }
                    >
                      {stats.flagged} flagged
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant={flaggedOnly ? "default" : "outline"}
                    className="h-7 px-2 text-xs"
                    aria-pressed={flaggedOnly}
                    onClick={() => setFlaggedOnly((v) => !v)}
                    disabled={stats.flagged === 0 && !flaggedOnly}
                  >
                    <AlertTriangle className="me-1 h-3 w-3" aria-hidden="true" />
                    {flaggedOnly ? "Showing flagged" : "Flagged only"}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {COMPLIANCE_RULES.map((rule) => {
                  const enabled = isRuleEnabled(rule.id);
                  const hits = auditEvents.filter((e) => rule.test(e)).length;
                  return (
                    <li
                      key={rule.id}
                      className={cn(
                        "rounded-md border p-2.5 text-xs",
                        enabled
                          ? "border-border bg-background"
                          : "border-border/50 bg-muted/30 opacity-70",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium leading-tight">{rule.name}</p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {rule.description}
                          </p>
                        </div>
                        <Switch
                          checked={enabled}
                          disabled={!canManage}
                          aria-label={`${enabled ? "Disable" : "Enable"} compliance rule: ${rule.name}`}
                          onCheckedChange={() => toggleRule(rule)}
                        />
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[9px] uppercase",
                            rule.severity === "high"
                              ? "border-rose-600/30 text-rose-800 dark:border-rose-400/30 dark:text-rose-300"
                              : rule.severity === "medium"
                                ? "border-amber-600/30 text-amber-900 dark:border-amber-400/30 dark:text-amber-300"
                                : "border-teal-600/30 text-teal-800 dark:border-teal-400/30 dark:text-teal-300",
                          )}
                        >
                          {rule.severity}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {hits} matching event{hits === 1 ? "" : "s"}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>

          {/* Filters */}
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search ID, actor, action, target, details, or region…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="ps-9"
                  aria-label="Search audit events"
                />
              </div>

              <Select value={tenantFilter} onValueChange={setTenantFilter}>
                <SelectTrigger className="h-9 w-[165px] text-xs" aria-label="Filter by tenant">
                  <SelectValue placeholder="All tenants" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All tenants</SelectItem>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={severityFilter} onValueChange={setSeverityFilter}>
                <SelectTrigger className="h-9 w-[140px] text-xs" aria-label="Filter by severity">
                  <SelectValue placeholder="All severities" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All severities</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="warning">Warning</SelectItem>
                  <SelectItem value="info">Info</SelectItem>
                </SelectContent>
              </Select>

              <Select value={actionFilter} onValueChange={setActionFilter}>
                <SelectTrigger className="h-9 w-[195px] text-xs" aria-label="Filter by action">
                  <SelectValue placeholder="All actions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All actions</SelectItem>
                  {actions.map((act) => (
                    <SelectItem key={act} value={act}>
                      {act}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>From</span>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="h-8 w-[145px] text-xs tabular-nums"
                  aria-label="Filter from date"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>To</span>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="h-8 w-[145px] text-xs tabular-nums"
                  aria-label="Filter to date"
                />
              </div>
              {tenantFilter !== "all" ? (
                <Badge variant="secondary" className="gap-1">
                  Tenant: {tenantNameById.get(tenantFilter) ?? tenantFilter}
                  <button
                    type="button"
                    aria-label="Clear tenant filter"
                    onClick={() => setTenantFilter("all")}
                    className="rounded-full p-0.5 hover:bg-muted"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ) : null}
              {hasActiveFilters ? (
                <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={resetAllFilters}>
                  Reset filters
                </Button>
              ) : null}
              <span className="ms-auto text-xs text-muted-foreground tabular-nums">
                Showing {filtered.length} of {auditEvents.length} events
              </span>
            </div>
          </div>

          {/* Audit events list */}
          <Card className="min-w-0">
            <CardContent className="p-0">
              {pagedEvents.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-10 text-center">
                  <ScrollText className="h-8 w-8 text-muted-foreground" />
                  <p className="mt-2 font-medium">No audit events found</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Try adjusting your search query, severity, tenant, or date range.
                  </p>
                </div>
              ) : (
                <div className="divide-y">
                  {pagedEvents.map((evt) => {
                    const Icon = actionIcons[evt.action] ?? FileText;
                    const flags = flagsByEvent.get(evt.id) ?? [];
                    return (
                      <div
                        key={evt.id}
                        className={cn(
                          "flex flex-col gap-3 p-4 transition-colors hover:bg-muted/30 sm:flex-row sm:items-start sm:gap-4",
                          flags.length > 0 && "border-s-2 border-s-amber-500 bg-amber-500/5",
                        )}
                      >
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
                            ACTION_ICON_TONE(evt.action),
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <p className="font-mono text-xs font-semibold text-foreground sm:text-sm">
                                {evt.action}
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {evt.actor} ({evt.actorRole}) · {evt.target} ({evt.targetType})
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end">
                              {flags.map((f) => (
                                <Badge
                                  key={f.id}
                                  variant="outline"
                                  title={f.description}
                                  className={cn(
                                    "text-[9px]",
                                    f.severity === "high"
                                      ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:text-rose-300"
                                      : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:text-amber-300",
                                  )}
                                >
                                  <ShieldAlert className="me-0.5 h-2.5 w-2.5" aria-hidden="true" />
                                  {f.name}
                                </Badge>
                              ))}
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[9px] capitalize",
                                  evt.severity === "critical"
                                    ? "border-rose-600/30 text-rose-800 dark:border-rose-400/30 dark:text-rose-300"
                                    : evt.severity === "warning"
                                      ? "border-amber-600/30 text-amber-900 dark:border-amber-400/30 dark:text-amber-300"
                                      : "border-teal-600/30 text-teal-800 dark:border-teal-400/30 dark:text-teal-300",
                                )}
                              >
                                {evt.severity}
                              </Badge>
                              <span className="whitespace-nowrap text-[11px] text-muted-foreground tabular-nums">
                                {new Date(evt.timestamp).toLocaleDateString()}{" "}
                                {new Date(evt.timestamp).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                          </div>
                          <p className="mt-1 text-sm text-muted-foreground">{evt.details}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Building2 className="h-3 w-3" /> {evt.targetType}
                            </span>
                            <span className="flex items-center gap-1">
                              <Globe className="h-3 w-3" /> {evt.region}
                            </span>
                            <span className="font-mono text-[10px]">{evt.id}</span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            aria-label={`View event ${evt.id}`}
                            onClick={() => setInspectedEvent(evt)}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            aria-label={`Download event ${evt.id}`}
                            onClick={() => downloadEventJson(evt)}
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
                  <span className="tabular-nums">
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-xs"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                      Prev
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-xs"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Saved Filters */}
          <Card className="min-w-0">
            <CardHeader className="pb-2">
              <h2 className="text-base font-semibold">Saved Filters</h2>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: "Critical security events", preset: { severity: "critical" } },
                  { label: "Billing payouts", preset: { action: "billing.payout" } },
                  { label: "Admin actions by Marcus", preset: { search: "Marcus Vance" } },
                  { label: "Module changes", preset: { action: "module.enable" } },
                  { label: "Compliance flagged", preset: { flagged: true } },
                ].map((f) => (
                  <Button
                    key={f.label}
                    variant="outline"
                    size="sm"
                    className="h-8 justify-start text-xs"
                    onClick={() => applySavedFilter(f.preset)}
                  >
                    <CheckCircle2 className="me-1.5 h-3.5 w-3.5 text-muted-foreground" />
                    {f.label}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Audit Event Inspector Sheet */}
      <Sheet
        open={inspectedEvent !== null}
        onOpenChange={(o) => {
          if (!o) setInspectedEvent(null);
        }}
      >
        <SheetContent size="lg">
          <SheetHeader>
            <SheetTitle className="flex flex-wrap items-center gap-2">
              <span>Audit Event</span>
              {inspectedEvent ? (
                <Badge variant="outline" className="font-mono text-xs">
                  {inspectedEvent.id}
                </Badge>
              ) : null}
              {inspectedEvent ? (
                <DrawerCopyButton
                  value={inspectedEvent.id}
                  label="Copy ID"
                  toastTitle="Event ID copied"
                  variant="ghost"
                  className="h-6 px-1.5 text-[10px]"
                />
              ) : null}
            </SheetTitle>
            <SheetDescription>
              Immutable audit payload, actor context, and automated compliance evaluation.
            </SheetDescription>
          </SheetHeader>
          {inspectedEvent ? (
            <>
              <SheetBody className="space-y-4">
              <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/20 p-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-muted-foreground">Action</p>
                  <p className="mt-0.5 font-mono font-medium">{inspectedEvent.action}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Severity</p>
                  <p className="mt-0.5 font-medium capitalize">{inspectedEvent.severity}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Actor</p>
                  <p className="mt-0.5 font-medium">{inspectedEvent.actor}</p>
                  <p className="text-[11px] text-muted-foreground">{inspectedEvent.actorRole}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Target</p>
                  <p className="mt-0.5 font-medium">{inspectedEvent.target}</p>
                  <p className="text-[11px] text-muted-foreground">{inspectedEvent.targetType}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Region</p>
                  <p className="mt-0.5 font-mono">{inspectedEvent.region}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Timestamp (UTC)</p>
                  <p className="mt-0.5 font-mono tabular-nums">{inspectedEvent.timestamp}</p>
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Event Summary</p>
                <p className="rounded-md border bg-card p-3 text-sm">{inspectedEvent.details}</p>
              </div>

              {(flagsByEvent.get(inspectedEvent.id) ?? []).length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Compliance Flags Triggered
                  </p>
                  <div className="space-y-2">
                    {(flagsByEvent.get(inspectedEvent.id) ?? []).map((rule) => (
                      <div
                        key={rule.id}
                        className="rounded-md border border-amber-600/30 bg-amber-500/10 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{rule.name}</span>
                          <Badge variant="outline" className="text-[9px] uppercase">
                            {rule.severity}
                          </Badge>
                        </div>
                        <p className="mt-1 text-muted-foreground">{rule.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-muted-foreground">Raw JSON Payload</p>
                  <DrawerCopyButton
                    value={JSON.stringify(inspectedEvent, null, 2)}
                    label="Copy JSON"
                    toastTitle="Audit JSON copied"
                    variant="ghost"
                    className="h-6 px-2 text-[10px]"
                  />
                </div>
                <pre className="scrollbar-thin max-h-56 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-[11px]">
                  {JSON.stringify(inspectedEvent, null, 2)}
                </pre>
              </div>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setInspectedEvent(null)}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <DrawerCopyButton
                    value={JSON.stringify(inspectedEvent, null, 2)}
                    label="Copy JSON"
                    toastTitle="Audit JSON copied"
                    className="h-8 text-xs"
                  />
                  <Button size="sm" onClick={() => downloadEventJson(inspectedEvent)}>
                    <Download className="me-1 h-3.5 w-3.5" /> Download JSON
                  </Button>
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
