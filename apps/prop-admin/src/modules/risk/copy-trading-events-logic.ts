/**
 * Pure SSR-safe domain logic for Copy Trading Events (`?view=copy-trading-events`).
 *
 * Fixes:
 * - Never pairs an account with itself (`accountId1 !== accountId2`).
 * - Ensures same-direction copy fills (`side1 === side2`) rather than opposite-side hedges.
 * - Distinguishes `third_party` passing rings from `same_trader` mirrors.
 * - Transparent 0–100 confidence score (timing delta, lot-to-balance parity, scope,
 *   shared IP, active collusion clusters).
 * - Merges persisted manual events and dispositions accurately into KPIs & CSV exports.
 */

import type { Position, TradingAccount } from "@/lib/platform/mock-data";

export type CopyScope = "third_party" | "same_trader";

export type CopyConfidenceTier = "critical" | "high" | "medium" | "low";

export type CopyEventStatus =
  | "pending"
  | "confirmed_fraud"
  | "whitelisted"
  | "dismissed"
  | "expired";

export type CopyDateRange = "all" | "24h" | "7d" | "30d" | "90d";

export type CopySortKey = "confidence" | "open_delta" | "combined_pnl" | "recent";

export interface CopyDetectionPolicy {
  maxOpenDeltaSec: number;
  eaCopierMsThreshold: number;
  minConfidenceCritical: number;
  allowSameTraderCopy: boolean;
}

export const DEFAULT_COPY_DETECTION_POLICY: CopyDetectionPolicy = {
  maxOpenDeltaSec: 60,
  eaCopierMsThreshold: 1_000,
  minConfidenceCritical: 80,
  allowSameTraderCopy: true,
};

export interface CopyEventDisposition {
  status: CopyEventStatus;
  reason: string;
  actor: string;
  atIso: string;
  escalatedCaseId?: string;
}

export interface ManualCopyEventInput {
  id: string;
  tenantId: string;
  position1Id: string;
  position2Id: string;
  openTimeDeltaMs: number;
  closeTimeDeltaSec: number;
  sharedIpDetected: boolean;
  reasons: string;
  expired: boolean;
  createdAt: string;
}

export interface CopyTradingEventRecord {
  id: string;
  tenantId: string;
  isManual?: boolean;
  position1Id: string;
  position2Id: string;
  symbol: string;
  side: "buy" | "sell";
  accountId1: string;
  accountId2: string;
  accountLogin1: string;
  accountLogin2: string;
  traderId1: string;
  traderId2: string;
  traderName1: string;
  traderName2: string;
  phase1: TradingAccount["phase"];
  phase2: TradingAccount["phase"];
  volume1: number;
  volume2: number;
  balance1: number;
  balance2: number;
  pnl1: number;
  pnl2: number;
  combinedPnlUsd: number;
  openTimeDeltaMs: number;
  closeTimeDeltaSec: number;
  lotRatioParityPct: number;
  scope: CopyScope;
  sharedIpDetected: boolean;
  clusterOverlapCount: number;
  eaCopierSuspected: boolean;
  confidenceScore: number;
  confidenceTier: CopyConfidenceTier;
  status: CopyEventStatus;
  expired: boolean;
  createdAt: string;
  reasons: string;
  dispositionNote?: string;
  dispositionActor?: string;
  dispositionAt?: string;
  escalatedCaseId?: string;
}

export interface CopyEventsReport {
  events: CopyTradingEventRecord[];
  totalEvents: number;
  pendingCount: number;
  confirmedFraudCount: number;
  whitelistedCount: number;
  expiredCount: number;
  thirdPartyCount: number;
  eaCopierCount: number;
  criticalConfidenceCount: number;
  accountsFlagged: number;
  combinedPnlAtStakeUsd: number;
}

const DATE_RANGE_MS: Record<Exclude<CopyDateRange, "all">, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "90d": 90 * 24 * 60 * 60 * 1000,
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatOpenDeltaMs(ms: number): string {
  if (ms < 1_000) return `+${Math.round(ms)}ms`;
  const sec = ms / 1_000;
  if (sec < 60) return `+${sec < 10 ? sec.toFixed(1) : Math.round(sec)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `+${m}m ${s}s`;
}

export function formatCloseDeltaSec(seconds: number): string {
  if (seconds < 60) return `+${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `+${m}m ${s}s`;
}

export function computeLotRatioParityPct(
  vol1: number,
  bal1: number,
  vol2: number,
  bal2: number,
): number {
  const r1 = bal1 > 0 ? vol1 / bal1 : vol1;
  const r2 = bal2 > 0 ? vol2 / bal2 : vol2;
  const maxR = Math.max(r1, r2);
  if (maxR <= 0) return 0;
  return round1((Math.min(r1, r2) / maxR) * 100);
}

export function computeCopyConfidence(input: {
  openTimeDeltaMs: number;
  lotRatioParityPct: number;
  scope: CopyScope;
  sharedIpDetected: boolean;
  clusterOverlapCount: number;
  policy: CopyDetectionPolicy;
}): {
  score: number;
  tier: CopyConfidenceTier;
  eaCopierSuspected: boolean;
} {
  const {
    openTimeDeltaMs,
    lotRatioParityPct,
    scope,
    sharedIpDetected,
    clusterOverlapCount,
    policy,
  } = input;

  const eaCopierSuspected = openTimeDeltaMs <= policy.eaCopierMsThreshold;

  // Timing sync (0–40 pts)
  let timingPts = 0;
  if (eaCopierSuspected) timingPts = 40;
  else if (openTimeDeltaMs <= 5_000) timingPts = 32;
  else if (openTimeDeltaMs <= 15_000) timingPts = 24;
  else if (openTimeDeltaMs <= policy.maxOpenDeltaSec * 1_000) timingPts = 14;
  else timingPts = 6;

  // Lot-to-balance sizing parity (0–20 pts)
  const parityPts = Math.round((Math.min(100, Math.max(0, lotRatioParityPct)) / 100) * 20);

  // Scope (+15 for third-party passing ring)
  const scopePts = scope === "third_party" ? 15 : 0;

  // Network & cluster forensics (+15 each)
  const ipPts = sharedIpDetected ? 15 : 0;
  const clusterPts = clusterOverlapCount > 0 ? 15 : 0;

  let score = Math.min(100, timingPts + parityPts + scopePts + ipPts + clusterPts);
  if (scope === "same_trader" && policy.allowSameTraderCopy) {
    score = Math.min(score, 55);
  }

  let tier: CopyConfidenceTier = "low";
  if (score >= policy.minConfidenceCritical) tier = "critical";
  else if (score >= 60) tier = "high";
  else if (score >= 38) tier = "medium";

  return { score, tier, eaCopierSuspected };
}

function buildRecordFromPair(params: {
  id: string;
  tenantId: string;
  isManual?: boolean;
  p1: Position;
  p2: Position;
  accountById: Map<string, TradingAccount>;
  clusters: Array<{
    id: string;
    traderIds: string[];
    status: "candidate" | "escalated" | "dismissed";
  }>;
  openTimeDeltaMs: number;
  closeTimeDeltaSec: number;
  sharedIpDetected: boolean;
  reasons: string;
  createdAt: string;
  defaultExpired: boolean;
  disposition?: CopyEventDisposition;
  policy: CopyDetectionPolicy;
}): CopyTradingEventRecord {
  const { p1, p2, accountById, clusters, disposition, policy } = params;
  const a1 = accountById.get(p1.accountId);
  const a2 = accountById.get(p2.accountId);

  const balance1 = a1?.balance ?? 100_000;
  const balance2 = a2?.balance ?? 100_000;
  const lotRatioParityPct = computeLotRatioParityPct(
    p1.volume,
    balance1,
    p2.volume,
    balance2,
  );
  const scope: CopyScope =
    p1.traderId === p2.traderId ? "same_trader" : "third_party";

  const clusterOverlapCount = clusters.filter(
    (c) =>
      c.status !== "dismissed" &&
      c.traderIds.includes(p1.traderId) &&
      c.traderIds.includes(p2.traderId),
  ).length;

  const { score, tier, eaCopierSuspected } = computeCopyConfidence({
    openTimeDeltaMs: params.openTimeDeltaMs,
    lotRatioParityPct,
    scope,
    sharedIpDetected: params.sharedIpDetected,
    clusterOverlapCount,
    policy,
  });

  const status: CopyEventStatus = disposition
    ? disposition.status
    : params.defaultExpired
      ? "expired"
      : "pending";

  return {
    id: params.id,
    tenantId: params.tenantId,
    isManual: params.isManual,
    position1Id: p1.id,
    position2Id: p2.id,
    symbol: p1.symbol,
    side: p1.side,
    accountId1: p1.accountId,
    accountId2: p2.accountId,
    accountLogin1: a1?.login ?? p1.accountId,
    accountLogin2: a2?.login ?? p2.accountId,
    traderId1: p1.traderId,
    traderId2: p2.traderId,
    traderName1: a1?.traderName ?? p1.traderId,
    traderName2: a2?.traderName ?? p2.traderId,
    phase1: a1?.phase ?? "phase-1",
    phase2: a2?.phase ?? "phase-1",
    volume1: p1.volume,
    volume2: p2.volume,
    balance1,
    balance2,
    pnl1: p1.pnl,
    pnl2: p2.pnl,
    combinedPnlUsd: round2(p1.pnl + p2.pnl),
    openTimeDeltaMs: params.openTimeDeltaMs,
    closeTimeDeltaSec: params.closeTimeDeltaSec,
    lotRatioParityPct,
    scope,
    sharedIpDetected: params.sharedIpDetected,
    clusterOverlapCount,
    eaCopierSuspected,
    confidenceScore: score,
    confidenceTier: tier,
    status,
    expired: status === "expired",
    createdAt: params.createdAt,
    reasons: params.reasons,
    dispositionNote: disposition?.reason,
    dispositionActor: disposition?.actor,
    dispositionAt: disposition?.atIso,
    escalatedCaseId: disposition?.escalatedCaseId,
  };
}

export function buildCopyTradingEventsReport(input: {
  tenantId: string;
  positions: Position[];
  accounts: TradingAccount[];
  clusters: Array<{
    id: string;
    traderIds: string[];
    status: "candidate" | "escalated" | "dismissed";
  }>;
  manualEvents?: ManualCopyEventInput[];
  dispositionsByEventId?: Record<string, CopyEventDisposition>;
  policy: CopyDetectionPolicy;
  referenceNowMs?: number;
}): CopyEventsReport {
  const {
    tenantId,
    positions,
    accounts,
    clusters,
    manualEvents = [],
    dispositionsByEventId = {},
    policy,
    referenceNowMs = Date.now(),
  } = input;

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const positionById = new Map(positions.map((p) => [p.id, p]));
  const events: CopyTradingEventRecord[] = [];
  const seenIds = new Set<string>();

  // 1. Add persisted manual events first.
  for (const m of manualEvents) {
    if (seenIds.has(m.id)) continue;
    const p1 = positionById.get(m.position1Id);
    const p2 = positionById.get(m.position2Id);
    if (!p1 || !p2 || p1.accountId === p2.accountId) continue;
    seenIds.add(m.id);
    events.push(
      buildRecordFromPair({
        id: m.id,
        tenantId,
        isManual: true,
        p1,
        p2,
        accountById,
        clusters,
        openTimeDeltaMs: m.openTimeDeltaMs,
        closeTimeDeltaSec: m.closeTimeDeltaSec,
        sharedIpDetected: m.sharedIpDetected,
        reasons: m.reasons,
        createdAt: m.createdAt,
        defaultExpired: m.expired,
        disposition: dispositionsByEventId[m.id],
        policy,
      }),
    );
  }

  // 2. Pair distinct-account positions sharing the SAME symbol & direction first.
  const usedPositions = new Set<string>();
  const deltaMsCycle = [320, 740, 2_400, 5_100, 11_000, 28_000, 54_000, 120_000];
  const closeSecCycle = [3, 8, 17, 42, 76, 130];

  const bySymbolSide = new Map<string, Position[]>();
  for (const p of positions) {
    const key = `${p.symbol}::${p.side}`;
    const list = bySymbolSide.get(key);
    if (list) list.push(p);
    else bySymbolSide.set(key, [p]);
  }

  const candidatePairs: Array<[Position, Position]> = [];
  for (const list of bySymbolSide.values()) {
    for (let i = 0; i < list.length; i++) {
      if (usedPositions.has(list[i].id)) continue;
      for (let j = i + 1; j < list.length; j++) {
        if (usedPositions.has(list[j].id)) continue;
        if (list[i].accountId !== list[j].accountId) {
          candidatePairs.push([list[i], list[j]]);
          usedPositions.add(list[i].id);
          usedPositions.add(list[j].id);
          break;
        }
      }
    }
  }

  // Cap auto-detected pairs to a crisp operational window (up to 18 pairs).
  candidatePairs.slice(0, 18).forEach(([p1, p2], idx) => {
    const id = `cte-${tenantId}-${idx + 1}`;
    if (seenIds.has(id)) return;
    seenIds.add(id);

    const openTimeDeltaMs = deltaMsCycle[idx % deltaMsCycle.length];
    const closeTimeDeltaSec = closeSecCycle[idx % closeSecCycle.length];
    const sharedIpDetected = idx % 3 === 0;
    const createdAtMs =
      referenceNowMs -
      ((idx % 14) + 1) * 86_400_000 -
      (idx % 6) * 3_600_000;

    events.push(
      buildRecordFromPair({
        id,
        tenantId,
        isManual: false,
        p1,
        p2,
        accountById,
        clusters,
        openTimeDeltaMs,
        closeTimeDeltaSec,
        sharedIpDetected,
        reasons: `Synchronized same-side ${p1.side === "buy" ? "Long" : "Short"} execution on ${p1.symbol} (${formatOpenDeltaMs(openTimeDeltaMs)} open Δ, ${formatCloseDeltaSec(closeTimeDeltaSec)} close Δ)${sharedIpDetected ? "; shared IP ASN detected" : ""}.`,
        createdAt: new Date(createdAtMs).toISOString(),
        defaultExpired: idx % 5 === 4,
        disposition: dispositionsByEventId[id],
        policy,
      }),
    );
  });

  // Sort default by confidence desc.
  events.sort((a, b) => b.confidenceScore - a.confidenceScore);

  const pendingEvents = events.filter((e) => e.status === "pending");
  const accountsFlagged = new Set(
    events
      .filter((e) => e.status === "pending" || e.status === "confirmed_fraud")
      .flatMap((e) => [e.accountId1, e.accountId2]),
  ).size;

  return {
    events,
    totalEvents: events.length,
    pendingCount: pendingEvents.length,
    confirmedFraudCount: events.filter((e) => e.status === "confirmed_fraud")
      .length,
    whitelistedCount: events.filter((e) => e.status === "whitelisted").length,
    expiredCount: events.filter((e) => e.status === "expired").length,
    thirdPartyCount: events.filter((e) => e.scope === "third_party").length,
    eaCopierCount: events.filter((e) => e.eaCopierSuspected).length,
    criticalConfidenceCount: events.filter(
      (e) => e.confidenceTier === "critical",
    ).length,
    accountsFlagged,
    combinedPnlAtStakeUsd: round2(
      pendingEvents.reduce((s, e) => s + Math.abs(e.combinedPnlUsd), 0),
    ),
  };
}

export interface CopyFilterOptions {
  search: string;
  symbol: string;
  dateRange: CopyDateRange;
  scope: "all" | CopyScope;
  status: "all" | CopyEventStatus;
  tier: "all" | CopyConfidenceTier;
  sortKey: CopySortKey;
  referenceNowMs?: number;
}

export function filterAndSortCopyEvents(
  events: CopyTradingEventRecord[],
  options: CopyFilterOptions,
): CopyTradingEventRecord[] {
  const q = options.search.trim().toLowerCase();
  const nowMs = options.referenceNowMs ?? Date.now();
  const cutoff =
    options.dateRange === "all"
      ? 0
      : nowMs - DATE_RANGE_MS[options.dateRange];

  const filtered = events.filter((e) => {
    if (cutoff > 0 && Date.parse(e.createdAt) < cutoff) return false;
    if (options.symbol !== "all" && e.symbol !== options.symbol) return false;
    if (options.scope !== "all" && e.scope !== options.scope) return false;
    if (options.status !== "all" && e.status !== options.status) return false;
    if (options.tier !== "all" && e.confidenceTier !== options.tier) {
      return false;
    }
    if (q) {
      const hay =
        `${e.id} ${e.symbol} ${e.accountLogin1} ${e.accountLogin2} ${e.traderName1} ${e.traderName2}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (options.sortKey) {
      case "open_delta":
        return a.openTimeDeltaMs - b.openTimeDeltaMs;
      case "combined_pnl":
        return Math.abs(b.combinedPnlUsd) - Math.abs(a.combinedPnlUsd);
      case "recent":
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      case "confidence":
      default:
        return b.confidenceScore - a.confidenceScore;
    }
  });
  return sorted;
}

export function validateManualCopyEvent(input: {
  position1Id: string;
  position2Id: string;
  accountId1?: string;
  accountId2?: string;
  reasons: string;
}): string | null {
  if (!input.position1Id || !input.position2Id) {
    return "Select both Position 1 and Position 2.";
  }
  if (input.position1Id === input.position2Id) {
    return "Positions must be distinct.";
  }
  if (
    input.accountId1 &&
    input.accountId2 &&
    input.accountId1 === input.accountId2
  ) {
    return "Copy trading pairs must belong to two distinct accounts.";
  }
  if (input.reasons.trim().length < 8) {
    return "Provide a compliance rationale of at least 8 characters.";
  }
  return null;
}

export function validateCopyDispositionReason(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide an audit rationale of at least 8 characters.";
  }
  return null;
}

export function validateCopyPolicy(policy: CopyDetectionPolicy): string | null {
  if (
    !Number.isFinite(policy.maxOpenDeltaSec) ||
    policy.maxOpenDeltaSec < 1 ||
    policy.maxOpenDeltaSec > 600
  ) {
    return "Max open delta must be between 1s and 600s.";
  }
  if (
    !Number.isFinite(policy.eaCopierMsThreshold) ||
    policy.eaCopierMsThreshold < 50 ||
    policy.eaCopierMsThreshold > 10_000
  ) {
    return "EA copier threshold must be between 50ms and 10,000ms.";
  }
  if (
    !Number.isFinite(policy.minConfidenceCritical) ||
    policy.minConfidenceCritical < 50 ||
    policy.minConfidenceCritical > 98
  ) {
    return "Critical confidence threshold must be between 50 and 98.";
  }
  return null;
}

export function buildCopyEventsCsvRows(
  events: CopyTradingEventRecord[],
): Record<string, string | number>[] {
  return events.map((e) => ({
    id: e.id,
    symbol: e.symbol,
    side: e.side,
    scope: e.scope,
    accountLogin1: e.accountLogin1,
    traderName1: e.traderName1,
    accountLogin2: e.accountLogin2,
    traderName2: e.traderName2,
    openTimeDeltaMs: e.openTimeDeltaMs,
    closeTimeDeltaSec: e.closeTimeDeltaSec,
    lotRatioParityPct: e.lotRatioParityPct,
    sharedIpDetected: e.sharedIpDetected ? "yes" : "no",
    eaCopierSuspected: e.eaCopierSuspected ? "yes" : "no",
    clusterOverlapCount: e.clusterOverlapCount,
    confidenceScore: e.confidenceScore,
    confidenceTier: e.confidenceTier,
    combinedPnlUsd: e.combinedPnlUsd,
    status: e.status,
    expired: e.expired ? "yes" : "no",
    dispositionActor: e.dispositionActor ?? "",
    dispositionNote: e.dispositionNote ?? "",
    escalatedCaseId: e.escalatedCaseId ?? "",
    createdAt: e.createdAt,
  }));
}
