import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { AddOnProduct } from "@/lib/add-on-entitlements-store";
import type { CouponConfig } from "@/lib/challenge-commercial-policy-store";
import type { ChallengeTemplateRecord } from "@/modules/challenges/challenge-templates-store";
import {
  SEED_MARKETPLACE_OFFERS,
  auditMarketplaceCatalog,
  buildMarketplaceCatalog,
  buildMarketplaceCsvRows,
  calculateMarketplaceCheckoutQuote,
  computeMarketplaceKpis,
  computePricePer10k,
  computeTierEffectivePrice,
  filterMarketplaceOffers,
} from "@/modules/challenges/challenge-marketplace-logic";

const SAMPLE_TEMPLATE: ChallengeTemplateRecord = {
  id: "wiz-elite-3step",
  name: "Elite 3-Step Pro",
  description: "Low-cost three-phase pathway.",
  type: "3-step",
  drawdownModel: "static",
  sizes: [
    { id: "w50", size: 50000, price: 249, split: 85 },
    { id: "w100", size: 100000, price: 449, split: 90 },
  ],
  phases: [
    { id: "p1", label: "Phase 1", target: 6, daily: 4, overall: 10, minDays: 3, timeLimited: false },
    { id: "p2", label: "Phase 2", target: 6, daily: 4, overall: 10, minDays: 3, timeLimited: false },
  ],
  fundedStage: {
    profitSplitPct: 85,
    payoutFrequency: "Weekly",
    firstWithdrawalDelay: "7 days",
    minPayoutUsd: 100,
    leverage: "1:100",
    maxLotSize: 20,
    allowWeekendHolding: true,
    allowNewsTrading: false,
    allowEaCopy: true,
    consistencyRule: true,
  },
  scalingPlan: {
    enabled: true,
    increaseSplitOnScale: true,
    triggerPayouts: 3,
    scalePctPerStep: 25,
    maxScaleAmount: 1000000,
    maxProfitSplitPct: 95,
  },
  addOns: [],
  publishedAt: "2026-12-01T00:00:00.000Z",
  publishedBy: "Sarah Chen",
};

const SAMPLE_ADDONS: AddOnProduct[] = [
  {
    id: "ao-express",
    name: "Express Payout",
    description: "Skip standard wait window",
    price: 49,
    currency: "USD",
    entitlementType: "express-payout",
    durationDays: 0,
    maxUses: 0,
    applicablePrograms: [],
    applicablePhases: [],
    enabled: true,
    order: 1,
  },
  {
    id: "ao-disabled",
    name: "Legacy Boost",
    description: "Retired add-on",
    price: 99,
    currency: "USD",
    entitlementType: "custom-leverage",
    durationDays: 0,
    maxUses: 0,
    applicablePrograms: [],
    applicablePhases: [],
    enabled: false,
    order: 2,
  },
];

const SAMPLE_COUPONS: CouponConfig[] = [
  {
    id: "cp-1",
    code: "SAVE20",
    description: "20% off",
    discountType: "percentage",
    discountValue: 20,
    maxUses: 100,
    currentUses: 12,
    applicablePrograms: [],
    enabled: true,
  },
  {
    id: "cp-2",
    code: "FLAT50",
    description: "$50 off 2-Step Standard",
    discountType: "fixed",
    discountValue: 50,
    maxUses: 50,
    currentUses: 5,
    applicablePrograms: ["2-Step Standard"],
    enabled: true,
  },
  {
    id: "cp-exp",
    code: "EXPIRED",
    description: "Old promo",
    discountType: "percentage",
    discountValue: 50,
    maxUses: 100,
    currentUses: 0,
    expiresAt: "2025-01-01T00:00:00.000Z",
    applicablePrograms: [],
    enabled: true,
  },
  {
    id: "cp-max",
    code: "MAXED",
    description: "Used up",
    discountType: "percentage",
    discountValue: 15,
    maxUses: 10,
    currentUses: 10,
    applicablePrograms: [],
    enabled: true,
  },
  {
    id: "cp-off",
    code: "DISABLED",
    description: "Turned off",
    discountType: "percentage",
    discountValue: 10,
    maxUses: 100,
    currentUses: 0,
    applicablePrograms: [],
    enabled: false,
  },
];

describe("challenge-marketplace-logic", () => {
  it("merges wizard-published templates with seeds, applies overrides, and sorts by order", () => {
    const catalog = buildMarketplaceCatalog([SAMPLE_TEMPLATE], {
      "wiz-elite-3step": {
        displayOrder: 0,
        badge: "popular",
        promoDiscountPct: 10,
        updatedBy: "Admin",
        updatedAt: "2026-12-10T00:00:00.000Z",
      },
      "mkt-instant": {
        visibility: "hidden",
        updatedBy: "Admin",
        updatedAt: "2026-12-10T00:00:00.000Z",
      },
    });

    assert.equal(catalog.length, SEED_MARKETPLACE_OFFERS.length + 1);
    assert.equal(catalog[0].id, "wiz-elite-3step");
    assert.equal(catalog[0].source, "wizard");
    assert.equal(catalog[0].promoDiscountPct, 10);
    assert.equal(catalog.find((o) => o.id === "mkt-instant")?.visibility, "hidden");
  });

  it("computes promo markdowns, add-ons, and coupon validation in checkout quotes", () => {
    const offer = buildMarketplaceCatalog([], {
      "mkt-2step-std": {
        promoDiscountPct: 10,
        updatedBy: "Admin",
        updatedAt: "2026-12-10T00:00:00.000Z",
      },
    }).find((o) => o.id === "mkt-2step-std")!;

    assert.equal(computeTierEffectivePrice(549, 10), 494);
    assert.equal(computePricePer10k(500, 100000), 50);

    const applied = calculateMarketplaceCheckoutQuote({
      offer,
      sizeId: "s100",
      selectedAddOnIds: ["ao-express", "ao-disabled"],
      addOns: SAMPLE_ADDONS,
      couponCode: "SAVE20",
      coupons: SAMPLE_COUPONS,
      nowIso: "2026-12-15T00:00:00.000Z",
    });
    assert.equal(applied.basePrice, 549);
    assert.equal(applied.subtotalAfterPromo, 494);
    assert.equal(applied.promoSavings, 55);
    assert.equal(applied.addOnsTotal, 49);
    assert.equal(applied.couponStatus, "applied");
    assert.equal(applied.couponDiscount, 98.8);
    assert.equal(applied.finalTotal, 444.2);

    const fixed = calculateMarketplaceCheckoutQuote({
      offer,
      sizeId: "s100",
      selectedAddOnIds: [],
      addOns: SAMPLE_ADDONS,
      couponCode: "FLAT50",
      coupons: SAMPLE_COUPONS,
      nowIso: "2026-12-15T00:00:00.000Z",
    });
    assert.equal(fixed.couponStatus, "applied");
    assert.equal(fixed.couponDiscount, 50);

    const turbo = SEED_MARKETPLACE_OFFERS.find((o) => o.id === "mkt-1step-turbo")!;
    const wrongProg = calculateMarketplaceCheckoutQuote({
      offer: turbo,
      sizeId: "t100",
      selectedAddOnIds: [],
      addOns: SAMPLE_ADDONS,
      couponCode: "FLAT50",
      coupons: SAMPLE_COUPONS,
      nowIso: "2026-12-15T00:00:00.000Z",
    });
    assert.equal(wrongProg.couponStatus, "invalid");

    for (const badCode of ["EXPIRED", "MAXED", "DISABLED", "UNKNOWN"]) {
      const q = calculateMarketplaceCheckoutQuote({
        offer,
        sizeId: "s100",
        selectedAddOnIds: [],
        addOns: SAMPLE_ADDONS,
        couponCode: badCode,
        coupons: SAMPLE_COUPONS,
        nowIso: "2026-12-15T00:00:00.000Z",
      });
      assert.equal(q.couponStatus, "invalid", `Expected ${badCode} to be invalid`);
    }
  });

  it("audits storefront readiness for zero live offers, duplicate popular badges, steep promos, inverted pricing, and missing add-ons", () => {
    const allHidden = SEED_MARKETPLACE_OFFERS.map((o) => ({
      ...o,
      visibility: "hidden" as const,
    }));
    const crit = auditMarketplaceCatalog(allHidden, [], []);
    assert.ok(crit.some((f) => f.id === "no-live-offers" && f.severity === "critical"));
    assert.ok(crit.some((f) => f.id === "no-addons" && f.severity === "info"));

    const problematic = [
      {
        ...SEED_MARKETPLACE_OFFERS[0],
        badge: "popular" as const,
        promoDiscountPct: 45,
        sizes: [
          { id: "x1", size: 10000, price: 100, splitPct: 80 },
          { id: "x2", size: 50000, price: 600, splitPct: 85 }, // inverted: $120/10k > $100/10k
        ],
      },
      {
        ...SEED_MARKETPLACE_OFFERS[1],
        badge: "popular" as const,
      },
    ];
    const warnings = auditMarketplaceCatalog(problematic, SAMPLE_COUPONS, SAMPLE_ADDONS);
    assert.ok(warnings.some((f) => f.id === "multiple-popular"));
    assert.ok(warnings.some((f) => f.id.startsWith("steep-promo-")));
    assert.ok(warnings.some((f) => f.id.startsWith("inverted-pricing-")));
    assert.ok(warnings.some((f) => f.id.startsWith("high-coupon-")));
  });

  it("computes KPIs, filters catalog, and builds SKU CSV rows", () => {
    const catalog = buildMarketplaceCatalog([SAMPLE_TEMPLATE], {});
    const kpis = computeMarketplaceKpis(catalog, SAMPLE_COUPONS, SAMPLE_ADDONS);
    assert.equal(kpis.totalOffers, 5);
    assert.equal(kpis.liveOffers, 5);
    assert.equal(kpis.totalSizeSkus, 20);
    assert.equal(kpis.activeAddOnsCount, 1);

    assert.equal(
      filterMarketplaceOffers(catalog, { visibility: "all", type: "instant", query: "" }).length,
      1,
    );
    assert.equal(
      filterMarketplaceOffers(catalog, { visibility: "all", type: "all", query: "elite" }).length,
      1,
    );

    const csv = buildMarketplaceCsvRows(catalog);
    assert.equal(csv.length, 20);
    assert.equal(csv[0]["Offer ID"], "mkt-2step-std");
  });
});
