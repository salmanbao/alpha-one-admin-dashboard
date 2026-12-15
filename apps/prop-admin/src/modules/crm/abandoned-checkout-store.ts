"use client";

/**
 * Abandoned Checkout & Pending Payment CRM Queue Store
 *
 * Persisted via `pfaas:demo:abandoned-checkouts` (registered in DEMO_STORES).
 * Tracks incomplete challenge checkouts and pending crypto/bank invoices with
 * support agent assignment, follow-up outreach log (Email / WhatsApp), and
 * recovery attribution.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";

export type AbandonedCheckoutStatus =
  | "not_contacted"
  | "email_sent"
  | "whatsapp_sent"
  | "recovered"
  | "expired";

export type AbandonedCheckoutKind = "abandoned_cart" | "pending_crypto_bank";

export interface CheckoutFollowUp {
  id: string;
  channel: "email" | "whatsapp" | "system";
  message: string;
  sentBy: string;
  sentAt: string;
}

export interface AbandonedCheckoutRecord {
  id: string;
  traderName: string;
  email: string;
  phone: string;
  kind: AbandonedCheckoutKind;
  challengeTier: string;
  cartValueUsd: number;
  paymentRail: "Card / Stripe" | "Match2Pay Crypto" | "NOWPayments" | "Bank Wire";
  dropOffStep: string;
  createdAt: string;
  invoiceExpiresAt?: string;
  assignedAgent: string;
  status: AbandonedCheckoutStatus;
  couponOffered?: string;
  followUps: CheckoutFollowUp[];
}

const followUpSchema = z.object({
  id: z.string(),
  channel: z.enum(["email", "whatsapp", "system"]),
  message: z.string(),
  sentBy: z.string(),
  sentAt: z.string(),
});

const recordSchema = z.object({
  id: z.string(),
  traderName: z.string(),
  email: z.string(),
  phone: z.string(),
  kind: z.enum(["abandoned_cart", "pending_crypto_bank"]),
  challengeTier: z.string(),
  cartValueUsd: z.number(),
  paymentRail: z.enum(["Card / Stripe", "Match2Pay Crypto", "NOWPayments", "Bank Wire"]),
  dropOffStep: z.string(),
  createdAt: z.string(),
  invoiceExpiresAt: z.string().optional(),
  assignedAgent: z.string(),
  status: z.enum(["not_contacted", "email_sent", "whatsapp_sent", "recovered", "expired"]),
  couponOffered: z.string().optional(),
  followUps: z.array(followUpSchema),
});

const storeSchema = z.array(recordSchema);

export const SUPPORT_AGENTS = [
  "Maya Okafor",
  "Sarah Chen",
  "Daniel Cooper",
  "Elena Rossi",
] as const;

const now = Date.now();
const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();
const minsFromNow = (m: number) => new Date(now + m * 60_000).toISOString();

const DEFAULT_RECORDS: AbandonedCheckoutRecord[] = [
  {
    id: "CHK-8491",
    traderName: "Karim Haddad",
    email: "karim.haddad@email.com",
    phone: "+971 50 482 1920",
    kind: "pending_crypto_bank",
    challengeTier: "$100K 2-Step Standard",
    cartValueUsd: 549,
    paymentRail: "Match2Pay Crypto",
    dropOffStep: "Awaiting USDT TRC-20 confirmation",
    createdAt: minsAgo(22),
    invoiceExpiresAt: minsFromNow(38),
    assignedAgent: "Maya Okafor",
    status: "not_contacted",
    followUps: [],
  },
  {
    id: "CHK-8492",
    traderName: "Hannah Lindqvist",
    email: "hannah.lindqvist@email.com",
    phone: "+46 70 812 4410",
    kind: "abandoned_cart",
    challengeTier: "$200K 2-Step Pro",
    cartValueUsd: 999,
    paymentRail: "Card / Stripe",
    dropOffStep: "3DS authentication exited",
    createdAt: minsAgo(48),
    assignedAgent: "Maya Okafor",
    status: "not_contacted",
    followUps: [],
  },
  {
    id: "CHK-8493",
    traderName: "Mateo Alvarez",
    email: "mateo.alvarez@email.com",
    phone: "+34 612 904 331",
    kind: "pending_crypto_bank",
    challengeTier: "$50K Instant Funded",
    cartValueUsd: 489,
    paymentRail: "NOWPayments",
    dropOffStep: "Underpaid invoice (0.85 USDT short)",
    createdAt: minsAgo(95),
    invoiceExpiresAt: minsFromNow(14),
    assignedAgent: "Sarah Chen",
    status: "whatsapp_sent",
    followUps: [
      {
        id: "fu-1",
        channel: "whatsapp",
        message: "Hi Mateo, noticed your NOWPayments invoice is 0.85 USDT short due to network fee — we can top up or reissue a fresh link!",
        sentBy: "Sarah Chen",
        sentAt: minsAgo(35),
      },
    ],
  },
  {
    id: "CHK-8494",
    traderName: "Chloe Beaumont",
    email: "chloe.beaumont@email.com",
    phone: "+33 6 42 88 19 04",
    kind: "abandoned_cart",
    challengeTier: "$50K 1-Step Turbo",
    cartValueUsd: 349,
    paymentRail: "Card / Stripe",
    dropOffStep: "Add-ons & promo code step",
    createdAt: minsAgo(180),
    assignedAgent: "Elena Rossi",
    status: "email_sent",
    couponOffered: "WELCOME10",
    followUps: [
      {
        id: "fu-2",
        channel: "email",
        message: "Sent 10% recovery voucher WELCOME10 valid for 24 hours on $50K 1-Step Turbo.",
        sentBy: "Elena Rossi",
        sentAt: minsAgo(110),
      },
    ],
  },
  {
    id: "CHK-8495",
    traderName: "Rohan Deshmukh",
    email: "rohan.deshmukh@email.com",
    phone: "+91 98201 77412",
    kind: "pending_crypto_bank",
    challengeTier: "$100K 2-Step Standard",
    cartValueUsd: 549,
    paymentRail: "Bank Wire",
    dropOffStep: "SEPA / SWIFT reference generated — awaiting receipt",
    createdAt: minsAgo(420),
    invoiceExpiresAt: minsFromNow(920),
    assignedAgent: "Daniel Cooper",
    status: "not_contacted",
    followUps: [],
  },
  {
    id: "CHK-8496",
    traderName: "Amelia O'Connor",
    email: "amelia.oconnor@email.com",
    phone: "+44 7700 900312",
    kind: "abandoned_cart",
    challengeTier: "$25K 2-Step Standard",
    cartValueUsd: 199,
    paymentRail: "Card / Stripe",
    dropOffStep: "Payment method selection",
    createdAt: minsAgo(640),
    assignedAgent: "Maya Okafor",
    status: "recovered",
    couponOffered: "RECOVER10",
    followUps: [
      {
        id: "fu-3",
        channel: "whatsapp",
        message: "Sent checkout resume link + 10% loyalty discount.",
        sentBy: "Maya Okafor",
        sentAt: minsAgo(520),
      },
      {
        id: "fu-4",
        channel: "system",
        message: "Order completed via Stripe ($179.10 net) — account MT5-882411 provisioned.",
        sentBy: "System",
        sentAt: minsAgo(490),
      },
    ],
  },
];

const SLOT = "abandoned-checkouts";
const SERVER_SNAPSHOT = JSON.stringify(DEFAULT_RECORDS);
const listeners = new Set<() => void>();

let state: AbandonedCheckoutRecord[] = loadDemoState(SLOT, storeSchema, DEFAULT_RECORDS);

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function assignCheckoutAgent(id: string, agent: string, actor: string): void {
  const target = state.find((r) => r.id === id);
  if (!target) return;
  state = state.map((r) => (r.id === id ? { ...r, assignedAgent: agent } : r));
  recordAudit({
    action: "Assigned abandoned checkout owner",
    entity: "abandoned-checkout",
    entityId: id,
    summary: `${actor} assigned ${id} (${target.traderName}, $${target.cartValueUsd}) to ${agent}.`,
    severity: "info",
    module: "crm",
  });
  emit();
}

export function sendCheckoutRecovery(
  id: string,
  channel: "email" | "whatsapp",
  message: string,
  actor: string,
  couponCode?: string,
): void {
  const target = state.find((r) => r.id === id);
  if (!target) return;
  const followUp: CheckoutFollowUp = {
    id: `fu-${Date.now().toString(36)}`,
    channel,
    message: message.trim(),
    sentBy: actor,
    sentAt: new Date().toISOString(),
  };
  const nextStatus: AbandonedCheckoutStatus =
    channel === "whatsapp" ? "whatsapp_sent" : "email_sent";
  state = state.map((r) =>
    r.id === id
      ? {
          ...r,
          status: r.status === "recovered" ? "recovered" : nextStatus,
          couponOffered: couponCode?.trim() || r.couponOffered,
          followUps: [followUp, ...r.followUps],
        }
      : r,
  );
  recordAudit({
    action: channel === "whatsapp" ? "Sent WhatsApp checkout recovery" : "Sent Email checkout recovery",
    entity: "abandoned-checkout",
    entityId: id,
    summary: `${actor} sent ${channel} recovery to ${target.traderName} (${target.challengeTier} · $${target.cartValueUsd}).`,
    severity: "info",
    module: "crm",
  });
  emit();
}

export function markCheckoutRecovered(id: string, actor: string): void {
  const target = state.find((r) => r.id === id);
  if (!target) return;
  const followUp: CheckoutFollowUp = {
    id: `fu-${Date.now().toString(36)}`,
    channel: "system",
    message: `Marked recovered by ${actor} — $${target.cartValueUsd} revenue attributed.`,
    sentBy: actor,
    sentAt: new Date().toISOString(),
  };
  state = state.map((r) =>
    r.id === id
      ? {
          ...r,
          status: "recovered",
          followUps: [followUp, ...r.followUps],
        }
      : r,
  );
  recordAudit({
    action: "Marked abandoned checkout recovered",
    entity: "abandoned-checkout",
    entityId: id,
    summary: `${actor} recovered ${id} (${target.traderName} · $${target.cartValueUsd} ${target.challengeTier}).`,
    severity: "info",
    module: "crm",
  });
  emit();
}

export function useAbandonedCheckouts(): AbandonedCheckoutRecord[] {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state),
    () => SERVER_SNAPSHOT,
  );
  return JSON.parse(raw) as AbandonedCheckoutRecord[];
}
