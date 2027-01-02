"use client";

/**
 * Risk Coupon vs Payouts Ops Store — persists promo unit-economics guardrails
 * and audited coupon governance actions under `pfaas:demo:risk-coupon-payouts-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  COUPON_GOVERNANCE_META,
  DEFAULT_COUPON_ECONOMICS_POLICY,
  type CouponEconomicsPolicy,
  type CouponGovernanceRecord,
  type CouponGovernanceTag,
} from "./risk-coupon-payouts-logic";

const policySchema = z.object({
  baseFeeRatePct: z.number(),
  affiliateCommissionPct: z.number(),
  maxPayoutRatioCapPct: z.number(),
  minMarginFloorPct: z.number(),
});

const governanceSchema = z.object({
  tag: z.enum([
    "pause_code",
    "cap_redemptions",
    "restrict_affiliate",
    "require_pre_payout_audit",
    "desk_verified",
  ]),
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  actionsByCode: z.record(z.string(), governanceSchema),
});

export interface RiskCouponPayoutsOpsState {
  policy: CouponEconomicsPolicy;
  actionsByCode: Record<string, CouponGovernanceRecord>;
}

const SLOT = "risk-coupon-payouts-ops";

const DEFAULT_STATE: RiskCouponPayoutsOpsState = {
  policy: DEFAULT_COUPON_ECONOMICS_POLICY,
  actionsByCode: {},
};

let state: RiskCouponPayoutsOpsState = loadDemoState(
  SLOT,
  storeSchema,
  DEFAULT_STATE,
);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): RiskCouponPayoutsOpsState {
  return state;
}

export function useRiskCouponPayoutsOpsState(): RiskCouponPayoutsOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateCouponEconomicsPolicy(
  patch: Partial<CouponEconomicsPolicy>,
  actor: string,
): CouponEconomicsPolicy {
  const nextPolicy: CouponEconomicsPolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "risk_coupon_payouts.policy.updated",
    entity: "coupon_economics_policy",
    entityId: "default",
    summary: `Updated coupon guardrails (fee=${nextPolicy.baseFeeRatePct}%, affDrag=${nextPolicy.affiliateCommissionPct}%, maxPR=${nextPolicy.maxPayoutRatioCapPct}%, minMargin=${nextPolicy.minMarginFloorPct}%).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetCouponEconomicsPolicy(actor: string): CouponEconomicsPolicy {
  state = {
    ...state,
    policy: { ...DEFAULT_COUPON_ECONOMICS_POLICY },
  };
  recordAudit({
    action: "risk_coupon_payouts.policy.reset",
    entity: "coupon_economics_policy",
    entityId: "default",
    summary: "Reset coupon vs payouts economics guardrails to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function setCouponGovernanceAction(
  code: string,
  tag: CouponGovernanceTag,
  reason: string,
  actor: string,
): CouponGovernanceRecord {
  const norm = code.trim().toUpperCase();
  const rec: CouponGovernanceRecord = {
    tag,
    reason: reason.trim(),
    actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    actionsByCode: {
      ...state.actionsByCode,
      [norm]: rec,
    },
  };
  recordAudit({
    action: "risk_coupon_payouts.coupon.control_applied",
    entity: "promo_coupon",
    entityId: norm,
    summary: `Applied ${COUPON_GOVERNANCE_META[tag].label} to ${norm}: ${rec.reason}`,
    severity:
      tag === "pause_code" || tag === "require_pre_payout_audit"
        ? "warning"
        : "info",
    module: "risk",
    actor,
  });
  emit();
  return rec;
}

export function clearCouponGovernanceAction(
  code: string,
  actor: string,
): void {
  const norm = code.trim().toUpperCase();
  if (!(norm in state.actionsByCode)) return;
  const next = { ...state.actionsByCode };
  delete next[norm];
  state = {
    ...state,
    actionsByCode: next,
  };
  recordAudit({
    action: "risk_coupon_payouts.coupon.control_cleared",
    entity: "promo_coupon",
    entityId: norm,
    summary: `Cleared risk governance control on promo code ${norm}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}
