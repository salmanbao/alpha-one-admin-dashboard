"use client";

/**
 * Breaches Ops Store — persists resolution disposition codes, audit rationales,
 * and reopen history under `pfaas:demo:breaches-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  BREACH_DISPOSITION_META,
  type BreachDispositionCode,
  type BreachDispositionRecord,
} from "./breaches-logic";

const dispositionSchema = z.object({
  code: z.enum([
    "confirmed_breach",
    "false_positive_reversed",
    "grace_waiver",
    "escalated_merged",
  ]),
  rationale: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const reopenSchema = z.object({
  reason: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  dispositionsByBreachId: z.record(z.string(), dispositionSchema),
  reopenHistoryByBreachId: z.record(z.string(), z.array(reopenSchema)),
});

export interface BreachReopenEntry {
  reason: string;
  actor: string;
  atIso: string;
}

export interface BreachesOpsState {
  dispositionsByBreachId: Record<string, BreachDispositionRecord>;
  reopenHistoryByBreachId: Record<string, BreachReopenEntry[]>;
}

const SLOT = "breaches-ops";

const DEFAULT_STATE: BreachesOpsState = {
  dispositionsByBreachId: {},
  reopenHistoryByBreachId: {},
};

let state: BreachesOpsState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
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

function getSnapshot(): BreachesOpsState {
  return state;
}

export function useBreachesOpsState(): BreachesOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function recordBreachDisposition(
  breachId: string,
  code: BreachDispositionCode,
  rationale: string,
  actor: string,
): BreachDispositionRecord {
  const rec: BreachDispositionRecord = {
    code,
    rationale: rationale.trim(),
    actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    dispositionsByBreachId: {
      ...state.dispositionsByBreachId,
      [breachId]: rec,
    },
  };
  recordAudit({
    action: `breach.disposition.${code}`,
    entity: "breach",
    entityId: breachId,
    summary: `${BREACH_DISPOSITION_META[code].shortLabel}: ${rec.rationale}`,
    severity: code === "confirmed_breach" ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
  return rec;
}

export function recordBreachDispositionsBulk(
  breachIds: string[],
  code: BreachDispositionCode,
  rationale: string,
  actor: string,
): void {
  if (breachIds.length === 0) return;
  const trimmed = rationale.trim();
  const atIso = new Date().toISOString();
  const next = { ...state.dispositionsByBreachId };
  for (const id of breachIds) {
    next[id] = { code, rationale: trimmed, actor, atIso };
  }
  state = {
    ...state,
    dispositionsByBreachId: next,
  };
  recordAudit({
    action: `breach.bulk_disposition.${code}`,
    entity: "breach",
    entityId: breachIds.join(","),
    summary: `Bulk ${BREACH_DISPOSITION_META[code].shortLabel} on ${breachIds.length} breach(es): ${trimmed}`,
    severity: code === "confirmed_breach" ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
}

export function recordBreachReopen(
  breachId: string,
  reason: string,
  actor: string,
): void {
  const trimmed = reason.trim();
  const nextDisp = { ...state.dispositionsByBreachId };
  delete nextDisp[breachId];
  const prevHistory = state.reopenHistoryByBreachId[breachId] ?? [];
  state = {
    ...state,
    dispositionsByBreachId: nextDisp,
    reopenHistoryByBreachId: {
      ...state.reopenHistoryByBreachId,
      [breachId]: [
        { reason: trimmed, actor, atIso: new Date().toISOString() },
        ...prevHistory,
      ].slice(0, 10),
    },
  };
  emit();
}
