"use client";

/**
 * Rev-Share & Tenant Margin Store — persisted BPS rates, settlement invoice links,
 * and `rev_share.*` approval handler.
 */

import { useSyncExternalStore } from "react";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";

export interface TenantRevShareConfig {
  tenantId: string;
  revShareBps: number;
  monthlyGmvUsd: number;
  kycVerificationsCount: number;
  kycUnitCostUsd: number;
  cmeSeatsCount: number;
  cmeSeatCostUsd: number;
  bridgeHostCostUsd: number;
  aiTokenCostUsd: number;
  lastInvoiceId?: string;
  lastInvoicedAt?: string;
}

const STORAGE_KEY = "pfaas:platform-admin:rev-share:v1";

const SEED_CONFIGS: Record<string, TenantRevShareConfig> = {
  "tenant-alpha": {
    tenantId: "tenant-alpha",
    revShareBps: 150,
    monthlyGmvUsd: 620_000,
    kycVerificationsCount: 410,
    kycUnitCostUsd: 1.65,
    cmeSeatsCount: 42,
    cmeSeatCostUsd: 18,
    bridgeHostCostUsd: 1_250,
    aiTokenCostUsd: 210,
  },
  "tenant-beta": {
    tenantId: "tenant-beta",
    revShareBps: 120,
    monthlyGmvUsd: 480_000,
    kycVerificationsCount: 680,
    kycUnitCostUsd: 1.8,
    cmeSeatsCount: 0,
    cmeSeatCostUsd: 0,
    bridgeHostCostUsd: 1_100,
    aiTokenCostUsd: 380,
  },
  "tenant-gamma": {
    tenantId: "tenant-gamma",
    revShareBps: 80,
    monthlyGmvUsd: 215_000,
    kycVerificationsCount: 540,
    kycUnitCostUsd: 1.95,
    cmeSeatsCount: 165,
    cmeSeatCostUsd: 22,
    bridgeHostCostUsd: 1_800,
    aiTokenCostUsd: 190,
  },
  "tenant-delta": {
    tenantId: "tenant-delta",
    revShareBps: 175,
    monthlyGmvUsd: 1_150_000,
    kycVerificationsCount: 310,
    kycUnitCostUsd: 1.5,
    cmeSeatsCount: 120,
    cmeSeatCostUsd: 15,
    bridgeHostCostUsd: 1_650,
    aiTokenCostUsd: 420,
  },
};

function loadState(): Record<string, TenantRevShareConfig> {
  if (typeof window === "undefined") return SEED_CONFIGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED_CONFIGS;
    const parsed = JSON.parse(raw) as Record<string, TenantRevShareConfig>;
    return parsed && typeof parsed === "object" ? { ...SEED_CONFIGS, ...parsed } : SEED_CONFIGS;
  } catch {
    return SEED_CONFIGS;
  }
}

let cached: Record<string, TenantRevShareConfig> = loadState();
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

function write(next: Record<string, TenantRevShareConfig>) {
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

export function useRevShareConfigs(): Record<string, TenantRevShareConfig> {
  return useSyncExternalStore(
    subscribe,
    () => cached,
    () => SEED_CONFIGS,
  );
}

export function getRevShareConfig(tenantId: string): TenantRevShareConfig {
  return (
    cached[tenantId] ?? {
      tenantId,
      revShareBps: 125,
      monthlyGmvUsd: 180_000,
      kycVerificationsCount: 120,
      kycUnitCostUsd: 1.75,
      cmeSeatsCount: 0,
      cmeSeatCostUsd: 0,
      bridgeHostCostUsd: 800,
      aiTokenCostUsd: 90,
    }
  );
}

export function updateTenantRevShareBps(tenantId: string, nextBps: number, actor: string): number {
  const clamped = Math.max(0, Math.min(500, Math.round(Number.isFinite(nextBps) ? nextBps : 0)));
  const current = getRevShareConfig(tenantId);
  write({
    ...cached,
    [tenantId]: { ...current, revShareBps: clamped },
  });
  recordAudit({
    actor,
    action: "rev_share.bps_updated",
    target: tenantId,
    tenantId,
    severity: "warning",
    detail: `Updated GMV rev-share for ${tenantId} from ${current.revShareBps} bps to ${clamped} bps.`,
  });
  return clamped;
}

export function markRevShareInvoiced(tenantId: string, invoiceId: string): void {
  const current = getRevShareConfig(tenantId);
  write({
    ...cached,
    [tenantId]: {
      ...current,
      lastInvoiceId: invoiceId,
      lastInvoicedAt: new Date().toISOString(),
    },
  });
}

export function applyRevShareApproval(
  request: ApprovalRequest,
): { title: string; description: string } | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";
  if (request.actionKey === "rev_share.bps_override") {
    const tenantId = typeof payload.tenantId === "string" ? payload.tenantId : request.tenantId;
    const revShareBps = typeof payload.revShareBps === "number" ? payload.revShareBps : undefined;
    if (!tenantId || revShareBps === undefined) return;
    const applied = updateTenantRevShareBps(tenantId, revShareBps, actor);
    return {
      title: "Rev-share BPS updated",
      description: `${tenantId} set to ${applied} bps after peer approval.`,
    };
  }
}
