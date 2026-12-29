import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBaseClosedTrades,
  buildEnrichedClosedPositions,
  computeAccountPayoutAudits,
  computeClosedDeskMetrics,
  computeSymbolClosedPerformance,
  EMPTY_CLOSED_OPS,
  filterAndSortClosedPositions,
  formatHoldDurationPrecise,
  validateComplianceAuditReason,
  validateExecutionDisputeInput,
  validateProfitDeductionInput,
  type BaseClosedTrade,
  type ClosedPositionOpsSnapshot,
} from "./closed-positions-logic";
import type { Position, TradingAccount } from "@/lib/platform/mock-data";

const SAMPLE_ACCOUNTS: TradingAccount[] = Array.from({ length: 8 }, (_, idx) => ({
  id: `acc-${idx + 1}`,
  tenantId: "t-apex",
  traderId: `tr-${idx + 1}`,
  traderName: `Trader ${idx + 1}`,
  login: `MT5-500${idx + 1}`,
  platform: idx % 3 === 0 ? "DXTrade" : "MT5",
  phase: idx % 2 === 0 ? "funded" : "phase_2",
  status: "active",
  accountSize: 100000,
  balance: 105000 + idx * 500,
  equity: 105000 + idx * 500,
  dailyDrawdownPct: 1.1,
  maxDrawdownPct: 3.2,
  profitTargetPct: idx % 2 === 0 ? 0 : 8,
  createdAt: "2026-03-01T00:00:00.000Z",
  challengeName: "100K 2-Step",
  profitSplitPct: 80,
})) as TradingAccount[];

test("buildBaseClosedTrades links tenant accounts and ingests live force-closed positions", () => {
  const openPos: Position[] = [
    {
      id: "pos-live-99",
      tenantId: "t-apex",
      accountId: "acc-1",
      traderId: "tr-1",
      traderName: "Trader 1",
      symbol: "XAUUSD",
      side: "buy",
      volume: 2.0,
      openPrice: 2320.0,
      currentPrice: 2331.5,
      stopLoss: 2310.0,
      takeProfit: 2350.0,
      pnl: 2300,
      openedAt: "2026-05-22T12:00:00.000Z",
    },
  ];

  const base = buildBaseClosedTrades("t-apex", SAMPLE_ACCOUNTS, openPos, {
    closed: {
      "pos-live-99": {
        closedAt: "2026-05-22T16:15:00.000Z",
        closePrice: 2331.5,
        reason: "Desk risk liquidation",
        actor: "Desk Admin",
      },
    },
    brackets: {},
    partialClosedLots: { "pos-live-99": 0.5 },
  });

  assert.equal(base.length, 21);
  const liveRow = base.find((t) => t.id === "cls-live-pos-live-99");
  assert.ok(liveRow, "Live force-closed position must be ingested into closed trades");
  assert.equal(liveRow.source, "live-force-close");
  assert.equal(liveRow.closeReason, "Desk Force-Close");
  assert.equal(liveRow.volume, 1.5);
  assert.equal(liveRow.grossPnl, 1725); // 2300 * (1.5 / 2.0)
  assert.equal(liveRow.login, "MT5-5001");
});

test("buildEnrichedClosedPositions detects tick-scalp, news, cross-hedge, martingale, consistency, weekend, and slippage signals", () => {
  const base = buildBaseClosedTrades("t-apex", SAMPLE_ACCOUNTS, []);
  const enriched = buildEnrichedClosedPositions(base, EMPTY_CLOSED_OPS);

  const signalCodes = new Set(enriched.flatMap((r) => r.signals.map((s) => s.code)));
  assert.ok(signalCodes.has("tick-scalp"), "Should detect <120s tick scalp");
  assert.ok(signalCodes.has("news-violation"), "Should detect high-impact news window");
  assert.ok(signalCodes.has("cross-hedge"), "Should detect cross-account opposite hedge");
  assert.ok(signalCodes.has("martingale-recovery"), "Should detect martingale lot escalation");
  assert.ok(signalCodes.has("consistency-breach"), "Should detect best-day >35% consistency cap");
  assert.ok(signalCodes.has("weekend-hold"), "Should detect weekend hold");
  assert.ok(signalCodes.has("high-slippage"), "Should detect adverse slippage / high latency");
});

test("deductions, voids, and resolved slippage credits accurately recalculate payout-eligible P&L", () => {
  const trade: BaseClosedTrade = {
    id: "cls-test-1",
    tenantId: "t-apex",
    accountId: "acc-1",
    login: "MT5-5001",
    traderId: "tr-1",
    traderName: "Trader 1",
    accountPhase: "funded",
    accountSize: 100000,
    platform: "MT5",
    symbol: "EURUSD",
    side: "buy",
    volume: 2.0,
    entryPrice: 1.08,
    requestedClosePrice: 1.085,
    closePrice: 1.0848, // -2.0 pips adverse slippage
    stopLoss: 1.078,
    takeProfit: 1.086,
    openedAt: "2026-05-22T10:00:00.000Z",
    closedAt: "2026-05-22T10:01:00.000Z", // 60s -> tick scalp
    holdSeconds: 60,
    closeReason: "Manual",
    grossPnl: 960,
    commission: -14,
    swap: 0,
    executionBook: "B-Book",
    latencyMs: 280,
    openOrderId: "#1001",
    closeOrderId: "#1002",
    source: "historical",
  };

  // Case 1: Partial deduction + resolved slippage credit
  const opsDeduct: ClosedPositionOpsSnapshot = {
    ...EMPTY_CLOSED_OPS,
    deductions: {
      "cls-test-1": {
        amountUsd: 400,
        ruleClause: "Section 4.2 — Tick-Scalping",
        reason: "Soft-breach 50% deduction for 60s scalp",
        actor: "Risk Admin",
        appliedAt: "2026-05-22T12:00:00.000Z",
      },
    },
    disputes: {
      "cls-test-1": {
        id: "dsp-1",
        status: "resolved",
        category: "slippage",
        claimedUsd: 40,
        creditedUsd: 25,
        summary: "Verified 2 pip LP spike",
        openedAt: "2026-05-22T11:00:00.000Z",
        resolvedAt: "2026-05-22T12:30:00.000Z",
        actor: "Risk Admin",
      },
    },
  };

  const [r1] = buildEnrichedClosedPositions([trade], opsDeduct);
  assert.equal(r1.netPnl, 946); // 960 - 14
  assert.equal(r1.slippagePips, -2);
  assert.equal(r1.deductedUsd, 400);
  assert.equal(r1.slippageCreditUsd, 25);
  assert.equal(r1.eligiblePnl, 571); // 946 - 400 + 25
  assert.equal(r1.complianceStatus, "deducted");
  assert.equal(r1.rMultiple, 2.4); // (1.0848 - 1.0800) / (1.0800 - 1.0780) = 0.0048 / 0.0020 = 2.4

  // Case 2: Voided trade zeroes eligiblePnl and deducts full positive net profit
  const opsVoid: ClosedPositionOpsSnapshot = {
    ...EMPTY_CLOSED_OPS,
    statusOverrides: {
      "cls-test-1": {
        status: "voided",
        reason: "Full exclusion under Section 4.2",
        actor: "Risk Admin",
        updatedAt: "2026-05-22T13:00:00.000Z",
      },
    },
  };
  const [r2] = buildEnrichedClosedPositions([trade], opsVoid);
  assert.equal(r2.complianceStatus, "voided");
  assert.equal(r2.eligiblePnl, 0);
  assert.equal(r2.deductedUsd, 946);
});

test("computeClosedDeskMetrics, symbol matrix, and account payout audits aggregate consistently", () => {
  const base = buildBaseClosedTrades("t-apex", SAMPLE_ACCOUNTS, []);
  const enriched = buildEnrichedClosedPositions(base, EMPTY_CLOSED_OPS);
  const metrics = computeClosedDeskMetrics(enriched);
  const symbols = computeSymbolClosedPerformance(enriched);
  const accounts = computeAccountPayoutAudits(enriched);

  assert.equal(metrics.totalClosed, 20);
  assert.ok(metrics.profitFactor !== null && metrics.profitFactor > 0);
  assert.ok(metrics.violationCount >= 6);
  assert.equal(
    symbols.reduce((s, r) => s + r.trades, 0),
    metrics.totalClosed,
  );
  assert.equal(
    accounts.reduce((s, a) => s + a.closedCount, 0),
    metrics.totalClosed,
  );
  assert.ok(
    accounts.some((a) => a.readiness === "Hold / Review"),
    "At least one account with critical violations must require Hold / Review",
  );
});

test("filterAndSortClosedPositions supports cohorts, symbol, query, account isolation, and sorting", () => {
  const base = buildBaseClosedTrades("t-apex", SAMPLE_ACCOUNTS, []);
  const enriched = buildEnrichedClosedPositions(base, EMPTY_CLOSED_OPS);

  const tickScalps = filterAndSortClosedPositions(enriched, {
    cohortTab: "tick-scalp",
    query: "",
    symbol: "all",
    side: "all",
    closeReason: "all",
    complianceStatus: "all",
    book: "all",
    isolatedAccountIds: null,
    sortBy: "duration-asc",
  });
  assert.ok(tickScalps.length >= 2);
  assert.ok(tickScalps.every((r) => r.holdSeconds < 120));
  assert.ok(tickScalps[0].holdSeconds <= tickScalps[1].holdSeconds);

  const newsOnly = filterAndSortClosedPositions(enriched, {
    cohortTab: "news",
    query: "",
    symbol: "all",
    side: "all",
    closeReason: "all",
    complianceStatus: "all",
    book: "all",
    isolatedAccountIds: null,
    sortBy: "closed-desc",
  });
  assert.ok(newsOnly.length >= 2);
  assert.ok(newsOnly.every((r) => Boolean(r.newsEventLabel)));
});

test("input validators reject empty rationales, excessive deductions, and invalid disputes", () => {
  assert.equal(
    validateProfitDeductionInput({
      amountStr: "500",
      maxDeductible: 300,
      ruleClause: "Section 4.2",
      reason: "Valid rationale",
    }).ok,
    false,
  );
  assert.equal(
    validateProfitDeductionInput({
      amountStr: "150",
      maxDeductible: 300,
      ruleClause: "Section 4.2",
      reason: "no",
    }).ok,
    false,
  );
  const validDed = validateProfitDeductionInput({
    amountStr: "150.5",
    maxDeductible: 300,
    ruleClause: "Section 4.2",
    reason: "Tick scalp soft breach",
  });
  assert.equal(validDed.ok, true);
  if (validDed.ok) assert.equal(validDed.amountUsd, 150.5);

  assert.equal(validateComplianceAuditReason("ok").ok, false);
  assert.equal(validateComplianceAuditReason("Verified clean trade").ok, true);

  assert.equal(
    validateExecutionDisputeInput({
      claimedStr: "50",
      creditStr: "75",
      summary: "Credit exceeds claim",
    }).ok,
    false,
  );
  assert.equal(
    validateExecutionDisputeInput({
      claimedStr: "50",
      creditStr: "25",
      summary: "Confirmed bridge requote spike",
    }).ok,
    true,
  );

  assert.equal(formatHoldDurationPrecise(38), "38s");
  assert.equal(formatHoldDurationPrecise(185), "3m 5s");
  assert.equal(formatHoldDurationPrecise(7500), "2h 5m");
  assert.equal(formatHoldDurationPrecise(90000), "1d 1h");
});
