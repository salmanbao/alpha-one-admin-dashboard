"use client";

/**
 * Leaderboard Management Ops Store — persists leaderboard ranking rules,
 * manual overrides/disqualifications, frozen period winner snapshots, and
 * moderation audit history under `pfaas:demo:leaderboard-management-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_LEADERBOARD_CONFIG,
  METRIC_LABELS,
  SEGMENT_LABELS,
  WINDOW_LABELS,
  createFrozenSnapshot,
  type LeaderboardAuditItem,
  type LeaderboardConfig,
  type LeaderboardFrozenSnapshot,
  type LeaderboardOverrideRecord,
  type LeaderboardPrizeTier,
  type LeaderboardTraderEntry,
} from "@/modules/challenges/leaderboard-management-logic";

/* ------------------------------------------------------------------ */
/* Zod Schemas                                                         */
/* ------------------------------------------------------------------ */

const prizeTierSchema: z.ZodType<LeaderboardPrizeTier> = z.object({
  id: z.string(),
  rankFrom: z.number(),
  rankTo: z.number(),
  rewardLabel: z.string(),
  cashValueUsd: z.number(),
  challengeGrantSizeUsd: z.number(),
});

const configSchema: z.ZodType<LeaderboardConfig> = z.object({
  metric: z.enum([
    "profit-pct",
    "profit-usd",
    "consistency",
    "risk-adjusted",
    "payouts-usd",
  ]),
  tieBreaker: z.enum(["trades", "speed", "lower-dd"]),
  segment: z.enum(["all", "funded", "evaluation"]),
  accountTier: z.enum(["all", "micro-50k", "pro-100k-plus"]),
  minTrades: z.number(),
  minProfitPct: z.number(),
  minActiveDays: z.number(),
  topNLimit: z.number(),
  excludeBreached: z.boolean(),
  requireActive: z.boolean(),
  requireKyc: z.boolean(),
  window: z.enum(["7d", "30d", "quarter", "all-time"]),
  cadence: z.enum(["realtime", "hourly", "daily"]),
  visibility: z.enum(["public", "traders-only", "hidden"]),
  showCountry: z.boolean(),
  anonymize: z.boolean(),
  prizeTiers: z.array(prizeTierSchema),
});

const overrideSchema: z.ZodType<LeaderboardOverrideRecord> = z.object({
  accountId: z.string(),
  hidden: z.boolean(),
  disqualified: z.boolean(),
  manualRankOffset: z.number(),
  reason: z.string().optional(),
  updatedBy: z.string(),
  updatedAt: z.string(),
});

const snapshotSchema: z.ZodType<LeaderboardFrozenSnapshot> = z.object({
  id: z.string(),
  label: z.string(),
  window: z.enum(["7d", "30d", "quarter", "all-time"]),
  segment: z.enum(["all", "funded", "evaluation"]),
  metric: z.enum([
    "profit-pct",
    "profit-usd",
    "consistency",
    "risk-adjusted",
    "payouts-usd",
  ]),
  frozenAt: z.string(),
  frozenBy: z.string(),
  totalPrizeLiabilityUsd: z.number(),
  topWinners: z.array(
    z.object({
      rank: z.number(),
      accountId: z.string(),
      login: z.string(),
      traderName: z.string(),
      publicName: z.string(),
      country: z.string(),
      gainPct: z.number(),
      profitUsd: z.number(),
      rewardLabel: z.string(),
      cashValueUsd: z.number(),
    }),
  ),
});

const auditItemSchema: z.ZodType<LeaderboardAuditItem> = z.object({
  id: z.string(),
  action: z.string(),
  summary: z.string(),
  actor: z.string(),
  at: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
});

const storeSchema = z.object({
  config: configSchema,
  publishedAt: z.string().nullable(),
  publishedBy: z.string().nullable(),
  overridesByAccountId: z.record(z.string(), overrideSchema),
  frozenSnapshots: z.array(snapshotSchema),
  auditHistory: z.array(auditItemSchema),
});

export interface LeaderboardManagementState {
  config: LeaderboardConfig;
  publishedAt: string | null;
  publishedBy: string | null;
  overridesByAccountId: Record<string, LeaderboardOverrideRecord>;
  frozenSnapshots: LeaderboardFrozenSnapshot[];
  auditHistory: LeaderboardAuditItem[];
}

const SLOT = "leaderboard-management-ops";
const DEFAULT_STATE: LeaderboardManagementState = {
  config: DEFAULT_LEADERBOARD_CONFIG,
  publishedAt: null,
  publishedBy: null,
  overridesByAccountId: {},
  frozenSnapshots: [],
  auditHistory: [],
};

let state: LeaderboardManagementState = loadDemoState(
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
): LeaderboardAuditItem {
  const item: LeaderboardAuditItem = {
    id: `lbaud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    action,
    summary,
    actor,
    at: new Date().toISOString(),
    severity,
  };
  recordAudit({
    action,
    entity: "leaderboard",
    entityId,
    summary: `${summary} (by ${actor})`,
    severity,
    module: "challenges",
  });
  return item;
}

function getOrDefaultOverride(accountId: string, actor: string): LeaderboardOverrideRecord {
  return (
    state.overridesByAccountId[accountId] ?? {
      accountId,
      hidden: false,
      disqualified: false,
      manualRankOffset: 0,
      updatedBy: actor,
      updatedAt: new Date().toISOString(),
    }
  );
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export function publishLeaderboardConfig(
  nextConfig: LeaderboardConfig,
  actor: string,
): void {
  const nowIso = new Date().toISOString();
  const audit = appendAudit(
    "leaderboard.config.published",
    "global-config",
    `Published leaderboard settings: ${METRIC_LABELS[nextConfig.metric]} · ${SEGMENT_LABELS[nextConfig.segment]} · ${WINDOW_LABELS[nextConfig.window]} · Top ${nextConfig.topNLimit} · ${nextConfig.visibility}`,
    actor,
    "info",
  );
  state = {
    ...state,
    config: {
      ...nextConfig,
      prizeTiers: nextConfig.prizeTiers.map((t) => ({ ...t })),
    },
    publishedAt: nowIso,
    publishedBy: actor,
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function setLeaderboardEntryHidden(
  accountId: string,
  traderName: string,
  hidden: boolean,
  actor: string,
  reason?: string,
): void {
  const prev = getOrDefaultOverride(accountId, actor);
  const next: LeaderboardOverrideRecord = {
    ...prev,
    hidden,
    reason: hidden ? (reason?.trim() || prev.reason || "Temporarily hidden by operator") : prev.reason,
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  };
  const audit = appendAudit(
    hidden ? "leaderboard.entry.hidden" : "leaderboard.entry.unhidden",
    accountId,
    hidden
      ? `Temporarily hid ${traderName} from leaderboard`
      : `Restored visibility for ${traderName} on leaderboard`,
    actor,
    hidden ? "warning" : "info",
  );
  state = {
    ...state,
    overridesByAccountId: { ...state.overridesByAccountId, [accountId]: next },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function disqualifyLeaderboardEntry(
  accountId: string,
  traderName: string,
  reason: string,
  actor: string,
): void {
  const prev = getOrDefaultOverride(accountId, actor);
  const next: LeaderboardOverrideRecord = {
    ...prev,
    disqualified: true,
    hidden: false,
    reason: reason.trim(),
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  };
  const audit = appendAudit(
    "leaderboard.entry.disqualified",
    accountId,
    `Disqualified ${traderName}: ${reason.trim()}`,
    actor,
    "critical",
  );
  state = {
    ...state,
    overridesByAccountId: { ...state.overridesByAccountId, [accountId]: next },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function reinstateLeaderboardEntry(
  accountId: string,
  traderName: string,
  actor: string,
): void {
  const prev = getOrDefaultOverride(accountId, actor);
  const next: LeaderboardOverrideRecord = {
    ...prev,
    disqualified: false,
    hidden: false,
    reason: undefined,
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  };
  const audit = appendAudit(
    "leaderboard.entry.reinstated",
    accountId,
    `Reinstated ${traderName} onto the leaderboard`,
    actor,
    "info",
  );
  state = {
    ...state,
    overridesByAccountId: { ...state.overridesByAccountId, [accountId]: next },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function nudgeLeaderboardEntryRank(
  accountId: string,
  traderName: string,
  delta: -1 | 1,
  actor: string,
): void {
  const prev = getOrDefaultOverride(accountId, actor);
  const nextOffset = prev.manualRankOffset + delta;
  const next: LeaderboardOverrideRecord = {
    ...prev,
    manualRankOffset: nextOffset,
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  };
  const audit = appendAudit(
    "leaderboard.entry.rank_adjusted",
    accountId,
    `Moved ${traderName} ${delta < 0 ? "up" : "down"} 1 slot (manual offset ${nextOffset > 0 ? `+${nextOffset}` : nextOffset})`,
    actor,
    "info",
  );
  state = {
    ...state,
    overridesByAccountId: { ...state.overridesByAccountId, [accountId]: next },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function clearLeaderboardEntryRankOverride(
  accountId: string,
  traderName: string,
  actor: string,
): void {
  const prev = getOrDefaultOverride(accountId, actor);
  const next: LeaderboardOverrideRecord = {
    ...prev,
    manualRankOffset: 0,
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  };
  const audit = appendAudit(
    "leaderboard.entry.rank_reset",
    accountId,
    `Cleared manual rank pin for ${traderName}`,
    actor,
    "info",
  );
  state = {
    ...state,
    overridesByAccountId: { ...state.overridesByAccountId, [accountId]: next },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function bulkModerateLeaderboardEntries(
  items: Array<{ accountId: string; traderName: string }>,
  mode: "hide" | "disqualify" | "restore",
  reason: string | undefined,
  actor: string,
): void {
  if (items.length === 0) return;
  const nowIso = new Date().toISOString();
  const nextOverrides = { ...state.overridesByAccountId };

  for (const item of items) {
    const prev = getOrDefaultOverride(item.accountId, actor);
    if (mode === "hide") {
      nextOverrides[item.accountId] = {
        ...prev,
        hidden: true,
        reason: reason?.trim() || prev.reason || "Bulk hidden by operator",
        updatedBy: actor,
        updatedAt: nowIso,
      };
    } else if (mode === "disqualify") {
      nextOverrides[item.accountId] = {
        ...prev,
        disqualified: true,
        hidden: false,
        reason: reason?.trim() || "Bulk integrity disqualification",
        updatedBy: actor,
        updatedAt: nowIso,
      };
    } else {
      nextOverrides[item.accountId] = {
        ...prev,
        hidden: false,
        disqualified: false,
        reason: undefined,
        updatedBy: actor,
        updatedAt: nowIso,
      };
    }
  }

  const label =
    mode === "hide"
      ? "Bulk hid"
      : mode === "disqualify"
        ? "Bulk disqualified"
        : "Bulk restored";
  const audit = appendAudit(
    `leaderboard.bulk.${mode}`,
    "bulk-action",
    `${label} ${items.length} leaderboard entries${reason?.trim() ? `: ${reason.trim()}` : ""}`,
    actor,
    mode === "disqualify" ? "critical" : mode === "hide" ? "warning" : "info",
  );

  state = {
    ...state,
    overridesByAccountId: nextOverrides,
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function resetAllLeaderboardOverrides(actor: string): void {
  const count = Object.keys(state.overridesByAccountId).length;
  const audit = appendAudit(
    "leaderboard.overrides.reset",
    "all-entries",
    `Reset ${count} manual leaderboard overrides back to natural ranking`,
    actor,
    "warning",
  );
  state = {
    ...state,
    overridesByAccountId: {},
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function freezeLeaderboardPeriodSnapshot(
  label: string,
  ranked: LeaderboardTraderEntry[],
  config: LeaderboardConfig,
  actor: string,
): LeaderboardFrozenSnapshot {
  const snapshot = createFrozenSnapshot({ label, ranked, config, actor });
  const audit = appendAudit(
    "leaderboard.snapshot.frozen",
    snapshot.id,
    `Froze snapshot "${snapshot.label}" (${snapshot.topWinners.length} winners, $${snapshot.totalPrizeLiabilityUsd.toLocaleString()} cash liability)`,
    actor,
    "info",
  );
  state = {
    ...state,
    frozenSnapshots: [snapshot, ...state.frozenSnapshots].slice(0, 50),
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
  return snapshot;
}

/* ------------------------------------------------------------------ */
/* Subscription Hook                                                   */
/* ------------------------------------------------------------------ */

export function useLeaderboardManagementState(): LeaderboardManagementState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => DEFAULT_STATE,
  );
}
