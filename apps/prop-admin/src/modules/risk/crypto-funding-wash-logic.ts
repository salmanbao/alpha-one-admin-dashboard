/**
 * Pure SSR-safe domain logic for the Crypto Perpetual Funding Attribution &
 * Wash-Trade Audit desk (`?view=crypto-funding-wash-audit`).
 *
 * Replaces the 3-row local-state stub with deterministic tenant-hydrated
 * crypto perp surveillance across Bybit, Binance, OKX (8h cadence), and
 * Hyperliquid (1h cadence), detecting cross-venue wash trading, funding-rate
 * carry arbitrage, funding-snapshot sniping, and fee-churn wash patterns.
 */

import type { Position, TradingAccount } from "@/lib/platform/mock-data";

export type CryptoPerpVenue = "Bybit" | "Binance" | "OKX" | "Hyperliquid";

export type CryptoAbuseTypology =
  | "clean"
  | "cross_venue_wash"
  | "funding_rate_arb"
  | "funding_snapshot_snipe"
  | "fee_churn_wash";

export type CryptoAuditStatus =
  | "clean"
  | "flagged_review"
  | "deducted"
  | "hard_breach"
  | "cleared";

export type CryptoAuditSortKey =
  | "wash_score_desc"
  | "deductible_desc"
  | "net_payable_desc"
  | "funding_share_desc";

export interface CryptoWashAuditPolicy {
  washScoreFlagThreshold: number;
  criticalWashThreshold: number;
  maxFundingCreditSharePct: number;
  snipeWindowSec: number;
  deductDisallowedFundingCredits: boolean;
}

export const DEFAULT_CRYPTO_WASH_POLICY: CryptoWashAuditPolicy = {
  washScoreFlagThreshold: 55,
  criticalWashThreshold: 80,
  maxFundingCreditSharePct: 35,
  snipeWindowSec: 90,
  deductDisallowedFundingCredits: true,
};

export interface CryptoAuditOverride {
  status?: CryptoAuditStatus;
  deductedAmountUsd?: number;
  note?: string;
  actor?: string;
  atIso?: string;
  escalatedCaseId?: string;
}

export interface VenueFundingSnapshot {
  venue: CryptoPerpVenue;
  cadence: "8h" | "1h";
  avgFundingBps: number;
  annualizedAprPct: number;
  nextSettlementUtc: string;
  flaggedVolumeUsd: number;
}

export interface CryptoFundingAuditRecord {
  id: string;
  tenantId: string;
  traderId: string;
  traderName: string;
  accountId: string;
  accountLogin: string;
  accountPhase: string;
  symbol: string;
  venue: CryptoPerpVenue;
  fundingCadence: "8h" | "1h";
  fundingRateBps: number;
  notionalVolumeUsd: number;
  grossTradingPnlUsd: number;
  /** Positive = funding paid (cost), Negative = funding received (credit). */
  fundingNetUsd: number;
  tradingFeesUsd: number;
  fundingCreditSharePct: number;
  washScorePct: number;
  typology: CryptoAbuseTypology;
  mirrorCounterpartyLogin: string | null;
  avgHoldSec: number;
  deductibleAmountUsd: number;
  appliedDeductionUsd: number;
  netPayableUsd: number;
  status: CryptoAuditStatus;
  dispositionNote: string | null;
  dispositionActor: string | null;
  escalatedCaseId: string | null;
}

export interface CryptoFundingWashReport {
  records: CryptoFundingAuditRecord[];
  venueSnapshots: VenueFundingSnapshot[];
  totalGrossPnlUsd: number;
  totalNetFundingUsd: number;
  totalNetPayableUsd: number;
  totalDeductibleAtRiskUsd: number;
  totalDeductedUsd: number;
  flaggedCount: number;
  fundingArbCount: number;
  washRingCount: number;
  hardBreachCount: number;
}

const VENUES: CryptoPerpVenue[] = ["Bybit", "Binance", "OKX", "Hyperliquid"];
const SYMBOLS = [
  "BTCUSDT-PERP",
  "ETHUSDT-PERP",
  "SOLUSDT-PERP",
  "DOGEUSDT-PERP",
  "AVAXUSDT-PERP",
  "WIFUSDT-PERP",
];

const VENUE_BASE_BPS: Record<CryptoPerpVenue, number> = {
  Bybit: 1.4,
  Binance: 1.1,
  OKX: 0.9,
  Hyperliquid: 0.6,
};

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function typologyLabel(t: CryptoAbuseTypology): string {
  switch (t) {
    case "cross_venue_wash":
      return "Cross-Venue Wash";
    case "funding_rate_arb":
      return "Funding Rate Arb";
    case "funding_snapshot_snipe":
      return "Funding Snipe";
    case "fee_churn_wash":
      return "Fee-Churn Wash";
    case "clean":
    default:
      return "Clean";
  }
}

export function statusLabel(s: CryptoAuditStatus): string {
  switch (s) {
    case "flagged_review":
      return "Flagged Review";
    case "deducted":
      return "Deducted";
    case "hard_breach":
      return "Hard Breach";
    case "cleared":
      return "Cleared";
    case "clean":
    default:
      return "Clean";
  }
}

export function buildCryptoFundingWashReport(input: {
  tenantId: string;
  accounts: TradingAccount[];
  positions: Position[];
  overridesById: Record<string, CryptoAuditOverride>;
  policy: CryptoWashAuditPolicy;
}): CryptoFundingWashReport {
  const { tenantId, accounts, positions, overridesById, policy } = input;
  void positions;

  const targetCount = Math.max(6, Math.min(16, accounts.length || 8));
  const records: CryptoFundingAuditRecord[] = [];
  const flaggedVolByVenue = new Map<CryptoPerpVenue, number>();
  for (const v of VENUES) flaggedVolByVenue.set(v, 0);

  for (let i = 0; i < targetCount; i += 1) {
    const acc = accounts.length > 0 ? accounts[i % accounts.length] : null;
    const altAcc =
      accounts.length > 1 ? accounts[(i + 1) % accounts.length] : null;
    const id = `cf-${acc?.id ?? "sim"}-${i + 1}`;
    const seed = hashStr(`${tenantId}:${id}:${i}`);

    const venue = VENUES[i % VENUES.length];
    const fundingCadence: "1h" | "8h" = venue === "Hyperliquid" ? "1h" : "8h";
    const symbol = SYMBOLS[(i + (seed % 3)) % SYMBOLS.length];
    const fundingRateBps = round1(
      VENUE_BASE_BPS[venue] + ((seed % 18) - 4) * 0.25,
    );
    const notionalVolumeUsd = round2(180_000 + (seed % 14) * 95_000);
    const grossTradingPnlUsd = round2(2400 + (seed % 12) * 850);
    const tradingFeesUsd = round2(notionalVolumeUsd * 0.00035);

    // Deterministically seed diverse abuse typologies for realistic audit coverage.
    let fundingNetUsd: number;
    let avgHoldSec: number;
    let washScorePct: number;
    let mirrorCounterpartyLogin: string | null = null;

    if (i % 5 === 1) {
      // Cross-venue wash leg
      fundingNetUsd = round2(120 + (seed % 260));
      avgHoldSec = 240 + (seed % 300);
      washScorePct = 78 + (seed % 19);
      mirrorCounterpartyLogin = altAcc?.login ?? `PERP-CP-${100 + i}`;
    } else if (i % 5 === 2) {
      // Funding-rate carry arb (negative = large funding credit received)
      fundingNetUsd = round2(-(grossTradingPnlUsd * 0.52 + (seed % 400)));
      avgHoldSec = 28_800 + (seed % 14_400);
      washScorePct = 42 + (seed % 22);
    } else if (i % 5 === 3) {
      // Funding snapshot snipe (short hold right at settlement)
      fundingNetUsd = round2(-(280 + (seed % 420)));
      avgHoldSec = 42 + (seed % 40);
      washScorePct = 61 + (seed % 16);
    } else if (i % 7 === 4) {
      // Fee-churn wash
      fundingNetUsd = round2(90 + (seed % 180));
      avgHoldSec = 110 + (seed % 90);
      washScorePct = 68 + (seed % 15);
      mirrorCounterpartyLogin = altAcc?.login ?? `PERP-CH-${200 + i}`;
    } else {
      // Clean perpetual trader
      fundingNetUsd = round2(
        seed % 3 === 0 ? -(120 + (seed % 220)) : 140 + (seed % 320),
      );
      avgHoldSec = 3600 + (seed % 18_000);
      washScorePct = 6 + (seed % 24);
    }

    const fundingCreditAbs = fundingNetUsd < 0 ? Math.abs(fundingNetUsd) : 0;
    const fundingCreditSharePct =
      fundingCreditAbs > 0
        ? round1(
            (fundingCreditAbs / Math.max(1, grossTradingPnlUsd + fundingCreditAbs)) *
              100,
          )
        : 0;

    let typology: CryptoAbuseTypology = "clean";
    if (mirrorCounterpartyLogin && washScorePct >= policy.washScoreFlagThreshold) {
      typology = i % 7 === 4 ? "fee_churn_wash" : "cross_venue_wash";
    } else if (
      fundingCreditAbs > 0 &&
      avgHoldSec <= policy.snipeWindowSec
    ) {
      typology = "funding_snapshot_snipe";
    } else if (
      fundingCreditAbs > 0 &&
      fundingCreditSharePct >= policy.maxFundingCreditSharePct
    ) {
      typology = "funding_rate_arb";
    } else if (washScorePct >= policy.washScoreFlagThreshold) {
      typology = "cross_venue_wash";
    }

    // Disallowed profit estimate for adjudication
    let deductibleAmountUsd = 0;
    if (typology === "cross_venue_wash" || typology === "fee_churn_wash") {
      deductibleAmountUsd = round2(Math.max(0, grossTradingPnlUsd * 0.75));
    } else if (
      typology === "funding_rate_arb" ||
      typology === "funding_snapshot_snipe"
    ) {
      deductibleAmountUsd = policy.deductDisallowedFundingCredits
        ? round2(fundingCreditAbs)
        : 0;
    }

    const ov = overridesById[id];
    const defaultStatus: CryptoAuditStatus =
      typology !== "clean" || washScorePct >= policy.washScoreFlagThreshold
        ? "flagged_review"
        : "clean";
    const status: CryptoAuditStatus = ov?.status ?? defaultStatus;

    const appliedDeductionUsd =
      status === "deducted"
        ? round2(ov?.deductedAmountUsd ?? deductibleAmountUsd)
        : status === "hard_breach"
          ? round2(Math.max(0, grossTradingPnlUsd))
          : 0;

    const netPayableUsd = round2(
      grossTradingPnlUsd - fundingNetUsd - tradingFeesUsd - appliedDeductionUsd,
    );

    if (status === "flagged_review") {
      flaggedVolByVenue.set(
        venue,
        (flaggedVolByVenue.get(venue) ?? 0) + notionalVolumeUsd,
      );
    }

    records.push({
      id,
      tenantId,
      traderId: acc?.traderId ?? `tr-cf-${i + 1}`,
      traderName: acc?.traderName ?? `Crypto Trader ${i + 1}`,
      accountId: acc?.id ?? `acc-cf-${i + 1}`,
      accountLogin: acc?.login ?? `PERP-${1001 + i}`,
      accountPhase: acc?.phase ?? "funded",
      symbol,
      venue,
      fundingCadence,
      fundingRateBps,
      notionalVolumeUsd,
      grossTradingPnlUsd,
      fundingNetUsd,
      tradingFeesUsd,
      fundingCreditSharePct,
      washScorePct,
      typology,
      mirrorCounterpartyLogin,
      avgHoldSec,
      deductibleAmountUsd,
      appliedDeductionUsd,
      netPayableUsd,
      status,
      dispositionNote: ov?.note ?? null,
      dispositionActor: ov?.actor ?? null,
      escalatedCaseId: ov?.escalatedCaseId ?? null,
    });
  }

  const venueSnapshots: VenueFundingSnapshot[] = VENUES.map((venue) => {
    const cadence: "8h" | "1h" = venue === "Hyperliquid" ? "1h" : "8h";
    const bps = VENUE_BASE_BPS[venue];
    const periodsPerYear = cadence === "1h" ? 24 * 365 : 3 * 365;
    return {
      venue,
      cadence,
      avgFundingBps: bps,
      annualizedAprPct: round1((bps / 10_000) * periodsPerYear * 100),
      nextSettlementUtc: cadence === "1h" ? "Top of hour" : "16:00 UTC",
      flaggedVolumeUsd: round2(flaggedVolByVenue.get(venue) ?? 0),
    };
  });

  const totalGrossPnlUsd = round2(
    records.reduce((s, r) => s + r.grossTradingPnlUsd, 0),
  );
  const totalNetFundingUsd = round2(
    records.reduce((s, r) => s + r.fundingNetUsd, 0),
  );
  const totalNetPayableUsd = round2(
    records.reduce((s, r) => s + r.netPayableUsd, 0),
  );
  const totalDeductibleAtRiskUsd = round2(
    records
      .filter((r) => r.status === "flagged_review")
      .reduce((s, r) => s + r.deductibleAmountUsd, 0),
  );
  const totalDeductedUsd = round2(
    records
      .filter((r) => r.status === "deducted" || r.status === "hard_breach")
      .reduce((s, r) => s + r.appliedDeductionUsd, 0),
  );
  const flaggedCount = records.filter(
    (r) => r.status === "flagged_review",
  ).length;
  const fundingArbCount = records.filter(
    (r) =>
      r.typology === "funding_rate_arb" ||
      r.typology === "funding_snapshot_snipe",
  ).length;
  const washRingCount = records.filter(
    (r) => r.typology === "cross_venue_wash" || r.typology === "fee_churn_wash",
  ).length;
  const hardBreachCount = records.filter(
    (r) => r.status === "hard_breach",
  ).length;

  return {
    records,
    venueSnapshots,
    totalGrossPnlUsd,
    totalNetFundingUsd,
    totalNetPayableUsd,
    totalDeductibleAtRiskUsd,
    totalDeductedUsd,
    flaggedCount,
    fundingArbCount,
    washRingCount,
    hardBreachCount,
  };
}

export function filterAndSortCryptoAudits(
  records: CryptoFundingAuditRecord[],
  filters: {
    search: string;
    venue: "all" | CryptoPerpVenue;
    typology: "all" | CryptoAbuseTypology;
    status: "all" | CryptoAuditStatus;
    sortKey: CryptoAuditSortKey;
  },
): CryptoFundingAuditRecord[] {
  const q = filters.search.trim().toLowerCase();
  const filtered = records.filter((r) => {
    if (filters.venue !== "all" && r.venue !== filters.venue) return false;
    if (filters.typology !== "all" && r.typology !== filters.typology) {
      return false;
    }
    if (filters.status !== "all" && r.status !== filters.status) return false;
    if (q) {
      const hay = `${r.traderName} ${r.accountLogin} ${r.symbol} ${r.venue} ${r.mirrorCounterpartyLogin ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filters.sortKey) {
      case "deductible_desc":
        return b.deductibleAmountUsd - a.deductibleAmountUsd;
      case "net_payable_desc":
        return b.netPayableUsd - a.netPayableUsd;
      case "funding_share_desc":
        return b.fundingCreditSharePct - a.fundingCreditSharePct;
      case "wash_score_desc":
      default:
        return b.washScorePct - a.washScorePct;
    }
  });
  return sorted;
}

export function validateCryptoDispositionNote(note: string): string | null {
  if (note.trim().length < 8) {
    return "Provide a compliance rationale of at least 8 characters.";
  }
  return null;
}

export function validateCryptoWashPolicy(
  policy: CryptoWashAuditPolicy,
): string | null {
  if (
    policy.washScoreFlagThreshold < 20 ||
    policy.washScoreFlagThreshold > 90
  ) {
    return "Wash-score flag threshold must be between 20 and 90.";
  }
  if (
    policy.criticalWashThreshold <= policy.washScoreFlagThreshold ||
    policy.criticalWashThreshold > 99
  ) {
    return "Critical threshold must exceed flag threshold (max 99).";
  }
  if (
    policy.maxFundingCreditSharePct < 5 ||
    policy.maxFundingCreditSharePct > 95
  ) {
    return "Max funding credit share must be between 5% and 95%.";
  }
  if (policy.snipeWindowSec < 10 || policy.snipeWindowSec > 600) {
    return "Snipe window must be between 10 and 600 seconds.";
  }
  return null;
}

export function buildCryptoAuditCsvRows(
  records: CryptoFundingAuditRecord[],
): Record<string, string | number>[] {
  return records.map((r) => ({
    ID: r.id,
    Trader: r.traderName,
    Account: r.accountLogin,
    Venue: r.venue,
    Cadence: r.fundingCadence,
    Contract: r.symbol,
    NotionalVolumeUSD: r.notionalVolumeUsd,
    GrossPnlUSD: r.grossTradingPnlUsd,
    FundingNetUSD: r.fundingNetUsd,
    TradingFeesUSD: r.tradingFeesUsd,
    FundingCreditSharePct: r.fundingCreditSharePct,
    WashScorePct: r.washScorePct,
    Typology: r.typology,
    Counterparty: r.mirrorCounterpartyLogin ?? "",
    AvgHoldSec: r.avgHoldSec,
    DeductibleUSD: r.deductibleAmountUsd,
    AppliedDeductionUSD: r.appliedDeductionUsd,
    NetPayableUSD: r.netPayableUsd,
    Status: r.status,
    EscalatedCaseID: r.escalatedCaseId ?? "",
  }));
}
