"use client";

/**
 * Multi-Bridge Cluster Telemetry — Terra Operations Control Plane.
 *
 * Wired to live `bridge-infra-store.ts` (`useBridgeClusters`,
 * `pollBridgeClusterProbes`, `recycleBridgeClusterPool`,
 * `setBridgeClusterStatus`, `scaleBridgeSeatCap`) and `useTenants()`.
 */

import { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Download,
  Lock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Wifi,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  pollBridgeClusterProbes,
  recycleBridgeClusterPool,
  scaleBridgeSeatCap,
  setBridgeClusterStatus,
  useBridgeClusters,
  type BridgeClusterNode,
  type BridgeClusterStatus,
} from "@/lib/platform/bridge-infra-store";
import { cn } from "@/lib/utils";

function formatPolledAt(iso?: string): string {
  if (!iso) return "Not polled yet";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d) + " UTC"
  );
}

function clusterTone(status: BridgeClusterStatus): "success" | "warning" | "danger" {
  if (status === "healthy") return "success";
  if (status === "draining") return "danger";
  return "warning";
}

export function BridgeClusterTelemetryPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const clusters = useBridgeClusters();
  const tenants = useTenants();

  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [recycleTarget, setRecycleTarget] = useState<BridgeClusterNode | null>(null);
  const [statusTarget, setStatusTarget] = useState<{
    cluster: BridgeClusterNode;
    nextStatus: BridgeClusterStatus;
  } | null>(null);

  // Scale Seat Cap modal (closes cleanly before opening SensitiveActionDialog)
  const [scaleDraftTarget, setScaleDraftTarget] = useState<BridgeClusterNode | null>(null);
  const [scaleDraftQuota, setScaleDraftQuota] = useState("");
  const [scaleConfirmTarget, setScaleConfirmTarget] = useState<{
    cluster: BridgeClusterNode;
    nextQuota: number;
  } | null>(null);

  const selectedCluster = useMemo(
    () => (selectedClusterId ? clusters.find((c) => c.id === selectedClusterId) ?? null : null),
    [clusters, selectedClusterId],
  );

  // Guard empty-array math against -Infinity and NaN
  const totalLogins = clusters.reduce((s, c) => s + c.activeLogins, 0);
  const totalQuota = clusters.reduce((s, c) => s + c.seatQuota, 0);
  const utilizationPct = totalQuota > 0 ? Math.round((totalLogins / totalQuota) * 100) : 0;
  const degradedCount = clusters.filter((c) => c.status !== "healthy").length;
  const maxLagMs = clusters.length > 0 ? Math.max(...clusters.map((c) => c.webhookLagMs)) : 0;

  const tenantNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) map.set(t.id, t.name);
    return map;
  }, [tenants]);

  const handlePollProbes = () => {
    if (!canManage) return;
    pollBridgeClusterProbes(user.name);
    toast({
      title: "Telemetry refreshed",
      description: `Polled ${clusters.length} regional bridge cluster probe${clusters.length === 1 ? "" : "s"}.`,
    });
  };

  const handleExportCsv = () => {
    recordAudit({
      actor: user.name,
      action: "bridge_cluster.exported",
      target: "bridge-cluster-telemetry",
      severity: "info",
      detail: `Exported bridge cluster telemetry (${clusters.length} cluster(s)).`,
    });
    exportToCsv(
      clusters,
      [
        { key: "id", header: "Cluster ID", value: (c) => c.id },
        { key: "platform", header: "Platform", value: (c) => c.platform },
        { key: "region", header: "Region", value: (c) => c.region },
        {
          key: "tenants",
          header: "Tenants",
          value: (c) =>
            c.tenants.map((t) => tenantNameById.get(t.id) ?? t.name).join("; "),
        },
        { key: "activeLogins", header: "Active Logins", value: (c) => c.activeLogins },
        { key: "seatQuota", header: "Seat Quota", value: (c) => c.seatQuota },
        {
          key: "utilizationPct",
          header: "Seat Utilization (%)",
          value: (c) => (c.seatQuota > 0 ? Math.round((c.activeLogins / c.seatQuota) * 100) : 0),
        },
        {
          key: "websocketConnections",
          header: "WebSocket Connections",
          value: (c) => c.websocketConnections,
        },
        { key: "managerPoolUsagePct", header: "Manager Pool (%)", value: (c) => c.managerPoolUsagePct },
        { key: "webhookLagMs", header: "Webhook Lag (ms)", value: (c) => c.webhookLagMs },
        { key: "status", header: "Status", value: (c) => c.status },
        { key: "lastPolledAt", header: "Last Polled (UTC)", value: (c) => c.lastPolledAt ?? "" },
      ],
      `bridge-cluster-telemetry-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const openRecycle = (cluster: BridgeClusterNode) => {
    setSelectedClusterId(null);
    setRecycleTarget(cluster);
  };

  const openStatusChange = (cluster: BridgeClusterNode, nextStatus: BridgeClusterStatus) => {
    setSelectedClusterId(null);
    setStatusTarget({ cluster, nextStatus });
  };

  const openScaleModal = (cluster: BridgeClusterNode) => {
    setSelectedClusterId(null);
    setScaleDraftTarget(cluster);
    setScaleDraftQuota(String(cluster.seatQuota));
  };

  const handleProceedScale = () => {
    if (!scaleDraftTarget) return;
    const numeric = Math.round(Number(scaleDraftQuota));
    if (!Number.isFinite(numeric) || numeric < scaleDraftTarget.activeLogins) return;
    const cluster = scaleDraftTarget;
    setScaleDraftTarget(null);
    setScaleConfirmTarget({ cluster, nextQuota: numeric });
  };

  const columns: Column<BridgeClusterNode>[] = [
    {
      key: "id",
      header: "Cluster",
      sortValue: (c) => c.id,
      cell: (c) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-[10px]">
              {c.id}
            </Badge>
            <span className="truncate font-medium">{c.platform}</span>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {c.tenants.map((t) => tenantNameById.get(t.id) ?? t.name).join(" · ")}
          </p>
        </div>
      ),
    },
    {
      key: "region",
      header: "Region",
      sortValue: (c) => c.region,
      cell: (c) => <span className="font-mono text-xs">{c.region}</span>,
    },
    {
      key: "activeLogins",
      header: "Active Seats / Quota",
      numeric: true,
      sortValue: (c) => (c.seatQuota > 0 ? c.activeLogins / c.seatQuota : 0),
      cell: (c) => {
        const pct = c.seatQuota > 0 ? Math.round((c.activeLogins / c.seatQuota) * 100) : 0;
        return (
          <div className="flex flex-col items-end">
            <span className="font-mono text-xs tabular-nums">
              {c.activeLogins.toLocaleString()} / {c.seatQuota.toLocaleString()}
            </span>
            <span className="text-[10px] tabular-nums text-muted-foreground">{pct}% utilized</span>
          </div>
        );
      },
    },
    {
      key: "managerPoolUsagePct",
      header: "Pool Load",
      numeric: true,
      sortValue: (c) => c.managerPoolUsagePct,
      cell: (c) => (
        <span
          className={cn(
            "font-mono text-xs tabular-nums",
            c.managerPoolUsagePct >= 80 && "font-semibold text-amber-700 dark:text-amber-400",
          )}
        >
          {c.managerPoolUsagePct}%
        </span>
      ),
    },
    {
      key: "webhookLagMs",
      header: "Webhook Lag",
      numeric: true,
      sortValue: (c) => c.webhookLagMs,
      cell: (c) => (
        <span
          className={cn(
            "font-mono text-xs tabular-nums",
            c.webhookLagMs > 100 && "font-semibold text-rose-600 dark:text-rose-400",
          )}
        >
          {c.webhookLagMs} ms
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (c) => c.status,
      cell: (c) => <StatusBadge tone={clusterTone(c.status)}>{c.status}</StatusBadge>,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (c) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedClusterId(c.id);
            }}
          >
            Inspect
          </Button>
          {canManage ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                openRecycle(c);
              }}
            >
              Recycle
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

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
                  clusters.some((c) => c.status === "draining")
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : degradedCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    clusters.some((c) => c.status === "draining")
                      ? "bg-rose-600 dark:bg-rose-400"
                      : degradedCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {degradedCount > 0
                  ? `${degradedCount} of ${clusters.length} cluster${clusters.length === 1 ? "" : "s"} degraded / draining`
                  : `All ${clusters.length} bridge cluster${clusters.length === 1 ? "" : "s"} healthy`}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Multi-Bridge Cluster Health &amp; Seat Metering
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live MT5 Manager, DXTrade, Rithmic, and DAS Trader FIX connection pools, seat quotas, and webhook latency telemetry.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={clusters.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
            {canManage ? (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={handlePollProbes}
                disabled={clusters.length === 0}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Poll Probes
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("bridge-sync-log")}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              Sync Log
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("broker-servers")}
            >
              <Server className="h-3.5 w-3.5" aria-hidden="true" />
              Broker Servers
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Bridge cluster metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Bridge Logins</span>
              <Server className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalLogins.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              of {totalQuota.toLocaleString()} licensed seats
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Seat Utilization</span>
              <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {utilizationPct}%
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              Across {clusters.length} regional bridge cluster{clusters.length === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Peak Webhook Lag</span>
              <Wifi className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                maxLagMs > 100
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {maxLagMs} ms
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {maxLagMs > 100 ? "Above 100ms SLA threshold" : "Within 100ms SLA"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Degraded / Draining</span>
              <ShieldAlert className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                degradedCount > 0
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {degradedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Pools requiring attention</p>
          </div>
        </section>

        {/* Charts with unique cluster IDs & theme CSS variables */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active Trading Logins by Cluster</CardTitle>
              <CardDescription>Real-time manager seat load keyed by unique cluster ID</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={clusters.map((c) => ({ cluster: c.id, logins: c.activeLogins }))}
                xKey="cluster"
                yKey="logins"
                color="var(--chart-1)"
                height={210}
                formatValue={(v) => `${Math.round(v / 1000)}k`}
                label="Active trading logins by unique bridge cluster ID"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Webhook &amp; Bridge Latency (ms)</CardTitle>
              <CardDescription>End-to-end execution feed lag per cluster ID</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={clusters.map((c) => ({ cluster: c.id, lagMs: c.webhookLagMs }))}
                xKey="cluster"
                yKey="lagMs"
                color="var(--chart-2)"
                height={210}
                formatValue={(v) => `${v}ms`}
                label="Webhook latency in milliseconds by unique bridge cluster ID"
              />
            </CardContent>
          </Card>
        </div>

        {/* Regional Clusters DataTable */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Regional Bridge Clusters &amp; Rate-Limit Telemetry</CardTitle>
            <CardDescription>
              Inspect active seats, recycle stalled connection pools, scale seat caps, or drain clusters under two-operator approval.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={clusters}
              rowKey={(c) => c.id}
              onRowClick={(c) => setSelectedClusterId(c.id)}
              searchableText={(c) =>
                `${c.id} ${c.platform} ${c.region} ${c.status} ${c.tenants.map((t) => t.name).join(" ")}`
              }
              searchPlaceholder="Filter cluster ID, platform, region, or tenant…"
              pageSize={10}
              emptyTitle="No bridge clusters configured"
              emptyDescription="Provision a broker bridge cluster to monitor live telemetry."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Reactive Cluster Inspector Sheet */}
      <Sheet
        open={selectedCluster !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedClusterId(null);
        }}
      >
        <SheetContent size="lg">
          {selectedCluster ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <span>{selectedCluster.platform}</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {selectedCluster.id}
                  </Badge>
                </SheetTitle>
                <SheetDescription>{selectedCluster.region}</SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                  <div>
                    <p className="text-muted-foreground">Cluster Health</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Polled: {formatPolledAt(selectedCluster.lastPolledAt)}
                    </p>
                  </div>
                  <StatusBadge tone={clusterTone(selectedCluster.status)}>
                    {selectedCluster.status}
                  </StatusBadge>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
                  <div>
                    <p className="text-muted-foreground">Active Logins</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {selectedCluster.activeLogins.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Seat Quota</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {selectedCluster.seatQuota.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">WebSockets</p>
                    <p className="mt-0.5 font-mono font-medium tabular-nums">
                      {selectedCluster.websocketConnections.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Webhook Lag</p>
                    <p className="mt-0.5 font-mono font-medium tabular-nums">
                      {selectedCluster.webhookLagMs} ms
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Manager Pool Usage</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {selectedCluster.managerPoolUsagePct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        selectedCluster.managerPoolUsagePct >= 80
                          ? "bg-amber-500 dark:bg-amber-400"
                          : "bg-emerald-500 dark:bg-emerald-400",
                      )}
                      style={{ width: `${Math.min(100, selectedCluster.managerPoolUsagePct)}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg border p-3">
                  <p className="font-medium text-foreground">Connected Tenants</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCluster.tenants.map((t) => (
                      <Button
                        key={t.id}
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => {
                          setSelectedClusterId(null);
                          navigate("tenant-detail", { id: t.id });
                        }}
                      >
                        {tenantNameById.get(t.id) ?? t.name}
                        <ArrowUpRight className="h-3 w-3 rtl:-scale-x-100" aria-hidden="true" />
                      </Button>
                    ))}
                  </div>
                </div>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedClusterId(null)}>
                  Close
                </Button>
                {canManage ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openRecycle(selectedCluster)}
                    >
                      <RefreshCw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Recycle Pool
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openScaleModal(selectedCluster)}
                    >
                      <SlidersHorizontal className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Scale Cap
                    </Button>
                    <Button
                      size="sm"
                      variant={selectedCluster.status === "draining" ? "default" : "destructive"}
                      onClick={() =>
                        openStatusChange(
                          selectedCluster,
                          selectedCluster.status === "draining" ? "healthy" : "draining",
                        )
                      }
                    >
                      {selectedCluster.status === "draining" ? (
                        <>
                          <PlayCircle className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                          Resume Cluster
                        </>
                      ) : (
                        <>
                          <PauseCircle className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                          Drain Cluster
                        </>
                      )}
                    </Button>
                  </div>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Scale Seat Cap Input Modal */}
      <Dialog
        open={scaleDraftTarget !== null}
        onOpenChange={(open) => {
          if (!open) setScaleDraftTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Scale Seat Cap</DialogTitle>
            <DialogDescription>
              {scaleDraftTarget
                ? `${scaleDraftTarget.id} (${scaleDraftTarget.platform}) · minimum ${scaleDraftTarget.activeLogins.toLocaleString()} active logins.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-xs">
            <Label htmlFor="cluster-seat-quota">New licensed seat quota</Label>
            <Input
              id="cluster-seat-quota"
              type="number"
              min={scaleDraftTarget?.activeLogins ?? 0}
              step={500}
              value={scaleDraftQuota}
              onChange={(e) => setScaleDraftQuota(e.target.value)}
              className="w-full font-mono tabular-nums"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setScaleDraftTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={
                !scaleDraftTarget ||
                !Number.isFinite(Number(scaleDraftQuota)) ||
                Number(scaleDraftQuota) < scaleDraftTarget.activeLogins
              }
              onClick={handleProceedScale}
            >
              Continue to 2FA
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Recycle Pool SensitiveActionDialog */}
      <SensitiveActionDialog
        open={recycleTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRecycleTarget(null);
        }}
        actionKey="bridge.recycle_pool"
        requireReason
        title={
          recycleTarget ? `Recycle pool on ${recycleTarget.id} (${recycleTarget.platform})` : "Recycle pool"
        }
        consequence="Briefly resets manager websocket connections on this regional cluster to clear pool pressure and lag."
        beforeState={
          recycleTarget
            ? {
                cluster: recycleTarget.id,
                managerPoolUsagePct: recycleTarget.managerPoolUsagePct,
                webhookLagMs: recycleTarget.webhookLagMs,
                status: recycleTarget.status,
              }
            : undefined
        }
        afterState={
          recycleTarget
            ? {
                cluster: recycleTarget.id,
                managerPoolUsagePct: Math.max(22, Math.round(recycleTarget.managerPoolUsagePct * 0.45)),
                webhookLagMs: Math.max(18, Math.round(recycleTarget.webhookLagMs * 0.35)),
                status: "healthy",
              }
            : undefined
        }
        onExecute={(reason) => {
          if (!recycleTarget) return;
          recycleBridgeClusterPool(recycleTarget.id, user.name, reason);
          toast({
            title: "Bridge pool recycled",
            description: `${recycleTarget.platform} (${recycleTarget.id}) reconnected cleanly.`,
          });
          setRecycleTarget(null);
        }}
      />

      {/* Scale Seat Cap SensitiveActionDialog */}
      <SensitiveActionDialog
        open={scaleConfirmTarget !== null}
        onOpenChange={(open) => {
          if (!open) setScaleConfirmTarget(null);
        }}
        actionKey="bridge.scale_seat_cap"
        requireReason
        title={
          scaleConfirmTarget
            ? `Update seat cap on ${scaleConfirmTarget.cluster.id} to ${scaleConfirmTarget.nextQuota.toLocaleString()}`
            : "Update seat cap"
        }
        consequence="Updates the licensed seat quota on the bridge cluster and logs the capacity change in the audit trail."
        beforeState={
          scaleConfirmTarget
            ? {
                cluster: scaleConfirmTarget.cluster.id,
                seatQuota: scaleConfirmTarget.cluster.seatQuota,
              }
            : undefined
        }
        afterState={
          scaleConfirmTarget
            ? {
                cluster: scaleConfirmTarget.cluster.id,
                seatQuota: scaleConfirmTarget.nextQuota,
              }
            : undefined
        }
        onExecute={(reason) => {
          if (!scaleConfirmTarget) return;
          scaleBridgeSeatCap(
            scaleConfirmTarget.cluster.id,
            scaleConfirmTarget.nextQuota,
            user.name,
            reason,
          );
          toast({
            title: "Seat cap updated",
            description: `${scaleConfirmTarget.cluster.id} quota set to ${scaleConfirmTarget.nextQuota.toLocaleString()}.`,
          });
          setScaleConfirmTarget(null);
        }}
      />

      {/* Two-Operator Drain / Resume Cluster Dialog */}
      <SensitiveActionDialog
        open={statusTarget !== null}
        onOpenChange={(open) => {
          if (!open) setStatusTarget(null);
        }}
        actionKey="bridge.cluster_status"
        twoOperator
        requireReason
        title={
          statusTarget
            ? `${statusTarget.nextStatus === "draining" ? "Drain" : "Resume"} cluster ${statusTarget.cluster.id}`
            : "Change cluster status"
        }
        consequence={
          statusTarget?.nextStatus === "draining"
            ? "Stops routing new sessions to this regional cluster and requires second-operator approval."
            : "Restores active session routing on this cluster after second-operator approval."
        }
        approvalPayload={
          statusTarget
            ? {
                clusterId: statusTarget.cluster.id,
                status: statusTarget.nextStatus,
              }
            : undefined
        }
        beforeState={
          statusTarget
            ? { cluster: statusTarget.cluster.id, status: statusTarget.cluster.status }
            : undefined
        }
        afterState={
          statusTarget
            ? { cluster: statusTarget.cluster.id, status: statusTarget.nextStatus }
            : undefined
        }
        onExecute={(reason) => {
          if (!statusTarget) return;
          setBridgeClusterStatus(
            statusTarget.cluster.id,
            statusTarget.nextStatus,
            user.name,
            reason,
          );
          setStatusTarget(null);
        }}
      />
    </Page>
  );
}
