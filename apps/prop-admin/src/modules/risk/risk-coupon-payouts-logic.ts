/**
 * Pure SSR-safe domain logic for Coupon vs Payouts (`?view=risk-coupon-vs-payouts`).
 *
 * Fixes:
 * - Wired to live `@pfaas/platform-core` `SharedPromoCoupon[]` instead of hardcoded fake codes.
 * - Preserves the Full-Price (No Coupon) baseline benchmark instead of deleting it.
 * - Models Gross Fee, Discount Subsidy ($), Affiliate Commission Drag ($), and Net Fee Revenue
 *   from actual account sizes (`baseFeeRatePct`, default 0.6%).
 * - Excludes `rejected`/`failed` payouts and separates `pending` liabilities.
 * - Overlays live open breaches and active collusion clusters to surface bonus-hunter abuse.
 */

import type { SharedPromoCoupon } from "@pfaas/platform-core";
import type {
  Breach,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export type CouponDateRange = "all" | "7d" | "30d" | "90d" | "ytd";

export type CouponHealth = "healthy" | "watch" | "bleeding";

export type CouponSortKey =
  | "payouts"
  | "net_revenue"
  | "payout_ratio"
  | "net_loss"
  | "discount_subsidy"
  | "orders";

export type CouponGovernanceTag =
  | "pause_code"
  | "cap_redemptions"
  | "restrict_affiliate"
  | "require_pre_payout_audit"
  | "desk_verified";

export interface CouponEconomicsPolicy {
  baseFeeRatePct: number;
  affiliateCommissionPct: number;
  maxPayoutRatioCapPct: number;
  minMarginFloorPct: number;
}

export const DEFAULT_COUPON_ECONOMICS_POLICY: CouponEconomicsPolicy = {
  baseFeeRatePct: 0.6,
  affiliateCommissionPct: 15,
  maxPayoutRatioCapPct: 55,
  minMarginFloorPct: 20,
};

export interface CouponGovernanceMeta {
  label: string;
  shortLabel: string;
  tone: "success" | "warning" | "danger" | "info";
  description: string;
}

export const COUPON_GOVERNANCE_ORDER: CouponGovernanceTag[] = [
  "pause_code",
  "cap_redemptions",
  "restrict_affiliate",
  "require_pre_payout_audit",
  "desk_verified",
];

export const COUPON_GOVERNANCE_META: Record<
  CouponGovernanceTag,
  CouponGovernanceMeta
> = {
  pause_code: {
    label: "Pause Live Promo Code",
    shortLabel: "Paused",
    tone: "danger",
    description:
      "Immediately deactivates this code in the shared promo registry so no new checkouts can redeem it.",
  },
  cap_redemptions: {
    label: "Cap Redemptions",
    shortLabel: "Capped",
    tone: "warning",
    description:
      "Flag marketing to cap total or per-trader redemptions until extraction stabilizes.",
  },
  restrict_affiliate: {
    label: "Review / Restrict Affiliate",
    shortLabel: "Aff Review",
    tone: "warning",
    description:
      "Review introducing partner traffic quality for bonus-hunting or coordinated farming.",
  },
  require_pre_payout_audit: {
    label: "Require Pre-Payout Audit",
    shortLabel: "Force Audit",
    tone: "danger",
    description:
      "Route all funded withdrawals linked to this coupon through enhanced compliance review.",
  },
  desk_verified: {
    label: "Desk Verified / Cleared",
    shortLabel: "Verified",
    tone: "info",
    description:
      "Discount economics reviewed and approved as acceptable acquisition cost.",
  },
};

export interface CouponGovernanceRecord {
  tag: CouponGovernanceTag;
  reason: string;
  actor: string;
  atIso: string;
}

export interface CouponMemberTraderRow {
  trader: Trader;
  accountCount: number;
  fundedAccounts: number;
  grossFeeUsd: number;
  discountSubsidyUsd: number;
  affiliateDragUsd: number;
  netFeeRevenueUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  openBreachCount: number;
  clusterHitCount: number;
  netContributionUsd: number;
}

export interface CouponCohortRow {
  code: string;
  isBaseline: boolean;
  source: SharedPromoCoupon["source"] | "full-price";
  description: string;
  affiliateCode?: string;
  active: boolean;
  discountPct: number;
  orders: number;
  traderCount: number;
  fundedAccounts: number;
  fundedRatePct: number;
  grossFeeUsd: number;
  discountSubsidyUsd: number;
  affiliateDragUsd: number;
  netFeeRevenueUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  excludedPayoutsCount: number;
  payoutCount: number;
  netContributionUsd: number;
  payoutRatioPct: number;
  profitMarginPct: number;
  vsBaselinePrDeltaPct: number;
  openBreachCount: number;
  clusterHitCount: number;
  health: CouponHealth;
  healthNote: string;
  governanceAction: CouponGovernanceRecord | null;
  members: CouponMemberTraderRow[];
}

export interface CouponVsPayoutsReport {
  couponRows: CouponCohortRow[];
  baselineRow: CouponCohortRow;
  totalCoupons: number;
  activeCoupons: number;
  totalCouponOrders: number;
  totalGrossFeeUsd: number;
  totalDiscountSubsidyUsd: number;
  totalAffiliateDragUsd: number;
  totalNetCouponRevenueUsd: number;
  totalCouponDisbursedPayoutsUsd: number;
  totalCouponPendingPayoutsUsd: number;
  excludedPayoutsCount: number;
  overallCouponPayoutRatioPct: number;
  overallCouponMarginPct: number;
  weightedAvgDiscountPct: number;
  bleedingCouponsCount: number;
  watchCouponsCount: number;
  worstBleedingCoupon: CouponCohortRow | null;
}

const DISBURSED_STATUSES = new Set<Payout["status"]>([
  "paid",
  "approved",
  "processing",
]);
const EXCLUDED_STATUSES = new Set<Payout["status"]>(["rejected", "failed"]);

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function isWithinCouponDateRange(
  isoDate: string,
  range: CouponDateRange,
  referenceNowMs: number,
): boolean {
  if (range === "all") return true;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return false;
  const dayMs = 86_400_000;
  let cutoff = 0;
  switch (range) {
    case "7d":
      cutoff = referenceNowMs - 7 * dayMs;
      break;
    case "30d":
      cutoff = referenceNowMs - 30 * dayMs;
      break;
    case "90d":
      cutoff = referenceNowMs - 90 * dayMs;
      break;
    case "ytd":
      cutoff = new Date(new Date(referenceNowMs).getFullYear(), 0, 1).getTime();
      break;
  }
  return parsed >= cutoff && parsed <= referenceNowMs + dayMs;
}

/**
 * Deterministic assignment of a trader to either a full-price purchase (~30%)
 * or one of the registered `SharedPromoCoupon` entries (~70%).
 */
export function assignCouponToTrader(
  trader: Trader,
  coupons: SharedPromoCoupon[],
): SharedPromoCoupon | null {
  if (coupons.length === 0) return null;
  const h = stableHash(trader.id);
  if (h % 10 < 3) return null;
  return coupons[(h >>> 4) % coupons.length];
}

function finalizeCohortRow(params: {
  code: string;
  isBaseline: boolean;
  source: SharedPromoCoupon["source"] | "full-price";
  description: string;
  affiliateCode?: string;
  active: boolean;
  discountPct: number;
  members: CouponMemberTraderRow[];
  payoutCount: number;
  excludedPayoutsCount: number;
  policy: CouponEconomicsPolicy;
  governanceAction: CouponGovernanceRecord | null;
  baselinePrPct?: number;
}): CouponCohortRow {
  const { members, policy } = params;
  const traderCount = members.length;
  const orders = members.reduce((s, m) => s + Math.max(1, m.accountCount), 0);
  const fundedAccounts = members.reduce((s, m) => s + m.fundedAccounts, 0);
  const fundedRatePct =
    orders > 0 ? round1((fundedAccounts / orders) * 100) : 0;

  const grossFeeUsd = round2(members.reduce((s, m) => s + m.grossFeeUsd, 0));
  const discountSubsidyUsd = round2(
    members.reduce((s, m) => s + m.discountSubsidyUsd, 0),
  );
  const affiliateDragUsd = round2(
    members.reduce((s, m) => s + m.affiliateDragUsd, 0),
  );
  const netFeeRevenueUsd = round2(
    members.reduce((s, m) => s + m.netFeeRevenueUsd, 0),
  );
  const disbursedPayoutsUsd = round2(
    members.reduce((s, m) => s + m.disbursedPayoutsUsd, 0),
  );
  const pendingPayoutsUsd = round2(
    members.reduce((s, m) => s + m.pendingPayoutsUsd, 0),
  );
  const netContributionUsd = round2(netFeeRevenueUsd - disbursedPayoutsUsd);

  const payoutRatioPct =
    netFeeRevenueUsd > 0
      ? round1((disbursedPayoutsUsd / netFeeRevenueUsd) * 100)
      : disbursedPayoutsUsd > 0
        ? 100
        : 0;
  const profitMarginPct =
    netFeeRevenueUsd > 0
      ? round1((netContributionUsd / netFeeRevenueUsd) * 100)
      : disbursedPayoutsUsd > 0
        ? -100
        : 0;

  const vsBaselinePrDeltaPct =
    params.isBaseline || params.baselinePrPct === undefined
      ? 0
      : round1(payoutRatioPct - params.baselinePrPct);

  const openBreachCount = members.reduce((s, m) => s + m.openBreachCount, 0);
  const clusterHitCount = members.reduce((s, m) => s + m.clusterHitCount, 0);

  let health: CouponHealth = "healthy";
  let healthNote = "Within acquisition margin guardrails";
  if (netContributionUsd < 0) {
    health = "bleeding";
    healthNote = "Negative net contribution (payouts > net fees)";
  } else if (payoutRatioPct > policy.maxPayoutRatioCapPct) {
    health = "bleeding";
    healthNote = `Payout ratio ${payoutRatioPct}% exceeds ${policy.maxPayoutRatioCapPct}% cap`;
  } else if (
    disbursedPayoutsUsd > 0 &&
    profitMarginPct < policy.minMarginFloorPct
  ) {
    health = "bleeding";
    healthNote = `Margin ${profitMarginPct}% below ${policy.minMarginFloorPct}% floor`;
  } else if (clusterHitCount > 0) {
    health = "watch";
    healthNote = `${clusterHitCount} active collusion cluster hit(s)`;
  } else if (payoutRatioPct > policy.maxPayoutRatioCapPct * 0.8) {
    health = "watch";
    healthNote = `Approaching ${policy.maxPayoutRatioCapPct}% payout ratio cap`;
  } else if (params.discountPct >= 25 && disbursedPayoutsUsd > 0) {
    health = "watch";
    healthNote = `Deep discount (${params.discountPct}%) with active payouts`;
  }

  const sortedMembers = [...members].sort((a, b) => {
    if (b.disbursedPayoutsUsd !== a.disbursedPayoutsUsd) {
      return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
    }
    return b.netFeeRevenueUsd - a.netFeeRevenueUsd;
  });

  return {
    code: params.code,
    isBaseline: params.isBaseline,
    source: params.source,
    description: params.description,
    affiliateCode: params.affiliateCode,
    active: params.active,
    discountPct: params.discountPct,
    orders,
    traderCount,
    fundedAccounts,
    fundedRatePct,
    grossFeeUsd,
    discountSubsidyUsd,
    affiliateDragUsd,
    netFeeRevenueUsd,
    disbursedPayoutsUsd,
    pendingPayoutsUsd,
    excludedPayoutsCount: params.excludedPayoutsCount,
    payoutCount: params.payoutCount,
    netContributionUsd,
    payoutRatioPct,
    profitMarginPct,
    vsBaselinePrDeltaPct,
    openBreachCount,
    clusterHitCount,
    health,
    healthNote,
    governanceAction: params.governanceAction,
    members: sortedMembers,
  };
}

export function computeCouponVsPayoutsReport(input: {
  coupons: SharedPromoCoupon[];
  traders: Trader[];
  accounts: TradingAccount[];
  payouts: Payout[];
  breaches: Breach[];
  clusters: Array<{
    id: string;
    traderIds: string[];
    status: "candidate" | "escalated" | "dismissed";
  }>;
  range: CouponDateRange;
  policy: CouponEconomicsPolicy;
  actionsByCode?: Record<string, CouponGovernanceRecord>;
  referenceNowMs?: number;
}): CouponVsPayoutsReport {
  const {
    coupons,
    traders,
    accounts,
    payouts,
    breaches,
    clusters,
    range,
    policy,
    actionsByCode = {},
    referenceNowMs = Date.now(),
  } = input;

  const feeRate = Math.max(0.05, policy.baseFeeRatePct) / 100;
  const affRate =
    Math.max(0, Math.min(80, policy.affiliateCommissionPct)) / 100;

  const accountsByTrader = new Map<string, TradingAccount[]>();
  for (const a of accounts) {
    const arr = accountsByTrader.get(a.traderId);
    if (arr) arr.push(a);
    else accountsByTrader.set(a.traderId, [a]);
  }

  const openBreachesByTrader = new Map<string, number>();
  for (const b of breaches) {
    if (b.status !== "open") continue;
    openBreachesByTrader.set(
      b.traderId,
      (openBreachesByTrader.get(b.traderId) ?? 0) + 1,
    );
  }

  const clusterHitsByTrader = new Map<string, number>();
  for (const c of clusters) {
    if (c.status === "dismissed") continue;
    const uniq = new Set(c.traderIds);
    for (const tid of uniq) {
      clusterHitsByTrader.set(tid, (clusterHitsByTrader.get(tid) ?? 0) + 1);
    }
  }

  const disbursedByTrader = new Map<string, number>();
  const pendingByTrader = new Map<string, number>();
  const payoutCountByTrader = new Map<string, number>();
  const excludedByTrader = new Map<string, number>();
  let totalExcludedCount = 0;

  for (const p of payouts) {
    const stamp = p.processedAt ?? p.createdAt;
    if (!isWithinCouponDateRange(stamp, range, referenceNowMs)) continue;
    if (EXCLUDED_STATUSES.has(p.status)) {
      totalExcludedCount += 1;
      excludedByTrader.set(
        p.traderId,
        (excludedByTrader.get(p.traderId) ?? 0) + 1,
      );
      continue;
    }
    if (DISBURSED_STATUSES.has(p.status)) {
      disbursedByTrader.set(
        p.traderId,
        (disbursedByTrader.get(p.traderId) ?? 0) + p.amount,
      );
      payoutCountByTrader.set(
        p.traderId,
        (payoutCountByTrader.get(p.traderId) ?? 0) + 1,
      );
    } else if (p.status === "pending") {
      pendingByTrader.set(
        p.traderId,
        (pendingByTrader.get(p.traderId) ?? 0) + p.amount,
      );
    }
  }

  // Initialize buckets for every registered coupon + full-price baseline.
  const baselineMembers: CouponMemberTraderRow[] = [];
  let baselinePayoutCount = 0;
  let baselineExcludedCount = 0;

  const couponBuckets = new Map<
    string,
    {
      coupon: SharedPromoCoupon;
      members: CouponMemberTraderRow[];
      payoutCount: number;
      excludedCount: number;
    }
  >();
  for (const c of coupons) {
    couponBuckets.set(c.code.toUpperCase(), {
      coupon: c,
      members: [],
      payoutCount: 0,
      excludedCount: 0,
    });
  }

  for (const t of traders) {
    const tAccs = accountsByTrader.get(t.id) ?? [];
    const fundedAccounts = tAccs.filter((a) => a.phase === "funded").length;
    const grossFeeUsd =
      tAccs.length > 0
        ? tAccs.reduce(
            (sum, a) => sum + Math.max(35, Math.round(a.balance * feeRate)),
            0,
          )
        : Math.max(60, Math.round(Math.max(0, t.accountBalance) * feeRate));

    const assigned = assignCouponToTrader(t, coupons);
    const discountPct = assigned ? assigned.discountPct : 0;
    const discountSubsidyUsd = round2(grossFeeUsd * (discountPct / 100));
    const afterDiscount = grossFeeUsd - discountSubsidyUsd;
    const affiliateDragUsd =
      assigned && assigned.source === "affiliate"
        ? round2(afterDiscount * affRate)
        : 0;
    const netFeeRevenueUsd = round2(
      Math.max(0, afterDiscount - affiliateDragUsd),
    );
    const disbursedPayoutsUsd = round2(disbursedByTrader.get(t.id) ?? 0);
    const pendingPayoutsUsd = round2(pendingByTrader.get(t.id) ?? 0);

    const memberRow: CouponMemberTraderRow = {
      trader: t,
      accountCount: tAccs.length,
      fundedAccounts,
      grossFeeUsd: round2(grossFeeUsd),
      discountSubsidyUsd,
      affiliateDragUsd,
      netFeeRevenueUsd,
      disbursedPayoutsUsd,
      pendingPayoutsUsd,
      openBreachCount: openBreachesByTrader.get(t.id) ?? 0,
      clusterHitCount: clusterHitsByTrader.get(t.id) ?? 0,
      netContributionUsd: round2(netFeeRevenueUsd - disbursedPayoutsUsd),
    };

    const pCount = payoutCountByTrader.get(t.id) ?? 0;
    const eCount = excludedByTrader.get(t.id) ?? 0;

    if (!assigned) {
      baselineMembers.push(memberRow);
      baselinePayoutCount += pCount;
      baselineExcludedCount += eCount;
    } else {
      const b = couponBuckets.get(assigned.code.toUpperCase());
      if (b) {
        b.members.push(memberRow);
        b.payoutCount += pCount;
        b.excludedCount += eCount;
      }
    }
  }

  const baselineRow = finalizeCohortRow({
    code: "FULL_PRICE",
    isBaseline: true,
    source: "full-price",
    description: "Organic full-price purchases with no promo code applied",
    active: true,
    discountPct: 0,
    members: baselineMembers,
    payoutCount: baselinePayoutCount,
    excludedPayoutsCount: baselineExcludedCount,
    policy,
    governanceAction: null,
  });

  const couponRows: CouponCohortRow[] = [];
  for (const b of couponBuckets.values()) {
    const codeKey = b.coupon.code.toUpperCase();
    couponRows.push(
      finalizeCohortRow({
        code: b.coupon.code,
        isBaseline: false,
        source: b.coupon.source,
        description: b.coupon.description,
        affiliateCode: b.coupon.affiliateCode,
        active: b.coupon.active,
        discountPct: b.coupon.discountPct,
        members: b.members,
        payoutCount: b.payoutCount,
        excludedPayoutsCount: b.excludedCount,
        policy,
        governanceAction: actionsByCode[codeKey] ?? null,
        baselinePrPct: baselineRow.payoutRatioPct,
      }),
    );
  }

  couponRows.sort((a, b) => {
    if (b.disbursedPayoutsUsd !== a.disbursedPayoutsUsd) {
      return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
    }
    if (b.netFeeRevenueUsd !== a.netFeeRevenueUsd) {
      return b.netFeeRevenueUsd - a.netFeeRevenueUsd;
    }
    return b.orders - a.orders;
  });

  const totalGrossFeeUsd = round2(
    couponRows.reduce((s, r) => s + r.grossFeeUsd, 0),
  );
  const totalDiscountSubsidyUsd = round2(
    couponRows.reduce((s, r) => s + r.discountSubsidyUsd, 0),
  );
  const totalAffiliateDragUsd = round2(
    couponRows.reduce((s, r) => s + r.affiliateDragUsd, 0),
  );
  const totalNetCouponRevenueUsd = round2(
    couponRows.reduce((s, r) => s + r.netFeeRevenueUsd, 0),
  );
  const totalCouponDisbursedPayoutsUsd = round2(
    couponRows.reduce((s, r) => s + r.disbursedPayoutsUsd, 0),
  );
  const totalCouponPendingPayoutsUsd = round2(
    couponRows.reduce((s, r) => s + r.pendingPayoutsUsd, 0),
  );

  const overallCouponPayoutRatioPct =
    totalNetCouponRevenueUsd > 0
      ? round1((totalCouponDisbursedPayoutsUsd / totalNetCouponRevenueUsd) * 100)
      : 0;
  const overallCouponMarginPct =
    totalNetCouponRevenueUsd > 0
      ? round1(
          ((totalNetCouponRevenueUsd - totalCouponDisbursedPayoutsUsd) /
            totalNetCouponRevenueUsd) *
            100,
        )
      : 0;
  const weightedAvgDiscountPct =
    totalGrossFeeUsd > 0
      ? round1((totalDiscountSubsidyUsd / totalGrossFeeUsd) * 100)
      : 0;

  const bleedingRows = couponRows.filter((r) => r.health === "bleeding");
  const worstBleedingCoupon =
    bleedingRows.length > 0
      ? [...bleedingRows].sort(
          (a, b) => a.netContributionUsd - b.netContributionUsd,
        )[0]
      : null;

  return {
    couponRows,
    baselineRow,
    totalCoupons: couponRows.length,
    activeCoupons: couponRows.filter((r) => r.active).length,
    totalCouponOrders: couponRows.reduce((s, r) => s + r.orders, 0),
    totalGrossFeeUsd,
    totalDiscountSubsidyUsd,
    totalAffiliateDragUsd,
    totalNetCouponRevenueUsd,
    totalCouponDisbursedPayoutsUsd,
    totalCouponPendingPayoutsUsd,
    excludedPayoutsCount: totalExcludedCount,
    overallCouponPayoutRatioPct,
    overallCouponMarginPct,
    weightedAvgDiscountPct,
    bleedingCouponsCount: bleedingRows.length,
    watchCouponsCount: couponRows.filter((r) => r.health === "watch").length,
    worstBleedingCoupon,
  };
}

export interface CouponFilterOptions {
  search: string;
  source: string;
  health: "all" | CouponHealth;
  activeFilter: "all" | "active" | "paused";
  sortKey: CouponSortKey;
}

export function filterAndSortCouponRows(
  rows: CouponCohortRow[],
  options: CouponFilterOptions,
): CouponCohortRow[] {
  const q = options.search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (options.source !== "all" && r.source !== options.source) return false;
    if (options.health !== "all" && r.health !== options.health) return false;
    if (options.activeFilter === "active" && !r.active) return false;
    if (options.activeFilter === "paused" && r.active) return false;
    if (q) {
      const hay =
        `${r.code} ${r.description} ${r.affiliateCode ?? ""} ${r.source}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (options.sortKey) {
      case "net_revenue":
        return b.netFeeRevenueUsd - a.netFeeRevenueUsd;
      case "payout_ratio":
        return b.payoutRatioPct - a.payoutRatioPct;
      case "net_loss":
        return a.netContributionUsd - b.netContributionUsd;
      case "discount_subsidy":
        return b.discountSubsidyUsd - a.discountSubsidyUsd;
      case "orders":
        return b.orders - a.orders;
      case "payouts":
      default:
        if (b.disbursedPayoutsUsd !== a.disbursedPayoutsUsd) {
          return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
        }
        return b.netFeeRevenueUsd - a.netFeeRevenueUsd;
    }
  });
  return sorted;
}

export function validateCouponActionRationale(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide a rationale of at least 8 characters for the risk audit log.";
  }
  return null;
}

export function validateCouponPolicy(
  policy: CouponEconomicsPolicy,
): string | null {
  if (
    !Number.isFinite(policy.baseFeeRatePct) ||
    policy.baseFeeRatePct < 0.1 ||
    policy.baseFeeRatePct > 5
  ) {
    return "Base fee rate must be between 0.1% and 5.0%.";
  }
  if (
    !Number.isFinite(policy.affiliateCommissionPct) ||
    policy.affiliateCommissionPct < 0 ||
    policy.affiliateCommissionPct > 60
  ) {
    return "Affiliate commission drag must be between 0% and 60%.";
  }
  if (
    !Number.isFinite(policy.maxPayoutRatioCapPct) ||
    policy.maxPayoutRatioCapPct < 10 ||
    policy.maxPayoutRatioCapPct > 150
  ) {
    return "Max payout ratio cap must be between 10% and 150%.";
  }
  if (
    !Number.isFinite(policy.minMarginFloorPct) ||
    policy.minMarginFloorPct < -50 ||
    policy.minMarginFloorPct > 90
  ) {
    return "Minimum margin floor must be between -50% and 90%.";
  }
  return null;
}

export function buildCouponVsPayoutsCsvRows(
  rows: CouponCohortRow[],
  baselineRow?: CouponCohortRow,
): Record<string, string | number>[] {
  const list = baselineRow ? [baselineRow, ...rows] : rows;
  return list.map((r) => ({
    code: r.code,
    active: r.active ? "yes" : "no",
    source: r.source,
    affiliateCode: r.affiliateCode ?? "",
    discountPct: r.discountPct,
    orders: r.orders,
    traders: r.traderCount,
    fundedAccounts: r.fundedAccounts,
    fundedRatePct: r.fundedRatePct,
    grossFeeUsd: r.grossFeeUsd,
    discountSubsidyUsd: r.discountSubsidyUsd,
    affiliateDragUsd: r.affiliateDragUsd,
    netFeeRevenueUsd: r.netFeeRevenueUsd,
    disbursedPayoutsUsd: r.disbursedPayoutsUsd,
    pendingPayoutsUsd: r.pendingPayoutsUsd,
    payoutCount: r.payoutCount,
    excludedPayoutsCount: r.excludedPayoutsCount,
    netContributionUsd: r.netContributionUsd,
    payoutRatioPct: r.payoutRatioPct,
    vsBaselinePrDeltaPct: r.vsBaselinePrDeltaPct,
    profitMarginPct: r.profitMarginPct,
    openBreachCount: r.openBreachCount,
    clusterHitCount: r.clusterHitCount,
    health: r.health,
    healthNote: r.healthNote,
    governanceAction: r.governanceAction?.tag ?? "",
    governanceReason: r.governanceAction?.reason ?? "",
  }));
}
