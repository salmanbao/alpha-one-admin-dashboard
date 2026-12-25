"use client";

/**
 * Abuse Signals Store — persistent cross-tenant abuse triage state.
 * Uses useSyncExternalStore + cross-tab storage sync, ISO timestamps,
 * structured tenantIds, consortium promotion, and tenant escalation events.
 */

import { useSyncExternalStore } from "react";
import {
  computeSaltedAuditHash,
  publishCrossAppEvent,
  readFraudConsortium,
  writeFraudConsortium,
  type FraudSignalCategory,
} from "@pfaas/platform-core";
import { recordAudit } from "@/lib/platform/console-store";

export type AbuseTriageStatus = "open" | "investigating" | "escalated_to_tenant" | "dismissed";

export interface AbuseTriageRecord {
  status: AbuseTriageStatus;
  notes: string;
  updatedAt: string;
  updatedBy: string;
  promotedToConsortium?: boolean;
  escalatedAt?: string;
}

export interface AbuseSignalItem {
  id: string;
  type: string;
  severity: "critical" | "high" | "medium";
  detail: string;
  tenantIds: string[];
  affectedTenants: string[];
  evidence: string;
  identifierSample: string;
  identifierType: "email" | "wallet" | "kyc_doc" | "device_fp";
  consortiumCategory: FraudSignalCategory;
  detectedAtIso: string;
}

const STORAGE_KEY = "pfaas:platform-admin:abuse-signals";
const LEGACY_KEY = "pfaas.abuseSignals.triage";

const BASE_MS = Date.UTC(2026, 11, 25, 9, 0, 0);

const SEED_SIGNALS: AbuseSignalItem[] = [
  {
    id: "AB-001",
    type: "Shared IP cluster",
    severity: "critical",
    detail: "12 accounts across 3 tenants share IP 198.51.100.42",
    tenantIds: ["tenant-alpha", "tenant-beta", "tenant-gamma"],
    affectedTenants: ["Alpha Capital", "Beta Trading", "Gamma Futures"],
    evidence: "IP fingerprint match · 3 tenants · 12 accounts",
    identifierSample: "198.51.100.42",
    identifierType: "device_fp",
    consortiumCategory: "multi_account_hedging",
    detectedAtIso: new Date(BASE_MS - 2 * 3_600_000).toISOString(),
  },
  {
    id: "AB-002",
    type: "Device cluster",
    severity: "high",
    detail: "Browser fingerprint matches across 5 accounts on 2 tenants",
    tenantIds: ["tenant-alpha", "tenant-beta"],
    affectedTenants: ["Alpha Capital", "Beta Trading"],
    evidence: "Canvas fingerprint + UA match · 5 accounts",
    identifierSample: "fp_canvas_9938e1a2b0",
    identifierType: "device_fp",
    consortiumCategory: "multi_account_hedging",
    detectedAtIso: new Date(BASE_MS - 6 * 3_600_000).toISOString(),
  },
  {
    id: "AB-003",
    type: "Cross-tenant pattern",
    severity: "medium",
    detail: "Trader 'Liam Smith' has similar trading patterns on Alpha and Beta",
    tenantIds: ["tenant-alpha", "tenant-beta"],
    affectedTenants: ["Alpha Capital", "Beta Trading"],
    evidence: "Position correlation 87% · same symbols · same timing",
    identifierSample: "liam.smith@example.com",
    identifierType: "email",
    consortiumCategory: "hft_latency_arb",
    detectedAtIso: new Date(BASE_MS - 24 * 3_600_000).toISOString(),
  },
  {
    id: "AB-004",
    type: "Suspicious relationship",
    severity: "high",
    detail: "Payout destination wallet matches across 3 traders on 2 tenants",
    tenantIds: ["tenant-beta", "tenant-gamma"],
    affectedTenants: ["Beta Trading", "Gamma Futures"],
    evidence: "Wallet address match · 3 traders · 2 tenants",
    identifierSample: "TX9kL8mQ2pR7vN4xW6yZ1cB5fH3jK8sM2e",
    identifierType: "wallet",
    consortiumCategory: "payout_wallet_cluster",
    detectedAtIso: new Date(BASE_MS - 48 * 3_600_000).toISOString(),
  },
  {
    id: "AB-005",
    type: "Repeated fraud pattern",
    severity: "critical",
    detail: "Challenge purchase → immediate payout → chargeback pattern detected 4 times",
    tenantIds: ["tenant-gamma"],
    affectedTenants: ["Gamma Futures"],
    evidence: "Chargeback rate 8.2% (normal <0.5%) · 4 cases in 7d",
    identifierSample: "cb.pattern.gamma@proton.me",
    identifierType: "email",
    consortiumCategory: "chargeback_abuser",
    detectedAtIso: new Date(BASE_MS - 72 * 3_600_000).toISOString(),
  },
];

type TriageMap = Record<string, AbuseTriageRecord>;

interface AbuseSignalsState {
  signals: AbuseSignalItem[];
  triageMap: TriageMap;
}

const SERVER_STATE: AbuseSignalsState = {
  signals: SEED_SIGNALS,
  triageMap: {},
};

function loadTriageMap(): TriageMap {
  if (typeof window === "undefined") return {};
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as TriageMap) : {};
  } catch {
    return {};
  }
}

let cachedState: AbuseSignalsState = {
  signals: SEED_SIGNALS,
  triageMap: loadTriageMap(),
};

const listeners = new Set<() => void>();
let storageBound = false;

function bindStorage() {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      cachedState = { signals: SEED_SIGNALS, triageMap: loadTriageMap() };
      listeners.forEach((l) => l());
    }
  });
}

function writeTriageMap(next: TriageMap) {
  cachedState = { signals: SEED_SIGNALS, triageMap: next };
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

export function useAbuseSignalsStore(): AbuseSignalsState {
  return useSyncExternalStore(
    subscribe,
    () => cachedState,
    () => SERVER_STATE,
  );
}

export function updateAbuseSignalTriage(
  signalId: string,
  status: AbuseTriageStatus,
  notes: string,
  actor: string,
): void {
  const signal = SEED_SIGNALS.find((s) => s.id === signalId);
  if (!signal) return;
  const nowIso = new Date().toISOString();
  const prev = cachedState.triageMap[signalId];
  const next: TriageMap = {
    ...cachedState.triageMap,
    [signalId]: {
      status,
      notes: notes.trim(),
      updatedAt: nowIso,
      updatedBy: actor,
      promotedToConsortium: prev?.promotedToConsortium,
      escalatedAt: status === "escalated_to_tenant" ? nowIso : prev?.escalatedAt,
    },
  };
  writeTriageMap(next);

  if (status === "escalated_to_tenant") {
    for (const tenantId of signal.tenantIds) {
      publishCrossAppEvent({
        type: "risk.rule-updated",
        source: "platform-admin",
        tenantId,
        actor,
        title: `Abuse Signal Escalated: ${signal.id} (${signal.type})`,
        detail: `${signal.detail}${notes.trim() ? ` — Note: ${notes.trim()}` : ""}`,
        severity: signal.severity === "critical" ? "critical" : "warning",
      });
    }
  }

  recordAudit({
    actor,
    action: status === "escalated_to_tenant" ? "abuse_signal.escalated" : "abuse_signal.triaged",
    target: `${signal.id} (${signal.type})`,
    severity: status === "escalated_to_tenant" ? "warning" : "info",
    detail: `Status set to ${status} for ${signal.affectedTenants.join(", ")}${notes.trim() ? ` — ${notes.trim()}` : ""}`,
  });
}

export function promoteAbuseSignalToConsortium(signalId: string, actor: string): string | null {
  const signal = SEED_SIGNALS.find((s) => s.id === signalId);
  if (!signal) return null;
  const fc = readFraudConsortium();
  const digest = computeSaltedAuditHash(signal.identifierSample);
  const existing = fc.signals.find((s) => s.hash === digest);
  const nextSignals = existing
    ? fc.signals.map((s) =>
        s.hash === digest
          ? {
              ...s,
              confirmedIncidents: s.confirmedIncidents + 1,
              notes: `${s.notes} | Linked from ${signal.id}`,
            }
          : s,
      )
    : [
        {
          id: `FC-${Date.now().toString(36).slice(-4).toUpperCase()}`,
          hash: digest,
          identifierType: signal.identifierType,
          category: signal.consortiumCategory,
          severity: signal.severity === "critical" ? ("critical" as const) : ("high" as const),
          reportedByTenantId: signal.tenantIds[0] ?? "platform",
          reportedByTenantLabel: signal.affectedTenants.join(", "),
          confirmedIncidents: 1,
          createdAt: new Date().toISOString(),
          notes: `Promoted from Abuse Signals ${signal.id}: ${signal.detail}`,
        },
        ...fc.signals,
      ];
  writeFraudConsortium({ ...fc, signals: nextSignals });
  publishCrossAppEvent({
    type: "consortium.flagged",
    source: "platform-admin",
    tenantId: "all",
    actor,
    title: `Abuse Indicator Promoted: ${signal.id}`,
    detail: `Salted hash from ${signal.type} (${signal.affectedTenants.join(", ")}) added to Fraud Consortium Shield.`,
    severity: "critical",
  });

  const prev = cachedState.triageMap[signalId];
  writeTriageMap({
    ...cachedState.triageMap,
    [signalId]: {
      status: prev?.status === "open" || !prev ? "escalated_to_tenant" : prev.status,
      notes: prev?.notes ?? signal.evidence,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
      promotedToConsortium: true,
      escalatedAt: prev?.escalatedAt ?? new Date().toISOString(),
    },
  });

  recordAudit({
    actor,
    action: "abuse_signal.promoted_consortium",
    target: signal.id,
    severity: "critical",
    detail: `Promoted ${signal.id} indicator to Fraud Consortium Shield (sha-salted ${digest.slice(0, 12)}…).`,
  });
  return digest;
}
