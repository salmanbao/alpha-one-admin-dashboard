import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RISK_APPETITE,
  buildRiskOverviewCsvRows,
  computeRiskOverviewAnalytics,
} from "./risk-overview-logic";
import type {
  Breach,
  Position,
  TradingAccount,
} from "@/lib/platform/mock-data";

const REF_NOW = Date.parse("2026-12-20T12:00:00Z");

const SAMPLE_BREACHES: Breach[] = [
  {
    id: "br-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    accountId: "a1",
    type: "daily-drawdown",
    rule: "Daily DD 5%",
    triggeredAt: "2026-12-01T10:00:00Z", // stale (>7d)
    severity: "critical",
    status: "open",
  },
  {
    id: "br-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob",
    accountId: "a2",
    type: "max-drawdown",
    rule: "Max DD 10%",
    triggeredAt: "2026-12-19T10:00:00Z",
    severity: "critical",
    status: "open",
  },
  {
    id: "br-3",
    tenantId: "t1",
    traderId: "tr-3",
    traderName: "Carol",
    accountId: "a3",
    type: "time-limit",
    rule: "Time limit",
    triggeredAt: "2026-12-19T12:00:00Z",
    severity: "warning",
    status: "open",
  },
  {
    id: "br-4",
    tenantId: "t1",
    traderId: "tr-4",
    traderName: "Dave",
    accountId: "a4",
    type: "daily-drawdown",
    rule: "Daily DD 5%",
    triggeredAt: "2026-12-10T10:00:00Z",
    severity: "warning",
    status: "resolved",
  },
];

const SAMPLE_ACCOUNTS: TradingAccount[] = [
  {
    id: "a1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    login: "1001",
    platform: "MT5",
    type: "challenge",
    phase: "phase-1",
    balance: 100_000,
    equity: 99_500, // 0.5% DD (not >=3%)
    leverage: "1:100",
    currency: "USD",
    status: "breached",
    createdAt: "2026-11-01T00:00:00Z",
  },
  {
    id: "a2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob",
    login: "1002",
    platform: "MT5",
    type: "challenge",
    phase: "phase-2",
    balance: 100_000,
    equity: 102_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-11-01T00:00:00Z",
  },
  {
    id: "a3",
    tenantId: "t1",
    traderId: "tr-3",
    traderName: "Carol",
    login: "1003",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 200_000,
    equity: 192_000, // 4% DD (>=3%)
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-11-01T00:00:00Z",
  },
];

const SAMPLE_POSITIONS: Position[] = [
  {
    id: "p1",
    tenantId: "t1",
    accountId: "a3",
    traderId: "tr-3",
    symbol: "EURUSD",
    side: "buy",
    volume: 10,
    entryPrice: 1.08,
    currentPrice: 1.085,
    pnl: -1500,
    pnlPct: -0.75,
    swap: 0,
    openedAt: "2026-12-20T09:00:00Z",
  },
  {
    id: "p2",
    tenantId: "t1",
    accountId: "a2",
    traderId: "tr-2",
    symbol: "XAUUSD",
    side: "sell",
    volume: 2,
    entryPrice: 2650,
    currentPrice: 2660,
    pnl: -2000,
    pnlPct: -2.0,
    swap: 0,
    openedAt: "2026-12-20T10:00:00Z",
  },
];

describe("risk-overview-logic", () => {
  it("computes accurate unescalated critical count, stale count, and zero fake under-buffer fallback", () => {
    const analytics = computeRiskOverviewAnalytics({
      breaches: SAMPLE_BREACHES,
      accounts: [SAMPLE_ACCOUNTS[0]], // only 0.5% DD
      positions: SAMPLE_POSITIONS,
      escalatedBreachIds: new Set(["br-1"]),
      appetite: DEFAULT_RISK_APPETITE,
      referenceNowMs: REF_NOW,
    });

    assert.equal(analytics.openBreachesCount, 3);
    assert.equal(analytics.openCriticalCount, 2);
    assert.equal(analytics.unescalatedCriticalCount, 1);
    assert.equal(analytics.staleOpenBreachesCount, 1);
    assert.equal(analytics.underBufferCount, 0);
    assert.equal(analytics.resolvedCount, 1);
    assert.equal(analytics.riskLoadIndex, 43); // 2*18 + 1*7
  });

  it("computes phase risk breakdown, symbol concentration skew, and KRI evaluation", () => {
    const analytics = computeRiskOverviewAnalytics({
      breaches: SAMPLE_BREACHES,
      accounts: SAMPLE_ACCOUNTS,
      positions: SAMPLE_POSITIONS,
      escalatedBreachIds: new Set(),
      appetite: {
        ...DEFAULT_RISK_APPETITE,
        maxOpenCriticalBreaches: 2,
        maxSingleSymbolConcentrationPct: 40,
      },
      referenceNowMs: REF_NOW,
    });

    const p1 = analytics.phaseBreakdown.find((p) => p.phase === "phase-1")!;
    assert.equal(p1.breachedAccounts, 1);
    assert.equal(p1.breachRatePct, 100);

    const funded = analytics.phaseBreakdown.find((p) => p.phase === "funded")!;
    assert.equal(funded.activeAccounts, 1);
    assert.equal(funded.drawdownAccounts, 1);

    assert.equal(analytics.topSymbol, "EURUSD");
    assert.equal(analytics.symbolConcentration[0].skew, "bullish");
    assert.equal(analytics.symbolConcentration[1].skew, "bearish");

    const critKri = analytics.kris.find((k) => k.id === "critical-breaches")!;
    assert.equal(critKri.status, "breached");

    const concKri = analytics.kris.find((k) => k.id === "symbol-concentration")!;
    assert.equal(concKri.status, "breached");

    const staleKri = analytics.kris.find((k) => k.id === "stale-breaches")!;
    assert.equal(staleKri.status, "breached");
    assert.ok(analytics.breachedKriCount >= 3);
  });

  it("builds executive CSV snapshot rows across all sections", () => {
    const analytics = computeRiskOverviewAnalytics({
      breaches: SAMPLE_BREACHES,
      accounts: SAMPLE_ACCOUNTS,
      positions: SAMPLE_POSITIONS,
      escalatedBreachIds: new Set(),
      appetite: DEFAULT_RISK_APPETITE,
      referenceNowMs: REF_NOW,
    });
    const rows = buildRiskOverviewCsvRows(
      analytics,
      SAMPLE_BREACHES,
      DEFAULT_RISK_APPETITE,
    );
    const sections = new Set(rows.map((r) => r.section));
    assert.ok(sections.has("Summary"));
    assert.ok(sections.has("KRI"));
    assert.ok(sections.has("Phase Risk"));
    assert.ok(sections.has("Symbol Concentration"));
    assert.ok(sections.has("Open Breach"));
  });
});
