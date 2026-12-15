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

  const quotes = [
    { symbol: "EURUSD", session: "London / NY" },
    { symbol: "XAUUSD", session: "Global Metals" },
    { symbol: "NAS100", session: "New York" },
    { symbol: "BTCUSD", session: "24/7 Crypto" },
  ];
  assert.equal(filterMarketQuotes(quotes, "Metals", "").length, 1);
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
