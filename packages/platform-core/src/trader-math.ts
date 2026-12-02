/**
 * Trader Dashboard Domain Math & Analytics Engine
 *
 * Pure deterministic calculations shared by apps/trader and apps/prop-admin
 * self-service views:
 *   1. Position size, dollar risk, R:R projections & drawdown headroom guard
 *   2. Daily & trailing/static drawdown floor & remaining buffer math
 *   3. Trade performance aggregation (expectancy, profit factor, R-multiple,
 *      long/short split, session & symbol breakdown)
 *   4. Funded account scaling-plan milestone progression
 *   5. Economic calendar prop-firm restricted-window blackout checks
 */

export interface PositionRiskInput {
  accountBalance: number;
  riskPct: number;
  stopLossPips: number;
  pipValuePerLot: number;
  contractSizeUsd?: number;
  leverage?: number;
  dailyRemainingUsd?: number;
  maxDrawdownRemainingUsd?: number;
}

export interface PositionRiskOutput {
  riskAmountUsd: number;
  recommendedLots: number;
  miniLots: number;
  microLots: number;
  estimatedMarginUsd: number;
  tp1ProfitUsd: number;
  tp2ProfitUsd: number;
  tp3ProfitUsd: number;
  pctOfDailyRemaining: number;
  pctOfMaxDdRemaining: number;
  riskLevel: "safe" | "elevated" | "breach-risk";
  warningText?: string;
}

export function calculatePositionRisk(input: PositionRiskInput): PositionRiskOutput {
  const balance = Math.max(0, Number(input.accountBalance) || 0);
  const riskPct = Math.max(0, Math.min(25, Number(input.riskPct) || 0));
  const slPips = Math.max(0.1, Number(input.stopLossPips) || 1);
  const pipValue = Math.max(0.01, Number(input.pipValuePerLot) || 10);
  const leverage = Math.max(1, Number(input.leverage) || 100);
  const contractNotional = Math.max(1000, Number(input.contractSizeUsd) || 100_000);

  const riskAmountUsd = Number(((balance * riskPct) / 100).toFixed(2));
  const rawLots = riskAmountUsd / (slPips * pipValue);
  const recommendedLots = Math.max(0.01, Number(rawLots.toFixed(2)));
  const miniLots = Number((recommendedLots * 10).toFixed(1));
  const microLots = Math.round(recommendedLots * 100);
  const estimatedMarginUsd = Number(((recommendedLots * contractNotional) / leverage).toFixed(2));

  const dailyRem = input.dailyRemainingUsd ?? balance * 0.05;
  const maxRem = input.maxDrawdownRemainingUsd ?? balance * 0.1;

  const pctOfDailyRemaining =
    dailyRem > 0 ? Number(((riskAmountUsd / dailyRem) * 100).toFixed(1)) : 100;
  const pctOfMaxDdRemaining =
    maxRem > 0 ? Number(((riskAmountUsd / maxRem) * 100).toFixed(1)) : 100;

  let riskLevel: PositionRiskOutput["riskLevel"] = "safe";
  let warningText: string | undefined;

  if (dailyRem <= 0 || riskAmountUsd >= dailyRem || riskAmountUsd >= maxRem) {
    riskLevel = "breach-risk";
    warningText =
      "A full stop-out on this trade would immediately breach your remaining drawdown buffer.";
  } else if (pctOfDailyRemaining > 40 || riskPct > 2) {
    riskLevel = "elevated";
    warningText = `Risking ${pctOfDailyRemaining}% of today's remaining daily loss allowance.`;
  }

  return {
    riskAmountUsd,
    recommendedLots,
    miniLots,
    microLots,
    estimatedMarginUsd,
    tp1ProfitUsd: Number((riskAmountUsd * 1).toFixed(2)),
    tp2ProfitUsd: Number((riskAmountUsd * 2).toFixed(2)),
    tp3ProfitUsd: Number((riskAmountUsd * 3).toFixed(2)),
    pctOfDailyRemaining,
    pctOfMaxDdRemaining,
    riskLevel,
    warningText,
  };
}

export interface DrawdownHeadroomInput {
  startingBalance: number;
  balance: number;
  equity: number;
  dailyStartEquity: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  profitTargetPct?: number;
  trailingDrawdown?: boolean;
  highWaterMarkEquity?: number;
}

export interface DrawdownHeadroomOutput {
  dailyLossLimitUsd: number;
  dailyFloorEquity: number;
  dailyBufferUsd: number;
  dailyUsedPct: number;
  maxLossLimitUsd: number;
  maxFloorEquity: number;
  maxBufferUsd: number;
  maxUsedPct: number;
  profitTargetUsd: number;
  profitProgressPct: number;
  overallStatus: "nominal" | "caution" | "critical";
}

export function computeDrawdownHeadroom(
  input: DrawdownHeadroomInput,
): DrawdownHeadroomOutput {
  const startBal = Math.max(1, input.startingBalance);
  const dailyBase = Math.max(1, input.dailyStartEquity || input.balance);
  const dailyLimitUsd = Number(((dailyBase * input.maxDailyLossPct) / 100).toFixed(2));
  const dailyFloorEquity = Number((dailyBase - dailyLimitUsd).toFixed(2));
  const dailyUsedUsd = Math.max(0, dailyBase - input.equity);
  const dailyBufferUsd = Math.max(0, Number((input.equity - dailyFloorEquity).toFixed(2)));
  const dailyUsedPct = Number(
    Math.min(100, Math.max(0, (dailyUsedUsd / Math.max(1, dailyLimitUsd)) * 100)).toFixed(1),
  );

  const maxAnchor = input.trailingDrawdown
    ? Math.max(startBal, input.highWaterMarkEquity ?? input.equity, input.balance)
    : startBal;
  const maxLimitUsd = Number(((startBal * input.maxDrawdownPct) / 100).toFixed(2));
  const maxFloorEquity = Number((maxAnchor - maxLimitUsd).toFixed(2));
  const maxUsedUsd = Math.max(0, maxAnchor - input.equity);
  const maxBufferUsd = Math.max(0, Number((input.equity - maxFloorEquity).toFixed(2)));
  const maxUsedPct = Number(
    Math.min(100, Math.max(0, (maxUsedUsd / Math.max(1, maxLimitUsd)) * 100)).toFixed(1),
  );

  const targetPct = input.profitTargetPct ?? 0;
  const profitTargetUsd = Number(((startBal * targetPct) / 100).toFixed(2));
  const netGainUsd = input.equity - startBal;
  const profitProgressPct =
    profitTargetUsd > 0
      ? Number(Math.min(100, Math.max(0, (netGainUsd / profitTargetUsd) * 100)).toFixed(1))
      : 100;

  let overallStatus: DrawdownHeadroomOutput["overallStatus"] = "nominal";
  if (dailyUsedPct >= 75 || maxUsedPct >= 75) {
    overallStatus = "critical";
  } else if (dailyUsedPct >= 45 || maxUsedPct >= 45) {
    overallStatus = "caution";
  }

  return {
    dailyLossLimitUsd: dailyLimitUsd,
    dailyFloorEquity,
    dailyBufferUsd,
    dailyUsedPct,
    maxLossLimitUsd: maxLimitUsd,
    maxFloorEquity,
    maxBufferUsd,
    maxUsedPct,
    profitTargetUsd,
    profitProgressPct,
    overallStatus,
  };
}

export interface TraderTradeRecord {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  netPnl: number;
  rMultiple?: number;
  durationMins?: number;
  session?: "London" | "New York" | "Asian" | "Overlap";
  closedAt: string;
}

export interface SymbolBreakdownItem {
  symbol: string;
  trades: number;
  wins: number;
  winRatePct: number;
  netPnl: number;
}

export interface SessionBreakdownItem {
  session: string;
  trades: number;
  winRatePct: number;
  netPnl: number;
}

export interface TradePerformanceSummary {
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  netPnlUsd: number;
  profitFactor: number;
  expectancyUsd: number;
  avgWinUsd: number;
  avgLossUsd: number;
  largestWinUsd: number;
  largestLossUsd: number;
  avgRMultiple: number;
  avgDurationMins: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  longWinRatePct: number;
  shortWinRatePct: number;
  longPnlUsd: number;
  shortPnlUsd: number;
  bySymbol: SymbolBreakdownItem[];
  bySession: SessionBreakdownItem[];
}

export function summarizeTradePerformance(
  trades: readonly TraderTradeRecord[],
): TradePerformanceSummary {
  if (trades.length === 0) {
    return {
      totalTrades: 0,
      wins: 0,
      losses: 0,
      winRatePct: 0,
      netPnlUsd: 0,
      profitFactor: 0,
      expectancyUsd: 0,
      avgWinUsd: 0,
      avgLossUsd: 0,
      largestWinUsd: 0,
      largestLossUsd: 0,
      avgRMultiple: 0,
      avgDurationMins: 0,
      maxConsecutiveWins: 0,
      maxConsecutiveLosses: 0,
      longWinRatePct: 0,
      shortWinRatePct: 0,
      longPnlUsd: 0,
      shortPnlUsd: 0,
      bySymbol: [],
      bySession: [],
    };
  }

  let wins = 0;
  let losses = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let largestWinUsd = 0;
  let largestLossUsd = 0;
  let rSum = 0;
  let rCount = 0;
  let durSum = 0;
  let durCount = 0;

  let curWinStreak = 0;
  let curLossStreak = 0;
  let maxWinStreak = 0;
  let maxLossStreak = 0;

  let longTrades = 0;
  let longWins = 0;
  let longPnl = 0;
  let shortTrades = 0;
  let shortWins = 0;
  let shortPnl = 0;

  const symMap = new Map<string, { trades: number; wins: number; netPnl: number }>();
  const sessMap = new Map<string, { trades: number; wins: number; netPnl: number }>();

  const ordered = [...trades].sort(
    (a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt),
  );

  for (const t of ordered) {
    if (t.netPnl >= 0) {
      wins += 1;
      grossProfit += t.netPnl;
      if (t.netPnl > largestWinUsd) largestWinUsd = t.netPnl;
      curWinStreak += 1;
      curLossStreak = 0;
      if (curWinStreak > maxWinStreak) maxWinStreak = curWinStreak;
    } else {
      losses += 1;
      grossLoss += Math.abs(t.netPnl);
      if (t.netPnl < largestLossUsd) largestLossUsd = t.netPnl;
      curLossStreak += 1;
      curWinStreak = 0;
      if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak;
    }

    if (typeof t.rMultiple === "number") {
      rSum += t.rMultiple;
      rCount += 1;
    }
    if (typeof t.durationMins === "number") {
      durSum += t.durationMins;
      durCount += 1;
    }

    if (t.side === "BUY") {
      longTrades += 1;
      if (t.netPnl >= 0) longWins += 1;
      longPnl += t.netPnl;
    } else {
      shortTrades += 1;
      if (t.netPnl >= 0) shortWins += 1;
      shortPnl += t.netPnl;
    }

    const sym = symMap.get(t.symbol) ?? { trades: 0, wins: 0, netPnl: 0 };
    sym.trades += 1;
    if (t.netPnl >= 0) sym.wins += 1;
    sym.netPnl += t.netPnl;
    symMap.set(t.symbol, sym);

    const sessionName = t.session ?? "New York";
    const sess = sessMap.get(sessionName) ?? { trades: 0, wins: 0, netPnl: 0 };
    sess.trades += 1;
    if (t.netPnl >= 0) sess.wins += 1;
    sess.netPnl += t.netPnl;
    sessMap.set(sessionName, sess);
  }

  const totalTrades = ordered.length;
  const netPnlUsd = Number((grossProfit - grossLoss).toFixed(2));
  const winRatePct = Number(((wins / totalTrades) * 100).toFixed(1));
  const avgWinUsd = wins > 0 ? Number((grossProfit / wins).toFixed(2)) : 0;
  const avgLossUsd = losses > 0 ? Number((-(grossLoss / losses)).toFixed(2)) : 0;
  const profitFactor =
    grossLoss > 0
      ? Number((grossProfit / grossLoss).toFixed(2))
      : grossProfit > 0
        ? 9.99
        : 0;
  const expectancyUsd = Number((netPnlUsd / totalTrades).toFixed(2));

  return {
    totalTrades,
    wins,
    losses,
    winRatePct,
    netPnlUsd,
    profitFactor,
    expectancyUsd,
    avgWinUsd,
    avgLossUsd,
    largestWinUsd: Number(largestWinUsd.toFixed(2)),
    largestLossUsd: Number(largestLossUsd.toFixed(2)),
    avgRMultiple: rCount > 0 ? Number((rSum / rCount).toFixed(2)) : 0,
    avgDurationMins: durCount > 0 ? Math.round(durSum / durCount) : 0,
    maxConsecutiveWins: maxWinStreak,
    maxConsecutiveLosses: maxLossStreak,
    longWinRatePct: longTrades > 0 ? Number(((longWins / longTrades) * 100).toFixed(1)) : 0,
    shortWinRatePct: shortTrades > 0 ? Number(((shortWins / shortTrades) * 100).toFixed(1)) : 0,
    longPnlUsd: Number(longPnl.toFixed(2)),
    shortPnlUsd: Number(shortPnl.toFixed(2)),
    bySymbol: Array.from(symMap.entries())
      .map(([symbol, s]) => ({
        symbol,
        trades: s.trades,
        wins: s.wins,
        winRatePct: Number(((s.wins / s.trades) * 100).toFixed(1)),
        netPnl: Number(s.netPnl.toFixed(2)),
      }))
      .sort((a, b) => b.netPnl - a.netPnl),
    bySession: Array.from(sessMap.entries()).map(([session, s]) => ({
      session,
      trades: s.trades,
      winRatePct: Number(((s.wins / s.trades) * 100).toFixed(1)),
      netPnl: Number(s.netPnl.toFixed(2)),
    })),
  };
}

export interface ScalingTierSpec {
  level: number;
  name: string;
  multiplier: number;
  profitSplitPct: number;
  requiredReturnPct: number;
  requiredPayouts: number;
  payoutCadenceDays: number;
}

export const DEFAULT_SCALING_TIERS: readonly ScalingTierSpec[] = [
  { level: 0, name: "Funded Base", multiplier: 1.0, profitSplitPct: 80, requiredReturnPct: 0, requiredPayouts: 0, payoutCadenceDays: 14 },
  { level: 1, name: "Scale Tier 1", multiplier: 1.25, profitSplitPct: 85, requiredReturnPct: 10, requiredPayouts: 2, payoutCadenceDays: 14 },
  { level: 2, name: "Scale Tier 2", multiplier: 1.6, profitSplitPct: 90, requiredReturnPct: 20, requiredPayouts: 4, payoutCadenceDays: 10 },
  { level: 3, name: "Prime Elite", multiplier: 2.0, profitSplitPct: 90, requiredReturnPct: 35, requiredPayouts: 6, payoutCadenceDays: 7 },
];

export interface ScalingMilestoneState {
  currentTier: ScalingTierSpec;
  nextTier: ScalingTierSpec | null;
  currentCapitalUsd: number;
  nextCapitalUsd: number | null;
  returnGapPct: number;
  payoutsGap: number;
  progressPct: number;
  eligibleForUpgrade: boolean;
}

export function resolveScalingMilestone(input: {
  baseCapitalUsd: number;
  cumulativeReturnPct: number;
  completedPayouts: number;
}): ScalingMilestoneState {
  const base = Math.max(1000, input.baseCapitalUsd);
  let current = DEFAULT_SCALING_TIERS[0];
  for (const tier of DEFAULT_SCALING_TIERS) {
    if (
      input.cumulativeReturnPct >= tier.requiredReturnPct &&
      input.completedPayouts >= tier.requiredPayouts
    ) {
      current = tier;
    }
  }
  const idx = DEFAULT_SCALING_TIERS.findIndex((t) => t.level === current.level);
  const next = DEFAULT_SCALING_TIERS[idx + 1] ?? null;

  if (!next) {
    return {
      currentTier: current,
      nextTier: null,
      currentCapitalUsd: Math.round(base * current.multiplier),
      nextCapitalUsd: null,
      returnGapPct: 0,
      payoutsGap: 0,
      progressPct: 100,
      eligibleForUpgrade: false,
    };
  }

  const retSpan = Math.max(1, next.requiredReturnPct - current.requiredReturnPct);
  const retProg = Math.min(1, Math.max(0, (input.cumulativeReturnPct - current.requiredReturnPct) / retSpan));
  const paySpan = Math.max(1, next.requiredPayouts - current.requiredPayouts);
  const payProg = Math.min(1, Math.max(0, (input.completedPayouts - current.requiredPayouts) / paySpan));
  const progressPct = Math.round(((retProg + payProg) / 2) * 100);

  const returnGapPct = Math.max(0, Number((next.requiredReturnPct - input.cumulativeReturnPct).toFixed(1)));
  const payoutsGap = Math.max(0, next.requiredPayouts - input.completedPayouts);

  return {
    currentTier: current,
    nextTier: next,
    currentCapitalUsd: Math.round(base * current.multiplier),
    nextCapitalUsd: Math.round(base * next.multiplier),
    returnGapPct,
    payoutsGap,
    progressPct,
    eligibleForUpgrade: returnGapPct === 0 && payoutsGap === 0,
  };
}

export interface EconomicEventNotice {
  id: string;
  title: string;
  currency: string;
  impact: "high" | "medium" | "low";
  minutesUntil: number;
}

export function evaluateNewsBlackout(
  events: readonly EconomicEventNotice[],
  windowMinutes = 5,
): {
  restrictedActive: boolean;
  activeEvent: EconomicEventNotice | null;
  upcomingHighImpact: EconomicEventNotice[];
} {
  const high = events.filter((e) => e.impact === "high");
  const activeEvent =
    high.find((e) => Math.abs(e.minutesUntil) <= windowMinutes) ?? null;
  const upcomingHighImpact = high
    .filter((e) => e.minutesUntil > windowMinutes && e.minutesUntil <= 120)
    .sort((a, b) => a.minutesUntil - b.minutesUntil);

  return {
    restrictedActive: activeEvent !== null,
    activeEvent,
    upcomingHighImpact,
  };
}
