import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePositionRisk,
  computeDrawdownHeadroom,
  summarizeTradePerformance,
  resolveScalingMilestone,
  evaluateNewsBlackout,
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
