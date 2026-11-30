/**
 * Tenant Contracts, Quotas & SLA Entitlements — domain helpers + persistence.
 *
 * Pure calculations (MRR with priceOverride & discountPct, renewal window
 * classification, plan-default entitlement resolution, fleet rollups) are
 * decoupled cleanly from DOM/React so `node:test` verifies them directly.
 */

import type { TenantContext } from "./types";
import { updateTenant } from "./tenant-store";
import { recordAudit } from "./console-store";

export const PLAN_BASE_PRICES: Record<TenantContext["plan"], number> = {
  starter: 890,
  growth: 1900,
  scale: 4900,
  enterprise: 12000,
};

export interface PlanEntitlementDefaults {
  seats: number;
  rateTier: "standard" | "priority" | "dedicated" | "custom";
  supportTier: "standard" | "priority" | "dedicated" | "enterprise_24x7";
  apiCallsPerDay: number;
  storageGb: number;
  eventsPerDay: number;
}

export const PLAN_ENTITLEMENT_DEFAULTS: Record<TenantContext["plan"], PlanEntitlementDefaults> = {
  starter: {
    seats: 5,
    rateTier: "standard",
    supportTier: "standard",
    apiCallsPerDay: 100_000,
    storageGb: 50,
    eventsPerDay: 10_000,
  },
  growth: {
    seats: 15,
    rateTier: "priority",
    supportTier: "priority",
    apiCallsPerDay: 1_000_000,
    storageGb: 250,
    eventsPerDay: 100_000,
  },
  scale: {
    seats: 50,
    rateTier: "dedicated",
    supportTier: "dedicated",
    apiCallsPerDay: 5_000_000,
    storageGb: 1_000,
    eventsPerDay: 500_000,
  },
  enterprise: {
    seats: 250,
    rateTier: "custom",
    supportTier: "enterprise_24x7",
    apiCallsPerDay: 10_000_000,
    storageGb: 2_000,
    eventsPerDay: 1_000_000,
  },
};

export type RenewalStatus =
  | "unconfigured"
  | "expired"
  | "expiring_soon"
  | "upcoming"
  | "healthy";

export function clampDiscountPct(raw?: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Compute a tenant's effective contracted monthly MRR:
 * - If `priceOverride` > 0, apply `discountPct` to `priceOverride`.
 * - Otherwise use the plan catalog base price (no override discount).
 */
export function effectiveMonthlyPrice(
  tenant: Pick<TenantContext, "plan" | "priceOverride" | "discountPct">,
): number {
  const base = PLAN_BASE_PRICES[tenant.plan] ?? 0;
  const hasOverride =
    typeof tenant.priceOverride === "number" &&
    Number.isFinite(tenant.priceOverride) &&
    tenant.priceOverride > 0;
  if (!hasOverride) return base;
  const pct = clampDiscountPct(tenant.discountPct);
  return Math.round((tenant.priceOverride as number) * (1 - pct / 100));
}

export function daysUntilRenewal(
  renewsAt?: string,
  nowMs: number = Date.now(),
): number | null {
  if (!renewsAt) return null;
  const ts = new Date(renewsAt).getTime();
  if (!Number.isFinite(ts)) return null;
  return Math.ceil((ts - nowMs) / 86_400_000);
}

export function renewalStatus(
  renewsAt?: string,
  nowMs: number = Date.now(),
): RenewalStatus {
  const days = daysUntilRenewal(renewsAt, nowMs);
  if (days === null) return "unconfigured";
  if (days < 0) return "expired";
  if (days <= 30) return "expiring_soon";
  if (days <= 60) return "upcoming";
  return "healthy";
}

export function effectiveEntitlements(tenant: TenantContext): {
  seats: number;
  rateTier: string;
  supportTier: string;
  apiCallsPerDay: number;
  storageGb: number;
  eventsPerDay: number;
  hasCustomOverride: boolean;
} {
  const defaults = PLAN_ENTITLEMENT_DEFAULTS[tenant.plan];
  const e = tenant.entitlements;
  const q = e?.quotas;
  return {
    seats: e?.seats ?? defaults.seats,
    rateTier: e?.rateTier ?? defaults.rateTier,
    supportTier: e?.supportTier ?? defaults.supportTier,
    apiCallsPerDay: q?.apiCallsPerDay ?? defaults.apiCallsPerDay,
    storageGb: q?.storageGb ?? defaults.storageGb,
    eventsPerDay: q?.eventsPerDay ?? defaults.eventsPerDay,
    hasCustomOverride: Boolean(
      e?.seats !== undefined ||
        e?.rateTier ||
        e?.supportTier ||
        q?.apiCallsPerDay !== undefined ||
        q?.storageGb !== undefined ||
        q?.eventsPerDay !== undefined,
    ),
  };
}

export interface ContractFleetSummary {
  totalTenants: number;
  contractedMrr: number;
  customPricedCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  unconfiguredContractCount: number;
  unpinnedResidencyCount: number;
}

export function summarizeTenantContracts(
  tenants: TenantContext[],
  nowMs: number = Date.now(),
): ContractFleetSummary {
  const roster = tenants.filter((t) => t.id !== "platform");
  let contractedMrr = 0;
  let customPricedCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let unconfiguredContractCount = 0;
  let unpinnedResidencyCount = 0;

  for (const t of roster) {
    contractedMrr += effectiveMonthlyPrice(t);
    if (t.priceOverride && t.priceOverride > 0) customPricedCount += 1;
    const status = renewalStatus(t.contract?.renewsAt, nowMs);
    if (status === "expiring_soon") expiringSoonCount += 1;
    else if (status === "expired") expiredCount += 1;
    else if (status === "unconfigured") unconfiguredContractCount += 1;
    if (!t.region) unpinnedResidencyCount += 1;
  }

  return {
    totalTenants: roster.length,
    contractedMrr,
    customPricedCount,
    expiringSoonCount,
    expiredCount,
    unconfiguredContractCount,
    unpinnedResidencyCount,
  };
}

export interface CommercialTermsUpdate {
  plan?: TenantContext["plan"];
  billingCycle?: TenantContext["billingCycle"];
  priceOverride?: number;
  discountPct?: number;
  taxId?: string;
  region?: string;
  kycProvider?: string;
  contract?: TenantContext["contract"];
  entitlements?: TenantContext["entitlements"];
}

export function saveTenantCommercialTerms(
  tenant: TenantContext,
  patch: CommercialTermsUpdate,
  actor: string,
): TenantContext {
  const nextPriceOverride =
    patch.priceOverride !== undefined && patch.priceOverride > 0
      ? patch.priceOverride
      : undefined;
  const nextDiscountPct =
    nextPriceOverride !== undefined && patch.discountPct !== undefined
      ? clampDiscountPct(patch.discountPct)
      : undefined;

  const partial: Partial<TenantContext> = {
    plan: patch.plan ?? tenant.plan,
    billingCycle: patch.billingCycle ?? tenant.billingCycle,
    priceOverride: nextPriceOverride ?? 0,
    discountPct: nextDiscountPct ?? 0,
    taxId: patch.taxId?.trim() || undefined,
    region: patch.region?.trim() || undefined,
    kycProvider: patch.kycProvider?.trim() || undefined,
    contract: patch.contract,
    entitlements: patch.entitlements,
  };

  updateTenant(tenant.id, partial);

  const prevMrr = effectiveMonthlyPrice(tenant);
  const nextTenant: TenantContext = { ...tenant, ...partial };
  const nextMrr = effectiveMonthlyPrice(nextTenant);

  recordAudit({
    actor,
    action: "tenant.contract_updated",
    target: tenant.id,
    tenantId: tenant.id,
    severity: prevMrr !== nextMrr || partial.plan !== tenant.plan ? "warning" : "info",
    detail: `Updated MSA/entitlements for ${tenant.name}: plan=${nextTenant.plan}, MRR $${prevMrr.toLocaleString()} -> $${nextMrr.toLocaleString()}, seats=${nextTenant.entitlements?.seats ?? "plan default"}, renewsAt=${nextTenant.contract?.renewsAt ?? "unconfigured"}`,
  });

  return nextTenant;
}
