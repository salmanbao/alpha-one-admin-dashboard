"use client";

/**
 * Challenge Templates & Custom Phases store (platform-admin).
 *
 * Persists:
 * - Operator-created custom challenge phase templates (`CUSTOM_PHASES_KEY`)
 * - Cloned tenant blueprints (`CLONED_TEMPLATES_KEY`, exact legacy key preserved)
 *
 * Every mutation records an audit event under `challenge_catalog.*`.
 */

import { useMemo, useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import type { ChallengePhaseConfig } from "@/lib/platform/mock-data";

export const CUSTOM_PHASES_KEY = "pfaas:platform-admin:custom-challenge-phases:v1";
export const CLONED_TEMPLATES_STORAGE_KEY =
  "pfaas:platform-admin:cloned-challenge-templates:v1";

export interface CustomChallengePhase extends ChallengePhaseConfig {
  isCustom: true;
  drawdownModel?: "static" | "trailing_eod" | "trailing_intraday" | "margin_buying_power";
  notes?: string;
}

export interface ClonedChallengeTemplate {
  id: string;
  sourceConfigId: string;
  templateName: string;
  targetTenantId: string;
  targetTenantName: string;
  accountSize: number;
  profitTargetPct: number;
  maxDrawdownPct: number;
  dailyDrawdownPct: number;
  minTradingDays?: number;
  profitSplit?: number;
  clonedAt: string;
  clonedBy?: string;
}

export interface PhaseRuleValidationInput {
  accountSize?: number;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
  profitTargetPct: number;
  minTradingDays: number;
  maxDays?: number;
  profitSplit?: number;
}

export interface CreateCustomPhaseInput extends PhaseRuleValidationInput {
  challengeTypeId: string;
  phaseName: string;
  phaseOrder: number;
  accountSize: number;
  isFunded: boolean;
  drawdownModel?: CustomChallengePhase["drawdownModel"];
  notes?: string;
}

export interface CloneTemplateInput {
  sourceConfigId: string;
  templateName: string;
  targetTenantId: string;
  targetTenantName: string;
  accountSize: number;
  profitTargetPct: number;
  maxDrawdownPct: number;
  dailyDrawdownPct: number;
  minTradingDays?: number;
  profitSplit?: number;
}

export function validatePhaseRules(input: PhaseRuleValidationInput): Record<string, string> {
  const errors: Record<string, string> = {};

  if (input.accountSize !== undefined) {
    if (!Number.isFinite(input.accountSize) || input.accountSize <= 0) {
      errors.accountSize = "Account size must be greater than $0.";
    }
  }

  if (!Number.isFinite(input.dailyDrawdownPct) || input.dailyDrawdownPct <= 0 || input.dailyDrawdownPct > 100) {
    errors.dailyDrawdownPct = "Daily drawdown must be between 0.1% and 100%.";
  }

  if (!Number.isFinite(input.maxDrawdownPct) || input.maxDrawdownPct <= 0 || input.maxDrawdownPct > 100) {
    errors.maxDrawdownPct = "Max drawdown must be between 0.1% and 100%.";
  }

  if (
    Number.isFinite(input.dailyDrawdownPct) &&
    Number.isFinite(input.maxDrawdownPct) &&
    input.dailyDrawdownPct > input.maxDrawdownPct
  ) {
    errors.dailyDrawdownPct = "Daily drawdown cannot exceed max drawdown.";
  }

  if (!Number.isFinite(input.profitTargetPct) || input.profitTargetPct < 0 || input.profitTargetPct > 100) {
    errors.profitTargetPct = "Profit target must be between 0% and 100%.";
  }

  if (!Number.isFinite(input.minTradingDays) || input.minTradingDays < 0 || input.minTradingDays > 365) {
    errors.minTradingDays = "Min trading days must be between 0 and 365.";
  }

  if (input.maxDays !== undefined) {
    if (!Number.isFinite(input.maxDays) || input.maxDays < 0 || input.maxDays > 3650) {
      errors.maxDays = "Max days must be between 0 (no limit) and 3650.";
    } else if (input.maxDays > 0 && input.maxDays < input.minTradingDays) {
      errors.maxDays = "Max days must be >= min trading days (or 0 for no limit).";
    }
  }

  if (input.profitSplit !== undefined) {
    if (!Number.isFinite(input.profitSplit) || input.profitSplit < 0 || input.profitSplit > 100) {
      errors.profitSplit = "Profit split must be between 0% and 100%.";
    }
  }

  return errors;
}

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  if (typeof window !== "undefined") {
    const onStorage = (e: StorageEvent) => {
      if (e.key === CUSTOM_PHASES_KEY || e.key === CLONED_TEMPLATES_STORAGE_KEY) cb();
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

function readJsonArray<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(key: string, items: T[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    /* ignore storage quota */
  }
  notify();
}

export function readCustomChallengePhases(): CustomChallengePhase[] {
  return readJsonArray<CustomChallengePhase>(CUSTOM_PHASES_KEY);
}

export function useCustomChallengePhases(): CustomChallengePhase[] {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readCustomChallengePhases()),
    () => "[]",
  );
  return useMemo(() => {
    try {
      return JSON.parse(snapshot) as CustomChallengePhase[];
    } catch {
      return [];
    }
  }, [snapshot]);
}

export function readClonedChallengeTemplates(): ClonedChallengeTemplate[] {
  return readJsonArray<ClonedChallengeTemplate>(CLONED_TEMPLATES_STORAGE_KEY);
}

export function useClonedChallengeTemplates(): ClonedChallengeTemplate[] {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readClonedChallengeTemplates()),
    () => "[]",
  );
  return useMemo(() => {
    try {
      return JSON.parse(snapshot) as ClonedChallengeTemplate[];
    } catch {
      return [];
    }
  }, [snapshot]);
}

export function createCustomChallengePhase(
  input: CreateCustomPhaseInput,
  actor = "operator",
): { ok: true; phase: CustomChallengePhase } | { ok: false; errors: Record<string, string> } {
  const errors = validatePhaseRules(input);
  if (!input.phaseName.trim()) {
    errors.phaseName = "Phase name is required.";
  }
  if (!input.challengeTypeId.trim()) {
    errors.challengeTypeId = "Challenge type is required.";
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const now = new Date().toISOString();
  const phase: CustomChallengePhase = {
    id: `pc-custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    challengeTypeId: input.challengeTypeId,
    phaseName: input.phaseName.trim(),
    phaseOrder: Math.max(1, Math.round(input.phaseOrder)),
    accountSize: Math.round(input.accountSize),
    profitTargetPct: input.profitTargetPct,
    maxDrawdownPct: input.maxDrawdownPct,
    dailyDrawdownPct: input.dailyDrawdownPct,
    minTradingDays: Math.round(input.minTradingDays),
    maxDays: Math.round(input.maxDays ?? 0),
    profitSplit: input.profitSplit ?? (input.isFunded ? 80 : 0),
    isFunded: input.isFunded,
    drawdownModel: input.drawdownModel ?? "static",
    notes: input.notes?.trim() || undefined,
    updatedAt: now.slice(0, 10),
    updatedBy: actor,
    isCustom: true,
  };

  const current = readCustomChallengePhases();
  writeJsonArray(CUSTOM_PHASES_KEY, [phase, ...current]);

  recordAudit({
    actor,
    action: "challenge_catalog.phase_created",
    target: phase.id,
    severity: "info",
    detail: `Created custom phase "${phase.phaseName}" (${phase.challengeTypeId}, $${phase.accountSize.toLocaleString()}, DD ${phase.dailyDrawdownPct}%/${phase.maxDrawdownPct}%)`,
  });

  return { ok: true, phase };
}

export function deleteCustomChallengePhase(id: string, actor = "operator"): boolean {
  const current = readCustomChallengePhases();
  const target = current.find((p) => p.id === id);
  if (!target) return false;
  writeJsonArray(
    CUSTOM_PHASES_KEY,
    current.filter((p) => p.id !== id),
  );
  recordAudit({
    actor,
    action: "challenge_catalog.phase_deleted",
    target: id,
    severity: "warning",
    detail: `Deleted custom phase template "${target.phaseName}" (${target.challengeTypeId})`,
  });
  return true;
}

export function cloneChallengeTemplateToTenant(
  input: CloneTemplateInput,
  actor = "operator",
): ClonedChallengeTemplate {
  const record: ClonedChallengeTemplate = {
    id: `CLONE-${Date.now()}`,
    sourceConfigId: input.sourceConfigId,
    templateName: input.templateName.trim(),
    targetTenantId: input.targetTenantId,
    targetTenantName: input.targetTenantName,
    accountSize: input.accountSize,
    profitTargetPct: input.profitTargetPct,
    maxDrawdownPct: input.maxDrawdownPct,
    dailyDrawdownPct: input.dailyDrawdownPct,
    minTradingDays: input.minTradingDays,
    profitSplit: input.profitSplit,
    clonedAt: new Date().toISOString(),
    clonedBy: actor,
  };
  const current = readClonedChallengeTemplates();
  writeJsonArray(CLONED_TEMPLATES_STORAGE_KEY, [record, ...current]);

  recordAudit({
    actor,
    action: "challenge_catalog.template_cloned",
    target: `${input.targetTenantId}:${record.id}`,
    tenantId: input.targetTenantId,
    severity: "info",
    detail: `Cloned challenge blueprint "${record.templateName}" (${record.sourceConfigId}) into ${record.targetTenantName}`,
  });

  return record;
}

export function removeClonedChallengeTemplate(id: string, actor = "operator"): boolean {
  const current = readClonedChallengeTemplates();
  const target = current.find((c) => c.id === id);
  if (!target) return false;
  writeJsonArray(
    CLONED_TEMPLATES_STORAGE_KEY,
    current.filter((c) => c.id !== id),
  );
  recordAudit({
    actor,
    action: "challenge_catalog.template_removed",
    target: `${target.targetTenantId}:${id}`,
    tenantId: target.targetTenantId,
    severity: "warning",
    detail: `Retracted cloned challenge template "${target.templateName}" from ${target.targetTenantName}`,
  });
  return true;
}
