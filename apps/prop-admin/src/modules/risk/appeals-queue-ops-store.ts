"use client";

/**
 * Appeals Queue Ops Store — persists Under-Review transitions, assignee
 * ownership, internal risk-desk notes, evidence requests, Risk Case links,
 * and SLA/forensic thresholds under `pfaas:demo:appeals-queue-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_APPEAL_SLA_POLICY,
  type AppealOpsOverride,
  type AppealSlaPolicy,
} from "./appeals-queue-logic";

const noteSchema = z.object({
  id: z.string(),
  text: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const overrideSchema = z.object({
  underReview: z.boolean().optional(),
  assignee: z.string().optional(),
  infoRequestedAt: z.string().optional(),
  infoRequestNote: z.string().optional(),
  escalatedCaseId: z.string().optional(),
  internalNotes: z.array(noteSchema).optional(),
});

const policySchema = z.object({
  targetHours: z.number(),
  highLatencyMs: z.number(),
  highSlippagePips: z.number(),
  microBreachUsd: z.number(),
});

const storeSchema = z.object({
  policy: policySchema,
  overridesByAppealId: z.record(z.string(), overrideSchema),
});

export interface AppealsQueueOpsState {
  policy: AppealSlaPolicy;
  overridesByAppealId: Record<string, AppealOpsOverride>;
}

const SLOT = "appeals-queue-ops";

const DEFAULT_STATE: AppealsQueueOpsState = {
  policy: DEFAULT_APPEAL_SLA_POLICY,
  overridesByAppealId: {},
};

let state: AppealsQueueOpsState = loadDemoState(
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

function getSnapshot(): AppealsQueueOpsState {
  return state;
}

export function useAppealsQueueOpsState(): AppealsQueueOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function markAppealUnderReview(appealId: string, actor: string): void {
  const prev = state.overridesByAppealId[appealId] ?? {};
  state = {
    ...state,
    overridesByAppealId: {
      ...state.overridesByAppealId,
      [appealId]: {
        ...prev,
        underReview: true,
        assignee: prev.assignee ?? actor,
      },
    },
  };
  recordAudit({
    action: "appeals.under_review",
    entity: "appeal",
    entityId: appealId,
    summary: `Moved appeal ${appealId} to Under Review (assigned to ${prev.assignee ?? actor}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function assignAppealOwner(
  appealId: string,
  assignee: string,
  actor: string,
): void {
  const prev = state.overridesByAppealId[appealId] ?? {};
  state = {
    ...state,
    overridesByAppealId: {
      ...state.overridesByAppealId,
      [appealId]: {
        ...prev,
        assignee,
        underReview: true,
      },
    },
  };
  recordAudit({
    action: "appeals.assigned",
    entity: "appeal",
    entityId: appealId,
    summary: `Assigned appeal ${appealId} to ${assignee}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function addAppealInternalNote(
  appealId: string,
  text: string,
  actor: string,
): void {
  const prev = state.overridesByAppealId[appealId] ?? {};
  const existing = prev.internalNotes ?? [];
  const note = {
    id: `note-${Date.now().toString(36)}`,
    text: text.trim(),
    actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    overridesByAppealId: {
      ...state.overridesByAppealId,
      [appealId]: {
        ...prev,
        internalNotes: [note, ...existing],
      },
    },
  };
  recordAudit({
    action: "appeals.internal_note.added",
    entity: "appeal",
    entityId: appealId,
    summary: `Added internal desk note on appeal ${appealId}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function requestAppealEvidence(
  appealId: string,
  prompt: string,
  actor: string,
): void {
  const prev = state.overridesByAppealId[appealId] ?? {};
  state = {
    ...state,
    overridesByAppealId: {
      ...state.overridesByAppealId,
      [appealId]: {
        ...prev,
        underReview: true,
        infoRequestedAt: new Date().toISOString(),
        infoRequestNote: prompt.trim(),
      },
    },
  };
  recordAudit({
    action: "appeals.evidence_requested",
    entity: "appeal",
    entityId: appealId,
    summary: `Requested additional evidence on ${appealId}: ${prompt.trim()}`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function attachAppealRiskCase(
  appealId: string,
  caseId: string,
  actor: string,
): void {
  const prev = state.overridesByAppealId[appealId] ?? {};
  state = {
    ...state,
    overridesByAppealId: {
      ...state.overridesByAppealId,
      [appealId]: {
        ...prev,
        escalatedCaseId: caseId,
      },
    },
  };
  recordAudit({
    action: "appeals.escalated",
    entity: "appeal",
    entityId: appealId,
    summary: `Escalated appeal ${appealId} to Risk Case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function updateAppealSlaPolicy(
  patch: Partial<AppealSlaPolicy>,
  actor: string,
): AppealSlaPolicy {
  const next: AppealSlaPolicy = { ...state.policy, ...patch };
  state = { ...state, policy: next };
  recordAudit({
    action: "appeals.policy.updated",
    entity: "appeal_sla_policy",
    entityId: "default",
    summary: `Updated appeals SLA policy (target=${next.targetHours}h, latency>=${next.highLatencyMs}ms, slippage>=${next.highSlippagePips}p, micro<=$${next.microBreachUsd}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return next;
}
