"use client";

/**
 * Account IP Addresses Ops Store — persists IP surveillance policy, manual IP
 * records, posture overrides (VPS allowlist / flagged review / blacklisted),
 * and Risk Case links under `pfaas:demo:account-ip-addresses-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_IP_SURVEILLANCE_POLICY,
  type IpAddressOverride,
  type IpPosture,
  type IpSurveillancePolicy,
  type ManualIpRecordInput,
} from "./account-ip-addresses-logic";

const policySchema = z.object({
  flagGeoMismatch: z.boolean(),
  flagDatacenterHosting: z.boolean(),
  allowSameTraderMultiAccount: z.boolean(),
  criticalScoreThreshold: z.number(),
  highScoreThreshold: z.number(),
});

const manualIpSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  accountId: z.string(),
  ipAddress: z.string(),
  city: z.string(),
  country: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  isProxy: z.enum(["unknown", "yes", "no"]),
  isHosting: z.enum(["unknown", "yes", "no"]),
  isMobile: z.enum(["unknown", "yes", "no"]),
  note: z.string(),
  createdAt: z.string(),
  addedBy: z.string(),
});

const overrideSchema = z.object({
  posture: z
    .enum(["normal", "allowlisted_vps", "flagged_review", "blacklisted"])
    .optional(),
  note: z.string().optional(),
  actor: z.string().optional(),
  updatedAt: z.string().optional(),
  escalatedCaseId: z.string().optional(),
});

const storeSchema = z.object({
  policy: policySchema,
  manualRecords: z.array(manualIpSchema),
  overridesByIp: z.record(z.string(), overrideSchema),
});

export interface AccountIpOpsState {
  policy: IpSurveillancePolicy;
  manualRecords: ManualIpRecordInput[];
  overridesByIp: Record<string, IpAddressOverride>;
}

const SLOT = "account-ip-addresses-ops";

const DEFAULT_STATE: AccountIpOpsState = {
  policy: DEFAULT_IP_SURVEILLANCE_POLICY,
  manualRecords: [],
  overridesByIp: {},
};

let state: AccountIpOpsState = loadDemoState(SLOT, storeSchema, DEFAULT_STATE);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AccountIpOpsState {
  return state;
}

export function useAccountIpOpsState(): AccountIpOpsState {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_STATE);
}

export function updateIpSurveillancePolicy(
  patch: Partial<IpSurveillancePolicy>,
  actor: string,
): IpSurveillancePolicy {
  const nextPolicy: IpSurveillancePolicy = {
    ...state.policy,
    ...patch,
  };
  state = {
    ...state,
    policy: nextPolicy,
  };
  recordAudit({
    action: "account_ip.policy.updated",
    entity: "ip_surveillance_policy",
    entityId: "default",
    summary: `Updated IP policy (geoMismatch=${nextPolicy.flagGeoMismatch ? "ON" : "OFF"}, hosting=${nextPolicy.flagDatacenterHosting ? "ON" : "OFF"}, allowSameTrader=${nextPolicy.allowSameTraderMultiAccount ? "ON" : "OFF"}, high=${nextPolicy.highScoreThreshold}, crit=${nextPolicy.criticalScoreThreshold}).`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return nextPolicy;
}

export function resetIpSurveillancePolicy(actor: string): IpSurveillancePolicy {
  state = {
    ...state,
    policy: DEFAULT_IP_SURVEILLANCE_POLICY,
  };
  recordAudit({
    action: "account_ip.policy.reset",
    entity: "ip_surveillance_policy",
    entityId: "default",
    summary: "Reset IP surveillance policy to defaults.",
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return DEFAULT_IP_SURVEILLANCE_POLICY;
}

export function addManualIpRecord(
  record: Omit<ManualIpRecordInput, "id" | "createdAt">,
  actor: string,
): ManualIpRecordInput {
  const entry: ManualIpRecordInput = {
    ...record,
    id: `ip-manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    ipAddress: record.ipAddress.trim(),
    createdAt: new Date().toISOString(),
  };
  state = {
    ...state,
    manualRecords: [entry, ...state.manualRecords],
  };
  recordAudit({
    action: "account_ip.record.added",
    entity: "account_ip",
    entityId: entry.id,
    summary: `Added manual IP ${entry.ipAddress} (${entry.city}, ${entry.country}) for account ${entry.accountId}.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
  return entry;
}

export function removeManualIpRecord(id: string, actor: string): void {
  const target = state.manualRecords.find((m) => m.id === id);
  if (!target) return;
  state = {
    ...state,
    manualRecords: state.manualRecords.filter((m) => m.id !== id),
  };
  recordAudit({
    action: "account_ip.record.removed",
    entity: "account_ip",
    entityId: id,
    summary: `Removed manual IP ${target.ipAddress} from account ${target.accountId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}

export function setIpPosture(input: {
  ipAddress: string;
  posture: IpPosture;
  note: string;
  actor: string;
}): void {
  const key = input.ipAddress.trim();
  const prev = state.overridesByIp[key] ?? {};
  state = {
    ...state,
    overridesByIp: {
      ...state.overridesByIp,
      [key]: {
        ...prev,
        posture: input.posture,
        note: input.note.trim(),
        actor: input.actor,
        updatedAt: new Date().toISOString(),
      },
    },
  };
  recordAudit({
    action: `account_ip.posture.${input.posture}`,
    entity: "ip_address",
    entityId: key,
    summary: `Set IP ${key} posture to ${input.posture} — ${input.note.trim()}`,
    severity: input.posture === "blacklisted" ? "critical" : "info",
    module: "risk",
    actor: input.actor,
  });
  emit();
}

export function clearIpPosture(ipAddress: string, actor: string): void {
  const key = ipAddress.trim();
  const prev = state.overridesByIp[key];
  if (!prev) return;
  const next = { ...state.overridesByIp };
  if (prev.escalatedCaseId) {
    next[key] = { escalatedCaseId: prev.escalatedCaseId };
  } else {
    delete next[key];
  }
  state = {
    ...state,
    overridesByIp: next,
  };
  recordAudit({
    action: "account_ip.posture.cleared",
    entity: "ip_address",
    entityId: key,
    summary: `Reset IP ${key} posture to Normal.`,
    severity: "info",
    module: "risk",
    actor,
  });
  emit();
}

export function attachIpRiskCase(
  ipAddress: string,
  caseId: string,
  actor: string,
): void {
  const key = ipAddress.trim();
  const prev = state.overridesByIp[key] ?? {};
  state = {
    ...state,
    overridesByIp: {
      ...state.overridesByIp,
      [key]: {
        ...prev,
        escalatedCaseId: caseId,
        actor,
        updatedAt: new Date().toISOString(),
      },
    },
  };
  recordAudit({
    action: "account_ip.escalated",
    entity: "ip_address",
    entityId: key,
    summary: `Escalated IP ${key} to Risk Case ${caseId}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
  emit();
}
