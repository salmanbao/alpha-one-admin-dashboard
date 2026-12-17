/**
 * Account Manual Interventions Store (Prop Firm Admin).
 *
 * Replaces all "(demo)" stubs on AccountConfigurationPage with real persistent
 * manual interventions (Manual Pass, Manual Fail, Reset, Extend Days, Balance
 * Adjustment, Disable/Block, Enable, Bridge Sync, Resend Credentials, Save).
 * Every consequential intervention enforces a mandatory reason (>= 5 chars).
 */

import { useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import { syncAccountInterventionState } from "@/modules/trading/account-state-store";

export type AccountInterventionType =
  | "manual_pass"
  | "manual_fail"
  | "reset"
  | "extend_days"
  | "balance_adjust"
  | "disable"
  | "enable"
  | "close_only"
  | "flatten_all"
  | "group_swap"
  | "leverage_swap"
  | "dd_reset"
  | "sync_bridge"
  | "resend_credentials"
  | "save_config";

export interface AccountInterventionRecord {
  id: string;
  accountId: string;
  login: string;
  type: AccountInterventionType;
  reason: string;
  actor: string;
  timestamp: string;
  deltaUsd?: number;
  extendDays?: number;
  serverGroup?: string;
  leverage?: number;
  resultingStatus?: string;
  resultingPhase?: string;
}

export interface AccountOverrideState {
  statusOverride?: "active" | "passed" | "breached" | "disabled";
  phaseOverride?: "Phase 1" | "Phase 2" | "Funded";
  balanceDeltaUsd: number;
  resetBalanceToUsd?: number;
  extendedDays: number;
  closeOnlyOverride?: boolean;
  serverGroupOverride?: string;
  leverageOverride?: number;
  ddResetAt?: string;
  lastFlattenedAt?: string;
  lastSyncedAt?: string;
  credentialsResentAt?: string;
  savedConfigAt?: string;
  profitSplitOverride?: number;
  payoutFrequencyOverride?: string;
  drawdownLockedOverride?: boolean;
  copyTradingDetectedOverride?: boolean;
}

interface InterventionsSnapshot {
  overrides: Record<string, AccountOverrideState>;
  history: AccountInterventionRecord[];
}

const STORAGE_KEY = "pfaas:demo:account-interventions";
const REASON_REQUIRED: Set<AccountInterventionType> = new Set([
  "manual_pass",
  "manual_fail",
  "reset",
  "extend_days",
  "balance_adjust",
  "disable",
  "enable",
  "close_only",
  "flatten_all",
  "group_swap",
  "leverage_swap",
  "dd_reset",
]);

let state: InterventionsSnapshot = {
  overrides: {},
  history: [],
};
let hydrated = false;
let version = 0;
const listeners = new Set<() => void>();

function notify(): void {
  version += 1;
  listeners.forEach((l) => l());
}

function hydrate(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem("pfaas:prop-admin:account-interventions:v1");
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<InterventionsSnapshot>;
      if (parsed && typeof parsed === "object") {
        state = {
          overrides: parsed.overrides ?? {},
          history: Array.isArray(parsed.history) ? parsed.history : [],
        };
      }
    }
  } catch {
    /* ignore */
  }
}

function persist(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function getAccountOverride(accountId: string): AccountOverrideState {
  hydrate();
  return (
    state.overrides[accountId] ?? {
      balanceDeltaUsd: 0,
      extendedDays: 0,
    }
  );
}

export function getAccountInterventions(accountId: string): AccountInterventionRecord[] {
  hydrate();
  return state.history.filter((h) => h.accountId === accountId);
}

export function applyAccountIntervention(input: {
  accountId: string;
  login: string;
  currentPhase: string;
  type: AccountInterventionType;
  reason: string;
  actor: string;
  deltaUsd?: number;
  extendDays?: number;
  resetBalanceToUsd?: number;
  serverGroup?: string;
  leverage?: number;
  closeOnly?: boolean;
  configPatch?: {
    profitSplit?: number;
    payoutFrequency?: string;
    drawdownLocked?: boolean;
    copyTradingDetected?: boolean;
  };
}): { ok: true; record: AccountInterventionRecord } | { ok: false; error: string } {
  hydrate();
  const reason = input.reason.trim();
  if (REASON_REQUIRED.has(input.type) && reason.length < 5) {
    return {
      ok: false,
      error: "A mandatory audit reason (minimum 5 characters) is required for every account intervention.",
    };
  }
  if (input.type === "balance_adjust") {
    if (!Number.isFinite(input.deltaUsd) || input.deltaUsd === 0) {
      return { ok: false, error: "Enter a non-zero balance adjustment amount." };
    }
  }
  if (input.type === "extend_days") {
    if (!Number.isFinite(input.extendDays) || (input.extendDays ?? 0) <= 0) {
      return { ok: false, error: "Enter a positive number of days to extend." };
    }
  }

  const prev = getAccountOverride(input.accountId);
  const next: AccountOverrideState = { ...prev };
  const now = new Date().toISOString();

  switch (input.type) {
    case "manual_pass":
      next.statusOverride = "passed";
      next.phaseOverride =
        input.currentPhase === "Phase 1" ? "Phase 2" : "Funded";
      break;
    case "manual_fail":
      next.statusOverride = "breached";
      break;
    case "reset":
      next.statusOverride = "active";
      next.phaseOverride = "Phase 1";
      next.balanceDeltaUsd = 0;
      next.closeOnlyOverride = false;
      if (typeof input.resetBalanceToUsd === "number" && input.resetBalanceToUsd > 0) {
        next.resetBalanceToUsd = input.resetBalanceToUsd;
      }
      break;
    case "close_only":
      next.closeOnlyOverride = input.closeOnly ?? !prev.closeOnlyOverride;
      break;
    case "flatten_all":
      next.lastFlattenedAt = now;
      break;
    case "group_swap":
      if (input.serverGroup?.trim()) {
        next.serverGroupOverride = input.serverGroup.trim();
      }
      break;
    case "leverage_swap":
      if (typeof input.leverage === "number" && input.leverage > 0) {
        next.leverageOverride = input.leverage;
      }
      break;
    case "dd_reset":
      next.ddResetAt = now;
      break;
    case "extend_days":
      next.extendedDays = prev.extendedDays + Math.round(input.extendDays ?? 0);
      break;
    case "balance_adjust":
      next.balanceDeltaUsd = Number((prev.balanceDeltaUsd + (input.deltaUsd ?? 0)).toFixed(2));
      break;
    case "disable":
      next.statusOverride = "disabled";
      break;
    case "enable":
      next.statusOverride = "active";
      break;
    case "sync_bridge":
      next.lastSyncedAt = now;
      break;
    case "resend_credentials":
      next.credentialsResentAt = now;
      break;
    case "save_config":
      next.savedConfigAt = now;
      if (input.configPatch) {
        if (typeof input.configPatch.profitSplit === "number") {
          next.profitSplitOverride = input.configPatch.profitSplit;
        }
        if (typeof input.configPatch.payoutFrequency === "string") {
          next.payoutFrequencyOverride = input.configPatch.payoutFrequency;
        }
        if (typeof input.configPatch.drawdownLocked === "boolean") {
          next.drawdownLockedOverride = input.configPatch.drawdownLocked;
        }
        if (typeof input.configPatch.copyTradingDetected === "boolean") {
          next.copyTradingDetectedOverride = input.configPatch.copyTradingDetected;
        }
      }
      break;
  }

  const record: AccountInterventionRecord = {
    id: `INT-${Date.now().toString(36).toUpperCase()}`,
    accountId: input.accountId,
    login: input.login,
    type: input.type,
    reason: reason || `Operator executed ${input.type.replace(/_/g, " ")}`,
    actor: input.actor,
    timestamp: now,
    deltaUsd: input.deltaUsd,
    extendDays: input.extendDays,
    resultingStatus: next.statusOverride,
    resultingPhase: next.phaseOverride,
  };

  state = {
    overrides: { ...state.overrides, [input.accountId]: next },
    history: [record, ...state.history].slice(0, 200),
  };
  persist();
  notify();

  // Sync status into account-state-store & emit typed @pfaas/lifecycle events
  const eventKey = `${input.accountId}:${input.type}:${record.id}`;
  switch (input.type) {
    case "manual_pass":
      syncAccountInterventionState(input.accountId, { status: "passed" });
      emitLifecycle({
        entity: { kind: "account", id: input.accountId },
        name: "account.manual-pass",
        actor: "prop-admin",
        key: eventKey,
        payload: { login: input.login, phase: next.phaseOverride, reason: record.reason, operator: input.actor },
      });
      break;
    case "manual_fail":
      syncAccountInterventionState(input.accountId, { status: "failed", failedAt: now, failedReason: record.reason });
      emitLifecycle({
        entity: { kind: "account", id: input.accountId },
        name: "account.failed",
        actor: "prop-admin",
        key: eventKey,
        payload: { login: input.login, reason: record.reason, operator: input.actor },
      });
      break;
    case "reset":
      syncAccountInterventionState(input.accountId, { status: "active", blockedAt: undefined, failedAt: undefined, failedReason: undefined });
      emitLifecycle({
        entity: { kind: "account", id: input.accountId },
        name: "account.reset",
        actor: "prop-admin",
        key: eventKey,
        payload: { login: input.login, phase: next.phaseOverride, reason: record.reason, operator: input.actor },
      });
      break;
    case "extend_days":
      syncAccountInterventionState(input.accountId, { extendedAt: now, deadlineDays: next.extendedDays });
      emitLifecycle({
        entity: { kind: "account", id: input.accountId },
        name: "account.extended",
        actor: "prop-admin",
        key: eventKey,
        payload: { login: input.login, days: Math.round(input.extendDays ?? 0), reason: record.reason, operator: input.actor },
      });
      break;
    case "balance_adjust":
      emitLifecycle({
        entity: { kind: "account", id: input.accountId },
        name: "account.balance-adjusted",
        actor: "prop-admin",
        key: eventKey,
        payload: { login: input.login, deltaUsd: input.deltaUsd ?? 0, reason: record.reason, operator: input.actor },
      });
      break;
    case "disable":
      syncAccountInterventionState(input.accountId, { status: "blocked", blockedAt: now });
      emitLifecycle({
        entity: { kind: "account", id: input.accountId },
        name: "account.blocked",
        actor: "prop-admin",
        key: eventKey,
        payload: { login: input.login, reason: record.reason, operator: input.actor },
      });
      break;
    case "enable":
      syncAccountInterventionState(input.accountId, { status: "active", blockedAt: undefined });
      emitLifecycle({
        entity: { kind: "account", id: input.accountId },
        name: "account.re-enabled",
        actor: "prop-admin",
        key: eventKey,
        payload: { login: input.login, reason: record.reason, operator: input.actor },
      });
      break;
    default:
      break;
  }

  return { ok: true, record };
}

export function resetAccountInterventionsForTests(): void {
  state = { overrides: {}, history: [] };
  hydrated = true;
  notify();
}

export function useAccountInterventionsVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      hydrate();
      return version;
    },
    () => 0,
  );
}
