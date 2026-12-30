"use client";

/**
 * Persistent Operational Store for the Tenant Migration Center
 * (`pfaas:demo:tenant-migration-ops`).
 *
 * Stores per-migration metadata outside `@pfaas/platform-core`'s strict
 * `TenantMigration` runtime validator so cross-app schemas stay intact:
 * - Legacy Plan SKU → Target PFaaS Challenge Template crosswalk
 * - Legacy Broker Server → Active Bridge Server crosswalk
 * - Acknowledged financial/compliance anomalies
 * - Dual-control second approver, change ticket reference, and certificate sign-off
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";

const SLOT = "tenant-migration-ops";

const migrationOpsRecordSchema = z.object({
  planCrosswalk: z.record(z.string(), z.string()),
  serverCrosswalk: z.record(z.string(), z.string()),
  acknowledgedAnomalyIds: z.array(z.string()),
  secondApproverName: z.string(),
  changeTicketRef: z.string(),
  signedOffAt: z.string().optional(),
  signedOffBy: z.string().optional(),
});

const storeSchema = z.object({
  byMigrationId: z.record(z.string(), migrationOpsRecordSchema),
});

export type MigrationOpsRecord = z.infer<typeof migrationOpsRecordSchema>;

interface StoreShape {
  byMigrationId: Record<string, MigrationOpsRecord>;
}

const EMPTY_RECORD: MigrationOpsRecord = {
  planCrosswalk: {},
  serverCrosswalk: {},
  acknowledgedAnomalyIds: [],
  secondApproverName: "",
  changeTicketRef: "",
};

const DEFAULT_STATE: StoreShape = {
  byMigrationId: {},
};

const listeners = new Set<() => void>();
let version = 0;

let state: StoreShape = loadDemoState(SLOT, storeSchema, DEFAULT_STATE) as StoreShape;

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function getOrEmpty(migrationId: string): MigrationOpsRecord {
  return state.byMigrationId[migrationId] ?? {
    ...EMPTY_RECORD,
    planCrosswalk: {},
    serverCrosswalk: {},
    acknowledgedAnomalyIds: [],
  };
}

function patchRecord(
  migrationId: string,
  updater: (prev: MigrationOpsRecord) => MigrationOpsRecord,
): void {
  if (!migrationId) return;
  const prev = getOrEmpty(migrationId);
  commit({
    byMigrationId: {
      ...state.byMigrationId,
      [migrationId]: updater(prev),
    },
  });
}

export function useTenantMigrationOpsVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
    () => 0,
  );
}

export function getMigrationOpsRecord(migrationId: string): MigrationOpsRecord {
  return getOrEmpty(migrationId);
}

export function setPlanCrosswalkMapping(
  migrationId: string,
  sourceSku: string,
  targetPlanId: string,
): void {
  patchRecord(migrationId, (prev) => {
    const next = { ...prev.planCrosswalk };
    if (!targetPlanId || targetPlanId === "unmapped") {
      delete next[sourceSku];
    } else {
      next[sourceSku] = targetPlanId;
    }
    return { ...prev, planCrosswalk: next };
  });
}

export function applyPlanCrosswalkBatch(
  migrationId: string,
  map: Record<string, string>,
): void {
  patchRecord(migrationId, (prev) => ({
    ...prev,
    planCrosswalk: { ...prev.planCrosswalk, ...map },
  }));
}

export function setServerCrosswalkMapping(
  migrationId: string,
  sourceServer: string,
  targetServerId: string,
): void {
  patchRecord(migrationId, (prev) => {
    const next = { ...prev.serverCrosswalk };
    if (!targetServerId || targetServerId === "unmapped") {
      delete next[sourceServer];
    } else {
      next[sourceServer] = targetServerId;
    }
    return { ...prev, serverCrosswalk: next };
  });
}

export function applyServerCrosswalkBatch(
  migrationId: string,
  map: Record<string, string>,
): void {
  patchRecord(migrationId, (prev) => ({
    ...prev,
    serverCrosswalk: { ...prev.serverCrosswalk, ...map },
  }));
}

export function toggleAnomalyAcknowledged(
  migrationId: string,
  anomalyId: string,
): void {
  patchRecord(migrationId, (prev) => {
    const set = new Set(prev.acknowledgedAnomalyIds);
    if (set.has(anomalyId)) set.delete(anomalyId);
    else set.add(anomalyId);
    return { ...prev, acknowledgedAnomalyIds: [...set] };
  });
}

export function acknowledgeAllAnomalies(
  migrationId: string,
  anomalyIds: readonly string[],
): void {
  patchRecord(migrationId, (prev) => {
    const set = new Set(prev.acknowledgedAnomalyIds);
    for (const id of anomalyIds) set.add(id);
    return { ...prev, acknowledgedAnomalyIds: [...set] };
  });
}

export function setMigrationGovernanceApproval(
  migrationId: string,
  approval: { secondApproverName: string; changeTicketRef: string },
): void {
  patchRecord(migrationId, (prev) => ({
    ...prev,
    secondApproverName: approval.secondApproverName,
    changeTicketRef: approval.changeTicketRef,
  }));
}

export function recordMigrationCertificateSignOff(
  migrationId: string,
  actor: string,
): void {
  patchRecord(migrationId, (prev) => ({
    ...prev,
    signedOffAt: new Date().toISOString(),
    signedOffBy: actor,
  }));
}
