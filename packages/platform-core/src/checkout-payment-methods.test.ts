import test from "node:test";
import assert from "node:assert/strict";
import {
  CHECKOUT_METHOD_CATALOG,
  getTenantCheckoutMethods,
  getActiveTraderCheckoutMethods,
  updatePlatformMethodConfig,
  applyPlatformCheckoutPreset,
  toggleFirmMethodEnabled,
  updateFirmMethodPresentation,
  moveFirmMethodOrder,
  submitCheckoutMethodAccessRequest,
  decideCheckoutMethodAccessRequest,
  readCheckoutAccessRequests,
  resetCheckoutPaymentMethodsStore,
} from "./checkout-payment-methods";

test("seeded defaults for tenant-alpha keep provisioned vs firm-enabled distinct", () => {
  resetCheckoutPaymentMethodsStore();

  const all = getTenantCheckoutMethods("tenant-alpha");
  assert.equal(all.length, CHECKOUT_METHOD_CATALOG.length);

  const byId = Object.fromEntries(all.map((m) => [m.methodId, m]));
  // Provisioned & firm-enabled
  assert.equal(byId.card.platformProvisioned, true);
  assert.equal(byId.card.firmEnabledForTraders, true);
  // Provisioned by platform, disabled by firm admin initially
  assert.equal(byId.apple_google_pay.platformProvisioned, true);
  assert.equal(byId.apple_google_pay.firmEnabledForTraders, false);
  // Not provisioned by platform yet
  assert.equal(byId.local_apm.platformProvisioned, false);
  assert.equal(byId.local_apm.firmEnabledForTraders, false);

  const active = getActiveTraderCheckoutMethods("tenant-alpha", { currency: "USD", amountUsd: 500 });
  assert.deepEqual(
    active.map((m) => m.id),
    ["card", "crypto", "paypal", "skrill"],
  );
});

test("prop firm can toggle provisioned methods on and off, and de-provisioning clears firm enablement", () => {
  resetCheckoutPaymentMethodsStore();

  // Enable apple_google_pay (provisioned, not locked)
  const enableRes = toggleFirmMethodEnabled("tenant-alpha", "apple_google_pay", true);
  assert.equal(enableRes.ok, true);

  // Disable paypal
  const disableRes = toggleFirmMethodEnabled("tenant-alpha", "paypal", false);
  assert.equal(disableRes.ok, true);

  const activeAfterToggle = getActiveTraderCheckoutMethods("tenant-alpha", {
    currency: "USD",
    amountUsd: 500,
  });
  assert.deepEqual(
    activeAfterToggle.map((m) => m.id),
    ["card", "crypto", "skrill", "apple_google_pay"],
  );

  // Platform Admin de-provisions card -> firmEnabledForTraders must drop to false
  const updatedCard = updatePlatformMethodConfig("tenant-alpha", "card", {
    platformProvisioned: false,
  });
  assert.equal(updatedCard.platformProvisioned, false);
  assert.equal(updatedCard.firmEnabledForTraders, false);

  const activeAfterDeprovision = getActiveTraderCheckoutMethods("tenant-alpha", {
    currency: "USD",
    amountUsd: 500,
  });
  assert.equal(activeAfterDeprovision.some((m) => m.id === "card"), false);
});

test("firm toggle rejects unprovisioned methods and platform-locked methods", () => {
  resetCheckoutPaymentMethodsStore();

  // local_apm is unprovisioned for tenant-alpha
  const unprov = toggleFirmMethodEnabled("tenant-alpha", "local_apm", true);
  assert.equal(unprov.ok, false);
  if (!unprov.ok) {
    assert.equal(unprov.reason, "not_provisioned");
  }

  // card on tenant-beta is platformLocked: true
  const locked = toggleFirmMethodEnabled("tenant-beta", "card", false);
  assert.equal(locked.ok, false);
  if (!locked.ok) {
    assert.equal(locked.reason, "platform_locked");
  }
});

test("active trader methods filter by currency and transaction min/max bounds", () => {
  resetCheckoutPaymentMethodsStore();

  // Enable bank_transfer on tenant-alpha (min $250, currencies USD/EUR/GBP)
  toggleFirmMethodEnabled("tenant-alpha", "bank_transfer", true);

  // Amount below $250 excludes bank_transfer
  const lowAmount = getActiveTraderCheckoutMethods("tenant-alpha", {
    currency: "USD",
    amountUsd: 150,
  });
  assert.equal(lowAmount.some((m) => m.id === "bank_transfer"), false);

  // Currency AED excludes paypal, skrill, bank_transfer (only card & crypto support AED in default seed)
  const aedMethods = getActiveTraderCheckoutMethods("tenant-alpha", {
    currency: "AED",
    amountUsd: 1000,
  });
  assert.deepEqual(
    aedMethods.map((m) => m.id),
    ["card", "crypto"],
  );
});

test("sort order, custom presentation, and presets update resolved trader checkout list", () => {
  resetCheckoutPaymentMethodsStore();

  updateFirmMethodPresentation("tenant-alpha", "crypto", {
    customLabel: "Instant Crypto Rail",
    badgeText: "Recommended",
    passFeeToTrader: true,
    traderFeeSurchargePct: 1.5,
  });

  // Move crypto up from position 2 -> position 1
  moveFirmMethodOrder("tenant-alpha", "crypto", "up");

  const active = getActiveTraderCheckoutMethods("tenant-alpha", {
    currency: "USD",
    amountUsd: 990,
  });
  assert.equal(active[0].id, "crypto");
  assert.equal(active[0].displayLabel, "Instant Crypto Rail");
  assert.equal(active[0].badgeText, "Recommended");
  assert.equal(active[0].passFeeToTrader, true);
  assert.equal(active[0].traderFeeSurchargePct, 1.5);

  // Apply eu-uk-regulated preset to tenant-alpha
  applyPlatformCheckoutPreset("tenant-alpha", "eu-uk-regulated");
  const afterPreset = getTenantCheckoutMethods("tenant-alpha");
  const cryptoCfg = afterPreset.find((m) => m.methodId === "crypto")!;
  const localCfg = afterPreset.find((m) => m.methodId === "local_apm")!;
  assert.equal(cryptoCfg.platformProvisioned, false);
  assert.equal(cryptoCfg.firmEnabledForTraders, false);
  assert.equal(localCfg.platformProvisioned, true);
});

test("access request submission and platform admin approval provision the rail", () => {
  resetCheckoutPaymentMethodsStore();

  const req = submitCheckoutMethodAccessRequest({
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    methodId: "local_apm",
    justification: "EU conversion lift with iDEAL & Klarna.",
    requestedBy: "Sarah Chen",
  });
  assert.equal(req.status, "pending");

  const allReqs = readCheckoutAccessRequests();
  assert.equal(allReqs[0].id, req.id);

  const decided = decideCheckoutMethodAccessRequest(
    req.id,
    "approved",
    "Platform Operator",
    "Approved under EU compliance addendum.",
    true,
  );
  assert.ok(decided);
  assert.equal(decided.status, "approved");

  const active = getActiveTraderCheckoutMethods("tenant-alpha", {
    currency: "EUR",
    amountUsd: 500,
  });
  assert.equal(active.some((m) => m.id === "local_apm"), true);
});
