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
  setupTag?: string;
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

export interface ChallengeSimulationInput {
  accountSizeUsd: number;
  winRatePct: number;
  rewardToRisk: number;
  riskPerTradePct: number;
  profitTargetPct: number;
  maxDrawdownPct: number;
  maxDailyLossPct: number;
  tradesPerDay: number;
  plannedTrades: number;
}

export interface ChallengeSimulationPoint {
  trade: number;
  expectedEquity: number;
  optimisticEquity: number;
  conservativeEquity: number;
}

export interface ChallengeSimulationOutput {
  expectancyR: number;
  expectedTradesToTarget: number | null;
  expectedTradingDays: number | null;
  maxLossStreakBeforeMaxDd: number;
  maxLossStreakBeforeDailyStop: number;
  passProbabilityPct: number;
  breachRiskRating: "low" | "moderate" | "high";
  projectedFinalEquity: number;
  series: ChallengeSimulationPoint[];
}

export function simulateChallengeTrajectory(
  input: ChallengeSimulationInput,
): ChallengeSimulationOutput {
  const accountSize = Math.max(1000, Number(input.accountSizeUsd) || 100_000);
  const winRate = Math.min(0.95, Math.max(0.05, (Number(input.winRatePct) || 50) / 100));
  const rr = Math.min(10, Math.max(0.25, Number(input.rewardToRisk) || 2));
  const riskPct = Math.min(10, Math.max(0.1, Number(input.riskPerTradePct) || 0.75));
  const targetPct = Math.min(30, Math.max(1, Number(input.profitTargetPct) || 8));
  const maxDdPct = Math.min(25, Math.max(1, Number(input.maxDrawdownPct) || 10));
  const dailyPct = Math.min(15, Math.max(0.5, Number(input.maxDailyLossPct) || 5));
  const tradesPerDay = Math.min(20, Math.max(1, Math.round(Number(input.tradesPerDay) || 2)));
  const plannedTrades = Math.min(120, Math.max(10, Math.round(Number(input.plannedTrades) || 40)));

  const expectancyR = Number((winRate * rr - (1 - winRate)).toFixed(3));
  const expectedGainPctPerTrade = expectancyR * riskPct;
  const expectedTradesToTarget =
    expectedGainPctPerTrade > 0
      ? Math.ceil(targetPct / expectedGainPctPerTrade)
      : null;
  const expectedTradingDays =
    expectedTradesToTarget !== null
      ? Math.ceil(expectedTradesToTarget / tradesPerDay)
      : null;

  const maxLossStreakBeforeMaxDd = Math.max(1, Math.floor(maxDdPct / riskPct));
  const maxLossStreakBeforeDailyStop = Math.max(1, Math.floor(dailyPct / riskPct));

  // Analytical pass probability heuristic anchored by expectancy, risk/DD buffer ratio, and daily cushion
  const ddSafetyRatio = maxDdPct / riskPct;
  const targetDistanceR = targetPct / riskPct;
  const rawScore =
    expectancyR <= 0
      ? Math.max(4, Math.round(18 + expectancyR * 25))
      : Math.min(
          94,
          Math.max(
            12,
            Math.round(
              50 +
                expectancyR * 42 +
                Math.min(18, (ddSafetyRatio - 4) * 1.4) -
                Math.max(0, targetDistanceR - 12) * 0.8,
            ),
          ),
        );

  let breachRiskRating: ChallengeSimulationOutput["breachRiskRating"] = "low";
  if (maxLossStreakBeforeDailyStop <= 2 || expectancyR <= 0.05 || riskPct >= 2.0) {
    breachRiskRating = "high";
  } else if (maxLossStreakBeforeDailyStop <= 4 || riskPct >= 1.25) {
    breachRiskRating = "moderate";
  }

  const riskUsd = (accountSize * riskPct) / 100;
  const winUsd = riskUsd * rr;
  const series: ChallengeSimulationPoint[] = [
    {
      trade: 0,
      expectedEquity: accountSize,
      optimisticEquity: accountSize,
      conservativeEquity: accountSize,
    },
  ];

  // Deterministic pseudo-realistic outcome curves using fractional accumulator
  let expectedEq = accountSize;
  let optEq = accountSize;
  let consEq = accountSize;
  const stepPeriod = Math.max(2, Math.round(1 / Math.max(0.1, winRate)));

  for (let i = 1; i <= plannedTrades; i++) {
    expectedEq += riskUsd * expectancyR;

    const optWin = i % Math.max(2, stepPeriod - 1) !== 0;
    optEq += optWin ? winUsd : -riskUsd;

    const consWin = i % (stepPeriod + 1) === 0;
    consEq += consWin ? winUsd : -riskUsd * 0.75;

    series.push({
      trade: i,
      expectedEquity: Math.round(expectedEq),
      optimisticEquity: Math.round(Math.max(accountSize * (1 - maxDdPct / 100), optEq)),
      conservativeEquity: Math.round(Math.max(accountSize * (1 - maxDdPct / 100), consEq)),
    });
  }

  return {
    expectancyR,
    expectedTradesToTarget,
    expectedTradingDays,
    maxLossStreakBeforeMaxDd,
    maxLossStreakBeforeDailyStop,
    passProbabilityPct: rawScore,
    breachRiskRating,
    projectedFinalEquity: series[series.length - 1]?.expectedEquity ?? accountSize,
    series,
  };
}

export interface InstrumentQuoteSpec {
  symbol: string;
  bid: number;
  ask: number;
  pipValuePerLot: number;
  contractSizeUsd?: number;
}

export function getSymbolPipStep(symbol: string): number {
  const s = symbol.trim().toUpperCase();
  if (s.includes("JPY")) return 0.01;
  if (s === "XAUUSD" || s === "XAGUSD") return 0.1;
  if (s === "NAS100" || s === "US30" || s === "SPX500" || s === "BTCUSD" || s === "ETHUSD") return 1;
  if (/^ES|^NQ|^MES|^MNQ|^YM/.test(s)) return 0.25;
  if (
    s.includes("OIL") ||
    s.includes("WTI") ||
    s.includes("BRENT") ||
    /\s+\d+(?:\.\d+)?[CP]$/.test(s) ||
    ["AAPL", "NVDA", "MSFT", "TSLA", "SPY", "QQQ", "AMD", "META", "AMZN", "GOOGL"].includes(s)
  ) {
    return 0.01;
  }
  return 0.0001;
}

export function getSymbolDecimals(symbol: string): number {
  const s = symbol.trim().toUpperCase();
  if (s.includes("JPY")) return 3;
  if (
    s === "XAUUSD" ||
    s === "BTCUSD" ||
    s.includes("OIL") ||
    s.includes("WTI") ||
    s.includes("BRENT") ||
    /^ES|^NQ|^MES|^MNQ|^YM/.test(s) ||
    /\s+\d+(?:\.\d+)?[CP]$/.test(s) ||
    ["AAPL", "NVDA", "MSFT", "TSLA", "SPY", "QQQ", "AMD", "META", "AMZN", "GOOGL"].includes(s)
  ) {
    return 2;
  }
  if (s === "NAS100" || s === "US30" || s === "SPX500") return 1;
  return 5;
}

export interface SymbolPositionMetrics {
  slPips: number;
  tpPips: number;
  riskUsd: number;
  rewardUsd: number;
  riskRewardRatio: number;
  marginRequiredUsd: number;
  unrealizedPnlUsd: number;
}

export function computePositionMetrics(input: {
  symbol: string;
  side: "BUY" | "SELL";
  lots: number;
  entryPrice: number;
  currentPrice: number;
  stopLoss: number;
  takeProfit: number;
  pipValuePerLot: number;
  contractSizeUsd?: number;
  leverage?: number;
  commissionUsd?: number;
  swapUsd?: number;
}): SymbolPositionMetrics {
  const pipStep = getSymbolPipStep(input.symbol);
  const lots = Math.max(0.01, Number(input.lots) || 0.01);
  const pipValue = Math.max(0.01, Number(input.pipValuePerLot) || 10);
  const leverage = Math.max(1, Number(input.leverage) || 100);
  const contractSize = Math.max(1000, Number(input.contractSizeUsd) || 100_000);

  const rawSlDiff =
    input.stopLoss > 0
      ? input.side === "BUY"
        ? Math.max(0, input.entryPrice - input.stopLoss)
        : Math.max(0, input.stopLoss - input.entryPrice)
      : 0;
  const rawTpDiff =
    input.takeProfit > 0
      ? input.side === "BUY"
        ? Math.max(0, input.takeProfit - input.entryPrice)
        : Math.max(0, input.entryPrice - input.takeProfit)
      : 0;

  const slPips = Number((rawSlDiff / pipStep).toFixed(1));
  const tpPips = Number((rawTpDiff / pipStep).toFixed(1));
  const riskUsd = Number((slPips * lots * pipValue).toFixed(2));
  const rewardUsd = Number((tpPips * lots * pipValue).toFixed(2));
  const riskRewardRatio = riskUsd > 0 ? Number((rewardUsd / riskUsd).toFixed(2)) : 0;
  const marginRequiredUsd = Number(((lots * contractSize) / leverage).toFixed(2));

  const signedPips =
    ((input.currentPrice - input.entryPrice) / pipStep) * (input.side === "BUY" ? 1 : -1);
  const grossPnl = signedPips * lots * pipValue;
  const unrealizedPnlUsd = Number(
    (grossPnl + (input.commissionUsd ?? 0) + (input.swapUsd ?? 0)).toFixed(2),
  );

  return {
    slPips,
    tpPips,
    riskUsd,
    rewardUsd,
    riskRewardRatio,
    marginRequiredUsd,
    unrealizedPnlUsd,
  };
}

export interface ConsistencyRuleOutput {
  totalPositiveProfitUsd: number;
  bestDayDate: string | null;
  bestDayPnlUsd: number;
  bestDaySharePct: number;
  maxAllowedSharePct: number;
  passesRule: boolean;
  additionalProfitNeededUsd: number;
}

export function evaluateConsistencyRule(
  trades: readonly TraderTradeRecord[],
  maxAllowedSharePct = 45,
): ConsistencyRuleOutput {
  const byDay = new Map<string, number>();
  for (const t of trades) {
    const day = t.closedAt.slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + t.netPnl);
  }

  let bestDayDate: string | null = null;
  let bestDayPnlUsd = 0;
  let totalNet = 0;

  for (const [day, pnl] of byDay.entries()) {
    totalNet += pnl;
    if (pnl > bestDayPnlUsd) {
      bestDayPnlUsd = pnl;
      bestDayDate = day;
    }
  }

  const totalPositiveProfitUsd = Number(Math.max(0, totalNet).toFixed(2));
  bestDayPnlUsd = Number(bestDayPnlUsd.toFixed(2));

  if (totalPositiveProfitUsd <= 0 || bestDayPnlUsd <= 0) {
    return {
      totalPositiveProfitUsd,
      bestDayDate,
      bestDayPnlUsd,
      bestDaySharePct: 0,
      maxAllowedSharePct,
      passesRule: true,
      additionalProfitNeededUsd: 0,
    };
  }

  const bestDaySharePct = Number(
    Math.min(100, (bestDayPnlUsd / totalPositiveProfitUsd) * 100).toFixed(1),
  );
  const passesRule = bestDaySharePct <= maxAllowedSharePct;
  const requiredTotalForRule = bestDayPnlUsd / (maxAllowedSharePct / 100);
  const additionalProfitNeededUsd = passesRule
    ? 0
    : Number(Math.max(0, requiredTotalForRule - totalPositiveProfitUsd).toFixed(2));

  return {
    totalPositiveProfitUsd,
    bestDayDate,
    bestDayPnlUsd,
    bestDaySharePct,
    maxAllowedSharePct,
    passesRule,
    additionalProfitNeededUsd,
  };
}

export interface PhasePromotionCheck {
  eligible: boolean;
  targetEquityUsd: number;
  profitRemainingUsd: number;
  daysRemaining: number;
  reason: string;
}

export function evaluatePhasePromotion(input: {
  phase: string;
  status: string;
  startingBalance: number;
  balance: number;
  equity: number;
  profitTargetPct: number;
  tradingDaysCompleted: number;
  minTradingDays: number;
  openPositionsCount: number;
}): PhasePromotionCheck {
  if (input.phase !== "phase_1" && input.phase !== "phase_2") {
    return {
      eligible: false,
      targetEquityUsd: input.startingBalance,
      profitRemainingUsd: 0,
      daysRemaining: 0,
      reason: "Account is not in an evaluation phase.",
    };
  }
  const targetEquityUsd = Number(
    (input.startingBalance * (1 + input.profitTargetPct / 100)).toFixed(2),
  );
  const minVal = Math.min(input.balance, input.equity);
  const profitRemainingUsd = Math.max(0, Number((targetEquityUsd - minVal).toFixed(2)));
  const daysRemaining = Math.max(0, input.minTradingDays - input.tradingDaysCompleted);

  if (input.status !== "active") {
    return {
      eligible: false,
      targetEquityUsd,
      profitRemainingUsd,
      daysRemaining,
      reason: "Account is not active.",
    };
  }
  if (profitRemainingUsd > 0) {
    return {
      eligible: false,
      targetEquityUsd,
      profitRemainingUsd,
      daysRemaining,
      reason: `Generate $${profitRemainingUsd.toLocaleString()} more closed & floating profit to reach +${input.profitTargetPct}%.`,
    };
  }
  if (daysRemaining > 0) {
    return {
      eligible: false,
      targetEquityUsd,
      profitRemainingUsd,
      daysRemaining,
      reason: `Complete ${daysRemaining} more trading day(s) to meet minimum requirement.`,
    };
  }
  if (input.openPositionsCount > 0) {
    return {
      eligible: false,
      targetEquityUsd,
      profitRemainingUsd,
      daysRemaining,
      reason: `Close ${input.openPositionsCount} open position(s) before requesting phase upgrade.`,
    };
  }

  return {
    eligible: true,
    targetEquityUsd,
    profitRemainingUsd: 0,
    daysRemaining: 0,
    reason:
      input.phase === "phase_1"
        ? "All Phase 1 objectives met — ready to promote to Phase 2."
        : "All Phase 2 objectives met — ready to promote to Funded Live!",
  };
}

export interface CalendarCell {
  dateKey: string;
  dayNum: number | null;
  pnl: number;
  tradesCount: number;
  winsCount: number;
}

export interface CalendarWeekRow {
  weekIndex: number;
  cells: CalendarCell[];
  weeklyPnl: number;
  weeklyTrades: number;
}

export function buildMonthlyCalendarGrid(
  year: number,
  monthZeroBased: number,
  trades: readonly TraderTradeRecord[],
): {
  monthLabel: string;
  weeks: CalendarWeekRow[];
  monthlyPnl: number;
  tradingDays: number;
  greenDays: number;
  redDays: number;
} {
  const byDay = new Map<string, { pnl: number; count: number; wins: number }>();
  for (const t of trades) {
    const key = t.closedAt.slice(0, 10);
    const cur = byDay.get(key) ?? { pnl: 0, count: 0, wins: 0 };
    cur.pnl += t.netPnl;
    cur.count += 1;
    if (t.netPnl >= 0) cur.wins += 1;
    byDay.set(key, cur);
  }

  const first = new Date(Date.UTC(year, monthZeroBased, 1));
  const daysInMonth = new Date(Date.UTC(year, monthZeroBased + 1, 0)).getUTCDate();
  // Monday-first offset: Sun=0 -> 6, Mon=1 -> 0, ...
  const mondayOffset = (first.getUTCDay() + 6) % 7;

  const flat: CalendarCell[] = [];
  for (let i = 0; i < mondayOffset; i++) {
    flat.push({ dateKey: `pad-start-${i}`, dayNum: null, pnl: 0, tradesCount: 0, winsCount: 0 });
  }

  let monthlyPnl = 0;
  let tradingDays = 0;
  let greenDays = 0;
  let redDays = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${String(monthZeroBased + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const stat = byDay.get(key);
    const pnl = stat ? Number(stat.pnl.toFixed(2)) : 0;
    const tradesCount = stat?.count ?? 0;
    const winsCount = stat?.wins ?? 0;
    if (tradesCount > 0) {
      tradingDays += 1;
      monthlyPnl += pnl;
      if (pnl >= 0) greenDays += 1;
      else redDays += 1;
    }
    flat.push({ dateKey: key, dayNum: d, pnl, tradesCount, winsCount });
  }

  while (flat.length % 7 !== 0) {
    flat.push({
      dateKey: `pad-end-${flat.length}`,
      dayNum: null,
      pnl: 0,
      tradesCount: 0,
      winsCount: 0,
    });
  }

  const weeks: CalendarWeekRow[] = [];
  for (let i = 0; i < flat.length; i += 7) {
    const cells = flat.slice(i, i + 7);
    weeks.push({
      weekIndex: weeks.length + 1,
      cells,
      weeklyPnl: Number(cells.reduce((s, c) => s + c.pnl, 0).toFixed(2)),
      weeklyTrades: cells.reduce((s, c) => s + c.tradesCount, 0),
    });
  }

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  return {
    monthLabel: `${monthNames[monthZeroBased]} ${year}`,
    weeks,
    monthlyPnl: Number(monthlyPnl.toFixed(2)),
    tradingDays,
    greenDays,
    redDays,
  };
}

export function buildEquityDrawdownSeries(
  equitySeries: readonly { day: string; equity: number }[],
): Array<{ day: string; equity: number; hwm: number; drawdownPct: number }> {
  let peak = equitySeries[0]?.equity ?? 0;
  return equitySeries.map((pt) => {
    if (pt.equity > peak) peak = pt.equity;
    const ddPct = peak > 0 ? Number((((peak - pt.equity) / peak) * 100).toFixed(2)) : 0;
    return {
      day: pt.day,
      equity: pt.equity,
      hwm: peak,
      drawdownPct: ddPct,
    };
  });
}

export interface SetupPatternItem {
  setupTag: string;
  trades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  profitFactor: number;
  expectancyUsd: number;
  avgRMultiple: number;
  avgDurationMins: number;
  netPnlUsd: number;
  symbols: string[];
  edgeRating: "Core Edge" | "Developing" | "Leak";
}

export interface HoldWindowPatternItem {
  windowLabel: string;
  trades: number;
  wins: number;
  winRatePct: number;
  avgRMultiple: number;
  netPnlUsd: number;
}

export interface WeekdayPatternItem {
  weekday: string;
  trades: number;
  wins: number;
  winRatePct: number;
  netPnlUsd: number;
}

export interface PatternJournalRecord {
  followedPlan: boolean;
  emotion: string;
  pnlUsd: number;
  rResult: number;
}

export interface TradingPatternsSummary {
  totalTrades: number;
  bySetup: SetupPatternItem[];
  byHoldWindow: HoldWindowPatternItem[];
  byWeekday: WeekdayPatternItem[];
  topSetup: SetupPatternItem | null;
  weakestSetup: SetupPatternItem | null;
  bestHoldWindow: HoldWindowPatternItem | null;
  disciplineImpact: {
    followedTrades: number;
    followedWinRatePct: number;
    followedAvgPnlUsd: number;
    brokenTrades: number;
    brokenWinRatePct: number;
    brokenAvgPnlUsd: number;
    planEdgeDeltaUsd: number;
  };
}

export function summarizeTradingPatterns(
  trades: readonly TraderTradeRecord[],
  journal: readonly PatternJournalRecord[] = [],
): TradingPatternsSummary {
  const setupMap = new Map<
    string,
    {
      trades: number;
      wins: number;
      losses: number;
      grossProfit: number;
      grossLoss: number;
      netPnl: number;
      rSum: number;
      rCount: number;
      durSum: number;
      durCount: number;
      symbols: Set<string>;
    }
  >();

  const holdBuckets: Array<{
    windowLabel: string;
    match: (mins: number) => boolean;
    trades: number;
    wins: number;
    rSum: number;
    rCount: number;
    netPnl: number;
  }> = [
    {
      windowLabel: "Scalp (<60m)",
      match: (m) => m < 60,
      trades: 0,
      wins: 0,
      rSum: 0,
      rCount: 0,
      netPnl: 0,
    },
    {
      windowLabel: "Intraday (60-180m)",
      match: (m) => m >= 60 && m <= 180,
      trades: 0,
      wins: 0,
      rSum: 0,
      rCount: 0,
      netPnl: 0,
    },
    {
      windowLabel: "Swing (>180m)",
      match: (m) => m > 180,
      trades: 0,
      wins: 0,
      rSum: 0,
      rCount: 0,
      netPnl: 0,
    },
  ];

  const weekdayOrder = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weekdayMap = new Map<string, { trades: number; wins: number; netPnl: number }>(
    weekdayOrder.slice(0, 5).map((w) => [w, { trades: 0, wins: 0, netPnl: 0 }]),
  );

  for (const t of trades) {
    const tag = (t.setupTag ?? "Discretionary Setup").trim() || "Discretionary Setup";
    const s = setupMap.get(tag) ?? {
      trades: 0,
      wins: 0,
      losses: 0,
      grossProfit: 0,
      grossLoss: 0,
      netPnl: 0,
      rSum: 0,
      rCount: 0,
      durSum: 0,
      durCount: 0,
      symbols: new Set<string>(),
    };
    s.trades += 1;
    if (t.netPnl >= 0) {
      s.wins += 1;
      s.grossProfit += t.netPnl;
    } else {
      s.losses += 1;
      s.grossLoss += Math.abs(t.netPnl);
    }
    s.netPnl += t.netPnl;
    if (typeof t.rMultiple === "number") {
      s.rSum += t.rMultiple;
      s.rCount += 1;
    }
    if (typeof t.durationMins === "number") {
      s.durSum += t.durationMins;
      s.durCount += 1;
      const bucket = holdBuckets.find((b) => b.match(t.durationMins ?? 0));
      if (bucket) {
        bucket.trades += 1;
        if (t.netPnl >= 0) bucket.wins += 1;
        if (typeof t.rMultiple === "number") {
          bucket.rSum += t.rMultiple;
          bucket.rCount += 1;
        }
        bucket.netPnl += t.netPnl;
      }
    }
    s.symbols.add(t.symbol);
    setupMap.set(tag, s);

    const parsedDate = Date.parse(t.closedAt);
    if (!Number.isNaN(parsedDate)) {
      const utcDay = new Date(parsedDate).getUTCDay();
      const idx = (utcDay + 6) % 7;
      const label = weekdayOrder[idx] ?? "Mon";
      const cur = weekdayMap.get(label) ?? { trades: 0, wins: 0, netPnl: 0 };
      cur.trades += 1;
      if (t.netPnl >= 0) cur.wins += 1;
      cur.netPnl += t.netPnl;
      weekdayMap.set(label, cur);
    }
  }

  const bySetup: SetupPatternItem[] = Array.from(setupMap.entries())
    .map(([setupTag, s]) => {
      const winRatePct = s.trades > 0 ? Number(((s.wins / s.trades) * 100).toFixed(1)) : 0;
      const profitFactor =
        s.grossLoss > 0
          ? Number((s.grossProfit / s.grossLoss).toFixed(2))
          : s.grossProfit > 0
            ? 9.99
            : 0;
      const expectancyUsd = s.trades > 0 ? Number((s.netPnl / s.trades).toFixed(2)) : 0;
      const avgRMultiple = s.rCount > 0 ? Number((s.rSum / s.rCount).toFixed(2)) : 0;
      const avgDurationMins = s.durCount > 0 ? Math.round(s.durSum / s.durCount) : 0;
      const netPnlUsd = Number(s.netPnl.toFixed(2));
      const edgeRating: SetupPatternItem["edgeRating"] =
        netPnlUsd > 0 && winRatePct >= 50
          ? "Core Edge"
          : netPnlUsd < 0
            ? "Leak"
            : "Developing";
      return {
        setupTag,
        trades: s.trades,
        wins: s.wins,
        losses: s.losses,
        winRatePct,
        profitFactor,
        expectancyUsd,
        avgRMultiple,
        avgDurationMins,
        netPnlUsd,
        symbols: Array.from(s.symbols).sort(),
        edgeRating,
      };
    })
    .sort((a, b) => b.netPnlUsd - a.netPnlUsd);

  const byHoldWindow: HoldWindowPatternItem[] = holdBuckets.map((b) => ({
    windowLabel: b.windowLabel,
    trades: b.trades,
    wins: b.wins,
    winRatePct: b.trades > 0 ? Number(((b.wins / b.trades) * 100).toFixed(1)) : 0,
    avgRMultiple: b.rCount > 0 ? Number((b.rSum / b.rCount).toFixed(2)) : 0,
    netPnlUsd: Number(b.netPnl.toFixed(2)),
  }));

  const byWeekday: WeekdayPatternItem[] = Array.from(weekdayMap.entries())
    .sort((a, b) => weekdayOrder.indexOf(a[0]) - weekdayOrder.indexOf(b[0]))
    .map(([weekday, d]) => ({
      weekday,
      trades: d.trades,
      wins: d.wins,
      winRatePct: d.trades > 0 ? Number(((d.wins / d.trades) * 100).toFixed(1)) : 0,
      netPnlUsd: Number(d.netPnl.toFixed(2)),
    }));

  const topSetup = bySetup[0] ?? null;
  const weakestCandidate = bySetup.length > 0 ? bySetup[bySetup.length - 1] : null;
  const weakestSetup =
    weakestCandidate && weakestCandidate.netPnlUsd < 0 ? weakestCandidate : null;

  const populatedHoldWindows = byHoldWindow.filter((w) => w.trades > 0);
  const bestHoldWindow =
    populatedHoldWindows.length > 0
      ? [...populatedHoldWindows].sort((a, b) => b.netPnlUsd - a.netPnlUsd)[0]
      : null;

  const followed = journal.filter((j) => j.followedPlan);
  const broken = journal.filter((j) => !j.followedPlan);
  const followedWins = followed.filter((j) => j.pnlUsd >= 0).length;
  const brokenWins = broken.filter((j) => j.pnlUsd >= 0).length;
  const followedAvgPnlUsd =
    followed.length > 0
      ? Number((followed.reduce((sum, j) => sum + j.pnlUsd, 0) / followed.length).toFixed(2))
      : 0;
  const brokenAvgPnlUsd =
    broken.length > 0
      ? Number((broken.reduce((sum, j) => sum + j.pnlUsd, 0) / broken.length).toFixed(2))
      : 0;

  return {
    totalTrades: trades.length,
    bySetup,
    byHoldWindow,
    byWeekday,
    topSetup,
    weakestSetup,
    bestHoldWindow,
    disciplineImpact: {
      followedTrades: followed.length,
      followedWinRatePct:
        followed.length > 0 ? Number(((followedWins / followed.length) * 100).toFixed(1)) : 0,
      followedAvgPnlUsd,
      brokenTrades: broken.length,
      brokenWinRatePct:
        broken.length > 0 ? Number(((brokenWins / broken.length) * 100).toFixed(1)) : 0,
      brokenAvgPnlUsd,
      planEdgeDeltaUsd: Number((followedAvgPnlUsd - brokenAvgPnlUsd).toFixed(2)),
    },
  };
}

