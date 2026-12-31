"use client";

/**
 * Checkout Providers Ops Store — persists MID circuit-breaker states,
 * smart routing rules, soft-decline auto-cascade flag, crypto partial-pay
 * tolerance policy & triage resolutions, rail probes, and audit log under
 * `pfaas:demo:checkout-providers-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import type { CryptoPartialPayCase } from "@pfaas/platform-core";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_CRYPTO_TRIAGE_POLICY,
  SEED_ACQUIRER_MIDS,
  SEED_ROUTING_RULES,
  type AcquirerMidRecord,
  type CheckoutOpsAuditItem,
  type CryptoTriagePolicy,
  type SmartRoutingRule,
} from "@/modules/challenges/checkout-providers-logic";

const midSchema: z.ZodType<AcquirerMidRecord> = z.object({
  id: z.string(),
  name: z.string(),
  processor: z.string(),
  regions: z.array(z.string()),
  status: z.enum(["active", "draining", "halted"]),
  weightPct: z.number(),
  monthlyVolumeCapUsd: z.number(),
  monthlyVolumeUsedUsd: z.number(),
  approvalRatePct: z.number(),
  threeDsFrictionlessPct: z.number(),
  chargebackRatioPct: z.number(),
  rollingReservePct: z.number(),
  reserveHeldUsd: z.number(),
  avgLatencyMs: z.number(),
  feePct: z.number(),
  fixedFeeUsd: z.number(),
  lastWebhookAt: z.string(),
});

const ruleSchema: z.ZodType<SmartRoutingRule> = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  region: z.enum(["ALL", "EU", "UK", "US", "APAC", "LATAM", "HIGH_RISK"]),
  minAmountUsd: z.number(),
  maxAmountUsd: z.number(),
  preferredRail: z.enum(["card", "crypto", "bank"]),
  targetMidId: z.string(),
  force3ds: z.boolean(),
  notes: z.string(),
});

const cryptoPolicySchema: z.ZodType<CryptoTriagePolicy> = z.object({
  autoWaiveUnderUsd: z.number(),
  manualReviewUpToUsd: z.number(),
  quoteExpiryMinutes: z.number(),
  autoRefundOverpayAboveUsd: z.number(),
});

const auditSchema: z.ZodType<CheckoutOpsAuditItem> = z.object({
  id: z.string(),
  action: z.string(),
  summary: z.string(),
  actor: z.string(),
  at: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
});

const storeSchema = z.object({
  cascadeEnabled: z.boolean(),
  mids: z.array(midSchema),
  routingRules: z.array(ruleSchema),
  cryptoPolicy: cryptoPolicySchema,
  cryptoResolutionsById: z.record(
    z.string(),
    z.object({
      status: z.enum(["provisioned", "refunded", "credited"]),
      note: z.string(),
      resolvedBy: z.string(),
      resolvedAt: z.string(),
    }),
  ),
  lastProbedAtByMethod: z.record(
    z.string(),
    z.object({
      at: z.string(),
      latencyMs: z.number(),
      status: z.literal("ok"),
    }),
  ),
  auditHistory: z.array(auditSchema),
});

export interface CheckoutProvidersOpsState {
  cascadeEnabled: boolean;
  mids: AcquirerMidRecord[];
  routingRules: SmartRoutingRule[];
  cryptoPolicy: CryptoTriagePolicy;
  cryptoResolutionsById: Record<
    string,
    {
      status: "provisioned" | "refunded" | "credited";
      note: string;
      resolvedBy: string;
      resolvedAt: string;
    }
  >;
  lastProbedAtByMethod: Record<
    string,
    { at: string; latencyMs: number; status: "ok" }
  >;
  auditHistory: CheckoutOpsAuditItem[];
}

const SLOT = "checkout-providers-ops";
const DEFAULT_STATE: CheckoutProvidersOpsState = {
  cascadeEnabled: true,
  mids: SEED_ACQUIRER_MIDS,
  routingRules: SEED_ROUTING_RULES,
  cryptoPolicy: DEFAULT_CRYPTO_TRIAGE_POLICY,
  cryptoResolutionsById: {},
  lastProbedAtByMethod: {},
  auditHistory: [],
};

let state: CheckoutProvidersOpsState = loadDemoState(
  SLOT,
  storeSchema,
  DEFAULT_STATE,
);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

function appendAudit(
  action: string,
  entityId: string,
  summary: string,
  actor: string,
  severity: "info" | "warning" | "critical" = "info",
): CheckoutOpsAuditItem {
  const item: CheckoutOpsAuditItem = {
    id: `payops-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    action,
    summary,
    actor,
    at: new Date().toISOString(),
    severity,
  };
  recordAudit({
    action,
    entity: "checkout_payment_provider",
    entityId,
    summary: `${summary} (by ${actor})`,
    severity,
    module: "challenges",
  });
  return item;
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export function setCheckoutCascadeEnabled(
  enabled: boolean,
  actor: string,
): void {
  const audit = appendAudit(
    "checkout.cascade.toggled",
    "bridgerpay-cascade",
    `${enabled ? "Enabled" : "Disabled"} smart soft-decline auto-cascading`,
    actor,
    enabled ? "info" : "warning",
  );
  state = {
    ...state,
    cascadeEnabled: enabled,
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function updateAcquirerMid(
  midId: string,
  patch: Partial<
    Pick<AcquirerMidRecord, "status" | "weightPct" | "monthlyVolumeCapUsd">
  >,
  actor: string,
): void {
  const target = state.mids.find((m) => m.id === midId);
  if (!target) return;
  const severity = patch.status === "halted" ? "critical" : patch.status === "draining" ? "warning" : "info";
  const audit = appendAudit(
    "checkout.mid.updated",
    midId,
    `Updated ${target.name} (${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(", ")})`,
    actor,
    severity,
  );
  state = {
    ...state,
    mids: state.mids.map((m) => (m.id === midId ? { ...m, ...patch } : m)),
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function toggleSmartRoutingRule(
  ruleId: string,
  enabled: boolean,
  actor: string,
): void {
  const target = state.routingRules.find((r) => r.id === ruleId);
  if (!target) return;
  const audit = appendAudit(
    "checkout.routing.toggled",
    ruleId,
    `${enabled ? "Enabled" : "Disabled"} routing rule "${target.name}"`,
    actor,
    "info",
  );
  state = {
    ...state,
    routingRules: state.routingRules.map((r) =>
      r.id === ruleId ? { ...r, enabled } : r,
    ),
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function addSmartRoutingRule(
  rule: SmartRoutingRule,
  actor: string,
): void {
  const audit = appendAudit(
    "checkout.routing.created",
    rule.id,
    `Added routing rule "${rule.name}" (${rule.region} $${rule.minAmountUsd}–$${rule.maxAmountUsd} → ${rule.targetMidId})`,
    actor,
    "info",
  );
  state = {
    ...state,
    routingRules: [...state.routingRules, rule],
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function deleteSmartRoutingRule(ruleId: string, actor: string): void {
  const target = state.routingRules.find((r) => r.id === ruleId);
  if (!target) return;
  const audit = appendAudit(
    "checkout.routing.deleted",
    ruleId,
    `Deleted routing rule "${target.name}"`,
    actor,
    "warning",
  );
  state = {
    ...state,
    routingRules: state.routingRules.filter((r) => r.id !== ruleId),
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function updateCryptoTriagePolicy(
  policy: CryptoTriagePolicy,
  actor: string,
): void {
  const audit = appendAudit(
    "checkout.crypto_policy.updated",
    "crypto-triage-policy",
    `Updated crypto tolerance policy (auto-waive <= $${policy.autoWaiveUnderUsd}, manual <= $${policy.manualReviewUpToUsd}, expiry ${policy.quoteExpiryMinutes}m)`,
    actor,
    "info",
  );
  state = {
    ...state,
    cryptoPolicy: { ...policy },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function resolveCryptoPartialCase(
  item: CryptoPartialPayCase,
  resolution: "provisioned" | "refunded" | "credited",
  note: string,
  actor: string,
): void {
  const nowIso = new Date().toISOString();
  const audit = appendAudit(
    `crypto.triage.${resolution}`,
    item.id,
    `Resolved ${item.issueType} (${item.orderId}, ${item.traderName}) via ${resolution}: ${note.trim()}`,
    actor,
    "info",
  );
  state = {
    ...state,
    cryptoResolutionsById: {
      ...state.cryptoResolutionsById,
      [item.id]: {
        status: resolution,
        note: note.trim(),
        resolvedBy: actor,
        resolvedAt: nowIso,
      },
    },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function recordMethodHealthProbe(
  methodId: string,
  methodLabel: string,
  latencyMs: number,
  actor: string,
): void {
  const nowIso = new Date().toISOString();
  const audit = appendAudit(
    "checkout.rail.probed",
    methodId,
    `Probed ${methodLabel} rail health — HTTP 200 OK (${latencyMs}ms)`,
    actor,
    "info",
  );
  state = {
    ...state,
    lastProbedAtByMethod: {
      ...state.lastProbedAtByMethod,
      [methodId]: { at: nowIso, latencyMs, status: "ok" },
    },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function resetCheckoutProvidersOps(actor: string): void {
  const audit = appendAudit(
    "checkout.ops.reset",
    "all",
    "Reset MID states, routing rules, crypto triage policy & resolutions to defaults",
    actor,
    "warning",
  );
  state = {
    ...DEFAULT_STATE,
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

/* ------------------------------------------------------------------ */
/* Subscription Hook                                                   */
/* ------------------------------------------------------------------ */

export function useCheckoutProvidersOpsState(): CheckoutProvidersOpsState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => DEFAULT_STATE,
  );
}
