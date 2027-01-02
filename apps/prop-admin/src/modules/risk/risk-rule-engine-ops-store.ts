"use client";

/**
 * Risk Rule Engine Ops Store — persists Risk Case links for escalated alerts
 * and Consistency-Rule Override Queue dispositions under
 * `pfaas:demo:risk-rule-engine-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import type { ConsistencyDispositionRecord } from "./risk-rule-engine-logic";

const dispositionSchema = z.object({
  status: z.enum(["flagged", "extended", "overridden", "trimmed"]),
  note: z.string(),
  actor: z.string(),
  updatedAt: z.string(),
});

const storeSchema = z.object({
  escalatedCasesByAlertId: z.record(z.string(), z.string()),
  consistencyDispositionsById: z.record(z.string(), dispositionSchema),
});

export interface RiskRuleEngineOpsState {
  escalatedCasesByAlertId: Record<string, string>;
  consistencyDispositionsById: Record<string, ConsistencyDispositionRecord>;
}

const SLOT = "risk-rule-engine-ops";

const DEFAULT_STATE: RiskRuleEngineOpsState = {
  escalatedCasesByAlertId: {},
  consistencyDispositionsById: {},
};

let state: RiskRuleEngineOpsState = loadDemoState(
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

function getSnapshot(): RiskRuleEngineOpsState {
  return state;
}

export function useRiskRuleEngineOpsState(): RiskRuleEngineOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function attachAlertRiskCase(
  alertId: string,
  caseId: string,
  actor: string,
): void {
  state = {
    ...state,
    escalatedCasesByAlertId: {
      ...state.escalatedCasesByAlertId,
      [alertId]: caseId,
    },
  };
  recordAudit({
    action: "risk_engine.alert.escalated",
    entity: "risk_alert",
    entityId: alertId,
    summary: `Escalated rule-engine alert ${alertId} to Risk Case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function saveConsistencyDisposition(
  itemId: string,
  record: ConsistencyDispositionRecord,
): void {
  state = {
    ...state,
    consistencyDispositionsById: {
      ...state.consistencyDispositionsById,
      [itemId]: record,
    },
  };
  recordAudit({
    action: `risk_engine.consistency.${record.status}`,
    entity: "consistency_override",
    entityId: itemId,
    summary: `Resolved consistency queue item ${itemId} as ${record.status} — ${record.note}`,
    severity: record.status === "overridden" ? "warning" : "info",
    module: "risk",
    actor: record.actor,
  });
  emit();
}
