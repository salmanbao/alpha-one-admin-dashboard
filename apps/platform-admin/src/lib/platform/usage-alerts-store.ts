"use client";

/**
 * Usage alert arming & shared enforced hard-cap store.
 * SSR-safe `useSyncExternalStore` with cross-tab `storage` listener.
 * Keys usage alerts by `tenantId` (with fallback read by `tenantName` so
 * existing persisted state and `plans-page.tsx` callers stay compatible).
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

const ALERTS_STORAGE_KEY = "pfaas:platform-admin:usage-alerts";
export const CAPS_STORAGE_KEY = "pfaas:platform-admin:enforced-caps";

const EMPTY_MAP: Record<string, boolean> = {};

let cachedAlerts: Record<string, boolean> = EMPTY_MAP;
let alertsHydrated = false;
let alertsVersion = 0;

let cachedCaps: Record<string, boolean> = EMPTY_MAP;
let capsHydrated = false;

const listeners = new Set<() => void>();

function notify() {
  alertsVersion += 1;
  listeners.forEach((l) => l());
}

function hydrateAlerts(): Record<string, boolean> {
  if (alertsHydrated || typeof window === "undefined") return cachedAlerts;
  alertsHydrated = true;
  try {
    const raw = window.localStorage.getItem(ALERTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") cachedAlerts = parsed as Record<string, boolean>;
    }
  } catch {
    cachedAlerts = EMPTY_MAP;
  }
  return cachedAlerts;
}

function hydrateCaps(): Record<string, boolean> {
  if (capsHydrated || typeof window === "undefined") return cachedCaps;
  capsHydrated = true;
  try {
    const raw = window.localStorage.getItem(CAPS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") cachedCaps = parsed as Record<string, boolean>;
    }
  } catch {
    cachedCaps = EMPTY_MAP;
  }
  return cachedCaps;
}

function persist(key: string, value: Record<string, boolean>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota */
  }
}

function onStorage(ev: StorageEvent) {
  if (ev.key && ev.key !== ALERTS_STORAGE_KEY && ev.key !== CAPS_STORAGE_KEY) return;
  if (!ev.key || ev.key === ALERTS_STORAGE_KEY) {
    alertsHydrated = false;
    hydrateAlerts();
  }
  if (!ev.key || ev.key === CAPS_STORAGE_KEY) {
    capsHydrated = false;
    hydrateCaps();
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

/** Whether 80%/95% usage alerts are armed for a tenant (supports tenantId or legacy tenantName). */
export function areUsageAlertsArmed(tenantNameOrId: string, tenantId?: string): boolean {
  const map = hydrateAlerts();
  if (tenantId && typeof map[tenantId] === "boolean") return map[tenantId];
  return Boolean(map[tenantNameOrId]);
}

/** Toggle usage alerts for a tenant. Persists under `tenantId` + mirrors legacy key. */
export function toggleUsageAlerts(
  tenantName: string,
  tenantId: string,
  actor = "Platform Operator",
): boolean {
  const current = hydrateAlerts();
  const prev = typeof current[tenantId] === "boolean" ? current[tenantId] : Boolean(current[tenantName]);
  const next = !prev;
  cachedAlerts = { ...current, [tenantId]: next, [tenantName]: next };
  alertsHydrated = true;
  persist(ALERTS_STORAGE_KEY, cachedAlerts);
  recordAudit({
    actor,
    action: next ? "usage.alerts_arm" : "usage.alerts_mute",
    target: tenantId,
    tenantId,
    detail: next
      ? `Usage alerts armed for ${tenantName} — tenant notified at 80% and 95% of each plan limit.`
      : `Usage alerts muted for ${tenantName} — no more limit notifications.`,
    severity: next ? "info" : "warning",
  });
  notify();
  return next;
}

/** Subscribe to alert-arm mutations (backwards-compatible with existing callers). */
export function useUsageAlertsVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => {
      hydrateAlerts();
      return alertsVersion;
    },
    () => 0,
  );
}

/* ------------------------------------------------------------------ */
/* Shared Enforced Hard-Caps (plans-page + usage-metering)             */
/* ------------------------------------------------------------------ */

export function readEnforcedCaps(): Record<string, boolean> {
  return hydrateCaps();
}

export function useEnforcedCaps(): Record<string, boolean> {
  return useSyncExternalStore(
    subscribe,
    () => hydrateCaps(),
    () => EMPTY_MAP,
  );
}

export function isTenantCapEnforced(tenantId: string): boolean {
  return Boolean(hydrateCaps()[tenantId]);
}

export function setTenantCapEnforced(
  tenantId: string,
  tenantName: string,
  enforced: boolean,
  actor = "Platform Operator",
  reason = "Usage cap enforcement update",
): boolean {
  const current = hydrateCaps();
  cachedCaps = { ...current, [tenantId]: enforced };
  capsHydrated = true;
  persist(CAPS_STORAGE_KEY, cachedCaps);
  recordAudit({
    actor,
    action: enforced ? "usage.hard_cap_enforced" : "usage.hard_cap_lifted",
    target: tenantId,
    tenantId,
    severity: enforced ? "warning" : "info",
    detail: `${enforced ? "Enforced hard cap" : "Lifted hard cap"} for ${tenantName}. Reason: ${reason}`,
  });
  notify();
  return enforced;
}
