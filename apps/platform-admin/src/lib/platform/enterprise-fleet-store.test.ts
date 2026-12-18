import { describe, expect, it } from "vitest";
import {
  buildResellerIntakeUrl,
  computeConfigDrift,
  computeHoldingGroupRollup,
  computeResellerMonthlyCommission,
  evaluateDealDeskQuote,
  evaluateDsarLegalHold,
  evaluateReleaseRingGate,
  evaluateSymbolConcentration,
  evaluateTenantVampHealth,
  reconcileCmeExchangeFees,
  reconcileVendorPayable,
} from "./enterprise-fleet-logic";

describe("enterprise-fleet-logic (Platform Super Admin 14-console pure rules)", () => {
  it("computes holding group rollup and Enterprise Holding 18% discount at >= $4M GMV", () => {
    const rollup = computeHoldingGroupRollup([
      { tenantId: "t1", tenantName: "Alpha", monthlyGmvUsd: 3_420_000, monthlyFeeUsd: 10_000, activeTraders: 4280 },
      { tenantId: "t2", tenantName: "Beta", monthlyGmvUsd: 1_850_000, monthlyFeeUsd: 4_900, activeTraders: 2190 },
    ]);
    expect(rollup.aggregateGmvUsd).toBe(5_270_000);
    expect(rollup.volumeDiscountPct).toBe(18);
    expect(rollup.netConsolidatedInvoiceUsd).toBe(12_218);
    expect(rollup.tierLabel).toBe("Enterprise Holding (18%)");
  });

  it("computes reseller recurring commission and builds co-branded intake link", () => {
    const comm = computeResellerMonthlyCommission({
      subTenantMonthlyFeesUsd: 10_000,
      subTenantMonthlyGmvUsd: 2_000_000,
      feeSharePct: 20,
      gmvBps: 10,
    });
    expect(comm.feeCommissionUsd).toBe(2000);
    expect(comm.gmvCommissionUsd).toBe(2000);
    expect(comm.totalCommissionUsd).toBe(4000);
    expect(buildResellerIntakeUrl("https://admin.alpha1.io/", "Vanguard-WL!")).toBe(
      "https://admin.alpha1.io/apply?partner=vanguard-wl",
    );
  });

  it("routes Deal Desk quotes exceeding 20% discount to Approval Center", () => {
    const standard = evaluateDealDeskQuote({
      listSetupFeeUsd: 20_000,
      quotedSetupFeeUsd: 18_000,
      listMonthlyFeeUsd: 10_000,
      quotedMonthlyFeeUsd: 8_500,
      gmvRevShareBps: 35,
      includedServers: 2,
      kycPassThroughUsd: 1.85,
      termMonths: 12,
    });
    expect(standard.requiresApprovalCenter).toBe(false);

    const deepDiscount = evaluateDealDeskQuote({
      listSetupFeeUsd: 20_000,
      quotedSetupFeeUsd: 12_000,
      listMonthlyFeeUsd: 10_000,
      quotedMonthlyFeeUsd: 7_200,
      gmvRevShareBps: 35,
      includedServers: 2,
      kycPassThroughUsd: 1.85,
      termMonths: 12,
    });
    expect(deepDiscount.requiresApprovalCenter).toBe(true);
    expect(deepDiscount.monthlyDiscountPct).toBe(28);
  });

  it("detects sibling config drift against a Golden Blueprint", () => {
    const golden = {
      challengeCatalogVersion: "v4.2",
      dailyDrawdownLimitPct: 5,
      maxDrawdownLimitPct: 10,
      payoutSplitCapPct: 80,
      kycProvider: "Sumsub",
      checkoutStack: ["Stripe", "Apple Pay"],
      emailTemplatesVersion: "v3.8",
      rbacTemplateVersion: "v2.4",
    };
    const sibling = {
      ...golden,
      dailyDrawdownLimitPct: 4,
      payoutSplitCapPct: 90,
      checkoutStack: ["Stripe"],
    };
    const diffs = computeConfigDrift(golden, sibling);
    expect(diffs).toHaveLength(3);
    expect(diffs.some((d) => d.key === "dailyDrawdownLimitPct" && d.severity === "critical")).toBe(true);
  });

  it("classifies systemic symbol directional concentration risk accurately", () => {
    const res = evaluateSymbolConcentration({
      symbol: "XAUUSD",
      longNotionalUsd: 88_400_000,
      shortNotionalUsd: 19_200_000,
      activeTenants: 14,
      totalTenants: 16,
    });
    expect(res.dominantSide).toBe("LONG");
    expect(res.riskTier).toBe("critical");
    expect(res.netDirectionalUsd).toBe(69_200_000);
  });

  it("reconciles CME exchange redistribution fees and flags Pro-status discrepancies", () => {
    const res = reconcileCmeExchangeFees({
      nonProSeats: 842,
      proSeats: 18,
      flaggedProDiscrepancies: 6,
      billedToTenantUsd: 12_534,
    });
    expect(res.expectedExchangeFeeUsd).toBe(842 * 12 + 18 * 135);
    expect(res.discrepancyPenaltyExposureUsd).toBe(6 * (135 - 12));
    expect(res.status).toBe("audit_risk");
  });

  it("triggers automated card-checkout throttle when Visa VAMP combined ratio >= 0.80%", () => {
    const healthy = evaluateTenantVampHealth({
      cardTxCount30d: 4820,
      disputeCount30d: 14,
      tc40FraudAlerts30d: 9,
    });
    expect(healthy.autoThrottleTriggered).toBe(false);
    expect(healthy.status).toBe("healthy");

    const warning = evaluateTenantVampHealth({
      cardTxCount30d: 2150,
      disputeCount30d: 11,
      tc40FraudAlerts30d: 7,
    });
    expect(warning.autoThrottleTriggered).toBe(true);
    expect(warning.status).toBe("throttle_warning");
    expect(warning.recommendedReservePct).toBe(10);

    const breach = evaluateTenantVampHealth({
      cardTxCount30d: 1400,
      disputeCount30d: 9,
      tc40FraudAlerts30d: 5,
    });
    expect(breach.status).toBe("vamp_breach");
    expect(breach.recommendedReservePct).toBe(15);
  });

  it("flags negative wholesale vendor AP margin as COGS leakage", () => {
    const leakage = reconcileVendorPayable({
      wholesaleInvoiceUsd: 26_400,
      meteredTenantRecoveryUsd: 24_900,
    });
    expect(leakage.leakageFlag).toBe(true);
    expect(leakage.grossMarginUsd).toBe(-1500);
  });

  it("preserves 7-year AML/tax legal holds during GDPR DSAR erasure and issues proof hash", () => {
    const withPayout = evaluateDsarLegalHold({
      requestId: "DSAR-2026-081",
      traderEmail: "lukas.meyer@example.de",
      lastPayoutYear: 2025,
      currentYear: 2026,
      hasActiveDispute: false,
    });
    expect(withPayout.mustPreserveAmlTaxLedger).toBe(true);
    expect(withPayout.canHardDeleteFinancials).toBe(false);
    expect(withPayout.legalHoldExpiresYear).toBe(2032);
    expect(withPayout.certificateHash).toMatch(/^DSAR-[0-9A-F]{8}-[0-9A-F]{8}$/);

    const noPayout = evaluateDsarLegalHold({
      requestId: "DSAR-2026-082",
      traderEmail: "j.vance@example.com",
      hasActiveDispute: false,
    });
    expect(noPayout.mustPreserveAmlTaxLedger).toBe(false);
    expect(noPayout.canHardDeleteFinancials).toBe(true);
  });

  it("blocks canary release ring promotion when error rate exceeds 0.50%", () => {
    expect(evaluateReleaseRingGate({ errorRatePct: 0.18, p95LatencyMs: 196 }).canPromote).toBe(true);
    const blocked = evaluateReleaseRingGate({ errorRatePct: 0.62, p95LatencyMs: 288 });
    expect(blocked.canPromote).toBe(false);
    expect(blocked.blockedReason).toContain("0.62%");
  });
});
