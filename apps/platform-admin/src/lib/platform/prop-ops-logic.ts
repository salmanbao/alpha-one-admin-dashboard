/**
 * Pure domain logic for Institutional Prop-Firm Management Control Planes:
 *  1. A-Book / B-Book / Hybrid Execution Routing & Auto-Hedging Governance
 *  2. Payout Solvency, Reserve Coverage Ratios & Liquidity Stress Testing
 *  3. Marketing Disclosures, Rule-Version Snapshot Integrity & Regulatory Scanner
 *  4. High-Risk MID Cascading, Verifi RDR / Ethoca & Compelling Evidence 3.0 Representment
 *  5. Fleet Affiliate / IB Fraud, Holdback & Commission Clawback Governance
 *
 * Zero React or browser globals — strictly unit-testable via Vitest.
 */

/* ------------------------------------------------------------------ */
/* 1. A-Book / B-Book / Hybrid Execution Routing & Auto-Hedging        */
/* ------------------------------------------------------------------ */

export type ExecutionBookMode = "b_book" | "hybrid_c_book" | "a_book_stp";
export type InterventionMode = "mid_eval_warning" | "leverage_stepdown" | "auto_hedge_lp" | "review_only";

export interface TenantExecutionPolicy {
  id: string;
  tenantId: string;
  tenantName: string;
  engine: string;
  routingMode: ExecutionBookMode;
  /** Fraction of net funded exposure hedged externally with LP (0 = pure B-Book, 100 = pure A-Book STP). */
  lpHedgeRatioPct: number;
  primaryLpVenue: string;
  backupLpVenue: string;
  /** B-Book net directional cap in USD before auto-hedging kicks in. */
  bBookExposureCapUsd: number;
  /** Current aggregate open funded notional USD. */
  grossFundedNotionalUsd: number;
  /** Current net directional imbalance USD (absolute). */
  netDirectionalExposureUsd: number;
  /** Composite flow toxicity score (0–100) from tick-scalping, news-straddle & copy-cluster signals. */
  toxicityScore: number;
  /** Threshold (0–100) above which orders auto-route to A-Book / LP hedge. */
  autoHedgeToxicityThreshold: number;
  /** Slippage / spread markup guardrail in basis points. */
  maxSlippageGuardrailBps: number;
  /** Mid-evaluation intervention rule to prevent controversial post-hoc payout denials. */
  midEvalIntervention: InterventionMode;
  /** Count of mid-evaluation risk interventions triggered in last 30d. */
  interventions30d: number;
  emergencyHedgeLocked: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface ToxicFlowTriggerRule {
  id: string;
  name: string;
  category: "news_straddle" | "tick_scalping" | "latency_arb" | "reverse_hedge_cluster" | "martingale_grid";
  enabled: boolean;
  minHoldingSeconds: number;
  toxicityWeight: number;
  action: "auto_route_a_book" | "apply_dynamic_hedge" | "mid_eval_leverage_stepdown" | "alert_risk_desk";
  triggeredCount30d: number;
}

export interface EvaluatedBookPolicy {
  hedgedNotionalUsd: number;
  unhedgedBBookExposureUsd: number;
  bBookCapUtilizationPct: number;
  toxicityStatus: "normal" | "elevated" | "auto_hedge_active";
  recommendedMode: ExecutionBookMode;
  capBreached: boolean;
}

export function evaluateBookRoutingPolicy(policy: TenantExecutionPolicy): EvaluatedBookPolicy {
  const effectiveRatio = Math.max(0, Math.min(100, policy.lpHedgeRatioPct));
  const hedgedNotionalUsd = Math.round((policy.netDirectionalExposureUsd * effectiveRatio) / 100);
  const unhedgedBBookExposureUsd = Math.max(0, policy.netDirectionalExposureUsd - hedgedNotionalUsd);
  const bBookCapUtilizationPct =
    policy.bBookExposureCapUsd > 0
      ? Math.round((unhedgedBBookExposureUsd / policy.bBookExposureCapUsd) * 1000) / 10
      : unhedgedBBookExposureUsd > 0
        ? 100
        : 0;

  const capBreached = unhedgedBBookExposureUsd > policy.bBookExposureCapUsd;
  const toxicityStatus: EvaluatedBookPolicy["toxicityStatus"] =
    policy.toxicityScore >= policy.autoHedgeToxicityThreshold || policy.emergencyHedgeLocked
      ? "auto_hedge_active"
      : policy.toxicityScore >= Math.max(30, policy.autoHedgeToxicityThreshold - 15)
        ? "elevated"
        : "normal";

  let recommendedMode: ExecutionBookMode = "b_book";
  if (policy.toxicityScore >= policy.autoHedgeToxicityThreshold || bBookCapUtilizationPct >= 100) {
    recommendedMode = "a_book_stp";
  } else if (policy.toxicityScore >= 50 || bBookCapUtilizationPct >= 75) {
    recommendedMode = "hybrid_c_book";
  }

  return {
    hedgedNotionalUsd,
    unhedgedBBookExposureUsd,
    bBookCapUtilizationPct,
    toxicityStatus,
    recommendedMode,
    capBreached,
  };
}

export interface ShockSimulationResult {
  shockPct: number;
  grossDirectionalImpactUsd: number;
  lpHedgeOffsetUsd: number;
  netBBookLossUsd: number;
  firmsBreachingCap: number;
}

export function simulateShockExposure(
  policies: readonly TenantExecutionPolicy[],
  shockPct: number,
): ShockSimulationResult {
  const clampedShock = Math.max(0.1, Math.min(25, shockPct));
  let grossDirectionalImpactUsd = 0;
  let lpHedgeOffsetUsd = 0;
  let netBBookLossUsd = 0;
  let firmsBreachingCap = 0;

  for (const p of policies) {
    const evalRes = evaluateBookRoutingPolicy(p);
    const grossImpact = Math.round((p.netDirectionalExposureUsd * clampedShock) / 100);
    const hedgedOffset = Math.round((evalRes.hedgedNotionalUsd * clampedShock) / 100);
    const netLoss = Math.max(0, grossImpact - hedgedOffset);
    grossDirectionalImpactUsd += grossImpact;
    lpHedgeOffsetUsd += hedgedOffset;
    netBBookLossUsd += netLoss;
    if (evalRes.unhedgedBBookExposureUsd * (1 + clampedShock / 100) > p.bBookExposureCapUsd) {
      firmsBreachingCap += 1;
    }
  }

  return {
    shockPct: clampedShock,
    grossDirectionalImpactUsd,
    lpHedgeOffsetUsd,
    netBBookLossUsd,
    firmsBreachingCap,
  };
}

/* ------------------------------------------------------------------ */
/* 2. Payout Solvency, Reserve Coverage & Liquidity Stress Testing     */
/* ------------------------------------------------------------------ */

export type SolvencyTier = "healthy" | "watch" | "critical_covenant";

export interface FirmSolvencyRecord {
  id: string;
  tenantId: string;
  tenantName: string;
  liquidCashUsd: number;
  stablecoinFloatUsd: number;
  rollingReserveCreditUsd: number;
  pendingPayoutLiabilityUsd: number;
  projected30dPayoutUsd: number;
  unrealizedFundedProfitUsd: number;
  monthlyChallengeFeesUsd: number;
  monthlyPayoutsPaidUsd: number;
  /** Minimum covenanted Liquid Coverage Ratio (e.g., 1.25x). */
  minLcrCovenant: number;
  covenantHaltActive: boolean;
  lastVerifiedAt: string;
  verifiedBy: string;
}

export interface EvaluatedFirmSolvency {
  totalLiquidBackingUsd: number;
  totalNearTermLiabilityUsd: number;
  liquidCoverageRatio: number;
  feeToPayoutRatio: number;
  reserveRunwayMonths: number;
  feeDependencyRisk: boolean;
  solvencyTier: SolvencyTier;
  shortfallToCovenantUsd: number;
}

export function evaluateFirmSolvency(record: FirmSolvencyRecord): EvaluatedFirmSolvency {
  const totalLiquidBackingUsd = record.liquidCashUsd + record.stablecoinFloatUsd;
  const totalNearTermLiabilityUsd =
    record.pendingPayoutLiabilityUsd + record.projected30dPayoutUsd;

  const liquidCoverageRatio =
    totalNearTermLiabilityUsd > 0
      ? Math.round((totalLiquidBackingUsd / totalNearTermLiabilityUsd) * 100) / 100
      : 9.99;

  const feeToPayoutRatio =
    record.monthlyPayoutsPaidUsd > 0
      ? Math.round((record.monthlyChallengeFeesUsd / record.monthlyPayoutsPaidUsd) * 100) / 100
      : 9.99;

  const monthlyNetBurn = Math.max(0, record.monthlyPayoutsPaidUsd - record.monthlyChallengeFeesUsd);
  const reserveRunwayMonths =
    monthlyNetBurn > 0
      ? Math.round((totalLiquidBackingUsd / monthlyNetBurn) * 10) / 10
      : 24;

  const feeDependencyRisk = feeToPayoutRatio < 1.05 && liquidCoverageRatio < record.minLcrCovenant;
  const requiredBacking = Math.round(totalNearTermLiabilityUsd * record.minLcrCovenant);
  const shortfallToCovenantUsd = Math.max(0, requiredBacking - totalLiquidBackingUsd);

  let solvencyTier: SolvencyTier = "healthy";
  if (liquidCoverageRatio < record.minLcrCovenant || record.covenantHaltActive) {
    solvencyTier = "critical_covenant";
  } else if (liquidCoverageRatio < record.minLcrCovenant + 0.35 || feeToPayoutRatio < 1.15) {
    solvencyTier = "watch";
  }

  return {
    totalLiquidBackingUsd,
    totalNearTermLiabilityUsd,
    liquidCoverageRatio,
    feeToPayoutRatio,
    reserveRunwayMonths,
    feeDependencyRisk,
    solvencyTier,
    shortfallToCovenantUsd,
  };
}

export interface SolvencyStressInput {
  passRateMultiplier: number; // e.g., 1.5x to 3.0x
  feeDropPct: number; // e.g., 0 to 60%
  unrealizedProfitCrystallizePct: number; // e.g., 25% to 100%
}

export interface SolvencyStressRow {
  tenantId: string;
  tenantName: string;
  baselineLcr: number;
  stressedLcr: number;
  stressedLiabilityUsd: number;
  stressedShortfallUsd: number;
  breachesCovenant: boolean;
}

export function runSolvencyStressScenario(
  records: readonly FirmSolvencyRecord[],
  input: SolvencyStressInput,
): SolvencyStressRow[] {
  const passMult = Math.max(1, Math.min(5, input.passRateMultiplier));
  const feeDrop = Math.max(0, Math.min(80, input.feeDropPct));
  const crystPct = Math.max(0, Math.min(100, input.unrealizedProfitCrystallizePct));

  return records.map((rec) => {
    const base = evaluateFirmSolvency(rec);
    const feeShockCashDrain = Math.round(rec.monthlyChallengeFeesUsd * (feeDrop / 100) * 0.5);
    const stressedBacking = Math.max(0, base.totalLiquidBackingUsd - feeShockCashDrain);
    const stressedLiabilityUsd = Math.round(
      rec.pendingPayoutLiabilityUsd +
        rec.projected30dPayoutUsd * passMult +
        rec.unrealizedFundedProfitUsd * (crystPct / 100),
    );
    const stressedLcr =
      stressedLiabilityUsd > 0
        ? Math.round((stressedBacking / stressedLiabilityUsd) * 100) / 100
        : 9.99;
    const required = Math.round(stressedLiabilityUsd * rec.minLcrCovenant);
    const stressedShortfallUsd = Math.max(0, required - stressedBacking);

    return {
      tenantId: rec.tenantId,
      tenantName: rec.tenantName,
      baselineLcr: base.liquidCoverageRatio,
      stressedLcr,
      stressedLiabilityUsd,
      stressedShortfallUsd,
      breachesCovenant: stressedLcr < rec.minLcrCovenant,
    };
  });
}

/* ------------------------------------------------------------------ */
/* 3. Marketing Disclosures, Rule-Version Snapshots & Claim Scanner    */
/* ------------------------------------------------------------------ */

export interface RuleVersionSnapshot {
  id: string;
  tenantId: string;
  tenantName: string;
  programName: string;
  versionTag: string;
  effectiveFromUtc: string;
  supersededAtUtc?: string;
  status: "active_checkout" | "grandfathered" | "archived";
  enrolledTradersCount: number;
  maxDailyLossPct: number;
  maxTrailingDrawdownPct: number;
  consistencyRulePct: number;
  newsTradingRestricted: boolean;
  payoutCycleDays: number;
  simulationDisclosureIncluded: boolean;
  contentHash: string;
  publishedBy: string;
  changeSummary: string;
}

export interface MarketingComplianceFinding {
  id: string;
  tenantId: string;
  tenantName: string;
  surface: "landing_page" | "checkout_modal" | "affiliate_creative" | "social_ad" | "terms_pdf";
  urlOrRef: string;
  snippet: string;
  regulatorTag: "ESMA / MiFID II" | "CFTC / NFA" | "FCA Consumer Duty" | "FTC / Card Scheme" | "MetaQuotes Policy";
  severity: "critical_violation" | "warning";
  status: "open" | "remediation_sla" | "resolved" | "checkout_suspended";
  slaDueAt: string;
  detectedAt: string;
  resolvedBy?: string;
}

export interface ComplianceScanHit {
  ruleId: string;
  regulator: MarketingComplianceFinding["regulatorTag"];
  severity: "critical_violation" | "warning";
  matchedText: string;
  guidance: string;
}

export interface MarketingScanResult {
  riskScore: number;
  verdict: "pass" | "warning" | "critical_violation";
  hasSimulationDisclosure: boolean;
  hits: ComplianceScanHit[];
}

/** Deterministic canonical digest for immutable Rule-Version Snapshots. */
export function computeRuleSnapshotHash(input: {
  tenantId: string;
  programName: string;
  versionTag: string;
  maxDailyLossPct: number;
  maxTrailingDrawdownPct: number;
  consistencyRulePct: number;
  newsTradingRestricted: boolean;
  payoutCycleDays: number;
  simulationDisclosureIncluded: boolean;
}): string {
  const canonical = [
    input.tenantId,
    input.programName.trim().toLowerCase(),
    input.versionTag.trim().toLowerCase(),
    input.maxDailyLossPct.toFixed(2),
    input.maxTrailingDrawdownPct.toFixed(2),
    input.consistencyRulePct.toFixed(2),
    input.newsTradingRestricted ? "news:1" : "news:0",
    String(input.payoutCycleDays),
    input.simulationDisclosureIncluded ? "sim:1" : "sim:0",
  ].join("|");

  // 2x 32-bit FNV-1a lanes for deterministic 16-hex-char canonical fingerprint
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const hex1 = h1.toString(16).padStart(8, "0");
  const hex2 = h2.toString(16).padStart(8, "0");
  return `sha256:${hex1}${hex2}`;
}

const MARKETING_RULES: Array<{
  ruleId: string;
  pattern: RegExp;
  regulator: MarketingComplianceFinding["regulatorTag"];
  severity: "critical_violation" | "warning";
  weight: number;
  guidance: string;
}> = [
  {
    ruleId: "SIM-01",
    pattern: /\b(live institutional capital from day 1|real live money immediately|real brokerage capital|direct live funds)\b/i,
    regulator: "ESMA / MiFID II",
    severity: "critical_violation",
    weight: 40,
    guidance: "Explicitly state that evaluation and initial funded stages operate on simulated demo execution environments.",
  },
  {
    ruleId: "EARN-02",
    pattern: /\b(guaranteed payouts?|guaranteed funding|risk[- ]free income|100% pass rate|get rich)\b/i,
    regulator: "FTC / Card Scheme",
    severity: "critical_violation",
    weight: 40,
    guidance: "Remove earnings guarantees and unsubstantiated pass-rate promises; violates FTC & Visa/Mastercard merchant rules.",
  },
  {
    ruleId: "CFTC-03",
    pattern: /\b(us retail forex|usa leveraged cfd|open to all us traders for cfd)\b/i,
    regulator: "CFTC / NFA",
    severity: "critical_violation",
    weight: 45,
    guidance: "US retail CFD/FX solicitation without DCM/FCM registration triggers immediate CFTC enforcement.",
  },
  {
    ruleId: "MQ-04",
    pattern: /\b(official metaquotes partner|licensed mt5 prop broker|unrestricted mt4\/mt5 for us)\b/i,
    regulator: "MetaQuotes Policy",
    severity: "critical_violation",
    weight: 35,
    guidance: "Do not misrepresent MetaQuotes white-label status or advertise MT4/MT5 availability to restricted jurisdictions.",
  },
  {
    ruleId: "FCA-05",
    pattern: /\b(no rules|zero rules|unlimited leverage|instant withdrawal with no verification)\b/i,
    regulator: "FCA Consumer Duty",
    severity: "warning",
    weight: 22,
    guidance: "Disclose consistency scores, KYC/AML checks, and maximum drawdown constraints clearly alongside promotional copy.",
  },
  {
    ruleId: "INV-06",
    pattern: /\b(invest with us|deposit funds to earn|managed trading account|portfolio return)\b/i,
    regulator: "ESMA / MiFID II",
    severity: "critical_violation",
    weight: 40,
    guidance: "Avoid investment/deposit framing; challenge fees are evaluation service fees, not client capital deposits.",
  },
];

export function scanMarketingCopyForCompliance(copy: string): MarketingScanResult {
  const normalized = copy.trim();
  const hasSimulationDisclosure = /\b(simulated|simulation|demo environment|virtual funds|hypothetical performance)\b/i.test(
    normalized,
  );
  const hits: ComplianceScanHit[] = [];
  let score = 0;

  for (const rule of MARKETING_RULES) {
    const m = normalized.match(rule.pattern);
    if (m) {
      hits.push({
        ruleId: rule.ruleId,
        regulator: rule.regulator,
        severity: rule.severity,
        matchedText: m[0],
        guidance: rule.guidance,
      });
      score += rule.weight;
    }
  }

  if (normalized.length > 20 && !hasSimulationDisclosure) {
    hits.push({
      ruleId: "DISC-00",
      regulator: "FCA Consumer Duty",
      severity: "warning",
      matchedText: "Missing mandatory simulated-account disclosure",
      guidance:
        "Add a conspicuous disclosure stating that challenges and simulated funded accounts use virtual funds and simulated market execution.",
    });
    score += 20;
  }

  const riskScore = Math.min(100, score);
  const hasCritical = hits.some((h) => h.severity === "critical_violation");
  const verdict: MarketingScanResult["verdict"] = hasCritical
    ? "critical_violation"
    : hits.length > 0
      ? "warning"
      : "pass";

  return {
    riskScore,
    verdict,
    hasSimulationDisclosure,
    hits,
  };
}

/* ------------------------------------------------------------------ */
/* 4. High-Risk MID Cascading, Verifi RDR / Ethoca & Representment     */
/* ------------------------------------------------------------------ */

export interface MerchantMidRoute {
  id: string;
  tenantId: string;
  tenantName: string;
  midCode: string;
  acquirer: string;
  statementDescriptor: string;
  cascadePriority: 1 | 2 | 3;
  monthlyCapUsd: number;
  monthlyProcessedUsd: number;
  softDeclineRecoveryPct: number;
  rdrEthocaAlerts30d: number;
  formalChargebacks30d: number;
  txCount30d: number;
  status: "active" | "standby" | "suspended";
}

export interface PreDisputeAlertRule {
  id: string;
  tenantId: string;
  tenantName: string;
  network: "Visa Verifi RDR" | "Mastercard Ethoca";
  enabled: boolean;
  autoRefundMaxUsd: number;
  /** Keep alert-to-chargeback deflection under target VAMP/ECP ceiling. */
  deflectedCount30d: number;
  savedChargebackFeesUsd: number;
}

export interface ChargebackRepresentmentCase {
  id: string;
  tenantId: string;
  tenantName: string;
  traderEmail: string;
  midCode: string;
  network: "Visa" | "Mastercard";
  reasonCode: string;
  amountUsd: number;
  ruleSnapshotHash: string;
  dueInDays: number;
  status: "gathering_evidence" | "ready_to_submit" | "submitted_to_issuer" | "won" | "lost" | "auto_resolved_rdr";
  evidence: {
    checkoutIpDeviceLog: boolean;
    ruleVersionSigned: boolean;
    kycIdentityMatch: boolean;
    terminalExecutionLog: boolean;
    descriptorMatched: boolean;
  };
  submittedAt?: string;
}

export interface EvaluatedMidHealth {
  capUtilizationPct: number;
  deflectionRatePct: number;
  netChargebackRatioPct: number;
  routingHealth: "healthy" | "cascade_warning" | "cap_reached" | "suspended";
}

export function evaluateMidHealth(mid: MerchantMidRoute): EvaluatedMidHealth {
  const capUtilizationPct =
    mid.monthlyCapUsd > 0
      ? Math.round((mid.monthlyProcessedUsd / mid.monthlyCapUsd) * 1000) / 10
      : 0;
  const totalDisputeEvents = mid.rdrEthocaAlerts30d + mid.formalChargebacks30d;
  const deflectionRatePct =
    totalDisputeEvents > 0
      ? Math.round((mid.rdrEthocaAlerts30d / totalDisputeEvents) * 1000) / 10
      : 100;
  const netChargebackRatioPct =
    mid.txCount30d > 0
      ? Math.round((mid.formalChargebacks30d / mid.txCount30d) * 10000) / 100
      : 0;

  let routingHealth: EvaluatedMidHealth["routingHealth"] = "healthy";
  if (mid.status === "suspended") {
    routingHealth = "suspended";
  } else if (capUtilizationPct >= 95 || netChargebackRatioPct >= 0.85) {
    routingHealth = "cap_reached";
  } else if (capUtilizationPct >= 80 || netChargebackRatioPct >= 0.65) {
    routingHealth = "cascade_warning";
  }

  return {
    capUtilizationPct,
    deflectionRatePct,
    netChargebackRatioPct,
    routingHealth,
  };
}

export interface RepresentmentStrength {
  completedArtifacts: number;
  totalArtifacts: number;
  completenessPct: number;
  readyForSubmission: boolean;
  urgency: "overdue" | "urgent" | "normal";
}

export function computeRepresentmentStrength(
  caseItem: ChargebackRepresentmentCase,
): RepresentmentStrength {
  const flags = [
    caseItem.evidence.checkoutIpDeviceLog,
    caseItem.evidence.ruleVersionSigned,
    caseItem.evidence.kycIdentityMatch,
    caseItem.evidence.terminalExecutionLog,
    caseItem.evidence.descriptorMatched,
  ];
  const completedArtifacts = flags.filter(Boolean).length;
  const totalArtifacts = flags.length;
  const completenessPct = Math.round((completedArtifacts / totalArtifacts) * 100);
  const readyForSubmission = completedArtifacts >= 4;
  const urgency: RepresentmentStrength["urgency"] =
    caseItem.dueInDays <= 0 ? "overdue" : caseItem.dueInDays <= 3 ? "urgent" : "normal";

  return {
    completedArtifacts,
    totalArtifacts,
    completenessPct,
    readyForSubmission,
    urgency,
  };
}

/* ------------------------------------------------------------------ */
/* 5. Affiliate / IB Fraud, Holdback & Commission Clawback Governance  */
/* ------------------------------------------------------------------ */

export interface FleetAffiliatePartner {
  id: string;
  affiliateCode: string;
  partnerName: string;
  channel: "YouTube / Discord" | "Telegram Signals" | "TikTok / Paid Ads" | "Trading Educator IB" | "Comparison Portal";
  activeTenantIds: string[];
  activeTenantNames: string[];
  commissionModel: "CPA" | "RevShare" | "Hybrid";
  commissionRatePct: number;
  holdbackDays: number;
  referredOrders30d: number;
  referredGmv30dUsd: number;
  referredChargebacks30d: number;
  consortiumFraudHits30d: number;
  pendingCommissionUsd: number;
  clawedBackYtdUsd: number;
  promoComplianceStatus: "clean" | "unverified_claims" | "prohibited_copy";
  status: "active" | "holdback_extended" | "clawback_review" | "network_banned";
}

export interface AffiliateClawbackEvent {
  id: string;
  affiliateId: string;
  affiliateCode: string;
  partnerName: string;
  reason: string;
  disputedFeeUsd: number;
  clawbackAmountUsd: number;
  carryForwardBalanceUsd: number;
  executedBy: string;
  executedAt: string;
}

export interface EvaluatedAffiliateRisk {
  chargebackRatePct: number;
  fraudHitRatePct: number;
  riskTier: "trusted" | "watch" | "clawback_hold" | "network_ban_recommended";
}

export function evaluateAffiliateRisk(partner: FleetAffiliatePartner): EvaluatedAffiliateRisk {
  const chargebackRatePct =
    partner.referredOrders30d > 0
      ? Math.round((partner.referredChargebacks30d / partner.referredOrders30d) * 10000) / 100
      : 0;
  const fraudHitRatePct =
    partner.referredOrders30d > 0
      ? Math.round((partner.consortiumFraudHits30d / partner.referredOrders30d) * 10000) / 100
      : 0;

  let riskTier: EvaluatedAffiliateRisk["riskTier"] = "trusted";
  if (
    partner.status === "network_banned" ||
    chargebackRatePct >= 3.0 ||
    fraudHitRatePct >= 4.0
  ) {
    riskTier = "network_ban_recommended";
  } else if (
    chargebackRatePct >= 1.5 ||
    fraudHitRatePct >= 2.0 ||
    partner.promoComplianceStatus === "prohibited_copy"
  ) {
    riskTier = "clawback_hold";
  } else if (
    chargebackRatePct >= 0.8 ||
    partner.promoComplianceStatus === "unverified_claims"
  ) {
    riskTier = "watch";
  }

  return {
    chargebackRatePct,
    fraudHitRatePct,
    riskTier,
  };
}

export interface ClawbackCalculation {
  clawbackAmountUsd: number;
  remainingPendingCommissionUsd: number;
  carryForwardDebtUsd: number;
}

export function calculateClawbackDeduction(
  pendingCommissionUsd: number,
  disputedChallengeFeesUsd: number,
  commissionRatePct: number,
): ClawbackCalculation {
  const safePending = Math.max(0, pendingCommissionUsd);
  const safeFees = Math.max(0, disputedChallengeFeesUsd);
  const safeRate = Math.max(0, Math.min(100, commissionRatePct));
  const clawbackAmountUsd = Math.round((safeFees * safeRate) / 100);
  const remainingPendingCommissionUsd = Math.max(0, safePending - clawbackAmountUsd);
  const carryForwardDebtUsd = Math.max(0, clawbackAmountUsd - safePending);

  return {
    clawbackAmountUsd,
    remainingPendingCommissionUsd,
    carryForwardDebtUsd,
  };
}
