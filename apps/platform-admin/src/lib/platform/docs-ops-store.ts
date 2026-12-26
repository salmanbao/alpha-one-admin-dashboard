"use client";

/**
 * Persisted Docs Ops store (Pillar 6):
 * - Knowledge Base articles (with full search across title/content/id/author + audit)
 * - Changelog releases (dynamic version computation + release type preservation + audit)
 */

import { useMemo, useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

const CHANGELOG_KEY = "pfaas:platform-admin:changelog-releases";

export type ReleaseType = "major" | "minor" | "patch" | "hotfix";
export type ReleaseStatus = "published" | "draft" | "scheduled";

export interface ChangelogRelease {
  id: string;
  version: string;
  title: string;
  date: string; // ISO date string or relative
  type: ReleaseType;
  changes: string[];
  notes: string;
  views: number;
  subscribers: number;
  status: ReleaseStatus;
}

const SEED_RELEASES: ChangelogRelease[] = [
  { id: "RL-001", version: "v1.9.0", title: "BYOK Integrations Hub & Multi-Pillar Control Plane", date: "2026-12-22T00:00:00Z", type: "minor", changes: ["Unified 290+ BYOK external integrations catalog across 35 categories", "Maker-checker approval diffs across treasury, infra, and governance workflows", "Editorial Terra Operations Control Plane layout with RTL and dark mode parity"], notes: "Major console polish unifying governance, billing, trading infra, and ecosystem docs.", views: 418, subscribers: 64, status: "published" },
  { id: "RL-002", version: "v1.8.0", title: "Dashboard Widgets & Payout Workflow", date: "2026-12-10T00:00:00Z", type: "minor", changes: ["New dashboard widgets: KPI metric cards, table feed streams, per-widget configuration", "Improved payout workflow with bulk approval queue and two-person policy", "Trader-personal dashboard with saved views and multi-dashboard switcher", "Platform audit log with cryptographic proof export (WORM dossier)"], notes: "This release adds the dashboard manager, enhanced payouts, and a personal dashboard for traders.", views: 340, subscribers: 48, status: "published" },
  { id: "RL-003", version: "v1.7.9", title: "KYC Provider Marketplace", date: "2026-11-28T00:00:00Z", type: "minor", changes: ["KYC provider marketplace with side-by-side spec matrix comparison", "Provider connection test diagnostics with ping state", "Active provider switching with confirmation alert dialog"], notes: "Providers can now be compared, tested, and switched from a unified marketplace.", views: 210, subscribers: 32, status: "published" },
  { id: "RL-004", version: "v1.7.8", title: "AI Insights & Cost Tracking", date: "2026-11-15T00:00:00Z", type: "minor", changes: ["AI Insights with per-insight detail, snooze, and SHAP attribution", "AI cost tracking with model unit economics and spend cap alerts", "Fine-tuning job configuration with cancel confirmation"], notes: "AI capabilities expanded with cost visibility and model diagnostics.", views: 180, subscribers: 28, status: "published" },
  { id: "RL-005", version: "v1.7.7", title: "Emergency Controls & Kill Switches", date: "2026-11-01T00:00:00Z", type: "patch", changes: ["Fleet-wide disable kill-switch modal for super admin", "Tenant parameter overrides sheet for module configuration", "Emergency suspend kill-switch confirmation for tenant lifecycle"], notes: "Emergency controls hardened with super-admin fleet actions.", views: 95, subscribers: 18, status: "published" },
];

function readReleases(): ChangelogRelease[] {
  if (typeof window === "undefined") return SEED_RELEASES;
  try {
    const raw = window.localStorage.getItem(CHANGELOG_KEY);
    if (!raw) return SEED_RELEASES;
    const parsed = JSON.parse(raw) as ChangelogRelease[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : SEED_RELEASES;
  } catch {
    return SEED_RELEASES;
  }
}

function writeReleases(next: ChangelogRelease[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHANGELOG_KEY, JSON.stringify(next));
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
      if (e.key === CHANGELOG_KEY) cb();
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

export function useChangelogReleases(): ChangelogRelease[] {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readReleases()),
    () => JSON.stringify(SEED_RELEASES),
  );
  return useMemo(() => {
    try {
      return JSON.parse(snapshot) as ChangelogRelease[];
    } catch {
      return SEED_RELEASES;
    }
  }, [snapshot]);
}

export function createChangelogRelease(
  input: { version: string; title: string; type: ReleaseType; changes: string[]; notes: string; status: ReleaseStatus },
  actor = "operator",
): ChangelogRelease {
  const releases = readReleases();
  const rel: ChangelogRelease = {
    id: `RL-${String(releases.length + 1).padStart(3, "0")}`,
    version: input.version.trim(),
    title: input.title.trim(),
    date: new Date().toISOString(),
    type: input.type,
    changes: input.changes.length > 0 ? input.changes : ["General platform improvements"],
    notes: input.notes.trim(),
    views: 0,
    subscribers: releases[0]?.subscribers ?? 0,
    status: input.status,
  };
  writeReleases([rel, ...releases]);
  recordAudit({
    actor,
    action: "changelog.created",
    target: rel.version,
    severity: rel.type === "hotfix" ? "warning" : "info",
    detail: `Created ${rel.type} release ${rel.version} ("${rel.title}") as ${rel.status}`,
  });
  return rel;
}

export function publishChangelogRelease(id: string, actor = "operator"): ChangelogRelease | undefined {
  const releases = readReleases();
  const target = releases.find((r) => r.id === id);
  if (!target) return undefined;
  const updated: ChangelogRelease = { ...target, status: "published", date: new Date().toISOString() };
  writeReleases(releases.map((r) => (r.id === id ? updated : r)));
  recordAudit({
    actor,
    action: "changelog.published",
    target: target.version,
    severity: "info",
    detail: `Published release ${target.version} ("${target.title}")`,
  });
  return updated;
}

export function deleteChangelogRelease(id: string, actor = "operator"): boolean {
  const releases = readReleases();
  const target = releases.find((r) => r.id === id);
  if (!target) return false;
  writeReleases(releases.filter((r) => r.id !== id));
  recordAudit({
    actor,
    action: "changelog.deleted",
    target: target.version,
    severity: "warning",
    detail: `Deleted draft release ${target.version} ("${target.title}")`,
  });
  return true;
}
