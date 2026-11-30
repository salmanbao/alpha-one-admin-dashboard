"use client";

import { useMemo, useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { readTenants } from "./tenant-store";

const STORAGE_KEY = "pfaas:platform-admin:tenant-risk";

export interface TenantRiskProfile {
  tenantId: string;
  tenantName: string;
  maxFleetDrawdownPct: number;
  dailyLossLimitUsd: number;
  maxLeverage: number;
  riskTier: "Conservative" | "Balanced" | "Aggressive" | "Restricted";
  autoLiquidationEnabled: boolean;
  bridgeMode: "STP" | "A-Book" | "Hybrid" | "Direct-LP";
  marginCallThresholdPct: number;
  status: "Normal" | "Watchlist" | "Breached" | "Frozen";
  updatedAt: string;
}

const DEFAULT_RISK_PROFILES: TenantRiskProfile[] = [
  {
    tenantId: "tenant-apex-01",
    tenantName: "Apex Trader Funded",
    maxFleetDrawdownPct: 12.5,
    dailyLossLimitUsd: 150000,
    maxLeverage: 100,
    riskTier: "Balanced",
    autoLiquidationEnabled: true,
    bridgeMode: "Hybrid",
    marginCallThresholdPct: 80,
    status: "Normal",
    updatedAt: "2026-11-28T10:30:00.000Z",
  },
  {
    tenantId: "tenant-ftmo-02",
    tenantName: "Global Prop Elite",
    maxFleetDrawdownPct: 10.0,
    dailyLossLimitUsd: 250000,
    maxLeverage: 50,
    riskTier: "Conservative",
    autoLiquidationEnabled: true,
    bridgeMode: "A-Book",
    marginCallThresholdPct: 85,
    status: "Normal",
    updatedAt: "2026-11-28T11:15:00.000Z",
  },
  {
    tenantId: "tenant-surge-03",
    tenantName: "Surge Trader Alpha",
    maxFleetDrawdownPct: 15.0,
    dailyLossLimitUsd: 100000,
    maxLeverage: 200,
    riskTier: "Aggressive",
    autoLiquidationEnabled: false,
    bridgeMode: "STP",
    marginCallThresholdPct: 75,
    status: "Watchlist",
    updatedAt: "2026-11-29T09:00:00.000Z",
  },
];

function readRaw(): TenantRiskProfile[] {
  if (typeof window === "undefined") return DEFAULT_RISK_PROFILES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_RISK_PROFILES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    /* fallback */
  }
  return DEFAULT_RISK_PROFILES;
}

function writeRaw(profiles: TenantRiskProfile[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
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
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function readTenantRiskProfiles(): TenantRiskProfile[] {
  const profiles = readRaw();
  const tenants = readTenants();
  const map = new Map(profiles.map((p) => [p.tenantId, p]));
  let mutated = false;

  for (const t of tenants) {
    if (!map.has(t.id)) {
      map.set(t.id, {
        tenantId: t.id,
        tenantName: t.name,
        maxFleetDrawdownPct: 12.0,
        dailyLossLimitUsd: 100000,
        maxLeverage: 100,
        riskTier: "Balanced",
        autoLiquidationEnabled: true,
        bridgeMode: "Hybrid",
        marginCallThresholdPct: 80,
        status: t.status === "suspended" ? "Frozen" : "Normal",
        updatedAt: new Date().toISOString(),
      });
      mutated = true;
    }
  }

  if (mutated) {
    const next = [...map.values()];
    writeRaw(next);
    return next;
  }
  return profiles;
}

export function useTenantRiskProfiles() {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readRaw()),
    () => JSON.stringify(DEFAULT_RISK_PROFILES),
  );
  return useMemo(() => {
    try {
      return JSON.parse(snapshot) as TenantRiskProfile[];
    } catch {
      return DEFAULT_RISK_PROFILES;
    }
  }, [snapshot]);
}

export function updateTenantRiskProfile(
  tenantId: string,
  patch: Partial<TenantRiskProfile>,
): { title: string; description: string } {
  const profiles = readRaw();
  const idx = profiles.findIndex((p) => p.tenantId === tenantId);
  const now = new Date().toISOString();

  if (idx < 0) {
    const newProfile: TenantRiskProfile = {
      tenantId,
      tenantName: tenantId,
      maxFleetDrawdownPct: patch.maxFleetDrawdownPct ?? 12.0,
      dailyLossLimitUsd: patch.dailyLossLimitUsd ?? 100000,
      maxLeverage: patch.maxLeverage ?? 100,
      riskTier: patch.riskTier ?? "Balanced",
      autoLiquidationEnabled: patch.autoLiquidationEnabled ?? true,
      bridgeMode: patch.bridgeMode ?? "Hybrid",
      marginCallThresholdPct: patch.marginCallThresholdPct ?? 80,
      status: patch.status ?? "Normal",
      updatedAt: now,
      ...patch,
    };
    writeRaw([...profiles, newProfile]);
    recordAudit({
      actor: "Console operator",
      action: "tenant.risk_profile_created",
      target: tenantId,
      severity: "warning",
      detail: `Created risk profile for tenant ${tenantId}.`,
    });
    return { title: "Risk Profile Created", description: `Risk profile and limits configured for ${tenantId}.` };
  }

  const updated: TenantRiskProfile = {
    ...profiles[idx],
    ...patch,
    updatedAt: now,
  };
  const next = [...profiles.slice(0, idx), updated, ...profiles.slice(idx + 1)];
  writeRaw(next);

  recordAudit({
    actor: "Console operator",
    action: "tenant.risk_profile_updated",
    target: tenantId,
    severity: patch.status === "Frozen" || patch.status === "Breached" ? "error" : "info",
    detail: `Updated risk parameters for ${updated.tenantName}: tier=${updated.riskTier}, maxDD=${updated.maxFleetDrawdownPct}%, status=${updated.status}.`,
  });

  return {
    title: "Risk Profile Updated",
    description: `Risk limits and bridge settings saved for ${updated.tenantName}.`,
  };
}
