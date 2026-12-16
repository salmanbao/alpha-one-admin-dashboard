"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { emitLifecycle } from "@pfaas/lifecycle";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import type { Challenge } from "@/lib/platform/mock-data";

import {
  applyChallengeOverride,
  computeExtendedOverride,
  computeForceFailOverride,
  type ChallengeNote,
  type ChallengeOverride,
  type ChallengeOverrideMap,
} from "./challenge-override-helpers";

export {
  applyChallengeOverride,
  computeExtendedOverride,
  computeForceFailOverride,
  type ChallengeNote,
  type ChallengeOverride,
  type ChallengeOverrideMap,
};

const challengeOverrideSchema: z.ZodType<ChallengeOverrideMap> = z.record(
  z.string(),
  z.object({
    addedDays: z.number().optional(),
    forcedStatus: z.literal("failed").optional(),
    failReason: z.string().optional(),
    overrideId: z.string().optional(),
    failedAt: z.string().optional(),
    notes: z
      .array(
        z.object({
          id: z.string(),
          body: z.string(),
          pinned: z.boolean(),
          createdAt: z.string(),
          author: z.string(),
        }),
      )
      .optional(),
  }),
);

const SLOT = "challenge-overrides";
let state: ChallengeOverrideMap = loadDemoState(SLOT, challengeOverrideSchema, {});
const listeners = new Set<() => void>();
let version = 0;

function emit(): void {
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function getChallengeOverride(challengeId: string): ChallengeOverride | undefined {
  return state[challengeId];
}

export function effectiveChallenge(challenge: Challenge): Challenge & { operatorNotes?: ChallengeNote[] } {
  return applyChallengeOverride(challenge, state[challenge.id]);
}

export function extendChallengeDays(challenge: Challenge, days = 7, actor = "prop-admin"): void {
  state[challenge.id] = computeExtendedOverride(state[challenge.id], days);
  recordAudit({
    action: "Extended challenge deadline",
    entity: "challenge",
    entityId: challenge.id,
    summary: `${challenge.traderName} (${challenge.name}) extended by +${days} days`,
    severity: "info",
    actor,
  });
  emitLifecycle({
    entity: { kind: "challenge", id: challenge.id },
    name: "account.extended",
    actor: "prop-admin",
    key: `${challenge.id}:extended:${state[challenge.id].addedDays}`,
    payload: { traderName: challenge.traderName, days, operator: actor },
  });
  emit();
}

export function bulkExtendChallenges(challenges: Challenge[], days = 7, actor = "prop-admin"): number {
  if (challenges.length === 0) return 0;
  for (const ch of challenges) {
    state[ch.id] = computeExtendedOverride(state[ch.id], days);
  }
  recordAudit({
    action: "Bulk extended active challenges",
    entity: "challenge",
    entityId: `batch-${challenges.length}`,
    summary: `Extended ${challenges.length} active challenge(s) by +${days} days`,
    severity: "info",
    actor,
  });
  emit();
  return challenges.length;
}

export function forceFailChallenge(
  challenge: Challenge,
  reason: string,
  overrideId: string,
  actor = "prop-admin",
): void {
  const nowIso = new Date().toISOString();
  state[challenge.id] = computeForceFailOverride(state[challenge.id], reason, overrideId, nowIso);
  recordAudit({
    action: "Force-failed challenge (EVL-20 override)",
    entity: "challenge",
    entityId: challenge.id,
    summary: `${challenge.traderName} — ${reason.trim()} (${overrideId})`,
    severity: "warning",
    actor,
  });
  emitLifecycle({
    entity: { kind: "challenge", id: challenge.id },
    name: "account.failed",
    actor: "prop-admin",
    key: `${challenge.id}:force-failed:${overrideId}`,
    payload: { traderName: challenge.traderName, reason: reason.trim(), overrideId, operator: actor },
  });
  emit();
}

export function addChallengeNote(
  challenge: Challenge,
  body: string,
  pinned: boolean,
  author = "Operator",
): void {
  const trimmed = body.trim();
  if (!trimmed) return;
  const existing = state[challenge.id] ?? {};
  const note: ChallengeNote = {
    id: `note-${Date.now().toString(36)}`,
    body: trimmed,
    pinned,
    createdAt: new Date().toISOString(),
    author,
  };
  const nextNotes = pinned ? [note, ...(existing.notes ?? [])] : [...(existing.notes ?? []), note];
  state[challenge.id] = {
    ...existing,
    notes: nextNotes,
  };
  recordAudit({
    action: "Added challenge note",
    entity: "challenge",
    entityId: challenge.id,
    summary: `${challenge.traderName} — note recorded${pinned ? " (pinned)" : ""}`,
    severity: "info",
    actor: author,
  });
  emit();
}

export function useChallengeOverrideVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}
