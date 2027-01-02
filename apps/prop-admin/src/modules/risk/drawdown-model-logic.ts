/**
 * Pure SSR-safe domain logic for the Drawdown Model desk
 * (`?view=drawdown-model`).
 *
 * Adds strict limit validation, program-overlap conflict detection,
 * trailing floor lock-at-breakeven modeling, daily loss basis options,
 * auto-flatten soft-buffer configuration, timezone reset countdowns,
 * live tenant account watermark/floor monitoring, filters, and CSV export.
 */

import type { DrawdownConfig, DrawdownType } from "@/lib/drawdown-model-store";
import type { TradingAccount } from "@/lib/platform/mock-data";

export type DailyLossBasis =
  | "higher_of_balance_or_equity"
  | "previous_day_balance"
  | "starting_balance";

export type DrawdownPhaseScope =
  | "All Phases"
  | "Phase 1"
  | "Phase 2"
  | "Funded";

export interface DrawdownModelExtension {
  lockAtStartingBalance: boolean;
  dailyLossBasis: DailyLossBasis;
  autoFlattenBufferPct: number;
  phaseScope: DrawdownPhaseScope;
}

export const DEFAULT_DRAWDOWN_EXTENSION: DrawdownModelExtension = {
  lockAtStartingBalance: true,
  dailyLossBasis: "higher_of_balance_or_equity",
  autoFlattenBufferPct: 90,
  phaseScope: "All Phases",
};

export interface DrawdownConfigConflict {
  id: string;
  kind:
    | "multiple_global_defaults"
    | "program_overlap"
    | "invalid_limits"
    | "no_active_config";
  severity: "critical" | "warning";
  configIds: string[];
  message: string;
}

export type WatermarkRiskBand = "safe" | "watch" | "critical" | "breached";

export interface AccountWatermarkRow {
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  phase: string;
  accountStatus: string;
  configId: string;
  configName: string;
  drawdownType: DrawdownType;
  startingBalanceUsd: number;
  highWaterMarkUsd: number;
  currentEquityUsd: number;
  floorUsd: number;
  floorLockedAtBreakeven: boolean;
  drawdownUsedPct: number;
  headroomUsd: number;
  riskBand: WatermarkRiskBand;
}

export interface DrawdownModelReport {
  conflicts: DrawdownConfigConflict[];
  watermarkRows: AccountWatermarkRow[];
  accountsCriticalCount: number;
  accountsWatchCount: number;
  lockedBreakevenCount: number;
  avgUsedDrawdownPct: number;
  tightestHeadroomAccount: AccountWatermarkRow | null;
}

export interface DrawdownConfigValidationInput {
  name: string;
  maxDrawdownPct: number;
  dailyDrawdownPct: number;
  resetTime: string;
  drawdownType: DrawdownType;
  recalculationIntervalHours: number;
  autoFlattenBufferPct: number;
}

export function dailyLossBasisLabel(basis: DailyLossBasis): string {
  switch (basis) {
    case "higher_of_balance_or_equity":
      return "Higher of Bal / Eq";
    case "previous_day_balance":
      return "Prev Day Balance";
    case "starting_balance":
    default:
      return "Starting Balance";
  }
}

export function validateDrawdownConfigInput(
  input: DrawdownConfigValidationInput,
): string | null {
  if (!input.name.trim()) {
    return "Provide a descriptive name for this drawdown configuration.";
  }
  if (
    !Number.isFinite(input.dailyDrawdownPct) ||
    input.dailyDrawdownPct < 1 ||
    input.dailyDrawdownPct > 50
  ) {
    return "Daily loss limit must be between 1% and 50%.";
  }
  if (
    !Number.isFinite(input.maxDrawdownPct) ||
    input.maxDrawdownPct < 2 ||
    input.maxDrawdownPct > 50
  ) {
    return "Max drawdown must be between 2% and 50%.";
  }
  if (input.maxDrawdownPct <= input.dailyDrawdownPct) {
    return "Max overall drawdown must be strictly greater than Daily Loss Limit.";
  }
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(input.resetTime.trim())) {
    return "Reset time must be valid 24-hour HH:MM format (e.g. 00:00 or 22:00).";
  }
  if (input.drawdownType === "trailing") {
    if (
      !Number.isInteger(input.recalculationIntervalHours) ||
      input.recalculationIntervalHours < 1 ||
      input.recalculationIntervalHours > 24
    ) {
      return "Trailing recalculation interval must be an integer between 1 and 24 hours.";
    }
  }
  if (
    input.autoFlattenBufferPct !== 0 &&
    (!Number.isFinite(input.autoFlattenBufferPct) ||
      input.autoFlattenBufferPct < 50 ||
      input.autoFlattenBufferPct > 98)
  ) {
    return "Auto-flatten buffer must be 0 (disabled) or between 50% and 98%.";
  }
  return null;
}

export function detectDrawdownConflicts(
  configs: DrawdownConfig[],
): DrawdownConfigConflict[] {
  const issues: DrawdownConfigConflict[] = [];
  const enabled = configs.filter((c) => c.enabled);

  if (enabled.length === 0) {
    issues.push({
      id: "no-active-config",
      kind: "no_active_config",
      severity: "warning",
      configIds: [],
      message:
        "No drawdown configuration is currently enabled. Programs will lack an active floor policy.",
    });
    return issues;
  }

  // Invalid mathematical limits on enabled configs.
  for (const cfg of enabled) {
    if (cfg.dailyDrawdownPct >= cfg.maxDrawdownPct) {
      issues.push({
        id: `invalid-${cfg.id}`,
        kind: "invalid_limits",
        severity: "critical",
        configIds: [cfg.id],
        message: `"${cfg.name}" has Daily Loss (${cfg.dailyDrawdownPct}%) >= Max Drawdown (${cfg.maxDrawdownPct}%).`,
      });
    }
  }

  // Multiple global defaults (empty appliesToPrograms).
  const globals = enabled.filter((c) => c.appliesToPrograms.length === 0);
  if (globals.length > 1) {
    issues.push({
      id: "multiple-global-defaults",
      kind: "multiple_global_defaults",
      severity: "warning",
      configIds: globals.map((c) => c.id),
      message: `${globals.length} enabled configs apply globally ("All Programs"): ${globals.map((g) => g.name).join(", ")}. Only the first match will act as fallback.`,
    });
  }

  // Program-level overlaps across enabled configs.
  const byProgram = new Map<string, DrawdownConfig[]>();
  for (const cfg of enabled) {
    for (const prog of cfg.appliesToPrograms) {
      const list = byProgram.get(prog) ?? [];
      list.push(cfg);
      byProgram.set(prog, list);
    }
  }
  for (const [prog, list] of byProgram.entries()) {
    if (list.length > 1) {
      issues.push({
        id: `overlap-${prog}`,
        kind: "program_overlap",
        severity: "critical",
        configIds: list.map((c) => c.id),
        message: `Program "${prog}" is targeted by ${list.length} active drawdown models (${list.map((c) => c.name).join(", ")}).`,
      });
    }
  }

  return issues;
}

/**
 * Computes human-readable countdown to the next daily reset in `resetTimezone`.
 */
export function computeNextResetCountdown(
  resetTime: string,
  resetTimezone: string,
  referenceNowMs = Date.now(),
): string {
  const match = resetTime.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  const targetH = match ? Number(match[1]) : 0;
  const targetM = match ? Number(match[2]) : 0;

  let currentH = new Date(referenceNowMs).getUTCHours();
  let currentM = new Date(referenceNowMs).getUTCMinutes();
  try {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: resetTimezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const parts = fmt.formatToParts(new Date(referenceNowMs));
    const hPart = parts.find((p) => p.type === "hour")?.value;
    const mPart = parts.find((p) => p.type === "minute")?.value;
    if (hPart && mPart) {
      currentH = Number(hPart);
      currentM = Number(mPart);
    }
  } catch {
    // Graceful UTC fallback if timezone string is invalid.
  }

  const nowMin = currentH * 60 + currentM;
  const targetMin = targetH * 60 + targetM;
  let diffMin = targetMin - nowMin;
  if (diffMin <= 0) diffMin += 24 * 60;

  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return `in ${h}h ${m}m`;
}

function nearestStartingTier(balance: number): number {
  const tiers = [10_000, 25_000, 50_000, 100_000, 200_000];
  let best = tiers[0];
  let minDiff = Math.abs(balance - best);
  for (const t of tiers) {
    const diff = Math.abs(balance - t);
    if (diff < minDiff) {
      best = t;
      minDiff = diff;
    }
  }
  return best;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function buildDrawdownModelReport(input: {
  configs: DrawdownConfig[];
  extensionsById: Record<string, DrawdownModelExtension>;
  accounts: TradingAccount[];
}): DrawdownModelReport {
  const { configs, extensionsById, accounts } = input;
  const conflicts = detectDrawdownConflicts(configs);
  const primaryConfig = configs.find((c) => c.enabled) ?? configs[0] ?? null;

  if (!primaryConfig || accounts.length === 0) {
    return {
      conflicts,
      watermarkRows: [],
      accountsCriticalCount: 0,
      accountsWatchCount: 0,
      lockedBreakevenCount: 0,
      avgUsedDrawdownPct: 0,
      tightestHeadroomAccount: null,
    };
  }

  const eligibleAccounts = accounts.filter(
    (a) =>
      a.status === "active" ||
      a.status === "in-progress" ||
      a.status === "breached",
  );

  const watermarkRows: AccountWatermarkRow[] = eligibleAccounts.map((acc) => {
    // Match config by phase/program label when available, else fallback to primary.
    const programHint =
      acc.type === "funded" ? "Instant Funded" : "2-Step Standard";
    const matchedConfig =
      configs.find(
        (c) => c.enabled && c.appliesToPrograms.includes(programHint),
      ) ?? primaryConfig;

    const ext =
      extensionsById[matchedConfig.id] ?? DEFAULT_DRAWDOWN_EXTENSION;

    const startingBalanceUsd = nearestStartingTier(acc.balance);
    const currentEquityUsd = acc.equity;
    const highWaterMarkUsd = Math.max(
      startingBalanceUsd,
      acc.balance,
      acc.equity,
    );
    const maxLossBudgetUsd =
      startingBalanceUsd * (matchedConfig.maxDrawdownPct / 100);

    let floorUsd: number;
    let floorLockedAtBreakeven = false;

    if (matchedConfig.drawdownType === "trailing") {
      const rawTrailingFloor =
        highWaterMarkUsd * (1 - matchedConfig.maxDrawdownPct / 100);
      if (ext.lockAtStartingBalance && rawTrailingFloor >= startingBalanceUsd) {
        floorUsd = startingBalanceUsd;
        floorLockedAtBreakeven = true;
      } else {
        floorUsd = rawTrailingFloor;
      }
    } else {
      floorUsd = startingBalanceUsd - maxLossBudgetUsd;
    }

    const headroomUsd = Math.max(0, currentEquityUsd - floorUsd);
    const effectiveBudget = Math.max(1, highWaterMarkUsd - floorUsd);
    const rawUsedPct = ((highWaterMarkUsd - currentEquityUsd) / effectiveBudget) * 100;
    const drawdownUsedPct = round1(
      acc.status === "breached" ? Math.max(100, rawUsedPct) : Math.max(0, Math.min(100, rawUsedPct)),
    );

    let riskBand: WatermarkRiskBand = "safe";
    if (acc.status === "breached" || currentEquityUsd <= floorUsd) {
      riskBand = "breached";
    } else if (drawdownUsedPct >= 75) {
      riskBand = "critical";
    } else if (drawdownUsedPct >= 50) {
      riskBand = "watch";
    }

    return {
      accountId: acc.id,
      login: acc.login,
      traderId: acc.traderId,
      traderName: acc.traderName,
      phase: acc.phase,
      accountStatus: acc.status,
      configId: matchedConfig.id,
      configName: matchedConfig.name,
      drawdownType: matchedConfig.drawdownType,
      startingBalanceUsd: round2(startingBalanceUsd),
      highWaterMarkUsd: round2(highWaterMarkUsd),
      currentEquityUsd: round2(currentEquityUsd),
      floorUsd: round2(floorUsd),
      floorLockedAtBreakeven,
      drawdownUsedPct,
      headroomUsd: round2(headroomUsd),
      riskBand,
    };
  });

  // Sort by tightest risk first (breached/critical -> highest used %).
  watermarkRows.sort((a, b) => b.drawdownUsedPct - a.drawdownUsedPct);

  const accountsCriticalCount = watermarkRows.filter(
    (r) => r.riskBand === "critical" || r.riskBand === "breached",
  ).length;
  const accountsWatchCount = watermarkRows.filter(
    (r) => r.riskBand === "watch",
  ).length;
  const lockedBreakevenCount = watermarkRows.filter(
    (r) => r.floorLockedAtBreakeven,
  ).length;
  const avgUsedDrawdownPct =
    watermarkRows.length > 0
      ? round1(
          watermarkRows.reduce((s, r) => s + r.drawdownUsedPct, 0) /
            watermarkRows.length,
        )
      : 0;

  return {
    conflicts,
    watermarkRows,
    accountsCriticalCount,
    accountsWatchCount,
    lockedBreakevenCount,
    avgUsedDrawdownPct,
    tightestHeadroomAccount: watermarkRows[0] ?? null,
  };
}

export function filterDrawdownConfigs(
  configs: DrawdownConfig[],
  filters: {
    search: string;
    type: "all" | DrawdownType;
    status: "all" | "enabled" | "disabled";
  },
): DrawdownConfig[] {
  const q = filters.search.trim().toLowerCase();
  return configs.filter((c) => {
    if (filters.type !== "all" && c.drawdownType !== filters.type) return false;
    if (filters.status === "enabled" && !c.enabled) return false;
    if (filters.status === "disabled" && c.enabled) return false;
    if (q) {
      const hay = `${c.name} ${c.description} ${c.resetTimezone} ${c.appliesToPrograms.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function buildDrawdownConfigsCsvRows(
  configs: DrawdownConfig[],
  extensionsById: Record<string, DrawdownModelExtension>,
): Record<string, string | number>[] {
  return configs.map((c) => {
    const ext = extensionsById[c.id] ?? DEFAULT_DRAWDOWN_EXTENSION;
    return {
      ID: c.id,
      Name: c.name,
      Enabled: c.enabled ? "YES" : "NO",
      DrawdownType: c.drawdownType,
      WatermarkSource: c.watermarkSource,
      MaxDrawdownPct: c.maxDrawdownPct,
      DailyDrawdownPct: c.dailyDrawdownPct,
      LockAtBreakeven: ext.lockAtStartingBalance ? "YES" : "NO",
      DailyLossBasis: ext.dailyLossBasis,
      AutoFlattenBufferPct: ext.autoFlattenBufferPct,
      PhaseScope: ext.phaseScope,
      Programs: c.appliesToPrograms.length
        ? c.appliesToPrograms.join("; ")
        : "All Programs",
      ResetTime: c.resetTime,
      ResetTimezone: c.resetTimezone,
      ResetMethod: c.resetMethod,
      RecalcIntervalHours: c.recalculationIntervalHours ?? "",
      Description: c.description,
    };
  });
}
