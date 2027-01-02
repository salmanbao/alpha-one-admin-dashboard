/**
 * Pure SSR-safe actuarial domain logic for Risk Statistics (`?view=risk-statistics`).
 *
 * Fixes:
 * - `"all"` date range returns ALL historical payouts (no `Date.now() - 0` bug).
 * - Separates disbursed payouts (`paid`/`approved`/`processing`) from `pending`
 *   liability and excludes `rejected`/`failed` payouts from cost.
 * - Consistent challenge-fee revenue rate across Challenge, Country, and Size cohorts.
 * - Adds 5-stage Evaluation-to-Payout Funnel, Breach Cause breakdown, and Drawdown buckets.
 */

import type {
  Breach,
  Challenge,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export interface RiskStatsBenchmarkConfig {
  challengeFeeRatePct: number;
  targetMinMarginPct: number;
  maxHealthyPayoutRatioPct: number;
  geoBreachAnomalyMultiplier: number;
}

export const DEFAULT_RISK_STATS_BENCHMARKS: RiskStatsBenchmarkConfig = {
  challengeFeeRatePct: 0.6,
  targetMinMarginPct: 45,
  maxHealthyPayoutRatioPct: 55,
  geoBreachAnomalyMultiplier: 2.0,
};

export type RiskStatsDateRange = "all" | "30d" | "90d" | "1y";

export interface ChallengeStatRow {
  challengeType: string;
  totalStarts: number;
  fundedAccounts: number;
  breachedAccounts: number;
  fundedRatePct: number;
  breachRatePct: number;
  revenueUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  payoutCount: number;
  avgPayoutUsd: number;
  payoutRatioPct: number;
  netMarginPct: number;
  health: "healthy" | "watch" | "loss_making";
}

export interface CountryStatRow {
  country: string;
  traders: number;
  funded: number;
  breached: number;
  fundedRatePct: number;
  breachRatePct: number;
  revenueUsd: number;
  disbursedPayoutsUsd: number;
  payoutRatioPct: number;
  netContributionUsd: number;
  isAnomaly: boolean;
}

export interface SizeBandStatRow {
  range: string;
  accounts: number;
  funded: number;
  breached: number;
  fundedRatePct: number;
  breachRatePct: number;
  revenueUsd: number;
  disbursedPayoutsUsd: number;
  payoutRatioPct: number;
  netMarginPct: number;
}

export interface FunnelStageRow {
  id: string;
  label: string;
  count: number;
  conversionFromStartPct: number;
  stepConversionPct: number;
}

export interface BreachCauseStatRow {
  type: Breach["type"];
  label: string;
  total: number;
  open: number;
  resolved: number;
  critical: number;
  sharePct: number;
}

export interface DrawdownBucketRow {
  id: string;
  label: string;
  count: number;
  sharePct: number;
  tone: "success" | "info" | "warning" | "danger";
}

export interface WeeklyPayoutPoint {
  weekStart: string;
  label: string;
  payout: number;
  count: number;
}

export interface PayoutForecastResult {
  next30Usd: number;
  next90Usd: number;
  direction: "rising" | "falling" | "flat";
  slopePerWeekUsd: number;
}

export interface StressSimulationResult {
  stressedRevenueUsd: number;
  stressedPayoutsUsd: number;
  stressedPayoutRatioPct: number;
  stressedMarginPct: number;
  netProfitDeltaUsd: number;
}

export interface RiskStatisticsReport {
  challengeRows: ChallengeStatRow[];
  countryRows: CountryStatRow[];
  sizeRows: SizeBandStatRow[];
  funnel: FunnelStageRow[];
  breachCauses: BreachCauseStatRow[];
  drawdownBuckets: DrawdownBucketRow[];
  weeklyTrend: WeeklyPayoutPoint[];
  forecast: PayoutForecastResult | null;
  anomalies: string[];
  totalRevenueUsd: number;
  totalDisbursedPayoutsUsd: number;
  totalPendingPayoutsUsd: number;
  overallPayoutRatioPct: number;
  overallMarginPct: number;
  totalFundedTraders: number;
  overallPassRatePct: number;
  overallBreachRatePct: number;
  rangedPayoutCount: number;
}

const RANGE_MS: Record<RiskStatsDateRange, number | null> = {
  all: null,
  "30d": 30 * 86_400_000,
  "90d": 90 * 86_400_000,
  "1y": 365 * 86_400_000,
};

const SIZE_BANDS: Array<{ label: string; min: number; max: number }> = [
  { label: "< $10k", min: 0, max: 10_000 },
  { label: "$10k–$25k", min: 10_000, max: 25_000 },
  { label: "$25k–$50k", min: 25_000, max: 50_000 },
  { label: "$50k–$100k", min: 50_000, max: 100_000 },
  { label: "$100k+", min: 100_000, max: Infinity },
];

const DISBURSED_STATUSES = new Set<Payout["status"]>([
  "paid",
  "approved",
  "processing",
]);

const BREACH_LABELS: Record<Breach["type"], string> = {
  "daily-drawdown": "Daily Drawdown",
  "max-drawdown": "Max Drawdown",
  "profit-target-miss": "Profit Target Miss",
  "time-limit": "Time Limit",
};

function roundPct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Number(((part / whole) * 100).toFixed(1));
}

export function filterPayoutsByRange(
  payouts: Payout[],
  range: RiskStatsDateRange,
  referenceNowMs?: number,
): Payout[] {
  const windowMs = RANGE_MS[range];
  if (windowMs === null) return [...payouts];
  const nowMs = referenceNowMs ?? Date.now();
  const cutoff = nowMs - windowMs;
  return payouts.filter((p) => {
    const t = Date.parse(p.createdAt);
    return Number.isFinite(t) && t >= cutoff;
  });
}

export function computeRiskStatisticsReport(input: {
  challenges: Challenge[];
  payouts: Payout[];
  traders: Trader[];
  accounts: TradingAccount[];
  breaches: Breach[];
  range: RiskStatsDateRange;
  benchmarks: RiskStatsBenchmarkConfig;
  referenceNowMs?: number;
}): RiskStatisticsReport {
  const { challenges, payouts, traders, accounts, breaches, range, benchmarks } =
    input;
  const feeRate = Math.max(0.05, benchmarks.challengeFeeRatePct) / 100;
  const rangedPayouts = filterPayoutsByRange(
    payouts,
    range,
    input.referenceNowMs,
  );

  // Trader lookup helpers
  const traderById = new Map<string, Trader>();
  for (const t of traders) traderById.set(t.id, t);

  const challengeFeeByTrader = new Map<string, number>();
  const primaryChallengeByTrader = new Map<string, Challenge>();
  for (const c of challenges) {
    const fee = Math.round(c.accountSize * feeRate);
    challengeFeeByTrader.set(
      c.traderId,
      (challengeFeeByTrader.get(c.traderId) ?? 0) + fee,
    );
    if (!primaryChallengeByTrader.has(c.traderId)) {
      primaryChallengeByTrader.set(c.traderId, c);
    }
  }

  const disbursedByTrader = new Map<string, number>();
  const pendingByTrader = new Map<string, number>();
  const payoutCountByTrader = new Map<string, number>();

  let totalDisbursedPayoutsUsd = 0;
  let totalPendingPayoutsUsd = 0;

  for (const p of rangedPayouts) {
    if (DISBURSED_STATUSES.has(p.status)) {
      disbursedByTrader.set(
        p.traderId,
        (disbursedByTrader.get(p.traderId) ?? 0) + p.amount,
      );
      payoutCountByTrader.set(
        p.traderId,
        (payoutCountByTrader.get(p.traderId) ?? 0) + 1,
      );
      totalDisbursedPayoutsUsd += p.amount;
    } else if (p.status === "pending") {
      pendingByTrader.set(
        p.traderId,
        (pendingByTrader.get(p.traderId) ?? 0) + p.amount,
      );
      totalPendingPayoutsUsd += p.amount;
    }
  }
  totalDisbursedPayoutsUsd = Math.round(totalDisbursedPayoutsUsd);
  totalPendingPayoutsUsd = Math.round(totalPendingPayoutsUsd);

  // 1. Challenge Stats
  const chalMap = new Map<string, ChallengeStatRow>();
  for (const c of challenges) {
    const key = c.name || "Unknown";
    if (!chalMap.has(key)) {
      chalMap.set(key, {
        challengeType: key,
        totalStarts: 0,
        fundedAccounts: 0,
        breachedAccounts: 0,
        fundedRatePct: 0,
        breachRatePct: 0,
        revenueUsd: 0,
        disbursedPayoutsUsd: 0,
        pendingPayoutsUsd: 0,
        payoutCount: 0,
        avgPayoutUsd: 0,
        payoutRatioPct: 0,
        netMarginPct: 0,
        health: "healthy",
      });
    }
    const row = chalMap.get(key)!;
    row.totalStarts += 1;
    row.revenueUsd += Math.round(c.accountSize * feeRate);
    if (c.phase === "funded" || c.status === "funded") row.fundedAccounts += 1;
    if (c.phase === "failed" || c.status === "failed") row.breachedAccounts += 1;
  }

  for (const p of rangedPayouts) {
    const chal = primaryChallengeByTrader.get(p.traderId);
    if (!chal) continue;
    const row = chalMap.get(chal.name || "Unknown");
    if (!row) continue;
    if (DISBURSED_STATUSES.has(p.status)) {
      row.disbursedPayoutsUsd += p.amount;
      row.payoutCount += 1;
    } else if (p.status === "pending") {
      row.pendingPayoutsUsd += p.amount;
    }
  }

  const challengeRows = [...chalMap.values()].map((row) => {
    const disbursed = Math.round(row.disbursedPayoutsUsd);
    const pending = Math.round(row.pendingPayoutsUsd);
    const payoutRatioPct = roundPct(disbursed, row.revenueUsd);
    const netMarginPct =
      row.revenueUsd > 0
        ? Number((((row.revenueUsd - disbursed) / row.revenueUsd) * 100).toFixed(1))
        : 0;
    const avgPayoutUsd =
      row.payoutCount > 0 ? Math.round(disbursed / row.payoutCount) : 0;
    const health: ChallengeStatRow["health"] =
      netMarginPct < 0 || payoutRatioPct > 85
        ? "loss_making"
        : netMarginPct < benchmarks.targetMinMarginPct ||
            payoutRatioPct > benchmarks.maxHealthyPayoutRatioPct
          ? "watch"
          : "healthy";

    return {
      ...row,
      disbursedPayoutsUsd: disbursed,
      pendingPayoutsUsd: pending,
      avgPayoutUsd,
      fundedRatePct: roundPct(row.fundedAccounts, row.totalStarts),
      breachRatePct: roundPct(row.breachedAccounts, row.totalStarts),
      payoutRatioPct,
      netMarginPct,
      health,
    };
  });

  // 2. Country Stats (consistent challenge-fee revenue basis)
  const countryMap = new Map<string, CountryStatRow>();
  for (const t of traders) {
    if (!countryMap.has(t.country)) {
      countryMap.set(t.country, {
        country: t.country,
        traders: 0,
        funded: 0,
        breached: 0,
        fundedRatePct: 0,
        breachRatePct: 0,
        revenueUsd: 0,
        disbursedPayoutsUsd: 0,
        payoutRatioPct: 0,
        netContributionUsd: 0,
        isAnomaly: false,
      });
    }
    const row = countryMap.get(t.country)!;
    row.traders += 1;
    if (t.challengePhase === "funded") row.funded += 1;
    if (t.status === "breached") row.breached += 1;
    const traderFee =
      challengeFeeByTrader.get(t.id) ?? Math.round(t.accountBalance * feeRate);
    row.revenueUsd += traderFee;
    row.disbursedPayoutsUsd += disbursedByTrader.get(t.id) ?? 0;
  }

  const totalTradersCount = traders.length || 1;
  const avgCountryBreachRate =
    traders.filter((t) => t.status === "breached").length / totalTradersCount;

  const countryRows = [...countryMap.values()]
    .map((row) => {
      const disbursed = Math.round(row.disbursedPayoutsUsd);
      const breachRatePct = roundPct(row.breached, row.traders);
      const payoutRatioPct = roundPct(disbursed, row.revenueUsd);
      const isAnomaly =
        (row.traders >= 2 &&
          payoutRatioPct > benchmarks.maxHealthyPayoutRatioPct) ||
        (row.traders >= 3 &&
          breachRatePct / 100 >
            avgCountryBreachRate * benchmarks.geoBreachAnomalyMultiplier &&
          breachRatePct > 10);
      return {
        ...row,
        disbursedPayoutsUsd: disbursed,
        fundedRatePct: roundPct(row.funded, row.traders),
        breachRatePct,
        payoutRatioPct,
        netContributionUsd: Math.round(row.revenueUsd - disbursed),
        isAnomaly,
      };
    })
    .sort((a, b) => b.traders - a.traders);

  // 3. Account Size Band Stats
  const sizeRows: SizeBandStatRow[] = SIZE_BANDS.map((b) => ({
    range: b.label,
    accounts: 0,
    funded: 0,
    breached: 0,
    fundedRatePct: 0,
    breachRatePct: 0,
    revenueUsd: 0,
    disbursedPayoutsUsd: 0,
    payoutRatioPct: 0,
    netMarginPct: 0,
  }));

  for (const t of traders) {
    const idx = SIZE_BANDS.findIndex(
      (b) => t.accountBalance >= b.min && t.accountBalance < b.max,
    );
    if (idx < 0) continue;
    const row = sizeRows[idx];
    row.accounts += 1;
    if (t.challengePhase === "funded") row.funded += 1;
    if (t.status === "breached") row.breached += 1;
    row.revenueUsd += Math.round(t.accountBalance * feeRate);
    row.disbursedPayoutsUsd += disbursedByTrader.get(t.id) ?? 0;
  }

  for (const row of sizeRows) {
    row.disbursedPayoutsUsd = Math.round(row.disbursedPayoutsUsd);
    row.fundedRatePct = roundPct(row.funded, row.accounts);
    row.breachRatePct = roundPct(row.breached, row.accounts);
    row.payoutRatioPct = roundPct(row.disbursedPayoutsUsd, row.revenueUsd);
    row.netMarginPct =
      row.revenueUsd > 0
        ? Number(
            (((row.revenueUsd - row.disbursedPayoutsUsd) / row.revenueUsd) * 100).toFixed(1),
          )
        : 0;
  }

  // 4. Evaluation-to-Payout Conversion Funnel (5 stages)
  const startedCount = Math.max(challenges.length, traders.length);
  const phase2PlusCount = traders.filter(
    (t) => t.challengePhase === "phase-2" || t.challengePhase === "funded",
  ).length;
  const fundedCount = traders.filter((t) => t.challengePhase === "funded").length;
  const paidTraderIds = [...payoutCountByTrader.entries()];
  const firstPayoutCount = paidTraderIds.filter(([, cnt]) => cnt >= 1).length;
  const repeatPayoutCount = paidTraderIds.filter(([, cnt]) => cnt >= 2).length;

  const rawFunnel = [
    { id: "started", label: "Challenge Started", count: startedCount },
    { id: "phase2", label: "Reached Phase 2+", count: phase2PlusCount },
    { id: "funded", label: "Funded Account", count: fundedCount },
    { id: "first_payout", label: "First Payout", count: firstPayoutCount },
    { id: "repeat_payout", label: "Repeat Payout (2+)", count: repeatPayoutCount },
  ];
  const funnel: FunnelStageRow[] = rawFunnel.map((s, idx) => ({
    ...s,
    conversionFromStartPct: roundPct(s.count, Math.max(1, startedCount)),
    stepConversionPct:
      idx === 0 ? 100 : roundPct(s.count, Math.max(1, rawFunnel[idx - 1].count)),
  }));

  // 5. Breach Cause Distribution
  const totalBreaches = breaches.length;
  const breachTypes: Breach["type"][] = [
    "daily-drawdown",
    "max-drawdown",
    "profit-target-miss",
    "time-limit",
  ];
  const breachCauses: BreachCauseStatRow[] = breachTypes.map((type) => {
    const subset = breaches.filter((b) => b.type === type);
    return {
      type,
      label: BREACH_LABELS[type],
      total: subset.length,
      open: subset.filter((b) => b.status === "open").length,
      resolved: subset.filter((b) => b.status === "resolved").length,
      critical: subset.filter((b) => b.severity === "critical").length,
      sharePct: roundPct(subset.length, totalBreaches),
    };
  });

  // 6. Account Drawdown Distribution Buckets
  let inProfit = 0;
  let dd0to2 = 0;
  let dd2to5 = 0;
  let dd5to8 = 0;
  let dd8plus = 0;

  for (const a of accounts) {
    if (a.status === "breached") {
      dd8plus += 1;
      continue;
    }
    const ddPct = ((a.balance - a.equity) / Math.max(1, a.balance)) * 100;
    if (ddPct <= 0) inProfit += 1;
    else if (ddPct < 2) dd0to2 += 1;
    else if (ddPct < 5) dd2to5 += 1;
    else if (ddPct < 8) dd5to8 += 1;
    else dd8plus += 1;
  }

  const accTotal = accounts.length;
  const drawdownBuckets: DrawdownBucketRow[] = [
    { id: "profit", label: "In Profit / Flat", count: inProfit, sharePct: roundPct(inProfit, accTotal), tone: "success" },
    { id: "dd-0-2", label: "0%–2% Drawdown", count: dd0to2, sharePct: roundPct(dd0to2, accTotal), tone: "info" },
    { id: "dd-2-5", label: "2%–5% Drawdown", count: dd2to5, sharePct: roundPct(dd2to5, accTotal), tone: "warning" },
    { id: "dd-5-8", label: "5%–8% Drawdown", count: dd5to8, sharePct: roundPct(dd5to8, accTotal), tone: "warning" },
    { id: "dd-8plus", label: ">8% / Breached", count: dd8plus, sharePct: roundPct(dd8plus, accTotal), tone: "danger" },
  ];

  // 7. Weekly Disbursed Payout Trend & Forecast
  const byWeek = new Map<string, { payout: number; count: number }>();
  for (const p of rangedPayouts) {
    if (!DISBURSED_STATUSES.has(p.status)) continue;
    const d = new Date(p.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const w = new Date(d);
    w.setUTCDate(d.getUTCDate() - d.getUTCDay());
    const key = w.toISOString().slice(0, 10);
    const cur = byWeek.get(key) ?? { payout: 0, count: 0 };
    cur.payout += p.amount;
    cur.count += 1;
    byWeek.set(key, cur);
  }
  const weeklyTrend: WeeklyPayoutPoint[] = [...byWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, v]) => ({
      weekStart,
      label: new Date(weekStart).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      }),
      payout: Math.round(v.payout),
      count: v.count,
    }));

  let forecast: PayoutForecastResult | null = null;
  if (weeklyTrend.length >= 2) {
    const n = weeklyTrend.length;
    const ys = weeklyTrend.map((p) => p.payout);
    const mx = (n - 1) / 2;
    const my = ys.reduce((s, v) => s + v, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      num += (i - mx) * (ys[i] - my);
      den += (i - mx) ** 2;
    }
    const slope = den === 0 ? 0 : num / den;
    const intercept = my - slope * mx;
    const next4 = [0, 1, 2, 3].map((k) =>
      Math.max(0, Math.round(intercept + slope * (n + k))),
    );
    const next30Usd = next4.reduce((s, v) => s + v, 0);
    forecast = {
      next30Usd,
      next90Usd: next30Usd * 3,
      direction: slope > 5 ? "rising" : slope < -5 ? "falling" : "flat",
      slopePerWeekUsd: Math.round(slope),
    };
  }

  // 8. Anomaly detection
  const anomalies: string[] = [];
  const margins = challengeRows.map((r) => r.netMarginPct);
  if (margins.length >= 3) {
    const mean = margins.reduce((s, v) => s + v, 0) / margins.length;
    const sd = Math.sqrt(
      margins.reduce((s, v) => s + (v - mean) ** 2, 0) / margins.length,
    );
    if (sd > 0) {
      for (const r of challengeRows) {
        if (r.netMarginPct < mean - sd) {
          anomalies.push(
            `${r.challengeType} margin (${r.netMarginPct}%) sits >1σ below the ${mean.toFixed(1)}% mean.`,
          );
        }
      }
    }
  }
  for (const c of countryRows) {
    if (c.isAnomaly) {
      if (c.payoutRatioPct > benchmarks.maxHealthyPayoutRatioPct) {
        anomalies.push(
          `${c.country} payout ratio (${c.payoutRatioPct}%) exceeds ${benchmarks.maxHealthyPayoutRatioPct}% guardrail.`,
        );
      } else {
        anomalies.push(
          `${c.country} breach rate (${c.breachRatePct}%) exceeds ${benchmarks.geoBreachAnomalyMultiplier}× fleet average.`,
        );
      }
    }
  }

  const totalRevenueUsd = challengeRows.reduce((s, r) => s + r.revenueUsd, 0);
  const overallPayoutRatioPct = roundPct(totalDisbursedPayoutsUsd, totalRevenueUsd);
  const overallMarginPct =
    totalRevenueUsd > 0
      ? Number(
          (((totalRevenueUsd - totalDisbursedPayoutsUsd) / totalRevenueUsd) * 100).toFixed(1),
        )
      : 0;
  const totalFundedTraders = traders.filter(
    (t) => t.challengePhase === "funded",
  ).length;
  const overallPassRatePct = roundPct(totalFundedTraders, traders.length);
  const overallBreachRatePct = roundPct(
    traders.filter((t) => t.status === "breached").length,
    traders.length,
  );

  return {
    challengeRows,
    countryRows,
    sizeRows,
    funnel,
    breachCauses,
    drawdownBuckets,
    weeklyTrend,
    forecast,
    anomalies: anomalies.slice(0, 5),
    totalRevenueUsd,
    totalDisbursedPayoutsUsd,
    totalPendingPayoutsUsd,
    overallPayoutRatioPct,
    overallMarginPct,
    totalFundedTraders,
    overallPassRatePct,
    overallBreachRatePct,
    rangedPayoutCount: rangedPayouts.length,
  };
}

export function simulateActuarialStress(
  totalRevenueUsd: number,
  totalDisbursedPayoutsUsd: number,
  salesDropPct: number,
  payoutSurgePct: number,
): StressSimulationResult {
  const drop = Math.max(0, Math.min(90, salesDropPct)) / 100;
  const surge = Math.max(0, Math.min(150, payoutSurgePct)) / 100;
  const stressedRevenueUsd = Math.round(totalRevenueUsd * (1 - drop));
  const stressedPayoutsUsd = Math.round(totalDisbursedPayoutsUsd * (1 + surge));
  const stressedPayoutRatioPct = roundPct(stressedPayoutsUsd, stressedRevenueUsd);
  const stressedMarginPct =
    stressedRevenueUsd > 0
      ? Number(
          (((stressedRevenueUsd - stressedPayoutsUsd) / stressedRevenueUsd) * 100).toFixed(1),
        )
      : 0;
  const baseNet = totalRevenueUsd - totalDisbursedPayoutsUsd;
  const stressedNet = stressedRevenueUsd - stressedPayoutsUsd;
  return {
    stressedRevenueUsd,
    stressedPayoutsUsd,
    stressedPayoutRatioPct,
    stressedMarginPct,
    netProfitDeltaUsd: Math.round(stressedNet - baseNet),
  };
}

export function buildRiskStatisticsCsvRows(
  report: RiskStatisticsReport,
  tab: "challenge" | "country" | "size" | "funnel" | "all",
): Record<string, string | number>[] {
  const rows: Record<string, string | number>[] = [];

  if (tab === "challenge" || tab === "all") {
    for (const r of report.challengeRows) {
      rows.push({
        section: "Challenge",
        segment: r.challengeType,
        count: r.totalStarts,
        funded: r.fundedAccounts,
        breached: r.breachedAccounts,
        revenueUsd: r.revenueUsd,
        disbursedPayoutsUsd: r.disbursedPayoutsUsd,
        payoutRatioPct: r.payoutRatioPct,
        netMarginPct: r.netMarginPct,
        detail: `pending=$${r.pendingPayoutsUsd}; avgPayout=$${r.avgPayoutUsd}; health=${r.health}`,
      });
    }
  }
  if (tab === "country" || tab === "all") {
    for (const r of report.countryRows) {
      rows.push({
        section: "Country",
        segment: r.country,
        count: r.traders,
        funded: r.funded,
        breached: r.breached,
        revenueUsd: r.revenueUsd,
        disbursedPayoutsUsd: r.disbursedPayoutsUsd,
        payoutRatioPct: r.payoutRatioPct,
        netMarginPct: r.netContributionUsd,
        detail: `breachRate=${r.breachRatePct}%; anomaly=${r.isAnomaly ? "YES" : "NO"}`,
      });
    }
  }
  if (tab === "size" || tab === "all") {
    for (const r of report.sizeRows) {
      rows.push({
        section: "Size Band",
        segment: r.range,
        count: r.accounts,
        funded: r.funded,
        breached: r.breached,
        revenueUsd: r.revenueUsd,
        disbursedPayoutsUsd: r.disbursedPayoutsUsd,
        payoutRatioPct: r.payoutRatioPct,
        netMarginPct: r.netMarginPct,
        detail: `fundedRate=${r.fundedRatePct}%; breachRate=${r.breachRatePct}%`,
      });
    }
  }
  if (tab === "funnel" || tab === "all") {
    for (const f of report.funnel) {
      rows.push({
        section: "Funnel",
        segment: f.label,
        count: f.count,
        funded: 0,
        breached: 0,
        revenueUsd: 0,
        disbursedPayoutsUsd: 0,
        payoutRatioPct: f.conversionFromStartPct,
        netMarginPct: f.stepConversionPct,
        detail: `fromStart=${f.conversionFromStartPct}%; step=${f.stepConversionPct}%`,
      });
    }
    for (const b of report.breachCauses) {
      rows.push({
        section: "Breach Cause",
        segment: b.label,
        count: b.total,
        funded: 0,
        breached: b.open,
        revenueUsd: 0,
        disbursedPayoutsUsd: 0,
        payoutRatioPct: b.sharePct,
        netMarginPct: b.critical,
        detail: `open=${b.open}; resolved=${b.resolved}; critical=${b.critical}`,
      });
    }
  }

  return rows;
}
