/**
 * Purchase Queue — Pure Domain Logic, Pre-Provisioning Risk & SLA Engine
 *
 * SSR-safe, zero React or browser globals, zero `Math.random()`.
 * Merges live cross-app intake purchases with deterministic seeded fulfillment
 * orders, computes SLA timers, pre-provisioning compliance flags (KYC, open
 * breaches, suspended traders, duplicate velocity), KPIs, sorting/filtering,
 * audit-reason validation, and CSV export rows for `?view=purchase-queue`.
 */

import type { PurchaseRecord } from "@/lib/platform/cross-app-intake";
import type { Breach, Trader } from "@/lib/platform/mock-data";
import type { OrderOps } from "@/modules/challenges/purchase-operator-store";

/* ------------------------------------------------------------------ */
/* Types & Constants                                                   */
/* ------------------------------------------------------------------ */

export type PurchaseRiskFlagCode =
  | "high_ticket_kyc"
  | "open_breach"
  | "suspended_trader"
  | "sla_breach"
  | "unassigned_product"
  | "duplicate_velocity";

export type PurchaseQueueStage =
  | "needs_action"
  | "on_hold"
  | "provisioned"
  | "refunded";

export type PurchaseSlaStatus = "ok" | "warning" | "breached";

export interface PurchaseHoldRecord {
  orderId: string;
  reason: string;
  heldBy: string;
  heldAt: string;
}

export interface QueuePurchaseItem extends PurchaseRecord {
  queueSource: "cross-app-intake" | "ops-queue";
}

export interface EnrichedPurchaseQueueRow {
  item: QueuePurchaseItem;
  ops?: OrderOps;
  hold?: PurchaseHoldRecord;
  stage: PurchaseQueueStage;
  ageMinutes: number;
  slaStatus: PurchaseSlaStatus;
  kycStatus: "approved" | "pending" | "rejected" | "unknown";
  openBreachesCount: number;
  traderStatus: string;
  riskFlags: PurchaseRiskFlagCode[];
  riskScore: number;
  readyForProvisioning: boolean;
}

export const RISK_FLAG_META: Record<
  PurchaseRiskFlagCode,
  { label: string; severity: "danger" | "warning" | "info"; detail: string; score: number }
> = {
  open_breach: {
    label: "Open breach",
    severity: "danger",
    detail: "Trader currently has an unresolved risk rule breach.",
    score: 35,
  },
  suspended_trader: {
    label: "Suspended",
    severity: "danger",
    detail: "Trader profile is suspended or breached — manual compliance review required.",
    score: 40,
  },
  high_ticket_kyc: {
    label: "High-ticket KYC",
    severity: "warning",
    detail: "Order value >= $900 without approved KYC verification.",
    score: 25,
  },
  sla_breach: {
    label: "SLA >60m",
    severity: "warning",
    detail: "Order has waited more than 60 minutes without provisioning.",
    score: 15,
  },
  duplicate_velocity: {
    label: "Velocity",
    severity: "warning",
    detail: "Trader placed 2+ active orders in this queue window.",
    score: 20,
  },
  unassigned_product: {
    label: "No product",
    severity: "info",
    detail: "No challenge SKU/plan is explicitly assigned yet.",
    score: 10,
  },
};

export const HOLD_REASON_PRESETS = [
  "Awaiting KYC document verification",
  "High-ticket 3DS / card ownership check",
  "Suspected duplicate / velocity order",
  "Crypto partial payment shortfall",
] as const;

export const CONTACT_TEMPLATES = [
  {
    id: "payment-verify",
    label: "Payment verification needed",
    subject: "Quick verification needed for your challenge order",
    body: "Hi there — we received your challenge purchase and need a quick card/payment confirmation before provisioning your trading credentials. Please reply via your portal inbox.",
  },
  {
    id: "kyc-required",
    label: "KYC required before provisioning",
    subject: "Complete KYC to unlock your trading account",
    body: "Your order is confirmed and ready to provision. Because this is a high-tier evaluation, please complete your KYC verification so we can release your login credentials immediately.",
  },
  {
    id: "provisioning-update",
    label: "Provisioning update",
    subject: "Your trading account credentials are being prepared",
    body: "We are finalizing your trading server allocation right now. You will receive your login details and server name shortly.",
  },
  {
    id: "refund-confirm",
    label: "Refund confirmation",
    subject: "Your challenge order refund has been processed",
    body: "Your refund request has been approved and submitted back to your original payment method. Funds typically settle within 3–5 business days depending on your provider.",
  },
] as const;

/* ------------------------------------------------------------------ */
/* Queue Builder (Live Cross-App Intake + Deterministic Ops Seed)      */
/* ------------------------------------------------------------------ */

const SEED_SPECS = [
  {
    orderId: "ORD-88412",
    amount: 549,
    challengeType: "2-Step Standard ($100K)",
    method: "Card · Checkout.com",
    ageMinutes: 8,
    fallbackName: "Liam Smith",
  },
  {
    orderId: "ORD-88407",
    amount: 349,
    challengeType: "1-Step Turbo ($50K)",
    method: "Crypto · USDT-TRC20",
    ageMinutes: 22,
    fallbackName: "Emma Wilson",
  },
  {
    orderId: "ORD-88399",
    amount: 2490,
    challengeType: "Instant Funded ($50K)",
    method: "Wire / SEPA",
    ageMinutes: 45,
    fallbackName: "Noah Davis",
  },
  {
    orderId: "ORD-88388",
    amount: 999,
    challengeType: "2-Step Standard ($200K)",
    method: "Card · Nuvei",
    ageMinutes: 78,
    fallbackName: "Olivia Brown",
  },
  {
    orderId: "ORD-88374",
    amount: 199,
    challengeType: "2-Step Gen Z ($25K)",
    method: "Apple Pay",
    ageMinutes: 95,
    fallbackName: "James Taylor",
  },
  {
    orderId: "ORD-88361",
    amount: 549,
    challengeType: "2-Step Standard ($100K)",
    method: "Card · Checkout.com",
    ageMinutes: 12,
    fallbackName: "Liam Smith",
  },
] as const;

export function buildQueuePurchases(params: {
  tenantId: string;
  livePurchases: PurchaseRecord[];
  traders: Trader[];
  nowMs?: number;
}): QueuePurchaseItem[] {
  const nowMs = params.nowMs ?? Date.now();
  const seenOrderIds = new Set<string>();
  const combined: QueuePurchaseItem[] = [];

  for (const rec of params.livePurchases) {
    seenOrderIds.add(rec.orderId);
    combined.push({ ...rec, queueSource: "cross-app-intake" });
  }

  SEED_SPECS.forEach((spec, idx) => {
    if (seenOrderIds.has(spec.orderId)) return;
    const trader =
      params.traders.length > 0
        ? params.traders[idx === 5 ? 0 : idx % params.traders.length]
        : undefined;
    const createdAt = new Date(nowMs - spec.ageMinutes * 60_000).toISOString();
    combined.push({
      id: `ops-seed-${spec.orderId}`,
      tenantId: params.tenantId,
      traderId: trader?.id ?? `seed-tr-${idx + 1}`,
      traderName: trader?.name ?? spec.fallbackName,
      accountName: spec.challengeType,
      status: "pending",
      orderId: spec.orderId,
      amount: spec.amount,
      currency: "USD",
      challengeType: spec.challengeType,
      method: spec.method,
      createdAt,
      source: "cross-app-intake",
      queueSource: "ops-queue",
    });
  });

  return combined;
}

/* ------------------------------------------------------------------ */
/* Enrichment, Risk Flags & SLA Calculation                            */
/* ------------------------------------------------------------------ */

export function enrichPurchaseQueueRows(params: {
  items: QueuePurchaseItem[];
  allOps: Record<string, OrderOps>;
  holdsByOrderId: Record<string, PurchaseHoldRecord>;
  traders: Trader[];
  kyc: Array<{ traderId: string; status: string }>;
  breaches: Breach[];
  nowMs?: number;
}): EnrichedPurchaseQueueRow[] {
  const nowMs = params.nowMs ?? Date.now();
  const traderById = new Map(params.traders.map((t) => [t.id, t]));
  const traderByName = new Map(
    params.traders.map((t) => [t.name.toLowerCase(), t]),
  );

  const kycByTraderId = new Map<string, string>();
  for (const k of params.kyc) {
    if (!kycByTraderId.has(k.traderId) || k.status === "approved") {
      kycByTraderId.set(k.traderId, k.status);
    }
  }

  const openBreachesByTraderId = new Map<string, number>();
  for (const b of params.breaches) {
    if (b.status === "open") {
      openBreachesByTraderId.set(
        b.traderId,
        (openBreachesByTraderId.get(b.traderId) ?? 0) + 1,
      );
    }
  }

  // Count non-refunded orders per trader for duplicate velocity detection
  const activeOrdersByTraderKey = new Map<string, number>();
  for (const item of params.items) {
    const ops = params.allOps[item.orderId];
    if (ops?.refund || item.status === "refunded") continue;
    const key = (item.traderId || item.traderName).toLowerCase();
    activeOrdersByTraderKey.set(
      key,
      (activeOrdersByTraderKey.get(key) ?? 0) + 1,
    );
  }

  return params.items.map((item) => {
    const ops = params.allOps[item.orderId];
    const hold = params.holdsByOrderId[item.orderId];

    let stage: PurchaseQueueStage = "needs_action";
    if (ops?.refund || item.status === "refunded") {
      stage = "refunded";
    } else if (ops?.provisioning) {
      stage = "provisioned";
    } else if (hold) {
      stage = "on_hold";
    }

    const createdMs = Date.parse(item.createdAt);
    const ageMinutes = Number.isFinite(createdMs)
      ? Math.max(0, Math.round((nowMs - createdMs) / 60_000))
      : 0;

    let slaStatus: PurchaseSlaStatus = "ok";
    if (stage === "needs_action" || stage === "on_hold") {
      if (ageMinutes >= 60) slaStatus = "breached";
      else if (ageMinutes >= 15) slaStatus = "warning";
    }

    const trader =
      traderById.get(item.traderId) ??
      traderByName.get(item.traderName.toLowerCase());
    const resolvedTraderId = trader?.id ?? item.traderId;
    const traderStatus = trader?.status ?? "active";
    const rawKyc = kycByTraderId.get(resolvedTraderId);
    const kycStatus: EnrichedPurchaseQueueRow["kycStatus"] =
      rawKyc === "approved" || rawKyc === "pending" || rawKyc === "rejected"
        ? rawKyc
        : "unknown";
    const openBreachesCount = openBreachesByTraderId.get(resolvedTraderId) ?? 0;

    const riskFlags: PurchaseRiskFlagCode[] = [];
    if (openBreachesCount > 0) riskFlags.push("open_breach");
    if (traderStatus === "suspended" || traderStatus === "breached") {
      riskFlags.push("suspended_trader");
    }
    if (item.amount >= 900 && kycStatus !== "approved") {
      riskFlags.push("high_ticket_kyc");
    }
    if (slaStatus === "breached") riskFlags.push("sla_breach");
    if (!ops?.assignment && !item.challengeType) {
      riskFlags.push("unassigned_product");
    }
    const velKey = (item.traderId || item.traderName).toLowerCase();
    if ((activeOrdersByTraderKey.get(velKey) ?? 0) >= 2 && stage !== "refunded") {
      riskFlags.push("duplicate_velocity");
    }

    const riskScore = Math.min(
      100,
      riskFlags.reduce((sum, code) => sum + RISK_FLAG_META[code].score, 0),
    );

    const hasBlocker =
      riskFlags.includes("open_breach") ||
      riskFlags.includes("suspended_trader") ||
      riskFlags.includes("high_ticket_kyc");
    const readyForProvisioning = stage === "needs_action" && !hasBlocker;

    return {
      item,
      ops,
      hold,
      stage,
      ageMinutes,
      slaStatus,
      kycStatus,
      openBreachesCount,
      traderStatus,
      riskFlags,
      riskScore,
      readyForProvisioning,
    };
  });
}

/* ------------------------------------------------------------------ */
/* KPIs, Filtering, Validation & CSV                                   */
/* ------------------------------------------------------------------ */

export interface PurchaseQueueKpis {
  totalCount: number;
  needsActionCount: number;
  onHoldCount: number;
  provisionedCount: number;
  refundedCount: number;
  pendingGrossValueUsd: number;
  slaBreachedCount: number;
  riskFlaggedCount: number;
}

export function computePurchaseQueueKpis(
  rows: EnrichedPurchaseQueueRow[],
): PurchaseQueueKpis {
  let needsActionCount = 0;
  let onHoldCount = 0;
  let provisionedCount = 0;
  let refundedCount = 0;
  let pendingGrossValueUsd = 0;
  let slaBreachedCount = 0;
  let riskFlaggedCount = 0;

  for (const r of rows) {
    if (r.stage === "needs_action") {
      needsActionCount += 1;
      pendingGrossValueUsd += r.item.amount;
    } else if (r.stage === "on_hold") {
      onHoldCount += 1;
      pendingGrossValueUsd += r.item.amount;
    } else if (r.stage === "provisioned") {
      provisionedCount += 1;
    } else {
      refundedCount += 1;
    }

    if (r.slaStatus === "breached") slaBreachedCount += 1;
    if (r.riskFlags.length > 0 && r.stage !== "refunded") {
      riskFlaggedCount += 1;
    }
  }

  return {
    totalCount: rows.length,
    needsActionCount,
    onHoldCount,
    provisionedCount,
    refundedCount,
    pendingGrossValueUsd,
    slaBreachedCount,
    riskFlaggedCount,
  };
}

export function filterAndSortPurchaseQueue(
  rows: EnrichedPurchaseQueueRow[],
  filters: {
    stage: PurchaseQueueStage | "all";
    riskOnly: boolean;
    query: string;
    sortBy: "sla_oldest" | "amount_desc" | "risk_desc";
  },
): EnrichedPurchaseQueueRow[] {
  const q = filters.query.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (filters.stage !== "all" && r.stage !== filters.stage) return false;
    if (filters.riskOnly && r.riskFlags.length === 0) return false;
    if (!q) return true;
    return (
      r.item.orderId.toLowerCase().includes(q) ||
      r.item.traderName.toLowerCase().includes(q) ||
      (r.item.challengeType ?? "").toLowerCase().includes(q) ||
      (r.ops?.assignment?.productName ?? "").toLowerCase().includes(q) ||
      (r.item.method ?? "").toLowerCase().includes(q)
    );
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (filters.sortBy === "amount_desc") return b.item.amount - a.item.amount;
    if (filters.sortBy === "risk_desc") return b.riskScore - a.riskScore;
    return b.ageMinutes - a.ageMinutes;
  });
  return sorted;
}

export function validateQueueAuditReason(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide an audit reason of at least 8 characters.";
  }
  return null;
}

export function buildPurchaseQueueCsvRows(
  rows: EnrichedPurchaseQueueRow[],
): Record<string, string | number>[] {
  return rows.map((r) => ({
    "Order ID": r.item.orderId,
    Source: r.item.queueSource,
    Trader: r.item.traderName,
    Stage: r.stage,
    "Amount ($)": r.item.amount,
    Currency: r.item.currency,
    Plan: r.ops?.assignment?.productName ?? r.item.challengeType ?? "Unassigned",
    "Payment Method": r.item.method ?? "Unknown",
    "Age (mins)": r.ageMinutes,
    "SLA Status": r.slaStatus,
    KYC: r.kycStatus,
    "Open Breaches": r.openBreachesCount,
    "Risk Score": r.riskScore,
    "Risk Flags": r.riskFlags.join(", ") || "None",
    "Hold Reason": r.hold?.reason ?? "",
  }));
}
