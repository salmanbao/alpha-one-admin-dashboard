/**
 * Pure SSR-safe domain logic for the Pre-Payout Trading Behavior Audit &
 * Profit-Deduction Desk (`?view=pre-payout-audit`).
 *
 * Zero React imports, zero DOM access, and zero `Math.random()` so every
 * calculation is deterministic and directly testable under `node:test`.
 */

import type {
  DeductionSplitCalculation,
  RuleFlagKind,
} from "@/lib/platform/trader-desk-logic";
import type { PrePayoutAuditCase } from "@/lib/platform/trader-desk-store";

export interface AuditPolicyConfig {
  consistencyCapPct: number;
  newsWindowSec: number;
  minHoldSeconds: number;
  maxMarginPct: number;
  martingaleRatio: number;
  minTradingDays: number;
  fourEyesThresholdUsd: number;
  slaTargetHours: number;
  safetyBufferPct: number;
}

export const DEFAULT_AUDIT_POLICY: AuditPolicyConfig = {
  consistencyCapPct: 30,
  newsWindowSec: 120,
  minHoldSeconds: 30,
  maxMarginPct: 75,
  martingaleRatio: 2.0,
  minTradingDays: 3,
  fourEyesThresholdUsd: 5000,
  slaTargetHours: 24,
  safetyBufferPct: 2,
};

export type ExtendedRuleFlagKind = RuleFlagKind | "lot_size_outlier";

export interface DailyProfitBucket {
  tradingDay: string;
  pnlUsd: number;
  tradeCount: number;
  sharePct: number;
  isMaxDay: boolean;
  exceedsCap: boolean;
}

export interface ForensicTradeEval {
  ticketId: string;
  flags: ExtendedRuleFlagKind[];
  flagReasons: string[];
  severity: "clean" | "soft" | "hard";
}

export interface ComplianceGateCheck {
  id: string;
  label: string;
  status: "pass" | "warning" | "block";
  detail: string;
  targetViewId?: string;
}

export type AuditRiskTier = "low" | "medium" | "high" | "critical";
export type AuditSlaState = "on_track" | "at_risk" | "breached";

export interface PrePayoutForensicReport {
  totalCycleProfitUsd: number;
  maxSingleDayProfitUsd: number;
  maxSingleDaySharePct: number;
  consistencyBreached: boolean;
  additionalProfitNeededToCureUsd: number;
  dailyBuckets: DailyProfitBucket[];
  tradeEvals: ForensicTradeEval[];
  flaggedCount: number;
  hardFlagCount: number;
  softFlagCount: number;
  tradingDaysCount: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  profitFactor: number | null;
  medianLots: number;
  maxLots: number;
  lotOutlierRatio: number;
  avgHoldSeconds: number;
  shortestHoldSeconds: number;
  compositeRiskScore: number;
  riskTier: AuditRiskTier;
  complianceGates: ComplianceGateCheck[];
  hasHardComplianceBlock: boolean;
  slaElapsedHours: number;
  slaRemainingHours: number;
  slaState: AuditSlaState;
  requiresFourEyes: boolean;
  recommendedAction: "clean_pass" | "partial_deduction" | "soft_warning" | "hard_breach";
  recommendationReason: string;
}

export interface PrePayoutForensicContext {
  amlHoldActive: boolean;
  amlHoldReason?: string;
  openBreachCount: number;
  openRiskCaseCount: number;
  payoutAutoHoldActive: boolean;
  adjustedTraderShareUsd: number;
  referenceNowMs?: number;
}

const DEFAULT_REFERENCE_NOW_MS = Date.parse("2026-12-18T12:00:00Z");

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function evaluatePrePayoutForensics(
  auditCase: PrePayoutAuditCase,
  policy: AuditPolicyConfig,
  context: PrePayoutForensicContext,
): PrePayoutForensicReport {
  const trades = auditCase.trades;
  const totalCycleProfitUsd = Number(
    trades.reduce((sum, t) => sum + t.pnlUsd, 0).toFixed(2),
  );

  // Aggregate daily P&L buckets
  const dayAgg = new Map<string, { pnlUsd: number; tradeCount: number }>();
  for (const t of trades) {
    const existing = dayAgg.get(t.tradingDay) ?? { pnlUsd: 0, tradeCount: 0 };
    existing.pnlUsd += t.pnlUsd;
    existing.tradeCount += 1;
    dayAgg.set(t.tradingDay, existing);
  }

  let maxSingleDayProfitUsd = 0;
  let maxDayKey = "";
  for (const [day, agg] of dayAgg.entries()) {
    if (agg.pnlUsd > maxSingleDayProfitUsd) {
      maxSingleDayProfitUsd = agg.pnlUsd;
      maxDayKey = day;
    }
  }
  maxSingleDayProfitUsd = Number(maxSingleDayProfitUsd.toFixed(2));

  const maxSingleDaySharePct =
    totalCycleProfitUsd > 0
      ? Number(((maxSingleDayProfitUsd / totalCycleProfitUsd) * 100).toFixed(1))
      : 0;
  const consistencyBreached =
    totalCycleProfitUsd > 0 && maxSingleDaySharePct > policy.consistencyCapPct;

  const additionalProfitNeededToCureUsd =
    consistencyBreached && policy.consistencyCapPct > 0
      ? Math.max(
          0,
          Math.ceil(
            maxSingleDayProfitUsd / (policy.consistencyCapPct / 100) -
              totalCycleProfitUsd,
          ),
        )
      : 0;

  const dailyBuckets: DailyProfitBucket[] = [...dayAgg.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tradingDay, agg]) => {
      const pnlUsd = Number(agg.pnlUsd.toFixed(2));
      const sharePct =
        totalCycleProfitUsd > 0 && pnlUsd > 0
          ? Number(((pnlUsd / totalCycleProfitUsd) * 100).toFixed(1))
          : 0;
      const isMaxDay = tradingDay === maxDayKey && maxSingleDayProfitUsd > 0;
      return {
        tradingDay,
        pnlUsd,
        tradeCount: agg.tradeCount,
        sharePct,
        isMaxDay,
        exceedsCap: totalCycleProfitUsd > 0 && sharePct > policy.consistencyCapPct,
      };
    });

  // Lot distribution & behavioral telemetry
  const lotsArr = trades.map((t) => t.lots);
  const medianLots = Number(computeMedian(lotsArr).toFixed(2));
  const maxLots = lotsArr.length > 0 ? Number(Math.max(...lotsArr).toFixed(2)) : 0;
  const lotOutlierRatio =
    medianLots > 0 ? Number((maxLots / medianLots).toFixed(2)) : 0;

  const winTrades = trades.filter((t) => t.pnlUsd > 0);
  const lossTrades = trades.filter((t) => t.pnlUsd < 0);
  const winCount = winTrades.length;
  const lossCount = lossTrades.length;
  const winRatePct =
    trades.length > 0 ? Number(((winCount / trades.length) * 100).toFixed(1)) : 0;
  const grossWins = winTrades.reduce((s, t) => s + t.pnlUsd, 0);
  const grossLosses = Math.abs(lossTrades.reduce((s, t) => s + t.pnlUsd, 0));
  const profitFactor =
    grossLosses > 0
      ? Number((grossWins / grossLosses).toFixed(2))
      : grossWins > 0
        ? null
        : 0;

  const avgHoldSeconds =
    trades.length > 0
      ? Math.round(
          trades.reduce((s, t) => s + t.durationSeconds, 0) / trades.length,
        )
      : 0;
  const shortestHoldSeconds =
    trades.length > 0
      ? Math.min(...trades.map((t) => t.durationSeconds))
      : 0;

  const tradingDaysCount = dayAgg.size;

  // Per-trade forensic evaluation
  const hardFlagKinds: ExtendedRuleFlagKind[] = [
    "martingale_doubling",
    "all_in_gambling",
  ];

  const tradeEvals: ForensicTradeEval[] = trades.map((t) => {
    const flags: ExtendedRuleFlagKind[] = [];
    const flagReasons: string[] = [];

    if (
      t.secondsFromHighImpactNews !== undefined &&
      Math.abs(t.secondsFromHighImpactNews) <= policy.newsWindowSec
    ) {
      flags.push("news_window_2m");
      flagReasons.push(
        `Filled ${Math.abs(t.secondsFromHighImpactNews)}s from red-folder news (<= ${policy.newsWindowSec}s window).`,
      );
    }

    if (
      t.prevLots !== undefined &&
      t.prevLots > 0 &&
      t.lots >= t.prevLots * policy.martingaleRatio
    ) {
      flags.push("martingale_doubling");
      flagReasons.push(
        `Lot size jumped ${t.prevLots.toFixed(2)}L -> ${t.lots.toFixed(2)}L (>= ${policy.martingaleRatio.toFixed(1)}x martingale).`,
      );
    }

    if (t.durationSeconds < policy.minHoldSeconds && t.pnlUsd > 0) {
      flags.push("tick_scalp_lt_30s");
      flagReasons.push(
        `Profitable fill held ${t.durationSeconds}s (< ${policy.minHoldSeconds}s min hold).`,
      );
    }

    if (t.marginUsedPct >= policy.maxMarginPct) {
      flags.push("all_in_gambling");
      flagReasons.push(
        `Used ${t.marginUsedPct.toFixed(0)}% of free margin (>= ${policy.maxMarginPct}% cap).`,
      );
    }

    if (
      trades.length >= 2 &&
      medianLots > 0 &&
      t.lots >= medianLots * 2.5
    ) {
      flags.push("lot_size_outlier");
      flagReasons.push(
        `Size ${t.lots.toFixed(2)}L is ${(t.lots / medianLots).toFixed(1)}x cycle median (${medianLots.toFixed(2)}L).`,
      );
    }

    if (consistencyBreached && t.tradingDay === maxDayKey && t.pnlUsd > 0) {
      flags.push("consistency_gt_30");
      flagReasons.push(
        `Day ${t.tradingDay} accounts for ${maxSingleDaySharePct}% of cycle profit (> ${policy.consistencyCapPct}% cap).`,
      );
    }

    const severity: ForensicTradeEval["severity"] =
      flags.length === 0
        ? "clean"
        : flags.some((f) => hardFlagKinds.includes(f))
          ? "hard"
          : "soft";

    return { ticketId: t.ticketId, flags, flagReasons, severity };
  });

  const flaggedCount = tradeEvals.filter((e) => e.flags.length > 0).length;
  const hardFlagCount = tradeEvals.filter((e) => e.severity === "hard").length;
  const softFlagCount = tradeEvals.filter((e) => e.severity === "soft").length;

  // Deterministic composite risk score (0-100)
  let rawScore = 0;
  rawScore += Math.min(44, hardFlagCount * 22);
  rawScore += Math.min(28, softFlagCount * 10);
  if (consistencyBreached) rawScore += 14;
  if (tradingDaysCount < policy.minTradingDays) rawScore += 10;
  if (context.amlHoldActive) rawScore += 30;
  if (context.openBreachCount > 0) rawScore += 20;
  if (context.openRiskCaseCount > 0) rawScore += 10;
  if (context.payoutAutoHoldActive) rawScore += 8;
  if (lotOutlierRatio >= 2.5) rawScore += 8;

  const compositeRiskScore = Math.min(100, Math.max(0, Math.round(rawScore)));
  const riskTier: AuditRiskTier =
    compositeRiskScore >= 70
      ? "critical"
      : compositeRiskScore >= 45
        ? "high"
        : compositeRiskScore >= 20
          ? "medium"
          : "low";

  // 6-gate compliance eligibility checks
  const complianceGates: ComplianceGateCheck[] = [
    {
      id: "min-days",
      label: "Min Trading Days",
      status: tradingDaysCount >= policy.minTradingDays ? "pass" : "block",
      detail:
        tradingDaysCount >= policy.minTradingDays
          ? `${tradingDaysCount} / ${policy.minTradingDays} days met`
          : `${tradingDaysCount} / ${policy.minTradingDays} required days`,
    },
    {
      id: "consistency",
      label: "Single-Day Consistency",
      status: consistencyBreached ? "warning" : "pass",
      detail: consistencyBreached
        ? `${maxSingleDaySharePct}% max day (> ${policy.consistencyCapPct}% cap) · cure +$${additionalProfitNeededToCureUsd.toLocaleString()}`
        : `${maxSingleDaySharePct}% max day (<= ${policy.consistencyCapPct}% cap)`,
    },
    {
      id: "prohibited-fills",
      label: "Prohibited Execution",
      status: hardFlagCount > 0 ? "block" : softFlagCount > 0 ? "warning" : "pass",
      detail:
        hardFlagCount > 0
          ? `${hardFlagCount} hard violation(s), ${softFlagCount} soft flag(s)`
          : softFlagCount > 0
            ? `${softFlagCount} soft execution flag(s)`
            : "No rule violations detected",
    },
    {
      id: "aml-clear",
      label: "AML & Sanctions",
      status: context.amlHoldActive ? "block" : "pass",
      detail: context.amlHoldActive
        ? context.amlHoldReason || "Active AML payout hold on trader"
        : "No active AML payout holds",
      targetViewId: "aml-alerts",
    },
    {
      id: "risk-breaches",
      label: "Breaches & Risk Cases",
      status:
        context.openBreachCount > 0
          ? "block"
          : context.openRiskCaseCount > 0
            ? "warning"
            : "pass",
      detail:
        context.openBreachCount > 0 || context.openRiskCaseCount > 0
          ? `${context.openBreachCount} open breach(es), ${context.openRiskCaseCount} open risk case(s)`
          : "No open breaches or risk cases",
      targetViewId: "risk-cases",
    },
    {
      id: "global-hold",
      label: "Global Payout Auto-Hold",
      status: context.payoutAutoHoldActive ? "warning" : "pass",
      detail: context.payoutAutoHoldActive
        ? "Risk Hub Payout Auto-Hold is active"
        : "Global disbursement lane open",
      targetViewId: "risk-hub",
    },
  ];

  const hasHardComplianceBlock = complianceGates.some((g) => g.status === "block");

  // SLA calculation (deterministic fallback clock when omitted)
  const nowMs = context.referenceNowMs ?? DEFAULT_REFERENCE_NOW_MS;
  const reqMs = Date.parse(auditCase.requestedAt);
  const rawElapsedHours = Number.isFinite(reqMs)
    ? Math.max(0, (nowMs - reqMs) / 3_600_000)
    : 0;
  const slaElapsedHours = Number(rawElapsedHours.toFixed(1));
  const slaRemainingHours = Number(
    (policy.slaTargetHours - rawElapsedHours).toFixed(1),
  );
  const slaState: AuditSlaState =
    slaRemainingHours <= 0
      ? "breached"
      : slaRemainingHours <= Math.max(4, policy.slaTargetHours * 0.25)
        ? "at_risk"
        : "on_track";

  const requiresFourEyes =
    context.adjustedTraderShareUsd >= policy.fourEyesThresholdUsd;

  // Deterministic action recommendation
  let recommendedAction: PrePayoutForensicReport["recommendedAction"];
  let recommendationReason: string;

  if (hardFlagCount >= 2 || (hardFlagCount >= 1 && context.openBreachCount > 0)) {
    recommendedAction = "hard_breach";
    recommendationReason = `${hardFlagCount} hard execution violation(s) detected${
      context.openBreachCount > 0 ? " alongside open breach(es)" : ""
    } — recommend forfeiture review.`;
  } else if (flaggedCount > 0) {
    recommendedAction = "partial_deduction";
    recommendationReason = `${flaggedCount} flagged ticket(s) (${hardFlagCount} hard, ${softFlagCount} soft) — isolate violating fills and recalculate adjusted payout.`;
  } else if (tradingDaysCount < policy.minTradingDays) {
    recommendedAction = "soft_warning";
    recommendationReason = `Trader has ${tradingDaysCount}/${policy.minTradingDays} minimum trading days — hold or issue cycle extension warning.`;
  } else if (context.amlHoldActive) {
    recommendedAction = "soft_warning";
    recommendationReason =
      "Active AML hold blocks Clean Pass release — resolve compliance review first.";
  } else {
    recommendedAction = "clean_pass";
    recommendationReason =
      "All trades and compliance gates are clear — ready to route to Finance.";
  }

  return {
    totalCycleProfitUsd,
    maxSingleDayProfitUsd,
    maxSingleDaySharePct,
    consistencyBreached,
    additionalProfitNeededToCureUsd,
    dailyBuckets,
    tradeEvals,
    flaggedCount,
    hardFlagCount,
    softFlagCount,
    tradingDaysCount,
    winCount,
    lossCount,
    winRatePct,
    profitFactor,
    medianLots,
    maxLots,
    lotOutlierRatio,
    avgHoldSeconds,
    shortestHoldSeconds,
    compositeRiskScore,
    riskTier,
    complianceGates,
    hasHardComplianceBlock,
    slaElapsedHours,
    slaRemainingHours,
    slaState,
    requiresFourEyes,
    recommendedAction,
    recommendationReason,
  };
}

export function validateAuditDecision(input: {
  outcome: PrePayoutAuditCase["status"];
  deductedTicketIds: string[];
  rationale: string;
  requiresFourEyes: boolean;
  hasSupervisorSignoff: boolean;
  amlHoldActive: boolean;
  payoutAutoHoldActive: boolean;
}): string | null {
  const trimmed = input.rationale.trim();

  if (input.outcome === "partial_deduction" && input.deductedTicketIds.length === 0) {
    return "Select at least one ticket to deduct before issuing a Partial Profit Deduction.";
  }

  if (
    input.outcome === "partial_deduction" ||
    input.outcome === "soft_warning" ||
    input.outcome === "hard_breach"
  ) {
    if (trimmed.length < 8) {
      return "Provide an audit rationale of at least 8 characters for this decision.";
    }
  }

  if (input.outcome === "clean_pass" && input.amlHoldActive) {
    return "Cannot approve Clean Pass while an active AML payout hold is on this trader.";
  }

  if (input.outcome === "clean_pass" && input.payoutAutoHoldActive && trimmed.length < 12) {
    return "Global Payout Auto-Hold is active; provide a >= 12-character supervisor override rationale.";
  }

  if (
    (input.outcome === "clean_pass" || input.outcome === "partial_deduction") &&
    input.requiresFourEyes &&
    !input.hasSupervisorSignoff
  ) {
    return "Four-Eyes supervisor sign-off is required before releasing payouts above the threshold.";
  }

  return null;
}

function fmtUsd(value: number, currency: string): string {
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${value < 0 ? "-" : ""}${currency} ${abs}`;
}

export function buildTraderDeductionStatementText(
  auditCase: PrePayoutAuditCase,
  splitCalc: DeductionSplitCalculation,
  report: PrePayoutForensicReport,
  currency = "USD",
): string {
  const evalByTicket = new Map(report.tradeEvals.map((e) => [e.ticketId, e]));
  const deductedSet = new Set(auditCase.deductedTicketIds);

  const lines: string[] = [
    `=== PRE-PAYOUT AUDIT STATEMENT ===`,
    `Reference: ${auditCase.payoutRef}`,
    `Trader: ${auditCase.traderName} (${auditCase.traderId})`,
    `Account: ${auditCase.accountId} · ${auditCase.programName}`,
    `Status: ${auditCase.status.replace(/_/g, " ").toUpperCase()}`,
    `Risk Score: ${report.compositeRiskScore}/100 (${report.riskTier.toUpperCase()})`,
    ``,
    `--- Financial Summary ---`,
    `Gross Cycle Profit:       ${fmtUsd(splitCalc.grossCycleProfitUsd, currency)}`,
    `Deducted Rule Violations: -${fmtUsd(splitCalc.deductedPnlUsd, currency)} (${auditCase.deductedTicketIds.length} ticket(s))`,
    `Adjusted Net Profit:      ${fmtUsd(splitCalc.adjustedNetProfitUsd, currency)}`,
    `Trader Payout (${splitCalc.profitSplitPct}%):      ${fmtUsd(splitCalc.traderShareUsd, currency)}`,
    `Firm Share:               ${fmtUsd(splitCalc.firmShareUsd, currency)}`,
    `Adjusted Funded Balance:  ${fmtUsd(splitCalc.adjustedFundedBalanceUsd, currency)}`,
    ``,
    `--- Itemized Trades ---`,
  ];

  for (const t of auditCase.trades) {
    const ev = evalByTicket.get(t.ticketId);
    const deducted = deductedSet.has(t.ticketId);
    const flagText =
      ev && ev.flags.length > 0 ? ev.flags.join(", ") : "CLEAN";
    lines.push(
      `[${deducted ? "DEDUCTED" : "KEPT    "}] ${t.ticketId} ${t.symbol} ${t.side} ${t.lots.toFixed(2)}L | ${t.durationSeconds}s | ${fmtUsd(t.pnlUsd, currency)} | ${flagText}`,
    );
  }

  if (report.consistencyBreached) {
    lines.push(
      ``,
      `Note: Max single-day share is ${report.maxSingleDaySharePct}%. Additional profit needed to cure consistency: ${fmtUsd(report.additionalProfitNeededToCureUsd, currency)}.`,
    );
  }

  if (auditCase.decisionNote) {
    lines.push(``, `Operator Note: ${auditCase.decisionNote}`);
  }

  return lines.join("\n");
}

export function buildPrePayoutAuditCsvRows(
  auditCase: PrePayoutAuditCase,
  splitCalc: DeductionSplitCalculation,
  report: PrePayoutForensicReport,
): Record<string, string | number>[] {
  const evalByTicket = new Map(report.tradeEvals.map((e) => [e.ticketId, e]));
  const deductedSet = new Set(auditCase.deductedTicketIds);

  return auditCase.trades.map((t) => {
    const ev = evalByTicket.get(t.ticketId);
    return {
      payoutRef: auditCase.payoutRef,
      trader: auditCase.traderName,
      accountId: auditCase.accountId,
      program: auditCase.programName,
      ticketId: t.ticketId,
      symbol: t.symbol,
      side: t.side,
      lots: t.lots,
      prevLots: t.prevLots ?? "",
      tradingDay: t.tradingDay,
      durationSec: t.durationSeconds,
      marginUsedPct: t.marginUsedPct,
      pnlUsd: t.pnlUsd,
      severity: ev?.severity ?? "clean",
      flags: ev && ev.flags.length > 0 ? ev.flags.join(" | ") : "CLEAN",
      reasons: ev && ev.flagReasons.length > 0 ? ev.flagReasons.join(" ") : "",
      deducted: deductedSet.has(t.ticketId) ? "YES" : "NO",
      compositeRiskScore: report.compositeRiskScore,
      riskTier: report.riskTier,
      maxSingleDaySharePct: report.maxSingleDaySharePct,
      consistencyCureUsd: report.additionalProfitNeededToCureUsd,
      grossCycleProfitUsd: splitCalc.grossCycleProfitUsd,
      deductedPnlUsd: splitCalc.deductedPnlUsd,
      adjustedTraderPayoutUsd: splitCalc.traderShareUsd,
      adjustedFundedBalanceUsd: splitCalc.adjustedFundedBalanceUsd,
    };
  });
}
