/**
 * Pure SSR-safe domain logic for Inverse Trading Events (`?view=inverse-trading-events`).
 *
 * Fixes:
 * - Strictly requires EXACT SAME `symbol` AND DISTINCT accounts (`buy.accountId !== sell.accountId`).
 * - Classifies hedge typology (`funded_extraction`, `eval_pass_guarantee`, `cross_phase_arb`).
 * - Computes volume offset ratio %, winning-leg arbitrage profit, net spread P&L,
 *   and transparent 0–100 abuse score with cluster/IP overlays.
 * - Merges persisted manual events and dispositions accurately into KPIs and CSV export.
 */

import type { Position, TradingAccount } from "@/lib/platform/mock-data";

export type HedgeTypology =
  | "funded_extraction"
  | "eval_pass_guarantee"
  | "cross_phase_arb";

export type HedgeScope = "same_trader" | "third_party";

export type HedgeConfidenceTier = "critical" | "high" | "medium" | "low";

export type InverseEventStatus =
  | "pending"
  | "confirmed_hedge"
  | "dismissed"
  | "expired";

export type InverseDateRange = "all" | "24h" | "7d" | "30d" | "90d";

export type InverseSortKey =
  | "abuse_score"
  | "open_delta"
  | "winning_leg"
  | "offset_pct"
  | "recent";

export type HedgeEnforcement = "none" | "fail_winning" | "fail_both";

export interface InverseDetectionPolicy {
  maxOpenDeltaSec: number;
  minVolumeOffsetPct: number;
  minCriticalScore: number;
  elevateFundedPairs: boolean;
}

export const DEFAULT_INVERSE_DETECTION_POLICY: InverseDetectionPolicy = {
  maxOpenDeltaSec: 30,
  minVolumeOffsetPct: 70,
  minCriticalScore: 78,
  elevateFundedPairs: true,
};

export interface InverseEventDisposition {
  status: InverseEventStatus;
  reason: string;
  actor: string;
  atIso: string;
  enforcement?: HedgeEnforcement;
  escalatedCaseId?: string;
}

export interface ManualInverseEventInput {
  id: string;
  tenantId: string;
  buyPositionId: string;
  sellPositionId: string;
  openTimeDeltaSec: number;
  closeTimeDeltaSec: number;
  sharedIpDetected: boolean;
  reasons: string;
  expired: boolean;
  createdAt: string;
}

export interface InverseTradingEventRecord {
  id: string;
  tenantId: string;
  isManual?: boolean;
  buyPositionId: string;
  sellPositionId: string;
  symbol: string;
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
  buyVolume: number;
  sellVolume: number;
  buyPnlUsd: number;
  sellPnlUsd: number;
  winningLegPnlUsd: number;
  netSpreadPnlUsd: number;
  winningSide: "buy" | "sell";
  openTimeDeltaSec: number;
  closeTimeDeltaSec: number;
  volumeOffsetPct: number;
  typology: HedgeTypology;
  scope: HedgeScope;
  sharedIpDetected: boolean;
  clusterOverlapCount: number;
  abuseScore: number;
  confidenceTier: HedgeConfidenceTier;
  status: InverseEventStatus;
  expired: boolean;
  createdAt: string;
  reasons: string;
  dispositionNote?: string;
  dispositionActor?: string;
  dispositionAt?: string;
  enforcement?: HedgeEnforcement;
  escalatedCaseId?: string;
}

export interface InverseEventsReport {
  events: InverseTradingEventRecord[];
  totalEvents: number;
  pendingCount: number;
  confirmedHedgeCount: number;
  expiredCount: number;
  fundedArbitrageCount: number;
  criticalCount: number;
  accountsFlagged: number;
  totalWinningLegAtRiskUsd: number;
}

const DATE_RANGE_MS: Record<Exclude<InverseDateRange, "all">, number> = {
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

export function formatDeltaSec(seconds: number): string {
  if (seconds < 60) return `+${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `+${m}m ${s}s`;
}

export function computeVolumeOffsetPct(buyVol: number, sellVol: number): number {
  const maxV = Math.max(buyVol, sellVol);
  if (maxV <= 0) return 0;
  return round1((Math.min(buyVol, sellVol) / maxV) * 100);
}

export function deriveHedgeTypology(
  phase1: TradingAccount["phase"],
  phase2: TradingAccount["phase"],
): HedgeTypology {
  const f1 = phase1 === "funded";
  const f2 = phase2 === "funded";
  if (f1 && f2) return "funded_extraction";
  if (!f1 && !f2) return "eval_pass_guarantee";
  return "cross_phase_arb";
}

export function typologyLabel(t: HedgeTypology): {
  label: string;
  tone: "danger" | "warning" | "info";
} {
  switch (t) {
    case "funded_extraction":
      return { label: "Funded Extraction", tone: "danger" };
    case "cross_phase_arb":
      return { label: "Cross-Phase Arb", tone: "warning" };
    case "eval_pass_guarantee":
    default:
      return { label: "Pass-Guarantee", tone: "warning" };
  }
}

export function computeHedgeAbuseScore(input: {
  openTimeDeltaSec: number;
  volumeOffsetPct: number;
  typology: HedgeTypology;
  scope: HedgeScope;
  sharedIpDetected: boolean;
  clusterOverlapCount: number;
  policy: InverseDetectionPolicy;
}): { score: number; tier: HedgeConfidenceTier } {
  const {
    openTimeDeltaSec,
    volumeOffsetPct,
    typology,
    scope,
    sharedIpDetected,
    clusterOverlapCount,
    policy,
  } = input;

  // Timing sync (0–30 pts)
  let timingPts = 5;
  if (openTimeDeltaSec <= 5) timingPts = 30;
  else if (openTimeDeltaSec <= 15) timingPts = 24;
  else if (openTimeDeltaSec <= policy.maxOpenDeltaSec) timingPts = 16;

  // Volume offset symmetry (0–25 pts)
  let offsetPts = Math.round((Math.min(100, Math.max(0, volumeOffsetPct)) / 100) * 20);
  if (volumeOffsetPct >= policy.minVolumeOffsetPct) offsetPts += 5;

  // Typology risk (+15 when funded involved if policy enabled)
  const fundedPts =
    policy.elevateFundedPairs && typology !== "eval_pass_guarantee" ? 15 : 5;

  // Same-trader self-hedge or IP/cluster link
  const scopePts = scope === "same_trader" ? 10 : 5;
  const ipPts = sharedIpDetected ? 12 : 0;
  const clusterPts = clusterOverlapCount > 0 ? 15 : 0;

  const score = Math.min(
    100,
    timingPts + offsetPts + fundedPts + scopePts + ipPts + clusterPts,
  );

  let tier: HedgeConfidenceTier = "low";
  if (score >= policy.minCriticalScore) tier = "critical";
  else if (score >= 58) tier = "high";
  else if (score >= 38) tier = "medium";

  return { score, tier };
}

function buildRecord(params: {
  id: string;
  tenantId: string;
  isManual?: boolean;
  buyPos: Position;
  sellPos: Position;
  accountById: Map<string, TradingAccount>;
  clusters: Array<{
    id: string;
    traderIds: string[];
    status: "candidate" | "escalated" | "dismissed";
  }>;
  openTimeDeltaSec: number;
  closeTimeDeltaSec: number;
  sharedIpDetected: boolean;
  reasons: string;
  createdAt: string;
  defaultExpired: boolean;
  disposition?: InverseEventDisposition;
  policy: InverseDetectionPolicy;
}): InverseTradingEventRecord {
  const { buyPos, sellPos, accountById, clusters, disposition, policy } = params;
  const a1 = accountById.get(buyPos.accountId);
  const a2 = accountById.get(sellPos.accountId);

  const phase1 = a1?.phase ?? "phase-1";
  const phase2 = a2?.phase ?? "phase-1";
  const typology = deriveHedgeTypology(phase1, phase2);
  const scope: HedgeScope =
    buyPos.traderId === sellPos.traderId ? "same_trader" : "third_party";
  const volumeOffsetPct = computeVolumeOffsetPct(buyPos.volume, sellPos.volume);

  const clusterOverlapCount = clusters.filter(
    (c) =>
      c.status !== "dismissed" &&
      c.traderIds.includes(buyPos.traderId) &&
      c.traderIds.includes(sellPos.traderId),
  ).length;

  const { score, tier } = computeHedgeAbuseScore({
    openTimeDeltaSec: params.openTimeDeltaSec,
    volumeOffsetPct,
    typology,
    scope,
    sharedIpDetected: params.sharedIpDetected,
    clusterOverlapCount,
    policy,
  });

  const winningSide: "buy" | "sell" = buyPos.pnl >= sellPos.pnl ? "buy" : "sell";
  const winningLegPnlUsd = round2(Math.max(0, buyPos.pnl, sellPos.pnl));
  const netSpreadPnlUsd = round2(buyPos.pnl + sellPos.pnl);

  const status: InverseEventStatus = disposition
    ? disposition.status
    : params.defaultExpired
      ? "expired"
      : "pending";

  return {
    id: params.id,
    tenantId: params.tenantId,
    isManual: params.isManual,
    buyPositionId: buyPos.id,
    sellPositionId: sellPos.id,
    symbol: buyPos.symbol,
    accountId1: buyPos.accountId,
    accountId2: sellPos.accountId,
    accountLogin1: a1?.login ?? buyPos.accountId,
    accountLogin2: a2?.login ?? sellPos.accountId,
    traderId1: buyPos.traderId,
    traderId2: sellPos.traderId,
    traderName1: a1?.traderName ?? buyPos.traderId,
    traderName2: a2?.traderName ?? sellPos.traderId,
    phase1,
    phase2,
    buyVolume: buyPos.volume,
    sellVolume: sellPos.volume,
    buyPnlUsd: buyPos.pnl,
    sellPnlUsd: sellPos.pnl,
    winningLegPnlUsd,
    netSpreadPnlUsd,
    winningSide,
    openTimeDeltaSec: params.openTimeDeltaSec,
    closeTimeDeltaSec: params.closeTimeDeltaSec,
    volumeOffsetPct,
    typology,
    scope,
    sharedIpDetected: params.sharedIpDetected,
    clusterOverlapCount,
    abuseScore: score,
    confidenceTier: tier,
    status,
    expired: status === "expired",
    createdAt: params.createdAt,
    reasons: params.reasons,
    dispositionNote: disposition?.reason,
    dispositionActor: disposition?.actor,
    dispositionAt: disposition?.atIso,
    enforcement: disposition?.enforcement,
    escalatedCaseId: disposition?.escalatedCaseId,
  };
}

export function buildInverseTradingEventsReport(input: {
  tenantId: string;
  positions: Position[];
  accounts: TradingAccount[];
  clusters: Array<{
    id: string;
    traderIds: string[];
    status: "candidate" | "escalated" | "dismissed";
  }>;
  manualEvents?: ManualInverseEventInput[];
  dispositionsByEventId?: Record<string, InverseEventDisposition>;
  policy: InverseDetectionPolicy;
  referenceNowMs?: number;
}): InverseEventsReport {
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
  const events: InverseTradingEventRecord[] = [];
  const seenIds = new Set<string>();

  // 1. Add persisted manual events.
  for (const m of manualEvents) {
    if (seenIds.has(m.id)) continue;
    const buyPos = positionById.get(m.buyPositionId);
    const sellPos = positionById.get(m.sellPositionId);
    if (
      !buyPos ||
      !sellPos ||
      buyPos.accountId === sellPos.accountId ||
      buyPos.symbol !== sellPos.symbol
    ) {
      continue;
    }
    seenIds.add(m.id);
    events.push(
      buildRecord({
        id: m.id,
        tenantId,
        isManual: true,
        buyPos,
        sellPos,
        accountById,
        clusters,
        openTimeDeltaSec: m.openTimeDeltaSec,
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

  // 2. Pair BUY & SELL positions sharing EXACT SAME symbol AND DISTINCT accounts.
  const longsBySym = new Map<string, Position[]>();
  const shortsBySym = new Map<string, Position[]>();
  for (const p of positions) {
    const map = p.side === "buy" ? longsBySym : shortsBySym;
    const list = map.get(p.symbol);
    if (list) list.push(p);
    else map.set(p.symbol, [p]);
  }

  const usedBuy = new Set<string>();
  const usedSell = new Set<string>();
  const pairs: Array<[Position, Position]> = [];

  for (const [sym, longs] of longsBySym) {
    const shorts = shortsBySym.get(sym) ?? [];
    for (const bp of longs) {
      if (usedBuy.has(bp.id)) continue;
      for (const sp of shorts) {
        if (usedSell.has(sp.id)) continue;
        if (bp.accountId !== sp.accountId) {
          pairs.push([bp, sp]);
          usedBuy.add(bp.id);
          usedSell.add(sp.id);
          break;
        }
      }
    }
  }

  const openCycle = [2, 6, 11, 18, 27, 39, 52];
  const closeCycle = [4, 9, 16, 31, 48];

  pairs.slice(0, 16).forEach(([buyPos, sellPos], idx) => {
    const id = `ite-${tenantId}-${idx + 1}`;
    if (seenIds.has(id)) return;
    seenIds.add(id);

    const openTimeDeltaSec = openCycle[idx % openCycle.length];
    const closeTimeDeltaSec = closeCycle[idx % closeCycle.length];
    const sharedIpDetected = idx % 3 === 0;
    const createdAtMs =
      referenceNowMs -
      ((idx % 12) + 1) * 86_400_000 -
      (idx % 7) * 3_600_000;

    events.push(
      buildRecord({
        id,
        tenantId,
        isManual: false,
        buyPos,
        sellPos,
        accountById,
        clusters,
        openTimeDeltaSec,
        closeTimeDeltaSec,
        sharedIpDetected,
        reasons: `Opposite-side hedge on ${buyPos.symbol} (Buy ${buyPos.volume}L vs Sell ${sellPos.volume}L, ${computeVolumeOffsetPct(buyPos.volume, sellPos.volume)}% volume offset, ${formatDeltaSec(openTimeDeltaSec)} open Δ)${sharedIpDetected ? "; shared IP ASN detected" : ""}.`,
        createdAt: new Date(createdAtMs).toISOString(),
        defaultExpired: idx % 5 === 4,
        disposition: dispositionsByEventId[id],
        policy,
      }),
    );
  });

  events.sort((a, b) => b.abuseScore - a.abuseScore);

  const pending = events.filter((e) => e.status === "pending");
  const accountsFlagged = new Set(
    events
      .filter((e) => e.status === "pending" || e.status === "confirmed_hedge")
      .flatMap((e) => [e.accountId1, e.accountId2]),
  ).size;

  return {
    events,
    totalEvents: events.length,
    pendingCount: pending.length,
    confirmedHedgeCount: events.filter((e) => e.status === "confirmed_hedge")
      .length,
    expiredCount: events.filter((e) => e.status === "expired").length,
    fundedArbitrageCount: events.filter(
      (e) => e.typology !== "eval_pass_guarantee",
    ).length,
    criticalCount: events.filter((e) => e.confidenceTier === "critical").length,
    accountsFlagged,
    totalWinningLegAtRiskUsd: round2(
      pending.reduce((s, e) => s + e.winningLegPnlUsd, 0),
    ),
  };
}

export interface InverseFilterOptions {
  search: string;
  symbol: string;
  dateRange: InverseDateRange;
  typology: "all" | HedgeTypology;
  scope: "all" | HedgeScope;
  status: "all" | InverseEventStatus;
  sortKey: InverseSortKey;
  referenceNowMs?: number;
}

export function filterAndSortInverseEvents(
  events: InverseTradingEventRecord[],
  options: InverseFilterOptions,
): InverseTradingEventRecord[] {
  const q = options.search.trim().toLowerCase();
  const nowMs = options.referenceNowMs ?? Date.now();
  const cutoff =
    options.dateRange === "all" ? 0 : nowMs - DATE_RANGE_MS[options.dateRange];

  const filtered = events.filter((e) => {
    if (cutoff > 0 && Date.parse(e.createdAt) < cutoff) return false;
    if (options.symbol !== "all" && e.symbol !== options.symbol) return false;
    if (options.typology !== "all" && e.typology !== options.typology) {
      return false;
    }
    if (options.scope !== "all" && e.scope !== options.scope) return false;
    if (options.status !== "all" && e.status !== options.status) return false;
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
        return a.openTimeDeltaSec - b.openTimeDeltaSec;
      case "winning_leg":
        return b.winningLegPnlUsd - a.winningLegPnlUsd;
      case "offset_pct":
        return b.volumeOffsetPct - a.volumeOffsetPct;
      case "recent":
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      case "abuse_score":
      default:
        return b.abuseScore - a.abuseScore;
    }
  });
  return sorted;
}

export function validateManualInverseEvent(input: {
  buyPositionId: string;
  sellPositionId: string;
  buyAccountId?: string;
  sellAccountId?: string;
  buySymbol?: string;
  sellSymbol?: string;
  reasons: string;
}): string | null {
  if (!input.buyPositionId || !input.sellPositionId) {
    return "Select both a Buy position and a Sell position.";
  }
  if (input.buyPositionId === input.sellPositionId) {
    return "Buy and Sell positions must be distinct.";
  }
  if (
    input.buyAccountId &&
    input.sellAccountId &&
    input.buyAccountId === input.sellAccountId
  ) {
    return "Inverse hedge pairs must belong to two distinct accounts.";
  }
  if (
    input.buySymbol &&
    input.sellSymbol &&
    input.buySymbol !== input.sellSymbol
  ) {
    return "Buy and Sell positions must share the same symbol.";
  }
  if (input.reasons.trim().length < 8) {
    return "Provide a compliance rationale of at least 8 characters.";
  }
  return null;
}

export function validateInverseDispositionReason(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide an audit rationale of at least 8 characters.";
  }
  return null;
}

export function validateInversePolicy(
  policy: InverseDetectionPolicy,
): string | null {
  if (
    !Number.isFinite(policy.maxOpenDeltaSec) ||
    policy.maxOpenDeltaSec < 1 ||
    policy.maxOpenDeltaSec > 600
  ) {
    return "Max open delta must be between 1s and 600s.";
  }
  if (
    !Number.isFinite(policy.minVolumeOffsetPct) ||
    policy.minVolumeOffsetPct < 20 ||
    policy.minVolumeOffsetPct > 100
  ) {
    return "Min volume offset must be between 20% and 100%.";
  }
  if (
    !Number.isFinite(policy.minCriticalScore) ||
    policy.minCriticalScore < 50 ||
    policy.minCriticalScore > 98
  ) {
    return "Critical score threshold must be between 50 and 98.";
  }
  return null;
}

export function buildInverseEventsCsvRows(
  events: InverseTradingEventRecord[],
): Record<string, string | number>[] {
  return events.map((e) => ({
    id: e.id,
    symbol: e.symbol,
    typology: e.typology,
    scope: e.scope,
    buyLogin: e.accountLogin1,
    buyTrader: e.traderName1,
    buyVolume: e.buyVolume,
    buyPnlUsd: e.buyPnlUsd,
    sellLogin: e.accountLogin2,
    sellTrader: e.traderName2,
    sellVolume: e.sellVolume,
    sellPnlUsd: e.sellPnlUsd,
    volumeOffsetPct: e.volumeOffsetPct,
    openTimeDeltaSec: e.openTimeDeltaSec,
    closeTimeDeltaSec: e.closeTimeDeltaSec,
    winningLegPnlUsd: e.winningLegPnlUsd,
    netSpreadPnlUsd: e.netSpreadPnlUsd,
    sharedIpDetected: e.sharedIpDetected ? "yes" : "no",
    clusterOverlapCount: e.clusterOverlapCount,
    abuseScore: e.abuseScore,
    confidenceTier: e.confidenceTier,
    status: e.status,
    enforcement: e.enforcement ?? "",
    expired: e.expired ? "yes" : "no",
    dispositionActor: e.dispositionActor ?? "",
    dispositionNote: e.dispositionNote ?? "",
    escalatedCaseId: e.escalatedCaseId ?? "",
    createdAt: e.createdAt,
  }));
}
