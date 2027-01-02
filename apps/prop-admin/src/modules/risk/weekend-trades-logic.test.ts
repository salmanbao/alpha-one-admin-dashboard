import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Position, TradingAccount } from "@/lib/platform/mock-data";
import {
  DEFAULT_WEEKEND_POLICY,
  buildWeekendTradesCsvRows,
  buildWeekendTradesReport,
  classifyAssetClass,
  estimateGapSlippageUsd,
  filterAndSortWeekendTrades,
  validateWeekendDispositionReason,
  validateWeekendPolicy,
} from "./weekend-trades-logic";

const REF_NOW = Date.UTC(2026, 4, 16, 14, 0, 0); // Saturday, May 16 2026 14:00 UTC

const FIXTURE_ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Elena Vance",
    login: "MT5-1001",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100000,
    equity: 102400,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-10T00:00:00.000Z",
  },
  {
    id: "acc-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Marcus Chen",
    login: "MT5-1002",
    platform: "MT5",
    type: "challenge",
    phase: "phase-1",
    balance: 50000,
    equity: 51200,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-02-01T00:00:00.000Z",
  },
  {
    id: "acc-3",
    tenantId: "t1",
    traderId: "tr-3",
    traderName: "Sora Tanaka",
    login: "DX-2003",
    platform: "DXTrade",
    type: "challenge",
    phase: "phase-2",
    balance: 25000,
    equity: 24500,
    leverage: "1:50",
    currency: "USD",
    status: "active",
    createdAt: "2026-02-15T00:00:00.000Z",
  },
];

const FIXTURE_POSITIONS: Position[] = [
  {
    id: "pos-1",
    tenantId: "t1",
    accountId: "acc-1",
    traderId: "tr-1",
    symbol: "XAUUSD",
    side: "buy",
    volume: 2.0,
    entryPrice: 2340.5,
    currentPrice: 2358.2,
    pnl: 3540,
    pnlPct: 3.54,
    swap: -24.5,
    openedAt: "2026-05-15T19:00:00.000Z",
  },
  {
    id: "pos-2",
    tenantId: "t1",
    accountId: "acc-2",
    traderId: "tr-2",
    symbol: "EURUSD",
    side: "sell",
    volume: 1.5,
    entryPrice: 1.0842,
    currentPrice: 1.081,
    pnl: 480,
    pnlPct: 0.96,
    swap: -6.2,
    openedAt: "2026-05-15T18:30:00.000Z",
  },
  {
    id: "pos-3",
    tenantId: "t1",
    accountId: "acc-2",
    traderId: "tr-2",
    symbol: "BTCUSD",
    side: "buy",
    volume: 0.5,
    entryPrice: 64200,
    currentPrice: 65100,
    pnl: 450,
    pnlPct: 0.9,
    swap: -12.0,
    openedAt: "2026-05-16T08:00:00.000Z",
  },
  {
    id: "pos-4",
    tenantId: "t1",
    accountId: "acc-3",
    traderId: "tr-3",
    symbol: "NAS100",
    side: "sell",
    volume: 1.0,
    entryPrice: 18450,
    currentPrice: 18520,
    pnl: -700,
    pnlPct: -2.8,
    swap: -8.5,
    openedAt: "2026-05-15T20:00:00.000Z",
  },
];

describe("weekend-trades-logic", () => {
  it("classifies asset classes and estimates Sunday gap risk properly", () => {
    assert.equal(classifyAssetClass("BTCUSD"), "crypto");
    assert.equal(classifyAssetClass("ethusdt"), "crypto");
    assert.equal(classifyAssetClass("XAUUSD"), "metals");
    assert.equal(classifyAssetClass("NAS100"), "indices");
    assert.equal(classifyAssetClass("SP500"), "indices");
    assert.equal(classifyAssetClass("EURUSD"), "fx");

    assert.equal(estimateGapSlippageUsd("BTCUSD", "crypto", 2), 0);
    assert.ok(
      estimateGapSlippageUsd("XAUUSD", "metals", 1) >
        estimateGapSlippageUsd("EURUSD", "fx", 1),
    );
  });

  it("enforces exemption precedence for Weekend Pass, 24/7 crypto, and evaluation phases", () => {
    const baseReport = buildWeekendTradesReport({
      tenantId: "t1",
      positions: FIXTURE_POSITIONS,
      accounts: FIXTURE_ACCOUNTS,
      entitledAccountIds: new Set(["acc-1"]),
      overridesByTradeId: {},
      policy: DEFAULT_WEEKEND_POLICY,
      referenceNowMs: REF_NOW,
    });

    const xau = baseReport.trades.find((t) => t.id === "wt-pos-1");
    const eur = baseReport.trades.find((t) => t.id === "wt-pos-2");
    const btc = baseReport.trades.find((t) => t.id === "wt-pos-3");
    const nas = baseReport.trades.find((t) => t.id === "wt-pos-4");

    assert.ok(xau && eur && btc && nas);
    assert.equal(xau.hasWeekendAddon, true);
    assert.equal(xau.isExemptByPolicy, true);
    assert.equal(xau.status, "exempt_pass");
    assert.equal(xau.exemptionReason, "Weekend Trading Pass add-on active");

    assert.equal(btc.violationType, "crypto_24x7_exempt");
    assert.equal(btc.isExemptByPolicy, true);
    assert.equal(btc.status, "exempt_pass");

    assert.equal(eur.isExemptByPolicy, false);
    assert.equal(eur.status, "pending");
    assert.equal(nas.isExemptByPolicy, false);
    assert.equal(nas.status, "pending");

    assert.equal(baseReport.exemptCount, 2);
    assert.equal(baseReport.actionableViolationsCount, 2);
    assert.equal(baseReport.openRolloverCount, 2); // pos-2 & pos-4 are OPEN and non-exempt

    // Disable crypto 24/7 exemption and enable evaluation phase exemption
    const flippedPolicyReport = buildWeekendTradesReport({
      tenantId: "t1",
      positions: FIXTURE_POSITIONS,
      accounts: FIXTURE_ACCOUNTS,
      entitledAccountIds: new Set(),
      overridesByTradeId: {},
      policy: {
        ...DEFAULT_WEEKEND_POLICY,
        exemptCrypto24x7: false,
        exemptEvaluationPhases: true,
      },
      referenceNowMs: REF_NOW,
    });

    const xauFunded = flippedPolicyReport.trades.find((t) => t.id === "wt-pos-1");
    const eurEval = flippedPolicyReport.trades.find((t) => t.id === "wt-pos-2");
    const btcEval = flippedPolicyReport.trades.find((t) => t.id === "wt-pos-3");
    assert.equal(xauFunded?.isExemptByPolicy, false);
    assert.equal(xauFunded?.status, "pending");
    assert.equal(eurEval?.isExemptByPolicy, true);
    assert.equal(eurEval?.exemptionReason, "Evaluation phase weekend hold allowed");
    assert.equal(btcEval?.isExemptByPolicy, true);
    assert.equal(btcEval?.exemptionReason, "Evaluation phase weekend hold allowed");
  });

  it("applies persisted closeReason, forceFlattened, dispositions, and soft-deletions", () => {
    const report = buildWeekendTradesReport({
      tenantId: "t1",
      positions: FIXTURE_POSITIONS,
      accounts: FIXTURE_ACCOUNTS,
      entitledAccountIds: new Set(),
      overridesByTradeId: {
        "wt-pos-1": {
          status: "profit_deducted",
          closeReason: "System",
          note: "Restricted weekend gold profit deducted",
          actor: "Risk Admin",
        },
        "wt-pos-2": {
          forceFlattened: true,
          status: "waived",
          note: "Flattened at Friday close cutoff",
        },
        "wt-pos-4": {
          deleted: true,
        },
      },
      policy: DEFAULT_WEEKEND_POLICY,
      referenceNowMs: REF_NOW,
    });

    assert.equal(report.totalTrades, 3);
    assert.equal(report.trades.some((t) => t.id === "wt-pos-4"), false);

    const xau = report.trades.find((t) => t.id === "wt-pos-1");
    assert.equal(xau?.closeReason, "System");
    assert.equal(xau?.status, "profit_deducted");
    assert.equal(report.deductedProfitUsd, 3540);

    const eur = report.trades.find((t) => t.id === "wt-pos-2");
    assert.equal(eur?.state, "CLOSED");
    assert.equal(eur?.forceFlattened, true);
    assert.ok(eur?.closeTime !== null);
    assert.equal(report.openRolloverCount, 0);
  });

  it("filters and sorts weekend trades accurately", () => {
    const report = buildWeekendTradesReport({
      tenantId: "t1",
      positions: FIXTURE_POSITIONS,
      accounts: FIXTURE_ACCOUNTS,
      entitledAccountIds: new Set(),
      overridesByTradeId: {},
      policy: DEFAULT_WEEKEND_POLICY,
      referenceNowMs: REF_NOW,
    });

    const openOnly = filterAndSortWeekendTrades(report.trades, {
      search: "",
      symbol: "all",
      direction: "all",
      state: "OPEN",
      violationType: "all",
      status: "all",
      dateRange: "all",
      sortKey: "gap_risk",
      referenceNowMs: REF_NOW,
    });
    assert.equal(openOnly.length, 3); // XAUUSD, EURUSD, NAS100
    assert.equal(openOnly[0].symbol, "XAUUSD"); // highest gap risk

    const profitSorted = filterAndSortWeekendTrades(report.trades, {
      search: "",
      symbol: "all",
      direction: "all",
      state: "all",
      violationType: "all",
      status: "all",
      dateRange: "all",
      sortKey: "profit",
      referenceNowMs: REF_NOW,
    });
    assert.equal(profitSorted[0].symbol, "XAUUSD");
    assert.equal(profitSorted[profitSorted.length - 1].symbol, "NAS100");

    const searchByOrder = filterAndSortWeekendTrades(report.trades, {
      search: "elena",
      symbol: "all",
      direction: "BUY",
      state: "all",
      violationType: "all",
      status: "all",
      dateRange: "all",
      sortKey: "recent",
      referenceNowMs: REF_NOW,
    });
    assert.equal(searchByOrder.length, 1);
    assert.equal(searchByOrder[0].traderName, "Elena Vance");
  });

  it("validates disposition rationale, policy hours, and CSV export rows", () => {
    assert.ok(validateWeekendDispositionReason("short") !== null);
    assert.equal(validateWeekendDispositionReason("Verified weekend LP gap"), null);

    assert.equal(validateWeekendPolicy(DEFAULT_WEEKEND_POLICY), null);
    assert.ok(
      validateWeekendPolicy({ ...DEFAULT_WEEKEND_POLICY, fridayCutoffUtcHour: 9 }) !==
        null,
    );
    assert.ok(
      validateWeekendPolicy({ ...DEFAULT_WEEKEND_POLICY, sundayReopenUtcHour: 25 }) !==
        null,
    );

    const report = buildWeekendTradesReport({
      tenantId: "t1",
      positions: FIXTURE_POSITIONS,
      accounts: FIXTURE_ACCOUNTS,
      entitledAccountIds: new Set(["acc-1"]),
      overridesByTradeId: {},
      policy: DEFAULT_WEEKEND_POLICY,
      referenceNowMs: REF_NOW,
    });
    const csvRows = buildWeekendTradesCsvRows(report.trades);
    assert.equal(csvRows.length, 4);
    assert.equal(csvRows[0].WeekendPassAddon, "YES");
    assert.equal(csvRows[0].ExemptByPolicy, "YES");
    assert.equal(csvRows[2].AssetClass, "crypto");
  });
});
