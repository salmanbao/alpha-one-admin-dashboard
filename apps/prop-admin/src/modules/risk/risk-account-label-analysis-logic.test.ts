import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type {
  Breach,
  Payout,
  Position,
  Trader,
  TradingAccount,
} from "../../lib/platform/mock-data";
import {
  DEFAULT_LABEL_ANALYSIS_POLICY,
  buildAccountLabelAnalysisCsvRows,
  classifyBehavioralTag,
  computeAccountLabelAnalysisReport,
  validateBehavioralOverrideRationale,
  validateLabelAnalysisPolicy,
} from "./risk-account-label-analysis-logic";

const NOW = Date.parse("2027-01-01T00:00:00.000Z");
const daysBefore = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

function makeTrader(id: string, trades = 20, winRate = 55): Trader {
  return {
    id,
    tenantId: "tenant-alpha",
    name: id,
    email: `${id}@example.com`,
    country: "US",
    status: "active",
    joinedAt: daysBefore(120),
    challengePhase: "funded",
    accountBalance: 100_000,
    equity: 100_000,
    totalPnl: 0,
    winRate,
    trades,
  };
}

function makeAccount(
  id: string,
  traderId: string,
  phase: TradingAccount["phase"],
  status: TradingAccount["status"],
  balance = 100_000,
  equity = 100_000,
): TradingAccount {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    login: `LOG-${id}`,
    platform: "MT5",
    type: phase === "funded" ? "funded" : "challenge",
    phase,
    balance,
    equity,
    leverage: "1:100",
    currency: "USD",
    status,
    createdAt: daysBefore(100),
  };
}

function makePosition(id: string, accountId: string, traderId: string, symbol: string): Position {
  return {
    id,
    tenantId: "tenant-alpha",
    accountId,
    traderId,
    symbol,
    side: "buy",
    volume: 1,
    entryPrice: 100,
    currentPrice: 101,
    pnl: 100,
    pnlPct: 1,
    swap: 0,
    openedAt: daysBefore(1),
  };
}

function makePayout(
  id: string,
  traderId: string,
  amount: number,
  status: Payout["status"],
  daysAgo = 5,
): Payout {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    amount,
    currency: "USD",
    method: "bank-transfer",
    status,
    profitSplit: 80,
    createdAt: daysBefore(daysAgo + 1),
    processedAt: status === "paid" ? daysBefore(daysAgo) : undefined,
    reference: `PAY-${id}`,
  };
}

function makeBreach(id: string, accountId: string, traderId: string, type: Breach["type"] = "daily-drawdown"): Breach {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    accountId,
    type,
    rule: "Daily DD",
    triggeredAt: daysBefore(2),
    severity: "critical",
    status: "open",
  };
}

describe("risk-account-label-analysis-logic", () => {
  it("never double-counts payouts across multi-account traders and keeps pass/fail <= 100%", () => {
    const t1 = makeTrader("t-multi", 25, 62);
    const a1 = makeAccount("a1", "t-multi", "funded", "active", 100_000, 102_000);
    const a2 = makeAccount("a2", "t-multi", "funded", "active", 100_000, 94_000); // martingale (<96%)
    const a3 = makeAccount("a3", "t-multi", "phase-1", "breached", 50_000, 44_000);

    const report = computeAccountLabelAnalysisReport({
      accounts: [a1, a2, a3],
      positions: [],
      payouts: [
        makePayout("p1", "t-multi", 1_000, "paid", 3), // must sum to exactly $1,000, NOT $3,000!
        makePayout("p2", "t-multi", 500, "pending", 2),
        makePayout("p3", "t-multi", 4_000, "rejected", 2),
      ],
      traders: [t1],
      breaches: [],
      amlAlerts: [],
      clusters: [],
      lens: "behavioral",
      range: "all",
      policy: DEFAULT_LABEL_ANALYSIS_POLICY,
      referenceNowMs: NOW,
    });

    assert.equal(report.totalDisbursedPayoutsUsd, 1_000);
    assert.equal(report.totalPendingPayoutsUsd, 500);
    assert.equal(report.excludedPayoutsCount, 1);
    assert.equal(report.overallPassRatePct, 66.7); // 2 funded / 3 total
    assert.equal(report.overallFailRatePct, 33.3); // 1 breached / 3 total
  });

  it("classifies behavioral tags by strict priority and honors manual overrides", () => {
    const tEa = makeTrader("t-ea", 80, 60);
    const tClean = makeTrader("t-clean", 15, 55);

    assert.equal(
      classifyBehavioralTag({
        account: makeAccount("a1", "t-ea", "funded", "active", 100_000, 92_000),
        trader: tEa,
        positions: [makePosition("pos1", "a1", "t-ea", "XAUUSD")],
        openBreachCount: 1,
        hasDailyDdBreach: true,
        amlHoldActive: true,
        clusterHitCount: 0,
      }),
      "cluster-copy",
    );

    assert.equal(
      classifyBehavioralTag({
        account: makeAccount("a2", "t-ea", "funded", "active", 100_000, 100_000),
        trader: tEa,
        positions: [
          makePosition("p1", "a2", "t-ea", "EURUSD"),
          makePosition("p2", "a2", "t-ea", "EURUSD"),
        ],
        openBreachCount: 0,
        hasDailyDdBreach: false,
        amlHoldActive: false,
        clusterHitCount: 0,
      }),
      "martingale-grid",
    );

    assert.equal(
      classifyBehavioralTag({
        account: makeAccount("a3", "t-ea", "funded", "active", 100_000, 100_000),
        trader: tEa,
        positions: [makePosition("p3", "a3", "t-ea", "XAUUSD")],
        openBreachCount: 0,
        hasDailyDdBreach: false,
        amlHoldActive: false,
        clusterHitCount: 0,
      }),
      "news-scalper",
    );

    assert.equal(
      classifyBehavioralTag({
        account: makeAccount("a4", "t-ea", "phase-1", "in-progress", 50_000, 50_000),
        trader: tEa,
        positions: [],
        openBreachCount: 0,
        hasDailyDdBreach: false,
        amlHoldActive: false,
        clusterHitCount: 0,
      }),
      "ea-algo",
    );

    assert.equal(
      classifyBehavioralTag({
        account: makeAccount("a5", "t-clean", "funded", "active", 100_000, 105_000),
        trader: tClean,
        positions: [],
        openBreachCount: 0,
        hasDailyDdBreach: false,
        amlHoldActive: false,
        clusterHitCount: 0,
      }),
      "vip-scaling",
    );

    // Override check
    const ovReport = computeAccountLabelAnalysisReport({
      accounts: [makeAccount("a5", "t-clean", "funded", "active", 100_000, 105_000)],
      positions: [],
      payouts: [],
      traders: [tClean],
      breaches: [makeBreach("b1", "a5", "t-clean")],
      amlAlerts: [],
      clusters: [],
      lens: "behavioral",
      range: "all",
      policy: DEFAULT_LABEL_ANALYSIS_POLICY,
      behavioralOverridesByAccountId: {
        a5: {
          tag: "ea-algo",
          reason: "Confirmed automated trade copier",
          actor: "sarah",
          atIso: daysBefore(1),
        },
      },
      referenceNowMs: NOW,
    });
    assert.equal(ovReport.groups[0].key, "ea-algo");
    assert.equal(ovReport.groups[0].accounts[0].isOverridden, true);
  });

  it("reconciles acquisition lens with label-vs-payouts (giveaway = $0, shared overrides)", () => {
    const t1 = makeTrader("t1");
    const aGiveaway = makeAccount("acct-7", "t1", "funded", "active", 100_000, 100_000);
    const report = computeAccountLabelAnalysisReport({
      accounts: [aGiveaway],
      positions: [],
      payouts: [makePayout("p1", "t1", 500, "paid", 3)],
      traders: [t1],
      breaches: [],
      amlAlerts: [],
      clusters: [],
      lens: "acquisition",
      range: "all",
      policy: DEFAULT_LABEL_ANALYSIS_POLICY,
      referenceNowMs: NOW,
    });

    assert.equal(report.groups[0].key, "giveaway");
    assert.equal(report.groups[0].revenueUsd, 0);
    assert.equal(report.groups[0].disbursedPayoutsUsd, 500);
    assert.equal(report.groups[0].health, "critical");

    assert.ok(validateBehavioralOverrideRationale("too") !== null);
    assert.equal(validateBehavioralOverrideRationale("Verified grid martingale behavior"), null);
    assert.ok(validateLabelAnalysisPolicy({ ...DEFAULT_LABEL_ANALYSIS_POLICY, minPassRateTargetPct: 1 }) !== null);
    assert.equal(validateLabelAnalysisPolicy(DEFAULT_LABEL_ANALYSIS_POLICY), null);

    const summaryCsv = buildAccountLabelAnalysisCsvRows(report.groups, "summary");
    const accountsCsv = buildAccountLabelAnalysisCsvRows(report.groups, "accounts");
    assert.equal(summaryCsv.length, 1);
    assert.equal(accountsCsv.length, 1);
    assert.equal(accountsCsv[0].tagKey, "giveaway");
  });
});
