import test from "node:test";
import assert from "node:assert/strict";
import {
  ARCHETYPE_FEATURE_CATALOG,
  CANONICAL_INSTRUMENTS,
  PROP_FIRM_ARCHETYPE_ORDER,
  computeCanonicalMarginAndRisk,
  getEffectiveTraderArchetypes,
  isPropAdminViewEnabledForTenant,
  isTraderRouteEnabledForTenant,
  normalizeBrokerFillSymbol,
  readTenantArchetypeConfig,
  resetArchetypeOpsState,
  resetTenantArchetypeStore,
  setPropAdminTraderVisibility,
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

test("3-tier archetype feature catalog and entitlement gating (Super Admin -> Prop Admin -> Trader)", () => {
  resetTenantArchetypeStore();

  // Every archetype in order must expose Super Admin, Prop Admin, and Trader catalogs
  for (const arch of PROP_FIRM_ARCHETYPE_ORDER) {
    const entry = ARCHETYPE_FEATURE_CATALOG[arch];
    assert.ok(entry.superAdminViews.length > 0);
    assert.ok(entry.propAdminDesks.length > 0);
    assert.ok(entry.traderRoutes.length > 0);
  }

  // Default tenant-alpha: Forex & CFD + Crypto enabled and visible to traders
  const initial = readTenantArchetypeConfig("tenant-alpha");
  assert.deepEqual(initial.enabledArchetypes, ["forex_cfd", "crypto"]);
  assert.deepEqual(getEffectiveTraderArchetypes(initial), ["forex_cfd", "crypto"]);
  assert.equal(isPropAdminViewEnabledForTenant("crypto-risk-breaker", initial), true);
  assert.equal(isPropAdminViewEnabledForTenant("futures-economics", initial), false);
  assert.equal(isTraderRouteEnabledForTenant("/crypto-risk", initial), true);
  assert.equal(isTraderRouteEnabledForTenant("/options-greeks", initial), false);
  assert.equal(isTraderRouteEnabledForTenant("/dashboard", initial), true);

  // Prop Admin cannot publish an archetype Super Admin did not license
  const denied = setPropAdminTraderVisibility("tenant-alpha", "equities_options", true, "Prop Admin");
  assert.equal(denied.ok, false);

  // Prop Admin cannot pause the primary archetype
  const deniedPrimary = setPropAdminTraderVisibility("tenant-alpha", "forex_cfd", false, "Prop Admin");
  assert.equal(deniedPrimary.ok, false);

  // Prop Admin pauses Crypto for traders while keeping Crypto operational desks open for staff
  const paused = setPropAdminTraderVisibility("tenant-alpha", "crypto", false, "Prop Admin");
  assert.equal(paused.ok, true);
  assert.deepEqual(paused.config.enabledArchetypes, ["forex_cfd", "crypto"]);
  assert.deepEqual(getEffectiveTraderArchetypes(paused.config), ["forex_cfd"]);
  assert.equal(isPropAdminViewEnabledForTenant("crypto-risk-breaker", paused.config), true);
  assert.equal(isTraderRouteEnabledForTenant("/crypto-risk", paused.config), false);

  // Super Admin adds Equities & Options -> auto-published to traders while paused Crypto stays paused
  const expanded = updateTenantArchetypeConfig(
    "tenant-alpha",
    { enabledArchetypes: ["forex_cfd", "crypto", "equities_options"] },
    "Super Admin",
  );
  assert.equal(isPropAdminViewEnabledForTenant("options-risk-guard", expanded), true);
  assert.equal(isTraderRouteEnabledForTenant("/options-greeks", expanded), true);
  assert.equal(isTraderRouteEnabledForTenant("/crypto-risk", expanded), false);

  // Super Admin revokes Equities & Options -> immediately hidden from Prop Admin and Trader
  const revoked = updateTenantArchetypeConfig(
    "tenant-alpha",
    { enabledArchetypes: ["forex_cfd", "crypto"] },
    "Super Admin",
  );
  assert.equal(isPropAdminViewEnabledForTenant("options-risk-guard", revoked), false);
  assert.equal(isTraderRouteEnabledForTenant("/options-greeks", revoked), false);

  resetTenantArchetypeStore();
});
