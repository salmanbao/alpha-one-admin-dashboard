/**
 * Pure SSR-safe domain logic for the Live Near-Breach Watchlist & Intervention
 * Radar (`?view=near-breach-radar`).
 *
 * Zero React imports, zero DOM access, and zero `Math.random()` so every
 * calculation is deterministic and directly unit-testable under `node:test`.
 */

import type { NearBreachCandidate } from "@/lib/platform/trader-desk-logic";

export interface NearBreachPolicyConfig {
  criticalThresholdPct: number;
  warningThresholdPct: number;
  autoPingThresholdPct: number;
  autoFlattenThresholdPct: number;
  autoABookThresholdPct: number;
  autoABookMinCapitalUsd: number;
}

export const DEFAULT_NEAR_BREACH_POLICY: NearBreachPolicyConfig = {
  criticalThresholdPct: 0.6,
  warningThresholdPct: 1.2,
  autoPingThresholdPct: 1.0,
  autoFlattenThresholdPct: 0.45,
  autoABookThresholdPct: 0.65,
  autoABookMinCapitalUsd: 100_000,
};

export interface EnrichedNearBreachAccount extends NearBreachCandidate {
  dailyHeadroomPct: number;
  maxDdHeadroomPct: number;
  tightestHeadroomPct: number;
  dailyHeadroomUsd: number;
  maxDdHeadroomUsd: number;
  tightestHeadroomUsd: number;
  estimatedEquityUsd: number;
  dailyFloorUsd: number;
  maxDdFloorUsd: number;
  bindingFloor: "daily" | "max_dd";
  urgency: "critical" | "warning" | "watch";
  dailyUsedRatioPct: number;
  maxDdUsedRatioPct: number;
  qualifiesAutoPing: boolean;
  qualifiesAutoFlatten: boolean;
  qualifiesAutoABook: boolean;
}

export interface ShockSimulationResult {
  shockPct: number;
  projectedBreachesCount: number;
  projectedBreachAccountIds: string[];
  bBookCapitalAtRiskUsd: number;
  aBookCapitalAtRiskUsd: number;
  projectedAdditionalFloatingLossUsd: number;
}

export interface AutoGuardrailSweepPlan {
  pingAccountIds: string[];
  flattenAccountIds: string[];
  aBookAccountIds: string[];
  totalActions: number;
}

export function evaluateNearBreachWatchlist(
  candidates: NearBreachCandidate[],
  policy: NearBreachPolicyConfig,
): EnrichedNearBreachAccount[] {
  return candidates
    .map((c) => {
      const dailyHeadroomPct = Number(
        Math.max(0, c.dailyLossLimitPct - c.dailyLossUsedPct).toFixed(2),
      );
      const maxDdHeadroomPct = Number(
        Math.max(0, c.maxDdLimitPct - c.maxDdUsedPct).toFixed(2),
      );
      const tightestHeadroomPct = Math.min(dailyHeadroomPct, maxDdHeadroomPct);

      const dailyHeadroomUsd = Math.round((c.accountSizeUsd * dailyHeadroomPct) / 100);
      const maxDdHeadroomUsd = Math.round((c.accountSizeUsd * maxDdHeadroomPct) / 100);
      const tightestHeadroomUsd = Math.min(dailyHeadroomUsd, maxDdHeadroomUsd);

      const estimatedEquityUsd = Math.round(c.accountSizeUsd + c.floatingPnlUsd);
      const dailyFloorUsd = Math.round(
        c.accountSizeUsd * (1 - c.dailyLossLimitPct / 100),
      );
      const maxDdFloorUsd = Math.round(
        c.accountSizeUsd * (1 - c.maxDdLimitPct / 100),
      );

      const bindingFloor: "daily" | "max_dd" =
        dailyHeadroomPct <= maxDdHeadroomPct ? "daily" : "max_dd";

      const urgency: EnrichedNearBreachAccount["urgency"] =
        tightestHeadroomPct <= policy.criticalThresholdPct
          ? "critical"
          : tightestHeadroomPct <= policy.warningThresholdPct
            ? "warning"
            : "watch";

      const dailyUsedRatioPct =
        c.dailyLossLimitPct > 0
          ? Number(
              Math.min(100, Math.max(0, (c.dailyLossUsedPct / c.dailyLossLimitPct) * 100)).toFixed(1),
            )
          : 0;
      const maxDdUsedRatioPct =
        c.maxDdLimitPct > 0
          ? Number(
              Math.min(100, Math.max(0, (c.maxDdUsedPct / c.maxDdLimitPct) * 100)).toFixed(1),
            )
          : 0;

      const qualifiesAutoPing = tightestHeadroomPct <= policy.autoPingThresholdPct;
      const qualifiesAutoFlatten =
        !c.flattenOnly && tightestHeadroomPct <= policy.autoFlattenThresholdPct;
      const qualifiesAutoABook =
        c.routingMode === "B-Book" &&
        c.accountSizeUsd >= policy.autoABookMinCapitalUsd &&
        tightestHeadroomPct <= policy.autoABookThresholdPct;

      return {
        ...c,
        dailyHeadroomPct,
        maxDdHeadroomPct,
        tightestHeadroomPct,
        dailyHeadroomUsd,
        maxDdHeadroomUsd,
        tightestHeadroomUsd,
        estimatedEquityUsd,
        dailyFloorUsd,
        maxDdFloorUsd,
        bindingFloor,
        urgency,
        dailyUsedRatioPct,
        maxDdUsedRatioPct,
        qualifiesAutoPing,
        qualifiesAutoFlatten,
        qualifiesAutoABook,
      };
    })
    .sort((a, b) => {
      if (a.tightestHeadroomPct !== b.tightestHeadroomPct) {
        return a.tightestHeadroomPct - b.tightestHeadroomPct;
      }
      return b.accountSizeUsd - a.accountSizeUsd;
    });
}

export function simulateMarketShock(
  accounts: EnrichedNearBreachAccount[],
  shockPct: number,
): ShockSimulationResult {
  const normalizedShock = Math.max(0, shockPct);
  const projectedBreachAccountIds: string[] = [];
  let bBookCapitalAtRiskUsd = 0;
  let aBookCapitalAtRiskUsd = 0;
  let projectedAdditionalFloatingLossUsd = 0;

  for (const acc of accounts) {
    if (normalizedShock > 0) {
      projectedAdditionalFloatingLossUsd += Math.round(
        (acc.accountSizeUsd * normalizedShock) / 100,
      );
      if (acc.tightestHeadroomPct <= normalizedShock) {
        projectedBreachAccountIds.push(acc.accountId);
        if (acc.routingMode === "A-Book") {
          aBookCapitalAtRiskUsd += acc.accountSizeUsd;
        } else {
          bBookCapitalAtRiskUsd += acc.accountSizeUsd;
        }
      }
    }
  }

  return {
    shockPct: normalizedShock,
    projectedBreachesCount: projectedBreachAccountIds.length,
    projectedBreachAccountIds,
    bBookCapitalAtRiskUsd,
    aBookCapitalAtRiskUsd,
    projectedAdditionalFloatingLossUsd,
  };
}

export function computeAutoGuardrailSweep(
  accounts: EnrichedNearBreachAccount[],
  pingedMap: Record<string, string>,
): AutoGuardrailSweepPlan {
  const pingAccountIds: string[] = [];
  const flattenAccountIds: string[] = [];
  const aBookAccountIds: string[] = [];

  for (const acc of accounts) {
    if (acc.qualifiesAutoPing && !pingedMap[acc.accountId]) {
      pingAccountIds.push(acc.accountId);
    }
    if (acc.qualifiesAutoFlatten) {
      flattenAccountIds.push(acc.accountId);
    }
    if (acc.qualifiesAutoABook) {
      aBookAccountIds.push(acc.accountId);
    }
  }

  return {
    pingAccountIds,
    flattenAccountIds,
    aBookAccountIds,
    totalActions:
      pingAccountIds.length + flattenAccountIds.length + aBookAccountIds.length,
  };
}

export function validateForceFlattenRationale(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length === 0) {
    return "An audit rationale is required before force-flattening an account.";
  }
  if (trimmed.length < 8) {
    return "Audit rationale must be at least 8 characters.";
  }
  return null;
}

export function buildNearBreachCsvRows(
  accounts: EnrichedNearBreachAccount[],
  pingedMap: Record<string, string>,
  forcedFlattenedIds: string[],
): Record<string, string | number>[] {
  const forcedSet = new Set(forcedFlattenedIds);
  return accounts.map((acc) => ({
    accountId: acc.accountId,
    traderName: acc.traderName,
    urgency: acc.urgency,
    bindingFloor: acc.bindingFloor,
    accountSizeUsd: acc.accountSizeUsd,
    estimatedEquityUsd: acc.estimatedEquityUsd,
    floatingPnlUsd: acc.floatingPnlUsd,
    dailyLossUsedPct: acc.dailyLossUsedPct,
    dailyLossLimitPct: acc.dailyLossLimitPct,
    dailyHeadroomPct: acc.dailyHeadroomPct,
    dailyHeadroomUsd: acc.dailyHeadroomUsd,
    dailyFloorUsd: acc.dailyFloorUsd,
    maxDdUsedPct: acc.maxDdUsedPct,
    maxDdLimitPct: acc.maxDdLimitPct,
    maxDdHeadroomPct: acc.maxDdHeadroomPct,
    maxDdHeadroomUsd: acc.maxDdHeadroomUsd,
    maxDdFloorUsd: acc.maxDdFloorUsd,
    tightestHeadroomPct: acc.tightestHeadroomPct,
    tightestHeadroomUsd: acc.tightestHeadroomUsd,
    routingMode: acc.routingMode,
    flattenOnly: acc.flattenOnly ? "YES" : "NO",
    forceFlattened: forcedSet.has(acc.accountId) ? "YES" : "NO",
    lastPing: pingedMap[acc.accountId] ?? "",
  }));
}
