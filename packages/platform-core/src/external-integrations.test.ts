import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  INTEGRATION_CATEGORIES,
  OPERATIONAL_PILLARS,
  BYOK_PROVIDER_CATALOG,
  BYOK_EXPANSION_PROVIDERS,
  maskSecretFingerprint,
  generateTenantWebhookUrl,
  generateHmacSigningSecret,
  getCanonicalProviderById,
  getCanonicalProvidersByCategory,
  searchCanonicalProviders,
  validateProviderConfig,
  DEFAULT_BYOK_ENTITLEMENT_POLICY,
  resolveTenantCategoryAccess,
  updateTierByokPolicy,
  setTenantByokOverride,
  removeTenantByokOverride,
  resetByokEntitlementPolicyForTests,
  readFailoverChains,
  setCategoryFailoverOrder,
  rotateMasterVaultKey,
  toggleMasterCircuitBreaker,
  readMasterVaultMap,
  DEFAULT_FLEET_BYOK_ISSUES,
  computeFleetByokSummary,
  evaluatePreCheckoutRisk,
  interpolateS2SPostbackUrl,
  evaluateSoftDeclineCascade,
} from "./external-integrations";

describe("Canonical 28-Category BYOK External Integrations Catalog (240 Providers)", () => {
  it("defines all 28 operational categories in canonical order and covers all in tierMatrix", () => {
    assert.equal(INTEGRATION_CATEGORIES.length, 28);
    const ids = new Set(INTEGRATION_CATEGORIES.map((c) => c.id));
    assert.equal(ids.size, 28);
    INTEGRATION_CATEGORIES.forEach((cat, idx) => {
      assert.equal(cat.order, idx + 1);
      const count = getCanonicalProvidersByCategory(cat.id).length;
      assert.ok(count >= 4, `Category ${cat.id} should have at least 4 providers, found ${count}`);
      assert.ok(
        DEFAULT_BYOK_ENTITLEMENT_POLICY.tierMatrix[cat.id],
        `Category ${cat.id} must exist in DEFAULT_BYOK_ENTITLEMENT_POLICY.tierMatrix`,
      );
    });
  });

  it("contains 240 unique provider definitions (146 baseline + 94 expansion) with exact 3-wave split and 7 operational pillars", () => {
    assert.equal(BYOK_EXPANSION_PROVIDERS.length, 94, "Expansion pack must contain exactly 94 providers");
    assert.equal(BYOK_PROVIDER_CATALOG.length, 240, "Total catalog must contain exactly 240 providers");
    const uniqueIds = new Set(BYOK_PROVIDER_CATALOG.map((p) => p.id));
    assert.equal(uniqueIds.size, 240, "All 240 provider IDs must be unique");

    // Verify exact 3-wave distribution for the 94 expansion providers (34 / 33 / 27)
    const expW1 = BYOK_EXPANSION_PROVIDERS.filter((p) => p.wave === 1).length;
    const expW2 = BYOK_EXPANSION_PROVIDERS.filter((p) => p.wave === 2).length;
    const expW3 = BYOK_EXPANSION_PROVIDERS.filter((p) => p.wave === 3).length;
    assert.equal(expW1, 34, "Expansion Wave 1 must have 34 providers");
    assert.equal(expW2, 33, "Expansion Wave 2 must have 33 providers");
    assert.equal(expW3, 27, "Expansion Wave 3 must have 27 providers");

    // Verify 7 operational pillars partition all 28 categories and sum to 240
    assert.equal(OPERATIONAL_PILLARS.length, 7);
    const coveredCats = new Set<string>();
    const pillarCounts = OPERATIONAL_PILLARS.map((pillar) => {
      let sum = 0;
      for (const catId of pillar.categories) {
        assert.ok(!coveredCats.has(catId), `Duplicate category ${catId} across pillars`);
        coveredCats.add(catId);
        sum += getCanonicalProvidersByCategory(catId).length;
      }
      return sum;
    });
    assert.equal(coveredCats.size, 28);
    assert.deepEqual(pillarCounts, [47, 35, 35, 41, 30, 34, 18]);

    // Verify all 6 new payout rails require 2FA step-up
    const newPayoutIds = [
      "revolut-business",
      "mercury-bank",
      "bvnk-stablecoin",
      "bridge-xyz",
      "tazapay",
      "tipalti",
    ];
    for (const id of newPayoutIds) {
      const def = getCanonicalProviderById(id);
      assert.ok(def, `Missing payout rail ${id}`);
      assert.equal(def.requires2FaStepUp, true, `Payout rail ${id} must require 2FA step-up`);
    }

    for (const provider of BYOK_PROVIDER_CATALOG) {
      assert.ok(provider.fields.length > 0, `Provider ${provider.id} must define config fields`);
      assert.ok(provider.dryRunProbeLabel.trim().length > 5, `Provider ${provider.id} needs dryRunProbeLabel`);
      assert.ok([1, 2, 3].includes(provider.wave), `Provider ${provider.id} wave must be 1, 2, or 3`);
    }
  });

  it("preserves backward compatibility for all 15 prop-admin registry IDs and key platform-admin catalog IDs", () => {
    const legacyRegistryIds = [
      "klaviyo",
      "mailchimp",
      "sendgrid",
      "listmonk",
      "mautic",
      "phplist",
      "meta-pixel",
      "google-ads",
      "ga4",
      "discord",
      "slack",
      "n8n",
      "zapier",
      "hubspot",
      "custom-rest",
    ];
    for (const id of legacyRegistryIds) {
      assert.ok(getCanonicalProviderById(id), `Legacy registry ID ${id} must resolve`);
    }

    const legacyPlatformIds = [
      "metaapi",
      "veriff",
      "sumsub",
      "nowpayments",
      "postmark",
      "twilio",
      "match2pay",
      "riseworks",
      "wise",
      "paypal-payouts",
      "skrill-payouts",
      "broker-bridge",
    ];
    for (const id of legacyPlatformIds) {
      assert.ok(getCanonicalProviderById(id), `Legacy platform provider ID ${id} must resolve`);
    }
  });

  it("supports tag and name search across all 28 categories", () => {
    assert.ok(searchCanonicalProviders("PIX").some((p) => p.id === "dlocal"));
    assert.ok(searchCanonicalProviders("WhatsApp").some((p) => p.id === "meta-whatsapp"));
    assert.ok(searchCanonicalProviders("MT5").some((p) => p.id === "mt5_tradelocker"));
    assert.ok(searchCanonicalProviders("Xero").some((p) => p.id === "xero"));
    assert.ok(searchCanonicalProviders("Trustpilot").some((p) => p.id === "trustpilot"));
    assert.ok(searchCanonicalProviders("OpenAI").some((p) => p.id === "openai-api"));
    assert.ok(searchCanonicalProviders("Shopify").some((p) => p.id === "shopify-headless"));
    assert.ok(searchCanonicalProviders("TradeZella").some((p) => p.id === "tradezella"));
    assert.ok(searchCanonicalProviders("Cloudflare R2").some((p) => p.id === "cloudflare-r2"));
    assert.ok(searchCanonicalProviders("DeepL").some((p) => p.id === "deepl-api"));
  });

  it("masks secrets via fingerprint without ever leaking the middle body", () => {
    const raw = "sk_live_9876543210abcdef9a2f";
    const masked = maskSecretFingerprint(raw);
    assert.equal(masked, "sk_live_••••9a2f");
    assert.ok(!masked.includes("9876543210"));
    assert.equal(maskSecretFingerprint("abc"), "••••");
    assert.equal(maskSecretFingerprint(""), "••••");
    assert.equal(maskSecretFingerprint("whsec_abcdef1234569F4A"), "whsec_••••9F4A");
  });

  it("generates tenant-scoped webhook URLs and HMAC secrets", () => {
    const url = generateTenantWebhookUrl("Alpha Capital", "stripe");
    assert.equal(url, "https://hooks.pfaas.io/v1/alpha-capital/stripe");
    const secret = generateHmacSigningSecret("seed-1");
    assert.ok(secret.startsWith("whsec_"));
    assert.ok(secret.length >= 18);
  });

  it("validates required, URL, JSON, and numeric range config fields", () => {
    const smtp = getCanonicalProviderById("custom-smtp");
    assert.ok(smtp);
    const errs = validateProviderConfig(smtp, {
      host: "smtp.propfirm.io",
      port: "70000",
      encryption: "STARTTLS",
      username: "bot",
      password: "supersecretpassword",
      fromEmail: "alerts@propfirm.io",
    });
    assert.ok(errs.port?.includes("at most 65535"));

    const fcm = getCanonicalProviderById("firebase-fcm");
    assert.ok(fcm);
    const jsonErrs = validateProviderConfig(fcm, {
      projectId: "prop-app",
      serviceAccountJson: "{not-valid-json",
    });
    assert.equal(jsonErrs.serviceAccountJson, "Must be valid JSON.");

    const okErrs = validateProviderConfig(fcm, {
      projectId: "prop-app",
      serviceAccountJson: '{"type":"service_account"}',
    });
    assert.deepEqual(okErrs, {});
  });

  it("enforces SaaS tier BYOK governance matrix and per-tenant overrides", () => {
    resetByokEntitlementPolicyForTests();
    const starterStripe = resolveTenantCategoryAccess(
      DEFAULT_BYOK_ENTITLEMENT_POLICY,
      "new-firm",
      "starter",
      "payment_gateways_apms",
    );
    assert.equal(starterStripe.accessMode, "pool_only");
    assert.equal(starterStripe.canUsePool, true);
    assert.equal(starterStripe.canUseByok, false);
    assert.equal(starterStripe.requiredTierForByok, "growth");

    // Per-tenant override unlocks BYOK for apex-funded on Starter
    const apexOverride = resolveTenantCategoryAccess(
      DEFAULT_BYOK_ENTITLEMENT_POLICY,
      "apex-funded",
      "starter",
      "payment_gateways_apms",
    );
    assert.equal(apexOverride.isOverride, true);
    assert.equal(apexOverride.canUseByok, true);

    // Super Admin changes Growth payments to pool_only
    const updated = updateTierByokPolicy("payment_gateways_apms", "growth", "pool_only");
    const growthAfter = resolveTenantCategoryAccess(
      updated,
      "alpha-capital",
      "growth",
      "payment_gateways_apms",
    );
    assert.equal(growthAfter.canUseByok, false);
    assert.equal(growthAfter.requiredTierForByok, "enterprise");

    // Add and remove override
    const withOvr = setTenantByokOverride({
      tenantId: "alpha-capital",
      tenantName: "Alpha Capital",
      tenantTier: "growth",
      category: "sso_kms_siem",
      accessMode: "byok_allowed",
      reason: "Enterprise security pilot",
      updatedBy: "Super Admin",
    });
    assert.equal(
      resolveTenantCategoryAccess(withOvr, "alpha-capital", "growth", "sso_kms_siem").canUseByok,
      true,
    );
    const createdOvr = withOvr.tenantOverrides.find(
      (o) => o.tenantId === "alpha-capital" && o.category === "sso_kms_siem",
    );
    assert.ok(createdOvr);
    const afterRemove = removeTenantByokOverride(createdOvr.id);
    assert.equal(
      resolveTenantCategoryAccess(afterRemove, "alpha-capital", "growth", "sso_kms_siem").isDisabled,
      true,
    );
    resetByokEntitlementPolicyForTests();
  });

  it("updates failover chains, rotates master vault keys with fingerprint masking, and summarizes fleet telemetry", () => {
    const chains = setCategoryFailoverOrder("transactional_email", ["resend", "postmark", "aws-ses"]);
    assert.deepEqual(chains.transactional_email, ["resend", "postmark", "aws-ses"]);
    assert.deepEqual(readFailoverChains().transactional_email, ["resend", "postmark", "aws-ses"]);

    const rotated = rotateMasterVaultKey("stripe", "sk_live_000011112222ABCD", "Elena Vance", 24);
    assert.equal(rotated.fingerprint, "sk_live_••••ABCD");
    assert.ok(rotated.graceFingerprint);

    const tripped = toggleMasterCircuitBreaker("stripe", true, "Elena Vance");
    assert.equal(tripped.circuitBreakerTripped, true);
    assert.equal(tripped.status, "down");
    assert.equal(readMasterVaultMap().stripe.circuitBreakerTripped, true);

    const summary = computeFleetByokSummary(DEFAULT_FLEET_BYOK_ISSUES);
    assert.equal(summary.categoryBreakdown.length, 28);
    assert.ok(summary.totalActiveConnectors > 150);
    assert.ok(summary.openDlqItems > 0);
  });

  it("preserves legacy checkout risk, S2S postback, and soft-decline cascade helpers", () => {
    const risk = evaluatePreCheckoutRisk({
      deviceRiskScore: 88,
      isVpnOrTor: true,
      disposableEmail: false,
      priorChargebackOnDevice: false,
    });
    assert.equal(risk.action, "block_checkout");

    const url = interpolateS2SPostbackUrl(
      "https://tracknow.io/pb?click_id={click_id}&amount={net_revenue}",
      { click_id: "c1", order_id: "o1", net_revenue: -549, coupon: "TEST" },
    );
    assert.ok(url.includes("amount=-549"));

    const cascade = evaluateSoftDeclineCascade({
      declineCode: "do_not_honor",
      cascadeEnabled: true,
      primaryMidName: "NMI",
      fallbackMidName: "Stripe",
    });
    assert.equal(cascade.shouldCascade, true);
    assert.equal(cascade.targetMid, "Stripe");
  });
});
