# Coding-Agent Implementation Guide: Adding the Final 50 Specialized BYOK Integrations (240 → 290 Providers, 35 Categories)

**Target Repository:** `salmanbao/alpha-one-admin-dashboard` (Baseline commit `4b4a92da`)
**Architecture Pattern:** Mirrors the existing modular expansion pack (`packages/platform-core/src/byok-integrations-expansion.ts` → `BYOK_EXPANSION_PROVIDERS`) by introducing `packages/platform-core/src/byok-integrations-frontier.ts` (`BYOK_FRONTIER_PROVIDERS`, **50 providers**: **38 across Categories 29–35** + **12 Web3, CME orderflow, and AI-router fills**), spread into `BYOK_PROVIDER_CATALOG` for an exact total of **290 providers across 35 categories** partitioned across the existing **7 Operational Pillars**.

---

## 1. Exact File Change Manifest

| File | Required Changes |
| :--- | :--- |
| `packages/platform-core/src/byok-integrations-frontier.ts` *(NEW)* | Create modular 50-provider pack exporting `BYOK_FRONTIER_PROVIDERS: readonly CanonicalProviderDefinition[]` (38 providers in Categories 29–35 + 12 fills in existing categories). |
| `packages/platform-core/src/byok-integrations-catalog.ts` | Expand `IntegrationCategoryId` (28 → 35), add the 7 new categories to `OPERATIONAL_PILLARS` (keeping 7 pillars), append Categories 29–35 to `INTEGRATION_CATEGORIES`, import/re-export/spread `...BYOK_FRONTIER_PROVIDERS` into `BYOK_PROVIDER_CATALOG` (line 3826), add 7 entries to `buildDefaultTierMatrix()`, append 3 entries to `DEFAULT_FAILOVER_CHAINS`, and add 2 realistic frontier alerts to `DEFAULT_FLEET_BYOK_ISSUES`. |
| `packages/platform-core/src/external-integrations.ts` & `packages/platform-core/src/index.ts` | Re-export `BYOK_FRONTIER_PROVIDERS` alongside `BYOK_EXPANSION_PROVIDERS`. |
| `apps/prop-admin/src/modules/integrations/types.ts` | Append the 7 new `shortLabel` values to `CONNECTOR_CATEGORIES`. |
| `apps/prop-admin/src/modules/integrations/registry.ts` | Import 7 Lucide icons and add all 7 new `IntegrationCategoryId` keys to `CATEGORY_ICON_MAP`. |
| `apps/prop-admin/src/modules/integrations/pages/integrations-hub-page.tsx` | Verify all category/provider counters read dynamically from `${INTEGRATION_CATEGORIES.length}` and `${CONNECTOR_DEFINITIONS.length}` (zero hardcoded `"28"` or `"240"` strings). |
| `apps/prop-admin/src/modules/integrations/add-connector-wizard.tsx` | Add Step 2 contextual callouts for `prime_liquidity_abook` (FIX/LP session IP allowlist note) and `status_pages_uptime` (auto-incident trigger mapping); enforce `requires2FaStepUp` for `prime_liquidity_abook`, `safe-gnosis-multisig`, and `bitgo-anchorage-custody`. |
| `apps/platform-admin/src/modules/super-admin/provider-pool-page.tsx` | Verify Governance Matrix header/filter copy reads dynamically from `${INTEGRATION_CATEGORIES.length}` (35) and `${BYOK_PROVIDER_CATALOG.length}` (290). |
| `packages/platform-core/src/external-integrations.test.ts` | Update assertions from 28 → 35 categories, 240 → 290 total providers, add `BYOK_FRONTIER_PROVIDERS.length === 50`, update `pillarCounts` to `[56, 48, 45, 43, 30, 44, 24]`, and update `expectedCounts` across all 35 categories. |

---

## 2. Core Schema Updates (`packages/platform-core/src/byok-integrations-catalog.ts`)

### 2.1 Expand `IntegrationCategoryId` (Append 7 Union Members)

```ts
  // ── 7 Specialized Frontier Categories (Orders 29–35) ──
  | "prime_liquidity_abook"
  | "mobile_attribution_iap"
  | "creators_payout_cards"
  | "surveys_nps_heatmaps"
  | "corporate_treasury_etl"
  | "status_pages_uptime"
  | "internal_ops_wikis";
```

### 2.2 Map Categories 29–35 into Existing 7 `OPERATIONAL_PILLARS`

Keep `OPERATIONAL_PILLARS.length === 7` and append the 7 new category IDs so all 35 categories partition cleanly:

| Pillar ID | Added Category IDs | New Category Count | New Provider Total |
| :--- | :--- | :---: | :---: |
| `payments_payouts_fraud` | `corporate_treasury_etl` (+4 Web3 fills) | 4 | **56** |
| `crm_ads_affiliates_reviews` | `creators_payout_cards`, `surveys_nps_heatmaps` (+2 fills) | 7 | **48** |
| `trading_feeds_journaling` | `prime_liquidity_abook` (+4 trading/data fills) | 4 | **45** |
| `comms_support_ai_voice` | *(none; +2 AI/contact-center fills)* | 5 | **43** |
| `kyc_kyt_tax_privacy` | *(unchanged)* | 4 | **30** |
| `cloud_dns_erp_sso_fx` | `status_pages_uptime`, `internal_ops_wikis` | 7 | **44** |
| `storefronts_lms_loyalty` | `mobile_attribution_iap` | 4 | **24** |
| **Total** | **+7 new categories + 12 fills** | **35** | **290** |

### 2.3 Append Categories 29–35 to `INTEGRATION_CATEGORIES`

```ts
  {
    id: "prime_liquidity_abook",
    order: 29,
    label: "Prime Liquidity & A-Book Hedging Bridges",
    shortLabel: "Prime & A-Book",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    failoverGroup: "abook_liquidity_router",
    description: "Institutional prime-of-prime liquidity bridges and STP routers for hybrid A-Book/B-Book funded trader hedging.",
    specialFeatureNote: "Requires step-up 2FA and Super Admin brokered verification before activating live LP routing.",
  },
  {
    id: "mobile_attribution_iap",
    order: 30,
    label: "Mobile App Attribution, Deep Links & IAP",
    shortLabel: "Mobile & IAP",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    failoverGroup: null,
    description: "Deferred affiliate deep linking, iOS/Android install attribution, in-app challenge purchases, and mobile lifecycle messaging.",
  },
  {
    id: "creators_payout_cards",
    order: 31,
    label: "Creators, Dynamic Payout Cards & Social",
    shortLabel: "Creators & Cards",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Automated branded payout/certificate image generation, influencer ROI tracking, social auto-publishing, and live stream hooks.",
  },
  {
    id: "surveys_nps_heatmaps",
    order: 32,
    label: "Surveys, NPS, Heatmaps & Roadmaps",
    shortLabel: "NPS & Heatmaps",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Post-breach exit surveys, post-payout NPS tracking, checkout session heatmaps, and public trader feature boards.",
  },
  {
    id: "corporate_treasury_etl",
    order: 33,
    label: "Corporate Treasury, Spend & Managed ETL",
    shortLabel: "Treasury & ETL",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "enterprise",
    failoverGroup: "treasury_fx_hedge",
    description: "Multi-currency settlement ledger reconciliation, corporate marketing spend cards, B2B FX hedging, and managed BI ETL pipelines.",
  },
  {
    id: "status_pages_uptime",
    order: 34,
    label: "Status Pages & Synthetic Uptime Probes",
    shortLabel: "Status & Uptime",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: "uptime_incident_bus",
    description: "Live MT5/Rithmic/PSP outage status pages and synthetic checkout probes to reduce volatility-spike support floods.",
  },
  {
    id: "internal_ops_wikis",
    order: 35,
    label: "Internal Risk Ops, Ticketing & Wiki Sync",
    shortLabel: "Risk Ops & Wikis",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    failoverGroup: null,
    description: "Push high-risk trader escalations, payout review tickets, and rulebook updates directly into internal engineering and ops tools.",
  },
```

### 2.4 Update `buildDefaultTierMatrix()` & `DEFAULT_FAILOVER_CHAINS`

Add to `buildDefaultTierMatrix()`:

```ts
    prime_liquidity_abook: { starter: "disabled", growth: "pool_only", enterprise: "pool_and_byok" },
    mobile_attribution_iap: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
    creators_payout_cards: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    surveys_nps_heatmaps: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    corporate_treasury_etl: { starter: "disabled", growth: "disabled", enterprise: "pool_and_byok" },
    status_pages_uptime: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    internal_ops_wikis: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
```

Append to `DEFAULT_FAILOVER_CHAINS`:

```ts
  prime_liquidity_abook: ["onezero-ecosystem", "primexm-xcore", "centroid24-bridge"],
  corporate_treasury_etl: ["currencycloud-convera", "modern-treasury"],
  status_pages_uptime: ["atlassian-statuspage", "better-stack-uptime"],
```

---

## 3. Complete Specification of `packages/platform-core/src/byok-integrations-frontier.ts` (50 Providers)

Wave allocation for the 50 frontier providers: **Wave 1 (High-ROI Immediate): 18** · **Wave 2 (Enterprise Demand): 17** · **Wave 3 (Ops & Long-Tail): 15** (`18 + 17 + 15 = 50`).

### Category 29: `prime_liquidity_abook` (6 Providers · `platform_brokered` · `enterprise` · `requires2FaStepUp: true`)

| ID | Name | Wave | Auth | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :---: | :--- | :---: | :--- | :--- |
| `onezero-ecosystem` | oneZero EcoSystem Hub | 1 | `bridge_creds` | Yes | `hubUrl:url`, `fixSenderCompId:text`, `fixTargetCompId:text`, `apiKey:secret`, `abookGroup:text` | Verify oneZero Hub Session & Liquidity Book |
| `primexm-xcore` | PrimeXM XCore Bridge | 1 | `bridge_creds` | Yes | `xcoreEndpoint:url`, `instanceId:text`, `apiUsername:text`, `apiPassword:secret`, `hedgeAccountId:text` | Verify PrimeXM XCore FIX & Hedge Account |
| `centroid24-bridge` | Centroid Solutions (Centroid24) | 1 | `bridge_creds` | Yes | `bridgeHost:url`, `clientCode:text`, `apiToken:secret`, `routingProfile:text` | Verify Centroid24 Risk & LP Routing Profile |
| `brokeree-liquidity-bridge` | Brokeree Liquidity Bridge | 2 | `bridge_creds` | Yes | `serverUrl:url`, `managerLogin:text`, `apiSecret:secret`, `lpFeedName:text` | Verify Brokeree Liquidity Bridge Connection |
| `goldi-matrix-network` | Gold-i Matrix NETwork | 2 | `bridge_creds` | Yes | `matrixEndpoint:url`, `partnerId:text`, `apiKey:secret`, `executionVenue:text` | Verify Gold-i Matrix LP Venue & Heartbeat |
| `lmax-institutional-fix` | LMAX Digital / Institutional FIX | 2 | `bridge_creds` | Yes | `fixHost:text`, `senderCompId:text`, `fixPassword:secret`, `venue:select` (`LMAX_LD4`, `LMAX_NY4`, `LMAX_DIGITAL`) | Verify LMAX FIX Logon & Market Data Ack |

### Category 30: `mobile_attribution_iap` (6 Providers · `pure_byok` · `growth`)

| ID | Name | Wave | Auth | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :---: | :--- | :---: | :--- | :--- |
| `branch-deep-links` | Branch.io Deep Linking | 2 | `api_key` | No | `branchKey:text`, `branchSecret:secret`, `linkDomain:text`, `inboundWebhookUrl:readonly_copy` | Verify Branch Key & Custom Link Domain |
| `appsflyer-mobile` | AppsFlyer Mobile Attribution | 2 | `api_key` | No | `devKey:secret`, `iosAppId:text`, `androidPackage:text`, `inboundWebhookUrl:readonly_copy` | Verify AppsFlyer S2S Event Key |
| `adjust-attribution` | Adjust Mobile Attribution | 2 | `api_key` | No | `appToken:text`, `s2sAuthToken:secret`, `purchaseEventToken:text`, `inboundWebhookUrl:readonly_copy` | Verify Adjust S2S Token & Event Mapping |
| `revenuecat-iap` | RevenueCat (iOS/Android IAP) | 2 | `api_key` | No | `secretApiKey:secret`, `projectId:text`, `webhookAuthHeader:secret`, `inboundWebhookUrl:readonly_copy` | Verify RevenueCat Project & Entitlement Sync |
| `expo-eas-push` | Expo EAS Mobile Builds & Push | 3 | `api_key` | No | `accessToken:secret`, `projectSlug:text`, `inboundWebhookUrl:readonly_copy` | Verify Expo EAS Access Token & Push Receipt |
| `braze-mobile-lifecycle` | Braze Mobile Lifecycle | 2 | `api_key` | No | `restEndpoint:url`, `apiKey:secret`, `appId:text` | Verify Braze REST Endpoint & User Track Scope |

### Category 31: `creators_payout_cards` (6 Providers · `pure_byok` · `starter`)

| ID | Name | Wave | Auth | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :---: | :--- | :---: | :--- | :--- |
| `bannerbear-placid` | Bannerbear / Placid.app Cards | 1 | `api_key` | No | `vendor:select` (`bannerbear`, `placid`), `apiKey:secret`, `payoutTemplateId:text`, `certificateTemplateId:text` | Verify Dynamic Payout Card Template Render |
| `buffer-hootsuite-social` | Buffer / Hootsuite Auto-Publish | 1 | `oauth2` | No | `vendor:select` (`buffer`, `hootsuite`), `accessToken:secret`, `channelIds:text` | Verify Social Publishing Channel Scope |
| `modash-grin-creators` | Modash / Grin Creator ROI | 2 | `api_key` | No | `vendor:select` (`modash`, `grin`), `apiKey:secret`, `workspaceId:text` | Verify Creator Attribution API Key |
| `creatoriq-aspire` | CreatorIQ / Aspire Campaigns | 3 | `api_key` | No | `vendor:select` (`creatoriq`, `aspire`), `apiKey:secret`, `orgId:text` | Verify Creator Campaign Sync Token |
| `youtube-data-creators` | YouTube Data API (Creator Tracking) | 1 | `api_key` | No | `apiKey:secret`, `trackedChannelIds:text`, `promoTagFilter:text` | Verify YouTube Data v3 Quota & Channel Lookup |
| `twitch-kick-eventsub` | Twitch / Kick Live Stream Events | 3 | `oauth2` | No | `vendor:select` (`twitch`, `kick`), `clientId:text`, `clientSecret:secret`, `webhookSecret:secret`, `inboundWebhookUrl:readonly_copy` | Verify Stream EventSub Secret & Channel Hook |

### Category 32: `surveys_nps_heatmaps` (5 Providers · `pure_byok` · `starter`)

| ID | Name | Wave | Auth | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :---: | :--- | :---: | :--- | :--- |
| `typeform-surveys` | Typeform Post-Breach & Payout Surveys | 3 | `api_key` | No | `personalAccessToken:secret`, `formId:text`, `webhookSecret:secret`, `inboundWebhookUrl:readonly_copy` | Verify Typeform Token & Form Webhook |
| `tally-surveymonkey` | Tally.so / SurveyMonkey | 3 | `api_key` | No | `vendor:select` (`tally`, `surveymonkey`), `apiKey:secret`, `signingSecret:secret`, `inboundWebhookUrl:readonly_copy` | Verify Survey Webhook Signature |
| `delighted-asknicely-nps` | Delighted / AskNicely NPS | 3 | `api_key` | No | `vendor:select` (`delighted`, `asknicely`), `apiKey:secret`, `triggerDelayHours:number` | Verify NPS API Key & Payout Survey Trigger |
| `canny-productboard` | Canny / Productboard Roadmap | 3 | `api_key` | No | `vendor:select` (`canny`, `productboard`), `apiKey:secret`, `ssoPrivateKey:secret`, `boardId:text` | Verify Feedback Board API & Trader SSO |
| `hotjar-clarity-heatmaps` | Hotjar / Microsoft Clarity | 1 | `api_key` | No | `vendor:select` (`hotjar`, `clarity`), `siteOrProjectId:text`, `maskPiiInputs:boolean` | Verify Heatmap Project ID & PII Masking |

### Category 33: `corporate_treasury_etl` (5 Providers · `hybrid_pool_or_byok` · `enterprise`)

| ID | Name | Wave | Auth | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :---: | :--- | :---: | :--- | :--- |
| `modern-treasury` | Modern Treasury Ledger & Recon | 2 | `api_key` | Yes | `orgId:text`, `apiKey:secret`, `ledgerId:text`, `webhookKey:secret`, `inboundWebhookUrl:readonly_copy` | Verify Modern Treasury Ledger & Recon Rule |
| `brex-ramp-spend` | Brex / Ramp Corporate Spend | 3 | `oauth2` | No | `vendor:select` (`brex`, `ramp`), `clientId:text`, `clientSecret:secret`, `marketingDeptId:text` | Verify Corporate Card Spend Read Scope |
| `currencycloud-convera` | Currencycloud / Convera FX Hedging | 2 | `api_key` | Yes | `vendor:select` (`currencycloud`, `convera`), `loginId:text`, `apiKey:secret`, `baseCurrency:select` (`USD`, `EUR`, `GBP`) | Verify B2B FX Conversion & Hedge Token |
| `bitgo-anchorage-custody` | BitGo / Anchorage Institutional Custody | 2 | `api_key` | No | `vendor:select` (`bitgo`, `anchorage`), `accessToken:secret`, `enterpriseId:text`, `walletId:text`, `requires2FaStepUp: true` | Verify Institutional Custody Policy & Vault |
| `fivetran-airbyte-etl` | Fivetran / Airbyte Managed ETL | 2 | `api_key` | No | `vendor:select` (`fivetran`, `airbyte`), `apiKey:text`, `apiSecret:secret`, `connectionId:text` | Verify Managed ETL Connector Sync Status |

### Category 34: `status_pages_uptime` (5 Providers · `pure_byok` · `starter`)

| ID | Name | Wave | Auth | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :---: | :--- | :---: | :--- | :--- |
| `atlassian-statuspage` | Atlassian Statuspage | 1 | `api_key` | Yes | `apiKey:secret`, `pageId:text`, `tradingComponentId:text`, `checkoutComponentId:text` | Verify Statuspage API Key & Component IDs |
| `better-stack-uptime` | Better Stack (Better Uptime) | 1 | `api_key` | Yes | `apiToken:secret`, `statusPageId:text`, `inboundWebhookUrl:readonly_copy` | Verify Better Stack Token & Heartbeat |
| `instatus-page` | Instatus Public Status Page | 1 | `api_key` | Yes | `apiKey:secret`, `pageId:text`, `autoPostBridgeOutage:boolean` | Verify Instatus Page Key & Component Sync |
| `checkly-synthetics` | Checkly Synthetic Checkout Probes | 1 | `api_key` | No | `apiKey:secret`, `accountId:text`, `checkGroupId:text`, `inboundWebhookUrl:readonly_copy` | Verify Checkly Account & Synthetic Check |
| `opsgenie-incidentio` | Opsgenie / Incident.io Escalations | 1 | `api_key` | No | `vendor:select` (`opsgenie`, `incident_io`), `apiKey:secret`, `escalationPolicyId:text` | Verify Incident Routing Key & Severity Map |

### Category 35: `internal_ops_wikis` (5 Providers · `pure_byok` · `growth`)

| ID | Name | Wave | Auth | Failover | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :---: | :--- | :---: | :--- | :--- |
| `linear-ops` | Linear Risk & Engineering Issues | 3 | `api_key` | No | `apiKey:secret`, `teamId:text`, `riskLabelId:text`, `inboundWebhookUrl:readonly_copy` | Verify Linear GraphQL Key & Team ID |
| `jira-cloud-ops` | Jira Cloud Escalation Desk | 3 | `api_key` | No | `siteUrl:url`, `email:text`, `apiToken:secret`, `projectKey:text` | Verify Jira Cloud REST Token & Project |
| `notion-rulebook-sync` | Notion API (Rulebook & SOP Sync) | 3 | `api_key` | No | `integrationSecret:secret`, `databaseId:text`, `autoSyncRules:boolean` | Verify Notion Integration Secret & Database |
| `airtable-risk-ops` | Airtable Risk & Affiliate Bases | 3 | `api_key` | No | `personalAccessToken:secret`, `baseId:text`, `tableName:text` | Verify Airtable PAT & Base Read/Write |
| `clickup-asana-ops` | ClickUp / Asana Ops Boards | 3 | `api_key` | No | `vendor:select` (`clickup`, `asana`), `apiToken:secret`, `listOrProjectId:text` | Verify Task Board Token & Workspace Scope |

### 12 Specialized Fills Inside Existing Categories (Appended to `BYOK_FRONTIER_PROVIDERS`)

| ID | Name | Target Category | Wave | Policy | Auth | Required Fields (`key:type`) | Dry-Run Probe Label |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| `walletconnect-reown` | WalletConnect / Reown Checkout | `payment_gateways_apms` | 1 | `hybrid_pool_or_byok` | `api_key` | `projectId:text`, `allowedChains:multiselect` (`Ethereum`, `Base`, `Arbitrum`, `Polygon`, `Solana`), `treasuryAddress:text` | Verify Reown Project ID & Treasury Address |
| `moonpay-transak-onramp` | MoonPay / Transak Fiat On-Ramp | `payment_gateways_apms` | 1 | `hybrid_pool_or_byok` | `api_key` | `vendor:select` (`moonpay`, `transak`), `apiKey:text`, `secretKey:secret`, `webhookSecret:secret`, `inboundWebhookUrl:readonly_copy` | Verify Fiat-to-Crypto On-Ramp Key |
| `alchemy-helius-rpc` | Alchemy / Helius On-Chain RPC | `payout_rails_treasury` | 1 | `hybrid_pool_or_byok` | `api_key` | `vendor:select` (`alchemy`, `helius`), `rpcUrl:url`, `apiKey:secret`, `webhookSigningKey:secret`, `inboundWebhookUrl:readonly_copy` | Verify RPC Blockhead & Tx Receipt Webhook |
| `safe-gnosis-multisig` | Safe (Gnosis Multi-Sig Treasury) | `payout_rails_treasury` | 1 | `hybrid_pool_or_byok` | `api_key` | `safeAddress:text`, `chainId:select` (`1`, `8453`, `42161`, `137`), `txServiceApiKey:secret`, `thresholdSigners:number`, `requires2FaStepUp: true` | Verify Safe Multi-Sig Owners & Threshold |
| `sierra-chart-teton` | Sierra Chart / Teton Futures | `trading_platforms` | 2 | `platform_brokered` | `bridge_creds` | `tetonEndpoint:url`, `clearingId:text`, `apiUsername:text`, `apiPassword:secret` | Verify Teton Order Routing Session |
| `atas-bookmap-orderflow` | ATAS / Bookmap Orderflow Sync | `trading_platforms` | 2 | `platform_brokered` | `api_key` | `vendor:select` (`atas`, `bookmap`), `partnerKey:secret`, `feedAccountPrefix:text` | Verify Orderflow Partner Entitlement Key |
| `sterling-pro-fix` | Sterling Trader Pro FIX Equities | `trading_platforms` | 2 | `platform_brokered` | `bridge_creds` | `fixHost:text`, `senderCompId:text`, `fixPassword:secret`, `locateProvider:text` | Verify Sterling FIX Logon & Short-Locate Feed |
| `cme-datamine-ice` | CME DataMine / ICE Exchange Feed | `market_data_news` | 2 | `platform_brokered` | `api_key` | `vendor:select` (`cme_datamine`, `ice_data`), `apiKey:secret`, `exchangeCodes:multiselect` (`CME`, `CBOT`, `NYMEX`, `COMEX`, `ICE`) | Verify Exchange-Direct Historical Tick Key |
| `openrouter-groq-llm` | OpenRouter / Groq Multi-LLM Router | `ai_support_voice` | 1 | `pure_byok` | `api_key` | `vendor:select` (`openrouter`, `groq`), `apiKey:secret`, `primaryModel:text`, `fallbackModel:text` | Verify Multi-LLM Router Key & Latency Probe |
| `twilio-flex-connect` | Twilio Flex / Amazon Connect | `telephony_video_interviews` | 2 | `pure_byok` | `api_key` | `vendor:select` (`twilio_flex`, `amazon_connect`), `instanceId:text`, `apiKey:secret`, `queueArnOrSid:text` | Verify Contact Center Queue & Screen-Pop |
| `pipedream-workato` | Pipedream / Workato Enterprise iPaaS | `crm_automation` | 3 | `pure_byok` | `api_key` | `vendor:select` (`pipedream`, `workato`), `apiToken:secret`, `workspaceId:text`, `inboundWebhookUrl:readonly_copy` | Verify Enterprise iPaaS Recipe Endpoint |
| `loom-vidyard-clips` | Loom / Vidyard Risk Review Clips | `crm_automation` | 1 | `pure_byok` | `api_key` | `vendor:select` (`loom`, `vidyard`), `apiKey:secret`, `folderId:text`, `embedInPayoutRejection:boolean` | Verify Video Review SDK Key & Folder Scope |

---

## 4. UI Wiring Updates (`apps/prop-admin` & `apps/platform-admin`)

### 4.1 `apps/prop-admin/src/modules/integrations/types.ts`

Append these 7 exact `shortLabel` strings to `CONNECTOR_CATEGORIES`:

```ts
  "Prime & A-Book",
  "Mobile & IAP",
  "Creators & Cards",
  "NPS & Heatmaps",
  "Treasury & ETL",
  "Status & Uptime",
  "Risk Ops & Wikis",
```

### 4.2 `apps/prop-admin/src/modules/integrations/registry.ts`

Import `Layers`, `Smartphone`, `Sparkles`, `ClipboardList`, `Landmark`, `ActivitySquare`, and `Kanban` from `lucide-react` (or nearest available icons in the installed `lucide-react` version) and add all 7 entries to `CATEGORY_ICON_MAP`:

```ts
  prime_liquidity_abook: Layers,
  mobile_attribution_iap: Smartphone,
  creators_payout_cards: Sparkles,
  surveys_nps_heatmaps: ClipboardList,
  corporate_treasury_etl: Landmark,
  status_pages_uptime: ActivitySquare,
  internal_ops_wikis: Kanban,
```

### 4.3 Dynamic Copy & Step-Up 2FA Checks

1. Search `apps/prop-admin/src/modules/integrations/` and `apps/platform-admin/src/modules/super-admin/` for any hardcoded `"28"` or `"240"` copy strings and replace them with `${INTEGRATION_CATEGORIES.length}` and `${BYOK_PROVIDER_CATALOG.length}` (or `${CONNECTOR_DEFINITIONS.length}`).
2. In `apps/prop-admin/src/modules/integrations/add-connector-wizard.tsx`, add two Step 2 contextual callouts:
   - `prime_liquidity_abook`: display static egress IPs (`54.172.18.40/32`, `18.210.94.12/32`) for LP FIX session allowlisting and enforce step-up 2FA before saving.
   - `status_pages_uptime`: show the automatic component-to-alert mapping hint (`Trading Bridge Latency > 1500ms → Degraded Performance`).
3. Keep all newly added UI classes RTL-safe (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`).

---

## 5. Test & Pre-Commit Verification (`packages/platform-core/src/external-integrations.test.ts`)

Update the test suite to assert the exact 35-category / 290-provider invariant:

```ts
assert.equal(INTEGRATION_CATEGORIES.length, 35);
assert.equal(BYOK_EXPANSION_PROVIDERS.length, 94);
assert.equal(BYOK_FRONTIER_PROVIDERS.length, 50);
assert.equal(BYOK_PROVIDER_CATALOG.length, 290);
assert.equal(new Set(BYOK_PROVIDER_CATALOG.map((p) => p.id)).size, 290);

// Wave split of BYOK_FRONTIER_PROVIDERS: 18 / 17 / 15
assert.equal(BYOK_FRONTIER_PROVIDERS.filter((p) => p.wave === 1).length, 18);
assert.equal(BYOK_FRONTIER_PROVIDERS.filter((p) => p.wave === 2).length, 17);
assert.equal(BYOK_FRONTIER_PROVIDERS.filter((p) => p.wave === 3).length, 15);

// 7 Operational Pillars sum to 290 across 35 categories
assert.equal(OPERATIONAL_PILLARS.length, 7);
assert.deepEqual(pillarCounts, [56, 48, 45, 43, 30, 44, 24]);
```

Run before committing:
1. `bun test packages/platform-core/src/external-integrations.test.ts`
2. `tsc --noEmit` in `apps/prop-admin` and `apps/platform-admin`
3. `grep -rn "28-Category\|28 categories\|240 providers" apps/prop-admin/src/modules/integrations apps/platform-admin/src/modules/super-admin` (expect zero hardcoded hits).
