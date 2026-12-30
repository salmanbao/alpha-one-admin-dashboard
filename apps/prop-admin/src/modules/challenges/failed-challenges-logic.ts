/**
 * Pure Failed Challenges Root-Cause, Win-Back & Suppression Engine
 *
 * Zero React, DOM, or store imports so unit tests run cleanly under `bun test`
 * and `node:test`. Type-only imports erase at runtime.
 */

import type { Breach, Challenge, TradingAccount } from "@/lib/platform/mock-data";

export type FailureCause =
  | "daily-drawdown"
  | "max-drawdown"
  | "profit-target-miss"
  | "time-limit"
  | "manual-override";

export type OutreachStatus =
  | "uncontacted"
  | "coupon_sent"
  | "free_retry_issued"
  | "campaign_enrolled"
  | "appeal_open"
  | "suppressed";

export interface FailedChallengeOpsMeta {
  outreachStatus: OutreachStatus;
  couponCode?: string;
  discountPct?: number;
  campaignName?: string;
  contactedAt?: string;
  contactedBy?: string;
  suppressionReason?: string;
  appealRef?: string;
  appealNote?: string;
}

export interface FailedChallengeRecord {
  id: string;
  challengeId: string | null;
  breachId: string | null;
  traderId: string;
  traderName: string;
  accountId: string;
  programName: string;
  phase: string;
  accountSizeUsd: number;
  progressPct: number;
  currentProfitUsd: number;
  failureCause: FailureCause;
  failureRule: string;
  failedAt: string;
  severity: "critical" | "warning";
  freeRetryEligible: boolean;
  estimatedResetFeeUsd: number;
  outreachStatus: OutreachStatus;
  couponCode?: string;
  discountPct?: number;
  campaignName?: string;
  contactedAt?: string;
  suppressionReason?: string;
  appealRef?: string;
  appealNote?: string;
}

export interface FailedChallengesMetrics {
  totalFailed: number;
  dailyDdCount: number;
  maxDdCount: number;
  timeOrTargetCount: number;
  manualOverrideCount: number;
  freeRetryEligibleCount: number;
  uncontactedEligibleCount: number;
  offersSentCount: number;
  appealOpenCount: number;
  suppressedCount: number;
  estWinBackRevenueUsd: number;
}

export interface CauseBreakdownRow {
  cause: FailureCause;
  label: string;
  count: number;
  pct: number;
  totalCapitalUsd: number;
}

export type FailedCauseFilter = "all" | FailureCause;
export type FailedOutreachFilter =
  | "all"
  | "uncontacted"
  | "free_retry_eligible"
  | "offer_sent"
  | "appeal_open"
  | "suppressed";
export type FailedSortKey = "newest" | "capital_desc" | "progress_desc";

export const FAILURE_CAUSE_LABELS: Record<FailureCause, string> = {
  "daily-drawdown": "Daily Drawdown",
  "max-drawdown": "Max Drawdown",
  "profit-target-miss": "Profit Target Miss",
  "time-limit": "Time Limit Expired",
  "manual-override": "EVL-20 Manual Override",
};

export function estimateResetFeeUsd(accountSizeUsd: number): number {
  if (accountSizeUsd <= 10_000) return 89;
  if (accountSizeUsd <= 25_000) return 189;
  if (accountSizeUsd <= 50_000) return 299;
  if (accountSizeUsd <= 100_000) return 499;
  return 899;
}

export function buildFailedChallengeRecords(input: {
  challenges: readonly (Challenge & { failReason?: string; failedAt?: string })[];
  breaches: readonly Breach[];
  accounts: readonly TradingAccount[];
  opsMetaById: Record<string, FailedChallengeOpsMeta>;
}): FailedChallengeRecord[] {
  const accountsByTrader = new Map<string, TradingAccount>();
  for (const a of input.accounts) {
    if (!accountsByTrader.has(a.traderId)) {
      accountsByTrader.set(a.traderId, a);
    }
  }

  const breachByTrader = new Map<string, Breach>();
  for (const b of input.breaches) {
    if (!breachByTrader.has(b.traderId)) {
      breachByTrader.set(b.traderId, b);
    }
  }

  const coveredTraders = new Set<string>();
  const out: FailedChallengeRecord[] = [];

  for (const c of input.challenges) {
    if (c.status !== "failed") continue;
    coveredTraders.add(c.traderId);
    const matchedBreach = breachByTrader.get(c.traderId);
    const account = accountsByTrader.get(c.traderId);
    const meta = input.opsMetaById[c.id];
    const failureCause: FailureCause = c.failReason
      ? "manual-override"
      : matchedBreach?.type ?? "manual-override";
    const outreachStatus: OutreachStatus = meta?.outreachStatus ?? "uncontacted";
    const freeRetryEligible =
      (failureCause === "time-limit" || failureCause === "profit-target-miss") &&
      c.currentProfit >= 0 &&
      outreachStatus !== "suppressed";

    out.push({
      id: c.id,
      challengeId: c.id,
      breachId: matchedBreach?.id ?? null,
      traderId: c.traderId,
      traderName: c.traderName,
      accountId: account?.login ?? matchedBreach?.accountId ?? "—",
      programName: c.name,
      phase: c.phase,
      accountSizeUsd: c.accountSize,
      progressPct: c.progressPct,
      currentProfitUsd: c.currentProfit,
      failureCause,
      failureRule: c.failReason ?? matchedBreach?.rule ?? "EVL-20 manual override",
      failedAt: c.failedAt ?? matchedBreach?.triggeredAt ?? c.createdAt,
      severity: "critical",
      freeRetryEligible,
      estimatedResetFeeUsd: estimateResetFeeUsd(c.accountSize),
      outreachStatus,
      couponCode: meta?.couponCode,
      discountPct: meta?.discountPct,
      campaignName: meta?.campaignName,
      contactedAt: meta?.contactedAt,
      suppressionReason: meta?.suppressionReason,
      appealRef: meta?.appealRef,
      appealNote: meta?.appealNote,
    });
  }

  for (const b of input.breaches) {
    if (coveredTraders.has(b.traderId)) continue;
    coveredTraders.add(b.traderId);
    const account = accountsByTrader.get(b.traderId);
    const accountSizeUsd = account
      ? Math.max(10_000, Math.round(account.balance / 10_000) * 10_000)
      : 100_000;
    const progressPct =
      b.type === "profit-target-miss" ? 68 : b.type === "time-limit" ? 45 : 22;
    const currentProfitUsd =
      b.type === "time-limit" || b.type === "profit-target-miss"
        ? Math.round(accountSizeUsd * 0.015)
        : -Math.round(accountSizeUsd * 0.05);
    const id = b.id;
    const meta = input.opsMetaById[id];
    const outreachStatus: OutreachStatus = meta?.outreachStatus ?? "uncontacted";
    const freeRetryEligible =
      (b.type === "time-limit" || b.type === "profit-target-miss") &&
      currentProfitUsd >= 0 &&
      outreachStatus !== "suppressed";

    out.push({
      id,
      challengeId: null,
      breachId: b.id,
      traderId: b.traderId,
      traderName: b.traderName,
      accountId: account?.login ?? b.accountId,
      programName: account?.type === "funded" ? "Funded Account" : "2-Step Evaluation",
      phase: account?.phase ?? "phase-1",
      accountSizeUsd,
      progressPct,
      currentProfitUsd,
      failureCause: b.type,
      failureRule: b.rule,
      failedAt: b.triggeredAt,
      severity: b.severity,
      freeRetryEligible,
      estimatedResetFeeUsd: estimateResetFeeUsd(accountSizeUsd),
      outreachStatus,
      couponCode: meta?.couponCode,
      discountPct: meta?.discountPct,
      campaignName: meta?.campaignName,
      contactedAt: meta?.contactedAt,
      suppressionReason: meta?.suppressionReason,
      appealRef: meta?.appealRef,
      appealNote: meta?.appealNote,
    });
  }

  return out;
}

export function computeFailedChallengesMetrics(
  items: readonly FailedChallengeRecord[],
): FailedChallengesMetrics {
  let dailyDdCount = 0;
  let maxDdCount = 0;
  let timeOrTargetCount = 0;
  let manualOverrideCount = 0;
  let freeRetryEligibleCount = 0;
  let uncontactedEligibleCount = 0;
  let offersSentCount = 0;
  let appealOpenCount = 0;
  let suppressedCount = 0;
  let uncontactedFeeSum = 0;

  for (const r of items) {
    if (r.failureCause === "daily-drawdown") dailyDdCount += 1;
    else if (r.failureCause === "max-drawdown") maxDdCount += 1;
    else if (r.failureCause === "time-limit" || r.failureCause === "profit-target-miss") {
      timeOrTargetCount += 1;
    } else if (r.failureCause === "manual-override") manualOverrideCount += 1;

    if (r.freeRetryEligible) freeRetryEligibleCount += 1;
    if (r.outreachStatus === "uncontacted") {
      uncontactedEligibleCount += 1;
      uncontactedFeeSum += r.estimatedResetFeeUsd;
    } else if (
      r.outreachStatus === "coupon_sent" ||
      r.outreachStatus === "free_retry_issued" ||
      r.outreachStatus === "campaign_enrolled"
    ) {
      offersSentCount += 1;
    } else if (r.outreachStatus === "appeal_open") {
      appealOpenCount += 1;
    } else if (r.outreachStatus === "suppressed") {
      suppressedCount += 1;
    }
  }

  return {
    totalFailed: items.length,
    dailyDdCount,
    maxDdCount,
    timeOrTargetCount,
    manualOverrideCount,
    freeRetryEligibleCount,
    uncontactedEligibleCount,
    offersSentCount,
    appealOpenCount,
    suppressedCount,
    estWinBackRevenueUsd: Math.round(uncontactedFeeSum * 0.25),
  };
}

export function computeFailureCauseBreakdown(
  items: readonly FailedChallengeRecord[],
): CauseBreakdownRow[] {
  const total = Math.max(1, items.length);
  const causes: FailureCause[] = [
    "daily-drawdown",
    "max-drawdown",
    "profit-target-miss",
    "time-limit",
    "manual-override",
  ];

  return causes
    .map((cause) => {
      const matching = items.filter((i) => i.failureCause === cause);
      return {
        cause,
        label: FAILURE_CAUSE_LABELS[cause],
        count: matching.length,
        pct: Math.round((matching.length / total) * 100),
        totalCapitalUsd: matching.reduce((sum, m) => sum + m.accountSizeUsd, 0),
      };
    })
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);
}

export function filterAndSortFailedChallenges(
  items: readonly FailedChallengeRecord[],
  opts: {
    cause: FailedCauseFilter;
    outreach: FailedOutreachFilter;
    query: string;
    sort: FailedSortKey;
  },
): FailedChallengeRecord[] {
  const q = opts.query.trim().toLowerCase();

  const filtered = items.filter((r) => {
    if (opts.cause !== "all" && r.failureCause !== opts.cause) return false;
    if (opts.outreach === "free_retry_eligible" && !r.freeRetryEligible) return false;
    if (opts.outreach === "uncontacted" && r.outreachStatus !== "uncontacted") return false;
    if (
      opts.outreach === "offer_sent" &&
      r.outreachStatus !== "coupon_sent" &&
      r.outreachStatus !== "free_retry_issued" &&
      r.outreachStatus !== "campaign_enrolled"
    ) {
      return false;
    }
    if (opts.outreach === "appeal_open" && r.outreachStatus !== "appeal_open") return false;
    if (opts.outreach === "suppressed" && r.outreachStatus !== "suppressed") return false;

    if (!q) return true;
    const hay = `${r.id} ${r.traderName} ${r.accountId} ${r.programName} ${r.failureRule} ${r.couponCode ?? ""}`.toLowerCase();
    return hay.includes(q);
  });

  const sorted = [...filtered];
  if (opts.sort === "capital_desc") {
    sorted.sort((a, b) => b.accountSizeUsd - a.accountSizeUsd);
  } else if (opts.sort === "progress_desc") {
    sorted.sort((a, b) => b.progressPct - a.progressPct);
  } else {
    sorted.sort((a, b) => b.failedAt.localeCompare(a.failedAt));
  }

  return sorted;
}

export function generateSingleUseCoupon(discountPct: number, idSeed: string): string {
  const suffix = idSeed.replace(/[^a-zA-Z0-9]/g, "").slice(-4).toUpperCase().padStart(4, "X");
  if (discountPct >= 100) return `FREE-RETRY-${suffix}`;
  return `RETRY${discountPct}-${suffix}`;
}

export function validateWinBackOffer(input: {
  record: FailedChallengeRecord;
  discountPct: number;
  campaignName: string;
}): string | null {
  if (input.record.outreachStatus === "suppressed") {
    return "This trader is suppressed from win-back offers. Remove suppression before sending a retry offer.";
  }
  if (![0, 15, 20, 25, 30, 100].includes(input.discountPct)) {
    return "Select a valid offer discount percentage.";
  }
  if (!input.campaignName.trim()) {
    return "Campaign name is required.";
  }
  return null;
}

export function computeBulkWinBackEligibility(
  targets: readonly FailedChallengeRecord[],
): {
  eligible: FailedChallengeRecord[];
  skippedSuppressed: number;
  skippedAlreadyContacted: number;
} {
  let skippedSuppressed = 0;
  let skippedAlreadyContacted = 0;
  const eligible: FailedChallengeRecord[] = [];

  for (const r of targets) {
    if (r.outreachStatus === "suppressed") {
      skippedSuppressed += 1;
    } else if (r.outreachStatus !== "uncontacted") {
      skippedAlreadyContacted += 1;
    } else {
      eligible.push(r);
    }
  }

  return { eligible, skippedSuppressed, skippedAlreadyContacted };
}

export function validateSuppressionReason(reason: string): string | null {
  if (reason.trim().length < 10) {
    return "Enter a suppression reason (minimum 10 characters) for compliance audit.";
  }
  return null;
}

export function validateAppealNote(note: string): string | null {
  if (note.trim().length < 10) {
    return "Enter an appeal summary (minimum 10 characters) before opening review.";
  }
  return null;
}

export function buildFailedChallengesCsvRows(
  items: readonly FailedChallengeRecord[],
): Record<string, string | number>[] {
  return items.map((r) => ({
    record_id: r.id,
    trader_name: r.traderName,
    account_id: r.accountId,
    program_name: r.programName,
    phase: r.phase,
    account_size_usd: r.accountSizeUsd,
    progress_pct: r.progressPct,
    failure_cause: r.failureCause,
    failure_rule: r.failureRule,
    failed_at: r.failedAt,
    free_retry_eligible: r.freeRetryEligible ? "yes" : "no",
    est_reset_fee_usd: r.estimatedResetFeeUsd,
    outreach_status: r.outreachStatus,
    coupon_code: r.couponCode ?? "",
    discount_pct: r.discountPct ?? 0,
    campaign_name: r.campaignName ?? "",
    appeal_ref: r.appealRef ?? "",
    suppression_reason: r.suppressionReason ?? "",
  }));
}
