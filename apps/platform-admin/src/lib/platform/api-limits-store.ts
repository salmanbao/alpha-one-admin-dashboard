"use client";

/**
 * Tenant API custom limits, burst RPM overrides, and overage policy store.
 * SSR-safe `useSyncExternalStore` with cross-tab `storage` listener.
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

const STORAGE_KEY = "pfaas:platform-admin:tenant-api-limits";
const POLICY_STORAGE_KEY = "pfaas:platform-admin:tenant-api-policies";

export type ApiOveragePolicy = "throttle" | "bill" | "hard_stop";

export interface TenantApiPolicyOverride {
  overagePolicy: ApiOveragePolicy;
  burstRpmOverride?: number | null;
  updatedAt?: string;
  updatedBy?: string;
}

const EMPTY_LIMITS: Record<string, number | null> = {};
const EMPTY_POLICIES: Record<string, TenantApiPolicyOverride> = {};

let cachedLimits: Record<string, number | null> = EMPTY_LIMITS;
let limitsHydrated = false;
let cachedPolicies: Record<string, TenantApiPolicyOverride> = EMPTY_POLICIES;
let policiesHydrated = false;
let version = 0;

const listeners = new Set<() => void>();

function notify() {
  version += 1;
  listeners.forEach((l) => l());
}

function hydrateLimits(): Record<string, number | null> {
  if (limitsHydrated || typeof window === "undefined") return cachedLimits;
  limitsHydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") cachedLimits = parsed as Record<string, number | null>;
    }
  } catch {
    cachedLimits = EMPTY_LIMITS;
  }
  return cachedLimits;
}

function hydratePolicies(): Record<string, TenantApiPolicyOverride> {
  if (policiesHydrated || typeof window === "undefined") return cachedPolicies;
  policiesHydrated = true;
  try {
    const raw = window.localStorage.getItem(POLICY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        cachedPolicies = parsed as Record<string, TenantApiPolicyOverride>;
      }
    }
  } catch {
    cachedPolicies = EMPTY_POLICIES;
  }
  return cachedPolicies;
}

function persist(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota */
  }
}

function onStorage(ev: StorageEvent) {
  if (ev.key && ev.key !== STORAGE_KEY && ev.key !== POLICY_STORAGE_KEY) return;
  if (!ev.key || ev.key === STORAGE_KEY) {
    limitsHydrated = false;
    hydrateLimits();
  }
  if (!ev.key || ev.key === POLICY_STORAGE_KEY) {
    policiesHydrated = false;
    hydratePolicies();
  }
  notify();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

/** Custom limit for a tenant (null/undefined = plan cap applies). */
export function getCustomLimit(tenantId: string): number | null | undefined {
  return hydrateLimits()[tenantId];
}

/** Current persisted limit map (tenantId -> custom limit or null). */
export function readCustomLimits(): Record<string, number | null> {
  return hydrateLimits();
}

export function useCustomLimits(): Record<string, number | null> {
  return useSyncExternalStore(
    subscribe,
    () => hydrateLimits(),
    () => EMPTY_LIMITS,
  );
}

/**
 * Set (or clear with `null`) a tenant's custom daily API limit.
 * Persists + audits with `tenantId` & `actor`.
 */
export function setCustomLimit(
  tenantId: string,
  tenantName: string,
  limit: number | null,
  planCap: number | null = null,
  actor = "Platform Operator",
  reason?: string,
): number | null {
  const current = hydrateLimits();
  cachedLimits = { ...current, [tenantId]: limit };
  limitsHydrated = true;
  persist(STORAGE_KEY, cachedLimits);
  recordAudit({
    actor,
    action: limit === null ? "api.limit_reset" : "api.limit_change",
    target: tenantId,
    tenantId,
    detail:
      limit === null
        ? `Custom limit cleared for ${tenantName} — plan cap (${planCap ?? "n/a"}/day) applies.${reason ? ` Reason: ${reason}` : ""}`
        : `Custom daily API limit for ${tenantName} set to ${limit.toLocaleString()}/day (plan cap ${planCap ?? "n/a"}/day).${reason ? ` Reason: ${reason}` : ""}`,
    severity: "warning",
  });
  notify();
  return limit;
}

export function readApiPolicies(): Record<string, TenantApiPolicyOverride> {
  return hydratePolicies();
}

export function useApiPolicies(): Record<string, TenantApiPolicyOverride> {
  return useSyncExternalStore(
    subscribe,
    () => hydratePolicies(),
    () => EMPTY_POLICIES,
  );
}

export function setTenantApiPolicy(
  tenantId: string,
  tenantName: string,
  override: { overagePolicy: ApiOveragePolicy; burstRpmOverride?: number | null },
  actor = "Platform Operator",
  reason?: string,
): TenantApiPolicyOverride {
  const current = hydratePolicies();
  const next: TenantApiPolicyOverride = {
    overagePolicy: override.overagePolicy,
    burstRpmOverride: override.burstRpmOverride ?? null,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  cachedPolicies = { ...current, [tenantId]: next };
  policiesHydrated = true;
  persist(POLICY_STORAGE_KEY, cachedPolicies);
  recordAudit({
    actor,
    action: "api.overage_policy_updated",
    target: tenantId,
    tenantId,
    severity: override.overagePolicy === "hard_stop" ? "warning" : "info",
    detail: `API policy for ${tenantName}: ${override.overagePolicy}${override.burstRpmOverride ? ` · burst ${override.burstRpmOverride} req/min` : ""}.${reason ? ` Reason: ${reason}` : ""}`,
  });
  notify();
  return next;
}

export function useApiLimitsVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => {
      hydrateLimits();
      hydratePolicies();
      return version;
    },
    () => 0,
  );
}
