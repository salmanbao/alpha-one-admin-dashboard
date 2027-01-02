/**
 * Pure SSR-safe domain logic for the News Embargo Calendar & Volatility
 * Leverage Controller (`?view=news-embargo-control`).
 *
 * Zero React imports, zero DOM access, and zero `Math.random()` so every
 * function is deterministic and unit-testable under `node:test`.
 */

import type { FirmExposureStore } from "@/lib/exposure-store";
import type { NewsEmbargoEvent } from "@/lib/platform/trader-desk-store";

export interface NewsDeskPolicyConfig {
  preNewsLeverageLeadMin: number;
  postNewsLeverageRestoreMin: number;
  exemptEvaluationPhases: boolean;
  exemptNewsAddonHolders: boolean;
  allowExistingPositionsOlderThanMin: number;
  blockPendingOrdersInWindow: boolean;
  autoNotifyTradersLeadMin: number;
}

export const DEFAULT_NEWS_DESK_POLICY: NewsDeskPolicyConfig = {
  preNewsLeverageLeadMin: 15,
  postNewsLeverageRestoreMin: 5,
  exemptEvaluationPhases: true,
  exemptNewsAddonHolders: true,
  allowExistingPositionsOlderThanMin: 5,
  blockPendingOrdersInWindow: true,
  autoNotifyTradersLeadMin: 30,
};

export const AVAILABLE_CHALLENGE_TIERS: string[] = [
  "2-Step Funded",
  "1-Step Funded",
  "Instant Funding",
  "All Funded Tiers",
  "Evaluation Phase 1/2",
];

export type NewsWindowState = "active_window" | "imminent" | "upcoming" | "elapsed";

export interface EnrichedNewsEmbargo extends NewsEmbargoEvent {
  windowStartUtc: string;
  windowEndUtc: string;
  leverageStartUtc: string | null;
  leverageEndUtc: string | null;
  affectedSymbols: string[];
  exposedPositionCount: number;
  exposedGrossNotionalUsd: number;
  windowState: NewsWindowState;
  hoursUntilRelease: number;
  overlappingEventIds: string[];
}

export interface TradeNewsCheckInput {
  symbol: string;
  fillUtc: string;
  tier: string;
  hasNewsAddon: boolean;
  isEvaluationPhase: boolean;
  positionAgeMinutes: number;
}

export interface TradeNewsCheckResult {
  verdict: "compliant" | "exempt" | "auto_deduct" | "hard_breach";
  matchedEventId: string | null;
  matchedEventTitle: string | null;
  deltaSeconds: number | null;
  reason: string;
}

const DEFAULT_REFERENCE_NOW_MS = Date.parse("2026-12-18T12:00:00Z");

const CURRENCY_BASKET_MAP: Record<string, string[]> = {
  USD: ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "US30", "NAS100"],
  EUR: ["EURUSD", "EURGBP", "EURJPY", "GER40"],
  GBP: ["GBPUSD", "EURGBP", "GBPJPY", "UK100"],
  JPY: ["USDJPY", "EURJPY", "GBPJPY"],
  XAU: ["XAUUSD", "XAGUSD"],
  CAD: ["USDCAD", "EURCAD", "GBPCAD"],
  AUD: ["AUDUSD", "AUDJPY", "EURAUD"],
  CHF: ["USDCHF", "EURCHF", "GBPCHF"],
};

export function getAffectedSymbolsForCurrency(currency: string): string[] {
  const key = currency.trim().toUpperCase();
  if (key in CURRENCY_BASKET_MAP) {
    return [...CURRENCY_BASKET_MAP[key]];
  }
  return [key];
}

function tierMatches(eventTiers: string[], targetTier: string): boolean {
  const target = targetTier.trim().toLowerCase();
  return eventTiers.some((t) => {
    const low = t.trim().toLowerCase();
    return low === target || low.includes("all funded") && !target.includes("evaluation");
  });
}

function intervalOverlaps(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return startA <= endB && startB <= endA;
}

export function evaluateNewsEmbargoSchedule(
  events: NewsEmbargoEvent[],
  policy: NewsDeskPolicyConfig,
  exposure: FirmExposureStore,
  referenceNowMs?: number,
): EnrichedNewsEmbargo[] {
  const nowMs = referenceNowMs ?? DEFAULT_REFERENCE_NOW_MS;

  const prepared = events.map((ev) => {
    const relMs = Date.parse(ev.scheduledUtc);
    const validRel = Number.isFinite(relMs);
    const winMs = ev.windowMinutes * 60_000;
    const winStartMs = validRel ? relMs - winMs : nowMs;
    const winEndMs = validRel ? relMs + winMs : nowMs;

    const levStartMs =
      validRel && ev.preNewsLeverageDrop
        ? relMs - policy.preNewsLeverageLeadMin * 60_000
        : null;
    const levEndMs =
      validRel && ev.preNewsLeverageDrop
        ? relMs + policy.postNewsLeverageRestoreMin * 60_000
        : null;

    const affectedSymbols = getAffectedSymbolsForCurrency(ev.currency);
    const symSet = new Set(affectedSymbols.map((s) => s.toUpperCase()));

    let exposedPositionCount = 0;
    let exposedGrossNotionalUsd = 0;
    for (const pos of exposure.positions) {
      if (symSet.has(pos.symbol.toUpperCase())) {
        exposedPositionCount += 1;
        exposedGrossNotionalUsd += pos.notional;
      }
    }

    let windowState: NewsWindowState = "upcoming";
    let hoursUntilRelease = 0;
    if (validRel) {
      hoursUntilRelease = Number(((relMs - nowMs) / 3_600_000).toFixed(1));
      if (nowMs >= winStartMs && nowMs <= winEndMs) {
        windowState = "active_window";
      } else if (nowMs > winEndMs) {
        windowState = "elapsed";
      } else if (hoursUntilRelease <= 6) {
        windowState = "imminent";
      } else {
        windowState = "upcoming";
      }
    }

    const spanStart = levStartMs ?? winStartMs;
    const spanEnd = levEndMs ?? winEndMs;

    return {
      ev,
      validRel,
      winStartMs,
      winEndMs,
      levStartMs,
      levEndMs,
      spanStart,
      spanEnd,
      affectedSymbols,
      exposedPositionCount,
      exposedGrossNotionalUsd: Math.round(exposedGrossNotionalUsd),
      windowState,
      hoursUntilRelease,
    };
  });

  const enriched: EnrichedNewsEmbargo[] = prepared.map((item) => {
    const overlappingEventIds: string[] = [];
    if (item.ev.active && item.validRel) {
      for (const other of prepared) {
        if (other.ev.id === item.ev.id) continue;
        if (!other.ev.active || !other.validRel) continue;
        if (
          intervalOverlaps(
            item.spanStart,
            item.spanEnd,
            other.spanStart,
            other.spanEnd,
          )
        ) {
          overlappingEventIds.push(other.ev.id);
        }
      }
    }

    return {
      ...item.ev,
      windowStartUtc: new Date(item.winStartMs).toISOString(),
      windowEndUtc: new Date(item.winEndMs).toISOString(),
      leverageStartUtc:
        item.levStartMs !== null ? new Date(item.levStartMs).toISOString() : null,
      leverageEndUtc:
        item.levEndMs !== null ? new Date(item.levEndMs).toISOString() : null,
      affectedSymbols: item.affectedSymbols,
      exposedPositionCount: item.exposedPositionCount,
      exposedGrossNotionalUsd: item.exposedGrossNotionalUsd,
      windowState: item.windowState,
      hoursUntilRelease: item.hoursUntilRelease,
      overlappingEventIds,
    };
  });

  return enriched.sort((a, b) => a.scheduledUtc.localeCompare(b.scheduledUtc));
}

export function simulateTradeAgainstEmbargoes(
  input: TradeNewsCheckInput,
  events: NewsEmbargoEvent[],
  policy: NewsDeskPolicyConfig,
  globalNewsLockActive: boolean,
): TradeNewsCheckResult {
  const fillMs = Date.parse(input.fillUtc);
  if (!Number.isFinite(fillMs)) {
    return {
      verdict: "compliant",
      matchedEventId: null,
      matchedEventTitle: null,
      deltaSeconds: null,
      reason: "Provide a valid ISO UTC timestamp to evaluate against the calendar.",
    };
  }

  const symbol = input.symbol.trim().toUpperCase();
  const candidates: Array<{
    ev: NewsEmbargoEvent;
    deltaSeconds: number;
  }> = [];

  for (const ev of events) {
    if (!ev.active) continue;
    const evMs = Date.parse(ev.scheduledUtc);
    if (!Number.isFinite(evMs)) continue;

    const affected = getAffectedSymbolsForCurrency(ev.currency);
    if (!affected.includes(symbol)) continue;

    if (!globalNewsLockActive && !tierMatches(ev.affectedTiers, input.tier)) {
      continue;
    }

    const deltaSeconds = Math.round(Math.abs(fillMs - evMs) / 1000);
    if (deltaSeconds <= ev.windowMinutes * 60) {
      candidates.push({ ev, deltaSeconds });
    }
  }

  if (candidates.length === 0) {
    return {
      verdict: "compliant",
      matchedEventId: null,
      matchedEventTitle: null,
      deltaSeconds: null,
      reason: `${symbol} fill falls outside all armed embargo windows for ${input.tier}.`,
    };
  }

  // Pick strictest enforcement first (hard_breach > auto_deduct), then closest timestamp
  candidates.sort((a, b) => {
    const sevA = a.ev.enforcement === "hard_breach" ? 1 : 0;
    const sevB = b.ev.enforcement === "hard_breach" ? 1 : 0;
    if (sevA !== sevB) return sevB - sevA;
    return a.deltaSeconds - b.deltaSeconds;
  });

  const best = candidates[0];
  const ev = best.ev;

  if (!globalNewsLockActive) {
    if (input.isEvaluationPhase && policy.exemptEvaluationPhases) {
      return {
        verdict: "exempt",
        matchedEventId: ev.id,
        matchedEventTitle: ev.title,
        deltaSeconds: best.deltaSeconds,
        reason: `Inside ${ev.title} (±${ev.windowMinutes}m), but Evaluation phases are exempt under Bridge Policy.`,
      };
    }
    if (input.hasNewsAddon && policy.exemptNewsAddonHolders) {
      return {
        verdict: "exempt",
        matchedEventId: ev.id,
        matchedEventTitle: ev.title,
        deltaSeconds: best.deltaSeconds,
        reason: `Inside ${ev.title} (±${ev.windowMinutes}m), but News Trading Add-On holders are exempt.`,
      };
    }
    if (
      policy.allowExistingPositionsOlderThanMin > 0 &&
      input.positionAgeMinutes >= policy.allowExistingPositionsOlderThanMin
    ) {
      return {
        verdict: "exempt",
        matchedEventId: ev.id,
        matchedEventTitle: ev.title,
        deltaSeconds: best.deltaSeconds,
        reason: `Inside ${ev.title} (±${ev.windowMinutes}m), but position was opened ${input.positionAgeMinutes}m prior (>= ${policy.allowExistingPositionsOlderThanMin}m exemption).`,
      };
    }
  }

  return {
    verdict: ev.enforcement,
    matchedEventId: ev.id,
    matchedEventTitle: ev.title,
    deltaSeconds: best.deltaSeconds,
    reason: globalNewsLockActive
      ? `Global News Embargo Lock overrides exemptions — ${ev.title} (${best.deltaSeconds}s delta) triggers ${ev.enforcement.replace("_", " ")}.`
      : `Fill occurred ${best.deltaSeconds}s from ${ev.title} (±${ev.windowMinutes}m window) on ${symbol} — triggers ${ev.enforcement.replace("_", " ")}.`,
  };
}

export function validateNewsEmbargoInput(input: {
  title: string;
  scheduledUtc: string;
  affectedTiers: string[];
}): string | null {
  if (input.title.trim().length < 3) {
    return "Event title must be at least 3 characters.";
  }
  const ms = Date.parse(input.scheduledUtc);
  if (!Number.isFinite(ms)) {
    return "Provide a valid ISO UTC timestamp (e.g. 2026-12-22T13:30:00Z).";
  }
  if (input.affectedTiers.length === 0) {
    return "Select at least one affected challenge tier.";
  }
  return null;
}

export function buildNewsEmbargoCsvRows(
  enriched: EnrichedNewsEmbargo[],
  policy: NewsDeskPolicyConfig,
): Record<string, string | number>[] {
  return enriched.map((ev) => ({
    id: ev.id,
    title: ev.title,
    currency: ev.currency,
    impact: ev.impact,
    scheduledUtc: ev.scheduledUtc,
    windowMinutes: ev.windowMinutes,
    windowStartUtc: ev.windowStartUtc,
    windowEndUtc: ev.windowEndUtc,
    windowState: ev.windowState,
    enforcement: ev.enforcement,
    preNewsLeverageDrop: ev.preNewsLeverageDrop ? "YES" : "NO",
    reducedLeverage: ev.reducedLeverage,
    leverageLeadMin: policy.preNewsLeverageLeadMin,
    leverageRestoreMin: policy.postNewsLeverageRestoreMin,
    affectedTiers: ev.affectedTiers.join(" | "),
    affectedSymbols: ev.affectedSymbols.join(" | "),
    exposedPositionCount: ev.exposedPositionCount,
    exposedGrossNotionalUsd: ev.exposedGrossNotionalUsd,
    overlapsCount: ev.overlappingEventIds.length,
    armed: ev.active ? "YES" : "NO",
  }));
}
