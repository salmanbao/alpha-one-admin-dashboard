"use client";

/**
 * System Health — Terra Operations Control Plane.
 * Wired to `system-health-store.ts`, reactive `incident-center-store.ts`,
 * `useConsoleStore()` + `setControl("maintenance_mode", ...)`, and `useTenants()`.
 * Fixes the `avgUptime` denominator bug (`uptimeCount`), eliminates first-word
 * false-positive incident matching, fixes `canOpenBridgeSync` RBAC, clears
 * `?service=` on Sheet close, removes 400ms mockAsync delay, and adds Probe All,
 * Probe Service, Declare Incident, Maintenance Mode toggle, Grid/Table view,
 * region/status filters, search, vendor root-cause link, and audited CSV export.
 */

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  LayoutGrid,
  List,
  Lock,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit, setControl, useConsoleStore } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  createIncident,
  effectiveSeverity,
  readIncidents,
  useIncidentCenter,
  type IncidentSeverity,
} from "@/lib/platform/incident-center-store";
import { serviceIcon } from "@/lib/platform/operations-signals";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  mergePlatformServices,
  probeAllServices,
  probeService,
  toggleServiceMaintenance,
  useSystemHealthState,
  type ExtendedServiceStatus,
  type MergedPlatformService,
} from "@/lib/platform/system-health-store";
import { cn } from "@/lib/utils";

const STATUS_SORT_RANK: Record<ExtendedServiceStatus, number> = {
  down: 0,
  degraded: 1,
  maintenance: 2,
  operational: 3,
};

const EXTENDED_STATUS_TONE: Record<ExtendedServiceStatus, "success" | "warning" | "danger" | "info"> = {
  operational: "success",
  degraded: "warning",
  down: "danger",
  maintenance: "info",
};

function formatProbeTime(iso?: string): string {
  if (!iso) return "Baseline";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "Baseline";
  return new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function SystemHealthPage() {
  const { navigate, router, user } = usePlatform();
  const healthState = useSystemHealthState();
  const incidentState = useIncidentCenter();
  const consoleState = useConsoleStore();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);
  const canOpenIncidents = can("platform.incidents.read", user);
  const canOpenBridgeSync = can(["*", "platform.infra.manage"], user);

  const [statusFilter, setStatusFilter] = useState<string>(router.params.status ?? "all");
  const [regionFilter, setRegionFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [highlightService, setHighlightService] = useState<string | null>(router.params.service ?? null);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(router.params.service ?? null);

  // Declare Incident dialog state
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incTitle, setIncTitle] = useState("");
  const [incSeverity, setIncSeverity] = useState<Exclude<IncidentSeverity, "resolved">>("high");
  const [incServiceId, setIncServiceId] = useState<string>("api-gateway");
  const [incTenantId, setIncTenantId] = useState<string>("");
  const [incImpact, setIncImpact] = useState("");

  // Maintenance Mode SensitiveActionDialog targets (never nested)
  const [maintTarget, setMaintTarget] = useState<MergedPlatformService | null>(null);
  const [fleetMaintOpen, setFleetMaintOpen] = useState(false);

  const services = useMemo(() => mergePlatformServices(healthState), [healthState]);
  const allIncidents = useMemo(() => readIncidents(), [incidentState]);

  const activeIncidentsCount = useMemo(
    () => allIncidents.filter((i) => effectiveSeverity(i, incidentState.overrides) !== "resolved").length,
    [allIncidents, incidentState.overrides],
  );

  // Sync deep-link params from URL
  useEffect(() => {
    if (router.params.service) {
      setHighlightService(router.params.service);
      setSelectedServiceId(router.params.service);
      setStatusFilter("all");
    }
    if (router.params.status) {
      setStatusFilter(router.params.status);
    }
  }, [router.params.service, router.params.status]);

  const updateUrlParams = (nextStatus: string, nextService: string | null) => {
    const params: Record<string, string> = {};
    if (nextStatus !== "all") params.status = nextStatus;
    if (nextService) params.service = nextService;
    navigate("system-health", params, { replace: true });
  };

  const handleStatusChange = (nextStatus: string) => {
    setStatusFilter(nextStatus);
    updateUrlParams(nextStatus, selectedServiceId);
  };

  const handleCloseSheet = () => {
    setSelectedServiceId(null);
    setHighlightService(null);
    if (router.params.service) {
      updateUrlParams(statusFilter, null);
    }
  };

  const regions = useMemo(() => {
    const set = new Set<string>();
    for (const s of services) {
      if (s.region) set.add(s.region);
    }
    return Array.from(set).sort();
  }, [services]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = services.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (regionFilter !== "all" && s.region !== regionFilter) return false;
      if (q && !`${s.name} ${s.id} ${s.region ?? ""} ${s.vendorId ?? ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    return [...base].sort((a, b) => STATUS_SORT_RANK[a.status] - STATUS_SORT_RANK[b.status]);
  }, [services, statusFilter, regionFilter, searchQuery]);

  // Fixed avgUptime denominator using uptimeCount
  const stats = useMemo(() => {
    const latencyItems = services.filter((s) => typeof s.latencyMs === "number");
    const uptimeItems = services.filter((s) => typeof s.uptimePct === "number");
    const avgLatency =
      latencyItems.length > 0
        ? latencyItems.reduce((sum, s) => sum + (s.latencyMs ?? 0), 0) / latencyItems.length
        : 0;
    const avgUptime =
      uptimeItems.length > 0
        ? uptimeItems.reduce((sum, s) => sum + (s.uptimePct ?? 0), 0) / uptimeItems.length
        : 0;
    return {
      operational: services.filter((s) => s.status === "operational").length,
      degraded: services.filter((s) => s.status === "degraded").length,
      down: services.filter((s) => s.status === "down").length,
      maintenance: services.filter((s) => s.status === "maintenance").length,
      avgLatency,
      avgUptime,
    };
  }, [services]);

  const filterCounts: Record<string, number> = {
    all: services.length,
    down: stats.down,
    degraded: stats.degraded,
    maintenance: stats.maintenance,
    operational: stats.operational,
  };

  const selectedService = useMemo(
    () => (selectedServiceId ? services.find((s) => s.id === selectedServiceId) ?? null : null),
    [selectedServiceId, services],
  );

  // Strict incident matching: affectedServices OR exact vendorId === providerId
  const relatedIncidents = useMemo(() => {
    if (!selectedService) return [];
    const targetId = selectedService.id.toLowerCase();
    return allIncidents
      .filter((inc) => {
        const matchesService = inc.affectedServices.some((svc) => svc.toLowerCase() === targetId);
        const matchesVendor = Boolean(selectedService.vendorId && inc.providerId === selectedService.vendorId);
        return matchesService || matchesVendor;
      })
      .map((inc) => ({ inc, severity: effectiveSeverity(inc, incidentState.overrides) }));
  }, [selectedService, allIncidents, incidentState.overrides]);

  const handleProbeAll = () => {
    probeAllServices(user.name);
    toast({
      title: "Fleet health probe completed",
      description: `Probed all ${services.length} platform services and updated live latencies.`,
    });
  };

  const handleProbeOne = (svc: MergedPlatformService) => {
    const updated = probeService(svc.id, user.name);
    if (updated) {
      toast({
        title: `Probed ${updated.name}`,
        description: `Status: ${updated.status}${updated.latencyMs !== null ? ` · ${updated.latencyMs}ms` : ""}`,
      });
    }
  };

  const openDeclareIncident = (svc?: MergedPlatformService) => {
    setSelectedServiceId(null);
    setIncTitle(svc ? `${svc.name} latency / availability issue` : "");
    setIncSeverity(svc?.status === "down" ? "critical" : "high");
    setIncServiceId(svc?.id ?? services[0]?.id ?? "api-gateway");
    setIncTenantId(tenants[0]?.id ?? "tenant-alpha");
    setIncImpact(svc ? `Observed ${svc.status} status on ${svc.name} (${svc.region ?? "global"}).` : "");
    setIncidentOpen(true);
  };

  const handleConfirmIncident = (e: React.FormEvent) => {
    e.preventDefault();
    if (!incTitle.trim()) return;
    const svc = services.find((s) => s.id === incServiceId);
    const created = createIncident(
      {
        title: incTitle.trim(),
        severity: incSeverity,
        affectedTenantIds: incTenantId ? [incTenantId] : tenants.slice(0, 1).map((t) => t.id),
        affectedServices: [incServiceId],
        currentImpact: incImpact.trim() || "Investigating service impact.",
        owner: user.name,
        providerId: svc?.vendorId,
      },
      user.name,
    );
    toast({
      title: `Incident ${created.id} declared`,
      description: `${created.title} (${created.severity}) logged to Incident Center.`,
    });
    setIncidentOpen(false);
  };

  const handleExportCsv = () => {
    const filename = `system-health-${new Date().toISOString().slice(0, 10)}.csv`;
    recordAudit({
      actor: user.name,
      action: "system_health.export_csv",
      target: "system-health",
      severity: "info",
      detail: `Exported ${filtered.length} platform service health records to ${filename}.`,
    });
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Service ID", value: (s) => s.id },
        { key: "name", header: "Name", value: (s) => s.name },
        { key: "status", header: "Status", value: (s) => s.status },
        { key: "region", header: "Region", value: (s) => s.region ?? "—" },
        { key: "latencyMs", header: "Latency (ms)", value: (s) => (s.latencyMs !== null ? s.latencyMs : "—") },
        { key: "uptimePct", header: "Uptime 30d (%)", value: (s) => (s.uptimePct !== undefined ? s.uptimePct.toFixed(2) : "—") },
        { key: "heartbeat", header: "Last Heartbeat", value: (s) => s.lastHeartbeatAt },
        { key: "vendorId", header: "Vendor ID", value: (s) => s.vendorId ?? "—" },
        { key: "maintenance", header: "Maintenance", value: (s) => (s.maintenance ? "Yes" : "No") },
      ],
      filename,
    );
  };

  const fleetMaintenanceEngaged = consoleState.controls.maintenance_mode === "engaged";

  const tableColumns: Column<MergedPlatformService>[] = [
    {
      key: "name",
      header: "Service",
      sortValue: (s) => s.name,
      cell: (s) => {
        const Icon = serviceIcon[s.id] ?? Server;
        return (
          <div className="flex items-center gap-2.5">
            <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">{s.name}</p>
              <p className="font-mono text-[10px] text-muted-foreground">
                {s.id}
                {s.vendorId ? ` · vendor: ${s.vendorId}` : ""}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: "region",
      header: "Region",
      sortValue: (s) => s.region ?? "",
      cell: (s) => <span className="font-mono text-xs text-muted-foreground">{s.region ?? "—"}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => STATUS_SORT_RANK[s.status],
      cell: (s) => <StatusBadge tone={EXTENDED_STATUS_TONE[s.status]}>{s.status}</StatusBadge>,
    },
    {
      key: "latencyMs",
      header: "Latency",
      numeric: true,
      sortValue: (s) => s.latencyMs ?? -1,
      cell: (s) => (
        <span className="font-mono text-xs tabular-nums text-foreground">
          {s.latencyMs !== null ? `${s.latencyMs}ms` : "—"}
        </span>
      ),
    },
    {
      key: "uptimePct",
      header: "Uptime (30d)",
      numeric: true,
      sortValue: (s) => s.uptimePct ?? 0,
      cell: (s) => (
        <span className="font-mono text-xs tabular-nums text-foreground">
          {s.uptimePct !== undefined ? `${s.uptimePct.toFixed(2)}%` : "—"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (s) => (
        <div
          className="flex items-center justify-end gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {canManage ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              onClick={() => handleProbeOne(s)}
            >
              Probe
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            onClick={() => setSelectedServiceId(s.id)}
          >
            Inspect
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  stats.down > 0 || fleetMaintenanceEngaged
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : stats.degraded > 0 || stats.maintenance > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.down > 0 || fleetMaintenanceEngaged
                      ? "bg-rose-600 dark:bg-rose-400"
                      : stats.degraded > 0 || stats.maintenance > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {fleetMaintenanceEngaged
                  ? "Platform maintenance engaged"
                  : stats.down > 0
                    ? `${stats.down} service${stats.down === 1 ? "" : "s"} offline`
                    : stats.degraded > 0
                      ? `${stats.degraded} service${stats.degraded === 1 ? "" : "s"} degraded`
                      : "All systems operational"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                System Health
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live service telemetry, regional health probes, vendor root-cause correlation, and incident escalation across {services.length} platform services.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            {canOpenBridgeSync ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("bridge-sync-log")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Activity className="h-3.5 w-3.5" /> Bridge Sync
              </Button>
            ) : null}
            {canOpenIncidents ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("incident-center")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Clock className="h-3.5 w-3.5" /> Incidents
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
            {canManage ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openDeclareIncident()}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> Declare Incident
                </Button>
                <Button
                  size="sm"
                  onClick={handleProbeAll}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Probe All
                </Button>
              </>
            ) : null}
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="System health metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => handleStatusChange(stats.degraded > 0 ? "degraded" : "all")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30"
          >
            <div className="flex w-full items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Operational Services</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {stats.operational}/{services.length}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {stats.degraded} degraded · {stats.maintenance} maint · {stats.down} down
              </p>
            </div>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Avg Uptime (30d)</span>
              <Server className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {stats.avgUptime.toFixed(2)}%
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Exact mean across services reporting uptime
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Avg Latency</span>
              <Zap className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {Math.round(stats.avgLatency)}ms
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Last fleet probe: {formatProbeTime(healthState.lastProbeAllAt)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={canOpenIncidents ? () => navigate("incident-center") : undefined}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start",
              canOpenIncidents && "transition-colors hover:bg-muted/30",
            )}
          >
            <div className="flex w-full items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Incidents</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  activeIncidentsCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {activeIncidentsCount}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Reactive to Incident Center overrides
              </p>
            </div>
          </button>
        </section>

        {/* ══ Service Telemetry Controls + Grid / Table View ══ */}
        <Card className="border-border/80">
          <CardContent className="space-y-4 pt-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {(["all", "down", "degraded", "maintenance", "operational"] as const).map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant={statusFilter === s ? "default" : "outline"}
                    onClick={() => handleStatusChange(s)}
                    className="h-7 px-2.5 text-xs capitalize"
                  >
                    {s}
                    <span className="ms-1 text-[11px] tabular-nums opacity-75">
                      ({filterCounts[s] ?? 0})
                    </span>
                  </Button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1 sm:flex-none">
                  <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter services…"
                    className="h-8 ps-8 text-xs"
                  />
                </div>
                <Select value={regionFilter} onValueChange={setRegionFilter}>
                  <SelectTrigger className="h-8 w-[140px] text-xs">
                    <SelectValue placeholder="Region" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All regions</SelectItem>
                    {regions.map((reg) => (
                      <SelectItem key={reg} value={reg}>
                        {reg}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="inline-flex rounded-md border border-border/80 p-0.5">
                  <Button
                    size="sm"
                    variant={viewMode === "grid" ? "secondary" : "ghost"}
                    className="h-7 w-7 p-0"
                    aria-label="Grid view"
                    onClick={() => setViewMode("grid")}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant={viewMode === "table" ? "secondary" : "ghost"}
                    className="h-7 w-7 p-0"
                    aria-label="Table view"
                    onClick={() => setViewMode("table")}
                  >
                    <List className="h-3.5 w-3.5" />
                  </Button>
                </div>
                {canManage ? (
                  <Button
                    size="sm"
                    variant={fleetMaintenanceEngaged ? "destructive" : "outline"}
                    className="h-8 gap-1 px-2.5 text-xs whitespace-nowrap"
                    onClick={() => setFleetMaintOpen(true)}
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    {fleetMaintenanceEngaged ? "Exit Maintenance" : "Maintenance Mode"}
                  </Button>
                ) : null}
              </div>
            </div>

            {viewMode === "grid" ? (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filtered.map((svc) => {
                    const Icon = serviceIcon[svc.id] ?? Server;
                    return (
                      <button
                        type="button"
                        key={svc.id}
                        onClick={() => {
                          setSelectedServiceId(svc.id);
                          setHighlightService(svc.id);
                        }}
                        className={cn(
                          "rounded-xl border p-4 text-start transition-colors hover:bg-muted/40",
                          highlightService === svc.id
                            ? "ring-2 ring-primary ring-offset-1"
                            : svc.status === "degraded"
                              ? "border-amber-500/30 bg-amber-500/[0.06]"
                              : svc.status === "maintenance"
                                ? "border-sky-500/30 bg-sky-500/[0.05]"
                                : svc.status === "down"
                                  ? "border-rose-500/30 bg-rose-500/[0.06]"
                                  : "border-border/80 bg-card",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className={cn(
                              "rounded-md p-2",
                              svc.status === "operational"
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                : svc.status === "degraded"
                                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                  : svc.status === "maintenance"
                                    ? "bg-sky-500/10 text-sky-700 dark:text-sky-400"
                                    : "bg-rose-500/10 text-rose-700 dark:text-rose-400",
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <StatusBadge tone={EXTENDED_STATUS_TONE[svc.status]}>{svc.status}</StatusBadge>
                        </div>
                        <div className="mt-3">
                          <p className="truncate text-sm font-semibold text-foreground">{svc.name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {svc.region ?? "global"}
                            {svc.vendorId ? ` · ${svc.vendorId}` : ""}
                          </p>
                        </div>
                        <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground tabular-nums">
                          <span className="flex items-center gap-1">
                            <Zap className="h-3 w-3" />
                            {svc.latencyMs !== null ? `${svc.latencyMs}ms` : "—"}
                          </span>
                          {svc.uptimePct !== undefined ? (
                            <span className="flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              {svc.uptimePct.toFixed(2)}%
                            </span>
                          ) : null}
                        </div>
                        {svc.uptimePct !== undefined ? (
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                svc.uptimePct >= 99.95
                                  ? "bg-emerald-500"
                                  : svc.uptimePct >= 99.85
                                    ? "bg-amber-500"
                                    : "bg-rose-500",
                              )}
                              style={{ width: `${Math.min(svc.uptimePct, 100)}%` }}
                            />
                          </div>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                {filtered.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 text-center">
                    <Server className="h-8 w-8 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium text-foreground">No services match filter</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Try clearing the status, region, or search filter.
                    </p>
                  </div>
                ) : null}
              </>
            ) : (
              <DataTable
                columns={tableColumns}
                data={filtered}
                rowKey={(s) => s.id}
                onRowClick={(s) => {
                  setSelectedServiceId(s.id);
                  setHighlightService(s.id);
                }}
                pageSize={16}
                searchableText={(s) => `${s.id} ${s.name} ${s.region ?? ""} ${s.vendorId ?? ""} ${s.status}`}
              />
            )}
          </CardContent>
        </Card>
      </PageContent>

      {/* ══ Service Inspector Sheet ══ */}
      <Sheet open={selectedService !== null} onOpenChange={(open) => !open && handleCloseSheet()}>
        <SheetContent size="lg">
          {selectedService ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2 font-serif">
                  {selectedService.name}
                  <StatusBadge tone={EXTENDED_STATUS_TONE[selectedService.status]}>
                    {selectedService.status}
                  </StatusBadge>
                </SheetTitle>
                <SheetDescription>
                  Region: {selectedService.region ?? "global"} · Heartbeat: {selectedService.lastHeartbeatAt}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border/80 bg-card p-3">
                    <p className="text-[11px] text-muted-foreground">P50 Latency</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                      {selectedService.latencyMs !== null ? `${selectedService.latencyMs}ms` : "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/80 bg-card p-3">
                    <p className="text-[11px] text-muted-foreground">30d Uptime</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                      {selectedService.uptimePct !== undefined ? `${selectedService.uptimePct.toFixed(2)}%` : "—"}
                    </p>
                  </div>
                </div>

                {selectedService.vendorId ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/30 p-3">
                    <div>
                      <p className="font-medium text-foreground">External Vendor Dependency</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{selectedService.vendorId}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2.5 text-[11px]"
                      onClick={() => {
                        const vendorId = selectedService.vendorId!;
                        handleCloseSheet();
                        navigate("provider-registry", { provider: vendorId });
                      }}
                    >
                      Provider <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                    </Button>
                  </div>
                ) : null}

                <div className="space-y-2 rounded-lg border border-border/80 bg-card p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Correlated Incidents ({relatedIncidents.length})
                  </p>
                  {relatedIncidents.length === 0 ? (
                    <p className="text-muted-foreground">
                      No incidents explicitly target this service or vendor dependency.
                    </p>
                  ) : (
                    relatedIncidents.slice(0, 5).map(({ inc, severity }) => (
                      <div
                        key={inc.id}
                        className="flex items-center justify-between gap-2 border-b border-border/60 py-1.5 last:border-b-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{inc.title}</p>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {inc.id} · {inc.started}
                          </p>
                        </div>
                        <Badge variant="outline" className="shrink-0 text-[10px] capitalize">
                          {severity}
                        </Badge>
                      </div>
                    ))
                  )}
                </div>

                {canOpenBridgeSync || canOpenIncidents ? (
                  <div className="flex flex-wrap gap-2 border-t border-border/70 pt-3">
                    {canOpenBridgeSync ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs"
                        onClick={() => {
                          handleCloseSheet();
                          navigate("bridge-sync-log");
                        }}
                      >
                        <ExternalLink className="me-1.5 h-3.5 w-3.5" /> Bridge Sync
                      </Button>
                    ) : null}
                    {canOpenIncidents ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs"
                        onClick={() => {
                          handleCloseSheet();
                          navigate("incident-center");
                        }}
                      >
                        <Clock className="me-1.5 h-3.5 w-3.5" /> Incident Center
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </SheetBody>
              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => handleCloseSheet()}>
                  Close
                </Button>
                {canManage ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => handleProbeOne(selectedService)}>
                      <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Probe
                    </Button>
                    <Button
                      size="sm"
                      variant={selectedService.maintenance ? "default" : "outline"}
                      onClick={() => {
                        const target = selectedService;
                        setSelectedServiceId(null);
                        setMaintTarget(target);
                      }}
                    >
                      <Wrench className="me-1.5 h-3.5 w-3.5" />
                      {selectedService.maintenance ? "Exit Maint" : "Maintenance"}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => openDeclareIncident(selectedService)}
                    >
                      <AlertTriangle className="me-1.5 h-3.5 w-3.5" /> Declare Incident
                    </Button>
                  </div>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ══ Declare Incident Dialog ══ */}
      <Dialog open={incidentOpen} onOpenChange={setIncidentOpen}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={handleConfirmIncident} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Declare Platform Incident</DialogTitle>
              <DialogDescription>
                Persists the incident to the Incident Center and records an audited alert entry.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="inc-title" className="text-xs">Incident Title</Label>
              <Input
                id="inc-title"
                value={incTitle}
                onChange={(e) => setIncTitle(e.target.value)}
                placeholder="e.g. EU-West gateway latency spike"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Severity</Label>
                <Select
                  value={incSeverity}
                  onValueChange={(v) => setIncSeverity(v as Exclude<IncidentSeverity, "resolved">)}
                >
                  <SelectTrigger>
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
                <Label className="text-xs">Primary Service</Label>
                <Select value={incServiceId} onValueChange={setIncServiceId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {services.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Primary Impacted Tenant</Label>
              <Select value={incTenantId} onValueChange={setIncTenantId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select tenant…" />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inc-impact" className="text-xs">Customer Impact Summary</Label>
              <Textarea
                id="inc-impact"
                rows={3}
                value={incImpact}
                onChange={(e) => setIncImpact(e.target.value)}
                placeholder="Describe affected flows, latency impact, or mitigations underway…"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIncidentOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive">
                <AlertTriangle className="me-1.5 h-3.5 w-3.5" /> Declare Incident
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ══ Per-Service Maintenance Toggle SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={maintTarget !== null}
        onOpenChange={(open) => !open && setMaintTarget(null)}
        actionKey="system_health.maintenance_toggle"
        title={`${maintTarget?.maintenance ? "Clear" : "Enable"} maintenance mode — ${maintTarget?.name ?? ""}`}
        consequence={
          maintTarget?.maintenance
            ? "Returns this service to its baseline operational monitoring state."
            : "Marks this service in planned maintenance so on-call alerting treats probes accordingly."
        }
        blastRadius={[`Service: ${maintTarget?.name ?? "—"}`, `Region: ${maintTarget?.region ?? "global"}`]}
        beforeState={maintTarget ? { service: maintTarget.id, maintenance: maintTarget.maintenance } : undefined}
        afterState={maintTarget ? { service: maintTarget.id, maintenance: !maintTarget.maintenance } : undefined}
        requireReason
        onExecute={(reason) => {
          if (!maintTarget) return;
          const nextMaint = !maintTarget.maintenance;
          toggleServiceMaintenance(maintTarget.id, nextMaint, user.name, reason);
          toast({
            title: nextMaint ? `Maintenance enabled (${maintTarget.name})` : `Maintenance cleared (${maintTarget.name})`,
            description: `Service override persisted and audited.`,
          });
          setMaintTarget(null);
        }}
      />

      {/* ══ Fleet-Wide Maintenance Control SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={fleetMaintOpen}
        onOpenChange={setFleetMaintOpen}
        actionKey="console.maintenance_mode"
        title={fleetMaintenanceEngaged ? "Disable platform maintenance mode" : "Engage platform maintenance mode"}
        consequence={
          fleetMaintenanceEngaged
            ? "Resumes normal public traffic and removes the global maintenance banner."
            : "Signals platform-wide planned maintenance across emergency controls and governance monitors."
        }
        blastRadius={["All tenants", "Global platform control plane"]}
        beforeState={{ maintenance_mode: consoleState.controls.maintenance_mode }}
        afterState={{ maintenance_mode: fleetMaintenanceEngaged ? "normal" : "engaged" }}
        requireReason
        onExecute={(reason) => {
          const next = fleetMaintenanceEngaged ? "normal" : "engaged";
          setControl("maintenance_mode", next, { id: user.id, name: user.name }, reason);
          toast({
            title: next === "engaged" ? "Platform maintenance engaged" : "Platform maintenance cleared",
            description: `Global control state updated by ${user.name}.`,
          });
          setFleetMaintOpen(false);
        }}
      />
    </Page>
  );
}
