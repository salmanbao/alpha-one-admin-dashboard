/**
 * Pure Challenges Command Center Logic Engine
 *
 * Zero React, DOM, or store imports so unit tests run cleanly under `bun test`
 * and `node:test`. Type-only imports erase at runtime.
 */

import type { Breach, Challenge, KycRecord } from "@/lib/platform/mock-data";
import type { ChallengeFunding } from "@/modules/challenges/challenge-funding-store";
import type { ChallengeNote } from "@/modules/challenges/challenge-override-helpers";

export type ChallengeEffectiveStatus = "in-progress" | "passed" | "funded" | "failed";
export type ChallengeFundingBadge = "none" | "passed" | "funding-requested" | "funded";

export interface EnrichedChallenge extends Challenge {
  effectiveStatus: ChallengeEffectiveStatus;
  fundingStatus: ChallengeFundingBadge;
  payoutRef?: string;
  fundedAt?: string;
  kycApproved: boolean;
  kycStatus: string;
  openBreachCount: number;
  openBreachRules: string[];
  nearPass: boolean;
  expiringSoon: boolean;
  awaitingFunding: boolean;
  profitRemainingUsd: number;
  profitPctOfSize: number;
  operatorNotes: ChallengeNote[];
}

export interface ChallengeOverviewMetrics {
  totalCount: number;
  activeCount: number;
  passedAwaitingFundingCount: number;
  fundedCount: number;
  failedCount: number;
  passRatePct: number;
  avgProgressPct: number;
  activeCapitalUsd: number;
  awaitingFundingCapitalUsd: number;
  fundedCapitalUsd: number;
  nearPassCount: number;
  expiringSoonCount: number;
  openBreachChallengeCount: number;
}

export interface ProgramBreakdownRow {
  programName: string;
  total: number;
  active: number;
  passedOrFunded: number;
  failed: number;
  passRatePct: number;
  totalCapitalUsd: number;
  avgProgressPct: number;
  nearPassCount: number;
}

export type ChallengeOverviewStatusFilter =
  | "all"
  | "in-progress"
  | "passed"
  | "funded"
  | "failed";

export type ChallengePhaseFilter =
  | "all"
  | "phase-1"
  | "phase-2"
  | "funded"
  | "failed";

export type ChallengeWatchlistFilter =
  | "all"
  | "near_pass"
  | "expiring"
  | "awaiting_funding"
  | "open_breach";

export type ChallengeSortKey =
  | "progress_desc"
  | "days_asc"
  | "capital_desc"
  | "profit_desc"
  | "newest";

export function buildEnrichedChallenges(input: {
  challenges: readonly (Challenge & { operatorNotes?: ChallengeNote[] })[];
  fundingMap: Record<string, ChallengeFunding>;
  breaches: readonly Breach[];
  kycRecords: readonly KycRecord[];
}): EnrichedChallenge[] {
  const openBreachesByTrader = new Map<string, string[]>();
  for (const b of input.breaches) {
    if (b.status !== "open") continue;
    const list = openBreachesByTrader.get(b.traderId) ?? [];
    list.push(b.rule);
    openBreachesByTrader.set(b.traderId, list);
  }

  const kycByTrader = new Map<string, KycRecord>();
  for (const k of input.kycRecords) {
    const existing = kycByTrader.get(k.traderId);
    if (!existing || k.status === "approved") {
      kycByTrader.set(k.traderId, k);
    }
  }

  return input.challenges.map((c) => {
    const funding = input.fundingMap[c.id];
    let effectiveStatus: ChallengeEffectiveStatus = c.status;
    let fundingStatus: ChallengeFundingBadge = "none";

    if (c.status === "failed") {
      effectiveStatus = "failed";
    } else if (funding?.status === "funded" || c.status === "funded") {
      effectiveStatus = "funded";
      fundingStatus = "funded";
    } else if (funding?.status === "funding-requested") {
      effectiveStatus = "passed";
      fundingStatus = "funding-requested";
    } else if (c.status === "passed") {
      effectiveStatus = "passed";
      fundingStatus = "passed";
    }

    const openBreachRules = openBreachesByTrader.get(c.traderId) ?? [];
    const kyc = kycByTrader.get(c.traderId);
    const kycStatus = kyc?.status ?? "not_submitted";
    const kycApproved = kycStatus === "approved";

    const nearPass = effectiveStatus === "in-progress" && c.progressPct >= 80;
    const expiringSoon = effectiveStatus === "in-progress" && c.daysLeft <= 3;
    const awaitingFunding = effectiveStatus === "passed";
    const profitRemainingUsd = Math.max(0, c.profitTarget - c.currentProfit);
    const profitPctOfSize =
      c.accountSize > 0
        ? Number(((c.currentProfit / c.accountSize) * 100).toFixed(2))
        : 0;

    return {
      ...c,
      effectiveStatus,
      fundingStatus,
      payoutRef: funding?.payoutRef,
      fundedAt: funding?.fundedAt,
      kycApproved,
      kycStatus,
      openBreachCount: openBreachRules.length,
      openBreachRules,
      nearPass,
      expiringSoon,
      awaitingFunding,
      profitRemainingUsd,
      profitPctOfSize,
      operatorNotes: c.operatorNotes ?? [],
    };
  });
}

export function computeChallengeOverviewMetrics(
  items: readonly EnrichedChallenge[],
): ChallengeOverviewMetrics {
  let activeCount = 0;
  let passedAwaitingFundingCount = 0;
  let fundedCount = 0;
  let failedCount = 0;
  let activeCapitalUsd = 0;
  let awaitingFundingCapitalUsd = 0;
  let fundedCapitalUsd = 0;
  let nearPassCount = 0;
  let expiringSoonCount = 0;
  let openBreachChallengeCount = 0;
  let progressSum = 0;

  for (const c of items) {
    progressSum += c.progressPct;
    if (c.effectiveStatus === "in-progress") {
      activeCount += 1;
      activeCapitalUsd += c.accountSize;
    } else if (c.effectiveStatus === "passed") {
      passedAwaitingFundingCount += 1;
      awaitingFundingCapitalUsd += c.accountSize;
    } else if (c.effectiveStatus === "funded") {
      fundedCount += 1;
      fundedCapitalUsd += c.accountSize;
    } else if (c.effectiveStatus === "failed") {
      failedCount += 1;
    }

    if (c.nearPass) nearPassCount += 1;
    if (c.expiringSoon) expiringSoonCount += 1;
    if (c.openBreachCount > 0) openBreachChallengeCount += 1;
  }

  const decided = passedAwaitingFundingCount + fundedCount + failedCount;
  const passRatePct =
    decided > 0
      ? Math.round(((passedAwaitingFundingCount + fundedCount) / decided) * 100)
      : 0;
  const avgProgressPct =
    items.length > 0 ? Math.round(progressSum / items.length) : 0;

  return {
    totalCount: items.length,
    activeCount,
    passedAwaitingFundingCount,
    fundedCount,
    failedCount,
    passRatePct,
    avgProgressPct,
    activeCapitalUsd,
    awaitingFundingCapitalUsd,
    fundedCapitalUsd,
    nearPassCount,
    expiringSoonCount,
    openBreachChallengeCount,
  };
}

export function computeProgramBreakdown(
  items: readonly EnrichedChallenge[],
): ProgramBreakdownRow[] {
  const map = new Map<
    string,
    {
      total: number;
      active: number;
      passedOrFunded: number;
      failed: number;
      totalCapitalUsd: number;
      progressSum: number;
      nearPassCount: number;
    }
  >();

  for (const c of items) {
    const entry = map.get(c.name) ?? {
      total: 0,
      active: 0,
      passedOrFunded: 0,
      failed: 0,
      totalCapitalUsd: 0,
      progressSum: 0,
      nearPassCount: 0,
    };
    entry.total += 1;
    entry.totalCapitalUsd += c.accountSize;
    entry.progressSum += c.progressPct;
    if (c.effectiveStatus === "in-progress") entry.active += 1;
    else if (c.effectiveStatus === "passed" || c.effectiveStatus === "funded") {
      entry.passedOrFunded += 1;
    } else if (c.effectiveStatus === "failed") {
      entry.failed += 1;
    }
    if (c.nearPass) entry.nearPassCount += 1;
    map.set(c.name, entry);
  }

  return [...map.entries()]
    .map(([programName, d]) => {
      const decided = d.passedOrFunded + d.failed;
      return {
        programName,
        total: d.total,
        active: d.active,
        passedOrFunded: d.passedOrFunded,
        failed: d.failed,
        passRatePct: decided > 0 ? Math.round((d.passedOrFunded / decided) * 100) : 0,
        totalCapitalUsd: d.totalCapitalUsd,
        avgProgressPct: d.total > 0 ? Math.round(d.progressSum / d.total) : 0,
        nearPassCount: d.nearPassCount,
      };
    })
    .sort((a, b) => b.totalCapitalUsd - a.totalCapitalUsd || b.total - a.total);
}

export function filterAndSortChallenges(
  items: readonly EnrichedChallenge[],
  opts: {
    status: ChallengeOverviewStatusFilter;
    phase: ChallengePhaseFilter;
    watchlist: ChallengeWatchlistFilter;
    query: string;
    sort: ChallengeSortKey;
  },
): EnrichedChallenge[] {
  const q = opts.query.trim().toLowerCase();

  const filtered = items.filter((c) => {
    if (opts.status !== "all" && c.effectiveStatus !== opts.status) return false;
    if (opts.phase !== "all" && c.phase !== opts.phase) return false;

    if (opts.watchlist === "near_pass" && !c.nearPass) return false;
    if (opts.watchlist === "expiring" && !c.expiringSoon) return false;
    if (opts.watchlist === "awaiting_funding" && !c.awaitingFunding) return false;
    if (opts.watchlist === "open_breach" && c.openBreachCount === 0) return false;

    if (!q) return true;
    const hay = `${c.id} ${c.traderName} ${c.traderId} ${c.name} ${c.phase} ${c.effectiveStatus}`.toLowerCase();
    return hay.includes(q);
  });

  const sorted = [...filtered];
  if (opts.sort === "progress_desc") {
    sorted.sort((a, b) => b.progressPct - a.progressPct || b.currentProfit - a.currentProfit);
  } else if (opts.sort === "days_asc") {
    sorted.sort((a, b) => a.daysLeft - b.daysLeft || b.progressPct - a.progressPct);
  } else if (opts.sort === "capital_desc") {
    sorted.sort((a, b) => b.accountSize - a.accountSize || b.progressPct - a.progressPct);
  } else if (opts.sort === "profit_desc") {
    sorted.sort((a, b) => b.currentProfit - a.currentProfit);
  } else {
    sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return sorted;
}

export function validateExtendChallengeInput(input: {
  days: number;
  reason: string;
}): string | null {
  if (![7, 14, 30].includes(input.days)) {
    return "Extension duration must be +7, +14, or +30 days.";
  }
  if (input.reason.trim().length < 5) {
    return "Enter a brief reason (minimum 5 characters) for the audit record.";
  }
  return null;
}

export function validateMarkFundedInput(input: {
  challenge: EnrichedChallenge;
  payoutRef: string;
  overrideKyc: boolean;
}): string | null {
  if (input.challenge.effectiveStatus !== "passed") {
    return "Only challenges with Passed status can be promoted to Funded.";
  }
  if (input.challenge.openBreachCount > 0) {
    return `Cannot fund while ${input.challenge.openBreachCount} open risk breach(es) remain unresolved.`;
  }
  if (!input.challenge.kycApproved && !input.overrideKyc) {
    return `Trader KYC is "${input.challenge.kycStatus}". Approve KYC first or check the Compliance Override attestation.`;
  }
  if (input.payoutRef.trim().length < 3) {
    return "Enter a valid funding reference ID (e.g., FND-2026-01).";
  }
  return null;
}

export function validateChallengePayoutInput(input: {
  challenge: EnrichedChallenge;
  amountUsd: number;
  profitSplitPct: number;
}): { traderShareUsd: number; firmShareUsd: number; error: string | null } {
  const safeAmt = Number.isFinite(input.amountUsd) ? Math.max(0, input.amountUsd) : 0;
  const pct = Math.max(0, Math.min(100, input.profitSplitPct));
  const traderShareUsd = Number(((safeAmt * pct) / 100).toFixed(2));
  const firmShareUsd = Number((safeAmt - traderShareUsd).toFixed(2));

  if (
    input.challenge.effectiveStatus !== "passed" &&
    input.challenge.effectiveStatus !== "funded"
  ) {
    return {
      traderShareUsd,
      firmShareUsd,
      error: "Payouts can only be issued for Passed or Funded challenges.",
    };
  }
  if (safeAmt < 50) {
    return {
      traderShareUsd,
      firmShareUsd,
      error: "Minimum payout amount is $50.",
    };
  }
  return { traderShareUsd, firmShareUsd, error: null };
}

export function validateForceFailInput(input: {
  reason: string;
  mfaCode: string;
}): string | null {
  if (input.reason.trim().length < 10) {
    return "A recorded reason is required (at least 10 characters) before an override can be applied.";
  }
  if (!/^\d{6}$/.test(input.mfaCode.trim())) {
    return "Step-up verification failed — enter your 6-digit authenticator code to confirm this override.";
  }
  return null;
}

export function buildChallengesOverviewCsvRows(
  items: readonly EnrichedChallenge[],
): Record<string, string | number>[] {
  return items.map((c) => ({
    challenge_id: c.id,
    trader_id: c.traderId,
    trader_name: c.traderName,
    program_name: c.name,
    phase: c.phase,
    effective_status: c.effectiveStatus,
    funding_status: c.fundingStatus,
    account_size_usd: c.accountSize,
    current_profit_usd: c.currentProfit,
    profit_target_usd: c.profitTarget,
    profit_remaining_usd: c.profitRemainingUsd,
    progress_pct: c.progressPct,
    daily_drawdown_usd: c.dailyDrawdown,
    max_drawdown_usd: c.maxDrawdown,
    days_left: c.daysLeft,
    kyc_status: c.kycStatus,
    open_breach_count: c.openBreachCount,
    payout_ref: c.payoutRef ?? "",
    notes_count: c.operatorNotes.length,
    created_at: c.createdAt,
  }));
}
