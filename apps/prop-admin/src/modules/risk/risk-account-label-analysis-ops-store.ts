"use client";

/**
 * Risk Account Label Analysis Ops Store — persists behavioral tag overrides
 * and risk-target guardrails under `pfaas:demo:risk-account-label-analysis-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  BEHAVIORAL_TAG_META,
  DEFAULT_LABEL_ANALYSIS_POLICY,
  type BehavioralTagKey,
  type BehavioralTagOverride,
  type LabelAnalysisPolicy,
} from "./risk-account-label-analysis-logic";

const policySchema = z.object({
  baseFeeRatePct: z.number(),
  maxPayoutRatioCapPct: z.number(),
  maxBreachRateWarnPct: z.number(),
  minPassRateTargetPct: z.number(),
});

const overrideSchema = z.object({
  tag: z.enum([
    "vip-scaling",
    "ea-algo",
    "news-scalper",
    "martingale-grid",
    "cluster-copy",
    "organic-swing",
  ]),
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  behavioralOverridesByAccountId: z.record(z.string(), overrideSchema),
});

export interface RiskAccountLabelAnalysisOpsState {
  policy: LabelAnalysisPolicy;
  behavioralOverridesByAccountId: Record<string, BehavioralTagOverride>;
}

const SLOT = "risk-account-label-analysis-ops";

const DEFAULT_STATE: RiskAccountLabelAnalysisOpsState = {
  policy: DEFAULT_LABEL_ANALYSIS_POLICY,
  behavioralOverridesByAccountId: {},
};

let state: RiskAccountLabelAnalysisOpsState = loadDemoState(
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

function getSnapshot(): RiskAccountLabelAnalysisOpsState {
  return state;
}

export function useRiskAccountLabelAnalysisOpsState(): RiskAccountLabelAnalysisOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateLabelAnalysisPolicy(
  patch: Partial<LabelAnalysisPolicy>,
  actor: string,
): LabelAnalysisPolicy {
  const nextPolicy: LabelAnalysisPolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "risk_label_analysis.policy.updated",
    entity: "label_analysis_policy",
    entityId: "default",
    summary: `Updated label analysis guardrails (fee=${nextPolicy.baseFeeRatePct}%, maxPR=${nextPolicy.maxPayoutRatioCapPct}%, breachWarn=${nextPolicy.maxBreachRateWarnPct}%, passTarget=${nextPolicy.minPassRateTargetPct}%).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetLabelAnalysisPolicy(actor: string): LabelAnalysisPolicy {
  state = {
    ...state,
    policy: { ...DEFAULT_LABEL_ANALYSIS_POLICY },
  };
  recordAudit({
    action: "risk_label_analysis.policy.reset",
    entity: "label_analysis_policy",
    entityId: "default",
    summary: "Reset behavioral label analysis guardrails to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function setBehavioralTagOverride(
  accountId: string,
  login: string,
  tag: BehavioralTagKey,
  reason: string,
  actor: string,
): BehavioralTagOverride {
  const rec: BehavioralTagOverride = {
    tag,
    reason: reason.trim(),
    actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    behavioralOverridesByAccountId: {
      ...state.behavioralOverridesByAccountId,
      [accountId]: rec,
    },
  };
  recordAudit({
    action: "risk_label_analysis.account.retagged",
    entity: "account",
    entityId: accountId,
    summary: `Re-tagged ${login} (${accountId}) -> ${BEHAVIORAL_TAG_META[tag].label}: ${rec.reason}`,
    severity:
      tag === "cluster-copy" || tag === "martingale-grid" ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
  return rec;
}

export function clearBehavioralTagOverride(
  accountId: string,
  login: string,
  actor: string,
): void {
  if (!(accountId in state.behavioralOverridesByAccountId)) return;
  const next = { ...state.behavioralOverridesByAccountId };
  delete next[accountId];
  state = {
    ...state,
    behavioralOverridesByAccountId: next,
  };
  recordAudit({
    action: "risk_label_analysis.account.override_cleared",
    entity: "account",
    entityId: accountId,
    summary: `Cleared custom behavioral tag override for ${login} (${accountId}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}
