export type PayoutSummaryStatus =
  | "eligible"
  | "ready"
  | "blocked"
  | "pending"
  | "processing"
  | "paid"
  | "warning";

export interface PayoutBlocker {
  id: string;
  label: string;
  detail?: string;
  href?: string;
  severity?: "hard" | "soft" | "warn";
}

export interface PayoutRuleItem {
  id: string;
  label: string;
  passed: boolean;
  value?: string;
  target?: string;
  detail?: string;
}

export interface PayoutCriterion {
  id: string;
  key: string;
  label: string;
  title: string;
  met: boolean;
  passed: boolean;
  ok: boolean;
  status: "met" | "passed" | "pending" | "failed" | "warning";
  current: string;
  value: string;
  target: string;
  required: string;
  detail: string;
  reason?: string;
  href?: string;
}

export interface BuildPayoutCriteriaInput {
  tradingDays?: number;
  minTradingDays?: number;
  profit?: number;
  profitUsd?: number;
  netProfit?: number;
  withdrawableUsd?: number;
  minPayoutUsd?: number;
  consistencyPct?: number;
  bestDayPct?: number;
  maxConsistencyPct?: number;
  dailyLossPct?: number;
  maxDailyLossPct?: number;
  drawdownPct?: number;
  maxDrawdownPct?: number;
  openPositions?: number;
  kycApproved?: boolean;
  kycVerified?: boolean;
  kycStatus?: string;
  agreementSigned?: boolean;
  breached?: boolean;
  violationsCount?: number;
  violations?: readonly unknown[];
  rules?: readonly unknown[];
}

export type PayoutGateItem = PayoutRuleItem;
export type PayoutGateRule = PayoutRuleItem;
export type ComplianceRule = PayoutRuleItem;

export interface PayoutSummaryMetric {
  id: string;
  label: string;
  value: string;
  sublabel?: string;
  tone?: "positive" | "warning" | "negative" | "neutral";
}

export interface PayoutSlaState {
  targetHours: number;
  elapsedHours?: number;
  status: "on-track" | "at-risk" | "met" | "breached";
  label?: string;
}

export interface PayoutSummary {
  accountId?: string;
  status: PayoutSummaryStatus;
  eligible: boolean;
  withdrawableUsd: number;
  profitSplitPct: number;
  nextWindowLabel?: string;
  nextPayoutDate?: string;
  blockers: PayoutBlocker[];
  rules?: PayoutRuleItem[];
  criteria?: PayoutCriterion[];
  metrics?: PayoutSummaryMetric[];
  sla?: PayoutSlaState;
}

export type PayoutSummaryData = PayoutSummary;
export type PayoutSummaryState = PayoutSummary;
export type PayoutSummaryValues = PayoutSummary;
export type PayoutProgress = PayoutSummary;
export type PayoutSnapshot = PayoutSummary;
export type PayoutReadiness = PayoutSummary;
export type PayoutEligibility = PayoutSummary;
export type PayoutSummaryItem = PayoutSummaryMetric;

export function formatUsdAmount(amount: number): string {
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readNum(rec: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === "number" && Number.isFinite(val)) return val;
  }
  return undefined;
}

function readBool(rec: Record<string, unknown>, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === "boolean") return val;
  }
  return undefined;
}

function makeCriterion(params: {
  id: string;
  label: string;
  met: boolean;
  current: string;
  target: string;
  detail: string;
  warn?: boolean;
  href?: string;
}): PayoutCriterion {
  const status: PayoutCriterion["status"] = params.met
    ? "met"
    : params.warn
      ? "warning"
      : "pending";
  return {
    id: params.id,
    key: params.id,
    label: params.label,
    title: params.label,
    met: params.met,
    passed: params.met,
    ok: params.met,
    status,
    current: params.current,
    value: params.current,
    target: params.target,
    required: params.target,
    detail: params.detail,
    reason: params.met ? undefined : params.detail,
    href: params.href,
  };
}

/**
 * Builds the canonical list of payout eligibility criteria from an account,
 * compliance snapshot, or arbitrary status record.
 */
export function buildPayoutCriteria(
  input?: BuildPayoutCriteriaInput | unknown,
  ...extra: readonly unknown[]
): PayoutCriterion[] {
  const rec: Record<string, unknown> = isRecord(input)
    ? input
    : extra.find(isRecord) ?? {};

  const profitUsd =
    readNum(rec, ["withdrawableUsd", "netProfit", "profitUsd", "profit", "realizedPnl"]) ?? 0;
  const minPayoutUsd = readNum(rec, ["minPayoutUsd", "minProfitUsd"]) ?? 100;

  const tradingDays = readNum(rec, ["tradingDays", "activeDays", "completedDays"]) ?? 0;
  const minTradingDays = readNum(rec, ["minTradingDays", "requiredTradingDays"]) ?? 5;

  const consistencyPct = readNum(rec, ["consistencyPct", "bestDayPct", "bestDaySharePct"]);
  const maxConsistencyPct = readNum(rec, ["maxConsistencyPct", "consistencyCapPct"]) ?? 45;

  const violationsArr = Array.isArray(rec.violations) ? rec.violations : [];
  const violationsCount =
    readNum(rec, ["violationsCount", "breachCount"]) ?? violationsArr.length;
  const breached = readBool(rec, ["breached", "hasBreach", "violated"]) ?? violationsCount > 0;

  const openPositions = readNum(rec, ["openPositions", "openPositionsCount"]) ?? 0;

  const kycStatus = typeof rec.kycStatus === "string" ? rec.kycStatus.toLowerCase() : undefined;
  const kycApproved =
    readBool(rec, ["kycApproved", "kycVerified", "isKycVerified"]) ??
    (kycStatus ? kycStatus === "approved" || kycStatus === "verified" : true);

  const profitMet = profitUsd >= minPayoutUsd;
  const daysMet = tradingDays >= minTradingDays;
  const consistencyMet =
    consistencyPct === undefined ? true : consistencyPct <= maxConsistencyPct;
  const complianceMet = !breached;
  const flatMet = openPositions === 0;

  return [
    makeCriterion({
      id: "min-profit",
      label: "Minimum Withdrawable Profit",
      met: profitMet,
      current: formatUsdAmount(profitUsd),
      target: `>= ${formatUsdAmount(minPayoutUsd)}`,
      detail: profitMet
        ? `Available profit (${formatUsdAmount(profitUsd)}) meets the ${formatUsdAmount(minPayoutUsd)} payout floor.`
        : `Generate at least ${formatUsdAmount(Math.max(0, minPayoutUsd - profitUsd))} more realized profit.`,
      href: "/payout-request",
    }),
    makeCriterion({
      id: "min-trading-days",
      label: "Minimum Trading Days",
      met: daysMet,
      current: `${tradingDays} / ${minTradingDays} days`,
      target: `${minTradingDays} days`,
      detail: daysMet
        ? `Completed ${tradingDays} qualifying trading days.`
        : `Complete ${Math.max(0, minTradingDays - tradingDays)} additional qualifying trading day(s).`,
      href: "/objectives",
    }),
    makeCriterion({
      id: "consistency",
      label: "Best-Day Consistency Cap",
      met: consistencyMet,
      current: consistencyPct !== undefined ? `${consistencyPct.toFixed(1)}%` : "Within cap",
      target: `<= ${maxConsistencyPct}%`,
      detail: consistencyMet
        ? "Best single trading day stays within the consistency threshold."
        : `Best trading day (${consistencyPct?.toFixed(1)}%) exceeds the ${maxConsistencyPct}% cap.`,
      warn: !consistencyMet,
      href: "/performance-analytics",
    }),
    makeCriterion({
      id: "compliance-clean",
      label: "Zero Active Rule Breaches",
      met: complianceMet,
      current: complianceMet ? "Clean" : `${Math.max(1, violationsCount)} violation(s)`,
      target: "0 breaches",
      detail: complianceMet
        ? "Account passes all daily loss, drawdown, and execution compliance rules."
        : "Resolve active compliance flags or risk desk review before disbursement.",
      warn: !complianceMet,
      href: "/risk-dashboard",
    }),
    makeCriterion({
      id: "flat-and-kyc",
      label: "Flat Positions & Verified KYC",
      met: flatMet && kycApproved,
      current: `${flatMet ? "Flat" : `${openPositions} open`} · ${kycApproved ? "KYC Verified" : "KYC Pending"}`,
      target: "0 open · KYC Approved",
      detail:
        flatMet && kycApproved
          ? "All positions are closed and identity verification is approved."
          : !kycApproved
            ? "Complete KYC identity verification to unlock profit-split disbursements."
            : `Close ${openPositions} open position(s) before requesting payout.`,
      href: !kycApproved ? "/verification" : "/trading-positions",
    }),
  ];
}

export function derivePayoutSummary(input: Partial<PayoutSummary>): PayoutSummary {
  const blockers = input.blockers ?? [];
  const withdrawableUsd = input.withdrawableUsd ?? 0;
  const eligible = input.eligible ?? (blockers.length === 0 && withdrawableUsd > 0);
  const status: PayoutSummaryStatus =
    input.status ?? (eligible ? "eligible" : blockers.length > 0 ? "blocked" : "pending");
  return {
    accountId: input.accountId,
    status,
    eligible,
    withdrawableUsd,
    profitSplitPct: input.profitSplitPct ?? 80,
    nextWindowLabel: input.nextWindowLabel ?? "Next payout window open",
    nextPayoutDate: input.nextPayoutDate,
    blockers,
    rules: input.rules ?? [],
    criteria: input.criteria,
    metrics: input.metrics ?? [],
    sla: input.sla,
  };
}

export function formatPayoutSummary(summary: PayoutSummary): string {
  const formatted = formatUsdAmount(summary.withdrawableUsd);
  if (summary.eligible) {
    return `${formatted} eligible (${summary.profitSplitPct}% split)`;
  }
  const blockerCount = summary.blockers.length;
  return blockerCount > 0
    ? `${formatted} held — ${blockerCount} compliance check${blockerCount === 1 ? "" : "s"} pending`
    : `${formatted} pending window`;
}
