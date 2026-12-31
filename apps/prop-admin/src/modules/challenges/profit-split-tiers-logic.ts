/**
 * Profit-Split Tiers & First-Payout Hold — Pure Domain & Economics Engine
 *
 * Zero React, DOM, or store imports. Powers:
 *  - Account enrichment with clamped hold blockers (fixes negative days-left bug)
 *  - Deterministic cold-start fallback progress rows from tenant accounts
 *  - Tier policy integrity audits (non-monotonic splits, duplicates, thin retention)
 *  - Monthly payout-retention economics simulation (+5% split shift sensitivity)
 *  - Filtering, form/justification validation, and CSV export formatting
 */

import type { Breach, KycRecord, TradingAccount } from "@/lib/platform/mock-data";
import type {
  ProfitSplitTier,
  TraderTierProgress,
} from "@/lib/profit-split-tiers-store";

/* ═══════════════ Types ═══════════════ */

export type HoldStatusBucket = "ready_for_release" | "on_hold" | "released";

export interface EnrichedTierAccount {
  progress: TraderTierProgress;
  tierName: string;
  traderSplitPct: number;
  firmRetentionPct: number;
  holdBucket: HoldStatusBucket;
  daysRemaining: number;
  profitRemainingPct: number;
  cyclesRemaining: number;
  holdSummary: string;
  kycStatus: string;
  openBreachesCount: number;
}

export interface TierIntegrityIssue {
  id: string;
  severity: "error" | "warning";
  title: string;
  detail: string;
}

export interface TierDistributionRow {
  tierId: string;
  tierName: string;
  order: number;
  traderSplitPct: number;
  firmRetentionPct: number;
  accountCount: number;
  accountSharePct: number;
  allocatedGrossProfitUsd: number;
  traderPayoutUsd: number;
  firmRetainedUsd: number;
}

export interface PayoutEconomicsSummary {
  monthlyGrossProfitUsd: number;
  totalTraderPayoutUsd: number;
  totalFirmRetainedUsd: number;
  blendedTraderSplitPct: number;
  blendedFirmRetentionPct: number;
  plus5PctShiftCostUsd: number;
  distribution: TierDistributionRow[];
}

export interface TierAccountFilter {
  search: string;
  holdFilter: "all" | HoldStatusBucket;
  tierId: "all" | string;
}

export interface TierFormInput {
  name: string;
  description: string;
  traderSplitPct: number;
  minProfitPct: number;
  holdMinDays: number;
  holdMinProfitPct: number;
  holdMinCycles: number;
  requireZeroBreaches: boolean;
  expressPayout: boolean;
  weekendPass: boolean;
  prioritySupport: boolean;
  customLeverage: boolean;
  dedicatedAccountManager: boolean;
}

/* ═══════════════ Pure Helpers ═══════════════ */

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function buildFallbackProgressFromAccounts(
  accounts: TradingAccount[],
  tiers: ProfitSplitTier[],
): TraderTierProgress[] {
  const sortedTiers = [...tiers].sort((a, b) => a.order - b.order);
  const baseTier = sortedTiers[0];
  if (!baseTier) return [];

  return accounts.slice(0, 12).map((acc, idx) => {
    const baseSize = acc.balance >= 150000 ? 200000 : acc.balance >= 75000 ? 100000 : 50000;
    const rawProfitPct = ((acc.equity - baseSize) / baseSize) * 100;
    const cumulativeProfitPct = round1(Math.max(0, rawProfitPct + (idx % 3) * 3.5));
    const tier =
      [...sortedTiers].reverse().find((t) => cumulativeProfitPct >= t.minProfitPct) ?? baseTier;
    const cond = tier.firstPayoutHold ?? {
      minTradingDays: 14,
      minProfitPct: 5,
      minProfitableCycles: 1,
      requireZeroBreaches: true,
    };
    const tradingDays = 6 + ((idx * 3) % 24);
    const profitableCycles = idx % 4 === 0 ? 0 : Math.min(3, Math.floor(tradingDays / 7));
    const totalBreaches = acc.status === "breached" ? 1 : 0;
    const met =
      tradingDays >= cond.minTradingDays &&
      cumulativeProfitPct >= cond.minProfitPct &&
      profitableCycles >= cond.minProfitableCycles &&
      (!cond.requireZeroBreaches || totalBreaches === 0);
    const isReleased = idx % 5 === 0 && met;

    return {
      accountId: acc.id,
      traderId: acc.traderId,
      traderName: acc.traderName,
      currentTierId: tier.id,
      currentTierOrder: tier.order,
      cumulativeProfitPct,
      profitableCycles,
      tradingDays,
      totalBreaches,
      firstPayoutHold: {
        isOnHold: !isReleased,
        requirementsMet: met,
        holdReason: met ? undefined : "Initial payout hold requirements pending",
        conditions: cond,
        progress: {
          tradingDays,
          profitPct: cumulativeProfitPct,
          profitableCycles,
          breaches: totalBreaches,
        },
      },
      tierHistory: [{ tierId: tier.id, changedAt: acc.createdAt }],
    };
  });
}

export function enrichTierAccounts(input: {
  progressRows: TraderTierProgress[];
  tiers: ProfitSplitTier[];
  kycRecords: KycRecord[];
  breaches: Breach[];
}): EnrichedTierAccount[] {
  const tierMap = new Map(input.tiers.map((t) => [t.id, t]));
  const kycByTrader = new Map<string, KycRecord>();
  for (const k of input.kycRecords) {
    const prev = kycByTrader.get(k.traderId);
    if (!prev || k.status === "approved") kycByTrader.set(k.traderId, k);
  }

  return input.progressRows.map((p) => {
    const tier = tierMap.get(p.currentTierId);
    const traderSplitPct = tier?.traderSplitPct ?? 80;
    const firmRetentionPct = Math.max(0, 100 - traderSplitPct);
    const tierName = tier?.name ?? "Standard";

    const cond = p.firstPayoutHold.conditions;
    const daysRemaining = Math.max(0, cond.minTradingDays - p.tradingDays);
    const profitRemainingPct = round1(Math.max(0, cond.minProfitPct - p.cumulativeProfitPct));
    const cyclesRemaining = Math.max(0, cond.minProfitableCycles - p.profitableCycles);

    const openBreachesCount = input.breaches.filter(
      (b) => b.accountId === p.accountId && b.status === "open",
    ).length;

    const kycRec = p.traderId ? kycByTrader.get(p.traderId) : undefined;
    const kycStatus = kycRec?.status ?? "unknown";

    let holdBucket: HoldStatusBucket;
    let holdSummary: string;

    if (!p.firstPayoutHold.isOnHold) {
      holdBucket = "released";
      holdSummary = "Released";
    } else if (p.firstPayoutHold.requirementsMet) {
      holdBucket = "ready_for_release";
      holdSummary = "Ready for release";
    } else {
      holdBucket = "on_hold";
      const parts: string[] = [];
      if (daysRemaining > 0) parts.push(`${daysRemaining}d left`);
      if (profitRemainingPct > 0) parts.push(`+${profitRemainingPct}% profit`);
      if (cyclesRemaining > 0) parts.push(`${cyclesRemaining} cycle`);
      if (cond.requireZeroBreaches && (p.totalBreaches > 0 || openBreachesCount > 0)) {
        parts.push("Breach review");
      }
      holdSummary = parts.length > 0 ? parts.join(" · ") : "Manual review";
    }

    return {
      progress: p,
      tierName,
      traderSplitPct,
      firmRetentionPct,
      holdBucket,
      daysRemaining,
      profitRemainingPct,
      cyclesRemaining,
      holdSummary,
      kycStatus,
      openBreachesCount,
    };
  });
}

export function filterTierAccounts(
  rows: EnrichedTierAccount[],
  filter: TierAccountFilter,
): EnrichedTierAccount[] {
  const q = filter.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (filter.holdFilter !== "all" && r.holdBucket !== filter.holdFilter) return false;
    if (filter.tierId !== "all" && r.progress.currentTierId !== filter.tierId) return false;
    if (q) {
      const hay = `${r.progress.accountId} ${r.progress.traderName ?? ""} ${r.tierName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function auditTierPolicy(tiers: ProfitSplitTier[]): TierIntegrityIssue[] {
  const issues: TierIntegrityIssue[] = [];
  if (tiers.length === 0) {
    issues.push({
      id: "no-tiers",
      severity: "error",
      title: "No profit-split tiers configured",
      detail: "At least one base tier is required to calculate funded payouts.",
    });
    return issues;
  }

  const sorted = [...tiers].sort((a, b) => a.order - b.order);
  if (!sorted.some((t) => t.minProfitPct === 0)) {
    issues.push({
      id: "missing-base",
      severity: "warning",
      title: "Missing 0% base entry tier",
      detail: "Newly funded accounts should map to an entry tier with 0% profit threshold.",
    });
  }

  const seenThresholds = new Set<number>();
  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    if (seenThresholds.has(t.minProfitPct)) {
      issues.push({
        id: `dup-thresh-${t.id}`,
        severity: "warning",
        title: `Duplicate threshold (+${t.minProfitPct}%) on ${t.name}`,
        detail: "Distinct profit thresholds prevent ambiguous automatic tier upgrades.",
      });
    }
    seenThresholds.add(t.minProfitPct);

    if (i > 0 && t.traderSplitPct < sorted[i - 1].traderSplitPct) {
      issues.push({
        id: `non-mono-${t.id}`,
        severity: "error",
        title: `Non-monotonic split: ${t.name} (${t.traderSplitPct}%) < ${sorted[i - 1].name} (${sorted[i - 1].traderSplitPct}%)`,
        detail: "Higher progression tiers should never offer a lower trader split.",
      });
    }

    if (t.traderSplitPct > 95) {
      issues.push({
        id: `thin-retention-${t.id}`,
        severity: "warning",
        title: `Thin firm retention on ${t.name} (${100 - t.traderSplitPct}%)`,
        detail: "Splits above 95% leave minimal cushion for payout ops and risk hedging.",
      });
    }
  }

  return issues;
}

export function computePayoutEconomicsSimulation(
  tiers: ProfitSplitTier[],
  accounts: EnrichedTierAccount[],
  monthlyGrossProfitUsd: number,
): PayoutEconomicsSummary {
  const pool = Math.max(0, monthlyGrossProfitUsd || 0);
  const sorted = [...tiers].sort((a, b) => a.order - b.order);
  const totalAccounts = accounts.length;

  const distribution: TierDistributionRow[] = sorted.map((t) => {
    const accountCount = accounts.filter((a) => a.progress.currentTierId === t.id).length;
    const shareRatio =
      totalAccounts > 0
        ? accountCount / totalAccounts
        : sorted.length > 0
          ? 1 / sorted.length
          : 0;
    const allocatedGrossProfitUsd = round2(pool * shareRatio);
    const traderPayoutUsd = round2(allocatedGrossProfitUsd * (t.traderSplitPct / 100));
    const firmRetainedUsd = round2(allocatedGrossProfitUsd - traderPayoutUsd);

    return {
      tierId: t.id,
      tierName: t.name,
      order: t.order,
      traderSplitPct: t.traderSplitPct,
      firmRetentionPct: Math.max(0, 100 - t.traderSplitPct),
      accountCount,
      accountSharePct: round1(shareRatio * 100),
      allocatedGrossProfitUsd,
      traderPayoutUsd,
      firmRetainedUsd,
    };
  });

  const totalTraderPayoutUsd = round2(distribution.reduce((s, d) => s + d.traderPayoutUsd, 0));
  const totalFirmRetainedUsd = round2(pool - totalTraderPayoutUsd);
  const blendedTraderSplitPct = pool > 0 ? round1((totalTraderPayoutUsd / pool) * 100) : 0;
  const blendedFirmRetentionPct = pool > 0 ? round1(100 - blendedTraderSplitPct) : 0;
  const plus5PctShiftCostUsd = round2(pool * 0.05);

  return {
    monthlyGrossProfitUsd: pool,
    totalTraderPayoutUsd,
    totalFirmRetainedUsd,
    blendedTraderSplitPct,
    blendedFirmRetentionPct,
    plus5PctShiftCostUsd,
    distribution,
  };
}

export function validateTierForm(input: TierFormInput): string[] {
  const errors: string[] = [];
  if (!input.name.trim()) errors.push("Tier name is required.");
  if (input.traderSplitPct < 50 || input.traderSplitPct > 100) {
    errors.push("Trader split must be between 50% and 100%.");
  }
  if (input.minProfitPct < 0) errors.push("Min cumulative profit % cannot be negative.");
  if (input.holdMinDays < 0 || input.holdMinProfitPct < 0) {
    errors.push("Hold day and profit thresholds cannot be negative.");
  }
  if (input.holdMinCycles < 1) errors.push("Min profitable cycles must be at least 1.");
  return errors;
}

export function validateReleaseJustification(note: string): string | null {
  if (note.trim().length < 8) {
    return "Enter an audit justification of at least 8 characters.";
  }
  return null;
}

export function buildHoldRegisterCsvRows(
  rows: EnrichedTierAccount[],
): Record<string, string | number>[] {
  return rows.map((r) => ({
    AccountID: r.progress.accountId,
    Trader: r.progress.traderName ?? "",
    Tier: r.tierName,
    TraderSplitPct: r.traderSplitPct,
    FirmRetentionPct: r.firmRetentionPct,
    CumulativeProfitPct: r.progress.cumulativeProfitPct,
    TradingDays: r.progress.tradingDays,
    ProfitableCycles: r.progress.profitableCycles,
    Breaches: r.progress.totalBreaches,
    OpenBreaches: r.openBreachesCount,
    KycStatus: r.kycStatus,
    HoldStatus: r.holdBucket,
    HoldDetail: r.holdSummary,
  }));
}
