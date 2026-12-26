"use client";

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

/**
 * Backups & Disaster Recovery store — shared source of truth for backup
 * artifacts, WAL/full backup timestamps, RPO/RTO compliance, restore drills,
 * and point-in-time restores. Persisted under `pfaas:platform-admin:backups-dr`.
 */

const STORAGE_KEY = "pfaas:platform-admin:backups-dr";

export interface BackupArtifact {
  id: string;
  type: "full" | "wal";
  region: string;
  sizeGb: number;
  checksum: string;
  encryption: string;
  createdAt: string;
  verifiedAt?: string;
  retentionDays: number;
  policyId?: string;
  status: "verified" | "pending_verify" | "expired";
}

export interface BackupEvent {
  id: string;
  type: "verify" | "drill" | "restore" | "snapshot";
  action: "verify" | "drill_started" | "restore_pitr" | "snapshot_created";
  status: "queued" | "running" | "completed" | "failed";
  target?: string;
  region?: string;
  environment?: string;
  rtoMinutes?: number;
  startedAt: string;
  finishedAt?: string;
  detail?: string;
}

export interface BackupState {
  lastVerify?: string;
  lastDrill?: string;
  drillStatus?: string;
  lastDrillRtoMinutes?: number;
  lastRestore?: string;
  lastWalAt: string;
  lastFullAt: string;
  rpoTargetHours: number;
  rtoTargetMinutes: number;
  artifacts: BackupArtifact[];
  events: BackupEvent[];
}

const BASE_MS = Date.UTC(2026, 11, 25, 13, 0, 0);
const minsAgo = (m: number) => new Date(BASE_MS - m * 60_000).toISOString();
const hoursAgo = (h: number) => new Date(BASE_MS - h * 3_600_000).toISOString();

const SEED_ARTIFACTS: BackupArtifact[] = [
  {
    id: "WAL-2026-12-25-12h",
    type: "wal",
    region: "us-east-1",
    sizeGb: 18.4,
    checksum: "sha256:4f8d…91be",
    encryption: "KMS-CMK",
    createdAt: minsAgo(45),
    verifiedAt: minsAgo(32),
    retentionDays: 14,
    policyId: "pol-001",
    status: "verified",
  },
  {
    id: "FULL-2026-12-25-02h",
    type: "full",
    region: "us-east-1 / eu-west-1",
    sizeGb: 412.6,
    checksum: "sha256:7a2c…3f04",
    encryption: "KMS-CMK",
    createdAt: hoursAgo(11),
    verifiedAt: hoursAgo(10),
    retentionDays: 90,
    policyId: "pol-002",
    status: "verified",
  },
  {
    id: "FULL-2026-12-24-02h",
    type: "full",
    region: "us-east-1 / eu-west-1",
    sizeGb: 409.1,
    checksum: "sha256:b9e1…88aa",
    encryption: "AES-256-GCM",
    createdAt: hoursAgo(35),
    verifiedAt: hoursAgo(34),
    retentionDays: 90,
    policyId: "pol-002",
    status: "verified",
  },
];

const DEFAULT_STATE: BackupState = {
  lastVerify: minsAgo(32),
  lastDrill: hoursAgo(72),
  drillStatus: "passed",
  lastDrillRtoMinutes: 11.4,
  lastRestore: undefined,
  lastWalAt: minsAgo(45),
  lastFullAt: hoursAgo(11),
  rpoTargetHours: 6,
  rtoTargetMinutes: 15,
  artifacts: SEED_ARTIFACTS,
  events: [
    {
      id: "ev-seed-1",
      type: "verify",
      action: "verify",
      status: "completed",
      target: "WAL-2026-12-25-12h",
      region: "us-east-1",
      startedAt: minsAgo(32),
      finishedAt: minsAgo(32),
      detail: "Automated SHA-256 integrity verification passed.",
    },
    {
      id: "ev-seed-2",
      type: "drill",
      action: "drill_started",
      status: "completed",
      target: "FULL-2026-12-24-02h",
      region: "eu-west-1",
      rtoMinutes: 11.4,
      startedAt: hoursAgo(72),
      finishedAt: hoursAgo(72),
      detail: "Isolated failover drill passed within 15m RTO target (11.4m measured).",
    },
  ],
};

let cachedState: BackupState = DEFAULT_STATE;
let hydrated = false;
const listeners = new Set<() => void>();

function normalizeState(parsed?: Partial<BackupState>): BackupState {
  return {
    ...DEFAULT_STATE,
    ...parsed,
    artifacts:
      Array.isArray(parsed?.artifacts) && parsed.artifacts.length > 0
        ? parsed.artifacts
        : SEED_ARTIFACTS,
    events: Array.isArray(parsed?.events) ? parsed.events : DEFAULT_STATE.events,
  };
}

function hydrateOnce(): BackupState {
  if (hydrated || typeof window === "undefined") return cachedState;
  hydrated = true;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      cachedState = normalizeState(JSON.parse(stored) as Partial<BackupState>);
    }
  } catch {
    cachedState = DEFAULT_STATE;
  }
  return cachedState;
}

function writeRaw(next: BackupState): void {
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

export function readBackupsDr(): BackupState {
  return hydrateOnce();
}

export function useBackupsDr(): BackupState {
  return useSyncExternalStore(
    subscribe,
    () => hydrateOnce(),
    () => DEFAULT_STATE,
  );
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export function createBackupSnapshot(
  input: {
    type?: "full" | "wal";
    region?: string;
    sizeGb?: number;
    encryption?: string;
    retentionDays?: number;
    policyId?: string;
    label?: string;
  },
  actor: string,
): BackupArtifact {
  const nowIso = new Date().toISOString();
  const type = input.type ?? "full";
  const prefix = type === "wal" ? "WAL" : "FULL";
  const id = `${prefix}-${nowIso.slice(0, 10)}-${nowIso.slice(11, 16).replace(":", "")}`;
  const hex = Math.abs(id.split("").reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7))
    .toString(16)
    .padStart(8, "0");
  const artifact: BackupArtifact = {
    id,
    type,
    region: input.region ?? "us-east-1 / eu-west-1",
    sizeGb: Number((input.sizeGb ?? (type === "wal" ? 19.2 : 415.4)).toFixed(1)),
    checksum: `sha256:${hex.slice(0, 4)}…${hex.slice(4, 8)}`,
    encryption: input.encryption ?? "KMS-CMK",
    createdAt: nowIso,
    verifiedAt: undefined,
    retentionDays: input.retentionDays ?? 90,
    policyId: input.policyId,
    status: "pending_verify",
  };
  const event: BackupEvent = {
    id: `snap-${Date.now()}`,
    type: "snapshot",
    action: "snapshot_created",
    status: "completed",
    target: artifact.id,
    region: artifact.region,
    startedAt: nowIso,
    finishedAt: nowIso,
    detail: `${input.label ?? (type === "wal" ? "WAL archive" : "Full snapshot")} captured (${artifact.sizeGb} GB, ${artifact.encryption}).`,
  };
  const state = hydrateOnce();
  writeRaw({
    ...state,
    lastWalAt: type === "wal" ? nowIso : state.lastWalAt,
    lastFullAt: type === "full" ? nowIso : state.lastFullAt,
    artifacts: [artifact, ...state.artifacts],
    events: [event, ...state.events],
  });
  recordAudit({
    actor,
    action: "backups.snapshot_created",
    target: artifact.id,
    severity: "info",
    detail: event.detail,
  });
  return artifact;
}

export function verifyBackup(
  actor: string,
  artifactId?: string,
): { title: string; description: string } {
  const nowIso = new Date().toISOString();
  const state = hydrateOnce();
  const targetId = artifactId ?? state.artifacts[0]?.id ?? "WAL-latest";
  const event: BackupEvent = {
    id: `bk-${Date.now()}`,
    type: "verify",
    action: "verify",
    status: "completed",
    target: targetId,
    startedAt: nowIso,
    finishedAt: nowIso,
    detail: `Integrity check completed for ${targetId} — SHA-256 checksums valid.`,
  };
  writeRaw({
    ...state,
    lastVerify: nowIso,
    artifacts: state.artifacts.map((a) =>
      a.id === targetId ? { ...a, verifiedAt: nowIso, status: "verified" as const } : a,
    ),
    events: [event, ...state.events],
  });
  recordAudit({
    actor,
    action: "backups.verify",
    target: targetId,
    severity: "info",
    detail: event.detail,
  });
  return {
    title: "Backup verified",
    description: `Integrity check passed for ${targetId}.`,
  };
}

export function startDrill(
  actor: string,
  opts?: { snapshotId?: string; region?: string; checks?: string[]; rtoMinutes?: number },
): { title: string; description: string } {
  const nowIso = new Date().toISOString();
  const state = hydrateOnce();
  const target = opts?.snapshotId ?? state.artifacts[0]?.id ?? "FULL-latest";
  const region = opts?.region ?? "eu-west-1";
  const rtoMinutes = opts?.rtoMinutes ?? Number((9.5 + (target.length % 5) * 0.8).toFixed(1));
  const checkNote = opts?.checks?.length ? ` Checks: ${opts.checks.join(", ")}.` : "";
  const event: BackupEvent = {
    id: `drill-${Date.now()}`,
    type: "drill",
    action: "drill_started",
    status: "completed",
    target,
    region,
    rtoMinutes,
    startedAt: nowIso,
    finishedAt: nowIso,
    detail: `Restore drill for ${target} in ${region} passed in ${rtoMinutes}m RTO.${checkNote}`,
  };
  writeRaw({
    ...state,
    lastDrill: nowIso,
    drillStatus: "passed",
    lastDrillRtoMinutes: rtoMinutes,
    events: [event, ...state.events],
  });
  recordAudit({
    actor,
    action: "backups.drill_started",
    target,
    severity: "warning",
    detail: event.detail,
  });
  return {
    title: "Restore drill completed",
    description: `Isolated restore of ${target} in ${region} passed (${rtoMinutes}m RTO).`,
  };
}

export function restorePITR(
  artifactId: string,
  actor: string,
  opts?: { timestamp?: string; environment?: string; reason?: string },
): { title: string; description: string } {
  const nowIso = new Date().toISOString();
  const environment = opts?.environment ?? "staging";
  const targetTs = opts?.timestamp ?? "latest checkpoint";
  const reasonNote = opts?.reason ? ` Reason: ${opts.reason}` : "";
  const event: BackupEvent = {
    id: `restore-${Date.now()}`,
    type: "restore",
    action: "restore_pitr",
    status: "completed",
    target: artifactId,
    environment,
    startedAt: nowIso,
    finishedAt: nowIso,
    detail: `Point-in-time restore from ${artifactId} to ${environment} at ${targetTs}.${reasonNote}`,
  };
  const state = hydrateOnce();
  writeRaw({
    ...state,
    lastRestore: nowIso,
    events: [event, ...state.events],
  });
  recordAudit({
    actor,
    action: "backups.restore_pitr",
    target: artifactId,
    severity: environment === "production" ? "critical" : "warning",
    detail: event.detail,
  });
  return {
    title: "Point-in-time restore queued",
    description: `Restoring ${artifactId} to ${environment} (${targetTs}).`,
  };
}
