"use client";

/**
 * Risk Group vs Payouts Ops Store — persists cohort economics guardrails and
 * audited broker server group governance actions under
 * `pfaas:demo:risk-group-payouts-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_GROUP_ECONOMICS_POLICY,
  GROUP_GOVERNANCE_META,
  type GroupEconomicsPolicy,
  type GroupGovernanceRecord,
  type GroupGovernanceTag,
} from "./risk-group-payouts-logic";

const policySchema = z.object({
  baseFeeRatePct: z.number(),
  maxPayoutRatioCapPct: z.number(),
  minMarginFloorPct: z.number(),
  maxBreachRateWarnPct: z.number(),
});

const governanceSchema = z.object({
  tag: z.enum([
    "route_a_book",
    "tighten_spread_comm",
    "cap_max_allocation",
    "pause_new_enrollments",
    "desk_verified",
  ]),
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  actionsByGroupKey: z.record(z.string(), governanceSchema),
});

export interface RiskGroupPayoutsOpsState {
  policy: GroupEconomicsPolicy;
  actionsByGroupKey: Record<string, GroupGovernanceRecord>;
}

const SLOT = "risk-group-payouts-ops";

const DEFAULT_STATE: RiskGroupPayoutsOpsState = {
  policy: DEFAULT_GROUP_ECONOMICS_POLICY,
  actionsByGroupKey: {},
};

let state: RiskGroupPayoutsOpsState = loadDemoState(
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

function getSnapshot(): RiskGroupPayoutsOpsState {
  return state;
}

export function useRiskGroupPayoutsOpsState(): RiskGroupPayoutsOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateGroupEconomicsPolicy(
  patch: Partial<GroupEconomicsPolicy>,
  actor: string,
): GroupEconomicsPolicy {
  const nextPolicy: GroupEconomicsPolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "risk_group_payouts.policy.updated",
    entity: "group_economics_policy",
    entityId: "default",
    summary: `Updated group guardrails (fee=${nextPolicy.baseFeeRatePct}%, maxPR=${nextPolicy.maxPayoutRatioCapPct}%, minMargin=${nextPolicy.minMarginFloorPct}%, breachWarn=${nextPolicy.maxBreachRateWarnPct}%).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetGroupEconomicsPolicy(actor: string): GroupEconomicsPolicy {
  state = {
    ...state,
    policy: { ...DEFAULT_GROUP_ECONOMICS_POLICY },
  };
  recordAudit({
    action: "risk_group_payouts.policy.reset",
    entity: "group_economics_policy",
    entityId: "default",
    summary: "Reset group vs payouts guardrail thresholds to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function setGroupGovernanceAction(
  groupKey: string,
  groupName: string,
  tag: GroupGovernanceTag,
  reason: string,
  actor: string,
): GroupGovernanceRecord {
  const rec: GroupGovernanceRecord = {
    tag,
    reason: reason.trim(),
    actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    actionsByGroupKey: {
      ...state.actionsByGroupKey,
      [groupKey]: rec,
    },
  };
  recordAudit({
    action: "risk_group_payouts.group.control_applied",
    entity: "broker_group",
    entityId: groupKey,
    summary: `Applied ${GROUP_GOVERNANCE_META[tag].label} to ${groupName} (${groupKey}): ${rec.reason}`,
    severity: tag === "pause_new_enrollments" ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
  return rec;
}

export function clearGroupGovernanceAction(
  groupKey: string,
  groupName: string,
  actor: string,
): void {
  if (!(groupKey in state.actionsByGroupKey)) return;
  const next = { ...state.actionsByGroupKey };
  delete next[groupKey];
  state = {
    ...state,
    actionsByGroupKey: next,
  };
  recordAudit({
    action: "risk_group_payouts.group.control_cleared",
    entity: "broker_group",
    entityId: groupKey,
    summary: `Cleared governance control for ${groupName} (${groupKey}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}
