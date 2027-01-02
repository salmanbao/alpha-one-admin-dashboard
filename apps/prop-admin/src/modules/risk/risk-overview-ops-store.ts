"use client";

/**
 * Risk Overview Ops Store — persists firm Risk Appetite / KRI threshold limits
 * under `pfaas:demo:risk-overview-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_RISK_APPETITE,
  type RiskAppetiteConfig,
} from "./risk-overview-logic";

const appetiteSchema = z.object({
  maxRiskLoadIndex: z.number(),
  maxOpenCriticalBreaches: z.number(),
  maxSingleSymbolConcentrationPct: z.number(),
  maxGrossNotionalUsd: z.number(),
  maxStaleBreachDays: z.number(),
});

const storeSchema = z.object({
  appetite: appetiteSchema,
  updatedBy: z.string(),
  updatedAtIso: z.string().nullable(),
});

export interface RiskOverviewOpsState {
  appetite: RiskAppetiteConfig;
  updatedBy: string;
  updatedAtIso: string | null;
}

const SLOT = "risk-overview-ops";

const DEFAULT_STATE: RiskOverviewOpsState = {
  appetite: DEFAULT_RISK_APPETITE,
  updatedBy: "system",
  updatedAtIso: null,
};

let state: RiskOverviewOpsState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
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

function getSnapshot(): RiskOverviewOpsState {
  return state;
}

export function useRiskOverviewOpsState(): RiskOverviewOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateRiskAppetite(
  patch: Partial<RiskAppetiteConfig>,
  actor: string,
): RiskAppetiteConfig {
  const nextAppetite: RiskAppetiteConfig = {
    ...state.appetite,
    ...patch,
  };
  state = {
    ...state,
    appetite: nextAppetite,
    updatedBy: actor,
    updatedAtIso: new Date().toISOString(),
  };
  recordAudit({
    action: "risk_overview.appetite.updated",
    entity: "risk_appetite",
    entityId: "default",
    summary: `Updated KRI limits (load<=${nextAppetite.maxRiskLoadIndex}, crit<=${nextAppetite.maxOpenCriticalBreaches}, conc<=${nextAppetite.maxSingleSymbolConcentrationPct}%, gross<=$${nextAppetite.maxGrossNotionalUsd}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextAppetite;
}

export function resetRiskAppetite(actor: string): RiskAppetiteConfig {
  state = {
    ...state,
    appetite: { ...DEFAULT_RISK_APPETITE },
    updatedBy: actor,
    updatedAtIso: new Date().toISOString(),
  };
  recordAudit({
    action: "risk_overview.appetite.reset",
    entity: "risk_appetite",
    entityId: "default",
    summary: "Reset firm Risk Appetite KRI thresholds to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.appetite;
}
