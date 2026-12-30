"use client";

/**
 * Persistent Operational Store for the A-Book Copy-Mirroring & Hedge Desk
 * (`pfaas:demo:copy-mirroring-ops`).
 *
 * Extends `@pfaas/platform-core`'s `readCopyMirrorRules` / `updateCopyMirrorRule`
 * with:
 * - Global Master Kill Switch & Firm-Wide Circuit Breakers
 * - Per-trader Follow/Reverse direction & execution guards
 * - Custom-enrolled funded signal traders
 * - Chronological dealing-desk audit log
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import {
  updateCopyMirrorRule,
  type CopyMirrorTraderRule,
} from "@pfaas/platform-core";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  createDefaultGlobalMirrorConfig,
  type CopyExecutionGuard,
  type CopyMirrorAuditEntry,
  type GlobalMirrorDeskConfig,
} from "@/modules/trading/copy-mirroring-logic";

const SLOT = "copy-mirroring-ops";

const customRuleSchema = z.object({
  id: z.string(),
  traderName: z.string(),
  accountId: z.string(),
  tenantName: z.string(),
  primaryStyle: z.string(),
  accountSizeUsd: z.number(),
  sharpe: z.number(),
  winRatePct: z.number(),
  simulatedPnlUsd: z.number(),
  projectedDailyPnlUsd: z.number(),
  multiplier: z.number(),
  maxDailyRiskUsd: z.number(),
  slippageCapPips: z.number(),
  lpTarget: z.enum(["PrimeXM-LD4", "LMAX-NY4", "OneZero-TY3", "Finalto-LD4"]),
  enabled: z.boolean(),
});

const guardSchema = z.object({
  direction: z.enum(["follow", "reverse"]).optional(),
  maxLotPerTrade: z.number().optional(),
  skipNewsWindows: z.boolean().optional(),
  minSignalHoldSec: z.number().optional(),
  autoPauseOnDrawdownPct: z.number().optional(),
  excludedSymbols: z.array(z.string()).optional(),
});

const globalConfigSchema = z.object({
  masterKillSwitchActive: z.boolean(),
  killSwitchReason: z.string().nullable(),
  firmDailyLossStopUsd: z.number(),
  firmMaxGrossNotionalUsd: z.number(),
  autoCutMinSharpe: z.number(),
  autoCutSlippageBreachLimit: z.number(),
  defaultSkipNews: z.boolean(),
});

const logEntrySchema = z.object({
  id: z.string(),
  at: z.string(),
  actor: z.string(),
  action: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
  summary: z.string(),
  reason: z.string().optional(),
});

const opsStateSchema = z.object({
  globalConfig: globalConfigSchema,
  guardsById: z.record(z.string(), guardSchema),
  customRules: z.array(customRuleSchema),
  logs: z.array(logEntrySchema),
});

const storeSchema = z.record(z.string(), opsStateSchema);

export interface CopyMirrorOpsState {
  globalConfig: GlobalMirrorDeskConfig;
  guardsById: Record<string, Partial<CopyExecutionGuard>>;
  customRules: CopyMirrorTraderRule[];
  logs: CopyMirrorAuditEntry[];
}

type StoreShape = Record<string, CopyMirrorOpsState>;

const listeners = new Set<() => void>();
let version = 0;

let state: StoreShape = loadDemoState(SLOT, storeSchema, {}) as StoreShape;

function emptyTenantState(): CopyMirrorOpsState {
  return {
    globalConfig: createDefaultGlobalMirrorConfig(),
    guardsById: {},
    customRules: [],
    logs: [],
  };
}

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function makeLog(
  actor: string,
  action: string,
  severity: CopyMirrorAuditEntry["severity"],
  summary: string,
  reason?: string,
): CopyMirrorAuditEntry {
  return {
    id: `cma-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    actor,
    action,
    severity,
    summary,
    reason,
  };
}

export function getCopyMirrorOpsState(tenantId: string): CopyMirrorOpsState {
  return state[tenantId] ?? emptyTenantState();
}

export function useCopyMirrorOpsVersion(): number {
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

export function appendCopyMirrorLog(input: {
  tenantId: string;
  actor: string;
  action: string;
  severity: CopyMirrorAuditEntry["severity"];
  summary: string;
  reason?: string;
}): void {
  const current = getCopyMirrorOpsState(input.tenantId);
  commit({
    ...state,
    [input.tenantId]: {
      ...current,
      logs: [
        makeLog(
          input.actor,
          input.action,
          input.severity,
          input.summary,
          input.reason,
        ),
        ...current.logs,
      ].slice(0, 80),
    },
  });
}

export function toggleMasterMirrorKillSwitch(input: {
  tenantId: string;
  active: boolean;
  reason: string;
  actor: string;
}): void {
  const current = getCopyMirrorOpsState(input.tenantId);
  const summary = input.active
    ? "Engaged A-Book Master Kill Switch — all live LP copy-mirroring halted immediately."
    : "Disengaged A-Book Master Kill Switch — eligible traders resumed mirroring.";
  commit({
    ...state,
    [input.tenantId]: {
      ...current,
      globalConfig: {
        ...current.globalConfig,
        masterKillSwitchActive: input.active,
        killSwitchReason: input.active ? input.reason : null,
      },
      logs: [
        makeLog(
          input.actor,
          input.active ? "kill_switch_on" : "kill_switch_off",
          input.active ? "critical" : "info",
          summary,
          input.reason,
        ),
        ...current.logs,
      ].slice(0, 80),
    },
  });
  recordAudit({
    action: input.active
      ? "copy_mirror.master_kill_switch_on"
      : "copy_mirror.master_kill_switch_off",
    entity: "copy-mirror",
    entityId: input.tenantId,
    module: "trading",
    severity: input.active ? "warning" : "info",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function updateGlobalMirrorDeskConfig(input: {
  tenantId: string;
  patch: Partial<GlobalMirrorDeskConfig>;
  reason: string;
  actor: string;
}): void {
  const current = getCopyMirrorOpsState(input.tenantId);
  const nextCfg: GlobalMirrorDeskConfig = {
    ...current.globalConfig,
    ...input.patch,
  };
  const summary = `Updated circuit breakers (daily stop $${nextCfg.firmDailyLossStopUsd.toLocaleString()}, gross cap $${nextCfg.firmMaxGrossNotionalUsd.toLocaleString()}, min Sharpe ${nextCfg.autoCutMinSharpe}).`;
  commit({
    ...state,
    [input.tenantId]: {
      ...current,
      globalConfig: nextCfg,
      logs: [
        makeLog(
          input.actor,
          "circuit_breakers_updated",
          "info",
          summary,
          input.reason,
        ),
        ...current.logs,
      ].slice(0, 80),
    },
  });
  recordAudit({
    action: "copy_mirror.circuit_breakers_updated",
    entity: "copy-mirror",
    entityId: input.tenantId,
    module: "trading",
    severity: "info",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function saveMirrorRuleGuardAndParams(input: {
  tenantId: string;
  ruleId: string;
  accountId: string;
  traderName: string;
  isCustom: boolean;
  rulePatch: Partial<CopyMirrorTraderRule>;
  guardPatch: Partial<CopyExecutionGuard>;
  reason: string;
  actor: string;
}): void {
  const current = getCopyMirrorOpsState(input.tenantId);
  if (input.isCustom) {
    commit({
      ...state,
      [input.tenantId]: {
        ...current,
        customRules: current.customRules.map((r) =>
          r.id === input.ruleId ? { ...r, ...input.rulePatch } : r,
        ),
        guardsById: {
          ...current.guardsById,
          [input.ruleId]: {
            ...current.guardsById[input.ruleId],
            ...input.guardPatch,
          },
        },
        logs: [
          makeLog(
            input.actor,
            "rule_updated",
            "info",
            `Updated risk caps & execution guard for ${input.traderName} (${input.accountId}).`,
            input.reason,
          ),
          ...current.logs,
        ].slice(0, 80),
      },
    });
  } else {
    updateCopyMirrorRule(input.ruleId, input.rulePatch);
    commit({
      ...state,
      [input.tenantId]: {
        ...current,
        guardsById: {
          ...current.guardsById,
          [input.ruleId]: {
            ...current.guardsById[input.ruleId],
            ...input.guardPatch,
          },
        },
        logs: [
          makeLog(
            input.actor,
            "rule_updated",
            "info",
            `Updated risk caps & execution guard for ${input.traderName} (${input.accountId}).`,
            input.reason,
          ),
          ...current.logs,
        ].slice(0, 80),
      },
    });
  }

  recordAudit({
    action: "copy_mirror.rule_config_updated",
    entity: "copy-mirror",
    entityId: input.accountId,
    module: "trading",
    severity:
      input.guardPatch.direction === "reverse" ? "warning" : "info",
    summary: `Updated ${input.traderName} (${input.accountId}) mirroring parameters. Reason: ${input.reason}`,
  });
}

export function enrollTraderIntoMirrorBook(input: {
  tenantId: string;
  rule: CopyMirrorTraderRule;
  guard: CopyExecutionGuard;
  reason: string;
  actor: string;
}): void {
  const current = getCopyMirrorOpsState(input.tenantId);
  const summary = `Enrolled ${input.rule.traderName} (${input.rule.accountId}) into A-Book mirroring at ${input.rule.multiplier}x (${input.guard.direction.toUpperCase()}) on ${input.rule.lpTarget}.`;
  commit({
    ...state,
    [input.tenantId]: {
      ...current,
      customRules: [input.rule, ...current.customRules],
      guardsById: {
        ...current.guardsById,
        [input.rule.id]: input.guard,
      },
      logs: [
        makeLog(input.actor, "trader_enrolled", "info", summary, input.reason),
        ...current.logs,
      ].slice(0, 80),
    },
  });
  recordAudit({
    action: "copy_mirror.trader_enrolled",
    entity: "copy-mirror",
    entityId: input.rule.accountId,
    module: "trading",
    severity: "info",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function removeCustomEnrolledTrader(input: {
  tenantId: string;
  ruleId: string;
  accountId: string;
  traderName: string;
  reason: string;
  actor: string;
}): void {
  const current = getCopyMirrorOpsState(input.tenantId);
  const nextGuards = { ...current.guardsById };
  delete nextGuards[input.ruleId];
  const summary = `Removed ${input.traderName} (${input.accountId}) from A-Book mirroring roster.`;
  commit({
    ...state,
    [input.tenantId]: {
      ...current,
      customRules: current.customRules.filter((r) => r.id !== input.ruleId),
      guardsById: nextGuards,
      logs: [
        makeLog(input.actor, "trader_removed", "warning", summary, input.reason),
        ...current.logs,
      ].slice(0, 80),
    },
  });
  recordAudit({
    action: "copy_mirror.trader_removed",
    entity: "copy-mirror",
    entityId: input.accountId,
    module: "trading",
    severity: "warning",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function resetCopyMirrorOpsForTenant(input: {
  tenantId: string;
  actor: string;
}): void {
  const fresh = emptyTenantState();
  fresh.logs = [
    makeLog(
      input.actor,
      "reset_defaults",
      "warning",
      "Restored A-Book copy-mirroring desk defaults and cleared custom enrollments.",
    ),
  ];
  commit({
    ...state,
    [input.tenantId]: fresh,
  });
}
