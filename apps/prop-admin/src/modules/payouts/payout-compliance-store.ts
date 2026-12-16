"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { getTenantPayouts } from "@/lib/platform/mock-data";
import { recordAudit } from "@/lib/audit";
import { emitLifecycle } from "@pfaas/lifecycle";

const SLOT = "payout-compliance-ops";

export type ReversalReason =
  | "chargeback"
  | "post-payout-arbitrage"
  | "bank-return"
  | "kyc-mismatch";

export type ReversalStatus = "initiated" | "disputed" | "recovered";

export interface ComplianceSignoff {
  status: "approved" | "flagged";
  officer: string;
  note: string;
  packetRef: string;
  signedAt: string;
}

export interface PayoutReversalCase {
  id: string;
  tenantId: string;
  reference: string;
  traderId: string;
  traderName: string;
  accountId?: string;
  amount: number;
  currency: string;
  method: string;
  reason: ReversalReason;
  status: ReversalStatus;
  freezeAccount: boolean;
  note: string;
  createdAt: string;
  updatedAt: string;
  actor: string;
}

const schema = z.object({
  signoffs: z.record(
    z.string(),
    z.object({
      status: z.enum(["approved", "flagged"]),
      officer: z.string(),
      note: z.string(),
      packetRef: z.string(),
      signedAt: z.string(),
    }),
  ),
  reversals: z.record(
    z.string(),
    z.object({
      id: z.string(),
      tenantId: z.string(),
      reference: z.string(),
      traderId: z.string(),
      traderName: z.string(),
      accountId: z.string().optional(),
      amount: z.number(),
      currency: z.string(),
      method: z.string(),
      reason: z.enum(["chargeback", "post-payout-arbitrage", "bank-return", "kyc-mismatch"]),
      status: z.enum(["initiated", "disputed", "recovered"]),
      freezeAccount: z.boolean(),
      note: z.string(),
      createdAt: z.string(),
      updatedAt: z.string(),
      actor: z.string(),
    }),
  ),
});

type PersistedComplianceOps = z.infer<typeof schema>;

const state: PersistedComplianceOps = loadDemoState(SLOT, schema, {
  signoffs: {},
  reversals: {},
});

const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function usePayoutComplianceVersion(): number {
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

export function getComplianceSignoff(reference: string): ComplianceSignoff | undefined {
  return state.signoffs[reference];
}

export function recordComplianceSignoff(
  reference: string,
  input: {
    status: "approved" | "flagged";
    officer: string;
    note: string;
    traderName: string;
    amount: number;
    currency: string;
  },
): ComplianceSignoff {
  const entry: ComplianceSignoff = {
    status: input.status,
    officer: input.officer,
    note: input.note.trim(),
    packetRef: `SOX-${reference.replace(/[^A-Z0-9]/gi, "").slice(-6)}-${new Date().getFullYear()}`,
    signedAt: new Date().toISOString(),
  };
  state.signoffs[reference] = entry;
  recordAudit({
    action:
      input.status === "approved"
        ? "Compliance sign-off recorded"
        : "Payout flagged during compliance audit",
    entity: "payout",
    entityId: reference,
    summary: `${input.traderName} (${input.amount} ${input.currency}) — ${entry.packetRef} by ${input.officer}${entry.note ? `: ${entry.note}` : ""}`,
    severity: input.status === "flagged" ? "warning" : "info",
  });
  emit();
  return entry;
}

function buildSeededReversals(tenantId: string): PayoutReversalCase[] {
  const tenantPayouts = getTenantPayouts(tenantId);
  const paid = tenantPayouts.filter((p) => p.status === "paid" || p.status === "approved");
  const first = paid[0] ?? tenantPayouts[0];
  const second = paid[1] ?? tenantPayouts[1];
  const rows: PayoutReversalCase[] = [];

  if (first) {
    rows.push({
      id: `REV-${tenantId}-9012`,
      tenantId,
      reference: first.reference,
      traderId: first.traderId,
      traderName: first.traderName,
      accountId: first.accountId,
      amount: first.amount,
      currency: first.currency,
      method: first.method,
      reason: "bank-return",
      status: "recovered",
      freezeAccount: false,
      note: "ACH/SEPA beneficiary IBAN mismatch returned by settlement rail; funds recovered to operating treasury.",
      createdAt: new Date(Date.now() - 9 * 86400_000).toISOString(),
      updatedAt: new Date(Date.now() - 5 * 86400_000).toISOString(),
      actor: "compliance-lead",
    });
  }

  if (second) {
    rows.push({
      id: `REV-${tenantId}-9044`,
      tenantId,
      reference: second.reference,
      traderId: second.traderId,
      traderName: second.traderName,
      accountId: second.accountId,
      amount: Math.round(second.amount * 0.5),
      currency: second.currency,
      method: second.method,
      reason: "post-payout-arbitrage",
      status: "disputed",
      freezeAccount: true,
      note: "Post-disbursement cross-account latency fill pattern detected; partial clawback notice issued.",
      createdAt: new Date(Date.now() - 3 * 86400_000).toISOString(),
      updatedAt: new Date(Date.now() - 1 * 86400_000).toISOString(),
      actor: "risk-director",
    });
  }

  return rows;
}

export function getTenantReversals(tenantId: string): PayoutReversalCase[] {
  const seeded = buildSeededReversals(tenantId);
  const byId = new Map<string, PayoutReversalCase>();
  for (const s of seeded) byId.set(s.id, s);
  for (const r of Object.values(state.reversals)) {
    if (r.tenantId === tenantId) {
      byId.set(r.id, r);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export function initiatePayoutReversal(input: {
  tenantId: string;
  reference: string;
  traderId: string;
  traderName: string;
  accountId?: string;
  amount: number;
  currency: string;
  method: string;
  reason: ReversalReason;
  freezeAccount: boolean;
  note: string;
  actor: string;
}): PayoutReversalCase {
  const now = new Date().toISOString();
  const id = `REV-${Date.now().toString(36).toUpperCase()}`;
  const item: PayoutReversalCase = {
    id,
    tenantId: input.tenantId,
    reference: input.reference,
    traderId: input.traderId,
    traderName: input.traderName,
    accountId: input.accountId,
    amount: input.amount,
    currency: input.currency,
    method: input.method,
    reason: input.reason,
    status: "initiated",
    freezeAccount: input.freezeAccount,
    note: input.note.trim(),
    createdAt: now,
    updatedAt: now,
    actor: input.actor,
  };
  state.reversals[id] = item;
  recordAudit({
    action: "Initiated payout reversal / clawback",
    entity: "payout",
    entityId: input.reference,
    summary: `${id} — ${input.traderName} (${input.amount} ${input.currency}) reason=${input.reason}${input.freezeAccount ? " [account frozen]" : ""}`,
    severity: "warning",
  });
  emitLifecycle({
    entity: { kind: "payout", id: input.reference },
    name: "payout.failed",
    actor: "prop-admin",
    key: `${id}:initiated`,
    payload: {
      reversalId: id,
      reference: input.reference,
      traderId: input.traderId,
      amount: input.amount,
      reason: input.reason,
      freezeAccount: input.freezeAccount,
      operator: input.actor,
    },
  });
  emit();
  return item;
}

export function updateReversalStatus(
  tenantId: string,
  id: string,
  status: ReversalStatus,
  note: string,
  actor: string,
): PayoutReversalCase | null {
  const current = getTenantReversals(tenantId).find((r) => r.id === id);
  if (!current) return null;
  const updated: PayoutReversalCase = {
    ...current,
    status,
    note: note.trim() ? `${current.note}\n[${new Date().toLocaleDateString("en-US")} · ${actor}] ${note.trim()}` : current.note,
    updatedAt: new Date().toISOString(),
    actor,
  };
  state.reversals[id] = updated;
  recordAudit({
    action: `Updated payout reversal to ${status}`,
    entity: "payout",
    entityId: current.reference,
    summary: `${id} (${current.traderName}) transitioned from ${current.status} to ${status}`,
    severity: status === "recovered" ? "info" : "warning",
  });
  emit();
  return updated;
}
