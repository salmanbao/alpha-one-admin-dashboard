import type { Challenge } from "../../lib/platform/mock-data";

export interface ChallengeNote {
  id: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  author: string;
}

export interface ChallengeOverride {
  addedDays?: number;
  forcedStatus?: "failed";
  failReason?: string;
  overrideId?: string;
  failedAt?: string;
  notes?: ChallengeNote[];
}

export type ChallengeOverrideMap = Record<string, ChallengeOverride>;

/** Pure merge helper (unit-tested in challenge-override-store.test.ts). */
export function applyChallengeOverride(
  challenge: Challenge,
  override?: ChallengeOverride,
): Challenge & { operatorNotes?: ChallengeNote[]; overrideId?: string } {
  if (!override) return challenge;
  return {
    ...challenge,
    daysLeft: Math.max(0, challenge.daysLeft + (override.addedDays ?? 0)),
    status: override.forcedStatus ?? challenge.status,
    operatorNotes: override.notes,
    overrideId: override.overrideId,
  };
}

/** Pure mutation helper for extending challenge duration. */
export function computeExtendedOverride(
  existing: ChallengeOverride | undefined,
  days: number,
): ChallengeOverride {
  const safeDays = Math.max(1, Math.round(days));
  return {
    ...existing,
    addedDays: (existing?.addedDays ?? 0) + safeDays,
  };
}

/** Pure mutation helper for EVL-20 force-fail override. */
export function computeForceFailOverride(
  existing: ChallengeOverride | undefined,
  reason: string,
  overrideId: string,
  timestampIso: string,
): ChallengeOverride {
  return {
    ...existing,
    forcedStatus: "failed",
    failReason: reason.trim(),
    overrideId,
    failedAt: timestampIso,
  };
}
