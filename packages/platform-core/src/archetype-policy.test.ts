import test from "node:test";
import assert from "node:assert/strict";
import {
  CANONICAL_INSTRUMENTS,
  computeCanonicalMarginAndRisk,
  normalizeBrokerFillSymbol,
  readTenantArchetypeConfig,
  resetArchetypeOpsState,
  resetTenantArchetypeStore,
  updateTenantArchetypeConfig,
  writeArchetypeOpsState,
} from "./archetype-policy";

test("updateTenantArchetypeConfig switches terminology and drawdown rules cleanly", () => {
  resetTenantArchetypeStore();

  const initial = readTenantArchetypeConfig("tenant-alpha");
  assert.equal(initial.primaryArchetype, "forex_cfd");
  assert.equal(initial.terminology.sizeUnit, "lots");
  assert.equal(initial.riskEngine.drawdownMode, "static");

  const futuresCfg = updateTenantArchetypeConfig(
    "tenant-alpha",
    {
      primaryArchetype: "futures",
      enabledArchetypes: ["futures", "forex_cfd"],
    },
    "Super Admin Test",
  );
  assert.equal(futuresCfg.primaryArchetype, "futures");
  assert.equal(futuresCfg.terminology.sizeUnit, "contracts");
  assert.equal(futuresCfg.terminology.dailyResetTime, "17:00");
  assert.equal(futuresCfg.riskEngine.drawdownMode, "eod_trailing");
  assert.equal(futuresCfg.riskEngine.enforceSessionFlatten, true);
  assert.equal(futuresCfg.riskEngine.flattenCutoffTimeEt, "16:59");
  assert.equal(futuresCfg.riskEngine.trailingLockBufferUsd, 100);

  const cryptoCfg = updateTenantArchetypeConfig("tenant-beta", {
    primaryArchetype: "crypto",
    enabledArchetypes: ["crypto"],
  });
  assert.equal(cryptoCfg.terminology.sizeUnit, "units");
  assert.equal(cryptoCfg.terminology.dailyResetTimezone, "UTC");
  assert.equal(cryptoCfg.terminology.dailyResetTime, "00:00");
  assert.equal(cryptoCfg.riskEngine.drawdownMode, "utc_rolling_24h");

  resetTenantArchetypeStore();
});

test("computeCanonicalMarginAndRisk handles FX lots, Futures intraday margin, HTB locates, and Crypto perps", () => {
  const eurusd = CANONICAL_INSTRUMENTS.find((i) => i.symbol === "EURUSD")!;
  const fxCalc = computeCanonicalMarginAndRisk(eurusd, 1, 1.1, 20);
  assert.equal(fxCalc.sizeUnit, "lots");
  assert.equal(fxCalc.notionalUsd, 110000);
  assert.equal(fxCalc.requiredMarginUsd, 1100);
  assert.equal(fxCalc.stopRiskUsd, 20);

  const nq = CANONICAL_INSTRUMENTS.find((i) => i.symbol === "NQH27")!;
  const futCalc = computeCanonicalMarginAndRisk(nq, 2, 21000, 10);
  assert.equal(futCalc.sizeUnit, "contracts");
  assert.equal(futCalc.requiredMarginUsd, 2000);
  assert.equal(futCalc.dollarPerTick, 10);
  assert.equal(futCalc.stopRiskUsd, 100);

  const nvda = CANONICAL_INSTRUMENTS.find((i) => i.symbol === "NVDA")!;
  const eqCalc = computeCanonicalMarginAndRisk(nvda, 500, 140, 50);
  assert.equal(eqCalc.sizeUnit, "shares");
  assert.equal(eqCalc.notionalUsd, 70000);
  assert.equal(eqCalc.requiredMarginUsd, 17500);
  assert.equal(eqCalc.locateFeeUsd, 9);

  const btc = CANONICAL_INSTRUMENTS.find((i) => i.symbol === "BTCUSDT-PERP")!;
  const cryptoCalc = computeCanonicalMarginAndRisk(btc, 0.5, 100000, 100);
  assert.equal(cryptoCalc.sizeUnit, "units");
  assert.equal(cryptoCalc.notionalUsd, 50000);
  assert.equal(cryptoCalc.requiredMarginUsd, 2500);
});

test("normalizeBrokerFillSymbol resolves explicit broker mappings and strips common suffix conventions", () => {
  const mt5Gold = normalizeBrokerFillSymbol("XAUUSD.raw", "MT5");
  assert.equal(mt5Gold.canonicalSymbol, "XAUUSD");
  assert.ok(mt5Gold.matchedRule !== null);

  const ctraderGold = normalizeBrokerFillSymbol("GOLD", "cTrader");
  assert.equal(ctraderGold.canonicalSymbol, "XAUUSD");

  const fallback = normalizeBrokerFillSymbol("GBPUSD.ecn");
  assert.equal(fallback.canonicalSymbol, "GBPUSD");
  assert.equal(fallback.matchedRule, null);
});

test("writeArchetypeOpsState persists operational changes cleanly", () => {
  resetArchetypeOpsState();
  const updated = writeArchetypeOpsState((prev) => ({
    ...prev,
    cryptoRiskConfig: {
      ...prev.cryptoRiskConfig,
      drawdownBasis: "last_price",
      spreadCircuitBreakerBps: 60,
    },
  }));
  assert.equal(updated.cryptoRiskConfig.drawdownBasis, "last_price");
  assert.equal(updated.cryptoRiskConfig.spreadCircuitBreakerBps, 60);
  resetArchetypeOpsState();
});
