"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { tradingAccounts } from "@/lib/platform/mock-data";
import {
  DEFAULT_BROKER_CLUSTERS,
  computeClusterUtilization,
  type BrokerServerCluster,
  type ClusterUtilizationRow,
} from "@/lib/platform/fleet-governance";
import { recordAudit } from "@/lib/platform/console-store";
import {
  publishCrossAppEvent,
  PROP_FIRM_TYPE_CATALOG,
  PROP_FIRM_TYPE_ORDER,
  getCompatibleFirmTypesForEngine,
} from "@pfaas/platform-core";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import {
  Server,
  Activity,
  Zap,
  ShieldCheck,
  Download,
  RefreshCw,
  ArrowRightLeft,
} from "lucide-react";

const STORAGE_KEY = "pfaas:platform-admin:broker-clusters";

function readClusters(): BrokerServerCluster[] {
  if (typeof window === "undefined") return DEFAULT_BROKER_CLUSTERS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BROKER_CLUSTERS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_BROKER_CLUSTERS;
    const existingIds = new Set(parsed.map((c: BrokerServerCluster) => c.id));
    const missing = DEFAULT_BROKER_CLUSTERS.filter((c) => !existingIds.has(c.id));
    return missing.length > 0 ? [...parsed, ...missing] : parsed;
  } catch {
    return DEFAULT_BROKER_CLUSTERS;
  }
}

export function BrokerServersPage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const firmTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);

  const [clusters, setClusters] = useState<BrokerServerCluster[]>(readClusters);
  const [engineFilter, setEngineFilter] = useState<string>("all");
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [failoverClusterId, setFailoverClusterId] = useState<string | null>(null);
  const [failoverConfirmCluster, setFailoverConfirmCluster] = useState<ClusterUtilizationRow | null>(null);

  const persistClusters = (next: BrokerServerCluster[]) => {
    setClusters(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore quota */
      }
    }
  };

  const rows = useMemo(
    () => computeClusterUtilization(clusters, tradingAccounts),
    [clusters],
  );

  const filteredRows = useMemo(() => {
    if (engineFilter === "all") return rows;
    if (engineFilter.startsWith("type:")) {
      const targetType = engineFilter.slice(5);
      return rows.filter((r) =>
        getCompatibleFirmTypesForEngine(r.engine).some((t) => t === targetType),
      );
    }
    return rows.filter((r) => r.engine === engineFilter);
  }, [rows, engineFilter]);

  const selectedCluster = rows.find((r) => r.id === selectedClusterId) ?? null;
  const failoverCluster = rows.find((r) => r.id === failoverClusterId) ?? null;

  const avgLatency = rows.length > 0 ? Math.round(rows.reduce((s, r) => s + r.latencyMs, 0) / rows.length) : 0;
  const totalSeatsUsed = rows.reduce((s, r) => s + r.activeAccounts, 0);
  const totalCapacity = rows.reduce((s, r) => s + r.licenseCapacity, 0);
  const degradedCount = rows.filter((r) => r.status !== "operational").length;

  const updateCluster = (id: string, updater: (c: BrokerServerCluster) => BrokerServerCluster) => {
    persistClusters(clusters.map((c) => (c.id === id ? updater(c) : c)));
  };

  const handleFailoverBridge = (cluster: ClusterUtilizationRow, reason?: string) => {
    const projectedLatency = Math.max(12, Math.round(cluster.latencyMs * 0.45));
    updateCluster(cluster.id, (c) => ({
      ...c,
      primaryBridge: c.failoverBridge,
      failoverBridge: c.primaryBridge,
      status: "operational",
      latencyMs: projectedLatency,
    }));
    recordAudit({
      actor: user.name,
      action: "infra.bridge_failover",
      target: cluster.name,
      severity: "warning",
      detail: `Committed liquidity bridge failover from ${cluster.primaryBridge} to ${cluster.failoverBridge} (${cluster.assignedTenantIds.length} firms, ${cluster.activeAccounts} active accounts, latency ${cluster.latencyMs}ms → ${projectedLatency}ms)${reason ? `; reason: ${reason}` : ""}`,
    });
    publishCrossAppEvent({
      type: "incident.published",
      source: "platform-admin",
      actor: user.name,
      title: `Liquidity Bridge Failover: ${cluster.name}`,
      detail: `${cluster.engine} traffic rerouted from ${cluster.primaryBridge} to ${cluster.failoverBridge} (${cluster.activeAccounts} accounts protected; latency ${projectedLatency}ms).`,
      severity: "warning",
      targetView: "notifications",
    });
    setFailoverClusterId(null);
    toast({
      title: "Liquidity bridge failed over",
      description: `${cluster.name} now routes via ${cluster.failoverBridge} (audited & broadcast).`,
    });
  };

  const handleStatusChange = (cluster: ClusterUtilizationRow, status: BrokerServerCluster["status"]) => {
    updateCluster(cluster.id, (c) => ({ ...c, status }));
    recordAudit({
      actor: user.name,
      action: "infra.cluster_status_changed",
      target: cluster.name,
      severity: status === "offline" || status === "draining" ? "warning" : "info",
      detail: `Trading server cluster ${cluster.name} status set to ${status}`,
    });
    toast({
      title: "Cluster status updated",
      description: `${cluster.name} marked as ${status} (audited).`,
    });
  };

  const toggleTenantAssignment = (cluster: ClusterUtilizationRow, tenantId: string, assigned: boolean) => {
    updateCluster(cluster.id, (c) => ({
      ...c,
      assignedTenantIds: assigned
        ? Array.from(new Set([...c.assignedTenantIds, tenantId]))
        : c.assignedTenantIds.filter((id) => id !== tenantId),
    }));
    const tName = firmTenants.find((t) => t.id === tenantId)?.name ?? tenantId;
    recordAudit({
      actor: user.name,
      action: assigned ? "infra.tenant_cluster_assigned" : "infra.tenant_cluster_unassigned",
      target: `${cluster.name} · ${tName}`,
      tenantId,
      severity: "info",
      detail: `${assigned ? "Assigned" : "Removed"} ${tName} ${assigned ? "to" : "from"} ${cluster.name}`,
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
      cell: (r) => (
        <div>
          <p className="font-medium text-sm">{r.name}</p>
          <p className="text-[11px] text-muted-foreground">{r.region}</p>
        </div>
      ),
      sortValue: (r) => r.name,
    },
    {
      key: "engine",
      header: "Engine",
      cell: (r) => <Badge variant="outline" className="text-[10px] font-mono">{r.engine}</Badge>,
      sortValue: (r) => r.engine,
    },
    {
      key: "primaryBridge",
      header: "Liquidity Bridge",
      cell: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.primaryBridge}</p>
          <p className="text-[10px] text-muted-foreground">Failover: {r.failoverBridge}</p>
        </div>
      ),
    },
    {
      key: "latencyMs",
      header: "Latency / Ticks",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.latencyMs}ms · {r.tickRatePerSec}/s
        </span>
      ),
      sortValue: (r) => r.latencyMs,
    },
    {
      key: "utilizationPct",
      header: "Seat Utilization",
      cell: (r) => (
        <div className="w-32 space-y-1">
          <div className="flex justify-between text-[11px] font-mono tabular-nums">
            <span>{r.activeAccounts}</span>
            <span className="text-muted-foreground">/ {r.licenseCapacity}</span>
          </div>
          <Progress value={r.utilizationPct} className="h-1.5" />
        </div>
      ),
      sortValue: (r) => r.utilizationPct,
    },
    {
      key: "tenants",
      header: "Assigned Firms",
      numeric: true,
      cell: (r) => <span className="font-mono text-xs tabular-nums">{r.assignedTenantIds.length}</span>,
      sortValue: (r) => r.assignedTenantIds.length,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <StatusBadge tone={r.status === "operational" ? "success" : r.status === "degraded" || r.status === "draining" ? "warning" : "danger"}>
          {r.status}
        </StatusBadge>
      ),
      sortValue: (r) => r.status,
    },
    {
      key: "failover",
      header: "",
      cell: (r) => (
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          onClick={(e) => {
            e.stopPropagation();
            setFailoverClusterId(r.id);
          }}
        >
          <ArrowRightLeft className="me-1 h-3 w-3" /> Simulate Failover
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Trading Servers & Liquidity Bridges"
        description="Manage MT5, DXTrade, cTrader, and Match-Trader server clusters, license seat headroom, and primary/failover bridge routing across prop firms."
        icon={Server}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate("bridge-sync-log")}>
              <Activity className="me-1.5 h-3.5 w-3.5" /> Bridge Sync Log
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
          </>
        }
      />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Server Clusters" value={rows.length} icon={Server} tone="positive" />
          <MetricCard
            label="Active Seats / Cap"
            value={`${totalSeatsUsed.toLocaleString()} / ${totalCapacity.toLocaleString()}`}
            icon={ShieldCheck}
          />
          <MetricCard
            label="Mean Bridge Latency"
            value={`${avgLatency} ms`}
            icon={Zap}
            tone={avgLatency > 50 ? "warning" : "positive"}
          />
          <MetricCard
            label="Degraded / Draining"
            value={degradedCount}
            icon={RefreshCw}
            tone={degradedCount > 0 ? "warning" : "positive"}
          />
        </div>

        <Card>
          <CardHeader className="pb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold">Broker Server Clusters</h2>
              <p className="text-xs text-muted-foreground">
                Select any cluster to fail over its bridge, drain connections, or assign prop firms.
              </p>
            </div>
            <div className="inline-flex flex-wrap gap-0.5 rounded-md border bg-muted/40 p-0.5" role="group" aria-label="Filter by firm type or engine">
              <Button
                type="button"
                size="sm"
                variant={engineFilter === "all" ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setEngineFilter("all")}
              >
                All ({rows.length})
              </Button>
              {PROP_FIRM_TYPE_ORDER.map((typeId) => (
                <Button
                  key={typeId}
                  type="button"
                  size="sm"
                  variant={engineFilter === `type:${typeId}` ? "default" : "ghost"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setEngineFilter(`type:${typeId}`)}
                >
                  {PROP_FIRM_TYPE_CATALOG[typeId].shortLabel}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(r) => r.id}
              searchableText={(r) => `${r.name} ${r.engine} ${r.region} ${r.primaryBridge}`}
              searchPlaceholder="Search server cluster, engine, or bridge…"
              onRowClick={(r) => setSelectedClusterId(r.id)}
              pageSize={10}
              emptyTitle="No clusters found"
              emptyDescription="No server clusters match the selected engine filter."
            />
          </CardContent>
        </Card>
      </PageContent>

      <Sheet open={Boolean(selectedCluster)} onOpenChange={(o) => !o && setSelectedClusterId(null)}>
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          {selectedCluster ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedCluster.name}</SheetTitle>
                <SheetDescription>
                  {selectedCluster.engine} · {selectedCluster.region}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-6 space-y-5">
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
                        variant={selectedCluster.status === st ? "default" : "outline"}
                        className="capitalize"
                        onClick={() => handleStatusChange(selectedCluster, st)}
                      >
                        {st}
                      </Button>
                    ))}
                  </div>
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
                          className="flex items-center justify-between gap-2 text-xs cursor-pointer py-1"
                        >
                          <span className="flex items-center gap-2">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(v) => toggleTenantAssignment(selectedCluster, t.id, Boolean(v))}
                            />
                            <span className="font-medium text-foreground">{t.name}</span>
                          </span>
                          <span className="text-muted-foreground capitalize">{t.plan}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
              <SheetFooter className="mt-6 flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => setFailoverClusterId(selectedCluster.id)}
                >
                  <ArrowRightLeft className="me-1.5 h-3.5 w-3.5" /> Simulate Failover
                </Button>
                <Button type="button" className="w-full sm:w-auto" onClick={() => setSelectedClusterId(null)}>
                  Done
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Liquidity Bridge Live Failover Simulator Dialog */}
      <Dialog open={Boolean(failoverCluster)} onOpenChange={(o) => !o && setFailoverClusterId(null)}>
        <DialogContent className="sm:max-w-lg">
          {failoverCluster ? (() => {
            const affectedFirms = firmTenants.filter((t) =>
              failoverCluster.assignedTenantIds.includes(t.id),
            );
            const projectedLatency = Math.max(12, Math.round(failoverCluster.latencyMs * 0.45));
            const latencyDelta = projectedLatency - failoverCluster.latencyMs;
            const estSpreadDeltaPips = failoverCluster.status === "degraded" ? -0.18 : 0.08;
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <ArrowRightLeft className="h-4 w-4 text-primary" /> Simulate Liquidity Bridge Failover
                  </DialogTitle>
                  <DialogDescription>
                    Pre-flight impact simulation for rerouting {failoverCluster.name} ({failoverCluster.engine}) from{" "}
                    <strong>{failoverCluster.primaryBridge}</strong> to{" "}
                    <strong>{failoverCluster.failoverBridge}</strong>.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-md border bg-muted/30 p-2.5">
                      <p className="text-muted-foreground">Active Accounts</p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                        {failoverCluster.activeAccounts.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/30 p-2.5">
                      <p className="text-muted-foreground">Latency Delta</p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {failoverCluster.latencyMs}ms → {projectedLatency}ms ({latencyDelta}ms)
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
                        <span className="text-xs text-muted-foreground">No prop firms currently pinned to this cluster.</span>
                      ) : (
                        affectedFirms.map((f) => (
                          <Badge key={f.id} variant="secondary" className="text-xs">
                            {f.name} ({f.plan})
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-md border border-amber-500/30 bg-amber-50/40 p-3 text-xs text-muted-foreground dark:bg-amber-950/15">
                    Open market orders and stop-loss brackets remain preserved during the ~350ms FIX session handoff. Committing writes an immutable audit log entry and broadcasts a cross-app status event to Prop Admin operators.
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setFailoverClusterId(null)}>
                    Cancel
                  </Button>
                  <Button
                    onClick={() => {
                      setFailoverConfirmCluster(failoverCluster);
                      setFailoverClusterId(null);
                    }}
                  >
                    <ArrowRightLeft className="me-1.5 h-3.5 w-3.5" /> Continue to 2FA
                  </Button>
                </DialogFooter>
              </>
            );
          })() : null}
        </DialogContent>
      </Dialog>

      <SensitiveActionDialog
        open={Boolean(failoverConfirmCluster)}
        onOpenChange={(o) => !o && setFailoverConfirmCluster(null)}
        actionKey="infra.bridge_failover"
        title={`Commit Bridge Failover — ${failoverConfirmCluster?.name ?? ""}`}
        consequence={`Reroutes live ${failoverConfirmCluster?.engine ?? ""} execution traffic from ${failoverConfirmCluster?.primaryBridge ?? ""} to ${failoverConfirmCluster?.failoverBridge ?? ""}.`}
        blastRadius={[
          `${failoverConfirmCluster?.assignedTenantIds.length ?? 0} assigned prop firms affected`,
          `${failoverConfirmCluster?.activeAccounts.toLocaleString() ?? 0} active trading accounts handed off (~350ms FIX cutover)`,
          "Broadcasts cross-app incident advisory to Prop Admin operators",
        ]}
        requireReason
        onExecute={(reason) => {
          if (failoverConfirmCluster) handleFailoverBridge(failoverConfirmCluster, reason);
          setFailoverConfirmCluster(null);
        }}
      />
    </Page>
  );
}
