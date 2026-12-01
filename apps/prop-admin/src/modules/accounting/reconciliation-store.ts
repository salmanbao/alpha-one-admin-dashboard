"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import type { Transaction } from "@/lib/platform/mock-data";

export interface ReconciledRecord {
  txnId: string;
  reference: string;
  bankStatementRef: string;
  reconciledAt: string;
  reconciledBy: string;
}

const schema = z.object({
  records: z.record(
    z.string(),
    z.object({
      txnId: z.string(),
      reference: z.string(),
      bankStatementRef: z.string(),
      reconciledAt: z.string(),
      reconciledBy: z.string(),
    }),
  ),
});

const SLOT = "accounting-reconciliation";
let state = loadDemoState<{ records: Record<string, ReconciledRecord> }>(SLOT, schema, { records: {} });
const listeners = new Set<() => void>();
let version = 0;

function notify() {
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function useReconciliationVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}

export function effectiveTransactionStatus(t: Pick<Transaction, "id" | "status">): Transaction["status"] {
  if (state.records[t.id]) return "reconciled";
  return t.status;
}

export function getReconciliationRecord(txnId: string): ReconciledRecord | null {
  return state.records[txnId] ?? null;
}

export function reconcileTransactions(
  items: Array<Pick<Transaction, "id" | "reference" | "amount" | "currency">>,
  bankStatementRef: string,
  actor: string,
): number {
  if (items.length === 0) return 0;
  const now = new Date().toISOString();
  const next = { ...state.records };
  let count = 0;
  for (const item of items) {
    if (next[item.id]) continue;
    next[item.id] = {
      txnId: item.id,
      reference: item.reference,
      bankStatementRef: bankStatementRef.trim() || `STMT-${now.slice(0, 10)}-${item.reference}`,
      reconciledAt: now,
      reconciledBy: actor,
    };
    count += 1;
  }
  if (count === 0) return 0;
  state = { records: next };
  notify();

  recordAudit({
    action: count === 1 ? "Reconciled ledger transaction" : "Bulk reconciled ledger transactions",
    entity: "accounting",
    entityId: count === 1 ? items[0].reference : `batch-${count}`,
    summary:
      count === 1
        ? `${items[0].reference} matched to ${next[items[0].id].bankStatementRef} by ${actor}`
        : `${count} transactions matched to bank ref "${bankStatementRef.trim() || "AUTO-BATCH"}" by ${actor}`,
    severity: "info",
  });
  return count;
}

export function unreconcileTransaction(txnId: string, reference: string, actor: string): void {
  if (!state.records[txnId]) return;
  const next = { ...state.records };
  delete next[txnId];
  state = { records: next };
  notify();

  recordAudit({
    action: "Reopened reconciled transaction",
    entity: "accounting",
    entityId: reference,
    summary: `${reference} returned to pending reconciliation queue by ${actor}`,
    severity: "warning",
  });
}
