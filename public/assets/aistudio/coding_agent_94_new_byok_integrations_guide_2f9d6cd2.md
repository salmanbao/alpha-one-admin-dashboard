# Coding-Agent Implementation Guide: Expanding the BYOK External Integrations Catalog from 146 to 240 Providers (28 Categories)

**Target Repository:** `salmanbao/alpha-one-admin-dashboard` (Baseline commit `69711e53`)
**Scope:** Add **94 new external BYOK integrations** (**10 brand-new categories / 59 providers** + **35 regional & enterprise fills inside 7 existing categories**) into `@pfaas/platform-core` and propagate all UI/UX, governance, failover, icon, and test updates across `apps/prop-admin` and `apps/platform-admin`.
**Outcome:** `INTEGRATION_CATEGORIES.length === 28`, `BYOK_PROVIDER_CATALOG.length === 240`, zero TypeScript errors across all workspaces, and full green Vitest/Node test runs.

---

## 1. Exact File Change Manifest

Modify only the files below (no new pages or parallel registries needed—both dashboards hydrate dynamically from `@pfaas/platform-core`):

| File | Required Changes |
| :--- | :--- |
| `packages/platform-core/src/byok-integrations-catalog.ts` | Expand `IntegrationCategoryId` (18 → 28), append Categories 19–28 to `INTEGRATION_CATEGORIES`, append 35 fills into existing category sections + 59 providers in Categories 19–28 of `BYOK_PROVIDER_CATALOG` (total 240), update `buildDefaultTierMatrix()`, `DEFAULT_FAILOVER_CHAINS`, and `DEFAULT_FLEET_BYOK_ISSUES`. |
| `apps/prop-admin/src/modules/integrations/types.ts` | Append the 10 new `shortLabel` values to `CONNECTOR_CATEGORIES` (lines 25–44) so `ConnectorCategory` matches all 28 categories. |
| `apps/prop-admin/src/modules/integrations/registry.ts` | Import 10 Lucide icons and add all 10 new `IntegrationCategoryId` entries to the exhaustive `CATEGORY_ICON_MAP` (lines 45–67). |
| `apps/prop-admin/src/modules/integrations/pages/integrations-hub-page.tsx` | Replace hardcoded `"18"` labels (lines 847, 878, 920, 1043, 1249) with `${INTEGRATION_CATEGORIES.length}`; add a pillar/domain quick-filter bar above the 28-category pill rail so admins don't scroll through 28 flat pills. |
| `apps/prop-admin/src/modules/integrations/add-connector-wizard.tsx` | Replace hardcoded `"18"` labels (lines 509, 545, 548, 701) with `${INTEGRATION_CATEGORIES.length}`; add Step 2/5 contextual helper banners for `ai_copilots_voice` (token budget note), `dns_edge_domains` (CNAME target copy-box), and `cloud_storage_media` (retention prefix hint), plus enforce `requires2FaStepUp` for `sso_kms_siem` external KMS and `payout_rails_treasury`. |
| `apps/platform-admin/src/modules/super-admin/provider-pool-page.tsx` | Replace hardcoded `"18"` labels (lines 580, 608, 625, 632) with `${INTEGRATION_CATEGORIES.length}`; add Ownership Policy (`All`, `Pure BYOK`, `Hybrid Pool/BYOK`, `Platform Brokered`) and Rollout Wave (`All`, `Wave 1`, `Wave 2`, `Wave 3`) filter chips above the 28-row Governance Matrix. |
| `packages/platform-core/src/external-integrations.test.ts` | Update assertions from 18 → 28 categories and `>= 110` → exact `240` providers; add tests for all 10 new categories, 35 fills, `buildDefaultTierMatrix()`, `DEFAULT_FAILOVER_CHAINS`, and `validateProviderConfig()` on new auth/field types. |

---

## 2. Shared Core Schema Updates (`packages/platform-core/src/byok-integrations-catalog.ts`)

### 2.1 Expand `IntegrationCategoryId` (Lines 15–33)

Append these 10 union members verbatim to `IntegrationCategoryId`:

```ts
export type IntegrationCategoryId =
  | "transactional_email"
  | "sms_whatsapp_push"
  | "payment_gateways_apms"
  | "payout_rails_treasury"
  | "kyc_kyb_aml"
  | "crypto_kyt"
  | "trading_platforms"
  | "market_data_news"
  | "esign_tax"
  | "helpdesk_live_chat"
  | "fraud_chargeback"
  | "affiliate_tracking"
  | "reviews_social_proof"
  | "community_bots"
  | "ads_analytics"
  | "crm_automation"
  | "accounting_erp_bi"
  | "sso_kms_siem"
  // ── 10 New BYOK Categories (Orders 19–28) ──
  | "ai_copilots_voice"
  | "dns_edge_domains"
  | "cloud_storage_media"
  | "lms_coaching"
  | "storefront_billing"
  | "journaling_copy_trading"
  | "gamification_referrals"
  | "privacy_compliance"
  | "telephony_video"
  | "localization_fx";
```

### 2.2 Append Categories 19–28 to `INTEGRATION_CATEGORIES`

Append these exact 10 `IntegrationCategoryMeta` objects after `order: 18` (`sso_kms_siem`):

```ts
  {
    id: "ai_copilots_voice",
    order: 19,
    label: "AI Support Copilots, LLM & Voice Agents",
    shortLabel: "AI & Voice",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: "ai_llm_primary",
    description: "24/7 rule-grounded trader support copilots, automated breach explanations, and AI voice verification agents.",
    specialFeatureNote: "Supports LLM failover (Primary → Secondary model) and tenant-side monthly token budget caps.",
  },
  {
    id: "dns_edge_domains",
    order: 20,
    label: "Domain DNS, Edge WAF & Branded Links",
    shortLabel: "DNS & Edge",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    failoverGroup: null,
    description: "Automated custom-domain SSL/TLS provisioning, checkout DDoS/WAF shielding, and branded affiliate short links.",
  },
  {
    id: "cloud_storage_media",
    order: 21,
    label: "Cloud Storage, Media & Archival Vaults",
    shortLabel: "Storage & Media",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    failoverGroup: "archival_storage",
    description: "5–7 year regulatory retention of KYC documents, signed agreements, payout certificates, and hosted academy video.",
  },
  {
    id: "lms_coaching",
    order: 22,
    label: "Trader Education, LMS & Coaching",
    shortLabel: "LMS & Coaching",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Auto-enroll challenge buyers into trading academies, gate funded perks on course quizzes, and book 1-on-1 risk coaching.",
  },
  {
    id: "storefront_billing",
    order: 23,
    label: "Storefronts, Coupons & Recurring Billing",
    shortLabel: "Storefront & Billing",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Headless marketing storefront sync, monthly recurring Futures evaluation subscriptions, and stackable coupon/loyalty engines.",
  },
  {
    id: "journaling_copy_trading",
    order: 24,
    label: "Trade Journaling & Copy-Trading Bridges",
    shortLabel: "Journaling & Copy",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    failoverGroup: null,
    description: "Automated trade-log export to trader journals and internal A-book risk-desk mirroring of top funded traders.",
  },
  {
    id: "gamification_referrals",
    order: 25,
    label: "Gamification, Loyalty & Viral Referrals",
    shortLabel: "Loyalty & Referrals",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Milestone XP points, viral referral discount loops, achievement badges, and monthly trading competition giveaways.",
  },
  {
    id: "privacy_compliance",
    order: 26,
    label: "Privacy (GDPR/DSAR), Sanctions & Compliance",
    shortLabel: "Privacy & Legal",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "enterprise",
    failoverGroup: "sanctions_continuous",
    description: "Automated GDPR/CCPA DSAR deletion workflows, cookie consent logging, continuous PEP monitoring, and SOC 2 evidence sync.",
  },
  {
    id: "telephony_video",
    order: 27,
    label: "Telephony, VoIP & Video Payout Interviews",
    shortLabel: "Voice & Video KYC",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    failoverGroup: "video_interview_room",
    description: "Embedded recorded video verification interviews for high-ticket funded payouts ($20k+) and outbound VIP retention desks.",
  },
  {
    id: "localization_fx",
    order: 28,
    label: "Localization, i18n & Live FX Rates",
    shortLabel: "i18n & FX Rates",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: "fx_rates_primary",
    description: "Automated translation of challenge rules, emails, and RTL UI copy plus live multi-currency checkout FX conversion feeds.",
  },
```

### 2.3 Update `buildDefaultTierMatrix()` (Line 3849)

Add these 10 keys to the return object of `buildDefaultTierMatrix()` so `Record<IntegrationCategoryId, Record<SaasPlanTier, TierAccessMode>>` compiles exhaustively:

```ts
    ai_copilots_voice: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    dns_edge_domains: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
    cloud_storage_media: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
    lms_coaching: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    storefront_billing: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    journaling_copy_trading: { starter: "pool_only", growth: "pool_and_byok", enterprise: "pool_and_byok" },
    gamification_referrals: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    privacy_compliance: { starter: "disabled", growth: "pool_only", enterprise: "pool_and_byok" },
    telephony_video: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
    localization_fx: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
```

### 2.4 Update `DEFAULT_FAILOVER_CHAINS` (Line 4060)

Append default failover cascades for the new failover-enabled categories:

```ts
  ai_copilots_voice: ["openai-api", "anthropic-claude", "google-gemini-api"],
  cloud_storage_media: ["cloudflare-r2", "gcs-bucket", "backblaze-b2"],
  privacy_compliance: ["dow-jones-risk", "lexisnexis-bridger"],
  telephony_video: ["daily-livekit", "whereby-embedded"],
  localization_fx: ["open-exchange-rates", "currencylayer-xe"],
```

---

## 3. Complete Specification of All 59 Providers Across 10 New Categories

Every entry below maps 1-to-1 to `CanonicalProviderDefinition`. Standard rules for every entry:
- All secret fields (`api_key`, `api_secret`, `webhook_secret`, `private_key`, `access_token`) MUST set `type: "secret"`, `secret: true`, `required: true`.
- Every `webhookInbound: true` provider MUST include a `readonly_copy` field (`key: "inbound_webhook_url"`) plus a secret `webhook_secret` field for HMAC verification.
- Never duplicate an existing `id` in `BYOK_PROVIDER_CATALOG`.

### Category 19: `ai_copilots_voice` (7 Providers · `pure_byok` · `starter` · Wave 1)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `openai-api` | OpenAI API | `api_key` | Yes | Yes | `api_key:secret`, `default_model:select` (`gpt-4o`, `gpt-4.1`, `o3-mini`), `org_id:text`, `monthly_budget_usd:number` | Verify OpenAI API Key & Model Access |
| `anthropic-claude` | Anthropic Claude API | `api_key` | Yes | Yes | `api_key:secret`, `default_model:select` (`claude-sonnet-4`, `claude-3-7-sonnet`, `claude-3-5-haiku`), `monthly_budget_usd:number` | Verify Anthropic Key & Messages Endpoint |
| `google-gemini-api` | Google Gemini API | `api_key` | Yes | Yes | `api_key:secret`, `default_model:select` (`gemini-2.5-pro`, `gemini-2.5-flash`), `project_id:text`, `monthly_budget_usd:number` | Verify Gemini API Key & GenerateContent Probe |
| `elevenlabs-voice` | ElevenLabs Voice AI | `api_key` | Yes | No | `api_key:secret`, `voice_id:text`, `model_id:select` (`eleven_multilingual_v2`, `eleven_flash_v2_5`) | Verify ElevenLabs Key & Voice ID |
| `vapi-retell-voice` | Vapi / Retell AI Voice Agents | `api_key` | Yes | No | `provider_flavor:select` (`vapi`, `retell`), `api_key:secret`, `assistant_id:text`, `inbound_webhook_url:readonly_copy`, `webhook_secret:secret` | Verify Voice Agent Key & Assistant Config |
| `fin-ada-support` | Fin AI / Ada Support Bot | `api_key` | Yes | No | `vendor:select` (`fin_ai`, `ada_cx`), `api_key:secret`, `knowledge_space_id:text`, `inbound_webhook_url:readonly_copy` | Verify Support Bot API Token & KB Sync |
| `pinecone-qdrant` | Pinecone / Qdrant Vector DB | `api_key` | Yes | No | `engine:select` (`pinecone`, `qdrant`), `endpoint_url:url`, `api_key:secret`, `index_name:text` | Verify Vector Index Reachability & Dimension |

### Category 20: `dns_edge_domains` (6 Providers · `pure_byok` · `growth` · Wave 2)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `cloudflare-dns-waf` | Cloudflare (DNS / WAF / Custom Hostnames) | `api_key` | Yes | No | `api_token:secret`, `zone_id:text`, `account_id:text`, `fallback_origin:text` | Verify Cloudflare Zone Token & SSL for SaaS |
| `aws-route53` | AWS Route 53 | `api_key` | Yes | No | `access_key_id:text`, `secret_access_key:secret`, `hosted_zone_id:text`, `region:text` | Verify Route 53 IAM Policy & Hosted Zone |
| `vercel-domains` | Vercel Domains & Edge | `api_key` | Yes | No | `bearer_token:secret`, `team_id:text`, `project_id:text` | Verify Vercel Token & Domain API Access |
| `fastly-cdn` | Fastly Edge CDN | `api_key` | Yes | No | `api_key:secret`, `service_id:text`, `tls_configuration_id:text` | Verify Fastly Service Token & Purge Scope |
| `dub-bitly-links` | Dub.co / Bitly Branded Links | `api_key` | Yes | No | `vendor:select` (`dub`, `bitly`), `api_key:secret`, `custom_domain:text`, `workspace_id:text` | Verify Branded Short-Link Domain & API Key |
| `zerossl-digicert` | ZeroSSL / DigiCert ACME | `api_key` | Yes | No | `vendor:select` (`zerossl`, `digicert`), `eab_kid:text`, `eab_hmac_key:secret`, `contact_email:text` | Verify ACME External Account Binding |

### Category 21: `cloud_storage_media` (6 Providers · `pure_byok` · `growth` · Wave 2)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `cloudflare-r2` | Cloudflare R2 Object Storage | `api_key` | Yes | Yes | `account_id:text`, `access_key_id:text`, `secret_access_key:secret`, `bucket_name:text`, `retention_prefix:text` | Verify R2 Bucket Put/Head Permissions |
| `gcs-bucket` | Google Cloud Storage (GCS) | `api_key` | Yes | Yes | `project_id:text`, `bucket_name:text`, `service_account_json:textarea` (`secret: true, json: true`), `retention_days:number` | Verify GCS Service Account & Bucket IAM |
| `azure-blob` | Azure Blob Storage | `api_key` | Yes | Yes | `storage_account:text`, `container_name:text`, `sas_or_connection_string:secret`, `immutability_policy:boolean` | Verify Azure Container Write & WORM Policy |
| `backblaze-b2` | Backblaze B2 / Wasabi Archive | `api_key` | Yes | Yes | `vendor:select` (`backblaze_b2`, `wasabi`), `endpoint_url:url`, `key_id:text`, `application_key:secret`, `bucket_name:text` | Verify S3-Compatible Archive Bucket Access |
| `cloudinary-media` | Cloudinary Media & Certificates | `api_key` | Yes | No | `cloud_name:text`, `api_key:text`, `api_secret:secret`, `upload_preset:text` | Verify Cloudinary Upload & Transform API |
| `mux-vimeo-video` | Mux / Vimeo Academy Video | `api_key` | Yes | No | `vendor:select` (`mux`, `vimeo`), `token_id:text`, `token_secret:secret`, `signing_key_id:text`, `inbound_webhook_url:readonly_copy` | Verify Video Hosting Token & Playback Signing |

### Category 22: `lms_coaching` (6 Providers · `pure_byok` · `starter` · Wave 2/3)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `teachable-lms` | Teachable Academy | `api_key` | No | No | `api_key:secret`, `school_subdomain:text`, `default_course_id:text`, `inbound_webhook_url:readonly_copy` | Verify Teachable API Key & Course Enrollment |
| `kajabi-lms` | Kajabi Courses & Offers | `api_key` | No | No | `api_key:secret`, `api_secret:secret`, `site_id:text`, `inbound_webhook_url:readonly_copy` | Verify Kajabi OAuth/Key & Offer Grant |
| `thinkific-lms` | Thinkific LMS | `api_key` | No | No | `api_key:secret`, `subdomain:text`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Thinkific Admin API & Subdomain |
| `skool-community` | Skool Community & Courses | `webhook` | No | No | `group_slug:text`, `api_or_zap_key:secret`, `auto_invite_tier:select` (`all_buyers`, `funded_only`), `inbound_webhook_url:readonly_copy` | Verify Skool Invite Webhook & Group Slug |
| `zoom-webinars` | Zoom Webinars & Meetings API | `oauth2` | Yes | No | `account_id:text`, `client_id:text`, `client_secret:secret`, `webhook_secret_token:secret`, `inbound_webhook_url:readonly_copy` | Verify Zoom Server-to-Server OAuth Token |
| `cal-calendly` | Cal.com / Calendly Coaching | `api_key` | Yes | No | `vendor:select` (`cal_com`, `calendly`), `api_key:secret`, `event_type_slug:text`, `webhook_signing_key:secret`, `inbound_webhook_url:readonly_copy` | Verify Scheduling API Key & Event Type |

### Category 23: `storefront_billing` (7 Providers · `pure_byok` · `starter` · Wave 1)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `shopify-headless` | Shopify Storefront & Order Webhooks | `api_key` | Yes | No | `shop_domain:text`, `admin_access_token:secret`, `webhook_hmac_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Shopify Admin Token & Order Webhook |
| `woocommerce-rest` | WooCommerce REST API | `api_key` | Yes | No | `store_url:url`, `consumer_key:text`, `consumer_secret:secret`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify WooCommerce REST v3 Credentials |
| `webflow-ecommerce` | Webflow CMS & E-Commerce | `api_key` | No | No | `site_id:text`, `api_token:secret`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Webflow Site Token & Order Scope |
| `voucherify-coupons` | Voucherify Coupon & Loyalty Engine | `api_key` | Yes | No | `app_id:text`, `secret_key:secret`, `cluster_region:select` (`us1`, `eu1`, `as1`), `inbound_webhook_url:readonly_copy` | Verify Voucherify Keys & Redemption Probe |
| `chargebee-billing` | Chargebee Recurring Subscriptions | `api_key` | Yes | No | `site_name:text`, `api_key:secret`, `webhook_username:text`, `webhook_password:secret`, `inbound_webhook_url:readonly_copy` | Verify Chargebee Site & Subscription Plans |
| `paddle-lemonsqueezy` | Paddle / Lemon Squeezy (MoR) | `api_key` | Yes | No | `vendor:select` (`paddle`, `lemon_squeezy`), `api_key:secret`, `store_or_seller_id:text`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify MoR API Key & Webhook Signature |
| `whop-passes` | Whop Digital Passes & Billing | `api_key` | Yes | No | `api_key:secret`, `company_id:text`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Whop API Key & Membership Sync |

### Category 24: `journaling_copy_trading` (6 Providers · `hybrid_pool_or_byok` · `growth` · Wave 1/2)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `tradezella-journal` | TradeZella Auto-Sync | `api_key` | Yes | No | `partner_api_key:secret`, `broker_feed_code:text`, `auto_sync_funded:boolean` | Verify TradeZella Partner Feed Key |
| `tradersync-journal` | TraderSync Journal API | `api_key` | Yes | No | `api_key:secret`, `firm_slug:text`, `sync_interval_min:number` | Verify TraderSync Import Endpoint |
| `tradesviz-journal` | TradesViz Analytics Sync | `api_key` | Yes | No | `api_key:secret`, `webhook_url:url`, `include_mae_mfe:boolean` | Verify TradesViz Ingestion Token |
| `edgewonk-journal` | Edgewonk Export Bridge | `api_key` | No | No | `api_token:secret`, `schema_version:select` (`v3`, `v4`) | Verify Edgewonk Export Token |
| `duplikium-copier` | Duplikium Trade Copier (A-Book) | `api_key` | Yes | No | `api_key:secret`, `master_group_id:text`, `max_lot_multiplier:number`, `requires2FaStepUp: true` | Verify Duplikium Copier API & Slave Mapping |
| `social-trader-tools` | Social Trader Tools Copier | `api_key` | Yes | No | `api_key:secret`, `copier_cluster:text`, `slippage_guard_pips:number`, `requires2FaStepUp: true` | Verify Social Trader Tools Cluster Auth |

### Category 25: `gamification_referrals` (5 Providers · `pure_byok` · `starter` · Wave 2/3)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `viral-loops` | Viral Loops Referrals | `api_key` | Yes | No | `api_token:secret`, `campaign_id:text`, `inbound_webhook_url:readonly_copy` | Verify Viral Loops Campaign Token |
| `gleam-giveaways` | Gleam.io Contests & Giveaways | `api_key` | No | No | `site_key:text`, `api_key:secret`, `competition_id:text` | Verify Gleam API Key & Entry Sync |
| `talon-openloyalty` | Talon.One / OpenLoyalty Engine | `api_key` | Yes | No | `vendor:select` (`talon_one`, `open_loyalty`), `base_url:url`, `api_key:secret`, `application_id:text` | Verify Loyalty Rule Engine Connection |
| `trophy-badges` | Trophy / BadgeOS XP API | `api_key` | Yes | No | `api_key:secret`, `environment:select` (`sandbox`, `production`) | Verify Achievement & XP API Key |
| `referralcandy` | ReferralCandy Rewards | `api_key` | Yes | No | `access_id:text`, `secret_key:secret`, `inbound_webhook_url:readonly_copy` | Verify ReferralCandy Signed Request |

### Category 26: `privacy_compliance` (6 Providers · `hybrid_pool_or_byok` · `enterprise` · Wave 3)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `onetrust-gdpr` | OneTrust GDPR & DSAR Automation | `oauth2` | Yes | No | `tenant_hostname:text`, `client_id:text`, `client_secret:secret`, `inbound_webhook_url:readonly_copy`, `webhook_secret:secret` | Verify OneTrust OAuth & DSAR Queue |
| `cookiebot-usercentrics` | Cookiebot / Usercentrics CMP | `api_key` | No | No | `vendor:select` (`cookiebot`, `usercentrics`), `domain_group_id:text`, `api_key:secret` | Verify Consent Script & Proof-of-Consent API |
| `dow-jones-risk` | Dow Jones Risk & Compliance | `api_key` | Yes | Yes | `api_key:secret`, `account_id:text`, `watchlists:multiselect` (`PEP`, `OFAC`, `EU`, `UN`, `AdverseMedia`) | Verify Dow Jones Watchlist Screening Key |
| `lexisnexis-bridger` | LexisNexis Bridger Insight XG | `api_key` | Yes | Yes | `client_context:text`, `api_key:secret`, `division_id:text`, `list_profile:text` | Verify Bridger Insight Credentials & Profile |
| `vanta-drata-soc2` | Vanta / Drata SOC 2 Evidence | `oauth2` | Yes | No | `vendor:select` (`vanta`, `drata`), `client_id:text`, `client_secret:secret`, `workspace_id:text` | Verify Compliance Evidence Push Scope |
| `termly-iubenda` | Termly / Iubenda Legal Policies | `api_key` | No | No | `vendor:select` (`termly`, `iubenda`), `api_key:secret`, `policy_ids:text` | Verify Legal Policy Version Sync |

### Category 27: `telephony_video` (5 Providers · `pure_byok` · `growth` · Wave 3)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `daily-livekit` | Daily.co / LiveKit Video Interviews | `api_key` | Yes | Yes | `vendor:select` (`daily`, `livekit`), `api_key:secret`, `api_secret:secret`, `room_domain:text`, `auto_record_cloud:boolean` | Verify Video Room Creation & Cloud Recording |
| `whereby-embedded` | Whereby Embedded Video Rooms | `api_key` | Yes | Yes | `api_key:secret`, `room_prefix:text`, `recording_mode:select` (`cloud`, `none`) | Verify Whereby Meeting API Key |
| `aircall-voip` | Aircall Cloud Telephony | `api_key` | No | No | `api_id:text`, `api_token:secret`, `inbound_webhook_url:readonly_copy`, `webhook_token:secret` | Verify Aircall Basic Auth & Call Logging |
| `ringcentral-voip` | RingCentral Enterprise Voice | `oauth2` | Yes | No | `server_url:url`, `client_id:text`, `client_secret:secret`, `jwt_token:secret` | Verify RingCentral JWT Exchange |
| `justcall-voip` | JustCall Sales & VIP Desk | `api_key` | No | No | `api_key:text`, `api_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify JustCall API Key & SMS/Call Log |

### Category 28: `localization_fx` (5 Providers · `pure_byok` · `starter` · Wave 2/3)

| ID | Name | Auth | Sandbox | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `deepl-api` | DeepL Translation API | `api_key` | Yes | No | `auth_key:secret`, `plan_tier:select` (`free`, `pro`), `glossary_id:text` | Verify DeepL Usage Quota & Auth Key |
| `lokalise-crowdin` | Lokalise / Crowdin i18n Sync | `api_key` | No | No | `vendor:select` (`lokalise`, `crowdin`), `api_token:secret`, `project_id:text`, `inbound_webhook_url:readonly_copy` | Verify i18n Project Token & Locale Export |
| `weglot-translate` | Weglot Storefront Localization | `api_key` | No | No | `api_key:secret`, `original_lang:text`, `destination_langs:text` | Verify Weglot API Key & Language Pair |
| `open-exchange-rates` | Open Exchange Rates / Fixer.io | `api_key` | Yes | Yes | `vendor:select` (`open_exchange_rates`, `fixer`), `app_id:secret`, `base_currency:select` (`USD`, `EUR`, `GBP`) | Verify Live FX Quote Endpoint |
| `currencylayer-xe` | CurrencyLayer / XE Data Feed | `api_key` | Yes | Yes | `vendor:select` (`currencylayer`, `xe`), `api_key:secret`, `account_id:text`, `base_currency:select` (`USD`, `EUR`, `GBP`) | Verify FX Rate Feed & Spread Markup |

---

## 4. Complete Specification of All 35 Regional & Enterprise Fills Inside Existing Categories

Insert each provider into its matching existing category section in `BYOK_PROVIDER_CATALOG` (preserving each category's `ownershipPolicy` and `minByokPlanTier`):

### 4.1 `payment_gateways_apms` (+9 Providers · `hybrid_pool_or_byok` · `growth` · Wave 1)

| ID | Name | Auth | Failover | Required Fields | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `paypal-braintree` | PayPal Express / Braintree | `api_key` | Yes | `merchant_id:text`, `public_key:text`, `private_key:secret`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Braintree Merchant & Tokenization |
| `worldpay-gateway` | Worldpay Global Acquiring | `api_key` | Yes | `entity_id:text`, `username:text`, `password:secret`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Worldpay Access API Credentials |
| `primer-orchestration` | Primer.io Payment Orchestrator | `api_key` | Yes | `api_key:secret`, `client_session_region:select` (`us`, `eu`), `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Primer API Key & Workflow Status |
| `mollie-eu` | Mollie (EU SEPA / iDEAL / Bancontact) | `api_key` | Yes | `api_key:secret`, `profile_id:text`, `inbound_webhook_url:readonly_copy` | Verify Mollie Profile & Enabled EU APMs |
| `flutterwave-africa` | Flutterwave (Africa Cards & Mobile Money) | `api_key` | Yes | `public_key:text`, `secret_key:secret`, `webhook_hash:secret`, `inbound_webhook_url:readonly_copy` | Verify Flutterwave v3 Secret & Settlement |
| `midtrans-xendit` | Midtrans / Xendit (Southeast Asia) | `api_key` | Yes | `vendor:select` (`midtrans`, `xendit`), `server_key:secret`, `callback_token:secret`, `inbound_webhook_url:readonly_copy` | Verify SEA Gateway Key & QRIS/VA Rails |
| `mercado-pago` | Mercado Pago (LATAM Checkout) | `api_key` | Yes | `access_token:secret`, `public_key:text`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Mercado Pago Token & Country Rail |
| `klarna-affirm-bnpl` | Klarna / Affirm (High-Ticket BNPL) | `api_key` | Yes | `vendor:select` (`klarna`, `affirm`), `region:select` (`na`, `eu`, `oc`), `api_username:text`, `api_password:secret`, `inbound_webhook_url:readonly_copy` | Verify BNPL Merchant Credentials & Min Order |
| `triple-a-crypto` | Triple-A Licensed Crypto Checkout | `oauth2` | Yes | `merchant_key:text`, `client_id:text`, `client_secret:secret`, `notify_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Triple-A OAuth & Settlement Currency |

### 4.2 `payout_rails_treasury` (+6 Providers · `hybrid_pool_or_byok` · `growth` · Wave 1 · `requires2FaStepUp: true`)

| ID | Name | Auth | Failover | Required Fields | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `revolut-business` | Revolut Business API | `oauth2` | Yes | `client_id:text`, `signing_private_key:textarea` (`secret: true`), `refresh_token:secret`, `auto_approve_cap_usd:number` | Verify Revolut Business OAuth & Account Balance |
| `mercury-bank` | Mercury Bank Treasury API | `api_key` | Yes | `api_token:secret`, `checking_account_id:text`, `auto_approve_cap_usd:number` | Verify Mercury Read/Transfer Token Scope |
| `bvnk-stablecoin` | BVNK Stablecoin B2B Rails | `api_key` | Yes | `hawk_id:text`, `hawk_key:secret`, `wallet_id:text`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify BVNK Hawk Auth & USDC Wallet |
| `bridge-xyz` | Bridge.xyz Stablecoin Orchestration | `api_key` | Yes | `api_key:secret`, `webhook_public_key:textarea`, `inbound_webhook_url:readonly_copy` | Verify Bridge API Key & Liquidation Address |
| `tazapay-payouts` | Tazapay Cross-Border Payouts | `api_key` | Yes | `api_key:text`, `api_secret:secret`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Tazapay Payout Corridor Access |
| `tipalti-payouts` | Tipalti Mass Payouts & Tax | `api_key` | Yes | `payer_name:text`, `api_key:secret`, `ipn_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Tipalti Payer Key & Batch Endpoint |

### 4.3 `trading_platforms` (+6 Providers · `platform_brokered` · `enterprise` · Wave 2)

| ID | Name | Auth | Failover | Required Fields | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `mt4-manager-api` | MT4 Manager API (Legacy CFD) | `bridge_creds` | No | `server_host:text`, `manager_login:text`, `manager_password:secret`, `default_group:text` | Verify MT4 Manager Socket & Group List |
| `ninjatrader-continuum` | NinjaTrader / Continuum Futures | `bridge_creds` | No | `broker_env:select` (`sim`, `live`), `api_username:text`, `api_password:secret`, `clearing_firm_id:text` | Verify Continuum Order Routing Session |
| `quantower-volumetrica` | Quantower / Volumetrica Futures | `bridge_creds` | No | `vendor:select` (`quantower`, `volumetrica`), `api_url:url`, `api_key:secret`, `org_code:text` | Verify Futures Platform Provisioning Key |
| `tradingview-broker` | TradingView Broker Integration | `api_key` | No | `broker_endpoint:url`, `access_token:secret`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify TradingView REST Broker Adapter |
| `ibkr-client-portal` | Interactive Brokers Client Portal API | `bridge_creds` | No | `gateway_url:url`, `account_id:text`, `consumer_key:text`, `private_key_pem:textarea` (`secret: true`) | Verify IBKR Session & Equities Margin Feed |
| `deribit-options` | Deribit Crypto Options & Perps | `api_key` | No | `client_id:text`, `client_secret:secret`, `subaccount_prefix:text`, `testnet_mode:boolean` | Verify Deribit Subaccount Provisioning Auth |

### 4.4 `market_data_news` (+4 Providers · `platform_brokered` · `growth` · Wave 2)

| ID | Name | Auth | Failover | Required Fields | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `databento-cme` | Databento (CME Futures Tick Data) | `api_key` | Yes | `api_key:secret`, `dataset:select` (`GLBX.MDP3`, `OPRA.PILLAR`, `DBEQ.BASIC`), `schema:select` (`trades`, `mbp-1`, `ohlcv-1m`) | Verify Databento Key & CME Dataset Entitlement |
| `finnhub-market` | Finnhub Equities & Macro API | `api_key` | Yes | `api_key:secret`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Finnhub Quote & Earnings Calendar |
| `benzinga-squawk` | Benzinga News & Audio Squawk | `api_key` | Yes | `api_key:secret`, `channels:multiselect` (`News`, `Earnings`, `Guidance`, `FDA`, `Macro`) | Verify Benzinga Newsfeed Token |
| `coingecko-cmc-pro` | CoinGecko / CoinMarketCap Pro | `api_key` | Yes | `vendor:select` (`coingecko_pro`, `cmc_pro`), `api_key:secret`, `poll_interval_sec:number` | Verify Crypto Index Price Endpoint |

### 4.5 `kyc_kyb_aml` (+4 Providers · `hybrid_pool_or_byok` · `growth` · Wave 3)

| ID | Name | Auth | Failover | Required Fields | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `stripe-identity` | Stripe Identity Verification | `api_key` | Yes | `secret_key:secret`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy`, `require_live_capture:boolean` | Verify Stripe Identity API & Webhook |
| `trulioo-kyc` | Trulioo GlobalGateway KYC | `api_key` | Yes | `api_key:secret`, `client_id:text`, `client_secret:secret`, `country_packages:text` | Verify Trulioo Auth & Country Packages |
| `alloy-identity` | Alloy Identity Orchestration | `api_key` | Yes | `workflow_token:text`, `workflow_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Alloy Workflow Evaluation Endpoint |
| `sardine-kyc-fraud` | Sardine (KYC + Device + Crypto Fraud) | `api_key` | Yes | `client_id:text`, `secret_key:secret`, `webhook_secret:secret`, `inbound_webhook_url:readonly_copy` | Verify Sardine Risk & Identity API |

### 4.6 `sms_whatsapp_push` (+3 Providers · `pure_byok` · `starter` · Wave 3)

| ID | Name | Auth | Failover | Required Fields | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `infobip-omnichannel` | Infobip Global SMS & WhatsApp | `api_key` | Yes | `base_url:url`, `api_key:secret`, `sender_id:text`, `inbound_webhook_url:readonly_copy` | Verify Infobip Base URL & Sender ID |
| `messagebird-bird` | Bird (MessageBird) Omnichannel | `api_key` | Yes | `access_key:secret`, `workspace_id:text`, `channel_id:text`, `inbound_webhook_url:readonly_copy` | Verify Bird Workspace & Channel Token |
| `knock-novu-notify` | Knock / Novu Notification Router | `api_key` | Yes | `vendor:select` (`knock`, `novu`), `secret_key:secret`, `default_workflow_key:text` | Verify Notification Workflow API Key |

### 4.7 `sso_kms_siem` (+3 Providers · `pure_byok` · `enterprise` · Wave 3)

| ID | Name | Auth | Failover | Required Fields | Dry-Run Probe Label |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `external-kms-vault` | AWS KMS / HashiCorp Vault (HYOK) | `api_key` | No | `vendor:select` (`aws_kms`, `hashicorp_vault`), `key_arn_or_mount:text`, `role_arn_or_token:secret`, `region_or_addr:text`, `requires2FaStepUp: true` | Verify External Envelope Key Encrypt/Decrypt |
| `cloudflare-zero-trust` | Cloudflare Zero Trust Access | `saml_oidc` | No | `team_domain:text`, `aud_tag:text`, `service_token_id:text`, `service_token_secret:secret` | Verify Access Policy AUD & Service Token |
| `elastic-siem` | Elastic Cloud SIEM & Log Shipping | `api_key` | No | `cloud_endpoint:url`, `api_key:secret`, `index_prefix:text` | Verify Elastic Bulk Ingest Pipeline |

---

## 5. Prop Firm Admin UI/UX Updates (`apps/prop-admin`)

### 5.1 `apps/prop-admin/src/modules/integrations/types.ts`

Append the 10 new `shortLabel` strings to `CONNECTOR_CATEGORIES` (lines 25–44) so they match `INTEGRATION_CATEGORIES[i].shortLabel` character-for-character:

```ts
  "AI & Voice",
  "DNS & Edge",
  "Storage & Media",
  "LMS & Coaching",
  "Storefront & Billing",
  "Journaling & Copy",
  "Loyalty & Referrals",
  "Privacy & Legal",
  "Voice & Video KYC",
  "i18n & FX Rates",
```

### 5.2 `apps/prop-admin/src/modules/integrations/registry.ts`

Import `Globe`, `HardDrive`, `GraduationCap`, `Store`, `Repeat2`, `Trophy`, `Scale`, `Video`, `Languages`, and `Sparkles` from `lucide-react` and add all 10 keys to `CATEGORY_ICON_MAP`:

```ts
  ai_copilots_voice: Sparkles,
  dns_edge_domains: Globe,
  cloud_storage_media: HardDrive,
  lms_coaching: GraduationCap,
  storefront_billing: Store,
  journaling_copy_trading: Repeat2,
  gamification_referrals: Trophy,
  privacy_compliance: Scale,
  telephony_video: Video,
  localization_fx: Languages,
```

### 5.3 `apps/prop-admin/src/modules/integrations/pages/integrations-hub-page.tsx`

1. **Remove hardcoded `"18"` strings** at lines 847, 878, 920, 1043, and 1249; replace with `${INTEGRATION_CATEGORIES.length}`.
2. **Add 6-Pillar Quick Filter above the 28-Category Pill Rail** (around line 1030): With 28 categories, a single horizontal pill list becomes tedious to scan. Add a compact segmented pillar filter (`All`, `Payments & Risk`, `Trading & Data`, `Comms & AI`, `Growth & LMS`, `Infra & Compliance`) that filters which category pills appear in the horizontal rail below.
3. **Add Rollout Wave badge (`W1`, `W2`, `W3`)** on marketplace cards when browsing unconfigured connectors so Prop Admins can distinguish core Wave 1 revenue connectors from Wave 3 enterprise governance modules.
4. **Preserve RTL logical Tailwind classes**: Use `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `text-end` on every newly added filter bar or badge (never `ml-*`/`mr-*`/`pl-*`/`pr-*`).

### 5.4 `apps/prop-admin/src/modules/integrations/add-connector-wizard.tsx`

1. **Remove hardcoded `"18"` strings** at lines 509, 545, 548, and 701; replace with `${INTEGRATION_CATEGORIES.length}`.
2. **Add contextual Step 2 (Credentials) helper callouts** without breaking schema-driven rendering:
   - When `def.categoryId === "ai_copilots_voice"`: render an inline note reminding the admin that token usage is billed directly to their vendor key and governed by `monthly_budget_usd`.
   - When `def.categoryId === "dns_edge_domains"`: render a read-only copyable CNAME target (`edge.pfaas-tenants.io`) so they can point their custom domain immediately.
   - When `def.categoryId === "cloud_storage_media"`: render a read-only preview of the tenant archive path (`s3://<bucket>/<retention_prefix>/<tenantId>/kyc/`).
3. **Verify Step-Up 2FA Enforcement**: Confirm `add-connector-wizard.tsx` and `connector-drawer.tsx` trigger the step-up 2FA confirmation prompt whenever `canonical.requires2FaStepUp === true` (covering all 6 new payout rails, `duplikium-copier`, `social-trader-tools`, and `external-kms-vault`).

---

## 6. Platform Super Admin UI/UX Updates (`apps/platform-admin`)

### 6.1 `apps/platform-admin/src/modules/super-admin/provider-pool-page.tsx`

1. **Remove hardcoded `"18"` strings** at lines 580, 608, 625, and 632; replace with `${INTEGRATION_CATEGORIES.length}`.
2. **Add Policy & Wave Filters above the 28-Row SaaS Tier BYOK Governance Matrix** (around line 630):
   - Add an `ownershipFilter` pill bar (`All (28)`, `Pure BYOK (19)`, `Hybrid Pool/BYOK (7)`, `Platform Brokered (2)`).
   - Add a `waveFilter` select (`All Waves`, `Wave 1`, `Wave 2`, `Wave 3`) filtering rows where at least one provider in the category matches the selected wave.
3. **Preserve `BroadcastChannel("pfaas-integrations-sync")` propagation**: Toggling any of the 10 new categories in `updateTierByokPolicy()` or adding a per-tenant override in `setTenantByokOverride()` automatically syncs to open Prop Firm Admin tabs with zero extra wiring.

### 6.2 `packages/platform-core/src/byok-integrations-catalog.ts` — Fleet Telemetry Samples

Append 2 realistic issues to `DEFAULT_FLEET_BYOK_ISSUES` (line 4281) so the Super Admin Fleet BYOK Telemetry tab immediately reflects the expanded catalog:
- One `ai_copilots_voice` (`openai-api`) warning: `"Tenant approaching 90% of configured monthly LLM token budget ($450 / $500)."`.
- One `dns_edge_domains` (`cloudflare-dns-waf`) warning: `"Custom hostname SSL DCV pending CNAME verification for app.apexfunding.io."`.

---

## 7. Security, Data Hygiene & Testing Verification Checklist

### 7.1 Update `packages/platform-core/src/external-integrations.test.ts`

Update existing test expectations and add coverage for the 94 additions:

```ts
// Update existing assertions:
assert.equal(INTEGRATION_CATEGORIES.length, 28);
assert.equal(ids.size, 28);
assert.equal(BYOK_PROVIDER_CATALOG.length, 240);

// Add category count integrity test:
const expectedCounts: Record<IntegrationCategoryId, number> = {
  transactional_email: 13,
  sms_whatsapp_push: 9,        // 6 + 3
  payment_gateways_apms: 22,   // 13 + 9
  payout_rails_treasury: 18,   // 12 + 6
  kyc_kyb_aml: 13,             // 9 + 4
  crypto_kyt: 4,
  trading_platforms: 20,       // 14 + 6
  market_data_news: 9,         // 5 + 4
  esign_tax: 7,
  helpdesk_live_chat: 7,
  fraud_chargeback: 7,
  affiliate_tracking: 7,
  reviews_social_proof: 4,
  community_bots: 6,
  ads_analytics: 9,
  crm_automation: 9,
  accounting_erp_bi: 6,
  sso_kms_siem: 11,            // 8 + 3
  ai_copilots_voice: 7,
  dns_edge_domains: 6,
  cloud_storage_media: 6,
  lms_coaching: 6,
  storefront_billing: 7,
  journaling_copy_trading: 6,
  gamification_referrals: 5,
  privacy_compliance: 6,
  telephony_video: 5,
  localization_fx: 5,
};
```

### 7.2 Mandatory Pre-Commit Verification Commands

Run all four checks from the monorepo root before marking the task complete:

1. **Platform Core Unit Tests:** `bun test packages/platform-core/src/external-integrations.test.ts` (verify 28 categories, 240 unique provider IDs, every provider has `>= 1` field and non-empty `dryRunProbeLabel`, every `IntegrationCategoryId` exists in `DEFAULT_BYOK_ENTITLEMENT_POLICY.tierMatrix`).
2. **TypeScript Exhaustiveness Check:** Run `tsc --noEmit` inside `apps/prop-admin` and `apps/platform-admin` to verify `CATEGORY_ICON_MAP`, `CONNECTOR_CATEGORIES`, and `tierMatrix` compile with zero errors.
3. **Secret Hygiene Guardrail:** Verify no provider definition embeds real API keys, every secret field sets `secret: true`, and `maskSecretFingerprint()` masks all newly added secret keys to last-4-character fingerprints only.
4. **Zero Stale `"18"` Copy Audit:** Run `grep -rn "18-Category\|18 categories\|18 canonical" apps/prop-admin/src/modules/integrations apps/platform-admin/src/modules/super-admin` and confirm zero hardcoded `"18"` references remain.
