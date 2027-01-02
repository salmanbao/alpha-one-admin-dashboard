"use client";

/**
 * Trading Events Ops Store — persists 5-category detection rules, shadow-mode
 * global toggle, custom rules, and violation adjudications under
 * `pfaas:demo:trading-events-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import type {
  EnhancedTradingEventRule,
  ViolationOverride,
} from "./trading-events-logic";

const ruleSchema = z.object({
  id: z.string(),
  type: z.enum(["news", "copy", "inverse", "weekend", "tick-scalping"]),
  name: z.string(),
  description: z.string(),
  symbol: z.string(),
  severity: z.enum(["warning", "critical"]),
  enforcement: z.enum([
    "notify_warn",
    "flag_review",
    "soft_deduct",
    "hard_breach",
  ]),
  phaseScope: z.enum(["all", "funded-only", "evaluation-only"]),
  strikeThreshold: z.number(),
  exemptAddonHolders: z.boolean(),
  thresholdValue: z.number(),
  thresholdUnit: z.string(),
  active: z.boolean(),
  isCustom: z.boolean().optional(),
});

const violationOverrideSchema = z.object({
  status: z.enum(["pending", "forgiven", "profit_deducted", "hard_breach"]),
  note: z.string(),
  actor: z.string(),
  atIso: z.string(),
  escalatedCaseId: z.string().optional(),
});

const storeSchema = z.object({
  shadowMode: z.boolean(),
  ruleOverridesById: z.record(z.string(), ruleSchema.partial()),
  customRules: z.array(ruleSchema),
  deletedRuleIds: z.array(z.string()),
  violationOverridesById: z.record(z.string(), violationOverrideSchema),
});

export interface TradingEventsOpsState {
  shadowMode: boolean;
  ruleOverridesById: Record<string, Partial<EnhancedTradingEventRule>>;
  customRules: EnhancedTradingEventRule[];
  deletedRuleIds: string[];
  violationOverridesById: Record<string, ViolationOverride>;
}

const SLOT = "trading-events-ops";

const DEFAULT_STATE: TradingEventsOpsState = {
  shadowMode: false,
  ruleOverridesById: {},
  customRules: [],
  deletedRuleIds: [],
  violationOverridesById: {},
};

let state: TradingEventsOpsState = loadDemoState(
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

function getSnapshot(): TradingEventsOpsState {
  return state;
}

export function useTradingEventsOpsState(): TradingEventsOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function setEngineShadowMode(enabled: boolean, actor: string): void {
  state = {
    ...state,
    shadowMode: enabled,
  };
  recordAudit({
    action: enabled
      ? "trading_events.shadow_mode.enabled"
      : "trading_events.shadow_mode.disabled",
    entity: "trading_event_engine",
    entityId: "global",
    summary: enabled
      ? "Enabled global Dry-Run Shadow Mode — rules log violations without auto-enforcement."
      : "Restored Live Enforcement on trading event detection rules.",
    severity: enabled ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
}

export function saveEventRule(
  rule: EnhancedTradingEventRule,
  actor: string,
): void {
  state = {
    ...state,
    ruleOverridesById: {
      ...state.ruleOverridesById,
      [rule.id]: { ...rule },
    },
  };
  recordAudit({
    action: "trading_events.rule.saved",
    entity: "trading-event-rule",
    entityId: rule.id,
    summary: `Saved "${rule.name}" (${rule.type}, ${rule.phaseScope}, ${rule.thresholdValue}${rule.thresholdUnit}, ${rule.enforcement}, strikes=${rule.strikeThreshold}).`,
    severity: rule.severity === "critical" ? "warning" : "info",
    module: "risk",
    actor,
  });
  emit();
}

export function createCustomEventRule(
  rule: EnhancedTradingEventRule,
  actor: string,
): void {
  state = {
    ...state,
    customRules: [{ ...rule, isCustom: true }, ...state.customRules],
  };
  recordAudit({
    action: "trading_events.rule.created",
    entity: "trading-event-rule",
    entityId: rule.id,
    summary: `Created custom ${rule.type} rule "${rule.name}" (${rule.enforcement}, ${rule.thresholdValue}${rule.thresholdUnit}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function deleteCustomEventRule(
  ruleId: string,
  ruleName: string,
  actor: string,
): void {
  const nextOverrides = { ...state.ruleOverridesById };
  delete nextOverrides[ruleId];
  state = {
    ...state,
    customRules: state.customRules.filter((r) => r.id !== ruleId),
    deletedRuleIds: state.deletedRuleIds.includes(ruleId)
      ? state.deletedRuleIds
      : [...state.deletedRuleIds, ruleId],
    ruleOverridesById: nextOverrides,
  };
  recordAudit({
    action: "trading_events.rule.deleted",
    entity: "trading-event-rule",
    entityId: ruleId,
    summary: `Deleted rule "${ruleName}" (${ruleId}).`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function toggleEventRuleActive(
  ruleId: string,
  ruleName: string,
  active: boolean,
  actor: string,
): void {
  const prev = state.ruleOverridesById[ruleId] ?? {};
  state = {
    ...state,
    ruleOverridesById: {
      ...state.ruleOverridesById,
      [ruleId]: { ...prev, active },
    },
  };
  recordAudit({
    action: active
      ? "trading_events.rule.enabled"
      : "trading_events.rule.disabled",
    entity: "trading-event-rule",
    entityId: ruleId,
    summary: `"${ruleName}" set ${active ? "active" : "inactive"}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function recordViolationDisposition(
  violationId: string,
  summaryLabel: string,
  override: ViolationOverride,
  actor: string,
): void {
  const existing = state.violationOverridesById[violationId];
  state = {
    ...state,
    violationOverridesById: {
      ...state.violationOverridesById,
      [violationId]: {
        ...override,
        escalatedCaseId: override.escalatedCaseId ?? existing?.escalatedCaseId,
      },
    },
  };
  recordAudit({
    action: `trading_events.violation.${override.status}`,
    entity: "trading-violation",
    entityId: violationId,
    summary: `${override.status.replace("_", " ")} on ${summaryLabel}: ${override.note}`,
    severity: override.status === "hard_breach" ? "critical" : "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function reopenViolation(violationId: string, actor: string): void {
  const existing = state.violationOverridesById[violationId];
  const next = { ...state.violationOverridesById };
  if (existing?.escalatedCaseId) {
    next[violationId] = {
      status: "pending",
      note: `Reopened by ${actor}`,
      actor,
      atIso: new Date().toISOString(),
      escalatedCaseId: existing.escalatedCaseId,
    };
  } else {
    delete next[violationId];
  }
  state = {
    ...state,
    violationOverridesById: next,
  };
  recordAudit({
    action: "trading_events.violation.reopened",
    entity: "trading-violation",
    entityId: violationId,
    summary: `Reopened violation ${violationId} back to pending queue.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function attachViolationRiskCase(
  violationId: string,
  caseId: string,
  actor: string,
): void {
  const existing = state.violationOverridesById[violationId];
  state = {
    ...state,
    violationOverridesById: {
      ...state.violationOverridesById,
      [violationId]: {
        status: existing?.status ?? "pending",
        note: existing?.note ?? `Escalated to ${caseId}`,
        actor: existing?.actor ?? actor,
        atIso: existing?.atIso ?? new Date().toISOString(),
        escalatedCaseId: caseId,
      },
    },
  };
  recordAudit({
    action: "trading_events.violation.escalated",
    entity: "risk_case",
    entityId: caseId,
    summary: `Escalated violation ${violationId} to risk case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}
