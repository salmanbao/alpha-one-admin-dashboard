import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type {
  Breach,
  Payout,
  Trader,
  TradingAccount,
} from "../../lib/platform/mock-data";
import {
  DEFAULT_GROUP_ECONOMICS_POLICY,
  buildGroupVsPayoutsCsvRows,
  computeGroupVsPayoutsReport,
  filterAndSortGroupRows,
  formatServerGroupPath,
  normalizeAccountSizeTier,
  validateGroupActionRationale,
  validateGroupPolicy,
} from "./risk-group-payouts-logic";

const NOW = Date.parse("2027-01-01T00:00:00.000Z");
const daysBefore = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

function makeTrader(id: string, name: string): Trader {
  return {
    id,
    tenantId: "tenant-alpha",
    name,
    email: `${id}@example.com`,
    country: "US",
    status: "active",
    joinedAt: daysBefore(120),
    challengePhase: "funded",
    accountBalance: 100_000,
    equity: 100_000,
    totalPnl: 0,
    winRate: 60,
    trades: 20,
  };
}

function makeAccount(
  id: string,
  traderId: string,
  platform: TradingAccount["platform"],
  phase: TradingAccount["phase"],
  balance: number,
  status: TradingAccount["status"] = "active",
  phaseConfigId?: string,
): TradingAccount {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    login: `10${id}`,
    platform,
    type: phase === "funded" ? "funded" : "challenge",
    phase,
    balance,
    equity: balance,
    leverage: "1:100",
    currency: "USD",
    status,
    createdAt: daysBefore(90),
    phaseConfigId,
  };
}

function makePayout(
  id: string,
  traderId: string,
  amount: number,
  status: Payout["status"],
  daysAgo = 5,
  accountId?: string,
): Payout {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    accountId,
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

function makeBreach(id: string, accountId: string, traderId: string): Breach {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    accountId,
    type: "daily-drawdown",
    rule: "5% Daily DD",
    triggeredAt: daysBefore(3),
    severity: "critical",
    status: "open",
  };
}

describe("risk-group-payouts-logic", () => {
  it("never drops funded trader payouts even when challenges list is empty", () => {
    const t1 = makeTrader("t1", "Alice Funded");
    const accFunded = makeAccount("a1", "t1", "MT5", "funded", 100_000, "active", "pc-6");
    const accEval = makeAccount("a2", "t1", "MT5", "phase-1", 10_000, "in-progress", "pc-1");

    const report = computeGroupVsPayoutsReport({
      accounts: [accFunded, accEval],
      challenges: [], // intentionally empty — funded traders have no challenge row in seed
      payouts: [
        makePayout("p1", "t1", 1_200, "paid", 3), // no accountId -> must land on funded!
        makePayout("p2", "t1", 500, "pending", 2),
      ],
      traders: [t1],
      breaches: [],
      lens: "server_group",
      range: "all",
      policy: DEFAULT_GROUP_ECONOMICS_POLICY,
      referenceNowMs: NOW,
    });

    const fundedGroup = report.rows.find((r) => r.key === "srv::MT5::funded::100000");
    const evalGroup = report.rows.find((r) => r.key === "srv::MT5::phase-1::10000");

    assert.ok(fundedGroup);
    assert.ok(evalGroup);
    assert.equal(fundedGroup.disbursedPayoutsUsd, 1_200);
    assert.equal(fundedGroup.pendingPayoutsUsd, 500);
    assert.equal(fundedGroup.estimatedFeeRevenueUsd, 600); // 0.6% of 100k
    assert.equal(fundedGroup.netContributionUsd, -600);
    assert.equal(fundedGroup.health, "breached");
    assert.equal(evalGroup.disbursedPayoutsUsd, 0);
    assert.equal(report.unattributedPayoutsUsd, 0);
  });

  it("prioritizes direct accountId match, excludes rej/fail, and tracks unattributed payouts", () => {
    const t1 = makeTrader("t1", "Bob Direct");
    const a1 = makeAccount("a1", "t1", "MT5", "funded", 100_000);
    const a2 = makeAccount("a2", "t1", "DXTrade", "funded", 50_000);

    const report = computeGroupVsPayoutsReport({
      accounts: [a1, a2],
      challenges: [],
      payouts: [
        makePayout("p1", "t1", 400, "paid", 2, "a2"), // explicit DXTrade account
        makePayout("p2", "t1", 9_000, "rejected", 2, "a1"),
        makePayout("p3", "t1", 3_000, "failed", 2, "a1"),
        makePayout("p4", "t-orphan", 750, "paid", 2), // no accounts
      ],
      traders: [t1],
      breaches: [],
      lens: "server_group",
      range: "all",
      policy: DEFAULT_GROUP_ECONOMICS_POLICY,
      referenceNowMs: NOW,
    });

    const dxGroup = report.rows.find((r) => r.key === "srv::DXTrade::funded::50000");
    const mt5Group = report.rows.find((r) => r.key === "srv::MT5::funded::100000");

    assert.equal(dxGroup?.disbursedPayoutsUsd, 400);
    assert.equal(mt5Group?.disbursedPayoutsUsd, 0);
    assert.equal(mt5Group?.excludedPayoutsCount, 2);
    assert.equal(report.excludedPayoutsCount, 2);
    assert.equal(report.unattributedPayoutsUsd, 750);
  });

  it("derives real MT5/DXTrade server group paths and supports program cohort lens", () => {
    assert.equal(normalizeAccountSizeTier(102_500), 100_000);
    assert.equal(normalizeAccountSizeTier(48_000), 50_000);
    assert.equal(formatServerGroupPath("MT5", "funded", 100_000), "real\\mt5-funded-100k");
    assert.equal(formatServerGroupPath("DXTrade", "phase-1", 50_000), "dx\\phase-1-50k");

    const t1 = makeTrader("t1", "Carol");
    const a1 = makeAccount("a1", "t1", "MT5", "funded", 100_000, "active", "pc-6");
    const a2 = makeAccount("a2", "t1", "DXTrade", "funded", 100_000, "active", "pc-6");

    const cohortReport = computeGroupVsPayoutsReport({
      accounts: [a1, a2],
      challenges: [],
      payouts: [makePayout("p1", "t1", 300, "paid", 4, "a1")],
      traders: [t1],
      breaches: [],
      lens: "program_cohort",
      range: "all",
      policy: DEFAULT_GROUP_ECONOMICS_POLICY,
      referenceNowMs: NOW,
    });

    assert.equal(cohortReport.totalGroups, 1);
    assert.equal(cohortReport.rows[0].groupName, "Instant / Funded Program · $100K");
    assert.equal(cohortReport.rows[0].platform, "Multi-Platform");
    assert.equal(cohortReport.rows[0].accountCount, 2);
    assert.equal(cohortReport.rows[0].estimatedFeeRevenueUsd, 1_200);
    assert.equal(cohortReport.rows[0].payoutRatioPct, 25);
    assert.equal(cohortReport.rows[0].health, "healthy");
  });

  it("classifies watch health from high breach rate and filters by date range", () => {
    const t1 = makeTrader("t1", "Dave");
    const a1 = makeAccount("a1", "t1", "MT5", "phase-1", 50_000, "breached");
    const a2 = makeAccount("a2", "t1", "MT5", "phase-1", 50_000, "active");

    const r7 = computeGroupVsPayoutsReport({
      accounts: [a1, a2],
      challenges: [],
      payouts: [
        makePayout("p1", "t1", 100, "paid", 3, "a2"),
        makePayout("p2", "t1", 500, "paid", 20, "a2"),
      ],
      traders: [t1],
      breaches: [makeBreach("b1", "a1", "t1")],
      lens: "server_group",
      range: "7d",
      policy: DEFAULT_GROUP_ECONOMICS_POLICY,
      referenceNowMs: NOW,
    });

    assert.equal(r7.rows[0].disbursedPayoutsUsd, 100);
    assert.equal(r7.rows[0].breachRatePct, 50);
    assert.equal(r7.rows[0].health, "watch");
  });

  it("filters, sorts, validates policy/rationale, and builds CSV rows", () => {
    const t1 = makeTrader("t1", "Eve");
    const report = computeGroupVsPayoutsReport({
      accounts: [
        makeAccount("a1", "t1", "MT5", "funded", 100_000),
        makeAccount("a2", "t1", "DXTrade", "phase-1", 10_000),
      ],
      challenges: [],
      payouts: [makePayout("p1", "t1", 900, "paid", 2, "a1")],
      traders: [t1],
      breaches: [],
      lens: "server_group",
      range: "all",
      policy: DEFAULT_GROUP_ECONOMICS_POLICY,
      actionsByGroupKey: {
        "srv::MT5::funded::100000": {
          tag: "route_a_book",
          reason: "Move high-extracting cohort to LP STP bridge",
          actor: "sarah",
          atIso: daysBefore(1),
        },
      },
      referenceNowMs: NOW,
    });

    const breached = filterAndSortGroupRows(report.rows, {
      search: "",
      platform: "all",
      health: "breached",
      sortKey: "net_loss",
    });
    assert.equal(breached.length, 1);
    assert.equal(breached[0].platform, "MT5");

    assert.ok(validateGroupActionRationale("no") !== null);
    assert.equal(validateGroupActionRationale("Shift execution to A-Book STP"), null);
    assert.ok(validateGroupPolicy({ ...DEFAULT_GROUP_ECONOMICS_POLICY, maxPayoutRatioCapPct: 5 }) !== null);
    assert.equal(validateGroupPolicy(DEFAULT_GROUP_ECONOMICS_POLICY), null);

    const csv = buildGroupVsPayoutsCsvRows(breached);
    assert.equal(csv.length, 1);
    assert.equal(csv[0].governanceAction, "route_a_book");
    assert.equal(csv[0].serverGroupPath, "real\\mt5-funded-100k");
  });
});
