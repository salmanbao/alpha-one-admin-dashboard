"use client";

/**
 * Persistent Operational Store for the Bridge Sync & Reconciliation Desk
 * (`pfaas:demo:bridge-sync-ops`).
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  createDefaultSyncPolicy,
  type BridgeSyncAuditEntry,
  type SyncPolicyConfig,
  type SyncRunMetaOverride,
} from "@/modules/trading/bridge-sync-logic";

const SLOT = "bridge-sync-ops";

const policySchema = z.object({
  pollIntervalSec: z.number(),
  driftAlertThresholdUsd: z.number(),
  maxAutoRetries: z.number(),
  pauseRiskEvalOnStale: z.boolean(),
  staleThresholdSec: z.number(),
});

const metaSchema = z.object({
  retryCount: z.number().optional(),
  acknowledgedAt: z.string().optional(),
  acknowledgedBy: z.string().optional(),
  acknowledgeReason: z.string().optional(),
});

const logSchema = z.object({
  id: z.string(),
  at: z.string(),
  actor: z.string(),
  action: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
  summary: z.string(),
  reason: z.string().optional(),
});

const storeSchema = z.object({
  policy: policySchema,
  metaById: z.record(z.string(), metaSchema),
  logs: z.array(logSchema),
});

interface StoreShape {
  policy: SyncPolicyConfig;
  metaById: Record<string, SyncRunMetaOverride>;
  logs: BridgeSyncAuditEntry[];
}

const DEFAULT_STATE: StoreShape = {
  policy: createDefaultSyncPolicy(),
  metaById: {},
  logs: [],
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

function makeLog(
  actor: string,
  action: string,
  severity: BridgeSyncAuditEntry["severity"],
  summary: string,
  reason?: string,
): BridgeSyncAuditEntry {
  return {
    id: `bslog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    actor,
    action,
    severity,
    summary,
    reason,
  };
}

export function getBridgeSyncOpsState(): StoreShape {
  return state;
}

export function useBridgeSyncOpsVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}

export function recordBridgeSyncEvent(input: {
  actor: string;
  action: string;
  severity: BridgeSyncAuditEntry["severity"];
  summary: string;
  reason?: string;
}): void {
  commit({
    ...state,
    logs: [
      makeLog(input.actor, input.action, input.severity, input.summary, input.reason),
      ...state.logs,
    ].slice(0, 80),
  });
}

export function updateBridgeSyncPolicy(input: {
  policy: SyncPolicyConfig;
  actor: string;
}): void {
  const summary = `Updated sync policy (${input.policy.pollIntervalSec}s poll, $${input.policy.driftAlertThresholdUsd} drift alert, max ${input.policy.maxAutoRetries} retries, pause risk-eval: ${input.policy.pauseRiskEvalOnStale ? "ON" : "OFF"}).`;
  commit({
    ...state,
    policy: input.policy,
    logs: [
      makeLog(input.actor, "policy_updated", "info", summary),
      ...state.logs,
    ].slice(0, 80),
  });
  recordAudit({
    action: "bridge_sync.policy_updated",
    entity: "bridge-sync",
    module: "trading",
    severity: "info",
    summary,
  });
}

export function recordSyncRetryAttempt(input: {
  runId: string;
  server: string;
  actor: string;
  succeeded: boolean;
  detail: string;
}): void {
  const prev = state.metaById[input.runId];
  const nextCount = (prev?.retryCount ?? 1) + 1;
  commit({
    ...state,
    metaById: {
      ...state.metaById,
      [input.runId]: {
        ...prev,
        retryCount: nextCount,
      },
    },
    logs: [
      makeLog(
        input.actor,
        input.succeeded ? "replay_succeeded" : "replay_failed",
        input.succeeded ? "info" : "warning",
        `Replay #${nextCount} for ${input.runId} (${input.server}): ${input.detail}`,
      ),
      ...state.logs,
    ].slice(0, 80),
  });
}

export function acknowledgeSyncDrift(input: {
  runId: string;
  server: string;
  driftUsd: number;
  actor: string;
  reason: string;
}): void {
  const now = new Date().toISOString();
  const prev = state.metaById[input.runId];
  const summary = `Acknowledged equity drift ($${Math.abs(input.driftUsd).toFixed(2)}) on ${input.runId} (${input.server}).`;
  commit({
    ...state,
    metaById: {
      ...state.metaById,
      [input.runId]: {
        ...prev,
        acknowledgedAt: now,
        acknowledgedBy: input.actor,
        acknowledgeReason: input.reason.trim(),
      },
    },
    logs: [
      makeLog(input.actor, "drift_acknowledged", "warning", summary, input.reason.trim()),
      ...state.logs,
    ].slice(0, 80),
  });
  recordAudit({
    action: "bridge_sync.drift_acknowledged",
    entity: "bridge-sync",
    entityId: input.runId,
    module: "trading",
    severity: "warning",
    summary: `${summary} Reason: ${input.reason.trim()}`,
  });
}
