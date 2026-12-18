/**
 * Prop Firm Admin — Pure Domain Logic for Trader-Management Desks & Consoles
 *
 * Zero DOM / browser / React dependencies so every formula is unit-tested
 * deterministically in Node/Vitest.
 */

/* -------------------------------------------------------------------------- */
/* 1. Pre-Payout Trading Behavior Audit & Profit-Deduction Engine             */
/* -------------------------------------------------------------------------- */

export type RuleFlagKind =
  | "consistency_gt_30"
  | "news_window_2m"
  | "martingale_doubling"
  | "tick_scalp_lt_30s"
  | "all_in_gambling";

export interface PayoutCycleTrade {
  ticketId: string;
  symbol: string;
  side: "BUY" | "SELL";
  lots: number;
  prevLots?: number;
  openTimeUtc: string;
  closeTimeUtc: string;
  durationSeconds: number;
  pnlUsd: number;
  tradingDay: string;
  secondsFromHighImpactNews?: number;
  marginUsedPct: number;
}

export interface FlaggedTradeEvaluation {
  ticketId: string;
  flags: RuleFlagKind[];
  flagReasons: string[];
  severity: "clean" | "soft" | "hard";
}

export interface CycleAuditSummary {
  totalCycleProfitUsd: number;
  maxSingleDayProfitUsd: number;
  maxSingleDaySharePct: number;
  consistencyBreached: boolean;
  flaggedTrades: FlaggedTradeEvaluation[];
  flaggedCount: number;
  recommendedAction: "clean_pass" | "partial_deduction" | "soft_warning" | "hard_breach";
}

export function scorePrePayoutCycleTrades(
  trades: PayoutCycleTrade[],
  consistencyCapPct = 30,
): CycleAuditSummary {
  const totalCycleProfitUsd = Number(
    trades.reduce((sum, t) => sum + t.pnlUsd, 0).toFixed(2),
  );

  // Aggregate daily net profit to test >30% single-day consistency rule
  const byDay = new Map<string, number>();
  for (const t of trades) {
    byDay.set(t.tradingDay, (byDay.get(t.tradingDay) ?? 0) + t.pnlUsd);
  }
  let maxSingleDayProfitUsd = 0;
  let maxDayKey = "";
  for (const [day, pnl] of byDay.entries()) {
    if (pnl > maxSingleDayProfitUsd) {
      maxSingleDayProfitUsd = pnl;
      maxDayKey = day;
    }
  }
  maxSingleDayProfitUsd = Number(maxSingleDayProfitUsd.toFixed(2));
  const maxSingleDaySharePct =
    totalCycleProfitUsd > 0
      ? Number(((maxSingleDayProfitUsd / totalCycleProfitUsd) * 100).toFixed(1))
      : 0;
  const consistencyBreached =
    totalCycleProfitUsd > 0 && maxSingleDaySharePct > consistencyCapPct;

  const flaggedTrades: FlaggedTradeEvaluation[] = trades.map((t) => {
    const flags: RuleFlagKind[] = [];
    const flagReasons: string[] = [];

    if (
      t.secondsFromHighImpactNews !== undefined &&
      Math.abs(t.secondsFromHighImpactNews) <= 120
    ) {
      flags.push("news_window_2m");
      flagReasons.push(
        `Filled ${Math.abs(t.secondsFromHighImpactNews)}s from red-folder news (<=120s embargo).`,
      );
    }
    if (t.prevLots && t.prevLots > 0 && t.lots >= t.prevLots * 2) {
      flags.push("martingale_doubling");
      flagReasons.push(
        `Lot size jumped ${t.prevLots.toFixed(2)}L -> ${t.lots.toFixed(2)}L (>=2.0x martingale).`,
      );
    }
    if (t.durationSeconds < 30 && t.pnlUsd > 0) {
      flags.push("tick_scalp_lt_30s");
      flagReasons.push(`Profitable fill held ${t.durationSeconds}s (<30s tick-scalp rule).`);
    }
    if (t.marginUsedPct >= 75) {
      flags.push("all_in_gambling");
      flagReasons.push(`Used ${t.marginUsedPct.toFixed(0)}% of free margin on single trade.`);
    }
    if (consistencyBreached && t.tradingDay === maxDayKey && t.pnlUsd > 0) {
      flags.push("consistency_gt_30");
      flagReasons.push(
        `Day ${t.tradingDay} accounts for ${maxSingleDaySharePct}% of cycle profit (>${consistencyCapPct}% cap).`,
      );
    }

    const hardFlags: RuleFlagKind[] = ["martingale_doubling", "all_in_gambling"];
    const severity: FlaggedTradeEvaluation["severity"] =
      flags.length === 0
        ? "clean"
        : flags.some((f) => hardFlags.includes(f))
          ? "hard"
          : "soft";

    return { ticketId: t.ticketId, flags, flagReasons, severity };
  });

  const flaggedCount = flaggedTrades.filter((f) => f.flags.length > 0).length;
  const hasHard = flaggedTrades.some((f) => f.severity === "hard");
  const recommendedAction: CycleAuditSummary["recommendedAction"] =
    flaggedCount === 0
      ? "clean_pass"
      : hasHard && flaggedCount >= 2
        ? "hard_breach"
        : flaggedCount > 0
          ? "partial_deduction"
          : "soft_warning";

  return {
    totalCycleProfitUsd,
    maxSingleDayProfitUsd,
    maxSingleDaySharePct,
    consistencyBreached,
    flaggedTrades,
    flaggedCount,
    recommendedAction,
  };
}

export interface DeductionSplitCalculation {
  grossCycleProfitUsd: number;
  deductedPnlUsd: number;
  adjustedNetProfitUsd: number;
  profitSplitPct: number;
  traderShareUsd: number;
  firmShareUsd: number;
  adjustedFundedBalanceUsd: number;
}

export function computeDeductedPayoutSplit(input: {
  startingBalanceUsd: number;
  trades: PayoutCycleTrade[];
  deductedTicketIds: string[];
  profitSplitPct: number;
}): DeductionSplitCalculation {
  const deductedSet = new Set(input.deductedTicketIds);
  const grossCycleProfitUsd = Number(
    input.trades.reduce((s, t) => s + t.pnlUsd, 0).toFixed(2),
  );
  const deductedPnlUsd = Number(
    input.trades
      .filter((t) => deductedSet.has(t.ticketId))
      .reduce((s, t) => s + Math.max(0, t.pnlUsd), 0)
      .toFixed(2),
  );
  const adjustedNetProfitUsd = Number(
    Math.max(0, grossCycleProfitUsd - deductedPnlUsd).toFixed(2),
  );
  const traderShareUsd = Number(
    ((adjustedNetProfitUsd * input.profitSplitPct) / 100).toFixed(2),
  );
  const firmShareUsd = Number((adjustedNetProfitUsd - traderShareUsd).toFixed(2));
  const adjustedFundedBalanceUsd = Number(
    (input.startingBalanceUsd + adjustedNetProfitUsd - traderShareUsd).toFixed(2),
  );

  return {
    grossCycleProfitUsd,
    deductedPnlUsd,
    adjustedNetProfitUsd,
    profitSplitPct: input.profitSplitPct,
    traderShareUsd,
    firmShareUsd,
    adjustedFundedBalanceUsd,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Tick-Level Slippage Forensics Evaluator                                 */
/* -------------------------------------------------------------------------- */

export interface SlippageEvaluationInput {
  symbol: string;
  side: "BUY" | "SELL";
  lots: number;
  requestedPrice: number;
  executedPrice: number;
  lpReferencePrice: number;
  pipSize: number;
  pipValuePerLotUsd: number;
}

export interface SlippageEvaluationResult {
  slippagePips: number;
  lpDeviationPips: number;
  adverseUsd: number;
  lpVerifiedFair: boolean;
  recommendedRefundUsd: number;
}

export function evaluateSlippageDispute(
  input: SlippageEvaluationInput,
): SlippageEvaluationResult {
  const dir = input.side === "BUY" ? 1 : -1;
  // Positive adverse difference means worse fill for the trader
  const rawSlip = (input.executedPrice - input.requestedPrice) * dir;
  const rawLpDev = (input.executedPrice - input.lpReferencePrice) * dir;
  const slippagePips = Number((rawSlip / input.pipSize).toFixed(1));
  const lpDeviationPips = Number((rawLpDev / input.pipSize).toFixed(1));
  const adverseUsd = Number(
    Math.max(0, slippagePips * input.pipValuePerLotUsd * input.lots).toFixed(2),
  );
  // If execution deviated > 1.5 pips worse than reference LP quote, refund the excess
  const lpVerifiedFair = lpDeviationPips <= 1.5;
  const refundablePips = Math.max(0, lpDeviationPips - 0.5);
  const recommendedRefundUsd = lpVerifiedFair
    ? 0
    : Number((refundablePips * input.pipValuePerLotUsd * input.lots).toFixed(2));

  return {
    slippagePips,
    lpDeviationPips,
    adverseUsd,
    lpVerifiedFair,
    recommendedRefundUsd,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Near-Breach Radar Ranking Engine                                        */
/* -------------------------------------------------------------------------- */

export interface NearBreachCandidate {
  accountId: string;
  traderName: string;
  accountSizeUsd: number;
  dailyLossUsedPct: number;
  dailyLossLimitPct: number;
  maxDdUsedPct: number;
  maxDdLimitPct: number;
  floatingPnlUsd: number;
  routingMode: "B-Book" | "A-Book";
  flattenOnly: boolean;
}

export interface RankedNearBreach extends NearBreachCandidate {
  dailyHeadroomPct: number;
  maxDdHeadroomPct: number;
  tightestHeadroomPct: number;
  urgency: "critical" | "warning" | "watch";
}

export function rankNearBreachAccounts(
  candidates: NearBreachCandidate[],
): RankedNearBreach[] {
  return candidates
    .map((c) => {
      const dailyHeadroomPct = Number(
        Math.max(0, c.dailyLossLimitPct - c.dailyLossUsedPct).toFixed(2),
      );
      const maxDdHeadroomPct = Number(
        Math.max(0, c.maxDdLimitPct - c.maxDdUsedPct).toFixed(2),
      );
      const tightestHeadroomPct = Math.min(dailyHeadroomPct, maxDdHeadroomPct);
      const urgency: RankedNearBreach["urgency"] =
        tightestHeadroomPct <= 0.6
          ? "critical"
          : tightestHeadroomPct <= 1.2
            ? "warning"
            : "watch";
      return {
        ...c,
        dailyHeadroomPct,
        maxDdHeadroomPct,
        tightestHeadroomPct,
        urgency,
      };
    })
    .sort((a, b) => {
      if (a.tightestHeadroomPct !== b.tightestHeadroomPct) {
        return a.tightestHeadroomPct - b.tightestHeadroomPct;
      }
      return b.accountSizeUsd - a.accountSizeUsd;
    });
}

/* -------------------------------------------------------------------------- */
/* 4. 30-Day Inactivity & Dormancy Classifier                                 */
/* -------------------------------------------------------------------------- */

export type InactivityStage =
  | "active"
  | "day_21_warn"
  | "day_27_urgent"
  | "day_29_final"
  | "day_30_breach_ready"
  | "grace_extended";

export function evaluateInactivityStage(
  daysSinceLastTrade: number,
  graceExtensionDays = 0,
): { stage: InactivityStage; daysRemaining: number; breachEligible: boolean } {
  const effectiveThreshold = 30 + Math.max(0, graceExtensionDays);
  const daysRemaining = Math.max(0, effectiveThreshold - daysSinceLastTrade);
  if (graceExtensionDays > 0 && daysSinceLastTrade < effectiveThreshold) {
    return { stage: "grace_extended", daysRemaining, breachEligible: false };
  }
  if (daysSinceLastTrade >= effectiveThreshold) {
    return { stage: "day_30_breach_ready", daysRemaining: 0, breachEligible: true };
  }
  if (daysSinceLastTrade >= 29) {
    return { stage: "day_29_final", daysRemaining, breachEligible: false };
  }
  if (daysSinceLastTrade >= 27) {
    return { stage: "day_27_urgent", daysRemaining, breachEligible: false };
  }
  if (daysSinceLastTrade >= 21) {
    return { stage: "day_21_warn", daysRemaining, breachEligible: false };
  }
  return { stage: "active", daysRemaining, breachEligible: false };
}

/* -------------------------------------------------------------------------- */
/* 5. Outage Window Trade & Claim Matcher                                     */
/* -------------------------------------------------------------------------- */

export interface OutageClaimItem {
  claimId: string;
  accountId: string;
  traderName: string;
  serverCluster: string;
  fillTimestampIso: string;
  claimedLossUsd: number;
  breachTriggered: boolean;
  status: "pending" | "credited" | "reversed" | "rejected";
}

export function matchOutageAffectedTrades(
  claims: OutageClaimItem[],
  window: { serverCluster: string; startIso: string; endIso: string },
): {
  matched: OutageClaimItem[];
  totalReimbursementUsd: number;
  breachReversalsNeeded: number;
} {
  const startMs = new Date(window.startIso).getTime();
  const endMs = new Date(window.endIso).getTime();
  const matched = claims.filter((c) => {
    if (window.serverCluster !== "ALL" && c.serverCluster !== window.serverCluster) {
      return false;
    }
    const ts = new Date(c.fillTimestampIso).getTime();
    return Number.isFinite(ts) && ts >= startMs && ts <= endMs;
  });
  const totalReimbursementUsd = Number(
    matched.reduce((s, c) => s + c.claimedLossUsd, 0).toFixed(2),
  );
  const breachReversalsNeeded = matched.filter((c) => c.breachTriggered).length;
  return { matched, totalReimbursementUsd, breachReversalsNeeded };
}

/* -------------------------------------------------------------------------- */
/* 6. Tax Form & Contract Compliance Evaluator                                */
/* -------------------------------------------------------------------------- */

export interface TaxComplianceInput {
  formType: "W-9" | "W-8BEN" | "W-8BEN-E";
  signedAtIso: string;
  tinMatched: boolean;
  ytdPayoutsUsd: number;
  nowIso?: string;
}

export interface TaxComplianceResult {
  expired: boolean;
  expiringSoon: boolean;
  daysUntilExpiry: number | null;
  requires1099Nec: boolean;
  complianceStatus: "compliant" | "action_required" | "expiring_soon";
}

export function evaluateTaxFormCompliance(
  input: TaxComplianceInput,
): TaxComplianceResult {
  const nowMs = new Date(input.nowIso ?? "2026-12-18T00:00:00.000Z").getTime();
  const signedDate = new Date(input.signedAtIso);
  const requires1099Nec = input.formType === "W-9" && input.ytdPayoutsUsd >= 600;

  // IRS W-8BEN expires on Dec 31 of the third succeeding calendar year
  let daysUntilExpiry: number | null = null;
  let expired = false;
  let expiringSoon = false;
  if (input.formType === "W-8BEN" || input.formType === "W-8BEN-E") {
    const expiryYear = signedDate.getUTCFullYear() + 3;
    const expiryMs = Date.UTC(expiryYear, 11, 31, 23, 59, 59);
    daysUntilExpiry = Math.ceil((expiryMs - nowMs) / (1000 * 60 * 60 * 24));
    expired = daysUntilExpiry <= 0;
    expiringSoon = !expired && daysUntilExpiry <= 60;
  }

  const complianceStatus: TaxComplianceResult["complianceStatus"] =
    !input.tinMatched || expired
      ? "action_required"
      : expiringSoon
        ? "expiring_soon"
        : "compliant";

  return {
    expired,
    expiringSoon,
    daysUntilExpiry,
    requires1099Nec,
    complianceStatus,
  };
}

/* -------------------------------------------------------------------------- */
/* 7. VIP LTV vs. Payout Ratio & Program Model Unit Economics                 */
/* -------------------------------------------------------------------------- */

export function computeVipLtvMetrics(input: {
  challengeFeesPaidUsd: number;
  addonFeesPaidUsd: number;
  totalPayoutsUsd: number;
  aBookNetPnlUsd: number;
}): {
  grossFeesUsd: number;
  payoutRatioPct: number;
  netFirmContributionUsd: number;
  tier: "Diamond Whale" | "Platinum VIP" | "Gold Funded";
} {
  const grossFeesUsd = Number((input.challengeFeesPaidUsd + input.addonFeesPaidUsd).toFixed(2));
  const payoutRatioPct =
    grossFeesUsd > 0 ? Number(((input.totalPayoutsUsd / grossFeesUsd) * 100).toFixed(1)) : 0;
  const netFirmContributionUsd = Number(
    (grossFeesUsd + input.aBookNetPnlUsd - input.totalPayoutsUsd).toFixed(2),
  );
  const tier =
    input.totalPayoutsUsd >= 50_000 || grossFeesUsd >= 12_000
      ? "Diamond Whale"
      : input.totalPayoutsUsd >= 20_000 || grossFeesUsd >= 6_000
        ? "Platinum VIP"
        : "Gold Funded";

  return { grossFeesUsd, payoutRatioPct, netFirmContributionUsd, tier };
}

export interface ProgramModelEconomicsInput {
  modelType: "instant_funding" | "pay_after_pass" | "three_step_bootcamp" | "free_14d_trial";
  upfrontFeeUsd: number;
  deferredActivationFeeUsd: number;
  monthlyLeadsOrStarts: number;
  passOrConversionRatePct: number;
  expectedPayoutCostPerPassUsd: number;
}

export function calculateProgramModelEconomics(input: ProgramModelEconomicsInput): {
  projectedStarts: number;
  projectedConversions: number;
  grossMonthlyRevenueUsd: number;
  projectedPayoutLiabilityUsd: number;
  netMonthlyMarginUsd: number;
} {
  const projectedStarts = Math.max(0, Math.round(input.monthlyLeadsOrStarts));
  const projectedConversions = Math.round(
    projectedStarts * (input.passOrConversionRatePct / 100),
  );
  const upfrontRev = projectedStarts * input.upfrontFeeUsd;
  const deferredRev = projectedConversions * input.deferredActivationFeeUsd;
  const grossMonthlyRevenueUsd = Number((upfrontRev + deferredRev).toFixed(2));
  const projectedPayoutLiabilityUsd = Number(
    (projectedConversions * input.expectedPayoutCostPerPassUsd).toFixed(2),
  );
  const netMonthlyMarginUsd = Number(
    (grossMonthlyRevenueUsd - projectedPayoutLiabilityUsd).toFixed(2),
  );
  return {
    projectedStarts,
    projectedConversions,
    grossMonthlyRevenueUsd,
    projectedPayoutLiabilityUsd,
    netMonthlyMarginUsd,
  };
}
