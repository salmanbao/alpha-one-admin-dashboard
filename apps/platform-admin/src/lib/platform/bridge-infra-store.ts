"use client";

/**
 * Persisted Bridge Sync Log (`pfaas:platform-admin:bridge-sync-log`) and
 * Bridge Cluster Telemetry (`pfaas:platform-admin:bridge-clusters:v1`).
 *
 * Uses ISO timestamps, numeric latencyMs, canonical tenantIds, safe replay
 * (preserving original record counts!), and dynamic computed Bridge Health.
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

/* ------------------------------------------------------------------ */
/* 1. Bridge Sync Log                                                  */
/* ------------------------------------------------------------------ */

const SYNC_LOG_KEY = "pfaas:platform-admin:bridge-sync-log";

export type BridgeSyncStatus = "success" | "failed" | "in_progress" | "pending";
export type BridgeSyncDirection = "sync" | "replay" | "retry" | "failover";

export interface BridgeSyncEntry {
  id: string;
  bridge: string;
  tenantId: string;
  tenantName: string;
  direction: BridgeSyncDirection;
  status: BridgeSyncStatus;
  records: number;
  latencyMs: number;
  startedAtIso: string;
  completedAtIso?: string;
  attempts: number;
  error?: string;
  payloadSummary?: string;
}

const BASE_MS = Date.UTC(2026, 11, 25, 13, 0, 0);
const minsAgo = (m: number) => new Date(BASE_MS - m * 60_000).toISOString();

const SEED_SYNC_LOG: BridgeSyncEntry[] = [
  {
    id: "BSL-001",
    bridge: "MT5 Manager Relay",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    direction: "sync",
    status: "success",
    records: 1240,
    latencyMs: 280,
    startedAtIso: minsAgo(4),
    completedAtIso: minsAgo(3.9),
    attempts: 1,
    payloadSummary: "Positions, margin & deal ledger batch #94821",
  },
  {
    id: "BSL-002",
    bridge: "cTrader OpenAPI",
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    direction: "sync",
    status: "success",
    records: 842,
    latencyMs: 310,
    startedAtIso: minsAgo(8),
    completedAtIso: minsAgo(7.9),
    attempts: 1,
    payloadSummary: "Execution fills & balance snapshot #41902",
  },
  {
    id: "BSL-003",
    bridge: "Rithmic R|Protocol",
    tenantId: "tenant-gamma",
    tenantName: "Gamma Futures",
    direction: "sync",
    status: "success",
    records: 615,
    latencyMs: 145,
    startedAtIso: minsAgo(11),
    completedAtIso: minsAgo(10.9),
    attempts: 1,
    payloadSummary: "CME futures fills & intraday P&L stream",
  },
  {
    id: "BSL-004",
    bridge: "DAS Trader FIX",
    tenantId: "tenant-delta",
    tenantName: "Delta Equities",
    direction: "sync",
    status: "success",
    records: 528,
    latencyMs: 192,
    startedAtIso: minsAgo(14),
    completedAtIso: minsAgo(13.9),
    attempts: 1,
    payloadSummary: "Equities locates & execution drop-copy",
  },
  {
    id: "BSL-005",
    bridge: "Sumsub KYC Webhook",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    direction: "sync",
    status: "success",
    records: 64,
    latencyMs: 410,
    startedAtIso: minsAgo(19),
    completedAtIso: minsAgo(18.9),
    attempts: 1,
    payloadSummary: "Applicant verification status callbacks",
  },
  {
    id: "BSL-006",
    bridge: "Riseworks Payout API",
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    direction: "sync",
    status: "success",
    records: 19,
    latencyMs: 520,
    startedAtIso: minsAgo(25),
    completedAtIso: minsAgo(24.9),
    attempts: 1,
    payloadSummary: "Settlement confirmation receipts",
  },
  {
    id: "BSL-007",
    bridge: "NOWPayments IPN",
    tenantId: "tenant-gamma",
    tenantName: "Gamma Futures",
    direction: "retry",
    status: "failed",
    records: 37,
    latencyMs: 4820,
    startedAtIso: minsAgo(12),
    attempts: 3,
    error: "HTTP 504 Gateway Timeout on webhook callback (signature check skipped).",
    payloadSummary: "Pending USDT settlement confirmation batch",
  },
  {
    id: "BSL-008",
    bridge: "DXTrade Broker API",
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    direction: "sync",
    status: "pending",
    records: 112,
    latencyMs: 0,
    startedAtIso: minsAgo(1),
    attempts: 0,
    payloadSummary: "Queued margin equity reconciliation batch",
  },
];

let cachedSync: BridgeSyncEntry[] = SEED_SYNC_LOG;
let syncHydrated = false;
const syncListeners = new Set<() => void>();

function hydrateSync(): BridgeSyncEntry[] {
  if (syncHydrated || typeof window === "undefined") return cachedSync;
  syncHydrated = true;
  try {
    const raw = window.localStorage.getItem(SYNC_LOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.startedAtIso) {
        cachedSync = parsed as BridgeSyncEntry[];
      }
    }
  } catch {
    cachedSync = SEED_SYNC_LOG;
  }
  return cachedSync;
}

function writeSync(next: BridgeSyncEntry[]) {
  cachedSync = next;
  syncHydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SYNC_LOG_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  }
  syncListeners.forEach((l) => l());
}

function onSyncStorage(ev: StorageEvent) {
  if (ev.key && ev.key !== SYNC_LOG_KEY) return;
  syncHydrated = false;
  hydrateSync();
  syncListeners.forEach((l) => l());
}

function subscribeSync(cb: () => void) {
  syncListeners.add(cb);
  if (typeof window !== "undefined") window.addEventListener("storage", onSyncStorage);
  return () => {
    syncListeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", onSyncStorage);
  };
}

export function useBridgeSyncLog(): BridgeSyncEntry[] {
  return useSyncExternalStore(subscribeSync, () => hydrateSync(), () => SEED_SYNC_LOG);
}

/** Replay a sync entry cleanly while preserving its original record count & logging audit. */
export function replayBridgeSync(id: string, actor: string, reason = "Manual replay"): BridgeSyncEntry | null {
  const list = hydrateSync();
  const target = list.find((e) => e.id === id);
  if (!target) return null;
  const nowIso = new Date().toISOString();
  const nextLatency = Math.max(95, Math.min(480, target.latencyMs > 0 ? Math.round(target.latencyMs * 0.25) : 220));
  const updated: BridgeSyncEntry = {
    ...target,
    direction: target.status === "failed" ? "retry" : "replay",
    status: "success",
    records: target.records,
    latencyMs: nextLatency,
    startedAtIso: nowIso,
    completedAtIso: new Date(Date.now() + nextLatency).toISOString(),
    attempts: target.attempts + 1,
    error: undefined,
  };
  writeSync(list.map((e) => (e.id === id ? updated : e)));
  recordAudit({
    actor,
    action: "bridge_sync.replayed",
    target: target.bridge,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Replayed ${target.id} (${target.bridge}, ${target.records} records, ${nextLatency}ms). Reason: ${reason}`,
  });
  return updated;
}

export function retryFailedBridgeSyncs(actor: string, reason = "Bulk retry of failed bridge batches"): number {
  const list = hydrateSync();
  const failed = list.filter((e) => e.status === "failed");
  if (failed.length === 0) return 0;
  const nowIso = new Date().toISOString();
  writeSync(
    list.map((e) =>
      e.status === "failed"
        ? {
            ...e,
            direction: "retry",
            status: "success",
            latencyMs: 240,
            startedAtIso: nowIso,
            completedAtIso: new Date(Date.now() + 240).toISOString(),
            attempts: e.attempts + 1,
            error: undefined,
          }
        : e,
    ),
  );
  recordAudit({
    actor,
    action: "bridge_sync.bulk_retried",
    target: "bridge-sync-log",
    severity: "warning",
    detail: `Retried ${failed.length} failed bridge sync batch(es). Reason: ${reason}`,
  });
  return failed.length;
}

export function quarantineBridge(bridge: string, actor: string, reason: string): void {
  const list = hydrateSync();
  const nowIso = new Date().toISOString();
  const entry: BridgeSyncEntry = {
    id: `BSL-${String(list.length + 1).padStart(3, "0")}`,
    bridge,
    tenantId: "platform",
    tenantName: "Platform Fleet",
    direction: "failover",
    status: "pending",
    records: 0,
    latencyMs: 0,
    startedAtIso: nowIso,
    attempts: 1,
    error: `Quarantined by ${actor}: ${reason}`,
  };
  writeSync([entry, ...list]);
  recordAudit({
    actor,
    action: "bridge_sync.quarantined",
    target: bridge,
    severity: "critical",
    detail: `Quarantined bridge ${bridge} and triggered failover route. Reason: ${reason}`,
  });
}

/* ------------------------------------------------------------------ */
/* 2. Bridge Cluster Telemetry                                         */
/* ------------------------------------------------------------------ */

const CLUSTERS_KEY = "pfaas:platform-admin:bridge-clusters:v1";

export type BridgeClusterStatus = "healthy" | "degraded" | "draining";

export interface BridgeClusterNode {
  id: string;
  platform: string;
  region: string;
  tenants: { id: string; name: string }[];
  activeLogins: number;
  seatQuota: number;
  websocketConnections: number;
  managerPoolUsagePct: number;
  webhookLagMs: number;
  status: BridgeClusterStatus;
  lastPolledAt?: string;
}

const SEED_BRIDGE_CLUSTERS: BridgeClusterNode[] = [
  {
    id: "BRG-MT5-01",
    platform: "MT5 Live (NY4)",
    region: "us-east-1 (NY4)",
    tenants: [
      { id: "tenant-alpha", name: "Alpha Capital" },
      { id: "tenant-beta", name: "Beta Trading" },
    ],
    activeLogins: 29700,
    seatQuota: 35000,
    websocketConnections: 14210,
    managerPoolUsagePct: 74,
    webhookLagMs: 42,
    status: "healthy",
  },
  {
    id: "BRG-MT5-02",
    platform: "MT5 Eval (LD4)",
    region: "eu-west-1 (LD4)",
    tenants: [{ id: "tenant-alpha", name: "Alpha Capital" }],
    activeLogins: 18420,
    seatQuota: 25000,
    websocketConnections: 8930,
    managerPoolUsagePct: 86,
    webhookLagMs: 268,
    status: "degraded",
  },
  {
    id: "BRG-DXT-01",
    platform: "DXTrade Inst",
    region: "us-east-1 (NY4)",
    tenants: [{ id: "tenant-beta", name: "Beta Trading" }],
    activeLogins: 6410,
    seatQuota: 10000,
    websocketConnections: 3120,
    managerPoolUsagePct: 48,
    webhookLagMs: 36,
    status: "healthy",
  },
  {
    id: "BRG-RTH-01",
    platform: "Rithmic R|Protocol",
    region: "us-central-1 (CME)",
    tenants: [{ id: "tenant-gamma", name: "Gamma Futures" }],
    activeLogins: 5180,
    seatQuota: 8000,
    websocketConnections: 2940,
    managerPoolUsagePct: 52,
    webhookLagMs: 18,
    status: "healthy",
  },
  {
    id: "BRG-DAS-01",
    platform: "DAS Trader FIX",
    region: "us-east-1 (NY4)",
    tenants: [{ id: "tenant-delta", name: "Delta Equities" }],
    activeLogins: 3260,
    seatQuota: 5000,
    websocketConnections: 1680,
    managerPoolUsagePct: 39,
    webhookLagMs: 24,
    status: "healthy",
  },
];

let cachedClusters: BridgeClusterNode[] = SEED_BRIDGE_CLUSTERS;
let clustersHydrated = false;
const clusterListeners = new Set<() => void>();

function hydrateClusters(): BridgeClusterNode[] {
  if (clustersHydrated || typeof window === "undefined") return cachedClusters;
  clustersHydrated = true;
  try {
    const raw = window.localStorage.getItem(CLUSTERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) cachedClusters = parsed as BridgeClusterNode[];
    }
  } catch {
    cachedClusters = SEED_BRIDGE_CLUSTERS;
  }
  return cachedClusters;
}

function writeClusters(next: BridgeClusterNode[]) {
  cachedClusters = next;
  clustersHydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CLUSTERS_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  }
  clusterListeners.forEach((l) => l());
}

function onClusterStorage(ev: StorageEvent) {
  if (ev.key && ev.key !== CLUSTERS_KEY) return;
  clustersHydrated = false;
  hydrateClusters();
  clusterListeners.forEach((l) => l());
}

function subscribeClusters(cb: () => void) {
  clusterListeners.add(cb);
  if (typeof window !== "undefined") window.addEventListener("storage", onClusterStorage);
  return () => {
    clusterListeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", onClusterStorage);
  };
}

export function useBridgeClusters(): BridgeClusterNode[] {
  return useSyncExternalStore(subscribeClusters, () => hydrateClusters(), () => SEED_BRIDGE_CLUSTERS);
}

export function pollBridgeClusterProbes(actor: string): void {
  const list = hydrateClusters();
  const nowIso = new Date().toISOString();
  writeClusters(
    list.map((c) => {
      if (c.status === "draining") return { ...c, lastPolledAt: nowIso };
      const nextLag = Math.max(14, Math.round(c.webhookLagMs * (c.webhookLagMs > 100 ? 0.55 : 0.94)));
      const nextStatus: BridgeClusterStatus = nextLag <= 120 ? "healthy" : "degraded";
      return { ...c, webhookLagMs: nextLag, status: nextStatus, lastPolledAt: nowIso };
    }),
  );
  recordAudit({
    actor,
    action: "bridge_cluster.probes_polled",
    target: "bridge-cluster-telemetry",
    severity: "info",
    detail: `Polled health probes across ${list.length} bridge clusters.`,
  });
}

export function recycleBridgeClusterPool(clusterId: string, actor: string, reason = "High manager pool utilization"): void {
  const list = hydrateClusters();
  const target = list.find((c) => c.id === clusterId);
  if (!target) return;
  writeClusters(
    list.map((c) =>
      c.id === clusterId
        ? {
            ...c,
            managerPoolUsagePct: Math.max(22, Math.round(c.managerPoolUsagePct * 0.45)),
            webhookLagMs: Math.max(18, Math.round(c.webhookLagMs * 0.35)),
            status: "healthy",
            lastPolledAt: new Date().toISOString(),
          }
        : c,
    ),
  );
  recordAudit({
    actor,
    action: "bridge_cluster.pool_recycled",
    target: target.platform,
    severity: "warning",
    detail: `Recycled manager connection pool on ${target.id} (${target.platform}). Reason: ${reason}`,
  });
}

export function setBridgeClusterStatus(
  clusterId: string,
  status: BridgeClusterStatus,
  actor: string,
  reason: string,
): void {
  const list = hydrateClusters();
  const target = list.find((c) => c.id === clusterId);
  if (!target) return;
  writeClusters(list.map((c) => (c.id === clusterId ? { ...c, status } : c)));
  recordAudit({
    actor,
    action: "bridge_cluster.status_changed",
    target: target.platform,
    severity: status === "draining" ? "critical" : "warning",
    detail: `Moved ${target.id} (${target.platform}) to ${status}. Reason: ${reason}`,
  });
}

export function scaleBridgeSeatCap(
  clusterId: string,
  nextSeatQuota: number,
  actor: string,
  reason: string,
): void {
  const list = hydrateClusters();
  const target = list.find((c) => c.id === clusterId);
  if (!target) return;
  const clamped = Math.max(target.activeLogins, Math.round(nextSeatQuota));
  writeClusters(list.map((c) => (c.id === clusterId ? { ...c, seatQuota: clamped } : c)));
  recordAudit({
    actor,
    action: "bridge_cluster.seat_cap_scaled",
    target: target.platform,
    severity: "info",
    detail: `Updated seat quota on ${target.id} from ${target.seatQuota.toLocaleString()} to ${clamped.toLocaleString()}. Reason: ${reason}`,
  });
}
