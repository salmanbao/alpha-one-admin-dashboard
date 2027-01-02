import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SharedPromoCoupon } from "@pfaas/platform-core";
import type {
  Breach,
  Payout,
  Trader,
  TradingAccount,
} from "../../lib/platform/mock-data";
import {
  DEFAULT_COUPON_ECONOMICS_POLICY,
  assignCouponToTrader,
  buildCouponVsPayoutsCsvRows,
  computeCouponVsPayoutsReport,
  filterAndSortCouponRows,
  validateCouponActionRationale,
  validateCouponPolicy,
} from "./risk-coupon-payouts-logic";

const NOW = Date.parse("2027-01-01T00:00:00.000Z");
const daysBefore = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

function makeCoupon(
  code: string,
  discountPct: number,
  source: SharedPromoCoupon["source"],
  active = true,
): SharedPromoCoupon {
  return {
    code,
    discountPct,
    source,
    description: `${code} promo`,
    affiliateCode: source === "affiliate" ? `${code}-AFF` : undefined,
    active,
    redemptions: 10,
    createdAt: daysBefore(90),
  };
}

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
  balance = 100_000,
): TradingAccount {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    login: `LOG-${id}`,
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance,
    equity: balance,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: daysBefore(90),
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

function makeBreach(id: string, traderId: string): Breach {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    accountId: `a-${traderId}`,
    type: "daily-drawdown",
    rule: "5% Daily DD",
    triggeredAt: daysBefore(2),
    severity: "critical",
    status: "open",
  };
}

describe("risk-coupon-payouts-logic", () => {
  it("preserves full-price baseline and computes exact subsidy and affiliate drag economics", () => {
    const coupons = [makeCoupon("AFF20", 20, "affiliate")];
    // Find one trader assigned to FULL_PRICE (null) and one assigned to AFF20.
    const pool = Array.from({ length: 40 }, (_, i) => makeTrader(`tr-${i}`, `Trader ${i}`));
    const fullPriceTrader = pool.find((t) => assignCouponToTrader(t, coupons) === null)!;
    const affTrader = pool.find((t) => assignCouponToTrader(t, coupons) !== null)!;

    assert.ok(fullPriceTrader);
    assert.ok(affTrader);

    const report = computeCouponVsPayoutsReport({
      coupons,
      traders: [fullPriceTrader, affTrader],
      accounts: [
        makeAccount("a-fp", fullPriceTrader.id, 100_000), // gross = $600
        makeAccount("a-aff", affTrader.id, 100_000), // gross = $600, -20% = $480, -15% aff = $408
      ],
      payouts: [
        makePayout("p1", fullPriceTrader.id, 150, "paid", 3), // PR = 150 / 600 = 25%
        makePayout("p2", affTrader.id, 306, "paid", 3), // PR = 306 / 408 = 75% (+50pp vs base)
        makePayout("p3", affTrader.id, 100, "pending", 1),
        makePayout("p4", affTrader.id, 5_000, "rejected", 2),
        makePayout("p5", affTrader.id, 2_000, "failed", 2),
      ],
      breaches: [],
      clusters: [],
      range: "all",
      policy: DEFAULT_COUPON_ECONOMICS_POLICY,
      referenceNowMs: NOW,
    });

    assert.equal(report.baselineRow.isBaseline, true);
    assert.equal(report.baselineRow.grossFeeUsd, 600);
    assert.equal(report.baselineRow.netFeeRevenueUsd, 600);
    assert.equal(report.baselineRow.payoutRatioPct, 25);

    const affRow = report.couponRows[0];
    assert.equal(affRow.code, "AFF20");
    assert.equal(affRow.grossFeeUsd, 600);
    assert.equal(affRow.discountSubsidyUsd, 120);
    assert.equal(affRow.affiliateDragUsd, 72);
    assert.equal(affRow.netFeeRevenueUsd, 408);
    assert.equal(affRow.disbursedPayoutsUsd, 306);
    assert.equal(affRow.pendingPayoutsUsd, 100);
    assert.equal(affRow.excludedPayoutsCount, 2);
    assert.equal(report.excludedPayoutsCount, 2);
    assert.equal(affRow.payoutRatioPct, 75);
    assert.equal(affRow.vsBaselinePrDeltaPct, 50);
    assert.equal(affRow.health, "bleeding");
    assert.equal(report.weightedAvgDiscountPct, 20);
  });

  it("elevates watch health on active collusion cluster hits and respects date range", () => {
    const coupons = [makeCoupon("WELCOME10", 10, "prop-admin")];
    const pool = Array.from({ length: 40 }, (_, i) => makeTrader(`cl-${i}`, `Cluster ${i}`));
    const couponTrader = pool.find((t) => assignCouponToTrader(t, coupons) !== null)!;

    const r7 = computeCouponVsPayoutsReport({
      coupons,
      traders: [couponTrader],
      accounts: [makeAccount(`a-${couponTrader.id}`, couponTrader.id, 100_000)],
      payouts: [
        makePayout("p1", couponTrader.id, 50, "paid", 3),
        makePayout("p2", couponTrader.id, 500, "paid", 20), // outside 7d
      ],
      breaches: [makeBreach("b1", couponTrader.id)],
      clusters: [
        { id: "C1", traderIds: [couponTrader.id], status: "escalated" },
        { id: "C2", traderIds: [couponTrader.id], status: "dismissed" },
      ],
      range: "7d",
      policy: DEFAULT_COUPON_ECONOMICS_POLICY,
      referenceNowMs: NOW,
    });

    const row = r7.couponRows[0];
    assert.equal(row.disbursedPayoutsUsd, 50);
    assert.equal(row.openBreachCount, 1);
    assert.equal(row.clusterHitCount, 1);
    assert.equal(row.health, "watch");
  });

  it("filters, sorts, validates policy/rationale, and includes baseline in CSV export", () => {
    const coupons = [
      makeCoupon("ACTIVE10", 10, "prop-admin", true),
      makeCoupon("PAUSED25", 25, "winback", false),
    ];
    const pool = Array.from({ length: 30 }, (_, i) => makeTrader(`f-${i}`, `F ${i}`));
    const report = computeCouponVsPayoutsReport({
      coupons,
      traders: pool,
      accounts: pool.map((t) => makeAccount(`a-${t.id}`, t.id, 100_000)),
      payouts: [],
      breaches: [],
      clusters: [],
      range: "all",
      policy: DEFAULT_COUPON_ECONOMICS_POLICY,
      referenceNowMs: NOW,
    });

    const pausedOnly = filterAndSortCouponRows(report.couponRows, {
      search: "",
      source: "all",
      health: "all",
      activeFilter: "paused",
      sortKey: "orders",
    });
    assert.equal(pausedOnly.length, 1);
    assert.equal(pausedOnly[0].code, "PAUSED25");

    assert.ok(validateCouponActionRationale("bad") !== null);
    assert.equal(validateCouponActionRationale("Pausing promo due to bonus abuse"), null);
    assert.ok(validateCouponPolicy({ ...DEFAULT_COUPON_ECONOMICS_POLICY, affiliateCommissionPct: 90 }) !== null);
    assert.equal(validateCouponPolicy(DEFAULT_COUPON_ECONOMICS_POLICY), null);

    const csv = buildCouponVsPayoutsCsvRows(pausedOnly, report.baselineRow);
    assert.equal(csv.length, 2);
    assert.equal(csv[0].code, "FULL_PRICE");
    assert.equal(csv[1].code, "PAUSED25");
  });
});
