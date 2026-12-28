"use client";

/**
 * Incident Control Center — operational incident lifecycle, UC-P4 provider
 * correlation, Public Status Page bridge, and cross-app banner broadcaster.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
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
import { Page, PageContent } from "@/components/platform/page";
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
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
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
  Download,
  Eye,
  Globe,
  Lock,
  Megaphone,
  MessageSquare,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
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
import { publishIncidentToStatusPage } from "@/lib/platform/enterprise-fleet-store";
import { PROVIDERS, providerById, providerName } from "@/lib/platform/provider-catalog";
import { useTenants } from "@/lib/platform/tenant-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";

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

const LADDER: Array<Exclude<Incident["severity"], "resolved">> = ["medium", "high", "critical"];

export function IncidentCenterPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const { user, router, navigate, isImpersonating } = usePlatform();
  const consoleStore = useConsoleStore();
  const operator: OperatorRef = { id: user.id, name: user.name };
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageIncidents =
    !isImpersonating && !isReadOnlyRole && can(["platform.incidents.read", "platform.emergency.manage"], user);
  const canOpenProviderRegistry = can("platform.provider-registry.read", user);
  const canOpenTenantDetail = can("platform.tenants.read", user);

  const center = useIncidentCenter();
  const incidents = useMemo(() => readIncidents(), [center]);
  const tenants = useTenants();
  const firmTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);

  const deepLinkIncidentId = router.params.incident ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(
    deepLinkIncidentId ?? incidents[0]?.id ?? null,
  );
  useEffect(() => {
    if (deepLinkIncidentId && incidents.some((i) => i.id === deepLinkIncidentId)) {
      setSelectedId(deepLinkIncidentId);
    }
  }, [deepLinkIncidentId, incidents]);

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
  const [newProviderId, setNewProviderId] = useState("none");
  const [newRunbook, setNewRunbook] = useState("RB-OPS-001");
  const [newTenantId, setNewTenantId] = useState("all");
  const [newImpact, setNewImpact] = useState("");
  const [note, setNote] = useState("");
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);

  // Global Incident Banner & Maintenance Broadcaster state
  const [broadcastSheetOpen, setBroadcastSheetOpen] = useState(false);
  const [broadcastTab, setBroadcastTab] = useState<"compose" | "history">("compose");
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

  const activeStatusBannerForSelected = useMemo(() => {
    if (!selected) return undefined;
    return globalBanners.find(
      (b) => b.active && (b.incidentId === `STATUS-${selected.id}` || b.incidentId === selected.id),
    );
  }, [globalBanners, selected]);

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

  const severityOf = (i: Incident): Incident["severity"] =>
    effectiveSeverity(i, center.overrides);

  const correlations = correlationsFor(incidents, center);
  const correlatedIds = new Set(
    correlations.flatMap((c) => c.incidents.map((i) => i.id)),
  );
  const tenantName = (id: string) => tenants.find((t) => t.id === id)?.name ?? id;

  const canEscalateEffective =
    Boolean(effective) &&
    effective!.severity !== "critical" &&
    effective!.severity !== "resolved";
  const nextEscalateSeverity: Exclude<IncidentSeverity, "resolved"> | null =
    effective && effective.severity !== "resolved" && effective.severity !== "critical"
      ? LADDER[Math.min(LADDER.indexOf(effective.severity) + 1, LADDER.length - 1)]
      : null;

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
      actor: operator.name,
      action: "console.operator_action",
      target: effective.id,
      severity: "info",
      detail: `Assigned incident ${effective.id} to ${operator.name}`,
    });
    toast({ title: "Operator assigned", description: `${effective.id} is now owned by ${operator.name}.` });
  };

  const handleEscalateExecute = (reason: string) => {
    if (!effective || !nextEscalateSeverity) return;
    setIncidentOverride(effective.id, { severity: nextEscalateSeverity });
    recordAudit({
      actor: operator.name,
      action: "console.escalate_incident",
      target: effective.id,
      severity: "critical",
      detail: `Escalated ${effective.id} to ${nextEscalateSeverity} — ${reason}`,
    });
    toast({
      title: "Incident escalated",
      description: `${effective.id} raised to ${nextEscalateSeverity}. Reason recorded.`,
      variant: "destructive",
    });
  };

  const handleResolveExecute = (reason: string) => {
    if (!effective) return;
    setIncidentOverride(effective.id, { severity: "resolved" });
    recordAudit({
      actor: operator.name,
      action: "console.resolve_incident",
      target: effective.id,
      severity: "info",
      detail: `Resolved ${effective.id} — post-incident note: ${reason}`,
    });
    toast({
      title: "Incident resolved",
      description: `${effective.id} resolved and post-incident note logged to the audit trail.`,
    });
  };

  const handleReopenIncident = () => {
    if (!effective || effective.severity !== "resolved") return;
    setIncidentOverride(effective.id, { severity: "high" });
    recordAudit({
      actor: operator.name,
      action: "console.reopen_incident",
      target: effective.id,
      severity: "warning",
      detail: `Reopened resolved incident ${effective.id} at high severity for follow-up investigation.`,
    });
    toast({
      title: "Incident reopened",
      description: `${effective.id} returned to active tracking at high severity.`,
    });
  };

  const handlePublishSelectedToStatus = () => {
    if (!effective) return;
    publishIncidentToStatusPage(
      effective.id,
      effective.title,
      effective.currentImpact,
      operator.name,
    );
    toast({
      title: `Published ${effective.id} to Status Page`,
      description: "Live banner synced to status.platform.com and dashboard headers.",
    });
  };

  const handleAddNote = () => {
    if (!effective || !note.trim()) return;
    recordAudit({
      actor: operator.name,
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
        providerId: newProviderId === "none" ? undefined : newProviderId,
        runbook: newRunbook.trim() || "RB-OPS-001",
        currentImpact: newImpact.trim() || "Investigating service degradation across impacted tenants.",
        owner: operator.name,
      },
      operator.name,
    );
    setSelectedId(created.id);
    setDeclareOpen(false);
    setNewTitle("");
    setNewImpact("");
    setNewProviderId("none");
    setNewRunbook("RB-OPS-001");
    toast({
      title: `Incident ${created.id} declared`,
      description: `${created.title} (${created.severity}) added to the live incident rail.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredIncidents,
      [
        { key: "id", header: "ID", value: (inc) => inc.id },
        { key: "title", header: "Title", value: (inc) => inc.title },
        { key: "severity", header: "Severity", value: (inc) => severityOf(inc) },
        {
          key: "owner",
          header: "Owner",
          value: (inc) => center.overrides[inc.id]?.owner ?? inc.owner,
        },
        {
          key: "provider",
          header: "Provider",
          value: (inc) => (inc.providerId ? providerName(inc.providerId) : "Internal"),
        },
        { key: "services", header: "Services", value: (inc) => inc.affectedServices.join("; ") },
        {
          key: "tenants",
          header: "Tenants",
          value: (inc) => inc.affectedTenantIds.map(tenantName).join("; "),
        },
        { key: "runbook", header: "Runbook", value: (inc) => inc.runbook },
        { key: "started", header: "Started", value: (inc) => inc.started },
        { key: "impact", header: "Impact", value: (inc) => inc.currentImpact },
      ],
      `incidents-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredIncidents.length === 0) return;
    recordAudit({
      actor: operator.name,
      action: "incidents.csv_exported",
      target: "incident-center",
      severity: "info",
      detail: `Exported ${filteredIncidents.length} incident record(s) to CSV.`,
    });
    toast({
      title: "Incident log exported",
      description: `Downloaded ${filteredIncidents.length} incident records for review.`,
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
        (inc.providerId ? providerName(inc.providerId).toLowerCase().includes(q) : false) ||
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
  const openCount = critical + high + medium;

  const hasActiveFilters = searchQuery.trim().length > 0 || severityFilter !== "all";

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
                  critical > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : openCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    critical > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : openCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {critical > 0
                  ? `${critical} critical · ${openCount} open`
                  : openCount > 0
                    ? `${openCount} active incident${openCount === 1 ? "" : "s"}`
                    : "All clear"}
              </span>
              {activeGlobalBannersCount > 0 ? (
                <Badge variant="destructive" className="text-[10px]">
                  {activeGlobalBannersCount} live banner{activeGlobalBannersCount === 1 ? "" : "s"}
                </Badge>
              ) : null}
              {!canManageIncidents ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Incident Control Center
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Track active incidents, correlate shared provider outages, bridge updates to status.platform.com, and broadcast live advisory banners.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("public-status-publisher")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Globe className="h-3.5 w-3.5" />
              Public Status
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {canManageIncidents ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setBroadcastSheetOpen(true)}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <Megaphone className="h-3.5 w-3.5 text-primary" />
                  Broadcast Banner
                  {activeGlobalBannersCount > 0 ? (
                    <Badge variant="destructive" className="ms-0.5 h-4 px-1.5 text-[10px]">
                      {activeGlobalBannersCount}
                    </Badge>
                  ) : null}
                </Button>
                <Button
                  size="sm"
                  onClick={() => setDeclareOpen(true)}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Declare Incident
                </Button>
              </>
            ) : null}
          </div>
        </header>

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
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span className="text-sm font-semibold">
                        {c.tenantIds.length} tenant{c.tenantIds.length === 1 ? "" : "s"} affected by provider {c.providerName}
                      </span>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {c.incidents.map((i) => i.id).join(" + ")}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        shared root cause in the Provider Registry
                      </span>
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
                        <Badge variant="secondary" className="text-[10px]">
                          Acknowledged by {c.ack.by}
                        </Badge>
                      ) : canManageIncidents ? (
                        <Button size="sm" className="h-7 px-2 text-[10px]" onClick={() => handleAcknowledge(c)}>
                          Acknowledge &amp; audit
                        </Button>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Incident control metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setSeverityFilter(severityFilter === "open" ? "all" : "open")}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Open Incidents</span>
                <AlertTriangle
                  className={cn(
                    "h-4 w-4 shrink-0",
                    openCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {openCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {medium} medium · {resolved} resolved
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSeverityFilter(severityFilter === "critical" ? "all" : "critical")}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Critical &amp; High</span>
                <Clock
                  className={cn(
                    "h-4 w-4 shrink-0",
                    critical > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : high > 0
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {critical} · {high}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {critical} critical · {high} high priority
              </p>
            </button>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Correlated Providers</span>
                <Radio className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {correlations.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {correlations.length === 0
                  ? "No shared-provider clusters"
                  : `${correlatedIds.size} linked open incident${correlatedIds.size === 1 ? "" : "s"}`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => canManageIncidents && setBroadcastSheetOpen(true)}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Live Global Banners</span>
                <Megaphone
                  className={cn(
                    "h-4 w-4 shrink-0",
                    activeGlobalBannersCount > 0 ? "text-primary" : "text-muted-foreground",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {activeGlobalBannersCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Active on Prop Admin &amp; Trader headers
              </p>
            </button>
          </section>

          {/* ══ ZONE 3: Unified Search & Severity Filter Bar ══ */}
          <Card className="border-border/80">
            <CardContent className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search incidents, IDs, providers…"
                  className="h-8 ps-8 pe-8 text-xs"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear incident search"
                    onClick={() => setSearchQuery("")}
                    className="absolute end-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "all", label: "All", count: incidents.length },
                    { key: "open", label: "Open", count: openCount },
                    { key: "critical", label: "Critical", count: critical },
                    { key: "high", label: "High", count: high },
                    { key: "medium", label: "Medium", count: medium },
                    { key: "resolved", label: "Resolved", count: resolved },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.key}
                    size="sm"
                    variant={severityFilter === item.key ? "default" : "outline"}
                    className="h-7 gap-1 px-2.5 text-xs tabular-nums"
                    onClick={() => setSeverityFilter(item.key)}
                  >
                    {item.label}
                    <span className="opacity-70">({item.count})</span>
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* ══ ZONE 4: Master-Detail Split ══ */}
          <div className="grid gap-4 lg:grid-cols-[1fr_1.5fr]">
            {/* Incident list */}
            <div className="space-y-2">
              {filteredIncidents.length === 0 ? (
                <Card>
                  <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                    <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-600/70" />
                    <p className="text-sm font-medium text-foreground">No matching incidents</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Clear your search query or select a different severity filter.
                    </p>
                    {hasActiveFilters ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-3 h-7 text-xs"
                        onClick={() => {
                          setSearchQuery("");
                          setSeverityFilter("all");
                        }}
                      >
                        Reset filters
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>
              ) : (
                filteredIncidents.map((inc) => {
                  const sev = severityOf(inc);
                  return (
                    <Card
                      key={inc.id}
                      role="button"
                      tabIndex={0}
                      className={cn(
                        "cursor-pointer transition hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
                      <CardContent className="p-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={severityTone(sev)}>{sev}</StatusBadge>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {inc.id}
                          </Badge>
                          {correlatedIds.has(inc.id) ? (
                            <Badge variant="outline" className="border-amber-500/60 text-[10px] text-amber-700 dark:text-amber-300">
                              correlated
                            </Badge>
                          ) : null}
                          <span className="ms-auto text-[11px] text-muted-foreground">{inc.started}</span>
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-foreground">{inc.title}</p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{inc.currentImpact}</p>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>

            {/* Incident detail */}
            {selected && effective && (
              <Card>
                <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-foreground">{effective.title}</h2>
                      <StatusBadge tone={severityTone(effective.severity)}>{effective.severity}</StatusBadge>
                      {activeStatusBannerForSelected ? (
                        <StatusBadge tone="success">On Status Page</StatusBadge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      {effective.id} · Started {effective.started}
                    </p>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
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
                      <p className="mt-1 font-medium text-foreground">{effective.affectedServices.join(", ")}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-muted-foreground">Owner</p>
                      <p className="mt-0.5 flex items-center gap-1 font-medium text-foreground">
                        <User className="h-3 w-3" />
                        {effective.owner}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-muted-foreground">Runbook</p>
                      <p className="mt-0.5 flex items-center gap-1 font-mono text-foreground">
                        <BookOpen className="h-3 w-3" />
                        {effective.runbook}
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-[11px] font-medium text-muted-foreground">Provider root cause</p>
                      {effective.providerId ? (
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 font-medium">
                          <span className="text-foreground">{providerName(effective.providerId)}</span>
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
                        <p className="mt-0.5 font-medium text-muted-foreground">
                          Not linked to a provider-registry entry
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-muted-foreground">Current impact</p>
                    <p className="mt-0.5 text-xs text-foreground">{effective.currentImpact}</p>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-muted-foreground">Related alerts</p>
                    <ul className="mt-0.5 space-y-0.5">
                      {effective.relatedAlerts.map((a) => (
                        <li key={a} className="flex items-center gap-1 text-xs text-muted-foreground">
                          <ArrowRight className="h-3 w-3 shrink-0" />
                          {a}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Operator actions */}
                  <div className="border-t pt-3">
                    {canManageIncidents ? (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="default" onClick={handleAssign}>
                          <User className="me-1 h-3 w-3" /> Assign to me
                        </Button>

                        {effective.severity === "resolved" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handleReopenIncident}
                          >
                            <RotateCcw className="me-1 h-3 w-3" /> Reopen incident
                          </Button>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!canEscalateEffective}
                              onClick={() => setEscalateOpen(true)}
                            >
                              <AlertTriangle className="me-1 h-3 w-3" />
                              {effective.severity === "critical" ? "Max severity" : "Escalate"}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-emerald-700 hover:text-emerald-700 dark:text-emerald-400"
                              onClick={() => setResolveOpen(true)}
                            >
                              <CheckCircle2 className="me-1 h-3 w-3" /> Resolve
                            </Button>
                            {!activeStatusBannerForSelected ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={handlePublishSelectedToStatus}
                              >
                                <Globe className="me-1 h-3 w-3" /> Publish to Status Page
                              </Button>
                            ) : null}
                          </>
                        )}

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => navigate("public-status-publisher")}
                        >
                          Status &amp; RCA <ArrowRight className="ms-1 h-3 w-3" />
                        </Button>
                      </div>
                    ) : (
                      <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Lock className="h-3.5 w-3.5" /> Read-only role — incident mutations require operator permissions.
                      </p>
                    )}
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
                    {canManageIncidents ? (
                      <>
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
                      </>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Escalate — 2FA + reason, audited as console.escalate_incident */}
          {effective && nextEscalateSeverity && (
            <SensitiveActionDialog
              open={escalateOpen}
              onOpenChange={setEscalateOpen}
              actionKey="console.escalate_incident"
              title={`Escalate ${effective.id}`}
              consequence={`Raises this incident one rung on the ladder to ${nextEscalateSeverity}. All operators and the on-call are paged.`}
              blastRadius={[
                "Pages the on-call operator immediately",
                "Notifies every console operator via the ops channel",
                "Adds the incident to the criticals rail on the overview",
              ]}
              beforeState={{ severity: effective.severity, status: "open" }}
              afterState={{ severity: nextEscalateSeverity, status: "escalated" }}
              detail={`Runbook ${effective.runbook} · ${effective.affectedServices.join(", ")}`}
              requireReason
              onExecute={handleEscalateExecute}
            />
          )}

          {/* Resolve — 2FA + mandatory post-incident note (CON-28) */}
          {effective && effective.severity !== "resolved" && (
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
              beforeState={{ severity: effective.severity, status: "open" }}
              afterState={{ severity: "resolved", status: "closed" }}
              detail={`Runbook ${effective.runbook} · ${effective.affectedServices.join(", ")}`}
              requireReason
              onExecute={handleResolveExecute}
            />
          )}
        </PageAsyncBoundary>
      </PageContent>

      <Sheet open={broadcastSheetOpen} onOpenChange={setBroadcastSheetOpen}>
        <SheetContent side="right" size="xl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2 text-base">
              <Megaphone className="h-4 w-4 text-primary" />
              Incident Status &amp; Maintenance Broadcaster
              {activeGlobalBannersCount > 0 ? (
                <Badge variant="destructive" className="text-[10px]">
                  {activeGlobalBannersCount} Live
                </Badge>
              ) : null}
            </SheetTitle>
            <SheetDescription>
              Publish live status banners directly to Prop Operator and Trader Portal headers via the
              cross-app broadcast bus.
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="space-y-4">
            {!canManageIncidents ? (
              <DrawerReadOnlyNotice message="Read-only mode active — publishing, resolving, or deleting global status banners is disabled." />
            ) : null}

            <Tabs
              value={broadcastTab}
              onValueChange={(v) => setBroadcastTab(v as "compose" | "history")}
              className="space-y-4"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="compose">Compose &amp; Preview</TabsTrigger>
                <TabsTrigger value="history">
                  Broadcasts ({globalBanners.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="compose" className="mt-0 space-y-4">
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
                    disabled={!canManageIncidents}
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
                  disabled={!canManageIncidents}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Category</Label>
                  <Select
                    value={bannerCategory}
                    onValueChange={(v) => setBannerCategory(v as GlobalBannerCategory)}
                    disabled={!canManageIncidents}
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
                    disabled={!canManageIncidents}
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
                    disabled={!canManageIncidents}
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
                    disabled={!canManageIncidents}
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
                  disabled={!canManageIncidents}
                />
              </div>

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
              </TabsContent>

              <TabsContent value="history" className="mt-0 space-y-2.5">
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
                          {b.active && canManageIncidents ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-6 gap-1 px-2 text-[10px] text-emerald-700 hover:text-emerald-700 dark:text-emerald-400"
                              onClick={() => handleResolveGlobalBanner(b.id, b.title)}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Resolve Banner
                            </Button>
                          ) : null}
                          {canManageIncidents ? (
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
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
              </TabsContent>
            </Tabs>
          </SheetBody>
          <SheetFooter className="sm:justify-between">
            <Button type="button" variant="outline" size="sm" onClick={() => setBroadcastSheetOpen(false)}>
              Close
            </Button>
            {broadcastTab === "compose" && canManageIncidents ? (
              <Button
                type="button"
                size="sm"
                className="gap-1.5 text-xs"
                disabled={bannerTitle.trim().length < 4 || bannerMessage.trim().length < 8}
                onClick={handlePublishGlobalBanner}
              >
                <Radio className="h-3.5 w-3.5" />
                Publish Global Banner Live
              </Button>
            ) : null}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Dialog open={declareOpen} onOpenChange={setDeclareOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Declare platform incident</DialogTitle>
            <DialogDescription>
              Creates a live incident record, enables provider correlation, and writes a Platform Audit entry.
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
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Root-cause provider</Label>
                <Select value={newProviderId} onValueChange={setNewProviderId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None / Internal</SelectItem>
                    {PROVIDERS.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inc-runbook" className="text-xs">Runbook ID</Label>
                <Input
                  id="inc-runbook"
                  value={newRunbook}
                  onChange={(e) => setNewRunbook(e.target.value)}
                  placeholder="RB-OPS-001"
                  className="h-8 font-mono text-xs"
                />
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
