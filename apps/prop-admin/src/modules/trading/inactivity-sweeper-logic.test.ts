import test from "node:test";
import assert from "node:assert/strict";
import type { InactivityAccountRecord } from "@/lib/platform/trader-desk-store";
import {
  buildInactivityAuditCsvRows,
  computeInactivityMetrics,
  createDefaultInactivityPolicy,
  evaluateInactivityQueue,
  filterInactivityQueue,
  validateBulkSweepConfirmation,
  validateGraceGrant,
  validateInactivityPolicy,
  validateReinstateInput,
} from "./inactivity-sweeper-logic";

function makeItem(overrides: Partial<InactivityAccountRecord>): InactivityAccountRecord {
  return {
    id: "INA-1",
    accountId: "ACC-1",
    traderId: "TR-1",
    traderName: "Alex Trader",
    traderEmail: "alex@example.com",
    programName: "$100K 2-Step Funded",
    accountSizeUsd: 100_000,
    lastTradeDate: "2026-11-20",
    daysSinceLastTrade: 32,
    graceExtensionDays: 0,
    warningSentCount: 2,
    status: "warned",
    ...overrides,
  };
}

test("validates inactivity policy bounds", () => {
  const def = createDefaultInactivityPolicy();
  assert.equal(validateInactivityPolicy(def), null);
  assert.notEqual(validateInactivityPolicy({ ...def, evalThresholdDays: 5 }), null);
  assert.notEqual(validateInactivityPolicy({ ...def, fundedThresholdDays: 200 }), null);
  assert.notEqual(validateInactivityPolicy({ ...def, maxCumulativeGraceDays: 3 }), null);
});

test("evaluates protection guards, separate eval/funded thresholds, and safe sweep status", () => {
  const policy = { ...createDefaultInactivityPolicy(), evalThresholdDays: 25, fundedThresholdDays: 35 };
  const items = [
    makeItem({ id: "safe", accountId: "ACC-SAFE", programName: "$100K 2-Step Funded", daysSinceLastTrade: 36 }),
    makeItem({ id: "eval", accountId: "ACC-EVAL", programName: "$50K 1-Step Evaluation", daysSinceLastTrade: 26 }),
    makeItem({ id: "open", accountId: "ACC-OPEN", daysSinceLastTrade: 40 }),
    makeItem({ id: "profit", accountId: "ACC-PROFIT", daysSinceLastTrade: 40 }),
    makeItem({ id: "paused", accountId: "ACC-PAUSE", daysSinceLastTrade: 40 }),
    makeItem({ id: "vip", accountId: "ACC-VIP", daysSinceLastTrade: 40 }),
    makeItem({ id: "nowarn", accountId: "ACC-NOWARN", daysSinceLastTrade: 40, warningSentCount: 0 }),
    makeItem({ id: "grace", accountId: "ACC-GRACE", daysSinceLastTrade: 36, graceExtensionDays: 7, status: "grace_active" }),
  ];

  const enriched = evaluateInactivityQueue(
    items,
    {
      "ACC-OPEN": { accountType: "funded", openPositionCount: 1, unsettledProfitUsd: 0, pendingPayoutCount: 0, accountPaused: false, vipExempt: false },
      "ACC-PROFIT": { accountType: "funded", openPositionCount: 0, unsettledProfitUsd: 2500, pendingPayoutCount: 0, accountPaused: false, vipExempt: false },
      "ACC-PAUSE": { accountType: "funded", openPositionCount: 0, unsettledProfitUsd: 0, pendingPayoutCount: 0, accountPaused: true, vipExempt: false },
      "ACC-VIP": { accountType: "funded", openPositionCount: 0, unsettledProfitUsd: 0, pendingPayoutCount: 0, accountPaused: false, vipExempt: true },
    },
    policy,
  );

  const byId = new Map(enriched.map((i) => [i.id, i]));
  assert.equal(byId.get("safe")!.safeToSweep, true);
  assert.equal(byId.get("eval")!.safeToSweep, true);
  assert.equal(byId.get("open")!.stage, "protected_hold");
  assert.equal(byId.get("profit")!.stage, "protected_hold");
  assert.equal(byId.get("paused")!.stage, "protected_hold");
  assert.equal(byId.get("vip")!.stage, "protected_hold");
  assert.equal(byId.get("nowarn")!.stage, "protected_hold");
  assert.equal(byId.get("grace")!.stage, "grace_extended");

  const metrics = computeInactivityMetrics(enriched);
  assert.equal(metrics.safeToSweepCount, 2);
  assert.equal(metrics.protectedHoldCount, 5);
  assert.equal(metrics.graceActiveCount, 1);

  assert.deepEqual(
    filterInactivityQueue(enriched, { stage: "breach_ready", accountType: "evaluation", query: "" }).map((i) => i.id),
    ["eval"],
  );
  assert.equal(buildInactivityAuditCsvRows(enriched).length, 8);
});

test("validates grace grant, bulk sweep confirmation, and reinstatement reason", () => {
  assert.equal(validateGraceGrant({ days: 7, reason: "Verified travel", remainingAllowance: 14 }), null);
  assert.notEqual(validateGraceGrant({ days: 30, reason: "Verified travel", remainingAllowance: 14 }), null);
  assert.notEqual(validateGraceGrant({ days: 7, reason: "no", remainingAllowance: 14 }), null);

  assert.equal(validateBulkSweepConfirmation({ safeCount: 2, typedPhrase: "sweep 2" }).valid, true);
  assert.equal(validateBulkSweepConfirmation({ safeCount: 2, typedPhrase: "SWEEP 1" }).valid, false);

  assert.notEqual(validateReinstateInput({ reason: "short" }), null);
  assert.equal(validateReinstateInput({ reason: "Approved medical appeal SUP-2026-412" }), null);
});
