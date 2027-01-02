"use client";

/**
 * Drawdown Model Ops Store — persists institutional drawdown extensions
 * (lock-at-breakeven, daily loss basis, auto-flatten soft buffer, phase scope)
 * under `pfaas:demo:drawdown-model-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import type { DrawdownModelExtension } from "./drawdown-model-logic";

const extSchema = z.object({
  lockAtStartingBalance: z.boolean(),
  dailyLossBasis: z.enum([
    "higher_of_balance_or_equity",
    "previous_day_balance",
    "starting_balance",
  ]),
  autoFlattenBufferPct: z.number(),
  phaseScope: z.enum(["All Phases", "Phase 1", "Phase 2", "Funded"]),
});

const storeSchema = z.object({
  extensionsById: z.record(z.string(), extSchema),
});

export interface DrawdownModelOpsState {
  extensionsById: Record<string, DrawdownModelExtension>;
}

const SLOT = "drawdown-model-ops";

const DEFAULT_STATE: DrawdownModelOpsState = {
  extensionsById: {},
};

let state: DrawdownModelOpsState = loadDemoState(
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

function getSnapshot(): DrawdownModelOpsState {
  return state;
}

export function useDrawdownModelOpsState(): DrawdownModelOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function saveDrawdownExtension(
  configId: string,
  configName: string,
  ext: DrawdownModelExtension,
  actor: string,
): void {
  state = {
    ...state,
    extensionsById: {
      ...state.extensionsById,
      [configId]: ext,
    },
  };
  recordAudit({
    action: "drawdown_model.extension.saved",
    entity: "drawdown_config",
    entityId: configId,
    summary: `Updated institutional parameters for "${configName}" (lockBE=${ext.lockAtStartingBalance ? "ON" : "OFF"}, basis=${ext.dailyLossBasis}, flatten=${ext.autoFlattenBufferPct}%, phase=${ext.phaseScope}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function removeDrawdownExtension(configId: string): void {
  if (!state.extensionsById[configId]) return;
  const next = { ...state.extensionsById };
  delete next[configId];
  state = {
    ...state,
    extensionsById: next,
  };
  emit();
}
