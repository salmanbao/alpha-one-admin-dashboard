"use client";

/**
 * White-Label Mobile Releases store (`pfaas:platform-admin:mobile-releases:v1`).
 * Reconciled with canonical `useTenants()` firms; persists builds, store review
 * stages, phased rollout %, force-update minimums, and APNs/FCM cert metadata.
 */

import { useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import { recordAudit } from "@/lib/platform/console-store";

const STORAGE_KEY = "pfaas:platform-admin:mobile-releases:v1";

export type MobileReleaseStage = "live" | "in_review" | "testflight" | "building" | "halted";

export interface MobileReleaseRow {
  id: string;
  tenantId: string;
  tenantName: string;
  appName: string;
  bundleId: string;
  iosVersion: string;
  androidVersion: string;
  minSupportedVersion: string;
  forceUpdateEnabled: boolean;
  apnsKeyId: string;
  apnsCertDaysLeft: number;
  fcmSenderId: string;
  fcmStatus: "valid" | "expiring" | "invalid";
  googlePlayTrack: string;
  rolloutPct: number;
  crashFreePct: number;
  stage: MobileReleaseStage;
  releaseNotes?: string;
  lastBuildAt: string;
}

const SEED_RELEASES: MobileReleaseRow[] = [
  {
    id: "MOB-001",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    appName: "Alpha Capital Trader",
    bundleId: "io.alphacapital.trader",
    iosVersion: "3.14.2 (418)",
    androidVersion: "3.14.2 (418)",
    minSupportedVersion: "3.12.0",
    forceUpdateEnabled: false,
    apnsKeyId: "APNS-9K4X2M",
    apnsCertDaysLeft: 184,
    fcmSenderId: "849201742110",
    fcmStatus: "valid",
    googlePlayTrack: "Production (100%)",
    rolloutPct: 100,
    crashFreePct: 99.96,
    stage: "live",
    releaseNotes: "Instant payout status tracker and biometric sign-in polish.",
    lastBuildAt: "2026-12-20T14:20:00Z",
  },
  {
    id: "MOB-002",
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    appName: "Beta Trader Mobile",
    bundleId: "com.betatrading.mobile",
    iosVersion: "3.14.0 (409)",
    androidVersion: "3.14.1 (411)",
    minSupportedVersion: "3.10.0",
    forceUpdateEnabled: false,
    apnsKeyId: "APNS-2P7Q9R",
    apnsCertDaysLeft: 21,
    fcmSenderId: "518402918344",
    fcmStatus: "expiring",
    googlePlayTrack: "Staged Rollout (25%)",
    rolloutPct: 25,
    crashFreePct: 99.89,
    stage: "in_review",
    releaseNotes: "Chart SL/TP drag handle sensitivity tuned for mobile screens.",
    lastBuildAt: "2026-12-23T09:15:00Z",
  },
  {
    id: "MOB-003",
    tenantId: "tenant-gamma",
    tenantName: "Gamma Futures",
    appName: "Gamma Futures Go",
    bundleId: "com.gammafutures.go",
    iosVersion: "3.13.4 (388)",
    androidVersion: "3.13.4 (388)",
    minSupportedVersion: "3.11.0",
    forceUpdateEnabled: false,
    apnsKeyId: "APNS-5M1W8T",
    apnsCertDaysLeft: 142,
    fcmSenderId: "739104281920",
    fcmStatus: "valid",
    googlePlayTrack: "Internal Testing",
    rolloutPct: 10,
    crashFreePct: 99.94,
    stage: "testflight",
    releaseNotes: "Rithmic depth-of-market ladder preview build.",
    lastBuildAt: "2026-12-24T17:05:00Z",
  },
  {
    id: "MOB-004",
    tenantId: "tenant-delta",
    tenantName: "Delta Equities",
    appName: "Delta Equities Terminal",
    bundleId: "co.deltaequities.terminal",
    iosVersion: "3.12.1 (362)",
    androidVersion: "3.12.1 (362)",
    minSupportedVersion: "3.9.0",
    forceUpdateEnabled: false,
    apnsKeyId: "APNS-6L3V4D",
    apnsCertDaysLeft: 310,
    fcmSenderId: "642018573219",
    fcmStatus: "valid",
    googlePlayTrack: "Production (100%)",
    rolloutPct: 100,
    crashFreePct: 99.97,
    stage: "live",
    releaseNotes: "Options chain Greeks summary card and HTB locate badge.",
    lastBuildAt: "2026-12-18T11:30:00Z",
  },
];

let cached: MobileReleaseRow[] = SEED_RELEASES;
let hydrated = false;
const listeners = new Set<() => void>();

function hydrate(): MobileReleaseRow[] {
  if (hydrated || typeof window === "undefined") return cached;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) cached = parsed as MobileReleaseRow[];
    }
  } catch {
    cached = SEED_RELEASES;
  }
  return cached;
}

function write(next: MobileReleaseRow[]) {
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

export function useMobileReleases(): MobileReleaseRow[] {
  return useSyncExternalStore(subscribe, () => hydrate(), () => SEED_RELEASES);
}

export function registerMobileApp(
  input: { tenantId: string; tenantName: string; appName: string; bundleId: string },
  actor: string,
): MobileReleaseRow {
  const list = hydrate();
  const created: MobileReleaseRow = {
    id: `MOB-${String(list.length + 1).padStart(3, "0")}`,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    appName: input.appName,
    bundleId: input.bundleId,
    iosVersion: "1.0.0 (1)",
    androidVersion: "1.0.0 (1)",
    minSupportedVersion: "1.0.0",
    forceUpdateEnabled: false,
    apnsKeyId: `APNS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    apnsCertDaysLeft: 365,
    fcmSenderId: String(Math.floor(100000000000 + Math.random() * 899999999999)),
    fcmStatus: "valid",
    googlePlayTrack: "Internal Testing",
    rolloutPct: 0,
    crashFreePct: 100,
    stage: "building",
    lastBuildAt: new Date().toISOString(),
  };
  write([created, ...list]);
  recordAudit({
    actor,
    action: "mobile.app_registered",
    target: created.appName,
    tenantId: created.tenantId,
    severity: "info",
    detail: `Onboarded white-label app ${created.appName} (${created.bundleId}).`,
  });
  return created;
}

export function dispatchMobileBuild(
  id: string,
  input: { version: string; buildNumber: string; rolloutPct: number; notes: string; track: string },
  actor: string,
): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  const formatted = `${input.version} (${input.buildNumber})`;
  const nowIso = new Date().toISOString();
  write(
    list.map((r) =>
      r.id === id
        ? {
            ...r,
            iosVersion: formatted,
            androidVersion: formatted,
            rolloutPct: input.rolloutPct,
            googlePlayTrack: input.track,
            releaseNotes: input.notes,
            stage: "testflight",
            lastBuildAt: nowIso,
          }
        : r,
    ),
  );
  recordAudit({
    actor,
    action: "mobile.build_dispatched",
    target: target.appName,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Dispatched build ${formatted} (${input.track}, ${input.rolloutPct}% rollout).`,
  });
}

export function advanceMobileStage(
  id: string,
  nextStage: MobileReleaseStage,
  actor: string,
  reason = "Release pipeline progression",
): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  const rolloutPct = nextStage === "live" ? 100 : nextStage === "in_review" ? 25 : nextStage === "halted" ? 0 : target.rolloutPct;
  const googlePlayTrack =
    nextStage === "live"
      ? "Production (100%)"
      : nextStage === "in_review"
        ? "In Review"
        : nextStage === "halted"
          ? "Halted / Rolled Back"
          : "Internal Testing";
  write(
    list.map((r) =>
      r.id === id ? { ...r, stage: nextStage, rolloutPct, googlePlayTrack } : r,
    ),
  );
  emitLifecycle({
    entity: { kind: "flag", id },
    name: "feature-flag.rollout-stage",
    actor: "platform-admin",
    payload: { appName: target.appName, stage: nextStage, actorName: actor },
    key: `mobile:${id}:${nextStage}:${Date.now()}`,
  });
  recordAudit({
    actor,
    action: nextStage === "halted" ? "mobile.release_halted" : "mobile.stage_advanced",
    target: target.appName,
    tenantId: target.tenantId,
    severity: nextStage === "live" || nextStage === "halted" ? "warning" : "info",
    detail: `Moved ${target.appName} from ${target.stage} to ${nextStage} (${rolloutPct}%). Reason: ${reason}`,
  });
}

export function setMobileForceUpdate(
  id: string,
  minSupportedVersion: string,
  enabled: boolean,
  actor: string,
  reason: string,
): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  write(
    list.map((r) =>
      r.id === id ? { ...r, minSupportedVersion, forceUpdateEnabled: enabled } : r,
    ),
  );
  recordAudit({
    actor,
    action: enabled ? "mobile.force_update_enabled" : "mobile.force_update_disabled",
    target: target.appName,
    tenantId: target.tenantId,
    severity: enabled ? "warning" : "info",
    detail: `${enabled ? "Enabled" : "Disabled"} force-update floor v${minSupportedVersion} on ${target.appName}. Reason: ${reason}`,
  });
}

export function renewMobileCert(id: string, actor: string, reason = "Annual APNs/FCM rotation"): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  write(
    list.map((r) =>
      r.id === id ? { ...r, apnsCertDaysLeft: 365, fcmStatus: "valid" } : r,
    ),
  );
  recordAudit({
    actor,
    action: "mobile.cert_renewed",
    target: target.appName,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Renewed APNs .p8 & FCM push certificates for ${target.appName} (+365d). Reason: ${reason}`,
  });
}
