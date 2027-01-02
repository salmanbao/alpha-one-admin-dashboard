"use client";

/**
 * Sim-to-Live Desk Ops Store — persists graduation trigger policy, A-Book
 * routing mode (shadow / hybrid / full / demoted), interview & agreement
 * sign-off flags under `pfaas:demo:sim-to-live-desk-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_GRADUATION_TRIGGER_POLICY,
  hedgeMultiplierForMode,
  type GraduationOpsExtension,
  type GraduationTriggerPolicy,
} from "./sim-to-live-logic";

const policySchema = z.object({
  minPayouts: z.number(),
  minNetProfitPct: z.number(),
  maxOpenBreachesAllowed: z.number(),
  requireInterviewComplete: z.boolean(),
  defaultMaxLiveAllocationUsd: z.number(),
});

const extSchema = z.object({
  routingMode: z.enum([
    "shadow_copy",
    "hybrid_50",
    "full_abook_100",
    "demoted_sim",
  ]),
  hedgeMultiplier: z.number(),
  interviewCompleted: z.boolean(),
  agreementSigned: z.boolean(),
  deferredReason: z.string().optional(),
  demotedReason: z.string().optional(),
  updatedAt: z.string().optional(),
  actor: z.string().optional(),
});

const storeSchema = z.object({
  policy: policySchema,
  extensionsById: z.record(z.string(), extSchema),
});

export interface SimToLiveOpsState {
  policy: GraduationTriggerPolicy;
  extensionsById: Record<string, GraduationOpsExtension>;
}

const SLOT = "sim-to-live-desk-ops";

const DEFAULT_STATE: SimToLiveOpsState = {
  policy: DEFAULT_GRADUATION_TRIGGER_POLICY,
  extensionsById: {},
};

let state: SimToLiveOpsState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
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

function getSnapshot(): SimToLiveOpsState {
  return state;
}

export function useSimToLiveOpsState(): SimToLiveOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateGraduationTriggerPolicy(
  patch: Partial<GraduationTriggerPolicy>,
  actor: string,
): GraduationTriggerPolicy {
  const next: GraduationTriggerPolicy = { ...state.policy, ...patch };
  state = { ...state, policy: next };
  recordAudit({
    action: "sim_to_live.policy.updated",
    entity: "graduation_policy",
    entityId: "default",
    summary: `Updated graduation triggers (payouts>=${next.minPayouts}, profit>=${next.minNetProfitPct}%, maxBreaches=${next.maxOpenBreachesAllowed}, reqInterview=${next.requireInterviewComplete ? "ON" : "OFF"}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return next;
}

export function resetGraduationTriggerPolicy(
  actor: string,
): GraduationTriggerPolicy {
  state = { ...state, policy: DEFAULT_GRADUATION_TRIGGER_POLICY };
  recordAudit({
    action: "sim_to_live.policy.reset",
    entity: "graduation_policy",
    entityId: "default",
    summary: "Reset Sim-to-Live graduation trigger policy to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return DEFAULT_GRADUATION_TRIGGER_POLICY;
}

export function upsertGraduationExtension(
  gradId: string,
  traderName: string,
  patch: Partial<GraduationOpsExtension>,
  actor: string,
): void {
  const prev: GraduationOpsExtension = state.extensionsById[gradId] ?? {
    routingMode: "hybrid_50",
    hedgeMultiplier: 0.5,
    interviewCompleted: false,
    agreementSigned: false,
  };
  const nextMode = patch.routingMode ?? prev.routingMode;
  const next: GraduationOpsExtension = {
    ...prev,
    ...patch,
    routingMode: nextMode,
    hedgeMultiplier:
      patch.hedgeMultiplier ??
      (patch.routingMode ? hedgeMultiplierForMode(nextMode) : prev.hedgeMultiplier),
    updatedAt: new Date().toISOString(),
    actor,
  };
  state = {
    ...state,
    extensionsById: {
      ...state.extensionsById,
      [gradId]: next,
    },
  };
  recordAudit({
    action: "sim_to_live.extension.updated",
    entity: "graduation",
    entityId: gradId,
    summary: `Updated A-Book config for ${traderName} (mode=${next.routingMode}, interview=${next.interviewCompleted ? "DONE" : "PEND"}, agreement=${next.agreementSigned ? "SIGNED" : "PEND"}).`,
    severity: next.routingMode === "demoted_sim" ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
}
