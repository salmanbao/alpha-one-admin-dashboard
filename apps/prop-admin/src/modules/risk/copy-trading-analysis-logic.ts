/**
 * Pure SSR-safe domain logic for Copy Trading Analysis (`?view=copy-trading-analysis`).
 *
 * Fixes:
 * - Separates same-direction Copy Matches from opposite-direction Inverse/Hedge Matches.
 * - Computes REAL open-time deltas from matched position timestamps (no random hash deltas).
 * - Determines Master → Slave lead/lag attribution, lot-to-balance parity %, and entry-price proximity.
 * - Overlays live breaches, AML payout holds, and collusion cluster hits.
 * - Fixes all date ranges (`all`, `24h`, `7d`, `30d`, `90d`).
 */

import type {
  Breach,
  Position,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";
import { computeLotRatioParityPct } from "./copy-trading-events-logic";

export type AnalysisRange = "all" | "24h" | "7d" | "30d" | "90d";

export type ForensicVerdict =
  | "likely_copy"
  | "likely_inverse"
  | "borderline"
  | "independent";

export type CopyScope = "third_party" | "same_trader";

export interface AnalysisPolicy {
  maxMatchWindowSec: number;
  likelyCorrelationPct: number;
  tightSyncSec: number;
}

export const DEFAULT_ANALYSIS_POLICY: AnalysisPolicy = {
  maxMatchWindowSec: 300,
  likelyCorrelationPct: 65,
  tightSyncSec: 15,
};

export interface AccountForensicSummary {
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  phase: TradingAccount["phase"];
  platform: string;
  balance: number;
  equity: number;
  openPositionsCount: number;
  totalPnlUsd: number;
  openBreachesCount: number;
  amlHoldActive: boolean;
  isSyntheticFallback: boolean;
  positions: Position[];
}

export interface MatchedLegPair {
  id: string;
  position1: Position;
  position2: Position;
  symbol: string;
  relation: "same_direction" | "opposite_direction";
  openDeltaSec: number;
  leader: "account1" | "account2" | "simultaneous";
  lotParityPct: number;
  entryPriceDiffPct: number;
  combinedPnlUsd: number;
}

export interface PairForensicReport {
  account1: AccountForensicSummary;
  account2: AccountForensicSummary;
  scope: CopyScope;
  matchedPairs: MatchedLegPair[];
  sameDirectionCount: number;
  oppositeDirectionCount: number;
  totalCompared: number;
  copyCorrelationPct: number;
  inverseCorrelationPct: number;
  avgOpenDeltaSec: number;
  lotParityAvgPct: number;
  leaderAttribution: "account1_master" | "account2_master" | "balanced" | "none";
  account1LeadPct: number;
  clusterOverlapCount: number;
  verdict: ForensicVerdict;
  verdictSummary: string;
  recommendedAction: string;
}

export interface SavedAnalysisRecord {
  id: string;
  login1: string;
  login2: string;
  traderName1: string;
  traderName2: string;
  scope: CopyScope;
  verdict: ForensicVerdict;
  copyCorrelationPct: number;
  inverseCorrelationPct: number;
  avgOpenDeltaSec: number;
  analystNote: string;
  actor: string;
  savedAtIso: string;
  escalatedCaseId?: string;
}

const RANGE_MS: Record<Exclude<AnalysisRange, "all">, number> = {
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

function hashStr(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function isWithinAnalysisRange(
  isoDate: string,
  range: AnalysisRange,
  referenceNowMs: number,
): boolean {
  if (range === "all") return true;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return false;
  return parsed >= referenceNowMs - RANGE_MS[range];
}

export function buildAccountForensicSummary(input: {
  login: string;
  accounts: TradingAccount[];
  positions: Position[];
  traders: Trader[];
  breaches: Breach[];
  amlAlerts: Array<{ traderId: string; status: string; payoutHold: boolean }>;
  range: AnalysisRange;
  referenceNowMs?: number;
}): AccountForensicSummary {
  const {
    login,
    accounts,
    positions,
    traders,
    breaches,
    amlAlerts,
    range,
    referenceNowMs = Date.now(),
  } = input;

  const norm = login.trim();
  const acct = accounts.find((a) => a.login === norm || a.id === norm);
  const traderId = acct?.traderId ?? `trader-ext-${hashStr(norm) % 1000}`;
  const trader = traders.find((t) => t.id === traderId);

  let acctPositions = acct
    ? positions.filter(
        (p) =>
          p.accountId === acct.id &&
          isWithinAnalysisRange(p.openedAt, range, referenceNowMs),
      )
    : [];

  let isSyntheticFallback = false;
  if (acctPositions.length === 0) {
    isSyntheticFallback = true;
    const seed = hashStr(norm);
    const symbols = [
      "EURUSD",
      "XAUUSD",
      "GBPUSD",
      "BTCUSD",
      "NAS100",
      "SP500",
      "USDJPY",
    ];
    const count = 4 + (seed % 4);
    acctPositions = Array.from({ length: count }, (_, i) => {
      const sym = symbols[(seed + i) % symbols.length];
      const side: "buy" | "sell" = (seed + i) % 2 === 0 ? "buy" : "sell";
      const openMsAgo = ((seed + i * 17) % (18 * 60)) * 60 * 1000;
      const basePnl = (((seed + i * 13) % 1000) - 480) * 4.25;
      return {
        id: `syn-${norm}-${i + 1}`,
        tenantId: acct?.tenantId ?? "platform",
        accountId: acct?.id ?? norm,
        traderId,
        symbol: sym,
        side,
        volume: round2(0.1 + ((seed + i) % 5) * 0.2),
        entryPrice: round2(1 + ((seed + i) % 1000) / 1000),
        currentPrice: round2(1 + ((seed + i + 3) % 1000) / 1000),
        pnl: round2(basePnl),
        pnlPct: round2(basePnl / 1000),
        swap: 0,
        openedAt: new Date(referenceNowMs - openMsAgo).toISOString(),
      };
    });
  }

  const openBreachesCount = acct
    ? breaches.filter((b) => b.accountId === acct.id && b.status === "open")
        .length
    : 0;

  const amlHoldActive = amlAlerts.some(
    (a) =>
      a.traderId === traderId &&
      a.payoutHold &&
      a.status !== "cleared" &&
      a.status !== "blocked",
  );

  return {
    accountId: acct?.id ?? norm,
    login: acct?.login ?? norm,
    traderId,
    traderName: trader?.name ?? acct?.traderName ?? `External #${norm}`,
    traderEmail: trader?.email ?? "—",
    phase: acct?.phase ?? "phase-1",
    platform: acct?.platform ?? "MT5",
    balance: acct?.balance ?? 100_000,
    equity: acct?.equity ?? 100_000,
    openPositionsCount: acctPositions.length,
    totalPnlUsd: round2(acctPositions.reduce((s, p) => s + p.pnl, 0)),
    openBreachesCount,
    amlHoldActive,
    isSyntheticFallback,
    positions: [...acctPositions].sort(
      (a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt),
    ),
  };
}

export function analyzeAccountPair(input: {
  summary1: AccountForensicSummary;
  summary2: AccountForensicSummary;
  clusters: Array<{
    id: string;
    traderIds: string[];
    status: "candidate" | "escalated" | "dismissed";
  }>;
  policy: AnalysisPolicy;
}): PairForensicReport {
  const { summary1, summary2, clusters, policy } = input;
  const scope: CopyScope =
    summary1.traderId === summary2.traderId ? "same_trader" : "third_party";

  const clusterOverlapCount = clusters.filter(
    (c) =>
      c.status !== "dismissed" &&
      c.traderIds.includes(summary1.traderId) &&
      c.traderIds.includes(summary2.traderId),
  ).length;

  // Greedily match positions sharing the same symbol by tightest timestamp delta.
  const used2 = new Set<string>();
  const matchedPairs: MatchedLegPair[] = [];

  for (const p1 of summary1.positions) {
    const t1 = Date.parse(p1.openedAt);
    let bestP2: Position | null = null;
    let bestDeltaSec = Infinity;

    for (const p2 of summary2.positions) {
      if (used2.has(p2.id) || p2.symbol !== p1.symbol) continue;
      const t2 = Date.parse(p2.openedAt);
      const deltaSec = Math.abs(t1 - t2) / 1_000;
      if (deltaSec < bestDeltaSec) {
        bestDeltaSec = deltaSec;
        bestP2 = p2;
      }
    }

    if (!bestP2) continue;
    used2.add(bestP2.id);

    const t2 = Date.parse(bestP2.openedAt);
    const diffMs = t1 - t2;
    const leader: MatchedLegPair["leader"] =
      Math.abs(diffMs) <= 1_000
        ? "simultaneous"
        : diffMs < 0
          ? "account1"
          : "account2";

    const relation: MatchedLegPair["relation"] =
      p1.side === bestP2.side ? "same_direction" : "opposite_direction";

    const lotParityPct = computeLotRatioParityPct(
      p1.volume,
      summary1.balance,
      bestP2.volume,
      summary2.balance,
    );

    const entryPriceDiffPct =
      p1.entryPrice > 0
        ? round2((Math.abs(p1.entryPrice - bestP2.entryPrice) / p1.entryPrice) * 100)
        : 0;

    matchedPairs.push({
      id: `${p1.id}__${bestP2.id}`,
      position1: p1,
      position2: bestP2,
      symbol: p1.symbol,
      relation,
      openDeltaSec: round1(bestDeltaSec),
      leader,
      lotParityPct,
      entryPriceDiffPct,
      combinedPnlUsd: round2(p1.pnl + bestP2.pnl),
    });
  }

  matchedPairs.sort((a, b) => a.openDeltaSec - b.openDeltaSec);

  const sameDirectionCount = matchedPairs.filter(
    (m) => m.relation === "same_direction",
  ).length;
  const oppositeDirectionCount = matchedPairs.filter(
    (m) => m.relation === "opposite_direction",
  ).length;
  const totalCompared = Math.max(
    summary1.positions.length,
    summary2.positions.length,
  );

  const copyCorrelationPct =
    totalCompared > 0 ? round1((sameDirectionCount / totalCompared) * 100) : 0;
  const inverseCorrelationPct =
    totalCompared > 0
      ? round1((oppositeDirectionCount / totalCompared) * 100)
      : 0;

  const avgOpenDeltaSec =
    matchedPairs.length > 0
      ? round1(
          matchedPairs.reduce((s, m) => s + m.openDeltaSec, 0) /
            matchedPairs.length,
        )
      : 0;

  const lotParityAvgPct =
    matchedPairs.length > 0
      ? round1(
          matchedPairs.reduce((s, m) => s + m.lotParityPct, 0) /
            matchedPairs.length,
        )
      : 0;

  const lead1Count = matchedPairs.filter((m) => m.leader === "account1").length;
  const lead2Count = matchedPairs.filter((m) => m.leader === "account2").length;
  const directionalTotal = lead1Count + lead2Count;
  const account1LeadPct =
    directionalTotal > 0 ? round1((lead1Count / directionalTotal) * 100) : 50;

  let leaderAttribution: PairForensicReport["leaderAttribution"] = "none";
  if (matchedPairs.length > 0) {
    if (lead1Count > lead2Count) leaderAttribution = "account1_master";
    else if (lead2Count > lead1Count) leaderAttribution = "account2_master";
    else leaderAttribution = "balanced";
  }

  let verdict: ForensicVerdict = "independent";
  let verdictSummary =
    "Minimal symbol and timing overlap. Execution patterns appear independent.";
  let recommendedAction = "No enforcement action required.";

  if (oppositeDirectionCount > sameDirectionCount && inverseCorrelationPct >= 50) {
    verdict = "likely_inverse";
    verdictSummary = `${oppositeDirectionCount} opposite-side hedge leg(s) matched (${inverseCorrelationPct}% inverse correlation, avg ${avgOpenDeltaSec}s Δ).`;
    recommendedAction =
      "Route to Inverse Trading Events desk and review for pass-guarantee hedging.";
  } else if (
    copyCorrelationPct >= policy.likelyCorrelationPct &&
    (avgOpenDeltaSec <= policy.maxMatchWindowSec || clusterOverlapCount > 0)
  ) {
    verdict = "likely_copy";
    verdictSummary = `${sameDirectionCount} same-side copy leg(s) matched (${copyCorrelationPct}% copy correlation, avg ${avgOpenDeltaSec}s Δ, ${lotParityAvgPct}% lot parity).`;
    recommendedAction =
      scope === "same_trader"
        ? "Verify whether self-mirroring is allowed under program terms; whitelist if permitted."
        : "Log Copy Event, escalate Risk Case, and hold pending payouts pending interview.";
  } else if (
    copyCorrelationPct >= 35 ||
    inverseCorrelationPct >= 35 ||
    clusterOverlapCount > 0
  ) {
    verdict = "borderline";
    verdictSummary = `Partial synchronization detected (${sameDirectionCount} copy, ${oppositeDirectionCount} inverse, ${clusterOverlapCount} cluster overlap).`;
    recommendedAction =
      "Save investigation snapshot and monitor next payout cycle before enforcement.";
  }

  return {
    account1: summary1,
    account2: summary2,
    scope,
    matchedPairs,
    sameDirectionCount,
    oppositeDirectionCount,
    totalCompared,
    copyCorrelationPct,
    inverseCorrelationPct,
    avgOpenDeltaSec,
    lotParityAvgPct,
    leaderAttribution,
    account1LeadPct,
    clusterOverlapCount,
    verdict,
    verdictSummary,
    recommendedAction,
  };
}

export function validateAnalysisNote(note: string): string | null {
  if (note.trim().length < 8) {
    return "Provide an analyst conclusion of at least 8 characters.";
  }
  return null;
}

export function validateAnalysisPolicy(policy: AnalysisPolicy): string | null {
  if (
    !Number.isFinite(policy.maxMatchWindowSec) ||
    policy.maxMatchWindowSec < 5 ||
    policy.maxMatchWindowSec > 3_600
  ) {
    return "Match window must be between 5s and 3,600s.";
  }
  if (
    !Number.isFinite(policy.likelyCorrelationPct) ||
    policy.likelyCorrelationPct < 25 ||
    policy.likelyCorrelationPct > 98
  ) {
    return "Likely correlation threshold must be between 25% and 98%.";
  }
  if (
    !Number.isFinite(policy.tightSyncSec) ||
    policy.tightSyncSec < 1 ||
    policy.tightSyncSec > 120
  ) {
    return "Tight sync threshold must be between 1s and 120s.";
  }
  return null;
}

export function buildForensicProofCsvRows(
  report: PairForensicReport,
): Record<string, string | number>[] {
  return report.matchedPairs.map((m) => ({
    verdict: report.verdict,
    scope: report.scope,
    copyCorrelationPct: report.copyCorrelationPct,
    inverseCorrelationPct: report.inverseCorrelationPct,
    symbol: m.symbol,
    relation: m.relation,
    login1: report.account1.login,
    side1: m.position1.side,
    vol1: m.position1.volume,
    entry1: m.position1.entryPrice,
    openedAt1: m.position1.openedAt,
    login2: report.account2.login,
    side2: m.position2.side,
    vol2: m.position2.volume,
    entry2: m.position2.entryPrice,
    openedAt2: m.position2.openedAt,
    openDeltaSec: m.openDeltaSec,
    leader: m.leader,
    lotParityPct: m.lotParityPct,
    entryPriceDiffPct: m.entryPriceDiffPct,
    combinedPnlUsd: m.combinedPnlUsd,
  }));
}
