"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import {
  EMPTY_ORDERS_OPS,
  type AffiliateCommissionStatus,
  type BrokerPlatform,
  type ChargebackReasonCode,
  type ManualOrderSeed,
  type OrderAuditEntry,
  type OrderDisputeRecord,
  type OrderOverrideRecord,
  type OrderRefundRecord,
  type OrderRow,
  type OrderType,
  type OrdersOpsSnapshot,
  type PaymentMethod,
} from "@/modules/trading/orders-desk-logic";

/**
 * Shared persistent operational store for Orders & Challenge Purchases.
 *
 * Synchronizes `?view=orders`, `?view=order-detail`, and Trader Profile
 * Payments tab across reloads using `demo-persistence` slot
 * `"trading-orders-ops"`.
 */

const SLOT = "trading-orders-ops";

const auditEntrySchema = z.object({
  id: z.string(),
  orderId: z.string(),
  action: z.enum([
    "mark-paid",
    "provision",
    "bulk-provision",
    "credentials-resent",
    "refund",
    "cancel",
    "dispute-open",
    "dispute-evidence",
    "dispute-resolve",
    "recovery-sent",
    "bulk-recovery",
    "manual-create",
    "note",
  ]),
  summary: z.string(),
  actor: z.string(),
  at: z.string(),
});

const disputeSchema = z.object({
  id: z.string(),
  reasonCode: z.enum([
    "10.4 Fraud - Card Absent",
    "13.1 Services Not Received",
    "13.3 Not as Described",
    "13.6 Credit Not Processed",
    "4837 No Cardholder Auth",
  ]),
  stage: z.enum(["open", "evidence-submitted", "won", "lost"]),
  amountUsd: z.number(),
  openedAt: z.string(),
  dueBy: z.string(),
  evidenceSubmittedAt: z.string().optional(),
  resolvedAt: z.string().optional(),
  notes: z.string(),
  loginFrozen: z.boolean(),
  actor: z.string(),
});

const refundSchema = z.object({
  amountUsd: z.number(),
  partial: z.boolean(),
  reason: z.string(),
  revokedLogin: z.boolean(),
  clawedBackCommission: z.boolean(),
  overrideTradedPolicy: z.boolean(),
  refundedAt: z.string(),
  actor: z.string(),
});

const overrideSchema = z.object({
  status: z
    .enum(["paid", "pending", "disputed", "refunded", "failed", "cancelled"])
    .optional(),
  txid: z.string().optional(),
  provisioned: z.boolean().optional(),
  provisionedLogin: z.string().nullable().optional(),
  credentialsSentAt: z.string().nullable().optional(),
  affiliateCommissionStatus: z
    .enum(["none", "pending", "paid", "held", "clawed-back"])
    .optional(),
  dispute: disputeSchema.nullable().optional(),
  refund: refundSchema.nullable().optional(),
  recoverySentAt: z.string().nullable().optional(),
  note: z.string().optional(),
});

const manualOrderSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  traderId: z.string(),
  traderName: z.string(),
  traderEmail: z.string(),
  product: z.string(),
  orderType: z.enum([
    "Challenge Purchase",
    "Account Reset",
    "Activation Fee",
    "Add-on",
    "Bundle",
  ]),
  accountSizeUsd: z.number(),
  platform: z.enum(["MT5", "DXTrade", "cTrader"]),
  addons: z.array(z.string()),
  grossAmount: z.number(),
  discountAmount: z.number(),
  couponCode: z.string().nullable(),
  method: z.enum(["Card", "Crypto", "Bank Wire", "Apple Pay"]),
  txid: z.string(),
  provisioned: z.boolean(),
  provisionedLogin: z.string().nullable(),
  createdAt: z.string(),
  note: z.string(),
  actor: z.string(),
});

const ordersOpsSchema = z.object({
  overrides: z.record(z.string(), overrideSchema),
  manualOrders: z.array(manualOrderSchema),
  auditTrail: z.record(z.string(), z.array(auditEntrySchema)),
});

const listeners = new Set<() => void>();
let version = 0;

function readStore(): OrdersOpsSnapshot {
  const loaded = loadDemoState(SLOT, ordersOpsSchema, EMPTY_ORDERS_OPS);
  return {
    overrides: loaded.overrides ?? {},
    manualOrders: loaded.manualOrders ?? [],
    auditTrail: loaded.auditTrail ?? {},
  };
}

let state: OrdersOpsSnapshot = readStore();

function commit(next: OrdersOpsSnapshot): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function appendAudit(
  current: Record<string, OrderAuditEntry[]>,
  entries: Array<Omit<OrderAuditEntry, "id">>,
): Record<string, OrderAuditEntry[]> {
  const next = { ...current };
  entries.forEach((entry, idx) => {
    const existing = next[entry.orderId] ?? [];
    const item: OrderAuditEntry = {
      ...entry,
      id: `${entry.orderId}-${Date.now()}-${idx}`,
    };
    next[entry.orderId] = [item, ...existing].slice(0, 30);
  });
  return next;
}

function mergeOverride(
  orderId: string,
  patch: Partial<OrderOverrideRecord>,
): Record<string, OrderOverrideRecord> {
  return {
    ...state.overrides,
    [orderId]: {
      ...(state.overrides[orderId] ?? {}),
      ...patch,
    },
  };
}

function generateLogin(platform: BrokerPlatform, salt: string): string {
  let num = 742000;
  for (let i = 0; i < salt.length; i++) {
    num = (num + salt.charCodeAt(i) * (i + 7)) % 899999;
  }
  const sixDigit = Math.max(100000, num);
  return `${platform}-${sixDigit}`;
}

export function getOrdersOpsSnapshot(): OrdersOpsSnapshot {
  return state;
}

export function useOrdersOpsVersion(): number {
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

export function markOrderPaid(input: {
  order: OrderRow;
  txid: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const cleanTx = input.txid.trim();
  const affiliateNext: AffiliateCommissionStatus = input.order.affiliatePartner
    ? "pending"
    : "none";

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      status: "paid",
      txid: cleanTx,
      affiliateCommissionStatus: affiliateNext,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "mark-paid",
        summary: `Verified settlement (${cleanTx}) — order moved to Paid and queued for broker provisioning.`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.mark_paid",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Marked ${input.order.id} (${input.order.traderName}) as Paid with TXID ${cleanTx}.`,
  });
}

export function provisionOrderAccount(input: {
  order: OrderRow;
  platform?: BrokerPlatform;
  actor: string;
}): string {
  const now = new Date().toISOString();
  const plat = input.platform ?? input.order.platform;
  const login =
    input.order.provisionedLogin ??
    generateLogin(plat, `${input.order.id}:${Date.now()}`);

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      provisioned: true,
      provisionedLogin: login,
      credentialsSentAt: now,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "provision",
        summary: `Provisioned broker login ${login} (${plat}) and dispatched welcome credentials to ${input.order.traderEmail}.`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.provision_account",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Provisioned ${login} for ${input.order.traderName} (${input.order.product}) from ${input.order.id}.`,
  });

  return login;
}

export function bulkProvisionOrders(input: {
  orders: readonly OrderRow[];
  actor: string;
}): number {
  const eligible = input.orders.filter((o) => o.status === "paid" && !o.provisioned);
  if (eligible.length === 0) return 0;

  const now = new Date().toISOString();
  const nextOverrides = { ...state.overrides };
  const auditEntries: Array<Omit<OrderAuditEntry, "id">> = [];

  for (const o of eligible) {
    const login = generateLogin(o.platform, `${o.id}:${now}`);
    nextOverrides[o.id] = {
      ...(nextOverrides[o.id] ?? {}),
      provisioned: true,
      provisionedLogin: login,
      credentialsSentAt: now,
    };
    auditEntries.push({
      orderId: o.id,
      action: "bulk-provision",
      summary: `Bulk-provisioned broker login ${login} and dispatched credentials.`,
      actor: input.actor,
      at: now,
    });
  }

  commit({
    ...state,
    overrides: nextOverrides,
    auditTrail: appendAudit(state.auditTrail, auditEntries),
  });

  recordAudit({
    action: "orders.bulk_provision",
    entity: "order",
    entityId: `bulk-${eligible.length}`,
    module: "trading",
    severity: "info",
    summary: `Bulk provisioned ${eligible.length} paid challenge order(s) and dispatched broker credentials.`,
  });

  return eligible.length;
}

export function resendOrderCredentials(input: {
  order: OrderRow;
  actor: string;
}): void {
  const now = new Date().toISOString();
  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      credentialsSentAt: now,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "credentials-resent",
        summary: `Re-sent ${input.order.provisionedLogin ?? input.order.platform} broker credentials to ${input.order.traderEmail}.`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.resend_credentials",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Resent broker credentials for ${input.order.id} (${input.order.traderEmail}).`,
  });
}

export function issueOrderRefund(input: {
  order: OrderRow;
  amountUsd: number;
  reason: string;
  revokeLogin: boolean;
  clawBackCommission: boolean;
  overrideTradedPolicy: boolean;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const partial = input.amountUsd < input.order.amount;
  const refundRecord: OrderRefundRecord = {
    amountUsd: Number(input.amountUsd.toFixed(2)),
    partial,
    reason: input.reason.trim(),
    revokedLogin: input.revokeLogin,
    clawedBackCommission:
      input.clawBackCommission && Boolean(input.order.affiliatePartner),
    overrideTradedPolicy: input.overrideTradedPolicy,
    refundedAt: now,
    actor: input.actor,
  };

  const nextAffiliateStatus: AffiliateCommissionStatus =
    input.clawBackCommission && input.order.affiliatePartner
      ? "clawed-back"
      : input.order.affiliateCommissionStatus;

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      status: "refunded",
      refund: refundRecord,
      provisioned: input.revokeLogin ? false : input.order.provisioned,
      affiliateCommissionStatus: nextAffiliateStatus,
      note: input.reason.trim(),
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "refund",
        summary: `Issued ${partial ? "partial" : "full"} refund of $${refundRecord.amountUsd.toFixed(2)}${refundRecord.revokedLogin ? " · revoked login" : ""}${refundRecord.clawedBackCommission ? " · clawed back affiliate commission" : ""} — ${refundRecord.reason}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.refund",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "warning",
    summary: `Refunded $${refundRecord.amountUsd.toFixed(2)} on ${input.order.id} (${input.order.traderName}) — ${refundRecord.reason}.`,
  });
}

export function cancelPendingOrder(input: {
  order: OrderRow;
  reason: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const clean = input.reason.trim();

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      status: "cancelled",
      note: clean,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "cancel",
        summary: `Cancelled pending order — ${clean}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.cancel",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "warning",
    summary: `Cancelled ${input.order.id} (${input.order.traderName}) — ${clean}.`,
  });
}

export function openOrderDispute(input: {
  order: OrderRow;
  reasonCode: ChargebackReasonCode;
  notes: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const dueBy = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const dispute: OrderDisputeRecord = {
    id: `CB-${Date.now().toString().slice(-5)}`,
    reasonCode: input.reasonCode,
    stage: "open",
    amountUsd: input.order.amount,
    openedAt: now,
    dueBy,
    notes: input.notes.trim(),
    loginFrozen: Boolean(input.order.provisionedLogin),
    actor: input.actor,
  };

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      status: "disputed",
      dispute,
      affiliateCommissionStatus: input.order.affiliatePartner
        ? "held"
        : input.order.affiliateCommissionStatus,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "dispute-open",
        summary: `Logged chargeback ${dispute.id} (${input.reasonCode})${dispute.loginFrozen ? ` · froze ${input.order.provisionedLogin}` : ""}${input.order.affiliatePartner ? " · held affiliate payout" : ""} — ${dispute.notes}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.dispute_opened",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "critical",
    summary: `Chargeback ${dispute.id} logged on ${input.order.id} (${input.reasonCode}, $${input.order.amount.toFixed(2)}).`,
  });
}

export function submitChargebackRepresentment(input: {
  order: OrderRow;
  notes: string;
  actor: string;
}): void {
  if (!input.order.dispute) return;
  const now = new Date().toISOString();
  const updated: OrderDisputeRecord = {
    ...input.order.dispute,
    stage: "evidence-submitted",
    evidenceSubmittedAt: now,
    notes: input.notes.trim() || input.order.dispute.notes,
  };

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      status: "disputed",
      dispute: updated,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "dispute-evidence",
        summary: `Submitted acquirer representment package for ${updated.id} (3DS, IP/Geo, ToS hash, ${input.order.tradesExecuted} executed trades).`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.dispute_representment",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Submitted representment evidence package for ${input.order.id} (${updated.id}).`,
  });
}

export function resolveOrderDispute(input: {
  order: OrderRow;
  outcome: "won" | "lost";
  actor: string;
}): void {
  if (!input.order.dispute) return;
  const now = new Date().toISOString();
  const updated: OrderDisputeRecord = {
    ...input.order.dispute,
    stage: input.outcome,
    resolvedAt: now,
  };

  const nextAffiliateStatus: AffiliateCommissionStatus =
    input.order.affiliatePartner
      ? input.outcome === "won"
        ? "pending"
        : "clawed-back"
      : "none";

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      status: input.outcome === "won" ? "paid" : "refunded",
      dispute: updated,
      affiliateCommissionStatus: nextAffiliateStatus,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "dispute-resolve",
        summary:
          input.outcome === "won"
            ? `Chargeback ${updated.id} WON — funds retained and order restored to Paid.`
            : `Chargeback ${updated.id} LOST — funds debited and affiliate commission clawed back.`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: `order.dispute_${input.outcome}`,
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: input.outcome === "lost" ? "warning" : "info",
    summary: `Resolved chargeback ${updated.id} on ${input.order.id} as ${input.outcome.toUpperCase()}.`,
  });
}

export function sendPaymentRecoveryLink(input: {
  order: OrderRow;
  actor: string;
}): void {
  const now = new Date().toISOString();
  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      recoverySentAt: now,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "recovery-sent",
        summary: `Dispatched 1-click checkout recovery link to ${input.order.traderEmail} for ${input.order.product}.`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.recovery_sent",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Sent checkout recovery link for ${input.order.id} to ${input.order.traderEmail}.`,
  });
}

export function bulkSendRecoveryLinks(input: {
  orders: readonly OrderRow[];
  actor: string;
}): number {
  const eligible = input.orders.filter(
    (o) => o.status === "failed" || o.status === "pending",
  );
  if (eligible.length === 0) return 0;

  const now = new Date().toISOString();
  const nextOverrides = { ...state.overrides };
  const auditEntries: Array<Omit<OrderAuditEntry, "id">> = [];

  for (const o of eligible) {
    nextOverrides[o.id] = {
      ...(nextOverrides[o.id] ?? {}),
      recoverySentAt: now,
    };
    auditEntries.push({
      orderId: o.id,
      action: "bulk-recovery",
      summary: `Bulk payment recovery link sent to ${o.traderEmail}.`,
      actor: input.actor,
      at: now,
    });
  }

  commit({
    ...state,
    overrides: nextOverrides,
    auditTrail: appendAudit(state.auditTrail, auditEntries),
  });

  recordAudit({
    action: "orders.bulk_recovery",
    entity: "order",
    entityId: `bulk-${eligible.length}`,
    module: "trading",
    severity: "info",
    summary: `Dispatched payment recovery links to ${eligible.length} failed/pending order(s).`,
  });

  return eligible.length;
}

export function createManualOrder(input: {
  tenantId: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  product: string;
  orderType: OrderType;
  accountSizeUsd: number;
  platform: BrokerPlatform;
  addons: string[];
  grossAmount: number;
  discountAmount: number;
  couponCode: string | null;
  method: PaymentMethod;
  txid: string;
  autoProvision: boolean;
  note: string;
  actor: string;
}): ManualOrderSeed {
  const now = new Date().toISOString();
  const id = `ORD-MAN-${Date.now().toString().slice(-4)}`;
  const login = input.autoProvision
    ? generateLogin(input.platform, `${id}:${now}`)
    : null;

  const seed: ManualOrderSeed = {
    id,
    tenantId: input.tenantId,
    traderId: input.traderId,
    traderName: input.traderName,
    traderEmail: input.traderEmail,
    product: input.product,
    orderType: input.orderType,
    accountSizeUsd: input.accountSizeUsd,
    platform: input.platform,
    addons: input.addons,
    grossAmount: Number(input.grossAmount.toFixed(2)),
    discountAmount: Number(input.discountAmount.toFixed(2)),
    couponCode: input.couponCode?.trim() ? input.couponCode.trim().toUpperCase() : null,
    method: input.method,
    txid: input.txid.trim(),
    provisioned: input.autoProvision,
    provisionedLogin: login,
    createdAt: now,
    note: input.note.trim(),
    actor: input.actor,
  };

  commit({
    ...state,
    manualOrders: [seed, ...state.manualOrders],
  });

  recordAudit({
    action: "order.manual_create",
    entity: "order",
    entityId: id,
    module: "trading",
    severity: "info",
    summary: `Created manual ${seed.orderType} ${id} for ${seed.traderName} (${seed.product}, $${(seed.grossAmount - seed.discountAmount).toFixed(2)} via ${seed.method}).`,
  });

  return seed;
}

export function addOrderInternalNote(input: {
  order: OrderRow;
  note: string;
  actor: string;
}): void {
  const clean = input.note.trim();
  if (!clean) return;
  const now = new Date().toISOString();

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      note: clean,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "note",
        summary: `Operator note: ${clean}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.note_added",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Added billing note to ${input.order.id}: ${clean}`,
  });
}
