"use client";

/**
 * Unified persisted infrastructure store for:
 *  1. Broker Server Clusters (`pfaas:platform-admin:broker-clusters`)
 *  2. Login-Range Sharding & Manager API Keys (`pfaas:platform-admin:broker-sharding:v1`)
 *  3. Tenant Sandboxes & Staging Promotion (`pfaas:platform-admin:tenant-sandboxes:v1`)
 *
 * All three slices use SSR-safe `useSyncExternalStore` with cached snapshots
 * and cross-tab `storage` synchronization.
 */

import { useSyncExternalStore } from "react";
import { publishCrossAppEvent, type LoginRangeBlock } from "@pfaas/platform-core";
import { recordAudit } from "@/lib/platform/console-store";
import {
  DEFAULT_BROKER_CLUSTERS,
  type BrokerServerCluster,
} from "@/lib/platform/fleet-governance";

type BrokerServerStatus = BrokerServerCluster["status"];

/* ------------------------------------------------------------------ */
/* 1. Broker Server Clusters                                           */
/* ------------------------------------------------------------------ */

const CLUSTERS_KEY = "pfaas:platform-admin:broker-clusters";

export interface ClusterFailoverEvent {
  id: string;
  clusterId: string;
  clusterName: string;
  fromBridge: string;
  toBridge: string;
  prevLatencyMs: number;
  nextLatencyMs: number;
  actor: string;
  reason: string;
  at: string;
}

export interface BrokerClustersState {
  clusters: BrokerServerCluster[];
  failoverHistory: ClusterFailoverEvent[];
  lastProbedAt?: string;
}

const DEFAULT_CLUSTERS_STATE: BrokerClustersState = {
  clusters: DEFAULT_BROKER_CLUSTERS,
  failoverHistory: [],
};

let cachedClusters: BrokerClustersState = DEFAULT_CLUSTERS_STATE;
let clustersHydrated = false;
const clusterListeners = new Set<() => void>();

function hydrateClusters(): BrokerClustersState {
  if (clustersHydrated || typeof window === "undefined") return cachedClusters;
  clustersHydrated = true;
  try {
    const raw = window.localStorage.getItem(CLUSTERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedClusters = { clusters: parsed as BrokerServerCluster[], failoverHistory: [] };
      } else if (parsed && Array.isArray(parsed.clusters)) {
        cachedClusters = {
          clusters: parsed.clusters as BrokerServerCluster[],
          failoverHistory: Array.isArray(parsed.failoverHistory) ? parsed.failoverHistory : [],
          lastProbedAt: typeof parsed.lastProbedAt === "string" ? parsed.lastProbedAt : undefined,
        };
      }
    }
  } catch {
    cachedClusters = DEFAULT_CLUSTERS_STATE;
  }
  return cachedClusters;
}

function writeClusters(next: BrokerClustersState) {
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

export function readBrokerClustersState(): BrokerClustersState {
  return hydrateClusters();
}

export function useBrokerClusters(): BrokerClustersState {
  return useSyncExternalStore(
    subscribeClusters,
    () => hydrateClusters(),
    () => DEFAULT_CLUSTERS_STATE,
  );
}

/** Realistic failover latency: improves degraded/high-latency relays, modest floor for ultra-low-latency feeds. */
export function estimateFailoverLatencyMs(cluster: BrokerServerCluster): number {
  if (cluster.status === "degraded" || cluster.latencyMs >= 30) {
    return Math.max(12, Math.round(cluster.latencyMs * 0.45));
  }
  return Math.max(cluster.latencyMs, Math.min(cluster.latencyMs + 3, 18));
}

export function registerBrokerCluster(
  input: Omit<BrokerServerCluster, "id" | "status"> & { status?: BrokerServerStatus },
  actor: string,
): BrokerServerCluster {
  const s = hydrateClusters();
  const id = `srv-${input.engine.toLowerCase().replace(/[^a-z0-9]/g, "")}-${Date.now().toString(36).slice(-4)}`;
  const created: BrokerServerCluster = {
    ...input,
    id,
    status: input.status ?? "operational",
  };
  writeClusters({ ...s, clusters: [created, ...s.clusters] });
  recordAudit({
    actor,
    action: "broker_cluster.registered",
    target: created.name,
    severity: "info",
    detail: `Registered ${created.engine} cluster ${created.name} (${created.region}, cap ${created.licenseCapacity}).`,
  });
  return created;
}

export function updateClusterStatus(
  clusterId: string,
  status: BrokerServerStatus,
  actor: string,
  reason = "Operator status change",
): void {
  const s = hydrateClusters();
  const target = s.clusters.find((c) => c.id === clusterId);
  if (!target) return;
  writeClusters({
    ...s,
    clusters: s.clusters.map((c) => (c.id === clusterId ? { ...c, status } : c)),
  });
  recordAudit({
    actor,
    action: "broker_cluster.status_changed",
    target: target.name,
    severity: status === "offline" ? "critical" : status === "draining" ? "warning" : "info",
    detail: `Changed ${target.name} from ${target.status} to ${status}. Reason: ${reason}`,
  });
  if (status === "offline" || status === "draining") {
    publishCrossAppEvent({
      type: "incident.published",
      title: `Cluster ${status}: ${target.name}`,
      detail: `${target.engine} (${target.region}) moved to ${status}. Reason: ${reason}`,
      actor,
      source: "platform-admin",
      severity: status === "offline" ? "critical" : "warning",
    });
  }
}

export function updateClusterTenants(
  clusterId: string,
  assignedTenantIds: string[],
  actor: string,
  reason = "Tenant routing update",
): void {
  const s = hydrateClusters();
  const target = s.clusters.find((c) => c.id === clusterId);
  if (!target) return;
  writeClusters({
    ...s,
    clusters: s.clusters.map((c) =>
      c.id === clusterId ? { ...c, assignedTenantIds } : c,
    ),
  });
  recordAudit({
    actor,
    action: "broker_cluster.tenants_updated",
    target: target.name,
    severity: "info",
    detail: `Updated assigned firms on ${target.name} (${assignedTenantIds.length} active). Reason: ${reason}`,
  });
}

export function executeClusterFailover(
  clusterId: string,
  actor: string,
  reason: string,
): ClusterFailoverEvent | null {
  const s = hydrateClusters();
  const target = s.clusters.find((c) => c.id === clusterId);
  if (!target) return null;
  const nextLatencyMs = estimateFailoverLatencyMs(target);
  const event: ClusterFailoverEvent = {
    id: `fo-${Date.now()}`,
    clusterId: target.id,
    clusterName: target.name,
    fromBridge: target.primaryBridge,
    toBridge: target.failoverBridge,
    prevLatencyMs: target.latencyMs,
    nextLatencyMs,
    actor,
    reason,
    at: new Date().toISOString(),
  };
  writeClusters({
    ...s,
    clusters: s.clusters.map((c) =>
      c.id === clusterId
        ? {
            ...c,
            primaryBridge: c.failoverBridge,
            failoverBridge: c.primaryBridge,
            latencyMs: nextLatencyMs,
            status: "operational",
          }
        : c,
    ),
    failoverHistory: [event, ...s.failoverHistory].slice(0, 25),
  });
  recordAudit({
    actor,
    action: "broker_cluster.failover_executed",
    target: target.name,
    severity: "warning",
    detail: `Swapped primary bridge from ${event.fromBridge} to ${event.toBridge} (${event.prevLatencyMs}ms to ${event.nextLatencyMs}ms). Reason: ${reason}`,
  });
  publishCrossAppEvent({
    type: "incident.published",
    title: `Bridge failover: ${target.name}`,
    detail: `Switched primary relay to ${event.toBridge}.`,
    actor,
    source: "platform-admin",
    severity: "warning",
  });
  return event;
}

export function probeClusterHealth(actor: string, clusterId?: string): void {
  const s = hydrateClusters();
  const nowIso = new Date().toISOString();
  writeClusters({
    ...s,
    lastProbedAt: nowIso,
    clusters: s.clusters.map((c) => {
      if (clusterId && c.id !== clusterId) return c;
      if (c.status === "offline") return c;
      const nextLatency =
        c.status === "degraded" ? Math.max(14, Math.round(c.latencyMs * 0.72)) : c.latencyMs;
      return {
        ...c,
        latencyMs: nextLatency,
        status: nextLatency <= 45 && c.status === "degraded" ? "operational" : c.status,
      };
    }),
  });
  recordAudit({
    actor,
    action: "broker_cluster.health_probed",
    target: clusterId ?? "all-clusters",
    severity: "info",
    detail: clusterId
      ? `Executed health probe on cluster ${clusterId}.`
      : `Executed fleet-wide broker cluster health probe (${s.clusters.length} clusters).`,
  });
}

/* ------------------------------------------------------------------ */
/* 2. Login-Range Sharding & Manager API Keys                          */
/* ------------------------------------------------------------------ */

const SHARDING_KEY = "pfaas:platform-admin:broker-sharding:v1";

export interface ShardedBlockRecord extends LoginRangeBlock {
  purpose: "live" | "evaluation";
  lastExpandedAt?: string;
}

export interface ManagerKeyMeta {
  serverId: string;
  keyAgeDays: number;
  lastRotatedAt: string;
  lastRotatedBy: string;
}

export interface BrokerShardingState {
  blocks: ShardedBlockRecord[];
  managerKeys: Record<string, ManagerKeyMeta>;
}

const BASE_MS = Date.UTC(2026, 11, 25, 13, 0, 0);
const daysAgoIso = (d: number) => new Date(BASE_MS - d * 86_400_000).toISOString();

const SEED_BLOCKS: ShardedBlockRecord[] = [
  {
    id: "RNG-101",
    serverId: "MT5-LIVE-01",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    startLogin: 100000,
    endLogin: 119999,
    activeLogins: 16840,
    purpose: "live",
  },
  {
    id: "RNG-102",
    serverId: "MT5-LIVE-01",
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    startLogin: 120000,
    endLogin: 129999,
    activeLogins: 4120,
    purpose: "evaluation",
  },
  {
    id: "RNG-103",
    serverId: "MT5-LIVE-01",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    startLogin: 130000,
    endLogin: 139999,
    activeLogins: 8740,
    purpose: "evaluation",
  },
  {
    id: "RNG-104",
    serverId: "DXT-NY4-01",
    tenantId: "tenant-gamma",
    tenantName: "Gamma Futures",
    startLogin: 500000,
    endLogin: 519999,
    activeLogins: 11900,
    purpose: "live",
  },
  {
    id: "RNG-105",
    serverId: "DAS-US-01",
    tenantId: "tenant-delta",
    tenantName: "Delta Equities",
    startLogin: 700000,
    endLogin: 709999,
    activeLogins: 3260,
    purpose: "live",
  },
];

const SEED_KEYS: Record<string, ManagerKeyMeta> = {
  "MT5-LIVE-01": { serverId: "MT5-LIVE-01", keyAgeDays: 14, lastRotatedAt: daysAgoIso(14), lastRotatedBy: "Alex Morgan" },
  "MT5-LIVE-02": { serverId: "MT5-LIVE-02", keyAgeDays: 68, lastRotatedAt: daysAgoIso(68), lastRotatedBy: "Priya Shah" },
  "DXT-NY4-01": { serverId: "DXT-NY4-01", keyAgeDays: 95, lastRotatedAt: daysAgoIso(95), lastRotatedBy: "Alex Morgan" },
  "DAS-US-01": { serverId: "DAS-US-01", keyAgeDays: 22, lastRotatedAt: daysAgoIso(22), lastRotatedBy: "Priya Shah" },
};

const DEFAULT_SHARDING: BrokerShardingState = {
  blocks: SEED_BLOCKS,
  managerKeys: SEED_KEYS,
};

let cachedSharding: BrokerShardingState = DEFAULT_SHARDING;
let shardingHydrated = false;
const shardingListeners = new Set<() => void>();

function hydrateSharding(): BrokerShardingState {
  if (shardingHydrated || typeof window === "undefined") return cachedSharding;
  shardingHydrated = true;
  try {
    const raw = window.localStorage.getItem(SHARDING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BrokerShardingState>;
      cachedSharding = {
        blocks: Array.isArray(parsed.blocks) && parsed.blocks.length > 0 ? parsed.blocks : SEED_BLOCKS,
        managerKeys: parsed.managerKeys && typeof parsed.managerKeys === "object"
          ? { ...SEED_KEYS, ...parsed.managerKeys }
          : SEED_KEYS,
      };
    }
  } catch {
    cachedSharding = DEFAULT_SHARDING;
  }
  return cachedSharding;
}

function writeSharding(next: BrokerShardingState) {
  cachedSharding = next;
  shardingHydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SHARDING_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  }
  shardingListeners.forEach((l) => l());
}

function onShardingStorage(ev: StorageEvent) {
  if (ev.key && ev.key !== SHARDING_KEY) return;
  shardingHydrated = false;
  hydrateSharding();
  shardingListeners.forEach((l) => l());
}

function subscribeSharding(cb: () => void) {
  shardingListeners.add(cb);
  if (typeof window !== "undefined") window.addEventListener("storage", onShardingStorage);
  return () => {
    shardingListeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", onShardingStorage);
  };
}

export function useBrokerSharding(): BrokerShardingState {
  return useSyncExternalStore(
    subscribeSharding,
    () => hydrateSharding(),
    () => DEFAULT_SHARDING,
  );
}

export function suggestNextLoginRange(
  blocks: LoginRangeBlock[],
  serverId: string,
  size = 10000,
): { startLogin: number; endLogin: number } {
  const onServer = blocks.filter((b) => b.serverId === serverId);
  const maxEnd = onServer.reduce((max, b) => Math.max(max, b.endLogin), 199999);
  const startLogin = maxEnd + 1;
  return { startLogin, endLogin: startLogin + size - 1 };
}

export function allocateLoginRange(
  input: Omit<ShardedBlockRecord, "id" | "activeLogins">,
  actor: string,
): ShardedBlockRecord {
  const s = hydrateSharding();
  const maxNum = s.blocks.reduce((max, b) => {
    const n = Number(b.id.replace(/\D/g, ""));
    return Number.isFinite(n) ? Math.max(max, n) : max;
  }, 100);
  const created: ShardedBlockRecord = {
    ...input,
    id: `RNG-${maxNum + 1}`,
    activeLogins: 0,
  };
  writeSharding({ ...s, blocks: [...s.blocks, created] });
  recordAudit({
    actor,
    action: "broker.login_range_allocated",
    target: created.tenantName,
    tenantId: created.tenantId,
    severity: "info",
    detail: `Allocated ${created.id} (${created.startLogin}–${created.endLogin}) on ${created.serverId} for ${created.purpose}.`,
  });
  return created;
}

export function expandLoginRange(
  blockId: string,
  additionalSlots: number,
  actor: string,
): ShardedBlockRecord | null {
  const s = hydrateSharding();
  const target = s.blocks.find((b) => b.id === blockId);
  if (!target) return null;
  const updated: ShardedBlockRecord = {
    ...target,
    endLogin: target.endLogin + additionalSlots,
    lastExpandedAt: new Date().toISOString(),
  };
  writeSharding({
    ...s,
    blocks: s.blocks.map((b) => (b.id === blockId ? updated : b)),
  });
  recordAudit({
    actor,
    action: "broker.login_range_expanded",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Expanded ${target.id} by +${additionalSlots.toLocaleString()} slots (new end: ${updated.endLogin}).`,
  });
  return updated;
}

export function reclaimLoginRange(
  blockId: string,
  actor: string,
  reason: string,
): { ok: boolean; error?: string } {
  const s = hydrateSharding();
  const target = s.blocks.find((b) => b.id === blockId);
  if (!target) return { ok: false, error: "Shard block not found." };
  if (target.activeLogins > 0) {
    return { ok: false, error: "Only empty shard blocks (0 active logins) can be reclaimed." };
  }
  writeSharding({ ...s, blocks: s.blocks.filter((b) => b.id !== blockId) });
  recordAudit({
    actor,
    action: "broker.login_range_reclaimed",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "warning",
    detail: `Reclaimed empty shard ${target.id} (${target.startLogin}–${target.endLogin}) on ${target.serverId}. Reason: ${reason}`,
  });
  return { ok: true };
}

export function rotateManagerKey(
  serverId: string,
  actor: string,
  reason = "Scheduled credential rotation",
): void {
  const s = hydrateSharding();
  const nowIso = new Date().toISOString();
  writeSharding({
    ...s,
    managerKeys: {
      ...s.managerKeys,
      [serverId]: {
        serverId,
        keyAgeDays: 0,
        lastRotatedAt: nowIso,
        lastRotatedBy: actor,
      },
    },
  });
  recordAudit({
    actor,
    action: "broker.manager_key_rotated",
    target: serverId,
    severity: "warning",
    detail: `Rotated Manager API key on ${serverId}. Reason: ${reason}`,
  });
}

/* ------------------------------------------------------------------ */
/* 3. Tenant Sandboxes & Staging Promotion                             */
/* ------------------------------------------------------------------ */

const SANDBOX_KEY = "pfaas:platform-admin:tenant-sandboxes:v1";

export interface ConfigDiffItem {
  id: string;
  section: "Risk Rules" | "Branding" | "Webhooks" | "Checkout" | "Payout Policy";
  field: string;
  prodValue: string;
  sandboxValue: string;
}

export interface SandboxSnapshot {
  savedAt: string;
  savedBy: string;
  diffs: ConfigDiffItem[];
}

export interface SandboxEnvironment {
  id: string;
  tenantId: string;
  tenantName: string;
  sandboxHost: string;
  prodHost: string;
  clonedAt: string;
  lastSyncedAt: string;
  status: "ready" | "promoted" | "syncing" | "rolled_back";
  diffs: ConfigDiffItem[];
  rollbackSnapshot?: SandboxSnapshot;
}

const DEFAULT_SANDBOXES: SandboxEnvironment[] = [
  {
    id: "SBX-ALPHA-01",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    sandboxHost: "staging.alphacapital.pfaas.dev",
    prodHost: "alphacapital.io",
    clonedAt: "2026-12-22 09:15 UTC",
    lastSyncedAt: "2026-12-24 14:40 UTC",
    status: "ready",
    diffs: [
      { id: "d1", section: "Risk Rules", field: "Max Daily Loss (2-Step $100k)", prodValue: "5.0%", sandboxValue: "4.5%" },
      { id: "d2", section: "Payout Policy", field: "Min Payout Threshold", prodValue: "$100.00", sandboxValue: "$150.00" },
      { id: "d3", section: "Webhooks", field: "breach.triggered Endpoint", prodValue: "hooks.alphacapital.io/v1", sandboxValue: "hooks.alphacapital.io/v2" },
    ],
  },
  {
    id: "SBX-BETA-02",
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    sandboxHost: "staging.betatrading.pfaas.dev",
    prodHost: "betatrading.com",
    clonedAt: "2026-12-21 16:05 UTC",
    lastSyncedAt: "2026-12-23 11:22 UTC",
    status: "ready",
    diffs: [
      { id: "d4", section: "Branding", field: "Primary Accent Hex", prodValue: "#1E40AF", sandboxValue: "#0F766E" },
      { id: "d5", section: "Checkout", field: "Crypto Rail Label", prodValue: "USDT (TRC20)", sandboxValue: "USDC / USDT Instant" },
    ],
  },
];

let cachedSandboxes: SandboxEnvironment[] = DEFAULT_SANDBOXES;
let sandboxesHydrated = false;
const sandboxListeners = new Set<() => void>();

function hydrateSandboxes(): SandboxEnvironment[] {
  if (sandboxesHydrated || typeof window === "undefined") return cachedSandboxes;
  sandboxesHydrated = true;
  try {
    const raw = window.localStorage.getItem(SANDBOX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) cachedSandboxes = parsed as SandboxEnvironment[];
    }
  } catch {
    cachedSandboxes = DEFAULT_SANDBOXES;
  }
  return cachedSandboxes;
}

function writeSandboxes(next: SandboxEnvironment[]) {
  cachedSandboxes = next;
  sandboxesHydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SANDBOX_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  }
  sandboxListeners.forEach((l) => l());
}

function onSandboxStorage(ev: StorageEvent) {
  if (ev.key && ev.key !== SANDBOX_KEY) return;
  sandboxesHydrated = false;
  hydrateSandboxes();
  sandboxListeners.forEach((l) => l());
}

function subscribeSandboxes(cb: () => void) {
  sandboxListeners.add(cb);
  if (typeof window !== "undefined") window.addEventListener("storage", onSandboxStorage);
  return () => {
    sandboxListeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", onSandboxStorage);
  };
}

export function useTenantSandboxes(): SandboxEnvironment[] {
  return useSyncExternalStore(
    subscribeSandboxes,
    () => hydrateSandboxes(),
    () => DEFAULT_SANDBOXES,
  );
}

export function cloneTenantSandbox(
  tenant: { id: string; name: string; slug: string; domain?: string },
  actor: string,
): SandboxEnvironment {
  const s = hydrateSandboxes();
  const now = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const slug = tenant.slug.toLowerCase().replace(/[^a-z0-9]/g, "");
  const created: SandboxEnvironment = {
    id: `SBX-${slug.slice(0, 5).toUpperCase()}-${Date.now().toString(36).slice(-2).toUpperCase()}`,
    tenantId: tenant.id,
    tenantName: tenant.name,
    sandboxHost: `staging.${slug}.pfaas.dev`,
    prodHost: tenant.domain ?? `${slug}.com`,
    clonedAt: now,
    lastSyncedAt: now,
    status: "ready",
    diffs: [
      { id: `d-${Date.now()}-1`, section: "Risk Rules", field: "News Trading Buffer", prodValue: "2 min", sandboxValue: "5 min" },
    ],
  };
  writeSandboxes([created, ...s.filter((x) => x.tenantId !== tenant.id)]);
  recordAudit({
    actor,
    action: "sandbox.provision",
    target: tenant.name,
    tenantId: tenant.id,
    severity: "info",
    detail: `Cloned production schema for ${tenant.name} into ${created.sandboxHost}.`,
  });
  return created;
}

export function stageSandboxDiff(
  sandboxId: string,
  diff: Omit<ConfigDiffItem, "id">,
  actor: string,
): void {
  const s = hydrateSandboxes();
  const target = s.find((x) => x.id === sandboxId);
  if (!target) return;
  const item: ConfigDiffItem = { ...diff, id: `d-${Date.now()}` };
  writeSandboxes(
    s.map((x) =>
      x.id === sandboxId
        ? { ...x, status: "ready", diffs: [item, ...x.diffs], lastSyncedAt: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC" }
        : x,
    ),
  );
  recordAudit({
    actor,
    action: "sandbox.diff_staged",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Staged ${diff.section} change (${diff.field}: ${diff.prodValue} to ${diff.sandboxValue}) in ${target.id}.`,
  });
}

export function promoteSandboxToProd(
  sandboxId: string,
  actor: string,
  reason: string,
): SandboxEnvironment | null {
  const s = hydrateSandboxes();
  const target = s.find((x) => x.id === sandboxId);
  if (!target) return null;
  const now = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const updated: SandboxEnvironment = {
    ...target,
    status: "promoted",
    lastSyncedAt: now,
    rollbackSnapshot: { savedAt: now, savedBy: actor, diffs: target.diffs },
    diffs: [],
  };
  writeSandboxes(s.map((x) => (x.id === sandboxId ? updated : x)));
  recordAudit({
    actor,
    action: "sandbox.promote_to_prod",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "warning",
    detail: `Promoted ${target.diffs.length} config diff(s) from ${target.sandboxHost} to ${target.prodHost}. Snapshot saved. Reason: ${reason}`,
  });
  return updated;
}

export function rollbackSandboxPromotion(
  sandboxId: string,
  actor: string,
  reason: string,
): boolean {
  const s = hydrateSandboxes();
  const target = s.find((x) => x.id === sandboxId);
  if (!target?.rollbackSnapshot) return false;
  const now = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  writeSandboxes(
    s.map((x) =>
      x.id === sandboxId
        ? {
            ...x,
            status: "rolled_back",
            lastSyncedAt: now,
            diffs: target.rollbackSnapshot?.diffs ?? [],
          }
        : x,
    ),
  );
  recordAudit({
    actor,
    action: "sandbox.promotion_rolled_back",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "warning",
    detail: `Rolled back promotion on ${target.prodHost} and restored staged diffs. Reason: ${reason}`,
  });
  return true;
}

export function resyncSandboxFromProd(sandboxId: string, actor: string): void {
  const s = hydrateSandboxes();
  const target = s.find((x) => x.id === sandboxId);
  if (!target) return;
  const now = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  writeSandboxes(
    s.map((x) =>
      x.id === sandboxId ? { ...x, status: "ready", diffs: [], lastSyncedAt: now } : x,
    ),
  );
  recordAudit({
    actor,
    action: "sandbox.resynced",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Reset ${target.sandboxHost} to latest production snapshot.`,
  });
}

export function decommissionSandbox(sandboxId: string, actor: string, reason: string): void {
  const s = hydrateSandboxes();
  const target = s.find((x) => x.id === sandboxId);
  if (!target) return;
  writeSandboxes(s.filter((x) => x.id !== sandboxId));
  recordAudit({
    actor,
    action: "sandbox.decommissioned",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "warning",
    detail: `Decommissioned sandbox ${target.sandboxHost}. Reason: ${reason}`,
  });
}
