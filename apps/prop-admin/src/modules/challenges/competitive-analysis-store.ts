"use client";

/**
 * Competitive Analysis Ops Store — persists custom peer intelligence records,
 * overrides to seeded benchmarks, archived IDs, and audit history under
 * `pfaas:demo:competitive-analysis-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  SEED_COMPETITOR_BENCHMARKS,
  type CompetitiveAuditItem,
  type CompetitorBenchmarkRecord,
} from "@/modules/challenges/competitive-analysis-logic";

const benchmarkSchema: z.ZodType<CompetitorBenchmarkRecord> = z.object({
  id: z.string(),
  firmName: z.string(),
  programName: z.string(),
  type: z.enum(["1-step", "2-step", "3-step", "instant"]),
  accountSize: z.number(),
  listPriceUsd: z.number(),
  typicalPromoPct: z.number(),
  phase1TargetPct: z.number().nullable(),
  phase2TargetPct: z.number().nullable(),
  dailyLossPct: z.number(),
  maxDrawdownPct: z.number(),
  drawdownModel: z.enum(["static", "eod_trailing", "intraday_trailing"]),
  minTradingDays: z.number(),
  maxDurationDays: z.number(),
  maxSplitPct: z.number(),
  payoutCadence: z.string(),
  feeRefund: z.boolean(),
  allowWeekend: z.boolean(),
  allowNews: z.boolean(),
  allowEa: z.boolean(),
  platforms: z.array(z.string()),
  trustScore: z.number(),
  lastVerified: z.string(),
  notes: z.string(),
  source: z.enum(["seeded", "custom"]),
});

const auditSchema: z.ZodType<CompetitiveAuditItem> = z.object({
  id: z.string(),
  action: z.string(),
  summary: z.string(),
  actor: z.string(),
  at: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
});

const storeSchema = z.object({
  customBenchmarks: z.array(benchmarkSchema),
  overridesById: z.record(z.string(), benchmarkSchema),
  archivedIds: z.array(z.string()),
  auditHistory: z.array(auditSchema),
});

export interface CompetitiveAnalysisState {
  customBenchmarks: CompetitorBenchmarkRecord[];
  overridesById: Record<string, CompetitorBenchmarkRecord>;
  archivedIds: string[];
  auditHistory: CompetitiveAuditItem[];
}

const SLOT = "competitive-analysis-ops";
const DEFAULT_STATE: CompetitiveAnalysisState = {
  customBenchmarks: [],
  overridesById: {},
  archivedIds: [],
  auditHistory: [],
};

let state: CompetitiveAnalysisState = loadDemoState(
  SLOT,
  storeSchema,
  DEFAULT_STATE,
);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

function appendAudit(
  action: string,
  entityId: string,
  summary: string,
  actor: string,
  severity: "info" | "warning" | "critical" = "info",
): CompetitiveAuditItem {
  const item: CompetitiveAuditItem = {
    id: `cmpaud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    action,
    summary,
    actor,
    at: new Date().toISOString(),
    severity,
  };
  recordAudit({
    action,
    entity: "competitive-benchmark",
    entityId,
    summary: `${summary} (by ${actor})`,
    severity,
    module: "challenges",
  });
  return item;
}

export function getEffectiveBenchmarks(s: CompetitiveAnalysisState): {
  active: CompetitorBenchmarkRecord[];
  archived: CompetitorBenchmarkRecord[];
} {
  const merged = new Map<string, CompetitorBenchmarkRecord>();
  for (const seed of SEED_COMPETITOR_BENCHMARKS) {
    merged.set(seed.id, s.overridesById[seed.id] ?? seed);
  }
  for (const custom of s.customBenchmarks) {
    merged.set(custom.id, s.overridesById[custom.id] ?? custom);
  }
  const archivedSet = new Set(s.archivedIds);
  const active: CompetitorBenchmarkRecord[] = [];
  const archived: CompetitorBenchmarkRecord[] = [];
  for (const rec of merged.values()) {
    if (archivedSet.has(rec.id)) archived.push(rec);
    else active.push(rec);
  }
  return { active, archived };
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export function upsertCompetitorBenchmark(
  record: CompetitorBenchmarkRecord,
  actor: string,
): void {
  const isSeed = SEED_COMPETITOR_BENCHMARKS.some((s) => s.id === record.id);
  const existsCustom = state.customBenchmarks.some((c) => c.id === record.id);
  const audit = appendAudit(
    isSeed || existsCustom
      ? "competitive.peer.updated"
      : "competitive.peer.created",
    record.id,
    `${isSeed || existsCustom ? "Updated" : "Added"} peer benchmark: ${record.firmName} — ${record.programName} ($${record.listPriceUsd})`,
    actor,
    "info",
  );

  if (isSeed) {
    state = {
      ...state,
      overridesById: { ...state.overridesById, [record.id]: { ...record } },
      auditHistory: [audit, ...state.auditHistory].slice(0, 100),
    };
  } else {
    const nextCustom = existsCustom
      ? state.customBenchmarks.map((c) =>
          c.id === record.id ? { ...record } : c,
        )
      : [...state.customBenchmarks, { ...record }];
    state = {
      ...state,
      customBenchmarks: nextCustom,
      overridesById: { ...state.overridesById, [record.id]: { ...record } },
      auditHistory: [audit, ...state.auditHistory].slice(0, 100),
    };
  }
  emit();
}

export function archiveCompetitorBenchmark(
  id: string,
  label: string,
  actor: string,
): void {
  if (state.archivedIds.includes(id)) return;
  const audit = appendAudit(
    "competitive.peer.archived",
    id,
    `Archived peer benchmark: ${label}`,
    actor,
    "warning",
  );
  state = {
    ...state,
    archivedIds: [...state.archivedIds, id],
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function restoreCompetitorBenchmark(
  id: string,
  label: string,
  actor: string,
): void {
  const audit = appendAudit(
    "competitive.peer.restored",
    id,
    `Restored peer benchmark: ${label}`,
    actor,
    "info",
  );
  state = {
    ...state,
    archivedIds: state.archivedIds.filter((a) => a !== id),
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function resetCompetitiveBenchmarks(actor: string): void {
  const audit = appendAudit(
    "competitive.benchmarks.reset",
    "all",
    "Reset competitive benchmarks to curated prop-firm seeds",
    actor,
    "warning",
  );
  state = {
    customBenchmarks: [],
    overridesById: {},
    archivedIds: [],
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

/* ------------------------------------------------------------------ */
/* Subscription Hook                                                   */
/* ------------------------------------------------------------------ */

export function useCompetitiveAnalysisState(): CompetitiveAnalysisState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => DEFAULT_STATE,
  );
}
