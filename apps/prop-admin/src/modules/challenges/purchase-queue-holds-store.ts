"use client";

/**
 * Purchase Queue Holds Store — persists compliance & risk holds placed on
 * purchase orders under `pfaas:demo:purchase-queue-holds`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import type { PurchaseHoldRecord } from "@/modules/challenges/purchase-queue-logic";

const holdSchema: z.ZodType<PurchaseHoldRecord> = z.object({
  orderId: z.string(),
  reason: z.string(),
  heldBy: z.string(),
  heldAt: z.string(),
});

const storeSchema = z.object({
  holdsByOrderId: z.record(z.string(), holdSchema),
});

export interface PurchaseQueueHoldsState {
  holdsByOrderId: Record<string, PurchaseHoldRecord>;
}

const SLOT = "purchase-queue-holds";
const DEFAULT_STATE: PurchaseQueueHoldsState = {
  holdsByOrderId: {},
};

let state: PurchaseQueueHoldsState = loadDemoState(
  SLOT,
  storeSchema,
  DEFAULT_STATE,
);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function placePurchaseOnHold(
  orderId: string,
  traderName: string,
  reason: string,
  actor: string,
): void {
  const rec: PurchaseHoldRecord = {
    orderId,
    reason: reason.trim(),
    heldBy: actor,
    heldAt: new Date().toISOString(),
  };
  state = {
    ...state,
    holdsByOrderId: { ...state.holdsByOrderId, [orderId]: rec },
  };
  recordAudit({
    action: "purchase.hold.placed",
    entity: "purchase",
    entityId: orderId,
    summary: `Placed #${orderId} (${traderName}) on compliance hold: ${rec.reason} (by ${actor})`,
    severity: "warning",
    module: "challenges",
  });
  emit();
}

export function releasePurchaseHold(
  orderId: string,
  traderName: string,
  actor: string,
): void {
  if (!state.holdsByOrderId[orderId]) return;
  const next = { ...state.holdsByOrderId };
  delete next[orderId];
  state = { ...state, holdsByOrderId: next };
  recordAudit({
    action: "purchase.hold.released",
    entity: "purchase",
    entityId: orderId,
    summary: `Released compliance hold on #${orderId} (${traderName}) (by ${actor})`,
    severity: "info",
    module: "challenges",
  });
  emit();
}

export function bulkPlacePurchasesOnHold(
  items: Array<{ orderId: string; traderName: string }>,
  reason: string,
  actor: string,
): void {
  if (items.length === 0) return;
  const nowIso = new Date().toISOString();
  const next = { ...state.holdsByOrderId };
  for (const item of items) {
    next[item.orderId] = {
      orderId: item.orderId,
      reason: reason.trim(),
      heldBy: actor,
      heldAt: nowIso,
    };
  }
  state = { ...state, holdsByOrderId: next };
  recordAudit({
    action: "purchase.bulk.hold_placed",
    entity: "purchase",
    entityId: "bulk",
    summary: `Placed ${items.length} purchase orders on compliance hold: ${reason.trim()} (by ${actor})`,
    severity: "warning",
    module: "challenges",
  });
  emit();
}

export function usePurchaseQueueHoldsState(): PurchaseQueueHoldsState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => DEFAULT_STATE,
  );
}
