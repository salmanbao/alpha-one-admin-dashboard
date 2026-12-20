import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluate0DteOptionsCutoff,
  evaluateEodTrailingDrawdown,
  evaluateIntradayTrailingDrawdown,
  evaluateSessionFlatten,
  evaluateStaticDrawdown,
  evaluateUtc24hCryptoDrawdown,
  getUtcDailyResetCountdown,
} from "./drawdown-engine";

test("evaluateStaticDrawdown triggers breach at B0 - Dmax", () => {
  const safe = evaluateStaticDrawdown({
    initialBalance: 100000,
    maxLossUsd: 10000,
    currentEquity: 95000,
  });
  assert.equal(safe.breachFloorUsd, 90000);
  assert.equal(safe.headroomUsd, 5000);
  assert.equal(safe.utilizationPct, 50);
  assert.equal(safe.breached, false);

  const breached = evaluateStaticDrawdown({
    initialBalance: 100000,
    maxLossUsd: 10000,
    currentEquity: 90000,
  });
  assert.equal(breached.breached, true);
});

test("evaluateEodTrailingDrawdown updates floor only on session close and locks at B0 + buffer", () => {
  const preLock = evaluateEodTrailingDrawdown({
    initialBalance: 50000,
    maxLossUsd: 2000,
    previousHighWaterMark: 50000,
    sessionCloseBalance: 51200,
    currentEquity: 50800,
    lockAtStartingBalance: true,
    lockBufferUsd: 100,
  });
  assert.equal(preLock.highWaterMarkUsd, 51200);
  assert.equal(preLock.breachFloorUsd, 49200);
  assert.equal(preLock.lockedAtStartFloor, false);
  assert.equal(preLock.breached, false);

  const locked = evaluateEodTrailingDrawdown({
    initialBalance: 50000,
    maxLossUsd: 2000,
    previousHighWaterMark: 52500,
    sessionCloseBalance: 53000,
    currentEquity: 51500,
    lockAtStartingBalance: true,
    lockBufferUsd: 100,
  });
  assert.equal(locked.highWaterMarkUsd, 53000);
  assert.equal(locked.breachFloorUsd, 50100);
  assert.equal(locked.lockedAtStartFloor, true);
  assert.equal(locked.breached, false);
});

test("evaluateIntradayTrailingDrawdown tracks unrealized equity peak tick-by-tick", () => {
  const res = evaluateIntradayTrailingDrawdown({
    initialBalance: 100000,
    maxLossUsd: 3000,
    previousHighWaterMark: 100500,
    currentEquity: 102000,
    lockAtStartingBalance: true,
    lockBufferUsd: 100,
  });
  assert.equal(res.highWaterMarkUsd, 102000);
  assert.equal(res.breachFloorUsd, 99000);
  assert.equal(res.headroomUsd, 3000);
  assert.equal(res.breached, false);
});

test("evaluateUtc24hCryptoDrawdown selects max(balance00, equity00) and evaluates mark vs last basis", () => {
  const markOk = evaluateUtc24hCryptoDrawdown({
    balanceAt00Utc: 100000,
    equityAt00Utc: 101000,
    dailyLossLimitUsd: 5000,
    currentEquity: 95800,
    currentMarkEquity: 96400,
    basis: "mark_price",
  });
  assert.equal(markOk.highWaterMarkUsd, 101000);
  assert.equal(markOk.breachFloorUsd, 96000);
  assert.equal(markOk.breached, false);

  const lastBreach = evaluateUtc24hCryptoDrawdown({
    balanceAt00Utc: 100000,
    equityAt00Utc: 101000,
    dailyLossLimitUsd: 5000,
    currentEquity: 95800,
    currentMarkEquity: 96400,
    basis: "last_price",
  });
  assert.equal(lastBreach.breached, true);
});

test("evaluateSessionFlatten and evaluate0DteOptionsCutoff compute accurate cutoffs", () => {
  const warn = evaluateSessionFlatten({
    currentEtTime: "16:50",
    cutoffEtTime: "16:59",
    openContracts: 2,
    autoFlattenEnabled: true,
  });
  assert.equal(warn.minutesToCutoff, 9);
  assert.equal(warn.warningActive, true);
  assert.equal(warn.shouldAutoFlatten, false);

  const trigger = evaluateSessionFlatten({
    currentEtTime: "16:59",
    cutoffEtTime: "16:59",
    openContracts: 2,
    autoFlattenEnabled: true,
  });
  assert.equal(trigger.shouldAutoFlatten, true);

  const opt = evaluate0DteOptionsCutoff({
    currentEtTime: "15:31",
    cutoffMinutesBeforeClose: 30,
    open0DteContracts: 3,
  });
  assert.equal(opt.cutoffEtTime, "15:30");
  assert.equal(opt.cutoffTriggered, true);

  const countdown = getUtcDailyResetCountdown(Date.UTC(2026, 11, 20, 23, 30, 0));
  assert.equal(countdown.formatted, "00:30:00");
  assert.equal(countdown.secondsRemaining, 1800);
});
