"use client";

/**
 * Bridge Sync Log — Terra Operations Control Plane.
 *
 * Wired to live `bridge-infra-store.ts` (`useBridgeSyncLog`, `replayBridgeSync`,
 * `retryFailedBridgeSyncs`, `quarantineBridge`) and `useTenants()`. Computes
 * Bridge Health dynamically from live entries — zero inline localStorage,
 * zero unmounted timeouts, strict RBAC (`platform.infra.manage`), and
 * two-operator `SensitiveActionDialog` for bridge quarantine.
 */

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  quarantineBridge,
  replayBridgeSync,
  retryFailedBridgeSyncs,
  useBridgeSyncLog,
  type BridgeSyncDirection,
  type BridgeSyncEntry,
  type BridgeSyncStatus,
} from "@/lib/platform/bridge-infra-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Lock,
  RefreshCw,
  Server,
  ShieldBan,
  Sparkles,
  Wifi,
  XCircle,
} from "lucide-react";

function formatTimestamp(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d) + " UTC";
}

function statusTone(s: BridgeSyncStatus): "success" | "info" | "danger" | "warning" {
  switch (s) {
    case "success":
      return "success";
    case "in_progress":
      return "info";
    case "failed":
      return "danger";
    default:
      return "warning";
  }
}

export function BridgeSyncLogPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const entries = useBridgeSyncLog();
  const tenants = useTenants();

  const [bridgeFilter, setBridgeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | BridgeSyncStatus>("all");
  const [directionFilter, setDirectionFilter] = useState<"all" | BridgeSyncDirection>("all");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);

  const [bulkRetryOpen, setBulkRetryOpen] = useState(false);
  const [quarantineTarget, setQuarantineTarget] = useState<string | null>(null);

  const bridgeNames = useMemo(
    () => Array.from(new Set(entries.map((e) => e.bridge))).sort(),
    [entries],
  );

  const tenantOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) {
      if (t.id !== "platform") map.set(t.id, t.name);
    }
    for (const e of entries) {
      if (!map.has(e.tenantId)) map.set(e.tenantId, e.tenantName);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [tenants, entries]);

  const filtered = useMemo(
    () =>
      entries.filter((e) => {
        if (bridgeFilter !== "all" && e.bridge !== bridgeFilter) return false;
        if (statusFilter !== "all" && e.status !== statusFilter) return false;
        if (directionFilter !== "all" && e.direction !== directionFilter) return false;
        if (tenantFilter !== "all" && e.tenantId !== tenantFilter) return false;
        return true;
      }),
    [entries, bridgeFilter, statusFilter, directionFilter, tenantFilter],
  );

  const selectedEntry = useMemo(
    () => (selectedEntryId ? entries.find((e) => e.id === selectedEntryId) ?? null : null),
    [entries, selectedEntryId],
  );

  // Strictly count failed entries (never pending) for Retry Failed
  const failedEntries = useMemo(() => entries.filter((e) => e.status === "failed"), [entries]);
  const successes = entries.filter((e) => e.status === "success").length;
  const activeCount = entries.filter((e) => e.status === "in_progress" || e.status === "pending").length;
  const totalRecords = filtered.reduce((s, e) => s + e.records, 0);

  // Compute Bridge Health dynamically from live entries
  const bridgeHealth = useMemo(() => {
    const groups = new Map<string, BridgeSyncEntry[]>();
    for (const e of entries) {
      const list = groups.get(e.bridge) ?? [];
      list.push(e);
      groups.set(e.bridge, list);
    }
    return [...groups.entries()]
      .map(([bridge, list]) => {
        const sorted = [...list].sort(
          (a, b) =>
            (new Date(b.startedAtIso).getTime() || 0) -
            (new Date(a.startedAtIso).getTime() || 0),
        );
        const failedCount = list.filter((x) => x.status === "failed").length;
        const pendingCount = list.filter(
          (x) => x.status === "pending" || x.status === "in_progress",
        ).length;
        const latencies = list.filter((x) => x.latencyMs > 0).map((x) => x.latencyMs);
        const avgLatencyMs = latencies.length
          ? Math.round(latencies.reduce((s, n) => s + n, 0) / latencies.length)
          : 0;
        const errorRatePct = list.length ? (failedCount / list.length) * 100 : 0;
        const healthStatus: "operational" | "degraded" | "queued" =
          failedCount > 0 ? "degraded" : pendingCount > 0 ? "queued" : "operational";
        return {
          bridge,
          status: healthStatus,
          avgLatencyMs,
          errorRatePct,
          failedCount,
          pendingCount,
          totalEvents: list.length,
          lastSyncIso: sorted[0]?.startedAtIso,
        };
      })
      .sort((a, b) => b.failedCount - a.failedCount || a.bridge.localeCompare(b.bridge));
  }, [entries]);

  const handleExportCsv = () => {
    recordAudit({
      actor: user.name,
      action: "bridge_sync.exported",
      target: "bridge-sync-log",
      severity: "info",
      detail: `Exported bridge sync log (${filtered.length} events, bridge=${bridgeFilter}, status=${statusFilter}, direction=${directionFilter}, tenant=${tenantFilter}).`,
    });
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Event ID", value: (e) => e.id },
        { key: "bridge", header: "Bridge", value: (e) => e.bridge },
        { key: "tenant", header: "Tenant", value: (e) => e.tenantName },
        { key: "direction", header: "Direction", value: (e) => e.direction },
        { key: "status", header: "Status", value: (e) => e.status },
        { key: "records", header: "Records", value: (e) => e.records },
        { key: "latencyMs", header: "Latency (ms)", value: (e) => e.latencyMs },
        { key: "attempts", header: "Attempts", value: (e) => e.attempts },
        { key: "startedAtIso", header: "Started At (UTC ISO)", value: (e) => e.startedAtIso },
        { key: "completedAtIso", header: "Completed At (UTC ISO)", value: (e) => e.completedAtIso ?? "" },
        { key: "error", header: "Error", value: (e) => e.error ?? "" },
      ],
      `bridge-sync-log-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleReplay = (entry: BridgeSyncEntry) => {
    if (!canManage || entry.status === "in_progress") return;
    const updated = replayBridgeSync(entry.id, user.name, "Manual operator replay");
    if (updated) {
      toast({
        title: "Bridge sync replayed",
        description: `${updated.id} (${updated.bridge}) reconciled ${updated.records.toLocaleString()} records in ${updated.latencyMs}ms.`,
      });
    }
  };

  const openQuarantine = (bridge: string) => {
    // Close Inspector Sheet first to avoid nested dialogs
    setSelectedEntryId(null);
    setQuarantineTarget(bridge);
  };

  const columns: Column<BridgeSyncEntry>[] = [
    {
      key: "id",
      header: "ID",
      sortValue: (e) => e.id,
      cell: (e) => (
        <Badge variant="outline" className="font-mono text-[10px]">
          {e.id}
        </Badge>
      ),
    },
    {
      key: "bridge",
      header: "Bridge",
      sortValue: (e) => e.bridge,
      cell: (e) => <span className="font-medium">{e.bridge}</span>,
    },
    {
      key: "tenantName",
      header: "Tenant",
      sortValue: (e) => e.tenantName,
      cell: (e) => <span className="text-xs text-muted-foreground">{e.tenantName}</span>,
    },
    {
      key: "direction",
      header: "Direction",
      sortValue: (e) => e.direction,
      cell: (e) => (
        <Badge variant="outline" className="text-[10px] capitalize">
          {e.direction}
        </Badge>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (e) => e.status,
      cell: (e) => <StatusBadge tone={statusTone(e.status)}>{e.status.replace("_", " ")}</StatusBadge>,
    },
    {
      key: "records",
      header: "Records",
      numeric: true,
      sortValue: (e) => e.records,
      cell: (e) => (
        <span className="font-mono text-xs font-medium tabular-nums">
          {e.records.toLocaleString()}
        </span>
      ),
    },
    {
      key: "latencyMs",
      header: "Latency",
      numeric: true,
      sortValue: (e) => e.latencyMs,
      cell: (e) => (
        <span className="font-mono text-xs tabular-nums">
          {e.latencyMs > 0 ? `${e.latencyMs.toLocaleString()} ms` : "—"}
        </span>
      ),
    },
    {
      key: "startedAtIso",
      header: "Started",
      sortValue: (e) => new Date(e.startedAtIso).getTime() || 0,
      cell: (e) => (
        <span className="text-xs tabular-nums text-muted-foreground">
          {formatTimestamp(e.startedAtIso)}
        </span>
      ),
    },
    {
      key: "error",
      header: "Error",
      sortValue: (e) => e.error ?? "",
      cell: (e) =>
        e.error ? (
          <span className="block max-w-[200px] truncate text-xs text-rose-600 dark:text-rose-400">
            {e.error}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (e) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={(ev) => {
              ev.stopPropagation();
              setSelectedEntryId(e.id);
            }}
          >
            Inspect
          </Button>
          {canManage ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={e.status === "in_progress"}
              onClick={(ev) => {
                ev.stopPropagation();
                handleReplay(e);
              }}
            >
              <RefreshCw className="me-1 h-3 w-3" aria-hidden="true" />
              Replay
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
                  failedEntries.length > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : activeCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    failedEntries.length > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : activeCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {failedEntries.length > 0
                  ? `${failedEntries.length} failed batch${failedEntries.length === 1 ? "" : "es"} awaiting retry`
                  : activeCount > 0
                    ? `${activeCount} sync batch${activeCount === 1 ? "" : "es"} queued / running`
                    : "All bridge syncs healthy"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Bridge Sync Log
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live replication, replay, retry, and failover event log across trading bridges, KYC webhooks, and payout rails.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
            {canManage ? (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                disabled={failedEntries.length === 0}
                onClick={() => setBulkRetryOpen(true)}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry Failed ({failedEntries.length})
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("bridge-cluster-telemetry")}
            >
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              Cluster Telemetry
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
          aria-label="Bridge sync metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              statusFilter === "all" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Events</span>
              <Server className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {entries.length}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {totalRecords.toLocaleString()} records in filtered view
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === "success" ? "all" : "success"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              statusFilter === "success" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Successes</span>
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
              {successes}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Reconciled cleanly</p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === "pending" ? "all" : "pending"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              (statusFilter === "pending" || statusFilter === "in_progress") &&
                "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Queued / Active</span>
              <RefreshCw className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-amber-700 dark:text-amber-400">
              {activeCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Pending or in progress</p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === "failed" ? "all" : "failed"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              statusFilter === "failed" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Failed</span>
              <XCircle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                failedEntries.length > 0
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {failedEntries.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Strictly retryable failures</p>
          </button>
        </section>

        {/* Filters */}
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2 pt-4">
            <Select value={bridgeFilter} onValueChange={setBridgeFilter}>
              <SelectTrigger className="w-full sm:w-48" aria-label="Filter by bridge">
                <SelectValue placeholder="All bridges" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All bridges</SelectItem>
                {bridgeNames.map((b) => (
                  <SelectItem key={b} value={b}>
                    {b}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={tenantFilter} onValueChange={setTenantFilter}>
              <SelectTrigger className="w-full sm:w-44" aria-label="Filter by tenant">
                <SelectValue placeholder="All tenants" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All tenants</SelectItem>
                {tenantOptions.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={directionFilter}
              onValueChange={(v) => setDirectionFilter(v as "all" | BridgeSyncDirection)}
            >
              <SelectTrigger className="w-full sm:w-36" aria-label="Filter by direction">
                <SelectValue placeholder="All directions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All directions</SelectItem>
                <SelectItem value="sync">Sync</SelectItem>
                <SelectItem value="replay">Replay</SelectItem>
                <SelectItem value="retry">Retry</SelectItem>
                <SelectItem value="failover">Failover</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "all" | BridgeSyncStatus)}
            >
              <SelectTrigger className="w-full sm:w-36" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="success">Success</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>

            <Button
              size="sm"
              variant="ghost"
              className="text-xs"
              onClick={() => {
                setBridgeFilter("all");
                setTenantFilter("all");
                setDirectionFilter("all");
                setStatusFilter("all");
              }}
            >
              Clear filters
            </Button>
          </CardContent>
        </Card>

        {/* Sync Event DataTable */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Replication Event Ledger</CardTitle>
            <CardDescription className="text-xs">
              Click any row to inspect payload diagnostics, retry history, or quarantine a degraded bridge.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(e) => e.id}
              onRowClick={(e) => setSelectedEntryId(e.id)}
              searchableText={(e) =>
                `${e.id} ${e.bridge} ${e.tenantName} ${e.direction} ${e.status} ${e.error ?? ""} ${e.payloadSummary ?? ""}`
              }
              searchPlaceholder="Search ID, bridge, tenant, payload, or error…"
              pageSize={10}
              emptyTitle="No sync events found"
              emptyDescription="Try adjusting your bridge, tenant, direction, or status filters."
            />
          </CardContent>
        </Card>

        {/* Dynamically Computed Bridge Health */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Live Bridge Health
            </CardTitle>
            <CardDescription className="text-xs">
              Derived dynamically from the {entries.length} persisted sync events above.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {bridgeHealth.map((b) => (
              <div
                key={b.bridge}
                className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{b.bridge}</span>
                    <StatusBadge
                      tone={
                        b.status === "operational"
                          ? "success"
                          : b.status === "degraded"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {b.status}
                    </StatusBadge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Last event: {formatTimestamp(b.lastSyncIso)} · {b.totalEvents} event(s)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="font-mono text-muted-foreground">
                    Avg {b.avgLatencyMs > 0 ? `${b.avgLatencyMs}ms` : "—"}
                  </span>
                  <span className="font-mono text-muted-foreground">
                    Err {b.errorRatePct.toFixed(1)}%
                  </span>
                  {canManage ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => openQuarantine(b.bridge)}
                    >
                      <ShieldBan className="me-1 h-3 w-3" aria-hidden="true" />
                      Quarantine
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex items-start gap-2 rounded-lg border bg-rose-500/5 p-3 text-xs text-muted-foreground">
          <AlertTriangle
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400"
            aria-hidden="true"
          />
          <span>
            {failedEntries.length} failed batch{failedEntries.length !== 1 ? "es" : ""} currently queued for operator review. Bulk retries require 2FA; bridge quarantine requires two-operator approval.
          </span>
        </div>
      </PageContent>

      {/* Reactive Bridge Sync Inspector Sheet */}
      <Sheet
        open={selectedEntry !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedEntryId(null);
        }}
      >
        <SheetContent size="lg">
          {selectedEntry ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2">
                  <span>Bridge Sync Event</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {selectedEntry.id}
                  </Badge>
                  <DrawerCopyButton
                    value={selectedEntry.id}
                    label="Copy ID"
                    toastTitle="Sync event ID copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px]"
                  />
                </SheetTitle>
                <SheetDescription>
                  Replication diagnostics, retry count, and failover controls.
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4 text-xs">
                <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                  <div>
                    <p className="text-muted-foreground">Bridge</p>
                    <p className="text-sm font-semibold">{selectedEntry.bridge}</p>
                  </div>
                  <StatusBadge tone={statusTone(selectedEntry.status)}>
                    {selectedEntry.status.replace("_", " ")}
                  </StatusBadge>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3">
                  <div>
                    <p className="text-muted-foreground">Tenant</p>
                    <p className="mt-0.5 font-medium">{selectedEntry.tenantName}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Direction</p>
                    <p className="mt-0.5 font-medium capitalize">{selectedEntry.direction}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Records</p>
                    <p className="mt-0.5 font-mono font-medium tabular-nums">
                      {selectedEntry.records.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Latency</p>
                    <p className="mt-0.5 font-mono font-medium tabular-nums">
                      {selectedEntry.latencyMs > 0 ? `${selectedEntry.latencyMs} ms` : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Attempts</p>
                    <p className="mt-0.5 font-mono font-medium tabular-nums">
                      {selectedEntry.attempts}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Started</p>
                    <p className="mt-0.5 tabular-nums">{formatTimestamp(selectedEntry.startedAtIso)}</p>
                  </div>
                </div>

                {selectedEntry.payloadSummary ? (
                  <div className="rounded-md border bg-muted/20 p-3">
                    <p className="font-medium text-foreground">Payload Summary</p>
                    <p className="mt-1 text-muted-foreground">{selectedEntry.payloadSummary}</p>
                  </div>
                ) : null}

                {selectedEntry.error ? (
                  <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-3 text-rose-700 dark:text-rose-400">
                    <p className="font-medium">Failure Detail</p>
                    <p className="mt-1">{selectedEntry.error}</p>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  {selectedEntry.tenantId !== "platform" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const id = selectedEntry.tenantId;
                        setSelectedEntryId(null);
                        navigate("tenant-detail", { id });
                      }}
                    >
                      Open Tenant
                      <ArrowUpRight className="ms-1 h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedEntryId(null);
                      navigate("bridge-cluster-telemetry");
                    }}
                  >
                    Cluster Telemetry
                  </Button>
                </div>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedEntryId(null)}>
                  Close
                </Button>
                {canManage ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      disabled={selectedEntry.status === "in_progress"}
                      onClick={() => handleReplay(selectedEntry)}
                    >
                      <RefreshCw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Replay Sync
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => openQuarantine(selectedEntry.bridge)}
                    >
                      <ShieldBan className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Quarantine {selectedEntry.bridge}
                    </Button>
                  </div>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Bulk Retry SensitiveActionDialog */}
      <SensitiveActionDialog
        open={bulkRetryOpen}
        onOpenChange={setBulkRetryOpen}
        actionKey="bridge.bulk_retry"
        requireReason
        title={`Bulk retry ${failedEntries.length} failed bridge sync(s)`}
        consequence="Re-drives strictly failed batches (leaving queued/pending batches untouched) and writes a permanent audit entry."
        beforeState={{
          failedBatches: failedEntries.length,
          bridges: failedEntries.map((e) => `${e.id}:${e.bridge}`).join(", "),
        }}
        afterState={{
          failedBatches: 0,
          direction: "retry",
          status: "success",
        }}
        onExecute={(reason) => {
          const count = retryFailedBridgeSyncs(user.name, reason);
          toast({
            title: "Failed syncs retried",
            description: `Reconciled ${count} failed bridge sync batch${count === 1 ? "" : "es"}.`,
          });
          setBulkRetryOpen(false);
        }}
      />

      {/* Two-Operator Bridge Quarantine Dialog */}
      <SensitiveActionDialog
        open={quarantineTarget !== null}
        onOpenChange={(open) => {
          if (!open) setQuarantineTarget(null);
        }}
        actionKey="bridge.quarantine"
        twoOperator
        requireReason
        title={quarantineTarget ? `Quarantine bridge: ${quarantineTarget}` : "Quarantine bridge"}
        consequence="Isolates the selected bridge from active traffic and appends a failover routing event pending second-operator approval."
        approvalPayload={quarantineTarget ? { bridge: quarantineTarget } : undefined}
        beforeState={quarantineTarget ? { bridge: quarantineTarget, state: "active" } : undefined}
        afterState={
          quarantineTarget ? { bridge: quarantineTarget, state: "quarantined_failover" } : undefined
        }
        onExecute={(reason) => {
          if (!quarantineTarget) return;
          quarantineBridge(quarantineTarget, user.name, reason);
          setQuarantineTarget(null);
        }}
      />
    </Page>
  );
}
