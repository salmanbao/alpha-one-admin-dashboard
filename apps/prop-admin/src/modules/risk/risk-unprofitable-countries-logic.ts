/**
 * Pure SSR-safe domain logic for the Unprofitable Countries desk
 * (`?view=risk-unprofitable-countries`).
 *
 * Replaces hardcoded flat revenue-per-trader approximations with tiered
 * challenge/account-size fee estimates aligned to the selected date range,
 * separates realized payouts vs. pending liability vs. rejected payouts,
 * detects single-trader whale skew and abuse hotspots vs. sharp cohorts, and
 * merges live KYC restricted-jurisdiction blocks with persisted guardrails.
 */

import type {
  Breach,
  Challenge,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export type CountryGuardrailAction =
  | "normal"
  | "enhanced_kyc"
  | "payout_cap_abook"
  | "geo_blocked";

export type CountryRiskClassification =
  | "abuse_hotspot"
  | "whale_skewed"
  | "sharp_cohort"
  | "margin_watch"
  | "healthy"
  | "low_sample";

export type CountryViewScope =
  | "unprofitable"
  | "watchlist_and_unprofitable"
  | "all";

export type CountryDateRange = "all" | "30d" | "90d" | "1y";

export type CountrySortKey =
  | "net_pnl_asc"
  | "payout_ratio_desc"
  | "total_payouts_desc"
  | "whale_pct_desc"
  | "traders_desc";

export interface CountryThresholdPolicy {
  minTradersForAction: number;
  watchlistRatioPct: number;
  criticalRatioPct: number;
  whaleConcentrationThresholdPct: number;
  includePendingLiability: boolean;
}

export const DEFAULT_COUNTRY_THRESHOLD_POLICY: CountryThresholdPolicy = {
  minTradersForAction: 2,
  watchlistRatioPct: 70,
  criticalRatioPct: 100,
  whaleConcentrationThresholdPct: 60,
  includePendingLiability: true,
};

export interface CountryGuardrailOverride {
  action: CountryGuardrailAction;
  maxAllocationUsd?: number;
  note: string;
  actor: string;
  updatedAt: string;
}

export interface CountryTopEarner {
  traderId: string;
  traderName: string;
  email: string;
  paidOutUsd: number;
  pendingUsd: number;
  totalExposureUsd: number;
  shareOfCountryPayoutsPct: number;
  breachesCount: number;
  accountPhase: string;
}

export interface CountryProfitabilityRecord {
  countryCode: string;
  countryName: string;
  region: string;
  tradersCount: number;
  accountsCount: number;
  fundedTradersCount: number;
  fundedConversionPct: number;
  estimatedRevenueUsd: number;
  realizedPayoutsUsd: number;
  pendingLiabilityUsd: number;
  effectivePayoutsUsd: number;
  rejectedPayoutsUsd: number;
  rejectedPayoutsCount: number;
  netPnlUsd: number;
  payoutToRevenueRatioPct: number;
  breachesCount: number;
  breachRatePct: number;
  topEarnerSharePct: number;
  isWhaleSkewed: boolean;
  classification: CountryRiskClassification;
  recommendedAction: CountryGuardrailAction;
  activeGuardrail: CountryGuardrailAction;
  isBlockedInKycBlacklist: boolean;
  guardrailNote: string | null;
  guardrailActor: string | null;
  guardrailUpdatedAt: string | null;
  maxAllocationUsd: number | null;
  topEarners: CountryTopEarner[];
}

export interface UnprofitableCountriesReport {
  allCountries: CountryProfitabilityRecord[];
  unprofitableCountriesCount: number;
  watchlistCountriesCount: number;
  totalNetLossUsd: number;
  totalRealizedPayoutsUsd: number;
  totalPendingLiabilityUsd: number;
  totalEstimatedRevenueUsd: number;
  avgUnprofitableRatioPct: number;
  whaleSkewedCountriesCount: number;
  guardedCountriesCount: number;
  worstCountry: CountryProfitabilityRecord | null;
}

export interface BuildUnprofitableCountriesInput {
  traders: Trader[];
  accounts: TradingAccount[];
  challenges: Challenge[];
  payouts: Payout[];
  breaches: Breach[];
  blockedCountries: string[];
  overridesByCountry: Record<string, CountryGuardrailOverride>;
  policy: CountryThresholdPolicy;
  dateRange: CountryDateRange;
  referenceNowMs?: number;
}

export interface CountryFilterInput {
  scope: CountryViewScope;
  search: string;
  region: string;
  classification: "all" | CountryRiskClassification;
  guardrail: "all" | CountryGuardrailAction;
  sortKey: CountrySortKey;
  policy: CountryThresholdPolicy;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RANGE_MS: Record<Exclude<CountryDateRange, "all">, number> = {
  "30d": 30 * DAY_MS,
  "90d": 90 * DAY_MS,
  "1y": 365 * DAY_MS,
};

const COUNTRY_META: Record<string, { name: string; region: string }> = {
  US: { name: "United States", region: "North America" },
  CA: { name: "Canada", region: "North America" },
  MX: { name: "Mexico", region: "LATAM" },
  BR: { name: "Brazil", region: "LATAM" },
  AR: { name: "Argentina", region: "LATAM" },
  CO: { name: "Colombia", region: "LATAM" },
  CL: { name: "Chile", region: "LATAM" },
  GB: { name: "United Kingdom", region: "Europe" },
  UK: { name: "United Kingdom", region: "Europe" },
  DE: { name: "Germany", region: "Europe" },
  FR: { name: "France", region: "Europe" },
  ES: { name: "Spain", region: "Europe" },
  IT: { name: "Italy", region: "Europe" },
  NL: { name: "Netherlands", region: "Europe" },
  PL: { name: "Poland", region: "Europe" },
  SE: { name: "Sweden", region: "Europe" },
  CH: { name: "Switzerland", region: "Europe" },
  RO: { name: "Romania", region: "Europe" },
  CZ: { name: "Czechia", region: "Europe" },
  PT: { name: "Portugal", region: "Europe" },
  IE: { name: "Ireland", region: "Europe" },
  AT: { name: "Austria", region: "Europe" },
  BE: { name: "Belgium", region: "Europe" },
  DK: { name: "Denmark", region: "Europe" },
  NO: { name: "Norway", region: "Europe" },
  FI: { name: "Finland", region: "Europe" },
  GR: { name: "Greece", region: "Europe" },
  UA: { name: "Ukraine", region: "Europe" },
  TR: { name: "Turkey", region: "MENA" },
  AE: { name: "United Arab Emirates", region: "MENA" },
  SA: { name: "Saudi Arabia", region: "MENA" },
  IL: { name: "Israel", region: "MENA" },
  EG: { name: "Egypt", region: "MENA" },
  ZA: { name: "South Africa", region: "Africa" },
  NG: { name: "Nigeria", region: "Africa" },
  KE: { name: "Kenya", region: "Africa" },
  AU: { name: "Australia", region: "APAC" },
  NZ: { name: "New Zealand", region: "APAC" },
  JP: { name: "Japan", region: "APAC" },
  SG: { name: "Singapore", region: "APAC" },
  HK: { name: "Hong Kong", region: "APAC" },
  KR: { name: "South Korea", region: "APAC" },
  TW: { name: "Taiwan", region: "APAC" },
  IN: { name: "India", region: "South Asia" },
  PK: { name: "Pakistan", region: "South Asia" },
  BD: { name: "Bangladesh", region: "South Asia" },
  VN: { name: "Vietnam", region: "APAC" },
  ID: { name: "Indonesia", region: "APAC" },
  PH: { name: "Philippines", region: "APAC" },
  TH: { name: "Thailand", region: "APAC" },
  MY: { name: "Malaysia", region: "APAC" },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function getCountryMeta(code: string): { name: string; region: string } {
  const clean = code.trim().toUpperCase();
  if (!clean) return { name: "Unknown", region: "Other" };
  return COUNTRY_META[clean] ?? { name: clean, region: "Other" };
}

/**
 * Tiered prop-firm challenge entry-fee estimate derived from account size.
 */
export function estimateAccountFeeUsd(accountSize: number): number {
  const size = Math.max(0, accountSize);
  if (size <= 10_000) return 99;
  if (size <= 25_000) return 229;
  if (size <= 50_000) return 349;
  if (size <= 100_000) return 549;
  if (size <= 200_000) return 1099;
  return 1999;
}

export function classificationLabel(c: CountryRiskClassification): string {
  switch (c) {
    case "abuse_hotspot":
      return "Abuse Hotspot";
    case "whale_skewed":
      return "Whale-Skewed";
    case "sharp_cohort":
      return "Sharp Cohort";
    case "margin_watch":
      return "Margin Watch";
    case "low_sample":
      return "Low Sample";
    case "healthy":
    default:
      return "Healthy";
  }
}

export function guardrailLabel(g: CountryGuardrailAction): string {
  switch (g) {
    case "geo_blocked":
      return "Geo-Blocked";
    case "payout_cap_abook":
      return "Cap / A-Book";
    case "enhanced_kyc":
      return "Enhanced KYC";
    case "normal":
    default:
      return "Normal";
  }
}

function isInDateRange(
  iso: string | undefined,
  cutoffMs: number | null,
): boolean {
  if (cutoffMs === null) return true;
  if (!iso) return true;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return true;
  return ts >= cutoffMs;
}

function normalizeCountryBlocked(
  code: string,
  name: string,
  blockedCountries: string[],
): boolean {
  const cLower = code.trim().toLowerCase();
  const nLower = name.trim().toLowerCase();
  return blockedCountries.some((entry) => {
    const e = entry.trim().toLowerCase();
    return e === cLower || e === nLower;
  });
}

function getAccountNominalSize(account: TradingAccount): number {
  const bal = Math.max(account.balance, 0);
  if (bal >= 180_000) return 200_000;
  if (bal >= 85_000) return 100_000;
  if (bal >= 40_000) return 50_000;
  if (bal >= 20_000) return 25_000;
  if (bal >= 5_000) return 10_000;
  return 10_000;
}

export function buildUnprofitableCountriesReport(
  input: BuildUnprofitableCountriesInput,
): UnprofitableCountriesReport {
  const {
    traders,
    accounts,
    challenges,
    payouts,
    breaches,
    blockedCountries,
    overridesByCountry,
    policy,
    dateRange,
    referenceNowMs = Date.now(),
  } = input;

  const cutoffMs =
    dateRange === "all" ? null : referenceNowMs - DATE_RANGE_MS[dateRange];

  const traderById = new Map<string, Trader>(traders.map((t) => [t.id, t]));

  interface CountryAccum {
    countryCode: string;
    traderIds: Set<string>;
    fundedTraderIds: Set<string>;
    accountsCount: number;
    estimatedRevenueUsd: number;
    tradersWithFeeSignal: Set<string>;
    realizedPayoutsUsd: number;
    pendingLiabilityUsd: number;
    rejectedPayoutsUsd: number;
    rejectedPayoutsCount: number;
    breachesCount: number;
    earners: Map<
      string,
      {
        traderId: string;
        traderName: string;
        email: string;
        paidOutUsd: number;
        pendingUsd: number;
        breachesCount: number;
        accountPhase: string;
      }
    >;
  }

  const accums = new Map<string, CountryAccum>();

  const ensureCountry = (rawCode: string): CountryAccum => {
    const code = (rawCode || "??").trim().toUpperCase();
    let a = accums.get(code);
    if (!a) {
      a = {
        countryCode: code,
        traderIds: new Set(),
        fundedTraderIds: new Set(),
        accountsCount: 0,
        estimatedRevenueUsd: 0,
        tradersWithFeeSignal: new Set(),
        realizedPayoutsUsd: 0,
        pendingLiabilityUsd: 0,
        rejectedPayoutsUsd: 0,
        rejectedPayoutsCount: 0,
        breachesCount: 0,
        earners: new Map(),
      };
      accums.set(code, a);
    }
    return a;
  };

  const ensureEarner = (a: CountryAccum, traderId: string, fallbackName: string) => {
    let e = a.earners.get(traderId);
    if (!e) {
      const tr = traderById.get(traderId);
      e = {
        traderId,
        traderName: tr?.name ?? fallbackName ?? traderId,
        email: tr?.email ?? "",
        paidOutUsd: 0,
        pendingUsd: 0,
        breachesCount: 0,
        accountPhase: tr?.challengePhase ?? "none",
      };
      a.earners.set(traderId, e);
    }
    return e;
  };

  // Seed countries with traders joined (or active via challenges/accounts/payouts).
  for (const t of traders) {
    const a = ensureCountry(t.country);
    if (isInDateRange(t.joinedAt, cutoffMs)) {
      a.traderIds.add(t.id);
      if (t.challengePhase === "funded") {
        a.fundedTraderIds.add(t.id);
      }
    }
  }

  // Revenue from actual challenges (preferred size signal).
  for (const ch of challenges) {
    const tr = traderById.get(ch.traderId);
    const a = ensureCountry(tr?.country ?? "??");
    if (!isInDateRange(ch.createdAt, cutoffMs)) continue;
    a.traderIds.add(ch.traderId);
    a.tradersWithFeeSignal.add(ch.traderId);
    if (ch.phase === "funded") a.fundedTraderIds.add(ch.traderId);
    a.estimatedRevenueUsd += estimateAccountFeeUsd(ch.accountSize);
  }

  // Accounts add count, funded conversion, and fee signal when trader has no challenge rows.
  const tradersWithChallengeRows = new Set(challenges.map((c) => c.traderId));
  for (const acc of accounts) {
    const tr = traderById.get(acc.traderId);
    const a = ensureCountry(tr?.country ?? "??");
    if (!isInDateRange(acc.createdAt, cutoffMs)) continue;
    a.traderIds.add(acc.traderId);
    a.accountsCount += 1;
    if (acc.phase === "funded" || acc.type === "funded") {
      a.fundedTraderIds.add(acc.traderId);
    }
    if (!tradersWithChallengeRows.has(acc.traderId) && acc.type !== "demo") {
      a.tradersWithFeeSignal.add(acc.traderId);
      a.estimatedRevenueUsd += estimateAccountFeeUsd(getAccountNominalSize(acc));
    }
  }

  // Fallback baseline fee ($229) strictly for in-range traders with zero challenge/account rows.
  for (const a of accums.values()) {
    for (const traderId of a.traderIds) {
      if (!a.tradersWithFeeSignal.has(traderId)) {
        a.estimatedRevenueUsd += 229;
      }
    }
  }

  // Payouts separated cleanly into realized (`paid`), pending liability, and rejected/failed.
  for (const p of payouts) {
    if (!isInDateRange(p.createdAt, cutoffMs)) continue;
    const tr = traderById.get(p.traderId);
    const a = ensureCountry(tr?.country ?? "??");
    a.traderIds.add(p.traderId);
    const earner = ensureEarner(a, p.traderId, p.traderName);

    if (p.status === "paid") {
      a.realizedPayoutsUsd += p.amount;
      earner.paidOutUsd += p.amount;
    } else if (
      p.status === "pending" ||
      p.status === "approved" ||
      p.status === "processing"
    ) {
      a.pendingLiabilityUsd += p.amount;
      earner.pendingUsd += p.amount;
    } else {
      // rejected or failed rail outcome — excluded from cash loss, tracked as risk signal
      a.rejectedPayoutsUsd += p.amount;
      a.rejectedPayoutsCount += 1;
    }
  }

  // Breaches per country and earner.
  for (const b of breaches) {
    if (!isInDateRange(b.triggeredAt, cutoffMs)) continue;
    const tr = traderById.get(b.traderId);
    const a = ensureCountry(tr?.country ?? "??");
    a.breachesCount += 1;
    const earner = a.earners.get(b.traderId);
    if (earner) earner.breachesCount += 1;
  }

  const allCountries: CountryProfitabilityRecord[] = [];
  for (const a of accums.values()) {
    if (a.traderIds.size === 0 && a.realizedPayoutsUsd === 0 && a.pendingLiabilityUsd === 0) {
      continue;
    }
    const meta = getCountryMeta(a.countryCode);
    const tradersCount = a.traderIds.size;
    const effectivePayoutsUsd =
      a.realizedPayoutsUsd +
      (policy.includePendingLiability ? a.pendingLiabilityUsd : 0);
    const netPnlUsd = a.estimatedRevenueUsd - effectivePayoutsUsd;
    const payoutToRevenueRatioPct =
      a.estimatedRevenueUsd > 0
        ? round1((effectivePayoutsUsd / a.estimatedRevenueUsd) * 100)
        : effectivePayoutsUsd > 0
          ? 999
          : 0;
    const fundedConversionPct =
      tradersCount > 0 ? round1((a.fundedTraderIds.size / tradersCount) * 100) : 0;
    const breachDenominator = Math.max(1, Math.max(a.accountsCount, tradersCount));
    const breachRatePct = round1((a.breachesCount / breachDenominator) * 100);

    const earnerList: CountryTopEarner[] = Array.from(a.earners.values())
      .map((e) => {
        const totalExposureUsd =
          e.paidOutUsd + (policy.includePendingLiability ? e.pendingUsd : 0);
        return {
          traderId: e.traderId,
          traderName: e.traderName,
          email: e.email,
          paidOutUsd: round2(e.paidOutUsd),
          pendingUsd: round2(e.pendingUsd),
          totalExposureUsd: round2(totalExposureUsd),
          shareOfCountryPayoutsPct:
            effectivePayoutsUsd > 0
              ? round1((totalExposureUsd / effectivePayoutsUsd) * 100)
              : 0,
          breachesCount: e.breachesCount,
          accountPhase: e.accountPhase,
        };
      })
      .filter((e) => e.paidOutUsd > 0 || e.pendingUsd > 0)
      .sort((x, y) => y.totalExposureUsd - x.totalExposureUsd);

    const topEarnerSharePct = earnerList[0]?.shareOfCountryPayoutsPct ?? 0;
    const isWhaleSkewed =
      effectivePayoutsUsd > 0 &&
      topEarnerSharePct >= policy.whaleConcentrationThresholdPct;

    let classification: CountryRiskClassification;
    if (tradersCount < policy.minTradersForAction) {
      classification = "low_sample";
    } else if (payoutToRevenueRatioPct >= policy.criticalRatioPct && isWhaleSkewed) {
      classification = "whale_skewed";
    } else if (
      payoutToRevenueRatioPct >= policy.criticalRatioPct &&
      (a.rejectedPayoutsCount > 0 || breachRatePct >= 45)
    ) {
      classification = "abuse_hotspot";
    } else if (payoutToRevenueRatioPct >= policy.criticalRatioPct) {
      classification = "sharp_cohort";
    } else if (payoutToRevenueRatioPct >= policy.watchlistRatioPct) {
      classification = "margin_watch";
    } else {
      classification = "healthy";
    }

    let recommendedAction: CountryGuardrailAction = "normal";
    if (classification === "abuse_hotspot") {
      recommendedAction = "geo_blocked";
    } else if (
      classification === "whale_skewed" ||
      classification === "sharp_cohort"
    ) {
      recommendedAction = "payout_cap_abook";
    } else if (classification === "margin_watch") {
      recommendedAction = "enhanced_kyc";
    }

    const isBlockedInKycBlacklist = normalizeCountryBlocked(
      a.countryCode,
      meta.name,
      blockedCountries,
    );
    const override = overridesByCountry[a.countryCode];
    const activeGuardrail: CountryGuardrailAction = isBlockedInKycBlacklist
      ? "geo_blocked"
      : override?.action ?? "normal";

    allCountries.push({
      countryCode: a.countryCode,
      countryName: meta.name,
      region: meta.region,
      tradersCount,
      accountsCount: a.accountsCount,
      fundedTradersCount: a.fundedTraderIds.size,
      fundedConversionPct,
      estimatedRevenueUsd: round2(a.estimatedRevenueUsd),
      realizedPayoutsUsd: round2(a.realizedPayoutsUsd),
      pendingLiabilityUsd: round2(a.pendingLiabilityUsd),
      effectivePayoutsUsd: round2(effectivePayoutsUsd),
      rejectedPayoutsUsd: round2(a.rejectedPayoutsUsd),
      rejectedPayoutsCount: a.rejectedPayoutsCount,
      netPnlUsd: round2(netPnlUsd),
      payoutToRevenueRatioPct,
      breachesCount: a.breachesCount,
      breachRatePct,
      topEarnerSharePct,
      isWhaleSkewed,
      classification,
      recommendedAction,
      activeGuardrail,
      isBlockedInKycBlacklist,
      guardrailNote: override?.note ?? null,
      guardrailActor: override?.actor ?? null,
      guardrailUpdatedAt: override?.updatedAt ?? null,
      maxAllocationUsd: override?.maxAllocationUsd ?? null,
      topEarners: earnerList.slice(0, 5),
    });
  }

  // Default order: worst net PnL (most negative) first.
  allCountries.sort((a, b) => a.netPnlUsd - b.netPnlUsd);

  const unprofitable = allCountries.filter(
    (c) => c.payoutToRevenueRatioPct >= policy.criticalRatioPct && c.effectivePayoutsUsd > 0,
  );
  const watchlist = allCountries.filter(
    (c) =>
      c.payoutToRevenueRatioPct >= policy.watchlistRatioPct &&
      c.payoutToRevenueRatioPct < policy.criticalRatioPct,
  );

  const totalNetLossUsd = round2(
    unprofitable.reduce((s, c) => s + Math.min(0, c.netPnlUsd), 0),
  );
  const totalRealizedPayoutsUsd = round2(
    allCountries.reduce((s, c) => s + c.realizedPayoutsUsd, 0),
  );
  const totalPendingLiabilityUsd = round2(
    allCountries.reduce((s, c) => s + c.pendingLiabilityUsd, 0),
  );
  const totalEstimatedRevenueUsd = round2(
    allCountries.reduce((s, c) => s + c.estimatedRevenueUsd, 0),
  );
  const avgUnprofitableRatioPct =
    unprofitable.length > 0
      ? round1(
          unprofitable.reduce((s, c) => s + c.payoutToRevenueRatioPct, 0) /
            unprofitable.length,
        )
      : 0;
  const whaleSkewedCountriesCount = allCountries.filter(
    (c) => c.isWhaleSkewed,
  ).length;
  const guardedCountriesCount = allCountries.filter(
    (c) => c.activeGuardrail !== "normal",
  ).length;

  return {
    allCountries,
    unprofitableCountriesCount: unprofitable.length,
    watchlistCountriesCount: watchlist.length,
    totalNetLossUsd,
    totalRealizedPayoutsUsd,
    totalPendingLiabilityUsd,
    totalEstimatedRevenueUsd,
    avgUnprofitableRatioPct,
    whaleSkewedCountriesCount,
    guardedCountriesCount,
    worstCountry: unprofitable[0] ?? null,
  };
}

export function filterAndSortCountries(
  countries: CountryProfitabilityRecord[],
  filters: CountryFilterInput,
): CountryProfitabilityRecord[] {
  const { scope, search, region, classification, guardrail, sortKey, policy } =
    filters;
  const q = search.trim().toLowerCase();

  const filtered = countries.filter((c) => {
    if (
      scope === "unprofitable" &&
      !(c.payoutToRevenueRatioPct >= policy.criticalRatioPct && c.effectivePayoutsUsd > 0)
    ) {
      return false;
    }
    if (
      scope === "watchlist_and_unprofitable" &&
      c.payoutToRevenueRatioPct < policy.watchlistRatioPct
    ) {
      return false;
    }
    if (region !== "all" && c.region !== region) return false;
    if (classification !== "all" && c.classification !== classification) {
      return false;
    }
    if (guardrail !== "all" && c.activeGuardrail !== guardrail) return false;
    if (q) {
      const hay = `${c.countryCode} ${c.countryName} ${c.region}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (sortKey) {
      case "payout_ratio_desc":
        return b.payoutToRevenueRatioPct - a.payoutToRevenueRatioPct;
      case "total_payouts_desc":
        return b.effectivePayoutsUsd - a.effectivePayoutsUsd;
      case "whale_pct_desc":
        return b.topEarnerSharePct - a.topEarnerSharePct;
      case "traders_desc":
        return b.tradersCount - a.tradersCount;
      case "net_pnl_asc":
      default:
        return a.netPnlUsd - b.netPnlUsd;
    }
  });
  return sorted;
}

export function validateGuardrailNote(note: string): string | null {
  if (note.trim().length < 8) {
    return "Please provide a compliance rationale of at least 8 characters.";
  }
  return null;
}

export function validateCountryThresholdPolicy(
  policy: CountryThresholdPolicy,
): string | null {
  if (
    !Number.isInteger(policy.minTradersForAction) ||
    policy.minTradersForAction < 1 ||
    policy.minTradersForAction > 50
  ) {
    return "Minimum traders sample size must be an integer between 1 and 50.";
  }
  if (policy.watchlistRatioPct < 30 || policy.watchlistRatioPct > 150) {
    return "Watchlist payout ratio must be between 30% and 150%.";
  }
  if (
    policy.criticalRatioPct <= policy.watchlistRatioPct ||
    policy.criticalRatioPct > 500
  ) {
    return "Critical unprofitable ratio must exceed watchlist ratio (max 500%).";
  }
  if (
    policy.whaleConcentrationThresholdPct < 25 ||
    policy.whaleConcentrationThresholdPct > 95
  ) {
    return "Whale concentration threshold must be between 25% and 95%.";
  }
  return null;
}

export function buildCountriesCsvRows(
  countries: CountryProfitabilityRecord[],
): Record<string, string | number>[] {
  return countries.map((c) => ({
    CountryCode: c.countryCode,
    CountryName: c.countryName,
    Region: c.region,
    Traders: c.tradersCount,
    Accounts: c.accountsCount,
    FundedTraders: c.fundedTradersCount,
    FundedConversionPct: c.fundedConversionPct,
    EstFeeRevenueUSD: c.estimatedRevenueUsd,
    RealizedPayoutsUSD: c.realizedPayoutsUsd,
    PendingLiabilityUSD: c.pendingLiabilityUsd,
    EffectivePayoutsUSD: c.effectivePayoutsUsd,
    RejectedPayoutsCount: c.rejectedPayoutsCount,
    RejectedPayoutsUSD: c.rejectedPayoutsUsd,
    NetPnLUSD: c.netPnlUsd,
    PayoutToRevenuePct: c.payoutToRevenueRatioPct,
    Breaches: c.breachesCount,
    BreachRatePct: c.breachRatePct,
    TopEarnerSharePct: c.topEarnerSharePct,
    WhaleSkewed: c.isWhaleSkewed ? "YES" : "NO",
    Classification: c.classification,
    RecommendedAction: c.recommendedAction,
    ActiveGuardrail: c.activeGuardrail,
    KycBlacklistSynced: c.isBlockedInKycBlacklist ? "YES" : "NO",
    GuardrailNote: c.guardrailNote ?? "",
  }));
}
