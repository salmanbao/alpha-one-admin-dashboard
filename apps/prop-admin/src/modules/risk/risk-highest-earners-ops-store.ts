"use client";

/**
 * Risk Highest Earners Ops Store — persists whale concentration policy,
 * audited governance actions (A-Book STP graduation, allocation cap, audit
 * review, VIP clearance), and escalated risk-case links under
 * `pfaas:demo:risk-highest-earners-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_WHALE_POLICY,
  WHALE_ACTION_META,
  type WhaleActionRecord,
  type WhaleActionTag,
  type WhalePolicyConfig,
} from "./risk-highest-earners-logic";

const policySchema = z.object({
  baseFeeRatePct: z.number(),
  whaleExtractionMultipleCap: z.number(),
  aBookGraduationMinPayoutUsd: z.number(),
  top3ConcentrationWarnPct: z.number(),
});

const actionRecordSchema = z.object({
  tag: z.enum([
    "graduate_a_book",
    "cap_allocation",
    "audit_review",
    "vip_cleared",
  ]),
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  actionsByTraderId: z.record(z.string(), actionRecordSchema),
  escalatedCaseIdsByTraderId: z.record(z.string(), z.string()),
});

export interface RiskHighestEarnersOpsState {
  policy: WhalePolicyConfig;
  actionsByTraderId: Record<string, WhaleActionRecord>;
  escalatedCaseIdsByTraderId: Record<string, string>;
}

const SLOT = "risk-highest-earners-ops";

const DEFAULT_STATE: RiskHighestEarnersOpsState = {
  policy: DEFAULT_WHALE_POLICY,
  actionsByTraderId: {},
  escalatedCaseIdsByTraderId: {},
};

let state: RiskHighestEarnersOpsState = loadDemoState(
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

function getSnapshot(): RiskHighestEarnersOpsState {
  return state;
}

export function useRiskHighestEarnersOpsState(): RiskHighestEarnersOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateWhalePolicy(
  patch: Partial<WhalePolicyConfig>,
  actor: string,
): WhalePolicyConfig {
  const nextPolicy: WhalePolicyConfig = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "risk_highest_earners.policy.updated",
    entity: "whale_policy",
    entityId: "default",
    summary: `Updated whale thresholds (fee=${nextPolicy.baseFeeRatePct}%, cap=${nextPolicy.whaleExtractionMultipleCap}x, aBookMin=$${nextPolicy.aBookGraduationMinPayoutUsd}, top3Warn=${nextPolicy.top3ConcentrationWarnPct}%).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetWhalePolicy(actor: string): WhalePolicyConfig {
  state = {
    ...state,
    policy: { ...DEFAULT_WHALE_POLICY },
  };
  recordAudit({
    action: "risk_highest_earners.policy.reset",
    entity: "whale_policy",
    entityId: "default",
    summary: "Reset whale concentration and A-Book graduation thresholds to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function setWhaleAction(
  traderId: string,
  traderName: string,
  tag: WhaleActionTag,
  reason: string,
  actor: string,
): WhaleActionRecord {
  const rec: WhaleActionRecord = {
    tag,
    reason: reason.trim(),
    actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    actionsByTraderId: {
      ...state.actionsByTraderId,
      [traderId]: rec,
    },
  };
  recordAudit({
    action: "risk_highest_earners.whale.action_applied",
    entity: "trader",
    entityId: traderId,
    summary: `Applied ${WHALE_ACTION_META[tag].label} to ${traderName} (${traderId}): ${rec.reason}`,
    severity: tag === "audit_review" || tag === "cap_allocation" ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
  return rec;
}

export function clearWhaleAction(
  traderId: string,
  traderName: string,
  actor: string,
): void {
  if (!(traderId in state.actionsByTraderId)) return;
  const next = { ...state.actionsByTraderId };
  delete next[traderId];
  state = {
    ...state,
    actionsByTraderId: next,
  };
  recordAudit({
    action: "risk_highest_earners.whale.action_cleared",
    entity: "trader",
    entityId: traderId,
    summary: `Cleared whale governance action for ${traderName} (${traderId}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function recordWhaleEscalatedCase(
  traderId: string,
  traderName: string,
  caseId: string,
  actor: string,
): void {
  state = {
    ...state,
    escalatedCaseIdsByTraderId: {
      ...state.escalatedCaseIdsByTraderId,
      [traderId]: caseId,
    },
  };
  recordAudit({
    action: "risk_highest_earners.whale.escalated",
    entity: "risk_case",
    entityId: caseId,
    summary: `Escalated top earner ${traderName} (${traderId}) to risk case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}
