"use client";

/**
 * Send-Based Usage Billing Store — persisted rate-card tiers, keyed per-tenant
 * overage clamps, and acknowledged anomaly baselines.
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

export type SendChannel = "email" | "sms" | "whatsapp" | "push";

export interface SendBillingTier {
  id: string;
  plan: string;
  monthlyFee: number;
  included: Record<SendChannel, number>;
  overageRate: Record<SendChannel, number>;
  marginPct: number;
}

export interface SendBillingState {
  tiers: SendBillingTier[];
  /** Keyed by `${tenantId}:${channel}` -> clamped max billable units */
  clamps: Record<string, number>;
  /** Keyed by `${tenantId}:${channel}` -> ISO timestamp acknowledged */
  ackedAnomalies: Record<string, string>;
}

const STORAGE_KEY = "pfaas:platform-admin:send-billing:v1";
const LEGACY_TIERS_KEY = "pfaas:platform-admin:send-billing-tiers";

const SEED_TIERS: SendBillingTier[] = [
  {
    id: "tier-starter",
    plan: "starter",
    monthlyFee: 890,
    included: { email: 50_000, sms: 2_000, whatsapp: 1_000, push: 25_000 },
    overageRate: { email: 0.0012, sms: 0.018, whatsapp: 0.025, push: 0.0005 },
    marginPct: 32,
  },
  {
    id: "tier-growth",
    plan: "growth",
    monthlyFee: 1_900,
    included: { email: 250_000, sms: 10_000, whatsapp: 5_000, push: 150_000 },
    overageRate: { email: 0.0009, sms: 0.015, whatsapp: 0.022, push: 0.0004 },
    marginPct: 28,
  },
  {
    id: "tier-scale",
    plan: "scale",
    monthlyFee: 4_900,
    included: { email: 1_000_000, sms: 40_000, whatsapp: 20_000, push: 600_000 },
    overageRate: { email: 0.0007, sms: 0.012, whatsapp: 0.018, push: 0.0003 },
    marginPct: 24,
  },
  {
    id: "tier-enterprise",
    plan: "enterprise",
    monthlyFee: 12_000,
    included: { email: 5_000_000, sms: 150_000, whatsapp: 75_000, push: 3_000_000 },
    overageRate: { email: 0.0005, sms: 0.01, whatsapp: 0.015, push: 0.0002 },
    marginPct: 20,
  },
];

const SERVER_STATE: SendBillingState = {
  tiers: SEED_TIERS,
  clamps: {},
  ackedAnomalies: {},
};

function loadState(): SendBillingState {
  if (typeof window === "undefined") return SERVER_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SendBillingState>;
      return {
        tiers: Array.isArray(parsed.tiers) && parsed.tiers.length > 0 ? parsed.tiers : SEED_TIERS,
        clamps: parsed.clamps && typeof parsed.clamps === "object" ? parsed.clamps : {},
        ackedAnomalies:
          parsed.ackedAnomalies && typeof parsed.ackedAnomalies === "object"
            ? parsed.ackedAnomalies
            : {},
      };
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_TIERS_KEY);
    if (legacyRaw) {
      const parsedTiers = JSON.parse(legacyRaw);
      if (Array.isArray(parsedTiers) && parsedTiers.length > 0) {
        return { tiers: parsedTiers, clamps: {}, ackedAnomalies: {} };
      }
    }
    return SERVER_STATE;
  } catch {
    return SERVER_STATE;
  }
}

let cached: SendBillingState = loadState();
const listeners = new Set<() => void>();
let bound = false;

function subscribe(cb: () => void) {
  if (!bound && typeof window !== "undefined") {
    bound = true;
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY || e.key === null) {
        cached = loadState();
        listeners.forEach((l) => l());
      }
    });
  }
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function write(next: SendBillingState) {
  cached = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  listeners.forEach((l) => l());
}

export function useSendBillingStore(): SendBillingState {
  return useSyncExternalStore(
    subscribe,
    () => cached,
    () => SERVER_STATE,
  );
}

export function updateSendBillingTier(tier: SendBillingTier, actor: string): void {
  const nextTiers = cached.tiers.map((t) => (t.id === tier.id ? tier : t));
  write({ ...cached, tiers: nextTiers });
  recordAudit({
    actor,
    action: "send_billing.tier_updated",
    target: tier.plan,
    severity: "warning",
    detail: `Updated ${tier.plan} rate card (margin ${tier.marginPct}%, included email ${tier.included.email.toLocaleString()}).`,
  });
}

export function clampTenantChannelOverage(
  tenantId: string,
  tenantName: string,
  channel: SendChannel,
  clampedUnits: number,
  waivedUsd: number,
  actor: string,
): void {
  const key = `${tenantId}:${channel}`;
  write({
    ...cached,
    clamps: { ...cached.clamps, [key]: Math.max(0, Math.round(clampedUnits)) },
  });
  recordAudit({
    actor,
    action: "send_billing.overage_clamped",
    target: `${tenantName} (${channel})`,
    tenantId,
    severity: "warning",
    detail: `Clamped ${channel.toUpperCase()} billable units to ${clampedUnits.toLocaleString()} for ${tenantName}, waiving $${waivedUsd.toFixed(2)}.`,
  });
}

export function acknowledgeSendAnomaly(
  tenantId: string,
  tenantName: string,
  channel: SendChannel,
  actor: string,
): void {
  const key = `${tenantId}:${channel}`;
  write({
    ...cached,
    ackedAnomalies: { ...cached.ackedAnomalies, [key]: new Date().toISOString() },
  });
  recordAudit({
    actor,
    action: "send_billing.anomaly_rebaselined",
    target: `${tenantName} (${channel})`,
    tenantId,
    severity: "info",
    detail: `Rebaselined ${channel.toUpperCase()} spike anomaly for ${tenantName}.`,
  });
}
