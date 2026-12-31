import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ChallengeCommercialState, CouponConfig } from "@/lib/challenge-commercial-policy-store";
import {
  auditCommercialPolicyHealth,
  buildAppliedPoliciesCsvRows,
  buildCouponsCsvRows,
  enrichCoupons,
  filterCoupons,
  generatePromoCode,
  simulatePromoMarginImpact,
  validateCommercialThresholds,
  validateCouponInput,
} from "./challenge-commercial-policy-logic";

const NOW = new Date("2026-12-31T00:00:00.000Z").getTime();

const COUPONS: CouponConfig[] = [
  { id: "c1", code: "ALPHA40", description: "40% promo", discountType: "percentage", discountValue: 40, maxUses: 100, currentUses: 20, applicablePrograms: [], enabled: true },
  { id: "c2", code: "PAUSE10", description: "Paused", discountType: "percentage", discountValue: 10, maxUses: 50, currentUses: 5, applicablePrograms: [], enabled: false },
  { id: "c3", code: "OLD15", description: "Expired", discountType: "percentage", discountValue: 15, maxUses: 50, currentUses: 5, expiresAt: "2026-11-01T00:00:00.000Z", applicablePrograms: [], enabled: true },
  { id: "c4", code: "FULL20", description: "Maxed out", discountType: "fixed", discountValue: 100, maxUses: 10, currentUses: 10, applicablePrograms: [], enabled: true },
];

describe("challenge-commercial-policy-logic", () => {
  it("classifies coupon lifecycle states and dilution flags accurately", () => {
    const enriched = enrichCoupons(COUPONS, NOW);
    assert.equal(enriched.find((c) => c.coupon.id === "c1")?.statusKey, "active");
    assert.equal(enriched.find((c) => c.coupon.id === "c1")?.marginRiskFlag, "high_dilution");
    assert.equal(enriched.find((c) => c.coupon.id === "c2")?.statusKey, "paused");
    assert.equal(enriched.find((c) => c.coupon.id === "c3")?.statusKey, "expired");
    assert.equal(enriched.find((c) => c.coupon.id === "c4")?.statusKey, "depleted");

    const active = filterCoupons(enriched, { search: "", status: "active" });
    assert.equal(active.length, 1);
    assert.equal(buildCouponsCsvRows(active).length, 1);
  });

  it("audits double-dipping and active high-dilution coupons", () => {
    const enriched = enrichCoupons(COUPONS, NOW);
    const mockState: ChallengeCommercialState = {
      freeRetryPolicy: { enabled: true, maxFreeRetries: 2, conditions: { minProfitPct: 0, maxDrawdownPct: 5, minTradingDays: 5, requireNoBreaches: true }, cooldownDays: 7 },
      sizeChangePolicy: { enabled: true, allowUpgrade: true, allowDowngrade: true, maxChangePct: 50, feeStructure: { upgradeFeePct: 10, downgradeRefundPct: 5 }, requireApproval: false, approvalRoles: [] },
      feeCreditPolicy: { enabled: true, creditPct: 60, conditions: { minTradingDays: 5, requireProfit: true, requireNoBreaches: true }, applicationTiming: "funded" },
      refundPolicy: { enabled: true, refundPct: 80, conditions: { minProfitPct: 0, maxDrawdownPct: 5, minTradingDays: 5, requireNoBreaches: true }, timing: "first-payout" },
      coupons: COUPONS,
      appliedPolicies: {},
      lastProcessedSeq: 0,
    };
    const issues = auditCommercialPolicyHealth(mockState, enriched);
    assert.ok(issues.some((i) => i.id === "double-dip-refund"));
    assert.ok(issues.some((i) => i.id === "high-dilution-coupons"));
    assert.ok(issues.some((i) => i.id === "size-change-auto"));
  });

  it("simulates promo margin dilution and validates coupons & thresholds", () => {
    const healthy = simulatePromoMarginImpact({
      baseTicketUsd: 549,
      discountType: "percentage",
      discountValue: 10,
      affiliatePct: 12,
      pspPct: 3.5,
      expectedPassRatePct: 10,
      refundOnFirstPayout: true,
      expectedPayoutCostPerPassUsd: 1400,
    });
    assert.equal(healthy.verdict, "healthy");

    const dilutive = simulatePromoMarginImpact({
      baseTicketUsd: 549,
      discountType: "percentage",
      discountValue: 65,
      affiliatePct: 12,
      pspPct: 3.5,
      expectedPassRatePct: 15,
      refundOnFirstPayout: true,
      expectedPayoutCostPerPassUsd: 1400,
    });
    assert.equal(dilutive.verdict, "dilutive");

    assert.ok(
      validateCouponInput(
        { code: "alpha40", description: "", discountType: "percentage", discountValue: 120, maxUses: 0, expiresAt: "", applicablePrograms: [], enabled: true },
        COUPONS,
        null,
      ).length >= 3,
    );
    assert.equal(
      validateCouponInput(
        { code: "ALPHA40", description: "Self edit", discountType: "percentage", discountValue: 20, maxUses: 100, expiresAt: "", applicablePrograms: [], enabled: true },
        COUPONS,
        "c1",
      ).length,
      0,
    );
    assert.ok(generatePromoCode("VIP").startsWith("VIP-"));
    assert.ok(
      validateCommercialThresholds({
        maxFreeRetries: 20,
        cooldownDays: 7,
        retryMinProfitPct: 0,
        retryMaxDdPct: 5,
        retryMinDays: 5,
        feeCreditPct: 120,
        feeCreditCapUsd: 500,
        feeCreditTiming: "funded",
        refundPct: 100,
        refundMaxUsd: 1000,
        refundTiming: "first-payout",
        sizeAllowUpgrade: true,
        sizeAllowDowngrade: true,
        sizeMaxChangePct: 50,
        sizeUpgradeFeePct: 10,
        sizeDowngradeRefundPct: 5,
        sizeRequireApproval: true,
      }).length >= 2,
    );
    assert.equal(
      buildAppliedPoliciesCsvRows([
        { subject: "A", challengeId: "C1", freeRetriesUsed: 1, freeRetriesRemaining: 1, feeCreditAmount: 0, refundAmount: 499 },
      ]).length,
      1,
    );
  });
});
