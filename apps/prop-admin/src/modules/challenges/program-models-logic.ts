/**
 * Multi-Archetype Program Models & Fee Ledger — Pure Domain & P&L Engine
 *
 * Zero React, DOM, or store imports. Powers:
 *  - Turnkey archetype presets (Futures CME, FX Pay-After-Pass, Instant, Equities OPRA/HTB, Crypto Perps)
 *  - Full institutional monthly P&L waterfall:
 *      Upfront + Deferred Activation + Recurring Subscriptions + Resets + Trial-to-Paid Conversion
 *      minus Vendor Data/Seat Pass-Throughs, Affiliate & PSP Drag, and Funded Payout Liability
 *  - 3-scenario stress-test matrix (Base Case, Bull-Market Pass Spike, Promo Acquisition Stress)
 *  - Filtering, sorting, KPI aggregation, validation, and CSV export
 */

import type { PropFirmArchetype } from "@pfaas/platform-core";
import type { ProgramModelBlueprint } from "@/lib/platform/trader-desk-store";

/* ═══════════════ Types ═══════════════ */

export type BillingCadence =
  | "one_time"
  | "monthly_subscription"
  | "pay_after_pass"
  | "free_trial";

export interface ProgramModelExtendedMeta {
  archetype: PropFirmArchetype;
  billingCadence: BillingCadence;
  monthlySubscriptionFeeUsd: number;
  avgRetentionMonths: number;
  resetFeeUsd: number;
  resetAttachRatePct: number;
  marketDataVendorFeeMonthlyUsd: number;
  htbLocateFeePerShareUsd: number;
  platformSeatCostUsd: number;
  stablecoinRailsEnabled: boolean;
  affiliateDragPct: number;
  pspFeePct: number;
  trialToPaidConversionPct: number;
  downstreamPaidTicketUsd: number;
  maxContractsOrLots: string;
  consistencyCapPct: number;
  archived: boolean;
  notes: string;
}

export interface ProgramModelStressScenario {
  id: string;
  label: string;
  passRatePct: number;
  affiliateDragPct: number;
  netMonthlyMarginUsd: number;
  netMarginPct: number;
  healthy: boolean;
}

export interface ProgramModelFeeLedger {
  projectedStarts: number;
  projectedConversions: number;
  upfrontRevenueUsd: number;
  deferredRevenueUsd: number;
  subscriptionRevenueUsd: number;
  resetRevenueUsd: number;
  trialConversionRevenueUsd: number;
  grossMonthlyRevenueUsd: number;
  vendorDataAndSeatCostUsd: number;
  acquisitionDragUsd: number;
  projectedPayoutLiabilityUsd: number;
  totalMonthlyCostUsd: number;
  netMonthlyMarginUsd: number;
  netMarginPct: number;
  revenuePerStartUsd: number;
  breakEvenPassRatePct: number;
  healthBand: "healthy" | "tight" | "unprofitable";
  stressScenarios: ProgramModelStressScenario[];
}

export interface EnrichedProgramModel {
  model: ProgramModelBlueprint;
  meta: ProgramModelExtendedMeta;
  ledger: ProgramModelFeeLedger;
}

export interface ProgramModelPreset {
  id: string;
  label: string;
  badge: string;
  tagline: string;
  blueprint: Omit<ProgramModelBlueprint, "id">;
  meta: ProgramModelExtendedMeta;
}

export interface ProgramModelsFilter {
  search: string;
  archetype: "all" | PropFirmArchetype;
  modelType: "all" | ProgramModelBlueprint["modelType"];
  status: "active" | "live" | "draft" | "archived";
  sortBy: "margin" | "revenue" | "starts" | "marginPct" | "name";
}

export interface ProgramModelsPortfolioKpis {
  totalActive: number;
  liveCount: number;
  draftCount: number;
  archivedCount: number;
  grossMonthlyRevenueUsd: number;
  totalVendorPassThroughUsd: number;
  totalPayoutLiabilityUsd: number;
  netMonthlyMarginUsd: number;
  blendedMarginPct: number;
  totalMonthlyStarts: number;
}

/* ═══════════════ Constants & Presets ═══════════════ */

export const MODEL_TYPE_LABELS: Record<ProgramModelBlueprint["modelType"], string> = {
  instant_funding: "Instant Funding",
  pay_after_pass: "Pay-After-You-Pass",
  three_step_bootcamp: "3-Step Bootcamp",
  free_14d_trial: "Free 14-Day Trial",
};

export const BILLING_CADENCE_LABELS: Record<BillingCadence, string> = {
  one_time: "One-Time Ticket",
  monthly_subscription: "Monthly Subscription",
  pay_after_pass: "Deferred Activation",
  free_trial: "Free Trial Funnel",
};

export const ARCHETYPE_MODEL_PRESETS: ProgramModelPreset[] = [
  {
    id: "cme-futures-50k",
    label: "CME $50K Futures",
    badge: "Futures",
    tagline: "Recurring $49/mo combine, $149 activation, $80 reset @ 38%, $39/mo CME data.",
    blueprint: {
      name: "$50K CME Futures Combine",
      modelType: "pay_after_pass",
      accountSizeUsd: 50000,
      upfrontFeeUsd: 0,
      deferredActivationFeeUsd: 149,
      drawdownMode: "Trailing EOD 8%",
      profitSplitPct: 90,
      monthlyLeadsOrStarts: 600,
      passOrConversionRatePct: 19,
      expectedPayoutCostPerPassUsd: 780,
      conversionNudgeEnabled: true,
      published: true,
    },
    meta: {
      archetype: "futures",
      billingCadence: "monthly_subscription",
      monthlySubscriptionFeeUsd: 49,
      avgRetentionMonths: 2.4,
      resetFeeUsd: 80,
      resetAttachRatePct: 38,
      marketDataVendorFeeMonthlyUsd: 39,
      htbLocateFeePerShareUsd: 0,
      platformSeatCostUsd: 8,
      stablecoinRailsEnabled: true,
      affiliateDragPct: 14,
      pspFeePct: 3.2,
      trialToPaidConversionPct: 0,
      downstreamPaidTicketUsd: 0,
      maxContractsOrLots: "5 Minis / 50 Micros",
      consistencyCapPct: 40,
      archived: false,
      notes: "Rithmic/Tradovate combine with recurring monthly billing and activation fee.",
    },
  },
  {
    id: "fx-pay-after-pass",
    label: "FX Pay-After-Pass",
    badge: "FX/CFD",
    tagline: "Low $49 entry + $499 deferred activation on pass, high funnel volume.",
    blueprint: {
      name: "$100K FX Pay-After-Pass",
      modelType: "pay_after_pass",
      accountSizeUsd: 100000,
      upfrontFeeUsd: 49,
      deferredActivationFeeUsd: 499,
      drawdownMode: "Static 10%",
      profitSplitPct: 80,
      monthlyLeadsOrStarts: 850,
      passOrConversionRatePct: 16,
      expectedPayoutCostPerPassUsd: 620,
      conversionNudgeEnabled: true,
      published: true,
    },
    meta: {
      archetype: "forex_cfd",
      billingCadence: "pay_after_pass",
      monthlySubscriptionFeeUsd: 0,
      avgRetentionMonths: 1,
      resetFeeUsd: 79,
      resetAttachRatePct: 25,
      marketDataVendorFeeMonthlyUsd: 0,
      htbLocateFeePerShareUsd: 0,
      platformSeatCostUsd: 4,
      stablecoinRailsEnabled: true,
      affiliateDragPct: 12,
      pspFeePct: 3.5,
      trialToPaidConversionPct: 0,
      downstreamPaidTicketUsd: 0,
      maxContractsOrLots: "50 Std Lots",
      consistencyCapPct: 0,
      archived: false,
      notes: "Deferred fee protects downside while boosting top-of-funnel checkout conversion.",
    },
  },
  {
    id: "fx-instant-50k",
    label: "FX Instant Funded",
    badge: "Zero Eval",
    tagline: "High upfront ticket ($1,299), Day-1 funded access, 30% consistency cap.",
    blueprint: {
      name: "$50K Instant Funded Direct",
      modelType: "instant_funding",
      accountSizeUsd: 50000,
      upfrontFeeUsd: 1299,
      deferredActivationFeeUsd: 0,
      drawdownMode: "Trailing EOD 8%",
      profitSplitPct: 75,
      monthlyLeadsOrStarts: 180,
      passOrConversionRatePct: 24,
      expectedPayoutCostPerPassUsd: 1900,
      conversionNudgeEnabled: false,
      published: true,
    },
    meta: {
      archetype: "forex_cfd",
      billingCadence: "one_time",
      monthlySubscriptionFeeUsd: 0,
      avgRetentionMonths: 1,
      resetFeeUsd: 0,
      resetAttachRatePct: 0,
      marketDataVendorFeeMonthlyUsd: 0,
      htbLocateFeePerShareUsd: 0,
      platformSeatCostUsd: 5,
      stablecoinRailsEnabled: true,
      affiliateDragPct: 10,
      pspFeePct: 3.5,
      trialToPaidConversionPct: 0,
      downstreamPaidTicketUsd: 0,
      maxContractsOrLots: "15 Std Lots",
      consistencyCapPct: 30,
      archived: false,
      notes: "Direct funding model governed by strict EOD trailing drawdown and consistency rule.",
    },
  },
  {
    id: "equities-opra-100k",
    label: "Equities & Options",
    badge: "Equities",
    tagline: "$199/mo desk seat, $29/mo OPRA data feed, $0.018/sh HTB locate pass-through.",
    blueprint: {
      name: "$100K Equities & Options Desk",
      modelType: "three_step_bootcamp",
      accountSizeUsd: 100000,
      upfrontFeeUsd: 0,
      deferredActivationFeeUsd: 0,
      drawdownMode: "Static 6%",
      profitSplitPct: 80,
      monthlyLeadsOrStarts: 240,
      passOrConversionRatePct: 14,
      expectedPayoutCostPerPassUsd: 1100,
      conversionNudgeEnabled: false,
      published: true,
    },
    meta: {
      archetype: "equities_options",
      billingCadence: "monthly_subscription",
      monthlySubscriptionFeeUsd: 199,
      avgRetentionMonths: 2.1,
      resetFeeUsd: 120,
      resetAttachRatePct: 20,
      marketDataVendorFeeMonthlyUsd: 29,
      htbLocateFeePerShareUsd: 0.018,
      platformSeatCostUsd: 14,
      stablecoinRailsEnabled: false,
      affiliateDragPct: 10,
      pspFeePct: 2.9,
      trialToPaidConversionPct: 0,
      downstreamPaidTicketUsd: 0,
      maxContractsOrLots: "2,000 Shares / 20 Opts",
      consistencyCapPct: 35,
      archived: false,
      notes: "Exchange-routed equities & options evaluation with OPRA fee pass-through.",
    },
  },
  {
    id: "crypto-perps-100k",
    label: "Crypto 24/7 Perps",
    badge: "Crypto",
    tagline: "$449 one-time ticket, USDT/USDC native rails, intraday trailing 5% DD.",
    blueprint: {
      name: "$100K Crypto 24/7 Perps",
      modelType: "instant_funding",
      accountSizeUsd: 100000,
      upfrontFeeUsd: 449,
      deferredActivationFeeUsd: 0,
      drawdownMode: "Intraday Trailing 5%",
      profitSplitPct: 80,
      monthlyLeadsOrStarts: 320,
      passOrConversionRatePct: 15,
      expectedPayoutCostPerPassUsd: 880,
      conversionNudgeEnabled: false,
      published: true,
    },
    meta: {
      archetype: "crypto",
      billingCadence: "one_time",
      monthlySubscriptionFeeUsd: 0,
      avgRetentionMonths: 1,
      resetFeeUsd: 299,
      resetAttachRatePct: 22,
      marketDataVendorFeeMonthlyUsd: 0,
      htbLocateFeePerShareUsd: 0,
      platformSeatCostUsd: 4,
      stablecoinRailsEnabled: true,
      affiliateDragPct: 15,
      pspFeePct: 1.5,
      trialToPaidConversionPct: 0,
      downstreamPaidTicketUsd: 0,
      maxContractsOrLots: "5x Max Leverage",
      consistencyCapPct: 35,
      archived: false,
      notes: "Low PSP drag via USDT/USDC settlement rails across 24/7 perpetual swaps.",
    },
  },
];

/* ═══════════════ Inference & Full P&L Calculator ═══════════════ */

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function inferDefaultMetaForModel(
  model: ProgramModelBlueprint,
): ProgramModelExtendedMeta {
  const lower = model.name.toLowerCase();
  const archetype: PropFirmArchetype = lower.includes("future") || lower.includes("cme")
    ? "futures"
    : lower.includes("crypto") || lower.includes("perp")
      ? "crypto"
      : lower.includes("equit") || lower.includes("option") || lower.includes("opra")
        ? "equities_options"
        : "forex_cfd";

  const billingCadence: BillingCadence =
    model.modelType === "free_14d_trial"
      ? "free_trial"
      : model.modelType === "pay_after_pass"
        ? "pay_after_pass"
        : archetype === "futures" && model.upfrontFeeUsd === 0
          ? "monthly_subscription"
          : "one_time";

  return {
    archetype,
    billingCadence,
    monthlySubscriptionFeeUsd: billingCadence === "monthly_subscription" ? 49 : 0,
    avgRetentionMonths: billingCadence === "monthly_subscription" ? 2.2 : 1,
    resetFeeUsd:
      model.modelType === "free_14d_trial"
        ? 0
        : model.modelType === "instant_funding"
          ? 0
          : Math.max(49, Math.round(Math.max(model.upfrontFeeUsd, 100) * 0.7)),
    resetAttachRatePct:
      model.modelType === "free_14d_trial" || model.modelType === "instant_funding" ? 0 : 22,
    marketDataVendorFeeMonthlyUsd:
      archetype === "futures" ? 39 : archetype === "equities_options" ? 29 : 0,
    htbLocateFeePerShareUsd: archetype === "equities_options" ? 0.018 : 0,
    platformSeatCostUsd: archetype === "equities_options" ? 12 : archetype === "futures" ? 8 : 4,
    stablecoinRailsEnabled: archetype !== "equities_options",
    affiliateDragPct: 12,
    pspFeePct: archetype === "crypto" ? 1.5 : 3.5,
    trialToPaidConversionPct: model.modelType === "free_14d_trial" ? 11 : 0,
    downstreamPaidTicketUsd: model.modelType === "free_14d_trial" ? 349 : 0,
    maxContractsOrLots:
      archetype === "futures"
        ? "5 Minis / 50 Micros"
        : archetype === "equities_options"
          ? "2,000 Shares"
          : archetype === "crypto"
            ? "5x Max Leverage"
            : "50 Std Lots",
    consistencyCapPct: model.modelType === "instant_funding" ? 30 : 0,
    archived: false,
    notes: "",
  };
}

function calcScenarioNet(
  model: ProgramModelBlueprint,
  meta: ProgramModelExtendedMeta,
  passRatePct: number,
  affiliateDragPct: number,
): { gross: number; vendor: number; acq: number; payout: number; net: number; marginPct: number } {
  const starts = Math.max(0, Math.round(model.monthlyLeadsOrStarts));
  const clampedPass = Math.min(100, Math.max(0, passRatePct));
  const conversions = Math.round(starts * (clampedPass / 100));

  const upfront = starts * Math.max(0, model.upfrontFeeUsd);
  const deferred = conversions * Math.max(0, model.deferredActivationFeeUsd);
  const subs =
    meta.billingCadence === "monthly_subscription"
      ? starts * Math.max(0, meta.monthlySubscriptionFeeUsd) * Math.max(1, meta.avgRetentionMonths)
      : 0;
  const resets =
    starts * (Math.min(100, Math.max(0, meta.resetAttachRatePct)) / 100) * Math.max(0, meta.resetFeeUsd);
  const trialConv =
    meta.billingCadence === "free_trial"
      ? starts *
        (Math.min(100, Math.max(0, meta.trialToPaidConversionPct)) / 100) *
        Math.max(0, meta.downstreamPaidTicketUsd)
      : 0;

  const gross = upfront + deferred + subs + resets + trialConv;
  const vendor =
    starts * (Math.max(0, meta.marketDataVendorFeeMonthlyUsd) + Math.max(0, meta.platformSeatCostUsd));
  const acqRate = Math.min(0.8, (Math.max(0, affiliateDragPct) + Math.max(0, meta.pspFeePct)) / 100);
  const acq = gross * acqRate;
  const payout =
    meta.billingCadence === "free_trial"
      ? 0
      : conversions * Math.max(0, model.expectedPayoutCostPerPassUsd);

  const net = gross - vendor - acq - payout;
  const marginPct = gross > 0 ? round1((net / gross) * 100) : 0;
  return {
    gross: round2(gross),
    vendor: round2(vendor),
    acq: round2(acq),
    payout: round2(payout),
    net: round2(net),
    marginPct,
  };
}

export function computeFullProgramModelLedger(
  model: ProgramModelBlueprint,
  meta: ProgramModelExtendedMeta,
): ProgramModelFeeLedger {
  const projectedStarts = Math.max(0, Math.round(model.monthlyLeadsOrStarts));
  const projectedConversions = Math.round(projectedStarts * (model.passOrConversionRatePct / 100));

  const upfrontRevenueUsd = round2(projectedStarts * Math.max(0, model.upfrontFeeUsd));
  const deferredRevenueUsd = round2(projectedConversions * Math.max(0, model.deferredActivationFeeUsd));
  const subscriptionRevenueUsd =
    meta.billingCadence === "monthly_subscription"
      ? round2(projectedStarts * Math.max(0, meta.monthlySubscriptionFeeUsd) * Math.max(1, meta.avgRetentionMonths))
      : 0;
  const resetRevenueUsd = round2(
    projectedStarts * (Math.min(100, Math.max(0, meta.resetAttachRatePct)) / 100) * Math.max(0, meta.resetFeeUsd),
  );
  const trialConversionRevenueUsd =
    meta.billingCadence === "free_trial"
      ? round2(
          projectedStarts *
            (Math.min(100, Math.max(0, meta.trialToPaidConversionPct)) / 100) *
            Math.max(0, meta.downstreamPaidTicketUsd),
        )
      : 0;

  const base = calcScenarioNet(model, meta, model.passOrConversionRatePct, meta.affiliateDragPct);
  const totalMonthlyCostUsd = round2(base.vendor + base.acq + base.payout);
  const revenuePerStartUsd = projectedStarts > 0 ? round2(base.gross / projectedStarts) : 0;

  // Break-even pass rate where payout cost consumes remaining contribution after vendor + acquisition drag
  const fixedContribution = base.gross - base.vendor - base.acq;
  const maxFundedPassers =
    model.expectedPayoutCostPerPassUsd > 0 ? fixedContribution / model.expectedPayoutCostPerPassUsd : projectedStarts;
  const breakEvenPassRatePct =
    meta.billingCadence === "free_trial"
      ? 100
      : projectedStarts > 0
        ? round1(Math.max(0, Math.min(100, (maxFundedPassers / projectedStarts) * 100)))
        : 0;

  const healthBand: ProgramModelFeeLedger["healthBand"] =
    base.net < 0 ? "unprofitable" : base.marginPct < 20 ? "tight" : "healthy";

  const bullPassRate = Math.min(100, model.passOrConversionRatePct + 5);
  const bull = calcScenarioNet(model, meta, bullPassRate, meta.affiliateDragPct);
  const promoAffil = Math.min(60, meta.affiliateDragPct + 8);
  const promo = calcScenarioNet(model, meta, model.passOrConversionRatePct, promoAffil);

  const stressScenarios: ProgramModelStressScenario[] = [
    {
      id: "base",
      label: "Base Case",
      passRatePct: model.passOrConversionRatePct,
      affiliateDragPct: meta.affiliateDragPct,
      netMonthlyMarginUsd: base.net,
      netMarginPct: base.marginPct,
      healthy: base.net >= 0 && base.marginPct >= 20,
    },
    {
      id: "bull-pass-spike",
      label: "Bull-Market Pass Spike (+5% Pass)",
      passRatePct: bullPassRate,
      affiliateDragPct: meta.affiliateDragPct,
      netMonthlyMarginUsd: bull.net,
      netMarginPct: bull.marginPct,
      healthy: bull.net >= 0 && bull.marginPct >= 10,
    },
    {
      id: "promo-affil-stress",
      label: "Promo Acquisition Stress (+8% Affil)",
      passRatePct: model.passOrConversionRatePct,
      affiliateDragPct: promoAffil,
      netMonthlyMarginUsd: promo.net,
      netMarginPct: promo.marginPct,
      healthy: promo.net >= 0 && promo.marginPct >= 10,
    },
  ];

  return {
    projectedStarts,
    projectedConversions,
    upfrontRevenueUsd,
    deferredRevenueUsd,
    subscriptionRevenueUsd,
    resetRevenueUsd,
    trialConversionRevenueUsd,
    grossMonthlyRevenueUsd: base.gross,
    vendorDataAndSeatCostUsd: base.vendor,
    acquisitionDragUsd: base.acq,
    projectedPayoutLiabilityUsd: base.payout,
    totalMonthlyCostUsd,
    netMonthlyMarginUsd: base.net,
    netMarginPct: base.marginPct,
    revenuePerStartUsd,
    breakEvenPassRatePct,
    healthBand,
    stressScenarios,
  };
}

export function enrichProgramModels(
  models: ProgramModelBlueprint[],
  metaById: Record<string, ProgramModelExtendedMeta>,
): EnrichedProgramModel[] {
  return models.map((model) => {
    const meta = metaById[model.id] ?? inferDefaultMetaForModel(model);
    const ledger = computeFullProgramModelLedger(model, meta);
    return { model, meta, ledger };
  });
}

/* ═══════════════ Filtering, KPIs & Validation ═══════════════ */

export function filterAndSortProgramModels(
  rows: EnrichedProgramModel[],
  filter: ProgramModelsFilter,
): EnrichedProgramModel[] {
  const q = filter.search.trim().toLowerCase();
  const filtered = rows.filter(({ model, meta }) => {
    if (filter.status === "archived" && !meta.archived) return false;
    if (filter.status === "active" && meta.archived) return false;
    if (filter.status === "live" && (meta.archived || !model.published)) return false;
    if (filter.status === "draft" && (meta.archived || model.published)) return false;
    if (filter.archetype !== "all" && meta.archetype !== filter.archetype) return false;
    if (filter.modelType !== "all" && model.modelType !== filter.modelType) return false;
    if (q) {
      const hay = `${model.name} ${model.drawdownMode} ${meta.archetype} ${meta.billingCadence} ${meta.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filter.sortBy) {
      case "revenue":
        return b.ledger.grossMonthlyRevenueUsd - a.ledger.grossMonthlyRevenueUsd;
      case "starts":
        return b.ledger.projectedStarts - a.ledger.projectedStarts;
      case "marginPct":
        return b.ledger.netMarginPct - a.ledger.netMarginPct;
      case "name":
        return a.model.name.localeCompare(b.model.name);
      case "margin":
      default:
        return b.ledger.netMonthlyMarginUsd - a.ledger.netMonthlyMarginUsd;
    }
  });
}

export function computePortfolioKpis(
  rows: EnrichedProgramModel[],
): ProgramModelsPortfolioKpis {
  let liveCount = 0;
  let draftCount = 0;
  let archivedCount = 0;
  let grossMonthlyRevenueUsd = 0;
  let totalVendorPassThroughUsd = 0;
  let totalPayoutLiabilityUsd = 0;
  let netMonthlyMarginUsd = 0;
  let totalMonthlyStarts = 0;

  for (const r of rows) {
    if (r.meta.archived) {
      archivedCount++;
      continue;
    }
    if (r.model.published) liveCount++;
    else draftCount++;
    grossMonthlyRevenueUsd += r.ledger.grossMonthlyRevenueUsd;
    totalVendorPassThroughUsd += r.ledger.vendorDataAndSeatCostUsd;
    totalPayoutLiabilityUsd += r.ledger.projectedPayoutLiabilityUsd;
    netMonthlyMarginUsd += r.ledger.netMonthlyMarginUsd;
    totalMonthlyStarts += r.ledger.projectedStarts;
  }

  return {
    totalActive: rows.length - archivedCount,
    liveCount,
    draftCount,
    archivedCount,
    grossMonthlyRevenueUsd: Math.round(grossMonthlyRevenueUsd),
    totalVendorPassThroughUsd: Math.round(totalVendorPassThroughUsd),
    totalPayoutLiabilityUsd: Math.round(totalPayoutLiabilityUsd),
    netMonthlyMarginUsd: Math.round(netMonthlyMarginUsd),
    blendedMarginPct:
      grossMonthlyRevenueUsd > 0
        ? round1((netMonthlyMarginUsd / grossMonthlyRevenueUsd) * 100)
        : 0,
    totalMonthlyStarts,
  };
}

export function validateProgramModelForm(
  blueprint: Omit<ProgramModelBlueprint, "id">,
  meta: ProgramModelExtendedMeta,
): string[] {
  const errors: string[] = [];
  if (!blueprint.name.trim()) errors.push("Program name is required.");
  if (blueprint.accountSizeUsd < 5000) errors.push("Account size must be at least $5,000.");
  if (blueprint.upfrontFeeUsd < 0 || blueprint.deferredActivationFeeUsd < 0) {
    errors.push("Fees cannot be negative.");
  }
  if (blueprint.profitSplitPct < 50 || blueprint.profitSplitPct > 95) {
    errors.push("Profit split % must be between 50% and 95%.");
  }
  if (blueprint.passOrConversionRatePct < 1 || blueprint.passOrConversionRatePct > 100) {
    errors.push("Pass / conversion rate must be between 1% and 100%.");
  }
  if (meta.billingCadence === "monthly_subscription" && meta.monthlySubscriptionFeeUsd <= 0) {
    errors.push("Monthly subscription fee must be greater than $0 for subscription models.");
  }
  if (meta.affiliateDragPct + meta.pspFeePct > 60) {
    errors.push("Combined affiliate + PSP drag cannot exceed 60%.");
  }
  return errors;
}

export function buildProgramModelsCsvRows(
  rows: EnrichedProgramModel[],
): Record<string, string | number>[] {
  return rows.map(({ model, meta, ledger }) => ({
    ID: model.id,
    Name: model.name,
    Archetype: meta.archetype,
    ModelType: MODEL_TYPE_LABELS[model.modelType],
    BillingCadence: BILLING_CADENCE_LABELS[meta.billingCadence],
    Status: meta.archived ? "Archived" : model.published ? "Live" : "Draft",
    AccountSizeUSD: model.accountSizeUsd,
    UpfrontFeeUSD: model.upfrontFeeUsd,
    DeferredFeeUSD: model.deferredActivationFeeUsd,
    MonthlySubUSD: meta.monthlySubscriptionFeeUsd,
    ResetFeeUSD: meta.resetFeeUsd,
    MarketDataFeeMonthlyUSD: meta.marketDataVendorFeeMonthlyUsd,
    HtbLocatePerShareUSD: meta.htbLocateFeePerShareUsd,
    PlatformSeatUSD: meta.platformSeatCostUsd,
    StablecoinRails: meta.stablecoinRailsEnabled ? "Yes" : "No",
    MonthlyStarts: ledger.projectedStarts,
    GrossMonthlyRevUSD: ledger.grossMonthlyRevenueUsd,
    VendorCostUSD: ledger.vendorDataAndSeatCostUsd,
    AcquisitionDragUSD: ledger.acquisitionDragUsd,
    PayoutLiabilityUSD: ledger.projectedPayoutLiabilityUsd,
    NetMonthlyMarginUSD: ledger.netMonthlyMarginUsd,
    NetMarginPct: ledger.netMarginPct,
    BreakEvenPassRatePct: ledger.breakEvenPassRatePct,
  }));
}
