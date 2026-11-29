import test from "node:test";
import assert from "node:assert/strict";

// Install minimal browser window + localStorage shim before importing stores
function installStorageMock() {
  const store = new Map<string, string>();
  const listeners = new Map<string, Set<() => void>>();
  (globalThis as unknown as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    addEventListener: (ev: string, fn: () => void) => {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev)!.add(fn);
    },
    removeEventListener: (ev: string, fn: () => void) => {
      listeners.get(ev)?.delete(fn);
    },
  };
  return store;
}

test("tax-currency-store: addCurrency, saveExchangeRate, addTaxRule, and refreshExchangeRates persist state", async () => {
  const mem = installStorageMock();
  const {
    readTaxCurrency,
    addCurrency,
    saveExchangeRate,
    addTaxRule,
    refreshExchangeRates,
  } = await import("./tax-currency-store");

  // Validate duplicate & malformed currency rejection
  const badCode = addCurrency({ code: "US", name: "Short", symbol: "$", rate: 1, precision: 2 });
  assert.equal(badCode.ok, false);

  const dup = addCurrency({ code: "USD", name: "US Dollar", symbol: "$", rate: 1, precision: 2 });
  assert.equal(dup.ok, false);

  // Create valid currency
  const created = addCurrency({ code: "chf", name: "Swiss Franc", symbol: "CHF", rate: 0.884, precision: 2 });
  assert.equal(created.ok, true);
  const afterCurrency = readTaxCurrency();
  const chf = afterCurrency.currencies.find((c) => c.code === "CHF");
  assert.ok(chf);
  assert.equal(chf.rate, 0.884);
  assert.equal(chf.enabled, true);

  // Update rate
  const rateRes = saveExchangeRate("CHF", 0.89);
  assert.equal(rateRes.title, "Exchange rate saved");
  assert.equal(readTaxCurrency().currencies.find((c) => c.code === "CHF")?.rate, 0.89);

  // Add tax rule validation + creation
  const badTax = addTaxRule({ region: "Nowhere", type: "VAT", rate: 140, inclusive: true, appliesTo: "All" });
  assert.equal(badTax.ok, false);

  const okTax = addTaxRule({
    region: "Canada (ON)",
    type: "HST",
    rate: 13,
    inclusive: false,
    appliesTo: "All subscription plans",
  });
  assert.equal(okTax.ok, true);
  assert.equal(readTaxCurrency().taxRules[0]?.region, "Canada (ON)");
  assert.equal(readTaxCurrency().taxRules[0]?.rate, 13);

  // Refresh rates bumps non-default currencies and writes timestamp
  const syncRes = refreshExchangeRates();
  assert.ok(syncRes.updatedCount >= 6);
  const synced = readTaxCurrency();
  assert.ok(synced.lastSyncedAt);
  assert.equal(synced.currencies.find((c) => c.code === "USD")?.rate, 1.0);
  assert.ok((synced.currencies.find((c) => c.code === "CHF")?.rate ?? 0) > 0.89);
  assert.ok(mem.has("pfaas:platform-admin:tax-currency"));
});
