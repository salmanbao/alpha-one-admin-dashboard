/**
 * Account Manual Interventions Store (Prop Firm Admin).
 *
 * Replaces all "(demo)" stubs on AccountConfigurationPage with real persistent
 * manual interventions (Manual Pass, Manual Fail, Reset, Extend Days, Balance
 * Adjustment, Disable/Block, Enable, Bridge Sync, Resend Credentials, Save).
 * Every consequential intervention enforces a mandatory reason (>= 5 chars).
 */

import { useSyncExternalStore } from "react";

export type AccountInterventionType =
  | "manual_pass"
  | "manual_fail"
  | "reset"
  | "extend_days"
  | "balance_adjust"
  | "disable"
  | "enable"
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
  resultingStatus?: string;
  resultingPhase?: string;
}

export interface AccountOverrideState {
  statusOverride?: "active" | "passed" | "breached" | "disabled";
  phaseOverride?: "Phase 1" | "Phase 2" | "Funded";
  balanceDeltaUsd: number;
  extendedDays: number;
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

const STORAGE_KEY = "pfaas:prop-admin:account-interventions:v1";
const REASON_REQUIRED: Set<AccountInterventionType> = new Set([
  "manual_pass",
  "manual_fail",
  "reset",
  "extend_days",
  "balance_adjust",
  "disable",
  "enable",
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
    const raw = window.localStorage.getItem(STORAGE_KEY);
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
