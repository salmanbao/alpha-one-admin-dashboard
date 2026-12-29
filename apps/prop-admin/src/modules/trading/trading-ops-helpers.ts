/**
 * Pure domain helpers and validation guards shared across the Prop Firm Admin
 * Trading Operations module (orders, provisioning, instrument specs, fleet ops,
 * copy-mirroring, and prediction markets).
 */

export interface InstrumentSpecInput {
  group: string;
  instruments: string;
  spreadMarkupPips: number;
  commissionPerLotUsd: number;
  maxLotCap: number;
  swapFreeAdminFeeUsd: number;
  newsEmbargoMins: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateInstrumentSpecDraft(spec: InstrumentSpecInput): ValidationResult {
  const errors: string[] = [];
  if (!spec.group.trim()) errors.push("Symbol group name is required.");
  if (!spec.instruments.trim()) errors.push("At least one instrument symbol is required.");
  if (!Number.isFinite(spec.spreadMarkupPips) || spec.spreadMarkupPips < 0 || spec.spreadMarkupPips > 50) {
    errors.push("Spread markup must be between 0 and 50 pips.");
  }
  if (!Number.isFinite(spec.commissionPerLotUsd) || spec.commissionPerLotUsd < 0 || spec.commissionPerLotUsd > 100) {
    errors.push("Commission per lot must be between $0 and $100.");
  }
  if (!Number.isFinite(spec.maxLotCap) || spec.maxLotCap <= 0 || spec.maxLotCap > 500) {
    errors.push("Max lot cap must be greater than 0 and at most 500 lots.");
  }
  if (!Number.isFinite(spec.swapFreeAdminFeeUsd) || spec.swapFreeAdminFeeUsd < 0 || spec.swapFreeAdminFeeUsd > 100) {
    errors.push("Swap-free admin fee must be between $0 and $100/lot.");
  }
  if (!Number.isFinite(spec.newsEmbargoMins) || spec.newsEmbargoMins < 0 || spec.newsEmbargoMins > 60) {
    errors.push("News embargo window must be between 0 and 60 minutes.");
  }
  return { valid: errors.length === 0, errors };
}

export function bumpSpecVersion(current: string): string {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(current.trim());
  if (!match) return "v4.12.1";
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]) + 1;
  return `v${major}.${minor}.${patch}`;
}

export interface OrderLike {
  status: "paid" | "pending" | "refunded" | "failed" | "cancelled";
  amount: number;
  provisioned: boolean;
}

export interface OrderReconciliationSummary {
  totalCount: number;
  paidCount: number;
  pendingCount: number;
  refundedCount: number;
  failedCount: number;
  cancelledCount: number;
  unprovisionedPaidCount: number;
  netPaidRevenue: number;
}

export function computeOrderReconciliationStats(orders: readonly OrderLike[]): OrderReconciliationSummary {
  let paidCount = 0;
  let pendingCount = 0;
  let refundedCount = 0;
  let failedCount = 0;
  let cancelledCount = 0;
  let unprovisionedPaidCount = 0;
  let netPaidRevenue = 0;

  for (const o of orders) {
    if (o.status === "paid") {
      paidCount += 1;
      netPaidRevenue += o.amount;
      if (!o.provisioned) unprovisionedPaidCount += 1;
    } else if (o.status === "pending") {
      pendingCount += 1;
    } else if (o.status === "refunded") {
      refundedCount += 1;
    } else if (o.status === "failed") {
      failedCount += 1;
    } else if (o.status === "cancelled") {
      cancelledCount += 1;
    }
  }

  return {
    totalCount: orders.length,
    paidCount,
    pendingCount,
    refundedCount,
    failedCount,
    cancelledCount,
    unprovisionedPaidCount,
    netPaidRevenue,
  };
}

export interface FourEyesCheckInput {
  requestedBy: string;
  currentOperator: string;
  secondApproverName?: string;
}

export interface FourEyesCheckResult {
  canApprove: boolean;
  isSelfApproval: boolean;
  approverLabel: string;
  reason?: string;
}

export function evaluateFourEyesBatchEligibility(input: FourEyesCheckInput): FourEyesCheckResult {
  const req = input.requestedBy.trim().toLowerCase();
  const cur = input.currentOperator.trim().toLowerCase();
  const isSelfApproval = Boolean(req && cur && req === cur);
  if (!isSelfApproval) {
    return {
      canApprove: true,
      isSelfApproval: false,
      approverLabel: input.currentOperator.trim() || "Secondary Reviewer",
    };
  }
  const second = (input.secondApproverName ?? "").trim();
  if (!second) {
    return {
      canApprove: false,
      isSelfApproval: true,
      approverLabel: "",
      reason: "Four-eyes policy blocks self-approval. Enter a distinct secondary reviewer to co-sign.",
    };
  }
  if (second.toLowerCase() === req) {
    return {
      canApprove: false,
      isSelfApproval: true,
      approverLabel: "",
      reason: "Secondary reviewer must differ from the requesting operator.",
    };
  }
  return {
    canApprove: true,
    isSelfApproval: true,
    approverLabel: `${second} (co-signed via ${input.currentOperator})`,
  };
}

export interface PredictionEventLike {
  id: string;
  ticker: string;
  status: "open" | "paused" | "settled";
  volumeUsd: number;
  firmExposureUsd: number;
  maxExposureUsd: number;
}

export interface PredictionPositionLike {
  eventId: string;
  stakeUsd: number;
  maxPayoutUsd: number;
}

export interface PredictionDeskSummary {
  openCount: number;
  pausedCount: number;
  settledCount: number;
  totalVolumeUsd: number;
  totalExposureUsd: number;
  totalCapUsd: number;
  utilizationPct: number;
  highUtilizationTickers: string[];
  totalTicketStakeUsd: number;
  totalTicketMaxPayoutUsd: number;
}

export function computePredictionDeskSummary(
  events: readonly PredictionEventLike[],
  positions: readonly PredictionPositionLike[],
): PredictionDeskSummary {
  let openCount = 0;
  let pausedCount = 0;
  let settledCount = 0;
  let totalVolumeUsd = 0;
  let totalExposureUsd = 0;
  let totalCapUsd = 0;
  const highUtilizationTickers: string[] = [];

  for (const ev of events) {
    if (ev.status === "open") openCount += 1;
    else if (ev.status === "paused") pausedCount += 1;
    else settledCount += 1;
    totalVolumeUsd += ev.volumeUsd;
    totalExposureUsd += ev.firmExposureUsd;
    totalCapUsd += ev.maxExposureUsd;
    const pct = ev.maxExposureUsd > 0 ? (ev.firmExposureUsd / ev.maxExposureUsd) * 100 : 0;
    if (ev.status === "open" && pct >= 75) {
      highUtilizationTickers.push(ev.ticker);
    }
  }

  let totalTicketStakeUsd = 0;
  let totalTicketMaxPayoutUsd = 0;
  for (const pos of positions) {
    totalTicketStakeUsd += pos.stakeUsd;
    totalTicketMaxPayoutUsd += pos.maxPayoutUsd;
  }

  return {
    openCount,
    pausedCount,
    settledCount,
    totalVolumeUsd,
    totalExposureUsd,
    totalCapUsd,
    utilizationPct: totalCapUsd > 0 ? Math.round((totalExposureUsd / totalCapUsd) * 100) : 0,
    highUtilizationTickers,
    totalTicketStakeUsd,
    totalTicketMaxPayoutUsd,
  };
}

export function validatePredictionCapAndPrice(
  maxExposureUsd: number,
  yesPriceCents: number,
): ValidationResult {
  const errors: string[] = [];
  if (!Number.isFinite(maxExposureUsd) || maxExposureUsd < 10_000 || maxExposureUsd > 5_000_000) {
    errors.push("Max exposure cap must be between $10,000 and $5,000,000.");
  }
  if (!Number.isFinite(yesPriceCents) || yesPriceCents < 1 || yesPriceCents > 99) {
    errors.push("YES reference price must be between 1¢ and 99¢.");
  }
  return { valid: errors.length === 0, errors };
}
