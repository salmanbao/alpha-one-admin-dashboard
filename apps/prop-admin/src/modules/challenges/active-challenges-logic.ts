/**
 * Pure Active Challenges Live Telemetry & Risk Monitoring Engine
 *
 * Zero React, DOM, or store imports so unit tests run cleanly under `bun test`
 * and `node:test`. Type-only imports erase at runtime.
 */

import type {
  Breach,
  Challenge,
  Position,
  TradingAccount,
} from "@/lib/platform/mock-data";
import type { ChallengeNote } from "@/modules/challenges/challenge-override-helpers";

export type ActiveRiskBand = "danger" | "warning" | "near_pass" | "healthy";

export interface ActiveChallengeTelemetry extends Challenge {
  accountId: string | null;
  login: string;
  platform: string;
  leverage: string;
  liveBalanceUsd: number;
  liveEquityUsd: number;
  openPositionsCount: number;
  openLots: number;
  floatingPnlUsd: number;
  openPositions: Position[];
  maxDdUsedUsd: number;
  maxDdUsedPct: number;
  dailyDdUsedUsd: number;
  dailyDdUsedPct: number;
  profitRemainingUsd: number;
  openBreachCount: number;
  openBreachRules: string[];
  nearPass: boolean;
  expiringSoon: boolean;
  ddDanger: boolean;
  riskBand: ActiveRiskBand;
  operatorNotes: ChallengeNote[];
}

export interface ActiveChallengesMetrics {
  totalActive: number;
  phase1Count: number;
  phase2Count: number;
  totalActiveAumUsd: number;
  ddDangerCount: number;
  nearPassCount: number;
  expiringSoonCount: number;
  totalOpenPositions: number;
  totalOpenLots: number;
  netFloatingPnlUsd: number;
  avgProgressPct: number;
}

export type ActiveRiskFilter =
  | "all"
  | "dd_danger"
  | "expiring"
  | "near_pass"
  | "with_positions"
  | "has_notes";

export type ActivePhaseFilter = "all" | "phase-1" | "phase-2";

export type ActiveSortKey =
  | "dd_risk_desc"
  | "progress_desc"
  | "days_asc"
  | "floating_asc"
  | "capital_desc";

export function buildActiveChallengesTelemetry(input: {
  challenges: readonly (Challenge & { operatorNotes?: ChallengeNote[] })[];
  accounts: readonly TradingAccount[];
  positions: readonly Position[];
  breaches: readonly Breach[];
}): ActiveChallengeTelemetry[] {
  const accountsByTrader = new Map<string, TradingAccount[]>();
  for (const a of input.accounts) {
    const list = accountsByTrader.get(a.traderId) ?? [];
    list.push(a);
    accountsByTrader.set(a.traderId, list);
  }

  const positionsByTrader = new Map<string, Position[]>();
  for (const p of input.positions) {
    const list = positionsByTrader.get(p.traderId) ?? [];
    list.push(p);
    positionsByTrader.set(p.traderId, list);
  }

  const openBreachesByTrader = new Map<string, string[]>();
  for (const b of input.breaches) {
    if (b.status !== "open") continue;
    const list = openBreachesByTrader.get(b.traderId) ?? [];
    list.push(b.rule);
    openBreachesByTrader.set(b.traderId, list);
  }

  return input.challenges
    .filter((c) => c.status === "in-progress")
    .map((c) => {
      const candidates = accountsByTrader.get(c.traderId) ?? [];
      const account =
        candidates.find(
          (a) =>
            a.phase === c.phase &&
            (a.status === "active" || a.status === "in-progress"),
        ) ??
        candidates.find(
          (a) => a.status === "active" || a.status === "in-progress",
        ) ??
        candidates[0];

      const liveBalanceUsd = account
        ? account.balance
        : c.accountSize + c.currentProfit;
      const liveEquityUsd = account
        ? account.equity
        : c.accountSize + c.currentProfit;

      const openPositions = positionsByTrader.get(c.traderId) ?? [];
      const openPositionsCount = openPositions.length;
      const openLots = Number(
        openPositions.reduce((sum, p) => sum + p.volume, 0).toFixed(2),
      );
      const floatingPnlUsd = Number(
        openPositions.reduce((sum, p) => sum + p.pnl, 0).toFixed(2),
      );

      const maxDdUsedUsd = Math.max(0, c.accountSize - liveEquityUsd);
      const maxDdUsedPct = Math.min(
        100,
        Math.round((maxDdUsedUsd / Math.max(1, c.maxDrawdown)) * 100),
      );
      const dailyDdUsedUsd = Math.max(0, liveBalanceUsd - liveEquityUsd);
      const dailyDdUsedPct = Math.min(
        100,
        Math.round((dailyDdUsedUsd / Math.max(1, c.dailyDrawdown)) * 100),
      );

      const openBreachRules = openBreachesByTrader.get(c.traderId) ?? [];
      const openBreachCount = openBreachRules.length;
      const ddDanger =
        maxDdUsedPct >= 70 || dailyDdUsedPct >= 70 || openBreachCount > 0;
      const expiringSoon = c.daysLeft <= 3;
      const nearPass = c.progressPct >= 80;

      const riskBand: ActiveRiskBand = ddDanger
        ? "danger"
        : expiringSoon
        ? "warning"
        : nearPass
        ? "near_pass"
        : "healthy";

      return {
        ...c,
        accountId: account?.id ?? null,
        login: account?.login ?? "Pending",
        platform: account?.platform ?? "MT5",
        leverage: account?.leverage ?? "1:100",
        liveBalanceUsd,
        liveEquityUsd,
        openPositionsCount,
        openLots,
        floatingPnlUsd,
        openPositions,
        maxDdUsedUsd,
        maxDdUsedPct,
        dailyDdUsedUsd,
        dailyDdUsedPct,
        profitRemainingUsd: Math.max(0, c.profitTarget - c.currentProfit),
        openBreachCount,
        openBreachRules,
        nearPass,
        expiringSoon,
        ddDanger,
        riskBand,
        operatorNotes: c.operatorNotes ?? [],
      };
    });
}

export function computeActiveChallengesMetrics(
  items: readonly ActiveChallengeTelemetry[],
): ActiveChallengesMetrics {
  let phase1Count = 0;
  let phase2Count = 0;
  let totalActiveAumUsd = 0;
  let ddDangerCount = 0;
  let nearPassCount = 0;
  let expiringSoonCount = 0;
  let totalOpenPositions = 0;
  let totalOpenLots = 0;
  let netFloatingPnlUsd = 0;
  let progressSum = 0;

  for (const c of items) {
    if (c.phase === "phase-1") phase1Count += 1;
    else if (c.phase === "phase-2") phase2Count += 1;
    totalActiveAumUsd += c.accountSize;
    if (c.ddDanger) ddDangerCount += 1;
    if (c.nearPass) nearPassCount += 1;
    if (c.expiringSoon) expiringSoonCount += 1;
    totalOpenPositions += c.openPositionsCount;
    totalOpenLots += c.openLots;
    netFloatingPnlUsd += c.floatingPnlUsd;
    progressSum += c.progressPct;
  }

  return {
    totalActive: items.length,
    phase1Count,
    phase2Count,
    totalActiveAumUsd,
    ddDangerCount,
    nearPassCount,
    expiringSoonCount,
    totalOpenPositions,
    totalOpenLots: Number(totalOpenLots.toFixed(2)),
    netFloatingPnlUsd: Number(netFloatingPnlUsd.toFixed(2)),
    avgProgressPct:
      items.length > 0 ? Math.round(progressSum / items.length) : 0,
  };
}

export function filterAndSortActiveChallenges(
  items: readonly ActiveChallengeTelemetry[],
  opts: {
    risk: ActiveRiskFilter;
    phase: ActivePhaseFilter;
    platform: string;
    query: string;
    sort: ActiveSortKey;
  },
): ActiveChallengeTelemetry[] {
  const q = opts.query.trim().toLowerCase();

  const filtered = items.filter((c) => {
    if (opts.phase !== "all" && c.phase !== opts.phase) return false;
    if (opts.platform !== "all" && c.platform !== opts.platform) return false;

    if (opts.risk === "dd_danger" && !c.ddDanger) return false;
    if (opts.risk === "expiring" && !c.expiringSoon) return false;
    if (opts.risk === "near_pass" && !c.nearPass) return false;
    if (opts.risk === "with_positions" && c.openPositionsCount === 0) return false;
    if (opts.risk === "has_notes" && c.operatorNotes.length === 0) return false;

    if (!q) return true;
    const hay = `${c.id} ${c.traderName} ${c.login} ${c.name} ${c.platform}`.toLowerCase();
    return hay.includes(q);
  });

  const sorted = [...filtered];
  if (opts.sort === "dd_risk_desc") {
    sorted.sort(
      (a, b) =>
        Math.max(b.maxDdUsedPct, b.dailyDdUsedPct) -
          Math.max(a.maxDdUsedPct, a.dailyDdUsedPct) ||
        b.openBreachCount - a.openBreachCount,
    );
  } else if (opts.sort === "progress_desc") {
    sorted.sort((a, b) => b.progressPct - a.progressPct);
  } else if (opts.sort === "days_asc") {
    sorted.sort((a, b) => a.daysLeft - b.daysLeft);
  } else if (opts.sort === "floating_asc") {
    sorted.sort((a, b) => a.floatingPnlUsd - b.floatingPnlUsd);
  } else {
    sorted.sort((a, b) => b.accountSize - a.accountSize);
  }

  return sorted;
}

export function validateBulkExtendInput(input: {
  selectedCount: number;
  days: number;
  reason: string;
}): string | null {
  if (input.selectedCount < 1) {
    return "Select at least one active challenge to extend.";
  }
  if (![7, 14, 30].includes(input.days)) {
    return "Extension duration must be +7, +14, or +30 days.";
  }
  if (input.reason.trim().length < 5) {
    return "Enter an audit reason (minimum 5 characters).";
  }
  return null;
}

export function validateRiskFlagNote(note: string): string | null {
  if (note.trim().length < 8) {
    return "Enter a note or risk review summary (minimum 8 characters).";
  }
  return null;
}

export function buildActiveChallengesCsvRows(
  items: readonly ActiveChallengeTelemetry[],
): Record<string, string | number>[] {
  return items.map((c) => ({
    challenge_id: c.id,
    trader_name: c.traderName,
    login: c.login,
    platform: c.platform,
    leverage: c.leverage,
    program_name: c.name,
    phase: c.phase,
    account_size_usd: c.accountSize,
    live_balance_usd: c.liveBalanceUsd,
    live_equity_usd: c.liveEquityUsd,
    profit_usd: c.currentProfit,
    profit_target_usd: c.profitTarget,
    progress_pct: c.progressPct,
    daily_dd_used_pct: c.dailyDdUsedPct,
    max_dd_used_pct: c.maxDdUsedPct,
    open_positions: c.openPositionsCount,
    open_lots: c.openLots,
    floating_pnl_usd: c.floatingPnlUsd,
    open_breaches: c.openBreachCount,
    days_left: c.daysLeft,
    risk_band: c.riskBand,
    notes_count: c.operatorNotes.length,
  }));
}
