"use client";

/**
 * Persistent Operational Store for the 30-Day Inactivity & Dormancy Sweeper
 * (`pfaas:demo:inactivity-sweeper-ops`).
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import {
  createDefaultInactivityPolicy,
  type InactivityAccountMeta,
  type InactivityPolicyConfig,
  type SweepRunLogEntry,
} from "@/modules/trading/inactivity-sweeper-logic";

const SLOT = "inactivity-sweeper-ops";

const policySchema = z.object({
  evalThresholdDays: z.number(),
  fundedThresholdDays: z.number(),
  warningDays: z.array(z.number()),
  maxCumulativeGraceDays: z.number(),
  protectOpenPositions: z.boolean(),
  protectUnsettledProfit: z.boolean(),
  protectPausedAccounts: z.boolean(),
  requirePriorWarningBeforeSweep: z.boolean(),
  cronMode: z.enum(["dry_run", "auto_sweep"]),
  cronScheduleUtc: z.string(),
});

const accountMetaSchema = z.object({
  accountType: z.enum(["evaluation", "funded"]),
  openPositionCount: z.number(),
  unsettledProfitUsd: z.number(),
  pendingPayoutCount: z.number(),
  accountPaused: z.boolean(),
  vipExempt: z.boolean(),
  graceCategory: z.string().optional(),
  lastWarningChannel: z.string().optional(),
  lastWarningAt: z.string().optional(),
  archivedAt: z.string().optional(),
  reinstatedAt: z.string().optional(),
  reinstateReason: z.string().optional(),
});

const sweepRunSchema = z.object({
  id: z.string(),
  at: z.string(),
  actor: z.string(),
  mode: z.enum(["dry_run", "manual_sweep", "bulk_sweep", "bulk_warning", "reinstate"]),
  accountsAffected: z.number(),
  skippedProtected: z.number(),
  summary: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  metaByAccountId: z.record(z.string(), accountMetaSchema),
  sweepRuns: z.array(sweepRunSchema),
});

interface StoreShape {
  policy: InactivityPolicyConfig;
  metaByAccountId: Record<string, InactivityAccountMeta>;
  sweepRuns: SweepRunLogEntry[];
}

const DEFAULT_STATE: StoreShape = {
  policy: createDefaultInactivityPolicy(),
  metaByAccountId: {
    "ACC-71022": {
      accountType: "funded",
      openPositionCount: 0,
      unsettledProfitUsd: 0,
      pendingPayoutCount: 0,
      accountPaused: false,
      vipExempt: false,
      lastWarningChannel: "Email + Push",
    },
    "ACC-74811": {
      accountType: "evaluation",
      openPositionCount: 0,
      unsettledProfitUsd: 0,
      pendingPayoutCount: 0,
      accountPaused: false,
      vipExempt: false,
      lastWarningChannel: "Email",
    },
    "ACC-80115": {
      accountType: "funded",
      openPositionCount: 1,
      unsettledProfitUsd: 4_200,
      pendingPayoutCount: 0,
      accountPaused: false,
      vipExempt: false,
      lastWarningChannel: "Email",
    },
    "ACC-82904": {
      accountType: "funded",
      openPositionCount: 0,
      unsettledProfitUsd: 0,
      pendingPayoutCount: 0,
      accountPaused: true,
      vipExempt: false,
      lastWarningChannel: "Email",
    },
  },
  sweepRuns: [
    {
      id: "swp-seed-1",
      at: "2026-12-30T00:05:00.000Z",
      actor: "Cron Worker (Dry-Run)",
      mode: "dry_run",
      accountsAffected: 1,
      skippedProtected: 0,
      summary: "Nightly dormancy dry-run identified ACC-71022 (Day 31) as safe to sweep.",
    },
    {
      id: "swp-seed-2",
      at: "2026-12-28T00:05:00.000Z",
      actor: "Cron Worker (Email)",
      mode: "bulk_warning",
      accountsAffected: 3,
      skippedProtected: 1,
      summary: "Dispatched automated Day 21/27/29 inactivity warnings; skipped 1 paused hold.",
    },
  ],
};

const listeners = new Set<() => void>();
let version = 0;

let state: StoreShape = loadDemoState(SLOT, storeSchema, DEFAULT_STATE) as StoreShape;

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function getOrEmptyMeta(accountId: string): InactivityAccountMeta {
  return (
    state.metaByAccountId[accountId] ?? {
      accountType: "funded",
      openPositionCount: 0,
      unsettledProfitUsd: 0,
      pendingPayoutCount: 0,
      accountPaused: false,
      vipExempt: false,
    }
  );
}

export function useInactivityOpsVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
    () => 0,
  );
}

export function getInactivityOpsState(): StoreShape {
  return state;
}

export function updateInactivityPolicy(
  policy: InactivityPolicyConfig,
  actor: string,
): void {
  commit({ ...state, policy });
  recordAudit({
    action: "Updated inactivity sweeper policy",
    entity: "inactivity-policy",
    entityId: "tenant-policy",
    module: "trading",
    severity: "warning",
    summary: `Eval=${policy.evalThresholdDays}d, Funded=${policy.fundedThresholdDays}d, MaxGrace=${policy.maxCumulativeGraceDays}d, Mode=${policy.cronMode} by ${actor}`,
  });
}

export function toggleVipDormancyExempt(accountId: string, actor: string): boolean {
  const prev = getOrEmptyMeta(accountId);
  const nextVal = !prev.vipExempt;
  commit({
    ...state,
    metaByAccountId: {
      ...state.metaByAccountId,
      [accountId]: { ...prev, vipExempt: nextVal },
    },
  });
  recordAudit({
    action: nextVal ? "Enabled VIP dormancy exemption" : "Removed VIP dormancy exemption",
    entity: "account",
    entityId: accountId,
    module: "trading",
    severity: "info",
    summary: `${accountId} VIP dormancy exemption set to ${nextVal} by ${actor}`,
  });
  return nextVal;
}

export function recordGraceCategory(accountId: string, category: string): void {
  const prev = getOrEmptyMeta(accountId);
  commit({
    ...state,
    metaByAccountId: {
      ...state.metaByAccountId,
      [accountId]: { ...prev, graceCategory: category },
    },
  });
}

export function recordWarningDispatch(accountId: string, channel: string): void {
  const prev = getOrEmptyMeta(accountId);
  commit({
    ...state,
    metaByAccountId: {
      ...state.metaByAccountId,
      [accountId]: {
        ...prev,
        lastWarningChannel: channel,
        lastWarningAt: new Date().toISOString(),
      },
    },
  });
}

export function recordSweepRun(
  entry: Omit<SweepRunLogEntry, "id" | "at">,
): void {
  const full: SweepRunLogEntry = {
    ...entry,
    id: `swp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
  };
  commit({
    ...state,
    sweepRuns: [full, ...state.sweepRuns].slice(0, 50),
  });
}
