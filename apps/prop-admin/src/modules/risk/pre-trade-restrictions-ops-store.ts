"use client";

/**
 * Pre-Trade Restrictions Ops Store — persists Emergency Kill-Switch and
 * Order-Sizing / Stop-Loss / Weekend Pass pre-trade guard policy under
 * `pfaas:demo:pre-trade-restrictions-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
  type PreTradeOrderGuardPolicy,
} from "./pre-trade-restrictions-logic";

const orderGuardSchema = z.object({
  killSwitchActive: z.boolean(),
  killSwitchReason: z.string(),
  killSwitchUpdatedBy: z.string(),
  killSwitchUpdatedAt: z.string().nullable(),
  maxLotFx: z.number(),
  maxLotMetalsIndices: z.number(),
  maxLotCrypto: z.number(),
  maxOpenPositions: z.number(),
  requireStopLossOnEntry: z.boolean(),
  honorWeekendTradingPass: z.boolean(),
});

const storeSchema = z.object({
  orderGuard: orderGuardSchema,
});

export interface PreTradeOpsState {
  orderGuard: PreTradeOrderGuardPolicy;
}

const SLOT = "pre-trade-restrictions-ops";

const DEFAULT_STATE: PreTradeOpsState = {
  orderGuard: DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
};

let state: PreTradeOpsState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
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

function getSnapshot(): PreTradeOpsState {
  return state;
}

export function usePreTradeOpsState(): PreTradeOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateOrderGuardPolicy(
  patch: Partial<PreTradeOrderGuardPolicy>,
  actor: string,
): PreTradeOrderGuardPolicy {
  const next: PreTradeOrderGuardPolicy = {
    ...state.orderGuard,
    ...patch,
  };
  state = { ...state, orderGuard: next };
  recordAudit({
    action: "pre_trade.order_guard.updated",
    entity: "pre_trade_order_guard",
    entityId: "default",
    summary: `Updated order caps (FX=${next.maxLotFx}, Metals/Idx=${next.maxLotMetalsIndices}, Crypto=${next.maxLotCrypto}, maxPos=${next.maxOpenPositions}, SLReq=${next.requireStopLossOnEntry ? "ON" : "OFF"}, honorWeekendPass=${next.honorWeekendTradingPass ? "ON" : "OFF"}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return next;
}

export function setEmergencyKillSwitch(
  active: boolean,
  reason: string,
  actor: string,
): void {
  state = {
    ...state,
    orderGuard: {
      ...state.orderGuard,
      killSwitchActive: active,
      killSwitchReason: reason.trim(),
      killSwitchUpdatedBy: actor,
      killSwitchUpdatedAt: new Date().toISOString(),
    },
  };
  recordAudit({
    action: active
      ? "pre_trade.kill_switch.engaged"
      : "pre_trade.kill_switch.released",
    entity: "pre_trade_kill_switch",
    entityId: "global",
    summary: active
      ? `ENGAGED Emergency Close-Only Kill-Switch — ${reason.trim()}`
      : `RELEASED Emergency Kill-Switch — ${reason.trim() || "Trading resumed"}`,
    severity: active ? "critical" : "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function resetOrderGuardPolicy(actor: string): PreTradeOrderGuardPolicy {
  state = {
    ...state,
    orderGuard: DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
  };
  recordAudit({
    action: "pre_trade.order_guard.reset",
    entity: "pre_trade_order_guard",
    entityId: "default",
    summary: "Reset pre-trade order guard policy to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY;
}
