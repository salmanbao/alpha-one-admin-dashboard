/**
 * Scaling Plan Automation — Pure Domain Logic & 6-Gate Eligibility Engine
 *
 * Zero React, DOM, or store imports. Powers:
 *  - Firm-wide scaling policy & presets (FTMO-style, High-Velocity, Institutional $2M)
 *  - 6-gate qualification evaluator (Profit, Days, Breaches, Flat Book, KYC, Allocation Cap)
 *  - Capital commitment & desk KPI metrics
 *  - Scaling projection ladder with daily/max drawdown dollar buffers
 *  - Milestone, policy, and mandatory decision-reason validation
 *  - CSV export row formatting
 */

import type { Breach, KycRecord, Position, TradingAccount } from "@/lib/platform/mock-data";
import type { ScalingMilestone, ScalingProgress } from "@/lib/scaling-plan-store";

/* ═══════════════ Types ═══════════════ */

export interface ScalingFirmPolicy {
  scaleIncrementPct: number;
  maxAllocationCapUsd: number;
  minPayoutsPerCycle: number;
  reviewCadenceMonths: number;
  splitIncrementPct: number;
  maxProfitSplitPct: number;
  requireFlatPositions: boolean;
  requireKycAboveUsd: number;
  autoApproveUnderUsd: number; // 0 = manual approval for all
}

export interface ScalingPolicyPreset {
  id: string;
  label: string;
  badge: string;
  tagline: string;
  policy: ScalingFirmPolicy;
}

export type ScalingGateKey = "profit" | "days" | "breaches" | "flat_book" | "kyc" | "cap";

export interface ScalingGateCheck {
  key: ScalingGateKey;
  label: string;
  passed: boolean;
  detail: string;
}

export type CandidateStatus =
  | "ready"
  | "blocked"
  | "approaching"
  | "approved"
  | "deferred"
  | "declined";

export interface ScalingDecisionRecord {
  id: string;
  accountId: string;
  login: string;
  traderName: string;
  decision: "approved" | "deferred" | "declined";
  fromSize: number;
  toSize: number;
  fromSplit: number;
  toSplit: number;
  reason?: string;
  actor: string;
  at: string;
}

export interface EvaluatedScalingCandidate {
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  currentSize: number;
  proposedSize: number;
  capitalDeltaUsd: number;
  currentSplit: number;
  proposedSplit: number;
  profitPct: number;
  targetProfitPct: number;
  tradingDays: number;
  minDaysRequired: number;
  profitableDays: number;
  openPositions: number;
  openBreachesCount: number;
  kycApproved: boolean;
  milestoneName: string;
  atCap: boolean;
  status: CandidateStatus;
  gates: ScalingGateCheck[];
  blockingReasons: string[];
  decisionReason?: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface ScalingDeskKpis {
  trackedAccounts: number;
  readyCount: number;
  blockedCount: number;
  approachingCount: number;
  approvedCount: number;
  pendingCapitalCommitmentUsd: number;
  totalCurrentCapitalUsd: number;
  avgSplitPct: number;
  atCapCount: number;
}

export interface ScalingProjectionStep {
  step: number;
  cycleLabel: string;
  accountSizeUsd: number;
  dailyLossLimitUsd: number;
  maxDrawdownLimitUsd: number;
  profitSplitPct: number;
  growthPct: number;
}

export interface ScalingQueueFilter {
  search: string;
  status: "all" | CandidateStatus;
}

export interface MilestoneValidationInput {
  name: string;
  profitTargetPct: number;
  minTradingDays: number;
  minProfitableDays: number;
  holdDays: number;
  newAccountSize?: number;
  newProfitSplitPct?: number;
}

/* ═══════════════ Defaults & Presets ═══════════════ */

export const DEFAULT_SCALING_FIRM_POLICY: ScalingFirmPolicy = {
  scaleIncrementPct: 25,
  maxAllocationCapUsd: 400000,
  minPayoutsPerCycle: 4,
  reviewCadenceMonths: 4,
  splitIncrementPct: 5,
  maxProfitSplitPct: 90,
  requireFlatPositions: true,
  requireKycAboveUsd: 100000,
  autoApproveUnderUsd: 0,
};

export const SCALING_POLICY_PRESETS: ScalingPolicyPreset[] = [
  {
    id: "ftmo-standard",
    label: "FTMO-Style +25% / 4mo",
    badge: "Standard",
    tagline: "+25% allocation every 4 months & 4 payouts, $400K cap, +5% split up to 90%.",
    policy: { ...DEFAULT_SCALING_FIRM_POLICY },
  },
  {
    id: "high-velocity",
    label: "High-Velocity +30% / 2mo",
    badge: "Growth",
    tagline: "Faster 2-month cycles, +30% increments, $600K cap, up to 95% funded split.",
    policy: {
      scaleIncrementPct: 30,
      maxAllocationCapUsd: 600000,
      minPayoutsPerCycle: 2,
      reviewCadenceMonths: 2,
      splitIncrementPct: 5,
      maxProfitSplitPct: 95,
      requireFlatPositions: true,
      requireKycAboveUsd: 150000,
      autoApproveUnderUsd: 50000,
    },
  },
  {
    id: "institutional-desk",
    label: "Institutional $2M Cap",
    badge: "Pro Desk",
    tagline: "Conservative +20% steps up to $2M cap, strict KYC >= $50K and flat-book gate.",
    policy: {
      scaleIncrementPct: 20,
      maxAllocationCapUsd: 2000000,
      minPayoutsPerCycle: 4,
      reviewCadenceMonths: 4,
      splitIncrementPct: 5,
      maxProfitSplitPct: 90,
      requireFlatPositions: true,
      requireKycAboveUsd: 50000,
      autoApproveUnderUsd: 0,
    },
  },
];

/* ═══════════════ Evaluator ═══════════════ */

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function evaluateScalingCandidates(input: {
  progressRows: ScalingProgress[];
  milestones: ScalingMilestone[];
  policy: ScalingFirmPolicy;
  accounts: TradingAccount[];
  positions: Position[];
  breaches: Breach[];
  kycRecords: KycRecord[];
  decisionsByAccountId: Record<string, ScalingDecisionRecord>;
}): EvaluatedScalingCandidate[] {
  const {
    progressRows,
    milestones,
    policy,
    accounts,
    positions,
    breaches,
    kycRecords,
    decisionsByAccountId,
  } = input;

  const sortedMilestones = [...milestones].sort((a, b) => a.profitTargetPct - b.profitTargetPct);
  const accountsById = new Map(accounts.map((a) => [a.id, a]));
  const kycByTrader = new Map<string, KycRecord>();
  for (const k of kycRecords) {
    const prev = kycByTrader.get(k.traderId);
    if (!prev || k.status === "approved") kycByTrader.set(k.traderId, k);
  }

  return progressRows.map((row) => {
    const acc = accountsById.get(row.accountId);
    const traderId = row.traderId ?? acc?.traderId ?? "";
    const traderName = row.traderName ?? acc?.traderName ?? row.accountId;
    const login = acc?.login ?? row.accountId;

    const nextMilestone =
      sortedMilestones[
        Math.min(row.currentMilestoneIndex, Math.max(0, sortedMilestones.length - 1))
      ];
    const targetProfitPct = nextMilestone?.profitTargetPct ?? 10;
    const minDaysRequired = nextMilestone?.minTradingDays ?? 5;
    const requireZeroBreaches = nextMilestone?.requireZeroBreaches !== false;

    const currentSize = row.currentAccountSize;
    const scaledByPct = Math.round(currentSize * (1 + policy.scaleIncrementPct / 100));
    const rawTarget = Math.max(nextMilestone?.newAccountSize ?? 0, scaledByPct);
    const atCap = currentSize >= policy.maxAllocationCapUsd;
    const proposedSize = atCap ? currentSize : Math.min(policy.maxAllocationCapUsd, rawTarget);
    const capitalDeltaUsd = Math.max(0, proposedSize - currentSize);

    const currentSplit = row.currentProfitSplitPct;
    const proposedSplit = Math.min(
      policy.maxProfitSplitPct,
      Math.max(nextMilestone?.newProfitSplitPct ?? 0, currentSplit + policy.splitIncrementPct),
    );

    const openPositions = positions.filter((p) => p.accountId === row.accountId).length;
    const openBreachesCount = breaches.filter(
      (b) => b.accountId === row.accountId && b.status === "open",
    ).length;
    const kycRec = kycByTrader.get(traderId);
    const kycApproved = kycRec ? kycRec.status === "approved" : true; // default allow if no KYC record found for mock trader

    const profitPassed = row.currentProfitPct >= targetProfitPct;
    const daysPassed = row.tradingDays >= minDaysRequired;
    const breachesPassed = !requireZeroBreaches || (row.totalBreaches === 0 && openBreachesCount === 0);
    const flatBookPassed = !policy.requireFlatPositions || openPositions === 0;
    const kycRequired = proposedSize > policy.requireKycAboveUsd;
    const kycPassed = !kycRequired || kycApproved;
    const capPassed = !atCap;

    const gates: ScalingGateCheck[] = [
      {
        key: "profit",
        label: "Profit Target",
        passed: profitPassed,
        detail: `${row.currentProfitPct.toFixed(1)}% / ${targetProfitPct}% required`,
      },
      {
        key: "days",
        label: "Min Days",
        passed: daysPassed,
        detail: `${row.tradingDays}d / ${minDaysRequired}d required`,
      },
      {
        key: "breaches",
        label: "Zero Breaches",
        passed: breachesPassed,
        detail:
          openBreachesCount > 0
            ? `${openBreachesCount} open breach(es)`
            : row.totalBreaches > 0
              ? `${row.totalBreaches} historical breach(es)`
              : "Clean record",
      },
      {
        key: "flat_book",
        label: "Flat Book",
        passed: flatBookPassed,
        detail:
          openPositions > 0
            ? `${openPositions} open position(s)`
            : "0 open positions",
      },
      {
        key: "kyc",
        label: "KYC Gate",
        passed: kycPassed,
        detail: kycRequired
          ? kycApproved
            ? "Verified for allocation"
            : `Pending KYC (> $${policy.requireKycAboveUsd.toLocaleString()})`
          : "Below KYC threshold",
      },
      {
        key: "cap",
        label: "Alloc Cap",
        passed: capPassed,
        detail: atCap
          ? `At $${policy.maxAllocationCapUsd.toLocaleString()} max cap`
          : `Within $${policy.maxAllocationCapUsd.toLocaleString()} cap`,
      },
    ];

    const blockingReasons = gates
      .filter((g) => !g.passed && g.key !== "profit" && g.key !== "days")
      .map((g) => g.detail);

    const savedDecision = decisionsByAccountId[row.accountId];
    let status: CandidateStatus;
    if (savedDecision) {
      status = savedDecision.decision;
    } else if (!breachesPassed || !flatBookPassed || !kycPassed || !capPassed) {
      // Surface guardrail blocks when trader is blocked by risk/compliance or cap
      status = profitPassed && daysPassed ? "blocked" : row.currentPhase === "blocked" ? "blocked" : "approaching";
    } else if (profitPassed && daysPassed) {
      status = "ready";
    } else {
      status = "approaching";
    }

    return {
      accountId: row.accountId,
      login,
      traderId,
      traderName,
      currentSize,
      proposedSize,
      capitalDeltaUsd,
      currentSplit,
      proposedSplit,
      profitPct: row.currentProfitPct,
      targetProfitPct,
      tradingDays: row.tradingDays,
      minDaysRequired,
      profitableDays: row.profitableDays,
      openPositions,
      openBreachesCount,
      kycApproved,
      milestoneName: nextMilestone?.name ?? `Tier ${row.currentMilestoneIndex + 1}`,
      atCap,
      status,
      gates,
      blockingReasons,
      decisionReason: savedDecision?.reason,
      decidedBy: savedDecision?.actor,
      decidedAt: savedDecision?.at,
    };
  });
}

/* ═══════════════ Filters, KPIs & Projection Ladder ═══════════════ */

export function filterScalingCandidates(
  rows: EvaluatedScalingCandidate[],
  filter: ScalingQueueFilter,
): EvaluatedScalingCandidate[] {
  const q = filter.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (filter.status !== "all" && r.status !== filter.status) return false;
    if (q) {
      const hay = `${r.traderName} ${r.login} ${r.accountId} ${r.milestoneName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function computeScalingDeskKpis(
  candidates: EvaluatedScalingCandidate[],
  progressRows: ScalingProgress[],
): ScalingDeskKpis {
  let readyCount = 0;
  let blockedCount = 0;
  let approachingCount = 0;
  let approvedCount = 0;
  let pendingCapitalCommitmentUsd = 0;
  let atCapCount = 0;

  for (const c of candidates) {
    if (c.atCap) atCapCount++;
    if (c.status === "ready") {
      readyCount++;
      pendingCapitalCommitmentUsd += c.capitalDeltaUsd;
    } else if (c.status === "blocked") {
      blockedCount++;
    } else if (c.status === "approaching") {
      approachingCount++;
    } else if (c.status === "approved") {
      approvedCount++;
    }
  }

  const totalCurrentCapitalUsd = progressRows.reduce((s, r) => s + r.currentAccountSize, 0);
  const avgSplitPct =
    progressRows.length > 0
      ? round1(progressRows.reduce((s, r) => s + r.currentProfitSplitPct, 0) / progressRows.length)
      : 0;

  return {
    trackedAccounts: progressRows.length,
    readyCount,
    blockedCount,
    approachingCount,
    approvedCount,
    pendingCapitalCommitmentUsd: Math.round(pendingCapitalCommitmentUsd),
    totalCurrentCapitalUsd: Math.round(totalCurrentCapitalUsd),
    avgSplitPct,
    atCapCount,
  };
}

export function computeScalingProjectionLadder(
  baseSizeUsd: number,
  baseSplitPct: number,
  policy: ScalingFirmPolicy,
  dailyDdPct = 5,
  maxDdPct = 10,
): ScalingProjectionStep[] {
  const start = Math.max(5000, baseSizeUsd || 100000);
  const maxCap = Math.max(start, policy.maxAllocationCapUsd || start);
  const incPct = Math.max(1, policy.scaleIncrementPct || 25);
  const splitInc = Math.max(0, policy.splitIncrementPct || 0);
  const maxSplit = Math.max(baseSplitPct, policy.maxProfitSplitPct || baseSplitPct);

  const steps: ScalingProjectionStep[] = [
    {
      step: 0,
      cycleLabel: "Funded Start",
      accountSizeUsd: start,
      dailyLossLimitUsd: Math.round((start * dailyDdPct) / 100),
      maxDrawdownLimitUsd: Math.round((start * maxDdPct) / 100),
      profitSplitPct: baseSplitPct,
      growthPct: 0,
    },
  ];

  let curSize = start;
  let curSplit = baseSplitPct;

  for (let i = 1; i <= 6 && curSize < maxCap; i++) {
    curSize = Math.min(maxCap, Math.round(curSize * (1 + incPct / 100)));
    curSplit = Math.min(maxSplit, curSplit + splitInc);
    steps.push({
      step: i,
      cycleLabel: `Cycle ${i} (${i * policy.reviewCadenceMonths}mo / ${i * policy.minPayoutsPerCycle} pay)`,
      accountSizeUsd: curSize,
      dailyLossLimitUsd: Math.round((curSize * dailyDdPct) / 100),
      maxDrawdownLimitUsd: Math.round((curSize * maxDdPct) / 100),
      profitSplitPct: curSplit,
      growthPct: round1(((curSize - start) / start) * 100),
    });
  }

  return steps;
}

/* ═══════════════ Validation & CSV ═══════════════ */

export function validateScalingPolicy(policy: ScalingFirmPolicy): string[] {
  const errors: string[] = [];
  if (policy.scaleIncrementPct < 5 || policy.scaleIncrementPct > 100) {
    errors.push("Scale increment % must be between 5% and 100%.");
  }
  if (policy.maxAllocationCapUsd < 25000) {
    errors.push("Max allocation cap must be at least $25,000.");
  }
  if (policy.minPayoutsPerCycle < 1 || policy.minPayoutsPerCycle > 24) {
    errors.push("Min payouts per cycle must be between 1 and 24.");
  }
  if (policy.reviewCadenceMonths < 1 || policy.reviewCadenceMonths > 24) {
    errors.push("Review cadence must be between 1 and 24 months.");
  }
  if (policy.maxProfitSplitPct < 50 || policy.maxProfitSplitPct > 100) {
    errors.push("Max profit split % must be between 50% and 100%.");
  }
  return errors;
}

export function validateMilestoneInput(input: MilestoneValidationInput): string[] {
  const errors: string[] = [];
  if (!input.name.trim()) errors.push("Milestone name is required.");
  if (input.profitTargetPct < 1) errors.push("Profit target % must be at least 1%.");
  if (input.minTradingDays < 0 || input.minProfitableDays < 0 || input.holdDays < 0) {
    errors.push("Day requirements cannot be negative.");
  }
  if (
    input.newProfitSplitPct !== undefined &&
    (input.newProfitSplitPct < 50 || input.newProfitSplitPct > 100)
  ) {
    errors.push("New profit split % must be between 50% and 100%.");
  }
  return errors;
}

export function validateDecisionReason(
  decision: "deferred" | "declined",
  reason: string,
): string | null {
  if (reason.trim().length < 8) {
    return `Provide a reason of at least 8 characters to ${decision === "declined" ? "decline" : "defer"} this scale-up.`;
  }
  return null;
}

export function buildScalingQueueCsvRows(
  candidates: EvaluatedScalingCandidate[],
): Record<string, string | number>[] {
  return candidates.map((c) => ({
    AccountID: c.accountId,
    Login: c.login,
    Trader: c.traderName,
    Status: c.status,
    Milestone: c.milestoneName,
    CurrentSizeUSD: c.currentSize,
    ProposedSizeUSD: c.proposedSize,
    CapitalDeltaUSD: c.capitalDeltaUsd,
    CurrentSplitPct: c.currentSplit,
    ProposedSplitPct: c.proposedSplit,
    ProfitPct: c.profitPct,
    TargetProfitPct: c.targetProfitPct,
    TradingDays: c.tradingDays,
    OpenPositions: c.openPositions,
    OpenBreaches: c.openBreachesCount,
    KycApproved: c.kycApproved ? "Yes" : "No",
    BlockingReasons: c.blockingReasons.join(" | "),
  }));
}
