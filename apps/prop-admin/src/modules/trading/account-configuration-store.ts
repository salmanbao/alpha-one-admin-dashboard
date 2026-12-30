"use client";

/**
 * Persistent Operational Store for the Account Configuration & Risk Control
 * Studio (`pfaas:demo:account-configuration-ops`).
 *
 * Persists every editable per-account commercial, drawdown, trading policy,
 * broker routing, compliance, and visibility flag override plus an immutable
 * revision diff log. Also syncs overlapping fields into
 * `account-interventions-store.ts` so every downstream consumer stays aligned.
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { applyAccountIntervention } from "@/lib/account-interventions-store";
import type {
  AccountConfigData,
  ConfigFieldDiff,
  ConfigRevisionRecord,
  PersistedAccountConfigOverride,
} from "@/modules/trading/account-configuration-logic";

const SLOT = "account-configuration-ops";

const diffSchema = z.object({
  field: z.string(),
  label: z.string(),
  section: z.string(),
  from: z.string(),
  to: z.string(),
  sensitive: z.boolean(),
});

const revisionSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  login: z.string(),
  at: z.string(),
  actor: z.string(),
  reason: z.string(),
  diffs: z.array(diffSchema),
});

const overrideSchema = z.object({
  patch: z.record(z.string(), z.unknown()),
  updatedAt: z.string(),
  updatedBy: z.string(),
  revisions: z.array(revisionSchema),
});

const storeSchema = z.record(z.string(), z.record(z.string(), overrideSchema));

type StoreShape = Record<string, Record<string, PersistedAccountConfigOverride>>;

const listeners = new Set<() => void>();
let version = 0;

let state: StoreShape = loadDemoState(SLOT, storeSchema, {}) as StoreShape;

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

export function getPersistedAccountConfig(
  tenantId: string,
  accountId: string,
): PersistedAccountConfigOverride | undefined {
  return state[tenantId]?.[accountId];
}

export function useAccountConfigurationVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}

export function saveAccountConfiguration(input: {
  tenantId: string;
  accountId: string;
  login: string;
  currentPhase: string;
  actor: string;
  reason: string;
  nextConfig: AccountConfigData;
  diffs: ConfigFieldDiff[];
}): ConfigRevisionRecord {
  const now = new Date().toISOString();
  const tenantBucket = state[input.tenantId] ?? {};
  const prev = tenantBucket[input.accountId];
  const hasSensitive = input.diffs.some((d) => d.sensitive);
  const effectiveReason =
    input.reason.trim() ||
    `Updated ${input.diffs.length} non-sensitive setting(s).`;

  const revision: ConfigRevisionRecord = {
    id: `CFG-${Date.now().toString(36).toUpperCase()}`,
    accountId: input.accountId,
    login: input.login,
    at: now,
    actor: input.actor,
    reason: effectiveReason,
    diffs: input.diffs,
  };

  commit({
    ...state,
    [input.tenantId]: {
      ...tenantBucket,
      [input.accountId]: {
        patch: { ...input.nextConfig },
        updatedAt: now,
        updatedBy: input.actor,
        revisions: [revision, ...(prev?.revisions ?? [])].slice(0, 50),
      },
    },
  });

  // Sync overlapping commercial/risk fields with account-interventions-store
  applyAccountIntervention({
    accountId: input.accountId,
    login: input.login,
    currentPhase: input.currentPhase,
    type: "save_config",
    reason: effectiveReason,
    actor: input.actor,
    configPatch: {
      profitSplit: input.nextConfig.profitSplit,
      payoutFrequency: input.nextConfig.payoutFrequency,
      drawdownLocked: input.nextConfig.drawdownLocked,
      copyTradingDetected: input.nextConfig.copyTradingDetected,
    },
  });

  recordAudit({
    action: "account.config_saved",
    entity: "account",
    entityId: input.accountId,
    module: "trading",
    severity: hasSensitive ? "warning" : "info",
    summary: `Saved ${input.diffs.length} config change(s) on login #${input.login} (${input.diffs
      .slice(0, 4)
      .map((d) => d.label)
      .join(", ")}${input.diffs.length > 4 ? ", …" : ""}). Reason: ${effectiveReason}`,
  });

  return revision;
}

export function revertAccountConfigurationOverrides(input: {
  tenantId: string;
  accountId: string;
  login: string;
  actor: string;
  reason: string;
}): void {
  const now = new Date().toISOString();
  const tenantBucket = state[input.tenantId] ?? {};
  const prev = tenantBucket[input.accountId];
  const effectiveReason =
    input.reason.trim() || "Reverted custom configuration overrides to baseline.";

  const revision: ConfigRevisionRecord = {
    id: `CFG-REV-${Date.now().toString(36).toUpperCase()}`,
    accountId: input.accountId,
    login: input.login,
    at: now,
    actor: input.actor,
    reason: effectiveReason,
    diffs: [
      {
        field: "accountLabel",
        label: "Custom Overrides",
        section: "All Sections",
        from: `${Object.keys(prev?.patch ?? {}).length} overridden field(s)`,
        to: "Baseline defaults",
        sensitive: true,
      },
    ],
  };

  commit({
    ...state,
    [input.tenantId]: {
      ...tenantBucket,
      [input.accountId]: {
        patch: {},
        updatedAt: now,
        updatedBy: input.actor,
        revisions: [revision, ...(prev?.revisions ?? [])].slice(0, 50),
      },
    },
  });

  recordAudit({
    action: "account.config_reverted",
    entity: "account",
    entityId: input.accountId,
    module: "trading",
    severity: "warning",
    summary: `Reverted custom configuration overrides for login #${input.login}. Reason: ${effectiveReason}`,
  });
}
