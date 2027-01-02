/**
 * Risk — Highest Earners, Whale Concentration & A-Book Graduation pure logic.
 *
 * SSR-safe, zero browser APIs, imports only types from `@/lib/platform/mock-data`.
 * Replaces the legacy entry-fee ranking formula with actual disbursed payout
 * economics, concentration risk, live compliance overlays, and A-Book routing.
 */

import type {
  Challenge,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export type EarnerDateRange = "all" | "30d" | "90d" | "1y";

export type EarnerSegmentFilter =
  | "all"
  | "a_book_candidate"
  | "high_extraction"
  | "flagged"
  | "actioned"
  | "negative_firm_net";

export type EarnerSortKey =
  | "disbursed"
  | "extraction"
  | "net_loss"
  | "payout_count"
  | "funded_capital";

export type WhaleActionTag =
  | "graduate_a_book"
  | "cap_allocation"
  | "audit_review"
  | "vip_cleared";

export type WhaleRecommendation =
  | "graduate_a_book"
  | "cap_allocation"
  | "audit_review"
  | "monitor";

export interface WhalePolicyConfig {
  /** Estimated fee rate as % of challenge/account size (e.g. 0.6 => $600 on $100k). */
  baseFeeRatePct: number;
  /** Flag earners whose disbursed / fee multiple >= this cap. */
  whaleExtractionMultipleCap: number;
  /** Minimum disbursed payouts (USD) for a clean trader to qualify for A-Book STP. */
  aBookGraduationMinPayoutUsd: number;
  /** Concentration warning when top-3 earners >= this % of firm disbursed payouts. */
  top3ConcentrationWarnPct: number;
}

export const DEFAULT_WHALE_POLICY: WhalePolicyConfig = {
  baseFeeRatePct: 0.6,
  whaleExtractionMultipleCap: 3.0,
  aBookGraduationMinPayoutUsd: 5000,
  top3ConcentrationWarnPct: 40,
};

export interface WhaleActionMeta {
  label: string;
  shortLabel: string;
  tone: "success" | "warning" | "danger" | "info";
  description: string;
}

export const WHALE_ACTION_META: Record<WhaleActionTag, WhaleActionMeta> = {
  graduate_a_book: {
    label: "Graduate to A-Book STP",
    shortLabel: "A-Book STP",
    tone: "success",
    description:
      "Route future order flow to external liquidity / STP to neutralize B-Book payout bleed.",
  },
  cap_allocation: {
    label: "Cap Allocation / Max Lot",
    shortLabel: "Cap Alloc",
    tone: "warning",
    description:
      "Limit additional funded scaling or maximum lot exposure until extraction normalizes.",
  },
  audit_review: {
    label: "Flag for Pre-Payout Audit",
    shortLabel: "Audit Review",
    tone: "danger",
    description:
      "Hold next withdrawal pending execution forensics, latency checks, and compliance sign-off.",
  },
  vip_cleared: {
    label: "VIP Verified / Cleared",
    shortLabel: "VIP Cleared",
    tone: "info",
    description:
      "Confirmed organic edge after desk review; keep standard funded payout processing.",
  },
};

export const WHALE_ACTION_ORDER: WhaleActionTag[] = [
  "graduate_a_book",
  "cap_allocation",
  "audit_review",
  "vip_cleared",
];

export interface WhaleActionRecord {
  tag: WhaleActionTag;
  reason: string;
  actor: string;
  atIso: string;
}

export interface EarnerRiskSignalInput {
  traders: Trader[];
  accounts: TradingAccount[];
  challenges: Challenge[];
  payouts: Payout[];
  breaches: Array<{
    traderId: string;
    severity: "warning" | "critical";
    status: "open" | "resolved";
  }>;
  amlAlerts: Array<{
    traderId: string;
    status: string;
    payoutHold: boolean;
    risk?: string;
    typology?: string;
  }>;
  clusters: Array<{
    id: string;
    traderIds: string[];
    status: "candidate" | "escalated" | "dismissed";
  }>;
  range: EarnerDateRange;
  policy: WhalePolicyConfig;
  actionsByTraderId?: Record<string, WhaleActionRecord>;
  escalatedCaseIdsByTraderId?: Record<string, string>;
  referenceNowMs?: number;
}

export interface EarnerAnalyticsRow {
  rank: number;
  trader: Trader;
  email: string;
  country: string;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  excludedPayoutsCount: number;
  payoutCount: number;
  avgPayoutUsd: number;
  avgProfitSplitPct: number;
  estimatedFeeRevenueUsd: number;
  extractionMultiple: number;
  netFirmPnlUsd: number;
  activeAccounts: number;
  fundedAccounts: number;
  fundedCapitalUsd: number;
  openBreachesCount: number;
  criticalBreachesCount: number;
  amlHoldActive: boolean;
  clusterHitCount: number;
  isFlagged: boolean;
  recommendedAction: WhaleRecommendation;
  appliedAction: WhaleActionRecord | null;
  escalatedCaseId: string | null;
  payoutSharePct: number;
  recentPayouts: Payout[];
}

export interface HighestEarnersReport {
  rows: EarnerAnalyticsRow[];
  totalEarners: number;
  totalDisbursedUsd: number;
  totalPendingUsd: number;
  totalFeeRevenueUsd: number;
  netFirmExposureUsd: number;
  firmExtractionMultiple: number;
  top3SharePct: number;
  top10SharePct: number;
  concentrationAlert: boolean;
  aBookCandidatesCount: number;
  highExtractionCount: number;
  flaggedWhalesCount: number;
  topCountry: string;
  topCountryDisbursedUsd: number;
}

const DISBURSED_STATUSES = new Set<Payout["status"]>([
  "paid",
  "approved",
  "processing",
]);
const EXCLUDED_STATUSES = new Set<Payout["status"]>(["rejected", "failed"]);

const RANGE_DAYS: Record<Exclude<EarnerDateRange, "all">, number> = {
  "30d": 30,
  "90d": 90,
  "1y": 365,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function isWithinEarnerDateRange(
  isoDate: string,
  range: EarnerDateRange,
  referenceNowMs: number,
): boolean {
  if (range === "all") return true;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return false;
  const maxAgeMs = RANGE_DAYS[range] * 86_400_000;
  return parsed >= referenceNowMs - maxAgeMs && parsed <= referenceNowMs + 86_400_000;
}

export function computeHighestEarnersReport(
  input: EarnerRiskSignalInput,
): HighestEarnersReport {
  const {
    traders,
    accounts,
    challenges,
    payouts,
    breaches,
    amlAlerts,
    clusters,
    range,
    policy,
    actionsByTraderId = {},
    escalatedCaseIdsByTraderId = {},
    referenceNowMs = Date.now(),
  } = input;

  const feeRate = Math.max(0, policy.baseFeeRatePct) / 100;

  // Group records by traderId for O(n) joins.
  const accountsByTrader = new Map<string, TradingAccount[]>();
  for (const acc of accounts) {
    const arr = accountsByTrader.get(acc.traderId);
    if (arr) arr.push(acc);
    else accountsByTrader.set(acc.traderId, [acc]);
  }

  const challengesByTrader = new Map<string, Challenge[]>();
  for (const ch of challenges) {
    const arr = challengesByTrader.get(ch.traderId);
    if (arr) arr.push(ch);
    else challengesByTrader.set(ch.traderId, [ch]);
  }

  const payoutsByTrader = new Map<string, Payout[]>();
  for (const p of payouts) {
    const arr = payoutsByTrader.get(p.traderId);
    if (arr) arr.push(p);
    else payoutsByTrader.set(p.traderId, [p]);
  }

  const openBreachesByTrader = new Map<
    string,
    { open: number; critical: number }
  >();
  for (const b of breaches) {
    if (b.status !== "open") continue;
    const prev = openBreachesByTrader.get(b.traderId) ?? { open: 0, critical: 0 };
    prev.open += 1;
    if (b.severity === "critical") prev.critical += 1;
    openBreachesByTrader.set(b.traderId, prev);
  }

  const amlHoldTraders = new Set<string>();
  for (const alert of amlAlerts) {
    if (
      alert.payoutHold &&
      alert.status !== "cleared" &&
      alert.status !== "blocked"
    ) {
      amlHoldTraders.add(alert.traderId);
    }
  }

  const clusterHitsByTrader = new Map<string, number>();
  for (const cluster of clusters) {
    if (cluster.status === "dismissed") continue;
    const uniqueTraders = new Set(cluster.traderIds);
    for (const tid of uniqueTraders) {
      clusterHitsByTrader.set(tid, (clusterHitsByTrader.get(tid) ?? 0) + 1);
    }
  }

  const rows: EarnerAnalyticsRow[] = [];

  for (const trader of traders) {
    const traderAccounts = accountsByTrader.get(trader.id) ?? [];
    const traderChallenges = challengesByTrader.get(trader.id) ?? [];
    const allTraderPayouts = payoutsByTrader.get(trader.id) ?? [];

    const payoutsInRange = allTraderPayouts
      .filter((p) =>
        isWithinEarnerDateRange(p.processedAt ?? p.createdAt, range, referenceNowMs),
      )
      .sort(
        (a, b) =>
          Date.parse(b.processedAt ?? b.createdAt) -
          Date.parse(a.processedAt ?? a.createdAt),
      );

    let disbursedPayoutsUsd = 0;
    let pendingPayoutsUsd = 0;
    let excludedPayoutsCount = 0;
    let payoutCount = 0;
    let splitSum = 0;
    let includedPayoutCount = 0;

    for (const p of payoutsInRange) {
      if (EXCLUDED_STATUSES.has(p.status)) {
        excludedPayoutsCount += 1;
        continue;
      }
      if (DISBURSED_STATUSES.has(p.status)) {
        disbursedPayoutsUsd += p.amount;
        payoutCount += 1;
        splitSum += p.profitSplit;
        includedPayoutCount += 1;
      } else if (p.status === "pending") {
        pendingPayoutsUsd += p.amount;
        splitSum += p.profitSplit;
        includedPayoutCount += 1;
      }
    }

    const fundedAccountList = traderAccounts.filter((a) => a.type === "funded");
    const hasFundedAccount = fundedAccountList.length > 0;

    // Skip traders with neither non-excluded payouts in range nor funded accounts.
    if (includedPayoutCount === 0 && !hasFundedAccount) {
      continue;
    }

    let estimatedFeeRevenueUsd = 0;
    if (traderChallenges.length > 0) {
      estimatedFeeRevenueUsd = traderChallenges.reduce(
        (sum, c) => sum + Math.max(0, c.accountSize) * feeRate,
        0,
      );
    } else if (traderAccounts.length > 0) {
      const fromAccounts = traderAccounts.reduce(
        (sum, a) => sum + Math.max(0, a.balance) * feeRate,
        0,
      );
      estimatedFeeRevenueUsd = Math.max(250, fromAccounts);
    }
    estimatedFeeRevenueUsd = round2(estimatedFeeRevenueUsd);
    disbursedPayoutsUsd = round2(disbursedPayoutsUsd);
    pendingPayoutsUsd = round2(pendingPayoutsUsd);

    const avgPayoutUsd =
      payoutCount > 0 ? round2(disbursedPayoutsUsd / payoutCount) : 0;
    const avgProfitSplitPct =
      includedPayoutCount > 0 ? round1(splitSum / includedPayoutCount) : 80;
    const extractionMultiple =
      estimatedFeeRevenueUsd > 0
        ? round2(disbursedPayoutsUsd / estimatedFeeRevenueUsd)
        : 0;
    const netFirmPnlUsd = round2(estimatedFeeRevenueUsd - disbursedPayoutsUsd);

    const activeAccounts = traderAccounts.filter((a) => a.status === "active").length;
    const fundedAccounts = fundedAccountList.length;
    const fundedCapitalUsd = round2(
      fundedAccountList.reduce((sum, a) => sum + Math.max(0, a.balance), 0),
    );

    const breachInfo = openBreachesByTrader.get(trader.id) ?? {
      open: 0,
      critical: 0,
    };
    const amlHoldActive = amlHoldTraders.has(trader.id);
    const clusterHitCount = clusterHitsByTrader.get(trader.id) ?? 0;
    const isFlagged =
      breachInfo.open > 0 || amlHoldActive || clusterHitCount > 0;

    let recommendedAction: WhaleRecommendation = "monitor";
    if (isFlagged) {
      recommendedAction = "audit_review";
    } else if (disbursedPayoutsUsd >= policy.aBookGraduationMinPayoutUsd) {
      recommendedAction = "graduate_a_book";
    } else if (extractionMultiple >= policy.whaleExtractionMultipleCap) {
      recommendedAction = "cap_allocation";
    }

    rows.push({
      rank: 0,
      trader,
      email: trader.email,
      country: trader.country,
      disbursedPayoutsUsd,
      pendingPayoutsUsd,
      excludedPayoutsCount,
      payoutCount,
      avgPayoutUsd,
      avgProfitSplitPct,
      estimatedFeeRevenueUsd,
      extractionMultiple,
      netFirmPnlUsd,
      activeAccounts,
      fundedAccounts,
      fundedCapitalUsd,
      openBreachesCount: breachInfo.open,
      criticalBreachesCount: breachInfo.critical,
      amlHoldActive,
      clusterHitCount,
      isFlagged,
      recommendedAction,
      appliedAction: actionsByTraderId[trader.id] ?? null,
      escalatedCaseId: escalatedCaseIdsByTraderId[trader.id] ?? null,
      payoutSharePct: 0,
      recentPayouts: payoutsInRange.slice(0, 12),
    });
  }

  // Primary ranking: actual cumulative disbursed payouts descending.
  rows.sort((a, b) => {
    if (b.disbursedPayoutsUsd !== a.disbursedPayoutsUsd) {
      return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
    }
    if (b.pendingPayoutsUsd !== a.pendingPayoutsUsd) {
      return b.pendingPayoutsUsd - a.pendingPayoutsUsd;
    }
    if (b.fundedCapitalUsd !== a.fundedCapitalUsd) {
      return b.fundedCapitalUsd - a.fundedCapitalUsd;
    }
    return a.trader.name.localeCompare(b.trader.name);
  });

  const totalDisbursedUsd = round2(
    rows.reduce((sum, r) => sum + r.disbursedPayoutsUsd, 0),
  );
  const totalPendingUsd = round2(
    rows.reduce((sum, r) => sum + r.pendingPayoutsUsd, 0),
  );
  const totalFeeRevenueUsd = round2(
    rows.reduce((sum, r) => sum + r.estimatedFeeRevenueUsd, 0),
  );
  const netFirmExposureUsd = round2(totalFeeRevenueUsd - totalDisbursedUsd);
  const firmExtractionMultiple =
    totalFeeRevenueUsd > 0 ? round2(totalDisbursedUsd / totalFeeRevenueUsd) : 0;

  rows.forEach((r, idx) => {
    r.rank = idx + 1;
    r.payoutSharePct =
      totalDisbursedUsd > 0
        ? round1((r.disbursedPayoutsUsd / totalDisbursedUsd) * 100)
        : 0;
  });

  const top3Sum = rows
    .slice(0, 3)
    .reduce((sum, r) => sum + r.disbursedPayoutsUsd, 0);
  const top10Sum = rows
    .slice(0, 10)
    .reduce((sum, r) => sum + r.disbursedPayoutsUsd, 0);
  const top3SharePct =
    totalDisbursedUsd > 0 ? round1((top3Sum / totalDisbursedUsd) * 100) : 0;
  const top10SharePct =
    totalDisbursedUsd > 0 ? round1((top10Sum / totalDisbursedUsd) * 100) : 0;

  const concentrationAlert =
    totalDisbursedUsd > 0 && top3SharePct >= policy.top3ConcentrationWarnPct;

  const aBookCandidatesCount = rows.filter(
    (r) => r.recommendedAction === "graduate_a_book",
  ).length;
  const highExtractionCount = rows.filter(
    (r) => r.extractionMultiple >= policy.whaleExtractionMultipleCap,
  ).length;
  const flaggedWhalesCount = rows.filter((r) => r.isFlagged).length;

  // Top country by disbursed payouts (fallback to earner count when disbursed is 0).
  const countryDisbursed = new Map<string, number>();
  const countryCount = new Map<string, number>();
  for (const r of rows) {
    countryDisbursed.set(
      r.country,
      (countryDisbursed.get(r.country) ?? 0) + r.disbursedPayoutsUsd,
    );
    countryCount.set(r.country, (countryCount.get(r.country) ?? 0) + 1);
  }

  let topCountry = "—";
  let topCountryDisbursedUsd = 0;
  if (totalDisbursedUsd > 0) {
    for (const [country, sum] of countryDisbursed) {
      if (sum > topCountryDisbursedUsd) {
        topCountryDisbursedUsd = round2(sum);
        topCountry = country;
      }
    }
  } else {
    let maxCount = 0;
    for (const [country, count] of countryCount) {
      if (count > maxCount) {
        maxCount = count;
        topCountry = country;
      }
    }
  }

  return {
    rows,
    totalEarners: rows.length,
    totalDisbursedUsd,
    totalPendingUsd,
    totalFeeRevenueUsd,
    netFirmExposureUsd,
    firmExtractionMultiple,
    top3SharePct,
    top10SharePct,
    concentrationAlert,
    aBookCandidatesCount,
    highExtractionCount,
    flaggedWhalesCount,
    topCountry,
    topCountryDisbursedUsd,
  };
}

export interface EarnerFilterOptions {
  search: string;
  country: string;
  segment: EarnerSegmentFilter;
  sortKey: EarnerSortKey;
  extractionCap: number;
}

export function filterAndSortEarnerRows(
  rows: EarnerAnalyticsRow[],
  options: EarnerFilterOptions,
): EarnerAnalyticsRow[] {
  const q = options.search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (options.country !== "all" && r.country !== options.country) return false;
    switch (options.segment) {
      case "a_book_candidate":
        if (r.recommendedAction !== "graduate_a_book") return false;
        break;
      case "high_extraction":
        if (r.extractionMultiple < options.extractionCap) return false;
        break;
      case "flagged":
        if (!r.isFlagged) return false;
        break;
      case "actioned":
        if (!r.appliedAction) return false;
        break;
      case "negative_firm_net":
        if (r.netFirmPnlUsd >= 0) return false;
        break;
      case "all":
      default:
        break;
    }
    if (q) {
      const hay = `${r.trader.name} ${r.email} ${r.country} ${r.trader.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (options.sortKey) {
      case "extraction":
        if (b.extractionMultiple !== a.extractionMultiple) {
          return b.extractionMultiple - a.extractionMultiple;
        }
        return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
      case "net_loss":
        // Most negative firm P&L (highest net loss to firm) first.
        if (a.netFirmPnlUsd !== b.netFirmPnlUsd) {
          return a.netFirmPnlUsd - b.netFirmPnlUsd;
        }
        return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
      case "payout_count":
        if (b.payoutCount !== a.payoutCount) {
          return b.payoutCount - a.payoutCount;
        }
        return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
      case "funded_capital":
        if (b.fundedCapitalUsd !== a.fundedCapitalUsd) {
          return b.fundedCapitalUsd - a.fundedCapitalUsd;
        }
        return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
      case "disbursed":
      default:
        return a.rank - b.rank;
    }
  });
  return sorted;
}

export function validateWhaleActionRationale(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < 8) {
    return "Provide a rationale of at least 8 characters for the risk audit log.";
  }
  return null;
}

export function validateWhalePolicy(policy: WhalePolicyConfig): string | null {
  if (
    !Number.isFinite(policy.baseFeeRatePct) ||
    policy.baseFeeRatePct < 0.1 ||
    policy.baseFeeRatePct > 5
  ) {
    return "Base fee rate must be between 0.1% and 5.0%.";
  }
  if (
    !Number.isFinite(policy.whaleExtractionMultipleCap) ||
    policy.whaleExtractionMultipleCap < 1 ||
    policy.whaleExtractionMultipleCap > 50
  ) {
    return "Extraction multiple cap must be between 1.0x and 50.0x.";
  }
  if (
    !Number.isFinite(policy.aBookGraduationMinPayoutUsd) ||
    policy.aBookGraduationMinPayoutUsd < 500
  ) {
    return "A-Book graduation minimum payout must be at least $500.";
  }
  if (
    !Number.isFinite(policy.top3ConcentrationWarnPct) ||
    policy.top3ConcentrationWarnPct < 10 ||
    policy.top3ConcentrationWarnPct > 95
  ) {
    return "Top-3 concentration warning must be between 10% and 95%.";
  }
  return null;
}

export function buildHighestEarnersCsvRows(
  rows: EarnerAnalyticsRow[],
): Record<string, string | number>[] {
  return rows.map((r) => ({
    rank: r.rank,
    traderId: r.trader.id,
    traderName: r.trader.name,
    email: r.email,
    country: r.country,
    disbursedPayoutsUsd: r.disbursedPayoutsUsd,
    pendingPayoutsUsd: r.pendingPayoutsUsd,
    payoutSharePct: r.payoutSharePct,
    estimatedFeeRevenueUsd: r.estimatedFeeRevenueUsd,
    extractionMultiple: r.extractionMultiple,
    netFirmPnlUsd: r.netFirmPnlUsd,
    payoutCount: r.payoutCount,
    avgPayoutUsd: r.avgPayoutUsd,
    excludedPayoutsCount: r.excludedPayoutsCount,
    fundedAccounts: r.fundedAccounts,
    fundedCapitalUsd: r.fundedCapitalUsd,
    activeAccounts: r.activeAccounts,
    openBreachesCount: r.openBreachesCount,
    amlHoldActive: r.amlHoldActive ? "yes" : "no",
    clusterHitCount: r.clusterHitCount,
    recommendedAction: r.recommendedAction,
    appliedAction: r.appliedAction?.tag ?? "",
    appliedActionReason: r.appliedAction?.reason ?? "",
    escalatedCaseId: r.escalatedCaseId ?? "",
  }));
}
