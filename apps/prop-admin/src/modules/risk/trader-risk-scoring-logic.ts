/**
 * Pure SSR-safe domain logic for Trader Risk Scoring (`?view=trader-risk-scoring`).
 *
 * Zero React imports, zero DOM access, and zero `Math.random()` so every score,
 * routing recommendation, and distribution rollup is deterministic and testable.
 */

import type { Trader } from "@/lib/platform/mock-data";

export interface ScoringModelConfig {
  reviewThreshold: number;
  suspendThreshold: number;
  deteriorationDropThreshold: number;
  weightAdherence: number;
  weightDrawdown: number;
  weightConsistency: number;
  weightPatterns: number;
}

export const DEFAULT_SCORING_MODEL: ScoringModelConfig = {
  reviewThreshold: 55,
  suspendThreshold: 35,
  deteriorationDropThreshold: 8,
  weightAdherence: 30,
  weightDrawdown: 25,
  weightConsistency: 25,
  weightPatterns: 20,
};

export type RiskBand = "critical" | "high" | "watch" | "healthy";
export type RoutingRecommendation =
  | "a_book_stp"
  | "b_book_standard"
  | "watch_cap_1pct"
  | "restrict_review";

export type ManualOverrideKind =
  | "watchlist"
  | "force_a_book"
  | "risk_cap_1pct"
  | "cleared_exception";

export interface TraderManualOverride {
  kind: ManualOverrideKind;
  reason: string;
  actor: string;
  atIso: string;
}

export interface TraderRiskContext {
  openBreachCount: number;
  openCriticalBreachCount: number;
  totalBreachCount: number;
  amlHoldActive: boolean;
  activeRiskCaseCount: number;
  clusterHitCount: number;
  pendingPayoutUsd: number;
  override?: TraderManualOverride | null;
}

export interface ScoredTraderRecord {
  trader: Trader;
  adherence: number;
  drawdown: number;
  consistency: number;
  patterns: number;
  composite: number;
  band: RiskBand;
  trend: number[];
  drop7d: number;
  isDeteriorating: boolean;
  openBreachCount: number;
  totalBreachCount: number;
  amlHoldActive: boolean;
  activeRiskCaseCount: number;
  clusterHitCount: number;
  pendingPayoutUsd: number;
  routingRecommendation: RoutingRecommendation;
  routingLabel: string;
  drivers: string[];
  override: TraderManualOverride | null;
}

export interface BandDistributionRow {
  band: RiskBand;
  label: string;
  traderCount: number;
  sharePct: number;
  allocatedCapitalUsd: number;
  fundedCapitalUsd: number;
}

export const ROUTING_LABEL: Record<RoutingRecommendation, string> = {
  a_book_stp: "A-Book STP",
  b_book_standard: "B-Book Standard",
  watch_cap_1pct: "Watch / 1% Cap",
  restrict_review: "Restrict / Review",
};

export const OVERRIDE_LABEL: Record<ManualOverrideKind, string> = {
  watchlist: "Manual Watchlist",
  force_a_book: "Force A-Book",
  risk_cap_1pct: "1% Risk Cap",
  cleared_exception: "Cleared Exception",
};

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

function clamp(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function scoreTraderWithContext(
  trader: Trader,
  ctx: TraderRiskContext,
  config: ScoringModelConfig,
): ScoredTraderRecord {
  const drivers: string[] = [];

  // 1. Rule Adherence (breach history, AML hold, active risk cases, status)
  const openWarningBreaches = Math.max(
    0,
    ctx.openBreachCount - ctx.openCriticalBreachCount,
  );
  const resolvedBreaches = Math.max(0, ctx.totalBreachCount - ctx.openBreachCount);

  let adherence =
    100 -
    ctx.openCriticalBreachCount * 25 -
    openWarningBreaches * 10 -
    resolvedBreaches * 3 -
    (ctx.amlHoldActive ? 25 : 0) -
    ctx.activeRiskCaseCount * 10;

  if (ctx.openCriticalBreachCount > 0) {
    drivers.push(
      `${ctx.openCriticalBreachCount} open critical breach${ctx.openCriticalBreachCount === 1 ? "" : "es"}`,
    );
  }
  if (openWarningBreaches > 0) {
    drivers.push(
      `${openWarningBreaches} open warning breach${openWarningBreaches === 1 ? "" : "es"}`,
    );
  }
  if (ctx.amlHoldActive) {
    drivers.push("Active AML payout hold");
  }
  if (ctx.activeRiskCaseCount > 0) {
    drivers.push(
      `${ctx.activeRiskCaseCount} active risk case${ctx.activeRiskCaseCount === 1 ? "" : "s"}`,
    );
  }
  if (trader.status === "breached") {
    adherence = Math.min(adherence, 40);
    drivers.push("Account status: breached");
  }
  if (trader.status === "suspended") {
    adherence = Math.min(adherence, 30);
    drivers.push("Account status: suspended");
  }
  adherence = clamp(adherence);

  // 2. Drawdown Behavior (equity vs balance)
  const ddPct = Math.max(
    0,
    ((trader.accountBalance - trader.equity) / Math.max(1, trader.accountBalance)) * 100,
  );
  const drawdown = clamp(100 - ddPct * 5);
  if (ddPct >= 3) {
    drivers.push(`Drawdown ${ddPct.toFixed(1)}% below balance`);
  }

  // 3. Consistency (win rate scaled against realistic 55% ceiling)
  const consistency = clamp((trader.winRate / 55) * 100);
  if (trader.winRate < 40) {
    drivers.push(`Low win rate (${trader.winRate.toFixed(1)}%)`);
  }

  // 4. Trading Patterns (deterministic behavioral flags + churn + collusion clusters)
  let baseFlags = hashStr(trader.id + "|patterns") % 3;
  if (trader.trades > 200 && trader.totalPnl < 0) {
    baseFlags += 1;
    drivers.push(`High churn with negative P&L (${trader.trades} trades)`);
  }
  const patterns = clamp(100 - baseFlags * 18 - ctx.clusterHitCount * 20);
  if (ctx.clusterHitCount > 0) {
    drivers.push(
      `Part of ${ctx.clusterHitCount} collusion cluster${ctx.clusterHitCount === 1 ? "" : "s"}`,
    );
  }

  // Normalized composite weights
  const totalWeight =
    Math.max(0, config.weightAdherence) +
    Math.max(0, config.weightDrawdown) +
    Math.max(0, config.weightConsistency) +
    Math.max(0, config.weightPatterns);
  const wA = totalWeight > 0 ? Math.max(0, config.weightAdherence) / totalWeight : 0.25;
  const wD = totalWeight > 0 ? Math.max(0, config.weightDrawdown) / totalWeight : 0.25;
  const wC = totalWeight > 0 ? Math.max(0, config.weightConsistency) / totalWeight : 0.25;
  const wP = totalWeight > 0 ? Math.max(0, config.weightPatterns) / totalWeight : 0.25;

  const composite = clamp(
    adherence * wA + drawdown * wD + consistency * wC + patterns * wP,
  );

  // Deterministic 7-day trend ending at today's composite
  const h = hashStr(trader.id + "|trend");
  const trend = Array.from({ length: 7 }, (_, i) =>
    clamp(composite + ((h >> (i * 2)) % 17) - 8),
  );
  trend[6] = composite;
  const drop7d = trend[0] - trend[6];
  const isDeteriorating = drop7d >= config.deteriorationDropThreshold;
  if (isDeteriorating) {
    drivers.push(`7d score dropped ${drop7d} pts`);
  }

  const band: RiskBand =
    composite < config.suspendThreshold
      ? "critical"
      : composite < config.reviewThreshold
        ? "high"
        : composite < config.reviewThreshold + 15
          ? "watch"
          : "healthy";

  const override = ctx.override ?? null;
  let routingRecommendation: RoutingRecommendation;
  if (override?.kind === "force_a_book") {
    routingRecommendation = "a_book_stp";
  } else if (override?.kind === "risk_cap_1pct") {
    routingRecommendation = "watch_cap_1pct";
  } else if (override?.kind === "cleared_exception" && band !== "critical" && !ctx.amlHoldActive) {
    routingRecommendation = "b_book_standard";
  } else if (ctx.amlHoldActive || band === "critical" || ctx.clusterHitCount > 0) {
    routingRecommendation = "restrict_review";
  } else if (
    band === "healthy" &&
    trader.challengePhase === "funded" &&
    trader.totalPnl > 0
  ) {
    routingRecommendation = "a_book_stp";
  } else if (band === "high" || isDeteriorating) {
    routingRecommendation = "watch_cap_1pct";
  } else {
    routingRecommendation = "b_book_standard";
  }

  return {
    trader,
    adherence,
    drawdown,
    consistency,
    patterns,
    composite,
    band,
    trend,
    drop7d,
    isDeteriorating,
    openBreachCount: ctx.openBreachCount,
    totalBreachCount: ctx.totalBreachCount,
    amlHoldActive: ctx.amlHoldActive,
    activeRiskCaseCount: ctx.activeRiskCaseCount,
    clusterHitCount: ctx.clusterHitCount,
    pendingPayoutUsd: Math.round(ctx.pendingPayoutUsd),
    routingRecommendation,
    routingLabel: ROUTING_LABEL[routingRecommendation],
    drivers,
    override,
  };
}

export function computeFleetBandDistribution(
  scored: ScoredTraderRecord[],
): BandDistributionRow[] {
  const total = scored.length;
  const order: Array<{ band: RiskBand; label: string }> = [
    { band: "critical", label: "Critical" },
    { band: "high", label: "High Risk" },
    { band: "watch", label: "Watch" },
    { band: "healthy", label: "Healthy" },
  ];

  return order.map(({ band, label }) => {
    const subset = scored.filter((s) => s.band === band);
    const allocatedCapitalUsd = Math.round(
      subset.reduce((sum, s) => sum + s.trader.accountBalance, 0),
    );
    const fundedCapitalUsd = Math.round(
      subset
        .filter((s) => s.trader.challengePhase === "funded")
        .reduce((sum, s) => sum + s.trader.accountBalance, 0),
    );
    const sharePct =
      total > 0 ? Number(((subset.length / total) * 100).toFixed(1)) : 0;
    return {
      band,
      label,
      traderCount: subset.length,
      sharePct,
      allocatedCapitalUsd,
      fundedCapitalUsd,
    };
  });
}

export function validateScoringModelConfig(
  config: ScoringModelConfig,
): string | null {
  if (
    !Number.isFinite(config.suspendThreshold) ||
    !Number.isFinite(config.reviewThreshold) ||
    config.suspendThreshold < 0 ||
    config.reviewThreshold > 95
  ) {
    return "Thresholds must be between 0 and 95.";
  }
  if (config.reviewThreshold - config.suspendThreshold < 5) {
    return "Review threshold must be at least 5 points above Suspend threshold.";
  }
  if (
    !Number.isFinite(config.deteriorationDropThreshold) ||
    config.deteriorationDropThreshold < 1
  ) {
    return "Deterioration drop alert must be at least 1 point.";
  }
  const weightSum =
    Math.max(0, config.weightAdherence) +
    Math.max(0, config.weightDrawdown) +
    Math.max(0, config.weightConsistency) +
    Math.max(0, config.weightPatterns);
  if (weightSum <= 0) {
    return "Dimension weights must sum to greater than zero.";
  }
  return null;
}

export function validateOverrideRationale(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length === 0) {
    return "An audit rationale is required for a manual risk override.";
  }
  if (trimmed.length < 8) {
    return "Audit rationale must be at least 8 characters.";
  }
  return null;
}

export function buildTraderRiskCsvRows(
  scored: ScoredTraderRecord[],
  config: ScoringModelConfig,
): Record<string, string | number>[] {
  return scored.map((s) => ({
    traderId: s.trader.id,
    traderName: s.trader.name,
    country: s.trader.country,
    phase: s.trader.challengePhase ?? "none",
    status: s.trader.status,
    compositeScore: s.composite,
    band: s.band,
    adherence: s.adherence,
    drawdown: s.drawdown,
    consistency: s.consistency,
    patterns: s.patterns,
    drop7d: s.drop7d,
    deteriorating: s.isDeteriorating ? "YES" : "NO",
    openBreaches: s.openBreachCount,
    amlHold: s.amlHoldActive ? "YES" : "NO",
    activeRiskCases: s.activeRiskCaseCount,
    collusionClusters: s.clusterHitCount,
    pendingPayoutUsd: s.pendingPayoutUsd,
    accountBalanceUsd: s.trader.accountBalance,
    equityUsd: s.trader.equity,
    totalPnlUsd: s.trader.totalPnl,
    routingRecommendation: s.routingLabel,
    manualOverride: s.override ? OVERRIDE_LABEL[s.override.kind] : "",
    drivers: s.drivers.join(" | "),
    reviewCutoff: config.reviewThreshold,
    suspendCutoff: config.suspendThreshold,
  }));
}
