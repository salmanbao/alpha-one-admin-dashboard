"use client";

import { useMemo, useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { readTenants, useTenants } from "./tenant-store";
import type { TenantContext } from "./types";

const STORAGE_KEY = "pfaas:platform-admin:tenant-risk";

export type RiskTier = "Conservative" | "Balanced" | "Aggressive" | "Restricted";
export type BridgeMode = "STP" | "A-Book" | "Hybrid" | "Direct-LP";
export type RiskStatus = "Normal" | "Watchlist" | "Breached" | "Frozen";

export interface TenantRiskProfile {
  tenantId: string;
  tenantName: string;
  maxFleetDrawdownPct: number;
  dailyLossLimitUsd: number;
  fundedCapitalCapUsd: number;
  maxLeverage: number;
  riskTier: RiskTier;
  autoLiquidationEnabled: boolean;
  bridgeMode: BridgeMode;
  marginCallThresholdPct: number;
  status: RiskStatus;
  notes?: string;
  updatedAt: string;
}

const SEED_OVERRIDES: Record<string, Partial<TenantRiskProfile>> = {
  "tenant-alpha": {
    maxFleetDrawdownPct: 10.0,
    dailyLossLimitUsd: 150000,
    fundedCapitalCapUsd: 10000000,
    maxLeverage: 100,
    riskTier: "Balanced",
    autoLiquidationEnabled: true,
    bridgeMode: "Hybrid",
    marginCallThresholdPct: 80,
    status: "Normal",
    notes: "Standard A/B-book hybrid thresholds verified by risk ops.",
    updatedAt: "2026-11-28T10:30:00.000Z",
  },
  "tenant-beta": {
    maxFleetDrawdownPct: 8.0,
    dailyLossLimitUsd: 100000,
    fundedCapitalCapUsd: 6000000,
    maxLeverage: 50,
    riskTier: "Conservative",
    autoLiquidationEnabled: true,
    bridgeMode: "A-Book",
    marginCallThresholdPct: 85,
    status: "Normal",
    notes: "Direct LP hedging enforced for high-balance funded accounts.",
    updatedAt: "2026-11-28T11:15:00.000Z",
  },
  "tenant-gamma": {
    maxFleetDrawdownPct: 14.0,
    dailyLossLimitUsd: 250000,
    fundedCapitalCapUsd: 20000000,
    maxLeverage: 200,
    riskTier: "Aggressive",
    autoLiquidationEnabled: false,
    bridgeMode: "STP",
    marginCallThresholdPct: 75,
    status: "Watchlist",
    notes: "Elevated intraday volatility on NQ/ES futures; manual desk sign-off.",
    updatedAt: "2026-11-29T09:00:00.000Z",
  },
};

function defaultProfileForTenant(t: TenantContext): TenantRiskProfile {
  const seed = SEED_OVERRIDES[t.id];
  const planCap =
    t.plan === "enterprise"
      ? 20000000
      : t.plan === "scale"
        ? 10000000
        : t.plan === "growth"
          ? 5000000
          : 2000000;
  return {
    tenantId: t.id,
    tenantName: t.name,
    maxFleetDrawdownPct: seed?.maxFleetDrawdownPct ?? 12.0,
    dailyLossLimitUsd: seed?.dailyLossLimitUsd ?? 100000,
    fundedCapitalCapUsd: seed?.fundedCapitalCapUsd ?? planCap,
    maxLeverage: seed?.maxLeverage ?? 100,
    riskTier: seed?.riskTier ?? "Balanced",
    autoLiquidationEnabled: seed?.autoLiquidationEnabled ?? true,
    bridgeMode: seed?.bridgeMode ?? "Hybrid",
    marginCallThresholdPct: seed?.marginCallThresholdPct ?? 80,
    status: t.status === "suspended" ? "Frozen" : (seed?.status ?? "Normal"),
    notes: seed?.notes,
    updatedAt: seed?.updatedAt ?? t.createdAt,
  };
}

type StoredRiskMap = Record<string, Partial<TenantRiskProfile>>;

function readStoredOverrides(): StoredRiskMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as StoredRiskMap;
    }
    if (Array.isArray(parsed)) {
      const map: StoredRiskMap = {};
      for (const item of parsed) {
        if (item && typeof item.tenantId === "string") {
          map[item.tenantId] = item as Partial<TenantRiskProfile>;
        }
      }
      return map;
    }
  } catch {
    /* ignore */
  }
  return {};
}

function writeStoredOverrides(next: StoredRiskMap): void {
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
    window.addEventListener("storage", cb);
  }
  return () => {
    listeners.delete(cb);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", cb);
    }
  };
}

export function mergeTenantRiskProfiles(
  tenants: TenantContext[],
  overrides: StoredRiskMap,
): TenantRiskProfile[] {
  return tenants
    .filter((t) => t.id !== "platform")
    .map((t) => {
      const base = defaultProfileForTenant(t);
      const ov = overrides[t.id];
      if (!ov) return base;
      return {
        ...base,
        ...ov,
        tenantId: t.id,
        tenantName: t.name,
      };
    });
}

export function readTenantRiskProfiles(): TenantRiskProfile[] {
  return mergeTenantRiskProfiles(readTenants(), readStoredOverrides());
}

export function useTenantRiskProfiles(): TenantRiskProfile[] {
  const tenants = useTenants();
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readStoredOverrides()),
    () => "{}",
  );
  return useMemo(() => {
    let overrides: StoredRiskMap = {};
    try {
      overrides = JSON.parse(snapshot) as StoredRiskMap;
    } catch {
      overrides = {};
    }
    return mergeTenantRiskProfiles(tenants, overrides);
  }, [tenants, snapshot]);
}

export function updateTenantRiskProfile(
  tenantId: string,
  patch: Partial<TenantRiskProfile>,
  actor: string = "Console operator",
): { ok: boolean; title: string; description: string } {
  const tenants = readTenants();
  const tenant = tenants.find((t) => t.id === tenantId);
  if (!tenant) {
    return {
      ok: false,
      title: "Tenant not found",
      description: `No tenant record found for ${tenantId}.`,
    };
  }

  const overrides = readStoredOverrides();
  const current = mergeTenantRiskProfiles([tenant], overrides)[0];
  const candidate: TenantRiskProfile = {
    ...current,
    ...patch,
    tenantId: tenant.id,
    tenantName: tenant.name,
    updatedAt: new Date().toISOString(),
  };

  if (
    !Number.isFinite(candidate.maxFleetDrawdownPct) ||
    candidate.maxFleetDrawdownPct <= 0 ||
    candidate.maxFleetDrawdownPct > 50
  ) {
    return {
      ok: false,
      title: "Invalid drawdown ceiling",
      description: "Max fleet drawdown must be between 0.5% and 50%.",
    };
  }
  if (!Number.isFinite(candidate.dailyLossLimitUsd) || candidate.dailyLossLimitUsd <= 0) {
    return {
      ok: false,
      title: "Invalid daily loss limit",
      description: "Daily loss limit must be a positive USD amount.",
    };
  }
  if (!Number.isFinite(candidate.fundedCapitalCapUsd) || candidate.fundedCapitalCapUsd <= 0) {
    return {
      ok: false,
      title: "Invalid funded capital cap",
      description: "Funded capital cap must be a positive USD amount.",
    };
  }
  if (candidate.dailyLossLimitUsd > candidate.fundedCapitalCapUsd) {
    return {
      ok: false,
      title: "Daily loss exceeds funded cap",
      description: "Daily loss limit cannot exceed the funded capital cap.",
    };
  }
  if (
    !Number.isFinite(candidate.maxLeverage) ||
    candidate.maxLeverage < 1 ||
    candidate.maxLeverage > 1000
  ) {
    return {
      ok: false,
      title: "Invalid leverage cap",
      description: "Max leverage must be between 1:1 and 1:1000.",
    };
  }
  if (
    !Number.isFinite(candidate.marginCallThresholdPct) ||
    candidate.marginCallThresholdPct < 10 ||
    candidate.marginCallThresholdPct > 99
  ) {
    return {
      ok: false,
      title: "Invalid margin call threshold",
      description: "Margin call threshold must be between 10% and 99%.",
    };
  }

  writeStoredOverrides({
    ...overrides,
    [tenant.id]: candidate,
  });

  const severity =
    candidate.status === "Frozen" || candidate.status === "Breached"
      ? "critical"
      : candidate.status === "Watchlist" || !candidate.autoLiquidationEnabled
        ? "warning"
        : "info";

  recordAudit({
    actor,
    action: "tenant.risk_profile_updated",
    target: tenant.id,
    tenantId: tenant.id,
    severity,
    detail: `Updated risk limits for ${tenant.name}: tier=${candidate.riskTier}, maxDD=${candidate.maxFleetDrawdownPct}%, leverage=1:${candidate.maxLeverage}, bridge=${candidate.bridgeMode}, status=${candidate.status}.`,
  });

  return {
    ok: true,
    title: "Risk Profile Updated",
    description: `Risk limits and bridge settings saved for ${tenant.name}.`,
  };
}
