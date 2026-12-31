"use client";

/**
 * Program Models Ledger Store — persists archetype, vendor pass-through,
 * subscription/reset, rail, and archive metadata keyed by program model ID
 * under `pfaas:demo:program-models-ledger` (registered in DEMO_STORES).
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import type { ProgramModelExtendedMeta } from "@/modules/challenges/program-models-logic";

const metaSchema: z.ZodType<ProgramModelExtendedMeta> = z.object({
  archetype: z.enum(["forex_cfd", "futures", "equities_options", "crypto"]),
  billingCadence: z.enum(["one_time", "monthly_subscription", "pay_after_pass", "free_trial"]),
  monthlySubscriptionFeeUsd: z.number(),
  avgRetentionMonths: z.number(),
  resetFeeUsd: z.number(),
  resetAttachRatePct: z.number(),
  marketDataVendorFeeMonthlyUsd: z.number(),
  htbLocateFeePerShareUsd: z.number(),
  platformSeatCostUsd: z.number(),
  stablecoinRailsEnabled: z.boolean(),
  affiliateDragPct: z.number(),
  pspFeePct: z.number(),
  trialToPaidConversionPct: z.number(),
  downstreamPaidTicketUsd: z.number(),
  maxContractsOrLots: z.string(),
  consistencyCapPct: z.number(),
  archived: z.boolean(),
  notes: z.string(),
});

const storeSchema = z.object({
  metaById: z.record(z.string(), metaSchema),
});

interface LedgerStoreState {
  metaById: Record<string, ProgramModelExtendedMeta>;
}

const SLOT = "program-models-ledger";
const DEFAULT_STATE: LedgerStoreState = { metaById: {} };

let state: LedgerStoreState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function upsertProgramModelMeta(
  id: string,
  meta: ProgramModelExtendedMeta,
  modelName: string,
  actor: string,
): void {
  state = {
    metaById: {
      ...state.metaById,
      [id]: { ...meta },
    },
  };
  recordAudit({
    action: "program_model.ledger.updated",
    entity: "program-model",
    entityId: id,
    summary: `Updated fee ledger for ${modelName} (${meta.archetype}, ${meta.billingCadence}) by ${actor}`,
    severity: "info",
    module: "challenges",
  });
  emit();
}

export function setProgramModelArchived(
  id: string,
  archived: boolean,
  fallbackMeta: ProgramModelExtendedMeta,
  modelName: string,
  actor: string,
): void {
  const current = state.metaById[id] ?? fallbackMeta;
  state = {
    metaById: {
      ...state.metaById,
      [id]: { ...current, archived },
    },
  };
  recordAudit({
    action: archived ? "program_model.archived" : "program_model.restored",
    entity: "program-model",
    entityId: id,
    summary: `${archived ? "Archived" : "Restored"} program model ${modelName} by ${actor}`,
    severity: archived ? "warning" : "info",
    module: "challenges",
  });
  emit();
}

export function useProgramModelsLedgerMeta(): Record<string, ProgramModelExtendedMeta> {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state.metaById),
    () => "{}",
  );
  return JSON.parse(raw) as Record<string, ProgramModelExtendedMeta>;
}
