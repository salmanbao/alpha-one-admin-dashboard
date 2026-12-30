"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { emitLifecycle } from "@pfaas/lifecycle";
import { blockAccount } from "@/modules/trading/account-state-store";
import type {
  ExecutionBook,
  PositionInterventionEntry,
  PositionOpsSnapshot,
} from "@/modules/trading/position-desk-logic";

/**
 * Shared persistent operational store for live open positions (`trading-positions`
 * and `position-detail-live`).
 *
 * Uses the exact same persistence slot (`trading-positions-ops`) so force-closes,
 * partial closes, SL/TP overrides, bulk protective SL enforcement, A-Book/B-Book
 * reroutes, risk escalations, and per-position audit trails persist across reloads
 * and stay 100% synchronized across every trading view.
 */

const SLOT = "trading-positions-ops";

const interventionEntrySchema = z.object({
  id: z.string(),
  positionId: z.string(),
  action: z.enum([
    "brackets",
    "partial-close",
    "book-reroute",
    "flag",
    "force-close",
    "notify",
  ]),
  summary: z.string(),
  actor: z.string(),
  at: z.string(),
});

const posOpsSchema = z.object({
  closed: z.record(
    z.string(),
    z.object({
      closedAt: z.string(),
      closePrice: z.number(),
      reason: z.string(),
      actor: z.string(),
    }),
  ),
  brackets: z.record(
    z.string(),
    z.object({
      sl: z.string(),
      tp: z.string(),
      updatedAt: z.string(),
    }),
  ),
  partialClosedLots: z.record(z.string(), z.number()).optional(),
  bookOverrides: z.record(z.string(), z.enum(["B-Book", "A-Book", "Hybrid"])).optional(),
  riskFlags: z
    .record(
      z.string(),
      z.object({
        reason: z.string(),
        flaggedAt: z.string(),
        actor: z.string(),
      }),
    )
    .optional(),
  auditTrail: z.record(z.string(), z.array(interventionEntrySchema)).optional(),
});

const EMPTY_OPS: PositionOpsSnapshot = {
  closed: {},
  brackets: {},
  partialClosedLots: {},
  bookOverrides: {},
  riskFlags: {},
  auditTrail: {},
};

const listeners = new Set<() => void>();
let version = 0;

function readStore(): PositionOpsSnapshot {
  const loaded = loadDemoState(SLOT, posOpsSchema, EMPTY_OPS);
  return {
    closed: loaded.closed ?? {},
    brackets: loaded.brackets ?? {},
    partialClosedLots: loaded.partialClosedLots ?? {},
    bookOverrides: loaded.bookOverrides ?? {},
    riskFlags: loaded.riskFlags ?? {},
    auditTrail: loaded.auditTrail ?? {},
  };
}

let state: PositionOpsSnapshot = readStore();

function commit(next: PositionOpsSnapshot): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function appendAuditTrail(
  current: Record<string, PositionInterventionEntry[]> | undefined,
  entries: Array<{
    positionId: string;
    action: PositionInterventionEntry["action"];
    summary: string;
    actor: string;
    at: string;
  }>,
): Record<string, PositionInterventionEntry[]> {
  const next: Record<string, PositionInterventionEntry[]> = { ...(current ?? {}) };
  entries.forEach((e, idx) => {
    const existing = next[e.positionId] ?? [];
    const entry: PositionInterventionEntry = {
      id: `${e.positionId}-${Date.now()}-${idx}`,
      positionId: e.positionId,
      action: e.action,
      summary: e.summary,
      actor: e.actor,
      at: e.at,
    };
    next[e.positionId] = [entry, ...existing].slice(0, 20);
  });
  return next;
}

export function getPositionOpsSnapshot(): PositionOpsSnapshot {
  return state;
}

export function usePositionOpsVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    state = readStore();
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}

export function closePositionsAtMarket(input: {
  positions: Array<{
    id: string;
    symbol: string;
    side: "buy" | "sell";
    remainingVolume: number;
    currentPrice: number;
    effectivePnl: number;
    accountId: string;
    login: string;
  }>;
  reason: string;
  actor: string;
  notifyTraders?: boolean;
}): void {
  if (input.positions.length === 0) return;
  const now = new Date().toISOString();
  const nextClosed = { ...state.closed };
  const logEntries: Array<{
    positionId: string;
    action: PositionInterventionEntry["action"];
    summary: string;
    actor: string;
    at: string;
  }> = [];

  for (const p of input.positions) {
    nextClosed[p.id] = {
      closedAt: now,
      closePrice: p.currentPrice,
      reason: input.reason.trim(),
      actor: input.actor,
    };
    logEntries.push({
      positionId: p.id,
      action: "force-close",
      summary: `Force-closed ${p.remainingVolume}L at ${p.currentPrice} — ${input.reason.trim()}`,
      actor: input.actor,
      at: now,
    });
    emitLifecycle({
      entity: { kind: "account", id: p.accountId },
      name: "trade.closed",
      actor: "prop-admin",
      key: `${p.id}:closed`,
      payload: {
        positionId: p.id,
        symbol: p.symbol,
        lots: p.remainingVolume,
        closePrice: p.currentPrice,
        reason: input.reason.trim(),
        operator: input.actor,
      },
    });
  }

  commit({
    ...state,
    closed: nextClosed,
    auditTrail: appendAuditTrail(state.auditTrail, logEntries),
  });

  if (input.positions.length === 1) {
    const p = input.positions[0];
    recordAudit({
      action: "position.close_market",
      entity: "position",
      entityId: p.id,
      module: "trading",
      severity: "warning",
      summary: `Force-closed ${p.side.toUpperCase()} ${p.remainingVolume} ${p.symbol} on ${p.login} at ${p.currentPrice} — ${input.reason.trim()}${input.notifyTraders ? " (trader notified)" : ""}.`,
    });
  } else {
    const symbols = Array.from(new Set(input.positions.map((p) => p.symbol))).join(", ");
    recordAudit({
      action: "positions.bulk_close",
      entity: "position",
      entityId: `bulk-${input.positions.length}`,
      module: "trading",
      severity: "warning",
      summary: `Bulk market-closed ${input.positions.length} open position(s) (${symbols}) — ${input.reason.trim()}${input.notifyTraders ? " (traders notified)" : ""}.`,
    });
  }
}

export function partialClosePosition(input: {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  login: string;
  accountId: string;
  closeLots: number;
  newRemaining: number;
  currentPrice: number;
  reason: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const prevClosed = state.partialClosedLots?.[input.id] ?? 0;
  const totalPartial = Math.round((prevClosed + input.closeLots) * 100) / 100;
  commit({
    ...state,
    partialClosedLots: {
      ...(state.partialClosedLots ?? {}),
      [input.id]: totalPartial,
    },
    auditTrail: appendAuditTrail(state.auditTrail, [
      {
        positionId: input.id,
        action: "partial-close",
        summary: `Partial close ${input.closeLots}L @ ${input.currentPrice} (${input.newRemaining}L left) — ${input.reason.trim()}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "position.partial_close",
    entity: "position",
    entityId: input.id,
    module: "trading",
    severity: "warning",
    summary: `Partially closed ${input.closeLots} lots of ${input.side.toUpperCase()} ${input.symbol} on ${input.login} at ${input.currentPrice} (${input.newRemaining} lots remaining) — ${input.reason.trim()}.`,
  });
}

export function updatePositionBrackets(input: {
  id: string;
  symbol: string;
  login: string;
  sl: string;
  tp: string;
  reason: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const parts = [input.sl && `SL ${input.sl}`, input.tp && `TP ${input.tp}`]
    .filter(Boolean)
    .join(", ");

  commit({
    ...state,
    brackets: {
      ...state.brackets,
      [input.id]: {
        sl: input.sl,
        tp: input.tp,
        updatedAt: now,
      },
    },
    auditTrail: appendAuditTrail(state.auditTrail, [
      {
        positionId: input.id,
        action: "brackets",
        summary: `Set ${parts || "cleared brackets"} — ${input.reason.trim()}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "position.modify_sltp",
    entity: "position",
    entityId: input.id,
    module: "trading",
    severity: "info",
    summary: `Updated ${input.symbol} (${input.login}) brackets to ${parts || "cleared"} — ${input.reason.trim()}.`,
  });
}

export function bulkUpdatePositionBrackets(input: {
  updates: Array<{
    id: string;
    symbol: string;
    login: string;
    sl: string;
    tp: string;
  }>;
  reason: string;
  actor: string;
}): void {
  if (input.updates.length === 0) return;
  const now = new Date().toISOString();
  const nextBrackets = { ...state.brackets };
  const logEntries: Array<{
    positionId: string;
    action: PositionInterventionEntry["action"];
    summary: string;
    actor: string;
    at: string;
  }> = [];

  for (const u of input.updates) {
    nextBrackets[u.id] = {
      sl: u.sl,
      tp: u.tp,
      updatedAt: now,
    };
    const parts = [u.sl && `SL ${u.sl}`, u.tp && `TP ${u.tp}`].filter(Boolean).join(", ");
    logEntries.push({
      positionId: u.id,
      action: "brackets",
      summary: `Bulk protective ${parts} — ${input.reason.trim()}`,
      actor: input.actor,
      at: now,
    });
  }

  commit({
    ...state,
    brackets: nextBrackets,
    auditTrail: appendAuditTrail(state.auditTrail, logEntries),
  });

  recordAudit({
    action: "positions.bulk_enforce_sl",
    entity: "position",
    entityId: `bulk-sl-${input.updates.length}`,
    module: "trading",
    severity: "warning",
    summary: `Enforced protective SL/TP brackets across ${input.updates.length} position(s) — ${input.reason.trim()}.`,
  });
}

export function reroutePositionsBook(input: {
  positions: Array<{ id: string; symbol: string; login: string }>;
  targetBook: ExecutionBook;
  reason: string;
  actor: string;
}): void {
  if (input.positions.length === 0) return;
  const now = new Date().toISOString();
  const nextBooks: Record<string, ExecutionBook> = {
    ...(state.bookOverrides ?? {}),
  };
  const logEntries: Array<{
    positionId: string;
    action: PositionInterventionEntry["action"];
    summary: string;
    actor: string;
    at: string;
  }> = [];

  for (const p of input.positions) {
    nextBooks[p.id] = input.targetBook;
    logEntries.push({
      positionId: p.id,
      action: "book-reroute",
      summary: `Routed to ${input.targetBook} — ${input.reason.trim()}`,
      actor: input.actor,
      at: now,
    });
  }
  commit({
    ...state,
    bookOverrides: nextBooks,
    auditTrail: appendAuditTrail(state.auditTrail, logEntries),
  });

  recordAudit({
    action: "positions.reroute_book",
    entity: "position",
    entityId:
      input.positions.length === 1
        ? input.positions[0].id
        : `bulk-${input.positions.length}`,
    module: "trading",
    severity: "info",
    summary: `Rerouted ${input.positions.length} position(s) to ${input.targetBook} — ${input.reason.trim()}.`,
  });
}

export function setPositionRiskFlag(input: {
  id: string;
  symbol: string;
  login: string;
  flagged: boolean;
  reason: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const nextFlags = { ...(state.riskFlags ?? {}) };
  if (input.flagged) {
    nextFlags[input.id] = {
      reason: input.reason.trim(),
      flaggedAt: now,
      actor: input.actor,
    };
  } else {
    delete nextFlags[input.id];
  }
  commit({
    ...state,
    riskFlags: nextFlags,
    auditTrail: appendAuditTrail(state.auditTrail, [
      {
        positionId: input.id,
        action: "flag",
        summary: input.flagged
          ? `Flagged for risk review — ${input.reason.trim()}`
          : `Cleared risk flag — ${input.reason.trim()}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: input.flagged ? "position.flag_risk" : "position.clear_risk_flag",
    entity: "position",
    entityId: input.id,
    module: "trading",
    severity: input.flagged ? "warning" : "info",
    summary: input.flagged
      ? `Flagged ${input.symbol} (${input.login}) for risk desk review — ${input.reason.trim()}.`
      : `Cleared risk flag on ${input.symbol} (${input.login}) — ${input.reason.trim()}.`,
  });
}

export function logPositionNotification(input: {
  id: string;
  symbol: string;
  login: string;
  traderName: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  commit({
    ...state,
    auditTrail: appendAuditTrail(state.auditTrail, [
      {
        positionId: input.id,
        action: "notify",
        summary: `Sent margin/risk alert to ${input.traderName}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });
  recordAudit({
    action: "position.notify_trader",
    entity: "position",
    entityId: input.id,
    module: "trading",
    summary: `Sent margin/risk alert to ${input.traderName} on ${input.symbol} (${input.login}).`,
  });
}

export function flattenAndLockAccount(input: {
  accountId: string;
  login: string;
  openAccountPositions: Array<{
    id: string;
    symbol: string;
    side: "buy" | "sell";
    remainingVolume: number;
    currentPrice: number;
    effectivePnl: number;
    accountId: string;
    login: string;
  }>;
  reason: string;
  actor: string;
}): void {
  if (input.openAccountPositions.length > 0) {
    closePositionsAtMarket({
      positions: input.openAccountPositions,
      reason: `Account flatten & lock: ${input.reason.trim()}`,
      actor: input.actor,
      notifyTraders: true,
    });
  }
  blockAccount(input.accountId, input.login, input.reason.trim());
}
