import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateProgramModelEconomics,
  computeDeductedPayoutSplit,
  computeVipLtvMetrics,
  evaluateInactivityStage,
  evaluateSlippageDispute,
  evaluateTaxFormCompliance,
  matchOutageAffectedTrades,
  rankNearBreachAccounts,
  scorePrePayoutCycleTrades,
} from "./trader-desk-logic";

test("scorePrePayoutCycleTrades flags news window, martingale, tick scalping, gambling, and >30% consistency", () => {
  const summary = scorePrePayoutCycleTrades([
    {
      ticketId: "T1",
      symbol: "XAUUSD",
      side: "BUY",
      lots: 2.0,
      openTimeUtc: "2026-12-12T13:29:15Z",
      closeTimeUtc: "2026-12-12T13:33:00Z",
      durationSeconds: 225,
      pnlUsd: 1800,
      tradingDay: "2026-12-12",
      secondsFromHighImpactNews: -45,
      marginUsedPct: 20,
    },
    {
      ticketId: "T2",
      symbol: "NAS100",
      side: "BUY",
      lots: 4.0,
      prevLots: 1.5,
      openTimeUtc: "2026-12-13T15:00:00Z",
      closeTimeUtc: "2026-12-13T15:00:18Z",
      durationSeconds: 18,
      pnlUsd: 3500,
      tradingDay: "2026-12-13",
      marginUsedPct: 82,
    },
    {
      ticketId: "T3",
      symbol: "EURUSD",
      side: "SELL",
      lots: 1.0,
      openTimeUtc: "2026-12-14T09:00:00Z",
      closeTimeUtc: "2026-12-14T12:00:00Z",
      durationSeconds: 10800,
      pnlUsd: 700,
      tradingDay: "2026-12-14",
      marginUsedPct: 10,
    },
  ]);

  assert.equal(summary.totalCycleProfitUsd, 6000);
  assert.equal(summary.consistencyBreached, true);
  assert.equal(summary.maxSingleDaySharePct, 58.3);
  assert.equal(summary.flaggedCount, 2);
  assert.ok(summary.flaggedTrades[0].flags.includes("news_window_2m"));
  assert.ok(summary.flaggedTrades[1].flags.includes("martingale_doubling"));
  assert.ok(summary.flaggedTrades[1].flags.includes("tick_scalp_lt_30s"));
  assert.ok(summary.flaggedTrades[1].flags.includes("all_in_gambling"));
  assert.ok(summary.flaggedTrades[1].flags.includes("consistency_gt_30"));
  assert.equal(summary.flaggedTrades[2].flags.length, 0);
});

test("computeDeductedPayoutSplit recalculates adjusted net profit, split, and funded balance", () => {
  const split = computeDeductedPayoutSplit({
    startingBalanceUsd: 100_000,
    profitSplitPct: 80,
    deductedTicketIds: ["T1"],
    trades: [
      {
        ticketId: "T1",
        symbol: "XAUUSD",
        side: "BUY",
        lots: 2,
        openTimeUtc: "",
        closeTimeUtc: "",
        durationSeconds: 60,
        pnlUsd: 1800,
        tradingDay: "2026-12-12",
        marginUsedPct: 15,
      },
      {
        ticketId: "T2",
        symbol: "EURUSD",
        side: "SELL",
        lots: 2,
        openTimeUtc: "",
        closeTimeUtc: "",
        durationSeconds: 3600,
        pnlUsd: 3200,
        tradingDay: "2026-12-13",
        marginUsedPct: 12,
      },
    ],
  });

  assert.equal(split.grossCycleProfitUsd, 5000);
  assert.equal(split.deductedPnlUsd, 1800);
  assert.equal(split.adjustedNetProfitUsd, 3200);
  assert.equal(split.traderShareUsd, 2560);
  assert.equal(split.firmShareUsd, 640);
  assert.equal(split.adjustedFundedBalanceUsd, 100640);
});

test("evaluateSlippageDispute detects adverse LP deviation and computes refund", () => {
  const unfair = evaluateSlippageDispute({
    symbol: "XAUUSD",
    side: "BUY",
    lots: 3,
    requestedPrice: 2644.5,
    executedPrice: 2645.18,
    lpReferencePrice: 2644.62,
    pipSize: 0.1,
    pipValuePerLotUsd: 10,
  });
  assert.equal(unfair.lpVerifiedFair, false);
  assert.equal(unfair.slippagePips, 6.8);
  assert.equal(unfair.lpDeviationPips, 5.6);
  assert.equal(unfair.recommendedRefundUsd, 153);

  const fair = evaluateSlippageDispute({
    symbol: "EURUSD",
    side: "SELL",
    lots: 2,
    requestedPrice: 1.0542,
    executedPrice: 1.05412,
    lpReferencePrice: 1.05415,
    pipSize: 0.0001,
    pipValuePerLotUsd: 10,
  });
  assert.equal(fair.lpVerifiedFair, true);
  assert.equal(fair.recommendedRefundUsd, 0);
});

test("rankNearBreachAccounts orders tightest headroom first and classifies urgency", () => {
  const ranked = rankNearBreachAccounts([
    {
      accountId: "A1",
      traderName: "Low Risk",
      accountSizeUsd: 100_000,
      dailyLossUsedPct: 3.5,
      dailyLossLimitPct: 5.0,
      maxDdUsedPct: 6.0,
      maxDdLimitPct: 10.0,
      floatingPnlUsd: -3500,
      routingMode: "B-Book",
      flattenOnly: false,
    },
    {
      accountId: "A2",
      traderName: "Critical",
      accountSizeUsd: 200_000,
      dailyLossUsedPct: 4.7,
      dailyLossLimitPct: 5.0,
      maxDdUsedPct: 7.0,
      maxDdLimitPct: 10.0,
      floatingPnlUsd: -9400,
      routingMode: "B-Book",
      flattenOnly: false,
    },
  ]);

  assert.equal(ranked[0].accountId, "A2");
  assert.equal(ranked[0].urgency, "critical");
  assert.equal(ranked[0].tightestHeadroomPct, 0.3);
  assert.equal(ranked[1].urgency, "watch");
});

test("evaluateInactivityStage handles Day 21/27/29 warnings, Day 30 breach, and 7-day grace", () => {
  assert.equal(evaluateInactivityStage(21).stage, "day_21_warn");
  assert.equal(evaluateInactivityStage(27).stage, "day_27_urgent");
  assert.equal(evaluateInactivityStage(29).stage, "day_29_final");
  assert.equal(evaluateInactivityStage(30).breachEligible, true);
  const graced = evaluateInactivityStage(31, 7);
  assert.equal(graced.stage, "grace_extended");
  assert.equal(graced.breachEligible, false);
  assert.equal(graced.daysRemaining, 6);
});

test("matchOutageAffectedTrades filters by server cluster and UTC window", () => {
  const result = matchOutageAffectedTrades(
    [
      {
        claimId: "C1",
        accountId: "ACC-1",
        traderName: "T1",
        serverCluster: "MT5-LD4-02",
        fillTimestampIso: "2026-12-17T14:15:00Z",
        claimedLossUsd: 1200,
        breachTriggered: true,
        status: "pending",
      },
      {
        claimId: "C2",
        accountId: "ACC-2",
        traderName: "T2",
        serverCluster: "cTrader-NY4-01",
        fillTimestampIso: "2026-12-17T14:20:00Z",
        claimedLossUsd: 500,
        breachTriggered: false,
        status: "pending",
      },
    ],
    {
      serverCluster: "MT5-LD4-02",
      startIso: "2026-12-17T14:02:00Z",
      endIso: "2026-12-17T14:47:00Z",
    },
  );
  assert.equal(result.matched.length, 1);
  assert.equal(result.totalReimbursementUsd, 1200);
  assert.equal(result.breachReversalsNeeded, 1);
});

test("evaluateTaxFormCompliance checks 3-year W-8BEN expiry and 1099-NEC >= $600 threshold", () => {
  const w9 = evaluateTaxFormCompliance({
    formType: "W-9",
    signedAtIso: "2026-04-01T00:00:00Z",
    tinMatched: true,
    ytdPayoutsUsd: 15000,
    nowIso: "2026-12-18T00:00:00Z",
  });
  assert.equal(w9.requires1099Nec, true);
  assert.equal(w9.complianceStatus, "compliant");

  const expiringW8 = evaluateTaxFormCompliance({
    formType: "W-8BEN",
    signedAtIso: "2023-11-20T00:00:00Z",
    tinMatched: true,
    ytdPayoutsUsd: 25000,
    nowIso: "2026-12-18T00:00:00Z",
  });
  assert.equal(expiringW8.requires1099Nec, false);
  assert.equal(expiringW8.expiringSoon, true);
  assert.equal(expiringW8.complianceStatus, "expiring_soon");
});

test("computeVipLtvMetrics and calculateProgramModelEconomics produce exact figures", () => {
  const vip = computeVipLtvMetrics({
    challengeFeesPaidUsd: 14_000,
    addonFeesPaidUsd: 2_000,
    totalPayoutsUsd: 60_000,
    aBookNetPnlUsd: 72_000,
  });
  assert.equal(vip.grossFeesUsd, 16_000);
  assert.equal(vip.netFirmContributionUsd, 28_000);
  assert.equal(vip.tier, "Diamond Whale");

  const econ = calculateProgramModelEconomics({
    modelType: "pay_after_pass",
    upfrontFeeUsd: 50,
    deferredActivationFeeUsd: 500,
    monthlyLeadsOrStarts: 1000,
    passOrConversionRatePct: 10,
    expectedPayoutCostPerPassUsd: 400,
  });
  assert.equal(econ.projectedConversions, 100);
  assert.equal(econ.grossMonthlyRevenueUsd, 100_000);
  assert.equal(econ.netMonthlyMarginUsd, 60_000);
});
