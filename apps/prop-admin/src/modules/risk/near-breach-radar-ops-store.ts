"use client";

/**
 * Near-Breach Radar Ops Store — persists auto-guardrail policy thresholds,
 * force-flattened accounts, escalated risk case links, and radar intervention
 * logs under `pfaas:demo:near-breach-radar-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_NEAR_BREACH_POLICY,
  type NearBreachPolicyConfig,
} from "./near-breach-radar-logic";

const policySchema = z.object({
  criticalThresholdPct: z.number(),
  warningThresholdPct: z.number(),
  autoPingThresholdPct: z.number(),
  autoFlattenThresholdPct: z.number(),
  autoABookThresholdPct: z.number(),
  autoABookMinCapitalUsd: z.number(),
});

const forceFlattenSchema = z.object({
  actor: z.string(),
  atIso: z.string(),
  reason: z.string(),
});

const logEntrySchema = z.object({
  id: z.string(),
  accountId: z.string(),
  traderName: z.string(),
  action: z.string(),
  detail: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  forceFlattenedByAccountId: z.record(z.string(), forceFlattenSchema),
  escalatedCaseIdsByAccountId: z.record(z.string(), z.string()),
  interventionLog: z.array(logEntrySchema),
});

export interface ForceFlattenRecord {
  actor: string;
  atIso: string;
  reason: string;
}

export interface RadarInterventionLogEntry {
  id: string;
  accountId: string;
  traderName: string;
  action: string;
  detail: string;
  actor: string;
  atIso: string;
}

export interface NearBreachRadarOpsState {
  policy: NearBreachPolicyConfig;
  forceFlattenedByAccountId: Record<string, ForceFlattenRecord>;
  escalatedCaseIdsByAccountId: Record<string, string>;
  interventionLog: RadarInterventionLogEntry[];
}

const SLOT = "near-breach-radar-ops";

const DEFAULT_STATE: NearBreachRadarOpsState = {
  policy: DEFAULT_NEAR_BREACH_POLICY,
  forceFlattenedByAccountId: {},
  escalatedCaseIdsByAccountId: {},
  interventionLog: [],
};

let state: NearBreachRadarOpsState = loadDemoState(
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

function getSnapshot(): NearBreachRadarOpsState {
  return state;
}

export function useNearBreachRadarOpsState(): NearBreachRadarOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateNearBreachPolicy(
  patch: Partial<NearBreachPolicyConfig>,
  actor: string,
): NearBreachPolicyConfig {
  const nextPolicy: NearBreachPolicyConfig = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "near_breach_radar.policy.updated",
    entity: "near_breach_policy",
    entityId: "default",
    summary: `Updated radar guardrails (crit<=${nextPolicy.criticalThresholdPct}%, warn<=${nextPolicy.warningThresholdPct}%, autoFlatten<=${nextPolicy.autoFlattenThresholdPct}%, autoABook<=${nextPolicy.autoABookThresholdPct}%).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetNearBreachPolicy(actor: string): NearBreachPolicyConfig {
  state = {
    ...state,
    policy: { ...DEFAULT_NEAR_BREACH_POLICY },
  };
  recordAudit({
    action: "near_breach_radar.policy.reset",
    entity: "near_breach_policy",
    entityId: "default",
    summary: "Reset near-breach radar guardrail thresholds to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function appendRadarInterventionLog(entry: {
  accountId: string;
  traderName: string;
  action: string;
  detail: string;
  actor: string;
}): RadarInterventionLogEntry {
  const item: RadarInterventionLogEntry = {
    id: `nbr-log-${Date.now()}-${Math.floor(state.interventionLog.length)}`,
    accountId: entry.accountId,
    traderName: entry.traderName,
    action: entry.action,
    detail: entry.detail,
    actor: entry.actor,
    atIso: new Date().toISOString(),
  };
  state = {
    ...state,
    interventionLog: [item, ...state.interventionLog].slice(0, 30),
  };
  emit();
  return item;
}

export function recordForceFlatten(
  accountId: string,
  traderName: string,
  reason: string,
  actor: string,
): ForceFlattenRecord {
  const atIso = new Date().toISOString();
  const record: ForceFlattenRecord = {
    actor,
    atIso,
    reason: reason.trim(),
  };
  state = {
    ...state,
    forceFlattenedByAccountId: {
      ...state.forceFlattenedByAccountId,
      [accountId]: record,
    },
    interventionLog: [
      {
        id: `nbr-ff-${Date.now()}`,
        accountId,
        traderName,
        action: "force_flatten",
        detail: record.reason,
        actor,
        atIso,
      },
      ...state.interventionLog,
    ].slice(0, 30),
  };
  recordAudit({
    action: "near_breach_radar.force_flatten",
    entity: "risk",
    entityId: accountId,
    summary: `Emergency force-flattened ${accountId} (${traderName}): ${record.reason}`,
    severity: "critical",
    module: "risk",
    actor,
  });
  emit();
  return record;
}

export function recordEscalatedRiskCase(
  accountId: string,
  traderName: string,
  caseId: string,
  actor: string,
): void {
  const atIso = new Date().toISOString();
  state = {
    ...state,
    escalatedCaseIdsByAccountId: {
      ...state.escalatedCaseIdsByAccountId,
      [accountId]: caseId,
    },
    interventionLog: [
      {
        id: `nbr-esc-${Date.now()}`,
        accountId,
        traderName,
        action: "escalate_risk_case",
        detail: `Opened Risk Case ${caseId}`,
        actor,
        atIso,
      },
      ...state.interventionLog,
    ].slice(0, 30),
  };
  emit();
}
