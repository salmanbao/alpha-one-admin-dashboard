"use client";

/**
 * Persistent Operational Store for the Web Trading Terminal Control Plane
 * (`pfaas:demo:trading-terminal-control-ops`).
 *
 * Extends `@pfaas/platform-core`'s two-tier entitlement matrix with persisted
 * execution guardrails, phase/cohort policies, asset-class emergency kill
 * switches, operational playbooks, and a chronological governance log.
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import { updateFirmTerminalSettings } from "@pfaas/platform-core";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  createDefaultFirmTerminalOpsConfig,
  resolvePlaybookPreset,
  type AssetClassId,
  type AssetClassTerminalStatus,
  type ExecutionGuardrailsConfig,
  type FirmTerminalOpsConfig,
  type PhaseTerminalPolicy,
  type TerminalCohortPhase,
  type TerminalGovernanceLogEntry,
  type TerminalPlaybookId,
} from "@/modules/trading/trading-terminal-control-logic";

const SLOT = "trading-terminal-control-ops";

const maintenanceSchema = z.object({
  enabled: z.boolean(),
  startUtc: z.string(),
  endUtc: z.string(),
  closeOnlyLeadMinutes: z.number(),
  reason: z.string(),
});

const guardrailsSchema = z.object({
  confirmAboveLots: z.number(),
  maxSlippagePips: z.number(),
  maxPriceDeviationPips: z.number(),
  maxOrdersPerMinute: z.number(),
  minSlDistancePips: z.number(),
  autoBannerOnNewsEmbargo: z.boolean(),
  maintenanceWindow: maintenanceSchema,
});

const phasePolicySchema = z.object({
  phase: z.enum(["phase-1", "phase-2", "funded"]),
  label: z.string(),
  maxOrderLots: z.number(),
  maxOpenPositions: z.number(),
  requireStopLoss: z.boolean(),
  closeOnly: z.boolean(),
  allowOneClick: z.boolean(),
  allowAccountCopier: z.boolean(),
});

const assetClassSchema = z.object({
  id: z.enum(["fx-majors", "fx-exotics", "metals", "indices", "crypto", "energy"]),
  label: z.string(),
  sampleSymbols: z.array(z.string()),
  status: z.enum(["active", "close_only", "halted"]),
  maxLotsOverride: z.number().nullable(),
  note: z.string(),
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

const opsConfigSchema = z.object({
  guardrails: guardrailsSchema,
  phasePolicies: z.object({
    "phase-1": phasePolicySchema,
    "phase-2": phasePolicySchema,
    funded: phasePolicySchema,
  }),
  assetClassPolicies: z.array(assetClassSchema),
  activePlaybook: z.enum([
    "normal",
    "news-lockdown",
    "lp-degraded",
    "conservative-funded",
    "custom",
  ]),
  logs: z.array(logEntrySchema),
});

const storeSchema = z.record(z.string(), opsConfigSchema);

type StoreShape = Record<string, FirmTerminalOpsConfig>;

const listeners = new Set<() => void>();
let version = 0;

let state: StoreShape = loadDemoState(SLOT, storeSchema, {}) as StoreShape;

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function makeLog(
  actor: string,
  action: string,
  severity: TerminalGovernanceLogEntry["severity"],
  summary: string,
  reason?: string,
): TerminalGovernanceLogEntry {
  return {
    id: `ttc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    actor,
    action,
    severity,
    summary,
    reason,
  };
}

export function getTenantTerminalOpsConfig(
  tenantId: string,
  platformMaxLots: number,
  platformMaxPos: number,
): FirmTerminalOpsConfig {
  const existing = state[tenantId];
  if (existing) return existing;
  return createDefaultFirmTerminalOpsConfig(platformMaxLots, platformMaxPos);
}

export function useTradingTerminalOpsVersion(): number {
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

export function appendTerminalGovernanceLog(input: {
  tenantId: string;
  actor: string;
  action: string;
  severity: TerminalGovernanceLogEntry["severity"];
  summary: string;
  reason?: string;
  platformMaxLots: number;
  platformMaxPos: number;
}): void {
  const current = getTenantTerminalOpsConfig(
    input.tenantId,
    input.platformMaxLots,
    input.platformMaxPos,
  );
  const nextLog = makeLog(
    input.actor,
    input.action,
    input.severity,
    input.summary,
    input.reason,
  );
  commit({
    ...state,
    [input.tenantId]: {
      ...current,
      logs: [nextLog, ...current.logs].slice(0, 80),
    },
  });
}

export function updateExecutionGuardrails(input: {
  tenantId: string;
  actor: string;
  guardrails: ExecutionGuardrailsConfig;
  reason?: string;
  platformMaxLots: number;
  platformMaxPos: number;
}): void {
  const current = getTenantTerminalOpsConfig(
    input.tenantId,
    input.platformMaxLots,
    input.platformMaxPos,
  );
  const summary = `Updated execution guardrails (confirm ≥${input.guardrails.confirmAboveLots} lots, slippage ${input.guardrails.maxSlippagePips}p, rate ${input.guardrails.maxOrdersPerMinute}/min, min SL ${input.guardrails.minSlDistancePips}p${
    input.guardrails.maintenanceWindow.enabled ? ", maintenance armed" : ""
  }).`;
  commit({
    ...state,
    [input.tenantId]: {
      ...current,
      guardrails: input.guardrails,
      activePlaybook: "custom",
      logs: [
        makeLog(input.actor, "guardrails_updated", "info", summary, input.reason),
        ...current.logs,
      ].slice(0, 80),
    },
  });
  recordAudit({
    action: "trading_terminal.execution_guardrails_updated",
    entity: "trading_terminal",
    entityId: input.tenantId,
    module: "trading",
    severity: "info",
    summary,
  });
}

export function updatePhaseTerminalPolicy(input: {
  tenantId: string;
  actor: string;
  phase: TerminalCohortPhase;
  patch: Partial<PhaseTerminalPolicy>;
  reason: string;
  platformMaxLots: number;
  platformMaxPos: number;
}): void {
  const current = getTenantTerminalOpsConfig(
    input.tenantId,
    input.platformMaxLots,
    input.platformMaxPos,
  );
  const existingPhase = current.phasePolicies[input.phase];
  const updatedPhase: PhaseTerminalPolicy = {
    ...existingPhase,
    ...input.patch,
  };
  const summary = `Updated ${updatedPhase.label} policy (max ${updatedPhase.maxOrderLots} lots, ${updatedPhase.maxOpenPositions} pos, ${
    updatedPhase.closeOnly ? "Close-Only" : "Open"
  }, SL ${updatedPhase.requireStopLoss ? "Required" : "Optional"}).`;
  commit({
    ...state,
    [input.tenantId]: {
      ...current,
      phasePolicies: {
        ...current.phasePolicies,
        [input.phase]: updatedPhase,
      },
      activePlaybook: "custom",
      logs: [
        makeLog(
          input.actor,
          "phase_policy_updated",
          updatedPhase.closeOnly ? "warning" : "info",
          summary,
          input.reason,
        ),
        ...current.logs,
      ].slice(0, 80),
    },
  });
  recordAudit({
    action: "trading_terminal.phase_policy_updated",
    entity: "trading_terminal",
    entityId: input.tenantId,
    module: "trading",
    severity: updatedPhase.closeOnly ? "warning" : "info",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function updateAssetClassTerminalPolicy(input: {
  tenantId: string;
  actor: string;
  assetClassId: AssetClassId;
  status: AssetClassTerminalStatus;
  maxLotsOverride: number | null;
  note: string;
  reason: string;
  platformMaxLots: number;
  platformMaxPos: number;
}): void {
  const current = getTenantTerminalOpsConfig(
    input.tenantId,
    input.platformMaxLots,
    input.platformMaxPos,
  );
  const target = current.assetClassPolicies.find((a) => a.id === input.assetClassId);
  if (!target) return;

  const summary = `Set ${target.label} to ${input.status.toUpperCase()}${
    input.maxLotsOverride ? ` (cap ${input.maxLotsOverride} lots)` : ""
  }.`;
  commit({
    ...state,
    [input.tenantId]: {
      ...current,
      assetClassPolicies: current.assetClassPolicies.map((a) =>
        a.id === input.assetClassId
          ? {
              ...a,
              status: input.status,
              maxLotsOverride: input.maxLotsOverride,
              note: input.note,
            }
          : a,
      ),
      activePlaybook: "custom",
      logs: [
        makeLog(
          input.actor,
          "asset_class_updated",
          input.status === "halted"
            ? "critical"
            : input.status === "close_only"
              ? "warning"
              : "info",
          summary,
          input.reason,
        ),
        ...current.logs,
      ].slice(0, 80),
    },
  });
  recordAudit({
    action: "trading_terminal.asset_class_updated",
    entity: "trading_terminal",
    entityId: `${input.tenantId}:${input.assetClassId}`,
    module: "trading",
    severity: input.status === "active" ? "info" : "warning",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function applyTerminalPlaybook(input: {
  tenantId: string;
  tenantName: string;
  actor: string;
  playbookId: TerminalPlaybookId;
  platformMaxLots: number;
  platformMaxPos: number;
  reason: string;
}): { ok: boolean; error?: string } {
  const preset = resolvePlaybookPreset(
    input.playbookId,
    input.platformMaxLots,
    input.platformMaxPos,
  );
  const res = updateFirmTerminalSettings(
    input.tenantId,
    preset.firmSettings,
    input.actor,
  );
  if (!res.ok) {
    return { ok: false, error: res.reason ?? "Platform policy blocked this playbook." };
  }

  const current = getTenantTerminalOpsConfig(
    input.tenantId,
    input.platformMaxLots,
    input.platformMaxPos,
  );

  const nextPhasePolicies = { ...current.phasePolicies };
  for (const phaseKey of ["phase-1", "phase-2", "funded"] as const) {
    const patch = preset.phasePatch[phaseKey];
    if (patch) {
      nextPhasePolicies[phaseKey] = {
        ...nextPhasePolicies[phaseKey],
        ...patch,
      };
    }
  }

  const nextAssetPolicies = current.assetClassPolicies.map((a) => ({
    ...a,
    status: preset.assetClassStatuses[a.id] ?? a.status,
  }));

  const summary = `Applied operational playbook "${preset.label}" for ${input.tenantName}.`;
  commit({
    ...state,
    [input.tenantId]: {
      guardrails: {
        ...current.guardrails,
        ...preset.guardrailsPatch,
      },
      phasePolicies: nextPhasePolicies,
      assetClassPolicies: nextAssetPolicies,
      activePlaybook: input.playbookId,
      logs: [
        makeLog(
          input.actor,
          "playbook_applied",
          preset.severity,
          summary,
          input.reason,
        ),
        ...current.logs,
      ].slice(0, 80),
    },
  });

  recordAudit({
    action: "trading_terminal.playbook_applied",
    entity: "trading_terminal",
    entityId: input.tenantId,
    module: "trading",
    severity: preset.severity === "info" ? "info" : "warning",
    summary: `${summary} Reason: ${input.reason}`,
  });

  return { ok: true };
}
