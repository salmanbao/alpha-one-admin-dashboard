import test from "node:test";
import assert from "node:assert/strict";
import {
  TRADER_UI_TRANSLATIONS,
  UI_LOCALE_ORDER,
  UI_LOCALE_SPECS,
  formatDisplayCurrency,
  getLocaleDirection,
  translateTraderCopy,
  translateUi,
} from "./ui-ux-governance";

test("UI_LOCALE_SPECS defines all 6 required locales with Arabic set to RTL", () => {
  assert.deepEqual(UI_LOCALE_ORDER, ["en", "ar", "es", "pt-BR", "zh", "fr"]);
  assert.equal(getLocaleDirection("ar"), "rtl");
  assert.equal(getLocaleDirection("en"), "ltr");
  assert.equal(getLocaleDirection("pt-BR"), "ltr");
  assert.equal(getLocaleDirection("zh"), "ltr");
  for (const locale of UI_LOCALE_ORDER) {
    assert.ok(UI_LOCALE_SPECS[locale].nativeLabel.length > 0);
  }
});

test("TRADER_UI_TRANSLATIONS provides complete translations across all 6 locales for 30+ core keys", () => {
  const keys = Object.keys(TRADER_UI_TRANSLATIONS);
  assert.ok(keys.length >= 30, `Expected >= 30 translation keys, found ${keys.length}`);
  for (const key of keys) {
    for (const locale of UI_LOCALE_ORDER) {
      const value = TRADER_UI_TRANSLATIONS[key][locale];
      assert.ok(
        typeof value === "string" && value.trim().length > 0,
        `Missing translation for key "${key}" in locale "${locale}"`,
      );
    }
  }
});

test("translateUi and translateTraderCopy resolve route headings, aliases, and fallbacks cleanly", () => {
  assert.equal(translateUi("nav.performance_analytics", "ar"), "تحليلات الأداء");
  assert.equal(translateUi("nav.performance_analytics", "pt-BR"), "Análise de Desempenho");
  assert.equal(translateUi("nav.performance_analytics", "zh"), "绩效分析");
  assert.equal(translateUi("unknown.key", "ar", "Fallback Copy"), "Fallback Copy");

  assert.equal(translateTraderCopy("Performance Analytics", "ar"), "تحليلات الأداء");
  assert.equal(translateTraderCopy("Risk & Exposure Monitor", "es"), "Monitor de Riesgo y Exposición");
  assert.equal(translateTraderCopy("Payout History", "fr"), "Paiements & Retraits");
  assert.equal(translateTraderCopy("Performance Analytics", "en"), "Performance Analytics");
});

test("formatDisplayCurrency converts USD accurately across supported display currencies", () => {
  assert.equal(formatDisplayCurrency(1000, "USD"), "$1,000.00");
  assert.equal(formatDisplayCurrency(1000, "EUR"), "€920.00");
  assert.equal(formatDisplayCurrency(1000, "AED"), "AED 3,670.00");
  assert.equal(formatDisplayCurrency(-250, "USD"), "-$250.00");
});
