import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyMarketAsset,
  filterAccountsByStatus,
  filterDocuments,
  filterMarketQuotes,
  filterNotifications,
  parseTerminalQueryParams,
  resolveLatestTradeMonth,
  summarizeFilteredTrades,
} from "./trader-flow-helpers";

function makeParams(entries: Record<string, string>) {
  return {
    get(key: string) {
      return key in entries ? entries[key] : null;
    },
  };
}

test("parseTerminalQueryParams preserves valid symbol, side, lots, and slPips", () => {
  const symbols = ["EURUSD", "XAUUSD", "NAS100"];
  const res = parseTerminalQueryParams(
    makeParams({ symbol: "xauusd", side: "sell", lots: "1.456", slPips: "28" }),
    symbols,
  );
  assert.deepEqual(res, {
    symbol: "XAUUSD",
    side: "SELL",
    lots: "1.46",
    slPips: 28,
  });
});

test("parseTerminalQueryParams clamps out-of-range lots and falls back on unknown symbol", () => {
  const symbols = ["EURUSD", "GBPUSD"];
  const res = parseTerminalQueryParams(
    makeParams({ symbol: "UNKNOWN", side: "INVALID", lots: "120", slPips: "-5" }),
    symbols,
  );
  assert.deepEqual(res, {
    symbol: "EURUSD",
    side: "BUY",
    lots: "50.00",
    slPips: null,
  });
});

test("classifyMarketAsset and filterMarketQuotes classify and filter instruments accurately", () => {
  assert.equal(classifyMarketAsset("EURUSD"), "FX");
  assert.equal(classifyMarketAsset("XAUUSD"), "Metals");
  assert.equal(classifyMarketAsset("NAS100"), "Indices");
  assert.equal(classifyMarketAsset("BTCUSD"), "Crypto");
  assert.equal(classifyMarketAsset("USOIL"), "Energies");
  assert.equal(classifyMarketAsset("WTI"), "Energies");
  assert.equal(classifyMarketAsset("ES"), "Futures");
  assert.equal(classifyMarketAsset("NQZ26"), "Futures");
  assert.equal(classifyMarketAsset("AAPL"), "Equities");
  assert.equal(classifyMarketAsset("SPY"), "Equities");
  assert.equal(classifyMarketAsset("SPY 520C"), "Options");
  assert.equal(classifyMarketAsset("AAPL260619C00200000"), "Options");

  const quotes = [
    { symbol: "EURUSD", session: "London / NY" },
    { symbol: "XAUUSD", session: "Global Metals" },
    { symbol: "NAS100", session: "New York" },
    { symbol: "BTCUSD", session: "24/7 Crypto" },
    { symbol: "USOIL", session: "NYMEX / Energy" },
    { symbol: "ESZ26", session: "CME Globex" },
    { symbol: "NVDA", session: "US RTH" },
    { symbol: "SPY 520C", session: "OPRA Options" },
  ];
  assert.equal(filterMarketQuotes(quotes, "Metals", "").length, 1);
  assert.equal(filterMarketQuotes(quotes, "Energies", "").length, 1);
  assert.equal(filterMarketQuotes(quotes, "Futures", "").length, 1);
  assert.equal(filterMarketQuotes(quotes, "Equities", "").length, 1);
  assert.equal(filterMarketQuotes(quotes, "Options", "").length, 1);
  assert.equal(filterMarketQuotes(quotes, "ALL", "nas").length, 1);
  assert.equal(filterMarketQuotes(quotes, "FX", "gold").length, 0);
});

test("filterAccountsByStatus filters by phase/status and text search", () => {
  const accounts = [
    { id: "ACC-1", label: "$200K Funded", programName: "Prime", platform: "MT5", phase: "funded", status: "active" },
    { id: "ACC-2", label: "$100K Phase 2", programName: "2-Step", platform: "cTrader", phase: "phase_2", status: "active" },
    { id: "ACC-3", label: "$25K Breached", programName: "Classic", platform: "MT5", phase: "breached", status: "breached" },
  ];
  assert.equal(filterAccountsByStatus(accounts, "funded", "").length, 1);
  assert.equal(filterAccountsByStatus(accounts, "evaluation", "").length, 1);
  assert.equal(filterAccountsByStatus(accounts, "breached", "").length, 1);
  assert.equal(filterAccountsByStatus(accounts, "all", "ctrader").length, 1);
});

test("summarizeFilteredTrades computes win rate, net PnL, and average R-multiple", () => {
  assert.deepEqual(summarizeFilteredTrades([]), {
    count: 0,
    wins: 0,
    losses: 0,
    winRatePct: 0,
    netPnlUsd: 0,
    avgR: 0,
  });

  const summary = summarizeFilteredTrades([
    { netPnl: 1200, rMultiple: 2.0 },
    { netPnl: -400, rMultiple: -1.0 },
    { netPnl: 800, rMultiple: 1.5 },
  ]);
  assert.deepEqual(summary, {
    count: 3,
    wins: 2,
    losses: 1,
    winRatePct: 67,
    netPnlUsd: 1600,
    avgR: 0.83,
  });
});

test("filterNotifications and filterDocuments filter by category/kind and query", () => {
  const notifications = [
    { category: "news", read: false, title: "NFP Blackout", body: "USD event" },
    { category: "payout", read: true, title: "Payout Settled", body: "USDC arrived" },
  ];
  assert.equal(filterNotifications(notifications, "unread").length, 1);
  assert.equal(filterNotifications(notifications, "payout").length, 1);
  assert.equal(filterNotifications(notifications, "all", "nfp").length, 1);

  const docs = [
    { kind: "certificate", title: "Funded Cert", subtitle: "200K", refCode: "CERT-1" },
    { kind: "invoice", title: "Order Invoice", subtitle: "Stripe", refCode: "INV-2" },
  ];
  assert.equal(filterDocuments(docs, "certificate", "").length, 1);
  assert.equal(filterDocuments(docs, "all", "inv-2").length, 1);
});

test("resolveLatestTradeMonth finds the latest closed trade date dynamically", () => {
  const latest = resolveLatestTradeMonth([
    { closedAt: "2026-11-24T11:35:00Z" },
    { closedAt: "2026-12-01T09:19:00Z" },
    { closedAt: "2026-11-29T16:30:00Z" },
  ]);
  assert.deepEqual(latest, {
    year: 2026,
    month: 11,
    latestDayKey: "2026-12-01",
  });

  const fallback = resolveLatestTradeMonth([]);
  assert.deepEqual(fallback, {
    year: 2026,
    month: 10,
    latestDayKey: null,
  });
});

test("buildDashboardNextStepSummary produces clear guidance for breached, funded, eval, and competition accounts", async () => {
  const { buildDashboardNextStepSummary } = await import("./trader-flow-helpers");

  const breached = buildDashboardNextStepSummary({
    accountId: "ACC-61020",
    phase: "breached",
    status: "breached",
    profitTargetUsd: 0,
    remainingProfitUsd: 0,
    tradingDaysRemaining: 0,
    promotionEligible: false,
    withdrawableNetUsd: 0,
    payoutBlockers: [],
  });
  assert.equal(breached.tone, "danger");
  assert.equal(breached.actionHref, "/account-breach");

  const fundedReady = buildDashboardNextStepSummary({
    accountId: "ACC-90210",
    phase: "funded",
    status: "active",
    profitTargetUsd: 0,
    remainingProfitUsd: 0,
    tradingDaysRemaining: 0,
    promotionEligible: false,
    withdrawableNetUsd: 4800,
    payoutBlockers: [],
  });
  assert.equal(fundedReady.tone, "positive");
  assert.equal(fundedReady.label, "Ready for payout");
  assert.match(fundedReady.detail, /\$4,800\.00/);

  const fundedBlocked = buildDashboardNextStepSummary({
    accountId: "ACC-90210",
    phase: "funded",
    status: "active",
    profitTargetUsd: 0,
    remainingProfitUsd: 0,
    tradingDaysRemaining: 0,
    promotionEligible: false,
    withdrawableNetUsd: 1200,
    payoutBlockers: ["Close 2 open positions"],
  });
  assert.equal(fundedBlocked.label, "1 step before payout");
  assert.equal(fundedBlocked.actionHref, "/payout-eligibility");

  const evalInProgress = buildDashboardNextStepSummary({
    accountId: "ACC-77105",
    phase: "phase_1",
    status: "active",
    profitTargetUsd: 8000,
    remainingProfitUsd: 2450,
    tradingDaysRemaining: 1,
    promotionEligible: false,
    withdrawableNetUsd: 0,
    payoutBlockers: [],
  });
  assert.equal(evalInProgress.label, "Phase 1 in progress");
  assert.match(evalInProgress.detail, /\$2,450\.00 more profit and 1 more trading day/);

  const competition = buildDashboardNextStepSummary({
    accountId: "ACC-COMP",
    phase: "competition",
    status: "active",
    profitTargetUsd: 0,
    remainingProfitUsd: 0,
    tradingDaysRemaining: 0,
    promotionEligible: false,
    withdrawableNetUsd: 0,
    payoutBlockers: [],
    competitionRank: 8,
    prizeSpotsPaid: 25,
  });
  assert.equal(competition.tone, "positive");
  assert.match(competition.detail, /#8/);
});

