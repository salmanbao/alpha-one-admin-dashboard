import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RISK_STATS_BENCHMARKS,
  buildRiskStatisticsCsvRows,
  computeRiskStatisticsReport,
  filterPayoutsByRange,
  simulateActuarialStress,
} from "./risk-statistics-logic";
import type {
  Breach,
  Challenge,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

const REF_NOW = Date.parse("2026-12-20T12:00:00Z");

const TRADERS: Trader[] = [
  {
    id: "tr-1",
    tenantId: "t1",
    name: "Alice",
    email: "a@example.com",
    country: "UK",
    status: "active",
    joinedAt: "2026-08-01T00:00:00Z",
    challengePhase: "funded",
    accountBalance: 100_000,
    equity: 105_000,
    totalPnl: 5000,
    winRate: 56,
    trades: 40,
  },
  {
    id: "tr-2",
    tenantId: "t1",
    name: "Bob",
    email: "b@example.com",
    country: "DE",
    status: "breached",
    joinedAt: "2026-09-01T00:00:00Z",
    challengePhase: "phase-2",
    accountBalance: 200_000,
    equity: 182_000,
    totalPnl: -18_000,
    winRate: 38,
    trades: 55,
  },
];

const CHALLENGES: Challenge[] = [
  {
    id: "ch-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    name: "2-Step Pro",
    phase: "funded",
    accountSize: 100_000,
    profitTarget: 8000,
    maxDrawdown: 10000,
    dailyDrawdown: 5000,
    progressPct: 100,
    daysLeft: 0,
    currentProfit: 5000,
    status: "funded",
    createdAt: "2026-08-01T00:00:00Z",
  },
  {
    id: "ch-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob",
    name: "2-Step Pro",
    phase: "failed",
    accountSize: 200_000,
    profitTarget: 16000,
    maxDrawdown: 20000,
    dailyDrawdown: 10000,
    progressPct: 0,
    daysLeft: 0,
    currentProfit: -18000,
    status: "failed",
    createdAt: "2026-09-01T00:00:00Z",
  },
];

const PAYOUTS: Payout[] = [
  {
    id: "po-old",
    reference: "PO-OLD-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    amount: 400,
    currency: "USD",
    method: "bank-transfer",
    status: "paid",
    profitSplit: 80,
    createdAt: "2025-06-01T00:00:00Z", // >1y old
  },
  {
    id: "po-recent",
    reference: "PO-REC-2",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    amount: 500,
    currency: "USD",
    method: "crypto",
    status: "paid",
    profitSplit: 80,
    createdAt: "2026-12-10T00:00:00Z",
  },
  {
    id: "po-pending",
    reference: "PO-PEN-3",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    amount: 300,
    currency: "USD",
    method: "crypto",
    status: "pending",
    profitSplit: 80,
    createdAt: "2026-12-18T00:00:00Z",
  },
  {
    id: "po-rejected",
    reference: "PO-REJ-4",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    amount: 9999,
    currency: "USD",
    method: "crypto",
    status: "rejected",
    profitSplit: 80,
    createdAt: "2026-12-15T00:00:00Z",
  },
];

const ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    login: "1001",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100_000,
    equity: 105_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-08-01T00:00:00Z",
  },
  {
    id: "acc-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob",
    login: "1002",
    platform: "MT5",
    type: "challenge",
    phase: "phase-2",
    balance: 200_000,
    equity: 182_000,
    leverage: "1:100",
    currency: "USD",
    status: "breached",
    createdAt: "2026-09-01T00:00:00Z",
  },
];

const BREACHES: Breach[] = [
  {
    id: "br-1",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob",
    accountId: "acc-2",
    type: "daily-drawdown",
    rule: "Daily DD 5%",
    triggeredAt: "2026-12-10T00:00:00Z",
    severity: "critical",
    status: "open",
  },
];

describe("risk-statistics-logic", () => {
  it("returns all historical payouts when range is 'all' and filters accurately for '30d'", () => {
    assert.equal(filterPayoutsByRange(PAYOUTS, "all", REF_NOW).length, 4);
    assert.equal(filterPayoutsByRange(PAYOUTS, "30d", REF_NOW).length, 3);
  });

  it("excludes rejected payouts, separates pending liability, and computes consistent cohort economics", () => {
    const report = computeRiskStatisticsReport({
      challenges: CHALLENGES,
      payouts: PAYOUTS,
      traders: TRADERS,
      accounts: ACCOUNTS,
      breaches: BREACHES,
      range: "all",
      benchmarks: DEFAULT_RISK_STATS_BENCHMARKS, // 0.6%
      referenceNowMs: REF_NOW,
    });

    // Total accountSize = 300,000 * 0.006 = 1800 fee revenue
    assert.equal(report.totalRevenueUsd, 1800);
    // Disbursed = 400 + 500 = 900 (excludes 9999 rejected and 300 pending!)
    assert.equal(report.totalDisbursedPayoutsUsd, 900);
    assert.equal(report.totalPendingPayoutsUsd, 300);
    assert.equal(report.overallPayoutRatioPct, 50);
    assert.equal(report.overallMarginPct, 50);

    // Repeat payout funnel stage (Alice has 2 disbursed payouts)
    assert.equal(report.funnel.find((f) => f.id === "first_payout")?.count, 1);
    assert.equal(report.funnel.find((f) => f.id === "repeat_payout")?.count, 1);

    // Breach cause shares
    assert.equal(report.breachCauses.find((b) => b.type === "daily-drawdown")?.sharePct, 100);

    // Drawdown buckets
    assert.equal(report.drawdownBuckets.find((b) => b.id === "profit")?.count, 1);
    assert.equal(report.drawdownBuckets.find((b) => b.id === "dd-8plus")?.count, 1);

    // Consistent country fee basis
    const uk = report.countryRows.find((c) => c.country === "UK")!;
    assert.equal(uk.revenueUsd, 600);
    assert.equal(uk.disbursedPayoutsUsd, 900);
    assert.equal(uk.netContributionUsd, -300);
  });

  it("simulates 2-lever actuarial stress and builds CSV rows", () => {
    const stress = simulateActuarialStress(10_000, 4_000, 20, 25);
    assert.equal(stress.stressedRevenueUsd, 8_000);
    assert.equal(stress.stressedPayoutsUsd, 5_000);
    assert.equal(stress.stressedPayoutRatioPct, 62.5);
    assert.equal(stress.stressedMarginPct, 37.5);
    assert.equal(stress.netProfitDeltaUsd, -3_000);

    const report = computeRiskStatisticsReport({
      challenges: CHALLENGES,
      payouts: PAYOUTS,
      traders: TRADERS,
      accounts: ACCOUNTS,
      breaches: BREACHES,
      range: "all",
      benchmarks: DEFAULT_RISK_STATS_BENCHMARKS,
      referenceNowMs: REF_NOW,
    });
    const allRows = buildRiskStatisticsCsvRows(report, "all");
    const sections = new Set(allRows.map((r) => r.section));
    assert.ok(sections.has("Challenge"));
    assert.ok(sections.has("Country"));
    assert.ok(sections.has("Size Band"));
    assert.ok(sections.has("Funnel"));
    assert.ok(sections.has("Breach Cause"));
  });
});
