"use client";

/**
 * Phase Management Operational Store — persists multi-program phase ladders
 * and safe trader migration logs under `pfaas:demo:phase-management-ops`
 * (registered in DEMO_STORES).
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  SEED_PHASES,
  type BulkPhasePatch,
  type PhaseFormInput,
  type PhaseMigrationLogEntry,
  type PhaseRecord,
} from "@/modules/challenges/phase-management-logic";

const phaseSchema: z.ZodType<PhaseRecord> = z.object({
  id: z.string(),
  programId: z.string(),
  programName: z.string(),
  order: z.number(),
  name: z.string(),
  stageType: z.enum(["evaluation", "verification", "funded"]),
  profitTargetPct: z.number(),
  dailyDrawdownPct: z.number(),
  maxDrawdownPct: z.number(),
  drawdownModel: z.enum(["static", "eod_trailing", "intraday_trailing"]),
  minTradingDays: z.number(),
  maxCalendarDays: z.number(),
  leverage: z.string(),
  profitSplitPct: z.number(),
  brokerGroup: z.string(),
  platform: z.string(),
  transitionMode: z.enum(["auto_on_target", "manual_review", "kyc_gated"]),
  requireFlatPositions: z.boolean(),
  kycRequiredOnEntry: z.boolean(),
  consistencyCapPct: z.number(),
  activeTradersBase: z.number(),
  stagePassRatePct: z.number(),
  avgDaysToPass: z.number(),
  updatedAt: z.string(),
  updatedBy: z.string(),
});

const migrationSchema: z.ZodType<PhaseMigrationLogEntry> = z.object({
  id: z.string(),
  deletedPhaseId: z.string(),
  deletedPhaseName: z.string(),
  programName: z.string(),
  targetPhaseId: z.string(),
  targetPhaseName: z.string(),
  migratedTraders: z.number(),
  reason: z.string(),
  actor: z.string(),
  at: z.string(),
});

const storeSchema = z.object({
  phases: z.array(phaseSchema),
  migrationLog: z.array(migrationSchema),
});

export interface PhaseManagementStoreState {
  phases: PhaseRecord[];
  migrationLog: PhaseMigrationLogEntry[];
}

const SLOT = "phase-management-ops";
const DEFAULT_STATE: PhaseManagementStoreState = {
  phases: SEED_PHASES,
  migrationLog: [],
};

let state: PhaseManagementStoreState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

function reindexProgram(phases: PhaseRecord[], programId: string): PhaseRecord[] {
  const ordered = phases
    .filter((p) => p.programId === programId)
    .sort((a, b) => a.order - b.order);
  const orderMap = new Map<string, number>();
  ordered.forEach((p, idx) => orderMap.set(p.id, idx + 1));
  return phases.map((p) => (orderMap.has(p.id) ? { ...p, order: orderMap.get(p.id)! } : p));
}

export function createPhase(input: PhaseFormInput, actor: string): PhaseRecord {
  const sameProg = state.phases.filter((p) => p.programId === input.programId);
  const nextOrder = sameProg.length + 1;
  const nowIso = new Date().toISOString();
  const created: PhaseRecord = {
    id: `ph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    programId: input.programId,
    programName: input.programName,
    order: nextOrder,
    name: input.name.trim(),
    stageType: input.stageType,
    profitTargetPct: input.stageType === "funded" ? 0 : input.profitTargetPct,
    dailyDrawdownPct: input.dailyDrawdownPct,
    maxDrawdownPct: input.maxDrawdownPct,
    drawdownModel: input.drawdownModel,
    minTradingDays: input.minTradingDays,
    maxCalendarDays: input.maxCalendarDays,
    leverage: input.leverage,
    profitSplitPct: input.profitSplitPct,
    brokerGroup: input.brokerGroup.trim(),
    platform: input.platform,
    transitionMode: input.transitionMode,
    requireFlatPositions: input.requireFlatPositions,
    kycRequiredOnEntry: input.kycRequiredOnEntry,
    consistencyCapPct: input.consistencyCapPct,
    activeTradersBase: 0,
    stagePassRatePct: input.stageType === "funded" ? 100 : input.stageType === "verification" ? 42 : 18,
    avgDaysToPass: input.stageType === "funded" ? 0 : 14,
    updatedAt: nowIso,
    updatedBy: actor || "Admin",
  };
  state = { ...state, phases: [...state.phases, created] };
  recordAudit({
    action: "phase.created",
    entity: "challenge-phase",
    entityId: created.id,
    summary: `Created ${created.programName} · ${created.name} (${created.profitTargetPct}% / ${created.dailyDrawdownPct}% / ${created.maxDrawdownPct}%)`,
    severity: "info",
    module: "challenges",
  });
  emit();
  return created;
}

export function updatePhase(
  id: string,
  input: Partial<PhaseFormInput>,
  actor: string,
): void {
  const nowIso = new Date().toISOString();
  state = {
    ...state,
    phases: state.phases.map((p) => {
      if (p.id !== id) return p;
      const nextStage = input.stageType ?? p.stageType;
      return {
        ...p,
        ...input,
        name: input.name !== undefined ? input.name.trim() : p.name,
        brokerGroup: input.brokerGroup !== undefined ? input.brokerGroup.trim() : p.brokerGroup,
        profitTargetPct: nextStage === "funded" ? 0 : (input.profitTargetPct ?? p.profitTargetPct),
        updatedAt: nowIso,
        updatedBy: actor || "Admin",
      };
    }),
  };
  recordAudit({
    action: "phase.updated",
    entity: "challenge-phase",
    entityId: id,
    summary: `Updated phase ${input.name ?? id}`,
    severity: "info",
    module: "challenges",
  });
  emit();
}

export function clonePhase(source: PhaseRecord, actor: string): PhaseRecord {
  const sameProg = state.phases.filter((p) => p.programId === source.programId);
  const nowIso = new Date().toISOString();
  const copy: PhaseRecord = {
    ...source,
    id: `ph-copy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    order: sameProg.length + 1,
    name: `${source.name} (Copy)`,
    activeTradersBase: 0,
    updatedAt: nowIso,
    updatedBy: actor || "Admin",
  };
  state = { ...state, phases: [...state.phases, copy] };
  recordAudit({
    action: "phase.cloned",
    entity: "challenge-phase",
    entityId: copy.id,
    summary: `Cloned ${copy.name} from ${source.name}`,
    severity: "info",
    module: "challenges",
  });
  emit();
  return copy;
}

export function reorderPhaseInProgram(
  phaseId: string,
  direction: "up" | "down",
  actor: string,
): void {
  const target = state.phases.find((p) => p.id === phaseId);
  if (!target) return;
  const sameProg = state.phases
    .filter((p) => p.programId === target.programId)
    .sort((a, b) => a.order - b.order);
  const idx = sameProg.findIndex((p) => p.id === phaseId);
  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= sameProg.length) return;

  const other = sameProg[swapIdx];
  const nowIso = new Date().toISOString();
  state = {
    ...state,
    phases: state.phases.map((p) => {
      if (p.id === target.id) return { ...p, order: other.order, updatedAt: nowIso, updatedBy: actor };
      if (p.id === other.id) return { ...p, order: target.order, updatedAt: nowIso, updatedBy: actor };
      return p;
    }),
  };
  emit();
}

export function bulkUpdatePhases(
  phaseIds: string[],
  patch: BulkPhasePatch,
  reason: string,
  actor: string,
): void {
  const idSet = new Set(phaseIds);
  const nowIso = new Date().toISOString();
  state = {
    ...state,
    phases: state.phases.map((p) => {
      if (!idSet.has(p.id)) return p;
      return {
        ...p,
        dailyDrawdownPct: patch.dailyDrawdownPct ?? p.dailyDrawdownPct,
        maxDrawdownPct: patch.maxDrawdownPct ?? p.maxDrawdownPct,
        minTradingDays: patch.minTradingDays ?? p.minTradingDays,
        leverage: patch.leverage ?? p.leverage,
        requireFlatPositions: patch.requireFlatPositions ?? p.requireFlatPositions,
        updatedAt: nowIso,
        updatedBy: actor || "Admin",
      };
    }),
  };
  recordAudit({
    action: "phase.bulk_updated",
    entity: "challenge-phase",
    entityId: phaseIds.join(","),
    summary: `Bulk updated ${phaseIds.length} phase(s): ${reason}`,
    severity: "warning",
    module: "challenges",
  });
  emit();
}

export function deleteAndMigratePhase(
  phaseId: string,
  targetPhaseId: string,
  reason: string,
  actor: string,
): PhaseMigrationLogEntry | null {
  const toDelete = state.phases.find((p) => p.id === phaseId);
  if (!toDelete) return null;
  const target = state.phases.find((p) => p.id === targetPhaseId);
  const nowIso = new Date().toISOString();
  const migratedCount = toDelete.activeTradersBase;

  const updatedPhases = reindexProgram(
    state.phases
      .filter((p) => p.id !== phaseId)
      .map((p) =>
        p.id === targetPhaseId
          ? {
              ...p,
              activeTradersBase: p.activeTradersBase + migratedCount,
              updatedAt: nowIso,
              updatedBy: actor || "Admin",
            }
          : p,
      ),
    toDelete.programId,
  );

  const entry: PhaseMigrationLogEntry = {
    id: `pmig-${Date.now().toString(36)}`,
    deletedPhaseId: toDelete.id,
    deletedPhaseName: toDelete.name,
    programName: toDelete.programName,
    targetPhaseId: target?.id ?? "",
    targetPhaseName: target?.name ?? "Unassigned",
    migratedTraders: migratedCount,
    reason: reason.trim(),
    actor: actor || "Admin",
    at: nowIso,
  };

  state = {
    phases: updatedPhases,
    migrationLog: [entry, ...state.migrationLog].slice(0, 60),
  };

  recordAudit({
    action: "phase.deleted_and_migrated",
    entity: "challenge-phase",
    entityId: toDelete.id,
    summary: `Deleted ${toDelete.programName} · ${toDelete.name}; migrated ${migratedCount} trader(s) to ${entry.targetPhaseName} (${entry.reason})`,
    severity: "warning",
    module: "challenges",
  });
  emit();
  return entry;
}

export function resetPhasesToSeed(actor: string): void {
  state = { phases: SEED_PHASES, migrationLog: [] };
  recordAudit({
    action: "phase.reset_seed",
    entity: "challenge-phase",
    entityId: "all",
    summary: "Reset phase management ladders to baseline seed",
    severity: "warning",
    module: "challenges",
  });
  emit();
}

export function usePhaseManagementState(): PhaseManagementStoreState {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state),
    () => JSON.stringify(DEFAULT_STATE),
  );
  return JSON.parse(raw) as PhaseManagementStoreState;
}
