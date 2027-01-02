"use client";

/**
 * Crypto Funding & Wash Audit Ops Store — persists audit thresholds,
 * dispositions, deductions, and Risk Case links under
 * `pfaas:demo:crypto-funding-wash-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_CRYPTO_WASH_POLICY,
  type CryptoAuditOverride,
  type CryptoAuditStatus,
  type CryptoWashAuditPolicy,
} from "./crypto-funding-wash-logic";

const policySchema = z.object({
  washScoreFlagThreshold: z.number(),
  criticalWashThreshold: z.number(),
  maxFundingCreditSharePct: z.number(),
  snipeWindowSec: z.number(),
  deductDisallowedFundingCredits: z.boolean(),
});

const overrideSchema = z.object({
  status: z
    .enum(["clean", "flagged_review", "deducted", "hard_breach", "cleared"])
    .optional(),
  deductedAmountUsd: z.number().optional(),
  note: z.string().optional(),
  actor: z.string().optional(),
  atIso: z.string().optional(),
  escalatedCaseId: z.string().optional(),
});

const storeSchema = z.object({
  policy: policySchema,
  overridesById: z.record(z.string(), overrideSchema),
});

export interface CryptoFundingWashOpsState {
  policy: CryptoWashAuditPolicy;
  overridesById: Record<string, CryptoAuditOverride>;
}

const SLOT = "crypto-funding-wash-ops";

const DEFAULT_STATE: CryptoFundingWashOpsState = {
  policy: DEFAULT_CRYPTO_WASH_POLICY,
  overridesById: {},
};

let state: CryptoFundingWashOpsState = loadDemoState(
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

function getSnapshot(): CryptoFundingWashOpsState {
  return state;
}

export function useCryptoFundingWashOpsState(): CryptoFundingWashOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateCryptoWashPolicy(
  patch: Partial<CryptoWashAuditPolicy>,
  actor: string,
): CryptoWashAuditPolicy {
  const next: CryptoWashAuditPolicy = { ...state.policy, ...patch };
  state = { ...state, policy: next };
  recordAudit({
    action: "crypto_audit.policy.updated",
    entity: "crypto_wash_policy",
    entityId: "default",
    summary: `Updated crypto wash policy (flag>=${next.washScoreFlagThreshold}%, crit>=${next.criticalWashThreshold}%, maxFundingShare=${next.maxFundingCreditSharePct}%, snipe=${next.snipeWindowSec}s).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return next;
}

export function resetCryptoWashPolicy(actor: string): CryptoWashAuditPolicy {
  state = { ...state, policy: DEFAULT_CRYPTO_WASH_POLICY };
  recordAudit({
    action: "crypto_audit.policy.reset",
    entity: "crypto_wash_policy",
    entityId: "default",
    summary: "Reset crypto funding & wash-trade audit policy to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return DEFAULT_CRYPTO_WASH_POLICY;
}

export function setCryptoAuditDisposition(input: {
  recordId: string;
  status: CryptoAuditStatus;
  deductedAmountUsd?: number;
  note: string;
  actor: string;
}): void {
  const prev = state.overridesById[input.recordId] ?? {};
  state = {
    ...state,
    overridesById: {
      ...state.overridesById,
      [input.recordId]: {
        ...prev,
        status: input.status,
        deductedAmountUsd: input.deductedAmountUsd,
        note: input.note.trim(),
        actor: input.actor,
        atIso: new Date().toISOString(),
      },
    },
  };
  recordAudit({
    action: `crypto_audit.disposition.${input.status}`,
    entity: "crypto_funding_audit",
    entityId: input.recordId,
    summary: `Set ${input.recordId} to ${input.status}${input.deductedAmountUsd ? ` ($${input.deductedAmountUsd})` : ""} — ${input.note.trim()}`,
    severity:
      input.status === "hard_breach"
        ? "critical"
        : input.status === "deducted"
          ? "warning"
          : "info",
    module: "risk",
    actor: input.actor,
  });
  emit();
}

export function bulkClearCryptoAudits(
  recordIds: string[],
  note: string,
  actor: string,
): number {
  if (recordIds.length === 0) return 0;
  const atIso = new Date().toISOString();
  const next = { ...state.overridesById };
  for (const id of recordIds) {
    next[id] = {
      ...(next[id] ?? {}),
      status: "cleared",
      note: note.trim(),
      actor,
      atIso,
    };
  }
  state = { ...state, overridesById: next };
  recordAudit({
    action: "crypto_audit.bulk.cleared",
    entity: "crypto_funding_audit",
    entityId: `${recordIds.length}-items`,
    summary: `Bulk cleared ${recordIds.length} crypto audit record(s) — ${note.trim()}`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return recordIds.length;
}

export function reopenCryptoAudit(recordId: string, actor: string): void {
  const prev = state.overridesById[recordId] ?? {};
  state = {
    ...state,
    overridesById: {
      ...state.overridesById,
      [recordId]: {
        ...prev,
        status: "flagged_review",
        note: "Reopened for secondary review",
        actor,
        atIso: new Date().toISOString(),
      },
    },
  };
  recordAudit({
    action: "crypto_audit.reopened",
    entity: "crypto_funding_audit",
    entityId: recordId,
    summary: `Reopened crypto audit record ${recordId}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function attachCryptoAuditRiskCase(
  recordId: string,
  caseId: string,
  actor: string,
): void {
  const prev = state.overridesById[recordId] ?? {};
  state = {
    ...state,
    overridesById: {
      ...state.overridesById,
      [recordId]: {
        ...prev,
        escalatedCaseId: caseId,
        actor,
        atIso: new Date().toISOString(),
      },
    },
  };
  recordAudit({
    action: "crypto_audit.escalated",
    entity: "crypto_funding_audit",
    entityId: recordId,
    summary: `Escalated crypto audit record ${recordId} to Risk Case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}
