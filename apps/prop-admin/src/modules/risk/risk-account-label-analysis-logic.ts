/**
 * Pure SSR-safe domain logic for Account Label Analysis (`?view=risk-account-label-analysis`).
 *
 * Dual-lens institutional breakdown:
 * - Behavioral Risk Tags: classifies accounts using live positions, breaches, AML holds,
 *   collusion clusters, equity drawdown, and trade frequency.
 * - Acquisition Channel Labels: reconciles 1-to-1 with `risk-label-vs-payouts-logic.ts`
 *   so both sibling desks agree completely.
 *
 * Fixes legacy double-counting bugs:
 * - Payouts attribute ONCE per payout (`accountId` -> funded split -> remaining split).
 * - Pass/fail counts come solely from account lifecycle status (guaranteed <= 100%).
 * - Rejected/failed payouts are excluded and pending liabilities are separated.
 */

import type {
  Breach,
  Payout,
  Position,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";
import {
  ACCOUNT_LABEL_META,
  ACCOUNT_LABEL_ORDER,
  defaultLabelForAccount,
  type AccountLabelKey,
  type LabelAccountOverride,
} from "./risk-label-payouts-logic";

export type AnalysisLens = "behavioral" | "acquisition";

export type AnalysisDateRange = "all" | "7d" | "30d" | "90d" | "ytd";

export type ChartMetricKey = "payouts" | "pass_rate" | "breach_rate";

export type BehavioralTagKey =
  | "vip-scaling"
  | "ea-algo"
  | "news-scalper"
  | "martingale-grid"
  | "cluster-copy"
  | "organic-swing";

export type RoutingDirective =
  | "a_book_stp"
  | "restrict_audit"
  | "watch_cap"
  | "b_book_core";

export type TagHealth = "healthy" | "watch" | "critical";

export interface BehavioralTagMeta {
  key: BehavioralTagKey;
  label: string;
  shortLabel: string;
  description: string;
  defaultRouting: RoutingDirective;
  tone: "success" | "info" | "warning" | "danger" | "muted";
}

export const BEHAVIORAL_TAG_ORDER: BehavioralTagKey[] = [
  "cluster-copy",
  "martingale-grid",
  "news-scalper",
  "ea-algo",
  "vip-scaling",
  "organic-swing",
];

export const BEHAVIORAL_TAG_META: Record<BehavioralTagKey, BehavioralTagMeta> = {
  "cluster-copy": {
    key: "cluster-copy",
    label: "Cluster / Copy Risk",
    shortLabel: "Cluster/Copy",
    description:
      "Accounts linked to collusion clusters, active AML payout holds, or blocked status.",
    defaultRouting: "restrict_audit",
    tone: "danger",
  },
  "martingale-grid": {
    key: "martingale-grid",
    label: "Martingale / Grid Exposure",
    shortLabel: "Martingale",
    description:
      "Deep floating equity drawdown (>4% below balance) or stacked duplicate-symbol positions.",
    defaultRouting: "restrict_audit",
    tone: "danger",
  },
  "news-scalper": {
    key: "news-scalper",
    label: "News / Gold-Index Scalper",
    shortLabel: "News/Scalper",
    description:
      "Daily drawdown violations or active exposure on high-beta news symbols (XAUUSD / NAS100).",
    defaultRouting: "watch_cap",
    tone: "warning",
  },
  "ea-algo": {
    key: "ea-algo",
    label: "EA / High-Frequency Algo",
    shortLabel: "EA / Algo",
    description:
      "Elevated trade frequency (>=60 trades) consistent with automated or semi-automated bots.",
    defaultRouting: "watch_cap",
    tone: "info",
  },
  "vip-scaling": {
    key: "vip-scaling",
    label: "VIP / Scaling Profitable",
    shortLabel: "VIP Scaling",
    description:
      "Funded high-capital accounts ($100k+) trading at or above starting balance with clean signals.",
    defaultRouting: "a_book_stp",
    tone: "success",
  },
  "organic-swing": {
    key: "organic-swing",
    label: "Organic / Core Swing",
    shortLabel: "Core Swing",
    description:
      "Discretionary evaluation and funded accounts with standard risk profiles.",
    defaultRouting: "b_book_core",
    tone: "muted",
  },
};

export interface LabelAnalysisPolicy {
  baseFeeRatePct: number;
  maxPayoutRatioCapPct: number;
  maxBreachRateWarnPct: number;
  minPassRateTargetPct: number;
}

export const DEFAULT_LABEL_ANALYSIS_POLICY: LabelAnalysisPolicy = {
  baseFeeRatePct: 0.6,
  maxPayoutRatioCapPct: 55,
  maxBreachRateWarnPct: 40,
  minPassRateTargetPct: 25,
};

export interface BehavioralTagOverride {
  tag: BehavioralTagKey;
  reason: string;
  actor: string;
  atIso: string;
}

export interface AnalyzedAccountRow {
  account: TradingAccount;
  traderEmail: string;
  traderWinRatePct: number;
  traderTrades: number;
  tagKey: string;
  isOverridden: boolean;
  overrideReason: string | null;
  equityDeltaPct: number;
  openPositionsCount: number;
  openBreachCount: number;
  amlHoldActive: boolean;
  clusterHitCount: number;
  estimatedFeeRevenueUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  netContributionUsd: number;
}

export interface LabelAnalysisCohortRow {
  key: string;
  label: string;
  shortLabel: string;
  description: string;
  tone: "success" | "info" | "warning" | "danger" | "muted";
  recommendedRouting: RoutingDirective;
  accounts: AnalyzedAccountRow[];
  total: number;
  active: number;
  funded: number;
  passedCount: number;
  failedCount: number;
  passRatePct: number;
  failRatePct: number;
  avgWinRatePct: number;
  openBreachCount: number;
  clusterHitCount: number;
  revenueUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  netContributionUsd: number;
  payoutRatioPct: number;
  profitMarginPct: number;
  health: TagHealth;
  healthNote: string;
}

export interface AccountLabelAnalysisReport {
  groups: LabelAnalysisCohortRow[];
  totalLabels: number;
  totalAccounts: number;
  totalFunded: number;
  overallPassRatePct: number;
  overallFailRatePct: number;
  totalRevenueUsd: number;
  totalDisbursedPayoutsUsd: number;
  totalPendingPayoutsUsd: number;
  excludedPayoutsCount: number;
  overallPayoutRatioPct: number;
  overallMarginPct: number;
  criticalTagCount: number;
  watchTagCount: number;
  highestRiskTag: LabelAnalysisCohortRow | null;
}

const DISBURSED_STATUSES = new Set<Payout["status"]>([
  "paid",
  "approved",
  "processing",
]);
const EXCLUDED_STATUSES = new Set<Payout["status"]>(["rejected", "failed"]);
const AFFILIATE_DRAG_RATE = 0.15;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isWithinAnalysisDateRange(
  isoDate: string,
  range: AnalysisDateRange,
  referenceNowMs: number,
): boolean {
  if (range === "all") return true;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return false;
  const dayMs = 86_400_000;
  let cutoff = 0;
  switch (range) {
    case "7d":
      cutoff = referenceNowMs - 7 * dayMs;
      break;
    case "30d":
      cutoff = referenceNowMs - 30 * dayMs;
      break;
    case "90d":
      cutoff = referenceNowMs - 90 * dayMs;
      break;
    case "ytd":
      cutoff = new Date(new Date(referenceNowMs).getFullYear(), 0, 1).getTime();
      break;
  }
  return parsed >= cutoff && parsed <= referenceNowMs + dayMs;
}

export function classifyBehavioralTag(ctx: {
  account: TradingAccount;
  trader?: Trader;
  positions: Position[];
  openBreachCount: number;
  hasDailyDdBreach: boolean;
  amlHoldActive: boolean;
  clusterHitCount: number;
}): BehavioralTagKey {
  const {
    account,
    trader,
    positions,
    hasDailyDdBreach,
    amlHoldActive,
    clusterHitCount,
  } = ctx;

  if (clusterHitCount > 0 || amlHoldActive || account.status === "blocked") {
    return "cluster-copy";
  }

  const symbolCounts = new Map<string, number>();
  for (const p of positions) {
    symbolCounts.set(p.symbol, (symbolCounts.get(p.symbol) ?? 0) + 1);
  }
  const hasDuplicateSymbolPositions = Array.from(symbolCounts.values()).some(
    (c) => c >= 2,
  );
  if (
    (account.balance > 0 && account.equity < account.balance * 0.96) ||
    hasDuplicateSymbolPositions
  ) {
    return "martingale-grid";
  }

  if (
    hasDailyDdBreach ||
    positions.some((p) => p.symbol === "XAUUSD" || p.symbol === "NAS100")
  ) {
    return "news-scalper";
  }

  if ((trader?.trades ?? 0) >= 60) {
    return "ea-algo";
  }

  if (
    account.phase === "funded" &&
    account.balance >= 100_000 &&
    account.equity >= account.balance
  ) {
    return "vip-scaling";
  }

  return "organic-swing";
}

function acquisitionShortLabel(key: AccountLabelKey): string {
  switch (key) {
    case "watchlist-toxic":
      return "Watchlist";
    case "vip-scaling":
      return "VIP/Scale";
    case "third-party":
      return "3rd Party";
    default:
      return ACCOUNT_LABEL_META[key].label;
  }
}

function acquisitionRouting(key: AccountLabelKey): RoutingDirective {
  switch (key) {
    case "watchlist-toxic":
      return "restrict_audit";
    case "vip-scaling":
      return "a_book_stp";
    case "giveaway":
    case "third-party":
      return "watch_cap";
    default:
      return "b_book_core";
  }
}

export function computeAccountLabelAnalysisReport(input: {
  accounts: TradingAccount[];
  positions: Position[];
  payouts: Payout[];
  traders: Trader[];
  breaches: Breach[];
  amlAlerts: Array<{
    traderId: string;
    status: string;
    payoutHold: boolean;
  }>;
  clusters: Array<{
    id: string;
    traderIds: string[];
    status: "candidate" | "escalated" | "dismissed";
  }>;
  lens: AnalysisLens;
  range: AnalysisDateRange;
  policy: LabelAnalysisPolicy;
  behavioralOverridesByAccountId?: Record<string, BehavioralTagOverride>;
  acquisitionOverridesByAccountId?: Record<string, LabelAccountOverride>;
  referenceNowMs?: number;
}): AccountLabelAnalysisReport {
  const {
    accounts,
    positions,
    payouts,
    traders,
    breaches,
    amlAlerts,
    clusters,
    lens,
    range,
    policy,
    behavioralOverridesByAccountId = {},
    acquisitionOverridesByAccountId = {},
    referenceNowMs = Date.now(),
  } = input;

  const feeRate = Math.max(0.05, policy.baseFeeRatePct) / 100;

  const traderById = new Map<string, Trader>();
  for (const t of traders) traderById.set(t.id, t);

  const accountById = new Map<string, TradingAccount>();
  const accountsByTrader = new Map<string, TradingAccount[]>();
  for (const a of accounts) {
    accountById.set(a.id, a);
    const list = accountsByTrader.get(a.traderId);
    if (list) list.push(a);
    else accountsByTrader.set(a.traderId, [a]);
  }

  const positionsByAccount = new Map<string, Position[]>();
  for (const p of positions) {
    const list = positionsByAccount.get(p.accountId);
    if (list) list.push(p);
    else positionsByAccount.set(p.accountId, [p]);
  }

  const openBreachesByAccount = new Map<string, number>();
  const dailyDdBreachByAccount = new Set<string>();
  for (const b of breaches) {
    if (b.status !== "open") continue;
    openBreachesByAccount.set(
      b.accountId,
      (openBreachesByAccount.get(b.accountId) ?? 0) + 1,
    );
    if (b.type === "daily-drawdown") dailyDdBreachByAccount.add(b.accountId);
  }

  const amlHoldTraders = new Set<string>();
  for (const a of amlAlerts) {
    if (a.payoutHold && a.status !== "cleared" && a.status !== "blocked") {
      amlHoldTraders.add(a.traderId);
    }
  }

  const clusterHitsByTrader = new Map<string, number>();
  for (const c of clusters) {
    if (c.status === "dismissed") continue;
    const uniq = new Set(c.traderIds);
    for (const tid of uniq) {
      clusterHitsByTrader.set(tid, (clusterHitsByTrader.get(tid) ?? 0) + 1);
    }
  }

  // Attribute every included payout ONCE (zero double-counting).
  const disbursedByAccount = new Map<string, number>();
  const pendingByAccount = new Map<string, number>();
  let excludedPayoutsCount = 0;

  for (const p of payouts) {
    const stamp = p.processedAt ?? p.createdAt;
    if (!isWithinAnalysisDateRange(stamp, range, referenceNowMs)) continue;
    if (EXCLUDED_STATUSES.has(p.status)) {
      excludedPayoutsCount += 1;
      continue;
    }
    if (!DISBURSED_STATUSES.has(p.status) && p.status !== "pending") continue;

    let targets: TradingAccount[] = [];
    if (p.accountId && accountById.has(p.accountId)) {
      targets = [accountById.get(p.accountId)!];
    } else {
      const tAccs = accountsByTrader.get(p.traderId) ?? [];
      const fundedAccs = tAccs.filter((a) => a.phase === "funded");
      targets = fundedAccs.length > 0 ? fundedAccs : tAccs;
    }
    if (targets.length === 0) continue;

    const share = p.amount / targets.length;
    const targetMap = DISBURSED_STATUSES.has(p.status)
      ? disbursedByAccount
      : pendingByAccount;
    for (const acc of targets) {
      targetMap.set(acc.id, (targetMap.get(acc.id) ?? 0) + share);
    }
  }

  const buckets = new Map<string, AnalyzedAccountRow[]>();
  const order =
    lens === "behavioral" ? BEHAVIORAL_TAG_ORDER : ACCOUNT_LABEL_ORDER;
  for (const k of order) buckets.set(k, []);

  for (const account of accounts) {
    const trader = traderById.get(account.traderId);
    const accPositions = positionsByAccount.get(account.id) ?? [];
    const openBreachCount = openBreachesByAccount.get(account.id) ?? 0;
    const amlHoldActive = amlHoldTraders.has(account.traderId);
    const clusterHitCount = clusterHitsByTrader.get(account.traderId) ?? 0;

    let tagKey: string;
    let isOverridden = false;
    let overrideReason: string | null = null;
    let estimatedFeeRevenueUsd = 0;

    if (lens === "behavioral") {
      const ov = behavioralOverridesByAccountId[account.id];
      if (ov) {
        tagKey = ov.tag;
        isOverridden = true;
        overrideReason = ov.reason;
      } else {
        tagKey = classifyBehavioralTag({
          account,
          trader,
          positions: accPositions,
          openBreachCount,
          hasDailyDdBreach: dailyDdBreachByAccount.has(account.id),
          amlHoldActive,
          clusterHitCount,
        });
      }
      estimatedFeeRevenueUsd = Math.max(
        35,
        Math.round(Math.max(0, account.balance) * feeRate),
      );
    } else {
      const ov = acquisitionOverridesByAccountId[account.id];
      const acqKey: AccountLabelKey = ov
        ? ov.label
        : defaultLabelForAccount(account, openBreachCount);
      tagKey = acqKey;
      isOverridden = Boolean(ov);
      overrideReason = ov?.reason ?? null;
      const meta = ACCOUNT_LABEL_META[acqKey];
      const baseFee = account.balance * feeRate;
      estimatedFeeRevenueUsd = meta.isZeroFee
        ? 0
        : meta.isAffiliate
          ? Math.round(baseFee * (1 - AFFILIATE_DRAG_RATE))
          : Math.round(baseFee);
    }

    const disbursedPayoutsUsd = round2(disbursedByAccount.get(account.id) ?? 0);
    const pendingPayoutsUsd = round2(pendingByAccount.get(account.id) ?? 0);
    const equityDeltaPct =
      account.balance > 0
        ? round1(((account.equity - account.balance) / account.balance) * 100)
        : 0;

    buckets.get(tagKey)?.push({
      account,
      traderEmail: trader?.email ?? "—",
      traderWinRatePct: trader?.winRate ?? 0,
      traderTrades: trader?.trades ?? 0,
      tagKey,
      isOverridden,
      overrideReason,
      equityDeltaPct,
      openPositionsCount: accPositions.length,
      openBreachCount,
      amlHoldActive,
      clusterHitCount,
      estimatedFeeRevenueUsd,
      disbursedPayoutsUsd,
      pendingPayoutsUsd,
      netContributionUsd: round2(estimatedFeeRevenueUsd - disbursedPayoutsUsd),
    });
  }

  const groups: LabelAnalysisCohortRow[] = [];

  for (const key of order) {
    const items = buckets.get(key) ?? [];
    if (items.length === 0) continue;

    const total = items.length;
    const active = items.filter((i) => i.account.status === "active").length;
    const funded = items.filter((i) => i.account.phase === "funded").length;
    // Account lifecycle status only (zero challenge double-counting).
    const passedCount = items.filter(
      (i) => i.account.phase === "funded" || i.account.status === "passed",
    ).length;
    const failedCount = items.filter(
      (i) => i.account.status === "breached" || i.account.status === "blocked",
    ).length;
    const passRatePct = total > 0 ? round1((passedCount / total) * 100) : 0;
    const failRatePct = total > 0 ? round1((failedCount / total) * 100) : 0;
    const avgWinRatePct =
      total > 0
        ? round1(items.reduce((s, i) => s + i.traderWinRatePct, 0) / total)
        : 0;

    const openBreachCount = items.reduce((s, i) => s + i.openBreachCount, 0);
    const clusterHitCount = items.reduce((s, i) => s + i.clusterHitCount, 0);

    const revenueUsd = round2(
      items.reduce((s, i) => s + i.estimatedFeeRevenueUsd, 0),
    );
    const disbursedPayoutsUsd = round2(
      items.reduce((s, i) => s + i.disbursedPayoutsUsd, 0),
    );
    const pendingPayoutsUsd = round2(
      items.reduce((s, i) => s + i.pendingPayoutsUsd, 0),
    );
    const netContributionUsd = round2(revenueUsd - disbursedPayoutsUsd);

    const payoutRatioPct =
      revenueUsd > 0
        ? round1((disbursedPayoutsUsd / revenueUsd) * 100)
        : disbursedPayoutsUsd > 0
          ? 100
          : 0;
    const profitMarginPct =
      revenueUsd > 0
        ? round1((netContributionUsd / revenueUsd) * 100)
        : disbursedPayoutsUsd > 0
          ? -100
          : 0;

    let health: TagHealth = "healthy";
    let healthNote = "Within cohort risk targets";
    if (netContributionUsd < 0) {
      health = "critical";
      healthNote = "Negative net contribution";
    } else if (payoutRatioPct > policy.maxPayoutRatioCapPct) {
      health = "critical";
      healthNote = `Payout ratio ${payoutRatioPct}% > ${policy.maxPayoutRatioCapPct}% cap`;
    } else if (key === "cluster-copy" || key === "watchlist-toxic") {
      health = "critical";
      healthNote = "Elevated compliance / behavioral risk tag";
    } else if (failRatePct >= policy.maxBreachRateWarnPct) {
      health = "watch";
      healthNote = `Breach/fail rate ${failRatePct}% >= ${policy.maxBreachRateWarnPct}%`;
    } else if (clusterHitCount > 0 || openBreachCount > 0) {
      health = "watch";
      healthNote = `${openBreachCount} open breach(es) · ${clusterHitCount} cluster hit(s)`;
    }

    const label =
      lens === "behavioral"
        ? BEHAVIORAL_TAG_META[key as BehavioralTagKey].label
        : ACCOUNT_LABEL_META[key as AccountLabelKey].label;
    const shortLabel =
      lens === "behavioral"
        ? BEHAVIORAL_TAG_META[key as BehavioralTagKey].shortLabel
        : acquisitionShortLabel(key as AccountLabelKey);
    const description =
      lens === "behavioral"
        ? BEHAVIORAL_TAG_META[key as BehavioralTagKey].description
        : ACCOUNT_LABEL_META[key as AccountLabelKey].description;
    const tone =
      lens === "behavioral"
        ? BEHAVIORAL_TAG_META[key as BehavioralTagKey].tone
        : ACCOUNT_LABEL_META[key as AccountLabelKey].defaultTone;
    const recommendedRouting =
      lens === "behavioral"
        ? BEHAVIORAL_TAG_META[key as BehavioralTagKey].defaultRouting
        : acquisitionRouting(key as AccountLabelKey);

    const sortedItems = [...items].sort((a, b) => {
      if (b.disbursedPayoutsUsd !== a.disbursedPayoutsUsd) {
        return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
      }
      return b.account.balance - a.account.balance;
    });

    groups.push({
      key,
      label,
      shortLabel,
      description,
      tone,
      recommendedRouting,
      accounts: sortedItems,
      total,
      active,
      funded,
      passedCount,
      failedCount,
      passRatePct,
      failRatePct,
      avgWinRatePct,
      openBreachCount,
      clusterHitCount,
      revenueUsd,
      disbursedPayoutsUsd,
      pendingPayoutsUsd,
      netContributionUsd,
      payoutRatioPct,
      profitMarginPct,
      health,
      healthNote,
    });
  }

  const totalAccounts = groups.reduce((s, g) => s + g.total, 0);
  const totalFunded = groups.reduce((s, g) => s + g.funded, 0);
  const totalPassed = groups.reduce((s, g) => s + g.passedCount, 0);
  const totalFailed = groups.reduce((s, g) => s + g.failedCount, 0);
  const totalRevenueUsd = round2(groups.reduce((s, g) => s + g.revenueUsd, 0));
  const totalDisbursedPayoutsUsd = round2(
    groups.reduce((s, g) => s + g.disbursedPayoutsUsd, 0),
  );
  const totalPendingPayoutsUsd = round2(
    groups.reduce((s, g) => s + g.pendingPayoutsUsd, 0),
  );

  const highestRiskTag =
    groups.length > 0
      ? [...groups].sort((a, b) => {
          const score = (g: LabelAnalysisCohortRow) =>
            (g.health === "critical" ? 1000 : g.health === "watch" ? 500 : 0) +
            g.openBreachCount * 10 +
            g.clusterHitCount * 20 +
            g.payoutRatioPct;
          return score(b) - score(a);
        })[0]
      : null;

  return {
    groups,
    totalLabels: groups.length,
    totalAccounts,
    totalFunded,
    overallPassRatePct:
      totalAccounts > 0 ? round1((totalPassed / totalAccounts) * 100) : 0,
    overallFailRatePct:
      totalAccounts > 0 ? round1((totalFailed / totalAccounts) * 100) : 0,
    totalRevenueUsd,
    totalDisbursedPayoutsUsd,
    totalPendingPayoutsUsd,
    excludedPayoutsCount,
    overallPayoutRatioPct:
      totalRevenueUsd > 0
        ? round1((totalDisbursedPayoutsUsd / totalRevenueUsd) * 100)
        : 0,
    overallMarginPct:
      totalRevenueUsd > 0
        ? round1(
            ((totalRevenueUsd - totalDisbursedPayoutsUsd) / totalRevenueUsd) *
              100,
          )
        : 0,
    criticalTagCount: groups.filter((g) => g.health === "critical").length,
    watchTagCount: groups.filter((g) => g.health === "watch").length,
    highestRiskTag,
  };
}

export function validateBehavioralOverrideRationale(
  reason: string,
): string | null {
  if (reason.trim().length < 8) {
    return "Provide a rationale of at least 8 characters for the risk audit log.";
  }
  return null;
}

export function validateLabelAnalysisPolicy(
  policy: LabelAnalysisPolicy,
): string | null {
  if (
    !Number.isFinite(policy.baseFeeRatePct) ||
    policy.baseFeeRatePct < 0.1 ||
    policy.baseFeeRatePct > 5
  ) {
    return "Base fee rate must be between 0.1% and 5.0%.";
  }
  if (
    !Number.isFinite(policy.maxPayoutRatioCapPct) ||
    policy.maxPayoutRatioCapPct < 10 ||
    policy.maxPayoutRatioCapPct > 150
  ) {
    return "Max payout ratio cap must be between 10% and 150%.";
  }
  if (
    !Number.isFinite(policy.maxBreachRateWarnPct) ||
    policy.maxBreachRateWarnPct < 10 ||
    policy.maxBreachRateWarnPct > 95
  ) {
    return "Breach rate warning must be between 10% and 95%.";
  }
  if (
    !Number.isFinite(policy.minPassRateTargetPct) ||
    policy.minPassRateTargetPct < 5 ||
    policy.minPassRateTargetPct > 95
  ) {
    return "Pass rate target must be between 5% and 95%.";
  }
  return null;
}

export function buildAccountLabelAnalysisCsvRows(
  groups: LabelAnalysisCohortRow[],
  mode: "summary" | "accounts",
): Record<string, string | number>[] {
  if (mode === "summary") {
    return groups.map((g) => ({
      tagKey: g.key,
      label: g.label,
      routing: g.recommendedRouting,
      total: g.total,
      active: g.active,
      funded: g.funded,
      passedCount: g.passedCount,
      failedCount: g.failedCount,
      passRatePct: g.passRatePct,
      failRatePct: g.failRatePct,
      avgWinRatePct: g.avgWinRatePct,
      openBreachCount: g.openBreachCount,
      clusterHitCount: g.clusterHitCount,
      revenueUsd: g.revenueUsd,
      disbursedPayoutsUsd: g.disbursedPayoutsUsd,
      pendingPayoutsUsd: g.pendingPayoutsUsd,
      netContributionUsd: g.netContributionUsd,
      payoutRatioPct: g.payoutRatioPct,
      profitMarginPct: g.profitMarginPct,
      health: g.health,
      healthNote: g.healthNote,
    }));
  }

  const rows: Record<string, string | number>[] = [];
  for (const g of groups) {
    for (const item of g.accounts) {
      rows.push({
        tagKey: g.key,
        tagLabel: g.label,
        isOverridden: item.isOverridden ? "yes" : "no",
        overrideReason: item.overrideReason ?? "",
        accountId: item.account.id,
        login: item.account.login,
        traderId: item.account.traderId,
        traderName: item.account.traderName,
        traderEmail: item.traderEmail,
        phase: item.account.phase,
        status: item.account.status,
        balance: item.account.balance,
        equityDeltaPct: item.equityDeltaPct,
        winRatePct: item.traderWinRatePct,
        openPositionsCount: item.openPositionsCount,
        openBreachCount: item.openBreachCount,
        amlHoldActive: item.amlHoldActive ? "yes" : "no",
        clusterHitCount: item.clusterHitCount,
        estFeeRevenueUsd: item.estimatedFeeRevenueUsd,
        disbursedPayoutsUsd: item.disbursedPayoutsUsd,
        pendingPayoutsUsd: item.pendingPayoutsUsd,
        netContributionUsd: item.netContributionUsd,
      });
    }
  }
  return rows;
}
