"use client";

/**
 * Copy Trading Analysis Ops Store — persists pairwise forensic sensitivity
 * policy and saved formal investigations under `pfaas:demo:copy-trading-analysis-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_ANALYSIS_POLICY,
  type AnalysisPolicy,
  type SavedAnalysisRecord,
} from "./copy-trading-analysis-logic";

const policySchema = z.object({
  maxMatchWindowSec: z.number(),
  likelyCorrelationPct: z.number(),
  tightSyncSec: z.number(),
});

const savedSchema = z.object({
  id: z.string(),
  login1: z.string(),
  login2: z.string(),
  traderName1: z.string(),
  traderName2: z.string(),
  scope: z.enum(["third_party", "same_trader"]),
  verdict: z.enum(["likely_copy", "likely_inverse", "borderline", "independent"]),
  copyCorrelationPct: z.number(),
  inverseCorrelationPct: z.number(),
  avgOpenDeltaSec: z.number(),
  analystNote: z.string(),
  actor: z.string(),
  savedAtIso: z.string(),
  escalatedCaseId: z.string().optional(),
});

const storeSchema = z.object({
  policy: policySchema,
  savedInvestigations: z.array(savedSchema),
});

export interface CopyTradingAnalysisOpsState {
  policy: AnalysisPolicy;
  savedInvestigations: SavedAnalysisRecord[];
}

const SLOT = "copy-trading-analysis-ops";

const DEFAULT_STATE: CopyTradingAnalysisOpsState = {
  policy: DEFAULT_ANALYSIS_POLICY,
  savedInvestigations: [],
};

let state: CopyTradingAnalysisOpsState = loadDemoState(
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

function getSnapshot(): CopyTradingAnalysisOpsState {
  return state;
}

export function useCopyTradingAnalysisOpsState(): CopyTradingAnalysisOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateAnalysisPolicy(
  patch: Partial<AnalysisPolicy>,
  actor: string,
): AnalysisPolicy {
  const nextPolicy: AnalysisPolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "copy_analysis.policy.updated",
    entity: "copy_analysis_policy",
    entityId: "default",
    summary: `Updated analysis sensitivity (window=${nextPolicy.maxMatchWindowSec}s, likelyCorr=${nextPolicy.likelyCorrelationPct}%, tightSync=${nextPolicy.tightSyncSec}s).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetAnalysisPolicy(actor: string): AnalysisPolicy {
  state = {
    ...state,
    policy: { ...DEFAULT_ANALYSIS_POLICY },
  };
  recordAudit({
    action: "copy_analysis.policy.reset",
    entity: "copy_analysis_policy",
    entityId: "default",
    summary: "Reset pairwise copy analysis sensitivity to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return state.policy;
}

export function saveForensicInvestigation(
  record: SavedAnalysisRecord,
  actor: string,
): void {
  state = {
    ...state,
    savedInvestigations: [record, ...state.savedInvestigations].slice(0, 50),
  };
  recordAudit({
    action: "copy_analysis.investigation.saved",
    entity: "copy_investigation",
    entityId: record.id,
    summary: `Saved forensic snapshot ${record.login1} ↔ ${record.login2} (${record.verdict}, copy=${record.copyCorrelationPct}%, inv=${record.inverseCorrelationPct}%): ${record.analystNote}`,
    severity:
      record.verdict === "likely_copy" || record.verdict === "likely_inverse"
        ? "warning"
        : "info",
    module: "risk",
    actor,
  });
  emit();
}

export function deleteForensicInvestigation(id: string, actor: string): void {
  const existing = state.savedInvestigations.find((r) => r.id === id);
  if (!existing) return;
  state = {
    ...state,
    savedInvestigations: state.savedInvestigations.filter((r) => r.id !== id),
  };
  recordAudit({
    action: "copy_analysis.investigation.deleted",
    entity: "copy_investigation",
    entityId: id,
    summary: `Deleted saved investigation ${id} (${existing.login1} ↔ ${existing.login2}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function attachInvestigationRiskCase(
  id: string,
  caseId: string,
  actor: string,
): void {
  state = {
    ...state,
    savedInvestigations: state.savedInvestigations.map((r) =>
      r.id === id ? { ...r, escalatedCaseId: caseId } : r,
    ),
  };
  recordAudit({
    action: "copy_analysis.investigation.escalated",
    entity: "risk_case",
    entityId: caseId,
    summary: `Attached risk case ${caseId} to forensic investigation ${id}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}
