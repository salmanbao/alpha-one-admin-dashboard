"use client";

/**
 * Security Store — persistent WAF deny-list, credential rotation timestamps,
 * security event stream, and maker-checker approval handler (`security.*`).
 */

import { useSyncExternalStore } from "react";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";

export interface SecurityEventItem {
  id: string;
  type: string;
  severity: "critical" | "warning" | "info";
  actor: string;
  detail: string;
  ip: string;
  occurredAtIso: string;
}

export interface WafBlockEntry {
  ip: string;
  reason: string;
  blockedBy: string;
  blockedAtIso: string;
  ttlHours: number; // 0 = permanent
}

export interface CredentialRotationInfo {
  rotatedAtIso: string;
  rotatedBy: string;
  fingerprint: string;
}

export interface SecurityStoreState {
  events: SecurityEventItem[];
  blockedRules: WafBlockEntry[];
  rotations: Record<string, CredentialRotationInfo>;
}

const STORAGE_KEY = "pfaas:platform-admin:security-store:v1";
const LEGACY_IPS_KEY = "pfaas:platform-admin:security-blocked-ips";
const LEGACY_CREDS_KEY = "pfaas:platform-admin:security-rotated-creds";

const BASE_MS = Date.UTC(2026, 11, 25, 9, 0, 0);

const SEED_EVENTS: SecurityEventItem[] = [
  { id: "SE-001", type: "Failed login", severity: "warning", actor: "unknown@example.com", detail: "3 failed attempts from new IP", ip: "203.0.113.10", occurredAtIso: new Date(BASE_MS - 15 * 60_000).toISOString() },
  { id: "SE-002", type: "Suspicious login", severity: "critical", actor: "admin@gammafutures.com", detail: "Login from anomalous location — flagged for edge block", ip: "198.51.100.42", occurredAtIso: new Date(BASE_MS - 60 * 60_000).toISOString() },
  { id: "SE-003", type: "MFA challenge", severity: "warning", actor: "sarah@alphacapital.com", detail: "TOTP verification required after device change", ip: "192.168.1.1", occurredAtIso: new Date(BASE_MS - 2 * 3_600_000).toISOString() },
  { id: "SE-004", type: "Session revoked", severity: "info", actor: "marcus@betatrading.com", detail: "Admin revoked stale session from London, UK", ip: "203.0.113.5", occurredAtIso: new Date(BASE_MS - 5 * 3_600_000).toISOString() },
  { id: "SE-005", type: "Credential rotation", severity: "info", actor: "system", detail: "Postmark API key rotated — fingerprint changed to ••••C2D5", ip: "—", occurredAtIso: new Date(BASE_MS - 24 * 3_600_000).toISOString() },
  { id: "SE-006", type: "Certificate expiry", severity: "warning", actor: "system", detail: "MT5 Bridge SSL certificate expires in 14 days", ip: "—", occurredAtIso: new Date(BASE_MS - 26 * 3_600_000).toISOString() },
];

const SERVER_STATE: SecurityStoreState = {
  events: SEED_EVENTS,
  blockedRules: [],
  rotations: {},
};

let seq = 100;
function nextEventId(): string {
  seq += 1;
  return `SE-${Date.now().toString(36).slice(-4).toUpperCase()}-${seq}`;
}

function loadState(): SecurityStoreState {
  if (typeof window === "undefined") return SERVER_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SecurityStoreState>;
      return {
        events: Array.isArray(parsed.events) && parsed.events.length > 0 ? parsed.events : SEED_EVENTS,
        blockedRules: Array.isArray(parsed.blockedRules) ? parsed.blockedRules : [],
        rotations: parsed.rotations && typeof parsed.rotations === "object" ? parsed.rotations : {},
      };
    }
    // Migrate legacy keys if present
    const legacyIps = window.localStorage.getItem(LEGACY_IPS_KEY);
    const blockedRules: WafBlockEntry[] = [];
    if (legacyIps) {
      const arr = JSON.parse(legacyIps);
      if (Array.isArray(arr)) {
        for (const ip of arr) {
          if (typeof ip === "string" && ip.trim()) {
            blockedRules.push({
              ip: ip.trim(),
              reason: "Migrated edge WAF rule",
              blockedBy: "Platform Security",
              blockedAtIso: new Date().toISOString(),
              ttlHours: 0,
            });
          }
        }
      }
    }
    const legacyCreds = window.localStorage.getItem(LEGACY_CREDS_KEY);
    const rotations: Record<string, CredentialRotationInfo> = {};
    if (legacyCreds) {
      const obj = JSON.parse(legacyCreds);
      if (obj && typeof obj === "object") {
        for (const k of Object.keys(obj)) {
          rotations[k] = {
            rotatedAtIso: new Date().toISOString(),
            rotatedBy: "Platform Security",
            fingerprint: `••••${k.slice(-4).toUpperCase()}`,
          };
        }
      }
    }
    return { events: SEED_EVENTS, blockedRules, rotations };
  } catch {
    return SERVER_STATE;
  }
}

let cachedState: SecurityStoreState = loadState();
const listeners = new Set<() => void>();
let storageBound = false;

function bindStorage() {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      cachedState = loadState();
      listeners.forEach((l) => l());
    }
  });
}

function writeState(next: SecurityStoreState) {
  cachedState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  bindStorage();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSecurityStore(): SecurityStoreState {
  return useSyncExternalStore(
    subscribe,
    () => cachedState,
    () => SERVER_STATE,
  );
}

export function blockWafIp(
  input: { ip: string; reason: string; ttlHours: number },
  actor: string,
): { ok: boolean; error?: string } {
  const ip = input.ip.trim();
  if (!ip) return { ok: false, error: "IP or CIDR is required." };
  if (cachedState.blockedRules.some((r) => r.ip === ip)) {
    return { ok: false, error: `${ip} is already blocked at the edge WAF.` };
  }
  const nowIso = new Date().toISOString();
  const entry: WafBlockEntry = {
    ip,
    reason: input.reason.trim() || "Anomalous access pattern blocked via Security Overview",
    blockedBy: actor,
    blockedAtIso: nowIso,
    ttlHours: Math.max(0, Math.round(input.ttlHours)),
  };
  const ev: SecurityEventItem = {
    id: nextEventId(),
    type: "WAF IP blocked",
    severity: "critical",
    actor,
    detail: `Blocked ${ip} at edge WAF (${entry.ttlHours === 0 ? "permanent" : `${entry.ttlHours}h TTL`}) — ${entry.reason}`,
    ip,
    occurredAtIso: nowIso,
  };
  writeState({
    ...cachedState,
    blockedRules: [entry, ...cachedState.blockedRules],
    events: [ev, ...cachedState.events],
  });
  recordAudit({
    actor,
    action: "security.ip_blocked",
    target: ip,
    severity: "critical",
    detail: ev.detail,
  });
  return { ok: true };
}

export function unblockWafIp(ip: string, actor: string, reason = "Manual unblock"): void {
  if (!cachedState.blockedRules.some((r) => r.ip === ip)) return;
  const nowIso = new Date().toISOString();
  const ev: SecurityEventItem = {
    id: nextEventId(),
    type: "WAF IP unblocked",
    severity: "info",
    actor,
    detail: `Removed edge WAF deny rule for ${ip} — ${reason}`,
    ip,
    occurredAtIso: nowIso,
  };
  writeState({
    ...cachedState,
    blockedRules: cachedState.blockedRules.filter((r) => r.ip !== ip),
    events: [ev, ...cachedState.events],
  });
  recordAudit({
    actor,
    action: "security.ip_unblocked",
    target: ip,
    severity: "warning",
    detail: ev.detail,
  });
}

export function rotateSecurityCredential(
  credId: string,
  credName: string,
  actor: string,
  reason = "Scheduled security rotation",
): CredentialRotationInfo {
  const nowIso = new Date().toISOString();
  const suffix = Math.abs(
    `${credId}${nowIso}`.split("").reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0),
  )
    .toString(16)
    .slice(-4)
    .padStart(4, "0")
    .toUpperCase();
  const info: CredentialRotationInfo = {
    rotatedAtIso: nowIso,
    rotatedBy: actor,
    fingerprint: `••••${suffix}`,
  };
  const ev: SecurityEventItem = {
    id: nextEventId(),
    type: "Credential rotation",
    severity: "info",
    actor,
    detail: `Rotated ${credName} — new fingerprint ${info.fingerprint}. ${reason}`,
    ip: "—",
    occurredAtIso: nowIso,
  };
  writeState({
    ...cachedState,
    rotations: { ...cachedState.rotations, [credId]: info },
    events: [ev, ...cachedState.events],
  });
  recordAudit({
    actor,
    action: "security.credential_rotated",
    target: credName,
    severity: "warning",
    detail: ev.detail,
  });
  return info;
}

export function applySecurityApproval(
  request: ApprovalRequest,
): { title: string; description: string } | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";

  if (request.actionKey === "security.credential_rotate") {
    const credId = typeof payload.credId === "string" ? payload.credId : undefined;
    const credName = typeof payload.credName === "string" ? payload.credName : credId ?? "credential";
    if (!credId) return;
    const info = rotateSecurityCredential(
      credId,
      credName,
      actor,
      request.detail ?? "Approved via two-operator maker-checker",
    );
    return {
      title: "Credential rotated",
      description: `${credName} rotated to ${info.fingerprint} after peer approval.`,
    };
  }
}
