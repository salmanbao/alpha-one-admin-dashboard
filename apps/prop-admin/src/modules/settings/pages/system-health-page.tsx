"use client";

/**
 * System Health page (M13 Admin Panel — "System Health").
 *
 * Tenant-scoped operational health: trading bridge servers, payment
 * gateways, KYC providers, notification delivery, and background job
 * queues. Features self-resolving health drills, Incident Creation &
 * Timeline Drawer, and full audit logging.
 *
 * Terra palette — emerald/amber/rose accents, no blue/indigo.
 */

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
import {
  HeartPulse,
  Activity,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Clock,
  Timer,
  CheckCircle2,
  Wrench,
  Server,
  CreditCard,
  Shield,
  Mail,
  ListChecks,
  Plus,
  MessageSquarePlus,
  History,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & seed data                                                   */
/* ------------------------------------------------------------------ */

type ServiceStatus = "operational" | "degraded" | "down" | "maintenance";
type ServiceCategory = "Trading" | "Payments" | "Verification" | "Messaging" | "Jobs";

interface ServiceHealth {
  id: string;
  name: string;
  category: ServiceCategory;
  status: ServiceStatus;
  uptime30d: number;
  latencyMs: number;
  lastChecked: string;
  openIncidents: number;
  detail: string;
}

interface IncidentTimelineEntry {
  id: string;
  ts: string;
  actor: string;
  status: "investigating" | "identified" | "resolved";
  note: string;
}

interface Incident {
  id: string;
  service: string;
  severity: "sev1" | "sev2" | "sev3";
  startedAt: string;
  durationMin: number;
  status: "investigating" | "identified" | "resolved";
  summary: string;
  timeline: IncidentTimelineEntry[];
}

const DEMO_SERVICES: ServiceHealth[] = [
  { id: "svc-mt5", name: "MT5 Bridge (eu-1)", category: "Trading", status: "operational", uptime30d: 99.98, latencyMs: 42, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 0, detail: "14 servers · 8,412 concurrent sessions" },
  { id: "svc-dx", name: "DXtrade Bridge", category: "Trading", status: "degraded", uptime30d: 99.82, latencyMs: 310, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 1, detail: "Elevated order latency in eu-2 region" },
  { id: "svc-cgroup", name: "cTrader Bridge", category: "Trading", status: "operational", uptime30d: 99.96, latencyMs: 65, lastChecked: "2026-10-08T09:57:00Z", openIncidents: 0, detail: "3 servers · 1,204 concurrent sessions" },
  { id: "svc-stripe", name: "Stripe Gateway", category: "Payments", status: "operational", uptime30d: 99.99, latencyMs: 120, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 0, detail: "99.4% auth rate (24h)" },
  { id: "svc-paypal", name: "PayPal Gateway", category: "Payments", status: "operational", uptime30d: 99.97, latencyMs: 185, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 0, detail: "98.9% auth rate (24h)" },
  { id: "svc-crypto", name: "CoinPayments (Crypto)", category: "Payments", status: "maintenance", uptime30d: 99.5, latencyMs: 0, lastChecked: "2026-10-08T09:55:00Z", openIncidents: 0, detail: "Scheduled maintenance until 10:30 UTC" },
  { id: "svc-sumsub", name: "Sumsub KYC", category: "Verification", status: "operational", uptime30d: 99.95, latencyMs: 540, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 0, detail: "Median review 4m 12s" },
  { id: "svc-onfido", name: "Onfido KYC", category: "Verification", status: "degraded", uptime30d: 99.9, latencyMs: 820, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 1, detail: "Webhook delivery delays (~90s)" },
  { id: "svc-ses", name: "Email Delivery (SES)", category: "Messaging", status: "operational", uptime30d: 99.99, latencyMs: 95, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 0, detail: "0.08% bounce rate (24h)" },
  { id: "svc-twilio", name: "SMS (Twilio)", category: "Messaging", status: "operational", uptime30d: 99.96, latencyMs: 210, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 0, detail: "1,842 SMS delivered (24h)" },
  { id: "svc-eval", name: "Evaluation Engine Queue", category: "Jobs", status: "operational", uptime30d: 99.94, latencyMs: 75, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 0, detail: "Depth 128 · p95 wait 1.2s" },
  { id: "svc-payout-worker", name: "Payout Batch Worker", category: "Jobs", status: "operational", uptime30d: 99.91, latencyMs: 130, lastChecked: "2026-10-08T09:58:00Z", openIncidents: 0, detail: "Depth 42 · next batch 10:00 UTC" },
];

const DEMO_INCIDENTS: Incident[] = [
  {
    id: "inc-1041",
    service: "DXtrade Bridge",
    severity: "sev2",
    startedAt: "2026-10-08T08:42:00Z",
    durationMin: 76,
    status: "investigating",
    summary: "Order execution latency p95 > 900ms in eu-2; traffic shifted to eu-1.",
    timeline: [
      { id: "tl-1", ts: "2026-10-08T08:42:00Z", actor: "Automated Probe", status: "investigating", note: "Alert triggered: eu-2 order ack p95 crossed 900ms threshold." },
      { id: "tl-2", ts: "2026-10-08T08:54:00Z", actor: "SRE On-Call", status: "investigating", note: "Shifted 70% of eu-2 order routing to eu-1 edge cluster while diagnosing LP feed jitter." },
    ],
  },
  {
    id: "inc-1040",
    service: "Onfido KYC",
    severity: "sev3",
    startedAt: "2026-10-08T07:15:00Z",
    durationMin: 163,
    status: "identified",
    summary: "Provider webhook deliveries delayed ~90s; reviews completing via polling fallback.",
    timeline: [
      { id: "tl-3", ts: "2026-10-08T07:15:00Z", actor: "Webhook Monitor", status: "investigating", note: "Detected 90s lag on inbound Onfido applicant callbacks." },
      { id: "tl-4", ts: "2026-10-08T07:40:00Z", actor: "Compliance Ops", status: "identified", note: "Confirmed upstream Onfido queue backlog; polling fallback active, zero trader impact." },
    ],
  },
  {
    id: "inc-1039",
    service: "Email Delivery (SES)",
    severity: "sev3",
    startedAt: "2026-10-07T22:04:00Z",
    durationMin: 22,
    status: "resolved",
    summary: "Bounce rate spike from a single blocklist; throttled and cleared.",
    timeline: [
      { id: "tl-5", ts: "2026-10-07T22:04:00Z", actor: "SES Monitor", status: "investigating", note: "Hard bounce rate crossed 1.2% on transactional relay." },
      { id: "tl-6", ts: "2026-10-07T22:26:00Z", actor: "Platform Ops", status: "resolved", note: "Suppressed invalid domain cluster; bounce rate returned to 0.08%." },
    ],
  },
  {
    id: "inc-1038",
    service: "Stripe Gateway",
    severity: "sev2",
    startedAt: "2026-10-06T14:31:00Z",
    durationMin: 38,
    status: "resolved",
    summary: "Elevated 3DS challenge failures; provider-side incident, recovered automatically.",
    timeline: [
      { id: "tl-7", ts: "2026-10-06T14:31:00Z", actor: "Checkout Telemetry", status: "investigating", note: "EU 3DS2 challenge timeout rate rose to 14%." },
      { id: "tl-8", ts: "2026-10-06T15:09:00Z", actor: "Payments Desk", status: "resolved", note: "Stripe confirmed ACS issuer recovery; auth rate normalized at 99.4%." },
    ],
  },
  {
    id: "inc-1037",
    service: "MT5 Bridge (eu-1)",
    severity: "sev1",
    startedAt: "2026-10-04T03:12:00Z",
    durationMin: 51,
    status: "resolved",
    summary: "Session disconnect burst after failover; sticky sessions re-enabled.",
    timeline: [
      { id: "tl-9", ts: "2026-10-04T03:12:00Z", actor: "Bridge Watchdog", status: "investigating", note: "1,120 trader sessions dropped during eu-1 primary failover." },
      { id: "tl-10", ts: "2026-10-04T04:03:00Z", actor: "Trading Infra Lead", status: "resolved", note: "Re-enabled sticky sessions on edge LB; full reconnection verified." },
    ],
  },
];

const CATEGORY_META: Record<ServiceCategory, { icon: typeof Server; color: string }> = {
  Trading: { icon: Server, color: "#4a7c59" },
  Payments: { icon: CreditCard, color: "#705c30" },
  Verification: { icon: Shield, color: "#6b6358" },
  Messaging: { icon: Mail, color: "#74796e" },
  Jobs: { icon: ListChecks, color: "#8a6d3b" },
};

const STATUS_TONES: Record<ServiceStatus, "success" | "warning" | "danger" | "info"> = {
  operational: "success",
  degraded: "warning",
  down: "danger",
  maintenance: "info",
};

const STATUS_DOT: Record<ServiceStatus, string> = {
  operational: "#059669",
  degraded: "#d97706",
  down: "#e11d48",
  maintenance: "#0d9488",
};

const SEVERITY_TONES: Record<Incident["severity"], "danger" | "warning" | "info"> = {
  sev1: "danger",
  sev2: "warning",
  sev3: "info",
};

const INCIDENT_TONES: Record<Incident["status"], "danger" | "warning" | "success"> = {
  investigating: "danger",
  identified: "warning",
  resolved: "success",
};

function loadHealthState(): { services: ServiceHealth[]; incidents: Incident[] } {
  if (typeof window === "undefined") {
    return { services: DEMO_SERVICES, incidents: DEMO_INCIDENTS };
  }
  try {
    const raw = window.localStorage.getItem("pfaas:demo:system-health-state");
    if (!raw) return { services: DEMO_SERVICES, incidents: DEMO_INCIDENTS };
    const parsed = JSON.parse(raw) as Partial<{ services: ServiceHealth[]; incidents: Incident[] }>;
    return {
      services: Array.isArray(parsed.services) && parsed.services.length > 0 ? parsed.services : DEMO_SERVICES,
      incidents: Array.isArray(parsed.incidents) ? parsed.incidents : DEMO_INCIDENTS,
    };
  } catch {
    return { services: DEMO_SERVICES, incidents: DEMO_INCIDENTS };
  }
}

function saveHealthState(services: ServiceHealth[], incidents: Incident[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("pfaas:demo:system-health-state", JSON.stringify({ services, incidents }));
  } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function SystemHealthPage() {
  const { user } = usePlatform();
  const actor = user?.name ?? "SRE Operator";

  const initial = useMemo(() => loadHealthState(), []);
  const [services, setServices] = useState<ServiceHealth[]>(initial.services);
  const [incidents, setIncidents] = useState<Incident[]>(initial.incidents);
  const [refreshing, setRefreshing] = useState(false);
  const [drilling, setDrilling] = useState<string | null>(null);
  const [fullDrilling, setFullDrilling] = useState(false);

  // Incident Creation Drawer state
  const [createOpen, setCreateOpen] = useState(false);
  const [draftService, setDraftService] = useState<string>(DEMO_SERVICES[0].name);
  const [draftSeverity, setDraftSeverity] = useState<Incident["severity"]>("sev2");
  const [draftStatus, setDraftStatus] = useState<"investigating" | "identified">("investigating");
  const [draftImpact, setDraftImpact] = useState<"keep" | "degraded" | "down">("degraded");
  const [draftSummary, setDraftSummary] = useState("");

  // Incident Timeline Drawer state
  const [activeIncidentId, setActiveIncidentId] = useState<string | null>(null);
  const [timelineStatus, setTimelineStatus] = useState<Incident["status"]>("identified");
  const [timelineNote, setTimelineNote] = useState("");

  const activeIncident = useMemo(
    () => (activeIncidentId ? incidents.find((i) => i.id === activeIncidentId) ?? null : null),
    [activeIncidentId, incidents],
  );

  const persistAll = (nextServices: ServiceHealth[], nextIncidents: Incident[]) => {
    setServices(nextServices);
    setIncidents(nextIncidents);
    saveHealthState(nextServices, nextIncidents);
  };

  const stats = useMemo(() => {
    const down = services.filter((s) => s.status === "down").length;
    const degraded = services.filter((s) => s.status === "degraded").length;
    const avgUptime = services.reduce((sum, s) => sum + s.uptime30d, 0) / services.length;
    const openIncidents = incidents.filter((i) => i.status !== "resolved").length;
    const resolved = incidents.filter((i) => i.status === "resolved");
    const mttr = resolved.length
      ? Math.round(resolved.reduce((sum, i) => sum + i.durationMin, 0) / resolved.length)
      : 0;
    const overall: ServiceStatus = down > 0 ? "down" : degraded > 0 ? "degraded" : "operational";
    return { down, degraded, avgUptime, openIncidents, mttr, overall };
  }, [services, incidents]);

  const refresh = () => {
    setRefreshing(true);
    const now = new Date().toISOString();
    const nextServices = services.map((s) => ({ ...s, lastChecked: now }));
    persistAll(nextServices, incidents);
    window.setTimeout(() => setRefreshing(false), 500);
    recordAudit({
      action: "Refreshed system health probes",
      entity: "system-health",
      entityId: "all-services",
      summary: `Re-probed ${services.length} platform services (${stats.overall}).`,
      module: "settings",
    });
    toast({ title: "Health checks refreshed", description: `${services.length} services re-probed just now.` });
  };

  const runDrill = (svc: ServiceHealth) => {
    setDrilling(svc.id);
    window.setTimeout(() => {
      setDrilling(null);
      const now = new Date().toISOString();
      const nextServices = services.map((s) => (s.id === svc.id ? { ...s, lastChecked: now } : s));
      persistAll(nextServices, incidents);
      recordAudit({
        action: "Executed service health drill",
        entity: "system-health",
        entityId: svc.id,
        summary: `Completed failover health drill on ${svc.name} — probe OK.`,
        module: "settings",
      });
      toast({
        title: "Health drill completed",
        description: `${svc.name}: probe OK — failover path verified, no open incident created.`,
      });
    }, 700);
  };

  const runFullDrill = () => {
    if (fullDrilling) return;
    setFullDrilling(true);
    const startedAt = new Date().toISOString();
    const drillId = `inc-${1042 + incidents.length}`;
    toast({
      title: "Full health drill running",
      description: `Probing all ${services.length} services and failover paths…`,
    });

    window.setTimeout(() => {
      const completedAt = new Date().toISOString();
      const nextServices = services.map((s) => ({ ...s, lastChecked: completedAt }));
      const completedDrill: Incident = {
        id: drillId,
        service: "Platform-wide drill",
        severity: "sev3",
        startedAt,
        durationMin: 1,
        status: "resolved",
        summary: `Scheduled full health drill completed across ${services.length} services — failover paths verified.`,
        timeline: [
          {
            id: `tl-${Date.now()}-1`,
            ts: startedAt,
            actor,
            status: "investigating",
            note: `Initiated platform-wide failover drill across ${services.length} services.`,
          },
          {
            id: `tl-${Date.now()}-2`,
            ts: completedAt,
            actor: "Automated Probe",
            status: "resolved",
            note: "All failover paths verified; drill closed automatically with zero open incidents.",
          },
        ],
      };
      persistAll(nextServices, [completedDrill, ...incidents]);
      setFullDrilling(false);
      recordAudit({
        action: "Completed platform-wide health drill",
        entity: "system-health",
        entityId: drillId,
        summary: `Completed full failover drill across ${services.length} services (auto-closed as resolved).`,
        module: "settings",
      });
      toast({
        title: "Full health drill completed",
        description: `${drillId} verified all ${services.length} services and auto-closed cleanly.`,
      });
    }, 900);
  };

  const openCreateIncident = (svcName?: string) => {
    setDraftService(svcName ?? services[0]?.name ?? "MT5 Bridge (eu-1)");
    setDraftSeverity("sev2");
    setDraftStatus("investigating");
    setDraftImpact("degraded");
    setDraftSummary("");
    setCreateOpen(true);
  };

  const handleCreateIncident = () => {
    const cleanSummary = draftSummary.trim();
    if (!cleanSummary) {
      toast({
        title: "Summary required",
        description: "Describe the incident symptom and customer impact before logging.",
        variant: "destructive",
      });
      return;
    }
    const now = new Date().toISOString();
    const incId = `inc-${1042 + incidents.length}`;
    const created: Incident = {
      id: incId,
      service: draftService,
      severity: draftSeverity,
      startedAt: now,
      durationMin: 0,
      status: draftStatus,
      summary: cleanSummary,
      timeline: [
        {
          id: `tl-${Date.now()}`,
          ts: now,
          actor,
          status: draftStatus,
          note: cleanSummary,
        },
      ],
    };
    const nextServices = services.map((s) =>
      s.name === draftService
        ? {
            ...s,
            openIncidents: s.openIncidents + 1,
            status: draftImpact === "keep" ? s.status : draftImpact,
          }
        : s,
    );
    const nextIncidents = [created, ...incidents];
    persistAll(nextServices, nextIncidents);
    recordAudit({
      action: "Logged operational incident",
      entity: "incident",
      entityId: incId,
      summary: `[${draftSeverity.toUpperCase()}] ${draftService}: ${cleanSummary}`,
      severity: draftSeverity === "sev1" ? "critical" : "warning",
      module: "settings",
    });
    setCreateOpen(false);
    setActiveIncidentId(incId);
    setTimelineStatus("identified");
    setTimelineNote("");
    toast({
      title: `Incident ${incId} logged`,
      description: `${draftService} (${draftSeverity.toUpperCase()}) added and on-call notified.`,
    });
  };

  const openTimeline = (inc: Incident) => {
    setActiveIncidentId(inc.id);
    setTimelineStatus(inc.status === "investigating" ? "identified" : "resolved");
    setTimelineNote("");
  };

  const resolveIncident = (inc: Incident, customNote?: string) => {
    const now = new Date().toISOString();
    const note = customNote?.trim() || "Incident mitigated and service telemetry confirmed healthy.";
    const elapsedMin = Math.max(
      1,
      inc.durationMin || Math.round((Date.now() - new Date(inc.startedAt).getTime()) / 60_000),
    );
    const nextIncidents = incidents.map((i) =>
      i.id === inc.id
        ? {
            ...i,
            status: "resolved" as const,
            durationMin: elapsedMin,
            timeline: [
              ...i.timeline,
              { id: `tl-${Date.now()}`, ts: now, actor, status: "resolved" as const, note },
            ],
          }
        : i,
    );
    const remainingOpenForService = nextIncidents.filter(
      (i) => i.service === inc.service && i.status !== "resolved",
    ).length;
    const nextServices = services.map((s) =>
      s.name === inc.service
        ? {
            ...s,
            openIncidents: remainingOpenForService,
            status: remainingOpenForService === 0 && (s.status === "degraded" || s.status === "down") ? ("operational" as const) : s.status,
          }
        : s,
    );
    persistAll(nextServices, nextIncidents);
    recordAudit({
      action: "Resolved operational incident",
      entity: "incident",
      entityId: inc.id,
      summary: `Resolved ${inc.id} (${inc.service}, ${elapsedMin}m): ${note}`,
      module: "settings",
    });
    toast({ title: "Incident resolved", description: `${inc.id} marked resolved. Post-mortem trail updated.` });
  };

  const handleAppendTimelineUpdate = () => {
    if (!activeIncident) return;
    const note = timelineNote.trim();
    if (!note) {
      toast({ title: "Update note required", description: "Enter a status update before posting to the timeline.", variant: "destructive" });
      return;
    }
    if (timelineStatus === "resolved") {
      resolveIncident(activeIncident, note);
      setTimelineNote("");
      return;
    }
    const now = new Date().toISOString();
    const nextIncidents = incidents.map((i) =>
      i.id === activeIncident.id
        ? {
            ...i,
            status: timelineStatus,
            timeline: [
              ...i.timeline,
              { id: `tl-${Date.now()}`, ts: now, actor, status: timelineStatus, note },
            ],
          }
        : i,
    );
    persistAll(services, nextIncidents);
    recordAudit({
      action: "Updated incident timeline",
      entity: "incident",
      entityId: activeIncident.id,
      summary: `${activeIncident.id} (${timelineStatus}): ${note}`,
      module: "settings",
    });
    setTimelineNote("");
    toast({ title: "Timeline updated", description: `${activeIncident.id} status set to ${timelineStatus}.` });
  };

  const incidentColumns: Column<Incident>[] = [
    {
      key: "id",
      header: "Incident",
      cell: (row) => (
        <button type="button" className="text-start hover:underline" onClick={() => openTimeline(row)}>
          <p className="text-sm font-mono font-semibold">{row.id}</p>
          <p className="text-xs text-muted-foreground">{row.service}</p>
        </button>
      ),
      sortValue: (row) => row.id,
    },
    {
      key: "severity",
      header: "Severity",
      cell: (row) => <StatusBadge tone={SEVERITY_TONES[row.severity]}>{row.severity.toUpperCase()}</StatusBadge>,
      sortValue: (row) => row.severity,
    },
    {
      key: "summary",
      header: "Summary",
      cell: (row) => (
        <div>
          <p className="max-w-[380px] text-xs text-muted-foreground">{row.summary}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground/70">{row.timeline.length} timeline event(s)</p>
        </div>
      ),
    },
    {
      key: "started",
      header: "Started",
      cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.startedAt).toLocaleString()}</span>,
      sortValue: (row) => row.startedAt,
    },
    {
      key: "duration",
      header: "Duration",
      cell: (row) => (
        <span className="text-sm tabular-nums">
          {row.durationMin}
          <span className="text-muted-foreground"> min</span>
        </span>
      ),
      numeric: true,
      sortValue: (row) => row.durationMin,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge tone={INCIDENT_TONES[row.status]}>{row.status}</StatusBadge>,
      sortValue: (row) => row.status,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => openTimeline(row)}>
            <History className="me-1 h-3 w-3" /> Timeline
          </Button>
          {row.status !== "resolved" ? (
            <Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={() => resolveIncident(row)}>
              <CheckCircle2 className="me-1 h-3 w-3" /> Resolve
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const categories = Object.keys(CATEGORY_META) as ServiceCategory[];

  return (
    <Page>
      <PageHeader
        title="System Health"
        description="Live operational status of trading bridges, gateways, providers, and job queues."
        icon={HeartPulse}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
              <RefreshCw className={refreshing ? "me-1 h-4 w-4 animate-spin" : "me-1 h-4 w-4"} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => openCreateIncident()}>
              <Plus className="me-1 h-4 w-4" /> Log Incident
            </Button>
            <Button size="sm" onClick={runFullDrill} disabled={fullDrilling}>
              <Wrench className={fullDrilling ? "me-1 h-4 w-4 animate-spin" : "me-1 h-4 w-4"} />
              {fullDrilling ? "Running Drill…" : "Run Health Drill"}
            </Button>
          </div>
        }
      />
      <PageContent>
        {/* KPI row */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Overall Status"
            value={stats.overall === "operational" ? "Operational" : stats.overall === "down" ? "Outage" : "Degraded"}
            icon={HeartPulse}
            tone={stats.overall === "operational" ? "positive" : stats.overall === "down" ? "negative" : "warning"}
          />
          <MetricCard label="30d Avg Uptime" value={`${stats.avgUptime.toFixed(2)}%`} icon={Activity} tone={stats.avgUptime >= 99.9 ? "positive" : "warning"} />
          <MetricCard label="Open Incidents" value={stats.openIncidents} icon={AlertTriangle} tone={stats.openIncidents > 0 ? "warning" : "positive"} />
          <MetricCard label="MTTR (resolved)" value={`${stats.mttr} min`} icon={Timer} tone="info" />
        </div>

        {/* Service cards by category */}
        {categories.map((cat) => {
          const meta = CATEGORY_META[cat];
          const Icon = meta.icon;
          const list = services.filter((s) => s.category === cat);
          if (list.length === 0) return null;
          return (
            <Card key={cat}>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded" style={{ background: `${meta.color}20`, color: meta.color }}>
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <h2 className="text-base font-semibold">{cat}</h2>
                  <Badge variant="outline" className="ms-auto text-[10px] text-muted-foreground">
                    {list.length} service{list.length > 1 ? "s" : ""}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((svc) => (
                  <div key={svc.id} className="rounded-lg border bg-muted/20 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: STATUS_DOT[svc.status] }}
                            aria-hidden
                          />
                          <p className="truncate text-sm font-medium">{svc.name}</p>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{svc.detail}</p>
                      </div>
                      <StatusBadge tone={STATUS_TONES[svc.status]}>{svc.status}</StatusBadge>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1 text-[11px]">
                      <div className="rounded bg-background/60 px-1.5 py-1">
                        <p className="text-muted-foreground">Uptime 30d</p>
                        <p className="font-semibold">{svc.uptime30d}%</p>
                      </div>
                      <div className="rounded bg-background/60 px-1.5 py-1">
                        <p className="text-muted-foreground">Latency</p>
                        <p className="font-semibold">{svc.latencyMs > 0 ? `${svc.latencyMs}ms` : "—"}</p>
                      </div>
                      <div className="rounded bg-background/60 px-1.5 py-1">
                        <p className="text-muted-foreground">Checked</p>
                        <p className="font-semibold">
                          {new Date(svc.lastChecked).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 flex-1 text-[10px]"
                        disabled={drilling === svc.id}
                        onClick={() => runDrill(svc)}
                      >
                        <Wrench className={drilling === svc.id ? "me-1 h-3 w-3 animate-spin" : "me-1 h-3 w-3"} />
                        {drilling === svc.id ? "Drilling…" : "Drill"}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-[10px]" onClick={() => openCreateIncident(svc.name)}>
                        Log Incident
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        })}

        {/* Incident log */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Incident Log</h2>
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-emerald-600" /> {incidents.filter((i) => i.status === "resolved").length} resolved
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" /> rolling 30 days
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              columns={incidentColumns}
              data={incidents}
              rowKey={(row) => row.id}
              searchableText={(row) => `${row.id} ${row.service} ${row.summary} ${row.status}`}
              searchPlaceholder="Search incidents…"
              pageSize={6}
              emptyTitle="No incidents"
              emptyDescription="All services have been healthy for the last 30 days."
            />
            <Separator />
            <div className="px-4 py-3 text-xs text-muted-foreground">
              Health probes run every 60 seconds. Sev1 incidents page the on-call rotation immediately; all state changes and timeline updates are written to the audit log.
            </div>
          </CardContent>
        </Card>
      </PageContent>

      {/* Incident Creation Drawer */}
      <Sheet open={createOpen} onOpenChange={setCreateOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Log Operational Incident</SheetTitle>
            <SheetDescription>
              Record a service degradation or outage, update live status telemetry, and initialize an auditable incident timeline.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Affected Service</Label>
              <Select value={draftService} onValueChange={setDraftService}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {services.map((s) => (
                    <SelectItem key={s.id} value={s.name}>{s.name} ({s.category})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Severity</Label>
                <Select value={draftSeverity} onValueChange={(v) => setDraftSeverity(v as Incident["severity"])}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sev1">SEV1 — Critical Outage</SelectItem>
                    <SelectItem value="sev2">SEV2 — Major Degradation</SelectItem>
                    <SelectItem value="sev3">SEV3 — Minor / Notice</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Initial Phase</Label>
                <Select value={draftStatus} onValueChange={(v) => setDraftStatus(v as "investigating" | "identified")}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="investigating">Investigating</SelectItem>
                    <SelectItem value="identified">Identified</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Service Status Impact</Label>
              <Select value={draftImpact} onValueChange={(v) => setDraftImpact(v as "keep" | "degraded" | "down")}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="degraded">Mark service Degraded</SelectItem>
                  <SelectItem value="down">Mark service Down (Outage)</SelectItem>
                  <SelectItem value="keep">Keep current service status</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inc-summary" className="text-xs">Summary &amp; Customer Impact</Label>
              <Textarea
                id="inc-summary"
                rows={4}
                value={draftSummary}
                onChange={(e) => setDraftSummary(e.target.value)}
                placeholder="e.g. Elevated MT5 order execution latency in eu-1; investigating LP bridge feed."
              />
            </div>
          </div>
          <SheetFooter className="mt-6 flex gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateIncident}>
              <AlertTriangle className="me-1.5 h-3.5 w-3.5" /> Create Incident
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Incident Timeline Drawer */}
      <Sheet open={activeIncident !== null} onOpenChange={(o) => !o && setActiveIncidentId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {activeIncident ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2 pe-6">
                  <SheetTitle className="font-mono">{activeIncident.id}</SheetTitle>
                  <StatusBadge tone={SEVERITY_TONES[activeIncident.severity]}>
                    {activeIncident.severity.toUpperCase()}
                  </StatusBadge>
                  <StatusBadge tone={INCIDENT_TONES[activeIncident.status]}>
                    {activeIncident.status}
                  </StatusBadge>
                </div>
                <SheetDescription>
                  {activeIncident.service} · Started {new Date(activeIncident.startedAt).toLocaleString()} · Duration {activeIncident.durationMin} min
                </SheetDescription>
              </SheetHeader>
              <div className="mt-4 space-y-4">
                <div className="rounded-md border bg-muted/30 p-3 text-xs">
                  <p className="font-semibold text-foreground">Summary</p>
                  <p className="mt-1 text-muted-foreground">{activeIncident.summary}</p>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold">Incident Timeline ({activeIncident.timeline.length})</p>
                  <ol className="space-y-2.5 border-s-2 border-border ps-4">
                    {activeIncident.timeline.map((entry) => (
                      <li key={entry.id} className="relative rounded-md border bg-card p-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusBadge tone={INCIDENT_TONES[entry.status]}>{entry.status}</StatusBadge>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {new Date(entry.ts).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1.5 text-foreground">{entry.note}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">Logged by {entry.actor}</p>
                      </li>
                    ))}
                  </ol>
                </div>

                {activeIncident.status !== "resolved" ? (
                  <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs font-semibold">Post Timeline Update</p>
                    <Select value={timelineStatus} onValueChange={(v) => setTimelineStatus(v as Incident["status"])}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="investigating">Investigating</SelectItem>
                        <SelectItem value="identified">Identified</SelectItem>
                        <SelectItem value="resolved">Resolved (Close Incident)</SelectItem>
                      </SelectContent>
                    </Select>
                    <Textarea
                      rows={3}
                      value={timelineNote}
                      onChange={(e) => setTimelineNote(e.target.value)}
                      placeholder="Document root cause findings, failover actions, or resolution verification…"
                    />
                    <Button size="sm" className="w-full" onClick={handleAppendTimelineUpdate}>
                      <MessageSquarePlus className="me-1.5 h-3.5 w-3.5" />
                      {timelineStatus === "resolved" ? "Post Update & Resolve Incident" : "Post Timeline Update"}
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-md border border-emerald-500/40 bg-emerald-500/5 p-3 text-xs text-emerald-700 dark:text-emerald-400">
                    This incident is closed and archived in the operational audit trail.
                  </div>
                )}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
