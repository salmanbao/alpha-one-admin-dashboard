/**
 * Pure SSR-safe domain logic for Add-on Revenue & Risk (`?view=risk-addon-revenue`).
 *
 * Wired directly to `@/lib/add-on-entitlements-store` (`AddOnProduct` & `AddOnPurchase`).
 * Measures adverse-selection risk cost on rule-relaxing add-ons (`custom-leverage`,
 * `extended-drawdown`, `weekend-trading`) vs pure-service margin (`priority-support`),
 * computes risk-adjusted net margin and break-even suggested pricing, excludes
 * rejected/failed payouts, and supports live governance actions.
 */

import type {
  AddOnProduct,
  AddOnPurchase,
  EntitlementType,
} from "@/lib/add-on-entitlements-store";
import type {
  Breach,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export type AddonDateRange = "all" | "7d" | "30d" | "90d" | "ytd";

export type AddonRiskTier = "service" | "liquidity" | "rule_relaxing";

export type AddonHealth = "accretive" | "watch" | "dilutive";

export type AddonSortKey =
  | "revenue"
  | "net_margin"
  | "attach_rate"
  | "payouts"
  | "breach_rate"
  | "orders";

export type AddonGovernanceTag =
  | "reprice_up"
  | "disable_addon"
  | "restrict_to_a_book"
  | "require_pre_payout_audit"
  | "desk_verified";

export interface AddonRiskPolicy {
  payoutAttributionWeightPct: number;
  refundDragCapPct: number;
  minNetMarginFloorPct: number;
  maxHolderBreachRateWarnPct: number;
}

export const DEFAULT_ADDON_RISK_POLICY: AddonRiskPolicy = {
  payoutAttributionWeightPct: 15,
  refundDragCapPct: 10,
  minNetMarginFloorPct: 35,
  maxHolderBreachRateWarnPct: 45,
};

export interface EntitlementRiskMeta {
  tier: AddonRiskTier;
  riskLabel: string;
  riskMultiplier: number;
  riskSummary: string;
}

export const ENTITLEMENT_RISK_META: Record<
  EntitlementType,
  EntitlementRiskMeta
> = {
  "priority-support": {
    tier: "service",
    riskLabel: "Pure Service",
    riskMultiplier: 0.0,
    riskSummary: "Zero trading-rule relaxation; pure SLA margin uplift.",
  },
  "express-payout": {
    tier: "liquidity",
    riskLabel: "Liquidity / SLA",
    riskMultiplier: 0.35,
    riskSummary: "Compresses payout review window to 24h; modest timing risk.",
  },
  "weekend-trading": {
    tier: "rule_relaxing",
    riskLabel: "Rule-Relaxing",
    riskMultiplier: 0.8,
    riskSummary: "Introduces Sunday-open gap and illiquid weekend execution risk.",
  },
  "custom-leverage": {
    tier: "rule_relaxing",
    riskLabel: "Rule-Relaxing",
    riskMultiplier: 1.15,
    riskSummary: "1:500 leverage elevates tail-loss gamma and fast-pass extraction.",
  },
  "extended-drawdown": {
    tier: "rule_relaxing",
    riskLabel: "Rule-Relaxing",
    riskMultiplier: 1.35,
    riskSummary: "+2pt max drawdown raises funded survival and payout uplift.",
  },
};

export interface AddonGovernanceMeta {
  label: string;
  shortLabel: string;
  tone: "success" | "warning" | "danger" | "info";
  description: string;
}

export const ADDON_GOVERNANCE_ORDER: AddonGovernanceTag[] = [
  "reprice_up",
  "disable_addon",
  "restrict_to_a_book",
  "require_pre_payout_audit",
  "desk_verified",
];

export const ADDON_GOVERNANCE_META: Record<
  AddonGovernanceTag,
  AddonGovernanceMeta
> = {
  reprice_up: {
    label: "Re-Price Add-on Higher",
    shortLabel: "Re-Price",
    tone: "warning",
    description:
      "Raise unit price in the live entitlement catalog to restore risk-adjusted margin.",
  },
  disable_addon: {
    label: "Disable Live Add-on",
    shortLabel: "Disabled",
    tone: "danger",
    description:
      "Immediately remove this add-on from storefront checkout to halt adverse selection.",
  },
  restrict_to_a_book: {
    label: "Restrict to A-Book Only",
    shortLabel: "A-Book Only",
    tone: "info",
    description:
      "Allow purchase only on STP-hedged accounts to offset incremental tail payouts.",
  },
  require_pre_payout_audit: {
    label: "Require Pre-Payout Audit",
    shortLabel: "Force Audit",
    tone: "danger",
    description:
      "Flag payouts on accounts holding this entitlement for manual execution forensics.",
  },
  desk_verified: {
    label: "Desk Verified / Accretive",
    shortLabel: "Verified",
    tone: "success",
    description:
      "Risk-adjusted margin reviewed and confirmed within commercial targets.",
  },
};

export interface AddonGovernanceRecord {
  tag: AddonGovernanceTag;
  reason: string;
  actor: string;
  atIso: string;
}

export interface AddonHolderRow {
  trader: Trader;
  accountId?: string;
  source: "live_purchase" | "historical_cohort";
  units: number;
  grossRevenueUsd: number;
  refundedUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  openBreachCount: number;
  isBreached: boolean;
  isFunded: boolean;
}

export interface AddonEconomicsRow {
  product: AddOnProduct;
  riskTier: AddonRiskTier;
  riskLabel: string;
  riskSummary: string;
  orders: number;
  liveOrders: number;
  unitsSold: number;
  refundedCount: number;
  attachRatePct: number;
  grossRevenueUsd: number;
  refundedRevenueUsd: number;
  netAddonRevenueUsd: number;
  holderFundedCount: number;
  holderBreachRatePct: number;
  holderOpenBreachCount: number;
  holderDisbursedPayoutsUsd: number;
  holderPendingPayoutsUsd: number;
  estimatedRiskCostUsd: number;
  riskAdjustedNetUsd: number;
  riskAdjustedMarginPct: number;
  suggestedMinPriceUsd: number;
  health: AddonHealth;
  healthNote: string;
  governanceAction: AddonGovernanceRecord | null;
  holders: AddonHolderRow[];
}

export interface AddonRevenueReport {
  rows: AddonEconomicsRow[];
  totalProducts: number;
  enabledProducts: number;
  totalOrders: number;
  totalUnits: number;
  blendedAttachRatePct: number;
  totalGrossRevenueUsd: number;
  totalNetAddonRevenueUsd: number;
  totalEstimatedRiskCostUsd: number;
  totalRiskAdjustedNetUsd: number;
  overallRiskAdjustedMarginPct: number;
  excludedPayoutsCount: number;
  accretiveCount: number;
  watchCount: number;
  dilutiveCount: number;
  topRevenueAddon: AddonEconomicsRow | null;
  mostDilutiveAddon: AddonEconomicsRow | null;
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

export function isWithinAddonDateRange(
  isoDate: string,
  range: AddonDateRange,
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

export function computeAddonRevenueReport(input: {
  products: AddOnProduct[];
  purchases: AddOnPurchase[];
  traders: Trader[];
  accounts: TradingAccount[];
  payouts: Payout[];
  breaches: Breach[];
  range: AddonDateRange;
  policy: AddonRiskPolicy;
  actionsByAddonId?: Record<string, AddonGovernanceRecord>;
  referenceNowMs?: number;
}): AddonRevenueReport {
  const {
    products,
    purchases,
    traders,
    accounts,
    payouts,
    breaches,
    range,
    policy,
    actionsByAddonId = {},
    referenceNowMs = Date.now(),
  } = input;

  const traderById = new Map<string, Trader>();
  for (const t of traders) traderById.set(t.id, t);

  const accountsByTrader = new Map<string, TradingAccount[]>();
  for (const a of accounts) {
    const list = accountsByTrader.get(a.traderId);
    if (list) list.push(a);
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

  const disbursedByTrader = new Map<string, number>();
  const pendingByTrader = new Map<string, number>();
  let excludedPayoutsCount = 0;

  for (const p of payouts) {
    const stamp = p.processedAt ?? p.createdAt;
    if (!isWithinAddonDateRange(stamp, range, referenceNowMs)) continue;
    if (EXCLUDED_STATUSES.has(p.status)) {
      excludedPayoutsCount += 1;
      continue;
    }
    if (DISBURSED_STATUSES.has(p.status)) {
      disbursedByTrader.set(
        p.traderId,
        (disbursedByTrader.get(p.traderId) ?? 0) + p.amount,
      );
    } else if (p.status === "pending") {
      pendingByTrader.set(
        p.traderId,
        (pendingByTrader.get(p.traderId) ?? 0) + p.amount,
      );
    }
  }

  // Group live purchases in range by (addOnId, traderId).
  const liveByAddonAndTrader = new Map<string, AddOnPurchase[]>();
  const seenPairs = new Set<string>();
  const uniqueBuyers = new Set<string>();

  for (const pur of purchases) {
    if (!isWithinAddonDateRange(pur.purchasedAt, range, referenceNowMs)) {
      continue;
    }
    const key = `${pur.addOnId}::${pur.traderId}`;
    seenPairs.add(key);
    const list = liveByAddonAndTrader.get(key);
    if (list) list.push(pur);
    else liveByAddonAndTrader.set(key, [pur]);
  }

  const sortedProducts = [...products].sort((a, b) => a.order - b.order);
  const rows: AddonEconomicsRow[] = [];

  for (const product of sortedProducts) {
    const riskMeta = ENTITLEMENT_RISK_META[product.entitlementType];
    const holders: AddonHolderRow[] = [];
    let liveOrders = 0;
    let refundedCount = 0;

    // 1. Live purchases for this product.
    for (const [key, list] of liveByAddonAndTrader) {
      if (!key.startsWith(`${product.id}::`)) continue;
      const traderId = key.slice(product.id.length + 2);
      const trader = traderById.get(traderId);
      if (!trader) continue;

      const tAccs = accountsByTrader.get(trader.id) ?? [];
      const isFunded =
        tAccs.some((a) => a.phase === "funded") ||
        trader.challengePhase === "funded";
      const isBreached =
        tAccs.some((a) => a.status === "breached") ||
        trader.status === "breached";
      const gross = list.reduce((s, x) => s + x.price, 0);
      const refunded = list
        .filter((x) => x.status === "refunded")
        .reduce((s, x) => s + x.price, 0);
      const refCount = list.filter((x) => x.status === "refunded").length;

      liveOrders += list.length;
      refundedCount += refCount;
      uniqueBuyers.add(trader.id);

      holders.push({
        trader,
        accountId: list[0]?.accountId,
        source: "live_purchase",
        units: list.length,
        grossRevenueUsd: round2(gross),
        refundedUsd: round2(refunded),
        disbursedPayoutsUsd: round2(disbursedByTrader.get(trader.id) ?? 0),
        pendingPayoutsUsd: round2(pendingByTrader.get(trader.id) ?? 0),
        openBreachCount: openBreachesByTrader.get(trader.id) ?? 0,
        isBreached,
        isFunded,
      });
    }

    // 2. Deterministic historical cohort (only for traders without a live purchase
    //    record for this product, so live and historical never duplicate).
    if (sortedProducts.length > 0) {
      for (const trader of traders) {
        const pairKey = `${product.id}::${trader.id}`;
        if (seenPairs.has(pairKey)) continue;
        // Skip non-buyers (~35% buy nothing).
        const h = stableHash(`${trader.id}:addon`);
        if (h % 20 < 7) continue;

        const pick1 = h % sortedProducts.length;
        const pick2 = ((h >>> 5) + 1) % sortedProducts.length;
        const matchesThis =
          sortedProducts[pick1]?.id === product.id ||
          (h % 3 === 0 && sortedProducts[pick2]?.id === product.id);
        if (!matchesThis) continue;

        const tAccs = accountsByTrader.get(trader.id) ?? [];
        const isFunded =
          tAccs.some((a) => a.phase === "funded") ||
          trader.challengePhase === "funded";
        const isBreached =
          tAccs.some((a) => a.status === "breached") ||
          trader.status === "breached";
        const units = 1 + ((h >>> 9) % 2);
        const gross = units * product.price;
        uniqueBuyers.add(trader.id);

        holders.push({
          trader,
          source: "historical_cohort",
          units,
          grossRevenueUsd: round2(gross),
          refundedUsd: 0,
          disbursedPayoutsUsd: round2(disbursedByTrader.get(trader.id) ?? 0),
          pendingPayoutsUsd: round2(pendingByTrader.get(trader.id) ?? 0),
          openBreachCount: openBreachesByTrader.get(trader.id) ?? 0,
          isBreached,
          isFunded,
        });
      }
    }

    const orders = holders.length;
    const unitsSold = holders.reduce((s, x) => s + x.units, 0);
    const attachRatePct =
      traders.length > 0 ? round1((orders / traders.length) * 100) : 0;
    const grossRevenueUsd = round2(
      holders.reduce((s, x) => s + x.grossRevenueUsd, 0),
    );
    const refundedRevenueUsd = round2(
      holders.reduce((s, x) => s + x.refundedUsd, 0),
    );
    const netAddonRevenueUsd = round2(
      Math.max(0, grossRevenueUsd - refundedRevenueUsd),
    );

    const holderFundedCount = holders.filter((x) => x.isFunded).length;
    const holderBreachedCount = holders.filter((x) => x.isBreached).length;
    const holderBreachRatePct =
      orders > 0 ? round1((holderBreachedCount / orders) * 100) : 0;
    const holderOpenBreachCount = holders.reduce(
      (s, x) => s + x.openBreachCount,
      0,
    );
    const holderDisbursedPayoutsUsd = round2(
      holders.reduce((s, x) => s + x.disbursedPayoutsUsd, 0),
    );
    const holderPendingPayoutsUsd = round2(
      holders.reduce((s, x) => s + x.pendingPayoutsUsd, 0),
    );

    const attrWeight = Math.max(0, policy.payoutAttributionWeightPct) / 100;
    const estimatedRiskCostUsd = round2(
      holderDisbursedPayoutsUsd * attrWeight * riskMeta.riskMultiplier,
    );
    const riskAdjustedNetUsd = round2(
      netAddonRevenueUsd - estimatedRiskCostUsd,
    );
    const riskAdjustedMarginPct =
      netAddonRevenueUsd > 0
        ? round1((riskAdjustedNetUsd / netAddonRevenueUsd) * 100)
        : estimatedRiskCostUsd > 0
          ? -100
          : 0;

    // Suggested minimum price to clear minNetMarginFloorPct after risk cost.
    const marginDivisor = Math.max(
      0.1,
      1 - Math.max(0, Math.min(85, policy.minNetMarginFloorPct)) / 100,
    );
    const suggestedMinPriceUsd =
      unitsSold > 0 && estimatedRiskCostUsd > 0
        ? Math.max(
            product.price,
            Math.ceil(estimatedRiskCostUsd / unitsSold / marginDivisor),
          )
        : product.price;

    const refundRatePct = orders > 0 ? (refundedCount / orders) * 100 : 0;

    let health: AddonHealth = "accretive";
    let healthNote = "Risk-adjusted margin above floor";
    if (riskAdjustedNetUsd < 0) {
      health = "dilutive";
      healthNote = "Negative risk-adjusted net (re-price or restrict)";
    } else if (
      netAddonRevenueUsd > 0 &&
      riskAdjustedMarginPct < policy.minNetMarginFloorPct
    ) {
      health = "dilutive";
      healthNote = `Margin ${riskAdjustedMarginPct}% below ${policy.minNetMarginFloorPct}% floor`;
    } else if (refundRatePct >= policy.refundDragCapPct && orders > 0) {
      health = "watch";
      healthNote = `Elevated refund rate (${round1(refundRatePct)}%)`;
    } else if (holderBreachRatePct >= policy.maxHolderBreachRateWarnPct) {
      health = "watch";
      healthNote = `High holder breach rate (${holderBreachRatePct}%)`;
    } else if (
      riskMeta.tier === "rule_relaxing" &&
      riskAdjustedMarginPct < policy.minNetMarginFloorPct + 15
    ) {
      health = "watch";
      healthNote = "Rule-relaxing margin nearing floor";
    }

    holders.sort((a, b) => {
      if (b.disbursedPayoutsUsd !== a.disbursedPayoutsUsd) {
        return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
      }
      return b.grossRevenueUsd - a.grossRevenueUsd;
    });

    rows.push({
      product,
      riskTier: riskMeta.tier,
      riskLabel: riskMeta.riskLabel,
      riskSummary: riskMeta.riskSummary,
      orders,
      liveOrders,
      unitsSold,
      refundedCount,
      attachRatePct,
      grossRevenueUsd,
      refundedRevenueUsd,
      netAddonRevenueUsd,
      holderFundedCount,
      holderBreachRatePct,
      holderOpenBreachCount,
      holderDisbursedPayoutsUsd,
      holderPendingPayoutsUsd,
      estimatedRiskCostUsd,
      riskAdjustedNetUsd,
      riskAdjustedMarginPct,
      suggestedMinPriceUsd,
      health,
      healthNote,
      governanceAction: actionsByAddonId[product.id] ?? null,
      holders,
    });
  }

  rows.sort((a, b) => b.netAddonRevenueUsd - a.netAddonRevenueUsd);

  const totalGrossRevenueUsd = round2(
    rows.reduce((s, r) => s + r.grossRevenueUsd, 0),
  );
  const totalNetAddonRevenueUsd = round2(
    rows.reduce((s, r) => s + r.netAddonRevenueUsd, 0),
  );
  const totalEstimatedRiskCostUsd = round2(
    rows.reduce((s, r) => s + r.estimatedRiskCostUsd, 0),
  );
  const totalRiskAdjustedNetUsd = round2(
    totalNetAddonRevenueUsd - totalEstimatedRiskCostUsd,
  );
  const overallRiskAdjustedMarginPct =
    totalNetAddonRevenueUsd > 0
      ? round1((totalRiskAdjustedNetUsd / totalNetAddonRevenueUsd) * 100)
      : 0;

  const dilutiveRows = rows.filter((r) => r.health === "dilutive");
  const mostDilutiveAddon =
    dilutiveRows.length > 0
      ? [...dilutiveRows].sort(
          (a, b) => a.riskAdjustedNetUsd - b.riskAdjustedNetUsd,
        )[0]
      : null;

  return {
    rows,
    totalProducts: rows.length,
    enabledProducts: rows.filter((r) => r.product.enabled).length,
    totalOrders: rows.reduce((s, r) => s + r.orders, 0),
    totalUnits: rows.reduce((s, r) => s + r.unitsSold, 0),
    blendedAttachRatePct:
      traders.length > 0
        ? round1((uniqueBuyers.size / traders.length) * 100)
        : 0,
    totalGrossRevenueUsd,
    totalNetAddonRevenueUsd,
    totalEstimatedRiskCostUsd,
    totalRiskAdjustedNetUsd,
    overallRiskAdjustedMarginPct,
    excludedPayoutsCount,
    accretiveCount: rows.filter((r) => r.health === "accretive").length,
    watchCount: rows.filter((r) => r.health === "watch").length,
    dilutiveCount: dilutiveRows.length,
    topRevenueAddon: rows[0] ?? null,
    mostDilutiveAddon,
  };
}

export interface AddonFilterOptions {
  search: string;
  riskTier: "all" | AddonRiskTier;
  health: "all" | AddonHealth;
  enabledFilter: "all" | "enabled" | "disabled";
  sortKey: AddonSortKey;
}

export function filterAndSortAddonRows(
  rows: AddonEconomicsRow[],
  options: AddonFilterOptions,
): AddonEconomicsRow[] {
  const q = options.search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (options.riskTier !== "all" && r.riskTier !== options.riskTier) {
      return false;
    }
    if (options.health !== "all" && r.health !== options.health) {
      return false;
    }
    if (options.enabledFilter === "enabled" && !r.product.enabled) {
      return false;
    }
    if (options.enabledFilter === "disabled" && r.product.enabled) {
      return false;
    }
    if (q) {
      const hay =
        `${r.product.name} ${r.product.entitlementType} ${r.product.description} ${r.riskLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (options.sortKey) {
      case "net_margin":
        return a.riskAdjustedMarginPct - b.riskAdjustedMarginPct;
      case "attach_rate":
        return b.attachRatePct - a.attachRatePct;
      case "payouts":
        return b.holderDisbursedPayoutsUsd - a.holderDisbursedPayoutsUsd;
      case "breach_rate":
        return b.holderBreachRatePct - a.holderBreachRatePct;
      case "orders":
        return b.orders - a.orders;
      case "revenue":
      default:
        return b.netAddonRevenueUsd - a.netAddonRevenueUsd;
    }
  });
  return sorted;
}

export function validateAddonActionRationale(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide a rationale of at least 8 characters for the risk audit log.";
  }
  return null;
}

export function validateAddonRiskPolicy(policy: AddonRiskPolicy): string | null {
  if (
    !Number.isFinite(policy.payoutAttributionWeightPct) ||
    policy.payoutAttributionWeightPct < 0 ||
    policy.payoutAttributionWeightPct > 60
  ) {
    return "Payout attribution weight must be between 0% and 60%.";
  }
  if (
    !Number.isFinite(policy.refundDragCapPct) ||
    policy.refundDragCapPct < 1 ||
    policy.refundDragCapPct > 50
  ) {
    return "Refund drag cap must be between 1% and 50%.";
  }
  if (
    !Number.isFinite(policy.minNetMarginFloorPct) ||
    policy.minNetMarginFloorPct < -20 ||
    policy.minNetMarginFloorPct > 85
  ) {
    return "Minimum net margin floor must be between -20% and 85%.";
  }
  if (
    !Number.isFinite(policy.maxHolderBreachRateWarnPct) ||
    policy.maxHolderBreachRateWarnPct < 10 ||
    policy.maxHolderBreachRateWarnPct > 95
  ) {
    return "Holder breach rate warning must be between 10% and 95%.";
  }
  return null;
}

export function buildAddonRevenueCsvRows(
  rows: AddonEconomicsRow[],
): Record<string, string | number>[] {
  return rows.map((r) => ({
    id: r.product.id,
    name: r.product.name,
    entitlementType: r.product.entitlementType,
    enabled: r.product.enabled ? "yes" : "no",
    riskTier: r.riskTier,
    unitPriceUsd: r.product.price,
    suggestedMinPriceUsd: r.suggestedMinPriceUsd,
    orders: r.orders,
    liveOrders: r.liveOrders,
    unitsSold: r.unitsSold,
    refundedCount: r.refundedCount,
    attachRatePct: r.attachRatePct,
    grossRevenueUsd: r.grossRevenueUsd,
    refundedRevenueUsd: r.refundedRevenueUsd,
    netAddonRevenueUsd: r.netAddonRevenueUsd,
    holderDisbursedPayoutsUsd: r.holderDisbursedPayoutsUsd,
    holderPendingPayoutsUsd: r.holderPendingPayoutsUsd,
    holderBreachRatePct: r.holderBreachRatePct,
    estimatedRiskCostUsd: r.estimatedRiskCostUsd,
    riskAdjustedNetUsd: r.riskAdjustedNetUsd,
    riskAdjustedMarginPct: r.riskAdjustedMarginPct,
    health: r.health,
    healthNote: r.healthNote,
    governanceAction: r.governanceAction?.tag ?? "",
    governanceReason: r.governanceAction?.reason ?? "",
  }));
}
