import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePositionRisk,
  computeDrawdownHeadroom,
  summarizeTradePerformance,
  resolveScalingMilestone,
  evaluateNewsBlackout,
  simulateChallengeTrajectory,
  computePositionMetrics,
  evaluateConsistencyRule,
  evaluatePhasePromotion,
  buildMonthlyCalendarGrid,
  buildEquityDrawdownSeries,
  summarizeTradingPatterns,
} from "./trader-math";

test("calculatePositionRisk computes lots, TP ladder, and detects breach risk", () => {
  const safe = calculatePositionRisk({
    accountBalance: 100_000,
    riskPct: 1,
    stopLossPips: 25,
    pipValuePerLot: 10,
    dailyRemainingUsd: 5000,
    maxDrawdownRemainingUsd: 10000,
  });
  assert.equal(safe.riskAmountUsd, 1000);
  assert.equal(safe.recommendedLots, 4);
  assert.equal(safe.tp2ProfitUsd, 2000);
  assert.equal(safe.riskLevel, "safe");

  const risky = calculatePositionRisk({
    accountBalance: 100_000,
    riskPct: 2,
    stopLossPips: 20,
    pipValuePerLot: 10,
    dailyRemainingUsd: 1500,
  });
  assert.equal(risky.riskLevel, "breach-risk");
});

test("computeDrawdownHeadroom computes daily & trailing floors accurately", () => {
  const dd = computeDrawdownHeadroom({
    startingBalance: 100_000,
    balance: 104_000,
    equity: 102_000,
    dailyStartEquity: 104_500,
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
    profitTargetPct: 10,
    trailingDrawdown: true,
    highWaterMarkEquity: 105_000,
  });
  assert.equal(dd.dailyFloorEquity, 99_275);
  assert.equal(dd.dailyBufferUsd, 2725);
  assert.equal(dd.maxFloorEquity, 95_000);
  assert.equal(dd.profitProgressPct, 20);
  assert.equal(dd.overallStatus, "caution");
});

test("summarizeTradePerformance computes profit factor, win rate, streaks, and breakdowns", () => {
  const stats = summarizeTradePerformance([
    { id: "1", symbol: "EURUSD", side: "BUY", netPnl: 600, rMultiple: 2, durationMins: 90, session: "London", closedAt: "2026-11-01T10:00:00Z" },
    { id: "2", symbol: "EURUSD", side: "BUY", netPnl: 400, rMultiple: 1.5, durationMins: 60, session: "New York", closedAt: "2026-11-02T14:00:00Z" },
    { id: "3", symbol: "XAUUSD", side: "SELL", netPnl: -250, rMultiple: -1, durationMins: 30, session: "New York", closedAt: "2026-11-03T15:00:00Z" },
  ]);
  assert.equal(stats.totalTrades, 3);
  assert.equal(stats.wins, 2);
  assert.equal(stats.losses, 1);
  assert.equal(stats.netPnlUsd, 750);
  assert.equal(stats.profitFactor, 4);
  assert.equal(stats.maxConsecutiveWins, 2);
  assert.equal(stats.bySymbol[0].symbol, "EURUSD");
});

test("resolveScalingMilestone advances tiers when return and payouts thresholds met", () => {
  const tier1 = resolveScalingMilestone({
    baseCapitalUsd: 100_000,
    cumulativeReturnPct: 12,
    completedPayouts: 2,
  });
  assert.equal(tier1.currentTier.level, 1);
  assert.equal(tier1.currentCapitalUsd, 125_000);
  assert.equal(tier1.currentTier.profitSplitPct, 85);
  assert.equal(tier1.nextTier?.level, 2);
});

test("evaluateNewsBlackout flags active high-impact window", () => {
  const result = evaluateNewsBlackout([
    { id: "n1", title: "US Non-Farm Payrolls", currency: "USD", impact: "high", minutesUntil: 3 },
    { id: "n2", title: "ECB Rate Decision", currency: "EUR", impact: "high", minutesUntil: 45 },
  ]);
  assert.equal(result.restrictedActive, true);
  assert.equal(result.activeEvent?.id, "n1");
  assert.equal(result.upcomingHighImpact.length, 1);
});

test("simulateChallengeTrajectory computes expectancy, loss streak buffer, and pass probability", () => {
  const sim = simulateChallengeTrajectory({
    accountSizeUsd: 100_000,
    winRatePct: 52,
    rewardToRisk: 2.0,
    riskPerTradePct: 0.75,
    profitTargetPct: 8,
    maxDrawdownPct: 10,
    maxDailyLossPct: 5,
    tradesPerDay: 2,
    plannedTrades: 30,
  });
  assert.equal(sim.expectancyR, 0.56);
  assert.equal(sim.maxLossStreakBeforeMaxDd, 13);
  assert.equal(sim.maxLossStreakBeforeDailyStop, 6);
  assert.equal(sim.breachRiskRating, "low");
  assert.ok(sim.expectedTradesToTarget && sim.expectedTradesToTarget > 0);
  assert.equal(sim.series.length, 31);
});

test("computePositionMetrics calculates accurate SL/TP risk across FX, Gold, and Indices", () => {
  const gold = computePositionMetrics({
    symbol: "XAUUSD",
    side: "BUY",
    lots: 1.0,
    entryPrice: 2644.2,
    currentPrice: 2648.4,
    stopLoss: 2635.0,
    takeProfit: 2665.0,
    pipValuePerLot: 10,
    contractSizeUsd: 100_000,
    leverage: 100,
    commissionUsd: -7,
  });
  assert.equal(gold.slPips, 92);
  assert.equal(gold.riskUsd, 920);
  assert.equal(gold.tpPips, 208);
  assert.equal(gold.rewardUsd, 2080);
  assert.equal(gold.riskRewardRatio, 2.26);
  assert.equal(gold.unrealizedPnlUsd, 413);

  const nas = computePositionMetrics({
    symbol: "NAS100",
    side: "BUY",
    lots: 2.0,
    entryPrice: 20900,
    currentPrice: 20925,
    stopLoss: 20860,
    takeProfit: 21000,
    pipValuePerLot: 1,
    contractSizeUsd: 20_000,
    leverage: 100,
  });
  assert.equal(nas.slPips, 40);
  assert.equal(nas.riskUsd, 80);
  assert.equal(nas.rewardUsd, 200);
});

test("evaluateConsistencyRule detects concentration above 45% threshold", () => {
  const failed = evaluateConsistencyRule(
    [
      { id: "1", symbol: "EURUSD", side: "BUY", netPnl: 3000, closedAt: "2026-11-20T10:00:00Z" },
      { id: "2", symbol: "EURUSD", side: "BUY", netPnl: 1000, closedAt: "2026-11-21T10:00:00Z" },
    ],
    45,
  );
  assert.equal(failed.bestDaySharePct, 75);
  assert.equal(failed.passesRule, false);
  assert.ok(failed.additionalProfitNeededUsd > 2000);

  const passed = evaluateConsistencyRule(
    [
      { id: "1", symbol: "EURUSD", side: "BUY", netPnl: 1000, closedAt: "2026-11-20T10:00:00Z" },
      { id: "2", symbol: "EURUSD", side: "BUY", netPnl: 1000, closedAt: "2026-11-21T10:00:00Z" },
      { id: "3", symbol: "EURUSD", side: "BUY", netPnl: 1000, closedAt: "2026-11-22T10:00:00Z" },
    ],
    45,
  );
  assert.equal(passed.passesRule, true);
});

test("evaluatePhasePromotion validates target, days, and flat open positions", () => {
  const blockedOpen = evaluatePhasePromotion({
    phase: "phase_2",
    status: "active",
    startingBalance: 100_000,
    balance: 105_400,
    equity: 105_400,
    profitTargetPct: 5,
    tradingDaysCompleted: 4,
    minTradingDays: 4,
    openPositionsCount: 1,
  });
  assert.equal(blockedOpen.eligible, false);

  const ready = evaluatePhasePromotion({
    phase: "phase_2",
    status: "active",
    startingBalance: 100_000,
    balance: 105_400,
    equity: 105_400,
    profitTargetPct: 5,
    tradingDaysCompleted: 4,
    minTradingDays: 4,
    openPositionsCount: 0,
  });
  assert.equal(ready.eligible, true);
});

test("buildMonthlyCalendarGrid aligns weeks Mon-Sun and summarizes weekly totals", () => {
  const cal = buildMonthlyCalendarGrid(2026, 11, [
    { id: "t1", symbol: "EURUSD", side: "BUY", netPnl: 500, closedAt: "2026-12-01T10:00:00Z" },
    { id: "t2", symbol: "XAUUSD", side: "SELL", netPnl: -150, closedAt: "2026-12-02T12:00:00Z" },
  ]);
  assert.equal(cal.monthLabel, "December 2026");
  assert.equal(cal.monthlyPnl, 350);
  assert.equal(cal.tradingDays, 2);
  assert.equal(cal.greenDays, 1);
  assert.equal(cal.redDays, 1);
  assert.equal(cal.weeks[0].weeklyPnl, 350);
});

test("buildEquityDrawdownSeries computes HWM and drawdown percentage", () => {
  const dd = buildEquityDrawdownSeries([
    { day: "D1", equity: 100_000 },
    { day: "D2", equity: 105_000 },
    { day: "D3", equity: 102_900 },
  ]);
  assert.equal(dd[2].hwm, 105_000);
  assert.equal(dd[2].drawdownPct, 2);
});

test("summarizeTradingPatterns groups setups, hold durations, weekdays, and discipline edge", () => {
  const summary = summarizeTradingPatterns(
    [
      { id: "1", symbol: "EURUSD", side: "BUY", netPnl: 1800, rMultiple: 2.1, durationMins: 195, setupTag: "London Break & Retest", closedAt: "2026-11-24T11:30:00Z" },
      { id: "2", symbol: "EURUSD", side: "BUY", netPnl: 2200, rMultiple: 2.4, durationMins: 210, setupTag: "London Break & Retest", closedAt: "2026-11-26T11:30:00Z" },
      { id: "3", symbol: "NAS100", side: "BUY", netPnl: -850, rMultiple: -1.0, durationMins: 45, setupTag: "Opening Range Drive", closedAt: "2026-11-27T15:00:00Z" },
    ],
    [
      { followedPlan: true, emotion: "Calm & Disciplined", pnlUsd: 1800, rResult: 2.1 },
      { followedPlan: false, emotion: "FOMO", pnlUsd: -850, rResult: -1.0 },
    ],
  );
  assert.equal(summary.totalTrades, 3);
  assert.equal(summary.topSetup?.setupTag, "London Break & Retest");
  assert.equal(summary.topSetup?.edgeRating, "Core Edge");
  assert.equal(summary.weakestSetup?.setupTag, "Opening Range Drive");
  assert.equal(summary.weakestSetup?.edgeRating, "Leak");
  assert.equal(summary.bestHoldWindow?.windowLabel, "Swing (>180m)");
  assert.equal(summary.disciplineImpact.planEdgeDeltaUsd, 2650);
});

