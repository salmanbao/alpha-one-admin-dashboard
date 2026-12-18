"use client";

import { useEffect, useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { recordAudit } from "@/lib/platform/console-store";
import { Activity, RefreshCw, AlertTriangle, CheckCircle2, XCircle, Server } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";

interface BridgeSyncEntry {
  id: string;
  bridge: string;
  direction: "sync" | "replay" | "retry" | "failover";
  status: "success" | "in_progress" | "failed" | "pending";
  source: string;
  target: string;
  records: number;
  startedAt: string;
  completedAt: string;
  latency: string;
  error?: string;
  hash?: string;
}

const initialEntries: BridgeSyncEntry[] = [
  { id: "BSL-001", bridge: "MT5 Bridge", direction: "sync", status: "success", source: "MT5 Server 1", target: "PFaaS Core", records: 1240, startedAt: "2m ago", completedAt: "2m 30s ago", latency: "30s", hash: "0x9f4a...21c4" },
  { id: "BSL-002", bridge: "MT5 Bridge", direction: "replay", status: "in_progress", source: "WAL Archive", target: "PFaaS Core", records: 340, startedAt: "1m ago", completedAt: "—", latency: "—", hash: "0x7b3c...d91e" },
  { id: "BSL-003", bridge: "Payout Rail", direction: "sync", status: "success", source: "Match2Pay", target: "PFaaS Core", records: 89, startedAt: "5m ago", completedAt: "5m 12s ago", latency: "12s", hash: "0x3d8a...f5a2" },
  { id: "BSL-004", bridge: "MT5 Bridge", direction: "retry", status: "pending", source: "MT5 Server 2 (failed)", target: "PFaaS Core", records: 56, startedAt: "—", completedAt: "—", latency: "—", error: "Connection timeout — retry scheduled", hash: "0xe2b1...c7d8" },
  { id: "BSL-005", bridge: "KYC Provider", direction: "sync", status: "success", source: "Veriff", target: "PFaaS Core", records: 23, startedAt: "8m ago", completedAt: "8m 45s ago", latency: "45s", hash: "0x5a1c...b3e9" },
  { id: "BSL-006", bridge: "MT5 Bridge", direction: "failover", status: "success", source: "MT5 Server 1 (primary)", target: "MT5 Server 2 (secondary)", records: 1240, startedAt: "1h ago", completedAt: "1h 5m ago", latency: "5m", hash: "0x2d7b...e4f1" },
  { id: "BSL-007", bridge: "NOWPayments", direction: "sync", status: "failed", source: "NOWPayments API", target: "PFaaS Core", records: 0, startedAt: "12m ago", completedAt: "12m ago", latency: "12m", error: "API error 503 — Service unavailable", hash: "0xf8c2...a1d4" },
  { id: "BSL-008", bridge: "Trade Copy", direction: "sync", status: "success", source: "Signal Provider", target: "Subscriber Accounts", records: 45, startedAt: "15m ago", completedAt: "15m 20s ago", latency: "20s", hash: "0xc4a1...d8e2" },
];

const STORAGE_KEY = "pfaas:platform-admin:bridge-sync-log";

function loadOverrides(): Record<string, Partial<BridgeSyncEntry>> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<BridgeSyncEntry>>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function BridgeSyncLogPage() {
  const { user } = usePlatform();
  const canRetryBridge = can(["*", "platform.tenants.write", "platform.incidents.*"], user);
  const {
    data: baseEntries = [],
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => initialEntries, { delayMs: 320 }), []);
  const [search, setSearch] = useState("");
  const [bridgeFilter, setBridgeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | BridgeSyncEntry["status"]>("all");
  const [statusOverrides, setStatusOverrides] = useState<Record<string, Partial<BridgeSyncEntry>>>(loadOverrides);
  const [selectedEntry, setSelectedEntry] = useState<BridgeSyncEntry | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(statusOverrides));
    } catch {
      /* ignore quota */
    }
  }, [statusOverrides]);

  const entries = useMemo(() => {
    return baseEntries.map((e) => (statusOverrides[e.id] ? { ...e, ...statusOverrides[e.id] } : e));
  }, [baseEntries, statusOverrides]);

  const bridges = Array.from(new Set(entries.map((e) => e.bridge)));
  const filtered = entries.filter((e) => {
    const matchSearch =
      !search ||
      e.bridge.toLowerCase().includes(search.toLowerCase()) ||
      e.id.toLowerCase().includes(search.toLowerCase()) ||
      e.source.toLowerCase().includes(search.toLowerCase()) ||
      (e.error && e.error.toLowerCase().includes(search.toLowerCase()));
    const matchBridge = bridgeFilter === "all" || e.bridge === bridgeFilter;
    const matchStatus = statusFilter === "all" || e.status === statusFilter;
    return matchSearch && matchBridge && matchStatus;
  });

  const successes = entries.filter((e) => e.status === "success").length;
  const inProgress = entries.filter((e) => e.status === "in_progress").length;
  const failed = entries.filter((e) => e.status === "failed").length;
  const totalRecords = entries.reduce((s, e) => s + e.records, 0);

  const statusTone = (s: BridgeSyncEntry["status"]) => s === "success" ? "success" : s === "in_progress" ? "info" : s === "failed" ? "danger" : "warning";

  const retryEntries = (targets: BridgeSyncEntry[]) => {
    if (targets.length === 0) {
      toast({ title: "No failed syncs", description: "All bridge sync queues are currently clear." });
      return;
    }
    const nextOverrides: Record<string, Partial<BridgeSyncEntry>> = { ...statusOverrides };
    for (const item of targets) {
      nextOverrides[item.id] = {
        direction: "retry",
        status: "in_progress",
        startedAt: "Just now",
        completedAt: "—",
        latency: "running",
        error: undefined,
      };
    }
    setStatusOverrides(nextOverrides);
    recordAudit({
      actor: user.name,
      action: "bridge.sync_retry",
      target: targets.map((t) => t.id).join(","),
      severity: "info",
      detail: `Re-queued ${targets.length} bridge sync event(s): ${targets.map((t) => t.bridge).join(", ")}.`,
    });
    toast({
      title: "Retry initiated",
      description: `${targets.length} bridge sync${targets.length === 1 ? "" : "s"} transitioned to in_progress.`,
    });

    // Auto-complete retried syncs after 1.5s
    const targetIds = targets.map((t) => t.id);
    window.setTimeout(() => {
      setStatusOverrides((prev) => {
        const updated = { ...prev };
        for (const id of targetIds) {
          updated[id] = {
            ...updated[id],
            direction: "retry",
            status: "success",
            completedAt: "Just now",
            latency: "1.5s",
            records: Math.max(updated[id]?.records ?? 0, 64),
            error: undefined,
          };
        }
        return updated;
      });
      toast({
        title: "Bridge sync completed",
        description: `${targetIds.length} retried sync${targetIds.length === 1 ? "" : "s"} reconciled successfully.`,
      });
    }, 1500);
  };

  const columns: Column<BridgeSyncEntry>[] = [
    { key: "id", header: "ID", cell: (e) => <Badge variant="outline" className="text-[9px] font-mono">{e.id}</Badge>, sortValue: (e) => e.id },
    { key: "bridge", header: "Bridge", cell: (e) => <span className="font-medium">{e.bridge}</span>, sortValue: (e) => e.bridge },
    { key: "direction", header: "Direction", cell: (e) => <Badge variant="outline" className="text-[9px] capitalize">{e.direction}</Badge>, sortValue: (e) => e.direction },
    { key: "status", header: "Status", cell: (e) => <StatusBadge tone={statusTone(e.status)}>{e.status}</StatusBadge>, sortValue: (e) => e.status },
    { key: "source", header: "Source", cell: (e) => <span className="text-xs">{e.source}</span>, sortValue: (e) => e.source },
    { key: "target", header: "Target", cell: (e) => <span className="text-xs">{e.target}</span>, sortValue: (e) => e.target },
    { key: "records", header: "Records", cell: (e) => <span className="text-xs tabular-nums font-medium">{e.records.toLocaleString()}</span>, sortValue: (e) => e.records },
    { key: "latency", header: "Latency", cell: (e) => <span className="text-xs tabular-nums">{e.latency}</span>, sortValue: (e) => e.latency },
    { key: "startedAt", header: "Started", cell: (e) => <span className="text-xs text-muted-foreground tabular-nums">{e.startedAt}</span>, sortValue: (e) => e.startedAt },
    { key: "error", header: "Error", cell: (e) => e.error ? <span className="text-xs text-rose-600 dark:text-rose-400 max-w-[200px] truncate block">{e.error}</span> : <span className="text-xs text-muted-foreground">—</span> },
  ];

  return (
    <Page>
      <PageHeader
        title="Bridge Sync Log"
        description="Real-time bridge synchronization, replay, retry, and failover events with record counts and hashes."
        icon={Activity}
        actions={
          canRetryBridge ? (
            <Button
              size="sm"
              variant="outline"
              disabled={failed === 0 && entries.every((e) => e.status !== "pending")}
              onClick={() => retryEntries(entries.filter((e) => e.status === "failed" || e.status === "pending"))}
            >
              <RefreshCw className="mr-1 h-4 w-4" /> Retry Failed
            </Button>
          ) : (
            <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
              Read-only view
            </Badge>
          )
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={entries.length > 0}
          loadingLabel="Loading bridge sync log…"
        >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Total Events"
            value={entries.length}
            icon={Server}
            onClick={() => setStatusFilter("all")}
            className={statusFilter === "all" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="Successes"
            value={successes}
            icon={CheckCircle2}
            tone="positive"
            onClick={() => setStatusFilter((s) => (s === "success" ? "all" : "success"))}
            className={statusFilter === "success" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="In Progress"
            value={inProgress}
            icon={RefreshCw}
            tone="warning"
            onClick={() => setStatusFilter((s) => (s === "in_progress" ? "all" : "in_progress"))}
            className={statusFilter === "in_progress" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="Failed"
            value={failed}
            icon={XCircle}
            tone="negative"
            onClick={() => setStatusFilter((s) => (s === "failed" ? "all" : "failed"))}
            className={statusFilter === "failed" ? "ring-1 ring-primary/40" : undefined}
          />
        </div>

        <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground dark:bg-muted/10">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <Activity className="h-4 w-4" /> Bridge Sync Engine: 1,240 records latest batch · WORM hash: 0x9f4a...21c4
          </div>
          <p className="mt-1 tabular-nums">{totalRecords.toLocaleString()} total records processed · Click any sync row to inspect errors or trigger individual replay.</p>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search bridge, source, ID, or error…" className="min-w-[200px] flex-1" />
            <Select value={bridgeFilter} onValueChange={(v) => setBridgeFilter(v)}>
              <SelectTrigger className="w-[160px]" aria-label="Filter by bridge"><SelectValue placeholder="All bridges" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All bridges</SelectItem>
                {bridges.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as "all" | BridgeSyncEntry["status"])}>
              <SelectTrigger className="w-[140px]" aria-label="Filter by status"><SelectValue placeholder="All statuses" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="success">Success</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {filtered.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center">
                <Activity className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm font-medium">No sync events found</p>
                <p className="text-xs text-muted-foreground mt-1">Try a different search or filter.</p>
              </CardContent>
            </Card>
          ) : (
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(e) => e.id}
              onRowClick={(e) => setSelectedEntry(e)}
              pageSize={10}
              emptyTitle="No entries"
              emptyDescription="Bridge sync events will appear here."
            />
          )}
        </div>

        <Card>
          <CardHeader className="pb-2"><span className="text-sm font-medium">Bridge Health</span></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {[
              { bridge: "MT5 Bridge", status: "operational", latency: "320ms", errorRate: "2.1%", lastSync: "2m ago" },
              { bridge: "Payout Rail", status: "operational", latency: "180ms", errorRate: "0.2%", lastSync: "5m ago" },
              { bridge: "KYC Provider", status: "operational", latency: "310ms", errorRate: "0.1%", lastSync: "8m ago" },
              { bridge: "NOWPayments", status: "degraded", latency: "850ms", errorRate: "5.3%", lastSync: "12m ago (failed)" },
              { bridge: "Trade Copy", status: "operational", latency: "95ms", errorRate: "0.0%", lastSync: "15m ago" },
            ].map((b) => (
              <div key={b.bridge} className="flex items-center justify-between rounded-md border p-2.5">
                <div>
                  <span className="font-medium text-xs">{b.bridge}</span>
                  <p className="text-[10px] text-muted-foreground">Last sync: {b.lastSync}</p>
                </div>
                <div className="flex items-center gap-2 tabular-nums">
                  <StatusBadge tone={b.status === "operational" ? "success" : "warning"}>{b.status}</StatusBadge>
                  <span className="text-muted-foreground">{b.latency}</span>
                  <span className="text-muted-foreground">{b.errorRate}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="rounded-lg border bg-rose-50/20 p-3 text-xs text-muted-foreground dark:bg-rose-950/10">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <AlertTriangle className="h-3 w-3" /> {failed} bridge{failed !== 1 ? "s" : ""} failed in the last hour
          </div>
          <p className="mt-1">Failed syncs can be re-driven individually or in bulk via Retry Failed. All events are recorded in the WORM audit store.</p>
        </div>
        </PageAsyncBoundary>
      </PageContent>

      {/* Bridge Sync Inspector Sheet */}
      <Sheet open={selectedEntry !== null} onOpenChange={(o) => { if (!o) setSelectedEntry(null); }}>
        <SheetContent className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <span>Bridge Sync Event</span>
              {selectedEntry ? <Badge variant="outline" className="font-mono text-xs">{selectedEntry.id}</Badge> : null}
            </SheetTitle>
            <SheetDescription>Replication payload diagnostics and manual replay controls.</SheetDescription>
          </SheetHeader>
          {selectedEntry ? (
            <div className="mt-5 space-y-4 text-xs">
              <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                <div>
                  <p className="text-muted-foreground">Bridge</p>
                  <p className="text-sm font-semibold">{selectedEntry.bridge}</p>
                </div>
                <StatusBadge tone={statusTone(selectedEntry.status)}>{selectedEntry.status}</StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3">
                <div>
                  <p className="text-muted-foreground">Source</p>
                  <p className="mt-0.5 font-medium">{selectedEntry.source}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Target</p>
                  <p className="mt-0.5 font-medium">{selectedEntry.target}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Records</p>
                  <p className="mt-0.5 tabular-nums font-medium">{selectedEntry.records.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">WORM Hash</p>
                  <p className="mt-0.5 font-mono">{selectedEntry.hash ?? "—"}</p>
                </div>
              </div>
              {selectedEntry.error ? (
                <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-3 text-rose-700 dark:text-rose-400">
                  <p className="font-medium">Failure Detail</p>
                  <p className="mt-1">{selectedEntry.error}</p>
                </div>
              ) : null}
              {canRetryBridge ? (
                <SheetFooter className="pt-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      retryEntries([selectedEntry]);
                      setSelectedEntry(null);
                    }}
                  >
                    <RefreshCw className="mr-1 h-3.5 w-3.5" /> Replay Sync
                  </Button>
                </SheetFooter>
              ) : null}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
