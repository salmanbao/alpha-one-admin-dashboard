import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type {
  CryptoPartialPayCase,
  TenantCheckoutMethodConfig,
} from "@pfaas/platform-core";
import {
  DEFAULT_CRYPTO_TRIAGE_POLICY,
  SEED_ACQUIRER_MIDS,
  SEED_ROUTING_RULES,
  buildCheckoutProvidersCsvRows,
  computeCheckoutEconomics,
  evaluateCryptoCasePolicy,
  evaluateMidHealth,
  simulateSmartPaymentRouting,
  validateMethodCustomization,
} from "@/modules/challenges/checkout-providers-logic";

const SAMPLE_METHODS: TenantCheckoutMethodConfig[] = [
  {
    tenantId: "tenant-alpha",
    methodId: "card",
    processorId: "cko-live",
    kycRequiredBeforeCheckout: false,
    platformProvisioned: true,
    platformLocked: false,
    firmEnabledForTraders: true,
    sortOrder: 1,
    processorName: "Checkout.com",
    environment: "live",
    platformFeePct: 2.9,
    fixedFeeUsd: 0.3,
    minAmountUsd: 10,
    maxAmountUsd: 10000,
    supportedCurrencies: ["USD", "EUR"],
    passFeeToTrader: true,
    traderFeeSurchargePct: 1.5,
  },
  {
    tenantId: "tenant-alpha",
    methodId: "crypto",
    processorId: "cko-live",
    kycRequiredBeforeCheckout: false,
    platformProvisioned: true,
    platformLocked: false,
    firmEnabledForTraders: true,
    sortOrder: 2,
    processorName: "Match2Pay",
    environment: "live",
    platformFeePct: 0.9,
    fixedFeeUsd: 0,
    minAmountUsd: 25,
    maxAmountUsd: 50000,
    supportedCurrencies: ["USD"],
    passFeeToTrader: false,
    traderFeeSurchargePct: 0,
  },
];

describe("checkout-providers-logic", () => {
  it("evaluates Visa VAMP chargeback thresholds and monthly cap utilization", () => {
    const healthy = evaluateMidHealth(SEED_ACQUIRER_MIDS[0]);
    assert.equal(healthy.chargebackRisk, "healthy");
    assert.equal(healthy.capRisk, "healthy");

    const watch = evaluateMidHealth(SEED_ACQUIRER_MIDS[1]);
    assert.equal(watch.chargebackRisk, "watch");
    assert.equal(watch.capRisk, "near_cap");

    const breach = evaluateMidHealth({
      ...SEED_ACQUIRER_MIDS[0],
      chargebackRatioPct: 0.95,
      monthlyVolumeUsedUsd: 1490000,
      monthlyVolumeCapUsd: 1500000,
    });
    assert.equal(breach.chargebackRisk, "vamp_breach");
    assert.equal(breach.capRisk, "exhausted");
    assert.ok(breach.alerts.length >= 2);
  });

  it("routes by geo/ticket, fails over halted MIDs, cascades soft declines, and halts hard declines", () => {
    const softEu = simulateSmartPaymentRouting({
      region: "EU",
      amountUsd: 549,
      declineCode: "do_not_honor",
      cascadeEnabled: true,
      mids: SEED_ACQUIRER_MIDS,
      rules: SEED_ROUTING_RULES,
    });
    assert.equal(softEu.primaryMidName, "Checkout.com EU / UK Primary");
    assert.equal(softEu.shouldCascade, true);
    assert.equal(softEu.force3ds, false);

    const hardDecline = simulateSmartPaymentRouting({
      region: "US",
      amountUsd: 1500,
      declineCode: "stolen_card",
      cascadeEnabled: true,
      mids: SEED_ACQUIRER_MIDS,
      rules: SEED_ROUTING_RULES,
    });
    assert.equal(hardDecline.shouldCascade, false);
    assert.equal(hardDecline.force3ds, true);

    const haltedPrimary = SEED_ACQUIRER_MIDS.map((m) =>
      m.id === "MID-CKO-EU" ? { ...m, status: "halted" as const } : m,
    );
    const failover = simulateSmartPaymentRouting({
      region: "EU",
      amountUsd: 500,
      declineCode: "issuer_timeout",
      cascadeEnabled: true,
      mids: haltedPrimary,
      rules: SEED_ROUTING_RULES,
    });
    assert.equal(failover.failoverTriggered, true);
    assert.notEqual(failover.primaryMidName, "Checkout.com EU / UK Primary");
  });

  it("evaluates crypto partial-pay policy thresholds accurately", () => {
    const baseCase: CryptoPartialPayCase = {
      id: "CRY-1",
      orderId: "ORD-1",
      traderName: "Alice",
      traderEmail: "alice@example.com",
      challengePlan: "100K 2-Step",
      asset: "USDT-TRC20",
      txHash: "0xabc",
      detectedAt: "5m ago",
      expectedUsd: 500,
      receivedUsd: 497,
      issueType: "underpayment",
      status: "open",
    };

    assert.equal(
      evaluateCryptoCasePolicy(baseCase, DEFAULT_CRYPTO_TRIAGE_POLICY).recommendation,
      "auto_waive",
    );
    assert.equal(
      evaluateCryptoCasePolicy(
        { ...baseCase, receivedUsd: 470 },
        DEFAULT_CRYPTO_TRIAGE_POLICY,
      ).recommendation,
      "manual_approval",
    );
    assert.equal(
      evaluateCryptoCasePolicy(
        { ...baseCase, receivedUsd: 400 },
        DEFAULT_CRYPTO_TRIAGE_POLICY,
      ).recommendation,
      "reject_shortfall",
    );
    assert.equal(
      evaluateCryptoCasePolicy(
        { ...baseCase, issueType: "overpayment", receivedUsd: 525 },
        DEFAULT_CRYPTO_TRIAGE_POLICY,
      ).recommendation,
      "refund_overpay",
    );
    assert.equal(
      evaluateCryptoCasePolicy(
        { ...baseCase, issueType: "late_confirmation", receivedUsd: 500 },
        DEFAULT_CRYPTO_TRIAGE_POLICY,
      ).recommendation,
      "late_force_provision",
    );
  });

  it("computes economics, validates card surcharge compliance, and builds CSV rows", () => {
    const econ = computeCheckoutEconomics(SAMPLE_METHODS, SEED_ACQUIRER_MIDS, 549);
    assert.ok(econ.blendedFeePct > 0);
    assert.ok(econ.totalReserveHeldUsd > 100000);
    assert.equal(econ.vampAlertCount, 1);
    assert.equal(econ.nearCapMidCount, 1);

    const cardWarn = validateMethodCustomization({
      methodId: "card",
      passFeeToTrader: true,
      surchargePct: 4.2,
    });
    assert.equal(cardWarn.errors.length, 0);
    assert.equal(cardWarn.warnings.length, 1);

    const bad = validateMethodCustomization({
      methodId: "card",
      passFeeToTrader: true,
      surchargePct: 12,
    });
    assert.equal(bad.errors.length, 1);

    const csv = buildCheckoutProvidersCsvRows(SAMPLE_METHODS, SEED_ACQUIRER_MIDS);
    assert.equal(csv.length, SAMPLE_METHODS.length + SEED_ACQUIRER_MIDS.length);
  });
});
