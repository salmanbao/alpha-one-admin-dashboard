"use client";

/**
 * Risk Label vs Payouts Ops Store — persists fee/guardrail economics policy
 * and manual account re-labeling overrides under `pfaas:demo:risk-label-payouts-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  ACCOUNT_LABEL_META,
  DEFAULT_LABEL_ECONOMICS_POLICY,
  type AccountLabelKey,
  type LabelAccountOverride,
  type LabelEconomicsPolicy,
} from "./risk-label-payouts-logic";

const policySchema = z.object({
  baseFeeRatePct: z.number(),
  affiliateCommissionPct: z.number(),
  maxPayoutRatioCapPct: z.number(),
  giveawayPayoutBudgetUsd: z.number(),
});

const overrideSchema = z.object({
  label: z.enum([
    "standard",
    "paid",
    "third-party",
    "giveaway",
    "vip-scaling",
    "watchlist-toxic",
  ]),
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  overridesByAccountId: z.record(z.string(), overrideSchema),
});

export interface RiskLabelPayoutsOpsState {
  policy: LabelEconomicsPolicy;
  overridesByAccountId: Record<string, LabelAccountOverride>;
}

const SLOT = "risk-label-payouts-ops";

const DEFAULT_STATE: RiskLabelPayoutsOpsState = {
  policy: DEFAULT_LABEL_ECONOMICS_POLICY,
  overridesByAccountId: {},
};

let state: RiskLabelPayoutsOpsState = loadDemoState(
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

function getSnapshot(): RiskLabelPayoutsOpsState {
  return state;
}

export function useRiskLabelPayoutsOpsState(): RiskLabelPayoutsOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateLabelEconomicsPolicy(
  patch: Partial<LabelEconomicsPolicy>,
  actor: string,
): LabelEconomicsPolicy {
  const nextPolicy: LabelEconomicsPolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "risk_label_payouts.policy.updated",
    entity: "label_economics_policy",
    entityId: "default",
    summary: `Updated label guardrails (fee=${nextPolicy.baseFeeRatePct}%, affDrag=${nextPolicy.affiliateCommissionPct}%, maxPR=${nextPolicy.maxPayoutRatioCapPct}%, giveawayBudget=$${nextPolicy.giveawayPayoutBudgetUsd}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetLabelEconomicsPolicy(actor: string): LabelEconomicsPolicy {
  state = {
    ...state,
    policy: { ...DEFAULT_LABEL_ECONOMICS_POLICY },
  };
  recordAudit({
    action: "risk_label_payouts.policy.reset",
    entity: "label_economics_policy",
    entityId: "default",
    summary: "Reset label economics policy and guardrails to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function setAccountLabelOverride(
  accountId: string,
  login: string,
  label: AccountLabelKey,
  reason: string,
  actor: string,
): LabelAccountOverride {
  const rec: LabelAccountOverride = {
    label,
    reason: reason.trim(),
    actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    overridesByAccountId: {
      ...state.overridesByAccountId,
      [accountId]: rec,
    },
  };
  recordAudit({
    action: "risk_label_payouts.account.relabeled",
    entity: "account",
    entityId: accountId,
    summary: `Re-labeled ${login} (${accountId}) -> ${ACCOUNT_LABEL_META[label].label}: ${rec.reason}`,
    severity: label === "watchlist-toxic" ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
  return rec;
}

export function clearAccountLabelOverride(
  accountId: string,
  login: string,
  actor: string,
): void {
  if (!(accountId in state.overridesByAccountId)) return;
  const next = { ...state.overridesByAccountId };
  delete next[accountId];
  state = {
    ...state,
    overridesByAccountId: next,
  };
  recordAudit({
    action: "risk_label_payouts.account.override_cleared",
    entity: "account",
    entityId: accountId,
    summary: `Cleared custom label override for ${login} (${accountId}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}
