import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Position, TradingAccount } from "../../lib/platform/mock-data";
import {
  DEFAULT_COPY_DETECTION_POLICY,
  buildCopyEventsCsvRows,
  buildCopyTradingEventsReport,
  computeCopyConfidence,
  filterAndSortCopyEvents,
  validateCopyDispositionReason,
  validateCopyPolicy,
  validateManualCopyEvent,
} from "./copy-trading-events-logic";

function makeAccount(id: string, traderId: string, balance = 100_000): TradingAccount {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: `Trader ${traderId}`,
    login: `MT5-${id}`,
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance,
    equity: balance,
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
  pnl = 400,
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
    currentPrice: 1.084,
    pnl,
    pnlPct: 0.4,
    swap: 0,
    openedAt: "2026-12-15T10:00:00.000Z",
  };
}

describe("copy-trading-events-logic", () => {
  it("pairs strictly distinct accounts with identical symbol and direction", () => {
    const accounts = [
      makeAccount("a1", "t1"),
      makeAccount("a2", "t2"),
      makeAccount("a3", "t3"),
    ];
    const positions = [
      makePos("p1", "a1", "t1", "EURUSD", "buy", 1, 500),
      makePos("p2", "a1", "t1", "EURUSD", "buy", 1, 200), // same account as p1 — must NOT pair!
      makePos("p3", "a2", "t2", "EURUSD", "buy", 1, 450),
      makePos("p4", "a3", "t3", "EURUSD", "sell", 1, -300), // opposite side — must NOT pair!
    ];

    const report = buildCopyTradingEventsReport({
      tenantId: "tenant-alpha",
      positions,
      accounts,
      clusters: [{ id: "CL-1", traderIds: ["t1", "t2"], status: "escalated" }],
      policy: DEFAULT_COPY_DETECTION_POLICY,
    });

    assert.equal(report.events.length, 1);
    const ev = report.events[0];
    assert.notEqual(ev.accountId1, ev.accountId2);
    assert.equal(ev.side, "buy");
    assert.equal(ev.scope, "third_party");
    assert.equal(ev.clusterOverlapCount, 1);
    assert.equal(ev.confidenceTier, "critical");
  });

  it("caps same-trader mirror score when allowSameTraderCopy is enabled", () => {
    const high = computeCopyConfidence({
      openTimeDeltaMs: 300,
      lotRatioParityPct: 100,
      scope: "third_party",
      sharedIpDetected: true,
      clusterOverlapCount: 1,
      policy: DEFAULT_COPY_DETECTION_POLICY,
    });
    const selfCopy = computeCopyConfidence({
      openTimeDeltaMs: 300,
      lotRatioParityPct: 100,
      scope: "same_trader",
      sharedIpDetected: true,
      clusterOverlapCount: 0,
      policy: DEFAULT_COPY_DETECTION_POLICY,
    });

    assert.equal(high.tier, "critical");
    assert.equal(high.eaCopierSuspected, true);
    assert.ok(selfCopy.score <= 55);
    assert.notEqual(selfCopy.tier, "critical");
  });

  it("merges manual events and dispositions accurately into KPIs and CSV export", () => {
    const accounts = [makeAccount("a1", "t1"), makeAccount("a2", "t2")];
    const positions = [
      makePos("p1", "a1", "t1", "XAUUSD", "buy", 2, 1200),
      makePos("p2", "a2", "t2", "XAUUSD", "buy", 2, 1100),
    ];

    const report = buildCopyTradingEventsReport({
      tenantId: "tenant-alpha",
      positions,
      accounts,
      clusters: [],
      manualEvents: [
        {
          id: "cte-manual-1",
          tenantId: "tenant-alpha",
          position1Id: "p1",
          position2Id: "p2",
          openTimeDeltaMs: 250,
          closeTimeDeltaSec: 2,
          sharedIpDetected: true,
          reasons: "Confirmed Telegram signal copier",
          expired: false,
          createdAt: "2026-12-20T00:00:00.000Z",
        },
      ],
      dispositionsByEventId: {
        "cte-manual-1": {
          status: "confirmed_fraud",
          reason: "Sub-second EA mirror across unrelated KYC identities",
          actor: "sarah",
          atIso: "2026-12-21T00:00:00.000Z",
          escalatedCaseId: "RC-5501",
        },
      },
      policy: DEFAULT_COPY_DETECTION_POLICY,
    });

    const manual = report.events.find((e) => e.id === "cte-manual-1")!;
    assert.equal(manual.isManual, true);
    assert.equal(manual.status, "confirmed_fraud");
    assert.equal(report.confirmedFraudCount, 1);

    const fraudOnly = filterAndSortCopyEvents(report.events, {
      search: "",
      symbol: "all",
      dateRange: "all",
      scope: "all",
      status: "confirmed_fraud",
      tier: "all",
      sortKey: "confidence",
    });
    assert.equal(fraudOnly.length, 1);

    const csv = buildCopyEventsCsvRows(fraudOnly);
    assert.equal(csv[0].status, "confirmed_fraud");
    assert.equal(csv[0].escalatedCaseId, "RC-5501");

    assert.ok(validateManualCopyEvent({ position1Id: "p1", position2Id: "p1", reasons: "valid reason" }) !== null);
    assert.ok(validateManualCopyEvent({ position1Id: "p1", position2Id: "p2", accountId1: "a1", accountId2: "a1", reasons: "valid reason" }) !== null);
    assert.equal(validateManualCopyEvent({ position1Id: "p1", position2Id: "p2", accountId1: "a1", accountId2: "a2", reasons: "valid copy evidence" }), null);
    assert.ok(validateCopyDispositionReason("short") !== null);
    assert.ok(validateCopyPolicy({ ...DEFAULT_COPY_DETECTION_POLICY, eaCopierMsThreshold: 10 }) !== null);
  });
});
