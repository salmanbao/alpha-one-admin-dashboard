"use client";

/**
 * Risk Statistics Ops Store — persists actuarial benchmark targets under
 * `pfaas:demo:risk-statistics-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_RISK_STATS_BENCHMARKS,
  type RiskStatsBenchmarkConfig,
} from "./risk-statistics-logic";

const benchmarkSchema = z.object({
  challengeFeeRatePct: z.number(),
  targetMinMarginPct: z.number(),
  maxHealthyPayoutRatioPct: z.number(),
  geoBreachAnomalyMultiplier: z.number(),
});

const storeSchema = z.object({
  benchmarks: benchmarkSchema,
  updatedBy: z.string(),
  updatedAtIso: z.string().nullable(),
});

export interface RiskStatisticsOpsState {
  benchmarks: RiskStatsBenchmarkConfig;
  updatedBy: string;
  updatedAtIso: string | null;
}

const SLOT = "risk-statistics-ops";

const DEFAULT_STATE: RiskStatisticsOpsState = {
  benchmarks: DEFAULT_RISK_STATS_BENCHMARKS,
  updatedBy: "system",
  updatedAtIso: null,
};

let state: RiskStatisticsOpsState = loadDemoState(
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

function getSnapshot(): RiskStatisticsOpsState {
  return state;
}

export function useRiskStatisticsOpsState(): RiskStatisticsOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateRiskStatsBenchmarks(
  patch: Partial<RiskStatsBenchmarkConfig>,
  actor: string,
): RiskStatsBenchmarkConfig {
  const nextBenchmarks: RiskStatsBenchmarkConfig = {
    ...state.benchmarks,
    ...patch,
  };
  state = {
    ...state,
    benchmarks: nextBenchmarks,
    updatedBy: actor,
    updatedAtIso: new Date().toISOString(),
  };
  recordAudit({
    action: "risk_statistics.benchmarks.updated",
    entity: "risk_statistics_benchmarks",
    entityId: "default",
    summary: `Updated actuarial benchmarks (feeRate=${nextBenchmarks.challengeFeeRatePct}%, minMargin=${nextBenchmarks.targetMinMarginPct}%, maxPayoutRatio=${nextBenchmarks.maxHealthyPayoutRatioPct}%, geoMult=${nextBenchmarks.geoBreachAnomalyMultiplier}x).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextBenchmarks;
}

export function resetRiskStatsBenchmarks(actor: string): RiskStatsBenchmarkConfig {
  state = {
    ...state,
    benchmarks: { ...DEFAULT_RISK_STATS_BENCHMARKS },
    updatedBy: actor,
    updatedAtIso: new Date().toISOString(),
  };
  recordAudit({
    action: "risk_statistics.benchmarks.reset",
    entity: "risk_statistics_benchmarks",
    entityId: "default",
    summary: "Reset actuarial risk statistics benchmarks to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.benchmarks;
}
