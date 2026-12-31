/**
 * Challenge Commercial Policy — Pure Domain & Promo Economics Engine
 *
 * Zero React, DOM, or store imports. Powers:
 *  - Coupon lifecycle classification (active / paused / expired / depleted) & dilution flags
 *  - Commercial guardrail health audit (double-dip credits+refunds, high-dilution promos)
 *  - Promo Margin & Dilution Simulator (net ticket, drag, max safe discount %)
 *  - Coupon & threshold validation + promo code generator
 *  - CSV export row formatting
 */

import type {
  AppliedPolicy,
  ChallengeCommercialState,
  CouponConfig,
} from "@/lib/challenge-commercial-policy-store";

/* ═══════════════ Types ═══════════════ */

export type CouponStatusKey = "active" | "paused" | "expired" | "depleted";

export interface EnrichedCoupon {
  coupon: CouponConfig;
  statusKey: CouponStatusKey;
  utilizationPct: number;
  estDiscountBurnUsd: number;
  marginRiskFlag: "ok" | "tight" | "high_dilution";
}

export interface CommercialPolicyGuardrailIssue {
  id: string;
  severity: "warning" | "info";
  title: string;
  detail: string;
}

export interface PromoMarginSimInput {
  baseTicketUsd: number;
  discountType: "percentage" | "fixed";
  discountValue: number;
  affiliatePct: number;
  pspPct: number;
  expectedPassRatePct: number;
  refundOnFirstPayout: boolean;
  expectedPayoutCostPerPassUsd: number;
}

export interface PromoMarginSimOutput {
  baseTicketUsd: number;
  discountUsd: number;
  netTicketUsd: number;
  acquisitionDragUsd: number;
  expectedRefundCostUsd: number;
  expectedPayoutCostUsd: number;
  netContributionUsd: number;
  netMarginPct: number;
  maxSafeDiscountPct: number;
  verdict: "healthy" | "tight" | "dilutive";
}

export interface CouponFormInput {
  code: string;
  description: string;
  discountType: "percentage" | "fixed";
  discountValue: number;
  maxUses: number;
  expiresAt: string;
  applicablePrograms: string[];
  enabled: boolean;
}

export interface CouponFilterState {
  search: string;
  status: "all" | CouponStatusKey;
}

export interface CommercialThresholdInput {
  maxFreeRetries: number;
  cooldownDays: number;
  retryMinProfitPct: number;
  retryMaxDdPct: number;
  retryMinDays: number;
  feeCreditPct: number;
  feeCreditCapUsd: number;
  feeCreditTiming: "funded" | "first-payout" | "manual";
  refundPct: number;
  refundMaxUsd: number;
  refundTiming: "first-payout" | "second-payout" | "manual";
  sizeAllowUpgrade: boolean;
  sizeAllowDowngrade: boolean;
  sizeMaxChangePct: number;
  sizeUpgradeFeePct: number;
  sizeDowngradeRefundPct: number;
  sizeRequireApproval: boolean;
}

export const COMMERCIAL_PROGRAM_SCOPES = [
  "2-Step Standard",
  "1-Step Express",
  "3-Step Bootcamp",
  "Instant Funded",
] as const;

/* ═══════════════ Helpers ═══════════════ */

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const DEFAULT_AVG_TICKET_FOR_BURN = 499;

export function enrichCoupons(
  coupons: CouponConfig[],
  nowMs = Date.now(),
): EnrichedCoupon[] {
  return coupons.map((coupon) => {
    const expired = Boolean(coupon.expiresAt && new Date(coupon.expiresAt).getTime() < nowMs);
    const depleted = coupon.maxUses > 0 && coupon.currentUses >= coupon.maxUses;
    const statusKey: CouponStatusKey = expired
      ? "expired"
      : depleted
        ? "depleted"
        : !coupon.enabled
          ? "paused"
          : "active";

    const utilizationPct =
      coupon.maxUses > 0 ? round1(Math.min(100, (coupon.currentUses / coupon.maxUses) * 100)) : 0;

    const unitDiscountUsd =
      coupon.discountType === "percentage"
        ? (DEFAULT_AVG_TICKET_FOR_BURN * coupon.discountValue) / 100
        : coupon.discountValue;
    const estDiscountBurnUsd = round2(unitDiscountUsd * coupon.currentUses);

    const marginRiskFlag: EnrichedCoupon["marginRiskFlag"] =
      (coupon.discountType === "percentage" && coupon.discountValue >= 35) ||
      (coupon.discountType === "fixed" && coupon.discountValue >= 200)
        ? "high_dilution"
        : (coupon.discountType === "percentage" && coupon.discountValue >= 25) ||
            (coupon.discountType === "fixed" && coupon.discountValue >= 125)
          ? "tight"
          : "ok";

    return {
      coupon,
      statusKey,
      utilizationPct,
      estDiscountBurnUsd,
      marginRiskFlag,
    };
  });
}

export function filterCoupons(
  rows: EnrichedCoupon[],
  filter: CouponFilterState,
): EnrichedCoupon[] {
  const q = filter.search.trim().toLowerCase();
  return rows.filter(({ coupon, statusKey }) => {
    if (filter.status !== "all" && statusKey !== filter.status) return false;
    if (q) {
      const hay = `${coupon.code} ${coupon.description} ${coupon.applicablePrograms.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function auditCommercialPolicyHealth(
  state: ChallengeCommercialState,
  enrichedCoupons: EnrichedCoupon[],
): CommercialPolicyGuardrailIssue[] {
  const issues: CommercialPolicyGuardrailIssue[] = [];

  if (
    state.feeCreditPolicy.enabled &&
    state.refundPolicy.enabled &&
    state.feeCreditPolicy.creditPct + state.refundPolicy.refundPct > 100
  ) {
    issues.push({
      id: "double-dip-refund",
      severity: "warning",
      title: `Double-dip risk: Fee Credit (${state.feeCreditPolicy.creditPct}%) + Refund (${state.refundPolicy.refundPct}%) > 100%`,
      detail: "A single trader could recover more than their original evaluation fee when both policies are active.",
    });
  }

  const highDilution = enrichedCoupons.filter(
    (c) => c.statusKey === "active" && c.marginRiskFlag === "high_dilution",
  );
  if (highDilution.length > 0) {
    issues.push({
      id: "high-dilution-coupons",
      severity: "warning",
      title: `${highDilution.length} active high-dilution coupon(s) live`,
      detail: `Codes (${highDilution.map((c) => c.coupon.code).join(", ")}) discount ≥35% or ≥$200 off ticket price.`,
    });
  }

  if (
    state.sizeChangePolicy.enabled &&
    !state.sizeChangePolicy.requireApproval &&
    state.sizeChangePolicy.maxChangePct >= 50
  ) {
    issues.push({
      id: "size-change-auto",
      severity: "info",
      title: `Auto-approval active for size changes up to ${state.sizeChangePolicy.maxChangePct}%`,
      detail: "Consider enabling manual operator approval for large capital-tier upgrades.",
    });
  }

  return issues;
}

export function simulatePromoMarginImpact(input: PromoMarginSimInput): PromoMarginSimOutput {
  const baseTicketUsd = Math.max(1, input.baseTicketUsd || 500);
  const rawDiscount =
    input.discountType === "percentage"
      ? (baseTicketUsd * Math.max(0, input.discountValue)) / 100
      : Math.max(0, input.discountValue);
  const discountUsd = round2(Math.min(baseTicketUsd, rawDiscount));
  const netTicketUsd = round2(Math.max(0, baseTicketUsd - discountUsd));

  const dragRate = (Math.max(0, input.affiliatePct) + Math.max(0, input.pspPct)) / 100;
  const acquisitionDragUsd = round2(netTicketUsd * dragRate);

  const passProb = Math.min(1, Math.max(0, input.expectedPassRatePct / 100));
  const expectedPayoutCostUsd = round2(passProb * Math.max(0, input.expectedPayoutCostPerPassUsd));
  const expectedRefundCostUsd = input.refundOnFirstPayout ? round2(passProb * netTicketUsd) : 0;

  const netContributionUsd = round2(
    netTicketUsd - acquisitionDragUsd - expectedPayoutCostUsd - expectedRefundCostUsd,
  );
  const netMarginPct =
    baseTicketUsd > 0 ? round1((netContributionUsd / baseTicketUsd) * 100) : 0;

  // Solve max safe discount % keeping net contribution >= 20% of base ticket
  const targetContribution = baseTicketUsd * 0.2;
  const netKeepRate = Math.max(0.05, 1 - dragRate - (input.refundOnFirstPayout ? passProb : 0));
  const minNetTicket = (targetContribution + expectedPayoutCostUsd) / netKeepRate;
  const maxSafeDiscountPct = round1(
    Math.max(0, Math.min(100, ((baseTicketUsd - minNetTicket) / baseTicketUsd) * 100)),
  );

  const verdict: PromoMarginSimOutput["verdict"] =
    netContributionUsd < 0 ? "dilutive" : netMarginPct < 20 ? "tight" : "healthy";

  return {
    baseTicketUsd,
    discountUsd,
    netTicketUsd,
    acquisitionDragUsd,
    expectedRefundCostUsd,
    expectedPayoutCostUsd,
    netContributionUsd,
    netMarginPct,
    maxSafeDiscountPct,
    verdict,
  };
}

export function validateCouponInput(
  input: CouponFormInput,
  existingCoupons: CouponConfig[],
  editingId: string | null,
): string[] {
  const errors: string[] = [];
  const code = input.code.trim().toUpperCase();
  if (!code) errors.push("Coupon code is required.");
  if (
    existingCoupons.some(
      (c) => c.id !== editingId && c.code.trim().toUpperCase() === code,
    )
  ) {
    errors.push(`Coupon code "${code}" already exists.`);
  }
  if (!Number.isFinite(input.discountValue) || input.discountValue <= 0) {
    errors.push("Discount value must be greater than zero.");
  }
  if (input.discountType === "percentage" && input.discountValue > 100) {
    errors.push("Percentage discount cannot exceed 100%.");
  }
  if (input.maxUses < 1) errors.push("Max uses must be at least 1.");
  return errors;
}

export function validateCommercialThresholds(input: CommercialThresholdInput): string[] {
  const errors: string[] = [];
  if (input.maxFreeRetries < 0 || input.maxFreeRetries > 10) errors.push("Max free retries must be 0–10.");
  if (input.cooldownDays < 0 || input.cooldownDays > 90) errors.push("Cooldown days must be 0–90.");
  if (input.feeCreditPct < 0 || input.feeCreditPct > 100) errors.push("Fee credit % must be 0–100%.");
  if (input.refundPct < 0 || input.refundPct > 100) errors.push("Refund % must be 0–100%.");
  if (input.sizeMaxChangePct < 0 || input.sizeMaxChangePct > 500) errors.push("Max size change % must be 0–500%.");
  return errors;
}

export function generatePromoCode(prefix = "ALPHA"): string {
  const clean = prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "PROMO";
  const suffix = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
  return `${clean}-${suffix}`;
}

export function buildCouponsCsvRows(
  rows: EnrichedCoupon[],
): Record<string, string | number>[] {
  return rows.map(({ coupon, statusKey, utilizationPct, estDiscountBurnUsd, marginRiskFlag }) => ({
    Code: coupon.code,
    Description: coupon.description,
    Status: statusKey,
    DiscountType: coupon.discountType,
    DiscountValue: coupon.discountValue,
    Used: coupon.currentUses,
    MaxUses: coupon.maxUses,
    UtilizationPct: utilizationPct,
    EstBurnUSD: estDiscountBurnUsd,
    MarginRisk: marginRiskFlag,
    Programs: coupon.applicablePrograms.length > 0 ? coupon.applicablePrograms.join(" | ") : "All",
    ExpiresAt: coupon.expiresAt ?? "Never",
  }));
}

export function buildAppliedPoliciesCsvRows(
  rows: AppliedPolicy[],
): Record<string, string | number>[] {
  return rows.map((p) => ({
    Subject: p.subject,
    ChallengeID: p.challengeId,
    Coupon: p.couponApplied ?? "",
    FreeRetriesUsed: p.freeRetriesUsed,
    FreeRetriesRemaining: p.freeRetriesRemaining,
    FeeCreditUSD: p.feeCreditAmount,
    RefundUSD: p.refundAmount,
  }));
}
