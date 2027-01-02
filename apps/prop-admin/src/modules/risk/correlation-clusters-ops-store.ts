"use client";

/**
 * Correlation Clusters Ops Store — persists tenant-safe cluster status
 * overrides, enforcement state, extra notes, Risk Case links, and policy
 * thresholds under `pfaas:demo:correlation-clusters-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import type { ClusterCase } from "@/lib/clusters-store";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_CORRELATION_POLICY,
  type ClusterEnforcementState,
  type ClusterOpsOverride,
  type CorrelationPolicy,
} from "./correlation-clusters-logic";

const noteSchema = z.object({
  id: z.string(),
  text: z.string(),
  at: z.string(),
  actor: z.string(),
});

const overrideSchema = z.object({
  statusOverride: z.enum(["candidate", "escalated", "dismissed"]).optional(),
  enforcement: z.enum(["none", "quarantined", "banned_blacklisted"]).optional(),
  escalatedCaseId: z.string().optional(),
  extraNotes: z.array(noteSchema).optional(),
  updatedAt: z.string().optional(),
  actor: z.string().optional(),
});

const policySchema = z.object({
  minSignalsToEscalate: z.number(),
  criticalScoreThreshold: z.number(),
  highPendingPayoutUsd: z.number(),
});

const storeSchema = z.object({
  policy: policySchema,
  overridesByClusterId: z.record(z.string(), overrideSchema),
});

export interface CorrelationClustersOpsState {
  policy: CorrelationPolicy;
  overridesByClusterId: Record<string, ClusterOpsOverride>;
}

const SLOT = "correlation-clusters-ops";

const DEFAULT_STATE: CorrelationClustersOpsState = {
  policy: DEFAULT_CORRELATION_POLICY,
  overridesByClusterId: {},
};

let state: CorrelationClustersOpsState = loadDemoState(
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

function getSnapshot(): CorrelationClustersOpsState {
  return state;
}

export function useCorrelationClustersOpsState(): CorrelationClustersOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateCorrelationPolicy(
  patch: Partial<CorrelationPolicy>,
  actor: string,
): CorrelationPolicy {
  const next: CorrelationPolicy = { ...state.policy, ...patch };
  state = { ...state, policy: next };
  recordAudit({
    action: "correlation_clusters.policy.updated",
    entity: "correlation_policy",
    entityId: "default",
    summary: `Updated collusion thresholds (minSignals=${next.minSignalsToEscalate}, critScore=${next.criticalScoreThreshold}, highPending=$${next.highPendingPayoutUsd}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return next;
}

export function resetCorrelationPolicy(actor: string): CorrelationPolicy {
  state = { ...state, policy: DEFAULT_CORRELATION_POLICY };
  recordAudit({
    action: "correlation_clusters.policy.reset",
    entity: "correlation_policy",
    entityId: "default",
    summary: "Reset collusion threshold policy to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return DEFAULT_CORRELATION_POLICY;
}

export function recordClusterOpsAction(input: {
  clusterId: string;
  statusOverride?: ClusterCase["status"];
  enforcement?: ClusterEnforcementState;
  noteText?: string;
  actor: string;
}): void {
  const prev = state.overridesByClusterId[input.clusterId] ?? {};
  const existingNotes = prev.extraNotes ?? [];
  const nextNotes = input.noteText?.trim()
    ? [
        ...existingNotes,
        {
          id: `c-note-${Date.now().toString(36)}`,
          text: input.noteText.trim(),
          at: new Date().toISOString(),
          actor: input.actor,
        },
      ]
    : existingNotes;

  state = {
    ...state,
    overridesByClusterId: {
      ...state.overridesByClusterId,
      [input.clusterId]: {
        ...prev,
        ...(input.statusOverride ? { statusOverride: input.statusOverride } : {}),
        ...(input.enforcement ? { enforcement: input.enforcement } : {}),
        extraNotes: nextNotes,
        updatedAt: new Date().toISOString(),
        actor: input.actor,
      },
    },
  };
  emit();
}

export function attachClusterRiskCase(
  clusterId: string,
  caseId: string,
  actor: string,
): void {
  const prev = state.overridesByClusterId[clusterId] ?? {};
  state = {
    ...state,
    overridesByClusterId: {
      ...state.overridesByClusterId,
      [clusterId]: {
        ...prev,
        escalatedCaseId: caseId,
        updatedAt: new Date().toISOString(),
        actor,
      },
    },
  };
  recordAudit({
    action: "correlation_clusters.escalated_case",
    entity: "risk_cluster",
    entityId: clusterId,
    summary: `Escalated cluster ${clusterId} to Risk Case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function reopenClusterOps(clusterId: string, actor: string): void {
  const prev = state.overridesByClusterId[clusterId] ?? {};
  const nextNotes = [
    ...(prev.extraNotes ?? []),
    {
      id: `c-note-${Date.now().toString(36)}`,
      text: "Cluster reopened to Candidate status for further review.",
      at: new Date().toISOString(),
      actor,
    },
  ];
  state = {
    ...state,
    overridesByClusterId: {
      ...state.overridesByClusterId,
      [clusterId]: {
        ...prev,
        statusOverride: "candidate",
        extraNotes: nextNotes,
        updatedAt: new Date().toISOString(),
        actor,
      },
    },
  };
  recordAudit({
    action: "correlation_clusters.reopened",
    entity: "risk_cluster",
    entityId: clusterId,
    summary: `Reopened cluster ${clusterId} to Candidate status.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}
