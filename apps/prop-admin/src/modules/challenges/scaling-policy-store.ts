"use client";

/**
 * Scaling Policy & Decision Ops Store — persists firm-wide scaling policy
 * and approve/defer/decline decisions under `pfaas:demo:scaling-policy-ops`
 * (registered in DEMO_STORES).
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_SCALING_FIRM_POLICY,
  type ScalingDecisionRecord,
  type ScalingFirmPolicy,
} from "@/modules/challenges/scaling-plan-logic";

const policySchema: z.ZodType<ScalingFirmPolicy> = z.object({
  scaleIncrementPct: z.number(),
  maxAllocationCapUsd: z.number(),
  minPayoutsPerCycle: z.number(),
  reviewCadenceMonths: z.number(),
  splitIncrementPct: z.number(),
  maxProfitSplitPct: z.number(),
  requireFlatPositions: z.boolean(),
  requireKycAboveUsd: z.number(),
  autoApproveUnderUsd: z.number(),
});

const decisionSchema: z.ZodType<ScalingDecisionRecord> = z.object({
  id: z.string(),
  accountId: z.string(),
  login: z.string(),
  traderName: z.string(),
  decision: z.enum(["approved", "deferred", "declined"]),
  fromSize: z.number(),
  toSize: z.number(),
  fromSplit: z.number(),
  toSplit: z.number(),
  reason: z.string().optional(),
  actor: z.string(),
  at: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  decisionsByAccountId: z.record(z.string(), decisionSchema),
  decisionLog: z.array(decisionSchema),
});

export interface ScalingPolicyOpsState {
  policy: ScalingFirmPolicy;
  decisionsByAccountId: Record<string, ScalingDecisionRecord>;
  decisionLog: ScalingDecisionRecord[];
}

const SLOT = "scaling-policy-ops";
const DEFAULT_STATE: ScalingPolicyOpsState = {
  policy: DEFAULT_SCALING_FIRM_POLICY,
  decisionsByAccountId: {},
  decisionLog: [],
};

let state: ScalingPolicyOpsState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function saveScalingFirmPolicy(nextPolicy: ScalingFirmPolicy, actor: string): void {
  state = { ...state, policy: { ...nextPolicy } };
  recordAudit({
    action: "scaling.policy.updated",
    entity: "scaling-plan",
    entityId: "firm-policy",
    summary: `Updated scaling policy: +${nextPolicy.scaleIncrementPct}% every ${nextPolicy.reviewCadenceMonths}mo / ${nextPolicy.minPayoutsPerCycle} payouts (cap $${nextPolicy.maxAllocationCapUsd.toLocaleString()}, max split ${nextPolicy.maxProfitSplitPct}%) by ${actor}`,
    severity: "info",
    module: "challenges",
  });
  emit();
}

export function recordScalingDecision(
  entry: Omit<ScalingDecisionRecord, "id" | "at">,
): ScalingDecisionRecord {
  const rec: ScalingDecisionRecord = {
    ...entry,
    id: `scd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
  };
  state = {
    ...state,
    decisionsByAccountId: { ...state.decisionsByAccountId, [rec.accountId]: rec },
    decisionLog: [rec, ...state.decisionLog].slice(0, 100),
  };
  emit();
  return rec;
}

export function recordBulkScalingApprovals(
  entries: Omit<ScalingDecisionRecord, "id" | "at">[],
): void {
  if (entries.length === 0) return;
  const nowIso = new Date().toISOString();
  const nextMap = { ...state.decisionsByAccountId };
  const added: ScalingDecisionRecord[] = [];
  for (const e of entries) {
    const rec: ScalingDecisionRecord = {
      ...e,
      id: `scd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: nowIso,
    };
    nextMap[rec.accountId] = rec;
    added.push(rec);
  }
  state = {
    ...state,
    decisionsByAccountId: nextMap,
    decisionLog: [...added, ...state.decisionLog].slice(0, 100),
  };
  emit();
}

export function useScalingPolicyOpsState(): ScalingPolicyOpsState {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state),
    () => JSON.stringify(DEFAULT_STATE),
  );
  return JSON.parse(raw) as ScalingPolicyOpsState;
}
