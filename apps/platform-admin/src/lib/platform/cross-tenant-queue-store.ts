"use client";

/**
 * Persisted cross-tenant queue operational state:
 * escalations, SLA acknowledgements, pause/throttle toggles, and requeue logs.
 * (`pfaas:platform-admin:cross-tenant-queues:v1`)
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

const STORAGE_KEY = "pfaas:platform-admin:cross-tenant-queues:v1";

export interface QueueEscalation {
  tenantId: string;
  tenantName: string;
  at: string;
  by: string;
  reason: string;
}

export interface CrossTenantQueueOpsState {
  escalations: Record<string, QueueEscalation>;
  acknowledgedSla: Record<string, { at: string; by: string }>;
  pausedTenants: Record<string, { paused: boolean; reason: string; at: string; by: string }>;
  requeueCounts: Record<string, number>;
}

const DEFAULT_STATE: CrossTenantQueueOpsState = {
  escalations: {},
  acknowledgedSla: {},
  pausedTenants: {},
  requeueCounts: {},
};

let cached: CrossTenantQueueOpsState = DEFAULT_STATE;
let hydrated = false;
const listeners = new Set<() => void>();

function hydrate(): CrossTenantQueueOpsState {
  if (hydrated || typeof window === "undefined") return cached;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CrossTenantQueueOpsState>;
      cached = {
        escalations: parsed.escalations ?? {},
        acknowledgedSla: parsed.acknowledgedSla ?? {},
        pausedTenants: parsed.pausedTenants ?? {},
        requeueCounts: parsed.requeueCounts ?? {},
      };
    }
  } catch {
    cached = DEFAULT_STATE;
  }
  return cached;
}

function write(next: CrossTenantQueueOpsState) {
  cached = next;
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

export function useCrossTenantQueueOps(): CrossTenantQueueOpsState {
  return useSyncExternalStore(subscribe, () => hydrate(), () => DEFAULT_STATE);
}

export function escalateTenantQueue(
  tenantId: string,
  tenantName: string,
  actor: string,
  reason = "Backlog SLA threshold breached",
): void {
  const s = hydrate();
  const at = new Date().toISOString();
  write({
    ...s,
    escalations: {
      ...s.escalations,
      [tenantId]: { tenantId, tenantName, at, by: actor, reason },
    },
  });
  recordAudit({
    actor,
    action: "queues.escalated",
    target: tenantName,
    tenantId,
    severity: "critical",
    detail: `Escalated operational queues for ${tenantName}. Reason: ${reason}`,
  });
}

export function acknowledgeQueueSla(tenantId: string, tenantName: string, actor: string): void {
  const s = hydrate();
  write({
    ...s,
    acknowledgedSla: {
      ...s.acknowledgedSla,
      [tenantId]: { at: new Date().toISOString(), by: actor },
    },
  });
  recordAudit({
    actor,
    action: "queues.sla_acknowledged",
    target: tenantName,
    tenantId,
    severity: "info",
    detail: `Acknowledged SLA breach warning on queues for ${tenantName}.`,
  });
}

export function toggleTenantQueuePause(
  tenantId: string,
  tenantName: string,
  paused: boolean,
  actor: string,
  reason: string,
): void {
  const s = hydrate();
  write({
    ...s,
    pausedTenants: {
      ...s.pausedTenants,
      [tenantId]: { paused, reason, at: new Date().toISOString(), by: actor },
    },
  });
  recordAudit({
    actor,
    action: paused ? "queues.paused" : "queues.resumed",
    target: tenantName,
    tenantId,
    severity: "warning",
    detail: `${paused ? "Paused/throttled" : "Resumed"} background queues for ${tenantName}. Reason: ${reason}`,
  });
}

export function requeueStuckQueueItems(
  tenantId: string,
  tenantName: string,
  count: number,
  actor: string,
): void {
  const s = hydrate();
  write({
    ...s,
    requeueCounts: {
      ...s.requeueCounts,
      [tenantId]: (s.requeueCounts[tenantId] ?? 0) + count,
    },
  });
  recordAudit({
    actor,
    action: "queues.requeued_stuck",
    target: tenantName,
    tenantId,
    severity: "info",
    detail: `Requeued ${count} stuck/overdue item(s) for ${tenantName}.`,
  });
}
