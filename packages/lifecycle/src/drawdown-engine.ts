/**
 * Pluggable Drawdown & Market-Clock Engine (@pfaas/lifecycle)
 *
 * Implements deterministic drawdown and session cutoff evaluators across all 4
 * prop-firm archetypes:
 *   1. Static Drawdown (Forex / Equities)
 *   2. End-of-Day (EOD) Trailing Drawdown (Futures)
 *   3. Intraday Unrealized Trailing Drawdown (Futures)
 *   4. 24/7 UTC Daily Drawdown (Crypto Spot & Perps)
 * Plus session-flatten checks (e.g. 16:59 ET CME / 14:30 ET half-day) and
 * 0DTE Options auto-close cutoffs (e.g. 30 min prior to 16:00 ET).
 */

export interface StaticDrawdownInput {
  initialBalance: number;
  maxLossUsd: number;
  currentEquity: number;
}

export interface DrawdownEvaluationResult {
  mode: "static" | "eod_trailing" | "intraday_trailing" | "utc_rolling_24h";
  breachFloorUsd: number;
  highWaterMarkUsd: number;
  headroomUsd: number;
  utilizationPct: number;
  lockedAtStartFloor: boolean;
  breached: boolean;
}

export function evaluateStaticDrawdown(input: StaticDrawdownInput): DrawdownEvaluationResult {
  const breachFloorUsd = input.initialBalance - input.maxLossUsd;
  const headroomUsd = Math.max(0, input.currentEquity - breachFloorUsd);
  const used = Math.max(0, input.initialBalance - input.currentEquity);
  const utilizationPct =
    input.maxLossUsd > 0 ? Math.min(100, (used / input.maxLossUsd) * 100) : 0;

  return {
    mode: "static",
    breachFloorUsd: Number(breachFloorUsd.toFixed(2)),
    highWaterMarkUsd: Number(input.initialBalance.toFixed(2)),
    headroomUsd: Number(headroomUsd.toFixed(2)),
    utilizationPct: Number(utilizationPct.toFixed(2)),
    lockedAtStartFloor: false,
    breached: input.currentEquity <= breachFloorUsd,
  };
}

export interface TrailingDrawdownInput {
  initialBalance: number;
  maxLossUsd: number;
  previousHighWaterMark: number;
  sessionCloseBalance?: number;
  currentEquity: number;
  lockAtStartingBalance?: boolean;
  lockBufferUsd?: number;
}

export function evaluateEodTrailingDrawdown(
  input: TrailingDrawdownInput,
): DrawdownEvaluationResult {
  const closeRef = input.sessionCloseBalance ?? input.previousHighWaterMark;
  const highWaterMarkUsd = Math.max(input.previousHighWaterMark, closeRef);
  const rawFloor = highWaterMarkUsd - input.maxLossUsd;
  const lockCap = input.initialBalance + (input.lockBufferUsd ?? 0);
  const lockReached = Boolean(input.lockAtStartingBalance) && rawFloor >= lockCap;
  const breachFloorUsd = lockReached ? lockCap : rawFloor;
  const headroomUsd = Math.max(0, input.currentEquity - breachFloorUsd);
  const remainingFraction =
    input.maxLossUsd > 0 ? Math.max(0, Math.min(1, headroomUsd / input.maxLossUsd)) : 0;

  return {
    mode: "eod_trailing",
    breachFloorUsd: Number(breachFloorUsd.toFixed(2)),
    highWaterMarkUsd: Number(highWaterMarkUsd.toFixed(2)),
    headroomUsd: Number(headroomUsd.toFixed(2)),
    utilizationPct: Number(((1 - remainingFraction) * 100).toFixed(2)),
    lockedAtStartFloor: lockReached,
    breached: input.currentEquity <= breachFloorUsd,
  };
}

export function evaluateIntradayTrailingDrawdown(
  input: TrailingDrawdownInput,
): DrawdownEvaluationResult {
  const highWaterMarkUsd = Math.max(input.previousHighWaterMark, input.currentEquity);
  const rawFloor = highWaterMarkUsd - input.maxLossUsd;
  const lockCap = input.initialBalance + (input.lockBufferUsd ?? 0);
  const lockReached = Boolean(input.lockAtStartingBalance) && rawFloor >= lockCap;
  const breachFloorUsd = lockReached ? lockCap : rawFloor;
  const headroomUsd = Math.max(0, input.currentEquity - breachFloorUsd);
  const remainingFraction =
    input.maxLossUsd > 0 ? Math.max(0, Math.min(1, headroomUsd / input.maxLossUsd)) : 0;

  return {
    mode: "intraday_trailing",
    breachFloorUsd: Number(breachFloorUsd.toFixed(2)),
    highWaterMarkUsd: Number(highWaterMarkUsd.toFixed(2)),
    headroomUsd: Number(headroomUsd.toFixed(2)),
    utilizationPct: Number(((1 - remainingFraction) * 100).toFixed(2)),
    lockedAtStartFloor: lockReached,
    breached: input.currentEquity <= breachFloorUsd,
  };
}

export interface Utc24hCryptoDrawdownInput {
  balanceAt00Utc: number;
  equityAt00Utc: number;
  dailyLossLimitUsd: number;
  currentEquity: number;
  currentMarkEquity?: number;
  basis?: "mark_price" | "last_price";
}

export function evaluateUtc24hCryptoDrawdown(
  input: Utc24hCryptoDrawdownInput,
): DrawdownEvaluationResult {
  const base00Utc = Math.max(input.balanceAt00Utc, input.equityAt00Utc);
  const effectiveEquity =
    input.basis === "mark_price" && typeof input.currentMarkEquity === "number"
      ? input.currentMarkEquity
      : input.currentEquity;
  const breachFloorUsd = base00Utc - input.dailyLossLimitUsd;
  const headroomUsd = Math.max(0, effectiveEquity - breachFloorUsd);
  const used = Math.max(0, base00Utc - effectiveEquity);
  const utilizationPct =
    input.dailyLossLimitUsd > 0
      ? Math.min(100, (used / input.dailyLossLimitUsd) * 100)
      : 0;

  return {
    mode: "utc_rolling_24h",
    breachFloorUsd: Number(breachFloorUsd.toFixed(2)),
    highWaterMarkUsd: Number(base00Utc.toFixed(2)),
    headroomUsd: Number(headroomUsd.toFixed(2)),
    utilizationPct: Number(utilizationPct.toFixed(2)),
    lockedAtStartFloor: false,
    breached: effectiveEquity <= breachFloorUsd,
  };
}

function parseHhMmToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export interface SessionFlattenStatus {
  minutesToCutoff: number;
  shouldAutoFlatten: boolean;
  warningActive: boolean;
  statusLabel: string;
}

export function evaluateSessionFlatten(input: {
  currentEtTime: string; // "HH:MM"
  cutoffEtTime: string; // e.g., "16:59" or "14:30"
  openContracts: number;
  autoFlattenEnabled: boolean;
}): SessionFlattenStatus {
  const curMin = parseHhMmToMinutes(input.currentEtTime);
  const cutMin = parseHhMmToMinutes(input.cutoffEtTime);
  const minutesToCutoff = cutMin - curMin;
  const shouldAutoFlatten =
    input.autoFlattenEnabled && input.openContracts > 0 && minutesToCutoff <= 0;
  const warningActive = input.openContracts > 0 && minutesToCutoff > 0 && minutesToCutoff <= 15;

  let statusLabel = "Session Normal";
  if (shouldAutoFlatten) {
    statusLabel = "Auto-Flatten Triggered";
  } else if (warningActive) {
    statusLabel = `Flatten Warning (${minutesToCutoff}m remaining)`;
  } else if (input.openContracts === 0) {
    statusLabel = "Flat (0 open contracts)";
  }

  return {
    minutesToCutoff,
    shouldAutoFlatten,
    warningActive,
    statusLabel,
  };
}

export interface Options0DteCutoffResult {
  cutoffEtTime: string;
  minutesRemaining: number;
  cutoffTriggered: boolean;
  actionRequired: string;
}

export function evaluate0DteOptionsCutoff(input: {
  currentEtTime: string; // "HH:MM"
  cutoffMinutesBeforeClose: number; // default 30 -> 15:30 ET
  open0DteContracts: number;
}): Options0DteCutoffResult {
  const closeMin = 16 * 60; // 16:00 ET US Options Close
  const cutMin = closeMin - Math.max(0, input.cutoffMinutesBeforeClose);
  const cutH = Math.floor(cutMin / 60)
    .toString()
    .padStart(2, "0");
  const cutM = (cutMin % 60).toString().padStart(2, "0");
  const cutoffEtTime = `${cutH}:${cutM}`;

  const curMin = parseHhMmToMinutes(input.currentEtTime);
  const minutesRemaining = cutMin - curMin;
  const cutoffTriggered = input.open0DteContracts > 0 && minutesRemaining <= 0;

  return {
    cutoffEtTime,
    minutesRemaining,
    cutoffTriggered,
    actionRequired: cutoffTriggered
      ? `Liquidating ${input.open0DteContracts} 0DTE contracts before settlement`
      : minutesRemaining <= 15 && input.open0DteContracts > 0
        ? `Close ${input.open0DteContracts} 0DTE contracts within ${minutesRemaining}m`
        : "No immediate 0DTE liquidation required",
  };
}

export function getUtcDailyResetCountdown(nowMs = Date.now()): {
  formatted: string;
  secondsRemaining: number;
  nextResetIso: string;
} {
  const d = new Date(nowMs);
  const nextMidnight = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + 1,
    0,
    0,
    0,
  );
  const diffSec = Math.max(0, Math.floor((nextMidnight - nowMs) / 1000));
  const hrs = Math.floor(diffSec / 3600)
    .toString()
    .padStart(2, "0");
  const mins = Math.floor((diffSec % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const secs = (diffSec % 60).toString().padStart(2, "0");

  return {
    formatted: `${hrs}:${mins}:${secs}`,
    secondsRemaining: diffSec,
    nextResetIso: new Date(nextMidnight).toISOString(),
  };
}
