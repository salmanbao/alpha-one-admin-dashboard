/**
 * Challenge Rule Versioning & Grandfathering Store (Prop Firm Admin).
 *
 * Ensures publishing a rule change creates an immutable snapshot (v2.1, v2.2…)
 * while existing active accounts remain grandfathered under their original
 * rule version so rule changes never break live evaluations or funded accounts.
 */

import { useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  diffChallengeRuleSpecs,
  type ChallengeRuleSpec,
  type RuleVersionDiffItem,
} from "@pfaas/platform-core";

export interface ChallengeRuleVersion {
  id: string;
  programId: string;
  programName: string;
  version: string;
  status: "active_default" | "grandfathered" | "retired";
  createdAt: string;
  createdBy: string;
  changeNote: string;
  pinnedActiveAccounts: number;
  spec: ChallengeRuleSpec;
}

const STORAGE_KEY = "pfaas:demo:rule-versions";

const SEED_VERSIONS: ChallengeRuleVersion[] = [
  {
    id: "rv-100k-v1.0",
    programId: "eval-2step-100k",
    programName: "$100K 2-Step Pro",
    version: "v1.0",
    status: "grandfathered",
    createdAt: "2026-06-01T00:00:00Z",
    createdBy: "Risk Committee",
    changeNote: "Initial launch specification (static balance DD, 40% consistency).",
    pinnedActiveAccounts: 142,
    spec: {
      phases: 2,
      phase1TargetPct: 10,
      phase2TargetPct: 5,
      dailyLossPct: 5,
      maxDrawdownPct: 10,
      drawdownBasis: "static_balance",
      consistencyMaxDayPct: 40,
      newsTradingAllowed: false,
      weekendHoldingAllowed: true,
      eaAllowed: true,
      copyTradingAllowed: false,
      minTradingDays: 5,
      maxLotSize: 25,
      basePriceUsd: 549,
      addonsEnabled: ["90% Profit Split", "No Time Limit"],
    },
  },
  {
    id: "rv-100k-v2.0",
    programId: "eval-2step-100k",
    programName: "$100K 2-Step Pro",
    version: "v2.0",
    status: "active_default",
    createdAt: "2026-10-15T00:00:00Z",
    createdBy: "Sarah Chen (Head of Risk)",
    changeNote: "Lowered Phase 1 target to 8%, added 1-Click Reset Protection add-on, tightened consistency to 35%.",
    pinnedActiveAccounts: 418,
    spec: {
      phases: 2,
      phase1TargetPct: 8,
      phase2TargetPct: 5,
      dailyLossPct: 5,
      maxDrawdownPct: 10,
      drawdownBasis: "static_equity",
      consistencyMaxDayPct: 35,
      newsTradingAllowed: true,
      weekendHoldingAllowed: true,
      eaAllowed: true,
      copyTradingAllowed: false,
      minTradingDays: 4,
      maxLotSize: 20,
      basePriceUsd: 529,
      addonsEnabled: ["90% Profit Split", "No Time Limit", "1-Click Reset Protection"],
    },
  },
  {
    id: "rv-1step-v1.0",
    programId: "eval-1step-100k",
    programName: "$100K 1-Step Express",
    version: "v1.0",
    status: "active_default",
    createdAt: "2026-09-01T00:00:00Z",
    createdBy: "Sarah Chen (Head of Risk)",
    changeNote: "Single-phase EOD trailing drawdown program for experienced traders.",
    pinnedActiveAccounts: 209,
    spec: {
      phases: 1,
      phase1TargetPct: 10,
      phase2TargetPct: 0,
      dailyLossPct: 4,
      maxDrawdownPct: 6,
      drawdownBasis: "trailing_eod",
      consistencyMaxDayPct: 30,
      newsTradingAllowed: false,
      weekendHoldingAllowed: false,
      eaAllowed: true,
      copyTradingAllowed: false,
      minTradingDays: 3,
      maxLotSize: 15,
      basePriceUsd: 599,
      addonsEnabled: ["90% Profit Split", "1-Click Reset Protection"],
    },
  },
];

let versionsCache: ChallengeRuleVersion[] = [...SEED_VERSIONS];
let hydrated = false;
let storeVersion = 0;
const listeners = new Set<() => void>();

function notify(): void {
  storeVersion += 1;
  listeners.forEach((l) => l());
}

function hydrate(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem("pfaas:prop-admin:rule-versions:v1");
    if (raw) {
      const parsed = JSON.parse(raw) as ChallengeRuleVersion[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        versionsCache = parsed;
      }
    }
  } catch {
    /* ignore */
  }
}

function persist(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(versionsCache));
  } catch {
    /* ignore */
  }
}

export function getRuleVersions(): readonly ChallengeRuleVersion[] {
  hydrate();
  return versionsCache;
}

export function publishNewRuleVersion(input: {
  programId: string;
  programName: string;
  spec: ChallengeRuleSpec;
  changeNote: string;
  actor: string;
}): { ok: true; version: ChallengeRuleVersion } | { ok: false; error: string } {
  hydrate();
  const note = input.changeNote.trim();
  if (note.length < 5) {
    return {
      ok: false,
      error: "Provide a change note (minimum 5 characters) explaining why a new immutable rule version is being published.",
    };
  }
  if (input.spec.dailyLossPct <= 0 || input.spec.maxDrawdownPct <= input.spec.dailyLossPct) {
    return {
      ok: false,
      error: "Max overall drawdown must be strictly greater than daily loss limit.",
    };
  }

  const sameProgram = versionsCache.filter((v) => v.programId === input.programId);
  const nextMinor = sameProgram.length + 1;
  const versionLabel = `v${Math.floor(nextMinor / 10) + 2}.${nextMinor % 10}`;

  // Existing active_default for this program automatically becomes grandfathered
  // so running accounts keep their original rules untouched.
  versionsCache = versionsCache.map((v) =>
    v.programId === input.programId && v.status === "active_default"
      ? { ...v, status: "grandfathered" as const }
      : v,
  );

  const created: ChallengeRuleVersion = {
    id: `rv-${input.programId}-${versionLabel}-${Date.now().toString(36)}`,
    programId: input.programId,
    programName: input.programName,
    version: versionLabel,
    status: "active_default",
    createdAt: new Date().toISOString(),
    createdBy: input.actor,
    changeNote: note,
    pinnedActiveAccounts: 0,
    spec: { ...input.spec, addonsEnabled: [...input.spec.addonsEnabled] },
  };

  versionsCache = [created, ...versionsCache];
  persist();
  notify();
  emitLifecycle({
    entity: { kind: "rules", id: created.id },
    name: "rules.version-published",
    actor: "prop-admin",
    key: `rules-version:${created.id}`,
    payload: {
      version: created.version,
      programId: created.programId,
      programName: created.programName,
      changeNote: created.changeNote,
      actor: created.createdBy,
      dailyLossPct: created.spec.dailyLossPct,
      maxDrawdownPct: created.spec.maxDrawdownPct,
      consistencyMaxDayPct: created.spec.consistencyMaxDayPct,
    },
  });
  return { ok: true, version: created };
}

export function compareRuleVersions(
  fromId: string,
  toId: string,
): RuleVersionDiffItem[] {
  hydrate();
  const from = versionsCache.find((v) => v.id === fromId);
  const to = versionsCache.find((v) => v.id === toId);
  if (!from || !to) return [];
  return diffChallengeRuleSpecs(from.spec, to.spec);
}

export function resetRuleVersioningStoreForTests(): void {
  versionsCache = SEED_VERSIONS.map((v) => ({
    ...v,
    spec: { ...v.spec, addonsEnabled: [...v.spec.addonsEnabled] },
  }));
  hydrated = true;
  notify();
}

export function useRuleVersioningVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      hydrate();
      return storeVersion;
    },
    () => 0,
  );
}
