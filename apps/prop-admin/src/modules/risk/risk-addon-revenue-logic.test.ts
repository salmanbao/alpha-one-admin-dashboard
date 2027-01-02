import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type {
  AddOnProduct,
  AddOnPurchase,
} from "../../lib/add-on-entitlements-store";
import type {
  Payout,
  Trader,
  TradingAccount,
} from "../../lib/platform/mock-data";
import {
  DEFAULT_ADDON_RISK_POLICY,
  buildAddonRevenueCsvRows,
  computeAddonRevenueReport,
  filterAndSortAddonRows,
  validateAddonActionRationale,
  validateAddonRiskPolicy,
} from "./risk-addon-revenue-logic";

const NOW = Date.parse("2027-01-01T00:00:00.000Z");
const daysBefore = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

const PRODUCTS: AddOnProduct[] = [
  {
    id: "addon-priority-support",
    name: "Priority Support",
    description: "2h SLA",
    price: 30,
    currency: "USD",
    entitlementType: "priority-support",
    durationDays: 30,
    maxUses: 0,
    applicablePrograms: [],
    applicablePhases: [],
    enabled: true,
    order: 1,
  },
  {
    id: "addon-extended-drawdown",
    name: "Extended Drawdown",
    description: "+2pt DD",
    price: 100,
    currency: "USD",
    entitlementType: "extended-drawdown",
    durationDays: 60,
    maxUses: 1,
    applicablePrograms: [],
    applicablePhases: ["funded"],
    enabled: true,
    order: 2,
  },
];

function makeTrader(id: string): Trader {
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
    winRate: 60,
    trades: 20,
  };
}

function makeAccount(id: string, traderId: string): TradingAccount {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: traderId,
    login: `LOG-${id}`,
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100_000,
    equity: 100_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: daysBefore(90),
  };
}

function makePurchase(
  id: string,
  traderId: string,
  product: AddOnProduct,
  status: AddOnPurchase["status"],
  daysAgo = 3,
): AddOnPurchase {
  return {
    id,
    traderId,
    accountId: `a-${traderId}`,
    addOnId: product.id,
    addOnName: product.name,
    entitlementType: product.entitlementType,
    price: product.price,
    currency: "USD",
    purchasedAt: daysBefore(daysAgo),
    usesRemaining: 1,
    status,
  };
}

function makePayout(
  id: string,
  traderId: string,
  amount: number,
  status: Payout["status"],
  daysAgo = 2,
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

describe("risk-addon-revenue-logic", () => {
  it("merges live purchases (subtracting refunds) and distinguishes pure service vs rule-relaxing risk cost", () => {
    const t1 = makeTrader("t-live");
    const report = computeAddonRevenueReport({
      products: PRODUCTS,
      purchases: [
        makePurchase("pur-1", t1.id, PRODUCTS[0], "active", 2),
        makePurchase("pur-2", t1.id, PRODUCTS[1], "active", 2),
        makePurchase("pur-3", t1.id, PRODUCTS[1], "refunded", 2),
      ],
      traders: [t1],
      accounts: [makeAccount("a-t-live", t1.id)],
      payouts: [
        makePayout("p1", t1.id, 1_000, "paid", 1),
        makePayout("p2", t1.id, 500, "pending", 1),
        makePayout("p3", t1.id, 9_000, "rejected", 1),
      ],
      breaches: [],
      range: "all",
      policy: DEFAULT_ADDON_RISK_POLICY,
      referenceNowMs: NOW,
    });

    const sup = report.rows.find((r) => r.product.id === "addon-priority-support")!;
    const dd = report.rows.find((r) => r.product.id === "addon-extended-drawdown")!;

    // Pure service has $0 attributed risk cost.
    assert.equal(sup.estimatedRiskCostUsd, 0);
    assert.equal(sup.health, "accretive");

    // Rule-relaxing extended-drawdown: live purchases = 2 ($200 gross, $100 refunded -> $100 net).
    // Holder payout = $1,000 * 15% * 1.35 = $202.50 risk cost -> negative net (-$102.50) => dilutive!
    assert.equal(dd.liveOrders, 2);
    assert.equal(dd.refundedCount, 1);
    assert.equal(dd.grossRevenueUsd, 200);
    assert.equal(dd.refundedRevenueUsd, 100);
    assert.equal(dd.netAddonRevenueUsd, 100);
    assert.equal(dd.estimatedRiskCostUsd, 202.5);
    assert.equal(dd.riskAdjustedNetUsd, -102.5);
    assert.equal(dd.health, "dilutive");
    assert.ok(dd.suggestedMinPriceUsd > dd.product.price);
    assert.equal(report.excludedPayoutsCount, 1);
  });

  it("filters by tier, health, date range, validates policy/rationale, and builds CSV rows", () => {
    const t1 = makeTrader("t-1");
    const r7 = computeAddonRevenueReport({
      products: PRODUCTS,
      purchases: [
        makePurchase("p1", t1.id, PRODUCTS[1], "active", 3),
        makePurchase("p2", t1.id, PRODUCTS[0], "active", 20), // outside 7d
      ],
      traders: [t1],
      accounts: [makeAccount("a1", t1.id)],
      payouts: [makePayout("pay1", t1.id, 1_000, "paid", 2)],
      breaches: [],
      range: "7d",
      policy: DEFAULT_ADDON_RISK_POLICY,
      referenceNowMs: NOW,
    });

    const ruleRelaxing = filterAndSortAddonRows(r7.rows, {
      search: "",
      riskTier: "rule_relaxing",
      health: "all",
      enabledFilter: "all",
      sortKey: "net_margin",
    });
    assert.equal(ruleRelaxing.length, 1);
    assert.equal(ruleRelaxing[0].product.id, "addon-extended-drawdown");

    assert.ok(validateAddonActionRationale("short") !== null);
    assert.equal(validateAddonActionRationale("Raised price to restore margin"), null);
    assert.ok(validateAddonRiskPolicy({ ...DEFAULT_ADDON_RISK_POLICY, payoutAttributionWeightPct: 90 }) !== null);
    assert.equal(validateAddonRiskPolicy(DEFAULT_ADDON_RISK_POLICY), null);

    const csv = buildAddonRevenueCsvRows(ruleRelaxing);
    assert.equal(csv.length, 1);
    assert.equal(csv[0].riskTier, "rule_relaxing");
    assert.equal(csv[0].health, "dilutive");
  });
});
