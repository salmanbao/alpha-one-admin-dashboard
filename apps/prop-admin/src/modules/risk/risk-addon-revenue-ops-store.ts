"use client";

/**
 * Risk Add-on Revenue Ops Store — persists adverse-selection attribution policy
 * and audited add-on governance actions under `pfaas:demo:risk-addon-revenue-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  ADDON_GOVERNANCE_META,
  DEFAULT_ADDON_RISK_POLICY,
  type AddonGovernanceRecord,
  type AddonGovernanceTag,
  type AddonRiskPolicy,
} from "./risk-addon-revenue-logic";

const policySchema = z.object({
  payoutAttributionWeightPct: z.number(),
  refundDragCapPct: z.number(),
  minNetMarginFloorPct: z.number(),
  maxHolderBreachRateWarnPct: z.number(),
});

const governanceSchema = z.object({
  tag: z.enum([
    "reprice_up",
    "disable_addon",
    "restrict_to_a_book",
    "require_pre_payout_audit",
    "desk_verified",
  ]),
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  actionsByAddonId: z.record(z.string(), governanceSchema),
});

export interface RiskAddonRevenueOpsState {
  policy: AddonRiskPolicy;
  actionsByAddonId: Record<string, AddonGovernanceRecord>;
}

const SLOT = "risk-addon-revenue-ops";

const DEFAULT_STATE: RiskAddonRevenueOpsState = {
  policy: DEFAULT_ADDON_RISK_POLICY,
  actionsByAddonId: {},
};

let state: RiskAddonRevenueOpsState = loadDemoState(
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

function getSnapshot(): RiskAddonRevenueOpsState {
  return state;
}

export function useRiskAddonRevenueOpsState(): RiskAddonRevenueOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateAddonRiskPolicy(
  patch: Partial<AddonRiskPolicy>,
  actor: string,
): AddonRiskPolicy {
  const nextPolicy: AddonRiskPolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "risk_addon_revenue.policy.updated",
    entity: "addon_risk_policy",
    entityId: "default",
    summary: `Updated add-on risk model (attrWeight=${nextPolicy.payoutAttributionWeightPct}%, minMargin=${nextPolicy.minNetMarginFloorPct}%, breachWarn=${nextPolicy.maxHolderBreachRateWarnPct}%, refundCap=${nextPolicy.refundDragCapPct}%).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetAddonRiskPolicy(actor: string): AddonRiskPolicy {
  state = {
    ...state,
    policy: { ...DEFAULT_ADDON_RISK_POLICY },
  };
  recordAudit({
    action: "risk_addon_revenue.policy.reset",
    entity: "addon_risk_policy",
    entityId: "default",
    summary: "Reset add-on adverse-selection risk model to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function setAddonGovernanceAction(
  addOnId: string,
  addOnName: string,
  tag: AddonGovernanceTag,
  reason: string,
  actor: string,
): AddonGovernanceRecord {
  const rec: AddonGovernanceRecord = {
    tag,
    reason: reason.trim(),
    actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    actionsByAddonId: {
      ...state.actionsByAddonId,
      [addOnId]: rec,
    },
  };
  recordAudit({
    action: "risk_addon_revenue.addon.control_applied",
    entity: "add-on-entitlement",
    entityId: addOnId,
    summary: `Applied ${ADDON_GOVERNANCE_META[tag].label} to "${addOnName}": ${rec.reason}`,
    severity: tag === "disable_addon" ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
  return rec;
}

export function clearAddonGovernanceAction(
  addOnId: string,
  addOnName: string,
  actor: string,
): void {
  if (!(addOnId in state.actionsByAddonId)) return;
  const next = { ...state.actionsByAddonId };
  delete next[addOnId];
  state = {
    ...state,
    actionsByAddonId: next,
  };
  recordAudit({
    action: "risk_addon_revenue.addon.control_cleared",
    entity: "add-on-entitlement",
    entityId: addOnId,
    summary: `Cleared governance control for add-on "${addOnName}".`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}
