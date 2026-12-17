"use client";

import { useSyncExternalStore } from "react";

export interface TraderRuleSnapshot {
  id: string;
  name: string;
  metric: string;
  operator: string;
  threshold: number;
  severity: string;
}

export interface TraderRuleChange {
  field: string;
  from: string;
  to: string;
}

export interface TraderRuleVersion {
  id: string;
  version: number;
  programScope: string[];
  effectiveAt: string;
  changes: TraderRuleChange[];
  notes: string;
  publishedBy: string;
  rules: TraderRuleSnapshot[];
}

export interface TraderRulesState {
  pinnedVersionId: string;
  pinnedVersion: number;
  pinnedAt: string;
  history: TraderRuleVersion[];
}

const RULES_VERSIONS_STORAGE_KEY = "pfaas:demo:rules-versions";

const DEFAULT_HISTORY: TraderRuleVersion[] = [
  {
    id: "rv-3",
    version: 3,
    programScope: ["*"],
    effectiveAt: "2026-09-01T00:00:00.000Z",
    changes: [],
    notes: "Baseline 2-Step & Express funded drawdown and consistency rulebook.",
    publishedBy: "Risk Governance Desk",
    rules: [
      { id: "r-daily", name: "Max Daily Loss", metric: "daily-loss", operator: ">=", threshold: 5, severity: "hard-breach" },
      { id: "r-total", name: "Max Total Drawdown", metric: "total-drawdown", operator: ">=", threshold: 10, severity: "hard-breach" },
      { id: "r-cons", name: "Best-Day Consistency Cap", metric: "consistency", operator: ">=", threshold: 45, severity: "soft-breach" },
    ],
  },
  {
    id: "rv-4",
    version: 4,
    programScope: ["2-Step Pro", "Futures Eval"],
    effectiveAt: "2026-11-15T00:00:00.000Z",
    changes: [
      { field: "Tier-1 News Window", from: "Not enforced", to: "±5 min (warn)" },
      { field: "Futures Drawdown Lock", from: "Intraday trailing", to: "EOD trailing lock at origin" },
    ],
    notes: "Added ±5 min Tier-1 news window clarification and EOD trailing drawdown lock for Futures.",
    publishedBy: "Risk Governance Desk",
    rules: [
      { id: "r-daily", name: "Max Daily Loss", metric: "daily-loss", operator: ">=", threshold: 5, severity: "hard-breach" },
      { id: "r-total", name: "Max Total Drawdown", metric: "total-drawdown", operator: ">=", threshold: 10, severity: "hard-breach" },
      { id: "r-cons", name: "Best-Day Consistency Cap", metric: "consistency", operator: ">=", threshold: 45, severity: "soft-breach" },
      { id: "r-news", name: "Tier-1 News Window", metric: "news-trading", operator: ">=", threshold: 5, severity: "warn" },
    ],
  },
];

const SERVER_STATE: TraderRulesState = {
  pinnedVersionId: "rv-3",
  pinnedVersion: 3,
  pinnedAt: "2026-09-14T10:30:00.000Z",
  history: DEFAULT_HISTORY,
};

const listeners = new Set<() => void>();
let cachedRaw: string | null = "__UNINIT__";
let cachedState: TraderRulesState = SERVER_STATE;
let storageBound = false;

export function normalizeTraderRuleVersion(
  version: Omit<TraderRuleVersion, "changes"> & { changes?: TraderRuleChange[] },
): TraderRuleVersion {
  return {
    ...version,
    changes: Array.isArray(version.changes) ? version.changes : [],
  };
}

function readState(): TraderRulesState {
  if (typeof window === "undefined") return SERVER_STATE;
  try {
    const raw = window.localStorage.getItem(RULES_VERSIONS_STORAGE_KEY);
    if (raw === cachedRaw) return cachedState;
    cachedRaw = raw;
    if (!raw) {
      cachedState = SERVER_STATE;
      return cachedState;
    }
    const parsed = JSON.parse(raw) as { versions?: Array<Omit<TraderRuleVersion, "changes"> & { changes?: TraderRuleChange[] }> };
    const versions = Array.isArray(parsed?.versions) && parsed.versions.length > 0
      ? parsed.versions.map(normalizeTraderRuleVersion)
      : DEFAULT_HISTORY;
    const pinned = versions.find((v) => v.id === SERVER_STATE.pinnedVersionId) ?? versions[0];
    cachedState = {
      pinnedVersionId: pinned.id,
      pinnedVersion: pinned.version,
      pinnedAt: SERVER_STATE.pinnedAt,
      history: versions,
    };
    return cachedState;
  } catch {
    return SERVER_STATE;
  }
}

function subscribe(listener: () => void): () => void {
  if (!storageBound && typeof window !== "undefined") {
    storageBound = true;
    window.addEventListener("storage", (e) => {
      if (e.key === RULES_VERSIONS_STORAGE_KEY || e.key === null) {
        cachedRaw = "__DIRTY__";
        listeners.forEach((fn) => fn());
      }
    });
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRulesStore(): TraderRulesState {
  return useSyncExternalStore(subscribe, readState, () => SERVER_STATE);
}

export function latestVersion(state: TraderRulesState): TraderRuleVersion | undefined {
  if (state.history.length === 0) return undefined;
  return state.history.reduce((best, cur) => (cur.version > best.version ? cur : best), state.history[0]);
}

export function newerVersions(state: TraderRulesState): TraderRuleVersion[] {
  return state.history.filter((v) => v.version > state.pinnedVersion);
}
