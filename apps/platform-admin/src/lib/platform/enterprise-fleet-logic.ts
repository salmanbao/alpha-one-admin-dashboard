/**
 * Pure domain logic & calculations for the 14 Enterprise Platform Super Admin consoles.
 * Zero DOM/browser dependencies — unit tested via Vitest in enterprise-fleet-store.test.ts.
 */

/* ------------------------------------------------------------------ */
/* Pillar A — Holding Groups, Resellers, Deal Desk, Blueprints         */
/* ------------------------------------------------------------------ */

export interface HoldingGroupChildMetrics {
  tenantId: string;
  tenantName: string;
  monthlyGmvUsd: number;
  monthlyFeeUsd: number;
  activeTraders: number;
}

export interface HoldingGroupRollup {
  childCount: number;
  aggregateGmvUsd: number;
  grossPlatformFeeUsd: number;
  volumeDiscountPct: number;
  netConsolidatedInvoiceUsd: number;
  totalActiveTraders: number;
  tierLabel: "Standard" | "Multi-Brand (10%)" | "Enterprise Holding (18%)" | "Strategic Conglomerate (25%)";
}

export function computeHoldingGroupRollup(children: HoldingGroupChildMetrics[]): HoldingGroupRollup {
  const aggregateGmvUsd = children.reduce((sum, c) => sum + c.monthlyGmvUsd, 0);
  const grossPlatformFeeUsd = children.reduce((sum, c) => sum + c.monthlyFeeUsd, 0);
  const totalActiveTraders = children.reduce((sum, c) => sum + c.activeTraders, 0);

  let volumeDiscountPct = 0;
  let tierLabel: HoldingGroupRollup["tierLabel"] = "Standard";
  if (aggregateGmvUsd >= 10_000_000) {
    volumeDiscountPct = 25;
    tierLabel = "Strategic Conglomerate (25%)";
  } else if (aggregateGmvUsd >= 4_000_000) {
    volumeDiscountPct = 18;
    tierLabel = "Enterprise Holding (18%)";
  } else if (aggregateGmvUsd >= 1_500_000 || children.length >= 3) {
    volumeDiscountPct = 10;
    tierLabel = "Multi-Brand (10%)";
  }

  const netConsolidatedInvoiceUsd = Math.round(
    grossPlatformFeeUsd * (1 - volumeDiscountPct / 100) * 100,
  ) / 100;

  return {
    childCount: children.length,
    aggregateGmvUsd,
    grossPlatformFeeUsd,
    volumeDiscountPct,
    netConsolidatedInvoiceUsd,
    totalActiveTraders,
    tierLabel,
  };
}

export interface ResellerCommissionInput {
  subTenantMonthlyFeesUsd: number;
  subTenantMonthlyGmvUsd: number;
  feeSharePct: number;
  gmvBps: number;
}

export function computeResellerMonthlyCommission(input: ResellerCommissionInput): {
  feeCommissionUsd: number;
  gmvCommissionUsd: number;
  totalCommissionUsd: number;
} {
  const feeCommissionUsd = Math.round((input.subTenantMonthlyFeesUsd * input.feeSharePct) / 100 * 100) / 100;
  const gmvCommissionUsd = Math.round((input.subTenantMonthlyGmvUsd * input.gmvBps) / 10_000 * 100) / 100;
  return {
    feeCommissionUsd,
    gmvCommissionUsd,
    totalCommissionUsd: Math.round((feeCommissionUsd + gmvCommissionUsd) * 100) / 100,
  };
}

export function buildResellerIntakeUrl(baseUrl: string, partnerSlug: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanSlug = partnerSlug.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return `${cleanBase}/apply?partner=${cleanSlug}`;
}

export interface DealDeskQuoteInput {
  listSetupFeeUsd: number;
  quotedSetupFeeUsd: number;
  listMonthlyFeeUsd: number;
  quotedMonthlyFeeUsd: number;
  gmvRevShareBps: number;
  includedServers: number;
  kycPassThroughUsd: number;
  termMonths: number;
}

export interface DealDeskEvaluation {
  setupDiscountPct: number;
  monthlyDiscountPct: number;
  blendedDiscountPct: number;
  annualContractValueUsd: number;
  requiresApprovalCenter: boolean;
  approvalReason?: string;
}

export function evaluateDealDeskQuote(input: DealDeskQuoteInput): DealDeskEvaluation {
  const setupDiscountPct =
    input.listSetupFeeUsd > 0
      ? Math.max(0, Math.round(((input.listSetupFeeUsd - input.quotedSetupFeeUsd) / input.listSetupFeeUsd) * 1000) / 10)
      : 0;
  const monthlyDiscountPct =
    input.listMonthlyFeeUsd > 0
      ? Math.max(0, Math.round(((input.listMonthlyFeeUsd - input.quotedMonthlyFeeUsd) / input.listMonthlyFeeUsd) * 1000) / 10)
      : 0;

  const listTotal = input.listSetupFeeUsd + input.listMonthlyFeeUsd * Math.max(1, input.termMonths);
  const quotedTotal = input.quotedSetupFeeUsd + input.quotedMonthlyFeeUsd * Math.max(1, input.termMonths);
  const blendedDiscountPct =
    listTotal > 0 ? Math.max(0, Math.round(((listTotal - quotedTotal) / listTotal) * 1000) / 10) : 0;

  const annualContractValueUsd = Math.round(input.quotedSetupFeeUsd + input.quotedMonthlyFeeUsd * 12);
  const requiresApprovalCenter = blendedDiscountPct > 20 || monthlyDiscountPct > 20;

  return {
    setupDiscountPct,
    monthlyDiscountPct,
    blendedDiscountPct,
    annualContractValueUsd,
    requiresApprovalCenter,
    approvalReason: requiresApprovalCenter
      ? `Discount exceeds 20% Deal Desk ceiling (blended ${blendedDiscountPct}%, monthly ${monthlyDiscountPct}%). Two-operator Finance Approval required.`
      : undefined,
  };
}

export interface BlueprintConfigSnapshot {
  challengeCatalogVersion: string;
  dailyDrawdownLimitPct: number;
  maxDrawdownLimitPct: number;
  payoutSplitCapPct: number;
  kycProvider: string;
  checkoutStack: string[];
  emailTemplatesVersion: string;
  rbacTemplateVersion: string;
}

export interface ConfigDriftField {
  key: keyof BlueprintConfigSnapshot;
  label: string;
  goldenValue: string;
  siblingValue: string;
  severity: "critical" | "warning" | "info";
}

const DRIFT_LABELS: Record<keyof BlueprintConfigSnapshot, { label: string; severity: "critical" | "warning" | "info" }> = {
  challengeCatalogVersion: { label: "Challenge Catalog", severity: "warning" },
  dailyDrawdownLimitPct: { label: "Daily Drawdown Cap", severity: "critical" },
  maxDrawdownLimitPct: { label: "Max Drawdown Cap", severity: "critical" },
  payoutSplitCapPct: { label: "Payout Split Cap", severity: "critical" },
  kycProvider: { label: "KYC Provider", severity: "warning" },
  checkoutStack: { label: "Checkout Stack", severity: "warning" },
  emailTemplatesVersion: { label: "Email Templates", severity: "info" },
  rbacTemplateVersion: { label: "RBAC Role Template", severity: "warning" },
};

export function computeConfigDrift(
  golden: BlueprintConfigSnapshot,
  sibling: BlueprintConfigSnapshot,
): ConfigDriftField[] {
  const keys = Object.keys(DRIFT_LABELS) as Array<keyof BlueprintConfigSnapshot>;
  const diffs: ConfigDriftField[] = [];
  for (const key of keys) {
    const gVal = Array.isArray(golden[key]) ? (golden[key] as string[]).slice().sort().join(", ") : String(golden[key]);
    const sVal = Array.isArray(sibling[key]) ? (sibling[key] as string[]).slice().sort().join(", ") : String(sibling[key]);
    if (gVal !== sVal) {
      diffs.push({
        key,
        label: DRIFT_LABELS[key].label,
        goldenValue: gVal,
        siblingValue: sVal,
        severity: DRIFT_LABELS[key].severity,
      });
    }
  }
  return diffs;
}

/* ------------------------------------------------------------------ */
/* Pillar B — Systemic Symbol Radar, CME Audits, Jurisdiction Matrix   */
/* ------------------------------------------------------------------ */

export interface SymbolExposureInput {
  symbol: string;
  longNotionalUsd: number;
  shortNotionalUsd: number;
  activeTenants: number;
  totalTenants: number;
}

export interface SymbolExposureRisk {
  netDirectionalUsd: number;
  grossNotionalUsd: number;
  skewPct: number;
  dominantSide: "LONG" | "SHORT" | "BALANCED";
  riskTier: "critical" | "elevated" | "normal";
}

export function evaluateSymbolConcentration(input: SymbolExposureInput): SymbolExposureRisk {
  const grossNotionalUsd = input.longNotionalUsd + input.shortNotionalUsd;
  const netDirectionalUsd = input.longNotionalUsd - input.shortNotionalUsd;
  const absNet = Math.abs(netDirectionalUsd);
  const skewPct = grossNotionalUsd > 0 ? Math.round((absNet / grossNotionalUsd) * 1000) / 10 : 0;
  const dominantSide: SymbolExposureRisk["dominantSide"] =
    skewPct < 10 ? "BALANCED" : netDirectionalUsd > 0 ? "LONG" : "SHORT";

  const riskTier: SymbolExposureRisk["riskTier"] =
    absNet >= 50_000_000 || (skewPct >= 65 && absNet >= 20_000_000)
      ? "critical"
      : absNet >= 20_000_000 || skewPct >= 50
        ? "elevated"
        : "normal";

  return {
    netDirectionalUsd,
    grossNotionalUsd,
    skewPct,
    dominantSide,
    riskTier,
  };
}

export interface CmeAuditRowInput {
  nonProSeats: number;
  proSeats: number;
  flaggedProDiscrepancies: number;
  billedToTenantUsd: number;
  nonProRateUsd?: number;
  proRateUsd?: number;
}

export function reconcileCmeExchangeFees(input: CmeAuditRowInput): {
  expectedExchangeFeeUsd: number;
  discrepancyPenaltyExposureUsd: number;
  varianceUsd: number;
  status: "reconciled" | "underbilled" | "audit_risk";
} {
  const nonProRate = input.nonProRateUsd ?? 12;
  const proRate = input.proRateUsd ?? 135;
  const expectedExchangeFeeUsd = input.nonProSeats * nonProRate + input.proSeats * proRate;
  const discrepancyPenaltyExposureUsd = input.flaggedProDiscrepancies * (proRate - nonProRate);
  const varianceUsd = Math.round((input.billedToTenantUsd - expectedExchangeFeeUsd) * 100) / 100;

  let status: "reconciled" | "underbilled" | "audit_risk" = "reconciled";
  if (input.flaggedProDiscrepancies > 0) {
    status = "audit_risk";
  } else if (varianceUsd < -50) {
    status = "underbilled";
  }

  return {
    expectedExchangeFeeUsd,
    discrepancyPenaltyExposureUsd,
    varianceUsd,
    status,
  };
}

/* ------------------------------------------------------------------ */
/* Pillar C — Fleet VAMP/ECP Reserves & Vendor AP COGS                 */
/* ------------------------------------------------------------------ */

export interface VampStatusEvaluation {
  chargebackRatioPct: number;
  tc40FraudRatioPct: number;
  vampCombinedRatioPct: number;
  status: "healthy" | "throttle_warning" | "vamp_breach";
  autoThrottleTriggered: boolean;
  recommendedReservePct: number;
}

/**
 * Evaluates Visa VAMP (0.90% combined threshold) and Mastercard ECP status.
 * Automated card-checkout throttling triggers at >= 0.80% combined ratio.
 */
export function evaluateTenantVampHealth(input: {
  cardTxCount30d: number;
  disputeCount30d: number;
  tc40FraudAlerts30d: number;
}): VampStatusEvaluation {
  const tx = Math.max(1, input.cardTxCount30d);
  const chargebackRatioPct = Math.round((input.disputeCount30d / tx) * 10_000) / 100;
  const tc40FraudRatioPct = Math.round((input.tc40FraudAlerts30d / tx) * 10_000) / 100;
  const vampCombinedRatioPct = Math.round(((input.disputeCount30d + input.tc40FraudAlerts30d) / tx) * 10_000) / 100;

  let status: VampStatusEvaluation["status"] = "healthy";
  let recommendedReservePct = 5;
  if (vampCombinedRatioPct >= 0.9 || chargebackRatioPct >= 0.9) {
    status = "vamp_breach";
    recommendedReservePct = 15;
  } else if (vampCombinedRatioPct >= 0.8 || chargebackRatioPct >= 0.75) {
    status = "throttle_warning";
    recommendedReservePct = 10;
  }

  return {
    chargebackRatioPct,
    tc40FraudRatioPct,
    vampCombinedRatioPct,
    status,
    autoThrottleTriggered: vampCombinedRatioPct >= 0.8,
    recommendedReservePct,
  };
}

export interface VendorPayableReconciliation {
  varianceUsd: number;
  grossMarginUsd: number;
  grossMarginPct: number;
  leakageFlag: boolean;
  leakageReason?: string;
}

export function reconcileVendorPayable(input: {
  wholesaleInvoiceUsd: number;
  meteredTenantRecoveryUsd: number;
}): VendorPayableReconciliation {
  const grossMarginUsd = Math.round((input.meteredTenantRecoveryUsd - input.wholesaleInvoiceUsd) * 100) / 100;
  const varianceUsd = Math.round((input.wholesaleInvoiceUsd - input.meteredTenantRecoveryUsd) * 100) / 100;
  const grossMarginPct =
    input.meteredTenantRecoveryUsd > 0
      ? Math.round((grossMarginUsd / input.meteredTenantRecoveryUsd) * 1000) / 10
      : -100;
  const leakageFlag = grossMarginUsd < 0 || grossMarginPct < 10;

  return {
    varianceUsd,
    grossMarginUsd,
    grossMarginPct,
    leakageFlag,
    leakageReason:
      grossMarginUsd < 0
        ? `Negative margin (${grossMarginUsd.toFixed(2)} USD): wholesale vendor cost exceeds metered tenant pass-through.`
        : grossMarginPct < 10
          ? `Compressed wholesale margin (${grossMarginPct}%): review unbilled overage metering.`
          : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Pillar D — DSAR Legal Hold & Canary Release Ring Gate               */
/* ------------------------------------------------------------------ */

export interface DsarRetentionDecision {
  canHardDeleteFinancials: boolean;
  mustPreserveAmlTaxLedger: boolean;
  marketingPiiErasable: boolean;
  legalHoldExpiresYear: number;
  certificateHash: string;
}

export function evaluateDsarLegalHold(input: {
  requestId: string;
  traderEmail: string;
  lastPayoutYear?: number;
  currentYear?: number;
  hasActiveDispute: boolean;
}): DsarRetentionDecision {
  const nowYear = input.currentYear ?? new Date().getFullYear();
  const anchorYear = input.lastPayoutYear ?? nowYear;
  const legalHoldExpiresYear = anchorYear + 7;
  const withinSevenYearAmlWindow = input.lastPayoutYear !== undefined && nowYear < legalHoldExpiresYear;
  const mustPreserveAmlTaxLedger = withinSevenYearAmlWindow || input.hasActiveDispute;
  const canHardDeleteFinancials = !mustPreserveAmlTaxLedger;

  // Deterministic SHA-like audit fingerprint for erasure proof certificate
  const seed = `${input.requestId}|${input.traderEmail.toLowerCase()}|${legalHoldExpiresYear}|${mustPreserveAmlTaxLedger ? "HOLD" : "PURGE"}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const certificateHash = `DSAR-${h1.toString(16).padStart(8, "0").toUpperCase()}-${h2.toString(16).padStart(8, "0").toUpperCase()}`;

  return {
    canHardDeleteFinancials,
    mustPreserveAmlTaxLedger,
    marketingPiiErasable: true,
    legalHoldExpiresYear,
    certificateHash,
  };
}

export interface ReleaseRingGateResult {
  canPromote: boolean;
  blockedReason?: string;
}

export function evaluateReleaseRingGate(input: {
  errorRatePct: number;
  p95LatencyMs: number;
  maxErrorRatePct?: number;
  maxP95LatencyMs?: number;
}): ReleaseRingGateResult {
  const maxErr = input.maxErrorRatePct ?? 0.5;
  const maxLat = input.maxP95LatencyMs ?? 350;
  if (input.errorRatePct > maxErr) {
    return {
      canPromote: false,
      blockedReason: `Error rate ${input.errorRatePct.toFixed(2)}% exceeds canary gate ceiling (${maxErr}%).`,
    };
  }
  if (input.p95LatencyMs > maxLat) {
    return {
      canPromote: false,
      blockedReason: `P95 latency ${input.p95LatencyMs}ms exceeds SLO gate (${maxLat}ms).`,
    };
  }
  return { canPromote: true };
}
