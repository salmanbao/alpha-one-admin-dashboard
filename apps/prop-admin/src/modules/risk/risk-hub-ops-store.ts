"use client";

/**
 * Risk Hub Ops Store — persists emergency dealing-desk circuit breakers,
 * pinned favorite risk desks, and the operator override audit history under
 * `pfaas:demo:risk-hub-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_RISK_HUB_EMERGENCY,
  type DealingDeskMode,
  type RiskHubAuditItem,
  type RiskHubEmergencyControls,
} from "./risk-hub-logic";

const emergencySchema = z.object({
  dealingMode: z.enum(["standard", "a_book_hedge", "close_only"]),
  newsEmbargoLock: z.boolean(),
  payoutAutoHold: z.boolean(),
  lastReason: z.string(),
  updatedBy: z.string(),
  updatedAtIso: z.string().nullable(),
});

const auditItemSchema = z.object({
  id: z.string(),
  action: z.string(),
  detail: z.string(),
  actor: z.string(),
  atIso: z.string(),
});

const storeSchema = z.object({
  emergency: emergencySchema,
  pinnedViewIds: z.array(z.string()),
  auditHistory: z.array(auditItemSchema),
});

export interface RiskHubOpsState {
  emergency: RiskHubEmergencyControls;
  pinnedViewIds: string[];
  auditHistory: RiskHubAuditItem[];
}

const SLOT = "risk-hub-ops";
const DEFAULT_PINNED = [
  "pre-payout-audit",
  "near-breach-radar",
  "aml-alerts",
];

const DEFAULT_STATE: RiskHubOpsState = {
  emergency: DEFAULT_RISK_HUB_EMERGENCY,
  pinnedViewIds: DEFAULT_PINNED,
  auditHistory: [],
};

let state: RiskHubOpsState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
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

function getSnapshot(): RiskHubOpsState {
  return state;
}

export function useRiskHubOpsState(): RiskHubOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateRiskHubEmergencyControls(
  patch: {
    dealingMode: DealingDeskMode;
    newsEmbargoLock: boolean;
    payoutAutoHold: boolean;
  },
  reason: string,
  actor: string,
): RiskHubEmergencyControls {
  const atIso = new Date().toISOString();
  const trimmedReason = reason.trim();
  const nextEmergency: RiskHubEmergencyControls = {
    dealingMode: patch.dealingMode,
    newsEmbargoLock: patch.newsEmbargoLock,
    payoutAutoHold: patch.payoutAutoHold,
    lastReason: trimmedReason,
    updatedBy: actor,
    updatedAtIso: atIso,
  };
  const detail = `mode=${patch.dealingMode}, newsLock=${patch.newsEmbargoLock ? "ON" : "OFF"}, payoutAutoHold=${patch.payoutAutoHold ? "ON" : "OFF"} — ${trimmedReason}`;
  const auditItem: RiskHubAuditItem = {
    id: `rh-aud-${Date.now()}`,
    action: "risk_hub.emergency_controls.updated",
    detail,
    actor,
    atIso,
  };

  state = {
    ...state,
    emergency: nextEmergency,
    auditHistory: [auditItem, ...state.auditHistory].slice(0, 25),
  };

  recordAudit({
    action: "risk_hub.emergency_controls.updated",
    entity: "risk_hub_controls",
    entityId: "global",
    summary: `Updated emergency dealing controls: ${detail}`,
    severity:
      patch.dealingMode === "close_only" || patch.payoutAutoHold
        ? "warning"
        : "info",
    module: "risk",
    actor,
  });

  emit();
  return nextEmergency;
}

export function togglePinnedRiskDesk(viewId: string, actor: string): string[] {
  const exists = state.pinnedViewIds.includes(viewId);
  const nextPinned = exists
    ? state.pinnedViewIds.filter((id) => id !== viewId)
    : [...state.pinnedViewIds, viewId];

  state = {
    ...state,
    pinnedViewIds: nextPinned,
  };

  recordAudit({
    action: exists ? "risk_hub.desk.unpinned" : "risk_hub.desk.pinned",
    entity: "risk_hub_desk",
    entityId: viewId,
    summary: `${exists ? "Unpinned" : "Pinned"} risk desk ${viewId}.`,
    severity: "info",
    module: "risk",
    actor,
  });

  emit();
  return nextPinned;
}

export function resetRiskHubOps(): void {
  state = { ...DEFAULT_STATE };
  emit();
}
