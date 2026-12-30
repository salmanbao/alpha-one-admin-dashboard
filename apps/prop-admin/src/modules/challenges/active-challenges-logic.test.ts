import test from "node:test";
import assert from "node:assert/strict";
import type { Breach, Challenge, Position, TradingAccount } from "@/lib/platform/mock-data";
import {
  buildActiveChallengesCsvRows,
  buildActiveChallengesTelemetry,
  computeActiveChallengesMetrics,
  filterAndSortActiveChallenges,
  validateBulkExtendInput,
  validateRiskFlagNote,
} from "./active-challenges-logic";

function makeChallenge(overrides: Partial<Challenge>): Challenge {
  return {
    id: "c1",
    tenantId: "tenant-alpha",
    traderId: "t1",
    traderName: "Trader One",
    name: "1-Step Eval",
    phase: "phase-1",
    accountSize: 100_000,
    profitTarget: 8_000,
    maxDrawdown: 10_000,
    dailyDrawdown: 5_000,
    progressPct: 50,
    daysLeft: 10,
    currentProfit: 4_000,
    status: "in-progress",
    createdAt: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

test("builds live active evaluation telemetry, joins accounts/positions/breaches, and filters", () => {
  const accounts: TradingAccount[] = [
    {
      id: "acc-1",
      tenantId: "tenant-alpha",
      traderId: "t1",
      traderName: "Trader One",
      login: "MT5-1001",
      platform: "MT5",
      type: "challenge",
      phase: "phase-1",
      balance: 96_000,
      equity: 92_000,
      leverage: "1:100",
      currency: "USD",
      status: "active",
      createdAt: "2026-12-01T00:00:00Z",
    },
  ];
  const positions: Position[] = [
    {
      id: "p1",
      tenantId: "tenant-alpha",
      accountId: "acc-1",
      traderId: "t1",
      symbol: "EURUSD",
      side: "buy",
      volume: 2.5,
      entryPrice: 1.08,
      currentPrice: 1.07,
      pnl: -2500,
      pnlPct: -2.5,
      swap: 0,
      openedAt: "2026-12-29T00:00:00Z",
    },
  ];
  const breaches: Breach[] = [
    {
      id: "b1",
      tenantId: "tenant-alpha",
      traderId: "t1",
      traderName: "Trader One",
      accountId: "acc-1",
      type: "daily-drawdown",
      rule: "Daily DD warning",
      triggeredAt: "2026-12-29T00:00:00Z",
      severity: "warning",
      status: "open",
    },
  ];

  const items = buildActiveChallengesTelemetry({
    challenges: [
      makeChallenge({ id: "c1", traderId: "t1", daysLeft: 12 }),
      makeChallenge({ id: "c2", traderId: "t2", progressPct: 85, daysLeft: 2, phase: "phase-2" }),
      makeChallenge({ id: "c3", traderId: "t3", status: "passed" }),
    ],
    accounts,
    positions,
    breaches,
  });

  assert.equal(items.length, 2); // passed challenge excluded
  const c1 = items.find((i) => i.id === "c1")!;
  const c2 = items.find((i) => i.id === "c2")!;

  assert.equal(c1.login, "MT5-1001");
  assert.equal(c1.maxDdUsedPct, 80); // 8000 / 10000
  assert.equal(c1.dailyDdUsedPct, 80); // 4000 / 5000
  assert.equal(c1.openPositionsCount, 1);
  assert.equal(c1.floatingPnlUsd, -2500);
  assert.equal(c1.ddDanger, true);
  assert.equal(c1.riskBand, "danger");

  assert.equal(c2.nearPass, true);
  assert.equal(c2.expiringSoon, true);
  assert.equal(c2.riskBand, "warning");

  const metrics = computeActiveChallengesMetrics(items);
  assert.equal(metrics.totalActive, 2);
  assert.equal(metrics.ddDangerCount, 1);
  assert.equal(metrics.nearPassCount, 1);
  assert.equal(metrics.expiringSoonCount, 1);
  assert.equal(metrics.totalOpenLots, 2.5);
  assert.equal(metrics.netFloatingPnlUsd, -2500);

  assert.deepEqual(
    filterAndSortActiveChallenges(items, {
      risk: "with_positions",
      phase: "all",
      platform: "MT5",
      query: "1001",
      sort: "dd_risk_desc",
    }).map((i) => i.id),
    ["c1"],
  );
  assert.equal(buildActiveChallengesCsvRows(items).length, 2);
});

test("validates bulk extend and risk flag note inputs", () => {
  assert.notEqual(validateBulkExtendInput({ selectedCount: 0, days: 7, reason: "Holiday buffer" }), null);
  assert.notEqual(validateBulkExtendInput({ selectedCount: 2, days: 10, reason: "Holiday buffer" }), null);
  assert.notEqual(validateBulkExtendInput({ selectedCount: 2, days: 7, reason: "no" }), null);
  assert.equal(validateBulkExtendInput({ selectedCount: 2, days: 14, reason: "Holiday buffer" }), null);

  assert.notEqual(validateRiskFlagNote("short"), null);
  assert.equal(validateRiskFlagNote("Verified high lot exposure review"), null);
});
