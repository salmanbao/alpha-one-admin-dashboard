import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  INTEGRATION_CATEGORIES,
  OPERATIONAL_PILLARS,
  BYOK_PROVIDER_CATALOG,
  BYOK_EXPANSION_PROVIDERS,
  BYOK_FRONTIER_PROVIDERS,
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
  DEFAULT_FAILOVER_CHAINS,
  setCategoryFailoverOrder,
  rotateMasterVaultKey,
  toggleMasterCircuitBreaker,
  readMasterVaultMap,
  DEFAULT_FLEET_BYOK_ISSUES,
  computeFleetByokSummary,
  upsertTenantDelegatedConnector,
  readTenantDelegatedConnectorsForTenant,
  removeTenantDelegatedConnector,
  resetTenantDelegatedConnectorsForTests,
  buildTenantConnectorSetupUrl,
  evaluatePreCheckoutRisk,
  interpolateS2SPostbackUrl,
  evaluateSoftDeclineCascade,
  type IntegrationCategoryId,
} from "./external-integrations";

describe("Canonical 35-Category BYOK External Integrations Catalog (290 Providers)", () => {
  it("defines all 35 operational categories in canonical order and covers all in tierMatrix", () => {
    assert.equal(INTEGRATION_CATEGORIES.length, 35);
    const ids = new Set(INTEGRATION_CATEGORIES.map((c) => c.id));
    assert.equal(ids.size, 35);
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

  it("contains 290 unique provider definitions (146 baseline + 94 expansion + 50 frontier) with exact wave splits and 7 operational pillars", () => {
    assert.equal(BYOK_EXPANSION_PROVIDERS.length, 94, "Expansion pack must contain exactly 94 providers");
    assert.equal(BYOK_FRONTIER_PROVIDERS.length, 50, "Frontier pack must contain exactly 50 providers");
    assert.equal(BYOK_PROVIDER_CATALOG.length, 290, "Total catalog must contain exactly 290 providers");
    const uniqueIds = new Set(BYOK_PROVIDER_CATALOG.map((p) => p.id));
    assert.equal(uniqueIds.size, 290, "All 290 provider IDs must be unique");

    // Verify exact 3-wave distribution for the 94 expansion providers (34 / 33 / 27)
    const expW1 = BYOK_EXPANSION_PROVIDERS.filter((p) => p.wave === 1).length;
    const expW2 = BYOK_EXPANSION_PROVIDERS.filter((p) => p.wave === 2).length;
    const expW3 = BYOK_EXPANSION_PROVIDERS.filter((p) => p.wave === 3).length;
    assert.equal(expW1, 34, "Expansion Wave 1 must have 34 providers");
    assert.equal(expW2, 33, "Expansion Wave 2 must have 33 providers");
    assert.equal(expW3, 27, "Expansion Wave 3 must have 27 providers");

    // Verify exact 3-wave distribution for the 50 frontier providers (18 / 17 / 15)
    assert.equal(BYOK_FRONTIER_PROVIDERS.filter((p) => p.wave === 1).length, 18, "Frontier Wave 1 must have 18 providers");
    assert.equal(BYOK_FRONTIER_PROVIDERS.filter((p) => p.wave === 2).length, 17, "Frontier Wave 2 must have 17 providers");
    assert.equal(BYOK_FRONTIER_PROVIDERS.filter((p) => p.wave === 3).length, 15, "Frontier Wave 3 must have 15 providers");

    // Verify 7 operational pillars partition all 35 categories and sum to 290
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
    assert.equal(coveredCats.size, 35);
    assert.deepEqual(pillarCounts, [56, 48, 45, 43, 30, 44, 24]);

    // Exact 35-category provider count integrity check (sums to 290)
    const expectedCounts: Record<IntegrationCategoryId, number> = {
      transactional_email: 13,
      sms_whatsapp_push: 9,
      payment_gateways_apms: 24,
      payout_rails_treasury: 20,
      kyc_kyb_aml: 13,
      crypto_kyt: 4,
      trading_platforms: 23,
      market_data_news: 10,
      esign_tax: 7,
      helpdesk_live_chat: 7,
      fraud_chargeback: 7,
      affiliate_tracking: 7,
      reviews_social_proof: 4,
      community_bots: 6,
      ads_analytics: 9,
      crm_automation: 11,
      accounting_erp_bi: 6,
      sso_kms_siem: 11,
      ai_support_voice: 8,
      dns_waf_links: 6,
      cloud_storage_media: 6,
      trader_lms_coaching: 6,
      storefronts_subscriptions: 7,
      journaling_copy_trading: 6,
      gamification_referrals: 5,
      privacy_sanctions_compliance: 6,
      telephony_video_interviews: 6,
      localization_fx_rates: 5,
      prime_liquidity_abook: 6,
      mobile_attribution_iap: 6,
      creators_payout_cards: 6,
      surveys_nps_heatmaps: 5,
      corporate_treasury_etl: 5,
      status_pages_uptime: 5,
      internal_ops_wikis: 5,
    };
    let expectedTotal = 0;
    for (const [catId, expected] of Object.entries(expectedCounts) as Array<[IntegrationCategoryId, number]>) {
      const actual = getCanonicalProvidersByCategory(catId).length;
      assert.equal(actual, expected, `Category ${catId} expected ${expected} providers, found ${actual}`);
      expectedTotal += actual;
    }
    assert.equal(expectedTotal, 290);

    // Verify high-privilege providers require 2FA step-up (payouts, copiers, HYOK KMS, Prime A-Book, Custody, Safe Multi-Sig)
    const highPrivilegeIds = [
      "revolut-business",
      "mercury-bank",
      "bvnk-stablecoin",
      "bridge-xyz",
      "tazapay",
      "tipalti",
      "duplikium-copier",
      "social-trader-tools",
      "aws-kms-vault-hyok",
      "onezero-ecosystem",
      "primexm-xcore",
      "centroid24-bridge",
      "brokeree-liquidity-bridge",
      "goldi-matrix-network",
      "lmax-institutional-fix",
      "bitgo-anchorage-custody",
      "safe-gnosis-multisig",
      "alchemy-helius-rpc",
    ];
    for (const id of highPrivilegeIds) {
      const def = getCanonicalProviderById(id);
      assert.ok(def, `Missing high-privilege provider ${id}`);
      assert.equal(def.requires2FaStepUp, true, `Provider ${id} must require 2FA step-up`);
    }

    for (const provider of BYOK_PROVIDER_CATALOG) {
      assert.ok(provider.fields.length > 0, `Provider ${provider.id} must define config fields`);
      assert.ok(provider.dryRunProbeLabel.trim().length > 5, `Provider ${provider.id} needs dryRunProbeLabel`);
      assert.ok([1, 2, 3].includes(provider.wave), `Provider ${provider.id} wave must be 1, 2, or 3`);
      for (const field of provider.fields) {
        if (field.type === "secret") {
          assert.equal(field.secret, true, `Secret field ${provider.id}.${field.key} must set secret: true`);
          assert.equal(field.defaultValue, undefined, `Secret field ${provider.id}.${field.key} must not embed a defaultValue`);
        }
      }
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

  it("supports tag and name search across all 35 categories", () => {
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
    assert.ok(searchCanonicalProviders("oneZero").some((p) => p.id === "onezero-ecosystem"));
    assert.ok(searchCanonicalProviders("RevenueCat").some((p) => p.id === "revenuecat-iap"));
    assert.ok(searchCanonicalProviders("Statuspage").some((p) => p.id === "atlassian-statuspage"));
    assert.ok(searchCanonicalProviders("Safe").some((p) => p.id === "safe-gnosis-multisig"));
    assert.ok(searchCanonicalProviders("Notion").some((p) => p.id === "notion-rulebook-sync"));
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

    // Validate new expansion providers (AI budget numeric range + GCS JSON)
    const openai = getCanonicalProviderById("openai-api");
    assert.ok(openai);
    const aiErrs = validateProviderConfig(openai, {
      apiKey: "sk-proj-testkey123456",
      defaultModel: "gpt-4o",
      monthlyTokenCapUsd: "5",
    });
    assert.ok(aiErrs.monthlyTokenCapUsd?.includes("at least 10"));

    const gcs = getCanonicalProviderById("google-cloud-storage");
    assert.ok(gcs);
    const gcsErrs = validateProviderConfig(gcs, {
      bucketName: "propfirm-kyc-worm-eu",
      region: "europe-west4",
      serviceAccountJson: "invalid-json",
    });
    assert.equal(gcsErrs.serviceAccountJson, "Must be valid JSON.");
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

    assert.deepEqual(DEFAULT_FAILOVER_CHAINS.ai_support_voice, [
      "openai-api",
      "anthropic-claude",
      "google-gemini-api",
    ]);
    assert.deepEqual(DEFAULT_FAILOVER_CHAINS.privacy_sanctions_compliance, [
      "dow-jones-risk",
      "lexisnexis-bridger",
    ]);
    assert.ok(
      DEFAULT_FLEET_BYOK_ISSUES.some(
        (i) => i.providerId === "openai-api" && i.category === "ai_support_voice",
      ),
      "Fleet telemetry must include OpenAI token budget warning",
    );
    assert.ok(
      DEFAULT_FLEET_BYOK_ISSUES.some(
        (i) => i.providerId === "cloudflare-dns-waf" && i.category === "dns_waf_links",
      ),
      "Fleet telemetry must include Cloudflare SSL DCV warning",
    );

    assert.deepEqual(DEFAULT_FAILOVER_CHAINS.prime_liquidity_abook, [
      "onezero-ecosystem",
      "primexm-xcore",
      "centroid24-bridge",
    ]);
    assert.deepEqual(DEFAULT_FAILOVER_CHAINS.corporate_treasury_etl, [
      "currencycloud-convera",
      "modern-treasury",
    ]);
    assert.deepEqual(DEFAULT_FAILOVER_CHAINS.status_pages_uptime, [
      "atlassian-statuspage",
      "better-stack-uptime",
    ]);
    assert.ok(
      DEFAULT_FLEET_BYOK_ISSUES.some(
        (i) => i.providerId === "onezero-ecosystem" && i.category === "prime_liquidity_abook",
      ),
      "Fleet telemetry must include oneZero A-Book FIX latency warning",
    );
    assert.ok(
      DEFAULT_FLEET_BYOK_ISSUES.some(
        (i) => i.providerId === "atlassian-statuspage" && i.category === "status_pages_uptime",
      ),
      "Fleet telemetry must include Atlassian Statuspage rate-limit warning",
    );

    const summary = computeFleetByokSummary(DEFAULT_FLEET_BYOK_ISSUES);
    assert.equal(summary.categoryBreakdown.length, 35);
    assert.ok(summary.totalActiveConnectors > 150);
    assert.ok(summary.openDlqItems > 0);
  });

  it("masks delegated SendGrid secrets, syncs by tenant, and builds deep-link setup URLs", () => {
    resetTenantDelegatedConnectorsForTests();
    const saved = upsertTenantDelegatedConnector({
      tenantId: "alpha-capital",
      tenantName: "Alpha Capital",
      providerId: "sendgrid",
      category: "transactional_email",
      ownershipMode: "tenant_byok",
      environment: "live",
      config: {
        api_key: "SG.SuperSecretKey99887766ZZ42",
        from_email: "noreply@alphacapital.io",
        from_name: "Alpha Capital Desk",
      },
      webhookSecretFingerprint: "whsec_••••4F2A",
      configuredBy: "platform_super_admin",
      configuredByName: "Alex Morgan",
      dryRunPassed: true,
      dryRunLatencyMs: 142,
      status: "connected",
    });

    assert.equal(saved.id, "alpha-capital:sendgrid");
    assert.equal(saved.config.api_key.includes("SuperSecretKey"), false);
    assert.ok(saved.config.api_key.includes("••••ZZ42"));
    assert.equal(saved.config.from_email, "noreply@alphacapital.io");
    assert.equal(saved.config.from_name, "Alpha Capital Desk");

    const byTenant = readTenantDelegatedConnectorsForTenant("alpha-capital");
    assert.equal(byTenant.length, 1);
    assert.equal(byTenant[0].configuredBy, "platform_super_admin");

    const url = buildTenantConnectorSetupUrl("http://localhost:3000/", "alpha-capital", "sendgrid");
    assert.equal(
      url,
      "http://localhost:3000/?view=marketing-integrations&connect=sendgrid&tenant=alpha-capital",
    );

    removeTenantDelegatedConnector("alpha-capital", "sendgrid");
    assert.equal(readTenantDelegatedConnectorsForTenant("alpha-capital").length, 0);
    resetTenantDelegatedConnectorsForTests();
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
