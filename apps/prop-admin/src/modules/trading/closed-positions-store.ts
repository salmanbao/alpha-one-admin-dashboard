"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  EMPTY_CLOSED_OPS,
  type ClosedPositionOpsSnapshot,
  type ClosedTradeAuditEntry,
  type ClosedTradeDispute,
  type ComplianceStatus,
} from "@/modules/trading/closed-positions-logic";

/**
 * Shared persistent operational store for Closed Positions post-trade
 * compliance, profit deductions, voiding/approval verdicts, execution slippage
 * disputes, custom tags, and per-trade audit trails.
 *
 * Synced across `?view=closed-positions` and `?view=closed-position-detail`.
 */

const SLOT = "trading-closed-positions-ops";

const auditEntrySchema = z.object({
  id: z.string(),
  tradeId: z.string(),
  action: z.enum([
    "deduct",
    "status",
    "dispute-open",
    "dispute-resolve",
    "bulk-compliance",
    "tag",
    "force-close",
  ]),
  summary: z.string(),
  actor: z.string(),
  at: z.string(),
});

const closedOpsSchema = z.object({
  statusOverrides: z.record(
    z.string(),
    z.object({
      status: z.enum(["pending", "approved", "deducted", "voided", "under-review"]),
      reason: z.string(),
      actor: z.string(),
      updatedAt: z.string(),
    }),
  ),
  deductions: z.record(
    z.string(),
    z.object({
      amountUsd: z.number(),
      ruleClause: z.string(),
      reason: z.string(),
      actor: z.string(),
      appliedAt: z.string(),
    }),
  ),
  disputes: z.record(
    z.string(),
    z.object({
      id: z.string(),
      status: z.enum(["open", "resolved", "rejected"]),
      category: z.enum(["slippage", "requote", "feed-spike", "stop-out"]),
      claimedUsd: z.number(),
      creditedUsd: z.number(),
      summary: z.string(),
      resolutionNote: z.string().optional(),
      openedAt: z.string(),
      resolvedAt: z.string().optional(),
      actor: z.string(),
    }),
  ),
  tags: z.record(z.string(), z.array(z.string())),
  auditTrail: z.record(z.string(), z.array(auditEntrySchema)),
});

const listeners = new Set<() => void>();
let version = 0;

function readStore(): ClosedPositionOpsSnapshot {
  const loaded = loadDemoState(SLOT, closedOpsSchema, EMPTY_CLOSED_OPS);
  return {
    statusOverrides: loaded.statusOverrides ?? {},
    deductions: loaded.deductions ?? {},
    disputes: loaded.disputes ?? {},
    tags: loaded.tags ?? {},
    auditTrail: loaded.auditTrail ?? {},
  };
}

let state: ClosedPositionOpsSnapshot = readStore();

function commit(next: ClosedPositionOpsSnapshot): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function appendAudit(
  current: Record<string, ClosedTradeAuditEntry[]>,
  entries: Array<Omit<ClosedTradeAuditEntry, "id">>,
): Record<string, ClosedTradeAuditEntry[]> {
  const next = { ...current };
  entries.forEach((entry, idx) => {
    const existing = next[entry.tradeId] ?? [];
    const item: ClosedTradeAuditEntry = {
      ...entry,
      id: `${entry.tradeId}-${Date.now()}-${idx}`,
    };
    next[entry.tradeId] = [item, ...existing].slice(0, 25);
  });
  return next;
}

export function getClosedPositionOpsSnapshot(): ClosedPositionOpsSnapshot {
  return state;
}

export function useClosedPositionOpsVersion(): number {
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

export function applyProfitDeduction(input: {
  tradeId: string;
  accountId: string;
  login: string;
  symbol: string;
  amountUsd: number;
  ruleClause: string;
  reason: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const nextDeductions = {
    ...state.deductions,
    [input.tradeId]: {
      amountUsd: input.amountUsd,
      ruleClause: input.ruleClause,
      reason: input.reason.trim(),
      actor: input.actor,
      appliedAt: now,
    },
  };
  const nextOverrides = {
    ...state.statusOverrides,
    [input.tradeId]: {
      status: "deducted" as ComplianceStatus,
      reason: `${input.ruleClause}: ${input.reason.trim()}`,
      actor: input.actor,
      updatedAt: now,
    },
  };

  commit({
    ...state,
    deductions: nextDeductions,
    statusOverrides: nextOverrides,
    auditTrail: appendAudit(state.auditTrail, [
      {
        tradeId: input.tradeId,
        action: "deduct",
        summary: `Deducted $${input.amountUsd.toFixed(2)} (${input.ruleClause}) — ${input.reason.trim()}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  emitLifecycle({
    entity: { kind: "account", id: input.accountId },
    name: "account.balance-adjusted",
    actor: "prop-admin",
    key: `${input.tradeId}:deduct:${input.amountUsd}`,
    payload: {
      tradeId: input.tradeId,
      symbol: input.symbol,
      amountUsd: input.amountUsd,
      ruleClause: input.ruleClause,
      operator: input.actor,
    },
  });

  recordAudit({
    action: "closed_position.deduct_profit",
    entity: "position",
    entityId: input.tradeId,
    module: "trading",
    severity: "warning",
    summary: `Deducted $${input.amountUsd.toFixed(2)} from ${input.symbol} on ${input.login} (${input.ruleClause}) — ${input.reason.trim()}.`,
  });
}

export function setClosedTradeComplianceStatus(input: {
  tradeId: string;
  accountId: string;
  login: string;
  symbol: string;
  status: ComplianceStatus;
  reason: string;
  actor: string;
  clearDeductionIfApproved?: boolean;
}): void {
  const now = new Date().toISOString();
  const nextDeductions = { ...state.deductions };
  if (input.status === "approved" && input.clearDeductionIfApproved) {
    delete nextDeductions[input.tradeId];
  }

  commit({
    ...state,
    deductions: nextDeductions,
    statusOverrides: {
      ...state.statusOverrides,
      [input.tradeId]: {
        status: input.status,
        reason: input.reason.trim(),
        actor: input.actor,
        updatedAt: now,
      },
    },
    auditTrail: appendAudit(state.auditTrail, [
      {
        tradeId: input.tradeId,
        action: "status",
        summary: `Compliance status set to ${input.status} — ${input.reason.trim()}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: `closed_position.status_${input.status}`,
    entity: "position",
    entityId: input.tradeId,
    module: "trading",
    severity: input.status === "voided" ? "warning" : "info",
    summary: `Marked ${input.symbol} (${input.login}) as ${input.status} — ${input.reason.trim()}.`,
  });
}

export function bulkUpdateClosedCompliance(input: {
  trades: Array<{
    tradeId: string;
    accountId: string;
    login: string;
    symbol: string;
    netPnl: number;
  }>;
  mode: "approve" | "void" | "hold";
  reason: string;
  actor: string;
}): void {
  if (input.trades.length === 0) return;
  const now = new Date().toISOString();
  const targetStatus: ComplianceStatus =
    input.mode === "approve"
      ? "approved"
      : input.mode === "void"
        ? "voided"
        : "under-review";

  const nextOverrides = { ...state.statusOverrides };
  const nextDeductions = { ...state.deductions };
  const entries: Array<Omit<ClosedTradeAuditEntry, "id">> = [];

  for (const t of input.trades) {
    nextOverrides[t.tradeId] = {
      status: targetStatus,
      reason: input.reason.trim(),
      actor: input.actor,
      updatedAt: now,
    };
    if (input.mode === "approve") {
      delete nextDeductions[t.tradeId];
    }
    entries.push({
      tradeId: t.tradeId,
      action: "bulk-compliance",
      summary: `Bulk compliance verdict: ${targetStatus} — ${input.reason.trim()}`,
      actor: input.actor,
      at: now,
    });
  }

  commit({
    ...state,
    statusOverrides: nextOverrides,
    deductions: nextDeductions,
    auditTrail: appendAudit(state.auditTrail, entries),
  });

  recordAudit({
    action: `closed_positions.bulk_${input.mode}`,
    entity: "position",
    entityId: `bulk-${input.trades.length}`,
    module: "trading",
    severity: input.mode === "void" ? "warning" : "info",
    summary: `Bulk set ${input.trades.length} closed trade(s) to ${targetStatus} — ${input.reason.trim()}.`,
  });
}

export function logExecutionDispute(input: {
  tradeId: string;
  login: string;
  symbol: string;
  category: ClosedTradeDispute["category"];
  claimedUsd: number;
  summary: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const dispute: ClosedTradeDispute = {
    id: `DSP-${Date.now().toString().slice(-5)}`,
    status: "open",
    category: input.category,
    claimedUsd: input.claimedUsd,
    creditedUsd: 0,
    summary: input.summary.trim(),
    openedAt: now,
    actor: input.actor,
  };

  commit({
    ...state,
    disputes: {
      ...state.disputes,
      [input.tradeId]: dispute,
    },
    auditTrail: appendAudit(state.auditTrail, [
      {
        tradeId: input.tradeId,
        action: "dispute-open",
        summary: `Opened ${input.category} dispute ($${input.claimedUsd.toFixed(2)} claimed) — ${input.summary.trim()}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "closed_position.dispute_opened",
    entity: "position",
    entityId: input.tradeId,
    module: "trading",
    severity: "warning",
    summary: `Opened ${input.category} execution dispute on ${input.symbol} (${input.login}) for $${input.claimedUsd.toFixed(2)} — ${input.summary.trim()}.`,
  });
}

export function resolveExecutionDispute(input: {
  tradeId: string;
  login: string;
  symbol: string;
  outcome: "resolved" | "rejected";
  creditedUsd: number;
  resolutionNote: string;
  actor: string;
}): void {
  const existing = state.disputes[input.tradeId];
  if (!existing) return;
  const now = new Date().toISOString();
  const updated: ClosedTradeDispute = {
    ...existing,
    status: input.outcome,
    creditedUsd: input.outcome === "resolved" ? input.creditedUsd : 0,
    resolutionNote: input.resolutionNote.trim(),
    resolvedAt: now,
  };

  commit({
    ...state,
    disputes: {
      ...state.disputes,
      [input.tradeId]: updated,
    },
    auditTrail: appendAudit(state.auditTrail, [
      {
        tradeId: input.tradeId,
        action: "dispute-resolve",
        summary:
          input.outcome === "resolved"
            ? `Resolved dispute with $${input.creditedUsd.toFixed(2)} slippage credit — ${input.resolutionNote.trim()}`
            : `Rejected execution dispute — ${input.resolutionNote.trim()}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: `closed_position.dispute_${input.outcome}`,
    entity: "position",
    entityId: input.tradeId,
    module: "trading",
    severity: "info",
    summary: `${input.outcome === "resolved" ? `Resolved dispute ($${input.creditedUsd.toFixed(2)} credit)` : "Rejected dispute"} on ${input.symbol} (${input.login}) — ${input.resolutionNote.trim()}.`,
  });
}

export function updateClosedTradeTags(input: {
  tradeId: string;
  symbol: string;
  tags: string[];
  actor: string;
}): void {
  const clean = Array.from(
    new Set(
      input.tags
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length > 0),
    ),
  ).slice(0, 8);
  const now = new Date().toISOString();
  commit({
    ...state,
    tags: {
      ...state.tags,
      [input.tradeId]: clean,
    },
    auditTrail: appendAudit(state.auditTrail, [
      {
        tradeId: input.tradeId,
        action: "tag",
        summary: clean.length > 0 ? `Updated tags: ${clean.join(", ")}` : "Cleared trade tags",
        actor: input.actor,
        at: now,
      },
    ]),
  });
}
