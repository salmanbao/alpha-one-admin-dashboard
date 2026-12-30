/**
 * Challenge Program Editor — Pure Domain Logic & Actuarial Impact Engine
 *
 * Zero React, DOM, or store imports. Powers:
 *  - Deep-link resolution (`?id=...` matching program id, name, or Challenge instance id)
 *  - Wizard template mapping into editable program records
 *  - Multi-section validation (phases, tiers, funded rules, scaling)
 *  - Field-level diff engine with risk-impact tagging
 *  - Deterministic Before-vs-After actuarial delta (pass rate, margin, avg ticket)
 *  - Publish reason & scheduled-cutover validation
 *  - JSON export serializer
 */

import type { Challenge } from "@/lib/platform/mock-data";
import type { ChallengeTemplateRecord } from "@/modules/challenges/challenge-templates-store";

/* ═══════════════ Types ═══════════════ */

export type ProgramStatus = "published" | "paused" | "unlisted" | "draft";
export type ProgramType = "1-step" | "2-step" | "3-step" | "instant";
export type EditDrawdownModel = "static" | "eod_trailing" | "intraday_trailing";
export type RolloutPolicy = "new_purchases_only" | "opt_in_migration" | "scheduled_cutover";

export interface EditablePhaseSpec {
  id: string;
  label: string;
  targetPct: number;
  dailyLossPct: number;
  maxDrawdownPct: number;
  minTradingDays: number;
  maxCalendarDays: number; // 0 = unlimited
  leverage: string;
}

export interface EditableTierSpec {
  id: string;
  size: number;
  feeUsd: number;
  resetFeeUsd: number;
  splitPct: number;
}

export interface EditableFundedRules {
  profitSplitPct: number;
  payoutFrequency: string;
  firstWithdrawalDelay: string;
  minPayoutUsd: number;
  firstPayoutCapPct: number;
  allowWeekendHolding: boolean;
  allowNewsTrading: boolean;
  newsEmbargoMins: number;
  allowEaCopy: boolean;
  consistencyRule: boolean;
  consistencyMaxDayPct: number;
  stopLossRequired: boolean;
}

export interface EditableScalingPlan {
  enabled: boolean;
  increaseSplitOnScale: boolean;
  triggerPayouts: number;
  scalePctPerStep: number;
  maxScaleAmount: number;
  maxProfitSplitPct: number;
}

export interface EditableChallengeProgram {
  id: string;
  name: string;
  tagline: string;
  type: ProgramType;
  status: ProgramStatus;
  drawdownModel: EditDrawdownModel;
  drawdownBasis: "balance" | "equity";
  feeRefundable: boolean;
  platforms: string[];
  maxAllocationCapUsd: number;
  phases: EditablePhaseSpec[];
  tiers: EditableTierSpec[];
  fundedRules: EditableFundedRules;
  scalingPlan: EditableScalingPlan;
  activeRunningAccounts: number;
  projected30dBuyers: number;
}

export interface ProgramEditDiffItem {
  id: string;
  section: string;
  label: string;
  before: string;
  after: string;
  riskImpact: "high" | "medium" | "low";
}

export interface ProgramVersionSnapshot {
  versionId: string;
  versionNumber: number;
  programId: string;
  rolloutPolicy: RolloutPolicy;
  scheduledAt?: string;
  reason: string;
  actor: string;
  publishedAt: string;
  changeCount: number;
  diffSummary: string;
  snapshot: EditableChallengeProgram;
}

export interface ProgramActuarialDelta {
  beforePassRatePct: number;
  afterPassRatePct: number;
  deltaPassRatePct: number;
  beforeNetMarginPct: number;
  afterNetMarginPct: number;
  deltaNetMarginPct: number;
  beforeAvgFeeUsd: number;
  afterAvgFeeUsd: number;
  grandfatheredRunningAccounts: number;
  projected30dNewBuyers: number;
}

export const ALL_EDIT_PLATFORMS = [
  "MT5",
  "cTrader",
  "TradeLocker",
  "DXTrade",
  "Match-Trader",
] as const;

export const ROLLOUT_LABELS: Record<RolloutPolicy, string> = {
  new_purchases_only: "New Purchases Only (Grandfather Running)",
  opt_in_migration: "Opt-In Migration for Running Traders",
  scheduled_cutover: "Scheduled Future Cutover",
};

/* ═══════════════ Seeded Editable Programs ═══════════════ */

export const SEED_EDITABLE_PROGRAMS: EditableChallengeProgram[] = [
  {
    id: "prog-2step-std",
    name: "2-Step Standard",
    tagline: "Flagship two-phase evaluation with static balance drawdown and refundable fee.",
    type: "2-step",
    status: "published",
    drawdownModel: "static",
    drawdownBasis: "balance",
    feeRefundable: true,
    platforms: ["MT5", "cTrader", "TradeLocker"],
    maxAllocationCapUsd: 400000,
    phases: [
      { id: "p1", label: "Phase 1 — Evaluation", targetPct: 8, dailyLossPct: 5, maxDrawdownPct: 10, minTradingDays: 4, maxCalendarDays: 0, leverage: "1:100" },
      { id: "p2", label: "Phase 2 — Verification", targetPct: 5, dailyLossPct: 5, maxDrawdownPct: 10, minTradingDays: 4, maxCalendarDays: 0, leverage: "1:100" },
    ],
    tiers: [
      { id: "t-10k", size: 10000, feeUsd: 99, resetFeeUsd: 79, splitPct: 80 },
      { id: "t-25k", size: 25000, feeUsd: 219, resetFeeUsd: 175, splitPct: 80 },
      { id: "t-50k", size: 50000, feeUsd: 349, resetFeeUsd: 279, splitPct: 80 },
      { id: "t-100k", size: 100000, feeUsd: 549, resetFeeUsd: 439, splitPct: 80 },
      { id: "t-200k", size: 200000, feeUsd: 1049, resetFeeUsd: 839, splitPct: 80 },
    ],
    fundedRules: {
      profitSplitPct: 80,
      payoutFrequency: "Bi-Weekly",
      firstWithdrawalDelay: "14 days",
      minPayoutUsd: 100,
      firstPayoutCapPct: 0,
      allowWeekendHolding: false,
      allowNewsTrading: false,
      newsEmbargoMins: 2,
      allowEaCopy: true,
      consistencyRule: false,
      consistencyMaxDayPct: 35,
      stopLossRequired: false,
    },
    scalingPlan: {
      enabled: true,
      increaseSplitOnScale: true,
      triggerPayouts: 4,
      scalePctPerStep: 25,
      maxScaleAmount: 400000,
      maxProfitSplitPct: 90,
    },
    activeRunningAccounts: 1752,
    projected30dBuyers: 412,
  },
  {
    id: "prog-1step-express",
    name: "1-Step Express EOD",
    tagline: "Single-phase fast-track evaluation with EOD trailing drawdown.",
    type: "1-step",
    status: "published",
    drawdownModel: "eod_trailing",
    drawdownBasis: "equity",
    feeRefundable: false,
    platforms: ["MT5", "TradeLocker"],
    maxAllocationCapUsd: 300000,
    phases: [
      { id: "p1", label: "Phase 1 — Express", targetPct: 10, dailyLossPct: 4, maxDrawdownPct: 6, minTradingDays: 3, maxCalendarDays: 0, leverage: "1:50" },
    ],
    tiers: [
      { id: "t-10k", size: 10000, feeUsd: 119, resetFeeUsd: 95, splitPct: 80 },
      { id: "t-25k", size: 25000, feeUsd: 249, resetFeeUsd: 199, splitPct: 80 },
      { id: "t-50k", size: 50000, feeUsd: 399, resetFeeUsd: 319, splitPct: 80 },
      { id: "t-100k", size: 100000, feeUsd: 599, resetFeeUsd: 479, splitPct: 80 },
    ],
    fundedRules: {
      profitSplitPct: 80,
      payoutFrequency: "Bi-Weekly",
      firstWithdrawalDelay: "14 days",
      minPayoutUsd: 100,
      firstPayoutCapPct: 5,
      allowWeekendHolding: true,
      allowNewsTrading: false,
      newsEmbargoMins: 5,
      allowEaCopy: false,
      consistencyRule: true,
      consistencyMaxDayPct: 35,
      stopLossRequired: true,
    },
    scalingPlan: {
      enabled: true,
      increaseSplitOnScale: true,
      triggerPayouts: 4,
      scalePctPerStep: 25,
      maxScaleAmount: 300000,
      maxProfitSplitPct: 90,
    },
    activeRunningAccounts: 565,
    projected30dBuyers: 218,
  },
  {
    id: "prog-instant-pro",
    name: "Instant Funded Pro",
    tagline: "Direct simulated funded capital with zero evaluation phase.",
    type: "instant",
    status: "paused",
    drawdownModel: "eod_trailing",
    drawdownBasis: "equity",
    feeRefundable: false,
    platforms: ["MT5", "DXTrade", "Match-Trader"],
    maxAllocationCapUsd: 100000,
    phases: [],
    tiers: [
      { id: "t-5k", size: 5000, feeUsd: 249, resetFeeUsd: 199, splitPct: 75 },
      { id: "t-10k", size: 10000, feeUsd: 449, resetFeeUsd: 359, splitPct: 75 },
      { id: "t-25k", size: 25000, feeUsd: 999, resetFeeUsd: 799, splitPct: 75 },
      { id: "t-50k", size: 50000, feeUsd: 1899, resetFeeUsd: 1499, splitPct: 75 },
    ],
    fundedRules: {
      profitSplitPct: 75,
      payoutFrequency: "Bi-Weekly",
      firstWithdrawalDelay: "14 days",
      minPayoutUsd: 150,
      firstPayoutCapPct: 4,
      allowWeekendHolding: false,
      allowNewsTrading: false,
      newsEmbargoMins: 5,
      allowEaCopy: false,
      consistencyRule: true,
      consistencyMaxDayPct: 30,
      stopLossRequired: true,
    },
    scalingPlan: {
      enabled: true,
      increaseSplitOnScale: true,
      triggerPayouts: 3,
      scalePctPerStep: 20,
      maxScaleAmount: 200000,
      maxProfitSplitPct: 85,
    },
    activeRunningAccounts: 142,
    projected30dBuyers: 64,
  },
  {
    id: "prog-3step-bootcamp",
    name: "3-Step Bootcamp",
    tagline: "Three gentle 6% stages with ultra-accessible entry pricing.",
    type: "3-step",
    status: "published",
    drawdownModel: "static",
    drawdownBasis: "balance",
    feeRefundable: true,
    platforms: ["MT5", "cTrader", "Match-Trader"],
    maxAllocationCapUsd: 400000,
    phases: [
      { id: "p1", label: "Phase 1 — Stage 1", targetPct: 6, dailyLossPct: 4, maxDrawdownPct: 6, minTradingDays: 3, maxCalendarDays: 60, leverage: "1:50" },
      { id: "p2", label: "Phase 2 — Stage 2", targetPct: 6, dailyLossPct: 4, maxDrawdownPct: 6, minTradingDays: 3, maxCalendarDays: 60, leverage: "1:50" },
      { id: "p3", label: "Phase 3 — Stage 3", targetPct: 6, dailyLossPct: 4, maxDrawdownPct: 6, minTradingDays: 3, maxCalendarDays: 60, leverage: "1:50" },
    ],
    tiers: [
      { id: "t-10k", size: 10000, feeUsd: 49, resetFeeUsd: 39, splitPct: 80 },
      { id: "t-25k", size: 25000, feeUsd: 99, resetFeeUsd: 79, splitPct: 80 },
      { id: "t-50k", size: 50000, feeUsd: 169, resetFeeUsd: 135, splitPct: 80 },
      { id: "t-100k", size: 100000, feeUsd: 299, resetFeeUsd: 239, splitPct: 80 },
    ],
    fundedRules: {
      profitSplitPct: 80,
      payoutFrequency: "Bi-Weekly",
      firstWithdrawalDelay: "14 days",
      minPayoutUsd: 100,
      firstPayoutCapPct: 6,
      allowWeekendHolding: true,
      allowNewsTrading: true,
      newsEmbargoMins: 0,
      allowEaCopy: true,
      consistencyRule: true,
      consistencyMaxDayPct: 40,
      stopLossRequired: true,
    },
    scalingPlan: {
      enabled: true,
      increaseSplitOnScale: true,
      triggerPayouts: 4,
      scalePctPerStep: 25,
      maxScaleAmount: 400000,
      maxProfitSplitPct: 90,
    },
    activeRunningAccounts: 577,
    projected30dBuyers: 186,
  },
];

/* ═══════════════ Mapping & Resolution ═══════════════ */

export function mapWizardTemplateToEditable(
  tpl: ChallengeTemplateRecord,
): EditableChallengeProgram {
  return {
    id: tpl.id,
    name: tpl.name,
    tagline: tpl.description,
    type: tpl.type,
    status: "published",
    drawdownModel: tpl.drawdownModel,
    drawdownBasis: tpl.drawdownModel === "static" ? "balance" : "equity",
    feeRefundable: tpl.type !== "instant",
    platforms: ["MT5", "cTrader"],
    maxAllocationCapUsd: Math.max(400000, ...tpl.sizes.map((s) => s.size * 2)),
    phases: tpl.phases.map((p) => ({
      id: p.id,
      label: p.label,
      targetPct: p.target,
      dailyLossPct: p.daily,
      maxDrawdownPct: p.overall,
      minTradingDays: p.minDays,
      maxCalendarDays: p.timeLimited ? 30 : 0,
      leverage: tpl.fundedStage.leverage || "1:100",
    })),
    tiers: tpl.sizes.map((s) => ({
      id: s.id,
      size: s.size,
      feeUsd: s.price,
      resetFeeUsd: Math.round(s.price * 0.8),
      splitPct: s.split,
    })),
    fundedRules: {
      profitSplitPct: tpl.fundedStage.profitSplitPct,
      payoutFrequency: tpl.fundedStage.payoutFrequency,
      firstWithdrawalDelay: tpl.fundedStage.firstWithdrawalDelay,
      minPayoutUsd: tpl.fundedStage.minPayoutUsd,
      firstPayoutCapPct: 0,
      allowWeekendHolding: tpl.fundedStage.allowWeekendHolding,
      allowNewsTrading: tpl.fundedStage.allowNewsTrading,
      newsEmbargoMins: tpl.fundedStage.allowNewsTrading ? 0 : 2,
      allowEaCopy: tpl.fundedStage.allowEaCopy,
      consistencyRule: tpl.fundedStage.consistencyRule,
      consistencyMaxDayPct: 35,
      stopLossRequired: false,
    },
    scalingPlan: { ...tpl.scalingPlan },
    activeRunningAccounts: 0,
    projected30dBuyers: 60,
  };
}

export function resolveProgramFromIdParam(
  paramId: string | undefined,
  programs: EditableChallengeProgram[],
  liveChallenges: Challenge[],
): { programId: string; matchedChallenge?: Challenge } {
  const fallbackId = programs[0]?.id ?? "prog-2step-std";
  if (!paramId || !paramId.trim()) return { programId: fallbackId };
  const needle = paramId.trim().toLowerCase();

  // 1. Direct program ID match
  const byId = programs.find((p) => p.id.toLowerCase() === needle);
  if (byId) return { programId: byId.id };

  // 2. Program name match
  const byName = programs.find(
    (p) => p.name.toLowerCase() === needle || p.name.toLowerCase().includes(needle) || needle.includes(p.name.toLowerCase()),
  );
  if (byName) return { programId: byName.id };

  // 3. Match a specific Challenge instance ID
  const ch = liveChallenges.find((c) => c.id.toLowerCase() === needle);
  if (ch) {
    const chName = ch.name.toLowerCase();
    const mapped =
      programs.find((p) => chName.includes("instant") && p.type === "instant") ??
      programs.find((p) => (chName.includes("1-phase") || chName.includes("1-step") || chName.includes("express") || chName.includes("turbo")) && p.type === "1-step") ??
      programs.find((p) => (chName.includes("3-phase") || chName.includes("3-step") || chName.includes("bootcamp")) && p.type === "3-step") ??
      programs[0];
    return { programId: mapped?.id ?? fallbackId, matchedChallenge: ch };
  }

  return { programId: fallbackId };
}

/* ═══════════════ Validation & Diffing ═══════════════ */

export function validateEditableProgram(prog: EditableChallengeProgram): string[] {
  const errors: string[] = [];
  if (!prog.name.trim()) errors.push("Program name is required.");
  if (prog.platforms.length === 0) errors.push("Select at least one execution platform.");
  if (prog.tiers.length === 0) {
    errors.push("Add at least one account size tier.");
  } else {
    const seen = new Set<number>();
    for (const t of prog.tiers) {
      if (t.size <= 0) errors.push("Tier account size must be greater than $0.");
      if (t.feeUsd < 0) errors.push(`Fee for $${t.size.toLocaleString()} cannot be negative.`);
      if (t.splitPct < 0 || t.splitPct > 100) errors.push(`Split % for $${t.size.toLocaleString()} must be 0–100%.`);
      if (seen.has(t.size)) errors.push(`Duplicate tier size detected: $${t.size.toLocaleString()}.`);
      seen.add(t.size);
    }
  }
  if (prog.type !== "instant" && prog.phases.length === 0) {
    errors.push("Evaluation programs require at least one phase.");
  }
  for (const ph of prog.phases) {
    if (ph.targetPct <= 0) errors.push(`${ph.label}: Profit target must be > 0%.`);
    if (ph.dailyLossPct <= 0 || ph.maxDrawdownPct <= 0) {
      errors.push(`${ph.label}: Daily loss and max drawdown must be > 0%.`);
    }
    if (ph.dailyLossPct >= ph.maxDrawdownPct) {
      errors.push(`${ph.label}: Daily loss (${ph.dailyLossPct}%) must be strictly less than max drawdown (${ph.maxDrawdownPct}%).`);
    }
    if (ph.maxCalendarDays > 0 && ph.maxCalendarDays < Math.max(1, ph.minTradingDays)) {
      errors.push(`${ph.label}: Max calendar days must be 0 (unlimited) or >= min trading days.`);
    }
  }
  if (prog.fundedRules.profitSplitPct < 10 || prog.fundedRules.profitSplitPct > 100) {
    errors.push("Funded profit split must be between 10% and 100%.");
  }
  if (
    prog.fundedRules.consistencyRule &&
    (prog.fundedRules.consistencyMaxDayPct < 10 || prog.fundedRules.consistencyMaxDayPct > 90)
  ) {
    errors.push("Consistency max best-day share must be between 10% and 90%.");
  }
  if (prog.scalingPlan.enabled) {
    const largest = Math.max(0, ...prog.tiers.map((t) => t.size));
    if (prog.scalingPlan.maxScaleAmount < largest) {
      errors.push(`Scaling max capital ($${prog.scalingPlan.maxScaleAmount.toLocaleString()}) must be >= largest tier ($${largest.toLocaleString()}).`);
    }
    if (prog.scalingPlan.maxProfitSplitPct < prog.fundedRules.profitSplitPct) {
      errors.push(`Scaling max split (${prog.scalingPlan.maxProfitSplitPct}%) must be >= starting funded split (${prog.fundedRules.profitSplitPct}%).`);
    }
  }
  return errors;
}

export function validatePublishReason(
  reason: string,
  rolloutPolicy: RolloutPolicy,
  scheduledAt: string,
): string[] {
  const errors: string[] = [];
  if (reason.trim().length < 8) {
    errors.push("Enter a publish audit reason of at least 8 characters.");
  }
  if (rolloutPolicy === "scheduled_cutover" && !scheduledAt.trim()) {
    errors.push("Select a scheduled cutover date/time.");
  }
  return errors;
}

export function diffEditablePrograms(
  before: EditableChallengeProgram,
  after: EditableChallengeProgram,
): ProgramEditDiffItem[] {
  const diffs: ProgramEditDiffItem[] = [];
  const push = (
    id: string,
    section: string,
    label: string,
    b: unknown,
    a: unknown,
    riskImpact: "high" | "medium" | "low",
  ) => {
    const bs = typeof b === "boolean" ? (b ? "Enabled" : "Disabled") : String(b);
    const as = typeof a === "boolean" ? (a ? "Enabled" : "Disabled") : String(a);
    if (bs !== as) {
      diffs.push({ id, section, label, before: bs, after: as, riskImpact });
    }
  };

  push("name", "Identity", "Program Name", before.name, after.name, "low");
  push("status", "Identity", "Catalog Status", before.status, after.status, "high");
  push("drawdownModel", "Risk", "Drawdown Model", before.drawdownModel, after.drawdownModel, "high");
  push("drawdownBasis", "Risk", "Drawdown Basis", before.drawdownBasis, after.drawdownBasis, "high");
  push("feeRefundable", "Commercial", "Fee Refundable", before.feeRefundable, after.feeRefundable, "medium");
  push("maxAllocationCapUsd", "Risk", "Max Allocation Cap ($)", before.maxAllocationCapUsd, after.maxAllocationCapUsd, "high");
  push("platforms", "Distribution", "Platforms", before.platforms.join(", "), after.platforms.join(", "), "medium");

  for (const phAfter of after.phases) {
    const phBefore = before.phases.find((p) => p.id === phAfter.id);
    if (!phBefore) {
      diffs.push({ id: `ph-add-${phAfter.id}`, section: "Phases", label: `Added ${phAfter.label}`, before: "—", after: `${phAfter.targetPct}% / ${phAfter.dailyLossPct}% / ${phAfter.maxDrawdownPct}%`, riskImpact: "high" });
      continue;
    }
    push(`ph-t-${phAfter.id}`, "Phases", `${phAfter.label} Target %`, phBefore.targetPct, phAfter.targetPct, "high");
    push(`ph-d-${phAfter.id}`, "Phases", `${phAfter.label} Daily Loss %`, phBefore.dailyLossPct, phAfter.dailyLossPct, "high");
    push(`ph-m-${phAfter.id}`, "Phases", `${phAfter.label} Max DD %`, phBefore.maxDrawdownPct, phAfter.maxDrawdownPct, "high");
    push(`ph-md-${phAfter.id}`, "Phases", `${phAfter.label} Min Days`, phBefore.minTradingDays, phAfter.minTradingDays, "low");
    push(`ph-cd-${phAfter.id}`, "Phases", `${phAfter.label} Max Calendar Days`, phBefore.maxCalendarDays, phAfter.maxCalendarDays, "medium");
    push(`ph-lev-${phAfter.id}`, "Phases", `${phAfter.label} Leverage`, phBefore.leverage, phAfter.leverage, "medium");
  }

  for (const tAfter of after.tiers) {
    const tBefore = before.tiers.find((t) => t.id === tAfter.id);
    if (!tBefore) {
      diffs.push({ id: `tier-add-${tAfter.id}`, section: "Pricing", label: `Added $${tAfter.size.toLocaleString()} Tier`, before: "—", after: `$${tAfter.feeUsd}`, riskImpact: "medium" });
      continue;
    }
    push(`tier-sz-${tAfter.id}`, "Pricing", `Tier Size (${tAfter.id})`, tBefore.size, tAfter.size, "medium");
    push(`tier-fee-${tAfter.id}`, "Pricing", `$${tAfter.size.toLocaleString()} Fee ($)`, tBefore.feeUsd, tAfter.feeUsd, "medium");
    push(`tier-rst-${tAfter.id}`, "Pricing", `$${tAfter.size.toLocaleString()} Reset ($)`, tBefore.resetFeeUsd, tAfter.resetFeeUsd, "low");
    push(`tier-sp-${tAfter.id}`, "Pricing", `$${tAfter.size.toLocaleString()} Split %`, tBefore.splitPct, tAfter.splitPct, "high");
  }
  for (const tBefore of before.tiers) {
    if (!after.tiers.some((t) => t.id === tBefore.id)) {
      diffs.push({ id: `tier-rm-${tBefore.id}`, section: "Pricing", label: `Removed $${tBefore.size.toLocaleString()} Tier`, before: `$${tBefore.feeUsd}`, after: "Removed", riskImpact: "medium" });
    }
  }

  push("f-split", "Funded", "Profit Split %", before.fundedRules.profitSplitPct, after.fundedRules.profitSplitPct, "high");
  push("f-freq", "Funded", "Payout Frequency", before.fundedRules.payoutFrequency, after.fundedRules.payoutFrequency, "medium");
  push("f-delay", "Funded", "First Withdrawal Delay", before.fundedRules.firstWithdrawalDelay, after.fundedRules.firstWithdrawalDelay, "medium");
  push("f-minp", "Funded", "Min Payout ($)", before.fundedRules.minPayoutUsd, after.fundedRules.minPayoutUsd, "low");
  push("f-cap", "Funded", "First Payout Cap %", before.fundedRules.firstPayoutCapPct, after.fundedRules.firstPayoutCapPct, "medium");
  push("f-wknd", "Funded", "Weekend Holding", before.fundedRules.allowWeekendHolding, after.fundedRules.allowWeekendHolding, "medium");
  push("f-news", "Funded", "News Trading", before.fundedRules.allowNewsTrading, after.fundedRules.allowNewsTrading, "medium");
  push("f-emb", "Funded", "News Embargo (mins)", before.fundedRules.newsEmbargoMins, after.fundedRules.newsEmbargoMins, "low");
  push("f-ea", "Funded", "EAs / Copy Trading", before.fundedRules.allowEaCopy, after.fundedRules.allowEaCopy, "medium");
  push("f-cons", "Funded", "Consistency Rule", before.fundedRules.consistencyRule, after.fundedRules.consistencyRule, "high");
  push("f-cons-pct", "Funded", "Consistency Max Day %", before.fundedRules.consistencyMaxDayPct, after.fundedRules.consistencyMaxDayPct, "medium");
  push("f-sl", "Funded", "Mandatory Stop-Loss", before.fundedRules.stopLossRequired, after.fundedRules.stopLossRequired, "medium");

  push("s-en", "Scaling", "Scaling Enabled", before.scalingPlan.enabled, after.scalingPlan.enabled, "medium");
  push("s-trig", "Scaling", "Trigger Payouts", before.scalingPlan.triggerPayouts, after.scalingPlan.triggerPayouts, "low");
  push("s-pct", "Scaling", "Scale % per Step", before.scalingPlan.scalePctPerStep, after.scalingPlan.scalePctPerStep, "medium");
  push("s-max", "Scaling", "Max Scaled Capital ($)", before.scalingPlan.maxScaleAmount, after.scalingPlan.maxScaleAmount, "high");
  push("s-sp", "Scaling", "Max Profit Split %", before.scalingPlan.maxProfitSplitPct, after.scalingPlan.maxProfitSplitPct, "high");

  return diffs;
}

/* ═══════════════ Deterministic Before vs After Actuarial Simulator ═══════════════ */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function approxNormal(rnd: () => number): number {
  return (rnd() + rnd() + rnd() - 1.5) * 1.4;
}

function simulatePhasePassPct(
  phase: EditablePhaseSpec,
  drawdownModel: EditDrawdownModel,
  seedOffset: number,
): number {
  const target = Math.max(0.5, phase.targetPct);
  const daily = Math.max(0.5, phase.dailyLossPct);
  const overall = Math.max(0.5, phase.maxDrawdownPct);
  const maxDays = phase.maxCalendarDays > 0 ? Math.max(5, Math.min(365, phase.maxCalendarDays)) : 90;
  const intradayPenalty = drawdownModel === "intraday_trailing" ? 0.55 : drawdownModel === "eod_trailing" ? 0.2 : 0;

  const cohort = 200;
  let passed = 0;

  for (let i = 0; i < cohort; i++) {
    const rnd = mulberry32(7001 + seedOffset * 131 + i * 7919);
    const skill = (rnd() * 2 - 1) * 0.28 + (rnd() < 0.16 ? 0.22 : -0.02);
    const vol = 1.05 + rnd() * 0.9;
    let equity = 0;
    let peak = 0;

    for (let day = 1; day <= maxDays; day++) {
      const dayPnl = skill + approxNormal(rnd) * vol;
      const swing = Math.abs(approxNormal(rnd)) * vol * intradayPenalty;
      const low = equity + Math.min(0, dayPnl) - swing;
      const high = equity + Math.max(0, dayPnl) + swing * 0.7;

      if (Math.min(dayPnl, low - equity) <= -daily) break;
      const refPeak =
        drawdownModel === "static"
          ? 0
          : drawdownModel === "eod_trailing"
            ? Math.min(peak, overall)
            : Math.max(peak, high);
      if (low - refPeak <= -overall) break;

      equity += dayPnl;
      if (equity > peak) peak = equity;
      if (equity >= target && day >= phase.minTradingDays) {
        passed++;
        break;
      }
    }
  }
  return Math.round((passed / cohort) * 1000) / 10;
}

export function estimateProgramEconomics(prog: EditableChallengeProgram): {
  passRatePct: number;
  avgFeeUsd: number;
  netMarginPct: number;
} {
  const passRatePct =
    prog.type === "instant" || prog.phases.length === 0
      ? 100
      : Math.round(
          prog.phases.reduce(
            (acc, ph, idx) => acc * (simulatePhasePassPct(ph, prog.drawdownModel, idx + 1) / 100),
            1,
          ) * 1000,
        ) / 10;

  const avgFeeUsd =
    prog.tiers.length > 0
      ? Math.round((prog.tiers.reduce((s, t) => s + t.feeUsd, 0) / prog.tiers.length) * 100) / 100
      : 0;
  const avgSize =
    prog.tiers.length > 0
      ? prog.tiers.reduce((s, t) => s + t.size, 0) / prog.tiers.length
      : 0;

  const payoutConv = prog.type === "instant" ? 0.24 : 0.42;
  const payoutProb = (passRatePct / 100) * payoutConv;
  const expectedPayout = payoutProb * avgSize * 0.042 * (prog.fundedRules.profitSplitPct / 100);
  const expectedRefund = prog.feeRefundable ? payoutProb * avgFeeUsd : 0;
  const drag = avgFeeUsd * 0.155;
  const net = avgFeeUsd - drag - expectedPayout - expectedRefund;
  const netMarginPct = avgFeeUsd > 0 ? Math.round((net / avgFeeUsd) * 1000) / 10 : 0;

  return { passRatePct, avgFeeUsd, netMarginPct };
}

export function computeActuarialDelta(
  before: EditableChallengeProgram,
  after: EditableChallengeProgram,
): ProgramActuarialDelta {
  const b = estimateProgramEconomics(before);
  const a = estimateProgramEconomics(after);
  return {
    beforePassRatePct: b.passRatePct,
    afterPassRatePct: a.passRatePct,
    deltaPassRatePct: Math.round((a.passRatePct - b.passRatePct) * 10) / 10,
    beforeNetMarginPct: b.netMarginPct,
    afterNetMarginPct: a.netMarginPct,
    deltaNetMarginPct: Math.round((a.netMarginPct - b.netMarginPct) * 10) / 10,
    beforeAvgFeeUsd: b.avgFeeUsd,
    afterAvgFeeUsd: a.avgFeeUsd,
    grandfatheredRunningAccounts: before.activeRunningAccounts,
    projected30dNewBuyers: before.projected30dBuyers,
  };
}

export function buildEditableProgramJson(
  prog: EditableChallengeProgram,
  versionNumber: number,
): string {
  return JSON.stringify(
    {
      schemaVersion: "2.0",
      versionNumber,
      exportedAt: new Date().toISOString(),
      program: prog,
    },
    null,
    2,
  );
}
