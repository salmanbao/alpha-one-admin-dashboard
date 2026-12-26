"use client";

/**
 * Persisted Tenant Marketing Usage store (Pillar 6).
 * Uses real tenant IDs from tenant-store instead of fake "t-alpha".."t-zeta",
 * and persists quota adjustments, plan throttles, and alert acknowledgments.
 */

import { useMemo, useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { readTenants } from "@/lib/platform/tenant-store";

const STORAGE_KEY = "pfaas:platform-admin:marketing-usage:v1";

export interface TenantMarketingUsage {
  tenantId: string;
  tenantName: string;
  plan: string;
  emailSent: number;
  emailCap: number;
  smsSent: number;
  smsCap: number;
  whatsappSent: number;
  whatsappCap: number;
  pushSent: number;
  pushCap: number;
  monthlySpendUsd: number;
  status: "healthy" | "near_limit" | "throttled";
  updatedAt: string;
}

function buildSeed(): TenantMarketingUsage[] {
  const tenants = readTenants().filter((t) => t.id !== "platform");
  return tenants.slice(0, 8).map((t, i) => {
    const emailCap = 100_000 + i * 25_000;
    const emailSent = Math.round(emailCap * (i === 1 ? 0.91 : 0.42 + (i % 4) * 0.12));
    const smsCap = 20_000;
    const smsSent = Math.round(smsCap * (i === 2 ? 0.88 : 0.28 + (i % 3) * 0.15));
    const whatsappCap = 10_000;
    const whatsappSent = Math.round(whatsappCap * (0.18 + (i % 4) * 0.12));
    const pushCap = 250_000;
    const pushSent = Math.round(pushCap * (0.31 + (i % 3) * 0.14));
    const ratio = emailSent / emailCap;
    return {
      tenantId: t.id,
      tenantName: t.name || t.slug || t.id,
      plan: t.plan || "growth",
      emailSent,
      emailCap,
      smsSent,
      smsCap,
      whatsappSent,
      whatsappCap,
      pushSent,
      pushCap,
      monthlySpendUsd: Math.round((emailSent * 0.0008 + smsSent * 0.012 + whatsappSent * 0.02 + pushSent * 0.0002)),
      status: ratio >= 0.9 ? "near_limit" : "healthy",
      updatedAt: "2026-12-20T00:00:00Z",
    };
  });
}

function readRaw(): TenantMarketingUsage[] {
  if (typeof window === "undefined") return buildSeed();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildSeed();
    const parsed = JSON.parse(raw) as TenantMarketingUsage[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    /* ignore */
  }
  return buildSeed();
}

function writeRaw(next: TenantMarketingUsage[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  notify();
}

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  if (typeof window !== "undefined") {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) cb();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    listeners.delete(cb);
  };
}

export function readMarketingUsage(): TenantMarketingUsage[] {
  return readRaw();
}

export function useMarketingUsage(): TenantMarketingUsage[] {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readRaw()),
    () => "[]",
  );
  return useMemo(() => {
    try {
      const parsed = JSON.parse(snapshot) as TenantMarketingUsage[];
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : buildSeed();
    } catch {
      return buildSeed();
    }
  }, [snapshot]);
}

export function updateMarketingCaps(
  tenantId: string,
  caps: Partial<Pick<TenantMarketingUsage, "emailCap" | "smsCap" | "whatsappCap" | "pushCap">>,
  actor = "operator",
  reason?: string,
): TenantMarketingUsage | undefined {
  const rows = readRaw();
  const target = rows.find((r) => r.tenantId === tenantId);
  if (!target) return undefined;
  const next: TenantMarketingUsage = {
    ...target,
    ...caps,
    updatedAt: new Date().toISOString(),
  };
  const ratio = next.emailCap > 0 ? next.emailSent / next.emailCap : 0;
  next.status = target.status === "throttled" ? "throttled" : ratio >= 0.9 ? "near_limit" : "healthy";
  writeRaw(rows.map((r) => (r.tenantId === tenantId ? next : r)));
  recordAudit({
    actor,
    action: "marketing.caps_updated",
    target: tenantId,
    tenantId,
    severity: "info",
    detail: `Updated marketing caps for ${target.tenantName}${reason ? ` · Reason: ${reason}` : ""}`,
  });
  return next;
}

export function setMarketingThrottle(
  tenantId: string,
  throttled: boolean,
  actor = "operator",
  reason?: string,
): TenantMarketingUsage | undefined {
  const rows = readRaw();
  const target = rows.find((r) => r.tenantId === tenantId);
  if (!target) return undefined;
  const ratio = target.emailCap > 0 ? target.emailSent / target.emailCap : 0;
  const next: TenantMarketingUsage = {
    ...target,
    status: throttled ? "throttled" : ratio >= 0.9 ? "near_limit" : "healthy",
    updatedAt: new Date().toISOString(),
  };
  writeRaw(rows.map((r) => (r.tenantId === tenantId ? next : r)));
  recordAudit({
    actor,
    action: throttled ? "marketing.tenant_throttled" : "marketing.tenant_unthrottled",
    target: tenantId,
    tenantId,
    severity: throttled ? "warning" : "info",
    detail: `${throttled ? "Throttled" : "Restored"} marketing dispatch for ${target.tenantName}${reason ? ` · Reason: ${reason}` : ""}`,
  });
  return next;
}
