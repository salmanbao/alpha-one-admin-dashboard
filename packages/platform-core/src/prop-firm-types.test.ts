import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  PROP_FIRM_TYPE_CATALOG,
  PROP_FIRM_TYPE_ORDER,
  buildDefaultFirmProfileConfig,
  getCompatibleFirmTypesForEngine,
  inferPropFirmType,
  isPlatformCompatibleWithFirmType,
  normalizeFirmProfileConfig,
  readTenantFirmProfile,
  resetTenantFirmProfilesStore,
  summarizeFirmTypeMix,
  updateTenantFirmProfile,
} from "./prop-firm-types";

describe("prop-firm-types domain model", () => {
  beforeEach(() => {
    resetTenantFirmProfilesStore();
  });

  it("defines all four required prop firm archetypes with full specs", () => {
    assert.deepEqual(PROP_FIRM_TYPE_ORDER, [
      "fx_cfd",
      "futures",
      "equities_options",
      "crypto",
    ]);

    assert.ok(PROP_FIRM_TYPE_CATALOG.fx_cfd.supportedPlatforms.includes("MetaTrader 4"));
    assert.ok(PROP_FIRM_TYPE_CATALOG.fx_cfd.supportedPlatforms.includes("MetaTrader 5"));
    assert.ok(PROP_FIRM_TYPE_CATALOG.fx_cfd.supportedPlatforms.includes("cTrader"));
    assert.ok(PROP_FIRM_TYPE_CATALOG.fx_cfd.supportedPlatforms.includes("TradeLocker"));
    assert.ok(PROP_FIRM_TYPE_CATALOG.fx_cfd.assetClasses.includes("Energies"));

    assert.ok(PROP_FIRM_TYPE_CATALOG.futures.supportedPlatforms.includes("Rithmic"));
    assert.ok(PROP_FIRM_TYPE_CATALOG.futures.supportedPlatforms.includes("Tradovate"));
    assert.equal(PROP_FIRM_TYPE_CATALOG.futures.supportsContractExpirations, true);
    assert.ok(PROP_FIRM_TYPE_CATALOG.futures.supportedDrawdownModels.includes("trailing_intraday"));
    assert.ok(PROP_FIRM_TYPE_CATALOG.futures.supportedDrawdownModels.includes("static"));

    assert.ok(PROP_FIRM_TYPE_CATALOG.equities_options.supportedPlatforms.includes("DAS Trader"));
    assert.equal(PROP_FIRM_TYPE_CATALOG.equities_options.supportsShortingMargin, true);
    assert.equal(PROP_FIRM_TYPE_CATALOG.equities_options.supportsContractExpirations, true);

    assert.equal(PROP_FIRM_TYPE_CATALOG.crypto.is24x7, true);
    assert.equal(PROP_FIRM_TYPE_CATALOG.crypto.supportsPerpetualFunding, true);
  });

  it("checks platform and engine compatibility accurately", () => {
    assert.equal(isPlatformCompatibleWithFirmType("MetaTrader 4", "fx_cfd"), true);
    assert.equal(isPlatformCompatibleWithFirmType("Rithmic", "fx_cfd"), false);
    assert.equal(isPlatformCompatibleWithFirmType("Rithmic", "futures"), true);
    assert.equal(isPlatformCompatibleWithFirmType("Sterling Trader", "equities_options"), true);
    assert.equal(isPlatformCompatibleWithFirmType("Bybit Institutional", "crypto"), true);

    assert.deepEqual(getCompatibleFirmTypesForEngine("MT4"), ["fx_cfd"]);
    assert.deepEqual(getCompatibleFirmTypesForEngine("Rithmic"), ["futures"]);
    assert.ok(getCompatibleFirmTypesForEngine("DXTrade").includes("crypto"));
    assert.ok(getCompatibleFirmTypesForEngine("DXTrade").includes("equities_options"));
  });

  it("infers prop firm type from explicit field, tenant id, or name", () => {
    assert.equal(inferPropFirmType({ id: "tenant-alpha" }), "fx_cfd");
    assert.equal(inferPropFirmType({ id: "tenant-beta" }), "crypto");
    assert.equal(inferPropFirmType({ id: "tenant-gamma" }), "futures");
    assert.equal(inferPropFirmType({ id: "tenant-delta" }), "equities_options");
    assert.equal(inferPropFirmType({ id: "custom-1", firmType: "futures" }), "futures");
    assert.equal(inferPropFirmType({ id: "custom-2", name: "Nova Digital Crypto" }), "crypto");
    assert.equal(inferPropFirmType({ id: "custom-3", name: "Apex Equity Options" }), "equities_options");
    assert.equal(inferPropFirmType({ id: "custom-4", name: "Summit CME Futures" }), "futures");
    assert.equal(inferPropFirmType({ id: "custom-5", name: "Prime Capital" }), "fx_cfd");
  });

  it("summarizes fleet mix across all four archetypes", () => {
    const mix = summarizeFirmTypeMix([
      { id: "tenant-alpha" },
      { id: "tenant-beta" },
      { id: "tenant-gamma" },
      { id: "tenant-delta" },
      { id: "custom-fx", firmType: "fx_cfd" },
    ]);
    assert.equal(mix.total, 5);
    assert.deepEqual(mix.byType, {
      fx_cfd: 2,
      futures: 1,
      equities_options: 1,
      crypto: 1,
    });
  });

  it("normalizes invalid overrides and updates stored firm profiles cleanly", () => {
    const fallback = normalizeFirmProfileConfig(
      { firmType: "invalid" as never, supportedPlatforms: [], defaultLeverage: -5 },
      "tenant-x",
      "equities_options",
    );
    assert.equal(fallback.firmType, "equities_options");
    assert.equal(fallback.primaryPlatform, "DAS Trader");
    assert.equal(fallback.defaultLeverage, 4);

    const def = buildDefaultFirmProfileConfig("tenant-new", "futures", "QA");
    assert.equal(def.drawdownModel, "trailing_intraday");

    // Switching archetype resets defaults to the target archetype while keeping overrides
    const updated = updateTenantFirmProfile("tenant-alpha", {
      firmType: "futures",
      supportedPlatforms: ["Rithmic", "Tradovate"],
      drawdownModel: "trailing_eod",
    });
    assert.equal(updated.firmType, "futures");
    assert.equal(updated.drawdownModel, "trailing_eod");
    assert.deepEqual(updated.supportedPlatforms, ["Rithmic", "Tradovate"]);
    assert.equal(readTenantFirmProfile("tenant-alpha").primaryPlatform, "Rithmic");
  });
});
