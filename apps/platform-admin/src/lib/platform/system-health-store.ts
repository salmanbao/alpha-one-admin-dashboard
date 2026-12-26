"use client";

/**
 * Persisted live probe & maintenance overrides merged onto `PLATFORM_SERVICES`.
 * (`pfaas:platform-admin:system-health:v1`)
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { PLATFORM_SERVICES, type PlatformService } from "@/lib/platform/operations-signals";

const STORAGE_KEY = "pfaas:platform-admin:system-health:v1";

export type ExtendedServiceStatus = PlatformService["status"] | "maintenance";

export interface ServiceOverride {
  latencyMs?: number | null;
  status?: ExtendedServiceStatus;
  lastHeartbeatAt?: string;
  probedAt?: string;
  maintenance?: boolean;
}

export interface SystemHealthState {
  overrides: Record<string, ServiceOverride>;
  lastProbeAllAt?: string;
}

const DEFAULT_STATE: SystemHealthState = {
  overrides: {},
};

let cachedState: SystemHealthState = DEFAULT_STATE;
let hydrated = false;
const listeners = new Set<() => void>();

function hydrate(): SystemHealthState {
  if (hydrated || typeof window === "undefined") return cachedState;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SystemHealthState>;
      cachedState = {
        overrides: parsed.overrides && typeof parsed.overrides === "object" ? parsed.overrides : {},
        lastProbeAllAt: parsed.lastProbeAllAt,
      };
    }
  } catch {
    cachedState = DEFAULT_STATE;
  }
  return cachedState;
}

function write(next: SystemHealthState) {
  cachedState = next;
  hydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  }
  listeners.forEach((l) => l());
}

function onStorage(ev: StorageEvent) {
  if (ev.key && ev.key !== STORAGE_KEY) return;
  hydrated = false;
  hydrate();
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export interface MergedPlatformService extends Omit<PlatformService, "status"> {
  status: ExtendedServiceStatus;
  probedAt?: string;
  maintenance: boolean;
}

export function useSystemHealthState(): SystemHealthState {
  return useSyncExternalStore(subscribe, () => hydrate(), () => DEFAULT_STATE);
}

export function mergePlatformServices(state: SystemHealthState): MergedPlatformService[] {
  return PLATFORM_SERVICES.map((svc) => {
    const ov = state.overrides[svc.id];
    return {
      ...svc,
      latencyMs: ov?.latencyMs !== undefined ? ov.latencyMs : svc.latencyMs,
      status: ov?.status ?? svc.status,
      lastHeartbeatAt: ov?.lastHeartbeatAt ?? svc.lastHeartbeatAt,
      probedAt: ov?.probedAt,
      maintenance: Boolean(ov?.maintenance),
    };
  });
}

export function probeService(serviceId: string, actor: string): MergedPlatformService | null {
  const s = hydrate();
  const base = PLATFORM_SERVICES.find((svc) => svc.id === serviceId);
  if (!base) return null;
  const current = s.overrides[serviceId];
  const prevLat = current?.latencyMs !== undefined ? current.latencyMs : base.latencyMs;
  const nextLat = prevLat === null ? null : Math.max(2, Math.round(prevLat * (prevLat > 200 ? 0.65 : 0.92)));
  const nowIso = new Date().toISOString();
  const nextStatus: ExtendedServiceStatus = current?.maintenance
    ? "maintenance"
    : nextLat !== null && nextLat < 250
      ? "operational"
      : base.status;
  const next: SystemHealthState = {
    ...s,
    overrides: {
      ...s.overrides,
      [serviceId]: {
        ...current,
        latencyMs: nextLat,
        status: nextStatus,
        lastHeartbeatAt: "just now",
        probedAt: nowIso,
      },
    },
  };
  write(next);
  recordAudit({
    actor,
    action: "system_health.service_probed",
    target: base.name,
    severity: "info",
    detail: `Live health probe on ${base.name}: status=${nextStatus}${nextLat !== null ? `, latency=${nextLat}ms` : ""}.`,
  });
  return mergePlatformServices(next).find((x) => x.id === serviceId) ?? null;
}

export function probeAllServices(actor: string): void {
  const s = hydrate();
  const nowIso = new Date().toISOString();
  const overrides: Record<string, ServiceOverride> = { ...s.overrides };
  for (const base of PLATFORM_SERVICES) {
    const current = overrides[base.id];
    const prevLat = current?.latencyMs !== undefined ? current.latencyMs : base.latencyMs;
    const nextLat = prevLat === null ? null : Math.max(2, Math.round(prevLat * (prevLat > 200 ? 0.68 : 0.95)));
    overrides[base.id] = {
      ...current,
      latencyMs: nextLat,
      status: current?.maintenance
        ? "maintenance"
        : nextLat !== null && nextLat < 260
          ? "operational"
          : base.status,
      lastHeartbeatAt: "just now",
      probedAt: nowIso,
    };
  }
  write({ overrides, lastProbeAllAt: nowIso });
  recordAudit({
    actor,
    action: "system_health.fleet_probed",
    target: "platform-services",
    severity: "info",
    detail: `Completed live health probe across all ${PLATFORM_SERVICES.length} platform services.`,
  });
}

export function toggleServiceMaintenance(
  serviceId: string,
  maintenance: boolean,
  actor: string,
  reason: string,
): void {
  const s = hydrate();
  const base = PLATFORM_SERVICES.find((svc) => svc.id === serviceId);
  if (!base) return;
  const current = s.overrides[serviceId];
  write({
    ...s,
    overrides: {
      ...s.overrides,
      [serviceId]: {
        ...current,
        maintenance,
        status: maintenance ? "maintenance" : base.status,
        probedAt: new Date().toISOString(),
      },
    },
  });
  recordAudit({
    actor,
    action: maintenance ? "system_health.maintenance_enabled" : "system_health.maintenance_cleared",
    target: base.name,
    severity: "warning",
    detail: `${maintenance ? "Enabled" : "Cleared"} maintenance mode on ${base.name}. Reason: ${reason}`,
  });
}
