"use client";

/**
 * Challenge Global Configuration Store — persists firm-wide engine settings
 * and versioned snapshots with rollback under `pfaas:demo:challenge-config-v2`
 * (registered in DEMO_STORES), and mirrors legacy 4-field subset into
 * `pfaas:challenge-global-config` for backward compatibility.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_CHALLENGE_GLOBAL_CONFIG,
  diffChallengeGlobalConfigs,
  type ChallengeConfigVersion,
  type ChallengeGlobalConfig,
} from "@/modules/challenges/challenge-config-logic";

const configSchema: z.ZodType<ChallengeGlobalConfig> = z.object({
  defaultCurrency: z.enum(["USD", "EUR", "GBP", "AED"]),
  multiCurrencyCheckoutEnabled: z.boolean(),
  retryDiscountPct: z.number(),
  resetFeePctOfOriginal: z.number(),
  defaultTimeLimitDays: z.number(),
  freeExtensionEnabled: z.boolean(),
  freeExtensionDays: z.number(),
  freeExtensionMinProfitPct: z.number(),
  feeRefundAfterPayoutNum: z.number(),
  dailyResetTimezone: z.enum(["UTC", "America/New_York", "Europe/London", "EET"]),
  dailyResetTime: z.string(),
  dailyLossBasis: z.enum(["balance", "equity", "higher_of_balance_or_equity"]),
  includeCommissionsAndSwaps: z.boolean(),
  weekendRolloverGraceMins: z.number(),
  softWarningThresholdPct: z.number(),
  hardBreachAction: z.enum(["auto_flatten_and_lock", "lock_new_orders_only", "flag_for_risk_desk"]),
  inactivityBreachDays: z.number(),
  minTradeDurationSeconds: z.number(),
  maxConcurrentActiveEvalsPerTrader: z.number(),
  maxTotalFundedCapitalPerTraderUsd: z.number(),
  newsEmbargoDefaultMins: z.number(),
  copyTradingPolicy: z.enum(["own_accounts_only", "allowed", "prohibited"]),
  ipClusterAutoFlagThreshold: z.number(),
  autoPromoteEvalToNextPhase: z.boolean(),
  requireFlatPositionsForPromotion: z.boolean(),
  kycGateStage: z.enum(["before_funded_provisioning", "before_first_payout", "before_purchase"]),
  contractSignRequiredBeforeFunded: z.boolean(),
  payoutReviewSlaHours: z.number(),
});

const versionSchema: z.ZodType<ChallengeConfigVersion> = z.object({
  versionId: z.string(),
  versionNumber: z.number(),
  label: z.string(),
  reason: z.string(),
  actor: z.string(),
  savedAt: z.string(),
  config: configSchema,
  changeCount: z.number(),
});

const storeSchema = z.object({
  activeConfig: configSchema,
  versions: z.array(versionSchema),
});

export interface ChallengeConfigStoreState {
  activeConfig: ChallengeGlobalConfig;
  versions: ChallengeConfigVersion[];
}

const SLOT = "challenge-config-v2";
const LEGACY_KEY = "pfaas:challenge-global-config";

function buildInitialState(): ChallengeConfigStoreState {
  const baseline = { ...DEFAULT_CHALLENGE_GLOBAL_CONFIG };
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(LEGACY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          defaultCurrency?: string;
          retryDiscount?: number;
          timeLimitDays?: number;
          dailyResetUtc?: string;
        };
        if (
          parsed.defaultCurrency === "USD" ||
          parsed.defaultCurrency === "EUR" ||
          parsed.defaultCurrency === "GBP" ||
          parsed.defaultCurrency === "AED"
        ) {
          baseline.defaultCurrency = parsed.defaultCurrency;
        }
        if (typeof parsed.retryDiscount === "number") {
          baseline.retryDiscountPct = parsed.retryDiscount;
        }
        if (typeof parsed.timeLimitDays === "number") {
          baseline.defaultTimeLimitDays = parsed.timeLimitDays;
        }
        if (parsed.dailyResetUtc && /^([01]\d|2[0-3]):[0-5]\d$/.test(parsed.dailyResetUtc)) {
          baseline.dailyResetTime = parsed.dailyResetUtc;
          baseline.dailyResetTimezone = "UTC";
        }
      }
    } catch {
      /* ignore corrupt legacy payload */
    }
  }
  return {
    activeConfig: baseline,
    versions: [
      {
        versionId: "cfg-v1",
        versionNumber: 1,
        label: "v1 · Baseline Policy",
        reason: "Initial firm-wide challenge configuration baseline.",
        actor: "System Seed",
        savedAt: "2026-12-01T00:00:00.000Z",
        config: baseline,
        changeCount: 0,
      },
    ],
  };
}

const FALLBACK_STATE = buildInitialState();
let state: ChallengeConfigStoreState = loadDemoState(SLOT, storeSchema, FALLBACK_STATE);
const listeners = new Set<() => void>();

function mirrorLegacy(cfg: ChallengeGlobalConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LEGACY_KEY,
      JSON.stringify({
        defaultCurrency: cfg.defaultCurrency,
        retryDiscount: cfg.retryDiscountPct,
        timeLimitDays: cfg.defaultTimeLimitDays,
        dailyResetUtc: cfg.dailyResetTime,
      }),
    );
  } catch {
    /* best-effort legacy mirror */
  }
}

function emit(): void {
  saveDemoState(SLOT, state);
  mirrorLegacy(state.activeConfig);
  listeners.forEach((l) => l());
}

export function saveChallengeGlobalConfig(
  nextConfig: ChallengeGlobalConfig,
  reason: string,
  actor: string,
): ChallengeConfigVersion {
  const diffs = diffChallengeGlobalConfigs(state.activeConfig, nextConfig);
  const hasHighRisk = diffs.some((d) => d.riskImpact === "high");
  const nextVerNum = (state.versions[0]?.versionNumber ?? 0) + 1;
  const snapshot: ChallengeConfigVersion = {
    versionId: `cfg-v${nextVerNum}-${Date.now().toString(36)}`,
    versionNumber: nextVerNum,
    label: `v${nextVerNum} · ${diffs.length} change${diffs.length === 1 ? "" : "s"}`,
    reason: reason.trim() || "Updated global challenge parameters",
    actor: actor || "Admin",
    savedAt: new Date().toISOString(),
    config: { ...nextConfig },
    changeCount: diffs.length,
  };
  state = {
    activeConfig: { ...nextConfig },
    versions: [snapshot, ...state.versions].slice(0, 40),
  };
  recordAudit({
    action: "challenge.config.save",
    entity: "challenge-config",
    entityId: snapshot.versionId,
    summary: `Saved v${nextVerNum} (${diffs.length} field change${diffs.length === 1 ? "" : "s"}): ${snapshot.reason}`,
    severity: hasHighRisk ? "warning" : "info",
    module: "challenges",
  });
  emit();
  return snapshot;
}

export function rollbackChallengeGlobalConfig(
  versionId: string,
  reason: string,
  actor: string,
): ChallengeConfigVersion | null {
  const target = state.versions.find((v) => v.versionId === versionId);
  if (!target) return null;
  const diffs = diffChallengeGlobalConfigs(state.activeConfig, target.config);
  const nextVerNum = (state.versions[0]?.versionNumber ?? 0) + 1;
  const snapshot: ChallengeConfigVersion = {
    versionId: `cfg-v${nextVerNum}-${Date.now().toString(36)}`,
    versionNumber: nextVerNum,
    label: `v${nextVerNum} · Rollback to v${target.versionNumber}`,
    reason: reason.trim() || `Rolled back to v${target.versionNumber}`,
    actor: actor || "Admin",
    savedAt: new Date().toISOString(),
    config: { ...target.config },
    changeCount: diffs.length,
  };
  state = {
    activeConfig: { ...target.config },
    versions: [snapshot, ...state.versions].slice(0, 40),
  };
  recordAudit({
    action: "challenge.config.rollback",
    entity: "challenge-config",
    entityId: snapshot.versionId,
    summary: `Rolled back global config to v${target.versionNumber} as v${nextVerNum}: ${snapshot.reason}`,
    severity: "warning",
    module: "challenges",
  });
  emit();
  return snapshot;
}

export function useChallengeConfigState(): ChallengeConfigStoreState {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state),
    () => JSON.stringify(FALLBACK_STATE),
  );
  return JSON.parse(raw) as ChallengeConfigStoreState;
}
