"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { tradingAccounts } from "@/lib/platform/mock-data";
import {
  computeClusterUtilization,
  type BrokerServerCluster,
  type ClusterUtilizationRow,
} from "@/lib/platform/fleet-governance";
import {
  estimateFailoverLatencyMs,
  executeClusterFailover,
  probeClusterHealth,
  registerBrokerCluster,
  updateClusterStatus,
  updateClusterTenants,
  useBrokerClusters,
} from "@/lib/platform/broker-infra-store";
import {
  PROP_FIRM_TYPE_CATALOG,
  PROP_FIRM_TYPE_ORDER,
  getCompatibleFirmTypesForEngine,
} from "@pfaas/platform-core";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { toast } from "@/hooks/use-toast";
import {
  Activity,
  ArrowRight,
  ArrowRightLeft,
  Download,
  History,
  Lock,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";

const ENGINE_OPTIONS: ReadonlyArray<BrokerServerCluster["engine"]> = [
  "MT4",
  "MT5",
  "cTrader",
  "TradeLocker",
  "DXTrade",
  "Match-Trader",
  "Rithmic",
  "Tradovate",
  "CQG",
  "DAS Trader",
  "Sterling Trader",
  "Bybit Institutional",
];

type StatusFilter = "all" | BrokerServerCluster["status"];

interface PendingSensitiveState {
  actionKey: string;
  title: string;
  consequence: string;
  blastRadius: string[];
  twoOperator?: boolean;
  approvalPayload?: unknown;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  tenantId?: string;
  execute: (reason: string) => void;
}

function formatUtc(iso?: string): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d) + " UTC"
  );
}

export function BrokerServersPage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const tenants = useTenants();
  const firmTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);

  const { clusters, failoverHistory, lastProbedAt } = useBrokerClusters();

  const [archetypeFilter, setArchetypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [failoverClusterId, setFailoverClusterId] = useState<string | null>(null);

  // Register cluster dialog state
  const [registerOpen, setRegisterOpen] = useState(false);
  const [regName, setRegName] = useState("");
  const [regEngine, setRegEngine] = useState<BrokerServerCluster["engine"]>("MT5");
  const [regRegion, setRegRegion] = useState("eu-west-1 (LD4)");
  const [regPrimaryBridge, setRegPrimaryBridge] = useState("oneZero Hub LD4");
  const [regFailoverBridge, setRegFailoverBridge] = useState("PrimeXM LD4");
  const [regCapacity, setRegCapacity] = useState("5000");
  const [regLatency, setRegLatency] = useState("15");
  const [regError, setRegError] = useState<string | null>(null);

  // Unified gated sensitive action dialog (never nested with Sheet/Dialog)
  const [pendingAction, setPendingAction] = useState<PendingSensitiveState | null>(null);

  const rows = useMemo(
    () => computeClusterUtilization(clusters, tradingAccounts),
    [clusters],
  );

  const archetypeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const typeId of PROP_FIRM_TYPE_ORDER) {
      counts[typeId] = rows.filter((r) =>
        getCompatibleFirmTypesForEngine(r.engine).some((t) => t === typeId),
      ).length;
    }
    return counts;
  }, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (archetypeFilter === "all") return true;
      if (archetypeFilter.startsWith("type:")) {
        const targetType = archetypeFilter.slice(5);
        return getCompatibleFirmTypesForEngine(r.engine).some((t) => t === targetType);
      }
      return r.engine === archetypeFilter;
    });
  }, [rows, archetypeFilter, statusFilter]);

  const selectedCluster = rows.find((r) => r.id === selectedClusterId) ?? null;
  const failoverCluster = rows.find((r) => r.id === failoverClusterId) ?? null;

  const avgLatency =
    rows.length > 0 ? Math.round(rows.reduce((s, r) => s + r.latencyMs, 0) / rows.length) : 0;
  const totalSeatsUsed = rows.reduce((s, r) => s + r.activeAccounts, 0);
  const totalCapacity = rows.reduce((s, r) => s + r.licenseCapacity, 0);
  const degradedCount = rows.filter((r) => r.status !== "operational").length;

  const handleFleetHealthProbe = (clusterId?: string) => {
    if (!canManage) return;
    probeClusterHealth(actor, clusterId);
    toast({
      title: clusterId ? "Cluster health probe complete" : "Fleet health probe complete",
      description: clusterId
        ? `Refreshed FIX relay latency and status for ${clusterId}.`
        : `Probed ${clusters.length} broker server clusters across all regions.`,
    });
  };

  const handleStatusChange = (
    cluster: ClusterUtilizationRow,
    status: BrokerServerCluster["status"],
  ) => {
    if (!canManage || cluster.status === status) return;
    if (status === "draining" || status === "offline") {
      // Close Sheet first to avoid nested dialogs
      setSelectedClusterId(null);
      setPendingAction({
        actionKey: "infra.cluster_status",
        title: `Set ${cluster.name} to ${status.toUpperCase()}`,
        consequence:
          status === "offline"
            ? `Submits a two-operator approval request to take ${cluster.name} offline and broadcast a critical advisory.`
            : `Submits a two-operator approval request to drain active FIX connections on ${cluster.name}.`,
        blastRadius: [
          `${cluster.assignedTenantIds.length} assigned prop firm(s)`,
          `${cluster.activeAccounts.toLocaleString()} active trading accounts`,
          "Broadcasts cross-app incident advisory to Prop Admin operators",
        ],
        twoOperator: true,
        approvalPayload: { clusterId: cluster.id, status },
        beforeState: {
          cluster: cluster.name,
          status: cluster.status,
          latencyMs: cluster.latencyMs,
        },
        afterState: {
          cluster: cluster.name,
          status,
          latencyMs: cluster.latencyMs,
        },
        execute: (reason) => {
          updateClusterStatus(cluster.id, status, actor, reason);
        },
      });
      return;
    }

    updateClusterStatus(cluster.id, status, actor, "Operator status update");
    toast({
      title: "Cluster status updated",
      description: `${cluster.name} marked as ${status} (audited).`,
    });
  };

  const toggleTenantAssignment = (
    cluster: ClusterUtilizationRow,
    tenantId: string,
    assigned: boolean,
  ) => {
    if (!canManage) return;
    const tenantName = firmTenants.find((t) => t.id === tenantId)?.name ?? tenantId;
    if (assigned) {
      const nextIds = Array.from(new Set([...cluster.assignedTenantIds, tenantId]));
      updateClusterTenants(cluster.id, nextIds, actor, `Assigned ${tenantName}`);
      toast({
        title: `${tenantName} assigned`,
        description: `Routed to ${cluster.name}.`,
      });
      return;
    }

    // Close Sheet before opening SensitiveActionDialog for unassignment
    setSelectedClusterId(null);
    const nextIds = cluster.assignedTenantIds.filter((id) => id !== tenantId);
    setPendingAction({
      actionKey: "infra.tenant_unassign",
      title: `Unassign ${tenantName} from ${cluster.name}`,
      consequence: `Removes ${tenantName}'s routing pin from ${cluster.name} (${cluster.engine}).`,
      blastRadius: [
        `Affected firm: ${tenantName}`,
        "New logins for this firm will no longer route to this cluster",
      ],
      tenantId,
      beforeState: {
        cluster: cluster.name,
        assignedTenantCount: cluster.assignedTenantIds.length,
        tenantAssigned: true,
      },
      afterState: {
        cluster: cluster.name,
        assignedTenantCount: nextIds.length,
        tenantAssigned: false,
      },
      execute: (reason) => {
        updateClusterTenants(cluster.id, nextIds, actor, reason);
        toast({
          title: `${tenantName} unassigned`,
          description: `Removed from ${cluster.name} (audited).`,
        });
      },
    });
  };

  const openFailoverSimulator = (clusterId: string) => {
    // Always close Sheet before opening Failover Simulator Dialog
    setSelectedClusterId(null);
    setFailoverClusterId(clusterId);
  };

  const handleContinueFailoverToApproval = (cluster: ClusterUtilizationRow) => {
    const projectedLatency = estimateFailoverLatencyMs(cluster);
    // Close simulator dialog before opening SensitiveActionDialog
    setFailoverClusterId(null);
    setPendingAction({
      actionKey: "infra.cluster_failover",
      title: `Commit Bridge Failover — ${cluster.name}`,
      consequence: `Submits a two-operator request to reroute live ${cluster.engine} traffic from ${cluster.primaryBridge} to ${cluster.failoverBridge}.`,
      blastRadius: [
        `${cluster.assignedTenantIds.length} assigned prop firm(s) affected`,
        `${cluster.activeAccounts.toLocaleString()} active trading accounts handed off (~350ms FIX cutover)`,
        "Broadcasts cross-app incident advisory to Prop Admin operators",
      ],
      twoOperator: true,
      approvalPayload: { clusterId: cluster.id },
      beforeState: {
        primaryBridge: cluster.primaryBridge,
        failoverBridge: cluster.failoverBridge,
        latencyMs: cluster.latencyMs,
        status: cluster.status,
      },
      afterState: {
        primaryBridge: cluster.failoverBridge,
        failoverBridge: cluster.primaryBridge,
        estimatedLatencyMs: projectedLatency,
        status: "operational",
      },
      execute: (reason) => {
        executeClusterFailover(cluster.id, actor, reason);
      },
    });
  };

  const handleRegisterCluster = () => {
    if (!canManage) return;
    const name = regName.trim();
    const region = regRegion.trim();
    const primaryBridge = regPrimaryBridge.trim();
    const failoverBridge = regFailoverBridge.trim();
    const capacity = Number(regCapacity);
    const latency = Number(regLatency);

    if (!name || name.length < 3) {
      setRegError("Enter a cluster name (at least 3 characters).");
      return;
    }
    if (!region || !primaryBridge || !failoverBridge) {
      setRegError("Region, primary bridge, and failover bridge are required.");
      return;
    }
    if (primaryBridge.toLowerCase() === failoverBridge.toLowerCase()) {
      setRegError("Failover bridge must differ from primary bridge.");
      return;
    }
    if (!Number.isInteger(capacity) || capacity < 100) {
      setRegError("License capacity must be an integer of at least 100 seats.");
      return;
    }
    if (!Number.isFinite(latency) || latency < 1 || latency > 1000) {
      setRegError("Initial latency must be between 1ms and 1000ms.");
      return;
    }

    setRegError(null);
    const created = registerBrokerCluster(
      {
        name,
        engine: regEngine,
        region,
        primaryBridge,
        failoverBridge,
        licenseCapacity: capacity,
        latencyMs: Math.round(latency),
        tickRatePerSec: 2500,
        assignedTenantIds: [],
      },
      actor,
    );
    setRegisterOpen(false);
    setRegName("");
    toast({
      title: `Registered ${created.name}`,
      description: `${created.engine} cluster online in ${created.region}.`,
    });
  };

  const handleExport = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "id", header: "Cluster ID", value: (r) => r.id },
        { key: "name", header: "Server Cluster", value: (r) => r.name },
        { key: "engine", header: "Engine", value: (r) => r.engine },
        { key: "region", header: "Region", value: (r) => r.region },
        { key: "primaryBridge", header: "Primary Bridge", value: (r) => r.primaryBridge },
        { key: "failoverBridge", header: "Failover Bridge", value: (r) => r.failoverBridge },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "latencyMs", header: "Latency ms", value: (r) => r.latencyMs },
        { key: "activeAccounts", header: "Active Accounts", value: (r) => r.activeAccounts },
        { key: "licenseCapacity", header: "License Capacity", value: (r) => r.licenseCapacity },
      ],
      `broker-servers-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<ClusterUtilizationRow>[] = [
    {
      key: "name",
      header: "Cluster",
      sortValue: (r) => r.name,
      cell: (r) => (
        <div>
          <p className="text-sm font-medium text-foreground">{r.name}</p>
          <p className="text-[11px] text-muted-foreground">{r.region}</p>
        </div>
      ),
    },
    {
      key: "engine",
      header: "Engine",
      sortValue: (r) => r.engine,
      cell: (r) => (
        <Badge variant="outline" className="font-mono text-[10px]">
          {r.engine}
        </Badge>
      ),
    },
    {
      key: "primaryBridge",
      header: "Liquidity Bridge",
      sortValue: (r) => r.primaryBridge,
      cell: (r) => (
        <div className="text-xs">
          <p className="font-medium text-foreground">{r.primaryBridge}</p>
          <p className="text-[11px] text-muted-foreground">Failover: {r.failoverBridge}</p>
        </div>
      ),
    },
    {
      key: "latencyMs",
      header: "Latency / Ticks",
      numeric: true,
      sortValue: (r) => r.latencyMs,
      cell: (r) => (
        <span
          className={cn(
            "font-mono text-xs tabular-nums",
            r.latencyMs > 40 ? "font-semibold text-amber-700 dark:text-amber-400" : "",
          )}
        >
          {r.latencyMs}ms · {r.tickRatePerSec}/s
        </span>
      ),
    },
    {
      key: "utilizationPct",
      header: "Seat Utilization",
      sortValue: (r) => r.utilizationPct,
      cell: (r) => (
        <div className="w-32 space-y-1">
          <div className="flex justify-between font-mono text-[11px] tabular-nums">
            <span>{r.activeAccounts}</span>
            <span className="text-muted-foreground">/ {r.licenseCapacity}</span>
          </div>
          <Progress value={r.utilizationPct} className="h-1.5" />
        </div>
      ),
    },
    {
      key: "tenants",
      header: "Firms",
      numeric: true,
      sortValue: (r) => r.assignedTenantIds.length,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums">{r.assignedTenantIds.length}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      cell: (r) => (
        <StatusBadge
          tone={
            r.status === "operational"
              ? "success"
              : r.status === "degraded" || r.status === "draining"
                ? "warning"
                : "danger"
          }
        >
          {r.status}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "Action",
      cell: (r) => (
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          disabled={!canManage}
          onClick={(e) => {
            e.stopPropagation();
            openFailoverSimulator(r.id);
          }}
        >
          <ArrowRightLeft className="me-1 h-3 w-3" /> Failover
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  degradedCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    degradedCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {degradedCount > 0
                  ? `${degradedCount} cluster${degradedCount === 1 ? "" : "s"} degraded or draining`
                  : "All broker clusters operational"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
              {lastProbedAt ? (
                <span className="text-[11px] text-muted-foreground">
                  Last probe: {formatUtc(lastProbedAt)}
                </span>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Trading Servers &amp; Liquidity Bridges
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage MT4/MT5, DXTrade, cTrader, Rithmic, Equities, and Crypto server clusters, seat headroom, health probes, and two-operator liquidity bridge failovers.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              disabled={!canManage}
              onClick={() => {
                setRegError(null);
                setRegisterOpen(true);
              }}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Register Cluster
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!canManage}
              onClick={() => handleFleetHealthProbe()}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Health Probe
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("bridge-sync-log")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Activity className="h-3.5 w-3.5" /> Bridge Sync Log
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Broker server metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Server Clusters</span>
              <Server className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {rows.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {failoverHistory.length} failover event{failoverHistory.length === 1 ? "" : "s"} logged
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Seats / Cap</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalSeatsUsed.toLocaleString()} / {totalCapacity.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {totalCapacity > 0 ? Math.round((totalSeatsUsed / totalCapacity) * 100) : 0}% fleet license utilization
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Mean Bridge Latency</span>
              <Zap
                className={cn(
                  "h-4 w-4 shrink-0",
                  avgLatency > 50
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {avgLatency} ms
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Across primary FIX hubs</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Degraded / Draining</span>
              <RefreshCw
                className={cn(
                  "h-4 w-4 shrink-0",
                  degradedCount > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {degradedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Non-operational clusters</p>
          </div>
        </section>

        {/* ══ ZONE 3: Cluster Registry DataTable ══ */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="font-serif text-sm font-semibold">
                  Broker Server Clusters
                </CardTitle>
                <CardDescription className="text-xs">
                  Select any cluster to inspect telemetry, probe health, update state, or manage assigned prop firms.
                </CardDescription>
              </div>
              <div
                className="inline-flex flex-wrap gap-0.5 rounded-md border bg-muted/40 p-0.5"
                role="group"
                aria-label="Filter by firm archetype"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={archetypeFilter === "all" ? "default" : "ghost"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setArchetypeFilter("all")}
                >
                  All ({rows.length})
                </Button>
                {PROP_FIRM_TYPE_ORDER.map((typeId) => (
                  <Button
                    key={typeId}
                    type="button"
                    size="sm"
                    variant={archetypeFilter === `type:${typeId}` ? "default" : "ghost"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setArchetypeFilter(`type:${typeId}`)}
                  >
                    {PROP_FIRM_TYPE_CATALOG[typeId].shortLabel} ({archetypeCounts[typeId] ?? 0})
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(r) => r.id}
              searchableText={(r) =>
                `${r.name} ${r.engine} ${r.region} ${r.primaryBridge} ${r.failoverBridge} ${r.status}`
              }
              searchPlaceholder="Search cluster, engine, bridge, or status…"
              onRowClick={(r) => setSelectedClusterId(r.id)}
              pageSize={10}
              toolbar={
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                >
                  <SelectTrigger className="h-9 w-40 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="operational">Operational</SelectItem>
                    <SelectItem value="degraded">Degraded</SelectItem>
                    <SelectItem value="draining">Draining</SelectItem>
                    <SelectItem value="offline">Offline</SelectItem>
                  </SelectContent>
                </Select>
              }
              emptyTitle="No clusters found"
              emptyDescription="No server clusters match the selected archetype and status filters."
            />
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Failover History Feed ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-serif text-sm font-semibold">
              <History className="h-4 w-4 text-primary" />
              Failover History Feed
            </CardTitle>
            <CardDescription className="text-xs">
              Immutable ledger of executed liquidity bridge failovers across broker clusters.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {failoverHistory.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No bridge failovers executed yet. Use the Failover simulator on any cluster to initiate a two-operator cutover.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {failoverHistory.slice(0, 8).map((ev) => {
                  const delta = ev.nextLatencyMs - ev.prevLatencyMs;
                  return (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                          <span>{ev.clusterName}</span>
                          <span className="text-muted-foreground">·</span>
                          <span className="font-mono text-[11px]">{ev.fromBridge}</span>
                          <ArrowRight className="h-3 w-3 text-muted-foreground rtl:rotate-180" />
                          <span className="font-mono text-[11px] text-primary">{ev.toBridge}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          By {ev.actor} · {formatUtc(ev.at)} · {ev.reason}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "font-mono text-[11px] font-semibold tabular-nums",
                          delta <= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400",
                        )}
                      >
                        {ev.prevLatencyMs}ms ({delta > 0 ? `+${delta}` : delta}ms)
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </PageContent>

      {/* Cluster Inspector Sheet */}
      <Sheet open={Boolean(selectedCluster)} onOpenChange={(o) => !o && setSelectedClusterId(null)}>
        <SheetContent size="lg">
          {selectedCluster ? (
            <>
              <SheetHeader>
                <SheetTitle className="font-serif">{selectedCluster.name}</SheetTitle>
                <SheetDescription>
                  {selectedCluster.engine} · {selectedCluster.region}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-5">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Primary Bridge</p>
                    <p className="mt-1 font-medium text-foreground">{selectedCluster.primaryBridge}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Failover Bridge</p>
                    <p className="mt-1 font-medium text-foreground">{selectedCluster.failoverBridge}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Ping / Tick Rate</p>
                    <p className="mt-1 font-mono font-medium text-foreground tabular-nums">
                      {selectedCluster.latencyMs}ms · {selectedCluster.tickRatePerSec}/s
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">License Usage</p>
                    <p className="mt-1 font-mono font-medium text-foreground tabular-nums">
                      {selectedCluster.activeAccounts} / {selectedCluster.licenseCapacity} ({selectedCluster.utilizationPct}%)
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Cluster Operational State
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["operational", "degraded", "draining", "offline"] as const).map((st) => (
                      <Button
                        key={st}
                        type="button"
                        size="sm"
                        disabled={!canManage}
                        variant={selectedCluster.status === st ? "default" : "outline"}
                        className="capitalize"
                        onClick={() => handleStatusChange(selectedCluster, st)}
                      >
                        {st}
                      </Button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Draining and offline transitions require two-operator maker-checker approval.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Assigned Prop Firms
                    </Label>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {selectedCluster.assignedTenantIds.length} active
                    </span>
                  </div>
                  <div className="space-y-2 rounded-md border p-3">
                    {firmTenants.map((t) => {
                      const checked = selectedCluster.assignedTenantIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className="flex cursor-pointer items-center justify-between gap-2 py-1 text-xs"
                        >
                          <span className="flex items-center gap-2">
                            <Checkbox
                              checked={checked}
                              disabled={!canManage}
                              onCheckedChange={(v) =>
                                toggleTenantAssignment(selectedCluster, t.id, Boolean(v))
                              }
                            />
                            <span className="font-medium text-foreground">{t.name}</span>
                          </span>
                          <span className="capitalize text-muted-foreground">{t.plan}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </SheetBody>
              <SheetFooter className="flex-wrap sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedClusterId(null)}
                >
                  Done
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!canManage}
                    onClick={() => handleFleetHealthProbe(selectedCluster.id)}
                  >
                    <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Probe Health
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!canManage}
                    onClick={() => openFailoverSimulator(selectedCluster.id)}
                  >
                    <ArrowRightLeft className="me-1.5 h-3.5 w-3.5" /> Simulate Failover
                  </Button>
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Register Cluster Dialog */}
      <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-serif">Register Broker Server Cluster</DialogTitle>
            <DialogDescription>
              Add a new execution cluster with primary and failover liquidity bridge targets.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="reg-name" className="text-xs">Cluster Name</Label>
                <Input
                  id="reg-name"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. MT5-Live-FR2-Cluster-C"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Engine</Label>
                <Select
                  value={regEngine}
                  onValueChange={(v) => setRegEngine(v as BrokerServerCluster["engine"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ENGINE_OPTIONS.map((eng) => (
                      <SelectItem key={eng} value={eng}>
                        {eng}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="reg-region" className="text-xs">Region / Data Center</Label>
              <Input
                id="reg-region"
                value={regRegion}
                onChange={(e) => setRegRegion(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="reg-primary" className="text-xs">Primary Bridge</Label>
                <Input
                  id="reg-primary"
                  value={regPrimaryBridge}
                  onChange={(e) => setRegPrimaryBridge(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-failover" className="text-xs">Failover Bridge</Label>
                <Input
                  id="reg-failover"
                  value={regFailoverBridge}
                  onChange={(e) => setRegFailoverBridge(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="reg-capacity" className="text-xs">License Capacity</Label>
                <Input
                  id="reg-capacity"
                  type="number"
                  min={100}
                  step={100}
                  value={regCapacity}
                  onChange={(e) => setRegCapacity(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-latency" className="text-xs">Initial Latency (ms)</Label>
                <Input
                  id="reg-latency"
                  type="number"
                  min={1}
                  max={1000}
                  value={regLatency}
                  onChange={(e) => setRegLatency(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
            </div>
            {regError ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {regError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRegisterOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleRegisterCluster}>Register Cluster</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Liquidity Bridge Live Failover Simulator Dialog */}
      <Dialog
        open={Boolean(failoverCluster)}
        onOpenChange={(o) => !o && setFailoverClusterId(null)}
      >
        <DialogContent className="sm:max-w-lg">
          {failoverCluster
            ? (() => {
                const affectedFirms = firmTenants.filter((t) =>
                  failoverCluster.assignedTenantIds.includes(t.id),
                );
                const projectedLatency = estimateFailoverLatencyMs(failoverCluster);
                const latencyDelta = projectedLatency - failoverCluster.latencyMs;
                const estSpreadDeltaPips =
                  failoverCluster.status === "degraded" ? -0.18 : 0.08;
                return (
                  <>
                    <DialogHeader>
                      <DialogTitle className="flex items-center gap-2 font-serif">
                        <ArrowRightLeft className="h-4 w-4 text-primary" /> Simulate Liquidity Bridge Failover
                      </DialogTitle>
                      <DialogDescription>
                        Pre-flight impact simulation for rerouting {failoverCluster.name} ({failoverCluster.engine}) from{" "}
                        <strong>{failoverCluster.primaryBridge}</strong> to{" "}
                        <strong>{failoverCluster.failoverBridge}</strong>.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
                        <div className="rounded-md border bg-muted/30 p-2.5">
                          <p className="text-muted-foreground">Active Accounts</p>
                          <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                            {failoverCluster.activeAccounts.toLocaleString()}
                          </p>
                        </div>
                        <div className="rounded-md border bg-muted/30 p-2.5">
                          <p className="text-muted-foreground">Latency Delta</p>
                          <p
                            className={cn(
                              "mt-1 flex flex-wrap items-center gap-1 font-mono text-sm font-semibold tabular-nums",
                              latencyDelta < 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : latencyDelta > 0
                                  ? "text-rose-700 dark:text-rose-400"
                                  : "text-foreground",
                            )}
                          >
                            <span>{failoverCluster.latencyMs}ms</span>
                            <ArrowRight className="h-3 w-3 shrink-0 rtl:rotate-180" />
                            <span>{projectedLatency}ms</span>
                            <span className="text-xs">
                              ({latencyDelta > 0 ? `+${latencyDelta}` : latencyDelta}ms)
                            </span>
                          </p>
                        </div>
                        <div className="rounded-md border bg-muted/30 p-2.5">
                          <p className="text-muted-foreground">Est. Spread Delta</p>
                          <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                            {estSpreadDeltaPips >= 0 ? "+" : ""}
                            {estSpreadDeltaPips.toFixed(2)} pips
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">
                          Affected Prop Firms ({affectedFirms.length})
                        </Label>
                        <div className="flex flex-wrap gap-1.5 rounded-md border p-2.5">
                          {affectedFirms.length === 0 ? (
                            <span className="text-xs text-muted-foreground">
                              No prop firms currently pinned to this cluster.
                            </span>
                          ) : (
                            affectedFirms.map((f) => (
                              <Badge key={f.id} variant="secondary" className="text-xs">
                                {f.name} ({f.plan})
                              </Badge>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-300">
                        Open market orders and stop-loss brackets remain preserved during the ~350ms FIX session handoff. Committing enters two-operator Approval Center review before executing.
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setFailoverClusterId(null)}>
                        Cancel
                      </Button>
                      <Button onClick={() => handleContinueFailoverToApproval(failoverCluster)}>
                        <ArrowRightLeft className="me-1.5 h-3.5 w-3.5" /> Continue to 2FA
                      </Button>
                    </DialogFooter>
                  </>
                );
              })()
            : null}
        </DialogContent>
      </Dialog>

      <SensitiveActionDialog
        open={Boolean(pendingAction)}
        onOpenChange={(o) => !o && setPendingAction(null)}
        actionKey={pendingAction?.actionKey ?? "infra.cluster_failover"}
        title={pendingAction?.title ?? ""}
        consequence={pendingAction?.consequence ?? ""}
        blastRadius={pendingAction?.blastRadius}
        twoOperator={pendingAction?.twoOperator}
        approvalPayload={pendingAction?.approvalPayload}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        tenantId={pendingAction?.tenantId}
        requireReason
        onExecute={(reason) => {
          pendingAction?.execute(reason);
        }}
      />
    </Page>
  );
}
