import test from "node:test";
import assert from "node:assert/strict";
import { buildPayoutCriteria } from "./payout-summary-helpers";

test("buildPayoutCriteria evaluates profit, trading days, consistency, compliance, and KYC/flat state", () => {
  const ready = buildPayoutCriteria({
    withdrawableUsd: 4250,
    minPayoutUsd: 100,
    tradingDays: 6,
    minTradingDays: 5,
    consistencyPct: 31.5,
    maxConsistencyPct: 45,
    breached: false,
    openPositions: 0,
    kycApproved: true,
  });

  assert.equal(ready.length, 5);
  assert.equal(ready.every((item) => item.met && item.passed && item.ok), true);

  const blocked = buildPayoutCriteria({
    withdrawableUsd: 50,
    minPayoutUsd: 100,
    tradingDays: 2,
    minTradingDays: 5,
    consistencyPct: 62,
    maxConsistencyPct: 45,
    breached: true,
    openPositions: 2,
    kycApproved: false,
  });

  assert.equal(blocked.every((item) => !item.met && !item.passed), true);
  assert.equal(blocked.find((c) => c.id === "consistency")?.status, "warning");
});

test("buildPayoutCriteria handles empty or positional arguments safely", () => {
  const empty = buildPayoutCriteria();
  assert.equal(empty.length, 5);
  assert.equal(empty.find((c) => c.id === "min-profit")?.met, false);

  const positional = buildPayoutCriteria("ACC-90210", {
    withdrawableUsd: 1200,
    tradingDays: 5,
    kycApproved: true,
  });
  assert.equal(positional.find((c) => c.id === "min-profit")?.met, true);
  assert.equal(positional.find((c) => c.id === "min-trading-days")?.met, true);
});
