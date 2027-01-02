"use client";

/**
 * Inverse Trading Events Ops Store — persists hedge detection policy,
 * manual opposite-side pairs, and adjudication dispositions under
 * `pfaas:demo:inverse-trading-events-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_INVERSE_DETECTION_POLICY,
  type InverseDetectionPolicy,
  type InverseEventDisposition,
  type InverseEventStatus,
  type ManualInverseEventInput,
} from "./inverse-trading-events-logic";

const policySchema = z.object({
  maxOpenDeltaSec: z.number(),
  minVolumeOffsetPct: z.number(),
  minCriticalScore: z.number(),
  elevateFundedPairs: z.boolean(),
});

const manualEventSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  buyPositionId: z.string(),
  sellPositionId: z.string(),
  openTimeDeltaSec: z.number(),
  closeTimeDeltaSec: z.number(),
  sharedIpDetected: z.boolean(),
  reasons: z.string(),
  expired: z.boolean(),
  createdAt: z.string(),
});

const dispositionSchema = z.object({
  status: z.enum(["pending", "confirmed_hedge", "dismissed", "expired"]),
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
  enforcement: z.enum(["none", "fail_winning", "fail_both"]).optional(),
  escalatedCaseId: z.string().optional(),
});

const storeSchema = z.object({
  policy: policySchema,
  manualEvents: z.array(manualEventSchema),
  dispositionsByEventId: z.record(z.string(), dispositionSchema),
});

export interface InverseTradingEventsOpsState {
  policy: InverseDetectionPolicy;
  manualEvents: ManualInverseEventInput[];
  dispositionsByEventId: Record<string, InverseEventDisposition>;
}

const SLOT = "inverse-trading-events-ops";

const DEFAULT_STATE: InverseTradingEventsOpsState = {
  policy: DEFAULT_INVERSE_DETECTION_POLICY,
  manualEvents: [],
  dispositionsByEventId: {},
};

let state: InverseTradingEventsOpsState = loadDemoState(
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

function getSnapshot(): InverseTradingEventsOpsState {
  return state;
}

export function useInverseTradingEventsOpsState(): InverseTradingEventsOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateInverseDetectionPolicy(
  patch: Partial<InverseDetectionPolicy>,
  actor: string,
): InverseDetectionPolicy {
  const nextPolicy: InverseDetectionPolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "inverse_events.policy.updated",
    entity: "inverse_detection_policy",
    entityId: "default",
    summary: `Updated hedge policy (maxOpen=${nextPolicy.maxOpenDeltaSec}s, minOffset=${nextPolicy.minVolumeOffsetPct}%, crit=${nextPolicy.minCriticalScore}, elevateFunded=${nextPolicy.elevateFundedPairs ? "ON" : "OFF"}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetInverseDetectionPolicy(
  actor: string,
): InverseDetectionPolicy {
  state = {
    ...state,
    policy: { ...DEFAULT_INVERSE_DETECTION_POLICY },
  };
  recordAudit({
    action: "inverse_events.policy.reset",
    entity: "inverse_detection_policy",
    entityId: "default",
    summary: "Reset inverse hedge detection policy to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function addManualInverseEvent(
  input: ManualInverseEventInput,
  actor: string,
): void {
  state = {
    ...state,
    manualEvents: [input, ...state.manualEvents],
  };
  recordAudit({
    action: "inverse_events.event.created",
    entity: "inverse-trading-event",
    entityId: input.id,
    summary: `Created manual inverse hedge ${input.id} (buy=${input.buyPositionId}, sell=${input.sellPositionId}, ${input.openTimeDeltaSec}s Δ): ${input.reasons}`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function setInverseEventDisposition(
  eventId: string,
  summaryLabel: string,
  disposition: InverseEventDisposition,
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
    action: `inverse_events.event.${disposition.status}`,
    entity: "inverse-trading-event",
    entityId: eventId,
    summary: `Marked ${summaryLabel} as ${disposition.status.replace("_", " ")}${disposition.enforcement ? ` (${disposition.enforcement})` : ""}: ${disposition.reason}`,
    severity: disposition.status === "confirmed_hedge" ? "critical" : "info",
    module: "risk",
    actor,
  });
  emit();
}

export function bulkSetInverseEventStatus(
  eventIds: string[],
  status: InverseEventStatus,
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
    action: `inverse_events.bulk.${status}`,
    entity: "inverse-trading-event",
    entityId: `${eventIds.length}-events`,
    summary: `Bulk set ${eventIds.length} inverse event(s) to ${status}: ${reason}`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function toggleInverseEventExpired(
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
        reason: nextExpired
          ? "Expired via quick toggle"
          : "Re-activated via quick toggle",
        actor,
        atIso: new Date().toISOString(),
        escalatedCaseId: existing?.escalatedCaseId,
      },
    },
  };
  recordAudit({
    action: nextExpired
      ? "inverse_events.event.expired"
      : "inverse_events.event.reactivated",
    entity: "inverse-trading-event",
    entityId: eventId,
    summary: `${nextExpired ? "Expired" : "Re-activated"} inverse trading event ${eventId}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function reopenInverseEvent(eventId: string, actor: string): void {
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
    action: "inverse_events.event.reopened",
    entity: "inverse-trading-event",
    entityId: eventId,
    summary: `Reopened inverse trading event ${eventId} to pending queue.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function attachInverseEventRiskCase(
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
    action: "inverse_events.event.escalated",
    entity: "risk_case",
    entityId: caseId,
    summary: `Escalated inverse trading event ${eventId} to risk case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}
