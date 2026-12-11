import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCheckoutBreakdown,
  checkCountryEligibility,
  DEFAULT_SUPPORT_MACROS,
  diffChallengeRuleSpecs,
  interpolateSupportMacro,
  type ChallengeRuleSpec,
} from "./prop-benchmarks";

test("checkCountryEligibility blocks sanctioned jurisdictions and custom firm-blocked countries", () => {
  const iran = checkCountryEligibility("Iran");
  assert.equal(iran.allowed, false);
  assert.equal(iran.code, "OFAC_SANCTIONED");

  const kp = checkCountryEligibility("KP");
  assert.equal(kp.allowed, false);

  const uae = checkCountryEligibility("United Arab Emirates");
  assert.equal(uae.allowed, true);

  const customBlocked = checkCountryEligibility("Pakistan", ["Pakistan", "Nigeria"]);
  assert.equal(customBlocked.allowed, false);
  assert.equal(customBlocked.code, "REGULATORY_RESTRICTED");
});

test("calculateCheckoutBreakdown computes add-ons, coupons, and affiliate attribution accurately", () => {
  const result = calculateCheckoutBreakdown(
    500,
    { split90: true, noTimeLimit: true, resetProtection: true },
    "apex10",
    "ib_dubai_01",
  );
  // Add-ons: 15% + 10% + 12% = 37% of 500 = 185 -> preDiscount = 685
  // Discount 10% of 685 = 68.50 -> subtotal = 616.50
  assert.equal(result.addonsUsd, 185);
  assert.equal(result.discountPct, 10);
  assert.equal(result.discountUsd, 68.5);
  assert.equal(result.subtotalUsd, 616.5);
  assert.equal(result.couponCode, "APEX10");
  assert.equal(result.affiliateCode, "IB_DUBAI_01");
});

test("diffChallengeRuleSpecs identifies exact field changes between immutable rule versions", () => {
  const v1: ChallengeRuleSpec = {
    phases: 2,
    phase1TargetPct: 8,
    phase2TargetPct: 5,
    dailyLossPct: 5,
    maxDrawdownPct: 10,
    drawdownBasis: "static_balance",
    consistencyMaxDayPct: 40,
    minTradingDays: 5,
    maxLotSize: 20,
    newsTradingAllowed: true,
    weekendHoldingAllowed: true,
    eaAllowed: true,
    copyTradingAllowed: false,
    basePriceUsd: 499,
    addonsEnabled: ["split90", "resetProtection"],
  };

  const v2: ChallengeRuleSpec = {
    ...v1,
    dailyLossPct: 4,
    drawdownBasis: "trailing_equity",
    newsTradingAllowed: false,
    basePriceUsd: 549,
  };

  const diffs = diffChallengeRuleSpecs(v1, v2);
  assert.equal(diffs.length, 4);
  assert.ok(diffs.some((d) => d.field === "dailyLossPct" && d.previous === "5" && d.next === "4"));
  assert.ok(diffs.some((d) => d.field === "newsTradingAllowed" && d.next === "Prohibited"));
});

test("interpolateSupportMacro substitutes trader name, account ID, and ticket ID", () => {
  const macro = DEFAULT_SUPPORT_MACROS[0];
  const rendered = interpolateSupportMacro(macro.body, {
    traderName: "Alex Rivera",
    accountId: "ACC-90210",
    ticketId: "TK-441",
  });
  assert.ok(rendered.includes("Alex Rivera"));
  assert.ok(rendered.includes("ACC-90210"));
  assert.ok(!rendered.includes("{{trader_name}}"));
});
