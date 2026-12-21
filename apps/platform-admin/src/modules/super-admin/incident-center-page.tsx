"use client";

/**
 * Incident Control Center — research item #13.
 *
 * Lists incidents with scope, affected tenants, affected services, started,
 * current impact, owner, status, related alerts, runbook.
 *
 * Actions: open incident, assign operator, add note, escalate, resolve.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  deleteGlobalIncidentBanner,
  getGlobalIncidentsVersion,
  getPropAdminBaseUrl,
  getTraderPortalBaseUrl,
  publishGlobalIncidentBanner,
  readGlobalIncidentBanners,
  resolveGlobalIncidentBanner,
  subscribeGlobalIncidents,
  type GlobalBannerCategory,
  type GlobalBannerSeverity,
  type GlobalBannerTarget,
} from "@pfaas/platform-core";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/platform/status";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Megaphone,
  MessageSquare,
  Plus,
  Radio,
  Search,
  ShieldAlert,
  Trash2,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { recordAudit, useConsoleStore, type OperatorRef } from "@/lib/platform/console-store";
import {
  readIncidents,
  useIncidentCenter,
  setIncidentOverride,
  createIncident,
  acknowledgeCorrelation,
  correlationsFor,
  effectiveSeverity,
  type Incident,
  type IncidentSeverity,
  type Correlation,
} from "@/lib/platform/incident-center-store";
import { providerById, providerName } from "@/lib/platform/provider-catalog";
import { useTenants } from "@/lib/platform/tenant-store";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";

const severityTone = (s: Incident["severity"]) =>
  s === "critical" ? "danger" : s === "high" ? "warning" : s === "medium" ? "info" : "muted";

const providerTone = (s: string | undefined) =>
  s === "operational" ? "success" : s === "degraded" ? "warning" : "danger";

const BANNER_CATEGORY_LABELS: Record<GlobalBannerCategory, string> = {
  "lp-latency": "LP Feed Latency",
  maintenance: "Scheduled Maintenance",
  "bridge-degradation": "Bridge Degradation",
  "payout-advisory": "Payout Rail Advisory",
  security: "Security Notice",
};

const BANNER_TARGET_LABELS: Record<GlobalBannerTarget, string> = {
  all: "All Dashboards",
  "prop-admin": "Prop Operator Only",
  trader: "Trader Portal Only",
};

const BANNER_PRESETS: Array<{
  id: string;
  label: string;
  title: string;
  category: GlobalBannerCategory;
  severity: GlobalBannerSeverity;
  target: GlobalBannerTarget;
  eta: string;
  message: string;
}> = [
  {
    id: "preset-lp-latency",
    label: "LP Feed Latency",
    title: "Elevated Liquidity Provider Quote Latency",
    category: "lp-latency",
    severity: "warning",
    target: "all",
    eta: "~25 mins",
    message:
      "Primary FX & XAUUSD liquidity feeds in LD4 are experiencing +180ms quote jitter. Risk engine drawdown checks have widened slippage buffers while failover completes.",
  },
  {
    id: "preset-bridge-maintenance",
    label: "Scheduled Bridge Maintenance",
    title: "Scheduled MT5 & cTrader Bridge Maintenance",
    category: "maintenance",
    severity: "info",
    target: "all",
    eta: "Sat 22:00–22:30 UTC",
    message:
      "Rolling zero-downtime upgrade on broker bridge nodes Saturday 22:00–22:30 UTC. Open positions and equity snapshots remain protected; expect brief reconnects.",
  },
  {
    id: "preset-payout-advisory",
    label: "Payout Rail Advisory",
    title: "USDT-TRC20 & Rise Settlement Delay Advisory",
    category: "payout-advisory",
    severity: "warning",
    target: "prop-admin",
    eta: "~2 hours",
    message:
      "Upstream payout rail confirmations are queuing 15–30 minutes longer than normal. Hold manual retries — automated reconciliation is actively clearing batches.",
  },
];

export function IncidentCenterPage() {
  // Async seam (frontend-first): hydrate via the mock layer so the
  // loading skeleton + error/retry states are exercised; local
  // interactive state below stays authoritative once loaded.
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const { user, navigate } = usePlatform();
  const consoleStore = useConsoleStore();
  const operator: OperatorRef = { id: user.id, name: user.name };
  const canOpenProviderRegistry = can("platform.provider-registry.read", user);
  const canOpenTenantDetail = can("platform.tenants.read", user);

  const center = useIncidentCenter();
  const incidents = useMemo(() => readIncidents(), [center]);
  const tenants = useTenants();
  const firmTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);

  const [selectedId, setSelectedId] = useState<string | null>(incidents[0]?.id ?? null);
  const selected = useMemo(
    () => incidents.find((i) => i.id === selectedId) ?? incidents[0] ?? null,
    [incidents, selectedId],
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"all" | "open" | IncidentSeverity>("all");
  const [declareOpen, setDeclareOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSeverity, setNewSeverity] = useState<Exclude<IncidentSeverity, "resolved">>("high");
  const [newService, setNewService] = useState("mt5-bridge");
  const [newTenantId, setNewTenantId] = useState("all");
  const [newImpact, setNewImpact] = useState("");
  const [note, setNote] = useState("");
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);

  // Global Incident Banner & Maintenance Broadcaster state
  const [broadcastSheetOpen, setBroadcastSheetOpen] = useState(false);
  const [bannerTitle, setBannerTitle] = useState("");
  const [bannerCategory, setBannerCategory] = useState<GlobalBannerCategory>("lp-latency");
  const [bannerSeverity, setBannerSeverity] = useState<GlobalBannerSeverity>("warning");
  const [bannerTarget, setBannerTarget] = useState<GlobalBannerTarget>("all");
  const [bannerEta, setBannerEta] = useState("");
  const [bannerMessage, setBannerMessage] = useState("");
  const [showCrossAppPreview, setShowCrossAppPreview] = useState(true);

  const globalBannersVersion = useSyncExternalStore(
    subscribeGlobalIncidents,
    getGlobalIncidentsVersion,
    () => 0,
  );
  const globalBanners = useMemo(() => {
    void globalBannersVersion;
    return readGlobalIncidentBanners();
  }, [globalBannersVersion]);
  const activeGlobalBannersCount = globalBanners.filter((b) => b.active).length;

  const applyBannerPreset = (preset: (typeof BANNER_PRESETS)[number]) => {
    setBannerTitle(preset.title);
    setBannerCategory(preset.category);
    setBannerSeverity(preset.severity);
    setBannerTarget(preset.target);
    setBannerEta(preset.eta);
    setBannerMessage(preset.message);
  };

  const handlePublishGlobalBanner = () => {
    const cleanTitle = bannerTitle.trim();
    const cleanMsg = bannerMessage.trim();
    if (cleanTitle.length < 4 || cleanMsg.length < 8) return;
    const created = publishGlobalIncidentBanner({
      title: cleanTitle,
      category: bannerCategory,
      severity: bannerSeverity,
      target: bannerTarget,
      eta: bannerEta.trim() || undefined,
      message: cleanMsg,
      incidentId: effective?.id,
      publishedBy: user.name,
    });
    recordAudit({
      actor: user.name,
      action: "console.global_banner_published",
      target: created.id,
      severity: bannerSeverity === "critical" ? "critical" : "warning",
      detail: `Broadcast global status banner "${created.title}" (${BANNER_CATEGORY_LABELS[bannerCategory]} · ${BANNER_TARGET_LABELS[bannerTarget]})`,
    });
    toast({
      title: "Global status banner published",
      description: `Live on ${BANNER_TARGET_LABELS[bannerTarget]} — "${created.title}".`,
    });
    setBannerTitle("");
    setBannerEta("");
    setBannerMessage("");
  };

  const handleResolveGlobalBanner = (bannerId: string, title: string) => {
    resolveGlobalIncidentBanner(bannerId);
    recordAudit({
      actor: user.name,
      action: "console.global_banner_resolved",
      target: bannerId,
      severity: "info",
      detail: `Resolved global status banner "${title}"`,
    });
    toast({
      title: "Global banner resolved",
      description: `"${title}" has been cleared from active dashboard headers.`,
    });
  };

  const handleDeleteGlobalBanner = (bannerId: string, title: string) => {
    deleteGlobalIncidentBanner(bannerId);
    toast({
      title: "Broadcast removed",
      description: `Deleted "${title}" from broadcast history.`,
    });
  };

  const effective: Incident | null = selected
    ? { ...selected, ...center.overrides[selected.id] }
    : null;
  const incidentNotes = effective
    ? consoleStore.audit.filter(
        (a) => a.target === effective.id && (a.detail ?? "").startsWith(`Note on ${effective.id}:`),
      )
    : [];

  // Escalation ladder (docs/21 CON-15 incident ladder).
  const LADDER: Array<Incident["severity"]> = ["medium", "high", "critical"];

  const severityOf = (i: Incident): Incident["severity"] =>
    effectiveSeverity(i, center.overrides);

  // UC-P4 — open incidents grouped by provider-registry root cause;
  // the banner, the "correlated" chips and the tenant deep-links below
  // all derive from these groups.
  const correlations = correlationsFor(incidents, center);
  const correlatedIds = new Set(
    correlations.flatMap((c) => c.incidents.map((i) => i.id)),
  );
  const tenantName = (id: string) => tenants.find((t) => t.id === id)?.name ?? id;

  const handleAcknowledge = (c: Correlation) => {
    acknowledgeCorrelation(
      {
        providerId: c.providerId,
        providerName: c.providerName,
        incidentIds: c.incidents.map((i) => i.id),
        tenantCount: c.tenantIds.length,
      },
      user.name,
    );
    toast({
      title: "Correlation acknowledged",
      description: `${c.providerName} — ${c.tenantIds.length} tenants correlated. Audit row recorded.`,
    });
  };

  const handleAssign = () => {
    if (!effective) return;
    setIncidentOverride(effective.id, { owner: user.name });
    recordAudit({
      actor: user.name,
      action: "console.operator_action",
      target: effective.id,
      severity: "info",
      detail: `Assigned incident ${effective.id} to ${user.name}`,
    });
    toast({ title: "Operator assigned", description: `${effective.id} is now owned by ${user.name}.` });
  };

  const handleEscalateExecute = (reason: string) => {
    if (!effective) return;
    const idx = LADDER.indexOf(effective.severity);
    const next = LADDER[Math.min(idx + 1, LADDER.length - 1)];
    setIncidentOverride(effective.id, { severity: next });
    recordAudit({
      actor: user.name,
      action: "console.escalate_incident",
      target: effective.id,
      severity: "critical",
      detail: `Escalated ${effective.id} to ${next} — ${reason}`,
    });
    toast({ title: "Incident escalated", description: `${effective.id} raised to ${next}. Reason recorded.`, variant: "destructive" });
  };

  const handleResolveExecute = (reason: string) => {
    if (!effective) return;
    setIncidentOverride(effective.id, { severity: "resolved" });
    recordAudit({
      actor: user.name,
      action: "console.resolve_incident",
      target: effective.id,
      severity: "info",
      detail: `Resolved ${effective.id} — post-incident note: ${reason}`,
    });
    toast({ title: "Incident resolved", description: `${effective.id} resolved and post-incident note logged to the audit trail.` });
  };

  const handleAddNote = () => {
    if (!effective || !note.trim()) return;
    recordAudit({
      actor: user.name,
      action: "console.operator_action",
      target: effective.id,
      severity: "info",
      detail: `Note on ${effective.id}: ${note.trim()}`,
    });
    toast({ title: "Note added", description: `Note on ${effective.id} logged to the audit trail.` });
    setNote("");
  };

  const handleDeclareIncident = () => {
    if (newTitle.trim().length < 4) return;
    const affectedTenantIds =
      newTenantId === "all"
        ? firmTenants.slice(0, 3).map((t) => t.id)
        : [newTenantId];
    const created = createIncident(
      {
        title: newTitle.trim(),
        severity: newSeverity,
        affectedTenantIds,
        affectedServices: [newService],
        currentImpact: newImpact.trim() || "Investigating service degradation across impacted tenants.",
        owner: user.name,
      },
      user.name,
    );
    setSelectedId(created.id);
    setDeclareOpen(false);
    setNewTitle("");
    setNewImpact("");
    toast({
      title: `Incident ${created.id} declared`,
      description: `${created.title} (${created.severity}) added to the live incident rail.`,
    });
  };

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((inc) => {
      const sev = severityOf(inc);
      if (severityFilter === "open" && sev === "resolved") return false;
      if (severityFilter !== "all" && severityFilter !== "open" && sev !== severityFilter) return false;
      if (!q) return true;
      return (
        inc.title.toLowerCase().includes(q) ||
        inc.id.toLowerCase().includes(q) ||
        inc.currentImpact.toLowerCase().includes(q) ||
        inc.affectedServices.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [incidents, searchQuery, severityFilter, center.overrides]);

  const countBy = (sev: Incident["severity"]) =>
    incidents.filter((i) => severityOf(i) === sev).length;
  const critical = countBy("critical");
  const high = countBy("high");
  const medium = countBy("medium");
  const resolved = countBy("resolved");

  return (
    <Page>
      <PageHeader
        title="Incident Control Center"
        description="Active and resolved incidents. Each item links to the affected service, tenants, and runbook."
        icon={ShieldAlert}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setBroadcastSheetOpen(true)}
              className="h-8 gap-1.5 text-xs"
            >
              <Megaphone className="h-3.5 w-3.5 text-primary" />
              Broadcast Global Banner
              {activeGlobalBannersCount > 0 ? (
                <Badge variant="destructive" className="ms-0.5 h-4 px-1.5 text-[10px]">
                  {activeGlobalBannersCount}
                </Badge>
              ) : null}
            </Button>
            <Button size="sm" onClick={() => setDeclareOpen(true)} className="h-8 gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" /> Declare Incident
            </Button>
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading incidents…"
        >
        {/* UC-P4 — cross-tenant correlation banner (provider root cause) */}
        {correlations.length > 0 && (
          <div className="space-y-2">
            {correlations.map((c) => (
              <Card key={c.providerId} className="border-amber-500/40 bg-amber-500/5">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    <span className="text-sm font-semibold">
                      {c.tenantIds.length} tenant{c.tenantIds.length === 1 ? "" : "s"} affected by provider {c.providerName}
                    </span>
                    <Badge variant="outline" className="text-[10px]">{c.incidents.map((i) => i.id).join(" + ")}</Badge>
                    <span className="text-xs text-muted-foreground">shared root cause in the Provider Registry</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.tenantIds.map((id) =>
                      canOpenTenantDetail ? (
                        <Button
                          key={id}
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11px]"
                          onClick={() => navigate("tenant-detail", { id, tab: "incidents" })}
                          title={`Open ${tenantName(id)} — Incidents tab`}
                        >
                          {tenantName(id)} <ArrowRight className="h-3 w-3" />
                        </Button>
                      ) : (
                        <Badge key={id} variant="outline" className="text-[11px]">
                          {tenantName(id)}
                        </Badge>
                      ),
                    )}
                    {c.ack ? (
                      <Badge variant="secondary" className="text-[10px]">Acknowledged by {c.ack.by}</Badge>
                    ) : (
                      <Button size="sm" className="h-7 px-2 text-[10px]" onClick={() => handleAcknowledge(c)}>
                        Acknowledge &amp; audit
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Critical" value={critical} icon={AlertTriangle} tone={critical > 0 ? "negative" : "positive"} onClick={() => setSeverityFilter(severityFilter === "critical" ? "all" : "critical")} />
          <MetricCard label="High" value={high} icon={AlertTriangle} tone={high > 0 ? "warning" : "positive"} onClick={() => setSeverityFilter(severityFilter === "high" ? "all" : "high")} />
          <MetricCard label="Medium" value={medium} icon={Clock} tone={medium > 0 ? "warning" : "positive"} onClick={() => setSeverityFilter(severityFilter === "medium" ? "all" : "medium")} />
          <MetricCard label="Resolved (24h)" value={resolved} icon={CheckCircle2} tone="positive" onClick={() => setSeverityFilter(severityFilter === "resolved" ? "all" : "resolved")} />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search incidents, IDs, or services…"
              className="h-8 ps-8 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(["all", "open", "critical", "high", "medium", "resolved"] as const).map((sev) => (
              <Button
                key={sev}
                size="sm"
                variant={severityFilter === sev ? "default" : "outline"}
                className="h-7 px-2.5 text-xs capitalize"
                onClick={() => setSeverityFilter(sev)}
              >
                {sev}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_1.5fr]">
          {/* Incident list */}
          <div className="space-y-2">
            {filteredIncidents.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-xs text-muted-foreground">
                  No incidents match the current filter.
                </CardContent>
              </Card>
            ) : filteredIncidents.map((inc) => {
              const sev = severityOf(inc);
              return (
                <Card
                  key={inc.id}
                  role="button"
                  tabIndex={0}
                  className={cn(
                    "cursor-pointer transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected?.id === inc.id && "ring-2 ring-primary",
                    sev === "critical" && "border-rose-500/40",
                    sev === "high" && "border-amber-500/40",
                  )}
                  onClick={() => setSelectedId(inc.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(inc.id);
                    }
                  }}
                >
                  <CardContent className="p-3">
                    <div className="flex items-center gap-2">
                      <StatusBadge tone={severityTone(sev)}>{sev}</StatusBadge>
                      <Badge variant="outline" className="text-[10px]">{inc.id}</Badge>
                      {correlatedIds.has(inc.id) ? (
                        <Badge variant="outline" className="border-amber-500/60 text-[10px] text-amber-700">correlated</Badge>
                      ) : null}
                      <span className="text-[10px] text-muted-foreground">{inc.started}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium">{inc.title}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{inc.currentImpact}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Incident detail */}
          {selected && effective && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{effective.title}</h3>
                    <StatusBadge tone={severityTone(effective.severity)}>{effective.severity}</StatusBadge>
                  </div>
                  <p className="text-xs text-muted-foreground">{effective.id} · Started {effective.started}</p>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-[11px] font-medium text-muted-foreground">Affected firms</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {effective.affectedTenantIds.map((tid) =>
                        canOpenTenantDetail ? (
                          <button
                            key={tid}
                            type="button"
                            onClick={() => navigate("tenant-detail", { id: tid, tab: "incidents" })}
                            className="inline-flex items-center gap-1 rounded border bg-muted/40 px-1.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                          >
                            {tenantName(tid)} <ArrowRight className="h-2.5 w-2.5" />
                          </button>
                        ) : (
                          <span
                            key={tid}
                            className="inline-flex items-center rounded border bg-muted/40 px-1.5 py-0.5 text-[11px] font-medium text-foreground"
                          >
                            {tenantName(tid)}
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-muted-foreground">Affected services</p>
                    <p className="mt-1 font-medium">{effective.affectedServices.join(", ")}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-muted-foreground">Owner</p>
                    <p className="mt-0.5 flex items-center gap-1 font-medium"><User className="h-3 w-3" />{effective.owner}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-muted-foreground">Runbook</p>
                    <p className="mt-0.5 flex items-center gap-1 font-mono"><BookOpen className="h-3 w-3" />{effective.runbook}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[11px] font-medium text-muted-foreground">Provider root cause</p>
                    {effective.providerId ? (
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-medium">
                        <span>{providerName(effective.providerId)}</span>
                        {providerById(effective.providerId) ? (
                          <StatusBadge tone={providerTone(providerById(effective.providerId)?.status)}>
                            {providerById(effective.providerId)?.status}
                          </StatusBadge>
                        ) : null}
                        {canOpenProviderRegistry ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 gap-1 px-1.5 text-[11px]"
                            onClick={() => navigate("provider-registry", { provider: effective.providerId! })}
                          >
                            Open Registry <ArrowRight className="h-3 w-3" />
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <p className="mt-0.5 font-medium text-muted-foreground">Not linked to a provider-registry entry</p>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">Current impact</p>
                  <p className="mt-0.5 text-xs">{effective.currentImpact}</p>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">Related alerts</p>
                  <ul className="mt-0.5 space-y-0.5">
                    {effective.relatedAlerts.map((a) => (
                      <li key={a} className="flex items-center gap-1 text-xs text-muted-foreground">
                        <ArrowRight className="h-3 w-3" />{a}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Operator actions */}
                <div className="border-t pt-3">
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="default" onClick={handleAssign}>
                      <User className="me-1 h-3 w-3" /> Assign to me
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEscalateOpen(true)}>
                      <AlertTriangle className="me-1 h-3 w-3" /> Escalate
                    </Button>
                    {effective.severity !== "resolved" && (
                      <Button size="sm" variant="outline" className="text-emerald-700 hover:text-emerald-700" onClick={() => setResolveOpen(true)}>
                        <CheckCircle2 className="me-1 h-3 w-3" /> Resolve
                      </Button>
                    )}
                  </div>
                </div>

                {/* Operator notes */}
                <div className="space-y-2 border-t pt-3">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Operator notes ({incidentNotes.length})
                  </p>
                  {incidentNotes.length > 0 && (
                    <ul className="space-y-1.5">
                      {incidentNotes.map((entry) => (
                        <li key={entry.id} className="rounded-md border bg-muted/30 p-2 text-xs">
                          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                            <span className="font-medium text-foreground">{entry.actor}</span>
                            <span className="tabular-nums">{new Date(entry.at).toLocaleString()}</span>
                          </div>
                          <p className="mt-0.5 text-foreground">
                            {(entry.detail ?? "").replace(`Note on ${effective.id}: `, "")}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Textarea
                    placeholder="Add an incident note (visible to all operators, audited)…"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={2}
                    className="text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!note.trim()}
                    onClick={handleAddNote}
                  >
                    <MessageSquare className="me-1 h-3 w-3" /> Add note
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Escalate — 2FA + reason, audited as console.escalate_incident */}
        {effective && (
          <SensitiveActionDialog
            open={escalateOpen}
            onOpenChange={setEscalateOpen}
            actionKey="console.escalate_incident"
            title={`Escalate ${effective.id}`}
            consequence={`Raises this incident one rung on the ladder to ${LADDER[Math.min(LADDER.indexOf(effective.severity) + 1, LADDER.length - 1)]}. All operators and the on-call are paged.`}
            blastRadius={[
              "Pages the on-call operator immediately",
              "Notifies every console operator via the ops channel",
              "Adds the incident to the criticals rail on the overview",
            ]}
            detail={`Runbook ${effective.runbook} · ${effective.affectedServices.join(", ")}`}
            requireReason
            onExecute={handleEscalateExecute}
          />
        )}

        {/* Resolve — 2FA + mandatory post-incident note (CON-28) */}
        {effective && (
          <SensitiveActionDialog
            open={resolveOpen}
            onOpenChange={setResolveOpen}
            actionKey="console.resolve_incident"
            title={`Resolve ${effective.id}`}
            consequence="Marks the incident resolved and files a post-incident note to the audit trail. Monitoring stays on for recurrence."
            blastRadius={[
              "Removes the incident from the active rail",
              "Files a mandatory post-incident note to the audit trail",
              "Alerts linked to this incident stop firing",
            ]}
            detail={`Runbook ${effective.runbook} · ${effective.affectedServices.join(", ")}`}
            requireReason
            onExecute={handleResolveExecute}
          />
        )}
        </PageAsyncBoundary>
      </PageContent>

      <Sheet open={broadcastSheetOpen} onOpenChange={setBroadcastSheetOpen}>
        <SheetContent side="right" className="flex w-full flex-col overflow-y-auto sm:max-w-lg">
          <SheetHeader className="pb-3">
            <SheetTitle className="flex items-center gap-2 text-base">
              <Megaphone className="h-4 w-4 text-primary" />
              Incident Status &amp; Maintenance Broadcaster
            </SheetTitle>
            <SheetDescription className="text-xs">
              Publish live status banners directly to Prop Operator and Trader Portal headers via the
              cross-app broadcast bus.
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-4 py-2">
            {/* Quick-Fill Presets */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                Quick-fill presets
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {BANNER_PRESETS.map((preset) => (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-2.5 text-[11px]"
                    onClick={() => applyBannerPreset(preset)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>

            <Separator />

            {/* Broadcast Composer Form */}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="broadcast-title" className="text-xs">
                  Banner Title
                </Label>
                <Input
                  id="broadcast-title"
                  value={bannerTitle}
                  onChange={(e) => setBannerTitle(e.target.value)}
                  placeholder="e.g. Elevated LP Feed Latency on LD4"
                  className="h-8 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Category</Label>
                  <Select
                    value={bannerCategory}
                    onValueChange={(v) => setBannerCategory(v as GlobalBannerCategory)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="lp-latency">LP Feed Latency</SelectItem>
                      <SelectItem value="maintenance">Scheduled Maintenance</SelectItem>
                      <SelectItem value="bridge-degradation">Bridge Degradation</SelectItem>
                      <SelectItem value="payout-advisory">Payout Rail Advisory</SelectItem>
                      <SelectItem value="security">Security Notice</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Severity</Label>
                  <Select
                    value={bannerSeverity}
                    onValueChange={(v) => setBannerSeverity(v as GlobalBannerSeverity)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="info">Info</SelectItem>
                      <SelectItem value="warning">Warning</SelectItem>
                      <SelectItem value="critical">Critical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Target Surfaces</Label>
                  <Select
                    value={bannerTarget}
                    onValueChange={(v) => setBannerTarget(v as GlobalBannerTarget)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Dashboards</SelectItem>
                      <SelectItem value="prop-admin">Prop Operator Only</SelectItem>
                      <SelectItem value="trader">Trader Portal Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="broadcast-eta" className="text-xs">
                    Estimated Resolution / ETA (optional)
                  </Label>
                  <Input
                    id="broadcast-eta"
                    value={bannerEta}
                    onChange={(e) => setBannerEta(e.target.value)}
                    placeholder="e.g. Sat 22:30 UTC"
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="broadcast-message" className="text-xs">
                  Advisory Message
                </Label>
                <Textarea
                  id="broadcast-message"
                  value={bannerMessage}
                  onChange={(e) => setBannerMessage(e.target.value)}
                  placeholder="Describe the impact, affected rails, and guidance for firm operators or traders…"
                  rows={3}
                  className="text-xs"
                />
              </div>

              <Button
                type="button"
                size="sm"
                className="w-full gap-1.5 text-xs"
                disabled={bannerTitle.trim().length < 4 || bannerMessage.trim().length < 8}
                onClick={handlePublishGlobalBanner}
              >
                <Radio className="h-3.5 w-3.5" />
                Publish Global Banner Live
              </Button>

              {/* Cross-App Incident Banner Sync Preview */}
              <div className="rounded-lg border bg-muted/20 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="cross-app-banner-preview"
                    className="flex items-center gap-1.5 text-xs font-medium cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5 text-primary" />
                    Preview Live Banner in Tenant &amp; Trader Apps
                  </Label>
                  <Switch
                    id="cross-app-banner-preview"
                    checked={showCrossAppPreview}
                    onCheckedChange={setShowCrossAppPreview}
                  />
                </div>

                {showCrossAppPreview && (() => {
                  const activeFallback = globalBanners.find((b) => b.active);
                  const previewTitle =
                    bannerTitle.trim() || activeFallback?.title || "Elevated LP Feed Latency on LD4";
                  const previewMsg =
                    bannerMessage.trim() ||
                    activeFallback?.message ||
                    "Type an advisory message or select a preset above to preview how the live status bar renders in Prop Admin and Trader Portal.";
                  const previewSev: GlobalBannerSeverity =
                    bannerTitle.trim() ? bannerSeverity : activeFallback?.severity ?? bannerSeverity;
                  const previewCat: GlobalBannerCategory =
                    bannerTitle.trim() ? bannerCategory : activeFallback?.category ?? bannerCategory;
                  const previewTarget: GlobalBannerTarget =
                    bannerTitle.trim() ? bannerTarget : activeFallback?.target ?? bannerTarget;
                  const previewEta = bannerTitle.trim() ? bannerEta.trim() : activeFallback?.eta;
                  const barTone =
                    previewSev === "critical"
                      ? "border-rose-500/50 bg-rose-600 text-white"
                      : previewSev === "warning"
                        ? "border-amber-500/50 bg-amber-500/15 text-amber-950 dark:text-amber-100"
                        : "border-sky-500/40 bg-sky-500/10 text-sky-950 dark:text-sky-100";
                  const showProp = previewTarget === "all" || previewTarget === "prop-admin";
                  const showTrader = previewTarget === "all" || previewTarget === "trader";

                  return (
                    <div className="space-y-2 pt-1">
                      {showProp && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="font-medium text-foreground">
                              Prop Firm Operator Header
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 px-1.5 text-[11px] gap-1"
                              onClick={() => {
                                const url = getPropAdminBaseUrl();
                                void navigator.clipboard?.writeText(url);
                                toast({ title: "Operator URL copied", description: url });
                              }}
                            >
                              Copy URL <Copy className="h-3 w-3" />
                            </Button>
                          </div>
                          <div className={cn("rounded-md border px-2.5 py-2 text-[11px]", barTone)}>
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                              <span className="rounded bg-black/15 px-1.5 py-0.5 text-[10px]">
                                {BANNER_CATEGORY_LABELS[previewCat]}
                              </span>
                              <span>{previewTitle}</span>
                              {previewEta && (
                                <span className="ms-auto text-[10px] opacity-85">ETA: {previewEta}</span>
                              )}
                            </div>
                            <p className="mt-1 text-[11px] opacity-90 line-clamp-2">{previewMsg}</p>
                          </div>
                        </div>
                      )}

                      {showTrader && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="font-medium text-foreground">
                              Trader Portal &amp; Terminal Header
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 px-1.5 text-[11px] gap-1"
                              onClick={() => {
                                const url = `${getTraderPortalBaseUrl()}/web-terminal`;
                                void navigator.clipboard?.writeText(url);
                                toast({ title: "Terminal URL copied", description: url });
                              }}
                            >
                              Copy URL <Copy className="h-3 w-3" />
                            </Button>
                          </div>
                          <div className={cn("rounded-md border px-2.5 py-2 text-[11px]", barTone)}>
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                              <span className="rounded bg-black/15 px-1.5 py-0.5 text-[10px]">
                                {BANNER_CATEGORY_LABELS[previewCat]}
                              </span>
                              <span>{previewTitle}</span>
                              {previewSev === "info" ? (
                                <span className="ms-auto text-[10px] opacity-80">Dismissible</span>
                              ) : (
                                <span className="ms-auto text-[10px] opacity-80">Pinned until resolved</span>
                              )}
                            </div>
                            <p className="mt-1 text-[11px] opacity-90 line-clamp-2">{previewMsg}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            <Separator />

            {/* Live Active & Past Broadcasts */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold">
                  Active &amp; Past Broadcasts ({globalBanners.length})
                </p>
                <Badge variant={activeGlobalBannersCount > 0 ? "destructive" : "secondary"} className="text-[10px]">
                  {activeGlobalBannersCount} Live
                </Badge>
              </div>

              {globalBanners.length === 0 ? (
                <p className="rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground">
                  No global broadcasts on file.
                </p>
              ) : (
                <div className="space-y-2">
                  {globalBanners.map((b) => (
                    <div
                      key={b.id}
                      className={cn(
                        "rounded-lg border p-3 text-xs space-y-2",
                        b.active
                          ? b.severity === "critical"
                            ? "border-rose-500/50 bg-rose-50/40 dark:bg-rose-950/20"
                            : b.severity === "warning"
                              ? "border-amber-500/50 bg-amber-50/40 dark:bg-amber-950/20"
                              : "border-primary/40 bg-primary/5"
                          : "bg-muted/20 opacity-80",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              tone={
                                b.active
                                  ? b.severity === "critical"
                                    ? "danger"
                                    : b.severity === "warning"
                                      ? "warning"
                                      : "info"
                                  : "success"
                              }
                            >
                              {b.active ? `LIVE · ${b.severity}` : "resolved"}
                            </StatusBadge>
                            <Badge variant="outline" className="text-[10px]">
                              {BANNER_CATEGORY_LABELS[b.category]}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px]">
                              {BANNER_TARGET_LABELS[b.target]}
                            </Badge>
                          </div>
                          <p className="font-semibold text-foreground">{b.title}</p>
                        </div>
                      </div>

                      <p className="leading-relaxed text-muted-foreground">{b.message}</p>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[10px] text-muted-foreground">
                        <span>
                          By {b.publishedBy} · {new Date(b.publishedAt).toLocaleString()}
                          {b.eta ? ` · ETA ${b.eta}` : ""}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {b.active ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-6 gap-1 px-2 text-[10px] text-emerald-700 hover:text-emerald-700"
                              onClick={() => handleResolveGlobalBanner(b.id, b.title)}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Resolve Banner
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 gap-1 px-2 text-[10px] text-rose-600 hover:text-rose-600"
                            onClick={() => handleDeleteGlobalBanner(b.id, b.title)}
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={declareOpen} onOpenChange={setDeclareOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Declare platform incident</DialogTitle>
            <DialogDescription>
              Creates a live incident record, notifies the overview rail, and writes a Platform Audit entry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="inc-title" className="text-xs">Incident title</Label>
              <Input
                id="inc-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Elevated payout webhook timeouts"
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Severity</Label>
                <Select
                  value={newSeverity}
                  onValueChange={(v) => setNewSeverity(v as Exclude<IncidentSeverity, "resolved">)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="critical">Critical</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Affected service</Label>
                <Select value={newService} onValueChange={setNewService}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mt5-bridge">mt5-bridge</SelectItem>
                    <SelectItem value="api-gateway">api-gateway</SelectItem>
                    <SelectItem value="payment-processor">payment-processor</SelectItem>
                    <SelectItem value="notification-service">notification-service</SelectItem>
                    <SelectItem value="kyc-provider">kyc-provider</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Impacted tenant scope</Label>
              <Select value={newTenantId} onValueChange={setNewTenantId}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Fleet-wide ({firmTenants.length} firms)</SelectItem>
                  {firmTenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inc-impact" className="text-xs">Current customer impact</Label>
              <Textarea
                id="inc-impact"
                value={newImpact}
                onChange={(e) => setNewImpact(e.target.value)}
                placeholder="Describe observable symptoms, latency, or impacted workflows…"
                rows={3}
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDeclareOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={newTitle.trim().length < 4} onClick={handleDeclareIncident}>
              Declare incident
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
