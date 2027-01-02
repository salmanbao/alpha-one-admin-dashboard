"use client";

/**
 * Battle Arena Ops Store — persists compliance adjudication notes for
 * fair-play integrity flags and emergency tournament holds under
 * `pfaas:demo:battle-arena-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";

const noteSchema = z.object({
  resolution: z.enum(["cleared", "disqualified"]),
  note: z.string(),
  actor: z.string(),
  at: z.string(),
});

const storeSchema = z.object({
  adjudicationNotesByFlagId: z.record(z.string(), noteSchema),
  heldTournamentIds: z.array(z.string()),
});

export interface BattleArenaOpsState {
  adjudicationNotesByFlagId: Record<
    string,
    {
      resolution: "cleared" | "disqualified";
      note: string;
      actor: string;
      at: string;
    }
  >;
  heldTournamentIds: string[];
}

const SLOT = "battle-arena-ops";
const DEFAULT_STATE: BattleArenaOpsState = {
  adjudicationNotesByFlagId: {},
  heldTournamentIds: [],
};

let state: BattleArenaOpsState = loadDemoState(
  SLOT,
  storeSchema,
  DEFAULT_STATE,
);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function recordFlagAdjudicationNote(
  flagId: string,
  resolution: "cleared" | "disqualified",
  note: string,
  actor: string,
): void {
  state = {
    ...state,
    adjudicationNotesByFlagId: {
      ...state.adjudicationNotesByFlagId,
      [flagId]: {
        resolution,
        note: note.trim(),
        actor,
        at: new Date().toISOString(),
      },
    },
  };
  recordAudit({
    action: `firm_battles.integrity.${resolution}`,
    entity: "battle_integrity_flag",
    entityId: flagId,
    summary: `Adjudicated flag ${flagId} as ${resolution}: ${note.trim()}`,
    severity: resolution === "disqualified" ? "warning" : "info",
    module: "battle-arena",
    actor,
  });
  emit();
}

export function toggleTournamentHold(
  tournamentId: string,
  title: string,
  actor: string,
): boolean {
  const currentlyHeld = state.heldTournamentIds.includes(tournamentId);
  const nextHeld = currentlyHeld
    ? state.heldTournamentIds.filter((id) => id !== tournamentId)
    : [...state.heldTournamentIds, tournamentId];
  state = { ...state, heldTournamentIds: nextHeld };
  recordAudit({
    action: currentlyHeld
      ? "firm_battles.tournament.resumed"
      : "firm_battles.tournament.held",
    entity: "battle_tournament",
    entityId: tournamentId,
    summary: `${currentlyHeld ? "Resumed" : "Placed emergency hold on"} tournament "${title}"`,
    severity: currentlyHeld ? "info" : "warning",
    module: "battle-arena",
    actor,
  });
  emit();
  return !currentlyHeld;
}

export function useBattleArenaOpsState(): BattleArenaOpsState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => DEFAULT_STATE,
  );
}
