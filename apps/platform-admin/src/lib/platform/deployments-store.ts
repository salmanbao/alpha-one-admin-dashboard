"use client";

/**
 * Deployments store — full persisted deployment lifecycle, canary traffic
 * progression, service breakdown synced to `currentVersion`, and two-operator
 * rollback + production PITR approval handlers.
 *
 * Persisted under `pfaas:platform-admin:deployments` (`useSyncExternalStore`,
 * SSR-safe cached snapshots).
 */

import { useSyncExternalStore } from "react";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";
import { restorePITR } from "@/lib/platform/backups-dr-store";

const STORAGE_KEY = "pfaas:platform-admin:deployments";

export type DeploymentEnvironment = "production" | "canary" | "staging";

export interface DeploymentServiceStatus {
  id: string;
  name: string;
  status: "healthy" | "running" | "degraded" | "paused";
  lastRestartAt?: string;
}

export interface Deployment {
  version: string;
  timestamp: string;
  deployedAtIso?: string;
  commit: string;
  digest: string;
  status: "production" | "canary" | "staging" | "rollback" | "failed";
  environment?: DeploymentEnvironment;
  canaryPct?: number;
  services: number;
  isCurrent?: boolean;
  releaseNotes?: string;
  schemaMigration?: boolean;
  deployedBy?: string;
}

export interface DeploymentsState {
  currentVersion: string;
  lastRollbackTo?: string;
  deployments: Deployment[];
  serviceStatuses: DeploymentServiceStatus[];
}

const BASE_MS = Date.UTC(2026, 11, 25, 13, 0, 0);
const hoursAgo = (h: number) => new Date(BASE_MS - h * 3_600_000).toISOString();

const SEED_SERVICES: DeploymentServiceStatus[] = [
  { id: "api-gateway", name: "API Gateway", status: "healthy" },
  { id: "web-console", name: "Platform Admin UI", status: "healthy" },
  { id: "prop-admin", name: "Prop Operator Console", status: "healthy" },
  { id: "trader-portal", name: "Trader Portal & Terminal", status: "healthy" },
  { id: "mt5-bridge", name: "MT5 Bridge Relay", status: "degraded" },
  { id: "ctrader-gw", name: "cTrader Gateway", status: "healthy" },
  { id: "risk-engine", name: "Real-Time Risk Engine", status: "healthy" },
  { id: "payout-worker", name: "Payout Settlement Worker", status: "healthy" },
  { id: "kyc-webhook", name: "KYC / KYT Webhook Ingest", status: "healthy" },
  { id: "notif-dispatch", name: "Notification Dispatcher", status: "healthy" },
  { id: "provider-health", name: "Provider Health Check", status: "running" },
  { id: "audit-archive", name: "Audit Archive Job", status: "paused" },
];

const SEED_DEPLOYMENTS: Deployment[] = [
  {
    version: "v1.9.0-rc1",
    timestamp: hoursAgo(1),
    deployedAtIso: hoursAgo(1),
    commit: "9e4a1f2",
    digest: "sha256:aa12…9c40",
    status: "canary",
    environment: "canary",
    canaryPct: 15,
    services: 12,
    isCurrent: false,
    releaseNotes: "Adaptive payout throttling, faster MT5 tick coalescing, expanded OPRA fee ledger.",
    schemaMigration: true,
    deployedBy: "Alex Morgan",
  },
  {
    version: "v1.8.0",
    timestamp: hoursAgo(3),
    deployedAtIso: hoursAgo(3),
    commit: "a4f2c9b",
    digest: "sha256:8e9f…d2c1",
    status: "production",
    environment: "production",
    canaryPct: 100,
    services: 12,
    isCurrent: true,
    releaseNotes: "Pillar 4 treasury reconciliation, maker-checker diff viewer, dual-key vault rotation.",
    schemaMigration: false,
    deployedBy: "Alex Morgan",
  },
  {
    version: "v1.7.9",
    timestamp: hoursAgo(48),
    deployedAtIso: hoursAgo(48),
    commit: "b7e3d1a",
    digest: "sha256:5c1d…9a3f",
    status: "production",
    environment: "production",
    canaryPct: 100,
    services: 12,
    isCurrent: false,
    releaseNotes: "Risk alert deduplication and cross-tenant audit cursor fixes.",
    schemaMigration: false,
    deployedBy: "Priya Shah",
  },
  {
    version: "v1.7.8",
    timestamp: hoursAgo(120),
    deployedAtIso: hoursAgo(120),
    commit: "c2f8a4e",
    digest: "sha256:3b7e…1f2c",
    status: "production",
    environment: "production",
    canaryPct: 100,
    services: 12,
    isCurrent: false,
    releaseNotes: "White-label branding DNS verifier and checkout method ordering.",
    schemaMigration: true,
    deployedBy: "Priya Shah",
  },
  {
    version: "v1.7.7",
    timestamp: hoursAgo(192),
    deployedAtIso: hoursAgo(192),
    commit: "d9a1c5b",
    digest: "sha256:7f3a…e8b1",
    status: "rollback",
    environment: "production",
    canaryPct: 0,
    services: 11,
    isCurrent: false,
    releaseNotes: "Rolled back due to elevated webhook retry latency on EU-West relay.",
    schemaMigration: false,
    deployedBy: "Alex Morgan",
  },
  {
    version: "v1.7.6",
    timestamp: hoursAgo(288),
    deployedAtIso: hoursAgo(288),
    commit: "e5b2d7c",
    digest: "sha256:1c9f…4a6e",
    status: "failed",
    environment: "staging",
    canaryPct: 0,
    services: 10,
    isCurrent: false,
    releaseNotes: "Aborted during staging smoke test — schema index timeout.",
    schemaMigration: true,
    deployedBy: "CI Release Bot",
  },
];

const DEFAULT_STATE: DeploymentsState = {
  currentVersion: "v1.8.0",
  deployments: SEED_DEPLOYMENTS,
  serviceStatuses: SEED_SERVICES,
};

let cachedState: DeploymentsState = DEFAULT_STATE;
let hydrated = false;
const listeners = new Set<() => void>();

function normalizeState(raw?: Partial<DeploymentsState>): DeploymentsState {
  const currentVersion = typeof raw?.currentVersion === "string" ? raw.currentVersion : DEFAULT_STATE.currentVersion;
  const deployments = Array.isArray(raw?.deployments) && raw.deployments.length > 0
    ? raw.deployments.map((d) => ({
        ...d,
        deployedAtIso: d.deployedAtIso ?? d.timestamp,
        isCurrent: d.version === currentVersion,
      }))
    : SEED_DEPLOYMENTS.map((d) => ({ ...d, isCurrent: d.version === currentVersion }));

  const serviceStatuses = Array.isArray(raw?.serviceStatuses) && raw.serviceStatuses.length > 0
    ? raw.serviceStatuses
    : SEED_SERVICES;

  return {
    currentVersion,
    lastRollbackTo: raw?.lastRollbackTo,
    deployments,
    serviceStatuses,
  };
}

function hydrateOnce(): DeploymentsState {
  if (hydrated || typeof window === "undefined") return cachedState;
  hydrated = true;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      cachedState = normalizeState(JSON.parse(stored) as Partial<DeploymentsState>);
    }
  } catch {
    cachedState = DEFAULT_STATE;
  }
  return cachedState;
}

function writeRaw(next: DeploymentsState): void {
  cachedState = normalizeState(next);
  hydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedState));
    } catch {
      /* ignore quota */
    }
  }
  listeners.forEach((l) => l());
}

function onStorage(ev: StorageEvent) {
  if (ev.key && ev.key !== STORAGE_KEY) return;
  hydrated = false;
  hydrateOnce();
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

export function readDeploymentsState(): DeploymentsState {
  return hydrateOnce();
}

export function useDeploymentsState(): DeploymentsState {
  return useSyncExternalStore(
    subscribe,
    () => hydrateOnce(),
    () => DEFAULT_STATE,
  );
}

/** Resolve the live deployment list with currentVersion marked accurately. */
export function readDeployments(): Deployment[] {
  return hydrateOnce().deployments;
}

export function promoteDeployment(
  version: string,
  targetEnv: DeploymentEnvironment,
  actor: string,
  reason = "Scheduled release promotion",
): { ok: boolean; error?: string } {
  const s = hydrateOnce();
  const target = s.deployments.find((d) => d.version === version);
  if (!target) return { ok: false, error: `Deployment ${version} not found.` };
  if (target.status === "failed") {
    return { ok: false, error: "Failed deployments cannot be promoted directly." };
  }
  const nowIso = new Date().toISOString();
  const nextCurrent = targetEnv === "production" ? version : s.currentVersion;
  const deployments = s.deployments.map((d) => {
    if (d.version === version) {
      return {
        ...d,
        status: targetEnv === "production" ? ("production" as const) : targetEnv,
        environment: targetEnv,
        canaryPct: targetEnv === "production" ? 100 : targetEnv === "canary" ? Math.max(5, d.canaryPct ?? 10) : 0,
        isCurrent: d.version === nextCurrent,
        deployedAtIso: nowIso,
        timestamp: nowIso,
        deployedBy: actor,
      };
    }
    return {
      ...d,
      isCurrent: d.version === nextCurrent,
    };
  });
  writeRaw({ ...s, currentVersion: nextCurrent, deployments });
  recordAudit({
    actor,
    action: "platform.deployment_promoted",
    target: version,
    severity: targetEnv === "production" ? "warning" : "info",
    detail: `Promoted ${version} to ${targetEnv}. Reason: ${reason}`,
  });
  return { ok: true };
}

export function updateCanaryTraffic(
  version: string,
  canaryPct: number,
  actor: string,
): { ok: boolean; error?: string } {
  const s = hydrateOnce();
  const clamped = Math.max(0, Math.min(100, Math.round(canaryPct)));
  const target = s.deployments.find((d) => d.version === version);
  if (!target) return { ok: false, error: "Deployment not found." };
  const nextCurrent = clamped === 100 ? version : s.currentVersion;
  const deployments = s.deployments.map((d) => {
    if (d.version === version) {
      return {
        ...d,
        canaryPct: clamped,
        status: clamped === 100 ? ("production" as const) : ("canary" as const),
        environment: clamped === 100 ? ("production" as const) : ("canary" as const),
        isCurrent: d.version === nextCurrent,
      };
    }
    return { ...d, isCurrent: d.version === nextCurrent };
  });
  writeRaw({ ...s, currentVersion: nextCurrent, deployments });
  recordAudit({
    actor,
    action: clamped === 100 ? "platform.canary_promoted_full" : "platform.canary_traffic_adjusted",
    target: version,
    severity: clamped >= 50 ? "warning" : "info",
    detail: `Adjusted canary traffic for ${version} to ${clamped}%.`,
  });
  return { ok: true };
}

export function abortCanary(
  version: string,
  actor: string,
  reason: string,
): { ok: boolean; error?: string } {
  const s = hydrateOnce();
  const target = s.deployments.find((d) => d.version === version);
  if (!target) return { ok: false, error: "Deployment not found." };
  const deployments = s.deployments.map((d) =>
    d.version === version
      ? { ...d, canaryPct: 0, status: "rollback" as const, environment: "staging" as const, isCurrent: false }
      : d,
  );
  writeRaw({ ...s, deployments });
  recordAudit({
    actor,
    action: "platform.canary_aborted",
    target: version,
    severity: "warning",
    detail: `Aborted canary ${version} (0% traffic). Reason: ${reason}`,
  });
  return { ok: true };
}

export function restartService(serviceId: string, actor: string): void {
  const s = hydrateOnce();
  const svc = s.serviceStatuses.find((item) => item.id === serviceId);
  if (!svc) return;
  const nowIso = new Date().toISOString();
  writeRaw({
    ...s,
    serviceStatuses: s.serviceStatuses.map((item) =>
      item.id === serviceId ? { ...item, status: "healthy", lastRestartAt: nowIso } : item,
    ),
  });
  recordAudit({
    actor,
    action: "platform.service_restarted",
    target: svc.name,
    severity: "warning",
    detail: `Restarted ${svc.name} on release ${s.currentVersion}.`,
  });
}

/** Apply an approved platform mutation (rollback or production PITR) — called once by the approval bridge. */
export function applyPlatformApproval(request: ApprovalRequest): { title: string; description: string } | void {
  const approver = request.approver?.name ?? "second operator";
  if (request.actionKey === "platform.pitr_restore") {
    const p = request.payload as
      | { artifactId: string; timestamp: string; environment: string; reason: string }
      | undefined;
    if (!p?.artifactId) return;
    const reason = (p.reason || request.detail || "Approved production PITR restore").trim();
    const res = restorePITR(p.artifactId, approver, {
      timestamp: p.timestamp,
      environment: p.environment,
      reason: `${reason} (initiated by ${request.initiator.name})`,
    });
    return {
      title: res.title,
      description: `${p.artifactId} production cutover to ${p.environment} approved by ${approver}.`,
    };
  }

  if (request.actionKey === "platform.rollback") {
    const mutation = request.payload as { targetVersion: string; reason?: string } | undefined;
    if (!mutation?.targetVersion) return;
    const s = hydrateOnce();
    const previous = s.currentVersion;
    const reason = (mutation.reason || request.detail || "Manual rollback").trim();
    const deployments = s.deployments.map((d) => {
      if (d.version === mutation.targetVersion) {
        return { ...d, status: "production" as const, environment: "production" as const, canaryPct: 100, isCurrent: true };
      }
      if (d.version === previous && previous !== mutation.targetVersion) {
        return { ...d, status: "rollback" as const, isCurrent: false };
      }
      return { ...d, isCurrent: false };
    });
    writeRaw({
      ...s,
      currentVersion: mutation.targetVersion,
      lastRollbackTo: mutation.targetVersion,
      deployments,
    });
    recordAudit({
      actor: approver,
      action: "platform.rollback_applied",
      target: mutation.targetVersion,
      severity: "warning",
      detail: `Rolled back from ${previous} to ${mutation.targetVersion}; initiated by ${request.initiator.name}; reason: ${reason}`,
    });
    return {
      title: "Rollback applied",
      description: `Production is now ${mutation.targetVersion} — approved by ${approver}.`,
    };
  }
}
