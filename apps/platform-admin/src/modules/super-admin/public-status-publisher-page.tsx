"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  getGlobalIncidentsVersion,
  readGlobalIncidentBanners,
  resolveGlobalIncidentBanner,
  subscribeGlobalIncidents,
} from "@pfaas/platform-core";
import {
  Activity,
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Lock,
  Megaphone,
  RotateCcw,
  Search,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import {
  effectiveSeverity,
  readIncidents,
  useIncidentCenter,
} from "@/lib/platform/incident-center-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  publishIncidentToStatusPage,
  publishRcaPostMortem,
  restoreAllStatusComponents,
  scheduleMaintenanceWindow,
  updatePublicStatusComponent,
  useEnterpriseFleet,
  type MaintenanceWindow,
  type PublicStatusComponent,
  type RcaPostMortem,
} from "@/lib/platform/enterprise-fleet-store";

function compTone(s: PublicStatusComponent["status"]) {
  if (s === "operational") return "success" as const;
  if (s === "degraded" || s === "maintenance") return "warning" as const;
  return "danger" as const;
}

function getDefaultMaintenanceWindowUtc(): { start: string; end: string } {
  const start = new Date();
  start.setUTCMinutes(0, 0, 0);
  start.setUTCHours(start.getUTCHours() + 2);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return {
    start: start.toISOString().replace(".000Z", "Z"),
    end: end.toISOString().replace(".000Z", "Z"),
  };
}

function parseUtcIso(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ts = Date.parse(trimmed);
  return Number.isNaN(ts) ? null : ts;
}

export function PublicStatusPublisherPage() {
  const { user, navigate } = usePlatform();
  const incidentCenter = useIncidentCenter();
  const { statusComponents, maintenanceWindows, rcaReports } = useEnterpriseFleet();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageStatus =
    !isReadOnlyRole &&
    can(["platform.incidents.read", "platform.config.manage", "platform.emergency.manage"], user);

  const globalBannersVersion = useSyncExternalStore(
    subscribeGlobalIncidents,
    getGlobalIncidentsVersion,
    () => 0,
  );
  const globalBanners = useMemo(() => {
    void globalBannersVersion;
    return readGlobalIncidentBanners();
  }, [globalBannersVersion]);
  const activeGlobalBanners = useMemo(
    () => globalBanners.filter((b) => b.active),
    [globalBanners],
  );
  const activeStatusBannerByIncId = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of activeGlobalBanners) {
      if (b.incidentId?.startsWith("STATUS-")) {
        map.set(b.incidentId.slice("STATUS-".length), b.id);
      } else if (b.incidentId) {
        map.set(b.incidentId, b.id);
      }
    }
    return map;
  }, [activeGlobalBanners]);

  const [maintDialogOpen, setMaintDialogOpen] = useState(false);
  const [rcaDialogOpen, setRcaDialogOpen] = useState(false);

  const [componentQuery, setComponentQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState<"all" | PublicStatusComponent["group"]>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "impacted" | "operational">("all");

  const [maintTitle, setMaintTitle] = useState("");
  const [maintComp, setMaintComp] = useState(
    statusComponents[0]?.name ?? "MT5 / TradeLocker Execution Bridges",
  );
  const [maintStart, setMaintStart] = useState(() => getDefaultMaintenanceWindowUtc().start);
  const [maintEnd, setMaintEnd] = useState(() => getDefaultMaintenanceWindowUtc().end);
  const [maintImpact, setMaintImpact] = useState<MaintenanceWindow["impact"]>("brief_interruption");

  const allIncidents = useMemo(() => readIncidents(), [incidentCenter]);
  const openIncidents = useMemo(
    () =>
      allIncidents.filter(
        (inc) => effectiveSeverity(inc, incidentCenter.overrides) !== "resolved",
      ),
    [allIncidents, incidentCenter.overrides],
  );

  const [rcaIncidentId, setRcaIncidentId] = useState<string>(allIncidents[0]?.id ?? "INC-001");
  const [rcaTitle, setRcaTitle] = useState("");
  const [rcaRootCause, setRcaRootCause] = useState("");
  const [rcaImpact, setRcaImpact] = useState("");
  const [rcaActions, setRcaActions] = useState("");

  const operationalCount = statusComponents.filter((c) => c.status === "operational").length;
  const impactedCount = statusComponents.length - operationalCount;

  const overallStatus = useMemo<{
    label: string;
    short: string;
    tone: "success" | "warning" | "danger" | "info";
  }>(() => {
    if (statusComponents.some((c) => c.status === "major_outage")) {
      return { label: "Major Outage Reported", short: "Major Outage", tone: "danger" };
    }
    if (statusComponents.some((c) => c.status === "partial_outage")) {
      return { label: "Partial Outage Active", short: "Partial Outage", tone: "danger" };
    }
    if (statusComponents.some((c) => c.status === "degraded")) {
      return { label: "Degraded Performance", short: "Degraded", tone: "warning" };
    }
    if (statusComponents.some((c) => c.status === "maintenance")) {
      return { label: "Scheduled Maintenance", short: "Maintenance", tone: "info" };
    }
    return { label: "All Systems Operational", short: "Operational", tone: "success" };
  }, [statusComponents]);

  const avgUptime = useMemo(() => {
    if (statusComponents.length === 0) return 100;
    const sum = statusComponents.reduce((s, c) => s + c.uptime30dPct, 0);
    return Math.round((sum / statusComponents.length) * 100) / 100;
  }, [statusComponents]);

  const filteredComponents = useMemo(() => {
    const q = componentQuery.trim().toLowerCase();
    return statusComponents.filter((comp) => {
      if (groupFilter !== "all" && comp.group !== groupFilter) return false;
      if (statusFilter === "impacted" && comp.status === "operational") return false;
      if (statusFilter === "operational" && comp.status !== "operational") return false;
      if (!q) return true;
      return (
        comp.name.toLowerCase().includes(q) ||
        comp.group.toLowerCase().includes(q) ||
        (comp.linkedIncidentId ?? "").toLowerCase().includes(q)
      );
    });
  }, [statusComponents, componentQuery, groupFilter, statusFilter]);

  const maintValidationError = useMemo(() => {
    const startTs = parseUtcIso(maintStart);
    const endTs = parseUtcIso(maintEnd);
    if (startTs === null || endTs === null) {
      return "Enter valid UTC ISO-8601 timestamps (e.g. 2026-12-25T10:00:00Z).";
    }
    if (endTs <= startTs) {
      return "End time must be strictly after start time.";
    }
    return null;
  }, [maintStart, maintEnd]);

  const openMaintenanceDialog = () => {
    const defaults = getDefaultMaintenanceWindowUtc();
    setMaintStart(defaults.start);
    setMaintEnd(defaults.end);
    setMaintComp(statusComponents[0]?.name ?? "MT5 / TradeLocker Execution Bridges");
    setMaintDialogOpen(true);
  };

  const openRcaDialogForIncident = (incidentId?: string) => {
    const picked = allIncidents.find((i) => i.id === (incidentId ?? rcaIncidentId)) ?? allIncidents[0];
    if (picked) {
      setRcaIncidentId(picked.id);
      if (incidentId || !rcaTitle.trim()) {
        setRcaTitle(`${picked.title} — Post-Mortem`);
      }
      if (incidentId || !rcaImpact.trim()) {
        setRcaImpact(picked.currentImpact);
      }
    }
    setRcaDialogOpen(true);
  };

  const handleRcaIncidentSelect = (incId: string) => {
    setRcaIncidentId(incId);
    const picked = allIncidents.find((i) => i.id === incId);
    if (picked) {
      setRcaTitle(`${picked.title} — Post-Mortem`);
      setRcaImpact(picked.currentImpact);
    }
  };

  const handleRestoreAll = () => {
    const count = restoreAllStatusComponents(user.name);
    if (count === 0) return;
    toast({
      title: "All components restored",
      description: `${count} impacted component(s) set back to operational on status.platform.com.`,
    });
  };

  const handleResolveBanner = (bannerId: string, title: string) => {
    resolveGlobalIncidentBanner(bannerId);
    recordAudit({
      actor: user.name,
      action: "status_page.banner_resolved",
      target: bannerId,
      severity: "info",
      detail: `Resolved public banner "${title}" from Status Page Publisher.`,
    });
    toast({
      title: "Banner resolved",
      description: `"${title}" cleared from status.platform.com and dashboard headers.`,
    });
  };

  const handleScheduleMaint = () => {
    if (!maintTitle.trim()) {
      toast({
        title: "Missing maintenance title",
        description: "Specify the scheduled maintenance headline.",
        variant: "destructive",
      });
      return;
    }
    if (maintValidationError) {
      toast({
        title: "Invalid maintenance window",
        description: maintValidationError,
        variant: "destructive",
      });
      return;
    }
    const startDate = new Date(maintStart.trim());
    const endDate = new Date(maintEnd.trim());
    const durationMin = Math.round((endDate.getTime() - startDate.getTime()) / 60_000);
    const created = scheduleMaintenanceWindow(
      {
        title: maintTitle.trim(),
        components: [maintComp],
        startsAtUtc: startDate.toISOString(),
        endsAtUtc: endDate.toISOString(),
        timezoneNote: `UTC ${startDate.toISOString().slice(0, 16).replace("T", " ")} → ${endDate.toISOString().slice(11, 16)} (${durationMin} min)`,
        impact: maintImpact,
        publishedToStatusPage: true,
      },
      user.name,
    );
    toast({
      title: "Maintenance window published",
      description: `"${created.title}" is now visible on status.platform.com.`,
    });
    setMaintTitle("");
    setMaintDialogOpen(false);
  };

  const handlePublishRca = () => {
    if (!rcaTitle.trim() || !rcaRootCause.trim()) {
      toast({
        title: "Incomplete RCA fields",
        description: "Provide post-mortem title and root cause summary.",
        variant: "destructive",
      });
      return;
    }
    const created = publishRcaPostMortem(
      {
        incidentId: rcaIncidentId,
        title: rcaTitle.trim(),
        author: user.name,
        rootCause: rcaRootCause.trim(),
        customerImpact: rcaImpact.trim() || "Intermittent latency observed across affected tenants.",
        remediationItems: rcaActions
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
        status: "published",
      },
      user.name,
    );
    toast({
      title: `Post-mortem ${created.id} published`,
      description: "Downloadable customer RCA published to status.platform.com.",
    });
    setRcaTitle("");
    setRcaRootCause("");
    setRcaImpact("");
    setRcaActions("");
    setRcaDialogOpen(false);
  };

  const handleDownloadRca = (rca: RcaPostMortem) => {
    const text = [
      `POST-MORTEM REPORT: ${rca.id} (${rca.incidentId})`,
      `Title: ${rca.title}`,
      `Author: ${rca.author}`,
      `Published: ${rca.publishedAt}`,
      "",
      `ROOT CAUSE`,
      rca.rootCause,
      "",
      `CUSTOMER IMPACT`,
      rca.customerImpact,
      "",
      `REMEDIATION COMMITMENTS`,
      ...rca.remediationItems.map((item, idx) => `${idx + 1}. ${item}`),
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${rca.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({
      title: `Downloaded ${rca.id}`,
      description: "Customer-ready RCA report saved locally.",
    });
  };

  const nextMaintenance = maintenanceWindows[0] ?? null;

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
                  overallStatus.tone === "success"
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : overallStatus.tone === "warning"
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : overallStatus.tone === "info"
                        ? "border-sky-600/30 bg-sky-500/10 text-sky-900 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300"
                        : "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    overallStatus.tone === "success"
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : overallStatus.tone === "warning"
                        ? "bg-amber-600 dark:bg-amber-400"
                        : overallStatus.tone === "info"
                          ? "bg-sky-600 dark:bg-sky-400"
                          : "bg-rose-600 dark:bg-rose-400",
                  )}
                />
                {overallStatus.label}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                status.platform.com
              </span>
              {!canManageStatus ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Public Status Page &amp; RCA Publisher
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Control live component states, bridge internal incidents to public banners, schedule UTC maintenance windows, and publish customer-ready post-mortems.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("incident-center")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Incident Center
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
            {canManageStatus ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={openMaintenanceDialog}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Schedule Maintenance
                </Button>
                <Button
                  size="sm"
                  onClick={() => openRcaDialogForIncident()}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Publish RCA
                </Button>
              </>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Public status metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Overall Public Status
              </span>
              <StatusBadge tone={overallStatus.tone}>{overallStatus.short}</StatusBadge>
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {operationalCount} / {statusComponents.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {impactedCount === 0
                ? "All monitored surfaces operational"
                : `${impactedCount} component${impactedCount === 1 ? "" : "s"} currently impacted`}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                30d Weighted Uptime
              </span>
              <Activity className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {avgUptime.toFixed(2)}%
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Averaged across {statusComponents.length} public status components
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Active Global Banners
              </span>
              <Megaphone
                className={cn(
                  "h-4 w-4 shrink-0",
                  activeGlobalBanners.length > 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {activeGlobalBanners.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {activeGlobalBanners.length > 0
                ? "Synced to Prop Admin & Trader headers"
                : "No live advisory banners broadcasting"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Windows &amp; RCAs
              </span>
              <Wrench className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {maintenanceWindows.length} · {rcaReports.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {maintenanceWindows.length} scheduled window{maintenanceWindows.length === 1 ? "" : "s"} · {rcaReports.length} published RCA{rcaReports.length === 1 ? "" : "s"}
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Live Customer-Facing Preview Card ══ */}
        <Card className="border-border/80 bg-sfc-low/40">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold">
                  Live Customer Preview — status.platform.com
                </CardTitle>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                Cross-app synced
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Real-time rendering of what prop firms and traders see on the public status page and dashboard header banners.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3 text-sm font-medium",
                overallStatus.tone === "success"
                  ? "border-emerald-600/30 bg-emerald-600/10 text-emerald-900 dark:border-emerald-400/30 dark:text-emerald-200"
                  : overallStatus.tone === "warning"
                    ? "border-amber-600/35 bg-amber-500/10 text-amber-950 dark:border-amber-400/35 dark:text-amber-200"
                    : overallStatus.tone === "info"
                      ? "border-sky-600/35 bg-sky-500/10 text-sky-950 dark:border-sky-400/35 dark:text-sky-200"
                      : "border-rose-600/40 bg-rose-500/10 text-rose-950 dark:border-rose-400/40 dark:text-rose-200",
              )}
            >
              <div className="flex items-center gap-2">
                {overallStatus.tone === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                <span>{overallStatus.label}</span>
              </div>
              <span className="font-mono text-[11px] opacity-80">
                {avgUptime.toFixed(2)}% 30d avg uptime
              </span>
            </div>

            {activeGlobalBanners.length > 0 ? (
              <div className="space-y-2">
                {activeGlobalBanners.slice(0, 3).map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-card px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge
                          tone={
                            b.severity === "critical"
                              ? "danger"
                              : b.severity === "warning"
                                ? "warning"
                                : "info"
                          }
                        >
                          {b.severity}
                        </StatusBadge>
                        <span className="font-semibold text-foreground">{b.title}</span>
                      </div>
                      <p className="text-muted-foreground line-clamp-2">{b.message}</p>
                    </div>
                    {canManageStatus ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 shrink-0 gap-1 px-2.5 text-xs text-emerald-700 hover:text-emerald-700 dark:text-emerald-400"
                        onClick={() => handleResolveBanner(b.id, b.title)}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Resolve Banner
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            {nextMaintenance ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed bg-card/70 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Wrench className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                  <span className="truncate font-medium text-foreground">
                    Next maintenance: {nextMaintenance.title}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {nextMaintenance.timezoneNote}
                </span>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Component Matrix with Filters & Bulk Restore ══ */}
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Public Status Component Matrix</CardTitle>
                <CardDescription className="text-xs">
                  Change any component state to immediately update tenant-facing status indicators.
                </CardDescription>
              </div>
              {canManageStatus && impactedCount > 0 ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleRestoreAll}
                  className="h-8 gap-1.5 self-start text-xs text-emerald-700 hover:text-emerald-700 dark:text-emerald-400 sm:self-auto"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore All Operational ({impactedCount})
                </Button>
              ) : null}
            </div>

            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={componentQuery}
                  onChange={(e) => setComponentQuery(e.target.value)}
                  placeholder="Search components or incident ID…"
                  className="h-8 ps-8 pe-8 text-xs"
                />
                {componentQuery ? (
                  <button
                    type="button"
                    aria-label="Clear component search"
                    onClick={() => setComponentQuery("")}
                    className="absolute end-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { value: "all", label: "All Groups" },
                      { value: "Core Portal", label: "Core Portal" },
                      { value: "Trading Infrastructure", label: "Trading Infra" },
                      { value: "Payments & KYC", label: "Payments & KYC" },
                    ] as const
                  ).map((g) => (
                    <Button
                      key={g.value}
                      size="sm"
                      variant={groupFilter === g.value ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setGroupFilter(g.value)}
                    >
                      {g.label}
                    </Button>
                  ))}
                </div>
                <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5 text-xs">
                  {(
                    [
                      { value: "all", label: "All" },
                      { value: "impacted", label: `Impacted (${impactedCount})` },
                      { value: "operational", label: `Healthy (${operationalCount})` },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() => setStatusFilter(s.value)}
                      className={cn(
                        "rounded px-2 py-1 transition-colors tabular-nums",
                        statusFilter === s.value
                          ? "bg-background font-medium text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filteredComponents.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
                <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-600/70" />
                <p className="text-sm font-medium text-foreground">No components match your filter</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Try clearing the search term or switching the status pill.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3 h-7 text-xs"
                  onClick={() => {
                    setComponentQuery("");
                    setGroupFilter("all");
                    setStatusFilter("all");
                  }}
                >
                  Reset filters
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Component</TableHead>
                      <TableHead>Group</TableHead>
                      <TableHead className="text-end">30d Uptime</TableHead>
                      <TableHead>Current Status</TableHead>
                      <TableHead className="text-end">Set Public State</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredComponents.map((comp) => (
                      <TableRow key={comp.id}>
                        <TableCell className="font-medium">
                          <div>{comp.name}</div>
                          {comp.linkedIncidentId ? (
                            <div className="font-mono text-[11px] text-muted-foreground">
                              Linked: {comp.linkedIncidentId}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{comp.group}</TableCell>
                        <TableCell className="text-end font-mono text-xs tabular-nums">
                          {comp.uptime30dPct.toFixed(2)}%
                        </TableCell>
                        <TableCell>
                          <StatusBadge tone={compTone(comp.status)}>
                            {comp.status.replace(/_/g, " ")}
                          </StatusBadge>
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="inline-block w-44">
                            <Select
                              value={comp.status}
                              disabled={!canManageStatus}
                              onValueChange={(val) => {
                                updatePublicStatusComponent(
                                  comp.id,
                                  val as PublicStatusComponent["status"],
                                  user.name,
                                );
                                toast({
                                  title: `Updated ${comp.name}`,
                                  description: `Public status page now reports "${val.replace(/_/g, " ")}".`,
                                });
                              }}
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="operational">Operational</SelectItem>
                                <SelectItem value="degraded">Degraded Performance</SelectItem>
                                <SelectItem value="partial_outage">Partial Outage</SelectItem>
                                <SelectItem value="major_outage">Major Outage</SelectItem>
                                <SelectItem value="maintenance">Maintenance</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ══ ZONE 5: Incident Bridge + Maintenance & RCA Library ══ */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Bridge Active Internal Incidents</CardTitle>
              <CardDescription className="text-xs">
                Push live open incidents from Incident Control Center directly onto customer-facing status banners.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {openIncidents.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-8 text-center">
                  <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-600/70" />
                  <p className="text-sm font-medium text-foreground">No active internal incidents</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Every tracked incident is resolved. Declare one in Incident Center to broadcast here.
                  </p>
                </div>
              ) : (
                openIncidents.map((inc) => {
                  const publishedBannerId = activeStatusBannerByIncId.get(inc.id);
                  return (
                    <div
                      key={inc.id}
                      className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-foreground">
                            {inc.id}
                          </span>
                          <span className="text-sm font-medium text-foreground">{inc.title}</span>
                          {publishedBannerId ? (
                            <StatusBadge tone="success">Published Live</StatusBadge>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{inc.currentImpact}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {canManageStatus ? (
                          publishedBannerId ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 text-xs text-emerald-700 hover:text-emerald-700 dark:text-emerald-400"
                              onClick={() => handleResolveBanner(publishedBannerId, inc.title)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Resolve
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 text-xs"
                              onClick={() => {
                                publishIncidentToStatusPage(
                                  inc.id,
                                  inc.title,
                                  inc.currentImpact,
                                  user.name,
                                );
                                toast({
                                  title: `Published ${inc.id} to status page`,
                                  description: "Customer banner & webhook subscribers notified.",
                                });
                              }}
                            >
                              <Megaphone className="h-3.5 w-3.5" />
                              Publish
                            </Button>
                          )
                        ) : null}
                        {canManageStatus ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={() => openRcaDialogForIncident(inc.id)}
                          >
                            Draft RCA
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Scheduled Maintenance &amp; RCA Library</CardTitle>
              <CardDescription className="text-xs">
                Published maintenance windows and downloadable customer post-mortem documents.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {maintenanceWindows.length === 0 && rcaReports.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-8 text-center">
                  <Wrench className="mb-2 h-8 w-8 text-muted-foreground/60" />
                  <p className="text-sm font-medium text-foreground">No windows or RCAs published</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Use the buttons above to schedule maintenance or publish a post-mortem.
                  </p>
                </div>
              ) : (
                <>
                  {maintenanceWindows.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Maintenance Windows ({maintenanceWindows.length})
                      </p>
                      {maintenanceWindows.map((mw) => (
                        <div key={mw.id} className="rounded-lg border p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-medium text-foreground">{mw.title}</span>
                            <StatusBadge tone="info">{mw.impact.replace(/_/g, " ")}</StatusBadge>
                          </div>
                          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                            {mw.timezoneNote}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {rcaReports.length > 0 ? (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Published RCAs ({rcaReports.length})
                      </p>
                      {rcaReports.map((rca) => (
                        <div
                          key={rca.id}
                          className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-start sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-foreground">
                                {rca.id}
                              </span>
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {rca.incidentId}
                              </Badge>
                              <span className="text-sm font-medium text-foreground">
                                {rca.title}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">{rca.rootCause}</p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 shrink-0 gap-1 text-xs"
                            onClick={() => handleDownloadRca(rca)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            RCA
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </PageContent>

      <Dialog open={maintDialogOpen} onOpenChange={setMaintDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Public Maintenance Window</DialogTitle>
            <DialogDescription>
              Notify prop firm operators and traders ahead of planned bridge or database upgrades.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="mw-title">Maintenance Headline</Label>
              <Input
                id="mw-title"
                placeholder="e.g. EU-Central Postgres Failover Drill"
                value={maintTitle}
                onChange={(e) => setMaintTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Affected Component</Label>
                <Select value={maintComp} onValueChange={setMaintComp}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {statusComponents.map((c) => (
                      <SelectItem key={c.id} value={c.name}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Expected Impact</Label>
                <Select
                  value={maintImpact}
                  onValueChange={(v) => setMaintImpact(v as MaintenanceWindow["impact"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no_downtime">Zero Downtime</SelectItem>
                    <SelectItem value="brief_interruption">Brief Interruption</SelectItem>
                    <SelectItem value="read_only">Read-Only Portal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="mw-start">Starts (UTC ISO)</Label>
                <Input
                  id="mw-start"
                  className="font-mono text-xs"
                  value={maintStart}
                  onChange={(e) => setMaintStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mw-end">Ends (UTC ISO)</Label>
                <Input
                  id="mw-end"
                  className="font-mono text-xs"
                  value={maintEnd}
                  onChange={(e) => setMaintEnd(e.target.value)}
                />
              </div>
            </div>
            {maintValidationError ? (
              <p className="rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-800 dark:text-rose-200">
                {maintValidationError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMaintDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!maintTitle.trim() || Boolean(maintValidationError)}
              onClick={handleScheduleMaint}
            >
              Publish Window
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rcaDialogOpen} onOpenChange={setRcaDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Post-Mortem RCA</DialogTitle>
            <DialogDescription>
              Create a customer-facing Root Cause Analysis linked to a tracked incident.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="rca-inc">Linked Incident</Label>
              <Select value={rcaIncidentId} onValueChange={handleRcaIncidentSelect}>
                <SelectTrigger id="rca-inc" className="text-xs">
                  <SelectValue placeholder="Select incident…" />
                </SelectTrigger>
                <SelectContent>
                  {allIncidents.map((inc) => (
                    <SelectItem key={inc.id} value={inc.id}>
                      {inc.id} — {inc.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rca-title">RCA Title</Label>
              <Input
                id="rca-title"
                placeholder="e.g. MT5 Bridge Latency Post-Mortem"
                value={rcaTitle}
                onChange={(e) => setRcaTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rca-root">Root Cause</Label>
              <Textarea
                id="rca-root"
                rows={2}
                placeholder="Summarize the technical trigger and timeline…"
                value={rcaRootCause}
                onChange={(e) => setRcaRootCause(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rca-imp">Customer Impact</Label>
              <Textarea
                id="rca-imp"
                rows={2}
                placeholder="Auto-filled from selected incident (editable)…"
                value={rcaImpact}
                onChange={(e) => setRcaImpact(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rca-rem">Remediation Actions (one per line)</Label>
              <Textarea
                id="rca-rem"
                rows={2}
                placeholder="e.g. Add automatic failover threshold at 150ms"
                value={rcaActions}
                onChange={(e) => setRcaActions(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRcaDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!rcaTitle.trim() || !rcaRootCause.trim()}
              onClick={handlePublishRca}
            >
              Publish Customer RCA
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
