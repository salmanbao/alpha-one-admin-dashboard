"use client";

/**
 * Config & Ecosystem persisted store (Pillar 6).
 * Centralizes state for:
 * - Module Settings overrides (per module + per tenant)
 * - Dashboard Manager layouts (mirrored to BOTH legacy and prop-admin `:v2:` keys)
 * - Challenge Catalog custom overrides (phase drawdown/target edits)
 * - Reference Data FX rates, symbols, and calendar entries
 * - Bynix Battles global & per-firm caps
 */

import { useMemo, useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

const STORAGE_KEY = "pfaas:platform-admin:config-ecosystem:v1";
const LEGACY_LAYOUT_KEY = (tenantId: string, roleId: string) =>
  `pfaas:dashboardLayout:${tenantId}:${roleId}`;
const V2_LAYOUT_KEY = (tenantId: string, roleId: string) =>
  `pfaas:dashboardLayout:v2:${tenantId}:${roleId}`;

export interface ModuleSettingsOverride {
  moduleId: string;
  tenantId: string; // "global" for platform default
  values: Record<string, string | number | boolean>;
  updatedAt: string;
  updatedBy: string;
}

export interface FxReferenceRate {
  code: string;
  name: string;
  rate: number; // units per 1 USD (fixed: never invert)
  symbol: string;
  updatedAt: string;
  source: string;
}

export interface ChallengePhaseOverride {
  phaseId: string;
  dailyDrawdownPct?: number;
  maxDrawdownPct?: number;
  profitTargetPct?: number;
  minTradingDays?: number;
  maxDays?: number;
  profitSplit?: number;
  accountSize?: number;
  updatedAt: string;
  updatedBy: string;
}

export interface BattleCapState {
  globalMaxConcurrent: number;
  globalEntryCapUsd: number;
  globalCooldownHours: number;
  paused: boolean;
  firmCaps: Record<string, number>;
  updatedAt: string;
  updatedBy: string;
}

export interface ConfigEcosystemState {
  moduleSettings: Record<string, ModuleSettingsOverride>;
  fxRates: FxReferenceRate[];
  challengeOverrides: Record<string, ChallengePhaseOverride>;
  battleCaps: BattleCapState;
}

const DEFAULT_FX_RATES: FxReferenceRate[] = [
  { code: "USD", name: "US Dollar", rate: 1, symbol: "$", updatedAt: "2026-12-20T00:00:00Z", source: "ECB / Fed Ref" },
  { code: "EUR", name: "Euro", rate: 0.92, symbol: "€", updatedAt: "2026-12-20T00:00:00Z", source: "ECB / Fed Ref" },
  { code: "GBP", name: "British Pound", rate: 0.79, symbol: "£", updatedAt: "2026-12-20T00:00:00Z", source: "BoE Ref" },
  { code: "JPY", name: "Japanese Yen", rate: 154.2, symbol: "¥", updatedAt: "2026-12-20T00:00:00Z", source: "BoJ Ref" },
  { code: "AED", name: "UAE Dirham", rate: 3.6725, symbol: "AED", updatedAt: "2026-12-20T00:00:00Z", source: "Pegged" },
  { code: "BTC", name: "Bitcoin", rate: 0.0000105, symbol: "₿", updatedAt: "2026-12-20T00:00:00Z", source: "Composite Spot" },
];

const DEFAULT_BATTLE_CAPS: BattleCapState = {
  globalMaxConcurrent: 250,
  globalEntryCapUsd: 1000,
  globalCooldownHours: 24,
  paused: false,
  firmCaps: {
    "tenant-alpha": 100,
    "tenant-beta": 75,
    "tenant-gamma": 50,
  },
  updatedAt: "2026-12-20T00:00:00Z",
  updatedBy: "Platform Ops",
};

const SEED: ConfigEcosystemState = {
  moduleSettings: {},
  fxRates: DEFAULT_FX_RATES,
  challengeOverrides: {},
  battleCaps: DEFAULT_BATTLE_CAPS,
};

function readRaw(): ConfigEcosystemState {
  if (typeof window === "undefined") return SEED;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED;
    const parsed = JSON.parse(raw) as Partial<ConfigEcosystemState>;
    return {
      moduleSettings:
        parsed.moduleSettings && typeof parsed.moduleSettings === "object"
          ? parsed.moduleSettings
          : {},
      fxRates:
        Array.isArray(parsed.fxRates) && parsed.fxRates.length > 0
          ? parsed.fxRates
          : DEFAULT_FX_RATES,
      challengeOverrides:
        parsed.challengeOverrides && typeof parsed.challengeOverrides === "object"
          ? parsed.challengeOverrides
          : {},
      battleCaps:
        parsed.battleCaps && typeof parsed.battleCaps === "object"
          ? { ...DEFAULT_BATTLE_CAPS, ...parsed.battleCaps }
          : DEFAULT_BATTLE_CAPS,
    };
  } catch {
    return SEED;
  }
}

function writeRaw(next: ConfigEcosystemState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  notify();
}

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  if (typeof window !== "undefined") {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) cb();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    listeners.delete(cb);
  };
}

export function readConfigEcosystem(): ConfigEcosystemState {
  return readRaw();
}

export function useConfigEcosystem(): ConfigEcosystemState {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readRaw()),
    () => JSON.stringify(SEED),
  );
  return useMemo(() => {
    try {
      return JSON.parse(snapshot) as ConfigEcosystemState;
    } catch {
      return SEED;
    }
  }, [snapshot]);
}

export function saveModuleSettingsOverride(
  moduleId: string,
  tenantId: string,
  values: Record<string, string | number | boolean>,
  actor = "operator",
  reason?: string,
): ModuleSettingsOverride {
  const state = readRaw();
  const key = `${moduleId}:${tenantId}`;
  const rec: ModuleSettingsOverride = {
    moduleId,
    tenantId,
    values,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  writeRaw({
    ...state,
    moduleSettings: { ...state.moduleSettings, [key]: rec },
  });
  recordAudit({
    actor,
    action: "module_settings.updated",
    target: key,
    tenantId: tenantId === "global" ? undefined : tenantId,
    severity: "info",
    detail: `Updated settings for module "${moduleId}" (${tenantId})${reason ? ` · Reason: ${reason}` : ""}`,
  });
  return rec;
}

export function clearModuleSettingsOverride(
  moduleId: string,
  tenantId: string,
  actor = "operator",
  reason?: string,
): boolean {
  const state = readRaw();
  const key = `${moduleId}:${tenantId}`;
  if (!state.moduleSettings[key]) {
    return false;
  }
  const nextSettings = { ...state.moduleSettings };
  delete nextSettings[key];
  writeRaw({
    ...state,
    moduleSettings: nextSettings,
  });
  recordAudit({
    actor,
    action: "module_settings.reset",
    target: key,
    tenantId: tenantId === "global" ? undefined : tenantId,
    severity: "warning",
    detail: `Cleared settings override for module "${moduleId}" (${tenantId}) back to inherited/factory defaults${reason ? ` · Reason: ${reason}` : ""}`,
  });
  return true;
}

/**
 * Mirror dashboard layout writes to BOTH the legacy key and prop-admin's `:v2:` key
 * so edits in Dashboard Manager immediately appear inside Prop Firm Admin GridStack.
 */
export function saveDashboardLayoutMirrored(
  tenantId: string,
  roleId: string,
  layout: unknown,
  actor = "operator",
  reason?: string,
): void {
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(layout);
      window.localStorage.setItem(LEGACY_LAYOUT_KEY(tenantId, roleId), serialized);
      window.localStorage.setItem(V2_LAYOUT_KEY(tenantId, roleId), serialized);
    } catch {
      /* ignore quota */
    }
  }
  recordAudit({
    actor,
    action: "dashboard_layout.saved",
    target: `${tenantId}:${roleId}`,
    tenantId: tenantId === "default" ? undefined : tenantId,
    severity: "info",
    detail: `Saved & mirrored dashboard layout to v2 key for ${tenantId}/${roleId}${reason ? ` · Reason: ${reason}` : ""}`,
  });
  notify();
}

export function saveChallengePhaseOverride(
  phaseId: string,
  patch: Omit<ChallengePhaseOverride, "phaseId" | "updatedAt" | "updatedBy">,
  actor = "operator",
  reason?: string,
): ChallengePhaseOverride {
  const state = readRaw();
  const prev = state.challengeOverrides[phaseId];
  const next: ChallengePhaseOverride = {
    ...prev,
    ...patch,
    phaseId,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  writeRaw({
    ...state,
    challengeOverrides: { ...state.challengeOverrides, [phaseId]: next },
  });
  recordAudit({
    actor,
    action: "challenge_catalog.phase_updated",
    target: phaseId,
    severity: "warning",
    detail: `Updated challenge phase ${phaseId}${reason ? ` · Reason: ${reason}` : ""}`,
  });
  return next;
}

export function clearChallengePhaseOverride(
  phaseId: string,
  actor = "operator",
  reason?: string,
): boolean {
  const state = readRaw();
  if (!state.challengeOverrides[phaseId]) {
    return false;
  }
  const nextOverrides = { ...state.challengeOverrides };
  delete nextOverrides[phaseId];
  writeRaw({
    ...state,
    challengeOverrides: nextOverrides,
  });
  recordAudit({
    actor,
    action: "challenge_catalog.phase_reset",
    target: phaseId,
    severity: "warning",
    detail: `Cleared challenge phase override for ${phaseId} back to baseline${reason ? ` · Reason: ${reason}` : ""}`,
  });
  return true;
}

export function updateFxReferenceRate(
  code: string,
  rate: number,
  actor = "operator",
  reason?: string,
): void {
  if (!Number.isFinite(rate) || rate <= 0) return;
  const state = readRaw();
  const nextRates = state.fxRates.map((r) =>
    r.code === code
      ? { ...r, rate, updatedAt: new Date().toISOString(), source: `Override (${actor})` }
      : r,
  );
  writeRaw({ ...state, fxRates: nextRates });
  recordAudit({
    actor,
    action: "reference_data.fx_updated",
    target: code,
    severity: "warning",
    detail: `Updated FX rate 1 USD = ${rate} ${code}${reason ? ` · Reason: ${reason}` : ""}`,
  });
}

export function saveBattleGlobalCaps(
  patch: Partial<Omit<BattleCapState, "firmCaps" | "updatedAt" | "updatedBy">>,
  actor = "operator",
  reason?: string,
): BattleCapState {
  const state = readRaw();
  const nextCaps: BattleCapState = {
    ...state.battleCaps,
    ...patch,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  writeRaw({ ...state, battleCaps: nextCaps });
  recordAudit({
    actor,
    action: "battles.global_updated",
    target: "battle-arena",
    severity: patch.paused ? "critical" : "warning",
    detail: `Updated Bynix Battles global caps (concurrent=${nextCaps.globalMaxConcurrent}, entry=$${nextCaps.globalEntryCapUsd}, paused=${nextCaps.paused})${reason ? ` · Reason: ${reason}` : ""}`,
  });
  return nextCaps;
}

export function saveBattleFirmCap(
  tenantId: string,
  cap: number,
  actor = "operator",
  reason?: string,
): void {
  const clamped = Math.max(10, Math.min(10000, Math.round(cap)));
  if (!Number.isFinite(clamped)) return;
  const state = readRaw();
  writeRaw({
    ...state,
    battleCaps: {
      ...state.battleCaps,
      firmCaps: { ...state.battleCaps.firmCaps, [tenantId]: clamped },
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    },
  });
  recordAudit({
    actor,
    action: "battles.firm_cap_updated",
    target: tenantId,
    tenantId,
    severity: "info",
    detail: `Set firm Battle Arena cap to ${clamped}${reason ? ` · Reason: ${reason}` : ""}`,
  });
}
