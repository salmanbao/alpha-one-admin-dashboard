import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Position, TradingAccount } from "../../lib/platform/mock-data";
import {
  DEFAULT_INVERSE_DETECTION_POLICY,
  buildInverseEventsCsvRows,
  buildInverseTradingEventsReport,
  computeVolumeOffsetPct,
  deriveHedgeTypology,
  filterAndSortInverseEvents,
  validateInverseDispositionReason,
  validateInversePolicy,
  validateManualInverseEvent,
} from "./inverse-trading-events-logic";

function makeAccount(
  id: string,
  traderId: string,
  phase: TradingAccount["phase"] = "funded",
): TradingAccount {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: `Trader ${traderId}`,
    login: `MT5-${id}`,
    platform: "MT5",
    type: phase === "funded" ? "funded" : "challenge",
    phase,
    balance: 100_000,
    equity: 100_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-11-01T00:00:00.000Z",
  };
}

function makePos(
  id: string,
  accountId: string,
  traderId: string,
  symbol: string,
  side: "buy" | "sell",
  volume = 1,
  pnl = 500,
): Position {
  return {
    id,
    tenantId: "tenant-alpha",
    accountId,
    traderId,
    symbol,
    side,
    volume,
    entryPrice: 1.08,
    currentPrice: 1.085,
    pnl,
    pnlPct: 0.5,
    swap: 0,
    openedAt: "2026-12-15T10:00:00.000Z",
  };
}

describe("inverse-trading-events-logic", () => {
  it("pairs Buy/Sell positions strictly by exact same symbol and distinct accounts", () => {
    const accounts = [
      makeAccount("a1", "t1", "funded"),
      makeAccount("a2", "t1", "funded"), // same trader, distinct funded account
      makeAccount("a3", "t3", "phase-1"),
    ];
    const positions = [
      makePos("p1", "a1", "t1", "EURUSD", "buy", 2, 1_400),
      makePos("p2", "a1", "t1", "EURUSD", "sell", 2, -1_300), // same account -> must NOT pair!
      makePos("p3", "a3", "t3", "GBPUSD", "sell", 2, -500), // wrong symbol -> must NOT pair!
      makePos("p4", "a2", "t1", "EURUSD", "sell", 1.9, -1_250),
    ];

    const report = buildInverseTradingEventsReport({
      tenantId: "tenant-alpha",
      positions,
      accounts,
      clusters: [{ id: "CL-1", traderIds: ["t1"], status: "escalated" }],
      policy: DEFAULT_INVERSE_DETECTION_POLICY,
    });

    assert.equal(report.events.length, 1);
    const ev = report.events[0];
    assert.equal(ev.symbol, "EURUSD");
    assert.notEqual(ev.accountId1, ev.accountId2);
    assert.equal(ev.typology, "funded_extraction");
    assert.equal(ev.scope, "same_trader");
    assert.equal(ev.volumeOffsetPct, 95);
    assert.equal(ev.winningSide, "buy");
    assert.equal(ev.winningLegPnlUsd, 1_400);
    assert.equal(ev.netSpreadPnlUsd, 150);
    assert.equal(ev.confidenceTier, "critical");
  });

  it("derives typology, volume offset, manual events, dispositions, and CSV export", () => {
    assert.equal(deriveHedgeTypology("funded", "funded"), "funded_extraction");
    assert.equal(deriveHedgeTypology("funded", "phase-1"), "cross_phase_arb");
    assert.equal(deriveHedgeTypology("phase-1", "phase-2"), "eval_pass_guarantee");
    assert.equal(computeVolumeOffsetPct(2, 1), 50);

    const accounts = [
      makeAccount("a1", "t1", "funded"),
      makeAccount("a2", "t2", "phase-1"),
    ];
    const positions = [
      makePos("b1", "a1", "t1", "XAUUSD", "buy", 1, 900),
      makePos("s1", "a2", "t2", "XAUUSD", "sell", 1, -850),
    ];

    const report = buildInverseTradingEventsReport({
      tenantId: "tenant-alpha",
      positions,
      accounts,
      clusters: [],
      manualEvents: [
        {
          id: "ite-manual-1",
          tenantId: "tenant-alpha",
          buyPositionId: "b1",
          sellPositionId: "s1",
          openTimeDeltaSec: 2,
          closeTimeDeltaSec: 4,
          sharedIpDetected: true,
          reasons: "Confirmed cross-phase arbitrage hedge",
          expired: false,
          createdAt: "2026-12-20T00:00:00.000Z",
        },
      ],
      dispositionsByEventId: {
        "ite-manual-1": {
          status: "confirmed_hedge",
          reason: "Verified matched XAUUSD opposite legs",
          actor: "sarah",
          atIso: "2026-12-21T00:00:00.000Z",
          enforcement: "fail_both",
          escalatedCaseId: "RC-7712",
        },
      },
      policy: DEFAULT_INVERSE_DETECTION_POLICY,
    });

    assert.equal(report.confirmedHedgeCount, 1);
    assert.equal(report.fundedArbitrageCount, 2);

    const filtered = filterAndSortInverseEvents(report.events, {
      search: "",
      symbol: "all",
      dateRange: "all",
      typology: "cross_phase_arb",
      scope: "all",
      status: "confirmed_hedge",
      sortKey: "winning_leg",
    });
    assert.equal(filtered.length, 1);

    const csv = buildInverseEventsCsvRows(filtered);
    assert.equal(csv[0].enforcement, "fail_both");
    assert.equal(csv[0].escalatedCaseId, "RC-7712");

    assert.ok(validateManualInverseEvent({ buyPositionId: "b1", sellPositionId: "s1", buyAccountId: "a1", sellAccountId: "a1", buySymbol: "XAUUSD", sellSymbol: "XAUUSD", reasons: "valid rationale" }) !== null);
    assert.ok(validateManualInverseEvent({ buyPositionId: "b1", sellPositionId: "s1", buyAccountId: "a1", sellAccountId: "a2", buySymbol: "XAUUSD", sellSymbol: "EURUSD", reasons: "valid rationale" }) !== null);
    assert.equal(validateManualInverseEvent({ buyPositionId: "b1", sellPositionId: "s1", buyAccountId: "a1", sellAccountId: "a2", buySymbol: "XAUUSD", sellSymbol: "XAUUSD", reasons: "valid hedge rationale" }), null);
    assert.ok(validateInverseDispositionReason("bad") !== null);
    assert.ok(validateInversePolicy({ ...DEFAULT_INVERSE_DETECTION_POLICY, minVolumeOffsetPct: 5 }) !== null);
  });
});
