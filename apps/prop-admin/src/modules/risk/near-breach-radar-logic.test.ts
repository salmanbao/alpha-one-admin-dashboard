import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NEAR_BREACH_POLICY,
  buildNearBreachCsvRows,
  computeAutoGuardrailSweep,
  evaluateNearBreachWatchlist,
  simulateMarketShock,
  validateForceFlattenRationale,
} from "./near-breach-radar-logic";
import type { NearBreachCandidate } from "@/lib/platform/trader-desk-logic";

const SAMPLE_WATCHLIST: NearBreachCandidate[] = [
  {
    accountId: "ACC-90418",
    traderName: "Liam Patel",
    accountSizeUsd: 200_000,
    dailyLossUsedPct: 4.62,
    dailyLossLimitPct: 5.0,
    maxDdUsedPct: 7.4,
    maxDdLimitPct: 10.0,
    floatingPnlUsd: -9240,
    routingMode: "B-Book",
    flattenOnly: false,
  },
  {
    accountId: "ACC-88710",
    traderName: "Hannah Meyer",
    accountSizeUsd: 100_000,
    dailyLossUsedPct: 4.35,
    dailyLossLimitPct: 5.0,
    maxDdUsedPct: 9.45,
    maxDdLimitPct: 10.0,
    floatingPnlUsd: -4350,
    routingMode: "B-Book",
    flattenOnly: false,
  },
  {
    accountId: "ACC-79124",
    traderName: "Kenji Takahashi",
    accountSizeUsd: 150_000,
    dailyLossUsedPct: 4.1,
    dailyLossLimitPct: 5.0,
    maxDdUsedPct: 8.95,
    maxDdLimitPct: 10.0,
    floatingPnlUsd: -6150,
    routingMode: "A-Book",
    flattenOnly: true,
  },
];

describe("near-breach-radar-logic", () => {
  it("computes dollar headroom, binding floors, urgency tiers, and sorts tightest first", () => {
    const evaluated = evaluateNearBreachWatchlist(
      SAMPLE_WATCHLIST,
      DEFAULT_NEAR_BREACH_POLICY,
    );

    assert.equal(evaluated.length, 3);
    // ACC-90418: daily headroom 0.38% ($760), daily bound, critical
    assert.equal(evaluated[0].accountId, "ACC-90418");
    assert.equal(evaluated[0].dailyHeadroomPct, 0.38);
    assert.equal(evaluated[0].dailyHeadroomUsd, 760);
    assert.equal(evaluated[0].bindingFloor, "daily");
    assert.equal(evaluated[0].dailyFloorUsd, 190_000);
    assert.equal(evaluated[0].estimatedEquityUsd, 190_760);
    assert.equal(evaluated[0].urgency, "critical");
    assert.equal(evaluated[0].qualifiesAutoFlatten, true);
    assert.equal(evaluated[0].qualifiesAutoABook, true);

    // ACC-88710: max DD headroom 0.55% ($550), max_dd bound, critical
    assert.equal(evaluated[1].accountId, "ACC-88710");
    assert.equal(evaluated[1].maxDdHeadroomPct, 0.55);
    assert.equal(evaluated[1].maxDdHeadroomUsd, 550);
    assert.equal(evaluated[1].bindingFloor, "max_dd");
    assert.equal(evaluated[1].qualifiesAutoFlatten, false);
    assert.equal(evaluated[1].qualifiesAutoABook, true);

    // ACC-79124: daily headroom 0.90%, warning, already A-Book & flattenOnly
    assert.equal(evaluated[2].accountId, "ACC-79124");
    assert.equal(evaluated[2].urgency, "warning");
    assert.equal(evaluated[2].qualifiesAutoFlatten, false);
    assert.equal(evaluated[2].qualifiesAutoABook, false);
  });

  it("simulates market shock projected breaches and B-Book vs A-Book capital exposure", () => {
    const evaluated = evaluateNearBreachWatchlist(
      SAMPLE_WATCHLIST,
      DEFAULT_NEAR_BREACH_POLICY,
    );

    const zero = simulateMarketShock(evaluated, 0);
    assert.equal(zero.projectedBreachesCount, 0);
    assert.equal(zero.projectedAdditionalFloatingLossUsd, 0);

    const halfPct = simulateMarketShock(evaluated, 0.5);
    assert.equal(halfPct.projectedBreachesCount, 1);
    assert.deepEqual(halfPct.projectedBreachAccountIds, ["ACC-90418"]);
    assert.equal(halfPct.bBookCapitalAtRiskUsd, 200_000);
    assert.equal(halfPct.aBookCapitalAtRiskUsd, 0);

    const onePct = simulateMarketShock(evaluated, 1.0);
    assert.equal(onePct.projectedBreachesCount, 3);
    assert.equal(onePct.bBookCapitalAtRiskUsd, 300_000);
    assert.equal(onePct.aBookCapitalAtRiskUsd, 150_000);
    assert.equal(onePct.projectedAdditionalFloatingLossUsd, 4500);
  });

  it("builds auto-guardrail sweep plan and skips already-pinged accounts", () => {
    const evaluated = evaluateNearBreachWatchlist(
      SAMPLE_WATCHLIST,
      DEFAULT_NEAR_BREACH_POLICY,
    );
    const plan = computeAutoGuardrailSweep(evaluated, {
      "ACC-90418": "Telegram + Push @ 2026-12-18T10:00:00Z",
    });

    assert.deepEqual(plan.pingAccountIds, ["ACC-88710", "ACC-79124"]);
    assert.deepEqual(plan.flattenAccountIds, ["ACC-90418"]);
    assert.deepEqual(plan.aBookAccountIds, ["ACC-90418", "ACC-88710"]);
    assert.equal(plan.totalActions, 5);
  });

  it("validates force-flatten rationale and builds CSV export rows", () => {
    assert.ok(validateForceFlattenRationale(""));
    assert.ok(validateForceFlattenRationale("short"));
    assert.equal(
      validateForceFlattenRationale("Imminent daily stop breach before NFP"),
      null,
    );

    const evaluated = evaluateNearBreachWatchlist(
      SAMPLE_WATCHLIST,
      DEFAULT_NEAR_BREACH_POLICY,
    );
    const rows = buildNearBreachCsvRows(evaluated, {}, ["ACC-90418"]);
    assert.equal(rows.length, 3);
    assert.equal(rows[0].forceFlattened, "YES");
    assert.equal(rows[1].forceFlattened, "NO");
    assert.equal(rows[0].tightestHeadroomUsd, 760);
  });
});
