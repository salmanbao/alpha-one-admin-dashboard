import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_EMBED_WIDGET_CONFIG,
  computeMirroredRiskPreview,
  computePredictionPayoff,
  formatDisplayCurrency,
  generateWidgetEmbedSnippet,
  getAccountPayoutLock,
  getLocaleDirection,
  isAccountPayoutLocked,
  placePredictionOrder,
  releaseAccountPayoutLock,
  resetAccountPayoutLocks,
  resetPredictionMarkets,
  setAccountPayoutLock,
} from "./ui-ux-governance";

test("locale direction and currency formatting support RTL Arabic and multi-currency conversion", () => {
  assert.equal(getLocaleDirection("en"), "ltr");
  assert.equal(getLocaleDirection("ar"), "rtl");
  assert.equal(getLocaleDirection("es"), "ltr");
  assert.equal(getLocaleDirection("fr"), "ltr");

  assert.equal(formatDisplayCurrency(1000, "USD", { decimals: 0 }), "$1,000");
  assert.equal(formatDisplayCurrency(1000, "EUR", { decimals: 0 }), "€920");
  assert.equal(formatDisplayCurrency(1000, "GBP", { decimals: 0 }), "£790");
  assert.equal(formatDisplayCurrency(1000, "AED", { decimals: 0 }), "AED 3,670");
  assert.equal(formatDisplayCurrency(-250, "USD", { signed: true, decimals: 0 }), "-$250");
  assert.equal(formatDisplayCurrency(250, "USD", { signed: true, decimals: 0 }), "+$250");
});

test("pending-payout account lock toggles cleanly across portals", () => {
  resetAccountPayoutLocks();
  assert.equal(isAccountPayoutLocked("ACC-90210"), false);

  setAccountPayoutLock({
    accountId: "ACC-90210",
    payoutId: "PO-8812",
    requestedAmountUsd: 4250,
    reason: "Pending risk desk verification",
    lockedBy: "Payout Operations",
  });
  assert.equal(isAccountPayoutLocked("ACC-90210"), true);
  assert.equal(getAccountPayoutLock("ACC-90210")?.payoutId, "PO-8812");

  releaseAccountPayoutLock("ACC-90210");
  assert.equal(isAccountPayoutLocked("ACC-90210"), false);
});

test("A-Book copy-mirroring risk preview calculates exposure and utilization deterministically", () => {
  const active = computeMirroredRiskPreview({
    accountSizeUsd: 200_000,
    multiplier: 1.5,
    maxDailyRiskUsd: 6_000,
    projectedDailyPnlUsd: 1_200,
    enabled: true,
  });
  assert.equal(active.mirroredExposureUsd, 300_000);
  assert.equal(active.projectedDailyPnlUsd, 1_800);
  assert.equal(active.riskUtilizationPct, 90);
  assert.equal(active.status, "Elevated");

  const paused = computeMirroredRiskPreview({
    accountSizeUsd: 200_000,
    multiplier: 1.5,
    maxDailyRiskUsd: 6_000,
    projectedDailyPnlUsd: 1_200,
    enabled: false,
  });
  assert.equal(paused.mirroredExposureUsd, 0);
  assert.equal(paused.projectedDailyPnlUsd, 0);
});

test("embeddable widget snippet generator encodes tenant, theme, locale, and accent color", () => {
  const snippets = generateWidgetEmbedSnippet({
    ...DEFAULT_EMBED_WIDGET_CONFIG,
    tenantId: "nova-funding",
    widgetType: "payout_ticker",
    surfaceTheme: "dark",
    locale: "ar",
    currency: "AED",
    accentColor: "#0F766E",
  });
  assert.match(snippets.scriptTag, /tenant=nova-funding/);
  assert.match(snippets.scriptTag, /widget=payout_ticker/);
  assert.match(snippets.scriptTag, /theme=dark/);
  assert.match(snippets.scriptTag, /locale=ar/);
  assert.match(snippets.iframeTag, /accent=0F766E/);
});

test("prediction market payoff math and order placement enforce implied odds and minimum stake", () => {
  resetPredictionMarkets();
  const payoff = computePredictionPayoff("YES", 200, 50);
  assert.equal(payoff.contractPriceCents, 50);
  assert.equal(payoff.contractsCount, 400);
  assert.equal(payoff.maxPayoutUsd, 400);
  assert.equal(payoff.netProfitUsd, 200);
  assert.equal(payoff.returnMultiple, 2);

  const tooSmall = placePredictionOrder({ eventId: "pm-fed-cut", side: "YES", stakeUsd: 5 });
  assert.equal(tooSmall.ok, false);

  const placed = placePredictionOrder({ eventId: "pm-fed-cut", side: "NO", stakeUsd: 250 });
  assert.equal(placed.ok, true);
  assert.equal(placed.position?.side, "NO");
  assert.equal(placed.position?.entryPriceCents, 36);
});
