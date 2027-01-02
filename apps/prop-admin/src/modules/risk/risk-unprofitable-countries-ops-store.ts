"use client";

/**
 * Unprofitable Countries Ops Store — persists regional profitability
 * threshold policy and per-country risk guardrails under
 * `pfaas:demo:risk-unprofitable-countries-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_COUNTRY_THRESHOLD_POLICY,
  type CountryGuardrailAction,
  type CountryGuardrailOverride,
  type CountryThresholdPolicy,
} from "./risk-unprofitable-countries-logic";

const policySchema = z.object({
  minTradersForAction: z.number(),
  watchlistRatioPct: z.number(),
  criticalRatioPct: z.number(),
  whaleConcentrationThresholdPct: z.number(),
  includePendingLiability: z.boolean(),
});

const overrideSchema = z.object({
  action: z.enum(["normal", "enhanced_kyc", "payout_cap_abook", "geo_blocked"]),
  maxAllocationUsd: z.number().optional(),
  note: z.string(),
  actor: z.string(),
  updatedAt: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  overridesByCountry: z.record(z.string(), overrideSchema),
});

export interface UnprofitableCountriesOpsState {
  policy: CountryThresholdPolicy;
  overridesByCountry: Record<string, CountryGuardrailOverride>;
}

const SLOT = "risk-unprofitable-countries-ops";

const DEFAULT_STATE: UnprofitableCountriesOpsState = {
  policy: DEFAULT_COUNTRY_THRESHOLD_POLICY,
  overridesByCountry: {},
};

let state: UnprofitableCountriesOpsState = loadDemoState(
  SLOT,
  storeSchema,
  DEFAULT_STATE,
);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): UnprofitableCountriesOpsState {
  return state;
}

export function useUnprofitableCountriesOpsState(): UnprofitableCountriesOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateCountryThresholdPolicy(
  patch: Partial<CountryThresholdPolicy>,
  actor: string,
): CountryThresholdPolicy {
  const nextPolicy: CountryThresholdPolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "risk_countries.policy.updated",
    entity: "country_threshold_policy",
    entityId: "default",
    summary: `Updated regional thresholds (minTraders=${nextPolicy.minTradersForAction}, watch=${nextPolicy.watchlistRatioPct}%, critical=${nextPolicy.criticalRatioPct}%, whale=${nextPolicy.whaleConcentrationThresholdPct}%, includePending=${nextPolicy.includePendingLiability ? "ON" : "OFF"}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetCountryThresholdPolicy(
  actor: string,
): CountryThresholdPolicy {
  state = {
    ...state,
    policy: DEFAULT_COUNTRY_THRESHOLD_POLICY,
  };
  recordAudit({
    action: "risk_countries.policy.reset",
    entity: "country_threshold_policy",
    entityId: "default",
    summary: "Reset regional profitability threshold policy to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return DEFAULT_COUNTRY_THRESHOLD_POLICY;
}

export function setCountryGuardrail(input: {
  countryCode: string;
  countryName: string;
  action: CountryGuardrailAction;
  maxAllocationUsd?: number;
  note: string;
  actor: string;
}): void {
  const code = input.countryCode.trim().toUpperCase();
  const updatedAt = new Date().toISOString();
  state = {
    ...state,
    overridesByCountry: {
      ...state.overridesByCountry,
      [code]: {
        action: input.action,
        maxAllocationUsd: input.maxAllocationUsd,
        note: input.note.trim(),
        actor: input.actor,
        updatedAt,
      },
    },
  };
  recordAudit({
    action: `risk_countries.guardrail.${input.action}`,
    entity: "country_guardrail",
    entityId: code,
    summary: `Set guardrail for ${input.countryName} (${code}) to ${input.action}${input.maxAllocationUsd ? ` (max $${input.maxAllocationUsd.toLocaleString()})` : ""} — ${input.note.trim()}`,
    severity: input.action === "geo_blocked" ? "critical" : "warning",
    module: "risk",
    actor: input.actor,
  });
  emit();
}

export function clearCountryGuardrail(
  countryCode: string,
  countryName: string,
  actor: string,
): void {
  const code = countryCode.trim().toUpperCase();
  const next = { ...state.overridesByCountry };
  delete next[code];
  state = {
    ...state,
    overridesByCountry: next,
  };
  recordAudit({
    action: "risk_countries.guardrail.cleared",
    entity: "country_guardrail",
    entityId: code,
    summary: `Cleared custom guardrail for ${countryName} (${code}) — restored to Normal.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}
