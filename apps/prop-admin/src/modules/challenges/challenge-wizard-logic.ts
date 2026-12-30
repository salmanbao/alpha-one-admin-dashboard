/**
 * Challenge Program Wizard — Pure Domain Logic & Actuarial Engine
 *
 * Zero React, DOM, or store imports. Powers:
 *  - Industry blueprint presets (2-Step Classic, 1-Step Express, Instant Pro, 3-Step Bootcamp, Swing)
 *  - Type transitions & template cloning / publish-payload mapping
 *  - Deterministic Monte Carlo cohort pass-rate simulation per phase
 *  - Institutional unit-economics & margin modeling (per 1,000 sales)
 *  - Per-tier pricing sanity ($/10K & inverted-tier detection)
 *  - Scaling ladder progression calculator
 *  - Step validation & pre-publish readiness audit
 *  - Interactive trader checkout preview pricing calculator
 */

import type { ChallengeTemplateRecord } from "@/modules/challenges/challenge-templates-store";

/* ═══════════════ Types ═══════════════ */

export type ChallengeProgramType = "1-step" | "2-step" | "3-step" | "instant";
export type DrawdownModelKey = "static" | "eod_trailing" | "intraday_trailing";
export type DrawdownBasis = "balance" | "equity";
export type TradingPlatformKey = "MT5" | "cTrader" | "TradeLocker" | "DXTrade" | "Match-Trader";
export type AssetClassKey = "FX" | "Metals" | "Indices" | "Crypto" | "Energy";
export type AddOnPricingMode = "flat_usd" | "pct_of_fee";
export type AddOnCategory = "payout" | "rules" | "split" | "protection";

export interface WizardSizeRow {
  id: string;
  size: number;
  price: number;
  split: number;
  resetFeeUsd: number;
}

export interface WizardPhaseRow {
  id: string;
  label: string;
  target: number;
  daily: number;
  overall: number;
  minDays: number;
  timeLimited: boolean;
  maxCalendarDays: number;
}

export interface WizardAddOnRow {
  id: string;
  name: string;
  price: number;
  pricingMode: AddOnPricingMode;
  attachRatePct: number;
  category: AddOnCategory;
}

export interface WizardFundedStage {
  profitSplitPct: number;
  payoutFrequency: string;
  firstWithdrawalDelay: string;
  minPayoutUsd: number;
  firstPayoutCapPct: number;
  minProfitableDaysForPayout: number;
  leverage: string;
  maxLotSize: number;
  allowWeekendHolding: boolean;
  allowNewsTrading: boolean;
  newsEmbargoMins: number;
  allowEaCopy: boolean;
  consistencyRule: boolean;
  consistencyMaxDayPct: number;
  stopLossRequired: boolean;
  prohibitHftMartingale: boolean;
}

export interface WizardScalingPlan {
  enabled: boolean;
  increaseSplitOnScale: boolean;
  triggerPayouts: number;
  scalePctPerStep: number;
  maxScaleAmount: number;
  maxProfitSplitPct: number;
}

export interface ChallengeWizardDraft {
  name: string;
  description: string;
  type: ChallengeProgramType;
  drawdownModel: DrawdownModelKey;
  drawdownBasis: DrawdownBasis;
  platforms: TradingPlatformKey[];
  assetClasses: AssetClassKey[];
  targetBridgeId: string;
  maxAllocationCapUsd: number;
  feeRefundableOnFirstPayout: boolean;
  sizes: WizardSizeRow[];
  phases: WizardPhaseRow[];
  inactivityLimitDays: number;
  fundedStage: WizardFundedStage;
  scalingPlan: WizardScalingPlan;
  addOns: WizardAddOnRow[];
}

export interface ChallengeBlueprintPreset {
  id: string;
  label: string;
  badge: string;
  tagline: string;
  draft: ChallengeWizardDraft;
}

export interface WizardReadinessIssue {
  id: string;
  step: number;
  severity: "blocker" | "warning" | "pass";
  title: string;
  detail: string;
}

export interface PhaseSimulationSummary {
  phaseId: string;
  label: string;
  passRatePct: number;
  dailyBreachPct: number;
  maxDdBreachPct: number;
  timeLimitFailPct: number;
  targetToDdRatio: number;
}

export interface TierEconomicsRow {
  id: string;
  size: number;
  price: number;
  resetFeeUsd: number;
  split: number;
  pricePer10kUsd: number;
  expectedPayoutLiabilityUsd: number;
  estNetMarginPct: number;
  pricingFlag: "ok" | "underpriced" | "inverted";
}

export interface WizardUnitEconomics {
  combinedPassRatePct: number;
  fundedPayoutConversionPct: number;
  avgTicketUsd: number;
  addOnAovUpliftUsd: number;
  effectiveArpuUsd: number;
  grossRevenuePer1kUsd: number;
  acquisitionDragPer1kUsd: number;
  expectedPayoutLiabilityPer1kUsd: number;
  expectedFeeRefundPer1kUsd: number;
  netMarginPer1kUsd: number;
  netMarginPct: number;
  breakEvenPassRatePct: number;
  healthBand: "healthy" | "tight" | "unprofitable" | "too-hard";
  phaseBreakdown: PhaseSimulationSummary[];
  tierEconomics: TierEconomicsRow[];
}

export interface ScalingLadderStep {
  stepIndex: number;
  triggerLabel: string;
  balanceUsd: number;
  profitSplitPct: number;
  cumulativeGrowthPct: number;
}

export interface CheckoutAddOnBreakdown {
  id: string;
  name: string;
  pricingMode: AddOnPricingMode;
  amount: number;
  computedUsd: number;
}

export interface CheckoutPreviewResult {
  baseFee: number;
  addOnsTotal: number;
  grandTotal: number;
  effectiveProfitSplit: number;
  feeRefundLabel: string;
  perAddOnPriceUsd: CheckoutAddOnBreakdown[];
}

export interface BridgeServerLite {
  id: string;
  name: string;
  platform: string;
  status: string;
}

/* ═══════════════ Constants & Presets ═══════════════ */

export const WIZARD_STEPS = [
  "Basic Info",
  "Pricing & Sizes",
  "Phase Configuration",
  "Funded Stage & Rules",
  "Scaling Plan",
  "Add-ons",
  "Review & Publish",
] as const;

export const ALL_PLATFORMS: TradingPlatformKey[] = [
  "MT5",
  "cTrader",
  "TradeLocker",
  "DXTrade",
  "Match-Trader",
];

export const ALL_ASSET_CLASSES: AssetClassKey[] = [
  "FX",
  "Metals",
  "Indices",
  "Crypto",
  "Energy",
];

export const STANDARD_ADDON_PRESETS: Omit<WizardAddOnRow, "id">[] = [
  {
    name: "90% Profit Split Boost",
    price: 20,
    pricingMode: "pct_of_fee",
    attachRatePct: 24,
    category: "split",
  },
  {
    name: "Weekly Payout Upgrade",
    price: 15,
    pricingMode: "pct_of_fee",
    attachRatePct: 18,
    category: "payout",
  },
  {
    name: "Zero Minimum Trading Days",
    price: 10,
    pricingMode: "pct_of_fee",
    attachRatePct: 14,
    category: "rules",
  },
  {
    name: "Express 24h Payout",
    price: 49,
    pricingMode: "flat_usd",
    attachRatePct: 16,
    category: "payout",
  },
  {
    name: "Weekend & News Holding Pass",
    price: 39,
    pricingMode: "flat_usd",
    attachRatePct: 20,
    category: "rules",
  },
  {
    name: "No Consistency Rule Waiver",
    price: 12,
    pricingMode: "pct_of_fee",
    attachRatePct: 15,
    category: "protection",
  },
];

export const CHALLENGE_BLUEPRINTS: ChallengeBlueprintPreset[] = [
  {
    id: "ftmo-2step-standard",
    label: "2-Step Standard",
    badge: "Most Popular",
    tagline: "Classic 8%/5% evaluation, static 5%/10% drawdown, 80% split, refundable fee.",
    draft: {
      name: "2-Step Standard Evaluation",
      description:
        "Industry-standard two-phase evaluation with static balance-based drawdown, unlimited calendar time, and refundable entry fee on first payout.",
      type: "2-step",
      drawdownModel: "static",
      drawdownBasis: "balance",
      platforms: ["MT5", "cTrader", "TradeLocker"],
      assetClasses: ["FX", "Metals", "Indices", "Crypto"],
      targetBridgeId: "",
      maxAllocationCapUsd: 400000,
      feeRefundableOnFirstPayout: true,
      sizes: [
        { id: "s-10k", size: 10000, price: 99, split: 80, resetFeeUsd: 79 },
        { id: "s-25k", size: 25000, price: 219, split: 80, resetFeeUsd: 175 },
        { id: "s-50k", size: 50000, price: 349, split: 80, resetFeeUsd: 279 },
        { id: "s-100k", size: 100000, price: 549, split: 80, resetFeeUsd: 439 },
        { id: "s-200k", size: 200000, price: 1049, split: 80, resetFeeUsd: 839 },
      ],
      phases: [
        { id: "p1", label: "Phase 1", target: 8, daily: 5, overall: 10, minDays: 4, timeLimited: false, maxCalendarDays: 0 },
        { id: "p2", label: "Phase 2", target: 5, daily: 5, overall: 10, minDays: 4, timeLimited: false, maxCalendarDays: 0 },
      ],
      inactivityLimitDays: 30,
      fundedStage: {
        profitSplitPct: 80,
        payoutFrequency: "Bi-Weekly",
        firstWithdrawalDelay: "14 days",
        minPayoutUsd: 100,
        firstPayoutCapPct: 0,
        minProfitableDaysForPayout: 3,
        leverage: "1:100",
        maxLotSize: 50,
        allowWeekendHolding: false,
        allowNewsTrading: false,
        newsEmbargoMins: 2,
        allowEaCopy: true,
        consistencyRule: false,
        consistencyMaxDayPct: 35,
        stopLossRequired: false,
        prohibitHftMartingale: true,
      },
      scalingPlan: {
        enabled: true,
        increaseSplitOnScale: true,
        triggerPayouts: 4,
        scalePctPerStep: 25,
        maxScaleAmount: 400000,
        maxProfitSplitPct: 90,
      },
      addOns: [
        { id: "a1", name: "90% Profit Split Boost", price: 20, pricingMode: "pct_of_fee", attachRatePct: 24, category: "split" },
        { id: "a2", name: "Weekend & News Holding Pass", price: 39, pricingMode: "flat_usd", attachRatePct: 18, category: "rules" },
      ],
    },
  },
  {
    id: "express-1step-eod",
    label: "1-Step Express",
    badge: "Fast Track",
    tagline: "Single 10% phase with EOD trailing 4%/6% drawdown and fast 14-day payouts.",
    draft: {
      name: "1-Step Express EOD",
      description:
        "Fast-track single-phase evaluation designed for confident traders. Hit 10% target while respecting 4% daily and 6% EOD trailing drawdown.",
      type: "1-step",
      drawdownModel: "eod_trailing",
      drawdownBasis: "equity",
      platforms: ["MT5", "TradeLocker"],
      assetClasses: ["FX", "Metals", "Indices"],
      targetBridgeId: "",
      maxAllocationCapUsd: 300000,
      feeRefundableOnFirstPayout: false,
      sizes: [
        { id: "s-10k", size: 10000, price: 119, split: 80, resetFeeUsd: 95 },
        { id: "s-25k", size: 25000, price: 249, split: 80, resetFeeUsd: 199 },
        { id: "s-50k", size: 50000, price: 399, split: 80, resetFeeUsd: 319 },
        { id: "s-100k", size: 100000, price: 599, split: 80, resetFeeUsd: 479 },
      ],
      phases: [
        { id: "p1", label: "Phase 1 (Express)", target: 10, daily: 4, overall: 6, minDays: 3, timeLimited: false, maxCalendarDays: 0 },
      ],
      inactivityLimitDays: 30,
      fundedStage: {
        profitSplitPct: 80,
        payoutFrequency: "Bi-Weekly",
        firstWithdrawalDelay: "14 days",
        minPayoutUsd: 100,
        firstPayoutCapPct: 5,
        minProfitableDaysForPayout: 4,
        leverage: "1:50",
        maxLotSize: 30,
        allowWeekendHolding: true,
        allowNewsTrading: false,
        newsEmbargoMins: 5,
        allowEaCopy: false,
        consistencyRule: true,
        consistencyMaxDayPct: 35,
        stopLossRequired: true,
        prohibitHftMartingale: true,
      },
      scalingPlan: {
        enabled: true,
        increaseSplitOnScale: true,
        triggerPayouts: 4,
        scalePctPerStep: 25,
        maxScaleAmount: 300000,
        maxProfitSplitPct: 90,
      },
      addOns: [
        { id: "a1", name: "Weekly Payout Upgrade", price: 15, pricingMode: "pct_of_fee", attachRatePct: 22, category: "payout" },
        { id: "a2", name: "Zero Minimum Trading Days", price: 10, pricingMode: "pct_of_fee", attachRatePct: 16, category: "rules" },
      ],
    },
  },
  {
    id: "instant-funded-pro",
    label: "Instant Funded Pro",
    badge: "Zero Eval",
    tagline: "Skip evaluation entirely. Higher upfront ticket, strict 3%/6% EOD trailing & 30% consistency.",
    draft: {
      name: "Instant Funded Pro",
      description:
        "Immediate access to simulated funded capital with zero evaluation steps. Governed by strict EOD trailing risk limits and a 30% best-day consistency cap.",
      type: "instant",
      drawdownModel: "eod_trailing",
      drawdownBasis: "equity",
      platforms: ["MT5", "DXTrade", "Match-Trader"],
      assetClasses: ["FX", "Metals", "Indices"],
      targetBridgeId: "",
      maxAllocationCapUsd: 100000,
      feeRefundableOnFirstPayout: false,
      sizes: [
        { id: "s-5k", size: 5000, price: 249, split: 75, resetFeeUsd: 199 },
        { id: "s-10k", size: 10000, price: 449, split: 75, resetFeeUsd: 359 },
        { id: "s-25k", size: 25000, price: 999, split: 75, resetFeeUsd: 799 },
        { id: "s-50k", size: 50000, price: 1899, split: 75, resetFeeUsd: 1499 },
      ],
      phases: [],
      inactivityLimitDays: 21,
      fundedStage: {
        profitSplitPct: 75,
        payoutFrequency: "Bi-Weekly",
        firstWithdrawalDelay: "14 days",
        minPayoutUsd: 150,
        firstPayoutCapPct: 4,
        minProfitableDaysForPayout: 5,
        leverage: "1:30",
        maxLotSize: 15,
        allowWeekendHolding: false,
        allowNewsTrading: false,
        newsEmbargoMins: 5,
        allowEaCopy: false,
        consistencyRule: true,
        consistencyMaxDayPct: 30,
        stopLossRequired: true,
        prohibitHftMartingale: true,
      },
      scalingPlan: {
        enabled: true,
        increaseSplitOnScale: true,
        triggerPayouts: 3,
        scalePctPerStep: 20,
        maxScaleAmount: 200000,
        maxProfitSplitPct: 85,
      },
      addOns: [
        { id: "a1", name: "90% Profit Split Boost", price: 25, pricingMode: "pct_of_fee", attachRatePct: 20, category: "split" },
        { id: "a2", name: "Express 24h Payout", price: 49, pricingMode: "flat_usd", attachRatePct: 18, category: "payout" },
      ],
    },
  },
  {
    id: "bootcamp-3step-lowcost",
    label: "3-Step Bootcamp",
    badge: "Low Entry",
    tagline: "Three gentle 6% stages with ultra-accessible entry pricing to maximize top-of-funnel volume.",
    draft: {
      name: "3-Step Bootcamp",
      description:
        "Affordable three-step consistency challenge built for disciplined traders seeking low upfront cost across three structured 6% profit milestones.",
      type: "3-step",
      drawdownModel: "static",
      drawdownBasis: "balance",
      platforms: ["MT5", "cTrader", "Match-Trader"],
      assetClasses: ["FX", "Metals", "Indices", "Energy"],
      targetBridgeId: "",
      maxAllocationCapUsd: 400000,
      feeRefundableOnFirstPayout: true,
      sizes: [
        { id: "s-10k", size: 10000, price: 49, split: 80, resetFeeUsd: 39 },
        { id: "s-25k", size: 25000, price: 99, split: 80, resetFeeUsd: 79 },
        { id: "s-50k", size: 50000, price: 169, split: 80, resetFeeUsd: 135 },
        { id: "s-100k", size: 100000, price: 299, split: 80, resetFeeUsd: 239 },
      ],
      phases: [
        { id: "p1", label: "Phase 1", target: 6, daily: 4, overall: 6, minDays: 3, timeLimited: true, maxCalendarDays: 60 },
        { id: "p2", label: "Phase 2", target: 6, daily: 4, overall: 6, minDays: 3, timeLimited: true, maxCalendarDays: 60 },
        { id: "p3", label: "Phase 3", target: 6, daily: 4, overall: 6, minDays: 3, timeLimited: true, maxCalendarDays: 60 },
      ],
      inactivityLimitDays: 30,
      fundedStage: {
        profitSplitPct: 80,
        payoutFrequency: "Bi-Weekly",
        firstWithdrawalDelay: "14 days",
        minPayoutUsd: 100,
        firstPayoutCapPct: 6,
        minProfitableDaysForPayout: 4,
        leverage: "1:50",
        maxLotSize: 25,
        allowWeekendHolding: true,
        allowNewsTrading: true,
        newsEmbargoMins: 2,
        allowEaCopy: true,
        consistencyRule: true,
        consistencyMaxDayPct: 40,
        stopLossRequired: true,
        prohibitHftMartingale: true,
      },
      scalingPlan: {
        enabled: true,
        increaseSplitOnScale: true,
        triggerPayouts: 4,
        scalePctPerStep: 25,
        maxScaleAmount: 400000,
        maxProfitSplitPct: 90,
      },
      addOns: [
        { id: "a1", name: "90% Profit Split Boost", price: 20, pricingMode: "pct_of_fee", attachRatePct: 28, category: "split" },
        { id: "a2", name: "No Consistency Rule Waiver", price: 15, pricingMode: "pct_of_fee", attachRatePct: 19, category: "protection" },
      ],
    },
  },
  {
    id: "swing-2step-weekend",
    label: "Swing 2-Step",
    badge: "News & Weekend",
    tagline: "Built for position traders: 1:30 leverage, full news trading & weekend holds enabled.",
    draft: {
      name: "Swing 2-Step (News & Weekend)",
      description:
        "Evaluation tailored to swing and macro traders with conservative 1:30 leverage, unrestricted high-impact news trading, and weekend holding included.",
      type: "2-step",
      drawdownModel: "static",
      drawdownBasis: "balance",
      platforms: ["MT5", "cTrader", "TradeLocker"],
      assetClasses: ["FX", "Metals", "Indices", "Crypto", "Energy"],
      targetBridgeId: "",
      maxAllocationCapUsd: 400000,
      feeRefundableOnFirstPayout: true,
      sizes: [
        { id: "s-10k", size: 10000, price: 119, split: 80, resetFeeUsd: 95 },
        { id: "s-25k", size: 25000, price: 249, split: 80, resetFeeUsd: 199 },
        { id: "s-50k", size: 50000, price: 379, split: 80, resetFeeUsd: 305 },
        { id: "s-100k", size: 100000, price: 599, split: 80, resetFeeUsd: 479 },
      ],
      phases: [
        { id: "p1", label: "Phase 1", target: 10, daily: 5, overall: 10, minDays: 4, timeLimited: false, maxCalendarDays: 0 },
        { id: "p2", label: "Phase 2", target: 5, daily: 5, overall: 10, minDays: 4, timeLimited: false, maxCalendarDays: 0 },
      ],
      inactivityLimitDays: 45,
      fundedStage: {
        profitSplitPct: 80,
        payoutFrequency: "Bi-Weekly",
        firstWithdrawalDelay: "14 days",
        minPayoutUsd: 100,
        firstPayoutCapPct: 0,
        minProfitableDaysForPayout: 3,
        leverage: "1:30",
        maxLotSize: 40,
        allowWeekendHolding: true,
        allowNewsTrading: true,
        newsEmbargoMins: 0,
        allowEaCopy: true,
        consistencyRule: false,
        consistencyMaxDayPct: 35,
        stopLossRequired: false,
        prohibitHftMartingale: true,
      },
      scalingPlan: {
        enabled: true,
        increaseSplitOnScale: true,
        triggerPayouts: 4,
        scalePctPerStep: 25,
        maxScaleAmount: 400000,
        maxProfitSplitPct: 90,
      },
      addOns: [
        { id: "a1", name: "90% Profit Split Boost", price: 20, pricingMode: "pct_of_fee", attachRatePct: 22, category: "split" },
        { id: "a2", name: "Express 24h Payout", price: 49, pricingMode: "flat_usd", attachRatePct: 16, category: "payout" },
      ],
    },
  },
];

/* ═══════════════ Helpers & Cloning ═══════════════ */

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createDefaultWizardDraft(): ChallengeWizardDraft {
  return deepClone(CHALLENGE_BLUEPRINTS[0].draft);
}

export function cloneBlueprintDraft(blueprintId: string): ChallengeWizardDraft {
  const found = CHALLENGE_BLUEPRINTS.find((b) => b.id === blueprintId) ?? CHALLENGE_BLUEPRINTS[0];
  return deepClone(found.draft);
}

export function applyChallengeTypePreset(
  draft: ChallengeWizardDraft,
  nextType: ChallengeProgramType,
): ChallengeWizardDraft {
  const next = deepClone(draft);
  next.type = nextType;
  if (nextType === "instant") {
    next.phases = [];
    return next;
  }
  const desiredCount = nextType === "1-step" ? 1 : nextType === "2-step" ? 2 : 3;
  const templates: WizardPhaseRow[] =
    nextType === "1-step"
      ? [{ id: "p1", label: "Phase 1 (Express)", target: 10, daily: 4, overall: 6, minDays: 3, timeLimited: false, maxCalendarDays: 0 }]
      : nextType === "2-step"
        ? [
            { id: "p1", label: "Phase 1", target: 8, daily: 5, overall: 10, minDays: 4, timeLimited: false, maxCalendarDays: 0 },
            { id: "p2", label: "Phase 2", target: 5, daily: 5, overall: 10, minDays: 4, timeLimited: false, maxCalendarDays: 0 },
          ]
        : [
            { id: "p1", label: "Phase 1", target: 6, daily: 4, overall: 6, minDays: 3, timeLimited: true, maxCalendarDays: 60 },
            { id: "p2", label: "Phase 2", target: 6, daily: 4, overall: 6, minDays: 3, timeLimited: true, maxCalendarDays: 60 },
            { id: "p3", label: "Phase 3", target: 6, daily: 4, overall: 6, minDays: 3, timeLimited: true, maxCalendarDays: 60 },
          ];

  if (next.phases.length === desiredCount) {
    return next;
  }
  const merged: WizardPhaseRow[] = [];
  for (let i = 0; i < desiredCount; i++) {
    merged.push(next.phases[i] ? { ...next.phases[i] } : { ...templates[i] });
  }
  next.phases = merged;
  return next;
}

export function draftFromPublishedTemplate(tpl: ChallengeTemplateRecord): ChallengeWizardDraft {
  return {
    name: `${tpl.name} (Copy)`,
    description: tpl.description,
    type: tpl.type,
    drawdownModel: tpl.drawdownModel,
    drawdownBasis: tpl.drawdownModel === "static" ? "balance" : "equity",
    platforms: ["MT5", "cTrader", "TradeLocker"],
    assetClasses: ["FX", "Metals", "Indices"],
    targetBridgeId: "",
    maxAllocationCapUsd: Math.max(400000, ...tpl.sizes.map((s) => s.size * 2)),
    feeRefundableOnFirstPayout: tpl.type !== "instant",
    sizes: tpl.sizes.map((s, idx) => ({
      id: s.id || `s-${idx + 1}`,
      size: s.size,
      price: s.price,
      split: s.split,
      resetFeeUsd: Math.round(s.price * 0.8),
    })),
    phases: tpl.phases.map((p, idx) => ({
      id: p.id || `p-${idx + 1}`,
      label: p.label,
      target: p.target,
      daily: p.daily,
      overall: p.overall,
      minDays: p.minDays,
      timeLimited: p.timeLimited,
      maxCalendarDays: p.timeLimited ? 30 : 0,
    })),
    inactivityLimitDays: 30,
    fundedStage: {
      profitSplitPct: tpl.fundedStage.profitSplitPct,
      payoutFrequency: tpl.fundedStage.payoutFrequency,
      firstWithdrawalDelay: tpl.fundedStage.firstWithdrawalDelay,
      minPayoutUsd: tpl.fundedStage.minPayoutUsd,
      firstPayoutCapPct: 0,
      minProfitableDaysForPayout: 3,
      leverage: tpl.fundedStage.leverage,
      maxLotSize: tpl.fundedStage.maxLotSize,
      allowWeekendHolding: tpl.fundedStage.allowWeekendHolding,
      allowNewsTrading: tpl.fundedStage.allowNewsTrading,
      newsEmbargoMins: tpl.fundedStage.allowNewsTrading ? 0 : 2,
      allowEaCopy: tpl.fundedStage.allowEaCopy,
      consistencyRule: tpl.fundedStage.consistencyRule,
      consistencyMaxDayPct: 35,
      stopLossRequired: false,
      prohibitHftMartingale: true,
    },
    scalingPlan: { ...tpl.scalingPlan },
    addOns: tpl.addOns.map((a, idx) => ({
      id: a.id || `a-${idx + 1}`,
      name: a.name,
      price: a.price,
      pricingMode: "flat_usd",
      attachRatePct: 18,
      category: "payout",
    })),
  };
}

export function toPublishTemplatePayload(
  draft: ChallengeWizardDraft,
  publishedBy: string,
): Omit<ChallengeTemplateRecord, "id" | "publishedAt"> {
  const avgFee =
    draft.sizes.length > 0
      ? draft.sizes.reduce((sum, s) => sum + Math.max(0, s.price), 0) / draft.sizes.length
      : 0;
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    type: draft.type,
    drawdownModel: draft.drawdownModel,
    sizes: draft.sizes.map((s) => ({
      id: s.id,
      size: Math.max(0, Number(s.size) || 0),
      price: Math.max(0, Number(s.price) || 0),
      split: Math.min(100, Math.max(1, Number(s.split) || draft.fundedStage.profitSplitPct)),
    })),
    phases: draft.phases.map((p) => ({
      id: p.id,
      label: p.label.trim() || "Phase",
      target: Math.max(0, Number(p.target) || 0),
      daily: Math.max(0, Number(p.daily) || 0),
      overall: Math.max(0, Number(p.overall) || 0),
      minDays: Math.max(0, Math.round(Number(p.minDays) || 0)),
      timeLimited: Boolean(p.timeLimited),
    })),
    fundedStage: {
      profitSplitPct: draft.fundedStage.profitSplitPct,
      payoutFrequency: draft.fundedStage.payoutFrequency,
      firstWithdrawalDelay: draft.fundedStage.firstWithdrawalDelay,
      minPayoutUsd: draft.fundedStage.minPayoutUsd,
      leverage: draft.fundedStage.leverage,
      maxLotSize: draft.fundedStage.maxLotSize,
      allowWeekendHolding: draft.fundedStage.allowWeekendHolding,
      allowNewsTrading: draft.fundedStage.allowNewsTrading,
      allowEaCopy: draft.fundedStage.allowEaCopy,
      consistencyRule: draft.fundedStage.consistencyRule,
    },
    scalingPlan: {
      enabled: draft.scalingPlan.enabled,
      increaseSplitOnScale: draft.scalingPlan.increaseSplitOnScale,
      triggerPayouts: draft.scalingPlan.triggerPayouts,
      scalePctPerStep: draft.scalingPlan.scalePctPerStep,
      maxScaleAmount: draft.scalingPlan.maxScaleAmount,
      maxProfitSplitPct: draft.scalingPlan.maxProfitSplitPct,
    },
    addOns: draft.addOns.map((a) => ({
      id: a.id,
      name: a.name.trim(),
      price:
        a.pricingMode === "pct_of_fee"
          ? Math.round((avgFee * Math.max(0, a.price)) / 100)
          : Math.round(Math.max(0, a.price)),
    })),
    publishedBy: publishedBy || "Admin",
  };
}

/* ═══════════════ Deterministic Cohort Pass-Rate Simulator ═══════════════ */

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

export function computePhasePassRate(
  phase: WizardPhaseRow,
  drawdownModel: DrawdownModelKey,
  consistencyRule: boolean,
  consistencyMaxDayPct: number,
  seedOffset = 0,
): PhaseSimulationSummary {
  const target = Math.max(0.1, Number(phase.target) || 0.1);
  const daily = Math.max(0.1, Number(phase.daily) || 0.1);
  const overall = Math.max(0.1, Number(phase.overall) || 0.1);
  const minDays = Math.max(0, Math.round(Number(phase.minDays) || 0));
  const maxDays =
    phase.timeLimited && phase.maxCalendarDays > 0
      ? Math.max(minDays || 1, Math.min(365, Math.round(phase.maxCalendarDays)))
      : 90;

  const cohort = 250;

  let passed = 0;
  let dailyBreach = 0;
  let maxDdBreach = 0;
  let timeLimitFail = 0;

  const intradayPenalty = drawdownModel === "intraday_trailing" ? 0.55 : drawdownModel === "eod_trailing" ? 0.2 : 0;

  for (let i = 0; i < cohort; i++) {
    // Common Random Numbers: seed each trader independently so comparing
    // drawdown models or profit targets evaluates the exact same cohort paths.
    const rnd = mulberry32(1337 + seedOffset * 97 + i * 7919);
    // Realistic retail-trader cohort skill distribution in percentage points/day.
    const skill = (rnd() * 2 - 1) * 0.28 + (rnd() < 0.16 ? 0.22 : -0.02);
    const vol = 1.05 + rnd() * 0.9; // daily std dev in % points

    let equity = 0;
    let peak = 0;
    let bestDayProfit = 0;
    let outcome: "pass" | "daily" | "max" | "time" | null = null;

    for (let day = 1; day <= maxDays && outcome === null; day++) {
      const dayPnl = skill + approxNormal(rnd) * vol;
      const intradaySwingDown = Math.abs(approxNormal(rnd)) * vol * intradayPenalty;
      const startOfDayEquity = equity;
      const intradayLow = startOfDayEquity + Math.min(0, dayPnl) - intradaySwingDown;
      const intradayHigh = startOfDayEquity + Math.max(0, dayPnl) + intradaySwingDown * 0.7;

      // Evaluate daily loss limit
      const dailyLoss = Math.min(dayPnl, intradayLow - startOfDayEquity);
      if (dailyLoss <= -daily) {
        outcome = "daily";
        break;
      }

      // Evaluate overall drawdown limit by model
      const refPeak =
        drawdownModel === "static"
          ? 0
          : drawdownModel === "eod_trailing"
            ? Math.min(peak, overall) // EOD locks at breakeven after reaching overall gain
            : Math.max(peak, intradayHigh);

      if (intradayLow - refPeak <= -overall) {
        outcome = "max";
        break;
      }

      equity += dayPnl;
      if (dayPnl > bestDayProfit) {
        bestDayProfit = dayPnl;
      }
      if (equity > peak) {
        peak = equity;
      }

      // Check pass condition (target + min days + optional consistency cap)
      if (equity >= target && day >= minDays) {
        const consistencyOk =
          !consistencyRule ||
          consistencyMaxDayPct <= 0 ||
          bestDayProfit <= (equity * Math.max(5, consistencyMaxDayPct)) / 100;
        if (consistencyOk) {
          outcome = "pass";
        }
      }
    }

    if (outcome === "pass") passed++;
    else if (outcome === "daily") dailyBreach++;
    else if (outcome === "max") maxDdBreach++;
    else timeLimitFail++;
  }

  return {
    phaseId: phase.id,
    label: phase.label,
    passRatePct: round1((passed / cohort) * 100),
    dailyBreachPct: round1((dailyBreach / cohort) * 100),
    maxDdBreachPct: round1((maxDdBreach / cohort) * 100),
    timeLimitFailPct: round1((timeLimitFail / cohort) * 100),
    targetToDdRatio: round2(target / overall),
  };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/* ═══════════════ Unit Economics & Margin Engine ═══════════════ */

const ACQUISITION_DRAG_RATE = 0.155; // 12% affiliate + 3.5% PSP fees
const AVG_WITHDRAWAL_PCT_OF_ACCOUNT = 0.042; // 4.2% net avg payout cycle per funded payout winner

export function computeWizardUnitEconomics(draft: ChallengeWizardDraft): WizardUnitEconomics {
  const phaseBreakdown: PhaseSimulationSummary[] =
    draft.type === "instant" || draft.phases.length === 0
      ? []
      : draft.phases.map((phase, idx) =>
          computePhasePassRate(
            phase,
            draft.drawdownModel,
            draft.fundedStage.consistencyRule,
            draft.fundedStage.consistencyMaxDayPct,
            idx + 1,
          ),
        );

  const combinedPassRatePct =
    draft.type === "instant"
      ? 100
      : phaseBreakdown.length === 0
        ? 0
        : round1(
            phaseBreakdown.reduce((acc, p) => acc * (p.passRatePct / 100), 1) * 100,
          );

  const fundedPayoutConversionPct = draft.type === "instant" ? 24 : 42;
  const payoutProbFromSale = (combinedPassRatePct / 100) * (fundedPayoutConversionPct / 100);

  const validSizes = draft.sizes.filter((s) => s.size > 0 && s.price >= 0);
  const avgTicketUsd =
    validSizes.length > 0
      ? round2(validSizes.reduce((sum, s) => sum + s.price, 0) / validSizes.length)
      : 0;

  const addOnAovUpliftUsd = round2(
    draft.addOns.reduce((sum, a) => {
      const attach = Math.min(100, Math.max(0, a.attachRatePct)) / 100;
      const unitUsd = a.pricingMode === "pct_of_fee" ? (avgTicketUsd * Math.max(0, a.price)) / 100 : Math.max(0, a.price);
      return sum + unitUsd * attach;
    }, 0),
  );

  const effectiveArpuUsd = round2(avgTicketUsd + addOnAovUpliftUsd);
  const avgAccountSize =
    validSizes.length > 0
      ? validSizes.reduce((sum, s) => sum + s.size, 0) / validSizes.length
      : 0;

  const fundedSplitRate = Math.min(100, Math.max(0, draft.fundedStage.profitSplitPct)) / 100;
  const expectedPayoutPerWinner = avgAccountSize * AVG_WITHDRAWAL_PCT_OF_ACCOUNT * fundedSplitRate;
  const expectedPayoutPerSale = payoutProbFromSale * expectedPayoutPerWinner;
  const expectedFeeRefundPerSale = draft.feeRefundableOnFirstPayout
    ? payoutProbFromSale * avgTicketUsd
    : 0;

  const grossRevenuePer1kUsd = Math.round(effectiveArpuUsd * 1000);
  const acquisitionDragPer1kUsd = Math.round(grossRevenuePer1kUsd * ACQUISITION_DRAG_RATE);
  const expectedPayoutLiabilityPer1kUsd = Math.round(expectedPayoutPerSale * 1000);
  const expectedFeeRefundPer1kUsd = Math.round(expectedFeeRefundPerSale * 1000);
  const netMarginPer1kUsd =
    grossRevenuePer1kUsd -
    acquisitionDragPer1kUsd -
    expectedPayoutLiabilityPer1kUsd -
    expectedFeeRefundPer1kUsd;

  const netMarginPct =
    grossRevenuePer1kUsd > 0 ? round1((netMarginPer1kUsd / grossRevenuePer1kUsd) * 100) : 0;

  const costPerPasser =
    (fundedPayoutConversionPct / 100) *
    (expectedPayoutPerWinner + (draft.feeRefundableOnFirstPayout ? avgTicketUsd : 0));
  const netFeeAfterDrag = effectiveArpuUsd * (1 - ACQUISITION_DRAG_RATE);
  const breakEvenPassRatePct =
    costPerPasser > 0 ? round1(Math.min(100, (netFeeAfterDrag / costPerPasser) * 100)) : 100;

  const healthBand: WizardUnitEconomics["healthBand"] =
    netMarginPct < 0
      ? "unprofitable"
      : combinedPassRatePct < 2 && draft.type !== "instant"
        ? "too-hard"
        : netMarginPct < 20
          ? "tight"
          : "healthy";

  // Per-tier economics & pricing inversion detection
  const sortedBySize = [...draft.sizes].sort((a, b) => a.size - b.size);
  const tierEconomics: TierEconomicsRow[] = draft.sizes.map((s) => {
    const pricePer10kUsd = s.size > 0 ? round2((s.price / s.size) * 10000) : 0;
    const tierSplitRate = Math.min(100, Math.max(0, s.split || draft.fundedStage.profitSplitPct)) / 100;
    const expectedPayoutLiabilityUsd = round2(
      payoutProbFromSale * s.size * AVG_WITHDRAWAL_PCT_OF_ACCOUNT * tierSplitRate,
    );
    const tierRefundLiability = draft.feeRefundableOnFirstPayout ? payoutProbFromSale * s.price : 0;
    const tierNet = s.price * (1 - ACQUISITION_DRAG_RATE) - expectedPayoutLiabilityUsd - tierRefundLiability;
    const estNetMarginPct = s.price > 0 ? round1((tierNet / s.price) * 100) : 0;

    let pricingFlag: TierEconomicsRow["pricingFlag"] = "ok";
    const idxInSorted = sortedBySize.findIndex((row) => row.id === s.id);
    if (idxInSorted > 0) {
      const prev = sortedBySize[idxInSorted - 1];
      const prevPer10k = prev.size > 0 ? (prev.price / prev.size) * 10000 : 0;
      if (pricePer10kUsd > prevPer10k + 0.5) {
        pricingFlag = "inverted";
      }
    }
    const minReasonablePer10k = draft.type === "3-step" ? 22 : draft.type === "instant" ? 180 : 35;
    if (pricingFlag === "ok" && s.size > 0 && pricePer10kUsd < minReasonablePer10k) {
      pricingFlag = "underpriced";
    }

    return {
      id: s.id,
      size: s.size,
      price: s.price,
      resetFeeUsd: s.resetFeeUsd,
      split: s.split,
      pricePer10kUsd,
      expectedPayoutLiabilityUsd,
      estNetMarginPct,
      pricingFlag,
    };
  });

  return {
    combinedPassRatePct,
    fundedPayoutConversionPct,
    avgTicketUsd,
    addOnAovUpliftUsd,
    effectiveArpuUsd,
    grossRevenuePer1kUsd,
    acquisitionDragPer1kUsd,
    expectedPayoutLiabilityPer1kUsd,
    expectedFeeRefundPer1kUsd,
    netMarginPer1kUsd,
    netMarginPct,
    breakEvenPassRatePct,
    healthBand,
    phaseBreakdown,
    tierEconomics,
  };
}

/* ═══════════════ Scaling Ladder Calculator ═══════════════ */

export function computeScalingLadder(
  draft: ChallengeWizardDraft,
  baseSizeUsd: number,
): ScalingLadderStep[] {
  const start = Math.max(1000, baseSizeUsd || 100000);
  const startSplit = draft.fundedStage.profitSplitPct;
  const maxBalance = Math.max(start, draft.scalingPlan.maxScaleAmount || start);
  const stepGrowthPct = Math.max(1, draft.scalingPlan.scalePctPerStep || 25);
  const triggerEvery = Math.max(1, Math.round(draft.scalingPlan.triggerPayouts || 4));
  const maxSplit = Math.max(startSplit, draft.scalingPlan.maxProfitSplitPct || startSplit);

  const steps: ScalingLadderStep[] = [
    {
      stepIndex: 0,
      triggerLabel: "Initial Funded",
      balanceUsd: start,
      profitSplitPct: startSplit,
      cumulativeGrowthPct: 0,
    },
  ];

  if (!draft.scalingPlan.enabled || maxBalance <= start) {
    return steps;
  }

  let currentBalance = start;
  let currentSplit = startSplit;

  for (let i = 1; i <= 6 && currentBalance < maxBalance; i++) {
    currentBalance = Math.min(maxBalance, Math.round(currentBalance * (1 + stepGrowthPct / 100)));
    if (draft.scalingPlan.increaseSplitOnScale && currentSplit < maxSplit) {
      currentSplit = Math.min(maxSplit, currentSplit + 5);
    }
    steps.push({
      stepIndex: i,
      triggerLabel: `After ${i * triggerEvery} payouts`,
      balanceUsd: currentBalance,
      profitSplitPct: currentSplit,
      cumulativeGrowthPct: round1(((currentBalance - start) / start) * 100),
    });
  }

  return steps;
}

/* ═══════════════ Validation & Readiness Audit ═══════════════ */

export function validateWizardStep(step: number, draft: ChallengeWizardDraft): string[] {
  const errors: string[] = [];

  if (step === 0) {
    if (!draft.name.trim()) errors.push("Challenge name is required.");
    if (draft.platforms.length === 0) errors.push("Select at least one supported trading platform.");
    if (draft.assetClasses.length === 0) errors.push("Select at least one tradable asset class.");
    if (draft.maxAllocationCapUsd <= 0) errors.push("Max allocation cap per trader must be greater than $0.");
  }

  if (step === 1) {
    if (draft.sizes.length === 0) {
      errors.push("Add at least one account size tier.");
    } else {
      const seen = new Set<number>();
      for (const s of draft.sizes) {
        if (s.size <= 0) errors.push("Every tier must have an account size greater than $0.");
        if (s.price <= 0) errors.push(`Entry fee for $${s.size.toLocaleString()} must be greater than $0.`);
        if (s.split < 1 || s.split > 100) errors.push(`Profit split for $${s.size.toLocaleString()} must be between 1% and 100%.`);
        if (seen.has(s.size)) errors.push(`Duplicate account size tier detected: $${s.size.toLocaleString()}.`);
        seen.add(s.size);
      }
    }
  }

  if (step === 2) {
    if (draft.type !== "instant" && draft.phases.length === 0) {
      errors.push("Evaluation programs require at least one phase.");
    }
    if (draft.inactivityLimitDays < 1) {
      errors.push("Inactivity auto-breach limit must be at least 1 day.");
    }
    for (const p of draft.phases) {
      if (p.target <= 0) errors.push(`${p.label}: Profit target must be greater than 0%.`);
      if (p.daily <= 0) errors.push(`${p.label}: Daily loss limit must be greater than 0%.`);
      if (p.overall <= 0) errors.push(`${p.label}: Max overall drawdown must be greater than 0%.`);
      if (p.daily >= p.overall) {
        errors.push(`${p.label}: Daily loss (${p.daily}%) must be strictly lower than overall drawdown (${p.overall}%).`);
      }
      if (p.timeLimited && p.maxCalendarDays < Math.max(1, p.minDays)) {
        errors.push(`${p.label}: Max calendar days (${p.maxCalendarDays}) must be at least min trading days (${Math.max(1, p.minDays)}).`);
      }
    }
  }

  if (step === 3) {
    const f = draft.fundedStage;
    if (f.profitSplitPct < 10 || f.profitSplitPct > 100) {
      errors.push("Funded profit split must be between 10% and 100%.");
    }
    if (f.minPayoutUsd < 0) errors.push("Minimum payout cannot be negative.");
    if (f.firstPayoutCapPct < 0 || f.firstPayoutCapPct > 100) {
      errors.push("First payout cap % must be between 0 (uncapped) and 100%.");
    }
    if (f.consistencyRule && (f.consistencyMaxDayPct < 10 || f.consistencyMaxDayPct > 90)) {
      errors.push("Consistency max best-day share must be between 10% and 90%.");
    }
  }

  if (step === 4 && draft.scalingPlan.enabled) {
    const maxTier = Math.max(0, ...draft.sizes.map((s) => s.size));
    if (draft.scalingPlan.maxScaleAmount < maxTier) {
      errors.push(`Max scale amount ($${draft.scalingPlan.maxScaleAmount.toLocaleString()}) must be at least the largest tier ($${maxTier.toLocaleString()}).`);
    }
    if (draft.scalingPlan.maxProfitSplitPct < draft.fundedStage.profitSplitPct) {
      errors.push(`Max profit split (${draft.scalingPlan.maxProfitSplitPct}%) cannot be lower than starting funded split (${draft.fundedStage.profitSplitPct}%).`);
    }
    if (draft.scalingPlan.scalePctPerStep < 5 || draft.scalingPlan.scalePctPerStep > 100) {
      errors.push("Scale % per step must be between 5% and 100%.");
    }
  }

  if (step === 5) {
    for (const a of draft.addOns) {
      if (!a.name.trim()) errors.push("Every add-on must have a name.");
      if (a.price < 0) errors.push(`Add-on "${a.name}" cannot have a negative price.`);
    }
  }

  return errors;
}

export function auditWizardReadiness(
  draft: ChallengeWizardDraft,
  bridgeServers: BridgeServerLite[],
): WizardReadinessIssue[] {
  const issues: WizardReadinessIssue[] = [];
  const economics = computeWizardUnitEconomics(draft);

  // Step 0 checks
  if (!draft.name.trim()) {
    issues.push({
      id: "name-missing",
      step: 0,
      severity: "blocker",
      title: "Program name missing",
      detail: "Enter a clear trader-facing challenge name before publishing.",
    });
  } else if (draft.description.trim().length < 20) {
    issues.push({
      id: "desc-short",
      step: 0,
      severity: "warning",
      title: "Short marketing description",
      detail: "Add at least 20 characters explaining rules and payout cadence for the Trader Portal.",
    });
  } else {
    issues.push({
      id: "basic-ok",
      step: 0,
      severity: "pass",
      title: "Identity & description configured",
      detail: `${draft.name} (${draft.type}, ${draft.drawdownModel.replace(/_/g, " ")})`,
    });
  }

  if (draft.platforms.length === 0) {
    issues.push({
      id: "platforms-empty",
      step: 0,
      severity: "blocker",
      title: "No trading platforms selected",
      detail: "Select at least one execution platform (MT5, cTrader, TradeLocker, DXTrade, or Match-Trader).",
    });
  }

  if (draft.assetClasses.length === 0) {
    issues.push({
      id: "assets-empty",
      step: 0,
      severity: "blocker",
      title: "No asset classes enabled",
      detail: "Select at least one tradable instrument group.",
    });
  }

  if (!draft.targetBridgeId) {
    issues.push({
      id: "bridge-unassigned",
      step: 0,
      severity: "warning",
      title: "Target bridge server not pinned",
      detail: "Provisioning will fall back to default routing rules until a bridge server is assigned.",
    });
  } else {
    const matched = bridgeServers.find((s) => s.id === draft.targetBridgeId);
    if (!matched) {
      issues.push({
        id: "bridge-missing",
        step: 0,
        severity: "warning",
        title: "Assigned bridge server not found",
        detail: "Selected bridge ID is not present in the active server catalog.",
      });
    } else if (matched.status.toLowerCase() !== "healthy" && matched.status.toLowerCase() !== "online" && matched.status.toLowerCase() !== "connected") {
      issues.push({
        id: "bridge-degraded",
        step: 0,
        severity: "warning",
        title: `Target bridge ${matched.name} is ${matched.status}`,
        detail: "Verify bridge connectivity before routing live challenge purchases.",
      });
    } else {
      issues.push({
        id: "bridge-ok",
        step: 0,
        severity: "pass",
        title: `Bridge pinned to ${matched.name}`,
        detail: `${matched.platform} · status: ${matched.status}`,
      });
    }
  }

  // Step 1 checks
  const seenSizes = new Set<number>();
  let dupSize = false;
  for (const s of draft.sizes) {
    if (seenSizes.has(s.size)) dupSize = true;
    seenSizes.add(s.size);
  }
  if (draft.sizes.length === 0) {
    issues.push({
      id: "sizes-empty",
      step: 1,
      severity: "blocker",
      title: "No account size tiers",
      detail: "Add at least one account size and ticket price.",
    });
  } else if (dupSize) {
    issues.push({
      id: "sizes-dup",
      step: 1,
      severity: "blocker",
      title: "Duplicate account size tiers",
      detail: "Each account size tier must be unique inside a program.",
    });
  }

  const inverted = economics.tierEconomics.filter((t) => t.pricingFlag === "inverted");
  if (inverted.length > 0) {
    issues.push({
      id: "tier-inverted",
      step: 1,
      severity: "warning",
      title: "Inverted tier pricing ($ per $10K)",
      detail: `${inverted.length} larger tier(s) cost more per $10K of capital than a smaller tier, discouraging upgrades.`,
    });
  }
  const underpriced = economics.tierEconomics.filter((t) => t.pricingFlag === "underpriced");
  if (underpriced.length > 0) {
    issues.push({
      id: "tier-underpriced",
      step: 1,
      severity: "warning",
      title: "Aggressive discount detected",
      detail: `${underpriced.length} tier(s) are priced below typical industry $/10K floor.`,
    });
  }

  // Step 2 checks
  if (draft.type === "instant" && draft.phases.length > 0) {
    issues.push({
      id: "instant-has-phases",
      step: 2,
      severity: "blocker",
      title: "Instant program cannot have evaluation phases",
      detail: "Remove evaluation phases or switch challenge type away from Instant Funded.",
    });
  }
  if (draft.type !== "instant" && draft.phases.length === 0) {
    issues.push({
      id: "eval-no-phases",
      step: 2,
      severity: "blocker",
      title: "Evaluation program has zero phases",
      detail: "Configure at least one evaluation phase or switch to Instant Funded.",
    });
  }
  for (const p of draft.phases) {
    if (p.daily >= p.overall) {
      issues.push({
        id: `phase-dd-${p.id}`,
        step: 2,
        severity: "blocker",
        title: `${p.label}: Daily loss >= Overall drawdown`,
        detail: `Daily loss (${p.daily}%) must be strictly smaller than max overall drawdown (${p.overall}%).`,
      });
    }
    if (p.target < p.daily) {
      issues.push({
        id: `phase-easy-${p.id}`,
        step: 2,
        severity: "warning",
        title: `${p.label}: Profit target below daily loss limit`,
        detail: `Target (${p.target}%) < daily loss (${p.daily}%) creates high single-day pass exposure.`,
      });
    }
    if (p.timeLimited && p.maxCalendarDays < Math.max(1, p.minDays)) {
      issues.push({
        id: `phase-days-${p.id}`,
        step: 2,
        severity: "blocker",
        title: `${p.label}: Invalid calendar day cap`,
        detail: `Max calendar days (${p.maxCalendarDays}) is shorter than min trading days (${p.minDays}).`,
      });
    }
  }

  // Step 4 checks
  if (draft.scalingPlan.enabled) {
    const largest = Math.max(0, ...draft.sizes.map((s) => s.size));
    if (draft.scalingPlan.maxProfitSplitPct < draft.fundedStage.profitSplitPct) {
      issues.push({
        id: "scale-split",
        step: 4,
        severity: "blocker",
        title: "Scaling max split below funded split",
        detail: `Max split (${draft.scalingPlan.maxProfitSplitPct}%) must be >= starting funded split (${draft.fundedStage.profitSplitPct}%).`,
      });
    }
    if (draft.scalingPlan.maxScaleAmount < largest) {
      issues.push({
        id: "scale-cap",
        step: 4,
        severity: "blocker",
        title: "Scaling cap below largest account tier",
        detail: `Max scale amount ($${draft.scalingPlan.maxScaleAmount.toLocaleString()}) must be >= $${largest.toLocaleString()}.`,
      });
    }
  }

  // Actuarial & profitability audit
  if (economics.netMarginPct < 0) {
    issues.push({
      id: "econ-negative",
      step: 1,
      severity: "warning",
      title: `Negative estimated net margin (${economics.netMarginPct}%)`,
      detail: `Expected payout liability + drag exceeds fee intake by $${Math.abs(economics.netMarginPer1kUsd).toLocaleString()} per 1,000 sales. Raise ticket prices or tighten rules.`,
    });
  } else if (economics.netMarginPct < 20) {
    issues.push({
      id: "econ-tight",
      step: 1,
      severity: "warning",
      title: `Tight estimated net margin (${economics.netMarginPct}%)`,
      detail: "Target 30–55% net margin before operating overhead and chargeback reserves.",
    });
  } else {
    issues.push({
      id: "econ-healthy",
      step: 6,
      severity: "pass",
      title: `Healthy unit economics (${economics.netMarginPct}% est. margin)`,
      detail: `Est. $${economics.netMarginPer1kUsd.toLocaleString()} net per 1,000 sales (break-even pass rate: ${economics.breakEvenPassRatePct}%).`,
    });
  }

  if (draft.type !== "instant") {
    if (economics.combinedPassRatePct < 2) {
      issues.push({
        id: "pass-too-low",
        step: 2,
        severity: "warning",
        title: `Ultra-low pass rate (${economics.combinedPassRatePct}%)`,
        detail: "Traders rarely reach funded stage, hurting retention and word-of-mouth.",
      });
    } else if (economics.combinedPassRatePct > 30) {
      issues.push({
        id: "pass-too-high",
        step: 2,
        severity: "warning",
        title: `High evaluation pass rate (${economics.combinedPassRatePct}%)`,
        detail: "Above 30% combined pass rate significantly increases funded payout exposure.",
      });
    }
  }

  // Sort: blockers first, then warnings, then pass
  const rank = { blocker: 0, warning: 1, pass: 2 };
  return issues.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/* ═══════════════ Trader Checkout Preview Calculator ═══════════════ */

export function calculateCheckoutPreview(
  draft: ChallengeWizardDraft,
  sizeId: string,
  selectedAddOnIds: string[],
): CheckoutPreviewResult {
  const tier = draft.sizes.find((s) => s.id === sizeId) ?? draft.sizes[0];
  const baseFee = tier ? Math.max(0, tier.price) : 0;
  const selectedSet = new Set(selectedAddOnIds);

  const perAddOnPriceUsd: CheckoutAddOnBreakdown[] = draft.addOns
    .filter((a) => selectedSet.has(a.id))
    .map((a) => {
      const computedUsd =
        a.pricingMode === "pct_of_fee"
          ? round2((baseFee * Math.max(0, a.price)) / 100)
          : round2(Math.max(0, a.price));
      return {
        id: a.id,
        name: a.name,
        pricingMode: a.pricingMode,
        amount: a.price,
        computedUsd,
      };
    });

  const addOnsTotal = round2(perAddOnPriceUsd.reduce((sum, a) => sum + a.computedUsd, 0));
  const hasSplitBoost = perAddOnPriceUsd.some(
    (a) => a.name.toLowerCase().includes("90%") && a.name.toLowerCase().includes("split"),
  );
  const baseSplit = tier?.split ?? draft.fundedStage.profitSplitPct;
  const effectiveProfitSplit = hasSplitBoost ? Math.max(baseSplit, 90) : baseSplit;

  return {
    baseFee,
    addOnsTotal,
    grandTotal: round2(baseFee + addOnsTotal),
    effectiveProfitSplit,
    feeRefundLabel: draft.feeRefundableOnFirstPayout
      ? "100% Fee Refundable on 1st Payout"
      : "Non-Refundable Evaluation Fee",
    perAddOnPriceUsd,
  };
}

/* ═══════════════ Blueprint JSON Export ═══════════════ */

export function buildWizardBlueprintJson(
  draft: ChallengeWizardDraft,
  economics: WizardUnitEconomics,
): string {
  return JSON.stringify(
    {
      schemaVersion: "2.0",
      exportedAt: new Date().toISOString(),
      program: draft,
      actuarialSummary: {
        combinedPassRatePct: economics.combinedPassRatePct,
        avgTicketUsd: economics.avgTicketUsd,
        addOnAovUpliftUsd: economics.addOnAovUpliftUsd,
        effectiveArpuUsd: economics.effectiveArpuUsd,
        netMarginPer1kUsd: economics.netMarginPer1kUsd,
        netMarginPct: economics.netMarginPct,
        breakEvenPassRatePct: economics.breakEvenPassRatePct,
        healthBand: economics.healthBand,
        phaseBreakdown: economics.phaseBreakdown,
      },
    },
    null,
    2,
  );
}
