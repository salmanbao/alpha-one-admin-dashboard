"use client";

/**
 * News Embargo Ops Store — persists global bridge news-policy rules and
 * operator governance activity log under `pfaas:demo:news-embargo-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_NEWS_DESK_POLICY,
  type NewsDeskPolicyConfig,
} from "./news-embargo-logic";

const policySchema = z.object({
  preNewsLeverageLeadMin: z.number(),
  postNewsLeverageRestoreMin: z.number(),
  exemptEvaluationPhases: z.boolean(),
  exemptNewsAddonHolders: z.boolean(),
  allowExistingPositionsOlderThanMin: z.number(),
  blockPendingOrdersInWindow: z.boolean(),
  autoNotifyTradersLeadMin: z.number(),
});

const activityItemSchema = z.object({
  id: z.string(),
  action: z.string(),
  detail: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  activityLog: z.array(activityItemSchema),
});

export interface NewsActivityLogEntry {
  id: string;
  action: string;
  detail: string;
  actor: string;
  atIso: string;
}

export interface NewsEmbargoOpsState {
  policy: NewsDeskPolicyConfig;
  activityLog: NewsActivityLogEntry[];
}

const SLOT = "news-embargo-ops";

const DEFAULT_STATE: NewsEmbargoOpsState = {
  policy: DEFAULT_NEWS_DESK_POLICY,
  activityLog: [],
};

let state: NewsEmbargoOpsState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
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

function getSnapshot(): NewsEmbargoOpsState {
  return state;
}

export function useNewsEmbargoOpsState(): NewsEmbargoOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateNewsDeskPolicy(
  patch: Partial<NewsDeskPolicyConfig>,
  actor: string,
): NewsDeskPolicyConfig {
  const nextPolicy: NewsDeskPolicyConfig = {
    ...state.policy,
    ...patch,
  };
  const detail = `lead=${nextPolicy.preNewsLeverageLeadMin}m, restore=${nextPolicy.postNewsLeverageRestoreMin}m, evalExempt=${nextPolicy.exemptEvaluationPhases ? "ON" : "OFF"}, addonExempt=${nextPolicy.exemptNewsAddonHolders ? "ON" : "OFF"}`;
  state = {
    ...state,
    policy: nextPolicy,
    activityLog: [
      {
        id: `news-act-${Date.now()}`,
        action: "policy_updated",
        detail,
        actor,
        atIso: new Date().toISOString(),
      },
      ...state.activityLog,
    ].slice(0, 30),
  };
  recordAudit({
    action: "news_embargo.policy.updated",
    entity: "news_embargo_policy",
    entityId: "default",
    summary: `Updated global news bridge policy: ${detail}`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetNewsDeskPolicy(actor: string): NewsDeskPolicyConfig {
  state = {
    ...state,
    policy: { ...DEFAULT_NEWS_DESK_POLICY },
  };
  recordAudit({
    action: "news_embargo.policy.reset",
    entity: "news_embargo_policy",
    entityId: "default",
    summary: "Reset news bridge policy rules to institutional defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function appendNewsActivityLog(
  action: string,
  detail: string,
  actor: string,
): void {
  state = {
    ...state,
    activityLog: [
      {
        id: `news-act-${Date.now()}-${state.activityLog.length}`,
        action,
        detail,
        actor,
        atIso: new Date().toISOString(),
      },
      ...state.activityLog,
    ].slice(0, 30),
  };
  emit();
}
