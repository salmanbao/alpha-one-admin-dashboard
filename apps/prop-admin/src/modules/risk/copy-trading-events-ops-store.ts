"use client";

/**
 * Copy Trading Events Ops Store — persists detection policy, manually created
 * copy-pair records, and adjudication dispositions (including bulk expire/dismiss)
 * under `pfaas:demo:copy-trading-events-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_COPY_DETECTION_POLICY,
  type CopyDetectionPolicy,
  type CopyEventDisposition,
  type CopyEventStatus,
  type ManualCopyEventInput,
} from "./copy-trading-events-logic";

const policySchema = z.object({
  maxOpenDeltaSec: z.number(),
  eaCopierMsThreshold: z.number(),
  minConfidenceCritical: z.number(),
  allowSameTraderCopy: z.boolean(),
});

const manualEventSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  position1Id: z.string(),
  position2Id: z.string(),
  openTimeDeltaMs: z.number(),
  closeTimeDeltaSec: z.number(),
  sharedIpDetected: z.boolean(),
  reasons: z.string(),
  expired: z.boolean(),
  createdAt: z.string(),
});

const dispositionSchema = z.object({
  status: z.enum([
    "pending",
    "confirmed_fraud",
    "whitelisted",
    "dismissed",
    "expired",
  ]),
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
  escalatedCaseId: z.string().optional(),
});

const storeSchema = z.object({
  policy: policySchema,
  manualEvents: z.array(manualEventSchema),
  dispositionsByEventId: z.record(z.string(), dispositionSchema),
});

export interface CopyTradingEventsOpsState {
  policy: CopyDetectionPolicy;
  manualEvents: ManualCopyEventInput[];
  dispositionsByEventId: Record<string, CopyEventDisposition>;
}

const SLOT = "copy-trading-events-ops";

const DEFAULT_STATE: CopyTradingEventsOpsState = {
  policy: DEFAULT_COPY_DETECTION_POLICY,
  manualEvents: [],
  dispositionsByEventId: {},
};

let state: CopyTradingEventsOpsState = loadDemoState(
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

function getSnapshot(): CopyTradingEventsOpsState {
  return state;
}

export function useCopyTradingEventsOpsState(): CopyTradingEventsOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateCopyDetectionPolicy(
  patch: Partial<CopyDetectionPolicy>,
  actor: string,
): CopyDetectionPolicy {
  const nextPolicy: CopyDetectionPolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "copy_events.policy.updated",
    entity: "copy_detection_policy",
    entityId: "default",
    summary: `Updated copy detection policy (maxOpen=${nextPolicy.maxOpenDeltaSec}s, eaMs=${nextPolicy.eaCopierMsThreshold}ms, critConf=${nextPolicy.minConfidenceCritical}, allowSelf=${nextPolicy.allowSameTraderCopy ? "ON" : "OFF"}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetCopyDetectionPolicy(actor: string): CopyDetectionPolicy {
  state = {
    ...state,
    policy: { ...DEFAULT_COPY_DETECTION_POLICY },
  };
  recordAudit({
    action: "copy_events.policy.reset",
    entity: "copy_detection_policy",
    entityId: "default",
    summary: "Reset copy trading detection thresholds to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function addManualCopyEvent(
  input: ManualCopyEventInput,
  actor: string,
): void {
  state = {
    ...state,
    manualEvents: [input, ...state.manualEvents],
  };
  recordAudit({
    action: "copy_events.event.created",
    entity: "copy-trading-event",
    entityId: input.id,
    summary: `Created manual copy pair ${input.id} (${input.position1Id} ↔ ${input.position2Id}, ${input.openTimeDeltaMs}ms Δ): ${input.reasons}`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function setCopyEventDisposition(
  eventId: string,
  summaryLabel: string,
  disposition: CopyEventDisposition,
  actor: string,
): void {
  const existing = state.dispositionsByEventId[eventId];
  state = {
    ...state,
    dispositionsByEventId: {
      ...state.dispositionsByEventId,
      [eventId]: {
        ...disposition,
        escalatedCaseId:
          disposition.escalatedCaseId ?? existing?.escalatedCaseId,
      },
    },
  };
  recordAudit({
    action: `copy_events.event.${disposition.status}`,
    entity: "copy-trading-event",
    entityId: eventId,
    summary: `Marked ${summaryLabel} as ${disposition.status.replace("_", " ")}: ${disposition.reason}`,
    severity: disposition.status === "confirmed_fraud" ? "critical" : "info",
    module: "risk",
    actor,
  });
  emit();
}

export function bulkSetCopyEventStatus(
  eventIds: string[],
  status: CopyEventStatus,
  reason: string,
  actor: string,
): void {
  const next = { ...state.dispositionsByEventId };
  const atIso = new Date().toISOString();
  for (const id of eventIds) {
    next[id] = {
      status,
      reason,
      actor,
      atIso,
      escalatedCaseId: next[id]?.escalatedCaseId,
    };
  }
  state = {
    ...state,
    dispositionsByEventId: next,
  };
  recordAudit({
    action: `copy_events.bulk.${status}`,
    entity: "copy-trading-event",
    entityId: `${eventIds.length}-events`,
    summary: `Bulk set ${eventIds.length} copy trading event(s) to ${status}: ${reason}`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function toggleCopyEventExpired(
  eventId: string,
  nextExpired: boolean,
  actor: string,
): void {
  const existing = state.dispositionsByEventId[eventId];
  state = {
    ...state,
    dispositionsByEventId: {
      ...state.dispositionsByEventId,
      [eventId]: {
        status: nextExpired ? "expired" : "pending",
        reason: nextExpired ? "Expired via quick toggle" : "Re-activated via quick toggle",
        actor,
        atIso: new Date().toISOString(),
        escalatedCaseId: existing?.escalatedCaseId,
      },
    },
  };
  recordAudit({
    action: nextExpired
      ? "copy_events.event.expired"
      : "copy_events.event.reactivated",
    entity: "copy-trading-event",
    entityId: eventId,
    summary: `${nextExpired ? "Expired" : "Re-activated"} copy trading event ${eventId}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function reopenCopyEvent(eventId: string, actor: string): void {
  const existing = state.dispositionsByEventId[eventId];
  const next = { ...state.dispositionsByEventId };
  if (existing?.escalatedCaseId) {
    next[eventId] = {
      status: "pending",
      reason: `Reopened by ${actor}`,
      actor,
      atIso: new Date().toISOString(),
      escalatedCaseId: existing.escalatedCaseId,
    };
  } else {
    delete next[eventId];
  }
  state = {
    ...state,
    dispositionsByEventId: next,
  };
  recordAudit({
    action: "copy_events.event.reopened",
    entity: "copy-trading-event",
    entityId: eventId,
    summary: `Reopened copy trading event ${eventId} to pending queue.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function attachCopyEventRiskCase(
  eventId: string,
  caseId: string,
  actor: string,
): void {
  const existing = state.dispositionsByEventId[eventId];
  state = {
    ...state,
    dispositionsByEventId: {
      ...state.dispositionsByEventId,
      [eventId]: {
        status: existing?.status ?? "pending",
        reason: existing?.reason ?? `Escalated to ${caseId}`,
        actor: existing?.actor ?? actor,
        atIso: existing?.atIso ?? new Date().toISOString(),
        escalatedCaseId: caseId,
      },
    },
  };
  recordAudit({
    action: "copy_events.event.escalated",
    entity: "risk_case",
    entityId: caseId,
    summary: `Escalated copy trading event ${eventId} to risk case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}
