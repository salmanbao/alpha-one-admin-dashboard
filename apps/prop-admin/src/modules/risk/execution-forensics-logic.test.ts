import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_FORENSIC_POLICY,
  analyzeExecutionForensics,
  buildForensicEvidencePacketText,
  buildForensicProofCsvRows,
  validateForensicAction,
} from "./execution-forensics-logic";
import type {
  ExecutionForensicCase,
  NewsEmbargoEvent,
} from "@/lib/platform/trader-desk-store";

const OFF_MARKET_CASE: ExecutionForensicCase = {
  id: "FOR-501",
  disputeRef: "DISP-2026-991",
  traderId: "TR-1022",
  traderName: "Darius Okafor",
  accountId: "ACC-81204",
  symbol: "XAUUSD",
  side: "BUY",
  lots: 3.0,
  orderType: "STOP_LOSS",
  serverCluster: "MT5-LD4-02",
  timestampMsUtc: "2026-12-17T13:30:00.412Z",
  requestedPrice: 2644.5,
  executedPrice: 2645.18,
  lpReferencePrice: 2644.62,
  pipSize: 0.1,
  pipValuePerLotUsd: 10,
  stoppedOut: true,
  status: "open",
  ticks: [
    { offsetMs: -400, bid: 2644.32, ask: 2644.44, lpMid: 2644.38 },
    { offsetMs: -250, bid: 2644.38, ask: 2644.52, lpMid: 2644.45 },
    { offsetMs: -100, bid: 2644.42, ask: 2644.58, lpMid: 2644.51 },
    { offsetMs: 0, bid: 2644.48, ask: 2645.18, lpMid: 2644.62 },
    { offsetMs: 120, bid: 2644.52, ask: 2644.72, lpMid: 2644.60 },
    { offsetMs: 280, bid: 2644.46, ask: 2644.62, lpMid: 2644.54 },
  ],
};

const FAIR_NEWS_CASE: ExecutionForensicCase = {
  id: "FOR-502",
  disputeRef: "DISP-2026-994",
  traderId: "TR-1071",
  traderName: "Sofia Lindqvist",
  accountId: "ACC-93112",
  symbol: "EURUSD",
  side: "SELL",
  lots: 5.0,
  orderType: "MARKET_ENTRY",
  serverCluster: "cTrader-NY4-01",
  timestampMsUtc: "2026-12-17T13:30:40.000Z",
  requestedPrice: 1.0542,
  executedPrice: 1.05408,
  lpReferencePrice: 1.05414,
  pipSize: 0.0001,
  pipValuePerLotUsd: 10,
  stoppedOut: false,
  status: "open",
  ticks: [
    { offsetMs: -300, bid: 1.05422, ask: 1.05426, lpMid: 1.05424 },
    { offsetMs: -150, bid: 1.05419, ask: 1.05424, lpMid: 1.05421 },
    { offsetMs: 0, bid: 1.05408, ask: 1.05414, lpMid: 1.05411 },
    { offsetMs: 150, bid: 1.05412, ask: 1.05419, lpMid: 1.05415 },
    { offsetMs: 300, bid: 1.05415, ask: 1.05421, lpMid: 1.05418 },
  ],
};

const LATENCY_ARB_CASE: ExecutionForensicCase = {
  id: "FOR-509",
  disputeRef: "DISP-2026-999",
  traderId: "TR-2001",
  traderName: "Arb Hunter",
  accountId: "ACC-55010",
  symbol: "EURUSD",
  side: "BUY",
  lots: 4.0,
  orderType: "MARKET_ENTRY",
  serverCluster: "MT5-NY4-01",
  timestampMsUtc: "2026-12-17T16:00:00.000Z",
  requestedPrice: 1.06,
  executedPrice: 1.06,
  lpReferencePrice: 1.06,
  pipSize: 0.0001,
  pipValuePerLotUsd: 10,
  stoppedOut: false,
  status: "open",
  ticks: [
    { offsetMs: -200, bid: 1.05998, ask: 1.06002, lpMid: 1.06 },
    { offsetMs: 0, bid: 1.05998, ask: 1.06002, lpMid: 1.06 },
    { offsetMs: 250, bid: 1.06024, ask: 1.06028, lpMid: 1.06026 },
  ],
};

const NEWS_EVENTS: NewsEmbargoEvent[] = [
  {
    id: "NEWS-CPI",
    title: "US Core CPI (MoM)",
    currency: "USD",
    impact: "high",
    scheduledUtc: "2026-12-17T13:30:00.000Z",
    windowMinutes: 2,
    enforcement: "auto_deduct",
    affectedTiers: ["All"],
    preNewsLeverageDrop: true,
    reducedLeverage: "1:10",
    active: true,
  },
];

describe("execution-forensics-logic", () => {
  it("classifies off-market bridge spike with exact LP deviation, spread expansion, and refund", () => {
    const analysis = analyzeExecutionForensics(
      OFF_MARKET_CASE,
      DEFAULT_FORENSIC_POLICY,
      NEWS_EVENTS,
    );

    assert.equal(analysis.slippagePips, 6.8);
    assert.equal(analysis.lpDeviationPips, 5.6);
    assert.equal(analysis.lpVerifiedFair, false);
    assert.equal(analysis.spreadSpikeDetected, true);
    assert.ok(analysis.spreadExpansionRatio >= 4);
    assert.equal(analysis.classification, "off_market_spike");
    // excess = 5.6 - 0.5 = 5.1p * $10/pip * 3 lots = $153
    assert.equal(analysis.recommendedRefundUsd, 153);
    assert.equal(analysis.matchedNews?.eventId, "NEWS-CPI");
    assert.equal(analysis.tickRows.find((r) => r.isExecutionTick)?.isSpreadSpike, true);
  });

  it("classifies fair fill inside red-folder news window as news_volatility", () => {
    const analysis = analyzeExecutionForensics(
      FAIR_NEWS_CASE,
      DEFAULT_FORENSIC_POLICY,
      NEWS_EVENTS,
    );

    assert.equal(analysis.lpVerifiedFair, true);
    assert.equal(analysis.recommendedRefundUsd, 0);
    assert.equal(analysis.matchedNews?.eventId, "NEWS-CPI");
    assert.equal(analysis.classification, "news_volatility");
  });

  it("classifies fair fill with no nearby news as fair_market_fill", () => {
    const analysis = analyzeExecutionForensics(
      FAIR_NEWS_CASE,
      DEFAULT_FORENSIC_POLICY,
      [],
    );

    assert.equal(analysis.matchedNews, null);
    assert.equal(analysis.classification, "fair_market_fill");
  });

  it("detects toxic latency arbitrage from positive post-fill markout", () => {
    const analysis = analyzeExecutionForensics(
      LATENCY_ARB_CASE,
      DEFAULT_FORENSIC_POLICY,
      [],
    );

    assert.equal(analysis.lpVerifiedFair, true);
    assert.equal(analysis.postFillMarkoutPips, 2.6);
    assert.equal(analysis.latencyArbSuspected, true);
    assert.equal(analysis.classification, "toxic_latency_arb");
    assert.equal(analysis.postFillMarkoutUsd, 104);
  });

  it("produces deterministic per-account hold-time buckets that sum to 100%", () => {
    const a1 = analyzeExecutionForensics(OFF_MARKET_CASE, DEFAULT_FORENSIC_POLICY, []);
    const a2 = analyzeExecutionForensics(FAIR_NEWS_CASE, DEFAULT_FORENSIC_POLICY, []);

    const sum1 = a1.holdTimeBuckets.reduce((s, b) => s + b.pct, 0);
    const sum2 = a2.holdTimeBuckets.reduce((s, b) => s + b.pct, 0);
    assert.equal(sum1, 100);
    assert.equal(sum2, 100);
    assert.notDeepEqual(a1.holdTimeBuckets, a2.holdTimeBuckets);
  });

  it("validates mandatory rationale and positive amount in validateForensicAction", () => {
    assert.ok(validateForensicAction({ action: "rejected_fair_fill", rationale: "short" }));
    assert.ok(
      validateForensicAction({
        action: "refund_approved",
        rationale: "Valid LP deviation explanation",
        amountUsd: 0,
      }),
    );
    assert.equal(
      validateForensicAction({
        action: "toxic_deduction",
        rationale: "Confirmed latency arb fill against stale quote",
        amountUsd: 420,
      }),
      null,
    );
  });

  it("builds forensic proof packet text and enriched CSV rows", () => {
    const analysis = analyzeExecutionForensics(
      OFF_MARKET_CASE,
      DEFAULT_FORENSIC_POLICY,
      NEWS_EVENTS,
    );
    const packet = buildForensicEvidencePacketText(
      OFF_MARKET_CASE,
      analysis,
      "XAUUSD",
      "USD",
    );
    assert.ok(packet.includes("DISP-2026-991"));
    assert.ok(packet.includes("OFF-MARKET SPIKE"));
    assert.ok(packet.includes("US Core CPI (MoM)"));

    const rows = buildForensicProofCsvRows(OFF_MARKET_CASE, analysis, "XAUUSD");
    assert.equal(rows.length, OFF_MARKET_CASE.ticks.length);
    assert.equal(rows[3].isSpreadSpike, "YES");
    assert.equal(rows[0].classification, "off_market_spike");
    assert.equal(rows[0].matchedNews, "US Core CPI (MoM)");
  });
});
