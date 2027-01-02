"use client";

/**
 * Weekend Trades Ops Store — persists weekend window & exemption policy,
 * close-reason edits, adjudication dispositions, force-flattens, soft-deletes,
 * and Risk Case links under `pfaas:demo:weekend-trades-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_WEEKEND_POLICY,
  type WeekendCloseReason,
  type WeekendPolicyConfig,
  type WeekendTradeOverride,
  type WeekendTradeStatus,
} from "./weekend-trades-logic";

const policySchema = z.object({
  fridayCutoffUtcHour: z.number(),
  sundayReopenUtcHour: z.number(),
  exemptCrypto24x7: z.boolean(),
  exemptWeekendAddonHolders: z.boolean(),
  exemptEvaluationPhases: z.boolean(),
});

const overrideSchema = z.object({
  status: z
    .enum(["pending", "exempt_pass", "waived", "profit_deducted", "hard_breach"])
    .optional(),
  closeReason: z.enum(["TP", "SL", "Manual", "System"]).optional(),
  note: z.string().optional(),
  actor: z.string().optional(),
  atIso: z.string().optional(),
  escalatedCaseId: z.string().optional(),
  deleted: z.boolean().optional(),
  forceFlattened: z.boolean().optional(),
});

const storeSchema = z.object({
  policy: policySchema,
  overridesByTradeId: z.record(z.string(), overrideSchema),
});

export interface WeekendTradesOpsState {
  policy: WeekendPolicyConfig;
  overridesByTradeId: Record<string, WeekendTradeOverride>;
}

const SLOT = "weekend-trades-ops";

const DEFAULT_STATE: WeekendTradesOpsState = {
  policy: DEFAULT_WEEKEND_POLICY,
  overridesByTradeId: {},
};

let state: WeekendTradesOpsState = loadDemoState(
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

function getSnapshot(): WeekendTradesOpsState {
  return state;
}

export function useWeekendTradesOpsState(): WeekendTradesOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateWeekendPolicy(
  patch: Partial<WeekendPolicyConfig>,
  actor: string,
): WeekendPolicyConfig {
  const nextPolicy: WeekendPolicyConfig = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "weekend_trades.policy.updated",
    entity: "weekend_policy",
    entityId: "default",
    summary: `Updated weekend policy (Fri ${nextPolicy.fridayCutoffUtcHour}:00 UTC → Sun ${nextPolicy.sundayReopenUtcHour}:00 UTC, crypto24x7=${nextPolicy.exemptCrypto24x7 ? "ON" : "OFF"}, addonPass=${nextPolicy.exemptWeekendAddonHolders ? "ON" : "OFF"}, evalExempt=${nextPolicy.exemptEvaluationPhases ? "ON" : "OFF"}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetWeekendPolicy(actor: string): WeekendPolicyConfig {
  state = {
    ...state,
    policy: DEFAULT_WEEKEND_POLICY,
  };
  recordAudit({
    action: "weekend_trades.policy.reset",
    entity: "weekend_policy",
    entityId: "default",
    summary: "Reset weekend window and exemption policy to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return DEFAULT_WEEKEND_POLICY;
}

export function saveWeekendTradeCloseReason(
  tradeId: string,
  closeReason: WeekendCloseReason,
  actor: string,
): void {
  const prev = state.overridesByTradeId[tradeId] ?? {};
  state = {
    ...state,
    overridesByTradeId: {
      ...state.overridesByTradeId,
      [tradeId]: {
        ...prev,
        closeReason,
        actor,
        atIso: new Date().toISOString(),
      },
    },
  };
  recordAudit({
    action: "weekend_trades.close_reason.updated",
    entity: "weekend_trade",
    entityId: tradeId,
    summary: `Updated close reason for ${tradeId} to ${closeReason}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function setWeekendTradeDisposition(input: {
  tradeId: string;
  status: WeekendTradeStatus;
  note: string;
  actor: string;
  forceFlattened?: boolean;
}): void {
  const { tradeId, status, note, actor, forceFlattened } = input;
  const prev = state.overridesByTradeId[tradeId] ?? {};
  const atIso = new Date().toISOString();
  state = {
    ...state,
    overridesByTradeId: {
      ...state.overridesByTradeId,
      [tradeId]: {
        ...prev,
        status,
        note: note.trim(),
        actor,
        atIso,
        ...(forceFlattened ? { forceFlattened: true, closeReason: "System" as const } : {}),
      },
    },
  };
  recordAudit({
    action: `weekend_trades.disposition.${status}`,
    entity: "weekend_trade",
    entityId: tradeId,
    summary: `Marked ${tradeId} as ${status}${forceFlattened ? " (force-flattened)" : ""} — ${note.trim()}`,
    severity:
      status === "hard_breach"
        ? "critical"
        : status === "profit_deducted"
          ? "warning"
          : "info",
    module: "risk",
    actor,
  });
  emit();
}

export function bulkSetWeekendTradeStatus(input: {
  tradeIds: string[];
  status: WeekendTradeStatus;
  note: string;
  actor: string;
}): number {
  const { tradeIds, status, note, actor } = input;
  if (tradeIds.length === 0) return 0;
  const atIso = new Date().toISOString();
  const nextOverrides = { ...state.overridesByTradeId };
  for (const tradeId of tradeIds) {
    const prev = nextOverrides[tradeId] ?? {};
    nextOverrides[tradeId] = {
      ...prev,
      status,
      note: note.trim(),
      actor,
      atIso,
    };
  }
  state = {
    ...state,
    overridesByTradeId: nextOverrides,
  };
  recordAudit({
    action: `weekend_trades.bulk.${status}`,
    entity: "weekend_trade",
    entityId: `${tradeIds.length}-items`,
    summary: `Bulk marked ${tradeIds.length} weekend trade(s) as ${status} — ${note.trim()}`,
    severity: status === "hard_breach" ? "critical" : "info",
    module: "risk",
    actor,
  });
  emit();
  return tradeIds.length;
}

export function reopenWeekendTrade(tradeId: string, actor: string): void {
  const prev = state.overridesByTradeId[tradeId] ?? {};
  const atIso = new Date().toISOString();
  state = {
    ...state,
    overridesByTradeId: {
      ...state.overridesByTradeId,
      [tradeId]: {
        ...prev,
        status: "pending",
        note: "Reopened to pending review",
        actor,
        atIso,
      },
    },
  };
  recordAudit({
    action: "weekend_trades.reopened",
    entity: "weekend_trade",
    entityId: tradeId,
    summary: `Reopened ${tradeId} to pending review.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function deleteWeekendTrade(tradeId: string, actor: string): void {
  const prev = state.overridesByTradeId[tradeId] ?? {};
  const atIso = new Date().toISOString();
  state = {
    ...state,
    overridesByTradeId: {
      ...state.overridesByTradeId,
      [tradeId]: {
        ...prev,
        deleted: true,
        actor,
        atIso,
      },
    },
  };
  recordAudit({
    action: "weekend_trades.deleted",
    entity: "weekend_trade",
    entityId: tradeId,
    summary: `Soft-deleted weekend trade monitoring entry ${tradeId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function bulkDeleteWeekendTrades(
  tradeIds: string[],
  actor: string,
): number {
  if (tradeIds.length === 0) return 0;
  const atIso = new Date().toISOString();
  const nextOverrides = { ...state.overridesByTradeId };
  for (const tradeId of tradeIds) {
    const prev = nextOverrides[tradeId] ?? {};
    nextOverrides[tradeId] = {
      ...prev,
      deleted: true,
      actor,
      atIso,
    };
  }
  state = {
    ...state,
    overridesByTradeId: nextOverrides,
  };
  recordAudit({
    action: "weekend_trades.bulk.deleted",
    entity: "weekend_trade",
    entityId: `${tradeIds.length}-items`,
    summary: `Soft-deleted ${tradeIds.length} weekend trade monitoring entries.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
  return tradeIds.length;
}

export function attachWeekendTradeRiskCase(
  tradeId: string,
  caseId: string,
  actor: string,
): void {
  const prev = state.overridesByTradeId[tradeId] ?? {};
  state = {
    ...state,
    overridesByTradeId: {
      ...state.overridesByTradeId,
      [tradeId]: {
        ...prev,
        escalatedCaseId: caseId,
        actor,
        atIso: new Date().toISOString(),
      },
    },
  };
  recordAudit({
    action: "weekend_trades.escalated",
    entity: "weekend_trade",
    entityId: tradeId,
    summary: `Escalated ${tradeId} to Risk Case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}
