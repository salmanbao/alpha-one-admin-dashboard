"use client";

/**
 * Pre-Payout Audit Ops Store — persists configurable audit policy thresholds,
 * Four-Eyes supervisor sign-offs, and per-case decision history under
 * `pfaas:demo:pre-payout-audit-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_AUDIT_POLICY,
  type AuditPolicyConfig,
} from "./pre-payout-audit-logic";

const policySchema = z.object({
  consistencyCapPct: z.number(),
  newsWindowSec: z.number(),
  minHoldSeconds: z.number(),
  maxMarginPct: z.number(),
  martingaleRatio: z.number(),
  minTradingDays: z.number(),
  fourEyesThresholdUsd: z.number(),
  slaTargetHours: z.number(),
  safetyBufferPct: z.number(),
});

const signoffSchema = z.object({
  signedBy: z.string(),
  signedAtIso: z.string(),
  note: z.string(),
});

const historyItemSchema = z.object({
  id: z.string(),
  outcome: z.string(),
  actor: z.string(),
  atIso: z.string(),
  note: z.string(),
  deductedCount: z.number(),
  adjustedPayoutUsd: z.number(),
});

const storeSchema = z.object({
  policy: policySchema,
  supervisorSignoffsByCaseId: z.record(z.string(), signoffSchema),
  decisionHistoryByCaseId: z.record(z.string(), z.array(historyItemSchema)),
});

export interface SupervisorSignoff {
  signedBy: string;
  signedAtIso: string;
  note: string;
}

export interface AuditDecisionHistoryEntry {
  id: string;
  outcome: string;
  actor: string;
  atIso: string;
  note: string;
  deductedCount: number;
  adjustedPayoutUsd: number;
}

export interface PrePayoutAuditOpsState {
  policy: AuditPolicyConfig;
  supervisorSignoffsByCaseId: Record<string, SupervisorSignoff>;
  decisionHistoryByCaseId: Record<string, AuditDecisionHistoryEntry[]>;
}

const SLOT = "pre-payout-audit-ops";

const DEFAULT_STATE: PrePayoutAuditOpsState = {
  policy: DEFAULT_AUDIT_POLICY,
  supervisorSignoffsByCaseId: {},
  decisionHistoryByCaseId: {},
};

let state: PrePayoutAuditOpsState = loadDemoState(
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

function getSnapshot(): PrePayoutAuditOpsState {
  return state;
}

export function usePrePayoutAuditOpsState(): PrePayoutAuditOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateAuditPolicy(
  patch: Partial<AuditPolicyConfig>,
  actor: string,
): AuditPolicyConfig {
  const nextPolicy: AuditPolicyConfig = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "pre_payout_audit.policy.updated",
    entity: "pre_payout_audit_policy",
    entityId: "default",
    summary: `Updated audit policy (consistency=${nextPolicy.consistencyCapPct}%, news=${nextPolicy.newsWindowSec}s, minHold=${nextPolicy.minHoldSeconds}s, margin=${nextPolicy.maxMarginPct}%, fourEyes=$${nextPolicy.fourEyesThresholdUsd}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetAuditPolicy(actor: string): AuditPolicyConfig {
  state = {
    ...state,
    policy: { ...DEFAULT_AUDIT_POLICY },
  };
  recordAudit({
    action: "pre_payout_audit.policy.reset",
    entity: "pre_payout_audit_policy",
    entityId: "default",
    summary: "Reset pre-payout audit policy thresholds to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function recordSupervisorSignoff(
  caseId: string,
  note: string,
  actor: string,
): SupervisorSignoff {
  const signoff: SupervisorSignoff = {
    signedBy: actor,
    signedAtIso: new Date().toISOString(),
    note: note.trim() || "Four-Eyes supervisor countersignature verified.",
  };
  state = {
    ...state,
    supervisorSignoffsByCaseId: {
      ...state.supervisorSignoffsByCaseId,
      [caseId]: signoff,
    },
  };
  recordAudit({
    action: "pre_payout_audit.four_eyes.signed",
    entity: "payout",
    entityId: caseId,
    summary: `Four-Eyes supervisor sign-off recorded by ${actor}: ${signoff.note}`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return signoff;
}

export function clearSupervisorSignoff(caseId: string): void {
  if (!(caseId in state.supervisorSignoffsByCaseId)) return;
  const next = { ...state.supervisorSignoffsByCaseId };
  delete next[caseId];
  state = {
    ...state,
    supervisorSignoffsByCaseId: next,
  };
  emit();
}

export function appendAuditDecisionHistory(
  caseId: string,
  entry: {
    outcome: string;
    actor: string;
    note: string;
    deductedCount: number;
    adjustedPayoutUsd: number;
  },
): AuditDecisionHistoryEntry {
  const item: AuditDecisionHistoryEntry = {
    id: `ppa-hist-${Date.now()}`,
    outcome: entry.outcome,
    actor: entry.actor,
    atIso: new Date().toISOString(),
    note: entry.note,
    deductedCount: entry.deductedCount,
    adjustedPayoutUsd: entry.adjustedPayoutUsd,
  };
  const prev = state.decisionHistoryByCaseId[caseId] ?? [];
  state = {
    ...state,
    decisionHistoryByCaseId: {
      ...state.decisionHistoryByCaseId,
      [caseId]: [item, ...prev].slice(0, 20),
    },
  };
  emit();
  return item;
}
