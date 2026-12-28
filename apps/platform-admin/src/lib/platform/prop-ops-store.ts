"use client";

/**
 * Persistent Reactive Store for Institutional Prop-Firm Governance Control Planes:
 *  - execution-book-routing (A-Book / B-Book / Hybrid routing & LP hedging)
 *  - payout-solvency-reserves (Payout solvency, reserve coverage & liquidity stress tests)
 *  - marketing-rule-compliance (Immutable Challenge Rule-Version snapshots & Marketing claim audits)
 *  - mid-representment-console (Multi-MID cascading, Verifi RDR / Ethoca & CE 3.0 representment)
 *  - affiliate-ib-governance (Cross-tenant Affiliate/IB fraud, holdbacks & commission clawbacks)
 *
 * Uses localStorage + useSyncExternalStore with cached snapshots for React 19 SSR/hydration safety,
 * logs every mutation via recordAudit(), and exposes applyPropOpsApproval() for two-operator
 * Maker-Checker execution via ApprovalBridge.
 */

import { useSyncExternalStore } from "react";
import {
  computeSaltedAuditHash,
  publishCrossAppEvent,
  readFraudConsortium,
  writeFraudConsortium,
} from "@pfaas/platform-core";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";
import type { AppliedOutcome } from "@/lib/platform/approval-apply";
import {
  calculateClawbackDeduction,
  computeRuleSnapshotHash,
  type AffiliateClawbackEvent,
  type ChargebackRepresentmentCase,
  type ExecutionBookMode,
  type FirmSolvencyRecord,
  type FleetAffiliatePartner,
  type InterventionMode,
  type MarketingComplianceFinding,
  type MerchantMidRoute,
  type PreDisputeAlertRule,
  type RuleVersionSnapshot,
  type TenantExecutionPolicy,
  type ToxicFlowTriggerRule,
} from "@/lib/platform/prop-ops-logic";

const STORAGE_KEY = "pfaas:platform-admin:prop-ops:v1";

export interface PropOpsState {
  executionPolicies: TenantExecutionPolicy[];
  toxicityTriggers: ToxicFlowTriggerRule[];
  solvencyRecords: FirmSolvencyRecord[];
  ruleSnapshots: RuleVersionSnapshot[];
  marketingFindings: MarketingComplianceFinding[];
  midRoutes: MerchantMidRoute[];
  rdrRules: PreDisputeAlertRule[];
  representmentCases: ChargebackRepresentmentCase[];
  affiliates: FleetAffiliatePartner[];
  clawbackEvents: AffiliateClawbackEvent[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeSeedState(): PropOpsState {
  const snapAlpha = computeRuleSnapshotHash({
    tenantId: "tenant-alpha",
    programName: "Alpha 2-Step $100k Standard",
    versionTag: "v4.2",
    maxDailyLossPct: 5,
    maxTrailingDrawdownPct: 10,
    consistencyRulePct: 35,
    newsTradingRestricted: true,
    payoutCycleDays: 14,
    simulationDisclosureIncluded: true,
  });

  const snapBeta = computeRuleSnapshotHash({
    tenantId: "tenant-beta",
    programName: "Beta 1-Step $50k Pro",
    versionTag: "v2.8",
    maxDailyLossPct: 4,
    maxTrailingDrawdownPct: 6,
    consistencyRulePct: 40,
    newsTradingRestricted: false,
    payoutCycleDays: 7,
    simulationDisclosureIncluded: true,
  });

  const snapGamma = computeRuleSnapshotHash({
    tenantId: "tenant-gamma",
    programName: "Gamma CME $150k Futures",
    versionTag: "v3.1",
    maxDailyLossPct: 3,
    maxTrailingDrawdownPct: 5,
    consistencyRulePct: 30,
    newsTradingRestricted: false,
    payoutCycleDays: 10,
    simulationDisclosureIncluded: true,
  });

  const snapDelta = computeRuleSnapshotHash({
    tenantId: "tenant-delta",
    programName: "Delta US Equities $200k",
    versionTag: "v1.9",
    maxDailyLossPct: 4,
    maxTrailingDrawdownPct: 8,
    consistencyRulePct: 35,
    newsTradingRestricted: true,
    payoutCycleDays: 14,
    simulationDisclosureIncluded: false,
  });

  return {
    executionPolicies: [
      {
        id: "exec-alpha",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        engine: "MT5 / Match-Trader",
        routingMode: "hybrid_c_book",
        lpHedgeRatioPct: 55,
        primaryLpVenue: "LMAX Institutional LD4",
        backupLpVenue: "CFH / Finalto LD4",
        bBookExposureCapUsd: 4_500_000,
        grossFundedNotionalUsd: 26_400_000,
        netDirectionalExposureUsd: 8_200_000,
        toxicityScore: 68,
        autoHedgeToxicityThreshold: 75,
        maxSlippageGuardrailBps: 4.5,
        midEvalIntervention: "leverage_stepdown",
        interventions30d: 14,
        emergencyHedgeLocked: false,
        updatedAt: "2026-12-27T14:20:00Z",
        updatedBy: "Marcus Vance",
      },
      {
        id: "exec-beta",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        engine: "cTrader / TradeLocker",
        routingMode: "b_book",
        lpHedgeRatioPct: 20,
        primaryLpVenue: "B2Prime LD4",
        backupLpVenue: "Scope Prime NY4",
        bBookExposureCapUsd: 3_000_000,
        grossFundedNotionalUsd: 19_800_000,
        netDirectionalExposureUsd: 4_600_000,
        toxicityScore: 81,
        autoHedgeToxicityThreshold: 72,
        maxSlippageGuardrailBps: 6.0,
        midEvalIntervention: "mid_eval_warning",
        interventions30d: 6,
        emergencyHedgeLocked: false,
        updatedAt: "2026-12-27T11:05:00Z",
        updatedBy: "Elena Rostova",
      },
      {
        id: "exec-gamma",
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        engine: "Rithmic / Tradovate",
        routingMode: "a_book_stp",
        lpHedgeRatioPct: 95,
        primaryLpVenue: "CME Direct / Ironbeam",
        backupLpVenue: "Dorman Clearing CME",
        bBookExposureCapUsd: 1_500_000,
        grossFundedNotionalUsd: 34_200_000,
        netDirectionalExposureUsd: 6_900_000,
        toxicityScore: 42,
        autoHedgeToxicityThreshold: 70,
        maxSlippageGuardrailBps: 2.0,
        midEvalIntervention: "auto_hedge_lp",
        interventions30d: 21,
        emergencyHedgeLocked: false,
        updatedAt: "2026-12-26T18:45:00Z",
        updatedBy: "Marcus Vance",
      },
      {
        id: "exec-delta",
        tenantId: "tenant-delta",
        tenantName: "Delta Equities",
        engine: "DAS Trader / DXTrade",
        routingMode: "hybrid_c_book",
        lpHedgeRatioPct: 65,
        primaryLpVenue: "Sterling / DriveWealth",
        backupLpVenue: "Interactive Brokers Prime",
        bBookExposureCapUsd: 2_800_000,
        grossFundedNotionalUsd: 15_100_000,
        netDirectionalExposureUsd: 3_400_000,
        toxicityScore: 54,
        autoHedgeToxicityThreshold: 70,
        maxSlippageGuardrailBps: 3.5,
        midEvalIntervention: "leverage_stepdown",
        interventions30d: 9,
        emergencyHedgeLocked: false,
        updatedAt: "2026-12-26T09:15:00Z",
        updatedBy: "Sarah Chen",
      },
    ],
    toxicityTriggers: [
      {
        id: "tox-news",
        name: "Macro News Straddle Bracket (<120s around CPI/NFP)",
        category: "news_straddle",
        enabled: true,
        minHoldingSeconds: 120,
        toxicityWeight: 25,
        action: "auto_route_a_book",
        triggeredCount30d: 48,
      },
      {
        id: "tox-tick",
        name: "Ultra-Short Tick Scalping / Feed Arbitrage (<15s)",
        category: "tick_scalping",
        enabled: true,
        minHoldingSeconds: 15,
        toxicityWeight: 35,
        action: "auto_route_a_book",
        triggeredCount30d: 19,
      },
      {
        id: "tox-lat",
        name: "Cross-Feed Latency Arbitrage (>18ms quote skew)",
        category: "latency_arb",
        enabled: true,
        minHoldingSeconds: 5,
        toxicityWeight: 40,
        action: "apply_dynamic_hedge",
        triggeredCount30d: 7,
      },
      {
        id: "tox-rev",
        name: "Opposite-Side Group Hedging Across Accounts",
        category: "reverse_hedge_cluster",
        enabled: true,
        minHoldingSeconds: 60,
        toxicityWeight: 30,
        action: "mid_eval_leverage_stepdown",
        triggeredCount30d: 12,
      },
      {
        id: "tox-grid",
        name: "High-Frequency Martingale / All-In Lot Averaging",
        category: "martingale_grid",
        enabled: false,
        minHoldingSeconds: 30,
        toxicityWeight: 18,
        action: "alert_risk_desk",
        triggeredCount30d: 31,
      },
    ],
    solvencyRecords: [
      {
        id: "solv-alpha",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        liquidCashUsd: 2_850_000,
        stablecoinFloatUsd: 1_120_000,
        rollingReserveCreditUsd: 420_000,
        pendingPayoutLiabilityUsd: 380_000,
        projected30dPayoutUsd: 1_420_000,
        unrealizedFundedProfitUsd: 960_000,
        monthlyChallengeFeesUsd: 2_380_000,
        monthlyPayoutsPaidUsd: 1_390_000,
        minLcrCovenant: 1.5,
        covenantHaltActive: false,
        lastVerifiedAt: "2026-12-28T06:00:00Z",
        verifiedBy: "Treasury Bot + Elena Rostova",
      },
      {
        id: "solv-beta",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        liquidCashUsd: 640_000,
        stablecoinFloatUsd: 310_000,
        rollingReserveCreditUsd: 215_000,
        pendingPayoutLiabilityUsd: 295_000,
        projected30dPayoutUsd: 780_000,
        unrealizedFundedProfitUsd: 610_000,
        monthlyChallengeFeesUsd: 810_000,
        monthlyPayoutsPaidUsd: 890_000,
        minLcrCovenant: 1.35,
        covenantHaltActive: false,
        lastVerifiedAt: "2026-12-28T05:30:00Z",
        verifiedBy: "Treasury Bot + Sarah Chen",
      },
      {
        id: "solv-gamma",
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        liquidCashUsd: 4_150_000,
        stablecoinFloatUsd: 890_000,
        rollingReserveCreditUsd: 340_000,
        pendingPayoutLiabilityUsd: 260_000,
        projected30dPayoutUsd: 1_180_000,
        unrealizedFundedProfitUsd: 740_000,
        monthlyChallengeFeesUsd: 1_960_000,
        monthlyPayoutsPaidUsd: 1_110_000,
        minLcrCovenant: 1.5,
        covenantHaltActive: false,
        lastVerifiedAt: "2026-12-28T06:10:00Z",
        verifiedBy: "Treasury Bot + Marcus Vance",
      },
      {
        id: "solv-delta",
        tenantId: "tenant-delta",
        tenantName: "Delta Equities",
        liquidCashUsd: 1_180_000,
        stablecoinFloatUsd: 460_000,
        rollingReserveCreditUsd: 185_000,
        pendingPayoutLiabilityUsd: 210_000,
        projected30dPayoutUsd: 890_000,
        unrealizedFundedProfitUsd: 480_000,
        monthlyChallengeFeesUsd: 1_040_000,
        monthlyPayoutsPaidUsd: 920_000,
        minLcrCovenant: 1.35,
        covenantHaltActive: false,
        lastVerifiedAt: "2026-12-27T22:00:00Z",
        verifiedBy: "Treasury Bot + Elena Rostova",
      },
    ],
    ruleSnapshots: [
      {
        id: "snap-alpha-42",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        programName: "Alpha 2-Step $100k Standard",
        versionTag: "v4.2",
        effectiveFromUtc: "2026-11-15T00:00:00Z",
        status: "active_checkout",
        enrolledTradersCount: 1842,
        maxDailyLossPct: 5,
        maxTrailingDrawdownPct: 10,
        consistencyRulePct: 35,
        newsTradingRestricted: true,
        payoutCycleDays: 14,
        simulationDisclosureIncluded: true,
        contentHash: snapAlpha,
        publishedBy: "Alpha Legal Ops",
        changeSummary: "Added explicit ESMA simulated-execution header and 35% best-day consistency floor.",
      },
      {
        id: "snap-beta-28",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        programName: "Beta 1-Step $50k Pro",
        versionTag: "v2.8",
        effectiveFromUtc: "2026-12-01T00:00:00Z",
        status: "active_checkout",
        enrolledTradersCount: 936,
        maxDailyLossPct: 4,
        maxTrailingDrawdownPct: 6,
        consistencyRulePct: 40,
        newsTradingRestricted: false,
        payoutCycleDays: 7,
        simulationDisclosureIncluded: true,
        contentHash: snapBeta,
        publishedBy: "Beta Risk Admin",
        changeSummary: "Tightened static daily drawdown to 4% and locked 7-day bi-weekly payout cadence.",
      },
      {
        id: "snap-gamma-31",
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        programName: "Gamma CME $150k Futures",
        versionTag: "v3.1",
        effectiveFromUtc: "2026-10-20T00:00:00Z",
        status: "active_checkout",
        enrolledTradersCount: 1215,
        maxDailyLossPct: 3,
        maxTrailingDrawdownPct: 5,
        consistencyRulePct: 30,
        newsTradingRestricted: false,
        payoutCycleDays: 10,
        simulationDisclosureIncluded: true,
        contentHash: snapGamma,
        publishedBy: "Gamma Compliance",
        changeSummary: "Updated CME End-of-Day trailing drawdown calculation and non-professional data attestation.",
      },
      {
        id: "snap-delta-19",
        tenantId: "tenant-delta",
        tenantName: "Delta Equities",
        programName: "Delta US Equities $200k",
        versionTag: "v1.9",
        effectiveFromUtc: "2026-09-10T00:00:00Z",
        status: "grandfathered",
        enrolledTradersCount: 418,
        maxDailyLossPct: 4,
        maxTrailingDrawdownPct: 8,
        consistencyRulePct: 35,
        newsTradingRestricted: true,
        payoutCycleDays: 14,
        simulationDisclosureIncluded: false,
        contentHash: snapDelta,
        publishedBy: "Delta Ops",
        changeSummary: "Legacy ToS version missing explicit simulated-account checkbox; grandfathered cohorts only.",
      },
    ],
    marketingFindings: [
      {
        id: "mkt-001",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        surface: "affiliate_creative",
        urlOrRef: "tiktok.com/@betaprop_promo/vid-9481",
        snippet: "Get live institutional capital from day 1 with guaranteed payouts in 24h and zero rules!",
        regulatorTag: "FTC / Card Scheme",
        severity: "critical_violation",
        status: "open",
        slaDueAt: "2026-12-29T18:00:00Z",
        detectedAt: "2026-12-28T03:15:00Z",
      },
      {
        id: "mkt-002",
        tenantId: "tenant-delta",
        tenantName: "Delta Equities",
        surface: "checkout_modal",
        urlOrRef: "delta.alpha1.io/checkout/200k-equities",
        snippet: "Checkout footer omits conspicuous simulated/demo environment risk notice required under FCA Consumer Duty.",
        regulatorTag: "FCA Consumer Duty",
        severity: "warning",
        status: "remediation_sla",
        slaDueAt: "2026-12-30T12:00:00Z",
        detectedAt: "2026-12-27T16:40:00Z",
      },
      {
        id: "mkt-003",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        surface: "landing_page",
        urlOrRef: "alpha.alpha1.io/eu/challenges",
        snippet: "Sub-banner referenced 'licensed MT5 prop broker' in ESMA region instead of simulated evaluation technology.",
        regulatorTag: "MetaQuotes Policy",
        severity: "critical_violation",
        status: "remediation_sla",
        slaDueAt: "2026-12-29T09:00:00Z",
        detectedAt: "2026-12-27T09:20:00Z",
      },
    ],
    midRoutes: [
      {
        id: "mid-alpha-1",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        midCode: "MID-CKO-EU-4410",
        acquirer: "Checkout.com EU",
        statementDescriptor: "ALPHACAPITAL*EVAL",
        cascadePriority: 1,
        monthlyCapUsd: 1_500_000,
        monthlyProcessedUsd: 1_190_000,
        softDeclineRecoveryPct: 14.2,
        rdrEthocaAlerts30d: 31,
        formalChargebacks30d: 8,
        txCount30d: 2640,
        status: "active",
      },
      {
        id: "mid-alpha-2",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        midCode: "MID-NUV-UK-8821",
        acquirer: "Nuvei High-Risk UK",
        statementDescriptor: "ALPHACAP*SIMCHAL",
        cascadePriority: 2,
        monthlyCapUsd: 1_000_000,
        monthlyProcessedUsd: 420_000,
        softDeclineRecoveryPct: 18.6,
        rdrEthocaAlerts30d: 12,
        formalChargebacks30d: 3,
        txCount30d: 1120,
        status: "active",
      },
      {
        id: "mid-beta-1",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        midCode: "MID-UNL-CY-3109",
        acquirer: "Unlimit Cyprus",
        statementDescriptor: "BETATRADING*PROP",
        cascadePriority: 1,
        monthlyCapUsd: 800_000,
        monthlyProcessedUsd: 768_000,
        softDeclineRecoveryPct: 9.4,
        rdrEthocaAlerts30d: 14,
        formalChargebacks30d: 19,
        txCount30d: 1950,
        status: "active",
      },
      {
        id: "mid-beta-2",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        midCode: "MID-PXR-EU-7704",
        acquirer: "PayXpert Backup EU",
        statementDescriptor: "BETATRAD*EVALFEE",
        cascadePriority: 2,
        monthlyCapUsd: 600_000,
        monthlyProcessedUsd: 95_000,
        softDeclineRecoveryPct: 16.1,
        rdrEthocaAlerts30d: 4,
        formalChargebacks30d: 1,
        txCount30d: 280,
        status: "standby",
      },
      {
        id: "mid-gamma-1",
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        midCode: "MID-STR-US-9022",
        acquirer: "Worldpay US Futures",
        statementDescriptor: "GAMMAFUT*SIMTEST",
        cascadePriority: 1,
        monthlyCapUsd: 2_000_000,
        monthlyProcessedUsd: 1_240_000,
        softDeclineRecoveryPct: 11.8,
        rdrEthocaAlerts30d: 26,
        formalChargebacks30d: 6,
        txCount30d: 3180,
        status: "active",
      },
    ],
    rdrRules: [
      {
        id: "rdr-alpha-v",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        network: "Visa Verifi RDR",
        enabled: true,
        autoRefundMaxUsd: 350,
        deflectedCount30d: 22,
        savedChargebackFeesUsd: 4_840,
      },
      {
        id: "rdr-alpha-m",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        network: "Mastercard Ethoca",
        enabled: true,
        autoRefundMaxUsd: 300,
        deflectedCount30d: 9,
        savedChargebackFeesUsd: 1_980,
      },
      {
        id: "rdr-beta-v",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        network: "Visa Verifi RDR",
        enabled: false,
        autoRefundMaxUsd: 200,
        deflectedCount30d: 14,
        savedChargebackFeesUsd: 3_080,
      },
      {
        id: "rdr-gamma-v",
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        network: "Visa Verifi RDR",
        enabled: true,
        autoRefundMaxUsd: 500,
        deflectedCount30d: 26,
        savedChargebackFeesUsd: 5_720,
      },
    ],
    representmentCases: [
      {
        id: "CB-2026-9041",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        traderEmail: "j.keller94@mail.de",
        midCode: "MID-UNL-CY-3109",
        network: "Visa",
        reasonCode: "13.1 Services Not Provided",
        amountUsd: 549,
        ruleSnapshotHash: snapBeta,
        dueInDays: 2,
        status: "gathering_evidence",
        evidence: {
          checkoutIpDeviceLog: true,
          ruleVersionSigned: true,
          kycIdentityMatch: true,
          terminalExecutionLog: false,
          descriptorMatched: true,
        },
      },
      {
        id: "CB-2026-9048",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        traderEmail: "m.alvarez.fx@gmail.com",
        midCode: "MID-CKO-EU-4410",
        network: "Mastercard",
        reasonCode: "4853 Cardholder Dispute",
        amountUsd: 1_099,
        ruleSnapshotHash: snapAlpha,
        dueInDays: 5,
        status: "ready_to_submit",
        evidence: {
          checkoutIpDeviceLog: true,
          ruleVersionSigned: true,
          kycIdentityMatch: true,
          terminalExecutionLog: true,
          descriptorMatched: true,
        },
      },
      {
        id: "CB-2026-9012",
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        traderEmail: "r.patel.es@outlook.com",
        midCode: "MID-STR-US-9022",
        network: "Visa",
        reasonCode: "10.4 Other Fraud — Card Absent",
        amountUsd: 349,
        ruleSnapshotHash: snapGamma,
        dueInDays: 1,
        status: "submitted_to_issuer",
        evidence: {
          checkoutIpDeviceLog: true,
          ruleVersionSigned: true,
          kycIdentityMatch: true,
          terminalExecutionLog: true,
          descriptorMatched: true,
        },
        submittedAt: "2026-12-27T19:10:00Z",
      },
    ],
    affiliates: [
      {
        id: "aff-01",
        affiliateCode: "FXSNIPER_VIP",
        partnerName: "FX Sniper Signals Network",
        channel: "Telegram Signals",
        activeTenantIds: ["tenant-alpha", "tenant-beta"],
        activeTenantNames: ["Alpha Capital", "Beta Trading"],
        commissionModel: "CPA",
        commissionRatePct: 20,
        holdbackDays: 14,
        referredOrders30d: 412,
        referredGmv30dUsd: 194_000,
        referredChargebacks30d: 16,
        consortiumFraudHits30d: 19,
        pendingCommissionUsd: 28_400,
        clawedBackYtdUsd: 6_200,
        promoComplianceStatus: "prohibited_copy",
        status: "clawback_review",
      },
      {
        id: "aff-02",
        affiliateCode: "PROPCOMPARE_EU",
        partnerName: "PropFirmCompare Media",
        channel: "Comparison Portal",
        activeTenantIds: ["tenant-alpha", "tenant-beta", "tenant-gamma", "tenant-delta"],
        activeTenantNames: ["Alpha Capital", "Beta Trading", "Gamma Futures", "Delta Equities"],
        commissionModel: "RevShare",
        commissionRatePct: 15,
        holdbackDays: 21,
        referredOrders30d: 980,
        referredGmv30dUsd: 462_000,
        referredChargebacks30d: 4,
        consortiumFraudHits30d: 2,
        pendingCommissionUsd: 51_200,
        clawedBackYtdUsd: 890,
        promoComplianceStatus: "clean",
        status: "active",
      },
      {
        id: "aff-03",
        affiliateCode: "TIKTOK_FUNDED99",
        partnerName: "ApexClout Growth Media",
        channel: "TikTok / Paid Ads",
        activeTenantIds: ["tenant-beta", "tenant-delta"],
        activeTenantNames: ["Beta Trading", "Delta Equities"],
        commissionModel: "Hybrid",
        commissionRatePct: 18,
        holdbackDays: 14,
        referredOrders30d: 265,
        referredGmv30dUsd: 112_500,
        referredChargebacks30d: 5,
        consortiumFraudHits30d: 6,
        pendingCommissionUsd: 16_900,
        clawedBackYtdUsd: 2_150,
        promoComplianceStatus: "unverified_claims",
        status: "holdback_extended",
      },
      {
        id: "aff-04",
        affiliateCode: "CME_ORDERFLOW",
        partnerName: "Midwest Orderflow Academy",
        channel: "Trading Educator IB",
        activeTenantIds: ["tenant-gamma"],
        activeTenantNames: ["Gamma Futures"],
        commissionModel: "RevShare",
        commissionRatePct: 12,
        holdbackDays: 30,
        referredOrders30d: 340,
        referredGmv30dUsd: 178_000,
        referredChargebacks30d: 1,
        consortiumFraudHits30d: 0,
        pendingCommissionUsd: 21_360,
        clawedBackYtdUsd: 0,
        promoComplianceStatus: "clean",
        status: "active",
      },
    ],
    clawbackEvents: [
      {
        id: "clw-101",
        affiliateId: "aff-01",
        affiliateCode: "FXSNIPER_VIP",
        partnerName: "FX Sniper Signals Network",
        reason: "9 coordinated friendly-fraud chargebacks across Beta Trading cohort",
        disputedFeeUsd: 14_500,
        clawbackAmountUsd: 2_900,
        carryForwardBalanceUsd: 0,
        executedBy: "Elena Rostova",
        executedAt: "2026-12-26T15:30:00Z",
      },
    ],
  };
}

let cachedState: PropOpsState | null = null;
const SERVER_SNAPSHOT: PropOpsState = makeSeedState();
const listeners = new Set<() => void>();

function readState(): PropOpsState {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  if (cachedState) return cachedState;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PropOpsState>;
      const seed = makeSeedState();
      cachedState = {
        executionPolicies: parsed.executionPolicies ?? seed.executionPolicies,
        toxicityTriggers: parsed.toxicityTriggers ?? seed.toxicityTriggers,
        solvencyRecords: parsed.solvencyRecords ?? seed.solvencyRecords,
        ruleSnapshots: parsed.ruleSnapshots ?? seed.ruleSnapshots,
        marketingFindings: parsed.marketingFindings ?? seed.marketingFindings,
        midRoutes: parsed.midRoutes ?? seed.midRoutes,
        rdrRules: parsed.rdrRules ?? seed.rdrRules,
        representmentCases: parsed.representmentCases ?? seed.representmentCases,
        affiliates: parsed.affiliates ?? seed.affiliates,
        clawbackEvents: parsed.clawbackEvents ?? seed.clawbackEvents,
      };
      return cachedState;
    }
  } catch {
    /* fallback to seed */
  }
  cachedState = makeSeedState();
  return cachedState;
}

function writeState(next: PropOpsState): void {
  cachedState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePropOpsStore(): PropOpsState {
  return useSyncExternalStore(subscribe, readState, () => SERVER_SNAPSHOT);
}

/* ------------------------------------------------------------------ */
/* 1. Execution Book Routing & Auto-Hedging Mutations                  */
/* ------------------------------------------------------------------ */

export function updateExecutionBookPolicy(
  policyId: string,
  patch: Partial<
    Pick<
      TenantExecutionPolicy,
      | "routingMode"
      | "lpHedgeRatioPct"
      | "bBookExposureCapUsd"
      | "autoHedgeToxicityThreshold"
      | "maxSlippageGuardrailBps"
      | "midEvalIntervention"
      | "primaryLpVenue"
      | "emergencyHedgeLocked"
    >
  >,
  actor: string,
  reason?: string,
): void {
  const cur = readState();
  const target = cur.executionPolicies.find((p) => p.id === policyId);
  if (!target) return;

  const updated: TenantExecutionPolicy = {
    ...target,
    ...patch,
    updatedAt: nowIso(),
    updatedBy: actor,
  };

  writeState({
    ...cur,
    executionPolicies: cur.executionPolicies.map((p) => (p.id === policyId ? updated : p)),
  });

  recordAudit({
    actor,
    action: "prop_ops.execution_routing_updated",
    target: target.tenantId,
    severity: patch.emergencyHedgeLocked ? "critical" : "warning",
    detail: `Updated ${target.tenantName} execution routing: mode=${updated.routingMode}, LP hedge=${updated.lpHedgeRatioPct}%, B-Book cap=$${updated.bBookExposureCapUsd.toLocaleString()}${reason ? ` · reason: ${reason}` : ""}`,
  });
}

export function toggleToxicFlowTrigger(ruleId: string, actor: string): void {
  const cur = readState();
  const target = cur.toxicityTriggers.find((r) => r.id === ruleId);
  if (!target) return;
  const nextEnabled = !target.enabled;
  writeState({
    ...cur,
    toxicityTriggers: cur.toxicityTriggers.map((r) =>
      r.id === ruleId ? { ...r, enabled: nextEnabled } : r,
    ),
  });
  recordAudit({
    actor,
    action: "prop_ops.toxic_trigger_toggled",
    target: ruleId,
    severity: "info",
    detail: `${nextEnabled ? "Enabled" : "Disabled"} toxic-flow auto-hedge trigger "${target.name}".`,
  });
}

/* ------------------------------------------------------------------ */
/* 2. Payout Solvency & Reserve Coverage Mutations                     */
/* ------------------------------------------------------------------ */

export function recordSolvencyTopUp(
  recordId: string,
  cashDeltaUsd: number,
  stablecoinDeltaUsd: number,
  minLcrCovenant: number,
  actor: string,
  note?: string,
): void {
  const cur = readState();
  const target = cur.solvencyRecords.find((r) => r.id === recordId);
  if (!target) return;

  const nextRec: FirmSolvencyRecord = {
    ...target,
    liquidCashUsd: Math.max(0, target.liquidCashUsd + cashDeltaUsd),
    stablecoinFloatUsd: Math.max(0, target.stablecoinFloatUsd + stablecoinDeltaUsd),
    minLcrCovenant: Math.max(1.0, Math.min(4.0, minLcrCovenant)),
    lastVerifiedAt: nowIso(),
    verifiedBy: actor,
  };

  writeState({
    ...cur,
    solvencyRecords: cur.solvencyRecords.map((r) => (r.id === recordId ? nextRec : r)),
  });

  recordAudit({
    actor,
    action: "prop_ops.solvency_reserves_verified",
    target: target.tenantId,
    severity: "info",
    detail: `Verified liquidity backing for ${target.tenantName} (cash delta ${cashDeltaUsd >= 0 ? "+" : ""}$${cashDeltaUsd.toLocaleString()}, stablecoin delta ${stablecoinDeltaUsd >= 0 ? "+" : ""}$${stablecoinDeltaUsd.toLocaleString()}, LCR floor ${nextRec.minLcrCovenant}x)${note ? ` · ${note}` : ""}.`,
  });
}

export function setSolvencyCovenantHalt(
  recordId: string,
  halted: boolean,
  actor: string,
  reason?: string,
): void {
  const cur = readState();
  const target = cur.solvencyRecords.find((r) => r.id === recordId);
  if (!target) return;

  writeState({
    ...cur,
    solvencyRecords: cur.solvencyRecords.map((r) =>
      r.id === recordId
        ? { ...r, covenantHaltActive: halted, lastVerifiedAt: nowIso(), verifiedBy: actor }
        : r,
    ),
  });

  recordAudit({
    actor,
    action: halted ? "prop_ops.solvency_covenant_halted" : "prop_ops.solvency_covenant_cleared",
    target: target.tenantId,
    severity: halted ? "critical" : "warning",
    detail: `${halted ? "Activated" : "Cleared"} solvency covenant intake cap for ${target.tenantName}${reason ? ` · reason: ${reason}` : ""}.`,
  });
}

/* ------------------------------------------------------------------ */
/* 3. Marketing Compliance & Rule-Version Snapshot Mutations           */
/* ------------------------------------------------------------------ */

export function publishRuleVersionSnapshot(
  input: Omit<RuleVersionSnapshot, "id" | "contentHash" | "effectiveFromUtc" | "status" | "enrolledTradersCount">,
  actor: string,
): RuleVersionSnapshot {
  const cur = readState();
  const contentHash = computeRuleSnapshotHash({
    tenantId: input.tenantId,
    programName: input.programName,
    versionTag: input.versionTag,
    maxDailyLossPct: input.maxDailyLossPct,
    maxTrailingDrawdownPct: input.maxTrailingDrawdownPct,
    consistencyRulePct: input.consistencyRulePct,
    newsTradingRestricted: input.newsTradingRestricted,
    payoutCycleDays: input.payoutCycleDays,
    simulationDisclosureIncluded: input.simulationDisclosureIncluded,
  });

  const now = nowIso();
  const created: RuleVersionSnapshot = {
    ...input,
    id: `snap-${Date.now().toString(36)}`,
    effectiveFromUtc: now,
    status: "active_checkout",
    enrolledTradersCount: 0,
    contentHash,
    publishedBy: actor,
  };

  // Grandfather any previous active snapshot for the same tenant + program
  const updatedExisting = cur.ruleSnapshots.map((s) =>
    s.tenantId === input.tenantId &&
    s.programName.toLowerCase() === input.programName.toLowerCase() &&
    s.status === "active_checkout"
      ? { ...s, status: "grandfathered" as const, supersededAtUtc: now }
      : s,
  );

  writeState({
    ...cur,
    ruleSnapshots: [created, ...updatedExisting],
  });

  recordAudit({
    actor,
    action: "prop_ops.rule_snapshot_published",
    target: input.tenantId,
    severity: "info",
    detail: `Published immutable rule snapshot ${created.versionTag} (${created.contentHash}) for ${created.tenantName} — ${created.programName}.`,
  });

  return created;
}

export function logMarketingComplianceFinding(
  finding: Omit<MarketingComplianceFinding, "id" | "detectedAt" | "status">,
  actor: string,
): MarketingComplianceFinding {
  const cur = readState();
  const created: MarketingComplianceFinding = {
    ...finding,
    id: `mkt-${Date.now().toString(36)}`,
    status: "open",
    detectedAt: nowIso(),
  };
  writeState({
    ...cur,
    marketingFindings: [created, ...cur.marketingFindings],
  });
  recordAudit({
    actor,
    action: "prop_ops.marketing_finding_logged",
    target: finding.tenantId,
    severity: finding.severity === "critical_violation" ? "critical" : "warning",
    detail: `Logged ${finding.regulatorTag} marketing compliance finding on ${finding.tenantName} (${finding.urlOrRef}).`,
  });
  return created;
}

export function updateMarketingFindingStatus(
  findingId: string,
  status: MarketingComplianceFinding["status"],
  actor: string,
  reason?: string,
): void {
  const cur = readState();
  const target = cur.marketingFindings.find((f) => f.id === findingId);
  if (!target) return;

  writeState({
    ...cur,
    marketingFindings: cur.marketingFindings.map((f) =>
      f.id === findingId
        ? { ...f, status, resolvedBy: status === "resolved" ? actor : f.resolvedBy }
        : f,
    ),
  });

  recordAudit({
    actor,
    action: "prop_ops.marketing_finding_updated",
    target: target.tenantId,
    severity: status === "checkout_suspended" ? "critical" : "info",
    detail: `Set finding ${findingId} (${target.tenantName}) to ${status}${reason ? ` · reason: ${reason}` : ""}.`,
  });
}

/* ------------------------------------------------------------------ */
/* 4. MID Cascading, Verifi RDR / Ethoca & Representment Mutations     */
/* ------------------------------------------------------------------ */

export function updateMidRouteConfig(
  midId: string,
  patch: Partial<Pick<MerchantMidRoute, "cascadePriority" | "monthlyCapUsd" | "statementDescriptor" | "status">>,
  actor: string,
  reason?: string,
): void {
  const cur = readState();
  const target = cur.midRoutes.find((m) => m.id === midId);
  if (!target) return;

  writeState({
    ...cur,
    midRoutes: cur.midRoutes.map((m) => (m.id === midId ? { ...m, ...patch } : m)),
  });

  recordAudit({
    actor,
    action: "prop_ops.mid_route_updated",
    target: target.midCode,
    severity: patch.status === "suspended" ? "critical" : "info",
    detail: `Updated MID ${target.midCode} (${target.tenantName}): priority=${patch.cascadePriority ?? target.cascadePriority}, status=${patch.status ?? target.status}${reason ? ` · reason: ${reason}` : ""}.`,
  });
}

export function updatePreDisputeRule(
  ruleId: string,
  patch: Partial<Pick<PreDisputeAlertRule, "enabled" | "autoRefundMaxUsd">>,
  actor: string,
): void {
  const cur = readState();
  const target = cur.rdrRules.find((r) => r.id === ruleId);
  if (!target) return;

  writeState({
    ...cur,
    rdrRules: cur.rdrRules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
  });

  recordAudit({
    actor,
    action: "prop_ops.rdr_ethoca_rule_updated",
    target: target.tenantId,
    severity: "info",
    detail: `Updated ${target.network} pre-dispute rule for ${target.tenantName}: enabled=${patch.enabled ?? target.enabled}, auto-refund cap=$${patch.autoRefundMaxUsd ?? target.autoRefundMaxUsd}.`,
  });
}

export function toggleRepresentmentArtifact(
  caseId: string,
  artifactKey: keyof ChargebackRepresentmentCase["evidence"],
  actor: string,
): void {
  const cur = readState();
  const target = cur.representmentCases.find((c) => c.id === caseId);
  if (!target) return;

  const nextEvidence = {
    ...target.evidence,
    [artifactKey]: !target.evidence[artifactKey],
  };
  const completedCount = Object.values(nextEvidence).filter(Boolean).length;
  const nextStatus =
    target.status === "gathering_evidence" && completedCount >= 4
      ? "ready_to_submit"
      : target.status;

  writeState({
    ...cur,
    representmentCases: cur.representmentCases.map((c) =>
      c.id === caseId ? { ...c, evidence: nextEvidence, status: nextStatus } : c,
    ),
  });

  recordAudit({
    actor,
    action: "prop_ops.representment_evidence_updated",
    target: caseId,
    severity: "info",
    detail: `Updated CE 3.0 artifact "${artifactKey}" on ${caseId} (${completedCount}/5 attached).`,
  });
}

export function submitRepresentmentPack(caseId: string, actor: string): void {
  const cur = readState();
  const target = cur.representmentCases.find((c) => c.id === caseId);
  if (!target) return;

  writeState({
    ...cur,
    representmentCases: cur.representmentCases.map((c) =>
      c.id === caseId
        ? { ...c, status: "submitted_to_issuer", submittedAt: nowIso() }
        : c,
    ),
  });

  recordAudit({
    actor,
    action: "prop_ops.representment_pack_submitted",
    target: caseId,
    severity: "info",
    detail: `Submitted CE 3.0 representment evidence pack for ${caseId} ($${target.amountUsd.toLocaleString()} · ${target.network} ${target.reasonCode}) referencing rule snapshot ${target.ruleSnapshotHash}.`,
  });
}

/* ------------------------------------------------------------------ */
/* 5. Affiliate / IB Fraud, Holdback & Clawback Mutations              */
/* ------------------------------------------------------------------ */

export function updateAffiliateHoldback(
  affiliateId: string,
  holdbackDays: number,
  actor: string,
): void {
  const cur = readState();
  const target = cur.affiliates.find((a) => a.id === affiliateId);
  if (!target) return;
  const clamped = Math.max(7, Math.min(90, Math.round(holdbackDays)));

  writeState({
    ...cur,
    affiliates: cur.affiliates.map((a) =>
      a.id === affiliateId
        ? {
            ...a,
            holdbackDays: clamped,
            status: clamped >= 30 && a.status === "active" ? "holdback_extended" : a.status,
          }
        : a,
    ),
  });

  recordAudit({
    actor,
    action: "prop_ops.affiliate_holdback_updated",
    target: target.affiliateCode,
    severity: "info",
    detail: `Set commission maturity holdback window for ${target.partnerName} (${target.affiliateCode}) to ${clamped} days.`,
  });
}

export function executeAffiliateClawback(
  affiliateId: string,
  disputedFeeUsd: number,
  reason: string,
  actor: string,
): AffiliateClawbackEvent | null {
  const cur = readState();
  const target = cur.affiliates.find((a) => a.id === affiliateId);
  if (!target) return null;

  const calc = calculateClawbackDeduction(
    target.pendingCommissionUsd,
    disputedFeeUsd,
    target.commissionRatePct,
  );

  const event: AffiliateClawbackEvent = {
    id: `clw-${Date.now().toString(36)}`,
    affiliateId: target.id,
    affiliateCode: target.affiliateCode,
    partnerName: target.partnerName,
    reason,
    disputedFeeUsd,
    clawbackAmountUsd: calc.clawbackAmountUsd,
    carryForwardBalanceUsd: calc.carryForwardDebtUsd,
    executedBy: actor,
    executedAt: nowIso(),
  };

  writeState({
    ...cur,
    affiliates: cur.affiliates.map((a) =>
      a.id === affiliateId
        ? {
            ...a,
            pendingCommissionUsd: calc.remainingPendingCommissionUsd,
            clawedBackYtdUsd: a.clawedBackYtdUsd + calc.clawbackAmountUsd,
          }
        : a,
    ),
    clawbackEvents: [event, ...cur.clawbackEvents],
  });

  recordAudit({
    actor,
    action: "prop_ops.affiliate_clawback_executed",
    target: target.affiliateCode,
    severity: "warning",
    detail: `Clawed back $${calc.clawbackAmountUsd.toLocaleString()} commission from ${target.partnerName} (${target.affiliateCode}) on $${disputedFeeUsd.toLocaleString()} disputed challenge fees · reason: ${reason}`,
  });

  return event;
}

export function banAffiliateNetworkWide(
  affiliateId: string,
  actor: string,
  reason?: string,
): void {
  const cur = readState();
  const target = cur.affiliates.find((a) => a.id === affiliateId);
  if (!target) return;

  writeState({
    ...cur,
    affiliates: cur.affiliates.map((a) =>
      a.id === affiliateId ? { ...a, status: "network_banned" } : a,
    ),
  });

  // Also publish affiliate identifier digest to Fraud Consortium Shield
  try {
    const consortium = readFraudConsortium();
    const digest = computeSaltedAuditHash(`affiliate:${target.affiliateCode.toLowerCase()}`);
    if (!consortium.signals.some((s) => s.hash === digest)) {
      writeFraudConsortium({
        ...consortium,
        signals: [
          {
            id: `sig-aff-${Date.now().toString(36)}`,
            hash: digest,
            identifierType: "email",
            category: "chargeback_abuser",
            severity: "critical",
            reportedByTenantId: target.activeTenantIds[0] ?? "platform",
            reportedByTenantLabel: target.activeTenantNames[0] ?? "Platform Governance",
            confirmedIncidents: target.activeTenantIds.length,
            createdAt: nowIso(),
            notes: `Network-banned Affiliate/IB ${target.affiliateCode} (${target.partnerName})${reason ? ` — ${reason}` : ""}`,
          },
          ...consortium.signals,
        ],
      });
    }
    publishCrossAppEvent({
      type: "consortium.flagged",
      source: "platform-admin",
      actor,
      title: `Affiliate ${target.affiliateCode} Network-Banned`,
      detail: `Affiliate ${target.affiliateCode} network-banned across ${target.activeTenantIds.length} prop firms.`,
      severity: "critical",
    });
  } catch {
    /* non-blocking consortium sync */
  }

  recordAudit({
    actor,
    action: "prop_ops.affiliate_network_banned",
    target: target.affiliateCode,
    severity: "critical",
    detail: `Network-banned Affiliate/IB ${target.partnerName} (${target.affiliateCode}) across ${target.activeTenantNames.join(", ")}${reason ? ` · reason: ${reason}` : ""}.`,
  });
}

/* ------------------------------------------------------------------ */
/* Two-Operator Maker-Checker Approval Applier                         */
/* ------------------------------------------------------------------ */

export function applyPropOpsApproval(request: ApprovalRequest): AppliedOutcome | void {
  const actor = request.approver?.name ?? request.initiator?.name ?? "Second Operator";
  const payload = (request.payload ?? {}) as Record<string, unknown>;

  if (request.actionKey === "prop_ops.routing_mode_override") {
    const policyId = String(payload.policyId ?? "");
    const routingMode = (payload.routingMode as ExecutionBookMode) ?? "a_book_stp";
    const lpHedgeRatioPct = Number(payload.lpHedgeRatioPct ?? 100);
    const emergencyHedgeLocked = Boolean(payload.emergencyHedgeLocked ?? true);
    updateExecutionBookPolicy(
      policyId,
      { routingMode, lpHedgeRatioPct, emergencyHedgeLocked },
      actor,
      `Approved request ${request.id}`,
    );
    return {
      title: "Execution Book Override Executed",
      description: `Two-operator override applied: routing set to ${routingMode} (${lpHedgeRatioPct}% LP hedge).`,
    };
  }

  if (request.actionKey === "prop_ops.solvency_covenant_halt") {
    const recordId = String(payload.recordId ?? "");
    const halted = Boolean(payload.halted ?? true);
    setSolvencyCovenantHalt(recordId, halted, actor, `Approved request ${request.id}`);
    return {
      title: halted ? "Solvency Covenant Cap Activated" : "Solvency Covenant Cap Cleared",
      description: `Two-operator solvency intervention executed for request ${request.id}.`,
    };
  }

  if (request.actionKey === "prop_ops.marketing_checkout_suspend") {
    const findingId = String(payload.findingId ?? "");
    updateMarketingFindingStatus(
      findingId,
      "checkout_suspended",
      actor,
      `Approved request ${request.id}`,
    );
    return {
      title: "Non-Compliant Checkout Suspended",
      description: `Tenant checkout suspended pending mandatory disclosure remediation (${request.id}).`,
    };
  }

  if (request.actionKey === "prop_ops.mid_emergency_failover") {
    const suspendMidId = String(payload.suspendMidId ?? "");
    const promoteMidId = payload.promoteMidId ? String(payload.promoteMidId) : "";
    updateMidRouteConfig(
      suspendMidId,
      { status: "suspended" },
      actor,
      `Emergency failover approved (${request.id})`,
    );
    if (promoteMidId) {
      updateMidRouteConfig(
        promoteMidId,
        { status: "active", cascadePriority: 1 },
        actor,
        `Promoted backup MID (${request.id})`,
      );
    }
    return {
      title: "Emergency MID Failover Completed",
      description: `Suspended distressed MID and promoted cascade failover route (${request.id}).`,
    };
  }

  if (request.actionKey === "prop_ops.affiliate_network_ban") {
    const affiliateId = String(payload.affiliateId ?? "");
    banAffiliateNetworkWide(affiliateId, actor, `Approved request ${request.id}`);
    return {
      title: "Affiliate Network Ban Executed",
      description: `Cross-tenant affiliate ban applied and published to Fraud Consortium Shield.`,
    };
  }
}

export function resetPropOpsStoreForTests(): void {
  cachedState = makeSeedState();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
}

export type {
  ExecutionBookMode,
  InterventionMode,
  TenantExecutionPolicy,
  ToxicFlowTriggerRule,
  FirmSolvencyRecord,
  RuleVersionSnapshot,
  MarketingComplianceFinding,
  MerchantMidRoute,
  PreDisputeAlertRule,
  ChargebackRepresentmentCase,
  FleetAffiliatePartner,
  AffiliateClawbackEvent,
};
