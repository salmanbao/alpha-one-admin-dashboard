"use client";

/**
 * Execution Forensics Ops Store — persists forensic classification thresholds,
 * per-case resolution audit trails, and staged toxic profit deductions under
 * `pfaas:demo:execution-forensics-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_FORENSIC_POLICY,
  type ForensicPolicyConfig,
} from "./execution-forensics-logic";

const policySchema = z.object({
  maxFairLpDeviationPips: z.number(),
  spreadSpikeMultiplier: z.number(),
  latencyArbMarkoutPips: z.number(),
  minRefundExcessPips: z.number(),
  autoRefundCapUsd: z.number(),
  newsWindowMinutes: z.number(),
});

const historyItemSchema = z.object({
  id: z.string(),
  action: z.string(),
  actor: z.string(),
  atIso: z.string(),
  amountUsd: z.number().optional(),
  note: z.string(),
});

const deductionSchema = z.object({
  amountUsd: z.number(),
  reason: z.string(),
  queuedBy: z.string(),
  queuedAtIso: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  resolutionHistoryByCaseId: z.record(z.string(), z.array(historyItemSchema)),
  queuedDeductionsByCaseId: z.record(z.string(), deductionSchema),
});

export interface ForensicResolutionHistoryEntry {
  id: string;
  action: string;
  actor: string;
  atIso: string;
  amountUsd?: number;
  note: string;
}

export interface QueuedToxicDeduction {
  amountUsd: number;
  reason: string;
  queuedBy: string;
  queuedAtIso: string;
}

export interface ExecutionForensicsOpsState {
  policy: ForensicPolicyConfig;
  resolutionHistoryByCaseId: Record<string, ForensicResolutionHistoryEntry[]>;
  queuedDeductionsByCaseId: Record<string, QueuedToxicDeduction>;
}

const SLOT = "execution-forensics-ops";

const DEFAULT_STATE: ExecutionForensicsOpsState = {
  policy: DEFAULT_FORENSIC_POLICY,
  resolutionHistoryByCaseId: {},
  queuedDeductionsByCaseId: {},
};

let state: ExecutionForensicsOpsState = loadDemoState(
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

function getSnapshot(): ExecutionForensicsOpsState {
  return state;
}

export function useExecutionForensicsOpsState(): ExecutionForensicsOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateForensicPolicy(
  patch: Partial<ForensicPolicyConfig>,
  actor: string,
): ForensicPolicyConfig {
  const nextPolicy: ForensicPolicyConfig = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "execution_forensics.policy.updated",
    entity: "execution_forensics_policy",
    entityId: "default",
    summary: `Updated forensic thresholds (maxLpDev=${nextPolicy.maxFairLpDeviationPips}p, spike=${nextPolicy.spreadSpikeMultiplier}x, markout=${nextPolicy.latencyArbMarkoutPips}p, autoCap=$${nextPolicy.autoRefundCapUsd}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetForensicPolicy(actor: string): ForensicPolicyConfig {
  state = {
    ...state,
    policy: { ...DEFAULT_FORENSIC_POLICY },
  };
  recordAudit({
    action: "execution_forensics.policy.reset",
    entity: "execution_forensics_policy",
    entityId: "default",
    summary: "Reset execution forensics thresholds to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function appendForensicResolutionHistory(
  caseId: string,
  entry: {
    action: string;
    actor: string;
    amountUsd?: number;
    note: string;
  },
): ForensicResolutionHistoryEntry {
  const item: ForensicResolutionHistoryEntry = {
    id: `for-hist-${Date.now()}`,
    action: entry.action,
    actor: entry.actor,
    atIso: new Date().toISOString(),
    amountUsd: entry.amountUsd,
    note: entry.note,
  };
  const prev = state.resolutionHistoryByCaseId[caseId] ?? [];
  state = {
    ...state,
    resolutionHistoryByCaseId: {
      ...state.resolutionHistoryByCaseId,
      [caseId]: [item, ...prev].slice(0, 20),
    },
  };
  emit();
  return item;
}

export function recordQueuedToxicDeduction(
  caseId: string,
  amountUsd: number,
  reason: string,
  actor: string,
): QueuedToxicDeduction {
  const record: QueuedToxicDeduction = {
    amountUsd,
    reason,
    queuedBy: actor,
    queuedAtIso: new Date().toISOString(),
  };
  state = {
    ...state,
    queuedDeductionsByCaseId: {
      ...state.queuedDeductionsByCaseId,
      [caseId]: record,
    },
  };
  recordAudit({
    action: "execution_forensics.toxic_deduction.queued",
    entity: "risk",
    entityId: caseId,
    summary: `Queued $${amountUsd.toFixed(2)} toxic scalping deduction: ${reason}`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
  return record;
}
