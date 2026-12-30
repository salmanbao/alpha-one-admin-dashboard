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
  type OrderComplianceHold,
  type OrderDisputeRecord,
  type OrderOverrideRecord,
  type OrderRefundRecord,
  type OrderRow,
  type OrderSizeChangeRecord,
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
    "compliance-hold",
    "compliance-release",
    "size-upgrade",
    "platform-swap",
    "free-retry",
    "fee-credit",
    "store-credit-refund",
    "duplicate-void",
    "webhook-replay",
    "reset-order",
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
  method: z.enum(["cash", "store-credit"]).optional(),
  voucherCode: z.string().optional(),
});

const complianceHoldSchema = z.object({
  active: z.boolean(),
  reason: z.string(),
  placedBy: z.string(),
  placedAt: z.string(),
  releasedBy: z.string().optional(),
  releasedAt: z.string().optional(),
});

const sizeChangeSchema = z.object({
  fromProduct: z.string(),
  toProduct: z.string(),
  fromAccountSizeUsd: z.number(),
  toAccountSizeUsd: z.number(),
  fromPlatform: z.enum(["MT5", "DXTrade", "cTrader"]),
  toPlatform: z.enum(["MT5", "DXTrade", "cTrader"]),
  priceDeltaUsd: z.number(),
  reason: z.string(),
  changedAt: z.string(),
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
  product: z.string().optional(),
  accountSizeUsd: z.number().optional(),
  platform: z.enum(["MT5", "DXTrade", "cTrader"]).optional(),
  amount: z.number().optional(),
  grossAmount: z.number().optional(),
  complianceHold: complianceHoldSchema.nullable().optional(),
  feeRefundStatus: z
    .enum(["not-applicable", "eligible-on-payout", "credited"])
    .optional(),
  feeCreditedAt: z.string().nullable().optional(),
  feeCreditedAmountUsd: z.number().optional(),
  sizeChangeHistory: z.array(sizeChangeSchema).optional(),
  provisioningFailureReason: z.string().nullable().optional(),
  webhookLastSyncedAt: z.string().nullable().optional(),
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
    "Free Retry",
    "Upgrade Delta",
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
  affiliatePartner: z.string().nullable().optional(),
  affiliateCode: z.string().nullable().optional(),
  parentOrderId: z.string().nullable().optional(),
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
  const eligible = input.orders.filter(
    (o) => o.status === "paid" && !o.provisioned && !o.complianceHold?.active,
  );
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
  method?: "cash" | "store-credit";
}): { voucherCode?: string } {
  const now = new Date().toISOString();
  const method = input.method ?? "cash";
  const partial = input.amountUsd < input.order.amount;
  const voucherCode =
    method === "store-credit"
      ? `CR-${input.order.id.replace(/[^A-Z0-9]/gi, "").toUpperCase()}-${String(Date.now()).slice(-4)}`
      : undefined;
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
    method,
    voucherCode,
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
        action: method === "store-credit" ? "store-credit-refund" : "refund",
        summary:
          method === "store-credit"
            ? `Issued ${partial ? "partial" : "full"} store credit voucher ${voucherCode} ($${refundRecord.amountUsd.toFixed(2)}, 0% PSP fee loss)${refundRecord.revokedLogin ? " · revoked login" : ""} — ${refundRecord.reason}`
            : `Issued ${partial ? "partial" : "full"} refund of $${refundRecord.amountUsd.toFixed(2)}${refundRecord.revokedLogin ? " · revoked login" : ""}${refundRecord.clawedBackCommission ? " · clawed back affiliate commission" : ""} — ${refundRecord.reason}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: method === "store-credit" ? "order.store_credit_refund" : "order.refund",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "warning",
    summary:
      method === "store-credit"
        ? `Issued store credit ${voucherCode} ($${refundRecord.amountUsd.toFixed(2)}) on ${input.order.id} (${input.order.traderName}).`
        : `Refunded $${refundRecord.amountUsd.toFixed(2)} on ${input.order.id} (${input.order.traderName}) — ${refundRecord.reason}.`,
  });

  return { voucherCode };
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
  affiliatePartner?: string | null;
  affiliateCode?: string | null;
  parentOrderId?: string | null;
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
    affiliatePartner: input.affiliatePartner?.trim() || null,
    affiliateCode: input.affiliateCode?.trim().toUpperCase() || null,
    parentOrderId: input.parentOrderId ?? null,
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

export function placeOrderComplianceHold(input: {
  order: OrderRow;
  reason: string;
  actor: string;
}): void {
  const clean = input.reason.trim();
  const now = new Date().toISOString();
  const hold: OrderComplianceHold = {
    active: true,
    reason: clean,
    placedBy: input.actor,
    placedAt: now,
  };

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      complianceHold: hold,
      note: clean,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "compliance-hold",
        summary: `Placed Compliance Hold — ${clean}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.compliance_hold",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "warning",
    summary: `Placed Compliance Hold on ${input.order.id} (${input.order.traderName}): ${clean}`,
  });
}

export function releaseOrderComplianceHold(input: {
  order: OrderRow;
  note: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const clean = input.note.trim() || "Compliance review cleared for provisioning.";
  const released: OrderComplianceHold | null = input.order.complianceHold
    ? {
        ...input.order.complianceHold,
        active: false,
        releasedBy: input.actor,
        releasedAt: now,
      }
    : null;

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      complianceHold: released,
      provisioningFailureReason: null,
      note: clean,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "compliance-release",
        summary: `Released Compliance Hold — ${clean}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.compliance_release",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Released Compliance Hold on ${input.order.id} (${input.order.traderName}).`,
  });
}

export function upgradeOrSwapOrderChallenge(input: {
  order: OrderRow;
  targetProduct: string;
  targetAccountSizeUsd: number;
  targetListPrice: number;
  targetPlatform: BrokerPlatform;
  reason: string;
  actor: string;
}): { priceDeltaUsd: number; newLogin: string | null } {
  const now = new Date().toISOString();
  const sizeChanged =
    input.targetProduct !== input.order.product ||
    input.targetAccountSizeUsd !== input.order.accountSizeUsd;
  const platformChanged = input.targetPlatform !== input.order.platform;
  const priceDeltaUsd = sizeChanged
    ? Math.max(0, Number((input.targetListPrice - input.order.grossAmount).toFixed(2)))
    : 0;
  const newLogin =
    input.order.provisioned && platformChanged
      ? generateLogin(input.targetPlatform, `${input.order.id}:${now}`)
      : input.order.provisionedLogin;

  const entry: OrderSizeChangeRecord = {
    fromProduct: input.order.product,
    toProduct: input.targetProduct,
    fromAccountSizeUsd: input.order.accountSizeUsd,
    toAccountSizeUsd: input.targetAccountSizeUsd,
    fromPlatform: input.order.platform,
    toPlatform: input.targetPlatform,
    priceDeltaUsd,
    reason: input.reason.trim(),
    changedAt: now,
    actor: input.actor,
  };

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      product: input.targetProduct,
      accountSizeUsd: input.targetAccountSizeUsd,
      platform: input.targetPlatform,
      grossAmount: Number((input.order.grossAmount + priceDeltaUsd).toFixed(2)),
      amount: Number((input.order.amount + priceDeltaUsd).toFixed(2)),
      provisionedLogin: newLogin,
      sizeChangeHistory: [entry, ...input.order.sizeChangeHistory],
      note: input.reason.trim(),
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: sizeChanged ? "size-upgrade" : "platform-swap",
        summary: `${sizeChanged ? `Changed SKU ${input.order.product} → ${input.targetProduct}` : "Swapped broker platform"} (${input.order.platform} → ${input.targetPlatform})${priceDeltaUsd > 0 ? ` · delta +$${priceDeltaUsd.toFixed(2)}` : ""}${platformChanged && newLogin ? ` · new login ${newLogin}` : ""} — ${entry.reason}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: sizeChanged ? "order.size_change" : "order.platform_swap",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Updated ${input.order.id}: ${input.order.product} (${input.order.platform}) → ${input.targetProduct} (${input.targetPlatform}).`,
  });

  return { priceDeltaUsd, newLogin };
}

export function grantFreeRetryOrder(input: {
  order: OrderRow;
  tenantId: string;
  platform: BrokerPlatform;
  autoProvision: boolean;
  reason: string;
  actor: string;
}): ManualOrderSeed {
  const now = new Date().toISOString();
  const id = `ORD-RTY-${Date.now().toString().slice(-4)}`;
  const login = input.autoProvision
    ? generateLogin(input.platform, `${id}:${now}`)
    : null;
  const cleanReason = input.reason.trim();

  const seed: ManualOrderSeed = {
    id,
    tenantId: input.tenantId,
    traderId: input.order.traderId,
    traderName: input.order.traderName,
    traderEmail: input.order.traderEmail,
    product: `${input.order.product} (Free Retry)`,
    orderType: "Free Retry",
    accountSizeUsd: input.order.accountSizeUsd,
    platform: input.platform,
    addons: [],
    grossAmount: input.order.grossAmount,
    discountAmount: input.order.grossAmount,
    couponCode: "FREE-RETRY",
    method: input.order.method,
    txid: `RETRY-${input.order.id}`,
    provisioned: input.autoProvision,
    provisionedLogin: login,
    createdAt: now,
    note: cleanReason,
    actor: input.actor,
    parentOrderId: input.order.id,
  };

  commit({
    ...state,
    manualOrders: [seed, ...state.manualOrders],
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "free-retry",
        summary: `Granted Free Retry order ${id} (${input.platform}${login ? ` · ${login}` : ""}) — ${cleanReason}`,
        actor: input.actor,
        at: now,
      },
      {
        orderId: id,
        action: "free-retry",
        summary: `Linked Free Retry from parent order ${input.order.id} — ${cleanReason}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.free_retry_granted",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Granted Free Retry ${id} linked to ${input.order.id} (${input.order.traderName}).`,
  });

  return seed;
}

export function creditChallengeFeeOnPayout(input: {
  order: OrderRow;
  amountUsd: number;
  note: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const creditAmt = Number(Math.max(0, Math.min(input.order.amount, input.amountUsd)).toFixed(2));
  const cleanNote = input.note.trim() || "Challenge fee refund credited on first funded payout.";

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      feeRefundStatus: "credited",
      feeCreditedAt: now,
      feeCreditedAmountUsd: creditAmt,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "fee-credit",
        summary: `Credited challenge fee refund of $${creditAmt.toFixed(2)} — ${cleanNote}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.fee_credit_issued",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary: `Credited $${creditAmt.toFixed(2)} challenge fee refund on ${input.order.id} (${input.order.traderName}).`,
  });
}

export function voidDuplicateOrder(input: {
  order: OrderRow;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const refOrder = input.order.duplicateOfOrderId ?? "prior order";
  const refundRecord: OrderRefundRecord = {
    amountUsd: input.order.amount,
    partial: false,
    reason: `Voided accidental duplicate charge matching ${refOrder}.`,
    revokedLogin: Boolean(input.order.provisionedLogin),
    clawedBackCommission: Boolean(input.order.affiliatePartner),
    overrideTradedPolicy: true,
    refundedAt: now,
    actor: input.actor,
    method: "cash",
  };

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      status: "refunded",
      refund: refundRecord,
      provisioned: false,
      affiliateCommissionStatus: input.order.affiliatePartner
        ? "clawed-back"
        : input.order.affiliateCommissionStatus,
      note: refundRecord.reason,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "duplicate-void",
        summary: `Voided duplicate charge matching ${refOrder} · refunded $${input.order.amount.toFixed(2)}${input.order.provisionedLogin ? ` · revoked ${input.order.provisionedLogin}` : ""}.`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.duplicate_voided",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "warning",
    summary: `Voided and refunded duplicate order ${input.order.id} (matched ${refOrder}).`,
  });
}

export function replayOrderWebhook(input: {
  order: OrderRow;
  actor: string;
}): { transitionedToPaid: boolean; message: string } {
  const now = new Date().toISOString();
  const transitionedToPaid = input.order.status === "pending";
  const isUnprovisionedPaid =
    input.order.status === "paid" &&
    !input.order.provisioned &&
    !input.order.complianceHold?.active;

  const summary = transitionedToPaid
    ? `Replayed ${input.order.paymentProvider} webhook (HTTP 200 · HMAC verified) — settlement confirmed and order moved to Paid.`
    : isUnprovisionedPaid
      ? `Replayed ${input.order.paymentProvider} webhook (HTTP 200 · HMAC verified) — cleared stale failure reason; ready for bridge provisioning.`
      : `Replayed ${input.order.paymentProvider} webhook (HTTP 200 · HMAC verified) — order state confirmed synchronized.`;

  commit({
    ...state,
    overrides: mergeOverride(input.order.id, {
      status: transitionedToPaid ? "paid" : input.order.status,
      webhookLastSyncedAt: now,
      affiliateCommissionStatus:
        transitionedToPaid && input.order.affiliatePartner
          ? "pending"
          : input.order.affiliateCommissionStatus,
      provisioningFailureReason:
        transitionedToPaid || isUnprovisionedPaid
          ? null
          : input.order.provisioningFailureReason,
    }),
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "webhook-replay",
        summary,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: "order.webhook_replay",
    entity: "order",
    entityId: input.order.id,
    module: "trading",
    severity: "info",
    summary,
  });

  return { transitionedToPaid, message: summary };
}

export function issueLinkedResetOrActivationOrder(input: {
  order: OrderRow;
  tenantId: string;
  kind: "reset" | "activation";
  discountPct?: number;
  platform: BrokerPlatform;
  method: PaymentMethod;
  txid: string;
  autoProvision: boolean;
  actor: string;
}): ManualOrderSeed {
  const now = new Date().toISOString();
  const prefix = input.kind === "reset" ? "ORD-RST" : "ORD-ACT";
  const id = `${prefix}-${Date.now().toString().slice(-4)}`;
  const login = input.autoProvision
    ? generateLogin(input.platform, `${id}:${now}`)
    : null;

  const isReset = input.kind === "reset";
  const discountPct = Math.max(0, Math.min(100, input.discountPct ?? 20));
  const grossAmount = isReset ? input.order.grossAmount : 149;
  const discountAmount = isReset ? Math.round(grossAmount * (discountPct / 100)) : 0;
  const orderType: OrderType = isReset ? "Account Reset" : "Activation Fee";
  const product = isReset
    ? `${input.order.product} — Reset`
    : `Funded Activation Fee (${input.order.product})`;
  const note = isReset
    ? `Discounted ${discountPct}% reset linked to ${input.order.id}.`
    : `Funded activation fee linked to ${input.order.id}.`;

  const seed: ManualOrderSeed = {
    id,
    tenantId: input.tenantId,
    traderId: input.order.traderId,
    traderName: input.order.traderName,
    traderEmail: input.order.traderEmail,
    product,
    orderType,
    accountSizeUsd: input.order.accountSizeUsd,
    platform: input.platform,
    addons: [],
    grossAmount: Number(grossAmount.toFixed(2)),
    discountAmount: Number(discountAmount.toFixed(2)),
    couponCode: isReset && discountPct > 0 ? `RESET${discountPct}` : null,
    method: input.method,
    txid: input.txid.trim() || `${prefix}-${input.order.id}`,
    provisioned: input.autoProvision,
    provisionedLogin: login,
    createdAt: now,
    note,
    actor: input.actor,
    parentOrderId: input.order.id,
  };

  commit({
    ...state,
    manualOrders: [seed, ...state.manualOrders],
    auditTrail: appendAudit(state.auditTrail, [
      {
        orderId: input.order.id,
        action: "reset-order",
        summary: `Issued linked ${orderType} ${id} ($${(grossAmount - discountAmount).toFixed(2)}${login ? ` · ${login}` : ""}).`,
        actor: input.actor,
        at: now,
      },
      {
        orderId: id,
        action: "reset-order",
        summary: `Linked ${orderType} from parent order ${input.order.id} — ${note}`,
        actor: input.actor,
        at: now,
      },
    ]),
  });

  recordAudit({
    action: isReset ? "order.reset_issued" : "order.activation_issued",
    entity: "order",
    entityId: id,
    module: "trading",
    severity: "info",
    summary: `Issued linked ${orderType} ${id} for ${input.order.traderName} from ${input.order.id}.`,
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
