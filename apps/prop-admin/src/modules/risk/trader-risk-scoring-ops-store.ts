"use client";

/**
 * Trader Risk Scoring Ops Store — persists scoring model thresholds/weights,
 * manual trader overrides, and escalated risk case links under
 * `pfaas:demo:trader-risk-scoring-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_SCORING_MODEL,
  OVERRIDE_LABEL,
  type ManualOverrideKind,
  type ScoringModelConfig,
  type TraderManualOverride,
} from "./trader-risk-scoring-logic";

const modelSchema = z.object({
  reviewThreshold: z.number(),
  suspendThreshold: z.number(),
  deteriorationDropThreshold: z.number(),
  weightAdherence: z.number(),
  weightDrawdown: z.number(),
  weightConsistency: z.number(),
  weightPatterns: z.number(),
});

const overrideSchema = z.object({
  kind: z.enum(["watchlist", "force_a_book", "risk_cap_1pct", "cleared_exception"]),
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  model: modelSchema,
  overridesByTraderId: z.record(z.string(), overrideSchema),
  escalatedCaseIdsByTraderId: z.record(z.string(), z.string()),
  updatedBy: z.string(),
  updatedAtIso: z.string().nullable(),
});

export interface TraderRiskScoringOpsState {
  model: ScoringModelConfig;
  overridesByTraderId: Record<string, TraderManualOverride>;
  escalatedCaseIdsByTraderId: Record<string, string>;
  updatedBy: string;
  updatedAtIso: string | null;
}

const SLOT = "trader-risk-scoring-ops";

const DEFAULT_STATE: TraderRiskScoringOpsState = {
  model: DEFAULT_SCORING_MODEL,
  overridesByTraderId: {},
  escalatedCaseIdsByTraderId: {},
  updatedBy: "system",
  updatedAtIso: null,
};

let state: TraderRiskScoringOpsState = loadDemoState(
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

function getSnapshot(): TraderRiskScoringOpsState {
  return state;
}

export function useTraderRiskScoringOpsState(): TraderRiskScoringOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function saveScoringModelConfig(
  config: ScoringModelConfig,
  actor: string,
): ScoringModelConfig {
  const nextModel: ScoringModelConfig = { ...config };
  state = {
    ...state,
    model: nextModel,
    updatedBy: actor,
    updatedAtIso: new Date().toISOString(),
  };
  recordAudit({
    action: "trader_risk_scoring.model.updated",
    entity: "risk_scoring_model",
    entityId: "default",
    summary: `Updated scoring model (review<${nextModel.reviewThreshold}, suspend<${nextModel.suspendThreshold}, drop>=${nextModel.deteriorationDropThreshold}, weights=${nextModel.weightAdherence}/${nextModel.weightDrawdown}/${nextModel.weightConsistency}/${nextModel.weightPatterns}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextModel;
}

export function resetScoringModelConfig(actor: string): ScoringModelConfig {
  state = {
    ...state,
    model: { ...DEFAULT_SCORING_MODEL },
    updatedBy: actor,
    updatedAtIso: new Date().toISOString(),
  };
  recordAudit({
    action: "trader_risk_scoring.model.reset",
    entity: "risk_scoring_model",
    entityId: "default",
    summary: "Reset trader risk scoring thresholds and dimension weights to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.model;
}

export function setTraderRiskOverride(
  traderId: string,
  traderName: string,
  kind: ManualOverrideKind,
  reason: string,
  actor: string,
): TraderManualOverride {
  const override: TraderManualOverride = {
    kind,
    reason: reason.trim(),
    actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    overridesByTraderId: {
      ...state.overridesByTraderId,
      [traderId]: override,
    },
  };
  recordAudit({
    action: "trader_risk_scoring.override.set",
    entity: "trader",
    entityId: traderId,
    summary: `Applied ${OVERRIDE_LABEL[kind]} on ${traderName}: ${override.reason}`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
  return override;
}

export function clearTraderRiskOverride(
  traderId: string,
  traderName: string,
  actor: string,
): void {
  if (!(traderId in state.overridesByTraderId)) return;
  const next = { ...state.overridesByTraderId };
  delete next[traderId];
  state = {
    ...state,
    overridesByTraderId: next,
  };
  recordAudit({
    action: "trader_risk_scoring.override.cleared",
    entity: "trader",
    entityId: traderId,
    summary: `Cleared manual risk override on ${traderName}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function recordTraderEscalatedCase(
  traderId: string,
  caseId: string,
): void {
  state = {
    ...state,
    escalatedCaseIdsByTraderId: {
      ...state.escalatedCaseIdsByTraderId,
      [traderId]: caseId,
    },
  };
  emit();
}
