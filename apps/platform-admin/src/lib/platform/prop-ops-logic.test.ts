import { describe, expect, it, beforeEach } from "vitest";
import {
  calculateClawbackDeduction,
  computeRepresentmentStrength,
  computeRuleSnapshotHash,
  evaluateAffiliateRisk,
  evaluateBookRoutingPolicy,
  evaluateFirmSolvency,
  evaluateMidHealth,
  runSolvencyStressScenario,
  scanMarketingCopyForCompliance,
  simulateShockExposure,
  type ChargebackRepresentmentCase,
  type FirmSolvencyRecord,
  type FleetAffiliatePartner,
  type MerchantMidRoute,
  type TenantExecutionPolicy,
} from "./prop-ops-logic";
import {
  applyPropOpsApproval,
  executeAffiliateClawback,
  publishRuleVersionSnapshot,
  resetPropOpsStoreForTests,
} from "./prop-ops-store";
import type { ApprovalRequest } from "./console-store";

describe("prop-ops-logic — Institutional Prop-Firm Governance", () => {
  it("evaluates A-Book / B-Book / Hybrid routing exposure and directional shock offset", () => {
    const policy: TenantExecutionPolicy = {
      id: "exec-test",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      engine: "cTrader",
      routingMode: "b_book",
      lpHedgeRatioPct: 20,
      primaryLpVenue: "B2Prime LD4",
      backupLpVenue: "Scope Prime",
      bBookExposureCapUsd: 3_000_000,
      grossFundedNotionalUsd: 18_000_000,
      netDirectionalExposureUsd: 4_500_000,
      toxicityScore: 82,
      autoHedgeToxicityThreshold: 75,
      maxSlippageGuardrailBps: 5,
      midEvalIntervention: "leverage_stepdown",
      interventions30d: 4,
      emergencyHedgeLocked: false,
      updatedAt: "2026-12-28T00:00:00Z",
      updatedBy: "Tester",
    };

    const res = evaluateBookRoutingPolicy(policy);
    expect(res.hedgedNotionalUsd).toBe(900_000);
    expect(res.unhedgedBBookExposureUsd).toBe(3_600_000);
    expect(res.capBreached).toBe(true);
    expect(res.toxicityStatus).toBe("auto_hedge_active");
    expect(res.recommendedMode).toBe("a_book_stp");

    const shock = simulateShockExposure([policy], 4);
    expect(shock.grossDirectionalImpactUsd).toBe(180_000);
    expect(shock.lpHedgeOffsetUsd).toBe(36_000);
    expect(shock.netBBookLossUsd).toBe(144_000);
    expect(shock.firmsBreachingCap).toBe(1);
  });

  it("evaluates payout solvency LCR, fee-dependency risk, and macro stress breaches", () => {
    const record: FirmSolvencyRecord = {
      id: "solv-test",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      liquidCashUsd: 600_000,
      stablecoinFloatUsd: 300_000,
      rollingReserveCreditUsd: 150_000,
      pendingPayoutLiabilityUsd: 300_000,
      projected30dPayoutUsd: 700_000,
      unrealizedFundedProfitUsd: 500_000,
      monthlyChallengeFeesUsd: 750_000,
      monthlyPayoutsPaidUsd: 900_000,
      minLcrCovenant: 1.35,
      covenantHaltActive: false,
      lastVerifiedAt: "2026-12-28T00:00:00Z",
      verifiedBy: "Treasury",
    };

    const evalRes = evaluateFirmSolvency(record);
    expect(evalRes.totalLiquidBackingUsd).toBe(900_000);
    expect(evalRes.totalNearTermLiabilityUsd).toBe(1_000_000);
    expect(evalRes.liquidCoverageRatio).toBe(0.9);
    expect(evalRes.feeToPayoutRatio).toBe(0.83);
    expect(evalRes.feeDependencyRisk).toBe(true);
    expect(evalRes.solvencyTier).toBe("critical_covenant");
    expect(evalRes.shortfallToCovenantUsd).toBe(450_000);

    const stress = runSolvencyStressScenario([record], {
      passRateMultiplier: 2.0,
      feeDropPct: 20,
      unrealizedProfitCrystallizePct: 50,
    });
    expect(stress[0].breachesCovenant).toBe(true);
    expect(stress[0].stressedLcr).toBeLessThan(evalRes.liquidCoverageRatio);
  });

  it("computes deterministic SHA-256 rule hashes and flags non-compliant marketing claims", () => {
    const h1 = computeRuleSnapshotHash({
      tenantId: "tenant-alpha",
      programName: "Alpha 100k",
      versionTag: "v4.2",
      maxDailyLossPct: 5,
      maxTrailingDrawdownPct: 10,
      consistencyRulePct: 35,
      newsTradingRestricted: true,
      payoutCycleDays: 14,
      simulationDisclosureIncluded: true,
    });
    const h2 = computeRuleSnapshotHash({
      tenantId: "tenant-alpha",
      programName: "Alpha 100k",
      versionTag: "v4.2",
      maxDailyLossPct: 4,
      maxTrailingDrawdownPct: 10,
      consistencyRulePct: 35,
      newsTradingRestricted: true,
      payoutCycleDays: 14,
      simulationDisclosureIncluded: true,
    });
    expect(h1).toMatch(/^sha256:[0-9a-f]{16}$/);
    expect(h1).not.toBe(h2);

    const badScan = scanMarketingCopyForCompliance(
      "Trade live institutional capital from day 1 with guaranteed payouts and no rules!",
    );
    expect(badScan.verdict).toBe("critical_violation");
    expect(badScan.hasSimulationDisclosure).toBe(false);
    expect(badScan.hits.length).toBeGreaterThanOrEqual(3);

    const goodScan = scanMarketingCopyForCompliance(
      "All evaluation phases and initial funded stages operate in a simulated demo environment using virtual funds.",
    );
    expect(goodScan.verdict).toBe("pass");
    expect(goodScan.hasSimulationDisclosure).toBe(true);
    expect(goodScan.riskScore).toBe(0);
  });

  it("evaluates MID cascading health and CE 3.0 representment evidence strength", () => {
    const mid: MerchantMidRoute = {
      id: "mid-1",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      midCode: "MID-TEST-1",
      acquirer: "Unlimit",
      statementDescriptor: "BETA*EVAL",
      cascadePriority: 1,
      monthlyCapUsd: 1_000_000,
      monthlyProcessedUsd: 960_000,
      softDeclineRecoveryPct: 12,
      rdrEthocaAlerts30d: 18,
      formalChargebacks30d: 6,
      txCount30d: 1000,
      status: "active",
    };

    const health = evaluateMidHealth(mid);
    expect(health.capUtilizationPct).toBe(96);
    expect(health.deflectionRatePct).toBe(75);
    expect(health.netChargebackRatioPct).toBe(0.6);
    expect(health.routingHealth).toBe("cap_reached");

    const cb: ChargebackRepresentmentCase = {
      id: "CB-1",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      traderEmail: "t@example.com",
      midCode: "MID-TEST-1",
      network: "Visa",
      reasonCode: "13.1",
      amountUsd: 499,
      ruleSnapshotHash: "sha256:abcdef1234567890",
      dueInDays: 2,
      status: "gathering_evidence",
      evidence: {
        checkoutIpDeviceLog: true,
        ruleVersionSigned: true,
        kycIdentityMatch: true,
        terminalExecutionLog: true,
        descriptorMatched: false,
      },
    };
    const strength = computeRepresentmentStrength(cb);
    expect(strength.completedArtifacts).toBe(4);
    expect(strength.completenessPct).toBe(80);
    expect(strength.readyForSubmission).toBe(true);
    expect(strength.urgency).toBe("urgent");
  });

  it("evaluates affiliate/IB risk tiers and calculates clawback carry-forward debt", () => {
    const partner: FleetAffiliatePartner = {
      id: "aff-test",
      affiliateCode: "TEST_IB",
      partnerName: "Test Signals",
      channel: "Telegram Signals",
      activeTenantIds: ["tenant-alpha"],
      activeTenantNames: ["Alpha Capital"],
      commissionModel: "CPA",
      commissionRatePct: 20,
      holdbackDays: 14,
      referredOrders30d: 200,
      referredGmv30dUsd: 100_000,
      referredChargebacks30d: 7,
      consortiumFraudHits30d: 9,
      pendingCommissionUsd: 1_000,
      clawedBackYtdUsd: 0,
      promoComplianceStatus: "prohibited_copy",
      status: "active",
    };

    const risk = evaluateAffiliateRisk(partner);
    expect(risk.chargebackRatePct).toBe(3.5);
    expect(risk.fraudHitRatePct).toBe(4.5);
    expect(risk.riskTier).toBe("network_ban_recommended");

    const claw = calculateClawbackDeduction(1_000, 8_000, 20);
    expect(claw.clawbackAmountUsd).toBe(1_600);
    expect(claw.remainingPendingCommissionUsd).toBe(0);
    expect(claw.carryForwardDebtUsd).toBe(600);
  });
});

describe("prop-ops-store — Mutations & Maker-Checker Applier", () => {
  beforeEach(() => {
    resetPropOpsStoreForTests();
  });

  it("publishes a rule snapshot, executes clawback, and applies two-operator Maker-Checker approvals", () => {
    const snap = publishRuleVersionSnapshot(
      {
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        programName: "Alpha 2-Step $100k Standard",
        versionTag: "v4.3",
        maxDailyLossPct: 5,
        maxTrailingDrawdownPct: 10,
        consistencyRulePct: 30,
        newsTradingRestricted: true,
        payoutCycleDays: 14,
        simulationDisclosureIncluded: true,
        publishedBy: "Legal Admin",
        changeSummary: "Updated consistency rule",
      },
      "Legal Admin",
    );
    expect(snap.status).toBe("active_checkout");
    expect(snap.contentHash).toMatch(/^sha256:/);

    const clw = executeAffiliateClawback("aff-01", 10_000, "Chargeback batch", "Risk Ops");
    expect(clw?.clawbackAmountUsd).toBe(2_000);

    const req: ApprovalRequest = {
      id: "APR-999",
      actionKey: "prop_ops.routing_mode_override",
      actionLabel: "Force 100% A-Book STP Lock",
      blastRadius: ["Beta Trading routed 100% A-Book STP"],
      initiator: { id: "op-a", name: "Operator A" },
      approver: { id: "op-b", name: "Operator B" },
      createdAt: Date.now() - 60_000,
      expiresAt: Date.now() + 540_000,
      status: "approved",
      decidedAt: Date.now(),
      origin: "production",
      payload: {
        policyId: "exec-beta",
        routingMode: "a_book_stp",
        lpHedgeRatioPct: 100,
        emergencyHedgeLocked: true,
      },
    };
    const outcome = applyPropOpsApproval(req);
    expect(outcome?.title).toBe("Execution Book Override Executed");
  });
});
