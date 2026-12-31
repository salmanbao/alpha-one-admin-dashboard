/**
 * Challenge Marketplace — Pure Domain Logic, Checkout Quotes & Readiness Audit
 *
 * SSR-safe, zero React or browser globals, zero `Math.random()`.
 * Merges live wizard-published challenge templates with core storefront offers,
 * computes effective promo pricing, normalized $/10K metrics, itemized checkout
 * quotes (with add-ons & coupon validation), catalog readiness audits, KPIs,
 * and CSV export rows for `?view=challenge-marketplace`.
 */

import type { AddOnProduct } from "@/lib/add-on-entitlements-store";
import type { CouponConfig } from "@/lib/challenge-commercial-policy-store";
import type { ChallengeTemplateRecord } from "@/modules/challenges/challenge-templates-store";

/* ------------------------------------------------------------------ */
/* Types & Labels                                                      */
/* ------------------------------------------------------------------ */

export type MarketplaceVisibility = "live" | "hidden" | "coming-soon";
export type MarketplaceBadge =
  | "none"
  | "popular"
  | "best-value"
  | "new"
  | "limited";
export type MarketplaceProgramType = "1-step" | "2-step" | "3-step" | "instant";
export type DrawdownModel = "static" | "eod_trailing" | "intraday_trailing";
export type FaqCategory = "rules" | "payouts" | "billing" | "general";

export const VISIBILITY_LABELS: Record<MarketplaceVisibility, string> = {
  live: "Live",
  hidden: "Hidden",
  "coming-soon": "Coming Soon",
};

export const BADGE_LABELS: Record<MarketplaceBadge, string> = {
  none: "None",
  popular: "Popular",
  "best-value": "Best Value",
  new: "New",
  limited: "Limited",
};

export const PROGRAM_TYPE_LABELS: Record<MarketplaceProgramType, string> = {
  "1-step": "1-Step",
  "2-step": "2-Step",
  "3-step": "3-Step",
  instant: "Instant Funded",
};

export const DRAWDOWN_MODEL_LABELS: Record<DrawdownModel, string> = {
  static: "Static DD",
  eod_trailing: "EOD Trailing",
  intraday_trailing: "Intraday Trailing",
};

export const AVAILABLE_PLATFORMS = [
  "MT5",
  "MT4",
  "cTrader",
  "TradeLocker",
  "DXTrade",
] as const;

export interface MarketplaceSizeTier {
  id: string;
  size: number;
  price: number;
  splitPct: number;
}

export interface MarketplaceOffer {
  id: string;
  source: "seeded" | "wizard";
  name: string;
  tagline: string;
  type: MarketplaceProgramType;
  drawdownModel: DrawdownModel;
  sizes: MarketplaceSizeTier[];
  phase1TargetPct: number | null;
  phase2TargetPct: number | null;
  dailyLossPct: number;
  maxDrawdownPct: number;
  minTradingDays: number;
  maxDurationDays: number; // 0 = unlimited
  leverage: string;
  payoutFrequency: string;
  feeRefundOnFirstPayout: boolean;
  allowWeekendHolding: boolean;
  allowNewsTrading: boolean;
  allowEaCopy: boolean;
  consistencyRule: boolean;
  platforms: string[];
  visibility: MarketplaceVisibility;
  badge: MarketplaceBadge;
  displayOrder: number;
  promoDiscountPct: number;
  maxConcurrentAccounts: number;
  restrictedCountries: string[];
}

export interface MarketplaceMerchandisingOverride {
  visibility?: MarketplaceVisibility;
  badge?: MarketplaceBadge;
  displayOrder?: number;
  promoDiscountPct?: number;
  tagline?: string;
  platforms?: string[];
  maxConcurrentAccounts?: number;
  restrictedCountries?: string[];
  updatedBy: string;
  updatedAt: string;
}

export interface MarketplaceHeroConfig {
  headline: string;
  subheadline: string;
  promoBannerEnabled: boolean;
  promoBannerText: string;
  highlightCouponCode: string;
}

export interface MarketplaceFaqItem {
  id: string;
  question: string;
  answer: string;
  category: FaqCategory;
}

export interface MarketplaceAuditItem {
  id: string;
  action: string;
  summary: string;
  actor: string;
  at: string;
  severity: "info" | "warning" | "critical";
}

export interface MarketplaceReadinessFinding {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
}

/* ------------------------------------------------------------------ */
/* Seeds & Defaults                                                    */
/* ------------------------------------------------------------------ */

export const DEFAULT_MARKETPLACE_HERO: MarketplaceHeroConfig = {
  headline: "Trade. Prove. Earn.",
  subheadline:
    "Pass a transparent evaluation, unlock simulated funded capital, and withdraw up to 90% profit splits with zero hidden rules.",
  promoBannerEnabled: true,
  promoBannerText: "Seasonal Flash Offer — Save 15% on 2-Step & 1-Step Evaluations at checkout.",
  highlightCouponCode: "WELCOME10",
};

export const DEFAULT_MARKETPLACE_FAQS: MarketplaceFaqItem[] = [
  {
    id: "faq-1",
    question: "What happens immediately after I purchase a challenge?",
    answer:
      "Your trading credentials are provisioned automatically once payment clears. Complete KYC prior to your first funded payout.",
    category: "general",
  },
  {
    id: "faq-2",
    question: "Are evaluation fees refunded when I get funded?",
    answer:
      "Refund eligibility is synced live with the firm's Commercial Policy engine. On eligible programs, your fee is refunded with your first payout.",
    category: "billing",
  },
  {
    id: "faq-3",
    question: "How fast are funded withdrawals processed?",
    answer:
      "Standard payouts follow the selected program cadence (weekly or bi-weekly). Express Payout add-on holders skip the standard wait window.",
    category: "payouts",
  },
  {
    id: "faq-4",
    question: "Are weekend holding, news trading, and EAs allowed?",
    answer:
      "Permissions vary by program type. Standard evaluations allow EAs and news; Instant Funded enforces stricter daily drawdown and consistency rules.",
    category: "rules",
  },
];

export const SEED_MARKETPLACE_OFFERS: MarketplaceOffer[] = [
  {
    id: "mkt-2step-std",
    source: "seeded",
    name: "2-Step Standard",
    tagline: "Balanced 2-phase evaluation with refundable fee and static drawdown.",
    type: "2-step",
    drawdownModel: "static",
    sizes: [
      { id: "s10", size: 10000, price: 99, splitPct: 80 },
      { id: "s25", size: 25000, price: 229, splitPct: 80 },
      { id: "s50", size: 50000, price: 349, splitPct: 85 },
      { id: "s100", size: 100000, price: 549, splitPct: 85 },
      { id: "s200", size: 200000, price: 999, splitPct: 90 },
    ],
    phase1TargetPct: 8,
    phase2TargetPct: 5,
    dailyLossPct: 5,
    maxDrawdownPct: 10,
    minTradingDays: 4,
    maxDurationDays: 0,
    leverage: "1:100",
    payoutFrequency: "Bi-weekly",
    feeRefundOnFirstPayout: true,
    allowWeekendHolding: true,
    allowNewsTrading: true,
    allowEaCopy: true,
    consistencyRule: false,
    platforms: ["MT5", "cTrader", "TradeLocker"],
    visibility: "live",
    badge: "popular",
    displayOrder: 1,
    promoDiscountPct: 0,
    maxConcurrentAccounts: 3,
    restrictedCountries: ["KP", "IR", "SY"],
  },
  {
    id: "mkt-1step-turbo",
    source: "seeded",
    name: "1-Step Turbo",
    tagline: "Single target, fastest path to funded payouts with EOD trailing protection.",
    type: "1-step",
    drawdownModel: "eod_trailing",
    sizes: [
      { id: "t10", size: 10000, price: 119, splitPct: 80 },
      { id: "t25", size: 25000, price: 249, splitPct: 80 },
      { id: "t50", size: 50000, price: 399, splitPct: 85 },
      { id: "t100", size: 100000, price: 599, splitPct: 85 },
      { id: "t200", size: 200000, price: 1099, splitPct: 90 },
    ],
    phase1TargetPct: 10,
    phase2TargetPct: null,
    dailyLossPct: 4,
    maxDrawdownPct: 6,
    minTradingDays: 3,
    maxDurationDays: 0,
    leverage: "1:50",
    payoutFrequency: "Weekly",
    feeRefundOnFirstPayout: true,
    allowWeekendHolding: false,
    allowNewsTrading: true,
    allowEaCopy: true,
    consistencyRule: true,
    platforms: ["MT5", "cTrader"],
    visibility: "live",
    badge: "best-value",
    displayOrder: 2,
    promoDiscountPct: 10,
    maxConcurrentAccounts: 2,
    restrictedCountries: ["KP", "IR", "SY"],
  },
  {
    id: "mkt-2step-swing",
    source: "seeded",
    name: "2-Step Swing / Gen Z",
    tagline: "Lower entry cost, relaxed drawdown, designed for swing & multi-day traders.",
    type: "2-step",
    drawdownModel: "static",
    sizes: [
      { id: "g10", size: 10000, price: 79, splitPct: 80 },
      { id: "g25", size: 25000, price: 179, splitPct: 80 },
      { id: "g50", size: 50000, price: 299, splitPct: 80 },
      { id: "g100", size: 100000, price: 489, splitPct: 85 },
    ],
    phase1TargetPct: 8,
    phase2TargetPct: 5,
    dailyLossPct: 4,
    maxDrawdownPct: 8,
    minTradingDays: 5,
    maxDurationDays: 30,
    leverage: "1:30",
    payoutFrequency: "Bi-weekly",
    feeRefundOnFirstPayout: true,
    allowWeekendHolding: true,
    allowNewsTrading: true,
    allowEaCopy: false,
    consistencyRule: false,
    platforms: ["MT5", "TradeLocker"],
    visibility: "live",
    badge: "new",
    displayOrder: 3,
    promoDiscountPct: 0,
    maxConcurrentAccounts: 3,
    restrictedCountries: ["KP", "IR", "SY", "CU"],
  },
  {
    id: "mkt-instant",
    source: "seeded",
    name: "Instant Funded",
    tagline: "Skip evaluation phases and trade funded simulated capital from day one.",
    type: "instant",
    drawdownModel: "intraday_trailing",
    sizes: [
      { id: "i10", size: 10000, price: 499, splitPct: 75 },
      { id: "i25", size: 25000, price: 1190, splitPct: 75 },
      { id: "i50", size: 50000, price: 2290, splitPct: 80 },
      { id: "i100", size: 100000, price: 4490, splitPct: 80 },
    ],
    phase1TargetPct: null,
    phase2TargetPct: null,
    dailyLossPct: 3,
    maxDrawdownPct: 6,
    minTradingDays: 0,
    maxDurationDays: 0,
    leverage: "1:30",
    payoutFrequency: "Weekly",
    feeRefundOnFirstPayout: false,
    allowWeekendHolding: true,
    allowNewsTrading: false,
    allowEaCopy: false,
    consistencyRule: true,
    platforms: ["MT5", "DXTrade"],
    visibility: "live",
    badge: "limited",
    displayOrder: 4,
    promoDiscountPct: 0,
    maxConcurrentAccounts: 1,
    restrictedCountries: ["US", "KP", "IR", "SY"],
  },
];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function roundTo(v: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(v * f) / f;
}

export function computeTierEffectivePrice(
  basePrice: number,
  promoDiscountPct: number,
): number {
  const pct = clamp(promoDiscountPct, 0, 80);
  return Math.max(0, Math.round(basePrice * (1 - pct / 100)));
}

export function computePricePer10k(price: number, accountSize: number): number {
  return roundTo((price / Math.max(accountSize, 1)) * 10000, 2);
}

/* ------------------------------------------------------------------ */
/* Catalog Builder                                                     */
/* ------------------------------------------------------------------ */

function templateToOffer(
  tpl: ChallengeTemplateRecord,
  fallbackOrder: number,
): MarketplaceOffer {
  const p1 = tpl.phases[0];
  const p2 = tpl.phases[1];
  const sizes: MarketplaceSizeTier[] =
    tpl.sizes.length > 0
      ? tpl.sizes.map((s) => ({
          id: s.id,
          size: s.size,
          price: s.price,
          splitPct: s.split,
        }))
      : [{ id: `${tpl.id}-default`, size: 100000, price: 549, splitPct: tpl.fundedStage.profitSplitPct }];

  return {
    id: tpl.id,
    source: "wizard",
    name: tpl.name,
    tagline: tpl.description || `${PROGRAM_TYPE_LABELS[tpl.type]} evaluation published from Challenge Wizard.`,
    type: tpl.type,
    drawdownModel: tpl.drawdownModel,
    sizes,
    phase1TargetPct: tpl.type === "instant" ? null : p1?.target ?? 8,
    phase2TargetPct: tpl.type === "2-step" || tpl.type === "3-step" ? p2?.target ?? 5 : null,
    dailyLossPct: p1?.daily ?? 5,
    maxDrawdownPct: p1?.overall ?? 10,
    minTradingDays: p1?.minDays ?? 0,
    maxDurationDays: p1?.timeLimited ? 30 : 0,
    leverage: tpl.fundedStage.leverage || "1:100",
    payoutFrequency: tpl.fundedStage.payoutFrequency || "Bi-weekly",
    feeRefundOnFirstPayout: tpl.type !== "instant",
    allowWeekendHolding: tpl.fundedStage.allowWeekendHolding,
    allowNewsTrading: tpl.fundedStage.allowNewsTrading,
    allowEaCopy: tpl.fundedStage.allowEaCopy,
    consistencyRule: tpl.fundedStage.consistencyRule,
    platforms: ["MT5", "cTrader"],
    visibility: "live",
    badge: "new",
    displayOrder: fallbackOrder,
    promoDiscountPct: 0,
    maxConcurrentAccounts: 3,
    restrictedCountries: ["KP", "IR"],
  };
}

export function buildMarketplaceCatalog(
  publishedTemplates: ChallengeTemplateRecord[],
  overrides: Record<string, MarketplaceMerchandisingOverride>,
): MarketplaceOffer[] {
  const byId = new Map<string, MarketplaceOffer>();

  for (const seed of SEED_MARKETPLACE_OFFERS) {
    byId.set(seed.id, { ...seed, sizes: seed.sizes.map((s) => ({ ...s })), platforms: [...seed.platforms], restrictedCountries: [...seed.restrictedCountries] });
  }

  publishedTemplates.forEach((tpl, idx) => {
    const mapped = templateToOffer(tpl, SEED_MARKETPLACE_OFFERS.length + idx + 1);
    byId.set(mapped.id, mapped);
  });

  const merged = Array.from(byId.values()).map((offer) => {
    const ov = overrides[offer.id];
    if (!ov) return offer;
    return {
      ...offer,
      visibility: ov.visibility ?? offer.visibility,
      badge: ov.badge ?? offer.badge,
      displayOrder: ov.displayOrder ?? offer.displayOrder,
      promoDiscountPct: ov.promoDiscountPct ?? offer.promoDiscountPct,
      tagline: ov.tagline !== undefined ? ov.tagline : offer.tagline,
      platforms: ov.platforms ? [...ov.platforms] : offer.platforms,
      maxConcurrentAccounts: ov.maxConcurrentAccounts ?? offer.maxConcurrentAccounts,
      restrictedCountries: ov.restrictedCountries ? [...ov.restrictedCountries] : offer.restrictedCountries,
    };
  });

  merged.sort((a, b) => {
    if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
    return a.name.localeCompare(b.name);
  });

  return merged;
}

/* ------------------------------------------------------------------ */
/* Checkout Quote Simulator                                            */
/* ------------------------------------------------------------------ */

export interface MarketplaceCheckoutQuote {
  size: MarketplaceSizeTier;
  basePrice: number;
  promoDiscountPct: number;
  promoSavings: number;
  subtotalAfterPromo: number;
  selectedAddOns: AddOnProduct[];
  addOnsTotal: number;
  couponStatus: "none" | "applied" | "invalid";
  couponMessage: string | null;
  couponDiscount: number;
  totalSavings: number;
  finalTotal: number;
  effectivePricePer10k: number;
}

export function calculateMarketplaceCheckoutQuote(params: {
  offer: MarketplaceOffer;
  sizeId: string;
  selectedAddOnIds: string[];
  addOns: AddOnProduct[];
  couponCode: string;
  coupons: CouponConfig[];
  nowIso?: string;
}): MarketplaceCheckoutQuote {
  const size =
    params.offer.sizes.find((s) => s.id === params.sizeId) ??
    params.offer.sizes[0];
  const basePrice = Math.max(0, size.price);
  const promoDiscountPct = clamp(params.offer.promoDiscountPct, 0, 80);
  const subtotalAfterPromo = computeTierEffectivePrice(
    basePrice,
    promoDiscountPct,
  );
  const promoSavings = Math.max(0, basePrice - subtotalAfterPromo);

  const selectedAddOns = params.addOns.filter(
    (a) => a.enabled && params.selectedAddOnIds.includes(a.id),
  );
  const addOnsTotal = roundTo(
    selectedAddOns.reduce((sum, a) => sum + a.price, 0),
    2,
  );

  const rawCode = params.couponCode.trim().toUpperCase();
  const nowIso = params.nowIso ?? new Date().toISOString();
  let couponStatus: "none" | "applied" | "invalid" = "none";
  let couponMessage: string | null = null;
  let couponDiscount = 0;

  if (rawCode) {
    const match = params.coupons.find(
      (c) => c.code.trim().toUpperCase() === rawCode,
    );
    if (!match) {
      couponStatus = "invalid";
      couponMessage = `Coupon "${rawCode}" was not found.`;
    } else if (!match.enabled) {
      couponStatus = "invalid";
      couponMessage = `Coupon "${match.code}" is currently disabled.`;
    } else if (match.expiresAt && match.expiresAt <= nowIso) {
      couponStatus = "invalid";
      couponMessage = `Coupon "${match.code}" has expired.`;
    } else if (match.maxUses > 0 && match.currentUses >= match.maxUses) {
      couponStatus = "invalid";
      couponMessage = `Coupon "${match.code}" has reached its redemption cap.`;
    } else if (
      match.applicablePrograms.length > 0 &&
      !match.applicablePrograms.some(
        (p) =>
          p.toLowerCase() === params.offer.name.toLowerCase() ||
          p.toLowerCase() === params.offer.id.toLowerCase(),
      )
    ) {
      couponStatus = "invalid";
      couponMessage = `Coupon "${match.code}" does not apply to ${params.offer.name}.`;
    } else {
      couponStatus = "applied";
      const discountable = subtotalAfterPromo;
      couponDiscount =
        match.discountType === "percentage"
          ? roundTo((discountable * clamp(match.discountValue, 0, 100)) / 100, 2)
          : roundTo(Math.min(discountable, Math.max(0, match.discountValue)), 2);
      couponMessage =
        match.discountType === "percentage"
          ? `${match.code} applied (${match.discountValue}% off evaluation fee)`
          : `${match.code} applied ($${match.discountValue} off evaluation fee)`;
    }
  }

  const finalTotal = roundTo(
    Math.max(0, subtotalAfterPromo + addOnsTotal - couponDiscount),
    2,
  );
  const totalSavings = roundTo(promoSavings + couponDiscount, 2);

  return {
    size,
    basePrice,
    promoDiscountPct,
    promoSavings,
    subtotalAfterPromo,
    selectedAddOns,
    addOnsTotal,
    couponStatus,
    couponMessage,
    couponDiscount,
    totalSavings,
    finalTotal,
    effectivePricePer10k: computePricePer10k(finalTotal, size.size),
  };
}

/* ------------------------------------------------------------------ */
/* Readiness Audit, KPIs, Filtering & CSV                              */
/* ------------------------------------------------------------------ */

export function auditMarketplaceCatalog(
  offers: MarketplaceOffer[],
  coupons: CouponConfig[],
  addOns: AddOnProduct[],
): MarketplaceReadinessFinding[] {
  const findings: MarketplaceReadinessFinding[] = [];
  const live = offers.filter((o) => o.visibility === "live");

  if (live.length === 0) {
    findings.push({
      id: "no-live-offers",
      severity: "critical",
      title: "Zero live storefront offers",
      detail:
        "Traders currently see no purchasable programs. Publish at least one program as Live.",
    });
  }

  const popularLive = live.filter((o) => o.badge === "popular");
  if (popularLive.length > 1) {
    findings.push({
      id: "multiple-popular",
      severity: "warning",
      title: `${popularLive.length} live offers share the "Popular" badge`,
      detail: `(${popularLive.map((o) => o.name).join(", ")}). Limiting "Popular" to one flagship offer sharpens checkout conversion.`,
    });
  }

  for (const offer of live) {
    if (offer.promoDiscountPct > 35) {
      findings.push({
        id: `steep-promo-${offer.id}`,
        severity: "warning",
        title: `Steep storefront markdown on ${offer.name} (${offer.promoDiscountPct}%)`,
        detail:
          "Markdowns above 35% risk eroding evaluation unit economics when stacked with promo coupons.",
      });
    }

    const sortedSizes = [...offer.sizes].sort((a, b) => a.size - b.size);
    for (let i = 1; i < sortedSizes.length; i++) {
      const prev = computePricePer10k(sortedSizes[i - 1].price, sortedSizes[i - 1].size);
      const curr = computePricePer10k(sortedSizes[i].price, sortedSizes[i].size);
      if (curr > prev + 0.01) {
        findings.push({
          id: `inverted-pricing-${offer.id}`,
          severity: "warning",
          title: `Inverted $/10K tier pricing on ${offer.name}`,
          detail: `$${sortedSizes[i].size.toLocaleString()} ($${curr}/10K) costs more per $10K than $${sortedSizes[i - 1].size.toLocaleString()} ($${prev}/10K).`,
        });
        break;
      }
    }
  }

  const highCoupons = coupons.filter(
    (c) => c.enabled && c.discountType === "percentage" && c.discountValue > 35,
  );
  for (const c of highCoupons) {
    findings.push({
      id: `high-coupon-${c.id}`,
      severity: "warning",
      title: `High-dilution coupon active: ${c.code} (${c.discountValue}%)`,
      detail:
        "Review double-dipping risk against storefront markdowns in Challenge Commercial Policy.",
    });
  }

  const enabledAddOns = addOns.filter((a) => a.enabled);
  if (enabledAddOns.length === 0) {
    findings.push({
      id: "no-addons",
      severity: "info",
      title: "No checkout add-ons enabled",
      detail:
        "Enable Express Payout, Weekend Holding, or Split Boost add-ons to lift average order value.",
    });
  }

  return findings;
}

export interface MarketplaceKpis {
  totalOffers: number;
  liveOffers: number;
  hiddenOffers: number;
  totalSizeSkus: number;
  avgPricePer10k: number;
  activeCouponsCount: number;
  activeAddOnsCount: number;
  readinessIssuesCount: number;
}

export function computeMarketplaceKpis(
  offers: MarketplaceOffer[],
  coupons: CouponConfig[],
  addOns: AddOnProduct[],
): MarketplaceKpis {
  const live = offers.filter((o) => o.visibility === "live");
  const hidden = offers.filter((o) => o.visibility === "hidden");

  let totalSizeSkus = 0;
  let pricePer10kSum = 0;
  for (const offer of live) {
    for (const s of offer.sizes) {
      totalSizeSkus += 1;
      const eff = computeTierEffectivePrice(s.price, offer.promoDiscountPct);
      pricePer10kSum += computePricePer10k(eff, s.size);
    }
  }

  const findings = auditMarketplaceCatalog(offers, coupons, addOns);

  return {
    totalOffers: offers.length,
    liveOffers: live.length,
    hiddenOffers: hidden.length,
    totalSizeSkus,
    avgPricePer10k:
      totalSizeSkus > 0 ? roundTo(pricePer10kSum / totalSizeSkus, 2) : 0,
    activeCouponsCount: coupons.filter((c) => c.enabled).length,
    activeAddOnsCount: addOns.filter((a) => a.enabled).length,
    readinessIssuesCount: findings.length,
  };
}

export function filterMarketplaceOffers(
  offers: MarketplaceOffer[],
  filters: {
    visibility: MarketplaceVisibility | "all";
    type: MarketplaceProgramType | "all";
    query: string;
  },
): MarketplaceOffer[] {
  const q = filters.query.trim().toLowerCase();
  return offers.filter((o) => {
    if (filters.visibility !== "all" && o.visibility !== filters.visibility) {
      return false;
    }
    if (filters.type !== "all" && o.type !== filters.type) {
      return false;
    }
    if (!q) return true;
    return (
      o.name.toLowerCase().includes(q) ||
      o.id.toLowerCase().includes(q) ||
      o.tagline.toLowerCase().includes(q) ||
      o.platforms.join(" ").toLowerCase().includes(q)
    );
  });
}

export function buildMarketplaceCsvRows(
  offers: MarketplaceOffer[],
): Record<string, string | number>[] {
  const rows: Record<string, string | number>[] = [];
  for (const o of offers) {
    for (const s of o.sizes) {
      const eff = computeTierEffectivePrice(s.price, o.promoDiscountPct);
      rows.push({
        "Offer ID": o.id,
        Program: o.name,
        Type: o.type,
        Source: o.source,
        Visibility: o.visibility,
        Badge: o.badge,
        "Account Size ($)": s.size,
        "Base Fee ($)": s.price,
        "Promo (%)": o.promoDiscountPct,
        "Effective Fee ($)": eff,
        "$/10K": computePricePer10k(eff, s.size),
        "Split (%)": s.splitPct,
        "Daily DD (%)": o.dailyLossPct,
        "Max DD (%)": o.maxDrawdownPct,
        "Drawdown Model": o.drawdownModel,
        Platforms: o.platforms.join(" / "),
      });
    }
  }
  return rows;
}
