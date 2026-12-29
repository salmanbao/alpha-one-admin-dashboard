import test from "node:test";
import assert from "node:assert/strict";
import type { Position, TradingAccount } from "@/lib/platform/mock-data";
import {
  buildEnrichedPositions,
  computeAccountExposureSummaries,
  computePositionDeskMetrics,
  computePositionNotionalUsd,
  computeProtectiveBrackets,
  computeSymbolExposureMatrix,
  filterAndSortPositions,
  simulateBookShock,
  validatePartialClose,
  validatePositionAuditReason,
  validateSlTpModification,
  type PositionOpsSnapshot,
} from "./position-desk-logic";

const EMPTY_OPS: PositionOpsSnapshot = {
  closed: {},
  brackets: {},
  partialClosedLots: {},
  bookOverrides: {},
  riskFlags: {},
};

const NOW_MS = Date.parse("2026-12-29T12:00:00.000Z");

const SAMPLE_ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "tenant-alpha",
    traderId: "tr-1",
    traderName: "Elena Rostova",
    login: "MT5-100401",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100_000,
    equity: 96_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-11-01T00:00:00.000Z",
  },
  {
    id: "acc-2",
    tenantId: "tenant-alpha",
    traderId: "tr-2",
    traderName: "Marcus Vance",
    login: "MT5-100402",
    platform: "MT5",
    type: "challenge",
    phase: "phase-1",
    balance: 50_000,
    equity: 50_900,
    leverage: "1:50",
    currency: "USD",
    status: "active",
    createdAt: "2026-12-01T00:00:00.000Z",
  },
];

const SAMPLE_POSITIONS: Position[] = [
  {
    id: "pos-a",
    tenantId: "tenant-alpha",
    accountId: "acc-1",
    traderId: "tr-1",
    symbol: "XAUUSD",
    side: "buy",
    volume: 1.0,
    entryPrice: 2660,
    currentPrice: 2620,
    pnl: -4000,
    pnlPct: -1.5,
    swap: -12,
    openedAt: "2026-12-29T10:30:00.000Z", // 1.5h ago
  },
  {
    id: "pos-b",
    tenantId: "tenant-alpha",
    accountId: "acc-2",
    traderId: "tr-2",
    symbol: "XAUUSD",
    side: "sell",
    volume: 0.5,
    entryPrice: 2638,
    currentPrice: 2620,
    pnl: 900,
    pnlPct: 0.68,
    swap: 3,
    openedAt: "2026-12-29T10:45:00.000Z", // 15m after pos-a -> cross-account opposite hedge!
  },
  {
    id: "pos-c",
    tenantId: "tenant-alpha",
    accountId: "acc-2",
    traderId: "tr-2",
    symbol: "EURUSD",
    side: "buy",
    volume: 0.4,
    entryPrice: 1.08,
    currentPrice: 1.085,
    pnl: 200,
    pnlPct: 0.46,
    swap: -4,
    openedAt: "2026-12-27T08:00:00.000Z", // > 48h ago -> overnight
  },
];

test("computePositionNotionalUsd handles FX, JPY, Metals, Crypto, and Indices accurately", () => {
  assert.equal(computePositionNotionalUsd("EURUSD", 1.0, 1.085), 108_500);
  assert.equal(computePositionNotionalUsd("USDJPY", 0.5, 152.0), 50_000);
  assert.equal(computePositionNotionalUsd("XAUUSD", 1.0, 2620), 262_000);
  assert.equal(computePositionNotionalUsd("BTCUSD", 0.5, 68_000), 34_000);
  assert.equal(computePositionNotionalUsd("NAS100", 2.0, 18_000), 360_000);
});

test("validateSlTpModification enforces BUY/SELL directional boundaries and mandatory audit reason", () => {
  // Missing audit reason
  const noReason = validateSlTpModification({
    side: "buy",
    currentPrice: 1.085,
    slRaw: "1.0800",
    tpRaw: "1.0920",
    reason: "fix",
  });
  assert.equal(noReason.valid, false);

  // Inverted BUY stop loss (>= current)
  const badBuySl = validateSlTpModification({
    side: "buy",
    currentPrice: 1.085,
    slRaw: "1.0850",
    tpRaw: "1.0920",
    reason: "Enforcing mandatory stop-loss policy",
  });
  assert.equal(badBuySl.valid, false);

  // Inverted SELL take profit (>= current)
  const badSellTp = validateSlTpModification({
    side: "sell",
    currentPrice: 2620,
    slRaw: "2640",
    tpRaw: "2630",
    reason: "Desk risk intervention bracket",
  });
  assert.equal(badSellTp.valid, false);

  // Valid BUY brackets
  const validBuy = validateSlTpModification({
    side: "buy",
    currentPrice: 1.085,
    slRaw: "1.0800",
    tpRaw: "1.0940",
    reason: "Applying protective desk SL/TP",
  });
  assert.equal(validBuy.valid, true);
  assert.equal(validBuy.sl, 1.08);
  assert.equal(validBuy.tp, 1.094);
});

test("validatePartialClose rejects invalid lots or full-size partial close and computes remaining lots", () => {
  const fullAttempt = validatePartialClose({
    remainingVolume: 0.5,
    closeLots: 0.5,
    reason: "Reduce exposure ahead of CPI",
  });
  assert.equal(fullAttempt.valid, false);

  const shortReason = validatePartialClose({
    remainingVolume: 1.0,
    closeLots: 0.4,
    reason: "cut",
  });
  assert.equal(shortReason.valid, false);

  const valid = validatePartialClose({
    remainingVolume: 1.0,
    closeLots: 0.4,
    reason: "Scaling down 40% pre-FOMC volatility",
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.closeLots, 0.4);
  assert.equal(valid.newRemaining, 0.6);
});

test("buildEnrichedPositions detects Near Daily DD, Cross-Account Hedging, Overnight hold, and partial closes", () => {
  const ops: PositionOpsSnapshot = {
    ...EMPTY_OPS,
    brackets: {
      "pos-a": { sl: "", tp: "2700", updatedAt: "2026-12-29T11:00:00.000Z" },
    },
    partialClosedLots: {
      "pos-b": 0.2,
    },
    riskFlags: {
      "pos-a": {
        reason: "Escalated for correlated news hedge review",
        flaggedAt: "2026-12-29T11:30:00.000Z",
        actor: "Risk Desk",
      },
    },
  };

  const enriched = buildEnrichedPositions(SAMPLE_POSITIONS, SAMPLE_ACCOUNTS, ops, NOW_MS);
  assert.equal(enriched.length, 3);

  const posA = enriched.find((r) => r.position.id === "pos-a")!;
  assert.equal(posA.hasStopLoss, false);
  assert.equal(posA.dailyDdUsagePct, 80); // -$4,000 on 5% ($5,000) daily limit = 80%
  assert.ok(posA.signals.includes("near-dd"));
  assert.ok(posA.signals.includes("no-sl"));
  assert.ok(posA.signals.includes("cross-hedge"));
  assert.equal(posA.riskTier, "critical");
  assert.equal(posA.book, "A-Book"); // Funded + high notional ($262k)
  assert.equal(posA.flagged, true);

  const posB = enriched.find((r) => r.position.id === "pos-b")!;
  assert.equal(posB.remainingVolume, 0.3); // 0.5 - 0.2 partial close
  assert.equal(posB.effectivePnl, 540); // 900 * (0.3 / 0.5)
  assert.ok(posB.signals.includes("cross-hedge"));
  assert.deepEqual(posB.hedgeCounterparts, ["MT5-100401"]);

  const posC = enriched.find((r) => r.position.id === "pos-c")!;
  assert.ok(posC.signals.includes("overnight"));
});

test("computeSymbolExposureMatrix and computePositionDeskMetrics aggregate net delta and book split", () => {
  const enriched = buildEnrichedPositions(SAMPLE_POSITIONS, SAMPLE_ACCOUNTS, EMPTY_OPS, NOW_MS);
  const matrix = computeSymbolExposureMatrix(enriched);

  assert.equal(matrix.length, 2);
  const xau = matrix[0];
  assert.equal(xau.symbol, "XAUUSD");
  assert.equal(xau.assetClass, "Metals");
  assert.equal(xau.longLots, 1.0);
  assert.equal(xau.shortLots, 0.5);
  assert.equal(xau.netLots, 0.5);
  assert.equal(xau.directionalBias, "Long");
  assert.equal(xau.hasCrossHedge, true);

  const metrics = computePositionDeskMetrics(enriched);
  assert.equal(metrics.openCount, 3);
  assert.equal(metrics.activeSymbols, 2);
  assert.equal(metrics.activeAccounts, 2);
  assert.equal(metrics.netFloatingPnlUsd, -2900);
  assert.ok(metrics.grossNotionalUsd > 400_000);
});

test("filterAndSortPositions filters by cohort tab, search query, and sorts by risk priority", () => {
  const enriched = buildEnrichedPositions(SAMPLE_POSITIONS, SAMPLE_ACCOUNTS, EMPTY_OPS, NOW_MS);

  const hedgeOnly = filterAndSortPositions(enriched, {
    tab: "hedge-copy",
    side: "all",
    symbol: "all",
    phase: "all",
    book: "all",
    query: "",
    sort: "risk-desc",
  });
  assert.equal(hedgeOnly.length, 2);
  assert.equal(hedgeOnly[0].position.id, "pos-a");

  const searchElena = filterAndSortPositions(enriched, {
    tab: "all",
    side: "all",
    symbol: "all",
    phase: "all",
    book: "all",
    query: "rostova",
    sort: "pnl-asc",
  });
  assert.equal(searchElena.length, 1);
  assert.equal(searchElena[0].login, "MT5-100401");

  assert.equal(validatePositionAuditReason("ok", "close").valid, false);
  assert.equal(validatePositionAuditReason("Hard breach flatten", "close").valid, true);
});

test("account-level aggregate DD, martingale stacking, and consistency cap signals work across multi-leg accounts", () => {
  const multiLegPositions: Position[] = [
    {
      id: "stack-1",
      tenantId: "tenant-alpha",
      accountId: "acc-2",
      traderId: "tr-2",
      symbol: "EURUSD",
      side: "buy",
      volume: 0.5,
      entryPrice: 1.09,
      currentPrice: 1.084,
      pnl: -900,
      pnlPct: -0.55,
      swap: -5,
      openedAt: "2026-12-29T10:00:00.000Z",
    },
    {
      id: "stack-2",
      tenantId: "tenant-alpha",
      accountId: "acc-2",
      traderId: "tr-2",
      symbol: "EURUSD",
      side: "buy",
      volume: 1.0,
      entryPrice: 1.087,
      currentPrice: 1.084,
      pnl: -1100,
      pnlPct: -0.28,
      swap: -5,
      openedAt: "2026-12-29T10:30:00.000Z",
    },
  ];

  const enriched = buildEnrichedPositions(multiLegPositions, SAMPLE_ACCOUNTS, EMPTY_OPS, NOW_MS);
  // acc-2 has $50k balance -> 5% Daily Loss Limit = $2,500. Combined floating loss + swap = $2,010 -> 80% of DLL!
  // Individually stack-1 is only 36% and stack-2 is 44%, so account-level aggregation catches the near-breach!
  assert.equal(enriched[0].legDailyDdUsagePct, 36);
  assert.equal(enriched[0].accountDailyDdUsagePct, 80);
  assert.equal(enriched[0].dailyDdUsagePct, 80);
  assert.equal(enriched[0].accountDdHeadroomUsd, 490);
  assert.equal(enriched[0].sameSymbolStackCount, 2);
  assert.ok(enriched[0].signals.includes("near-dd"));
  assert.ok(enriched[0].signals.includes("martingale-grid"));

  const summaries = computeAccountExposureSummaries(enriched);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].openLegsCount, 2);
  assert.equal(summaries[0].floatingPnlUsd, -2000);
  assert.equal(summaries[0].dailyDdUsagePct, 80);
  assert.equal(summaries[0].riskTier, "critical");
});

test("simulateBookShock models B-Book firm impact and projected daily DD breaches accurately", () => {
  const enriched = buildEnrichedPositions(SAMPLE_POSITIONS, SAMPLE_ACCOUNTS, EMPTY_OPS, NOW_MS);
  // A -2% shock on XAUUSD hurts acc-1 (BUY 1.0 XAUUSD, $262k notional -> -$5,240 delta -> total -$9,252 loss > $5,000 DLL)
  // while helping acc-2 (SELL 0.5 XAUUSD, $131k notional -> +$2,620 delta)
  const shock = simulateBookShock(enriched, -2, "XAUUSD");
  assert.equal(shock.affectedPositions, 2);
  assert.equal(shock.affectedAccounts, 2);
  assert.equal(shock.pnlDeltaUsd, -2620); // -5240 + 2620
  assert.ok(shock.projectedDdBreachAccountIds.includes("acc-1"));
  // acc-2 is Hybrid ($131k notional -> 50% B-Book), acc-1 is A-Book (funded > $40k).
  // B-Book trader delta = +2620 * 0.5 = +1310 => firm B-Book impact = -1310
  assert.equal(shock.firmBBookImpactUsd, -1310);
});

test("computeProtectiveBrackets generates strictly valid BUY and SELL stop-loss prices", () => {
  const buyBracket = computeProtectiveBrackets(
    { side: "buy", currentPrice: 1.085, symbol: "EURUSD" },
    0.01,
    0.02,
  );
  assert.ok(Number(buyBracket.sl) < 1.085);
  assert.ok(Number(buyBracket.tp) > 1.085);

  const sellBracket = computeProtectiveBrackets(
    { side: "sell", currentPrice: 151.4, symbol: "USDJPY" },
    0.015,
  );
  assert.ok(Number(sellBracket.sl) > 151.4);
  assert.equal(sellBracket.tp, "");
});

