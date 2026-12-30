/**
 * Pure 30-Day Inactivity & Dormancy Sweeper Governance Engine
 *
 * Zero React, DOM, or store imports so unit tests run cleanly under `bun test`
 * and `node:test`. Type-only import from `trader-desk-store.ts` erases at runtime.
 */

import type { InactivityAccountRecord } from "@/lib/platform/trader-desk-store";

export interface InactivityPolicyConfig {
  evalThresholdDays: number;
  fundedThresholdDays: number;
  warningDays: number[];
  maxCumulativeGraceDays: number;
  protectOpenPositions: boolean;
  protectUnsettledProfit: boolean;
  protectPausedAccounts: boolean;
  requirePriorWarningBeforeSweep: boolean;
  cronMode: "dry_run" | "auto_sweep";
  cronScheduleUtc: string;
}

export interface InactivityAccountMeta {
  accountType: "evaluation" | "funded";
  openPositionCount: number;
  unsettledProfitUsd: number;
  pendingPayoutCount: number;
  accountPaused: boolean;
  vipExempt: boolean;
  graceCategory?: string;
  lastWarningChannel?: string;
  lastWarningAt?: string;
  archivedAt?: string;
  reinstatedAt?: string;
  reinstateReason?: string;
}

export type SweepProtectionCode =
  | "open_positions"
  | "unsettled_profit"
  | "pending_payout"
  | "account_paused"
  | "vip_exempt"
  | "no_prior_warning";

export interface SweepProtectionReason {
  code: SweepProtectionCode;
  label: string;
  detail: string;
}

export type InactivityStageKey =
  | "active"
  | "warning_zone"
  | "final_warning"
  | "grace_extended"
  | "breach_ready"
  | "protected_hold"
  | "archived";

export interface EnrichedInactivityItem extends InactivityAccountRecord {
  accountType: "evaluation" | "funded";
  effectiveThresholdDays: number;
  daysRemaining: number;
  stage: InactivityStageKey;
  rawBreachEligible: boolean;
  safeToSweep: boolean;
  protectionReasons: SweepProtectionReason[];
  openPositionCount: number;
  unsettledProfitUsd: number;
  pendingPayoutCount: number;
  accountPaused: boolean;
  vipExempt: boolean;
  graceCategory?: string;
  lastWarningChannel?: string;
  remainingGraceAllowance: number;
}

export interface SweepRunLogEntry {
  id: string;
  at: string;
  actor: string;
  mode: "dry_run" | "manual_sweep" | "bulk_sweep" | "bulk_warning" | "reinstate";
  accountsAffected: number;
  skippedProtected: number;
  summary: string;
}

export type InactivityStageFilter =
  | "all"
  | "breach_ready"
  | "protected"
  | "warning"
  | "grace"
  | "archived";

export function createDefaultInactivityPolicy(): InactivityPolicyConfig {
  return {
    evalThresholdDays: 30,
    fundedThresholdDays: 30,
    warningDays: [21, 27, 29],
    maxCumulativeGraceDays: 30,
    protectOpenPositions: true,
    protectUnsettledProfit: true,
    protectPausedAccounts: true,
    requirePriorWarningBeforeSweep: true,
    cronMode: "dry_run",
    cronScheduleUtc: "Daily 00:05 UTC",
  };
}

export function validateInactivityPolicy(policy: InactivityPolicyConfig): string | null {
  if (
    !Number.isFinite(policy.evalThresholdDays) ||
    policy.evalThresholdDays < 14 ||
    policy.evalThresholdDays > 90
  ) {
    return "Evaluation inactivity threshold must be between 14 and 90 days.";
  }
  if (
    !Number.isFinite(policy.fundedThresholdDays) ||
    policy.fundedThresholdDays < 14 ||
    policy.fundedThresholdDays > 120
  ) {
    return "Funded inactivity threshold must be between 14 and 120 days.";
  }
  if (
    !Number.isFinite(policy.maxCumulativeGraceDays) ||
    policy.maxCumulativeGraceDays < 7 ||
    policy.maxCumulativeGraceDays > 60
  ) {
    return "Max cumulative grace allowance must be between 7 and 60 days.";
  }
  return null;
}

function inferAccountType(programName: string): "evaluation" | "funded" {
  const lower = programName.toLowerCase();
  if (lower.includes("funded") || lower.includes("instant")) return "funded";
  return "evaluation";
}

export function evaluateInactivityQueue(
  items: readonly InactivityAccountRecord[],
  metaByAccountId: Record<string, InactivityAccountMeta>,
  policy: InactivityPolicyConfig,
): EnrichedInactivityItem[] {
  const minWarningDay =
    policy.warningDays.length > 0 ? Math.min(...policy.warningDays) : 21;

  return items.map((item) => {
    const meta = metaByAccountId[item.accountId];
    const accountType = meta?.accountType ?? inferAccountType(item.programName);
    const openPositionCount = meta?.openPositionCount ?? 0;
    const unsettledProfitUsd = meta?.unsettledProfitUsd ?? 0;
    const pendingPayoutCount = meta?.pendingPayoutCount ?? 0;
    const accountPaused = meta?.accountPaused ?? false;
    const vipExempt = meta?.vipExempt ?? false;

    const baseThreshold =
      accountType === "funded"
        ? policy.fundedThresholdDays
        : policy.evalThresholdDays;
    const effectiveThresholdDays = baseThreshold + Math.max(0, item.graceExtensionDays);
    const daysRemaining = Math.max(0, effectiveThresholdDays - item.daysSinceLastTrade);
    const remainingGraceAllowance = Math.max(
      0,
      policy.maxCumulativeGraceDays - Math.max(0, item.graceExtensionDays),
    );

    const protectionReasons: SweepProtectionReason[] = [];
    if (vipExempt) {
      protectionReasons.push({
        code: "vip_exempt",
        label: "VIP Exempt",
        detail: "Account is exempt from automated dormancy sweeps.",
      });
    }
    if (policy.protectPausedAccounts && accountPaused) {
      protectionReasons.push({
        code: "account_paused",
        label: "Account Paused",
        detail: "Clock frozen due to active pause / holiday hold.",
      });
    }
    if (policy.protectOpenPositions && openPositionCount > 0) {
      protectionReasons.push({
        code: "open_positions",
        label: `${openPositionCount} Open Pos`,
        detail: `Cannot archive while ${openPositionCount} live position(s) are open.`,
      });
    }
    if (pendingPayoutCount > 0) {
      protectionReasons.push({
        code: "pending_payout",
        label: "Pending Payout",
        detail: `${pendingPayoutCount} payout request(s) currently in review.`,
      });
    }
    if (policy.protectUnsettledProfit && unsettledProfitUsd > 0) {
      protectionReasons.push({
        code: "unsettled_profit",
        label: `$${unsettledProfitUsd.toLocaleString()} Unsettled`,
        detail: "Protected until earned funded profit is settled or waived.",
      });
    }
    if (policy.requirePriorWarningBeforeSweep && item.warningSentCount === 0) {
      protectionReasons.push({
        code: "no_prior_warning",
        label: "No Prior Warning",
        detail: "At least one warning notification must be sent before sweep.",
      });
    }

    const rawBreachEligible =
      item.status !== "breached_archived" &&
      item.daysSinceLastTrade >= effectiveThresholdDays;
    const safeToSweep = rawBreachEligible && protectionReasons.length === 0;

    let stage: InactivityStageKey;
    if (item.status === "breached_archived") {
      stage = "archived";
    } else if (rawBreachEligible && protectionReasons.length > 0) {
      stage = "protected_hold";
    } else if (safeToSweep) {
      stage = "breach_ready";
    } else if (item.graceExtensionDays > 0 && daysRemaining > 0) {
      stage = "grace_extended";
    } else if (daysRemaining <= 3) {
      stage = "final_warning";
    } else if (item.daysSinceLastTrade >= minWarningDay) {
      stage = "warning_zone";
    } else {
      stage = "active";
    }

    return {
      ...item,
      accountType,
      effectiveThresholdDays,
      daysRemaining,
      stage,
      rawBreachEligible,
      safeToSweep,
      protectionReasons,
      openPositionCount,
      unsettledProfitUsd,
      pendingPayoutCount,
      accountPaused,
      vipExempt,
      graceCategory: meta?.graceCategory,
      lastWarningChannel: meta?.lastWarningChannel,
      remainingGraceAllowance,
    };
  });
}

export function computeInactivityMetrics(
  items: readonly EnrichedInactivityItem[],
): {
  totalTracked: number;
  safeToSweepCount: number;
  protectedHoldCount: number;
  warningZoneCount: number;
  graceActiveCount: number;
  archivedCount: number;
  capitalAtRiskUsd: number;
  unsettledProfitAtRiskUsd: number;
} {
  const safeToSweep = items.filter((i) => i.safeToSweep);
  const protectedHolds = items.filter((i) => i.stage === "protected_hold");
  const warningZone = items.filter(
    (i) => i.stage === "warning_zone" || i.stage === "final_warning",
  );
  const graceActive = items.filter((i) => i.stage === "grace_extended");
  const archived = items.filter((i) => i.stage === "archived");

  const capitalAtRiskUsd = items
    .filter((i) => i.safeToSweep || i.stage === "protected_hold")
    .reduce((sum, i) => sum + i.accountSizeUsd, 0);
  const unsettledProfitAtRiskUsd = items
    .filter((i) => i.stage !== "archived")
    .reduce((sum, i) => sum + Math.max(0, i.unsettledProfitUsd), 0);

  return {
    totalTracked: items.length,
    safeToSweepCount: safeToSweep.length,
    protectedHoldCount: protectedHolds.length,
    warningZoneCount: warningZone.length,
    graceActiveCount: graceActive.length,
    archivedCount: archived.length,
    capitalAtRiskUsd,
    unsettledProfitAtRiskUsd,
  };
}

export function filterInactivityQueue(
  items: readonly EnrichedInactivityItem[],
  opts: {
    stage: InactivityStageFilter;
    accountType: "all" | "evaluation" | "funded";
    query: string;
  },
): EnrichedInactivityItem[] {
  const q = opts.query.trim().toLowerCase();

  return items.filter((item) => {
    if (opts.accountType !== "all" && item.accountType !== opts.accountType) {
      return false;
    }
    if (opts.stage === "breach_ready" && !item.safeToSweep) return false;
    if (opts.stage === "protected" && item.stage !== "protected_hold") return false;
    if (
      opts.stage === "warning" &&
      item.stage !== "warning_zone" &&
      item.stage !== "final_warning"
    ) {
      return false;
    }
    if (opts.stage === "grace" && item.stage !== "grace_extended") return false;
    if (opts.stage === "archived" && item.stage !== "archived") return false;

    if (!q) return true;
    const hay = `${item.traderName} ${item.traderEmail} ${item.accountId} ${item.programName}`.toLowerCase();
    return hay.includes(q);
  });
}

export function validateGraceGrant(input: {
  days: number;
  reason: string;
  remainingAllowance: number;
}): string | null {
  if (![7, 14, 30].includes(input.days)) {
    return "Select a valid grace extension duration (+7, +14, or +30 days).";
  }
  if (input.days > input.remainingAllowance) {
    return `Requested +${input.days}d exceeds remaining cumulative grace allowance (${input.remainingAllowance}d left).`;
  }
  if (input.reason.trim().length < 8) {
    return "Enter an audited exemption reason (minimum 8 characters).";
  }
  return null;
}

export function validateBulkSweepConfirmation(input: {
  safeCount: number;
  typedPhrase: string;
}): { expectedPhrase: string; valid: boolean; error: string | null } {
  const expectedPhrase = `SWEEP ${input.safeCount}`;
  if (input.safeCount <= 0) {
    return {
      expectedPhrase,
      valid: false,
      error: "No safe-to-sweep accounts are currently eligible.",
    };
  }
  if (input.typedPhrase.trim().toUpperCase() !== expectedPhrase) {
    return {
      expectedPhrase,
      valid: false,
      error: `Type "${expectedPhrase}" to confirm bulk dormancy archival.`,
    };
  }
  return { expectedPhrase, valid: true, error: null };
}

export function validateReinstateInput(input: { reason: string }): string | null {
  if (input.reason.trim().length < 10) {
    return "Provide a reinstatement appeal reason (minimum 10 characters).";
  }
  return null;
}

export function buildInactivityAuditCsvRows(
  items: readonly EnrichedInactivityItem[],
): Record<string, string | number>[] {
  return items.map((item) => ({
    account_id: item.accountId,
    trader: item.traderName,
    email: item.traderEmail,
    account_type: item.accountType,
    program: item.programName,
    account_size_usd: item.accountSizeUsd,
    last_trade_date: item.lastTradeDate,
    idle_days: item.daysSinceLastTrade,
    effective_threshold_days: item.effectiveThresholdDays,
    days_remaining: item.daysRemaining,
    grace_days: item.graceExtensionDays,
    grace_category: item.graceCategory ?? "",
    warnings_sent: item.warningSentCount,
    open_positions: item.openPositionCount,
    unsettled_profit_usd: item.unsettledProfitUsd,
    vip_exempt: item.vipExempt ? "yes" : "no",
    safe_to_sweep: item.safeToSweep ? "yes" : "no",
    protection_reasons: item.protectionReasons.map((r) => r.label).join("; "),
    stage: item.stage,
    status: item.status,
  }));
}
