"use client";

/**
 * Persisted Tenant Channel Entitlements store (Pillar 6).
 * Fixes inverted parity bug: enabled channels carry usage/cost,
 * disabled channels ALWAYS carry 0 usage/cost.
 */

import { useMemo, useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { readTenants } from "@/lib/platform/tenant-store";

const STORAGE_KEY = "pfaas:platform-admin:channel-entitlements";

export type ChannelKey = "email" | "sms" | "whatsapp" | "push";

export interface TenantChannelEntitlement {
  tenantId: string;
  name: string;
  channels: Record<ChannelKey, boolean>;
  caps: Record<ChannelKey, number>;
  usage: Record<ChannelKey, number>;
  costCeilings: Record<ChannelKey, number>;
  costUsed: Record<ChannelKey, number>;
  delegated: boolean;
  anomaly?: string;
  approval?: "pending" | "approved" | "none";
}

function buildSeed(): TenantChannelEntitlement[] {
  const tenants = readTenants().filter((t) => t.id !== "platform");
  return tenants.slice(0, 8).map((t, i) => {
    const smsEnabled = i % 2 === 0;
    const whatsappEnabled = i % 3 === 0;
    return {
      tenantId: t.id,
      name: t.name || t.slug || t.id,
      delegated: i % 3 === 0,
      channels: { email: true, sms: smsEnabled, whatsapp: whatsappEnabled, push: true },
      caps: { email: 50000 - i * 2000, sms: 5000, whatsapp: 2000, push: 100000 },
      usage: {
        email: 42000 - i * 1500,
        sms: smsEnabled ? 3400 - i * 180 : 0,
        whatsapp: whatsappEnabled ? 1480 - i * 90 : 0,
        push: 12000 + i * 800,
      },
      costCeilings: { email: 500, sms: 300, whatsapp: 250, push: 100 },
      costUsed: {
        email: 410 - i * 12,
        sms: smsEnabled ? 218 : 0,
        whatsapp: whatsappEnabled ? 164 : 0,
        push: 24 + i * 3,
      },
      anomaly: i === 1 ? "Email utilization at 84% of monthly cap; cost near ceiling" : "",
      approval: i === 1 ? "pending" : "none",
    };
  });
}

function readRaw(): TenantChannelEntitlement[] {
  const defaults = buildSeed();
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as TenantChannelEntitlement[];
    if (!Array.isArray(parsed) || parsed.length === 0) return defaults;
    const byId = new Map(defaults.map((r) => [r.tenantId, r]));
    for (const item of parsed) {
      if (item && typeof item.tenantId === "string") {
        // Normalize parity: disabled channels report 0 usage/cost if corrupted by legacy seed
        byId.set(item.tenantId, {
          ...item,
          usage: {
            email: item.channels.email ? Math.max(0, item.usage.email) : 0,
            sms: item.channels.sms ? Math.max(0, item.usage.sms) : 0,
            whatsapp: item.channels.whatsapp ? Math.max(0, item.usage.whatsapp) : 0,
            push: item.channels.push ? Math.max(0, item.usage.push) : 0,
          },
          costUsed: {
            email: item.channels.email ? Math.max(0, item.costUsed.email) : 0,
            sms: item.channels.sms ? Math.max(0, item.costUsed.sms) : 0,
            whatsapp: item.channels.whatsapp ? Math.max(0, item.costUsed.whatsapp) : 0,
            push: item.channels.push ? Math.max(0, item.costUsed.push) : 0,
          },
        });
      }
    }
    return [...byId.values()];
  } catch {
    return defaults;
  }
}

function writeRaw(next: TenantChannelEntitlement[]): void {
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

export function useChannelEntitlements(): TenantChannelEntitlement[] {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readRaw()),
    () => "[]",
  );
  return useMemo(() => {
    try {
      const parsed = JSON.parse(snapshot) as TenantChannelEntitlement[];
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : buildSeed();
    } catch {
      return buildSeed();
    }
  }, [snapshot]);
}

export function saveChannelEntitlement(
  nextRow: TenantChannelEntitlement,
  actor = "operator",
  reason?: string,
): void {
  const rows = readRaw();
  const normalized: TenantChannelEntitlement = {
    ...nextRow,
    usage: {
      email: nextRow.channels.email ? Math.max(0, nextRow.usage.email) : 0,
      sms: nextRow.channels.sms ? Math.max(0, nextRow.usage.sms) : 0,
      whatsapp: nextRow.channels.whatsapp ? Math.max(0, nextRow.usage.whatsapp) : 0,
      push: nextRow.channels.push ? Math.max(0, nextRow.usage.push) : 0,
    },
    costUsed: {
      email: nextRow.channels.email ? Math.max(0, nextRow.costUsed.email) : 0,
      sms: nextRow.channels.sms ? Math.max(0, nextRow.costUsed.sms) : 0,
      whatsapp: nextRow.channels.whatsapp ? Math.max(0, nextRow.costUsed.whatsapp) : 0,
      push: nextRow.channels.push ? Math.max(0, nextRow.costUsed.push) : 0,
    },
  };
  writeRaw(rows.map((r) => (r.tenantId === nextRow.tenantId ? normalized : r)));
  recordAudit({
    actor,
    action: "entitlement.updated",
    target: nextRow.tenantId,
    tenantId: nextRow.tenantId,
    severity: "info",
    detail: `Updated channel entitlements for ${nextRow.name}${reason ? ` · Reason: ${reason}` : ""}`,
  });
}

export function approveChannelOverage(
  tenantId: string,
  actor = "operator",
  reason?: string,
): void {
  const rows = readRaw();
  const target = rows.find((r) => r.tenantId === tenantId);
  if (!target) return;
  writeRaw(
    rows.map((r) =>
      r.tenantId === tenantId ? { ...r, approval: "approved" as const, anomaly: "" } : r,
    ),
  );
  recordAudit({
    actor,
    action: "entitlement.approve",
    target: tenantId,
    tenantId,
    severity: "info",
    detail: `Approved quota/cost overage request for ${target.name}${reason ? ` · Reason: ${reason}` : ""}`,
  });
}
