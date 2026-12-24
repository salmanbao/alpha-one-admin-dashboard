# Coding Agent Implementation Guide: Complete BYOK External Integrations UI/UX (Platform Super Admin & Prop Firm Admin)

**Target Repository:** `salmanbao/alpha-one-admin-dashboard` (baseline commit `76658924`)  
**Scope:** Unify the 36 existing external providers and implement 75+ new BYOK (Bring-Your-Own-Keys) external integrations (110+ total) across **18 operational categories** in `@pfaas/platform-core`, `apps/platform-admin`, and `apps/prop-admin`.  
**Source Blueprint:** `prop_firm_admin_complete_byok_external_integrations_catalog_expansion_blueprint.html`

---

## 1. Repository Grounding & Architectural Goal

### Current State in Commit `76658924`
Right now, integrations are split across three disconnected registries:
1. `apps/prop-admin/src/modules/integrations/registry.ts` — 15 BYOK connectors across 7 categories (`Email`, `Ads`, `Analytics`, `Community`, `Automation`, `CRM`, `Custom`).
2. `packages/platform-core/src/external-integrations.ts` — 18 enterprise integration domains across 10 `IntegrationDomainId`s (`kyc_aml`, `payout_rails`, `checkout_psp`, `chargeback_rdr`, `trading_bridges`, `esign_tax`, `comms_channels`, `crm_community`, `attribution_capi`, `sso_vault_siem`) with `BroadcastChannel("pfaas-integrations-sync")` cross-tab state sync.
3. `apps/platform-admin/src/lib/platform/provider-catalog.ts` — 14 pooled providers with fingerprint-only credentials (`••••R15E`), latency, error rate, and payout health metrics.

### Target Architecture (Zero Custom Pages Per Provider)
**Core Rule:** Never create a separate React page for each provider. Extend the existing **schema-driven connector engine** (`config-fields.tsx`, `unified-connector-wizard.tsx`, `connector-drawer.tsx`, `webhook-dlq-inspector.tsx`) so **one declarative provider catalog** in `@pfaas/platform-core` drives both:
- **Platform Super Admin (`apps/platform-admin`)**: Governs which categories are `Platform Pool Only` vs. `Tenant BYOK Allowed` per SaaS plan tier, manages pooled master credentials (fingerprint-only), monitors fleet health/failover, and handles incident runbooks.
- **Prop Firm Admin (`apps/prop-admin`)**: Browses one unified 18-category **BYOK Integrations Marketplace**, configures API keys/OAuth/webhooks via a standardized **5-Step BYOK Wizard**, runs mandatory dry-run tests, sets up multi-provider **Failover Chains**, and replays failed webhooks in the **DLQ Inspector**.

---

## 2. Shared Core Schema (`packages/platform-core/src/external-integrations.ts`)

### 2.1 Expand `IntegrationDomainId` from 10 → 18 Categories
Update `packages/platform-core/src/external-integrations.ts` to export all 18 canonical categories while keeping backward-compatible aliases for any existing references:

```ts
export type IntegrationCategoryId =
  | "transactional_email"     // 1. Transactional & Marketing Email
  | "sms_whatsapp_push"       // 2. SMS, WhatsApp & Push Notifications
  | "payment_gateways_apms"   // 3. Payment Gateways & Local APMs
  | "payout_rails_treasury"   // 4. Payout Rails & Crypto Treasury
  | "kyc_kyb_aml"             // 5. KYC, KYB & AML Screening
  | "crypto_kyt"              // 6. On-Chain Crypto KYT Compliance
  | "trading_platforms"       // 7. Trading Platforms & Bridges
  | "market_data_news"        // 8. Market Data, Tick & Economic News Feeds
  | "esign_tax"               // 9. E-Signature & Tax Reporting
  | "helpdesk_live_chat"      // 10. Helpdesk & Live Chat
  | "fraud_chargeback"        // 11. Fraud & Chargeback Defense
  | "affiliate_tracking"      // 12. Affiliate & Partner Tracking
  | "reviews_social_proof"    // 13. Reviews & Social Proof
  | "community_bots"          // 14. Community & Bot Channels
  | "ads_analytics"           // 15. Ads Pixels & Product Analytics
  | "crm_automation"          // 16. External CRM & Workflow Automation
  | "accounting_erp_bi"       // 17. Accounting, ERP & BI Data Warehouses
  | "sso_kms_siem";           // 18. Enterprise SSO, KMS & SIEM

export type OwnershipPolicy =
  | "pure_byok"               // Tenant always brings their own API keys
  | "hybrid_pool_or_byok"     // Platform shared pool default; Tenant BYOK allowed per plan tier
  | "platform_brokered";      // Platform manages bridge/cluster; tenant supplies scoped server/group creds

export type SaasPlanTier = "starter" | "growth" | "enterprise";
export type RolloutWave = 1 | 2 | 3;
export type AuthKind = "api_key" | "oauth2" | "webhook" | "smtp" | "saml_oidc" | "bridge_creds" | "custom_rest";
```

### 2.2 Declarative Provider & Field Schema
Add `ProviderConfigField` and `CanonicalProviderDefinition` so both dashboards share identical validation, masking, and test-connection semantics:

```ts
export type ConfigFieldType =
  | "text"
  | "secret"
  | "select"
  | "multiselect"
  | "number"
  | "url"
  | "boolean"
  | "textarea"
  | "readonly_copy"; // Auto-generated signed webhook URL or callback URI

export interface ProviderConfigField {
  key: string;
  label: string;
  type: ConfigFieldType;
  required?: boolean;
  secret?: boolean;
  json?: boolean;
  placeholder?: string;
  help?: string;
  options?: Array<{ value: string; label: string }>;
  defaultValue?: string;
  min?: number;
  max?: number;
}

export interface CanonicalProviderDefinition {
  id: string;
  name: string;
  category: IntegrationCategoryId;
  ownershipPolicy: OwnershipPolicy;
  minByokPlanTier: SaasPlanTier;
  wave: RolloutWave;
  authKind: AuthKind;
  description: string;
  docsUrl?: string;
  supportsSandbox: boolean;
  supportsFailover: boolean;
  webhookInbound?: boolean;
  webhookEvents?: string[];
  dryRunProbeLabel: string; // e.g. "Verify API Key & Domain DKIM"
  fields: ProviderConfigField[];
  legacyRegistryId?: string; // Backward link to existing registry.ts / provider-catalog.ts ID
}
```

### 2.3 Cross-Dashboard Governance State (`BroadcastChannel`)
Add a `TenantByokEntitlementPolicy` store synced via `makeIntegrationChannel("pfaas-integrations-sync")`:
- **Written by Platform Super Admin**: Per-tier (`starter`, `growth`, `enterprise`) and per-tenant overrides deciding whether each of the 18 categories is `pool_only`, `byok_allowed`, `both`, or `disabled`, plus global pooled provider health (`operational | degraded | down`).
- **Read by Prop Firm Admin**: Automatically displays `Included via Platform Pool`, `BYOK Ready`, or `Upgrade to Enterprise for BYOK` badges on every Marketplace card, and immediately reflects Super Admin kill-switches or pool outages across tabs.

---

## 3. Platform Super Admin Dashboard UI/UX (`apps/platform-admin`)

### Exact Files to Update
- `apps/platform-admin/src/lib/platform/provider-catalog.ts` — Re-export / hydrate from `@pfaas/platform-core` canonical 18-category catalog (preserving existing `PROVIDERS` health fields and `Provider` interface).
- `apps/platform-admin/src/modules/super-admin/provider-pool-page.tsx` — Add **BYOK Governance Matrix** tab.
- `apps/platform-admin/src/modules/super-admin/provider-registry-page.tsx` — Upgrade to cover all **Hybrid** and **Platform-Brokered** categories with category filter pills, fingerprint-only secret rotation (`••••9F4A`), and live dry-run ping.
- `apps/platform-admin/src/modules/super-admin/integrations-page.tsx` — Add **Tenant BYOK Adoption & Health Telemetry** view showing how many prop firms use Pool vs. BYOK per category.

### Required UI/UX Workflows in Platform Super Admin
1. **SaaS Tier BYOK Governance Matrix (`provider-pool-page.tsx`)**
   - Render an 18-row matrix (`Category` × `Starter` / `Growth` / `Enterprise` columns).
   - Each cell is a clean segmented select: `Disabled` | `Platform Pool Only` | `BYOK Allowed` | `Pool + BYOK Failover`.
   - Changing a policy writes to `@pfaas/platform-core`, broadcasts via `pfaas-integrations-sync`, and records an audit event (`action: "Updated BYOK tier policy"`).
   - Include a **Per-Tenant Override Drawer** so Super Admins can grant an exception (e.g., unlock BYOK Stripe/NMI for a specific Growth-tier tenant).
2. **Master Pooled Credential Vault (`provider-registry-page.tsx`)**
   - Group all pooled providers by the 18 categories.
   - **Strict Security Rule:** Never display raw API keys—render only the last-4 fingerprint (`sk_live_••••9a2f`), `Last Rotated`, `Tenants Using`, `Latency (ms)`, and `Error Rate (%)`.
   - Provide a **Rotate Master Key Drawer** (zero-downtime dual-key grace period + mandatory dry-run ping before swap) and a **Circuit-Breaker Kill Switch** that automatically shifts dependent tenants to their configured failover provider.
3. **Fleet Webhook DLQ & Failover Telemetry (`integrations-page.tsx`)**
   - KPI strip: `Total Active Tenant Connectors`, `Pool vs. BYOK Split (%)`, `24h Webhook Success Rate`, `Open DLQ Items`.
   - Filterable table of degraded/failing tenant BYOK connectors with a 1-click **Notify Tenant Admin** action (without exposing the tenant's secret keys to Super Admin staff).

---

## 4. Prop Firm Admin Dashboard UI/UX (`apps/prop-admin`)

### Exact Files to Update
- `apps/prop-admin/src/modules/integrations/types.ts` — Expand `CONNECTOR_CATEGORIES` to all 18 categories; extend `ConfigFieldType` with `boolean`, `multiselect`, `textarea`, `readonly_copy`; add `ownershipMode`, `environment ("sandbox" | "live")`, `failoverPriority`, and `webhookSecretFingerprint` to `ConnectorRecord`.
- `apps/prop-admin/src/modules/integrations/registry.ts` — Hydrate all 110+ providers from `@pfaas/platform-core`, preserving all 15 existing IDs (`klaviyo`, `sendgrid`, `meta-pixel`, `discord`, `custom-rest`, etc.).
- `apps/prop-admin/src/modules/integrations/config-fields.tsx` — Add renderers for `boolean` (Switch), `multiselect` (checkbox pills), `textarea` (monospace PEM/XML/JSON with validation), and `readonly_copy` (read-only input + Copy button + Regenerate HMAC Secret button).
- `apps/prop-admin/src/modules/integrations/components/unified-connector-wizard.tsx` — Implement the **5-Step BYOK Onboarding Wizard**.
- `apps/prop-admin/src/modules/integrations/pages/integrations-hub-page.tsx` — Upgrade into the unified **18-Category BYOK Integrations Marketplace** with search, category sidebar/pills, wave/status filters, and **Failover Chain Manager**.
- `apps/prop-admin/src/modules/integrations/connector-drawer.tsx` — Add tabs: `Credentials & Mode`, `Webhook & Events`, `Failover & Routing`, `Activity & DLQ`.
- **Deep-Link Unification (Do NOT break existing pages):** Add a compact banner/button (`"Manage all providers in Integrations Hub →"`) on `kyc-providers-page.tsx`, `esign-tax-integrations-page.tsx`, `channel-providers-page.tsx`, and `payout-provider-status-page.tsx`, ensuring changes sync bi-directionally through `@pfaas/platform-core`.

### Required 5-Step BYOK Connector Wizard UX (`unified-connector-wizard.tsx`)
Every single one of the 110+ integrations uses this exact 5-step flow:
1. **Step 1 — Pick Provider & Ownership Mode**
   - Filter by any of the 18 categories or search by name/tag (e.g., `"PIX"`, `"WhatsApp"`, `"MT5"`, `"Xero"`).
   - Card displays: Provider Icon, Name, Category Pill, Auth Badge (`API Key`, `OAuth 2.0`, `SMTP`, `SAML`), Ownership Badge (`Pure BYOK` / `Hybrid: Pool or BYOK` / `Brokered`).
   - If the tenant's plan tier is locked by Platform Super Admin, show a lock badge (`"Enterprise BYOK"` + `"Request Upgrade"` CTA) instead of a broken form.
   - For Hybrid providers, let the admin toggle between **Use Platform Pooled Account (Zero Setup)** vs. **Use My Own API Keys (BYOK)**.
2. **Step 2 — Credentials & Environment (`Sandbox` vs. `Live`)**
   - Prominent segmented toggle at the top: `Sandbox / Test Mode` vs. `Production / Live`.
   - Render all provider-specific fields dynamically via `ConfigFieldControl`.
   - Secret fields default to masked (`••••••••`) with an eye toggle; once saved, display only fingerprint (`••••9a2f`) until replaced.
   - Inline validation via `validateConfig()` blocks advancing on missing required fields, malformed URLs, invalid JSON/XML, or out-of-range numbers.
3. **Step 3 — Mandatory Live Dry-Run Test**
   - Admin clicks **Run Connection Test** (labeled with `provider.dryRunProbeLabel`, e.g., `"Verify Resend API Key & DKIM"`).
   - Displays animated step checks: `1. Credential Format Valid`, `2. Auth Handshake (e.g., 142ms)`, `3. Required Scopes Verified`, `4. Workspace / Account Identity Returned`.
   - Admin cannot click **Activate in Production** until the dry-run succeeds (or explicitly checks `"Save as Disconnected Draft"`).
4. **Step 4 — Signed Webhooks, Events & Failover Priority**
   - For providers with `webhookInbound: true`, auto-generate and display the tenant-scoped endpoint (`https://hooks.pfaas.io/v1/{tenantId}/{providerId}`) with 1-click Copy and a masked HMAC-SHA256 Signing Secret + Rotate button.
   - Event subscription checkboxes (e.g., `payout.approved`, `account.breached`, `checkout.completed`).
   - If `supportsFailover: true`, show **Failover Priority** (`Primary (1)` / `Secondary Fallback (2)` / `Tertiary (3)`) within the category chain (e.g., `Postmark (1) → Resend (2) → AWS SES (3)`).
5. **Step 5 — Activate, Monitor & Audit**
   - Confirmation summary showing masked fingerprints, environment, webhook URL, and failover rank.
   - On **Activate**, persist to `connector-store.ts` + `@pfaas/platform-core`, emit a global `recordAudit()` entry (`entity: "integration_connector"`, never logging raw secrets), and link directly to `webhook-dlq-inspector.tsx` and `connector-activity-page.tsx`.

---

## 5. Complete Per-Integration Specification (All 18 Categories · 110+ Providers)

Implement every provider below as a declarative entry in `@pfaas/platform-core` and surface it in `apps/prop-admin` (`registry.ts`) and `apps/platform-admin` (`provider-catalog.ts`).

### Category 1: Transactional & Marketing Email (`transactional_email`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `starter` · **Failover Group:** `email_outbound`
- **Existing (7):** `sendgrid`, `postmark`, `klaviyo`, `mailchimp`, `listmonk` (`customBuilder: true`), `mautic` (`customBuilder: true`), `phplist` (`customBuilder: true`)
- **New BYOK Providers (6):**
  1. `resend` (**Resend**, Wave 1, `api_key`): `apiKey` (secret, `re_...`), `fromDomain` (text), `fromEmail` (text), `replyTo` (text), `webhookSigningSecret` (secret). *Dry-Run:* Verify API key & domain DNS/DKIM status.
  2. `aws-ses` (**AWS SES**, Wave 1, `api_key`): `accessKeyId` (text), `secretAccessKey` (secret), `awsRegion` (select: `us-east-1`, `eu-west-1`, `ap-southeast-1`), `configurationSet` (text), `fromEmail` (text). *Dry-Run:* Call `GetAccount` & check SES sandbox exit status.
  3. `mailgun` (**Mailgun**, Wave 2, `api_key`): `apiKey` (secret), `domain` (text), `region` (select: `US`, `EU`), `webhookSigningKey` (secret). *Dry-Run:* Validate domain verification & sending quota.
  4. `brevo` (**Brevo / Sendinblue**, Wave 2, `api_key`): `apiKey` (secret, `xkeysib-...`), `senderName` (text), `senderEmail` (text), `listId` (text). *Dry-Run:* Verify account plan & transactional relay.
  5. `customer-io` (**Customer.io**, Wave 2, `api_key`): `siteId` (text), `trackApiKey` (secret), `appApiKey` (secret), `region` (select: `US`, `EU`). *Dry-Run:* Validate Track & App API credentials.
  6. `custom-smtp` (**Custom SMTP Relay**, Wave 1, `smtp`): `host` (text), `port` (number, 1–65535, default `587`), `encryption` (select: `STARTTLS`, `SSL/TLS`, `None`), `username` (text), `password` (secret), `fromEmail` (text). *Dry-Run:* Open TLS handshake & send test email to admin.
- **Prop Admin UI Special Feature:** Failover Chain widget (`Primary → Secondary → Tertiary`) so credential/breach emails never drop if one ESP throttles.

### Category 2: SMS, WhatsApp & Push Notifications (`sms_whatsapp_push`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `starter` · **Failover Group:** `messaging_alerts`
- **Existing (1):** `twilio` (currently platform catalog only — promote to Prop Admin BYOK)
- **New BYOK Providers (6):**
  1. `twilio-sms-wa` (**Twilio SMS & WhatsApp**, Wave 1, `api_key`): `accountSid` (text, `AC...`), `authToken` (secret), `messagingServiceSid` (text), `whatsappFrom` (text, `whatsapp:+1...`), `statusCallbackUrl` (readonly_copy). *Dry-Run:* Verify Account SID & sender number.
  2. `meta-whatsapp` (**Meta WhatsApp Cloud API**, Wave 1, `api_key`): `wabaId` (text), `phoneNumberId` (text), `permanentAccessToken` (secret), `webhookVerifyToken` (secret), `breachTemplateName` (text). *Dry-Run:* Fetch approved WhatsApp message templates.
  3. `vonage` (**Vonage SMS**, Wave 2, `api_key`): `apiKey` (text), `apiSecret` (secret), `brandSenderId` (text). *Dry-Run:* Check SMS balance & sender ID.
  4. `onesignal` (**OneSignal Push**, Wave 1, `api_key`): `appId` (text), `restApiKey` (secret), `safariWebId` (text). *Dry-Run:* Verify App ID & push channel status.
  5. `firebase-fcm` (**Firebase Cloud Messaging**, Wave 2, `api_key`): `projectId` (text), `serviceAccountJson` (textarea, `json: true`, `secret: true`). *Dry-Run:* Validate GCP service account JSON & FCM scope.
  6. `pusher` (**Pusher Channels / Beams**, Wave 2, `api_key`): `appId` (text), `key` (text), `secret` (secret), `cluster` (select: `us2`, `eu`, `ap1`). *Dry-Run:* Verify cluster auth signature.
- **Prop Admin UI Special Feature:** Event-to-Channel trigger checkboxes (`80% Daily DD Warning`, `Breach Alert`, `Payout Settled`, `2FA OTP`).

### Category 3: Payment Gateways & Local APMs (`payment_gateways_apms`)
- **Ownership:** `hybrid_pool_or_byok` · **Min BYOK Tier:** `growth` (Enterprise for custom cascading) · **Failover Group:** `checkout_cascade`
- **Existing (3):** `bridgerpay`, `checkout_com`, `match2pay`
- **New BYOK Providers (10):**
  1. `stripe` (**Stripe**, Wave 1, `api_key`): `publishableKey` (text, `pk_...`), `secretKey` (secret, `sk_...`), `webhookSecret` (secret, `whsec_...`), `enforce3ds` (boolean), `supportedCurrencies` (multiselect: `USD`, `EUR`, `GBP`, `AED`, `CAD`). *Dry-Run:* Verify account charges_enabled & webhook signature.
  2. `nmi` (**NMI High-Risk Gateway**, Wave 1, `api_key`): `securityKey` (secret), `tokenizationKey` (text), `processorId` (text), `enable3ds` (boolean), `webhookSigningKey` (secret). *Dry-Run:* Ping NMI Query API & verify MID status.
  3. `praxis` (**Praxis Cashier**, Wave 1, `api_key`): `merchantId` (text), `applicationKey` (text), `merchantSecret` (secret), `cashierRegion` (select: `EU`, `Global`), `webhookUrl` (readonly_copy). *Dry-Run:* Authenticate cashier session token.
  4. `nuvei` (**Nuvei**, Wave 2, `api_key`): `merchantId` (text), `merchantSiteId` (text), `secretKey` (secret), `enableAppleGooglePay` (boolean). *Dry-Run:* Verify `getSessionToken` handshake.
  5. `adyen` (**Adyen**, Wave 2, `api_key`): `apiKey` (secret), `merchantAccount` (text), `clientKey` (text), `hmacKey` (secret), `liveUrlPrefix` (text). *Dry-Run:* Verify merchant account & payment methods list.
  6. `paystack` (**Paystack — Africa**, Wave 2, `api_key`): `publicKey` (text), `secretKey` (secret), `supportedCurrencies` (multiselect: `NGN`, `GHS`, `ZAR`, `KES`, `USD`). *Dry-Run:* Validate live settlement bank & currencies.
  7. `razorpay` (**Razorpay — India UPI**, Wave 2, `api_key`): `keyId` (text, `rzp_...`), `keySecret` (secret), `webhookSecret` (secret), `enableUpiIntent` (boolean). *Dry-Run:* Verify Razorpay key pair & UPI rail.
  8. `dlocal` (**dLocal — LATAM PIX/OXXO/SPEI**, Wave 2, `api_key`): `xLogin` (text), `xTransKey` (secret), `secretKey` (secret), `countries` (multiselect: `BR`, `MX`, `CO`, `CL`, `AR`). *Dry-Run:* Verify country payment methods.
  9. `coinbase-commerce` (**Coinbase Commerce**, Wave 2, `api_key`): `apiKey` (secret), `webhookSharedSecret` (secret), `settlementAsset` (select: `USDC`, `USDT`). *Dry-Run:* Check charge creation scope.
  10. `b2binpay` (**B2BinPay Crypto Checkout**, Wave 2, `api_key`): `login` (text), `password` (secret), `walletId` (text), `enabledChains` (multiselect: `TRC20`, `ERC20`, `BEP20`, `SOL`, `ARB`). *Dry-Run:* Verify wallet & chain callback status.
- **Prop Admin UI Special Feature:** Smart Cascading Order (`Priority 1 → 2 → 3`) + Geo-Routing tags (`BR → dLocal`, `IN → Razorpay`, `Global Cards → NMI → Stripe`).

### Category 4: Payout Rails & Crypto Treasury (`payout_rails_treasury`)
- **Ownership:** `hybrid_pool_or_byok` · **Min BYOK Tier:** `growth` · **Failover Group:** `payout_disbursement`
- **Existing (6):** `riseworks`, `wise`, `confirmo`, `nowpayments`, `paypal-payouts`, `skrill-payouts`
- **New BYOK Providers (6):**
  1. `plane-deel` (**Plane / Deel Contractor Payouts**, Wave 2, `oauth2`): `clientId` (text), `clientSecret` (secret), `organizationId` (text), `autoGenerate1099` (boolean). *Dry-Run:* Verify org balance & contractor API scope.
  2. `payoneer` (**Payoneer Mass Payouts**, Wave 2, `api_key`): `programId` (text), `apiUsername` (text), `apiPassword` (secret), `maxAutoPayoutUsd` (number). *Dry-Run:* Fetch program balance & payout status.
  3. `airwallex` (**Airwallex Global Transfers**, Wave 2, `api_key`): `clientId` (text), `apiKey` (secret), `webhookSecret` (secret), `sourceCurrency` (select: `USD`, `EUR`, `GBP`, `AUD`). *Dry-Run:* Fetch bearer token & multi-currency wallet balances.
  4. `fireblocks` (**Fireblocks MPC Treasury**, Wave 3, `api_key`): `apiKey` (text), `privateKeyPem` (textarea, `secret: true`), `sourceVaultAccountId` (text), `autoApproveLimitUsd` (number), `whitelistedIps` (text). *Dry-Run:* Verify vault account & TAP policy rules.
  5. `copper` (**Copper.co Custody**, Wave 3, `api_key`): `apiKey` (text), `apiSecret` (secret), `portfolioId` (text), `supportedAssets` (multiselect: `USDC`, `USDT`, `BTC`, `ETH`). *Dry-Run:* Ping portfolio balances.
  6. `circle-wallets` (**Circle Programmable Wallets**, Wave 3, `api_key`): `apiKey` (secret), `entitySecretCiphertext` (secret), `walletSetId` (text), `chains` (multiselect: `ETH`, `ARB`, `BASE`, `MATIC`, `SOL`). *Dry-Run:* Verify USDC treasury balance & chain status.
- **Security UX Rule:** Any Payout Rail BYOK save or `autoApproveLimitUsd` change requires step-up 2FA confirmation modal before saving.

### Category 5: KYC, KYB & AML Screening (`kyc_kyb_aml`)
- **Ownership:** `hybrid_pool_or_byok` · **Min BYOK Tier:** `growth` · **Failover Group:** `kyc_waterfall`
- **Existing (3):** `sumsub`, `veriff`, `complyadvantage`
- **New BYOK Providers (6):**
  1. `onfido` (**Onfido / Entrust**, Wave 2, `api_key`): `apiToken` (secret), `region` (select: `EU`, `US`, `CA`), `workflowId` (text), `webhookToken` (secret). *Dry-Run:* Validate workflow ID & region endpoint.
  2. `persona` (**Persona Identity**, Wave 2, `api_key`): `apiKey` (secret, `persona_...`), `inquiryTemplateId` (text, `itmpl_...`), `webhookSecret` (secret). *Dry-Run:* Verify inquiry template & environment.
  3. `shufti-pro` (**Shufti Pro**, Wave 2, `api_key`): `clientId` (text), `secretKey` (secret), `callbackUrl` (readonly_copy), `enableAmlCheck` (boolean). *Dry-Run:* Verify client credentials & AML add-on.
  4. `idenfy` (**iDenfy**, Wave 2, `api_key`): `apiKey` (text), `apiSecret` (secret), `callbackSecret` (secret). *Dry-Run:* Ping token generation endpoint.
  5. `didit` (**Didit KYC**, Wave 2, `api_key`): `clientId` (text), `clientSecret` (secret), `webhookSecret` (secret). *Dry-Run:* Verify OAuth client & session creation.
  6. `jumio` (**Jumio**, Wave 3, `api_key`): `apiToken` (text), `apiSecret` (secret), `datacenter` (select: `US`, `EU`, `SG`), `workflowDefinitionKey` (text). *Dry-Run:* Authenticate OAuth2 token & workflow key.
- **Prop Admin UI Special Feature:** Geo-Waterfall routing tag (`Primary: Sumsub → Fallback / LatAm: Veriff / Persona`) + Auto-Reject Sanctioned Countries list.

### Category 6: On-Chain Crypto KYT Compliance (`crypto_kyt`)
- **Ownership:** `hybrid_pool_or_byok` · **Min BYOK Tier:** `enterprise` · **Failover Group:** `kyt_screening`
- **Existing (0)**
- **New BYOK Providers (4):**
  1. `chainalysis-kyt` (**Chainalysis KYT**, Wave 3, `api_key`): `apiKey` (secret), `blockSeverity` (select: `severe_only`, `high_and_severe`), `screenInboundDeposits` (boolean), `screenOutboundPayouts` (boolean). *Dry-Run:* Screen test reference address & confirm response latency.
  2. `trm-labs` (**TRM Labs**, Wave 3, `api_key`): `apiKey` (secret), `riskScoreThreshold` (number, 1–100, default `70`), `enabledChains` (multiselect: `BTC`, `ETH`, `TRX`, `SOL`, `ARB`). *Dry-Run:* Verify Screening v2 API access.
  3. `elliptic` (**Elliptic Navigator**, Wave 3, `api_key`): `apiKey` (text), `apiSecret` (secret), `riskRuleProfile` (text). *Dry-Run:* Validate HMAC auth & wallet check.
  4. `scorechain` (**Scorechain**, Wave 3, `api_key`): `apiKey` (secret), `minAllowedScore` (number, 0–100, default `40`). *Dry-Run:* Check API quota & chain coverage.

### Category 7: Trading Platforms & Bridges (`trading_platforms`)
- **Ownership:** `platform_brokered` · **Min BYOK Tier:** `enterprise` · **Failover Group:** `none` (multi-active per firm)
- **Existing (4):** `mt5_tradelocker`, `rithmic_tradovate`, `metaapi`, `broker-bridge`
- **New BYOK / Brokered Providers (10):**
  1. `ctrader-open-api` (**cTrader Open API**, Wave 3, `oauth2`): `clientId` (text), `clientSecret` (secret), `managerHost` (text), `brokerName` (text), `defaultGroup` (text). *Dry-Run:* Authenticate ProtoOA handshake.
  2. `match-trader-api` (**Match-Trader Server API**, Wave 3, `api_key`): `brokerApiUrl` (url), `apiToken` (secret), `systemUuid` (text), `offerUuidMap` (textarea, `json: true`). *Dry-Run:* Fetch available trading groups & server status.
  3. `dxtrade` (**DXTrade**, Wave 3, `bridge_creds`): `apiUrl` (url), `username` (text), `password` (secret), `domain` (text), `clearingCode` (text). *Dry-Run:* Establish session token & query groups.
  4. `cqg` (**CQG Futures**, Wave 3, `bridge_creds`): `webApiUrl` (url), `brokerUsername` (text), `password` (secret), `fcmId` (text), `nonProAgreementRequired` (boolean). *Dry-Run:* Verify CQG CMS connection.
  5. `projectx` (**ProjectX / TopstepX**, Wave 3, `api_key`): `apiEndpoint` (url), `apiKey` (secret), `firmCode` (text), `autoFlattenEt` (text, default `16:59`). *Dry-Run:* Ping account provisioning endpoint.
  6. `das-sterling-ibkr` (**DAS Trader / Sterling / IBKR Equities**, Wave 3, `bridge_creds`): `vendor` (select: `DAS`, `Sterling`, `IBKR`), `fixHost` (text), `senderCompId` (text), `apiKey` (secret), `locateDeskEnabled` (boolean). *Dry-Run:* Verify drop-copy heartbeat & buying-power query.
  7. `bybit-broker` (**Bybit Derivatives**, Wave 3, `api_key`): `apiKey` (text), `apiSecret` (secret), `brokerReferralCode` (text), `maxAltcoinLeverage` (number, 1–50). *Dry-Run:* Verify master sub-account permissions.
  8. `binance-broker` (**Binance Link / Broker**, Wave 3, `api_key`): `apiKey` (text), `apiSecret` (secret), `brokerId` (text), `useMarkPriceDrawdown` (boolean). *Dry-Run:* Verify sub-account creation scope.
  9. `okx-broker` (**OKX Broker API**, Wave 3, `api_key`): `apiKey` (text), `apiSecret` (secret), `passphrase` (secret), `brokerCode` (text). *Dry-Run:* Authenticate OKX V5 broker endpoint.
  10. `hyperliquid` (**Hyperliquid Perps**, Wave 3, `api_key`): `masterWalletAddress` (text), `agentPrivateKey` (secret), `network` (select: `Mainnet`, `Testnet`). *Dry-Run:* Verify agent signer & clearinghouse state.

### Category 8: Market Data, Tick & Economic News Feeds (`market_data_news`)
- **Ownership:** `platform_brokered` · **Min BYOK Tier:** `growth` · **Failover Group:** `market_data_primary`
- **Existing (0)**
- **New BYOK Providers (5):**
  1. `polygon-io` (**Polygon.io Equities/Options/FX**, Wave 3, `api_key`): `apiKey` (secret), `assetFeeds` (multiselect: `stocks`, `options_opra`, `forex`, `crypto`), `websocketUrl` (url). *Dry-Run:* Verify API key & entitled market feeds.
  2. `twelve-data` (**Twelve Data**, Wave 3, `api_key`): `apiKey` (secret), `planCreditsPerMin` (number). *Dry-Run:* Fetch reference quote (`EUR/USD`).
  3. `trading-economics` (**TradingEconomics Calendar**, Wave 3, `api_key`): `apiKey` (secret), `impactLevels` (multiselect: `high`, `medium`), `embargoMinutesBefore` (number, default `2`), `embargoMinutesAfter` (number, default `2`). *Dry-Run:* Fetch next 24h Tier-1 macro events.
  4. `forexfactory-mql5` (**ForexFactory / MQL5 News Feed**, Wave 2, `webhook`): `feedUrl` (url), `pollIntervalMinutes` (number, 5–60), `restrictedCurrencies` (multiselect: `USD`, `EUR`, `GBP`, `JPY`, `CAD`, `AUD`). *Dry-Run:* Parse upcoming red-folder release list.
  5. `lmax-tick-feed` (**LMAX Reference Tick Feed**, Wave 3, `bridge_creds`): `fixUrl` (text), `username` (text), `password` (secret), `maxSlippageTolerancePips` (number). *Dry-Run:* Verify tick stream latency (ms).

### Category 9: E-Signature & Tax Reporting (`esign_tax`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `starter` · **Failover Group:** `esign_primary`
- **Existing (2):** `docusign`, `track1099` (with TaxBit)
- **New BYOK Providers (5):**
  1. `dropbox-sign` (**Dropbox Sign / HelloSign**, Wave 2, `api_key`): `apiKey` (secret), `clientId` (text), `fundedAgreementTemplateId` (text), `webhookCallbackUrl` (readonly_copy). *Dry-Run:* Verify template ID & signer roles.
  2. `pandadoc` (**PandaDoc**, Wave 2, `api_key`): `apiKey` (secret), `templateUuid` (text), `webhookSharedKey` (secret). *Dry-Run:* Fetch template field merge tokens.
  3. `adobe-sign` (**Adobe Acrobat Sign**, Wave 3, `oauth2`): `clientId` (text), `clientSecret` (secret), `shardUrl` (url), `agreementTemplateId` (text). *Dry-Run:* Verify OAuth token & library template.
  4. `avalara` (**Avalara Tax / VAT**, Wave 3, `api_key`): `accountId` (text), `licenseKey` (secret), `companyCode` (text), `enableEuVat` (boolean). *Dry-Run:* Ping AvaTax `utilities/ping`.
  5. `stripe-tax` (**Stripe Tax / Tax1099**, Wave 2, `api_key`): `apiKey` (secret), `filingEntityEin` (text), `autoCollectW9W8` (boolean). *Dry-Run:* Verify tax registration & 1099-NEC filing status.

### Category 10: Helpdesk & Live Chat (`helpdesk_live_chat`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `starter` · **Failover Group:** `none`
- **Existing (1):** `discord_intercom` (split Intercom into dedicated BYOK entry `intercom`)
- **New BYOK Providers (6):**
  1. `zendesk` (**Zendesk Support & Messaging**, Wave 1, `api_key`): `subdomain` (text), `agentEmail` (text), `apiToken` (secret), `webWidgetKey` (text), `jwtSigningSecret` (secret, help: "Auto-authenticates Trader Portal users and injects live equity/DD into tickets"). *Dry-Run:* Verify subdomain & ticket creation scope.
  2. `freshdesk` (**Freshdesk**, Wave 1, `api_key`): `domain` (text), `apiKey` (secret), `widgetId` (text), `syncTraderMetadata` (boolean). *Dry-Run:* Fetch ticket fields & verify API key.
  3. `crisp` (**Crisp Live Chat**, Wave 1, `api_key`): `websiteId` (text), `identifier` (text), `key` (secret), `verifyIdentitySecret` (secret). *Dry-Run:* Verify Crisp plugin token & website ID.
  4. `helpscout` (**Help Scout**, Wave 2, `oauth2`): `appId` (text), `appSecret` (secret), `beaconId` (text), `beaconSecret` (secret). *Dry-Run:* Authenticate OAuth2 & verify mailbox ID.
  5. `gorgias` (**Gorgias**, Wave 2, `api_key`): `domain` (text), `email` (text), `apiKey` (secret). *Dry-Run:* Verify HTTP Basic auth & webhook registration.
  6. `front-tidio` (**Front / Tidio**, Wave 2, `api_key`): `provider` (select: `Front`, `Tidio`), `apiToken` (secret), `publicKey` (text), `webhookSecret` (secret). *Dry-Run:* Verify inbox channel connection.

### Category 11: Fraud & Chargeback Defense (`fraud_chargeback`)
- **Ownership:** `hybrid_pool_or_byok` · **Min BYOK Tier:** `growth` · **Failover Group:** `fraud_screening`
- **Existing (2):** `ethoca_verifi`, `seon` (with Fingerprint)
- **New BYOK Providers (5):**
  1. `chargeflow` (**Chargeflow Automated Disputes**, Wave 2, `api_key`): `apiKey` (secret), `webhookSecret` (secret), `autoSubmitEvidence` (boolean). *Dry-Run:* Verify merchant connection & evidence upload scope.
  2. `chargebacks911` (**Chargebacks911**, Wave 3, `api_key`): `apiKey` (secret), `merchantDescriptor` (text), `rdrAutoRefundCeilingUsd` (number). *Dry-Run:* Validate alert feed & descriptor match.
  3. `sift` (**Sift Fraud Prevention**, Wave 2, `api_key`): `apiKey` (secret), `accountId` (text), `beaconKey` (text), `blockScoreThreshold` (number, 1–100, default `80`). *Dry-Run:* Send test `$transaction` score check.
  4. `maxmind` (**MaxMind GeoIP2 & minFraud**, Wave 2, `api_key`): `accountId` (text), `licenseKey` (secret), `blockVpnProxy` (boolean), `minFraudRiskThreshold` (number, 1–99). *Dry-Run:* Query test IP risk score.
  5. `cloudflare-turnstile` (**Cloudflare Turnstile**, Wave 2, `api_key`): `siteKey` (text), `secretKey` (secret), `enforceOnCheckout` (boolean), `enforceOnSignup` (boolean). *Dry-Run:* Validate siteverify endpoint.

### Category 12: Affiliate & Partner Tracking (`affiliate_tracking`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `starter` · **Failover Group:** `none`
- **Existing (1):** `meta_capi_tracknow` (split Tracknow into dedicated `tracknow`)
- **New BYOK Providers (6):**
  1. `firstpromoter` (**FirstPromoter**, Wave 2, `api_key`): `accountId` (text), `apiKey` (secret), `attributionWindowDays` (number, 1–365, default `60`), `syncCoupons` (boolean). *Dry-Run:* Verify campaign list & tracking endpoint.
  2. `impact` (**Impact.com**, Wave 2, `api_key`): `accountSid` (text), `authToken` (secret), `campaignId` (text), `actionTrackerId` (text). *Dry-Run:* Verify Account SID & campaign status.
  3. `everflow` (**Everflow**, Wave 2, `api_key`): `networkApiKey` (secret), `trackingDomain` (url), `postbackUrlTemplate` (url). *Dry-Run:* Ping Everflow network API.
  4. `scaleo` (**Scaleo**, Wave 2, `api_key`): `apiUrl` (url), `apiKey` (secret), `offerId` (text). *Dry-Run:* Verify Scaleo API & offer mapping.
  5. `cellxpert` (**CellXpert**, Wave 3, `api_key`): `apiUrl` (url), `apiKey` (secret), `brandId` (text). *Dry-Run:* Validate S2S postback credentials.
  6. `track360` (**Track360**, Wave 2, `api_key`): `apiKey` (secret), `partnerPortalUrl` (url), `s2sPostbackSecret` (secret). *Dry-Run:* Verify S2S conversion test event.

### Category 13: Reviews & Social Proof (`reviews_social_proof`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `starter` · **Failover Group:** `none`
- **Existing (0)**
- **New BYOK Providers (4):**
  1. `trustpilot` (**Trustpilot Business API**, Wave 1, `api_key`): `businessUnitId` (text), `apiKey` (text), `apiSecret` (secret), `inviteDelayHoursAfterPayout` (number, 0–72, default `2`), `autoInviteOnPass` (boolean). *Dry-Run:* Fetch business unit rating & invitation template.
  2. `propfirmmatch` (**PropFirmMatch Feed**, Wave 2, `api_key`): `firmSlug` (text), `apiKey` (secret), `publishVerifiedPayouts` (boolean). *Dry-Run:* Verify firm slug & payout verification endpoint.
  3. `myfxbook` (**Myfxbook AutoUpdate**, Wave 3, `api_key`): `apiKey` (secret), `allowTraderOptIn` (boolean). *Dry-Run:* Verify API key status.
  4. `x-autopost` (**X / Twitter Payout Proof Bot**, Wave 2, `oauth2`): `clientId` (text), `clientSecret` (secret), `accessToken` (secret), `minPayoutToPostUsd` (number, default `2500`), `anonymizeTraderName` (boolean). *Dry-Run:* Verify OAuth2 `tweet.write` scope.

### Category 14: Community & Bot Channels (`community_bots`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `starter` · **Failover Group:** `none`
- **Existing (2):** `discord` (webhook), `slack` (webhook)
- **New BYOK Providers (4):**
  1. `discord-role-bot` (**Discord OAuth Role-Sync & Slash Bot**, Wave 1, `api_key`): `botToken` (secret), `guildId` (text), `evaluatedRoleId` (text), `fundedRoleId` (text), `vipRoleId` (text), `payoutProofChannelId` (text), `enableSlashBalance` (boolean). *Dry-Run:* Verify bot permissions (`Manage Roles`, `Send Messages`) in Guild.
  2. `telegram-bot` (**Telegram Bot API**, Wave 1, `api_key`): `botToken` (secret), `payoutChannelChatId` (text), `riskAlertChatId` (text), `webhookSecretToken` (secret). *Dry-Run:* Call `getMe` & send test message to risk alert chat.
  3. `ms-teams` (**Microsoft Teams Webhook**, Wave 2, `webhook`): `workflowWebhookUrl` (url), `alertEvents` (multiselect: `breach_spike`, `large_payout`, `bridge_disconnect`). *Dry-Run:* Post test Adaptive Card.
  4. `circle-so` (**Circle.so Community**, Wave 3, `api_key`): `apiToken` (secret), `communityId` (text), `fundedSpaceGroupId` (text). *Dry-Run:* Verify community ID & member invite scope.

### Category 15: Ads Pixels & Product Analytics (`ads_analytics`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `starter` · **Failover Group:** `none`
- **Existing (3):** `meta-pixel` (with CAPI), `google-ads`, `ga4`
- **New BYOK Providers (6):**
  1. `tiktok-capi` (**TikTok Events API**, Wave 2, `api_key`): `pixelCode` (text), `accessToken` (secret), `testEventCode` (text), `respectConsentMode` (boolean). *Dry-Run:* Send test `CompletePayment` event to TikTok Test Events.
  2. `x-ads-pixel` (**X / Twitter Ads Conversion API**, Wave 2, `api_key`): `pixelId` (text), `eventIdPurchase` (text), `oauthBearerToken` (secret). *Dry-Run:* Verify pixel ID & event auth.
  3. `snapchat-capi` (**Snapchat Conversions API**, Wave 3, `api_key`): `pixelId` (text), `apiToken` (secret). *Dry-Run:* Send test CAPI validation ping.
  4. `posthog` (**PostHog Product Analytics**, Wave 2, `api_key`): `projectApiKey` (secret, `phc_...`), `hostUrl` (url, default `https://us.i.posthog.com`), `enableSessionReplay` (boolean). *Dry-Run:* Verify project key & capture endpoint.
  5. `mixpanel` (**Mixpanel**, Wave 2, `api_key`): `projectToken` (secret), `dataResidency` (select: `US`, `EU`). *Dry-Run:* Validate ingestion token.
  6. `segment` (**Twilio Segment CDP**, Wave 2, `api_key`): `writeKey` (secret), `dataPlaneUrl` (url). *Dry-Run:* Send test `identify` / `track` call.

### Category 16: External CRM & Workflow Automation (`crm_automation`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `starter` · **Failover Group:** `none`
- **Existing (4):** `hubspot`, `zapier`, `n8n`, `custom-rest`
- **New BYOK Providers (5):**
  1. `salesforce` (**Salesforce CRM**, Wave 2, `oauth2`): `instanceUrl` (url), `clientId` (text), `clientSecret` (secret), `syncObjects` (multiselect: `Lead`, `Contact`, `Opportunity`). *Dry-Run:* Verify OAuth token & SOQL describe.
  2. `pipedrive` (**Pipedrive**, Wave 2, `api_key`): `companyDomain` (text), `apiToken` (secret), `pipelineId` (text). *Dry-Run:* Fetch pipelines & stages.
  3. `gohighlevel` (**GoHighLevel**, Wave 2, `api_key`): `locationId` (text), `privateIntegrationToken` (secret), `abandonedCheckoutPipelineId` (text). *Dry-Run:* Verify location token & contact upsert.
  4. `activecampaign` (**ActiveCampaign**, Wave 2, `api_key`): `apiUrl` (url), `apiKey` (secret), `defaultListId` (text). *Dry-Run:* Verify API URL & list ID.
  5. `make-integromat` (**Make / Integromat**, Wave 2, `webhook`): `webhookUrl` (url), `apiKeyHeader` (secret), `subscribedEvents` (multiselect: `trader.created`, `challenge.passed`, `account.breached`, `payout.approved`). *Dry-Run:* Dispatch test JSON payload.

### Category 17: Accounting, ERP & BI Data Warehouses (`accounting_erp_bi`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `growth` · **Failover Group:** `none`
- **Existing (0)**
- **New BYOK Providers (6):**
  1. `quickbooks` (**QuickBooks Online**, Wave 2, `oauth2`): `realmId` (text), `clientId` (text), `clientSecret` (secret), `challengeRevenueAccountId` (text), `payoutExpenseAccountId` (text), `chargebackAccountId` (text). *Dry-Run:* Verify Chart of Accounts mapping & OAuth refresh.
  2. `xero` (**Xero Accounting**, Wave 2, `oauth2`): `tenantId` (text), `clientId` (text), `clientSecret` (secret), `revenueAccountCode` (text), `payoutAccountCode` (text). *Dry-Run:* Validate Xero org & account codes.
  3. `netsuite` (**Oracle NetSuite**, Wave 3, `api_key`): `accountId` (text), `consumerKey` (text), `consumerSecret` (secret), `tokenId` (text), `tokenSecret` (secret). *Dry-Run:* Verify TBA OAuth1 handshake.
  4. `snowflake` (**Snowflake Warehouse**, Wave 2, `api_key`): `accountIdentifier` (text), `warehouse` (text), `database` (text), `schema` (text), `username` (text), `privateKeyPem` (textarea, `secret: true`), `syncCadence` (select: `hourly`, `daily`). *Dry-Run:* Test key-pair auth & target schema write access.
  5. `bigquery` (**Google BigQuery**, Wave 2, `api_key`): `projectId` (text), `datasetId` (text), `serviceAccountJson` (textarea, `json: true`, `secret: true`), `syncCadence` (select: `hourly`, `daily`). *Dry-Run:* Validate dataset access & table schema.
  6. `s3-sftp-export` (**AWS S3 / Encrypted SFTP Drop**, Wave 2, `api_key`): `protocol` (select: `S3`, `SFTP`), `bucketOrHost` (text), `prefixOrPath` (text), `accessKeyOrUser` (text), `secretOrSshKey` (textarea, `secret: true`), `pgpPublicKey` (textarea). *Dry-Run:* Write & delete 1-byte probe file.

### Category 18: Enterprise SSO, KMS & SIEM (`sso_kms_siem`)
- **Ownership:** `pure_byok` · **Min BYOK Tier:** `enterprise` · **Failover Group:** `none`
- **Existing (1):** `okta_kms_siem` (split into dedicated `okta-sso` + `datadog-siem`)
- **New BYOK Providers (6):**
  1. `entra-id` (**Microsoft Entra ID / Azure AD**, Wave 3, `saml_oidc`): `tenantId` (text), `clientId` (text), `clientSecret` (secret), `samlMetadataXml` (textarea), `acsCallbackUrl` (readonly_copy), `enforceSsoOnly` (boolean). *Dry-Run:* Parse SAML metadata certificate & expiry date.
  2. `google-workspace-saml` (**Google Workspace SAML**, Wave 3, `saml_oidc`): `idpEntityId` (url), `ssoUrl` (url), `x509Certificate` (textarea, `secret: true`), `acsCallbackUrl` (readonly_copy). *Dry-Run:* Validate X.509 certificate fingerprint.
  3. `auth0` (**Auth0 Enterprise**, Wave 3, `saml_oidc`): `domain` (text), `clientId` (text), `clientSecret` (secret), `roleClaimKey` (text). *Dry-Run:* Fetch `.well-known/openid-configuration`.
  4. `splunk` (**Splunk SIEM HEC**, Wave 3, `api_key`): `hecEndpointUrl` (url), `hecToken` (secret), `indexName` (text), `streamAuditLogs` (boolean). *Dry-Run:* Send test audit event to HEC.
  5. `sentry` (**Sentry Error Monitoring**, Wave 3, `api_key`): `dsn` (url, `secret: true`), `organizationSlug` (text), `authToken` (secret). *Dry-Run:* Verify DSN ingestion.
  6. `pagerduty` (**PagerDuty Incident Routing**, Wave 3, `api_key`): `routingKey` (secret), `severityFilter` (select: `critical_only`, `error_and_critical`). *Dry-Run:* Trigger & auto-resolve test incident.

---

## 6. Non-Negotiable UI/UX, Security & RTL Guardrails

1. **Zero Secret Leakage:** Never render raw secret values in tables, toasts, audit summaries, or `localStorage` plaintext previews. Always format saved secrets via a shared `maskSecretFingerprint(val)` helper (`sk_live_••••9a2f`).
2. **Mandatory Audit Trail:** Every connector creation, key rotation, sandbox/live switch, failover reorder, kill-switch toggle, or tier-policy edit MUST call `recordAudit()` with `{ entity: "integration_connector", entityId, action, summary }` (without secrets).
3. **Unified `@pfaas/ui` + RTL-Safe Styling:** Do NOT use legacy Stitch components (`MsIcon`, `bg-sfc`, `text-ink`) or physical directional classes (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`). Use Lucide icons, semantic tokens (`bg-card`, `text-foreground`, `border-border`), and logical classes (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`).
4. **Responsive & Mobile Parity:** The Marketplace grid collapses cleanly (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3`), and the `integrations-hub-page.tsx` configured table renders `md:hidden` mobile status/toggle cards on narrow viewports.
5. **Preserve Existing Routes & Tests:** Keep all 15 existing connector IDs in `registry.ts` and all 14 existing IDs in `provider-catalog.ts` backward-compatible so existing deep links and unit tests continue to pass.

---

## 7. Implementation Sequence & Verification Checklist

### Recommended Execution Order
1. **Step 1 (`packages/platform-core`)**: Expand `external-integrations.ts` with the 18 `IntegrationCategoryId`s, `CanonicalProviderDefinition`, all 110+ provider definitions (tagged `wave: 1 | 2 | 3`), and the `TenantByokEntitlementPolicy` synced store + unit tests in `external-integrations.test.ts`.
2. **Step 2 (`apps/platform-admin`)**: Wire `provider-catalog.ts` to `@pfaas/platform-core`, build the 18-category **SaaS Tier BYOK Governance Matrix** in `provider-pool-page.tsx`, upgrade `provider-registry-page.tsx` with fingerprint rotation + circuit-breaker switches, and add fleet BYOK telemetry to `integrations-page.tsx`.
3. **Step 3 (`apps/prop-admin`)**: Upgrade `types.ts`, `config-fields.tsx` (adding `boolean`, `multiselect`, `textarea`, `readonly_copy`), `registry.ts`, `unified-connector-wizard.tsx` (5-step BYOK flow + mandatory dry-run + failover rank), `connector-drawer.tsx`, and `integrations-hub-page.tsx` (18-category Marketplace + Failover Chain manager).
4. **Step 4 (Deep-Link Sync & QA)**: Add bi-directional sync banners on `kyc-providers-page.tsx`, `esign-tax-integrations-page.tsx`, `channel-providers-page.tsx`, and `payout-provider-status-page.tsx`.

### Acceptance & Verification Tests
- [ ] `bun test` passes for `packages/platform-core/src/external-integrations.test.ts` validating all 18 categories, unique provider IDs, non-empty `fields`, and secret masking.
- [ ] Toggling a category from `BYOK Allowed` → `Platform Pool Only` in `apps/platform-admin` immediately updates the corresponding Marketplace card badge in `apps/prop-admin` via `BroadcastChannel`.
- [ ] Completing the 5-step wizard for a Wave 1 provider (e.g., `resend`, `meta-whatsapp`, `zendesk`, `trustpilot`, `stripe`) blocks activation until Dry-Run passes, masks saved secrets, generates a copyable HMAC webhook URL, and writes a sanitized audit log entry.
- [ ] Typecheck (`tsc --noEmit`) and production build pass across `packages/platform-core`, `apps/platform-admin`, and `apps/prop-admin` with zero errors.
