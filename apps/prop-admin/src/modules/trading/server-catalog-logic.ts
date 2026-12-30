/**
 * Pure Domain Logic for the Trading Server Catalog, Failover & A/B Book
 * Routing Control Plane (`?view=server-catalog`).
 *
 * Zero React, DOM, or runtime store imports — directly testable via `bun test`.
 *
 * Encodes institutional prop-firm bridge infrastructure ops:
 * - Failover topology (standby server IDs, priority weights, auto-failover)
 * - Protocol, rollover timezone, quote feed ticks/sec, reject rate, TLS cert
 *   expiry, and API key rotation tracking
 * - Broker-group misconfiguration auditing (orphan servers, platform mismatches,
 *   offline / draining / degraded targets)
 * - All-in trader execution cost rollup (spread markup + commission in pips/RT)
 * - Hybrid-Book & Failover Routing Simulator
 */

import type {
  BridgeServer,
  BrokerGroupMapping,
} from "@/modules/trading/pages/bridge-infrastructure-pages";

export type ServerProtocol =
  | "MT5 Manager API"
  | "MT4 Manager API"
  | "FIX 4.4"
  | "cTrader Open API"
  | "REST + WebSocket";

export type ServerPriority = "primary" | "secondary" | "standby";

export interface ServerOpsMetadata {
  failoverServerId: string | null;
  priority: ServerPriority;
  protocol: ServerProtocol;
  timezone: string;
  tlsCertDaysRemaining: number;
  apiKeyRotatedAt: string;
  quoteTicksPerSec: number;
  orderRejectRatePct: number;
  autoFailoverEnabled: boolean;
  autoDrainLoadPct: number;
}

export interface ServerCatalogAuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  severity: "info" | "warning" | "critical";
  summary: string;
  reason?: string;
}

export interface EnrichedBridgeServer extends BridgeServer {
  ops: ServerOpsMetadata;
  loadPct: number;
  capacityAlert: boolean;
  certExpiringSoon: boolean;
  linkedGroupCount: number;
  failoverServerName: string | null;
}

export interface GroupHealthIssue {
  groupId: string;
  groupName: string;
  serverName: string;
  severity: "error" | "warning";
  code:
    | "ORPHAN_SERVER"
    | "PLATFORM_MISMATCH"
    | "SERVER_OFFLINE"
    | "SERVER_DRAINING"
    | "SERVER_DEGRADED";
  message: string;
}

export interface ServerCatalogMetrics {
  totalServers: number;
  onlineServers: number;
  degradedServers: number;
  offlineServers: number;
  drainingServers: number;
  totalAccounts: number;
  totalCapacity: number;
  fleetLoadPct: number;
  meanLatencyMs: number;
  totalTicksPerSec: number;
  aBookCount: number;
  bBookCount: number;
  hybridCount: number;
  certExpiringCount: number;
  groupIssueCount: number;
  groupErrorCount: number;
}

export interface RoutingSimulationInput {
  platform: BridgeServer["platform"];
  phase: "Phase 1" | "Phase 2" | "Funded";
  orderLots: number;
  accountBalanceUsd: number;
}

export interface RoutingSimulationResult {
  matchedServer: EnrichedBridgeServer | null;
  failoverUsed: boolean;
  failoverFromName: string | null;
  matchedGroup: BrokerGroupMapping | null;
  resolvedBook: "A-Book (STP)" | "B-Book (Internal)";
  reason: string;
  effectiveMarkupPips: number;
  commissionPerLot: number;
  allInCostPips: number;
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function defaultProtocolForPlatform(
  platform: BridgeServer["platform"],
): ServerProtocol {
  switch (platform) {
    case "MT5":
      return "MT5 Manager API";
    case "MT4":
      return "MT4 Manager API";
    case "cTrader":
      return "cTrader Open API";
    case "DXTrade":
      return "FIX 4.4";
    default:
      return "REST + WebSocket";
  }
}

export function deriveDefaultServerOps(
  server: BridgeServer,
  allServers: BridgeServer[],
): ServerOpsMetadata {
  const hash = stableHash(server.id);
  const alt =
    allServers.find((s) => s.id !== server.id && s.platform === server.platform) ??
    allServers.find((s) => s.id !== server.id && s.status === "online") ??
    null;

  const isDegraded = server.status === "degraded";
  const isOffline = server.status === "offline";
  const tlsCertDaysRemaining = isDegraded ? 18 : 42 + (hash % 180);
  const baseDateMs = Date.parse("2026-12-30T12:00:00.000Z");
  const rotatedDaysAgo = 12 + (hash % 75);

  return {
    failoverServerId: alt?.id ?? null,
    priority:
      hash % 3 === 0 ? "primary" : server.status === "online" ? "secondary" : "standby",
    protocol: defaultProtocolForPlatform(server.platform),
    timezone: server.region.includes("New York") || server.region.includes("Ashburn")
      ? "UTC-5 (EST / NY Close)"
      : "UTC+2 (EET / Broker Server)",
    tlsCertDaysRemaining,
    apiKeyRotatedAt: new Date(baseDateMs - rotatedDaysAgo * 86_400_000).toISOString(),
    quoteTicksPerSec: isOffline ? 0 : isDegraded ? 18 + (hash % 15) : 65 + (hash % 90),
    orderRejectRatePct: isOffline
      ? 100
      : isDegraded
        ? 4.2 + ((hash % 18) / 10)
        : 0.2 + ((hash % 7) / 10),
    autoFailoverEnabled: true,
    autoDrainLoadPct: 90,
  };
}

export function buildEnrichedBridgeServers(
  servers: BridgeServer[],
  opsById: Record<string, Partial<ServerOpsMetadata> | undefined>,
  groups: BrokerGroupMapping[],
): EnrichedBridgeServer[] {
  const byId = new Map<string, BridgeServer>();
  for (const s of servers) byId.set(s.id, s);

  const groupCountByServer = new Map<string, number>();
  for (const g of groups) {
    groupCountByServer.set(g.server, (groupCountByServer.get(g.server) ?? 0) + 1);
  }

  return servers.map((server) => {
    const defaultOps = deriveDefaultServerOps(server, servers);
    const patch = opsById[server.id];
    const ops: ServerOpsMetadata = {
      ...defaultOps,
      ...patch,
    };

    const loadPct =
      server.maxAccounts > 0
        ? Math.min(100, Math.round((server.accounts / server.maxAccounts) * 1000) / 10)
        : 0;
    const capacityAlert = loadPct >= ops.autoDrainLoadPct;
    const certExpiringSoon = ops.tlsCertDaysRemaining <= 30;
    const failoverTarget = ops.failoverServerId ? byId.get(ops.failoverServerId) : undefined;

    return {
      ...server,
      ops,
      loadPct,
      capacityAlert,
      certExpiringSoon,
      linkedGroupCount: groupCountByServer.get(server.name) ?? 0,
      failoverServerName: failoverTarget?.name ?? null,
    };
  });
}

export function auditBrokerGroupHealth(
  groups: BrokerGroupMapping[],
  servers: EnrichedBridgeServer[],
): GroupHealthIssue[] {
  const byName = new Map<string, EnrichedBridgeServer>();
  for (const s of servers) byName.set(s.name, s);

  const issues: GroupHealthIssue[] = [];
  for (const g of groups) {
    const srv = byName.get(g.server);
    if (!srv) {
      issues.push({
        groupId: g.id,
        groupName: g.groupName,
        serverName: g.server,
        severity: "error",
        code: "ORPHAN_SERVER",
        message: `Target server "${g.server}" does not exist in the catalog.`,
      });
      continue;
    }
    if (srv.platform !== g.platform) {
      issues.push({
        groupId: g.id,
        groupName: g.groupName,
        serverName: srv.name,
        severity: "error",
        code: "PLATFORM_MISMATCH",
        message: `Group expects ${g.platform}, but ${srv.name} runs ${srv.platform}.`,
      });
    }
    if (srv.status === "offline") {
      issues.push({
        groupId: g.id,
        groupName: g.groupName,
        serverName: srv.name,
        severity: "error",
        code: "SERVER_OFFLINE",
        message: `${srv.name} is offline — new accounts cannot provision here.`,
      });
    } else if (srv.draining) {
      issues.push({
        groupId: g.id,
        groupName: g.groupName,
        serverName: srv.name,
        severity: "warning",
        code: "SERVER_DRAINING",
        message: `${srv.name} is in Drain mode — provisioning blocked.`,
      });
    } else if (srv.status === "degraded") {
      issues.push({
        groupId: g.id,
        groupName: g.groupName,
        serverName: srv.name,
        severity: "warning",
        code: "SERVER_DEGRADED",
        message: `${srv.name} is degraded (${srv.latencyMs}ms RTT) — consider failover.`,
      });
    }
  }
  return issues;
}

export function computeServerCatalogMetrics(
  servers: EnrichedBridgeServer[],
  issues: GroupHealthIssue[],
): ServerCatalogMetrics {
  const totalServers = servers.length;
  const onlineServers = servers.filter((s) => s.status === "online").length;
  const degradedServers = servers.filter((s) => s.status === "degraded").length;
  const offlineServers = servers.filter((s) => s.status === "offline").length;
  const drainingServers = servers.filter((s) => s.draining).length;
  const totalAccounts = servers.reduce((s, x) => s + x.accounts, 0);
  const totalCapacity = servers.reduce((s, x) => s + x.maxAccounts, 0);
  const fleetLoadPct =
    totalCapacity > 0
      ? Math.round((totalAccounts / totalCapacity) * 1000) / 10
      : 0;

  const activeLatencyServers = servers.filter((s) => s.status !== "offline");
  const meanLatencyMs =
    activeLatencyServers.length > 0
      ? Math.round(
          activeLatencyServers.reduce((s, x) => s + x.latencyMs, 0) /
            activeLatencyServers.length,
        )
      : 0;
  const totalTicksPerSec = servers.reduce((s, x) => s + x.ops.quoteTicksPerSec, 0);

  return {
    totalServers,
    onlineServers,
    degradedServers,
    offlineServers,
    drainingServers,
    totalAccounts,
    totalCapacity,
    fleetLoadPct,
    meanLatencyMs,
    totalTicksPerSec,
    aBookCount: servers.filter((s) => s.routingMode === "A-Book (STP)").length,
    bBookCount: servers.filter((s) => s.routingMode === "B-Book (Internal)").length,
    hybridCount: servers.filter((s) => s.routingMode === "Hybrid Threshold").length,
    certExpiringCount: servers.filter((s) => s.certExpiringSoon).length,
    groupIssueCount: issues.length,
    groupErrorCount: issues.filter((i) => i.severity === "error").length,
  };
}

export function filterBridgeServers(
  servers: EnrichedBridgeServer[],
  filters: {
    search: string;
    platform: string;
    routingMode: string;
    status: string;
  },
): EnrichedBridgeServer[] {
  const q = filters.search.trim().toLowerCase();
  return servers.filter((s) => {
    if (filters.platform !== "all" && s.platform !== filters.platform) return false;
    if (filters.routingMode !== "all" && s.routingMode !== filters.routingMode) {
      return false;
    }
    if (filters.status === "draining") {
      if (!s.draining) return false;
    } else if (filters.status !== "all" && s.status !== filters.status) {
      return false;
    }
    if (q) {
      return `${s.name} ${s.endpoint} ${s.region} ${s.lpProvider} ${s.platform} ${s.ops.protocol}`
        .toLowerCase()
        .includes(q);
    }
    return true;
  });
}

/**
 * Converts round-trip commission ($ per lot, FX standard ~$10/pip) + spread markup
 * into all-in execution cost measured in pips per round-trip.
 */
export function computeAllInCostPips(
  spreadMarkupPips: number,
  commissionPerLot: number,
): number {
  const commInPips = commissionPerLot / 10;
  return Math.round((spreadMarkupPips + commInPips) * 100) / 100;
}

export function simulateExecutionRoute(
  input: RoutingSimulationInput,
  servers: EnrichedBridgeServer[],
  groups: BrokerGroupMapping[],
): RoutingSimulationResult {
  const matchedGroup =
    groups.find((g) => g.platform === input.platform && g.phase === input.phase) ??
    groups.find((g) => g.platform === input.platform) ??
    null;

  const byName = new Map<string, EnrichedBridgeServer>();
  const byId = new Map<string, EnrichedBridgeServer>();
  for (const s of servers) {
    byName.set(s.name, s);
    byId.set(s.id, s);
  }

  let primaryServer: EnrichedBridgeServer | null =
    (matchedGroup ? byName.get(matchedGroup.server) : undefined) ??
    servers.find((s) => s.platform === input.platform) ??
    null;

  let failoverUsed = false;
  let failoverFromName: string | null = null;

  if (
    primaryServer &&
    (primaryServer.status === "offline" || primaryServer.draining) &&
    primaryServer.ops.failoverServerId
  ) {
    const backup = byId.get(primaryServer.ops.failoverServerId);
    if (backup && backup.status !== "offline") {
      failoverUsed = true;
      failoverFromName = primaryServer.name;
      primaryServer = backup;
    }
  }

  if (!primaryServer) {
    return {
      matchedServer: null,
      failoverUsed: false,
      failoverFromName: null,
      matchedGroup,
      resolvedBook: "B-Book (Internal)",
      reason: `No registered server available for ${input.platform}.`,
      effectiveMarkupPips: matchedGroup?.spreadMarkupPips ?? 0,
      commissionPerLot: matchedGroup?.commissionPerLot ?? 0,
      allInCostPips: matchedGroup
        ? computeAllInCostPips(
            matchedGroup.spreadMarkupPips,
            matchedGroup.commissionPerLot,
          )
        : 0,
    };
  }

  let resolvedBook: "A-Book (STP)" | "B-Book (Internal)" = "B-Book (Internal)";
  let reason = "";

  if (primaryServer.routingMode === "A-Book (STP)") {
    resolvedBook = "A-Book (STP)";
    reason = `${primaryServer.name} routes 100% of orders STP to ${primaryServer.lpProvider}.`;
  } else if (primaryServer.routingMode === "B-Book (Internal)") {
    resolvedBook = "B-Book (Internal)";
    reason = `${primaryServer.name} internalizes all order flow on the dealing desk.`;
  } else {
    const lotsThreshold = primaryServer.hybridThresholdLots ?? 5;
    const balThreshold = primaryServer.hybridThresholdBalanceUsd ?? 100_000;
    if (input.orderLots >= lotsThreshold) {
      resolvedBook = "A-Book (STP)";
      reason = `Order size (${input.orderLots}L) meets/exceeds hybrid threshold (${lotsThreshold}L) → hedged STP.`;
    } else if (input.accountBalanceUsd >= balThreshold) {
      resolvedBook = "A-Book (STP)";
      reason = `Account balance ($${input.accountBalanceUsd.toLocaleString()}) meets/exceeds hybrid threshold ($${balThreshold.toLocaleString()}) → hedged STP.`;
    } else {
      resolvedBook = "B-Book (Internal)";
      reason = `Below hybrid thresholds (${lotsThreshold}L / $${balThreshold.toLocaleString()}) → internalized B-Book.`;
    }
  }

  const effectiveMarkupPips =
    matchedGroup?.spreadMarkupPips ?? primaryServer.spreadMarkupPips;
  const commissionPerLot = matchedGroup?.commissionPerLot ?? 0;

  return {
    matchedServer: primaryServer,
    failoverUsed,
    failoverFromName,
    matchedGroup,
    resolvedBook,
    reason,
    effectiveMarkupPips,
    commissionPerLot,
    allInCostPips: computeAllInCostPips(effectiveMarkupPips, commissionPerLot),
  };
}

export function validateServerFormInput(input: {
  name: string;
  endpoint: string;
  maxAccounts: number;
}): { valid: boolean; error: string | null } {
  if (input.name.trim().length < 2) {
    return { valid: false, error: "Server name must be at least 2 characters." };
  }
  if (!input.endpoint.trim().includes(":")) {
    return {
      valid: false,
      error: "Bridge endpoint must include host and port (e.g. ld4-mt5.internal:443).",
    };
  }
  if (!Number.isFinite(input.maxAccounts) || input.maxAccounts < 10) {
    return { valid: false, error: "Max accounts capacity must be at least 10." };
  }
  return { valid: true, error: null };
}

export function validateBrokerGroupInput(input: {
  challenge: string;
  groupName: string;
  spreadMarkupPips: number;
  commissionPerLot: number;
  leverage: string;
}): { valid: boolean; error: string | null } {
  if (!input.challenge.trim()) {
    return { valid: false, error: "Challenge name is required." };
  }
  if (!input.groupName.trim()) {
    return { valid: false, error: "Broker group path is required." };
  }
  if (!Number.isFinite(input.spreadMarkupPips) || input.spreadMarkupPips < 0) {
    return { valid: false, error: "Spread markup cannot be negative." };
  }
  if (!Number.isFinite(input.commissionPerLot) || input.commissionPerLot < 0) {
    return { valid: false, error: "Commission per lot cannot be negative." };
  }
  if (!/^1:\d{1,3}$/.test(input.leverage.trim())) {
    return { valid: false, error: "Leverage must match format 1:N (e.g. 1:100)." };
  }
  return { valid: true, error: null };
}

export function validateFailoverReason(reason: string): {
  valid: boolean;
  error: string | null;
} {
  if (reason.trim().length < 5) {
    return {
      valid: false,
      error: "Provide a mandatory audit reason (minimum 5 characters).",
    };
  }
  return { valid: true, error: null };
}

export interface ServerCatalogCsvRow {
  name: string;
  platform: string;
  protocol: string;
  region: string;
  timezone: string;
  endpoint: string;
  status: string;
  draining: string;
  priority: string;
  latencyMs: number;
  accounts: number;
  maxAccounts: number;
  loadPct: number;
  routingMode: string;
  lpProvider: string;
  spreadMarkupPips: number;
  failoverServer: string;
  tlsCertDaysRemaining: number;
  quoteTicksPerSec: number;
  orderRejectRatePct: number;
}

export function buildServerCatalogCsvRows(
  servers: EnrichedBridgeServer[],
): ServerCatalogCsvRow[] {
  return servers.map((s) => ({
    name: s.name,
    platform: s.platform,
    protocol: s.ops.protocol,
    region: s.region,
    timezone: s.ops.timezone,
    endpoint: s.endpoint,
    status: s.status,
    draining: s.draining ? "Yes" : "No",
    priority: s.ops.priority,
    latencyMs: s.latencyMs,
    accounts: s.accounts,
    maxAccounts: s.maxAccounts,
    loadPct: s.loadPct,
    routingMode: s.routingMode,
    lpProvider: s.lpProvider,
    spreadMarkupPips: s.spreadMarkupPips,
    failoverServer: s.failoverServerName ?? "none",
    tlsCertDaysRemaining: s.ops.tlsCertDaysRemaining,
    quoteTicksPerSec: s.ops.quoteTicksPerSec,
    orderRejectRatePct: s.ops.orderRejectRatePct,
  }));
}
