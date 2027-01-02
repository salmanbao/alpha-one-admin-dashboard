import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type {
  Challenge,
  Payout,
  Trader,
  TradingAccount,
} from "../../lib/platform/mock-data";
import {
  DEFAULT_WHALE_POLICY,
  buildHighestEarnersCsvRows,
  computeHighestEarnersReport,
  filterAndSortEarnerRows,
  validateWhaleActionRationale,
  validateWhalePolicy,
} from "./risk-highest-earners-logic";

const NOW = Date.parse("2027-01-01T00:00:00.000Z");
const daysBefore = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

function makeTrader(id: string, name: string, country: string): Trader {
  return {
    id,
    tenantId: "tenant-alpha",
    name,
    email: `${id}@example.com`,
    country,
    status: "active",
    joinedAt: daysBefore(200),
    challengePhase: "funded",
    accountBalance: 100_000,
    equity: 102_000,
    totalPnl: 5_000,
    winRate: 62,
    trades: 45,
  };
}

function makeAccount(
  id: string,
  traderId: string,
  type: TradingAccount["type"] = "funded",
  balance = 100_000,
): TradingAccount {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    login: `LOG-${id}`,
    platform: "MT5",
    type,
    phase: type === "funded" ? "funded" : "phase-1",
    balance,
    equity: balance,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: daysBefore(120),
  };
}

function makeChallenge(
  id: string,
  traderId: string,
  accountSize = 100_000,
): Challenge {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    name: "100k Two-Step",
    phase: "funded",
    accountSize,
    profitTarget: accountSize * 0.08,
    maxDrawdown: accountSize * 0.1,
    dailyDrawdown: accountSize * 0.05,
    progressPct: 100,
    daysLeft: 0,
    currentProfit: 12_000,
    status: "funded",
    createdAt: daysBefore(150),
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

describe("risk-highest-earners-logic", () => {
  it("ranks earners by disbursed payouts descending instead of funded account count", () => {
    const tWhale = makeTrader("t-whale", "Alice Whale", "US");
    const tManyAccs = makeTrader("t-many", "Bob Unpaid", "GB");
    const tMid = makeTrader("t-mid", "Carol Mid", "DE");

    const report = computeHighestEarnersReport({
      traders: [tManyAccs, tMid, tWhale],
      accounts: [
        makeAccount("a1", "t-whale", "funded", 100_000),
        makeAccount("a2", "t-many", "funded", 100_000),
        makeAccount("a3", "t-many", "funded", 100_000),
        makeAccount("a4", "t-many", "funded", 100_000),
        makeAccount("a5", "t-mid", "funded", 50_000),
      ],
      challenges: [
        makeChallenge("c1", "t-whale", 100_000),
        makeChallenge("c2", "t-many", 300_000),
        makeChallenge("c3", "t-mid", 50_000),
      ],
      payouts: [
        makePayout("p1", "t-whale", 12_000, "paid", 3),
        makePayout("p2", "t-mid", 2_000, "approved", 4),
      ],
      breaches: [],
      amlAlerts: [],
      clusters: [],
      range: "all",
      policy: DEFAULT_WHALE_POLICY,
      referenceNowMs: NOW,
    });

    assert.equal(report.rows.length, 3);
    assert.equal(report.rows[0].trader.id, "t-whale");
    assert.equal(report.rows[0].rank, 1);
    assert.equal(report.rows[1].trader.id, "t-mid");
    assert.equal(report.rows[2].trader.id, "t-many");
    assert.equal(report.rows[2].disbursedPayoutsUsd, 0);
  });

  it("excludes rejected and failed payouts and separates pending payouts", () => {
    const t1 = makeTrader("t1", "Dana Trader", "AE");
    const report = computeHighestEarnersReport({
      traders: [t1],
      accounts: [makeAccount("a1", "t1", "funded", 100_000)],
      challenges: [makeChallenge("c1", "t1", 100_000)], // fee = $600 at 0.6%
      payouts: [
        makePayout("p1", "t1", 3_000, "paid", 2),
        makePayout("p2", "t1", 1_500, "pending", 1),
        makePayout("p3", "t1", 5_000, "rejected", 3),
        makePayout("p4", "t1", 2_500, "failed", 4),
      ],
      breaches: [],
      amlAlerts: [],
      clusters: [],
      range: "all",
      policy: DEFAULT_WHALE_POLICY,
      referenceNowMs: NOW,
    });

    const row = report.rows[0];
    assert.equal(row.disbursedPayoutsUsd, 3_000);
    assert.equal(row.pendingPayoutsUsd, 1_500);
    assert.equal(row.excludedPayoutsCount, 2);
    assert.equal(row.payoutCount, 1);
    assert.equal(row.estimatedFeeRevenueUsd, 600);
    assert.equal(row.extractionMultiple, 5.0);
    assert.equal(row.netFirmPnlUsd, -2_400);
  });

  it("computes Top-3/Top-10 concentration share and triggers concentrationAlert", () => {
    const traders = [
      makeTrader("t1", "One", "US"),
      makeTrader("t2", "Two", "US"),
      makeTrader("t3", "Three", "GB"),
      makeTrader("t4", "Four", "CA"),
    ];
    const payouts = [
      makePayout("p1", "t1", 30_000, "paid", 2),
      makePayout("p2", "t2", 20_000, "paid", 3),
      makePayout("p3", "t3", 10_000, "paid", 4),
      makePayout("p4", "t4", 40_000, "paid", 5),
    ];
    const report = computeHighestEarnersReport({
      traders,
      accounts: traders.map((t) => makeAccount(`a-${t.id}`, t.id)),
      challenges: traders.map((t) => makeChallenge(`c-${t.id}`, t.id, 100_000)),
      payouts,
      breaches: [],
      amlAlerts: [],
      clusters: [],
      range: "all",
      policy: DEFAULT_WHALE_POLICY,
      referenceNowMs: NOW,
    });

    // Top 3 = 40k + 30k + 20k = 90k out of 100k = 90%
    assert.equal(report.totalDisbursedUsd, 100_000);
    assert.equal(report.top3SharePct, 90);
    assert.equal(report.top10SharePct, 100);
    assert.equal(report.concentrationAlert, true);
    assert.equal(report.topCountry, "US"); // 30k + 20k = 50k
    assert.equal(report.topCountryDisbursedUsd, 50_000);
  });

  it("applies date range filtering accurately against referenceNowMs", () => {
    const t1 = makeTrader("t1", "Recent", "US");
    const payouts = [
      makePayout("p1", "t1", 2_000, "paid", 10),
      makePayout("p2", "t1", 5_000, "paid", 60),
      makePayout("p3", "t1", 9_000, "paid", 200),
    ];
    const r30 = computeHighestEarnersReport({
      traders: [t1],
      accounts: [makeAccount("a1", "t1")],
      challenges: [makeChallenge("c1", "t1", 100_000)],
      payouts,
      breaches: [],
      amlAlerts: [],
      clusters: [],
      range: "30d",
      policy: DEFAULT_WHALE_POLICY,
      referenceNowMs: NOW,
    });
    const r90 = computeHighestEarnersReport({
      traders: [t1],
      accounts: [makeAccount("a1", "t1")],
      challenges: [makeChallenge("c1", "t1", 100_000)],
      payouts,
      breaches: [],
      amlAlerts: [],
      clusters: [],
      range: "90d",
      policy: DEFAULT_WHALE_POLICY,
      referenceNowMs: NOW,
    });

    assert.equal(r30.rows[0].disbursedPayoutsUsd, 2_000);
    assert.equal(r90.rows[0].disbursedPayoutsUsd, 7_000);
  });

  it("overlays live risk signals and routes recommendedAction by precedence", () => {
    const tAudit = makeTrader("t-audit", "AML Hold", "US");
    const tABook = makeTrader("t-abook", "Clean Whale", "GB");
    const tCap = makeTrader("t-cap", "High Multiple", "DE");
    const tMon = makeTrader("t-mon", "Standard", "FR");

    const report = computeHighestEarnersReport({
      traders: [tAudit, tABook, tCap, tMon],
      accounts: [
        makeAccount("a1", "t-audit"),
        makeAccount("a2", "t-abook"),
        makeAccount("a3", "t-cap"),
        makeAccount("a4", "t-mon"),
      ],
      challenges: [
        makeChallenge("c1", "t-audit", 100_000),
        makeChallenge("c2", "t-abook", 100_000),
        makeChallenge("c3", "t-cap", 100_000), // fee $600 -> 3x = $1800
        makeChallenge("c4", "t-mon", 100_000), // fee $600
      ],
      payouts: [
        makePayout("p1", "t-audit", 9_000, "paid", 2),
        makePayout("p2", "t-abook", 8_000, "paid", 2),
        makePayout("p3", "t-cap", 2_400, "paid", 2), // 4x >= 3x cap, < $5k
        makePayout("p4", "t-mon", 900, "paid", 2), // 1.5x, < $5k
      ],
      breaches: [
        { traderId: "t-abook", severity: "warning", status: "resolved" },
        { traderId: "t-audit", severity: "critical", status: "open" },
      ],
      amlAlerts: [
        { traderId: "t-audit", status: "investigating", payoutHold: true },
        { traderId: "t-abook", status: "cleared", payoutHold: true },
        { traderId: "t-cap", status: "blocked", payoutHold: true },
      ],
      clusters: [
        { id: "CL-1", traderIds: ["t-abook"], status: "dismissed" },
        { id: "CL-2", traderIds: ["t-audit"], status: "escalated" },
      ],
      range: "all",
      policy: DEFAULT_WHALE_POLICY,
      referenceNowMs: NOW,
    });

    const byId = new Map(report.rows.map((r) => [r.trader.id, r]));
    assert.equal(byId.get("t-audit")?.amlHoldActive, true);
    assert.equal(byId.get("t-audit")?.openBreachesCount, 1);
    assert.equal(byId.get("t-audit")?.clusterHitCount, 1);
    assert.equal(byId.get("t-audit")?.recommendedAction, "audit_review");

    assert.equal(byId.get("t-abook")?.isFlagged, false);
    assert.equal(byId.get("t-abook")?.recommendedAction, "graduate_a_book");

    assert.equal(byId.get("t-cap")?.isFlagged, false);
    assert.equal(byId.get("t-cap")?.recommendedAction, "cap_allocation");

    assert.equal(byId.get("t-mon")?.recommendedAction, "monitor");
  });

  it("supports filtering, sorting, validation, and CSV export mapping", () => {
    const t1 = makeTrader("t1", "Alpha One", "US");
    const t2 = makeTrader("t2", "Beta Two", "DE");
    const report = computeHighestEarnersReport({
      traders: [t1, t2],
      accounts: [makeAccount("a1", "t1", "funded", 100_000), makeAccount("a2", "t2", "funded", 200_000)],
      challenges: [makeChallenge("c1", "t1", 50_000), makeChallenge("c2", "t2", 200_000)],
      payouts: [makePayout("p1", "t1", 6_000, "paid", 2), makePayout("p2", "t2", 1_000, "paid", 3)],
      breaches: [],
      amlAlerts: [],
      clusters: [],
      range: "all",
      policy: DEFAULT_WHALE_POLICY,
      actionsByTraderId: {
        t1: {
          tag: "graduate_a_book",
          reason: "Consistent organic edge over 6 months",
          actor: "sarah",
          atIso: daysBefore(1),
        },
      },
      referenceNowMs: NOW,
    });

    const aBook = filterAndSortEarnerRows(report.rows, {
      search: "",
      country: "all",
      segment: "a_book_candidate",
      sortKey: "disbursed",
      extractionCap: DEFAULT_WHALE_POLICY.whaleExtractionMultipleCap,
    });
    assert.equal(aBook.length, 1);
    assert.equal(aBook[0].trader.id, "t1");

    const byCapital = filterAndSortEarnerRows(report.rows, {
      search: "",
      country: "all",
      segment: "all",
      sortKey: "funded_capital",
      extractionCap: DEFAULT_WHALE_POLICY.whaleExtractionMultipleCap,
    });
    assert.equal(byCapital[0].trader.id, "t2");

    assert.ok(validateWhaleActionRationale("short") !== null);
    assert.equal(validateWhaleActionRationale("Verified organic execution flow"), null);
    assert.ok(validateWhalePolicy({ ...DEFAULT_WHALE_POLICY, baseFeeRatePct: 0 }) !== null);
    assert.equal(validateWhalePolicy(DEFAULT_WHALE_POLICY), null);

    const csv = buildHighestEarnersCsvRows(report.rows);
    assert.equal(csv.length, 2);
    assert.equal(csv[0].traderId, "t1");
    assert.equal(csv[0].appliedAction, "graduate_a_book");
  });
});
