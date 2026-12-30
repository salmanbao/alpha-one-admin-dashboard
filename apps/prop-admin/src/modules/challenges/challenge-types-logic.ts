/**
 * Challenge Types Catalog — Pure Domain Logic
 *
 * Zero React, DOM, or store imports. Powers:
 *  - Unified catalog merging seeded core types, wizard-published templates,
 *    custom quick-created types, persisted overrides, and live tenant telemetry
 *  - Filtering, lifecycle status tabs, and sorting
 *  - Portfolio KPI aggregation (30d revenue, seats, exposure, blended pass rate)
 *  - Blast-radius calculation for pause / unlist / archive actions
 *  - Quick-create validation & record construction
 *  - CSV export row formatting
 */

import type { ChallengeTemplateRecord } from "@/modules/challenges/challenge-templates-store";
import type { Challenge } from "@/lib/platform/mock-data";

/* ═══════════════ Types ═══════════════ */

export type ChallengeTypeCategory =
  | "1-step"
  | "2-step"
  | "3-step"
  | "instant"
  | "free-trial"
  | "competition";

export type ChallengeTypeStatus =
  | "published"
  | "paused"
  | "unlisted"
  | "draft"
  | "archived";

export type DrawdownModelKey = "static" | "eod_trailing" | "intraday_trailing";

export interface ChallengeTypeTier {
  size: number;
  feeUsd: number;
  splitPct: number;
}

export interface ChallengeTypeRecord {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  category: ChallengeTypeCategory;
  status: ChallengeTypeStatus;
  drawdownModel: DrawdownModelKey;
  drawdownBasis: "balance" | "equity";
  phasesCount: number;
  phaseSummary: string;
  sizes: ChallengeTypeTier[];
  fundedSplitPct: number;
  feeRefundable: boolean;
  scalingEnabled: boolean;
  featured: boolean;
  displayOrder: number;
  platforms: string[];
  sold30d: number;
  revenue30dUsd: number;
  activeEvalsBase: number;
  passRatePct: number;
  source: "seeded" | "wizard" | "custom";
  updatedAt: string;
  updatedBy: string;
  lastActionReason?: string;
  archivedAt?: string;
}

export interface ChallengeTypeOverride {
  status?: ChallengeTypeStatus;
  featured?: boolean;
  displayOrder?: number;
  name?: string;
  tagline?: string;
  fundedSplitPct?: number;
  feeRefundable?: boolean;
  scalingEnabled?: boolean;
  lastActionReason?: string;
  updatedAt?: string;
  updatedBy?: string;
  archivedAt?: string;
}

export interface ChallengeTypeHistoryEntry {
  id: string;
  typeId: string;
  typeName: string;
  action: string;
  fromStatus?: ChallengeTypeStatus;
  toStatus?: ChallengeTypeStatus;
  reason?: string;
  actor: string;
  at: string;
}

export interface EnrichedChallengeType extends ChallengeTypeRecord {
  liveActiveCount: number;
  livePassedCount: number;
  liveFailedCount: number;
  liveFundedCount: number;
  totalActiveEvals: number;
  activeCapitalExposureUsd: number;
  minSizeUsd: number;
  maxSizeUsd: number;
  minFeeUsd: number;
  maxFeeUsd: number;
  avgFeeUsd: number;
}

export interface ChallengeTypesFilter {
  search: string;
  status: "all" | ChallengeTypeStatus;
  category: "all" | ChallengeTypeCategory;
  drawdownModel: "all" | DrawdownModelKey;
  sortBy: "order" | "revenue" | "sold" | "active" | "passRate" | "name";
}

export interface ChallengeTypesKpis {
  totalCount: number;
  publishedCount: number;
  pausedCount: number;
  unlistedCount: number;
  draftCount: number;
  archivedCount: number;
  revenue30dUsd: number;
  sold30d: number;
  totalActiveEvals: number;
  activeCapitalExposureUsd: number;
  blendedPassRatePct: number;
  avgTicketUsd: number;
}

export interface LifecycleBlastRadius {
  sold30dImpacted: number;
  revenue30dAtRiskUsd: number;
  activeEvalsGrandfathered: number;
  capitalExposureUsd: number;
  severity: "low" | "medium" | "high";
  summaryLines: string[];
}

export interface QuickCreateTypeInput {
  name: string;
  tagline: string;
  category: ChallengeTypeCategory;
  drawdownModel: DrawdownModelKey;
  phasesCount: number;
  minSize: number;
  maxSize: number;
  entryFeeUsd: number;
  fundedSplitPct: number;
  targetPct: number;
  dailyLossPct: number;
  maxDrawdownPct: number;
  feeRefundable: boolean;
  scalingEnabled: boolean;
  platforms: string[];
  initialStatus: "draft" | "published" | "unlisted";
}

/* ═══════════════ Labels & Constants ═══════════════ */

export const CATEGORY_LABELS: Record<ChallengeTypeCategory, string> = {
  "1-step": "1-Step",
  "2-step": "2-Step",
  "3-step": "3-Step",
  instant: "Instant Funded",
  "free-trial": "Free Trial",
  competition: "Competition",
};

export const STATUS_LABELS: Record<ChallengeTypeStatus, string> = {
  published: "Published",
  paused: "Paused",
  unlisted: "Unlisted",
  draft: "Draft",
  archived: "Archived",
};

export const DRAWDOWN_LABELS: Record<DrawdownModelKey, string> = {
  static: "Static",
  eod_trailing: "EOD Trailing",
  intraday_trailing: "Intraday Trailing",
};

export const CATALOG_PLATFORMS = [
  "MT5",
  "cTrader",
  "TradeLocker",
  "DXTrade",
  "Match-Trader",
] as const;

/* ═══════════════ Seed Catalog ═══════════════ */

export const SEED_CHALLENGE_TYPES: ChallengeTypeRecord[] = [
  {
    id: "ct-2step-std",
    slug: "2-step-standard",
    name: "2-Step Standard",
    tagline: "Flagship two-phase evaluation with static balance drawdown and refundable fee.",
    category: "2-step",
    status: "published",
    drawdownModel: "static",
    drawdownBasis: "balance",
    phasesCount: 2,
    phaseSummary: "8% → 5% | 5% / 10%",
    sizes: [
      { size: 10000, feeUsd: 99, splitPct: 80 },
      { size: 25000, feeUsd: 219, splitPct: 80 },
      { size: 50000, feeUsd: 349, splitPct: 80 },
      { size: 100000, feeUsd: 549, splitPct: 80 },
      { size: 200000, feeUsd: 1049, splitPct: 80 },
    ],
    fundedSplitPct: 80,
    feeRefundable: true,
    scalingEnabled: true,
    featured: true,
    displayOrder: 1,
    platforms: ["MT5", "cTrader", "TradeLocker"],
    sold30d: 412,
    revenue30dUsd: 164800,
    activeEvalsBase: 1240,
    passRatePct: 9.4,
    source: "seeded",
    updatedAt: "2026-12-20T10:00:00.000Z",
    updatedBy: "Risk Committee",
  },
  {
    id: "ct-1step-express",
    slug: "1-step-express-eod",
    name: "1-Step Express EOD",
    tagline: "Fast-track single evaluation with EOD trailing drawdown and 14-day payouts.",
    category: "1-step",
    status: "published",
    drawdownModel: "eod_trailing",
    drawdownBasis: "equity",
    phasesCount: 1,
    phaseSummary: "10% | 4% / 6% EOD",
    sizes: [
      { size: 10000, feeUsd: 119, splitPct: 80 },
      { size: 25000, feeUsd: 249, splitPct: 80 },
      { size: 50000, feeUsd: 399, splitPct: 80 },
      { size: 100000, feeUsd: 599, splitPct: 80 },
    ],
    fundedSplitPct: 80,
    feeRefundable: false,
    scalingEnabled: true,
    featured: true,
    displayOrder: 2,
    platforms: ["MT5", "TradeLocker"],
    sold30d: 218,
    revenue30dUsd: 86980,
    activeEvalsBase: 615,
    passRatePct: 11.2,
    source: "seeded",
    updatedAt: "2026-12-18T14:30:00.000Z",
    updatedBy: "Product Ops",
  },
  {
    id: "ct-instant-pro",
    slug: "instant-funded-pro",
    name: "Instant Funded Pro",
    tagline: "Skip evaluation entirely. Higher upfront ticket with strict 30% consistency cap.",
    category: "instant",
    status: "paused",
    drawdownModel: "eod_trailing",
    drawdownBasis: "equity",
    phasesCount: 0,
    phaseSummary: "No Eval | 3% / 6% EOD",
    sizes: [
      { size: 5000, feeUsd: 249, splitPct: 75 },
      { size: 10000, feeUsd: 449, splitPct: 75 },
      { size: 25000, feeUsd: 999, splitPct: 75 },
      { size: 50000, feeUsd: 1899, splitPct: 75 },
    ],
    fundedSplitPct: 75,
    feeRefundable: false,
    scalingEnabled: true,
    featured: false,
    displayOrder: 3,
    platforms: ["MT5", "DXTrade", "Match-Trader"],
    sold30d: 64,
    revenue30dUsd: 54400,
    activeEvalsBase: 142,
    passRatePct: 100,
    source: "seeded",
    updatedAt: "2026-12-22T09:15:00.000Z",
    updatedBy: "Chief Risk Officer",
    lastActionReason: "Temporarily paused during Q4 payout exposure rebalance.",
  },
  {
    id: "ct-3step-bootcamp",
    slug: "3-step-bootcamp",
    name: "3-Step Bootcamp",
    tagline: "Low-entry three-stage challenge built for disciplined volume acquisition.",
    category: "3-step",
    status: "published",
    drawdownModel: "static",
    drawdownBasis: "balance",
    phasesCount: 3,
    phaseSummary: "6% × 3 | 4% / 6%",
    sizes: [
      { size: 10000, feeUsd: 49, splitPct: 80 },
      { size: 25000, feeUsd: 99, splitPct: 80 },
      { size: 50000, feeUsd: 169, splitPct: 80 },
      { size: 100000, feeUsd: 299, splitPct: 80 },
    ],
    fundedSplitPct: 80,
    feeRefundable: true,
    scalingEnabled: true,
    featured: false,
    displayOrder: 4,
    platforms: ["MT5", "cTrader", "Match-Trader"],
    sold30d: 186,
    revenue30dUsd: 31620,
    activeEvalsBase: 488,
    passRatePct: 6.1,
    source: "seeded",
    updatedAt: "2026-12-15T16:45:00.000Z",
    updatedBy: "Growth Desk",
  },
  {
    id: "ct-free-trial",
    slug: "free-trial-14d",
    name: "14-Day Free Trial",
    tagline: "Zero-cost practice account to convert new signups into paid evaluations.",
    category: "free-trial",
    status: "published",
    drawdownModel: "static",
    drawdownBasis: "balance",
    phasesCount: 1,
    phaseSummary: "8% | 5% / 10% (14d)",
    sizes: [
      { size: 10000, feeUsd: 0, splitPct: 0 },
      { size: 25000, feeUsd: 0, splitPct: 0 },
      { size: 50000, feeUsd: 0, splitPct: 0 },
    ],
    fundedSplitPct: 0,
    feeRefundable: false,
    scalingEnabled: false,
    featured: false,
    displayOrder: 5,
    platforms: ["MT5", "cTrader"],
    sold30d: 690,
    revenue30dUsd: 0,
    activeEvalsBase: 820,
    passRatePct: 14.8,
    source: "seeded",
    updatedAt: "2026-12-10T08:00:00.000Z",
    updatedBy: "Marketing Ops",
  },
  {
    id: "ct-monthly-comp",
    slug: "monthly-trading-competition",
    name: "Monthly Trading Competition",
    tagline: "Invite/campaign leaderboard tournament with intraday trailing drawdown.",
    category: "competition",
    status: "unlisted",
    drawdownModel: "intraday_trailing",
    drawdownBasis: "equity",
    phasesCount: 1,
    phaseSummary: "Leaderboard | 5% / 10%",
    sizes: [{ size: 100000, feeUsd: 0, splitPct: 0 }],
    fundedSplitPct: 0,
    feeRefundable: false,
    scalingEnabled: false,
    featured: false,
    displayOrder: 6,
    platforms: ["MT5"],
    sold30d: 120,
    revenue30dUsd: 0,
    activeEvalsBase: 120,
    passRatePct: 3.5,
    source: "seeded",
    updatedAt: "2026-12-01T12:00:00.000Z",
    updatedBy: "Community Team",
  },
];

/* ═══════════════ Helpers ═══════════════ */

function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function mapWizardTemplateToRecord(
  tpl: ChallengeTemplateRecord,
  index: number,
): ChallengeTypeRecord {
  const phaseSummary =
    tpl.type === "instant" || tpl.phases.length === 0
      ? "No Eval | Direct Funded"
      : `${tpl.phases.map((p) => `${p.target}%`).join(" → ")} | ${tpl.phases[0].daily}% / ${tpl.phases[0].overall}%`;
  return {
    id: tpl.id,
    slug: slugify(tpl.name) || tpl.id,
    name: tpl.name,
    tagline: tpl.description || "Published via Challenge Program Wizard.",
    category: tpl.type,
    status: "published",
    drawdownModel: tpl.drawdownModel,
    drawdownBasis: tpl.drawdownModel === "static" ? "balance" : "equity",
    phasesCount: tpl.phases.length,
    phaseSummary,
    sizes: tpl.sizes.map((s) => ({
      size: s.size,
      feeUsd: s.price,
      splitPct: s.split,
    })),
    fundedSplitPct: tpl.fundedStage.profitSplitPct,
    feeRefundable: tpl.type !== "instant",
    scalingEnabled: tpl.scalingPlan.enabled,
    featured: false,
    displayOrder: 100 + index,
    platforms: ["MT5", "cTrader"],
    sold30d: 0,
    revenue30dUsd: 0,
    activeEvalsBase: 0,
    passRatePct: tpl.type === "instant" ? 100 : tpl.type === "3-step" ? 6.5 : 10.2,
    source: "wizard",
    updatedAt: tpl.publishedAt,
    updatedBy: tpl.publishedBy || "Admin",
  };
}

function matchesChallengeToType(ch: Challenge, rec: ChallengeTypeRecord): boolean {
  const nameLower = ch.name.toLowerCase();
  const recNameLower = rec.name.toLowerCase();
  if (nameLower.includes(recNameLower) || recNameLower.includes(nameLower)) return true;
  if (rec.category === "2-step" && (nameLower.includes("2-phase") || nameLower.includes("2-step") || nameLower.includes("standard"))) {
    return true;
  }
  if (rec.category === "1-step" && (nameLower.includes("1-phase") || nameLower.includes("1-step") || nameLower.includes("turbo") || nameLower.includes("express"))) {
    return true;
  }
  if (rec.category === "3-step" && (nameLower.includes("3-phase") || nameLower.includes("3-step") || nameLower.includes("bootcamp"))) {
    return true;
  }
  if (rec.category === "instant" && nameLower.includes("instant")) {
    return true;
  }
  return false;
}

export function buildUnifiedChallengeTypes(
  seedTypes: ChallengeTypeRecord[],
  wizardTemplates: ChallengeTemplateRecord[],
  customTypes: ChallengeTypeRecord[],
  overridesById: Record<string, ChallengeTypeOverride>,
  liveChallenges: Challenge[],
): EnrichedChallengeType[] {
  const mappedWizard = wizardTemplates.map((tpl, idx) => mapWizardTemplateToRecord(tpl, idx));
  const combined: ChallengeTypeRecord[] = [...mappedWizard, ...customTypes, ...seedTypes];

  return combined.map((base) => {
    const ov = overridesById[base.id];
    const merged: ChallengeTypeRecord = ov
      ? {
          ...base,
          status: ov.status ?? base.status,
          featured: ov.featured ?? base.featured,
          displayOrder: ov.displayOrder ?? base.displayOrder,
          name: ov.name ?? base.name,
          tagline: ov.tagline ?? base.tagline,
          fundedSplitPct: ov.fundedSplitPct ?? base.fundedSplitPct,
          feeRefundable: ov.feeRefundable ?? base.feeRefundable,
          scalingEnabled: ov.scalingEnabled ?? base.scalingEnabled,
          lastActionReason: ov.lastActionReason ?? base.lastActionReason,
          updatedAt: ov.updatedAt ?? base.updatedAt,
          updatedBy: ov.updatedBy ?? base.updatedBy,
          archivedAt: ov.archivedAt ?? base.archivedAt,
        }
      : base;

    const matched = liveChallenges.filter((ch) => matchesChallengeToType(ch, merged));
    let liveActiveCount = 0;
    let livePassedCount = 0;
    let liveFailedCount = 0;
    let liveFundedCount = 0;
    let liveCapital = 0;
    for (const ch of matched) {
      if (ch.status === "in-progress") {
        liveActiveCount++;
        liveCapital += ch.accountSize;
      } else if (ch.status === "passed") {
        livePassedCount++;
      } else if (ch.status === "failed") {
        liveFailedCount++;
      } else if (ch.status === "funded") {
        liveFundedCount++;
        liveCapital += ch.accountSize;
      }
    }

    const sizes = merged.sizes.length > 0 ? merged.sizes : [{ size: 0, feeUsd: 0, splitPct: merged.fundedSplitPct }];
    const minSizeUsd = Math.min(...sizes.map((s) => s.size));
    const maxSizeUsd = Math.max(...sizes.map((s) => s.size));
    const minFeeUsd = Math.min(...sizes.map((s) => s.feeUsd));
    const maxFeeUsd = Math.max(...sizes.map((s) => s.feeUsd));
    const avgFeeUsd = round2(sizes.reduce((sum, s) => sum + s.feeUsd, 0) / sizes.length);
    const totalActiveEvals = merged.activeEvalsBase + liveActiveCount + liveFundedCount;
    const avgSize = sizes.reduce((sum, s) => sum + s.size, 0) / sizes.length;
    const activeCapitalExposureUsd = Math.round(merged.activeEvalsBase * avgSize + liveCapital);

    return {
      ...merged,
      liveActiveCount,
      livePassedCount,
      liveFailedCount,
      liveFundedCount,
      totalActiveEvals,
      activeCapitalExposureUsd,
      minSizeUsd,
      maxSizeUsd,
      minFeeUsd,
      maxFeeUsd,
      avgFeeUsd,
    };
  });
}

/* ═══════════════ Filtering & Sorting ═══════════════ */

export function filterAndSortChallengeTypes(
  rows: EnrichedChallengeType[],
  filter: ChallengeTypesFilter,
): EnrichedChallengeType[] {
  const q = filter.search.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    // Exclude archived items from the default "all" active catalog view
    if (filter.status === "all") {
      if (row.status === "archived") return false;
    } else if (row.status !== filter.status) {
      return false;
    }

    if (filter.category !== "all" && row.category !== filter.category) return false;
    if (filter.drawdownModel !== "all" && row.drawdownModel !== filter.drawdownModel) return false;

    if (q) {
      const hay = `${row.name} ${row.slug} ${row.tagline} ${row.phaseSummary} ${row.platforms.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filter.sortBy) {
      case "revenue":
        return b.revenue30dUsd - a.revenue30dUsd;
      case "sold":
        return b.sold30d - a.sold30d;
      case "active":
        return b.totalActiveEvals - a.totalActiveEvals;
      case "passRate":
        return b.passRatePct - a.passRatePct;
      case "name":
        return a.name.localeCompare(b.name);
      case "order":
      default:
        return a.displayOrder - b.displayOrder || a.name.localeCompare(b.name);
    }
  });
}

/* ═══════════════ KPIs ═══════════════ */

export function computeChallengeTypesKpis(rows: EnrichedChallengeType[]): ChallengeTypesKpis {
  let publishedCount = 0;
  let pausedCount = 0;
  let unlistedCount = 0;
  let draftCount = 0;
  let archivedCount = 0;
  let revenue30dUsd = 0;
  let sold30d = 0;
  let paidSold30d = 0;
  let totalActiveEvals = 0;
  let activeCapitalExposureUsd = 0;
  let passWeightSum = 0;
  let passWeightedTotal = 0;

  for (const r of rows) {
    if (r.status === "published") publishedCount++;
    else if (r.status === "paused") pausedCount++;
    else if (r.status === "unlisted") unlistedCount++;
    else if (r.status === "draft") draftCount++;
    else if (r.status === "archived") archivedCount++;

    revenue30dUsd += r.revenue30dUsd;
    sold30d += r.sold30d;
    if (r.revenue30dUsd > 0) paidSold30d += r.sold30d;
    totalActiveEvals += r.totalActiveEvals;
    activeCapitalExposureUsd += r.activeCapitalExposureUsd;

    if (r.category !== "instant" && r.totalActiveEvals > 0) {
      passWeightSum += r.totalActiveEvals;
      passWeightedTotal += r.totalActiveEvals * r.passRatePct;
    }
  }

  return {
    totalCount: rows.length,
    publishedCount,
    pausedCount,
    unlistedCount,
    draftCount,
    archivedCount,
    revenue30dUsd: Math.round(revenue30dUsd),
    sold30d,
    totalActiveEvals,
    activeCapitalExposureUsd: Math.round(activeCapitalExposureUsd),
    blendedPassRatePct: passWeightSum > 0 ? round1(passWeightedTotal / passWeightSum) : 0,
    avgTicketUsd: paidSold30d > 0 ? round2(revenue30dUsd / paidSold30d) : 0,
  };
}

/* ═══════════════ Blast-Radius Modeling ═══════════════ */

export function computeLifecycleBlastRadius(
  record: EnrichedChallengeType,
  targetAction: "pause" | "unlist" | "archive",
): LifecycleBlastRadius {
  const severity: LifecycleBlastRadius["severity"] =
    record.sold30d >= 100 || record.totalActiveEvals >= 200
      ? "high"
      : record.sold30d > 0 || record.totalActiveEvals > 0
        ? "medium"
        : "low";

  const actionLine =
    targetAction === "pause"
      ? "New purchases are blocked immediately while keeping the marketplace page visible."
      : targetAction === "unlist"
        ? "Hidden from the public marketplace catalog; direct checkout links can be re-enabled later."
        : "Removed from active catalog management and purchase flows until manually restored.";

  return {
    sold30dImpacted: record.sold30d,
    revenue30dAtRiskUsd: record.revenue30dUsd,
    activeEvalsGrandfathered: record.totalActiveEvals,
    capitalExposureUsd: record.activeCapitalExposureUsd,
    severity,
    summaryLines: [
      `${record.sold30d.toLocaleString()} purchases in the last 30 days ($${record.revenue30dUsd.toLocaleString()} revenue) impacted.`,
      `${record.totalActiveEvals.toLocaleString()} active evaluations remain grandfathered and continue running undisturbed.`,
      actionLine,
    ],
  };
}

/* ═══════════════ Validation & Builders ═══════════════ */

export function validateLifecycleReason(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Enter an audit reason of at least 8 characters.";
  }
  return null;
}

export function validateQuickCreateType(
  input: QuickCreateTypeInput,
  existingNames: string[],
): string[] {
  const errors: string[] = [];
  const trimmedName = input.name.trim();
  if (!trimmedName) errors.push("Program name is required.");
  if (existingNames.some((n) => n.trim().toLowerCase() === trimmedName.toLowerCase())) {
    errors.push(`A challenge type named "${trimmedName}" already exists.`);
  }
  if (input.minSize <= 0 || input.maxSize < input.minSize) {
    errors.push("Account size range is invalid (max size must be >= min size > $0).");
  }
  if (input.entryFeeUsd < 0) errors.push("Entry fee cannot be negative.");
  if (input.fundedSplitPct < 0 || input.fundedSplitPct > 100) {
    errors.push("Funded profit split must be between 0% and 100%.");
  }
  if (input.category !== "instant" && input.targetPct <= 0) {
    errors.push("Profit target % must be greater than 0 for evaluation models.");
  }
  if (input.dailyLossPct <= 0 || input.maxDrawdownPct <= 0) {
    errors.push("Daily loss % and max drawdown % must be greater than 0.");
  }
  if (input.dailyLossPct >= input.maxDrawdownPct) {
    errors.push("Daily loss % must be strictly less than max overall drawdown %.");
  }
  if (input.platforms.length === 0) {
    errors.push("Select at least one execution platform.");
  }
  return errors;
}

export function buildCustomTypeRecord(
  input: QuickCreateTypeInput,
  actor: string,
  nextOrder: number,
): ChallengeTypeRecord {
  const nowIso = new Date().toISOString();
  const minS = Math.max(1000, Math.round(input.minSize));
  const maxS = Math.max(minS, Math.round(input.maxSize));
  const midS = minS === maxS ? minS : Math.round((minS + maxS) / 2 / 5000) * 5000;
  const distinctSizes = Array.from(new Set([minS, midS, maxS])).sort((a, b) => a - b);

  const sizes: ChallengeTypeTier[] = distinctSizes.map((size) => {
    const ratio = minS > 0 ? size / minS : 1;
    const feeUsd = input.entryFeeUsd === 0 ? 0 : Math.round(input.entryFeeUsd * Math.pow(ratio, 0.85));
    return { size, feeUsd, splitPct: input.fundedSplitPct };
  });

  const ddTag =
    input.drawdownModel === "eod_trailing"
      ? " EOD"
      : input.drawdownModel === "intraday_trailing"
        ? " Intraday"
        : "";
  const phaseSummary =
    input.category === "instant"
      ? `No Eval | ${input.dailyLossPct}% / ${input.maxDrawdownPct}%${ddTag}`
      : input.phasesCount > 1
        ? `${input.targetPct}% × ${input.phasesCount} | ${input.dailyLossPct}% / ${input.maxDrawdownPct}%${ddTag}`
        : `${input.targetPct}% | ${input.dailyLossPct}% / ${input.maxDrawdownPct}%${ddTag}`;

  return {
    id: `ct-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    slug: slugify(input.name) || `custom-${Date.now().toString(36)}`,
    name: input.name.trim(),
    tagline: input.tagline.trim() || `${CATEGORY_LABELS[input.category]} challenge template.`,
    category: input.category,
    status: input.initialStatus,
    drawdownModel: input.drawdownModel,
    drawdownBasis: input.drawdownModel === "static" ? "balance" : "equity",
    phasesCount: input.category === "instant" ? 0 : Math.max(1, input.phasesCount),
    phaseSummary,
    sizes,
    fundedSplitPct: input.fundedSplitPct,
    feeRefundable: input.feeRefundable,
    scalingEnabled: input.scalingEnabled,
    featured: false,
    displayOrder: nextOrder,
    platforms: [...input.platforms],
    sold30d: 0,
    revenue30dUsd: 0,
    activeEvalsBase: 0,
    passRatePct: input.category === "instant" ? 100 : input.phasesCount >= 3 ? 6.5 : 10.5,
    source: "custom",
    updatedAt: nowIso,
    updatedBy: actor || "Admin",
  };
}

export function buildChallengeTypesCsvRows(rows: EnrichedChallengeType[]): Record<string, string | number>[] {
  return rows.map((r) => ({
    ID: r.id,
    Name: r.name,
    Category: CATEGORY_LABELS[r.category],
    Status: STATUS_LABELS[r.status],
    DrawdownModel: DRAWDOWN_LABELS[r.drawdownModel],
    Phases: r.phasesCount,
    Rules: r.phaseSummary,
    SizeRangeUSD: `${r.minSizeUsd}-${r.maxSizeUsd}`,
    FeeRangeUSD: `${r.minFeeUsd}-${r.maxFeeUsd}`,
    FundedSplitPct: r.fundedSplitPct,
    Refundable: r.feeRefundable ? "Yes" : "No",
    Scaling: r.scalingEnabled ? "Yes" : "No",
    Featured: r.featured ? "Yes" : "No",
    DisplayOrder: r.displayOrder,
    Platforms: r.platforms.join(" | "),
    Sold30d: r.sold30d,
    Revenue30dUSD: r.revenue30dUsd,
    ActiveEvals: r.totalActiveEvals,
    PassRatePct: r.passRatePct,
    Source: r.source,
  }));
}
