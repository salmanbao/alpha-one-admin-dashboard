"use client";

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { createBackupSnapshot } from "@/lib/platform/backups-dr-store";

/**
 * Backup Policies store — CRUD, working pause/resume toggle, safe ISO dates,
 * cadence-based nextRun calculation, actor propagation, and live sync into
 * `backups-dr-store.ts` when manual snapshots are executed.
 */

const STORAGE_KEY = "pfaas:platform-admin:backup-policies";

export interface BackupPolicy {
  id: string;
  name: string;
  scope: string;
  frequency: string;
  retentionDays: number;
  keepVersions: number;
  encryption: string;
  crossRegion: boolean;
  lastRun: string;
  nextRun: string;
  status: "active" | "paused" | "failed" | "danger";
  sizeGB: number;
}

const BASE_MS = Date.UTC(2026, 11, 25, 13, 0, 0);
const hoursAgo = (h: number) => new Date(BASE_MS - h * 3_600_000).toISOString();
const hoursFromNow = (h: number) => new Date(BASE_MS + h * 3_600_000).toISOString();

const SEED_POLICIES: BackupPolicy[] = [
  {
    id: "pol-001",
    name: "Core Platform DB",
    scope: "Platform",
    frequency: "Every 6 hours",
    retentionDays: 30,
    keepVersions: 12,
    encryption: "KMS-CMK",
    crossRegion: true,
    lastRun: hoursAgo(2),
    nextRun: hoursFromNow(4),
    status: "active",
    sizeGB: 412,
  },
  {
    id: "pol-002",
    name: "Tenant Data Snapshots",
    scope: "Platform",
    frequency: "Daily 02:00 UTC",
    retentionDays: 90,
    keepVersions: 30,
    encryption: "KMS-CMK",
    crossRegion: true,
    lastRun: hoursAgo(11),
    nextRun: hoursFromNow(13),
    status: "active",
    sizeGB: 1280,
  },
  {
    id: "pol-003",
    name: "Audit Log Archive",
    scope: "Platform",
    frequency: "Weekly (Sun 01:00)",
    retentionDays: 365,
    keepVersions: 52,
    encryption: "AES-256-GCM",
    crossRegion: true,
    lastRun: hoursAgo(108),
    nextRun: hoursFromNow(60),
    status: "active",
    sizeGB: 96,
  },
  {
    id: "pol-004",
    name: "Alpha Capital — Override",
    scope: "Tenant: Alpha Capital",
    frequency: "Every 1 hour",
    retentionDays: 14,
    keepVersions: 24,
    encryption: "AES-256-GCM",
    crossRegion: true,
    lastRun: hoursAgo(0.5),
    nextRun: hoursFromNow(0.5),
    status: "active",
    sizeGB: 210,
  },
  {
    id: "pol-005",
    name: "Beta Trading — Override",
    scope: "Tenant: Beta Trading",
    frequency: "Daily 04:00 UTC",
    retentionDays: 30,
    keepVersions: 14,
    encryption: "AES-256-GCM",
    crossRegion: false,
    lastRun: hoursAgo(9),
    nextRun: hoursFromNow(15),
    status: "paused",
    sizeGB: 145,
  },
  {
    id: "pol-006",
    name: "Model Weights Archive",
    scope: "Platform",
    frequency: "Monthly (1st 03:00)",
    retentionDays: 730,
    keepVersions: 24,
    encryption: "KMS-CMK",
    crossRegion: true,
    lastRun: hoursAgo(580),
    nextRun: hoursFromNow(140),
    status: "active",
    sizeGB: 860,
  },
];

function safeIso(val: unknown, fallback: string): string {
  if (typeof val !== "string" || !val) return fallback;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : fallback;
}

export function computeNextRunIso(frequency: string, fromMs = Date.now()): string {
  const f = frequency.toLowerCase();
  let hours = 24;
  const everyHours = f.match(/every\s+(\d+)\s*h/);
  if (everyHours) {
    hours = Math.max(1, Number(everyHours[1]));
  } else if (f.includes("hour")) {
    hours = 1;
  } else if (f.includes("week")) {
    hours = 24 * 7;
  } else if (f.includes("month")) {
    hours = 24 * 30;
  }
  return new Date(fromMs + hours * 3_600_000).toISOString();
}

function normalizePolicies(list: unknown): BackupPolicy[] {
  if (!Array.isArray(list) || list.length === 0) return SEED_POLICIES;
  const nowFallback = new Date(BASE_MS).toISOString();
  return list.map((raw) => {
    const p = raw as Partial<BackupPolicy>;
    return {
      id: p.id ?? `pol-${Math.random().toString(36).slice(2, 7)}`,
      name: p.name ?? "Unnamed Policy",
      scope: p.scope ?? "Platform",
      frequency: p.frequency ?? "Daily 02:00 UTC",
      retentionDays: Math.max(1, Number(p.retentionDays) || 30),
      keepVersions: Math.max(1, Number(p.keepVersions) || 14),
      encryption: p.encryption ?? "AES-256-GCM",
      crossRegion: Boolean(p.crossRegion),
      lastRun: safeIso(p.lastRun, nowFallback),
      nextRun: safeIso(p.nextRun, computeNextRunIso(p.frequency ?? "Daily 02:00 UTC", BASE_MS)),
      status: p.status === "paused" || p.status === "failed" || p.status === "danger" ? p.status : "active",
      sizeGB: Math.max(0, Number(p.sizeGB) || 0),
    };
  });
}

let cachedPolicies: BackupPolicy[] = SEED_POLICIES;
let hydrated = false;
const listeners = new Set<() => void>();

function hydrateOnce(): BackupPolicy[] {
  if (hydrated || typeof window === "undefined") return cachedPolicies;
  hydrated = true;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      cachedPolicies = normalizePolicies(JSON.parse(stored));
    }
  } catch {
    cachedPolicies = SEED_POLICIES;
  }
  return cachedPolicies;
}

function writeRaw(next: BackupPolicy[]): void {
  cachedPolicies = normalizePolicies(next);
  hydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedPolicies));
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

export function readBackupPolicies(): BackupPolicy[] {
  return hydrateOnce();
}

export function useBackupPolicies(): BackupPolicy[] {
  return useSyncExternalStore(
    subscribe,
    () => hydrateOnce(),
    () => SEED_POLICIES,
  );
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export function savePolicy(policy: BackupPolicy, actor = "Platform Operator"): BackupPolicy {
  const policies = hydrateOnce();
  const idx = policies.findIndex((p) => p.id === policy.id);
  const nowIso = new Date().toISOString();
  if (idx >= 0) {
    const prev = policies[idx];
    const freqChanged = prev.frequency !== policy.frequency;
    const updated: BackupPolicy = {
      ...prev,
      ...policy,
      lastRun: safeIso(policy.lastRun, prev.lastRun),
      nextRun: freqChanged
        ? computeNextRunIso(policy.frequency)
        : safeIso(policy.nextRun, prev.nextRun),
    };
    writeRaw([...policies.slice(0, idx), updated, ...policies.slice(idx + 1)]);
    recordAudit({
      actor,
      action: "backup.policy_saved",
      target: updated.id,
      severity: updated.retentionDays < prev.retentionDays ? "warning" : "info",
      detail: `${updated.name}: ${updated.frequency}, keep ${updated.retentionDays}d / ${updated.keepVersions}v (${updated.encryption}).`,
    });
    return updated;
  }

  const created: BackupPolicy = {
    ...policy,
    lastRun: safeIso(policy.lastRun, nowIso),
    nextRun: safeIso(policy.nextRun, computeNextRunIso(policy.frequency)),
  };
  writeRaw([created, ...policies]);
  recordAudit({
    actor,
    action: "backup.policy_created",
    target: created.id,
    severity: "info",
    detail: `Created ${created.name} (${created.scope}): ${created.frequency}, ${created.retentionDays}d / ${created.keepVersions}v.`,
  });
  return created;
}

export function togglePolicyStatus(
  policyId: string,
  actor = "Platform Operator",
  nextStatus?: "active" | "paused",
): BackupPolicy | null {
  const policies = hydrateOnce();
  const idx = policies.findIndex((p) => p.id === policyId);
  if (idx < 0) return null;
  const prev = policies[idx];
  const resolved: "active" | "paused" = nextStatus ?? (prev.status === "paused" ? "active" : "paused");
  const updated: BackupPolicy = {
    ...prev,
    status: resolved,
    nextRun: resolved === "active" ? computeNextRunIso(prev.frequency) : prev.nextRun,
  };
  writeRaw([...policies.slice(0, idx), updated, ...policies.slice(idx + 1)]);
  recordAudit({
    actor,
    action: resolved === "paused" ? "backup.policy_paused" : "backup.policy_resumed",
    target: policyId,
    severity: resolved === "paused" ? "warning" : "info",
    detail: `${prev.name} ${resolved === "paused" ? "paused" : "resumed"}.`,
  });
  return updated;
}

export function pausePolicy(policyId: string, actor = "Platform Operator"): void {
  togglePolicyStatus(policyId, actor, "paused");
}

export function resumePolicy(policyId: string, actor = "Platform Operator"): void {
  togglePolicyStatus(policyId, actor, "active");
}

export function deletePolicy(policyId: string, actor = "Platform Operator"): boolean {
  const policies = hydrateOnce();
  const target = policies.find((p) => p.id === policyId);
  if (!target) return false;
  writeRaw(policies.filter((p) => p.id !== policyId));
  recordAudit({
    actor,
    action: "backup.policy_deleted",
    target: policyId,
    severity: "warning",
    detail: `Deleted backup policy ${target.name} (${target.scope}).`,
  });
  return true;
}

export function runPolicySnapshot(policyId: string, actor = "Platform Operator"): BackupPolicy | null {
  const policies = hydrateOnce();
  const idx = policies.findIndex((p) => p.id === policyId);
  if (idx < 0) return null;
  const prev = policies[idx];
  const nowIso = new Date().toISOString();
  const bumpedSize = Number((prev.sizeGB + 1.8).toFixed(1));
  const updated: BackupPolicy = {
    ...prev,
    lastRun: nowIso,
    nextRun: computeNextRunIso(prev.frequency),
    sizeGB: bumpedSize,
  };
  writeRaw([...policies.slice(0, idx), updated, ...policies.slice(idx + 1)]);
  createBackupSnapshot(
    {
      type: prev.frequency.toLowerCase().includes("hour") ? "wal" : "full",
      region: prev.crossRegion ? "us-east-1 / eu-west-1" : "us-east-1",
      sizeGb: bumpedSize,
      encryption: prev.encryption,
      retentionDays: prev.retentionDays,
      policyId: prev.id,
      label: `Manual snapshot for ${prev.name}`,
    },
    actor,
  );
  return updated;
}
