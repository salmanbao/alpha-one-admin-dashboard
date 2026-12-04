import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  aggregateTenantExposure,
  computeBookResidual,
  simulateCohortScenario,
} from "./economics-pure";
import type { CohortEconomicsRow } from "../../lib/economics-store";
import type { Position } from "../../lib/platform/mock-data";

const sampleCohorts: CohortEconomicsRow[] = [
  {
    cohortId: "cohort-1",
    program: "Terra Pro $100K",
    channel: "email",
    sold: 100,
    passed: 20,
    funded: 18,
    paidOut: 12,
    feeRevenue: 40_000,
    refunds: 0,
    passRate: 20,
    payoutRatio: 50,
  },
];

const samplePositions: Position[] = [
  {
    id: "p1",
    tenantId: "tenant-alpha",
    accountId: "a1",
    traderId: "t1",
    symbol: "EURUSD",
    side: "buy",
    volume: 2,
    entryPrice: 1.08,
    currentPrice: 1.085,
    pnl: 1000,
    pnlPct: 0.46,
    swap: 0,
    openedAt: "2026-12-04T00:00:00Z",
  },
  {
    id: "p2",
    tenantId: "tenant-alpha",
    accountId: "a2",
    traderId: "t2",
    symbol: "EURUSD",
    side: "sell",
    volume: 1,
    entryPrice: 1.086,
    currentPrice: 1.085,
    pnl: 100,
    pnlPct: 0.09,
    swap: 0,
    openedAt: "2026-12-04T00:00:00Z",
  },
];

describe("economics-math pure functions", () => {
  it("increases projected payout outflow and reduces margin when pass rate and split rise", () => {
    const baseline = simulateCohortScenario(sampleCohorts, 0, 0);
    const stressed = simulateCohortScenario(sampleCohorts, 5, 10);

    assert.equal(baseline.projectedPassRatePct, 20);
    assert.equal(stressed.projectedPassRatePct, 25);
    assert.ok(stressed.projectedPayoutOutflow > baseline.projectedPayoutOutflow);
    assert.ok(stressed.projectedMargin < baseline.projectedMargin);
    assert.ok(stressed.marginDelta < 0);
  });

  it("computes B-Book vs A-Book residual correctly across routing modes", () => {
    assert.deepEqual(
      computeBookResidual(100_000, { mode: "b-book", hedgePct: 0, capUsd: 500_000 }),
      { retainedBBookNet: 100_000, offloadedABookNet: 0 },
    );
    assert.deepEqual(
      computeBookResidual(100_000, { mode: "partial-hedge", hedgePct: 75, capUsd: 500_000 }),
      { retainedBBookNet: 25_000, offloadedABookNet: 75_000 },
    );
    assert.deepEqual(
      computeBookResidual(100_000, { mode: "a-book", hedgePct: 100, capUsd: 500_000 }),
      { retainedBBookNet: 0, offloadedABookNet: 100_000 },
    );
  });

  it("aggregates tenant positions into net/gross exposure and detects hedged pairs", () => {
    const { rows, hedgedPairs } = aggregateTenantExposure(samplePositions, {
      EURUSD: { mode: "partial-hedge", hedgePct: 60, capUsd: 500_000 },
    });

    assert.equal(rows.length, 1);
    assert.equal(rows[0].symbol, "EURUSD");
    assert.equal(rows[0].grossNotional, 325_500);
    assert.equal(rows[0].absNetNotional, 108_500);
    assert.equal(rows[0].direction, "bullish");
    assert.equal(rows[0].offloadedABookNet, 65_100);
    assert.equal(rows[0].retainedBBookNet, 43_400);

    assert.equal(hedgedPairs.length, 1);
    assert.equal(hedgedPairs[0].offsetNotional, 108_500);
  });
});
