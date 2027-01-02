import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  Breach,
  Challenge,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";
import {
  DEFAULT_COUNTRY_THRESHOLD_POLICY,
  buildCountriesCsvRows,
  buildUnprofitableCountriesReport,
  estimateAccountFeeUsd,
  filterAndSortCountries,
  getCountryMeta,
  validateCountryThresholdPolicy,
  validateGuardrailNote,
} from "./risk-unprofitable-countries-logic";

const REF_NOW = Date.UTC(2026, 4, 20, 12, 0, 0);

const TRADERS: Trader[] = [
  {
    id: "t1",
    tenantId: "ten",
    name: "Alice Smith",
    email: "alice@example.com",
    country: "GB",
    status: "active",
    joinedAt: "2026-05-01T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 100000,
    equity: 104000,
    totalPnl: 4000,
    winRate: 62,
    trades: 30,
  },
  {
    id: "t2",
    tenantId: "ten",
    name: "Bob Jones",
    email: "bob@example.com",
    country: "GB",
    status: "active",
    joinedAt: "2026-05-02T00:00:00.000Z",
    challengePhase: "phase-1",
    accountBalance: 50000,
    equity: 49500,
    totalPnl: -500,
    winRate: 44,
    trades: 18,
  },
  {
    id: "t3",
    tenantId: "ten",
    name: "Carlos Ruiz",
    email: "carlos@example.com",
    country: "BR",
    status: "active",
    joinedAt: "2026-05-03T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 25000,
    equity: 26500,
    totalPnl: 1500,
    winRate: 58,
    trades: 22,
  },
  {
    id: "t4",
    tenantId: "ten",
    name: "Diana Lima",
    email: "diana@example.com",
    country: "BR",
    status: "active",
    joinedAt: "2026-05-04T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 25000,
    equity: 27000,
    totalPnl: 2000,
    winRate: 60,
    trades: 25,
  },
  {
    id: "t5",
    tenantId: "ten",
    name: "Solo Trader",
    email: "solo@example.com",
    country: "SG",
    status: "active",
    joinedAt: "2026-05-05T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 100000,
    equity: 105000,
    totalPnl: 5000,
    winRate: 65,
    trades: 14,
  },
];

const CHALLENGES: Challenge[] = [
  {
    id: "ch1",
    tenantId: "ten",
    traderId: "t1",
    traderName: "Alice Smith",
    name: "100K Pro",
    phase: "funded",
    accountSize: 100_000,
    profitTarget: 8,
    dailyDrawdown: 5,
    maxDrawdown: 10,
    progressPct: 100,
    daysLeft: 0,
    currentProfit: 8000,
    status: "funded",
    createdAt: "2026-05-01T00:00:00.000Z",
  },
  {
    id: "ch2",
    tenantId: "ten",
    traderId: "t2",
    traderName: "Bob Jones",
    name: "50K Standard",
    phase: "phase-1",
    accountSize: 50_000,
    profitTarget: 8,
    dailyDrawdown: 5,
    maxDrawdown: 10,
    progressPct: 40,
    daysLeft: 20,
    currentProfit: 1600,
    status: "in-progress",
    createdAt: "2026-05-02T00:00:00.000Z",
  },
  {
    id: "ch3",
    tenantId: "ten",
    traderId: "t3",
    traderName: "Carlos Ruiz",
    name: "25K Standard",
    phase: "funded",
    accountSize: 25_000,
    profitTarget: 8,
    dailyDrawdown: 5,
    maxDrawdown: 10,
    progressPct: 100,
    daysLeft: 0,
    currentProfit: 2000,
    status: "funded",
    createdAt: "2026-05-03T00:00:00.000Z",
  },
  {
    id: "ch4",
    tenantId: "ten",
    traderId: "t4",
    traderName: "Diana Lima",
    name: "25K Standard",
    phase: "funded",
    accountSize: 25_000,
    profitTarget: 8,
    dailyDrawdown: 5,
    maxDrawdown: 10,
    progressPct: 100,
    daysLeft: 0,
    currentProfit: 2000,
    status: "funded",
    createdAt: "2026-05-04T00:00:00.000Z",
  },
  {
    id: "ch5",
    tenantId: "ten",
    traderId: "t5",
    traderName: "Solo Trader",
    name: "100K Pro",
    phase: "funded",
    accountSize: 100_000,
    profitTarget: 8,
    dailyDrawdown: 5,
    maxDrawdown: 10,
    progressPct: 100,
    daysLeft: 0,
    currentProfit: 8000,
    status: "funded",
    createdAt: "2026-05-05T00:00:00.000Z",
  },
];

const ACCOUNTS: TradingAccount[] = [
  {
    id: "a1",
    tenantId: "ten",
    traderId: "t1",
    traderName: "Alice Smith",
    login: "1001",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100_000,
    equity: 104_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-05-01T00:00:00.000Z",
  },
];

const PAYOUTS: Payout[] = [
  {
    id: "p1",
    tenantId: "ten",
    traderId: "t1",
    traderName: "Alice Smith",
    amount: 2000,
    currency: "USD",
    method: "bank-transfer",
    status: "paid",
    profitSplit: 80,
    createdAt: "2026-05-10T00:00:00.000Z",
    reference: "PO-1001",
  },
  {
    id: "p2",
    tenantId: "ten",
    traderId: "t2",
    traderName: "Bob Jones",
    amount: 300,
    currency: "USD",
    method: "crypto",
    status: "pending",
    profitSplit: 80,
    createdAt: "2026-05-12T00:00:00.000Z",
    reference: "PO-1002",
  },
  {
    id: "p3",
    tenantId: "ten",
    traderId: "t3",
    traderName: "Carlos Ruiz",
    amount: 600,
    currency: "USD",
    method: "crypto",
    status: "paid",
    profitSplit: 80,
    createdAt: "2026-05-11T00:00:00.000Z",
    reference: "PO-1003",
  },
  {
    id: "p4",
    tenantId: "ten",
    traderId: "t4",
    traderName: "Diana Lima",
    amount: 550,
    currency: "USD",
    method: "crypto",
    status: "paid",
    profitSplit: 80,
    createdAt: "2026-05-11T00:00:00.000Z",
    reference: "PO-1004",
  },
  {
    id: "p5",
    tenantId: "ten",
    traderId: "t3",
    traderName: "Carlos Ruiz",
    amount: 400,
    currency: "USD",
    method: "crypto",
    status: "rejected",
    profitSplit: 80,
    createdAt: "2026-05-14T00:00:00.000Z",
    reference: "PO-1005",
  },
  {
    id: "p6",
    tenantId: "ten",
    traderId: "t5",
    traderName: "Solo Trader",
    amount: 1200,
    currency: "USD",
    method: "bank-transfer",
    status: "paid",
    profitSplit: 80,
    createdAt: "2026-05-15T00:00:00.000Z",
    reference: "PO-1006",
  },
];

const BREACHES: Breach[] = [
  {
    id: "b1",
    tenantId: "ten",
    traderId: "t3",
    traderName: "Carlos Ruiz",
    accountId: "a3",
    type: "daily-drawdown",
    rule: "Daily DD 5%",
    triggeredAt: "2026-05-13T00:00:00.000Z",
    severity: "critical",
    status: "open",
  },
];

describe("risk-unprofitable-countries-logic", () => {
  it("estimates tiered challenge fees and resolves country metadata", () => {
    assert.equal(estimateAccountFeeUsd(10_000), 99);
    assert.equal(estimateAccountFeeUsd(25_000), 229);
    assert.equal(estimateAccountFeeUsd(50_000), 349);
    assert.equal(estimateAccountFeeUsd(100_000), 549);
    assert.equal(estimateAccountFeeUsd(200_000), 1099);

    assert.equal(getCountryMeta("GB").name, "United Kingdom");
    assert.equal(getCountryMeta("BR").region, "LATAM");
  });

  it("classifies whale_skewed, abuse_hotspot, low_sample and separates realized/pending/rejected payouts", () => {
    const report = buildUnprofitableCountriesReport({
      traders: TRADERS,
      accounts: ACCOUNTS,
      challenges: CHALLENGES,
      payouts: PAYOUTS,
      breaches: BREACHES,
      blockedCountries: ["Brazil"],
      overridesByCountry: {
        GB: {
          action: "payout_cap_abook",
          maxAllocationUsd: 100000,
          note: "Route whale trader to A-Book LP",
          actor: "Risk Lead",
          updatedAt: "2026-05-18T00:00:00.000Z",
        },
      },
      policy: DEFAULT_COUNTRY_THRESHOLD_POLICY,
      dateRange: "all",
      referenceNowMs: REF_NOW,
    });

    const gb = report.allCountries.find((c) => c.countryCode === "GB");
    const br = report.allCountries.find((c) => c.countryCode === "BR");
    const sg = report.allCountries.find((c) => c.countryCode === "SG");
    assert.ok(gb && br && sg);

    // GB: 549 + 349 = 898 rev; 2000 paid + 300 pending = 2300 effective; Alice = 2000/2300 = 87% whale!
    assert.equal(gb.estimatedRevenueUsd, 898);
    assert.equal(gb.realizedPayoutsUsd, 2000);
    assert.equal(gb.pendingLiabilityUsd, 300);
    assert.equal(gb.effectivePayoutsUsd, 2300);
    assert.equal(gb.isWhaleSkewed, true);
    assert.equal(gb.classification, "whale_skewed");
    assert.equal(gb.activeGuardrail, "payout_cap_abook");
    assert.equal(gb.recommendedAction, "payout_cap_abook");

    // BR: 229 + 229 = 458 rev; 1150 paid, 0 pending, 1 rejected (400 excluded from loss!)
    assert.equal(br.estimatedRevenueUsd, 458);
    assert.equal(br.realizedPayoutsUsd, 1150);
    assert.equal(br.rejectedPayoutsCount, 1);
    assert.equal(br.rejectedPayoutsUsd, 400);
    assert.equal(br.classification, "abuse_hotspot");
    assert.equal(br.isBlockedInKycBlacklist, true);
    assert.equal(br.activeGuardrail, "geo_blocked");

    // SG: only 1 trader (< minTradersForAction=2) -> low_sample
    assert.equal(sg.classification, "low_sample");

    assert.equal(report.unprofitableCountriesCount, 3);
    assert.equal(report.guardedCountriesCount, 2);
  });

  it("respects includePendingLiability=false toggle", () => {
    const report = buildUnprofitableCountriesReport({
      traders: TRADERS,
      accounts: ACCOUNTS,
      challenges: CHALLENGES,
      payouts: PAYOUTS,
      breaches: BREACHES,
      blockedCountries: [],
      overridesByCountry: {},
      policy: {
        ...DEFAULT_COUNTRY_THRESHOLD_POLICY,
        includePendingLiability: false,
      },
      dateRange: "all",
      referenceNowMs: REF_NOW,
    });

    const gb = report.allCountries.find((c) => c.countryCode === "GB");
    assert.equal(gb?.effectivePayoutsUsd, 2000); // pending $300 excluded
  });

  it("filters, sorts, validates policy/notes, and builds CSV rows", () => {
    const report = buildUnprofitableCountriesReport({
      traders: TRADERS,
      accounts: ACCOUNTS,
      challenges: CHALLENGES,
      payouts: PAYOUTS,
      breaches: BREACHES,
      blockedCountries: ["Brazil"],
      overridesByCountry: {},
      policy: DEFAULT_COUNTRY_THRESHOLD_POLICY,
      dateRange: "all",
      referenceNowMs: REF_NOW,
    });

    const latam = filterAndSortCountries(report.allCountries, {
      scope: "unprofitable",
      search: "brazil",
      region: "LATAM",
      classification: "abuse_hotspot",
      guardrail: "geo_blocked",
      sortKey: "net_pnl_asc",
      policy: DEFAULT_COUNTRY_THRESHOLD_POLICY,
    });
    assert.equal(latam.length, 1);
    assert.equal(latam[0].countryCode, "BR");

    assert.ok(validateGuardrailNote("too hi") !== null);
    assert.equal(validateGuardrailNote("Confirmed AML payout abuse ring"), null);

    assert.equal(validateCountryThresholdPolicy(DEFAULT_COUNTRY_THRESHOLD_POLICY), null);
    assert.ok(
      validateCountryThresholdPolicy({
        ...DEFAULT_COUNTRY_THRESHOLD_POLICY,
        watchlistRatioPct: 120,
        criticalRatioPct: 100,
      }) !== null,
    );

    const csv = buildCountriesCsvRows(report.allCountries);
    assert.equal(csv.length, 3);
    assert.ok(csv.some((r) => r.CountryCode === "BR" && r.KycBlacklistSynced === "YES"));
  });
});
