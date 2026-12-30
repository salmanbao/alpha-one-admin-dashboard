"use client";

/**
 * Challenge Program Edit Store — persists live editable challenge specs
 * and versioned publish snapshots with rollback under
 * `pfaas:demo:challenge-edit-versions` (registered in DEMO_STORES).
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  SEED_EDITABLE_PROGRAMS,
  diffEditablePrograms,
  type EditableChallengeProgram,
  type ProgramVersionSnapshot,
  type RolloutPolicy,
} from "@/modules/challenges/challenge-edit-logic";

const phaseSpecSchema = z.object({
  id: z.string(),
  label: z.string(),
  targetPct: z.number(),
  dailyLossPct: z.number(),
  maxDrawdownPct: z.number(),
  minTradingDays: z.number(),
  maxCalendarDays: z.number(),
  leverage: z.string(),
});

const tierSpecSchema = z.object({
  id: z.string(),
  size: z.number(),
  feeUsd: z.number(),
  resetFeeUsd: z.number(),
  splitPct: z.number(),
});

const programSchema: z.ZodType<EditableChallengeProgram> = z.object({
  id: z.string(),
  name: z.string(),
  tagline: z.string(),
  type: z.enum(["1-step", "2-step", "3-step", "instant"]),
  status: z.enum(["published", "paused", "unlisted", "draft"]),
  drawdownModel: z.enum(["static", "eod_trailing", "intraday_trailing"]),
  drawdownBasis: z.enum(["balance", "equity"]),
  feeRefundable: z.boolean(),
  platforms: z.array(z.string()),
  maxAllocationCapUsd: z.number(),
  phases: z.array(phaseSpecSchema),
  tiers: z.array(tierSpecSchema),
  fundedRules: z.object({
    profitSplitPct: z.number(),
    payoutFrequency: z.string(),
    firstWithdrawalDelay: z.string(),
    minPayoutUsd: z.number(),
    firstPayoutCapPct: z.number(),
    allowWeekendHolding: z.boolean(),
    allowNewsTrading: z.boolean(),
    newsEmbargoMins: z.number(),
    allowEaCopy: z.boolean(),
    consistencyRule: z.boolean(),
    consistencyMaxDayPct: z.number(),
    stopLossRequired: z.boolean(),
  }),
  scalingPlan: z.object({
    enabled: z.boolean(),
    increaseSplitOnScale: z.boolean(),
    triggerPayouts: z.number(),
    scalePctPerStep: z.number(),
    maxScaleAmount: z.number(),
    maxProfitSplitPct: z.number(),
  }),
  activeRunningAccounts: z.number(),
  projected30dBuyers: z.number(),
});

const snapshotSchema: z.ZodType<ProgramVersionSnapshot> = z.object({
  versionId: z.string(),
  versionNumber: z.number(),
  programId: z.string(),
  rolloutPolicy: z.enum(["new_purchases_only", "opt_in_migration", "scheduled_cutover"]),
  scheduledAt: z.string().optional(),
  reason: z.string(),
  actor: z.string(),
  publishedAt: z.string(),
  changeCount: z.number(),
  diffSummary: z.string(),
  snapshot: programSchema,
});

const storeSchema = z.object({
  programsById: z.record(z.string(), programSchema),
  versionsByProgramId: z.record(z.string(), z.array(snapshotSchema)),
});

export interface ChallengeEditStoreState {
  programsById: Record<string, EditableChallengeProgram>;
  versionsByProgramId: Record<string, ProgramVersionSnapshot[]>;
}

const SLOT = "challenge-edit-versions";

function buildSeedState(): ChallengeEditStoreState {
  const programsById: Record<string, EditableChallengeProgram> = {};
  const versionsByProgramId: Record<string, ProgramVersionSnapshot[]> = {};
  for (const prog of SEED_EDITABLE_PROGRAMS) {
    programsById[prog.id] = JSON.parse(JSON.stringify(prog)) as EditableChallengeProgram;
    versionsByProgramId[prog.id] = [
      {
        versionId: `${prog.id}-v1`,
        versionNumber: 1,
        programId: prog.id,
        rolloutPolicy: "new_purchases_only",
        reason: "Initial live catalog release.",
        actor: "Risk Committee",
        publishedAt: "2026-12-01T10:00:00.000Z",
        changeCount: 0,
        diffSummary: "Baseline specification published",
        snapshot: JSON.parse(JSON.stringify(prog)) as EditableChallengeProgram,
      },
    ];
  }
  return { programsById, versionsByProgramId };
}

const SEED_STATE = buildSeedState();
let state: ChallengeEditStoreState = loadDemoState(SLOT, storeSchema, SEED_STATE);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function publishProgramEdit(
  programId: string,
  nextProgram: EditableChallengeProgram,
  rolloutPolicy: RolloutPolicy,
  scheduledAt: string,
  reason: string,
  actor: string,
): ProgramVersionSnapshot {
  const prev = state.programsById[programId] ?? nextProgram;
  const diffs = diffEditablePrograms(prev, nextProgram);
  const hasHighRisk = diffs.some((d) => d.riskImpact === "high");
  const prevVersions = state.versionsByProgramId[programId] ?? [];
  const nextVerNum = (prevVersions[0]?.versionNumber ?? 0) + 1;
  const diffSummary =
    diffs.length === 0
      ? "Republished unchanged specification"
      : diffs
          .slice(0, 3)
          .map((d) => `${d.label}: ${d.before} → ${d.after}`)
          .join("; ") + (diffs.length > 3 ? ` (+${diffs.length - 3} more)` : "");

  const snapshot: ProgramVersionSnapshot = {
    versionId: `${programId}-v${nextVerNum}-${Date.now().toString(36)}`,
    versionNumber: nextVerNum,
    programId,
    rolloutPolicy,
    scheduledAt: rolloutPolicy === "scheduled_cutover" ? scheduledAt : undefined,
    reason: reason.trim(),
    actor: actor || "Admin",
    publishedAt: new Date().toISOString(),
    changeCount: diffs.length,
    diffSummary,
    snapshot: JSON.parse(JSON.stringify(nextProgram)) as EditableChallengeProgram,
  };

  state = {
    programsById: {
      ...state.programsById,
      [programId]: JSON.parse(JSON.stringify(nextProgram)) as EditableChallengeProgram,
    },
    versionsByProgramId: {
      ...state.versionsByProgramId,
      [programId]: [snapshot, ...prevVersions].slice(0, 40),
    },
  };

  recordAudit({
    action: "challenge.program.publish",
    entity: "challenge-program",
    entityId: programId,
    summary: `Published ${nextProgram.name} v${nextVerNum} (${diffs.length} change(s), ${rolloutPolicy}): ${snapshot.reason}`,
    severity: hasHighRisk ? "warning" : "info",
    module: "challenges",
  });
  emit();
  return snapshot;
}

export function rollbackProgramVersion(
  programId: string,
  versionId: string,
  actor: string,
): ProgramVersionSnapshot | null {
  const prevVersions = state.versionsByProgramId[programId] ?? [];
  const target = prevVersions.find((v) => v.versionId === versionId);
  if (!target) return null;

  const restored = JSON.parse(JSON.stringify(target.snapshot)) as EditableChallengeProgram;
  const nextVerNum = (prevVersions[0]?.versionNumber ?? 0) + 1;
  const snapshot: ProgramVersionSnapshot = {
    versionId: `${programId}-v${nextVerNum}-${Date.now().toString(36)}`,
    versionNumber: nextVerNum,
    programId,
    rolloutPolicy: "new_purchases_only",
    reason: `Rolled back to v${target.versionNumber}`,
    actor: actor || "Admin",
    publishedAt: new Date().toISOString(),
    changeCount: 1,
    diffSummary: `Restored snapshot from v${target.versionNumber}`,
    snapshot: restored,
  };

  state = {
    programsById: {
      ...state.programsById,
      [programId]: restored,
    },
    versionsByProgramId: {
      ...state.versionsByProgramId,
      [programId]: [snapshot, ...prevVersions].slice(0, 40),
    },
  };

  recordAudit({
    action: "challenge.program.rollback",
    entity: "challenge-program",
    entityId: programId,
    summary: `Rolled back ${restored.name} to v${target.versionNumber} as v${nextVerNum}`,
    severity: "warning",
    module: "challenges",
  });
  emit();
  return snapshot;
}

export function useChallengeEditState(): ChallengeEditStoreState {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state),
    () => JSON.stringify(SEED_STATE),
  );
  return JSON.parse(raw) as ChallengeEditStoreState;
}
