import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Position, TradingAccount } from "../../lib/platform/mock-data";
import {
  DEFAULT_ANALYSIS_POLICY,
  analyzeAccountPair,
  buildAccountForensicSummary,
  buildForensicProofCsvRows,
  validateAnalysisNote,
  validateAnalysisPolicy,
} from "./copy-trading-analysis-logic";

const BASE_MS = Date.parse("2026-12-20T12:00:00.000Z");
const atSec = (s: number) => new Date(BASE_MS + s * 1_000).toISOString();

function makeAccount(id: string, traderId: string, login: string, balance = 100_000): TradingAccount {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: `Trader ${traderId}`,
    login,
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance,
    equity: balance,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: atSec(-86_400),
  };
}

function makePos(
  id: string,
  accountId: string,
  traderId: string,
  symbol: string,
  side: "buy" | "sell",
  offsetSec: number,
  volume = 1,
): Position {
  return {
    id,
    tenantId: "tenant-alpha",
    accountId,
    traderId,
    symbol,
    side,
    volume,
    entryPrice: 1.085,
    currentPrice: 1.088,
    pnl: 300,
    pnlPct: 0.3,
    swap: 0,
    openedAt: atSec(offsetSec),
  };
}

describe("copy-trading-analysis-logic", () => {
  it("detects likely_copy with real open deltas, master/slave leadership, and lot parity", () => {
    const accounts = [
      makeAccount("a1", "t1", "1001", 100_000),
      makeAccount("a2", "t2", "1002", 50_000),
    ];
    const positions = [
      makePos("p1", "a1", "t1", "EURUSD", "buy", 0, 2),
      makePos("p2", "a1", "t1", "XAUUSD", "sell", 100, 1),
      makePos("p3", "a2", "t2", "EURUSD", "buy", 4, 1), // 4s after a1, exact 1:2 balance ratio!
      makePos("p4", "a2", "t2", "XAUUSD", "sell", 106, 0.5), // 6s after a1, exact 1:2 ratio!
    ];

    const s1 = buildAccountForensicSummary({
      login: "1001",
      accounts,
      positions,
      traders: [],
      breaches: [],
      amlAlerts: [],
      range: "all",
      referenceNowMs: BASE_MS + 1_000_000,
    });
    const s2 = buildAccountForensicSummary({
      login: "1002",
      accounts,
      positions,
      traders: [],
      breaches: [],
      amlAlerts: [],
      range: "all",
      referenceNowMs: BASE_MS + 1_000_000,
    });

    const report = analyzeAccountPair({
      summary1: s1,
      summary2: s2,
      clusters: [],
      policy: DEFAULT_ANALYSIS_POLICY,
    });

    assert.equal(report.verdict, "likely_copy");
    assert.equal(report.sameDirectionCount, 2);
    assert.equal(report.oppositeDirectionCount, 0);
    assert.equal(report.copyCorrelationPct, 100);
    assert.equal(report.avgOpenDeltaSec, 5); // (4 + 6) / 2 = exact 5s!
    assert.equal(report.lotParityAvgPct, 100);
    assert.equal(report.leaderAttribution, "account1_master");
    assert.equal(report.account1LeadPct, 100);

    const csv = buildForensicProofCsvRows(report);
    assert.equal(csv.length, 2);
    assert.equal(csv[0].relation, "same_direction");
  });

  it("classifies opposite-direction synchronized trades as likely_inverse instead of copy", () => {
    const accounts = [
      makeAccount("a1", "t1", "2001"),
      makeAccount("a2", "t2", "2002"),
    ];
    const positions = [
      makePos("p1", "a1", "t1", "EURUSD", "buy", 0, 1),
      makePos("p2", "a2", "t2", "EURUSD", "sell", 3, 1),
    ];

    const s1 = buildAccountForensicSummary({
      login: "2001",
      accounts,
      positions,
      traders: [],
      breaches: [],
      amlAlerts: [],
      range: "all",
      referenceNowMs: BASE_MS + 10_000,
    });
    const s2 = buildAccountForensicSummary({
      login: "2002",
      accounts,
      positions,
      traders: [],
      breaches: [],
      amlAlerts: [],
      range: "all",
      referenceNowMs: BASE_MS + 10_000,
    });

    const report = analyzeAccountPair({
      summary1: s1,
      summary2: s2,
      clusters: [],
      policy: DEFAULT_ANALYSIS_POLICY,
    });

    assert.equal(report.verdict, "likely_inverse");
    assert.equal(report.inverseCorrelationPct, 100);
    assert.equal(report.copyCorrelationPct, 0);
  });

  it("classifies non-overlapping symbols as independent and validates inputs", () => {
    const accounts = [
      makeAccount("a1", "t1", "3001"),
      makeAccount("a2", "t2", "3002"),
    ];
    const positions = [
      makePos("p1", "a1", "t1", "EURUSD", "buy", 0, 1),
      makePos("p2", "a2", "t2", "BTCUSD", "sell", 500, 1),
    ];

    const s1 = buildAccountForensicSummary({
      login: "3001",
      accounts,
      positions,
      traders: [],
      breaches: [],
      amlAlerts: [],
      range: "all",
      referenceNowMs: BASE_MS + 10_000,
    });
    const s2 = buildAccountForensicSummary({
      login: "3002",
      accounts,
      positions,
      traders: [],
      breaches: [],
      amlAlerts: [],
      range: "all",
      referenceNowMs: BASE_MS + 10_000,
    });

    const report = analyzeAccountPair({
      summary1: s1,
      summary2: s2,
      clusters: [],
      policy: DEFAULT_ANALYSIS_POLICY,
    });

    assert.equal(report.verdict, "independent");
    assert.equal(report.matchedPairs.length, 0);
    assert.ok(validateAnalysisNote("short") !== null);
    assert.equal(validateAnalysisNote("Verified independent strategies"), null);
    assert.ok(validateAnalysisPolicy({ ...DEFAULT_ANALYSIS_POLICY, likelyCorrelationPct: 10 }) !== null);
    assert.equal(validateAnalysisPolicy(DEFAULT_ANALYSIS_POLICY), null);
  });
});
