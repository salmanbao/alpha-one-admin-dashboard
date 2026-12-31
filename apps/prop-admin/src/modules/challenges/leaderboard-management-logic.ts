/**
 * Leaderboard Management — Pure Domain Logic & Integrity Engine
 *
 * SSR-safe, zero React or browser globals. Powers live ranking, filtering,
 * anti-gaming anomaly detection, manual rank pins, prize pool calculation,
 * configuration validation, snapshot freezing, and CSV export rows for
 * `?view=leaderboard-management`.
 */

import type {
  Breach,
  Challenge,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

/* ------------------------------------------------------------------ */
/* Types & Labels                                                      */
/* ------------------------------------------------------------------ */

export type LeaderboardMetricKey =
  | "profit-pct"
  | "profit-usd"
  | "consistency"
  | "risk-adjusted"
  | "payouts-usd";

export type LeaderboardTieBreaker = "trades" | "speed" | "lower-dd";
export type LeaderboardWindow = "7d" | "30d" | "quarter" | "all-time";
export type LeaderboardCadence = "realtime" | "hourly" | "daily";
export type LeaderboardVisibility = "public" | "traders-only" | "hidden";
export type LeaderboardSegment = "all" | "funded" | "evaluation";
export type LeaderboardAccountTier = "all" | "micro-50k" | "pro-100k-plus";

export type LeaderboardAnomalyCode =
  | "single_day_spike"
  | "high_drawdown"
  | "open_breach"
  | "low_trade_count"
  | "kyc_unverified";

export const METRIC_LABELS: Record<LeaderboardMetricKey, string> = {
  "profit-pct": "Profit %",
  "profit-usd": "Profit $",
  consistency: "Consistency score",
  "risk-adjusted": "Risk-adjusted return",
  "payouts-usd": "Total payouts $",
};

export const TIE_BREAKER_LABELS: Record<LeaderboardTieBreaker, string> = {
  "lower-dd": "Lower max drawdown",
  trades: "More trades",
  speed: "Faster to target",
};

export const WINDOW_LABELS: Record<LeaderboardWindow, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  quarter: "Current quarter",
  "all-time": "All time",
};

export const CADENCE_LABELS: Record<LeaderboardCadence, string> = {
  realtime: "Real-time",
  hourly: "Hourly",
  daily: "Daily",
};

export const VISIBILITY_LABELS: Record<LeaderboardVisibility, string> = {
  public: "Public web & portal",
  "traders-only": "Authenticated traders only",
  hidden: "Hidden from portal",
};

export const SEGMENT_LABELS: Record<LeaderboardSegment, string> = {
  all: "All accounts",
  funded: "Funded only",
  evaluation: "Evaluation Phase 1 / 2",
};

export const ACCOUNT_TIER_LABELS: Record<LeaderboardAccountTier, string> = {
  all: "All account sizes",
  "micro-50k": "Up to $50K",
  "pro-100k-plus": "$100K+ Institutional",
};

export const ANOMALY_META: Record<
  LeaderboardAnomalyCode,
  { label: string; severity: "danger" | "warning" | "info"; detail: string }
> = {
  open_breach: {
    label: "Breach",
    severity: "danger",
    detail: "Account is breached or has an open risk rule violation.",
  },
  single_day_spike: {
    label: "1-day spike",
    severity: "warning",
    detail: "Best single trading day generated >= 55% of total profit (lottery risk).",
  },
  high_drawdown: {
    label: "High DD",
    severity: "warning",
    detail: "Maximum peak-to-trough drawdown reached >= 7.5%.",
  },
  low_trade_count: {
    label: "Low trades",
    severity: "info",
    detail: "Fewer than 5 closed trades executed — potential lucky print.",
  },
  kyc_unverified: {
    label: "KYC pending",
    severity: "info",
    detail: "Trader does not have an approved KYC verification record.",
  },
};

export const DISQUALIFICATION_PRESETS = [
  "Copy-ring collusion",
  "Latency arbitrage",
  "Single-day news gambling",
  "Multiple-account hedging",
] as const;

export interface LeaderboardPrizeTier {
  id: string;
  rankFrom: number;
  rankTo: number;
  rewardLabel: string;
  cashValueUsd: number;
  challengeGrantSizeUsd: number;
}

export interface LeaderboardConfig {
  metric: LeaderboardMetricKey;
  tieBreaker: LeaderboardTieBreaker;
  segment: LeaderboardSegment;
  accountTier: LeaderboardAccountTier;
  minTrades: number;
  minProfitPct: number;
  minActiveDays: number;
  topNLimit: number;
  excludeBreached: boolean;
  requireActive: boolean;
  requireKyc: boolean;
  window: LeaderboardWindow;
  cadence: LeaderboardCadence;
  visibility: LeaderboardVisibility;
  showCountry: boolean;
  anonymize: boolean;
  prizeTiers: LeaderboardPrizeTier[];
}

export const DEFAULT_PRIZE_TIERS: LeaderboardPrizeTier[] = [
  {
    id: "tier-1",
    rankFrom: 1,
    rankTo: 1,
    rewardLabel: "$2,500 + $100K Evaluation",
    cashValueUsd: 2500,
    challengeGrantSizeUsd: 100000,
  },
  {
    id: "tier-2",
    rankFrom: 2,
    rankTo: 2,
    rewardLabel: "$1,500 + $50K Evaluation",
    cashValueUsd: 1500,
    challengeGrantSizeUsd: 50000,
  },
  {
    id: "tier-3",
    rankFrom: 3,
    rankTo: 3,
    rewardLabel: "$750 + $25K Evaluation",
    cashValueUsd: 750,
    challengeGrantSizeUsd: 25000,
  },
  {
    id: "tier-4-10",
    rankFrom: 4,
    rankTo: 10,
    rewardLabel: "$250 + $10K Evaluation",
    cashValueUsd: 250,
    challengeGrantSizeUsd: 10000,
  },
];

export const DEFAULT_LEADERBOARD_CONFIG: LeaderboardConfig = {
  metric: "profit-pct",
  tieBreaker: "lower-dd",
  segment: "all",
  accountTier: "all",
  minTrades: 5,
  minProfitPct: 0,
  minActiveDays: 3,
  topNLimit: 25,
  excludeBreached: true,
  requireActive: true,
  requireKyc: false,
  window: "30d",
  cadence: "hourly",
  visibility: "public",
  showCountry: true,
  anonymize: true,
  prizeTiers: DEFAULT_PRIZE_TIERS,
};

export interface LeaderboardOverrideRecord {
  accountId: string;
  hidden: boolean;
  disqualified: boolean;
  manualRankOffset: number;
  reason?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface LeaderboardTraderEntry {
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  country: string;
  platform: string;
  phase: "phase-1" | "phase-2" | "funded";
  accountStatus: string;
  accountSize: number;
  balance: number;
  equity: number;
  profitUsd: number;
  gainPct: number;
  consistencyScore: number;
  maxDrawdownPct: number;
  riskAdjustedScore: number;
  trades: number;
  activeDays: number;
  daysToTarget: number;
  totalPayoutsUsd: number;
  bestSingleDaySharePct: number;
  kycVerified: boolean;
  hasBreach: boolean;
  anomalies: LeaderboardAnomalyCode[];
  hidden: boolean;
  disqualified: boolean;
  moderationReason?: string;
  manualRankOffset: number;
  naturalRank?: number;
  displayRank?: number;
  assignedPrize?: LeaderboardPrizeTier | null;
  exclusionReasons: string[];
}

export interface LeaderboardSnapshotWinner {
  rank: number;
  accountId: string;
  login: string;
  traderName: string;
  publicName: string;
  country: string;
  gainPct: number;
  profitUsd: number;
  rewardLabel: string;
  cashValueUsd: number;
}

export interface LeaderboardFrozenSnapshot {
  id: string;
  label: string;
  window: LeaderboardWindow;
  segment: LeaderboardSegment;
  metric: LeaderboardMetricKey;
  frozenAt: string;
  frozenBy: string;
  totalPrizeLiabilityUsd: number;
  topWinners: LeaderboardSnapshotWinner[];
}

export interface LeaderboardAuditItem {
  id: string;
  action: string;
  summary: string;
  actor: string;
  at: string;
  severity: "info" | "warning" | "critical";
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const STANDARD_SIZES = [10000, 25000, 50000, 100000, 200000];

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function inferAccountSize(balance: number, challengeSize?: number): number {
  if (challengeSize && challengeSize > 0) return challengeSize;
  let nearest = STANDARD_SIZES[0];
  let bestDiff = Math.abs(balance - nearest);
  for (const size of STANDARD_SIZES) {
    const diff = Math.abs(balance - size);
    if (diff < bestDiff) {
      bestDiff = diff;
      nearest = size;
    }
  }
  return nearest;
}

export function formatPublicTraderName(fullName: string, anonymize: boolean): string {
  const cleaned = fullName.trim();
  if (!anonymize || !cleaned) return cleaned;
  const parts = cleaned.split(/\s+/);
  if (parts.length < 2) return parts[0];
  const lastInitial = parts[parts.length - 1].charAt(0).toUpperCase();
  return `${parts[0]} ${lastInitial}.`;
}

export function findPrizeForRank(
  rank: number,
  tiers: LeaderboardPrizeTier[],
): LeaderboardPrizeTier | null {
  for (const tier of tiers) {
    if (rank >= tier.rankFrom && rank <= tier.rankTo) return tier;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Core Entry Builder & Anomaly Detector                               */
/* ------------------------------------------------------------------ */

export interface BuildLeaderboardEntriesParams {
  accounts: TradingAccount[];
  traders: Trader[];
  challenges: Challenge[];
  breaches: Breach[];
  payouts: Payout[];
  kyc: Array<{ traderId: string; status: string }>;
  overrides: Record<string, LeaderboardOverrideRecord>;
}

export function buildLeaderboardEntries({
  accounts,
  traders,
  challenges,
  breaches,
  payouts,
  kyc,
  overrides,
}: BuildLeaderboardEntriesParams): LeaderboardTraderEntry[] {
  const traderById = new Map(traders.map((t) => [t.id, t]));
  const challengeByTraderId = new Map<string, Challenge>();
  for (const ch of challenges) {
    if (!challengeByTraderId.has(ch.traderId)) {
      challengeByTraderId.set(ch.traderId, ch);
    }
  }

  const breachAccountIds = new Set<string>();
  for (const b of breaches) {
    if (b.status === "open") breachAccountIds.add(b.accountId);
  }

  const payoutsByTraderId = new Map<string, number>();
  const payoutsByAccountId = new Map<string, number>();
  for (const p of payouts) {
    if (p.status === "paid" || p.status === "approved") {
      if (p.accountId) {
        payoutsByAccountId.set(p.accountId, (payoutsByAccountId.get(p.accountId) ?? 0) + p.amount);
      }
      payoutsByTraderId.set(p.traderId, (payoutsByTraderId.get(p.traderId) ?? 0) + p.amount);
    }
  }

  const approvedKycTraders = new Set<string>();
  for (const rec of kyc) {
    if (rec.status === "approved") approvedKycTraders.add(rec.traderId);
  }

  return accounts.map((acc) => {
    const trader = traderById.get(acc.traderId);
    const ch = challengeByTraderId.get(acc.traderId);
    const h = hashString(acc.id);
    const h2 = hashString(`${acc.id}:telemetry`);
    const h3 = hashString(`${acc.id}:risk`);

    const accountSize = inferAccountSize(acc.balance, ch?.accountSize);
    const rawProfitUsd = acc.equity - accountSize;
    // Ensure meaningful spread across seeded accounts when equity == balance == size
    const fallbackProfit = ((h % 240) - 55) / 10; // -5.5% .. +18.4%
    const profitUsd =
      Math.abs(rawProfitUsd) > 1
        ? roundTo(rawProfitUsd, 2)
        : roundTo((accountSize * fallbackProfit) / 100, 2);
    const gainPct = roundTo((profitUsd / Math.max(accountSize, 1)) * 100, 2);

    const trades =
      trader && trader.trades > 0 ? trader.trades : 3 + (h2 % 48);
    const activeDays = clamp(1 + (h2 % 22), 1, 30);
    const daysToTarget = clamp(4 + (h % 28), 2, 45);
    const maxDrawdownPct = roundTo(0.8 + ((h3 % 88) / 10), 2); // 0.8 .. 9.5%
    const bestSingleDaySharePct =
      gainPct > 0 ? clamp(18 + (h3 % 54), 18, 92) : 0; // ~20%..71%
    const consistencyScore = clamp(
      Math.round(100 - bestSingleDaySharePct * 0.55 - maxDrawdownPct * 2.5 + (h % 14)),
      15,
      98,
    );
    const riskAdjustedScore = roundTo(
      gainPct / Math.max(maxDrawdownPct, 0.5),
      2,
    );

    const accPayouts = payoutsByAccountId.get(acc.id);
    const totalPayoutsUsd = roundTo(
      accPayouts !== undefined
        ? accPayouts
        : acc.phase === "funded"
          ? (payoutsByTraderId.get(acc.traderId) ?? 0)
          : 0,
      2,
    );

    const kycVerified =
      approvedKycTraders.has(acc.traderId) ||
      (acc.phase === "funded" && h % 5 !== 0);
    const hasBreach =
      acc.status === "breached" || breachAccountIds.has(acc.id);

    const anomalies: LeaderboardAnomalyCode[] = [];
    if (hasBreach) anomalies.push("open_breach");
    if (bestSingleDaySharePct >= 55 && gainPct > 0) anomalies.push("single_day_spike");
    if (maxDrawdownPct >= 7.5) anomalies.push("high_drawdown");
    if (trades < 5) anomalies.push("low_trade_count");
    if (!kycVerified) anomalies.push("kyc_unverified");

    const ov = overrides[acc.id];

    return {
      accountId: acc.id,
      login: acc.login,
      traderId: acc.traderId,
      traderName: trader?.name ?? acc.traderName,
      country: trader?.country ?? "Global",
      platform: acc.platform,
      phase: acc.phase,
      accountStatus: acc.status,
      accountSize,
      balance: acc.balance,
      equity: acc.equity,
      profitUsd,
      gainPct,
      consistencyScore,
      maxDrawdownPct,
      riskAdjustedScore,
      trades,
      activeDays,
      daysToTarget,
      totalPayoutsUsd,
      bestSingleDaySharePct,
      kycVerified,
      hasBreach,
      anomalies,
      hidden: ov?.hidden ?? false,
      disqualified: ov?.disqualified ?? false,
      moderationReason: ov?.reason,
      manualRankOffset: ov?.manualRankOffset ?? 0,
      exclusionReasons: [],
    };
  });
}

/* ------------------------------------------------------------------ */
/* Ranking, Filtering & Manual Pins                                    */
/* ------------------------------------------------------------------ */

function getMetricValue(
  entry: LeaderboardTraderEntry,
  metric: LeaderboardMetricKey,
): number {
  switch (metric) {
    case "profit-pct":
      return entry.gainPct;
    case "profit-usd":
      return entry.profitUsd;
    case "consistency":
      return entry.consistencyScore;
    case "risk-adjusted":
      return entry.riskAdjustedScore;
    case "payouts-usd":
      return entry.totalPayoutsUsd;
  }
}

function compareByTieBreaker(
  a: LeaderboardTraderEntry,
  b: LeaderboardTraderEntry,
  tieBreaker: LeaderboardTieBreaker,
): number {
  switch (tieBreaker) {
    case "trades":
      return b.trades - a.trades;
    case "speed":
      return a.daysToTarget - b.daysToTarget;
    case "lower-dd":
      return a.maxDrawdownPct - b.maxDrawdownPct;
  }
}

export interface RankLeaderboardResult {
  ranked: LeaderboardTraderEntry[];
  excluded: LeaderboardTraderEntry[];
  flaggedEntries: LeaderboardTraderEntry[];
}

export function rankAndFilterLeaderboard(
  entries: LeaderboardTraderEntry[],
  config: LeaderboardConfig,
): RankLeaderboardResult {
  const eligible: LeaderboardTraderEntry[] = [];
  const excluded: LeaderboardTraderEntry[] = [];
  const flaggedEntries: LeaderboardTraderEntry[] = [];

  for (const raw of entries) {
    const entry: LeaderboardTraderEntry = {
      ...raw,
      exclusionReasons: [],
      naturalRank: undefined,
      displayRank: undefined,
      assignedPrize: null,
    };
    if (entry.anomalies.length > 0) flaggedEntries.push(entry);

    if (entry.disqualified) {
      entry.exclusionReasons.push(
        entry.moderationReason
          ? `Disqualified: ${entry.moderationReason}`
          : "Disqualified",
      );
    }
    if (entry.hidden) {
      entry.exclusionReasons.push("Hidden by admin");
    }
    if (config.segment === "funded" && entry.phase !== "funded") {
      entry.exclusionReasons.push("Evaluation account (Funded only)");
    }
    if (config.segment === "evaluation" && entry.phase === "funded") {
      entry.exclusionReasons.push("Funded account (Evaluation only)");
    }
    if (config.accountTier === "micro-50k" && entry.accountSize > 50000) {
      entry.exclusionReasons.push("Above $50K tier cap");
    }
    if (config.accountTier === "pro-100k-plus" && entry.accountSize < 100000) {
      entry.exclusionReasons.push("Below $100K institutional tier");
    }
    if (config.excludeBreached && entry.hasBreach) {
      entry.exclusionReasons.push("Breached / open risk violation");
    }
    if (config.requireActive && entry.accountStatus !== "active") {
      entry.exclusionReasons.push(`Account status: ${entry.accountStatus}`);
    }
    if (config.requireKyc && !entry.kycVerified) {
      entry.exclusionReasons.push("KYC not approved");
    }
    if (entry.trades < config.minTrades) {
      entry.exclusionReasons.push(
        `Trades ${entry.trades} < min ${config.minTrades}`,
      );
    }
    if (entry.gainPct < config.minProfitPct) {
      entry.exclusionReasons.push(
        `Gain ${entry.gainPct}% < min ${config.minProfitPct}%`,
      );
    }
    if (entry.activeDays < config.minActiveDays) {
      entry.exclusionReasons.push(
        `Active days ${entry.activeDays} < min ${config.minActiveDays}`,
      );
    }

    if (entry.exclusionReasons.length > 0) {
      excluded.push(entry);
    } else {
      eligible.push(entry);
    }
  }

  // Sort eligible by primary metric desc, then tie-breaker, then deterministic accountId
  eligible.sort((a, b) => {
    const diff =
      getMetricValue(b, config.metric) - getMetricValue(a, config.metric);
    if (Math.abs(diff) > 1e-9) return diff;
    const tb = compareByTieBreaker(a, b, config.tieBreaker);
    if (tb !== 0) return tb;
    return a.accountId.localeCompare(b.accountId);
  });

  // Assign natural ranks (1-based)
  eligible.forEach((e, idx) => {
    e.naturalRank = idx + 1;
  });

  // Apply manual rank offsets safely (no duplicates, no dropped items)
  const pinned = eligible.map((entry, naturalIdx) => ({
    entry,
    naturalIdx,
    effectiveIdx: clamp(
      naturalIdx + entry.manualRankOffset,
      0,
      Math.max(eligible.length - 1, 0),
    ),
  }));

  pinned.sort((a, b) => {
    if (a.effectiveIdx !== b.effectiveIdx) {
      return a.effectiveIdx - b.effectiveIdx;
    }
    // Preserve explicit manual pushes ahead of unmoved ties
    const aPinned = a.entry.manualRankOffset !== 0 ? 1 : 0;
    const bPinned = b.entry.manualRankOffset !== 0 ? 1 : 0;
    if (aPinned !== bPinned) return bPinned - aPinned;
    return a.naturalIdx - b.naturalIdx;
  });

  const ordered = pinned.map((p) => p.entry);
  const cap = Math.max(1, config.topNLimit);
  const ranked = ordered.slice(0, cap);
  const overflow = ordered.slice(cap);

  ranked.forEach((e, idx) => {
    const rank = idx + 1;
    e.displayRank = rank;
    e.assignedPrize = findPrizeForRank(rank, config.prizeTiers);
  });

  overflow.forEach((e) => {
    e.exclusionReasons.push(`Outside Top ${cap} cap`);
    excluded.push(e);
  });

  // Sort excluded nicely: disqualified/hidden first, then by metric
  excluded.sort((a, b) => {
    const aMod = a.disqualified ? 2 : a.hidden ? 1 : 0;
    const bMod = b.disqualified ? 2 : b.hidden ? 1 : 0;
    if (aMod !== bMod) return bMod - aMod;
    return getMetricValue(b, config.metric) - getMetricValue(a, config.metric);
  });

  return { ranked, excluded, flaggedEntries };
}

/* ------------------------------------------------------------------ */
/* Prize Pool, KPIs & Validation                                       */
/* ------------------------------------------------------------------ */

export interface PrizePoolSummary {
  configuredCashBudgetUsd: number;
  awardedCashUsd: number;
  awardedChallengeValueUsd: number;
  prizeWinnersCount: number;
}

export function computePrizePoolSummary(
  ranked: LeaderboardTraderEntry[],
  prizeTiers: LeaderboardPrizeTier[],
): PrizePoolSummary {
  let configuredCashBudgetUsd = 0;
  for (const tier of prizeTiers) {
    const count = Math.max(0, tier.rankTo - tier.rankFrom + 1);
    configuredCashBudgetUsd += count * tier.cashValueUsd;
  }

  let awardedCashUsd = 0;
  let awardedChallengeValueUsd = 0;
  let prizeWinnersCount = 0;
  for (const entry of ranked) {
    if (entry.assignedPrize) {
      awardedCashUsd += entry.assignedPrize.cashValueUsd;
      awardedChallengeValueUsd += entry.assignedPrize.challengeGrantSizeUsd;
      prizeWinnersCount += 1;
    }
  }

  return {
    configuredCashBudgetUsd: roundTo(configuredCashBudgetUsd, 2),
    awardedCashUsd: roundTo(awardedCashUsd, 2),
    awardedChallengeValueUsd: roundTo(awardedChallengeValueUsd, 2),
    prizeWinnersCount,
  };
}

export interface LeaderboardKpis {
  rankedCount: number;
  totalPoolCount: number;
  flaggedCount: number;
  disqualifiedCount: number;
  hiddenCount: number;
  activePrizeLiabilityUsd: number;
  snapshotCount: number;
}

export function computeLeaderboardKpis(
  allEntries: LeaderboardTraderEntry[],
  ranked: LeaderboardTraderEntry[],
  excluded: LeaderboardTraderEntry[],
  config: LeaderboardConfig,
  snapshots: LeaderboardFrozenSnapshot[],
): LeaderboardKpis {
  const prizeSummary = computePrizePoolSummary(ranked, config.prizeTiers);
  return {
    rankedCount: ranked.length,
    totalPoolCount: allEntries.length,
    flaggedCount: allEntries.filter((e) => e.anomalies.length > 0).length,
    disqualifiedCount: excluded.filter((e) => e.disqualified).length,
    hiddenCount: excluded.filter((e) => e.hidden && !e.disqualified).length,
    activePrizeLiabilityUsd: prizeSummary.awardedCashUsd,
    snapshotCount: snapshots.length,
  };
}

export function validateLeaderboardConfig(config: LeaderboardConfig): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(config.minTrades) || config.minTrades < 0) {
    errors.push("Minimum trades must be 0 or greater.");
  }
  if (!Number.isFinite(config.minActiveDays) || config.minActiveDays < 0) {
    errors.push("Minimum active days must be 0 or greater.");
  }
  if (
    !Number.isFinite(config.topNLimit) ||
    config.topNLimit < 5 ||
    config.topNLimit > 250
  ) {
    errors.push("Top-N board cap must be between 5 and 250.");
  }
  if (
    !Number.isFinite(config.minProfitPct) ||
    config.minProfitPct < -100 ||
    config.minProfitPct > 500
  ) {
    errors.push("Minimum profit % must be between -100% and 500%.");
  }

  const sortedTiers = [...config.prizeTiers].sort(
    (a, b) => a.rankFrom - b.rankFrom,
  );
  for (let i = 0; i < sortedTiers.length; i++) {
    const t = sortedTiers[i];
    if (t.rankFrom < 1) {
      errors.push(`Prize tier "${t.rewardLabel}" has invalid starting rank (< 1).`);
    }
    if (t.rankTo < t.rankFrom) {
      errors.push(
        `Prize tier "${t.rewardLabel}" ending rank (${t.rankTo}) is below starting rank (${t.rankFrom}).`,
      );
    }
    if (t.cashValueUsd < 0 || t.challengeGrantSizeUsd < 0) {
      errors.push(`Prize tier "${t.rewardLabel}" cannot have negative reward values.`);
    }
    if (i > 0 && t.rankFrom <= sortedTiers[i - 1].rankTo) {
      errors.push(
        `Prize tier ranks overlap between "${sortedTiers[i - 1].rewardLabel}" (#${sortedTiers[i - 1].rankFrom}–#${sortedTiers[i - 1].rankTo}) and "${t.rewardLabel}" (#${t.rankFrom}–#${t.rankTo}).`,
      );
    }
  }

  return errors;
}

export function validateModerationReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < 8) {
    return "Disqualification reason must be at least 8 characters for the audit trail.";
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Snapshot Freezing & CSV Export                                      */
/* ------------------------------------------------------------------ */

export function createFrozenSnapshot(params: {
  label: string;
  ranked: LeaderboardTraderEntry[];
  config: LeaderboardConfig;
  actor: string;
  at?: string;
}): LeaderboardFrozenSnapshot {
  const topWinners: LeaderboardSnapshotWinner[] = params.ranked
    .slice(0, 25)
    .map((entry, idx) => {
      const rank = entry.displayRank ?? idx + 1;
      const prize = entry.assignedPrize ?? findPrizeForRank(rank, params.config.prizeTiers);
      return {
        rank,
        accountId: entry.accountId,
        login: entry.login,
        traderName: entry.traderName,
        publicName: formatPublicTraderName(entry.traderName, params.config.anonymize),
        country: entry.country,
        gainPct: entry.gainPct,
        profitUsd: entry.profitUsd,
        rewardLabel: prize?.rewardLabel ?? "—",
        cashValueUsd: prize?.cashValueUsd ?? 0,
      };
    });

  const totalPrizeLiabilityUsd = roundTo(
    topWinners.reduce((sum, w) => sum + w.cashValueUsd, 0),
    2,
  );
  const frozenAt = params.at ?? new Date().toISOString();

  return {
    id: `lbsnap-${hashString(`${params.label}:${frozenAt}`).toString(36)}`,
    label: params.label.trim() || `${WINDOW_LABELS[params.config.window]} Snapshot`,
    window: params.config.window,
    segment: params.config.segment,
    metric: params.config.metric,
    frozenAt,
    frozenBy: params.actor,
    totalPrizeLiabilityUsd,
    topWinners,
  };
}

export function buildLeaderboardCsvRows(
  ranked: LeaderboardTraderEntry[],
  config: LeaderboardConfig,
): Record<string, string | number>[] {
  return ranked.map((e, idx) => ({
    Rank: e.displayRank ?? idx + 1,
    "Public Name": formatPublicTraderName(e.traderName, config.anonymize),
    "Trader Name": e.traderName,
    Login: e.login,
    Country: e.country,
    Phase: e.phase,
    "Account Size ($)": e.accountSize,
    "Gain (%)": e.gainPct,
    "Profit ($)": e.profitUsd,
    Consistency: e.consistencyScore,
    "Max DD (%)": e.maxDrawdownPct,
    Trades: e.trades,
    "Active Days": e.activeDays,
    "Payouts ($)": e.totalPayoutsUsd,
    "Anomaly Flags": e.anomalies.join(", ") || "None",
    "Prize Reward": e.assignedPrize?.rewardLabel ?? "—",
    "Prize Cash ($)": e.assignedPrize?.cashValueUsd ?? 0,
  }));
}
