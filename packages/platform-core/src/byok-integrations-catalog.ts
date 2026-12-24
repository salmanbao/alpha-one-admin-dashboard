/**
 * Canonical 35-Category BYOK External Integrations Catalog & Governance Store
 *
 * Single declarative source of truth driving 290 canonical providers across
 * 35 operational categories (18 baseline + 10 expansion + 7 frontier categories)
 * and 7 operational pillars:
 *  - Platform Super Admin (apps/platform-admin): SaaS Tier BYOK Governance Matrix,
 *    Master Pooled Credential Vault (fingerprint-only), and Fleet BYOK Telemetry.
 *  - Prop Firm Admin (apps/prop-admin): 35-Category BYOK Integrations Marketplace,
 *    5-Step BYOK Onboarding Wizard, Failover Chain Manager, and Connector Drawer.
 *
 * Cross-tab synchronization uses BroadcastChannel("pfaas-integrations-sync") +
 * localStorage + CustomEvent so Super Admin policy edits or circuit-breaker toggles
 * propagate immediately to open Prop Firm Admin sessions.
 */

import { BYOK_EXPANSION_PROVIDERS } from "./byok-integrations-expansion";
import { BYOK_FRONTIER_PROVIDERS } from "./byok-integrations-frontier";

export { BYOK_EXPANSION_PROVIDERS, BYOK_FRONTIER_PROVIDERS };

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
  | "ai_support_voice"
  | "dns_waf_links"
  | "cloud_storage_media"
  | "trader_lms_coaching"
  | "storefronts_subscriptions"
  | "journaling_copy_trading"
  | "gamification_referrals"
  | "privacy_sanctions_compliance"
  | "telephony_video_interviews"
  | "localization_fx_rates"
  // ── 7 Specialized Frontier Categories (Orders 29–35) ──
  | "prime_liquidity_abook"
  | "mobile_attribution_iap"
  | "creators_payout_cards"
  | "surveys_nps_heatmaps"
  | "corporate_treasury_etl"
  | "status_pages_uptime"
  | "internal_ops_wikis";

export type OwnershipPolicy =
  | "pure_byok"
  | "hybrid_pool_or_byok"
  | "platform_brokered";

export type SaasPlanTier = "starter" | "growth" | "enterprise";
export type RolloutWave = 1 | 2 | 3;

export type ByokAuthKind =
  | "api_key"
  | "oauth2"
  | "webhook"
  | "smtp"
  | "saml_oidc"
  | "bridge_creds"
  | "custom_rest";

export type ConfigFieldType =
  | "text"
  | "secret"
  | "select"
  | "multiselect"
  | "number"
  | "url"
  | "boolean"
  | "textarea"
  | "readonly_copy";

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
  authKind: ByokAuthKind;
  description: string;
  docsUrl?: string;
  supportsSandbox: boolean;
  supportsFailover: boolean;
  webhookInbound?: boolean;
  webhookEvents?: string[];
  dryRunProbeLabel: string;
  fields: ProviderConfigField[];
  legacyRegistryId?: string;
  customBuilder?: boolean;
  requires2FaStepUp?: boolean;
  tags?: string[];
  /** Optional platform-pooled unit price for hybrid/brokered providers */
  poolUnitPriceUsd?: number;
  poolUnitLabel?: string;
}

export interface IntegrationCategoryMeta {
  id: IntegrationCategoryId;
  order: number;
  label: string;
  shortLabel: string;
  ownershipPolicy: OwnershipPolicy;
  minByokPlanTier: SaasPlanTier;
  failoverGroup: string | null;
  description: string;
  specialFeatureNote?: string;
}

/* -------------------------------------------------------------------------- */
/* 35 Canonical Integration Categories & 7 Operational Pillars                */
/* -------------------------------------------------------------------------- */

export type OperationalPillarId =
  | "payments_payouts_fraud"
  | "crm_ads_affiliates_reviews"
  | "trading_feeds_journaling"
  | "comms_support_ai_voice"
  | "kyc_kyt_tax_privacy"
  | "cloud_dns_erp_sso_fx"
  | "storefronts_lms_loyalty";

export interface OperationalPillarMeta {
  id: OperationalPillarId;
  label: string;
  shortLabel: string;
  categories: readonly IntegrationCategoryId[];
}

export const OPERATIONAL_PILLARS: readonly OperationalPillarMeta[] = [
  {
    id: "payments_payouts_fraud",
    label: "Payments, Payouts, Treasury & Fraud",
    shortLabel: "Payments & Treasury",
    categories: [
      "payment_gateways_apms",
      "payout_rails_treasury",
      "fraud_chargeback",
      "corporate_treasury_etl",
    ],
  },
  {
    id: "crm_ads_affiliates_reviews",
    label: "CRM, Ads, Creators, NPS & Community",
    shortLabel: "CRM & Growth",
    categories: [
      "crm_automation",
      "ads_analytics",
      "affiliate_tracking",
      "reviews_social_proof",
      "community_bots",
      "creators_payout_cards",
      "surveys_nps_heatmaps",
    ],
  },
  {
    id: "trading_feeds_journaling",
    label: "Trading Bridges, Prime A-Book & Feeds",
    shortLabel: "Trading & Prime",
    categories: [
      "trading_platforms",
      "market_data_news",
      "journaling_copy_trading",
      "prime_liquidity_abook",
    ],
  },
  {
    id: "comms_support_ai_voice",
    label: "Comms, Support, AI & Voice",
    shortLabel: "Comms & AI Voice",
    categories: [
      "transactional_email",
      "sms_whatsapp_push",
      "helpdesk_live_chat",
      "ai_support_voice",
      "telephony_video_interviews",
    ],
  },
  {
    id: "kyc_kyt_tax_privacy",
    label: "KYC, KYT, Tax & Privacy",
    shortLabel: "KYC & Compliance",
    categories: ["kyc_kyb_aml", "crypto_kyt", "esign_tax", "privacy_sanctions_compliance"],
  },
  {
    id: "cloud_dns_erp_sso_fx",
    label: "Cloud, DNS, Status, Ops, ERP & FX",
    shortLabel: "Infra, Ops & FX",
    categories: [
      "accounting_erp_bi",
      "sso_kms_siem",
      "dns_waf_links",
      "cloud_storage_media",
      "localization_fx_rates",
      "status_pages_uptime",
      "internal_ops_wikis",
    ],
  },
  {
    id: "storefronts_lms_loyalty",
    label: "Storefronts, Mobile IAP, LMS & Loyalty",
    shortLabel: "Storefronts & Mobile",
    categories: [
      "storefronts_subscriptions",
      "trader_lms_coaching",
      "gamification_referrals",
      "mobile_attribution_iap",
    ],
  },
] as const;

export const INTEGRATION_CATEGORIES: readonly IntegrationCategoryMeta[] = [
  {
    id: "transactional_email",
    order: 1,
    label: "Transactional & Marketing Email",
    shortLabel: "Email & ESP",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: "email_outbound",
    description: "Credential delivery, breach notices, payout receipts, and lifecycle email campaigns.",
    specialFeatureNote: "Failover Chain (Primary → Secondary → Tertiary) prevents dropped breach emails.",
  },
  {
    id: "sms_whatsapp_push",
    order: 2,
    label: "SMS, WhatsApp & Push Notifications",
    shortLabel: "SMS / WA / Push",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: "messaging_alerts",
    description: "Instant 80% drawdown warnings, 2FA OTPs, WhatsApp templates, and browser/mobile push.",
    specialFeatureNote: "Event-to-Channel trigger routing for 80% DD warnings, breaches, and payout receipts.",
  },
  {
    id: "payment_gateways_apms",
    order: 3,
    label: "Payment Gateways & Local APMs",
    shortLabel: "Payments & APMs",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    failoverGroup: "checkout_cascade",
    description: "High-risk card acquirers, local LATAM/Africa/India APMs, and crypto checkout rails.",
    specialFeatureNote: "Smart Cascading Order (Priority 1 → 2 → 3) with geo-routing tags.",
  },
  {
    id: "payout_rails_treasury",
    order: 4,
    label: "Payout Rails & Crypto Treasury",
    shortLabel: "Payouts & Treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    failoverGroup: "payout_disbursement",
    description: "Automated trader profit-split disbursements, contractor rails, and MPC crypto custody.",
    specialFeatureNote: "Requires step-up 2FA confirmation on any credential save or auto-approve cap edit.",
  },
  {
    id: "kyc_kyb_aml",
    order: 5,
    label: "KYC, KYB & AML Screening",
    shortLabel: "KYC & AML",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    failoverGroup: "kyc_waterfall",
    description: "Identity verification, PoA document checks, PEP/sanctions screening, and biometric liveness.",
    specialFeatureNote: "Geo-Waterfall routing (Primary → LatAm/EMEA fallback) with sanctioned-country rules.",
  },
  {
    id: "crypto_kyt",
    order: 6,
    label: "On-Chain Crypto KYT Compliance",
    shortLabel: "Crypto KYT",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "enterprise",
    failoverGroup: "kyt_screening",
    description: "Pre-settlement wallet screening for mixers, OFAC sanctions, and illicit on-chain hops.",
  },
  {
    id: "trading_platforms",
    order: 7,
    label: "Trading Platforms & Bridges",
    shortLabel: "Trading Bridges",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    failoverGroup: null,
    description: "CFD, futures, equities, and crypto derivatives account provisioning and real-time risk feeds.",
  },
  {
    id: "market_data_news",
    order: 8,
    label: "Market Data, Tick & Economic News Feeds",
    shortLabel: "Market Data & News",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "growth",
    failoverGroup: "market_data_primary",
    description: "Reference tick feeds for slippage auditing and red-folder macro news embargo automation.",
  },
  {
    id: "esign_tax",
    order: 9,
    label: "E-Signature & Tax Reporting",
    shortLabel: "E-Sign & Tax",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: "esign_primary",
    description: "Funded trader contractor agreements, W-9/W-8BEN collection, 1099-NEC, and global VAT/GST.",
  },
  {
    id: "helpdesk_live_chat",
    order: 10,
    label: "Helpdesk & Live Chat",
    shortLabel: "Helpdesk & Chat",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Support widgets with JWT trader authentication and live equity/KYC/breach agent sidebars.",
  },
  {
    id: "fraud_chargeback",
    order: 11,
    label: "Fraud & Chargeback Defense",
    shortLabel: "Fraud & Disputes",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    failoverGroup: "fraud_screening",
    description: "Pre-checkout bot/VPN/device-risk scoring, RDR alerts, and automated chargeback representment.",
  },
  {
    id: "affiliate_tracking",
    order: 12,
    label: "Affiliate & Partner Tracking",
    shortLabel: "Affiliates & S2S",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "S2S conversion postbacks, coupon attribution, and automated chargeback commission clawbacks.",
  },
  {
    id: "reviews_social_proof",
    order: 13,
    label: "Reviews & Social Proof",
    shortLabel: "Reviews & Proof",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Automated post-payout review invites, verified payout feeds, and social proof bots.",
  },
  {
    id: "community_bots",
    order: 14,
    label: "Community & Bot Channels",
    shortLabel: "Community & Bots",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Automated Discord/Telegram funded role assignment, slash commands, and risk ops alerts.",
  },
  {
    id: "ads_analytics",
    order: 15,
    label: "Ads Pixels & Product Analytics",
    shortLabel: "Ads & Analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Server-side CAPI conversions, event deduplication, session replay, and CDP pipelines.",
  },
  {
    id: "crm_automation",
    order: 16,
    label: "External CRM & Workflow Automation",
    shortLabel: "CRM & Automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Contact lifecycle sync, abandoned-checkout pipelines, and no-code/custom REST automations.",
  },
  {
    id: "accounting_erp_bi",
    order: 17,
    label: "Accounting, ERP & BI Data Warehouses",
    shortLabel: "ERP & Warehouses",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    failoverGroup: null,
    description: "Automated general-ledger journal sync, payout expense mapping, and encrypted BI warehouse exports.",
  },
  {
    id: "sso_kms_siem",
    order: 18,
    label: "Enterprise SSO, KMS & SIEM",
    shortLabel: "SSO, KMS & SIEM",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "enterprise",
    failoverGroup: null,
    description: "SAML/OIDC staff SSO, HYOK KMS encryption, immutable audit log streaming to SIEM, and PagerDuty routing.",
  },
  {
    id: "ai_support_voice",
    order: 19,
    label: "AI Support Copilots, LLM & Voice Agents",
    shortLabel: "AI & Voice Agents",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    failoverGroup: "ai_llm_failover",
    description: "Rule-grounded breach explanation copilots, LLM ticket drafting, RAG rulebooks, and conversational VIP voice agents.",
    specialFeatureNote: "Supports Primary → Secondary LLM failover with monthly tenant token budget caps.",
  },
  {
    id: "dns_waf_links",
    order: 20,
    label: "Domain DNS, Edge WAF & Branded Links",
    shortLabel: "DNS, WAF & Links",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: "edge_dns_failover",
    description: "Custom-domain CNAME/SPF/DKIM provisioning, checkout bot/WAF protection, enterprise TLS, and branded short links.",
  },
  {
    id: "cloud_storage_media",
    order: 21,
    label: "Cloud Storage, Media & Archival Vaults",
    shortLabel: "Cloud & Media",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: "archival_vault",
    description: "S3/R2/GCS compliance vaults for KYC packets, signed PDFs, payout certificates, and adaptive video hosting.",
    specialFeatureNote: "Configurable 5 / 7 / 10-year WORM regulatory retention policies per artifact class.",
  },
  {
    id: "trader_lms_coaching",
    order: 22,
    label: "Trader Education, LMS & Coaching",
    shortLabel: "LMS & Coaching",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Auto-enroll buyers in trading academies, funded Skool communities, live Zoom rooms, and 1:1 coaching slots.",
  },
  {
    id: "storefronts_subscriptions",
    order: 23,
    label: "Storefronts, Coupons & Recurring Billing",
    shortLabel: "Storefronts & Billing",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Shopify/WooCommerce/Whop storefronts, enterprise BOGO coupon rules, and monthly futures subscription billing.",
    specialFeatureNote: "Auto-provisions evaluations on orders/paid and locks accounts on chargebacks or rebills failed.",
  },
  {
    id: "journaling_copy_trading",
    order: 24,
    label: "Trade Journaling & Copy-Trading Bridges",
    shortLabel: "Journaling & Copier",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    failoverGroup: null,
    description: "One-click TradeZella/TraderSync trade exports and internal A-Book risk-desk trade copying bridges.",
  },
  {
    id: "gamification_referrals",
    order: 25,
    label: "Gamification, Loyalty & Viral Referrals",
    shortLabel: "Loyalty & Referrals",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: null,
    description: "Refer-a-trader viral loops, giveaways, XP streaks, badges, and volume-based cashback loyalty engines.",
  },
  {
    id: "privacy_sanctions_compliance",
    order: 26,
    label: "Privacy (GDPR/DSAR), Sanctions & Compliance",
    shortLabel: "Privacy & Sanctions",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "enterprise",
    failoverGroup: "sanctions_continuous",
    description: "Automated GDPR/CCPA DSAR erasure, Consent Mode v2 CMPs, institutional Dow Jones/LexisNexis sanctions, and SOC 2 evidence.",
  },
  {
    id: "telephony_video_interviews",
    order: 27,
    label: "Telephony, VoIP & Video Payout Interviews",
    shortLabel: "VoIP & Video KYC",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    failoverGroup: "video_interview_rooms",
    description: "VIP cloud phone screen-pops and embedded zero-install video rooms for mandatory high-value payout interviews.",
    specialFeatureNote: "Auto-triggers strategy walkthrough interviews above configurable payout thresholds with vault recording.",
  },
  {
    id: "localization_fx_rates",
    order: 28,
    label: "Localization, i18n & Live FX Rates",
    shortLabel: "i18n & Live FX",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    failoverGroup: "fx_rate_feed",
    description: "Neural rulebook translation, RTL localization sync, and institutional live FX rates for multi-currency checkouts.",
  },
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
] as const;

export const INTEGRATION_CATEGORY_MAP: Record<IntegrationCategoryId, IntegrationCategoryMeta> =
  INTEGRATION_CATEGORIES.reduce(
    (acc, cat) => {
      acc[cat.id] = cat;
      return acc;
    },
    {} as Record<IntegrationCategoryId, IntegrationCategoryMeta>,
  );

/* -------------------------------------------------------------------------- */
/* Field Helpers                                                              */
/* -------------------------------------------------------------------------- */

const opt = (values: string[]): Array<{ value: string; label: string }> =>
  values.map((v) => ({ value: v, label: v }));

/* -------------------------------------------------------------------------- */
/* Complete 110+ Canonical Provider Definitions (All 18 Categories)           */
/* -------------------------------------------------------------------------- */

export const BYOK_PROVIDER_CATALOG: readonly CanonicalProviderDefinition[] = [
  /* ======================================================================== */
  /* Category 1: Transactional & Marketing Email (13 providers)               */
  /* ======================================================================== */
  {
    id: "sendgrid",
    legacyRegistryId: "sendgrid",
    name: "SendGrid",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Transactional email relay and marketing list sync via SendGrid v3 Web API.",
    docsUrl: "https://docs.sendgrid.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["delivered", "bounce", "spamreport", "open", "click"],
    dryRunProbeLabel: "Verify SendGrid API Key & Sender Identity",
    tags: ["email", "esp", "transactional", "dkim"],
    fields: [
      { key: "api_key", label: "API Key", type: "secret", required: true, secret: true, placeholder: "SG.xxxxxxxxxxxxxxxx" },
      { key: "from_email", label: "Default From Email", type: "text", required: true, placeholder: "noreply@propfirm.io" },
      { key: "from_name", label: "Default From Name", type: "text", placeholder: "Alpha Capital Desk" },
      { key: "event_webhook_url", label: "Inbound Event Webhook URL", type: "readonly_copy", help: "Paste in SendGrid Event Webhook settings." },
    ],
  },
  {
    id: "postmark",
    legacyRegistryId: "postmark",
    name: "Postmark",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Ultra-fast transactional email delivery for challenge credentials, breach alerts, and payout receipts.",
    docsUrl: "https://postmarkapp.com/developer",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["delivery", "bounce", "spam_complaint"],
    dryRunProbeLabel: "Verify Postmark Server Token & DKIM Signature",
    tags: ["email", "transactional", "deliverability"],
    fields: [
      { key: "serverToken", label: "Server API Token", type: "secret", required: true, secret: true, placeholder: "pm_live_xxxxxxxx" },
      { key: "messageStream", label: "Message Stream", type: "text", defaultValue: "outbound", placeholder: "outbound" },
      { key: "fromEmail", label: "Verified Sender Email", type: "text", required: true, placeholder: "alerts@propfirm.io" },
      { key: "webhookUrl", label: "Bounce & Delivery Webhook", type: "readonly_copy" },
    ],
  },
  {
    id: "klaviyo",
    legacyRegistryId: "klaviyo",
    name: "Klaviyo",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Lifecycle email & SMS segmentation synced with challenge purchases, passes, and funded cohorts.",
    docsUrl: "https://developers.klaviyo.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: false,
    dryRunProbeLabel: "Verify Klaviyo Private Key & Target List",
    tags: ["email", "marketing", "lifecycle"],
    fields: [
      { key: "credentials", label: "Credentials JSON", type: "textarea", required: true, secret: true, json: true, placeholder: '{"private_key": "pk_live_..."}' },
      { key: "list_id", label: "Default List ID", type: "text", required: true, placeholder: "XyZ123" },
    ],
  },
  {
    id: "mailchimp",
    legacyRegistryId: "mailchimp",
    name: "Mailchimp",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Audience lists, marketing campaigns, and trader newsletter triggers.",
    docsUrl: "https://mailchimp.com/developer",
    supportsSandbox: false,
    supportsFailover: true,
    dryRunProbeLabel: "Ping Mailchimp Datacenter & Audience",
    tags: ["email", "newsletter"],
    fields: [
      { key: "api_key", label: "API Key", type: "secret", required: true, secret: true, placeholder: "xxxxxxxxxxxxxxxx-us1" },
      { key: "server", label: "Server Prefix", type: "text", required: true, placeholder: "us1" },
      { key: "audience_id", label: "Audience ID", type: "text", placeholder: "a1b2c3d4e5" },
    ],
  },
  {
    id: "listmonk",
    legacyRegistryId: "listmonk",
    name: "Listmonk",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "custom_rest",
    customBuilder: true,
    description: "Self-hosted open-source newsletter and subscriber manager connected via REST.",
    docsUrl: "https://listmonk.app/docs/apis/apis",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Verify Listmonk Endpoint & Bearer Token",
    tags: ["email", "self-hosted", "open-source"],
    fields: [
      { key: "base_url", label: "Instance Base URL", type: "url", required: true, placeholder: "https://lists.propfirm.io" },
      { key: "token", label: "API Access Token", type: "secret", required: true, secret: true, placeholder: "lm_token_..." },
    ],
  },
  {
    id: "mautic",
    legacyRegistryId: "mautic",
    name: "Mautic",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "custom_rest",
    customBuilder: true,
    description: "Self-hosted open-source marketing automation with lead scoring and custom segments.",
    docsUrl: "https://developer.mautic.org",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Verify Mautic REST Credentials",
    tags: ["email", "self-hosted", "automation"],
    fields: [
      { key: "base_url", label: "Mautic Base URL", type: "url", required: true, placeholder: "https://mautic.propfirm.io" },
      { key: "username", label: "API Username", type: "text", required: true, placeholder: "api-bot" },
      { key: "password", label: "API Password / Token", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "phplist",
    legacyRegistryId: "phplist",
    name: "phpList",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 3,
    authKind: "custom_rest",
    customBuilder: true,
    description: "Self-hosted bulk campaign mailing system connected via phpList REST API.",
    docsUrl: "https://www.phplist.org/manual",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Verify phpList REST API Session",
    tags: ["email", "self-hosted"],
    fields: [
      { key: "base_url", label: "phpList API URL", type: "url", required: true, placeholder: "https://mail.propfirm.io/api/v2" },
      { key: "api_key", label: "API Secret", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "resend",
    name: "Resend",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Modern developer-first transactional email API with instant DKIM verification and webhook delivery telemetry.",
    docsUrl: "https://resend.com/docs",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["email.sent", "email.delivered", "email.bounced", "email.complained"],
    dryRunProbeLabel: "Verify Resend API Key & Domain DNS/DKIM Status",
    tags: ["email", "transactional", "dkim", "wave1"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true, placeholder: "re_xxxxxxxxxxxx" },
      { key: "fromDomain", label: "Verified Sending Domain", type: "text", required: true, placeholder: "mail.propfirm.io" },
      { key: "fromEmail", label: "Default From Email", type: "text", required: true, placeholder: "desk@mail.propfirm.io" },
      { key: "replyTo", label: "Reply-To Address", type: "text", placeholder: "support@propfirm.io" },
      { key: "webhookSigningSecret", label: "Webhook Signing Secret", type: "secret", secret: true, placeholder: "whsec_..." },
    ],
  },
  {
    id: "aws-ses",
    name: "AWS SES",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "High-volume, low-cost Amazon Simple Email Service with dedicated configuration sets and bounce tracking.",
    docsUrl: "https://docs.aws.amazon.com/ses",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["Send", "Delivery", "Bounce", "Complaint"],
    dryRunProbeLabel: "Call GetAccount & Check SES Sandbox Exit Status",
    tags: ["email", "aws", "ses", "transactional"],
    fields: [
      { key: "accessKeyId", label: "AWS Access Key ID", type: "text", required: true, placeholder: "AKIAIOSFODNN7EXAMPLE" },
      { key: "secretAccessKey", label: "AWS Secret Access Key", type: "secret", required: true, secret: true },
      { key: "awsRegion", label: "AWS Region", type: "select", required: true, defaultValue: "us-east-1", options: opt(["us-east-1", "eu-west-1", "ap-southeast-1"]) },
      { key: "configurationSet", label: "Configuration Set", type: "text", placeholder: "pfaas-transactional-prod" },
      { key: "fromEmail", label: "Verified From Email", type: "text", required: true, placeholder: "noreply@propfirm.io" },
    ],
  },
  {
    id: "mailgun",
    name: "Mailgun",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Programmable email API with US/EU data residency, dedicated IPs, and real-time event webhooks.",
    docsUrl: "https://documentation.mailgun.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["delivered", "permanent_fail", "complained"],
    dryRunProbeLabel: "Validate Mailgun Domain Verification & Sending Quota",
    tags: ["email", "transactional", "eu"],
    fields: [
      { key: "apiKey", label: "Private API Key", type: "secret", required: true, secret: true, placeholder: "key-xxxxxxxxxxxx" },
      { key: "domain", label: "Sending Domain", type: "text", required: true, placeholder: "mg.propfirm.io" },
      { key: "region", label: "Region", type: "select", required: true, defaultValue: "US", options: opt(["US", "EU"]) },
      { key: "webhookSigningKey", label: "HTTP Webhook Signing Key", type: "secret", secret: true },
    ],
  },
  {
    id: "brevo",
    name: "Brevo (Sendinblue)",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "All-in-one transactional email relay and CRM marketing automation suite.",
    docsUrl: "https://developers.brevo.com",
    supportsSandbox: false,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["delivered", "hard_bounce", "spam", "unsubscribed"],
    dryRunProbeLabel: "Verify Brevo Account Plan & Transactional Relay",
    tags: ["email", "brevo", "sendinblue"],
    fields: [
      { key: "apiKey", label: "API v3 Key", type: "secret", required: true, secret: true, placeholder: "xkeysib-xxxxxxxxxxxx" },
      { key: "senderName", label: "Sender Name", type: "text", required: true, placeholder: "Alpha Capital" },
      { key: "senderEmail", label: "Sender Email", type: "text", required: true, placeholder: "hello@propfirm.io" },
      { key: "listId", label: "Default List ID", type: "text", placeholder: "12" },
    ],
  },
  {
    id: "customer-io",
    name: "Customer.io",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Event-driven behavioral messaging triggered by trader drawdown, pass milestones, and inactivity.",
    docsUrl: "https://customer.io/docs/api",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["email_delivered", "email_bounced", "email_unsubscribed"],
    dryRunProbeLabel: "Validate Customer.io Track & App API Credentials",
    tags: ["email", "behavioral", "lifecycle"],
    fields: [
      { key: "siteId", label: "Site ID", type: "text", required: true, placeholder: "site_xxxxxxxx" },
      { key: "trackApiKey", label: "Track API Key", type: "secret", required: true, secret: true },
      { key: "appApiKey", label: "App API Key", type: "secret", required: true, secret: true },
      { key: "region", label: "Data Region", type: "select", required: true, defaultValue: "US", options: opt(["US", "EU"]) },
    ],
  },
  {
    id: "custom-smtp",
    name: "Custom SMTP Relay",
    category: "transactional_email",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "smtp",
    description: "Connect any self-hosted or enterprise SMTP mail server with STARTTLS or SSL/TLS authentication.",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Open TLS Handshake & Send Test Email to Admin",
    tags: ["email", "smtp", "relay", "self-hosted"],
    fields: [
      { key: "host", label: "SMTP Host", type: "text", required: true, placeholder: "smtp.propfirm.io" },
      { key: "port", label: "Port", type: "number", required: true, min: 1, max: 65535, defaultValue: "587", placeholder: "587" },
      { key: "encryption", label: "Encryption", type: "select", required: true, defaultValue: "STARTTLS", options: opt(["STARTTLS", "SSL/TLS", "None"]) },
      { key: "username", label: "SMTP Username", type: "text", required: true, placeholder: "mailer@propfirm.io" },
      { key: "password", label: "SMTP Password", type: "secret", required: true, secret: true },
      { key: "fromEmail", label: "From Email", type: "text", required: true, placeholder: "noreply@propfirm.io" },
    ],
  },

  /* ======================================================================== */
  /* Category 2: SMS, WhatsApp & Push Notifications (6 providers, twilio alias)*/
  /* ======================================================================== */
  {
    id: "twilio-sms-wa",
    legacyRegistryId: "twilio",
    name: "Twilio SMS & WhatsApp",
    category: "sms_whatsapp_push",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Global SMS OTPs, drawdown breach alerts, and WhatsApp Business messaging via Twilio Programmable Messaging.",
    docsUrl: "https://www.twilio.com/docs/messaging",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["message.delivered", "message.failed", "message.undelivered"],
    dryRunProbeLabel: "Verify Twilio Account SID & Sender Number",
    tags: ["sms", "whatsapp", "otp", "twilio"],
    fields: [
      { key: "accountSid", label: "Account SID", type: "text", required: true, placeholder: "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" },
      { key: "authToken", label: "Auth Token", type: "secret", required: true, secret: true },
      { key: "messagingServiceSid", label: "Messaging Service SID", type: "text", required: true, placeholder: "MGxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" },
      { key: "whatsappFrom", label: "WhatsApp Sender Number", type: "text", placeholder: "whatsapp:+14155238886" },
      { key: "statusCallbackUrl", label: "Status Callback URL", type: "readonly_copy", help: "Configure in Twilio Messaging Service callbacks." },
    ],
  },
  {
    id: "meta-whatsapp",
    name: "Meta WhatsApp Cloud API",
    category: "sms_whatsapp_push",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Direct Meta Graph API integration for verified WhatsApp templates (breach warnings, payout settled, OTP).",
    docsUrl: "https://developers.facebook.com/docs/whatsapp/cloud-api",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["messages", "message_template_status_update"],
    dryRunProbeLabel: "Fetch Approved WhatsApp Message Templates",
    tags: ["whatsapp", "meta", "alerts"],
    fields: [
      { key: "wabaId", label: "WhatsApp Business Account ID (WABA)", type: "text", required: true, placeholder: "102938475610293" },
      { key: "phoneNumberId", label: "Phone Number ID", type: "text", required: true, placeholder: "109876543210987" },
      { key: "permanentAccessToken", label: "Permanent System User Token", type: "secret", required: true, secret: true, placeholder: "EAAG..." },
      { key: "webhookVerifyToken", label: "Webhook Verify Token", type: "secret", required: true, secret: true },
      { key: "breachTemplateName", label: "Breach Alert Template Name", type: "text", defaultValue: "daily_dd_warning_v1", placeholder: "daily_dd_warning_v1" },
    ],
  },
  {
    id: "vonage",
    name: "Vonage SMS",
    category: "sms_whatsapp_push",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "High-deliverability carrier SMS failover for EMEA, APAC, and LATAM trader notifications.",
    docsUrl: "https://developer.vonage.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["dlr.delivered", "dlr.rejected"],
    dryRunProbeLabel: "Check Vonage SMS Balance & Brand Sender ID",
    tags: ["sms", "nexmo", "otp"],
    fields: [
      { key: "apiKey", label: "API Key", type: "text", required: true, placeholder: "a1b2c3d4" },
      { key: "apiSecret", label: "API Secret", type: "secret", required: true, secret: true },
      { key: "brandSenderId", label: "Alphanumeric Sender ID", type: "text", required: true, placeholder: "AlphaCap" },
    ],
  },
  {
    id: "onesignal",
    name: "OneSignal Push",
    category: "sms_whatsapp_push",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Web push and mobile app notifications for trade fill alerts, battle invites, and payout approvals.",
    docsUrl: "https://documentation.onesignal.com",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Verify OneSignal App ID & Push Channel Status",
    tags: ["push", "webpush", "mobile"],
    fields: [
      { key: "appId", label: "OneSignal App ID", type: "text", required: true, placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { key: "restApiKey", label: "REST API Key", type: "secret", required: true, secret: true },
      { key: "safariWebId", label: "Safari Web Push ID", type: "text", placeholder: "web.onesignal.auto.xxxx" },
    ],
  },
  {
    id: "firebase-fcm",
    name: "Firebase Cloud Messaging",
    category: "sms_whatsapp_push",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Direct HTTP v1 Android, iOS, and Web push notifications backed by your GCP service account.",
    docsUrl: "https://firebase.google.com/docs/cloud-messaging",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Validate GCP Service Account JSON & FCM Scope",
    tags: ["push", "firebase", "mobile", "gcp"],
    fields: [
      { key: "projectId", label: "Firebase Project ID", type: "text", required: true, placeholder: "propfirm-trader-app" },
      { key: "serviceAccountJson", label: "Service Account JSON", type: "textarea", required: true, json: true, secret: true, placeholder: '{"type": "service_account", "project_id": "..."}' },
    ],
  },
  {
    id: "pusher",
    name: "Pusher Channels / Beams",
    category: "sms_whatsapp_push",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Real-time WebSocket toast notifications and Beams push delivery for trader portal events.",
    docsUrl: "https://pusher.com/docs",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Verify Pusher Cluster Auth Signature",
    tags: ["realtime", "push", "websocket"],
    fields: [
      { key: "appId", label: "App ID", type: "text", required: true, placeholder: "1842910" },
      { key: "key", label: "App Key", type: "text", required: true, placeholder: "a1b2c3d4e5f6g7h8" },
      { key: "secret", label: "App Secret", type: "secret", required: true, secret: true },
      { key: "cluster", label: "Cluster Region", type: "select", required: true, defaultValue: "us2", options: opt(["us2", "eu", "ap1"]) },
    ],
  },

  /* ======================================================================== */
  /* Category 3: Payment Gateways & Local APMs (13 providers)                 */
  /* ======================================================================== */
  {
    id: "bridgerpay",
    legacyRegistryId: "bridgerpay",
    name: "BridgerPay Orchestrator",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "High-risk prop-firm payment orchestrator with automatic soft-decline retry across 30+ acquirers.",
    docsUrl: "https://docs.bridgerpay.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["checkout.approved", "checkout.declined", "refund.settled"],
    dryRunProbeLabel: "Verify BridgerPay Cashier Key & Retry Router",
    poolUnitPriceUsd: 0.35,
    poolUnitLabel: "/ tx",
    tags: ["payments", "cards", "cascade", "high-risk"],
    fields: [
      { key: "apiKey", label: "BridgerPay API Key", type: "secret", required: true, secret: true },
      { key: "cashierKey", label: "Cashier Key", type: "text", required: true, placeholder: "csh_live_xxxx" },
      { key: "enableRetryCascade", label: "Enable Auto-Retry on Soft Declines", type: "boolean", defaultValue: "true" },
      { key: "webhookUrl", label: "Webhook Ingress URL", type: "readonly_copy" },
    ],
  },
  {
    id: "checkout_com",
    legacyRegistryId: "checkout_com",
    name: "Checkout.com",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "Enterprise Visa/Mastercard acquiring, Apple Pay, Google Pay, and native 3DS2 frictionless flows.",
    docsUrl: "https://www.checkout.com/docs",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["payment_captured", "payment_declined", "dispute_opened"],
    dryRunProbeLabel: "Verify Checkout.com Secret Key & Processing Channel",
    poolUnitPriceUsd: 0.3,
    poolUnitLabel: "/ tx",
    tags: ["payments", "cards", "3ds", "applepay"],
    fields: [
      { key: "publicKey", label: "Public Key", type: "text", required: true, placeholder: "pk_sbox_..." },
      { key: "secretKey", label: "Secret Key", type: "secret", required: true, secret: true, placeholder: "sk_sbox_..." },
      { key: "processingChannelId", label: "Processing Channel ID", type: "text", required: true, placeholder: "pc_xxxxxxxx" },
      { key: "webhookSecret", label: "Webhook Signature Key", type: "secret", secret: true },
    ],
  },
  {
    id: "match2pay",
    legacyRegistryId: "match2pay",
    name: "Match2Pay Crypto",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "Multi-chain USDT/USDC/BTC checkout processor with automated underpayment tolerance handling.",
    docsUrl: "https://docs.match2pay.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["deposit.confirmed", "deposit.partial", "deposit.expired"],
    dryRunProbeLabel: "Verify Match2Pay API Token & Settlement Wallet",
    poolUnitPriceUsd: 0.45,
    poolUnitLabel: "% vol",
    tags: ["crypto", "usdt", "usdc", "payments"],
    fields: [
      { key: "apiToken", label: "API Token", type: "secret", required: true, secret: true },
      { key: "apiSecret", label: "Signing Secret", type: "secret", required: true, secret: true },
      { key: "paymentGatewayName", label: "Gateway Identifier", type: "text", required: true, placeholder: "USDT_TRC20" },
    ],
  },
  {
    id: "stripe",
    name: "Stripe",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "Global cards, Apple Pay, Google Pay, Link, and localized European APMs with Radar & 3DS2.",
    docsUrl: "https://docs.stripe.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["checkout.session.completed", "payment_intent.succeeded", "charge.dispute.created"],
    dryRunProbeLabel: "Verify Stripe Account charges_enabled & Webhook Signature",
    poolUnitPriceUsd: 0.3,
    poolUnitLabel: "/ tx",
    tags: ["payments", "stripe", "cards", "applepay"],
    fields: [
      { key: "publishableKey", label: "Publishable Key", type: "text", required: true, placeholder: "pk_live_..." },
      { key: "secretKey", label: "Secret Key", type: "secret", required: true, secret: true, placeholder: "sk_live_..." },
      { key: "webhookSecret", label: "Webhook Signing Secret", type: "secret", required: true, secret: true, placeholder: "whsec_..." },
      { key: "enforce3ds", label: "Enforce 3D Secure 2 (3DS2)", type: "boolean", defaultValue: "true" },
      { key: "supportedCurrencies", label: "Supported Currencies", type: "multiselect", options: opt(["USD", "EUR", "GBP", "AED", "CAD"]), defaultValue: "USD,EUR,GBP" },
    ],
  },
  {
    id: "nmi",
    name: "NMI High-Risk Gateway",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "High-risk prop-firm merchant gateway supporting multi-MID load balancing and Collect.js tokenization.",
    docsUrl: "https://secure.nmi.com/merchants/resources/integration/integration_portal.php",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["transaction.sale.success", "transaction.sale.failure", "chargeback.received"],
    dryRunProbeLabel: "Ping NMI Query API & Verify MID Status",
    poolUnitPriceUsd: 0.25,
    poolUnitLabel: "/ tx",
    tags: ["payments", "high-risk", "mid", "cards"],
    fields: [
      { key: "securityKey", label: "Private Security Key", type: "secret", required: true, secret: true },
      { key: "tokenizationKey", label: "Collect.js Tokenization Key", type: "text", required: true, placeholder: "5mN8N7-jhr55W-N22pxX-uaw2s9" },
      { key: "processorId", label: "Processor / MID ID", type: "text", required: true, placeholder: "mid_us_01" },
      { key: "enable3ds", label: "Enable Cardinal 3DS", type: "boolean", defaultValue: "true" },
      { key: "webhookSigningKey", label: "Webhook Signing Key", type: "secret", secret: true },
    ],
  },
  {
    id: "praxis",
    name: "Praxis Cashier",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "Purpose-built trading & prop-firm cashier routing 500+ global PSPs, e-wallets, and local bank rails.",
    docsUrl: "https://doc.praxis.tech",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["sale.approved", "sale.rejected", "payout.completed"],
    dryRunProbeLabel: "Authenticate Praxis Cashier Session Token",
    poolUnitPriceUsd: 0.35,
    poolUnitLabel: "/ tx",
    tags: ["payments", "cashier", "fx", "prop"],
    fields: [
      { key: "merchantId", label: "Merchant ID", type: "text", required: true, placeholder: "API-propfirm-01" },
      { key: "applicationKey", label: "Application Key", type: "text", required: true },
      { key: "merchantSecret", label: "Merchant Secret", type: "secret", required: true, secret: true },
      { key: "cashierRegion", label: "Cashier Region", type: "select", required: true, defaultValue: "Global", options: opt(["EU", "Global"]) },
      { key: "webhookUrl", label: "Notification Webhook URL", type: "readonly_copy" },
    ],
  },
  {
    id: "nuvei",
    name: "Nuvei",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Global acquiring across 200+ markets with direct network tokens and Apple/Google Pay.",
    docsUrl: "https://docs.nuvei.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["DMN.APPROVED", "DMN.DECLINED"],
    dryRunProbeLabel: "Verify Nuvei getSessionToken Handshake",
    poolUnitPriceUsd: 0.32,
    poolUnitLabel: "/ tx",
    tags: ["payments", "acquiring", "cards"],
    fields: [
      { key: "merchantId", label: "Merchant ID", type: "text", required: true },
      { key: "merchantSiteId", label: "Merchant Site ID", type: "text", required: true },
      { key: "secretKey", label: "Merchant Secret Key", type: "secret", required: true, secret: true },
      { key: "enableAppleGooglePay", label: "Enable Apple Pay & Google Pay", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "adyen",
    name: "Adyen",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Enterprise unified commerce gateway supporting iDEAL, SEPA, Klarna, Bancontact, and global cards.",
    docsUrl: "https://docs.adyen.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["AUTHORISATION", "CAPTURE", "CHARGEBACK"],
    dryRunProbeLabel: "Verify Adyen Merchant Account & Payment Methods List",
    poolUnitPriceUsd: 0.28,
    poolUnitLabel: "/ tx",
    tags: ["payments", "europe", "ideal", "cards"],
    fields: [
      { key: "apiKey", label: "Adyen API Key", type: "secret", required: true, secret: true },
      { key: "merchantAccount", label: "Merchant Account", type: "text", required: true, placeholder: "AlphaCapitalECOM" },
      { key: "clientKey", label: "Client Key", type: "text", required: true, placeholder: "live_xxxxxxxx" },
      { key: "hmacKey", label: "HMAC Signing Key", type: "secret", required: true, secret: true },
      { key: "liveUrlPrefix", label: "Live URL Prefix", type: "text", placeholder: "1797a841fbb37ca7-AlphaCap" },
    ],
  },
  {
    id: "paystack",
    name: "Paystack (Africa)",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Local African cards, bank transfers, USSD, and mobile money across Nigeria, Ghana, South Africa, and Kenya.",
    docsUrl: "https://paystack.com/docs",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["charge.success", "transfer.success", "charge.dispute.create"],
    dryRunProbeLabel: "Validate Paystack Live Settlement Bank & Currencies",
    tags: ["payments", "africa", "ngn", "ghs", "zar", "kes", "apm"],
    fields: [
      { key: "publicKey", label: "Public Key", type: "text", required: true, placeholder: "pk_live_..." },
      { key: "secretKey", label: "Secret Key", type: "secret", required: true, secret: true, placeholder: "sk_live_..." },
      { key: "supportedCurrencies", label: "Supported Currencies", type: "multiselect", options: opt(["NGN", "GHS", "ZAR", "KES", "USD"]), defaultValue: "NGN,ZAR,USD" },
    ],
  },
  {
    id: "razorpay",
    name: "Razorpay (India UPI)",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Indian UPI Intent, RuPay, NetBanking, and domestic cards for high-conversion India trader checkouts.",
    docsUrl: "https://razorpay.com/docs",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["payment.captured", "payment.failed", "payment.dispute.created"],
    dryRunProbeLabel: "Verify Razorpay Key Pair & UPI Rail",
    tags: ["payments", "india", "upi", "inr", "apm"],
    fields: [
      { key: "keyId", label: "Key ID", type: "text", required: true, placeholder: "rzp_live_xxxxxxxx" },
      { key: "keySecret", label: "Key Secret", type: "secret", required: true, secret: true },
      { key: "webhookSecret", label: "Webhook Secret", type: "secret", required: true, secret: true },
      { key: "enableUpiIntent", label: "Enable UPI Intent Flow", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "dlocal",
    name: "dLocal (LATAM PIX / OXXO / SPEI)",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Cross-border LATAM local payment methods including Brazil PIX, Mexico SPEI/OXXO, Colombia PSE, and Chile Webpay.",
    docsUrl: "https://docs.dlocal.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["payment.paid", "payment.rejected", "payment.chargeback"],
    dryRunProbeLabel: "Verify dLocal Country Payment Methods",
    tags: ["payments", "latam", "pix", "oxxo", "spei", "brazil", "mexico", "apm"],
    fields: [
      { key: "xLogin", label: "X-Login", type: "text", required: true },
      { key: "xTransKey", label: "X-Trans-Key", type: "secret", required: true, secret: true },
      { key: "secretKey", label: "Secret Key", type: "secret", required: true, secret: true },
      { key: "countries", label: "Enabled LATAM Countries", type: "multiselect", options: opt(["BR", "MX", "CO", "CL", "AR"]), defaultValue: "BR,MX,CO" },
    ],
  },
  {
    id: "coinbase-commerce",
    name: "Coinbase Commerce",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "On-chain USDC/USDT checkout with Coinbase Wallet one-click settlement and zero-volatility conversion.",
    docsUrl: "https://docs.cdp.coinbase.com/commerce-onchain/docs/welcome",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["charge:confirmed", "charge:failed", "charge:pending"],
    dryRunProbeLabel: "Check Coinbase Commerce Charge Creation Scope",
    tags: ["crypto", "usdc", "coinbase", "payments"],
    fields: [
      { key: "apiKey", label: "Commerce API Key", type: "secret", required: true, secret: true },
      { key: "webhookSharedSecret", label: "Webhook Shared Secret", type: "secret", required: true, secret: true },
      { key: "settlementAsset", label: "Settlement Asset", type: "select", required: true, defaultValue: "USDC", options: opt(["USDC", "USDT"]) },
    ],
  },
  {
    id: "b2binpay",
    name: "B2BinPay Crypto Checkout",
    category: "payment_gateways_apms",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Enterprise multi-chain crypto merchant processing across TRC20, ERC20, BEP20, Solana, and Arbitrum.",
    docsUrl: "https://docs.b2binpay.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["deposit.confirmed", "payout.confirmed"],
    dryRunProbeLabel: "Verify B2BinPay Wallet & Chain Callback Status",
    tags: ["crypto", "usdt", "trc20", "erc20", "solana"],
    fields: [
      { key: "login", label: "API Login", type: "text", required: true },
      { key: "password", label: "API Password", type: "secret", required: true, secret: true },
      { key: "walletId", label: "Merchant Wallet ID", type: "text", required: true },
      { key: "enabledChains", label: "Enabled Chains", type: "multiselect", options: opt(["TRC20", "ERC20", "BEP20", "SOL", "ARB"]), defaultValue: "TRC20,ERC20,SOL" },
    ],
  },

  /* ======================================================================== */
  /* Category 4: Payout Rails & Crypto Treasury (12 providers)                */
  /* ======================================================================== */
  {
    id: "riseworks",
    legacyRegistryId: "riseworks",
    name: "Riseworks",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Industry-standard prop-firm hybrid fiat/crypto contractor payouts with automated W-9/W-8BEN & KYC.",
    docsUrl: "https://docs.riseworks.io",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["invite.accepted", "payout.settled", "payout.failed"],
    dryRunProbeLabel: "Verify Riseworks Treasury Balance & Contractor Scope",
    poolUnitPriceUsd: 3.5,
    poolUnitLabel: "/ payout",
    tags: ["payouts", "rise", "fiat", "crypto", "contractor"],
    fields: [
      { key: "apiKey", label: "Riseworks API Key", type: "secret", required: true, secret: true },
      { key: "organizationId", label: "Organization ID", type: "text", required: true, placeholder: "org_rise_xxxx" },
      { key: "maxAutoPayoutUsd", label: "Auto-Approve Limit (USD)", type: "number", min: 0, max: 100000, defaultValue: "5000" },
    ],
  },
  {
    id: "wise",
    legacyRegistryId: "wise",
    name: "Wise Business",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Low-FX local bank transfers across 80+ countries with multi-currency balance funding.",
    docsUrl: "https://docs.wise.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["transfers#state-change", "balances#credit"],
    dryRunProbeLabel: "Verify Wise Business Profile & Multi-Currency Balances",
    poolUnitPriceUsd: 2.25,
    poolUnitLabel: "/ wire",
    tags: ["payouts", "bank", "wire", "sepa", "ach"],
    fields: [
      { key: "apiToken", label: "Wise API Token", type: "secret", required: true, secret: true },
      { key: "profileId", label: "Business Profile ID", type: "text", required: true, placeholder: "28491023" },
      { key: "signingPrivateKeyPem", label: "SCA Signing Private Key (PEM)", type: "textarea", secret: true },
    ],
  },
  {
    id: "confirmo",
    legacyRegistryId: "confirmo",
    name: "Confirmo Crypto Payouts",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Instant stablecoin & Bitcoin mass payouts with automated exchange-rate locking.",
    docsUrl: "https://docs.confirmo.net",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["payout.sent", "payout.confirmed", "payout.failed"],
    dryRunProbeLabel: "Verify Confirmo Payout Balance & Callback Secret",
    poolUnitPriceUsd: 1.5,
    poolUnitLabel: "/ tx",
    tags: ["payouts", "crypto", "usdc", "btc"],
    fields: [
      { key: "apiKey", label: "Confirmo API Key", type: "secret", required: true, secret: true },
      { key: "callbackPassword", label: "Callback Signing Password", type: "secret", required: true, secret: true },
      { key: "maxAutoPayoutUsd", label: "Auto-Approve Limit (USD)", type: "number", min: 0, max: 50000, defaultValue: "3000" },
    ],
  },
  {
    id: "nowpayments",
    legacyRegistryId: "nowpayments",
    name: "NOWPayments Mass Payouts",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Automated multi-coin trader payouts with IPN verification and custody balance checks.",
    docsUrl: "https://documenter.getpostman.com/view/7907941/2s93JusNJt",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["payout.finished", "payout.failed"],
    dryRunProbeLabel: "Verify NOWPayments Custody Balance & IPN Secret",
    poolUnitPriceUsd: 1.75,
    poolUnitLabel: "/ tx",
    tags: ["payouts", "crypto", "usdt"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "ipnSecret", label: "IPN Secret Key", type: "secret", required: true, secret: true },
      { key: "payoutEmail", label: "Custody Account Email", type: "text", required: true, placeholder: "treasury@propfirm.io" },
    ],
  },
  {
    id: "paypal-payouts",
    legacyRegistryId: "paypal-payouts",
    name: "PayPal Payouts",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "oauth2",
    requires2FaStepUp: true,
    description: "Batch PayPal disbursements for small-ticket trader profit splits worldwide.",
    docsUrl: "https://developer.paypal.com/docs/api/payments.payouts-batch/v1",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["PAYMENT.PAYOUTS-ITEM.SUCCEEDED", "PAYMENT.PAYOUTS-ITEM.FAILED"],
    dryRunProbeLabel: "Verify PayPal OAuth2 Token & Payouts Scope",
    poolUnitPriceUsd: 2.0,
    poolUnitLabel: "/ payout",
    tags: ["payouts", "paypal", "fiat"],
    fields: [
      { key: "clientId", label: "Client ID", type: "text", required: true },
      { key: "clientSecret", label: "Client Secret", type: "secret", required: true, secret: true },
      { key: "maxAutoPayoutUsd", label: "Auto-Approve Limit (USD)", type: "number", min: 0, max: 25000, defaultValue: "2500" },
    ],
  },
  {
    id: "skrill-payouts",
    legacyRegistryId: "skrill-payouts",
    name: "Skrill Automated Payouts",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Instant e-wallet profit-split disbursements popular across EMEA and Asia-Pacific traders.",
    docsUrl: "https://www.skrill.com/en/business/integration",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["payout.processed", "payout.failed"],
    dryRunProbeLabel: "Verify Skrill MQI Credentials & Merchant Balance",
    poolUnitPriceUsd: 2.5,
    poolUnitLabel: "/ payout",
    tags: ["payouts", "ewallet", "skrill"],
    fields: [
      { key: "merchantEmail", label: "Merchant Email", type: "text", required: true, placeholder: "treasury@propfirm.io" },
      { key: "mqiPassword", label: "MQI API Password", type: "secret", required: true, secret: true },
      { key: "secretWord", label: "Secret Word", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "plane-deel",
    name: "Plane / Deel Contractor Payouts",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "oauth2",
    requires2FaStepUp: true,
    description: "Compliant global contractor payouts with automated W-8/W-9 collection and year-end 1099 generation.",
    docsUrl: "https://developer.deel.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["contractor.paid", "contract.signed"],
    dryRunProbeLabel: "Verify Org Balance & Contractor API Scope",
    tags: ["payouts", "contractor", "deel", "plane", "1099"],
    fields: [
      { key: "clientId", label: "OAuth Client ID", type: "text", required: true },
      { key: "clientSecret", label: "OAuth Client Secret", type: "secret", required: true, secret: true },
      { key: "organizationId", label: "Organization ID", type: "text", required: true },
      { key: "autoGenerate1099", label: "Auto-Generate Year-End 1099-NEC", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "payoneer",
    name: "Payoneer Mass Payouts",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Global mass payout rail supporting local currency withdrawals across 190+ countries.",
    docsUrl: "https://developer.payoneer.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["payout.completed", "payout.cancelled"],
    dryRunProbeLabel: "Fetch Payoneer Program Balance & Payout Status",
    tags: ["payouts", "payoneer", "fiat"],
    fields: [
      { key: "programId", label: "Program ID", type: "text", required: true, placeholder: "100124901" },
      { key: "apiUsername", label: "API Username", type: "text", required: true },
      { key: "apiPassword", label: "API Password", type: "secret", required: true, secret: true },
      { key: "maxAutoPayoutUsd", label: "Max Auto-Approve Payout (USD)", type: "number", min: 0, max: 50000, defaultValue: "4000" },
    ],
  },
  {
    id: "airwallex",
    name: "Airwallex Global Transfers",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Multi-currency global treasury accounts with interbank FX and instant local rails (FPS, SEPA, ACH).",
    docsUrl: "https://www.airwallex.com/docs",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["payout.transfer.paid", "payout.transfer.failed"],
    dryRunProbeLabel: "Fetch Airwallex Bearer Token & Multi-Currency Wallet Balances",
    tags: ["payouts", "treasury", "fx", "bank"],
    fields: [
      { key: "clientId", label: "Client ID", type: "text", required: true },
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "webhookSecret", label: "Webhook Secret", type: "secret", required: true, secret: true },
      { key: "sourceCurrency", label: "Default Source Currency", type: "select", required: true, defaultValue: "USD", options: opt(["USD", "EUR", "GBP", "AUD"]) },
    ],
  },
  {
    id: "fireblocks",
    name: "Fireblocks MPC Treasury",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Institutional MPC-CMP digital asset vault with Transaction Authorization Policy (TAP) approval guardrails.",
    docsUrl: "https://developers.fireblocks.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["TRANSACTION_STATUS_UPDATED", "VAULT_ACCOUNT_ADDED"],
    dryRunProbeLabel: "Verify Fireblocks Vault Account & TAP Policy Rules",
    tags: ["treasury", "mpc", "crypto", "custody", "usdc"],
    fields: [
      { key: "apiKey", label: "API User Key", type: "text", required: true },
      { key: "privateKeyPem", label: "RSA Private Key (PEM)", type: "textarea", required: true, secret: true, placeholder: "-----BEGIN PRIVATE KEY-----" },
      { key: "sourceVaultAccountId", label: "Source Vault Account ID", type: "text", required: true, placeholder: "0" },
      { key: "autoApproveLimitUsd", label: "Auto-Approve Limit (USD)", type: "number", min: 0, max: 250000, defaultValue: "10000" },
      { key: "whitelistedIps", label: "Whitelisted Egress IPs", type: "text", placeholder: "34.120.44.10, 34.120.44.11" },
    ],
  },
  {
    id: "copper",
    name: "Copper.co Custody",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Institutional ClearLoop & MPC crypto custody for high-volume prop-firm treasury settlement.",
    docsUrl: "https://copper.co/docs",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Ping Copper.co Portfolio Balances",
    tags: ["treasury", "custody", "crypto"],
    fields: [
      { key: "apiKey", label: "API Key", type: "text", required: true },
      { key: "apiSecret", label: "API Secret", type: "secret", required: true, secret: true },
      { key: "portfolioId", label: "Portfolio ID", type: "text", required: true },
      { key: "supportedAssets", label: "Supported Assets", type: "multiselect", options: opt(["USDC", "USDT", "BTC", "ETH"]), defaultValue: "USDC,USDT" },
    ],
  },
  {
    id: "circle-wallets",
    name: "Circle Programmable Wallets",
    category: "payout_rails_treasury",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "api_key",
    requires2FaStepUp: true,
    description: "Native USDC programmatic treasury wallets across Ethereum, Arbitrum, Base, Polygon, and Solana.",
    docsUrl: "https://developers.circle.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["transactions.outbound", "transactions.inbound"],
    dryRunProbeLabel: "Verify Circle USDC Treasury Balance & Chain Status",
    tags: ["treasury", "usdc", "circle", "solana", "base"],
    fields: [
      { key: "apiKey", label: "Circle API Key", type: "secret", required: true, secret: true, placeholder: "LIVE_API_KEY:..." },
      { key: "entitySecretCiphertext", label: "Entity Secret Ciphertext", type: "secret", required: true, secret: true },
      { key: "walletSetId", label: "Wallet Set ID", type: "text", required: true },
      { key: "chains", label: "Active Blockchains", type: "multiselect", options: opt(["ETH", "ARB", "BASE", "MATIC", "SOL"]), defaultValue: "ARB,BASE,SOL" },
    ],
  },

  /* ======================================================================== */
  /* Category 5: KYC, KYB & AML Screening (9 providers)                       */
  /* ======================================================================== */
  {
    id: "sumsub",
    legacyRegistryId: "sumsub",
    name: "Sumsub KYC / AML",
    category: "kyc_kyb_aml",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "Full-cycle trader identity verification, liveness, Proof of Address, and global PEP/sanctions screening.",
    docsUrl: "https://docs.sumsub.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["applicantReviewed", "applicantPending", "applicantOnHold"],
    dryRunProbeLabel: "Verify Sumsub App Token & Verification Level",
    poolUnitPriceUsd: 1.45,
    poolUnitLabel: "/ check",
    tags: ["kyc", "aml", "sumsub", "liveness"],
    fields: [
      { key: "appToken", label: "App Token", type: "text", required: true, placeholder: "prd:xxxxxxxxxxxx" },
      { key: "secretKey", label: "Secret Key", type: "secret", required: true, secret: true },
      { key: "levelName", label: "Verification Level Name", type: "text", required: true, defaultValue: "prop-funded-kyc-v2" },
      { key: "webhookSecret", label: "Webhook Digest Secret", type: "secret", secret: true },
    ],
  },
  {
    id: "veriff",
    legacyRegistryId: "veriff",
    name: "Veriff Identity",
    category: "kyc_kyb_aml",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "AI-assisted global document & biometric verification ideal as primary or LatAm/EMEA waterfall fallback.",
    docsUrl: "https://developers.veriff.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["decision.approved", "decision.declined", "decision.resubmission_requested"],
    dryRunProbeLabel: "Verify Veriff Integration Key & Session Endpoint",
    poolUnitPriceUsd: 1.35,
    poolUnitLabel: "/ check",
    tags: ["kyc", "veriff", "biometric"],
    fields: [
      { key: "apiKey", label: "Integration API Key", type: "text", required: true },
      { key: "sharedSecret", label: "Shared Secret Key", type: "secret", required: true, secret: true },
      { key: "callbackUrl", label: "Decision Webhook URL", type: "readonly_copy" },
    ],
  },
  {
    id: "complyadvantage",
    legacyRegistryId: "complyadvantage",
    name: "ComplyAdvantage AML",
    category: "kyc_kyb_aml",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Real-time OFAC, EU, UN sanctions, PEP, and adverse-media continuous watchlist monitoring.",
    docsUrl: "https://docs.complyadvantage.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["aml.match_detected", "aml.monitoring_alert"],
    dryRunProbeLabel: "Verify ComplyAdvantage AML Key & Fuzziness Profile",
    poolUnitPriceUsd: 0.4,
    poolUnitLabel: "/ screen",
    tags: ["aml", "sanctions", "ofac", "pep"],
    fields: [
      { key: "apiKey", label: "AML API Key", type: "secret", required: true, secret: true },
      { key: "fuzziness", label: "Match Fuzziness (0.1 - 1.0)", type: "number", min: 0, max: 1, defaultValue: "0.6" },
      { key: "enableOngoingMonitoring", label: "Enable Continuous Watchlist Monitoring", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "onfido",
    name: "Onfido / Entrust",
    category: "kyc_kyb_aml",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Studio workflow identity orchestration across EU, US, and CA regional data centers.",
    docsUrl: "https://documentation.onfido.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["workflow_run.completed", "check.completed"],
    dryRunProbeLabel: "Validate Onfido Workflow ID & Region Endpoint",
    poolUnitPriceUsd: 1.5,
    poolUnitLabel: "/ check",
    tags: ["kyc", "onfido", "entrust"],
    fields: [
      { key: "apiToken", label: "API Token", type: "secret", required: true, secret: true },
      { key: "region", label: "Region", type: "select", required: true, defaultValue: "EU", options: opt(["EU", "US", "CA"]) },
      { key: "workflowId", label: "Studio Workflow ID", type: "text", required: true },
      { key: "webhookToken", label: "Webhook Secret Token", type: "secret", secret: true },
    ],
  },
  {
    id: "persona",
    name: "Persona Identity",
    category: "kyc_kyb_aml",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Customizable inquiry templates with government ID, selfie liveness, and database verification.",
    docsUrl: "https://docs.withpersona.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["inquiry.approved", "inquiry.declined", "inquiry.needs_review"],
    dryRunProbeLabel: "Verify Persona Inquiry Template & Environment",
    poolUnitPriceUsd: 1.6,
    poolUnitLabel: "/ inquiry",
    tags: ["kyc", "persona", "identity"],
    fields: [
      { key: "apiKey", label: "Persona API Key", type: "secret", required: true, secret: true, placeholder: "persona_live_..." },
      { key: "inquiryTemplateId", label: "Inquiry Template ID", type: "text", required: true, placeholder: "itmpl_xxxxxxxx" },
      { key: "webhookSecret", label: "Webhook Signing Secret", type: "secret", secret: true },
    ],
  },
  {
    id: "shufti-pro",
    name: "Shufti Pro",
    category: "kyc_kyb_aml",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Global KYC/AML verification across 230+ countries with optional real-time sanctions screening.",
    docsUrl: "https://api.shuftipro.com/docs",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["verification.accepted", "verification.declined"],
    dryRunProbeLabel: "Verify Shufti Pro Client Credentials & AML Add-on",
    tags: ["kyc", "aml", "shufti"],
    fields: [
      { key: "clientId", label: "Client ID", type: "text", required: true },
      { key: "secretKey", label: "Secret Key", type: "secret", required: true, secret: true },
      { key: "callbackUrl", label: "Verification Callback URL", type: "readonly_copy" },
      { key: "enableAmlCheck", label: "Enable AML Sanctions Check", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "idenfy",
    name: "iDenfy",
    category: "kyc_kyb_aml",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Cost-effective 4-step document & facial recognition with human-in-the-loop review.",
    docsUrl: "https://documentation.idenfy.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["APPROVED", "DENIED", "SUSPECTED"],
    dryRunProbeLabel: "Ping iDenfy Token Generation Endpoint",
    tags: ["kyc", "idenfy"],
    fields: [
      { key: "apiKey", label: "API Key", type: "text", required: true },
      { key: "apiSecret", label: "API Secret", type: "secret", required: true, secret: true },
      { key: "callbackSecret", label: "Callback Signing Secret", type: "secret", secret: true },
    ],
  },
  {
    id: "didit",
    name: "Didit KYC",
    category: "kyc_kyb_aml",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "High-speed developer-friendly identity verification with reusable KYC sessions.",
    docsUrl: "https://docs.didit.me",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["session.approved", "session.declined"],
    dryRunProbeLabel: "Verify Didit OAuth Client & Session Creation",
    tags: ["kyc", "didit"],
    fields: [
      { key: "clientId", label: "Client ID", type: "text", required: true },
      { key: "clientSecret", label: "Client Secret", type: "secret", required: true, secret: true },
      { key: "webhookSecret", label: "Webhook Secret", type: "secret", secret: true },
    ],
  },
  {
    id: "jumio",
    name: "Jumio",
    category: "kyc_kyb_aml",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "api_key",
    description: "Enterprise-grade KYC/KYB orchestration across US, EU, and Singapore compliance datacenters.",
    docsUrl: "https://docs.jumio.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["workflow.completed", "workflow.failed"],
    dryRunProbeLabel: "Authenticate Jumio OAuth2 Token & Workflow Key",
    tags: ["kyc", "enterprise", "jumio"],
    fields: [
      { key: "apiToken", label: "API Token", type: "text", required: true },
      { key: "apiSecret", label: "API Secret", type: "secret", required: true, secret: true },
      { key: "datacenter", label: "Datacenter Region", type: "select", required: true, defaultValue: "EU", options: opt(["US", "EU", "SG"]) },
      { key: "workflowDefinitionKey", label: "Workflow Definition Key", type: "text", required: true, defaultValue: "10011" },
    ],
  },

  /* ======================================================================== */
  /* Category 6: On-Chain Crypto KYT Compliance (4 providers)                 */
  /* ======================================================================== */
  {
    id: "chainalysis-kyt",
    name: "Chainalysis KYT",
    category: "crypto_kyt",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "Real-time on-chain deposit and payout wallet risk screening against OFAC, mixers, and ransomware clusters.",
    docsUrl: "https://docs.chainalysis.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["kyt.alert.severe", "kyt.alert.high"],
    dryRunProbeLabel: "Screen Test Reference Address & Confirm Response Latency",
    poolUnitPriceUsd: 0.55,
    poolUnitLabel: "/ screen",
    tags: ["kyt", "crypto", "aml", "compliance"],
    fields: [
      { key: "apiKey", label: "KYT API Key", type: "secret", required: true, secret: true },
      { key: "blockSeverity", label: "Auto-Block Severity", type: "select", required: true, defaultValue: "severe_only", options: opt(["severe_only", "high_and_severe"]) },
      { key: "screenInboundDeposits", label: "Screen Inbound Crypto Deposits", type: "boolean", defaultValue: "true" },
      { key: "screenOutboundPayouts", label: "Screen Outbound Crypto Payouts", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "trm-labs",
    name: "TRM Labs",
    category: "crypto_kyt",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "Cross-chain wallet & transaction screening across BTC, ETH, TRON, Solana, and Arbitrum.",
    docsUrl: "https://documentation.trmlabs.com",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Verify TRM Labs Screening v2 API Access",
    poolUnitPriceUsd: 0.5,
    poolUnitLabel: "/ screen",
    tags: ["kyt", "crypto", "trm"],
    fields: [
      { key: "apiKey", label: "TRM API Key", type: "secret", required: true, secret: true },
      { key: "riskScoreThreshold", label: "Risk Score Block Threshold (1-100)", type: "number", required: true, min: 1, max: 100, defaultValue: "70" },
      { key: "enabledChains", label: "Screened Blockchains", type: "multiselect", options: opt(["BTC", "ETH", "TRX", "SOL", "ARB"]), defaultValue: "BTC,ETH,TRX,SOL" },
    ],
  },
  {
    id: "elliptic",
    name: "Elliptic Navigator",
    category: "crypto_kyt",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "Holistic multi-hop cross-chain KYT compliance scoring for institutional payout desks.",
    docsUrl: "https://developers.elliptic.co",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Validate Elliptic HMAC Auth & Wallet Check",
    tags: ["kyt", "crypto", "elliptic"],
    fields: [
      { key: "apiKey", label: "API Key", type: "text", required: true },
      { key: "apiSecret", label: "API Secret", type: "secret", required: true, secret: true },
      { key: "riskRuleProfile", label: "Risk Rule Profile", type: "text", required: true, defaultValue: "prop-treasury-strict" },
    ],
  },
  {
    id: "scorechain",
    name: "Scorechain",
    category: "crypto_kyt",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "EU MiCA-ready crypto transaction monitoring with customizable trust score thresholds.",
    docsUrl: "https://docs.scorechain.com",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Check Scorechain API Quota & Chain Coverage",
    tags: ["kyt", "crypto", "mica"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "minAllowedScore", label: "Minimum Allowed Trust Score (0-100)", type: "number", required: true, min: 0, max: 100, defaultValue: "40" },
    ],
  },

  /* ======================================================================== */
  /* Category 7: Trading Platforms & Bridges (14 providers)                   */
  /* ======================================================================== */
  {
    id: "mt5_tradelocker",
    legacyRegistryId: "mt5_tradelocker",
    name: "MT5 / TradeLocker Bridge",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 1,
    authKind: "bridge_creds",
    description: "Low-latency MT5 Manager API and TradeLocker account provisioning, equity polling, and instant breach flatten.",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Manager Bridge Heartbeat & Group Mapping",
    poolUnitPriceUsd: 1.2,
    poolUnitLabel: "/ active acct",
    tags: ["mt5", "tradelocker", "cfd", "forex", "bridge"],
    fields: [
      { key: "serverHost", label: "Manager Server Host", type: "text", required: true, placeholder: "mt5-ld4.propfirm.io:443" },
      { key: "managerLogin", label: "Manager Login ID", type: "text", required: true, placeholder: "10088" },
      { key: "managerPassword", label: "Manager Password", type: "secret", required: true, secret: true },
      { key: "defaultGroup", label: "Default Evaluation Group", type: "text", required: true, placeholder: "demo\\prop-eval-usd" },
    ],
  },
  {
    id: "rithmic_tradovate",
    legacyRegistryId: "rithmic_tradovate",
    name: "Rithmic / Tradovate Futures",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 1,
    authKind: "bridge_creds",
    description: "CME/CBOT/NYMEX/COMEX futures account provisioning with EOD & trailing intraday drawdown enforcement.",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Rithmic / Tradovate Admin Gateway & CME Routing",
    poolUnitPriceUsd: 3.0,
    poolUnitLabel: "/ futures acct",
    tags: ["futures", "rithmic", "tradovate", "cme"],
    fields: [
      { key: "systemName", label: "Rithmic / Tradovate System", type: "select", required: true, defaultValue: "Rithmic Paper Trading", options: opt(["Rithmic Paper Trading", "Rithmic 01", "Tradovate Sim", "Tradovate Live"]) },
      { key: "fcmId", label: "FCM / IB Code", type: "text", required: true, placeholder: "FCM-PROP-01" },
      { key: "adminUsername", label: "Admin Username", type: "text", required: true },
      { key: "adminPassword", label: "Admin Password", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "metaapi",
    legacyRegistryId: "metaapi",
    name: "MetaApi Cloud Bridge",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 1,
    authKind: "api_key",
    description: "Managed cloud REST & WebSocket synchronization for MT4/MT5 demo and funded accounts.",
    docsUrl: "https://metaapi.cloud/docs/client",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify MetaApi Provisioning Token & Region Latency",
    poolUnitPriceUsd: 0.9,
    poolUnitLabel: "/ acct",
    tags: ["mt4", "mt5", "metaapi", "bridge"],
    fields: [
      { key: "apiToken", label: "MetaApi Cloud Token", type: "secret", required: true, secret: true },
      { key: "region", label: "Cloud Region", type: "select", required: true, defaultValue: "london", options: opt(["london", "new-york", "singapore", "vint-hill"]) },
    ],
  },
  {
    id: "broker-bridge",
    legacyRegistryId: "broker-bridge",
    name: "PFaaS Universal FIX / Broker Bridge",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 1,
    authKind: "bridge_creds",
    description: "Direct FIX 4.4 / proprietary LP drop-copy bridge for A-book hedging and live funded accounts.",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify FIX Session Logon & Drop-Copy Sequence",
    tags: ["fix", "lp", "abook", "bridge"],
    fields: [
      { key: "fixHost", label: "FIX Session Host", type: "text", required: true, placeholder: "fix-ld4.lp-prime.io:9876" },
      { key: "senderCompId", label: "SenderCompID", type: "text", required: true },
      { key: "targetCompId", label: "TargetCompID", type: "text", required: true },
      { key: "sessionSecret", label: "Session Password / TLS Key", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "ctrader-open-api",
    name: "cTrader Open API",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "oauth2",
    description: "Spotware cTrader Manager & ProtoOA streaming for account creation, balance ops, and real-time equity.",
    docsUrl: "https://help.ctrader.com/open-api",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Authenticate cTrader ProtoOA Handshake",
    tags: ["ctrader", "spotware", "cfd", "forex"],
    fields: [
      { key: "clientId", label: "Open API Client ID", type: "text", required: true },
      { key: "clientSecret", label: "Open API Client Secret", type: "secret", required: true, secret: true },
      { key: "managerHost", label: "Manager Host", type: "text", required: true, placeholder: "live.ctraderapi.com:5035" },
      { key: "brokerName", label: "Broker Name", type: "text", required: true },
      { key: "defaultGroup", label: "Default Trading Group", type: "text", required: true, placeholder: "PropEval_100k" },
    ],
  },
  {
    id: "match-trader-api",
    name: "Match-Trader Server API",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "Native Match-Trader broker API with automatic offer UUID mapping and instant trade-flatten webhooks.",
    docsUrl: "https://match-trader.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Fetch Available Match-Trader Groups & Server Status",
    tags: ["match-trader", "cfd", "forex"],
    fields: [
      { key: "brokerApiUrl", label: "Broker API URL", type: "url", required: true, placeholder: "https://broker-api.match-trader.com" },
      { key: "apiToken", label: "API Token", type: "secret", required: true, secret: true },
      { key: "systemUuid", label: "System UUID", type: "text", required: true },
      { key: "offerUuidMap", label: "Offer UUID Mapping (JSON)", type: "textarea", json: true, placeholder: '{"100k_2step": "uuid-..."}' },
    ],
  },
  {
    id: "dxtrade",
    name: "DXTrade",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "bridge_creds",
    description: "Devexperts DXTrade SaaS server integration for web/mobile CFD and multi-asset evaluations.",
    docsUrl: "https://dx.trade",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Establish DXTrade Session Token & Query Groups",
    tags: ["dxtrade", "devexperts", "cfd"],
    fields: [
      { key: "apiUrl", label: "DXTrade API URL", type: "url", required: true, placeholder: "https://dxsca.propfirm.io" },
      { key: "username", label: "Admin Username", type: "text", required: true },
      { key: "password", label: "Admin Password", type: "secret", required: true, secret: true },
      { key: "domain", label: "DXTrade Domain", type: "text", required: true, defaultValue: "default" },
      { key: "clearingCode", label: "Clearing Code", type: "text", required: true },
    ],
  },
  {
    id: "cqg",
    name: "CQG Futures",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "bridge_creds",
    description: "Institutional CME/ICE/Eurex futures execution and CME Non-Professional data attestation routing.",
    docsUrl: "https://partners.cqg.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify CQG CMS Connection",
    tags: ["futures", "cqg", "cme"],
    fields: [
      { key: "webApiUrl", label: "CQG WebAPI URL", type: "url", required: true, placeholder: "https://api.cqg.com/cms/v1" },
      { key: "brokerUsername", label: "Broker Username", type: "text", required: true },
      { key: "password", label: "Password", type: "secret", required: true, secret: true },
      { key: "fcmId", label: "FCM ID", type: "text", required: true },
      { key: "nonProAgreementRequired", label: "Require CME Non-Pro Agreement", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "projectx",
    name: "ProjectX / TopstepX",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "Modern browser-native futures prop-trading platform with automated 16:59 ET end-of-day flatten.",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Ping ProjectX Account Provisioning Endpoint",
    tags: ["futures", "projectx", "topstepx"],
    fields: [
      { key: "apiEndpoint", label: "API Endpoint URL", type: "url", required: true, placeholder: "https://api.projectx.com/v2" },
      { key: "apiKey", label: "Firm API Key", type: "secret", required: true, secret: true },
      { key: "firmCode", label: "Firm Code", type: "text", required: true },
      { key: "autoFlattenEt", label: "Daily Auto-Flatten Time (ET)", type: "text", defaultValue: "16:59", placeholder: "16:59" },
    ],
  },
  {
    id: "das-sterling-ibkr",
    name: "DAS Trader / Sterling / IBKR Equities",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "bridge_creds",
    description: "Direct-market-access US equities & options prop desk bridge with short-locate desk integration.",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Drop-Copy Heartbeat & Buying-Power Query",
    tags: ["equities", "stocks", "das", "sterling", "ibkr", "options"],
    fields: [
      { key: "vendor", label: "Equities Platform Vendor", type: "select", required: true, defaultValue: "DAS", options: opt(["DAS", "Sterling", "IBKR"]) },
      { key: "fixHost", label: "FIX / Drop-Copy Host", type: "text", required: true, placeholder: "fix.dastrader.net:7443" },
      { key: "senderCompId", label: "SenderCompID", type: "text", required: true },
      { key: "apiKey", label: "Admin API Key", type: "secret", required: true, secret: true },
      { key: "locateDeskEnabled", label: "Enable Short-Locate Desk", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "bybit-broker",
    name: "Bybit Derivatives",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "Crypto perpetual futures sub-account provisioning with configurable altcoin leverage limits.",
    docsUrl: "https://bybit-exchange.github.io/docs",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Bybit Master Sub-Account Permissions",
    tags: ["crypto", "perps", "bybit"],
    fields: [
      { key: "apiKey", label: "Master API Key", type: "text", required: true },
      { key: "apiSecret", label: "Master API Secret", type: "secret", required: true, secret: true },
      { key: "brokerReferralCode", label: "Broker Referral Code", type: "text" },
      { key: "maxAltcoinLeverage", label: "Max Altcoin Leverage (1-50)", type: "number", min: 1, max: 50, defaultValue: "10" },
    ],
  },
  {
    id: "binance-broker",
    name: "Binance Link / Broker",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "Binance Broker sub-account provisioning with mark-price drawdown monitoring.",
    docsUrl: "https://developers.binance.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Binance Sub-Account Creation Scope",
    tags: ["crypto", "perps", "binance"],
    fields: [
      { key: "apiKey", label: "Broker API Key", type: "text", required: true },
      { key: "apiSecret", label: "Broker API Secret", type: "secret", required: true, secret: true },
      { key: "brokerId", label: "Binance Broker ID", type: "text", required: true },
      { key: "useMarkPriceDrawdown", label: "Calculate Drawdown on Mark Price", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "okx-broker",
    name: "OKX Broker API",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "OKX V5 Broker sub-account routing and real-time perpetuals risk telemetry.",
    docsUrl: "https://www.okx.com/docs-v5/en",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Authenticate OKX V5 Broker Endpoint",
    tags: ["crypto", "perps", "okx"],
    fields: [
      { key: "apiKey", label: "API Key", type: "text", required: true },
      { key: "apiSecret", label: "API Secret", type: "secret", required: true, secret: true },
      { key: "passphrase", label: "API Passphrase", type: "secret", required: true, secret: true },
      { key: "brokerCode", label: "Broker Code", type: "text", required: true },
    ],
  },
  {
    id: "hyperliquid",
    name: "Hyperliquid Perps",
    category: "trading_platforms",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "On-chain decentralized perpetuals execution via delegated agent wallets on Hyperliquid L1.",
    docsUrl: "https://hyperliquid.gitbook.io",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Hyperliquid Agent Signer & Clearinghouse State",
    tags: ["crypto", "dex", "perps", "hyperliquid"],
    fields: [
      { key: "masterWalletAddress", label: "Master Wallet Address (0x...)", type: "text", required: true, placeholder: "0x..." },
      { key: "agentPrivateKey", label: "Agent Signer Private Key", type: "secret", required: true, secret: true },
      { key: "network", label: "Network", type: "select", required: true, defaultValue: "Mainnet", options: opt(["Mainnet", "Testnet"]) },
    ],
  },

  /* ======================================================================== */
  /* Category 8: Market Data, Tick & Economic News Feeds (5 providers)        */
  /* ======================================================================== */
  {
    id: "polygon-io",
    name: "Polygon.io Equities / Options / FX",
    category: "market_data_news",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "api_key",
    description: "Real-time & historical US stocks, OPRA options, forex, and crypto WebSocket market data feeds.",
    docsUrl: "https://polygon.io/docs",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Verify Polygon.io API Key & Entitled Market Feeds",
    tags: ["market-data", "stocks", "options", "forex", "polygon"],
    fields: [
      { key: "apiKey", label: "Polygon API Key", type: "secret", required: true, secret: true },
      { key: "assetFeeds", label: "Entitled Asset Feeds", type: "multiselect", options: opt(["stocks", "options_opra", "forex", "crypto"]), defaultValue: "forex,crypto" },
      { key: "websocketUrl", label: "WebSocket Endpoint", type: "url", required: true, defaultValue: "wss://socket.polygon.io/forex", placeholder: "https://api.polygon.io" },
    ],
  },
  {
    id: "twelve-data",
    name: "Twelve Data",
    category: "market_data_news",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "api_key",
    description: "Multi-asset reference quotes and OHLCV bars for web terminal charting and payout audits.",
    docsUrl: "https://twelvedata.com/docs",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Fetch Twelve Data Reference Quote (EUR/USD)",
    tags: ["market-data", "quotes", "charts"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "planCreditsPerMin", label: "Plan Credits / Min", type: "number", min: 8, max: 100000, defaultValue: "800" },
    ],
  },
  {
    id: "trading-economics",
    name: "TradingEconomics Calendar",
    category: "market_data_news",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "api_key",
    description: "Structured Tier-1 macro calendar driving automated pre/post news trading embargo rules (NFP, CPI, FOMC).",
    docsUrl: "https://docs.tradingeconomics.com",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Fetch Next 24h Tier-1 Macro Events",
    tags: ["news", "calendar", "embargo", "cpi", "nfp"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "impactLevels", label: "Enforced Impact Levels", type: "multiselect", options: opt(["high", "medium"]), defaultValue: "high" },
      { key: "embargoMinutesBefore", label: "Embargo Minutes Before", type: "number", min: 0, max: 60, defaultValue: "2" },
      { key: "embargoMinutesAfter", label: "Embargo Minutes After", type: "number", min: 0, max: 60, defaultValue: "2" },
    ],
  },
  {
    id: "forexfactory-mql5",
    name: "ForexFactory / MQL5 News Feed",
    category: "market_data_news",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "webhook",
    description: "Scheduled red-folder calendar ingestion powering trader portal news warnings and risk rule checks.",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Parse Upcoming Red-Folder Release List",
    tags: ["news", "forexfactory", "mql5", "embargo"],
    fields: [
      { key: "feedUrl", label: "Calendar JSON/XML Feed URL", type: "url", required: true, placeholder: "https://nfs.faireconomy.media/ff_calendar_thisweek.json" },
      { key: "pollIntervalMinutes", label: "Poll Interval (minutes)", type: "number", required: true, min: 5, max: 60, defaultValue: "15" },
      { key: "restrictedCurrencies", label: "Restricted Currencies", type: "multiselect", options: opt(["USD", "EUR", "GBP", "JPY", "CAD", "AUD"]), defaultValue: "USD,EUR,GBP" },
    ],
  },
  {
    id: "lmax-tick-feed",
    name: "LMAX Reference Tick Feed",
    category: "market_data_news",
    ownershipPolicy: "platform_brokered",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "bridge_creds",
    description: "Institutional LMAX benchmark tick stream for latency-arbitrage detection and fill slippage auditing.",
    docsUrl: "https://www.lmax.com",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Verify LMAX Tick Stream Latency (ms)",
    tags: ["ticks", "lmax", "arbitrage", "risk"],
    fields: [
      { key: "fixUrl", label: "LMAX FIX Endpoint", type: "text", required: true, placeholder: "fix-marketdata.lmax.com:443" },
      { key: "username", label: "Username", type: "text", required: true },
      { key: "password", label: "Password", type: "secret", required: true, secret: true },
      { key: "maxSlippageTolerancePips", label: "Max Slippage Tolerance (pips)", type: "number", min: 0, max: 50, defaultValue: "2" },
    ],
  },

  /* ======================================================================== */
  /* Category 9: E-Signature & Tax Reporting (7 providers)                    */
  /* ======================================================================== */
  {
    id: "docusign",
    legacyRegistryId: "docusign",
    name: "DocuSign",
    category: "esign_tax",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "oauth2",
    description: "Automated Funded Trader Agreement envelopes with tamper-evident PDF archival and webhook triggers.",
    docsUrl: "https://developers.docusign.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["envelope-sent", "envelope-completed", "envelope-declined"],
    dryRunProbeLabel: "Verify DocuSign Integration Key & Funded Template",
    tags: ["esign", "contracts", "docusign"],
    fields: [
      { key: "integrationKey", label: "Integration Key (Client ID)", type: "text", required: true },
      { key: "accountId", label: "DocuSign Account ID", type: "text", required: true },
      { key: "rsaPrivateKey", label: "JWT RSA Private Key", type: "textarea", required: true, secret: true },
      { key: "fundedTemplateId", label: "Funded Agreement Template ID", type: "text", required: true },
    ],
  },
  {
    id: "track1099",
    legacyRegistryId: "track1099",
    name: "Track1099 / TaxBit",
    category: "esign_tax",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Automated W-9 / W-8BEN e-collection, TIN matching, and IRS 1099-NEC filing for funded traders.",
    docsUrl: "https://www.track1099.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["w9.verified", "1099.filed"],
    dryRunProbeLabel: "Verify Track1099 API Credentials & Payer EIN",
    tags: ["tax", "1099", "w9", "w8ben"],
    fields: [
      { key: "apiKey", label: "Track1099 API Key", type: "secret", required: true, secret: true },
      { key: "payerEin", label: "Payer Entity EIN", type: "text", required: true, placeholder: "88-1234567" },
      { key: "autoCollectW9", label: "Require W-9/W-8BEN Before First Payout", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "dropbox-sign",
    name: "Dropbox Sign (HelloSign)",
    category: "esign_tax",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Embedded in-portal trader agreement signing with fast template mapping and webhook callbacks.",
    docsUrl: "https://developers.hellosign.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["signature_request_signed", "signature_request_all_signed"],
    dryRunProbeLabel: "Verify Dropbox Sign Template ID & Signer Roles",
    tags: ["esign", "hellosign", "contracts"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "clientId", label: "Embedded Client ID", type: "text", required: true },
      { key: "fundedAgreementTemplateId", label: "Funded Agreement Template ID", type: "text", required: true },
      { key: "webhookCallbackUrl", label: "Webhook Callback URL", type: "readonly_copy" },
    ],
  },
  {
    id: "pandadoc",
    name: "PandaDoc",
    category: "esign_tax",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Dynamic funded trader agreements with automated account size, profit split, and KYC merge tokens.",
    docsUrl: "https://developers.pandadoc.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["document_state_changed"],
    dryRunProbeLabel: "Fetch PandaDoc Template Field Merge Tokens",
    tags: ["esign", "pandadoc", "contracts"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "templateUuid", label: "Template UUID", type: "text", required: true },
      { key: "webhookSharedKey", label: "Webhook Shared Key", type: "secret", secret: true },
    ],
  },
  {
    id: "adobe-sign",
    name: "Adobe Acrobat Sign",
    category: "esign_tax",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 3,
    authKind: "oauth2",
    description: "Enterprise Adobe Sign e-signature workflows with regional shard compliance.",
    docsUrl: "https://opensource.adobe.com/acrobat-sign",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["AGREEMENT_WORKFLOW_COMPLETED"],
    dryRunProbeLabel: "Verify Adobe Sign OAuth Token & Library Template",
    tags: ["esign", "adobe"],
    fields: [
      { key: "clientId", label: "OAuth Client ID", type: "text", required: true },
      { key: "clientSecret", label: "OAuth Client Secret", type: "secret", required: true, secret: true },
      { key: "shardUrl", label: "Regional Shard URL", type: "url", required: true, placeholder: "https://api.eu1.adobesign.com" },
      { key: "agreementTemplateId", label: "Agreement Template ID", type: "text", required: true },
    ],
  },
  {
    id: "avalara",
    name: "Avalara Tax / VAT",
    category: "esign_tax",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 3,
    authKind: "api_key",
    description: "Real-time US sales tax and EU/UK digital services VAT calculation at challenge checkout.",
    docsUrl: "https://developer.avalara.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Ping AvaTax utilities/ping",
    tags: ["tax", "vat", "avalara"],
    fields: [
      { key: "accountId", label: "Avalara Account ID", type: "text", required: true },
      { key: "licenseKey", label: "License Key", type: "secret", required: true, secret: true },
      { key: "companyCode", label: "Company Code", type: "text", required: true, placeholder: "DEFAULT" },
      { key: "enableEuVat", label: "Enable EU/UK Digital VAT", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "stripe-tax",
    name: "Stripe Tax / Tax1099",
    category: "esign_tax",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Automated global indirect tax calculation and contractor W-9/1099-NEC compliance.",
    docsUrl: "https://docs.stripe.com/tax",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Stripe Tax Registration & 1099-NEC Filing Status",
    tags: ["tax", "stripe", "vat", "1099"],
    fields: [
      { key: "apiKey", label: "Tax API Secret Key", type: "secret", required: true, secret: true },
      { key: "filingEntityEin", label: "Filing Entity EIN", type: "text", required: true, placeholder: "88-1234567" },
      { key: "autoCollectW9W8", label: "Auto-Collect W-9 / W-8BEN", type: "boolean", defaultValue: "true" },
    ],
  },

  /* ======================================================================== */
  /* Category 10: Helpdesk & Live Chat (7 providers)                          */
  /* ======================================================================== */
  {
    id: "intercom",
    legacyRegistryId: "discord_intercom",
    name: "Intercom Messenger & Canvas",
    category: "helpdesk_live_chat",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Embedded Trader Portal Messenger with HMAC identity verification and live equity/KYC Canvas sidebar.",
    docsUrl: "https://developers.intercom.com",
    supportsSandbox: true,
    supportsFailover: false,
    webhookInbound: true,
    webhookEvents: ["conversation.user.created", "conversation.admin.closed"],
    dryRunProbeLabel: "Verify Intercom Access Token & Canvas App",
    tags: ["helpdesk", "chat", "intercom", "support"],
    fields: [
      { key: "appId", label: "Intercom App ID", type: "text", required: true, placeholder: "a1b2c3d4" },
      { key: "accessToken", label: "Access Token", type: "secret", required: true, secret: true },
      { key: "identityVerificationSecret", label: "HMAC Identity Verification Secret", type: "secret", required: true, secret: true },
      { key: "injectTraderContext", label: "Inject Live Equity & KYC Sidebar", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "zendesk",
    name: "Zendesk Support & Messaging",
    category: "helpdesk_live_chat",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Enterprise ticketing and messaging widget with JWT trader SSO and automated equity/DD ticket injection.",
    docsUrl: "https://developer.zendesk.com",
    supportsSandbox: true,
    supportsFailover: false,
    webhookInbound: true,
    webhookEvents: ["ticket.created", "ticket.solved"],
    dryRunProbeLabel: "Verify Zendesk Subdomain & Ticket Creation Scope",
    tags: ["helpdesk", "zendesk", "tickets", "support"],
    fields: [
      { key: "subdomain", label: "Zendesk Subdomain", type: "text", required: true, placeholder: "alphacapital" },
      { key: "agentEmail", label: "Admin Agent Email", type: "text", required: true, placeholder: "ops@propfirm.io" },
      { key: "apiToken", label: "API Token", type: "secret", required: true, secret: true },
      { key: "webWidgetKey", label: "Messaging Web Widget Key", type: "text" },
      { key: "jwtSigningSecret", label: "JWT Signing Secret", type: "secret", secret: true, help: "Auto-authenticates Trader Portal users and injects live equity/DD into tickets." },
    ],
  },
  {
    id: "freshdesk",
    name: "Freshdesk",
    category: "helpdesk_live_chat",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Omnichannel support ticketing with automatic trader account metadata sync.",
    docsUrl: "https://developers.freshdesk.com",
    supportsSandbox: false,
    supportsFailover: false,
    webhookInbound: true,
    webhookEvents: ["ticket.created", "ticket.updated"],
    dryRunProbeLabel: "Fetch Freshdesk Ticket Fields & Verify API Key",
    tags: ["helpdesk", "freshdesk", "support"],
    fields: [
      { key: "domain", label: "Freshdesk Domain", type: "text", required: true, placeholder: "alphacapital.freshdesk.com" },
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "widgetId", label: "Help Widget ID", type: "text" },
      { key: "syncTraderMetadata", label: "Sync Trader Account Metadata", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "crisp",
    name: "Crisp Live Chat",
    category: "helpdesk_live_chat",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Lightweight prop-firm live chat widget with verified trader session attributes and co-browsing.",
    docsUrl: "https://docs.crisp.chat",
    supportsSandbox: false,
    supportsFailover: false,
    webhookInbound: true,
    webhookEvents: ["message:send", "session:set_email"],
    dryRunProbeLabel: "Verify Crisp Plugin Token & Website ID",
    tags: ["chat", "crisp", "support"],
    fields: [
      { key: "websiteId", label: "Website ID", type: "text", required: true },
      { key: "identifier", label: "Plugin Identifier", type: "text", required: true },
      { key: "key", label: "Plugin Secret Key", type: "secret", required: true, secret: true },
      { key: "verifyIdentitySecret", label: "Identity Verification Secret", type: "secret", secret: true },
    ],
  },
  {
    id: "helpscout",
    name: "Help Scout",
    category: "helpdesk_live_chat",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "oauth2",
    description: "Shared inbox and Beacon live help widget with secure trader lookup sidebar.",
    docsUrl: "https://developer.helpscout.com",
    supportsSandbox: false,
    supportsFailover: false,
    webhookInbound: true,
    webhookEvents: ["convo.created", "convo.status"],
    dryRunProbeLabel: "Authenticate Help Scout OAuth2 & Verify Mailbox ID",
    tags: ["helpdesk", "helpscout", "beacon"],
    fields: [
      { key: "appId", label: "OAuth App ID", type: "text", required: true },
      { key: "appSecret", label: "OAuth App Secret", type: "secret", required: true, secret: true },
      { key: "beaconId", label: "Beacon ID", type: "text" },
      { key: "beaconSecret", label: "Beacon Signature Secret", type: "secret", secret: true },
    ],
  },
  {
    id: "gorgias",
    name: "Gorgias",
    category: "helpdesk_live_chat",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "E-commerce style support desk for rapid challenge order refunds, coupon fixes, and reset macros.",
    docsUrl: "https://developers.gorgias.com",
    supportsSandbox: false,
    supportsFailover: false,
    webhookInbound: true,
    webhookEvents: ["ticket-created", "ticket-updated"],
    dryRunProbeLabel: "Verify Gorgias HTTP Basic Auth & Webhook Registration",
    tags: ["helpdesk", "gorgias"],
    fields: [
      { key: "domain", label: "Gorgias Domain", type: "text", required: true, placeholder: "alphacapital.gorgias.com" },
      { key: "email", label: "Account Email", type: "text", required: true },
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "front-tidio",
    name: "Front / Tidio",
    category: "helpdesk_live_chat",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Collaborative shared inbox (Front) or AI-assisted live chat (Tidio) with webhook sync.",
    supportsSandbox: false,
    supportsFailover: false,
    webhookInbound: true,
    webhookEvents: ["inbound_message", "conversation_archived"],
    dryRunProbeLabel: "Verify Inbox Channel Connection",
    tags: ["helpdesk", "front", "tidio", "chat"],
    fields: [
      { key: "provider", label: "Platform", type: "select", required: true, defaultValue: "Front", options: opt(["Front", "Tidio"]) },
      { key: "apiToken", label: "API Token", type: "secret", required: true, secret: true },
      { key: "publicKey", label: "Widget Public Key", type: "text" },
      { key: "webhookSecret", label: "Webhook Secret", type: "secret", secret: true },
    ],
  },

  /* ======================================================================== */
  /* Category 11: Fraud & Chargeback Defense (7 providers)                    */
  /* ======================================================================== */
  {
    id: "ethoca_verifi",
    legacyRegistryId: "ethoca_verifi",
    name: "Ethoca & Verifi RDR",
    category: "fraud_chargeback",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "Pre-dispute Visa RDR and Mastercard Ethoca real-time alerts with automatic low-ticket refund deflection.",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["rdr.alert", "ethoca.alert"],
    dryRunProbeLabel: "Verify Ethoca / Verifi Alert Feed & Descriptor Mapping",
    poolUnitPriceUsd: 18.0,
    poolUnitLabel: "/ alert",
    tags: ["chargebacks", "rdr", "ethoca", "verifi"],
    fields: [
      { key: "apiKey", label: "Alert API Key", type: "secret", required: true, secret: true },
      { key: "descriptor", label: "Billing Descriptor", type: "text", required: true, placeholder: "ALPHACAPITAL*EVAL" },
      { key: "autoRefundLimitUsd", label: "Auto-Refund Ceiling (USD)", type: "number", min: 0, max: 2000, defaultValue: "350" },
    ],
  },
  {
    id: "seon",
    legacyRegistryId: "seon",
    name: "SEON & Fingerprint Fraud",
    category: "fraud_chargeback",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 1,
    authKind: "api_key",
    description: "Pre-checkout device fingerprinting, disposable email detection, and multi-account copy-ring scoring.",
    docsUrl: "https://docs.seon.io",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Run SEON Fraud API Test Score Query",
    poolUnitPriceUsd: 0.08,
    poolUnitLabel: "/ score",
    tags: ["fraud", "seon", "fingerprint", "device"],
    fields: [
      { key: "apiKey", label: "SEON License Key", type: "secret", required: true, secret: true },
      { key: "declineScoreThreshold", label: "Decline Score Threshold (1-100)", type: "number", min: 1, max: 100, defaultValue: "75" },
      { key: "blockDisposableEmail", label: "Block Disposable Emails", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "chargeflow",
    name: "Chargeflow Automated Disputes",
    category: "fraud_chargeback",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Automated chargeback representment assembling trader login IPs, signed agreements, and trade logs.",
    docsUrl: "https://docs.chargeflow.io",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["dispute.won", "dispute.lost", "dispute.submitted"],
    dryRunProbeLabel: "Verify Chargeflow Merchant Connection & Evidence Upload Scope",
    tags: ["chargebacks", "disputes", "representment"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "webhookSecret", label: "Webhook Secret", type: "secret", required: true, secret: true },
      { key: "autoSubmitEvidence", label: "Auto-Submit Trade & IP Evidence Packets", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "chargebacks911",
    name: "Chargebacks911",
    category: "fraud_chargeback",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "api_key",
    description: "End-to-end friendly-fraud mitigation and intelligent RDR auto-refund threshold enforcement.",
    docsUrl: "https://chargebacks911.com",
    supportsSandbox: true,
    supportsFailover: true,
    webhookInbound: true,
    webhookEvents: ["alert.received", "case.resolved"],
    dryRunProbeLabel: "Validate Chargebacks911 Alert Feed & Descriptor Match",
    tags: ["chargebacks", "rdr", "disputes"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "merchantDescriptor", label: "Merchant Descriptor", type: "text", required: true, placeholder: "ALPHACAP*CHALLENGE" },
      { key: "rdrAutoRefundCeilingUsd", label: "RDR Auto-Refund Ceiling (USD)", type: "number", min: 0, max: 5000, defaultValue: "400" },
    ],
  },
  {
    id: "sift",
    name: "Sift Fraud Prevention",
    category: "fraud_chargeback",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Machine-learning payment abuse and account-takeover scoring for checkout and payout flows.",
    docsUrl: "https://developers.sift.com",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Send Sift Test $transaction Score Check",
    tags: ["fraud", "sift", "ml"],
    fields: [
      { key: "apiKey", label: "Sift REST API Key", type: "secret", required: true, secret: true },
      { key: "accountId", label: "Account ID", type: "text", required: true },
      { key: "beaconKey", label: "JS Beacon Key", type: "text", required: true },
      { key: "blockScoreThreshold", label: "Block Score Threshold (1-100)", type: "number", required: true, min: 1, max: 100, defaultValue: "80" },
    ],
  },
  {
    id: "maxmind",
    name: "MaxMind GeoIP2 & minFraud",
    category: "fraud_chargeback",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "IP geolocation, VPN/Tor/proxy blocking, and minFraud checkout risk scoring.",
    docsUrl: "https://dev.maxmind.com",
    supportsSandbox: true,
    supportsFailover: true,
    dryRunProbeLabel: "Query MaxMind Test IP Risk Score",
    tags: ["fraud", "geoip", "vpn", "maxmind"],
    fields: [
      { key: "accountId", label: "MaxMind Account ID", type: "text", required: true },
      { key: "licenseKey", label: "License Key", type: "secret", required: true, secret: true },
      { key: "blockVpnProxy", label: "Block Residential Proxy & VPN Checkouts", type: "boolean", defaultValue: "true" },
      { key: "minFraudRiskThreshold", label: "minFraud Risk Threshold (1-99)", type: "number", required: true, min: 1, max: 99, defaultValue: "65" },
    ],
  },
  {
    id: "cloudflare-turnstile",
    name: "Cloudflare Turnstile",
    category: "fraud_chargeback",
    ownershipPolicy: "hybrid_pool_or_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Privacy-first invisible bot protection for trader signups, coupon redemption, and card testing defense.",
    docsUrl: "https://developers.cloudflare.com/turnstile",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Validate Cloudflare Turnstile siteverify Endpoint",
    tags: ["bot", "captcha", "cloudflare", "fraud"],
    fields: [
      { key: "siteKey", label: "Site Key", type: "text", required: true, placeholder: "0x4AAAAAAA..." },
      { key: "secretKey", label: "Secret Key", type: "secret", required: true, secret: true },
      { key: "enforceOnCheckout", label: "Enforce on Checkout", type: "boolean", defaultValue: "true" },
      { key: "enforceOnSignup", label: "Enforce on Trader Signup", type: "boolean", defaultValue: "true" },
    ],
  },

  /* ======================================================================== */
  /* Category 12: Affiliate & Partner Tracking (7 providers)                  */
  /* ======================================================================== */
  {
    id: "tracknow",
    legacyRegistryId: "meta_capi_tracknow",
    name: "Tracknow Affiliate S2S",
    category: "affiliate_tracking",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Prop-firm S2S affiliate postbacks with coupon tracking, multi-tier IB commissions, and chargeback clawbacks.",
    docsUrl: "https://tracknow.io",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Tracknow S2S Endpoint & Postback Token",
    tags: ["affiliate", "s2s", "tracknow", "ib"],
    fields: [
      { key: "apiKey", label: "Tracknow API Key", type: "secret", required: true, secret: true },
      { key: "postbackUrl", label: "S2S Postback URL Template", type: "url", required: true, placeholder: "https://tracknow.propfirm.io/postback?click_id={click_id}&amount={net_revenue}" },
      { key: "enableChargebackClawback", label: "Auto-Send Chargeback Clawbacks", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "firstpromoter",
    name: "FirstPromoter",
    category: "affiliate_tracking",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "SaaS & prop-firm referral tracking with automatic recurring payouts and coupon sync.",
    docsUrl: "https://docs.firstpromoter.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify FirstPromoter Campaign List & Tracking Endpoint",
    tags: ["affiliate", "referral", "coupons"],
    fields: [
      { key: "accountId", label: "Account ID", type: "text", required: true },
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "attributionWindowDays", label: "Attribution Window (days)", type: "number", min: 1, max: 365, defaultValue: "60" },
      { key: "syncCoupons", label: "Sync Promo Coupons Automatically", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "impact",
    name: "Impact.com",
    category: "affiliate_tracking",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Enterprise partnership management for YouTube educators, prop-review portals, and media buyers.",
    docsUrl: "https://integrations.impact.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Impact.com Account SID & Campaign Status",
    tags: ["affiliate", "partners", "impact"],
    fields: [
      { key: "accountSid", label: "Account SID", type: "text", required: true },
      { key: "authToken", label: "Auth Token", type: "secret", required: true, secret: true },
      { key: "campaignId", label: "Campaign ID", type: "text", required: true },
      { key: "actionTrackerId", label: "Action Tracker ID", type: "text", required: true },
    ],
  },
  {
    id: "everflow",
    name: "Everflow",
    category: "affiliate_tracking",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Performance marketing S2S partner tracking with click-less coupon attribution and postback macros.",
    docsUrl: "https://developers.everflow.io",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Ping Everflow Network API",
    tags: ["affiliate", "everflow", "s2s"],
    fields: [
      { key: "networkApiKey", label: "Network API Key", type: "secret", required: true, secret: true },
      { key: "trackingDomain", label: "Tracking Domain", type: "url", required: true, placeholder: "https://go.propfirm.io" },
      { key: "postbackUrlTemplate", label: "Postback URL Template", type: "url", required: true, placeholder: "https://go.propfirm.io/?nid=1&transaction_id={click_id}" },
    ],
  },
  {
    id: "scaleo",
    name: "Scaleo",
    category: "affiliate_tracking",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "White-label affiliate software tailored for trading & fintech with anti-fraud click scoring.",
    docsUrl: "https://developers.scaleo.io",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Scaleo API & Offer Mapping",
    tags: ["affiliate", "scaleo"],
    fields: [
      { key: "apiUrl", label: "Scaleo API URL", type: "url", required: true, placeholder: "https://partners.propfirm.io/api/v2" },
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "offerId", label: "Default Offer ID", type: "text", required: true },
    ],
  },
  {
    id: "cellxpert",
    name: "CellXpert",
    category: "affiliate_tracking",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 3,
    authKind: "api_key",
    description: "Broker & prop-firm IB/affiliate tracking with CPA, RevShare, and hybrid deal plans.",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Validate CellXpert S2S Postback Credentials",
    tags: ["affiliate", "ib", "cellxpert"],
    fields: [
      { key: "apiUrl", label: "API URL", type: "url", required: true, placeholder: "https://aff.propfirm.io/api" },
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "brandId", label: "Brand ID", type: "text", required: true },
    ],
  },
  {
    id: "track360",
    name: "Track360",
    category: "affiliate_tracking",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Real-time partner attribution and sub-affiliate tiered reporting via signed S2S events.",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Track360 S2S Conversion Test Event",
    tags: ["affiliate", "track360", "s2s"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "partnerPortalUrl", label: "Partner Portal URL", type: "url", required: true, placeholder: "https://partners.propfirm.io" },
      { key: "s2sPostbackSecret", label: "S2S Postback Secret", type: "secret", required: true, secret: true },
    ],
  },

  /* ======================================================================== */
  /* Category 13: Reviews & Social Proof (4 providers)                        */
  /* ======================================================================== */
  {
    id: "trustpilot",
    name: "Trustpilot Business API",
    category: "reviews_social_proof",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Trigger verified Trustpilot review invitations automatically after settled trader payouts or phase passes.",
    docsUrl: "https://developers.trustpilot.com",
    supportsSandbox: false,
    supportsFailover: false,
    dryRunProbeLabel: "Fetch Business Unit Rating & Invitation Template",
    tags: ["reviews", "trustpilot", "social-proof"],
    fields: [
      { key: "businessUnitId", label: "Business Unit ID", type: "text", required: true },
      { key: "apiKey", label: "API Key", type: "text", required: true },
      { key: "apiSecret", label: "API Secret", type: "secret", required: true, secret: true },
      { key: "inviteDelayHoursAfterPayout", label: "Invite Delay After Payout (hours)", type: "number", min: 0, max: 72, defaultValue: "2" },
      { key: "autoInviteOnPass", label: "Auto-Invite When Trader Passes Challenge", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "propfirmmatch",
    name: "PropFirmMatch Feed",
    category: "reviews_social_proof",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Publish cryptographically verified payout receipts and challenge pricing directly to PropFirmMatch.",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Firm Slug & Payout Verification Endpoint",
    tags: ["reviews", "propfirmmatch", "payout-proof"],
    fields: [
      { key: "firmSlug", label: "PropFirmMatch Firm Slug", type: "text", required: true, placeholder: "alpha-capital" },
      { key: "apiKey", label: "Partner Feed API Key", type: "secret", required: true, secret: true },
      { key: "publishVerifiedPayouts", label: "Publish Anonymized Verified Payouts", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "myfxbook",
    name: "Myfxbook AutoUpdate",
    category: "reviews_social_proof",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 3,
    authKind: "api_key",
    description: "Allow opted-in funded traders to publish verified trading equity curves to Myfxbook.",
    docsUrl: "https://www.myfxbook.com/api",
    supportsSandbox: false,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Myfxbook API Key Status",
    tags: ["myfxbook", "verified", "track-record"],
    fields: [
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "allowTraderOptIn", label: "Allow Trader Self-Service Opt-In", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "x-autopost",
    name: "X / Twitter Payout Proof Bot",
    category: "reviews_social_proof",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "oauth2",
    description: "Auto-publish anonymized payout certificates to your official X/Twitter timeline above a USD threshold.",
    docsUrl: "https://developer.x.com/en/docs",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify X OAuth2 tweet.write Scope",
    tags: ["twitter", "x", "social-proof", "payout-proof"],
    fields: [
      { key: "clientId", label: "OAuth2 Client ID", type: "text", required: true },
      { key: "clientSecret", label: "OAuth2 Client Secret", type: "secret", required: true, secret: true },
      { key: "accessToken", label: "User Access Token", type: "secret", required: true, secret: true },
      { key: "minPayoutToPostUsd", label: "Minimum Payout to Post (USD)", type: "number", min: 100, max: 100000, defaultValue: "2500" },
      { key: "anonymizeTraderName", label: "Anonymize Trader Name (Initials Only)", type: "boolean", defaultValue: "true" },
    ],
  },

  /* ======================================================================== */
  /* Category 14: Community & Bot Channels (6 providers)                      */
  /* ======================================================================== */
  {
    id: "discord",
    legacyRegistryId: "discord",
    name: "Discord Webhook",
    category: "community_bots",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "webhook",
    description: "Post instant payout receipts, battle leaderboard recaps, and desk alerts to Discord channels.",
    docsUrl: "https://discord.com/developers/docs/resources/webhook",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Send Test Embed to Discord Webhook",
    tags: ["discord", "community", "webhook"],
    fields: [
      { key: "webhook_url", label: "Webhook URL", type: "url", required: true, placeholder: "https://discord.com/api/webhooks/..." },
      { key: "channel_label", label: "Channel Label", type: "text", placeholder: "#payout-proof" },
    ],
  },
  {
    id: "slack",
    legacyRegistryId: "slack",
    name: "Slack Incoming Webhook",
    category: "community_bots",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "webhook",
    description: "Route real-time risk alerts, large payout approvals, and bridge disconnects to internal Slack channels.",
    docsUrl: "https://api.slack.com/messaging/webhooks",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Send Test Block-Kit Message to Slack Channel",
    tags: ["slack", "alerts", "ops"],
    fields: [
      { key: "webhook_url", label: "Incoming Webhook URL", type: "url", required: true, placeholder: "https://hooks.slack.com/services/..." },
      { key: "channel", label: "Target Channel", type: "text", placeholder: "#risk-alerts" },
    ],
  },
  {
    id: "discord-role-bot",
    name: "Discord OAuth Role-Sync & Slash Bot",
    category: "community_bots",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Automatically grant/revoke @Funded-Trader and @VIP roles and answer /balance slash commands in your server.",
    docsUrl: "https://discord.com/developers/docs/intro",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Bot Permissions (Manage Roles, Send Messages) in Guild",
    tags: ["discord", "bot", "roles", "community"],
    fields: [
      { key: "botToken", label: "Bot Token", type: "secret", required: true, secret: true },
      { key: "guildId", label: "Discord Guild (Server) ID", type: "text", required: true },
      { key: "evaluatedRoleId", label: "Evaluation Role ID", type: "text" },
      { key: "fundedRoleId", label: "Funded Trader Role ID", type: "text", required: true },
      { key: "vipRoleId", label: "VIP Payout Role ID", type: "text" },
      { key: "payoutProofChannelId", label: "Payout Proof Channel ID", type: "text" },
      { key: "enableSlashBalance", label: "Enable /balance & /drawdown Slash Commands", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "telegram-bot",
    name: "Telegram Bot API",
    category: "community_bots",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Broadcast verified payouts to Telegram VIP channels and push real-time risk alerts to desk admins.",
    docsUrl: "https://core.telegram.org/bots/api",
    supportsSandbox: true,
    supportsFailover: false,
    webhookInbound: true,
    webhookEvents: ["message", "callback_query"],
    dryRunProbeLabel: "Call Telegram getMe & Send Test Message to Risk Alert Chat",
    tags: ["telegram", "bot", "community", "alerts"],
    fields: [
      { key: "botToken", label: "BotFather Token", type: "secret", required: true, secret: true, placeholder: "123456:ABC-DEF1234..." },
      { key: "payoutChannelChatId", label: "Payout Broadcast Chat ID", type: "text", required: true, placeholder: "-100192837465" },
      { key: "riskAlertChatId", label: "Risk Desk Alert Chat ID", type: "text", required: true, placeholder: "-100998877665" },
      { key: "webhookSecretToken", label: "Webhook Secret Token", type: "secret", secret: true },
    ],
  },
  {
    id: "ms-teams",
    name: "Microsoft Teams Webhook",
    category: "community_bots",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "webhook",
    description: "Send structured Adaptive Cards for breach spikes, large payouts, and bridge outages to MS Teams.",
    docsUrl: "https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Post Test Adaptive Card to Microsoft Teams",
    tags: ["teams", "microsoft", "alerts"],
    fields: [
      { key: "workflowWebhookUrl", label: "Teams Workflow Webhook URL", type: "url", required: true, placeholder: "https://prod-01.westus.logic.azure.com/..." },
      { key: "alertEvents", label: "Alert Events", type: "multiselect", options: opt(["breach_spike", "large_payout", "bridge_disconnect"]), defaultValue: "breach_spike,large_payout" },
    ],
  },
  {
    id: "circle-so",
    name: "Circle.so Community",
    category: "community_bots",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 3,
    authKind: "api_key",
    description: "Auto-invite funded traders into gated Circle.so education and VIP coaching spaces.",
    docsUrl: "https://api.circle.so",
    supportsSandbox: false,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Circle.so Community ID & Member Invite Scope",
    tags: ["community", "circle", "education"],
    fields: [
      { key: "apiToken", label: "Admin API Token", type: "secret", required: true, secret: true },
      { key: "communityId", label: "Community ID", type: "text", required: true },
      { key: "fundedSpaceGroupId", label: "Funded Space Group ID", type: "text", required: true },
    ],
  },

  /* ======================================================================== */
  /* Category 15: Ads Pixels & Product Analytics (9 providers)                */
  /* ======================================================================== */
  {
    id: "meta-pixel",
    legacyRegistryId: "meta-pixel",
    name: "Meta Pixel & Conversions API",
    category: "ads_analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Server-side Meta CAPI purchase & registration conversions with browser pixel event_id deduplication.",
    docsUrl: "https://developers.facebook.com/docs/marketing-api/conversions-api",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Send Meta CAPI Test Purchase Event & Check EMQ",
    tags: ["ads", "meta", "facebook", "capi", "pixel"],
    fields: [
      { key: "pixel_id", label: "Meta Pixel / Dataset ID", type: "text", required: true, placeholder: "1234567890123456" },
      { key: "access_token", label: "Conversions API Access Token", type: "secret", required: true, secret: true },
      { key: "test_event_code", label: "Test Event Code", type: "text", placeholder: "TEST12345" },
    ],
  },
  {
    id: "google-ads",
    legacyRegistryId: "google-ads",
    name: "Google Ads Enhanced Conversions",
    category: "ads_analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "oauth2",
    description: "Offline & server-side Google Ads conversion uploads for funded challenge purchases.",
    docsUrl: "https://developers.google.com/google-ads/api",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Google Ads Customer ID & Conversion Action",
    tags: ["ads", "google", "conversions"],
    fields: [
      { key: "customer_id", label: "Customer ID", type: "text", required: true, placeholder: "123-456-7890" },
      { key: "conversion_action_id", label: "Conversion Action ID", type: "text", required: true },
      { key: "developer_token", label: "Developer Token", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "ga4",
    legacyRegistryId: "ga4",
    name: "Google Analytics 4",
    category: "ads_analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "api_key",
    description: "Measurement Protocol server-side ecommerce tracking for challenge funnel and checkout telemetry.",
    docsUrl: "https://developers.google.com/analytics/devguides/collection/protocol/ga4",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Send GA4 Measurement Protocol Debug Event",
    tags: ["analytics", "ga4", "google"],
    fields: [
      { key: "measurement_id", label: "Measurement ID", type: "text", required: true, placeholder: "G-XXXXXXXXXX" },
      { key: "api_secret", label: "Measurement Protocol API Secret", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "tiktok-capi",
    name: "TikTok Events API",
    category: "ads_analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Server-side TikTok CompletePayment & CompleteRegistration events with consent-mode filtering.",
    docsUrl: "https://business-api.tiktok.com/portal/docs",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Send Test CompletePayment Event to TikTok Test Events",
    tags: ["ads", "tiktok", "capi"],
    fields: [
      { key: "pixelCode", label: "Pixel Code", type: "text", required: true },
      { key: "accessToken", label: "Events API Access Token", type: "secret", required: true, secret: true },
      { key: "testEventCode", label: "Test Event Code", type: "text", placeholder: "TEST9812" },
      { key: "respectConsentMode", label: "Respect EU/GDPR Consent Mode", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "x-ads-pixel",
    name: "X / Twitter Ads Conversion API",
    category: "ads_analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Attribute paid X/Twitter trading ads directly to challenge purchases and funded conversions.",
    docsUrl: "https://developer.x.com/en/docs/twitter-ads-api",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify X Ads Pixel ID & Event Auth",
    tags: ["ads", "twitter", "x", "pixel"],
    fields: [
      { key: "pixelId", label: "X Pixel ID", type: "text", required: true },
      { key: "eventIdPurchase", label: "Purchase Event ID", type: "text", required: true },
      { key: "oauthBearerToken", label: "OAuth Bearer Token", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "snapchat-capi",
    name: "Snapchat Conversions API",
    category: "ads_analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 3,
    authKind: "api_key",
    description: "Server-to-server Snapchat conversion events for mobile-first trader acquisition.",
    docsUrl: "https://marketingapi.snapchat.com/docs",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Send Snapchat CAPI Validation Ping",
    tags: ["ads", "snapchat", "capi"],
    fields: [
      { key: "pixelId", label: "Snap Pixel ID", type: "text", required: true },
      { key: "apiToken", label: "CAPI Token", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "posthog",
    name: "PostHog Product Analytics",
    category: "ads_analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Product funnels, feature flags, and trader checkout session replay.",
    docsUrl: "https://posthog.com/docs",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify PostHog Project Key & Capture Endpoint",
    tags: ["analytics", "posthog", "replay"],
    fields: [
      { key: "projectApiKey", label: "Project API Key", type: "secret", required: true, secret: true, placeholder: "phc_..." },
      { key: "hostUrl", label: "Ingestion Host URL", type: "url", required: true, defaultValue: "https://us.i.posthog.com", placeholder: "https://us.i.posthog.com" },
      { key: "enableSessionReplay", label: "Enable Trader Portal Session Replay", type: "boolean", defaultValue: "false" },
    ],
  },
  {
    id: "mixpanel",
    name: "Mixpanel",
    category: "ads_analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Cohort retention and challenge repeat-purchase analytics with US/EU residency.",
    docsUrl: "https://docs.mixpanel.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Validate Mixpanel Ingestion Token",
    tags: ["analytics", "mixpanel", "cohorts"],
    fields: [
      { key: "projectToken", label: "Project Token", type: "secret", required: true, secret: true },
      { key: "dataResidency", label: "Data Residency", type: "select", required: true, defaultValue: "US", options: opt(["US", "EU"]) },
    ],
  },
  {
    id: "segment",
    name: "Twilio Segment CDP",
    category: "ads_analytics",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Unified Customer Data Platform routing trader lifecycle events to downstream tools.",
    docsUrl: "https://segment.com/docs",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Send Segment Test identify / track Call",
    tags: ["cdp", "segment", "analytics"],
    fields: [
      { key: "writeKey", label: "Source Write Key", type: "secret", required: true, secret: true },
      { key: "dataPlaneUrl", label: "Data Plane URL", type: "url", required: true, defaultValue: "https://api.segment.io/v1" },
    ],
  },

  /* ======================================================================== */
  /* Category 16: External CRM & Workflow Automation (9 providers)            */
  /* ======================================================================== */
  {
    id: "hubspot",
    legacyRegistryId: "hubspot",
    name: "HubSpot CRM",
    category: "crm_automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "oauth2",
    description: "Sync trader contacts, challenge deals, funded LTV, and KYC lifecycle stages to HubSpot.",
    docsUrl: "https://developers.hubspot.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify HubSpot OAuth Token & Portal Properties",
    tags: ["crm", "hubspot", "deals"],
    fields: [
      { key: "portal_id", label: "HubSpot Portal ID", type: "text", required: true, placeholder: "12345678" },
      { key: "access_token", label: "Private App / OAuth Token", type: "secret", required: true, secret: true, placeholder: "pat-na1-..." },
    ],
  },
  {
    id: "zapier",
    legacyRegistryId: "zapier",
    name: "Zapier",
    category: "crm_automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "webhook",
    description: "Trigger 6,000+ no-code Zaps from challenge purchases, passes, breaches, and payout events.",
    docsUrl: "https://zapier.com/developer",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Dispatch Sample JSON Payload to Zapier Catch Hook",
    tags: ["automation", "zapier", "nocode"],
    fields: [
      { key: "webhook_url", label: "Zapier Catch Hook URL", type: "url", required: true, placeholder: "https://hooks.zapier.com/hooks/catch/..." },
      { key: "signing_secret", label: "Optional Signing Secret", type: "secret", secret: true },
    ],
  },
  {
    id: "n8n",
    legacyRegistryId: "n8n",
    name: "n8n Workflow Engine",
    category: "crm_automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "webhook",
    description: "Self-hosted workflow automation receiving signed prop-firm lifecycle webhooks.",
    docsUrl: "https://docs.n8n.io",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Send Signed Test Payload to n8n Webhook",
    tags: ["automation", "n8n", "self-hosted"],
    fields: [
      { key: "webhook_url", label: "n8n Webhook URL", type: "url", required: true, placeholder: "https://n8n.propfirm.io/webhook/pfaas" },
      { key: "auth_header", label: "X-API-Key Header", type: "secret", secret: true },
    ],
  },
  {
    id: "custom-rest",
    legacyRegistryId: "custom-rest",
    name: "Custom REST / Webhook Connector",
    category: "crm_automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 1,
    authKind: "custom_rest",
    customBuilder: true,
    description: "Connect any proprietary internal API, risk engine, or custom microservice with JSON payload mapping.",
    supportsSandbox: true,
    supportsFailover: false,
    webhookInbound: true,
    webhookEvents: ["trader.created", "order.paid", "account.breached", "payout.settled"],
    dryRunProbeLabel: "Execute Signed HTTP Health Check Against Base URL",
    tags: ["custom", "rest", "webhook", "api"],
    fields: [
      { key: "base_url", label: "Base Endpoint URL", type: "url", required: true, placeholder: "https://internal.propfirm.io/api/v1" },
      { key: "auth_token", label: "Bearer / API Token", type: "secret", required: true, secret: true },
      { key: "headers_json", label: "Extra Headers (JSON)", type: "textarea", json: true, placeholder: '{"X-Tenant-Env": "prod"}' },
    ],
  },
  {
    id: "salesforce",
    name: "Salesforce CRM",
    category: "crm_automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "oauth2",
    description: "Bi-directional sync of high-value trader Leads, Contacts, and Funded Opportunities.",
    docsUrl: "https://developer.salesforce.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Salesforce OAuth Token & SOQL Describe",
    tags: ["crm", "salesforce", "enterprise"],
    fields: [
      { key: "instanceUrl", label: "Salesforce Instance URL", type: "url", required: true, placeholder: "https://alphacapital.my.salesforce.com" },
      { key: "clientId", label: "Connected App Consumer Key", type: "text", required: true },
      { key: "clientSecret", label: "Consumer Secret", type: "secret", required: true, secret: true },
      { key: "syncObjects", label: "Synced Objects", type: "multiselect", options: opt(["Lead", "Contact", "Opportunity"]), defaultValue: "Lead,Contact,Opportunity" },
    ],
  },
  {
    id: "pipedrive",
    name: "Pipedrive",
    category: "crm_automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Sales desk pipeline automation for VIP desk outreach and institutional partner deals.",
    docsUrl: "https://developers.pipedrive.com",
    supportsSandbox: false,
    supportsFailover: false,
    dryRunProbeLabel: "Fetch Pipedrive Pipelines & Stages",
    tags: ["crm", "pipedrive"],
    fields: [
      { key: "companyDomain", label: "Company Domain", type: "text", required: true, placeholder: "alphacapital" },
      { key: "apiToken", label: "API Token", type: "secret", required: true, secret: true },
      { key: "pipelineId", label: "Default Pipeline ID", type: "text", required: true },
    ],
  },
  {
    id: "gohighlevel",
    name: "GoHighLevel",
    category: "crm_automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "Abandoned-checkout recovery pipelines, SMS follow-ups, and automated prop-firm funnels.",
    docsUrl: "https://highlevel.stoplight.io",
    supportsSandbox: false,
    supportsFailover: false,
    dryRunProbeLabel: "Verify GoHighLevel Location Token & Contact Upsert",
    tags: ["crm", "ghl", "gohighlevel", "funnels"],
    fields: [
      { key: "locationId", label: "Location ID", type: "text", required: true },
      { key: "privateIntegrationToken", label: "Private Integration Token", type: "secret", required: true, secret: true },
      { key: "abandonedCheckoutPipelineId", label: "Abandoned Checkout Pipeline ID", type: "text" },
    ],
  },
  {
    id: "activecampaign",
    name: "ActiveCampaign",
    category: "crm_automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "api_key",
    description: "CRM deal stages and automated email nurture tracks for challenge re-attempts.",
    docsUrl: "https://developers.activecampaign.com",
    supportsSandbox: false,
    supportsFailover: false,
    dryRunProbeLabel: "Verify ActiveCampaign API URL & List ID",
    tags: ["crm", "activecampaign", "email"],
    fields: [
      { key: "apiUrl", label: "API URL", type: "url", required: true, placeholder: "https://alphacapital.api-us1.com" },
      { key: "apiKey", label: "API Key", type: "secret", required: true, secret: true },
      { key: "defaultListId", label: "Default List ID", type: "text", required: true },
    ],
  },
  {
    id: "make-integromat",
    name: "Make (Integromat)",
    category: "crm_automation",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "starter",
    wave: 2,
    authKind: "webhook",
    description: "Visual scenario automation triggered by trader lifecycle and payout events.",
    docsUrl: "https://www.make.com/en/api-documentation",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Dispatch Test JSON Payload to Make Scenario",
    tags: ["automation", "make", "integromat"],
    fields: [
      { key: "webhookUrl", label: "Scenario Webhook URL", type: "url", required: true, placeholder: "https://hook.eu2.make.com/..." },
      { key: "apiKeyHeader", label: "x-make-apikey Header", type: "secret", secret: true },
      { key: "subscribedEvents", label: "Subscribed Events", type: "multiselect", options: opt(["trader.created", "challenge.passed", "account.breached", "payout.approved"]), defaultValue: "challenge.passed,payout.approved" },
    ],
  },

  /* ======================================================================== */
  /* Category 17: Accounting, ERP & BI Data Warehouses (6 providers)          */
  /* ======================================================================== */
  {
    id: "quickbooks",
    name: "QuickBooks Online",
    category: "accounting_erp_bi",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "oauth2",
    description: "Automated daily journal entries mapping challenge fee revenue, trader payout expenses, and chargebacks.",
    docsUrl: "https://developer.intuit.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify QuickBooks Chart of Accounts Mapping & OAuth Refresh",
    tags: ["accounting", "quickbooks", "erp", "ledger"],
    fields: [
      { key: "realmId", label: "Company Realm ID", type: "text", required: true },
      { key: "clientId", label: "OAuth Client ID", type: "text", required: true },
      { key: "clientSecret", label: "OAuth Client Secret", type: "secret", required: true, secret: true },
      { key: "challengeRevenueAccountId", label: "Challenge Revenue Account ID", type: "text", required: true, placeholder: "4000" },
      { key: "payoutExpenseAccountId", label: "Payout Expense Account ID", type: "text", required: true, placeholder: "5100" },
      { key: "chargebackAccountId", label: "Chargeback Reserve Account ID", type: "text", required: true, placeholder: "4900" },
    ],
  },
  {
    id: "xero",
    name: "Xero Accounting",
    category: "accounting_erp_bi",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "oauth2",
    description: "Automated multi-currency reconciliation for challenge checkouts and Wise/Riseworks payout batches.",
    docsUrl: "https://developer.xero.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Validate Xero Organization & Account Codes",
    tags: ["accounting", "xero", "erp", "ledger"],
    fields: [
      { key: "tenantId", label: "Xero Tenant ID", type: "text", required: true },
      { key: "clientId", label: "OAuth2 Client ID", type: "text", required: true },
      { key: "clientSecret", label: "OAuth2 Client Secret", type: "secret", required: true, secret: true },
      { key: "revenueAccountCode", label: "Revenue Account Code", type: "text", required: true, placeholder: "200" },
      { key: "payoutAccountCode", label: "Payout Expense Code", type: "text", required: true, placeholder: "405" },
    ],
  },
  {
    id: "netsuite",
    name: "Oracle NetSuite",
    category: "accounting_erp_bi",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    wave: 3,
    authKind: "api_key",
    description: "Enterprise multi-subsidiary ERP sync using Token-Based Authentication (TBA).",
    docsUrl: "https://docs.oracle.com/en/cloud/saas/netsuite",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify NetSuite TBA OAuth1 Handshake",
    tags: ["erp", "netsuite", "accounting"],
    fields: [
      { key: "accountId", label: "NetSuite Account ID", type: "text", required: true },
      { key: "consumerKey", label: "Consumer Key", type: "text", required: true },
      { key: "consumerSecret", label: "Consumer Secret", type: "secret", required: true, secret: true },
      { key: "tokenId", label: "Token ID", type: "text", required: true },
      { key: "tokenSecret", label: "Token Secret", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "snowflake",
    name: "Snowflake Warehouse",
    category: "accounting_erp_bi",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Hourly or daily key-pair authenticated replication of trades, orders, breaches, and payouts to Snowflake.",
    docsUrl: "https://docs.snowflake.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Test Snowflake Key-Pair Auth & Target Schema Write Access",
    tags: ["bi", "warehouse", "snowflake", "sql"],
    fields: [
      { key: "accountIdentifier", label: "Account Identifier", type: "text", required: true, placeholder: "xy12345.us-east-1" },
      { key: "warehouse", label: "Warehouse", type: "text", required: true, placeholder: "ANALYTICS_WH" },
      { key: "database", label: "Database", type: "text", required: true, placeholder: "PFAAS_PROD" },
      { key: "schema", label: "Schema", type: "text", required: true, placeholder: "PROP_EVENTS" },
      { key: "username", label: "Service Username", type: "text", required: true },
      { key: "privateKeyPem", label: "RSA Private Key (PEM)", type: "textarea", required: true, secret: true },
      { key: "syncCadence", label: "Sync Cadence", type: "select", required: true, defaultValue: "hourly", options: opt(["hourly", "daily"]) },
    ],
  },
  {
    id: "bigquery",
    name: "Google BigQuery",
    category: "accounting_erp_bi",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "Automated BigQuery dataset replication for Looker Studio executive dashboards and risk cohort modeling.",
    docsUrl: "https://cloud.google.com/bigquery/docs",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Validate BigQuery Dataset Access & Table Schema",
    tags: ["bi", "warehouse", "bigquery", "gcp"],
    fields: [
      { key: "projectId", label: "GCP Project ID", type: "text", required: true },
      { key: "datasetId", label: "Dataset ID", type: "text", required: true, placeholder: "pfaas_analytics" },
      { key: "serviceAccountJson", label: "Service Account JSON", type: "textarea", required: true, json: true, secret: true },
      { key: "syncCadence", label: "Sync Cadence", type: "select", required: true, defaultValue: "hourly", options: opt(["hourly", "daily"]) },
    ],
  },
  {
    id: "s3-sftp-export",
    name: "AWS S3 / Encrypted SFTP Drop",
    category: "accounting_erp_bi",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "growth",
    wave: 2,
    authKind: "api_key",
    description: "PGP-encrypted daily Parquet/CSV snapshots dropped into your AWS S3 bucket or compliance SFTP server.",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Write & Delete 1-Byte Probe File",
    tags: ["s3", "sftp", "export", "bi", "backup"],
    fields: [
      { key: "protocol", label: "Transport Protocol", type: "select", required: true, defaultValue: "S3", options: opt(["S3", "SFTP"]) },
      { key: "bucketOrHost", label: "S3 Bucket or SFTP Host", type: "text", required: true, placeholder: "s3://alphacapital-bi-exports" },
      { key: "prefixOrPath", label: "Prefix / Remote Path", type: "text", defaultValue: "pfaas/daily/" },
      { key: "accessKeyOrUser", label: "Access Key ID / SFTP User", type: "text", required: true },
      { key: "secretOrSshKey", label: "Secret Key / SSH Private Key", type: "textarea", required: true, secret: true },
      { key: "pgpPublicKey", label: "PGP Public Key (Optional Encryption)", type: "textarea", placeholder: "-----BEGIN PGP PUBLIC KEY BLOCK-----" },
    ],
  },

  /* ======================================================================== */
  /* Category 18: Enterprise SSO, KMS & SIEM (8 providers)                    */
  /* ======================================================================== */
  {
    id: "okta-sso",
    legacyRegistryId: "okta_kms_siem",
    name: "Okta Workforce SSO",
    category: "sso_kms_siem",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "enterprise",
    wave: 1,
    authKind: "saml_oidc",
    description: "SAML 2.0 / OIDC workforce SSO with SCIM role provisioning and enforced MFA for Prop Admin staff.",
    docsUrl: "https://developer.okta.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Okta Discovery Document & Signing Certificate",
    tags: ["sso", "okta", "saml", "oidc", "security"],
    fields: [
      { key: "issuerUrl", label: "Okta Issuer URL", type: "url", required: true, placeholder: "https://alphacapital.okta.com/oauth2/default" },
      { key: "clientId", label: "Client ID", type: "text", required: true },
      { key: "clientSecret", label: "Client Secret", type: "secret", required: true, secret: true },
      { key: "acsCallbackUrl", label: "ACS Callback URL", type: "readonly_copy" },
      { key: "enforceSsoOnly", label: "Enforce SSO-Only Staff Login", type: "boolean", defaultValue: "false" },
    ],
  },
  {
    id: "datadog-siem",
    name: "Datadog SIEM & Logs",
    category: "sso_kms_siem",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "enterprise",
    wave: 1,
    authKind: "api_key",
    description: "Stream tamper-evident admin audit logs, webhook DLQ spikes, and payout approval events to Datadog.",
    docsUrl: "https://docs.datadoghq.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Dispatch Signed Audit Log Event to Datadog Intake",
    tags: ["siem", "datadog", "logs", "security"],
    fields: [
      { key: "apiKey", label: "Datadog API Key", type: "secret", required: true, secret: true },
      { key: "site", label: "Datadog Site", type: "select", required: true, defaultValue: "datadoghq.com", options: opt(["datadoghq.com", "datadoghq.eu", "us3.datadoghq.com"]) },
      { key: "streamAuditLogs", label: "Stream Immutable Admin Audit Trail", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "entra-id",
    name: "Microsoft Entra ID (Azure AD)",
    category: "sso_kms_siem",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "saml_oidc",
    description: "Enterprise Microsoft Entra ID SAML/OIDC federation with conditional access and group-to-role mapping.",
    docsUrl: "https://learn.microsoft.com/en-us/entra/identity",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Parse SAML Metadata Certificate & Expiry Date",
    tags: ["sso", "entra", "azure", "saml"],
    fields: [
      { key: "tenantId", label: "Azure Tenant ID", type: "text", required: true },
      { key: "clientId", label: "Application (Client) ID", type: "text", required: true },
      { key: "clientSecret", label: "Client Secret", type: "secret", required: true, secret: true },
      { key: "samlMetadataXml", label: "SAML Federation Metadata XML", type: "textarea", placeholder: "<EntityDescriptor ...>" },
      { key: "acsCallbackUrl", label: "ACS Callback URL", type: "readonly_copy" },
      { key: "enforceSsoOnly", label: "Enforce SSO-Only Login", type: "boolean", defaultValue: "false" },
    ],
  },
  {
    id: "google-workspace-saml",
    name: "Google Workspace SAML",
    category: "sso_kms_siem",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "saml_oidc",
    description: "One-click staff login through Google Workspace Custom SAML 2.0 application.",
    docsUrl: "https://support.google.com/a/answer/6087519",
    supportsSandbox: false,
    supportsFailover: false,
    dryRunProbeLabel: "Validate X.509 Certificate Fingerprint",
    tags: ["sso", "google", "saml"],
    fields: [
      { key: "idpEntityId", label: "IdP Entity ID", type: "url", required: true, placeholder: "https://accounts.google.com/o/saml2?idpid=..." },
      { key: "ssoUrl", label: "SSO Redirect URL", type: "url", required: true, placeholder: "https://accounts.google.com/o/saml2/idp?idpid=..." },
      { key: "x509Certificate", label: "X.509 Signing Certificate", type: "textarea", required: true, secret: true, placeholder: "-----BEGIN CERTIFICATE-----" },
      { key: "acsCallbackUrl", label: "ACS Callback URL", type: "readonly_copy" },
    ],
  },
  {
    id: "auth0",
    name: "Auth0 Enterprise",
    category: "sso_kms_siem",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "saml_oidc",
    description: "OIDC federation with custom RBAC role claims for multi-brand prop firm operators.",
    docsUrl: "https://auth0.com/docs",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Fetch Auth0 .well-known/openid-configuration",
    tags: ["sso", "auth0", "oidc"],
    fields: [
      { key: "domain", label: "Auth0 Tenant Domain", type: "text", required: true, placeholder: "alphacapital.us.auth0.com" },
      { key: "clientId", label: "Client ID", type: "text", required: true },
      { key: "clientSecret", label: "Client Secret", type: "secret", required: true, secret: true },
      { key: "roleClaimKey", label: "RBAC Role Claim Key", type: "text", defaultValue: "https://pfaas.io/roles" },
    ],
  },
  {
    id: "splunk",
    name: "Splunk SIEM HEC",
    category: "sso_kms_siem",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "HTTP Event Collector (HEC) streaming for SOC2 audit trails, credential rotations, and risk overrides.",
    docsUrl: "https://docs.splunk.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Send Test Audit Event to Splunk HEC",
    tags: ["siem", "splunk", "hec", "audit"],
    fields: [
      { key: "hecEndpointUrl", label: "HEC Endpoint URL", type: "url", required: true, placeholder: "https://http-inputs-propfirm.splunkcloud.com/services/collector" },
      { key: "hecToken", label: "HEC Token", type: "secret", required: true, secret: true },
      { key: "indexName", label: "Target Index Name", type: "text", required: true, defaultValue: "pfaas_audit" },
      { key: "streamAuditLogs", label: "Stream All Admin Audit Logs", type: "boolean", defaultValue: "true" },
    ],
  },
  {
    id: "sentry",
    name: "Sentry Error Monitoring",
    category: "sso_kms_siem",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "Forward tenant webhook consumer exceptions and checkout integration errors to your Sentry org.",
    docsUrl: "https://docs.sentry.io",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Verify Sentry DSN Ingestion",
    tags: ["monitoring", "sentry", "errors"],
    fields: [
      { key: "dsn", label: "Project DSN", type: "url", required: true, secret: true, placeholder: "https://key@o12345.ingest.sentry.io/67890" },
      { key: "organizationSlug", label: "Organization Slug", type: "text", required: true, placeholder: "alpha-capital" },
      { key: "authToken", label: "Auth Token", type: "secret", required: true, secret: true },
    ],
  },
  {
    id: "pagerduty",
    name: "PagerDuty Incident Routing",
    category: "sso_kms_siem",
    ownershipPolicy: "pure_byok",
    minByokPlanTier: "enterprise",
    wave: 3,
    authKind: "api_key",
    description: "Trigger on-call PagerDuty escalations on bridge disconnects, webhook DLQ storms, or payout rail outages.",
    docsUrl: "https://developer.pagerduty.com",
    supportsSandbox: true,
    supportsFailover: false,
    dryRunProbeLabel: "Trigger & Auto-Resolve Test PagerDuty Incident",
    tags: ["oncall", "pagerduty", "incidents", "alerts"],
    fields: [
      { key: "routingKey", label: "Events API v2 Routing Key", type: "secret", required: true, secret: true },
      { key: "severityFilter", label: "Incident Severity Filter", type: "select", required: true, defaultValue: "critical_only", options: opt(["critical_only", "error_and_critical"]) },
    ],
  },
  ...BYOK_EXPANSION_PROVIDERS,
  ...BYOK_FRONTIER_PROVIDERS,
];

/* -------------------------------------------------------------------------- */
/* Pure Catalog Lookup, Secret Masking & Validation Helpers                   */
/* -------------------------------------------------------------------------- */

/**
 * Formats any secret key into a safe display fingerprint so raw credential
 * bodies are never persisted in audit trails, toasts, or list tables.
 * Example: "sk_live_98765432109a2f" -> "sk_live_••••9a2f"
 */
export function maskSecretFingerprint(raw: string): string {
  const clean = (raw ?? "").trim();
  if (!clean) return "••••";
  if (clean.length <= 4) return "••••";
  const tail = clean.slice(-4);
  const prefixMatch = clean.match(/^([a-zA-Z0-9]{2,8}_(?:live|test|sbox|prod)_|[a-zA-Z]{2,6}_)/);
  if (prefixMatch && clean.length >= prefixMatch[1].length + 6) {
    return `${prefixMatch[1]}••••${tail}`;
  }
  return `••••${tail}`;
}

export function generateTenantWebhookUrl(tenantId: string, providerId: string): string {
  const safeTenant = (tenantId || "alpha-capital").replace(/[^a-zA-Z0-9_-]/g, "-").toLowerCase();
  const safeProvider = (providerId || "connector").replace(/[^a-zA-Z0-9_-]/g, "-").toLowerCase();
  return `https://hooks.pfaas.io/v1/${safeTenant}/${safeProvider}`;
}

export function generateHmacSigningSecret(seed?: string): string {
  const base = seed ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  let hash = 2166136261;
  for (let i = 0; i < base.length; i += 1) {
    hash ^= base.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const partA = (hash >>> 0).toString(16).padStart(8, "0");
  const partB = Math.imul(hash ^ 0x9e3779b9, 2654435761) >>> 0;
  return `whsec_${partA}${partB.toString(16).padStart(8, "0")}`;
}

export function getCanonicalProviderById(id: string): CanonicalProviderDefinition | undefined {
  return BYOK_PROVIDER_CATALOG.find((p) => p.id === id || p.legacyRegistryId === id);
}

export function getCanonicalProvidersByCategory(
  category: IntegrationCategoryId,
): CanonicalProviderDefinition[] {
  return BYOK_PROVIDER_CATALOG.filter((p) => p.category === category);
}

export function searchCanonicalProviders(query: string): CanonicalProviderDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...BYOK_PROVIDER_CATALOG];
  return BYOK_PROVIDER_CATALOG.filter((p) => {
    const cat = INTEGRATION_CATEGORY_MAP[p.category];
    const hay = [
      p.id,
      p.legacyRegistryId ?? "",
      p.name,
      p.description,
      cat.label,
      cat.shortLabel,
      ...(p.tags ?? []),
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

export function validateProviderConfig(
  def: Pick<CanonicalProviderDefinition, "fields"> | undefined,
  values: Record<string, string>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of def?.fields ?? []) {
    if (field.type === "readonly_copy" || field.type === "boolean") continue;
    const raw = (values[field.key] ?? "").trim();
    if (field.required && !raw) {
      errors[field.key] = "This field is required.";
      continue;
    }
    if (!raw) continue;
    if (field.json) {
      try {
        JSON.parse(raw);
      } catch {
        errors[field.key] = "Must be valid JSON.";
      }
      continue;
    }
    if (field.type === "url" && !/^(https?|wss?):\/\/\S+/i.test(raw)) {
      errors[field.key] = "Must start with https://, http://, or wss://.";
      continue;
    }
    if (field.type === "number") {
      const n = Number(raw);
      if (Number.isNaN(n)) {
        errors[field.key] = "Must be a valid number.";
      } else if (field.min !== undefined && n < field.min) {
        errors[field.key] = `Must be at least ${field.min}.`;
      } else if (field.max !== undefined && n > field.max) {
        errors[field.key] = `Must be at most ${field.max}.`;
      }
    }
  }
  return errors;
}

/* -------------------------------------------------------------------------- */
/* Cross-Tab Sync Channel Helper                                              */
/* -------------------------------------------------------------------------- */

const BYOK_BROADCAST_CHANNEL = "pfaas-integrations-sync";

function makeByokSyncChannel(storageKey: string, eventName: string) {
  let version = 0;
  const listeners = new Set<() => void>();
  let wired = false;
  let bc: BroadcastChannel | null = null;

  const bump = () => {
    version += 1;
    listeners.forEach((l) => l());
  };

  const ensureWired = () => {
    if (wired || typeof window === "undefined") return;
    wired = true;
    window.addEventListener("storage", (ev) => {
      if (ev.key === storageKey) bump();
    });
    window.addEventListener(eventName, bump);
    try {
      if (typeof BroadcastChannel !== "undefined") {
        bc = new BroadcastChannel(BYOK_BROADCAST_CHANNEL);
        bc.onmessage = (ev) => {
          if (ev.data?.key === storageKey) bump();
        };
      }
    } catch {
      /* BroadcastChannel unavailable in restricted contexts */
    }
  };

  const subscribe = (listener: () => void) => {
    ensureWired();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const getVersion = () => version;

  const notify = () => {
    bump();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(eventName));
      try {
        if (!bc && typeof BroadcastChannel !== "undefined") {
          bc = new BroadcastChannel(BYOK_BROADCAST_CHANNEL);
        }
        bc?.postMessage({ key: storageKey, ts: Date.now() });
      } catch {
        /* ignore */
      }
    }
  };

  return { subscribe, getVersion, notify };
}

/* -------------------------------------------------------------------------- */
/* Tenant BYOK Entitlement Policy Store (Super Admin <-> Prop Admin)          */
/* -------------------------------------------------------------------------- */

export type TierAccessMode = "disabled" | "pool_only" | "byok_allowed" | "pool_and_byok";

export const TIER_ACCESS_LABELS: Record<TierAccessMode, string> = {
  disabled: "Disabled",
  pool_only: "Platform Pool Only",
  byok_allowed: "BYOK Allowed",
  pool_and_byok: "Pool + BYOK Failover",
};

export interface TenantByokOverride {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantTier: SaasPlanTier;
  category: IntegrationCategoryId;
  accessMode: TierAccessMode;
  reason: string;
  updatedBy: string;
  updatedAt: string;
}

export interface TenantByokEntitlementPolicy {
  tierMatrix: Record<IntegrationCategoryId, Record<SaasPlanTier, TierAccessMode>>;
  tenantOverrides: TenantByokOverride[];
  updatedAt: string;
}

export interface ResolvedCategoryAccess {
  category: IntegrationCategoryId;
  accessMode: TierAccessMode;
  canUsePool: boolean;
  canUseByok: boolean;
  isDisabled: boolean;
  isOverride: boolean;
  overrideReason?: string;
  requiredTierForByok: SaasPlanTier | null;
}

export const BYOK_ENTITLEMENT_KEY = "pfaas:byok-entitlement-policy:v1";
export const BYOK_ENTITLEMENT_EVENT = "pfaas:byok-entitlement-policy:changed";

const entitlementChannel = makeByokSyncChannel(BYOK_ENTITLEMENT_KEY, BYOK_ENTITLEMENT_EVENT);

function buildDefaultTierMatrix(): Record<IntegrationCategoryId, Record<SaasPlanTier, TierAccessMode>> {
  return {
    transactional_email: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    sms_whatsapp_push: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    payment_gateways_apms: { starter: "pool_only", growth: "pool_and_byok", enterprise: "pool_and_byok" },
    payout_rails_treasury: { starter: "pool_only", growth: "pool_and_byok", enterprise: "pool_and_byok" },
    kyc_kyb_aml: { starter: "pool_only", growth: "pool_and_byok", enterprise: "pool_and_byok" },
    crypto_kyt: { starter: "disabled", growth: "pool_only", enterprise: "pool_and_byok" },
    trading_platforms: { starter: "pool_only", growth: "pool_only", enterprise: "pool_and_byok" },
    market_data_news: { starter: "pool_only", growth: "pool_and_byok", enterprise: "pool_and_byok" },
    esign_tax: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    helpdesk_live_chat: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    fraud_chargeback: { starter: "pool_only", growth: "pool_and_byok", enterprise: "pool_and_byok" },
    affiliate_tracking: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    reviews_social_proof: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    community_bots: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    ads_analytics: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    crm_automation: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    accounting_erp_bi: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
    sso_kms_siem: { starter: "disabled", growth: "disabled", enterprise: "byok_allowed" },
    ai_support_voice: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
    dns_waf_links: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    cloud_storage_media: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    trader_lms_coaching: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    storefronts_subscriptions: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    journaling_copy_trading: { starter: "pool_only", growth: "pool_and_byok", enterprise: "pool_and_byok" },
    gamification_referrals: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    privacy_sanctions_compliance: { starter: "disabled", growth: "pool_only", enterprise: "pool_and_byok" },
    telephony_video_interviews: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
    localization_fx_rates: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    prime_liquidity_abook: { starter: "disabled", growth: "pool_only", enterprise: "pool_and_byok" },
    mobile_attribution_iap: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
    creators_payout_cards: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    surveys_nps_heatmaps: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    corporate_treasury_etl: { starter: "disabled", growth: "disabled", enterprise: "pool_and_byok" },
    status_pages_uptime: { starter: "byok_allowed", growth: "byok_allowed", enterprise: "byok_allowed" },
    internal_ops_wikis: { starter: "disabled", growth: "byok_allowed", enterprise: "byok_allowed" },
  };
}

export const DEFAULT_BYOK_ENTITLEMENT_POLICY: TenantByokEntitlementPolicy = {
  tierMatrix: buildDefaultTierMatrix(),
  tenantOverrides: [
    {
      id: "ovr-1",
      tenantId: "alpha-capital",
      tenantName: "Alpha Capital",
      tenantTier: "growth",
      category: "crypto_kyt",
      accessMode: "pool_and_byok",
      reason: "Approved enterprise compliance pilot for Chainalysis KYT",
      updatedBy: "Elena Vance (Super Admin)",
      updatedAt: "2026-12-20T14:20:00Z",
    },
    {
      id: "ovr-2",
      tenantId: "apex-funded",
      tenantName: "Apex Funded Markets",
      tenantTier: "starter",
      category: "payment_gateways_apms",
      accessMode: "pool_and_byok",
      reason: "Direct NMI high-risk MID exception granted by Risk Committee",
      updatedBy: "Elena Vance (Super Admin)",
      updatedAt: "2026-12-21T09:15:00Z",
    },
  ],
  updatedAt: "2026-12-22T00:00:00Z",
};

let memoryEntitlementPolicy: TenantByokEntitlementPolicy | null = null;

export function readByokEntitlementPolicy(): TenantByokEntitlementPolicy {
  if (typeof window === "undefined") {
    return memoryEntitlementPolicy ?? DEFAULT_BYOK_ENTITLEMENT_POLICY;
  }
  try {
    const raw = window.localStorage.getItem(BYOK_ENTITLEMENT_KEY);
    if (!raw) return DEFAULT_BYOK_ENTITLEMENT_POLICY;
    const parsed = JSON.parse(raw) as Partial<TenantByokEntitlementPolicy>;
    return {
      tierMatrix: {
        ...buildDefaultTierMatrix(),
        ...(parsed.tierMatrix ?? {}),
      },
      tenantOverrides: Array.isArray(parsed.tenantOverrides)
        ? parsed.tenantOverrides
        : DEFAULT_BYOK_ENTITLEMENT_POLICY.tenantOverrides,
      updatedAt: parsed.updatedAt ?? DEFAULT_BYOK_ENTITLEMENT_POLICY.updatedAt,
    };
  } catch {
    return DEFAULT_BYOK_ENTITLEMENT_POLICY;
  }
}

export function writeByokEntitlementPolicy(next: TenantByokEntitlementPolicy): void {
  memoryEntitlementPolicy = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BYOK_ENTITLEMENT_KEY, JSON.stringify(next));
    } catch {
      /* ignore storage quota */
    }
  }
  entitlementChannel.notify();
}

export function updateTierByokPolicy(
  category: IntegrationCategoryId,
  tier: SaasPlanTier,
  accessMode: TierAccessMode,
): TenantByokEntitlementPolicy {
  const current = readByokEntitlementPolicy();
  const next: TenantByokEntitlementPolicy = {
    ...current,
    tierMatrix: {
      ...current.tierMatrix,
      [category]: {
        ...current.tierMatrix[category],
        [tier]: accessMode,
      },
    },
    updatedAt: new Date().toISOString(),
  };
  writeByokEntitlementPolicy(next);
  return next;
}

export function setTenantByokOverride(
  override: Omit<TenantByokOverride, "id" | "updatedAt">,
): TenantByokEntitlementPolicy {
  const current = readByokEntitlementPolicy();
  const existingIdx = current.tenantOverrides.findIndex(
    (o) => o.tenantId === override.tenantId && o.category === override.category,
  );
  const record: TenantByokOverride = {
    ...override,
    id: existingIdx >= 0 ? current.tenantOverrides[existingIdx].id : `ovr-${Date.now().toString(36)}`,
    updatedAt: new Date().toISOString(),
  };
  const nextOverrides =
    existingIdx >= 0
      ? current.tenantOverrides.map((o, i) => (i === existingIdx ? record : o))
      : [record, ...current.tenantOverrides];
  const next: TenantByokEntitlementPolicy = {
    ...current,
    tenantOverrides: nextOverrides,
    updatedAt: new Date().toISOString(),
  };
  writeByokEntitlementPolicy(next);
  return next;
}

export function removeTenantByokOverride(overrideId: string): TenantByokEntitlementPolicy {
  const current = readByokEntitlementPolicy();
  const next: TenantByokEntitlementPolicy = {
    ...current,
    tenantOverrides: current.tenantOverrides.filter((o) => o.id !== overrideId),
    updatedAt: new Date().toISOString(),
  };
  writeByokEntitlementPolicy(next);
  return next;
}

export function resolveTenantCategoryAccess(
  policy: TenantByokEntitlementPolicy,
  tenantId: string,
  tier: SaasPlanTier,
  category: IntegrationCategoryId,
): ResolvedCategoryAccess {
  const override = policy.tenantOverrides.find(
    (o) => o.tenantId === tenantId && o.category === category,
  );
  const accessMode: TierAccessMode = override
    ? override.accessMode
    : policy.tierMatrix[category]?.[tier] ?? "pool_only";

  const canUsePool = accessMode === "pool_only" || accessMode === "pool_and_byok";
  const canUseByok = accessMode === "byok_allowed" || accessMode === "pool_and_byok";
  const isDisabled = accessMode === "disabled";

  let requiredTierForByok: SaasPlanTier | null = null;
  if (!canUseByok) {
    const row = policy.tierMatrix[category];
    if (row?.starter === "byok_allowed" || row?.starter === "pool_and_byok") {
      requiredTierForByok = "starter";
    } else if (row?.growth === "byok_allowed" || row?.growth === "pool_and_byok") {
      requiredTierForByok = "growth";
    } else if (row?.enterprise === "byok_allowed" || row?.enterprise === "pool_and_byok") {
      requiredTierForByok = "enterprise";
    }
  }

  return {
    category,
    accessMode,
    canUsePool,
    canUseByok,
    isDisabled,
    isOverride: Boolean(override),
    overrideReason: override?.reason,
    requiredTierForByok,
  };
}

export const subscribeByokEntitlements = entitlementChannel.subscribe;
export const getByokEntitlementsVersion = entitlementChannel.getVersion;

export function resetByokEntitlementPolicyForTests(): void {
  memoryEntitlementPolicy = null;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(BYOK_ENTITLEMENT_KEY);
    } catch {
      /* ignore */
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Category Failover Chains Store                                             */
/* -------------------------------------------------------------------------- */

export type FailoverChainsMap = Partial<Record<IntegrationCategoryId, string[]>>;

export const BYOK_FAILOVER_KEY = "pfaas:byok-failover-chains:v1";
export const BYOK_FAILOVER_EVENT = "pfaas:byok-failover-chains:changed";
const failoverChannel = makeByokSyncChannel(BYOK_FAILOVER_KEY, BYOK_FAILOVER_EVENT);

export const DEFAULT_FAILOVER_CHAINS: FailoverChainsMap = {
  transactional_email: ["postmark", "resend", "aws-ses"],
  sms_whatsapp_push: ["meta-whatsapp", "twilio-sms-wa", "vonage"],
  payment_gateways_apms: ["bridgerpay", "nmi", "stripe"],
  payout_rails_treasury: ["riseworks", "wise", "confirmo"],
  kyc_kyb_aml: ["sumsub", "veriff", "persona"],
  crypto_kyt: ["chainalysis-kyt", "trm-labs"],
  market_data_news: ["trading-economics", "forexfactory-mql5"],
  esign_tax: ["docusign", "dropbox-sign"],
  fraud_chargeback: ["seon", "maxmind", "sift"],
  ai_support_voice: ["openai-api", "anthropic-claude", "google-gemini-api"],
  dns_waf_links: ["cloudflare-dns-waf", "aws-route53", "fastly-cdn"],
  cloud_storage_media: ["cloudflare-r2", "google-cloud-storage", "backblaze-b2-wasabi"],
  privacy_sanctions_compliance: ["dow-jones-risk", "lexisnexis-bridger"],
  telephony_video_interviews: ["daily-livekit", "whereby-embedded"],
  localization_fx_rates: ["open-exchange-fixer", "currencylayer-xe"],
  prime_liquidity_abook: ["onezero-ecosystem", "primexm-xcore", "centroid24-bridge"],
  corporate_treasury_etl: ["currencycloud-convera", "modern-treasury"],
  status_pages_uptime: ["atlassian-statuspage", "better-stack-uptime"],
};

let memoryFailoverChains: FailoverChainsMap | null = null;

export function readFailoverChains(): FailoverChainsMap {
  if (typeof window === "undefined") {
    return memoryFailoverChains ?? DEFAULT_FAILOVER_CHAINS;
  }
  try {
    const raw = window.localStorage.getItem(BYOK_FAILOVER_KEY);
    if (!raw) return DEFAULT_FAILOVER_CHAINS;
    return { ...DEFAULT_FAILOVER_CHAINS, ...(JSON.parse(raw) as FailoverChainsMap) };
  } catch {
    return DEFAULT_FAILOVER_CHAINS;
  }
}

export function setCategoryFailoverOrder(
  category: IntegrationCategoryId,
  orderedProviderIds: string[],
): FailoverChainsMap {
  const unique = Array.from(new Set(orderedProviderIds));
  const next: FailoverChainsMap = {
    ...readFailoverChains(),
    [category]: unique,
  };
  memoryFailoverChains = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BYOK_FAILOVER_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  failoverChannel.notify();
  return next;
}

export const subscribeFailoverChains = failoverChannel.subscribe;
export const getFailoverChainsVersion = failoverChannel.getVersion;

/* -------------------------------------------------------------------------- */
/* Master Pooled Credential Vault (Platform Super Admin)                      */
/* -------------------------------------------------------------------------- */

export interface MasterVaultRecord {
  providerId: string;
  fingerprint: string;
  graceFingerprint?: string;
  lastRotatedAt: string;
  rotatedBy: string;
  circuitBreakerTripped: boolean;
  status: "operational" | "degraded" | "down";
  latencyMs: number;
  errorRatePct: number;
  tenantsUsingPool: number;
  tenantsUsingByok: number;
}

export const BYOK_MASTER_VAULT_KEY = "pfaas:byok-master-vault:v1";
export const BYOK_MASTER_VAULT_EVENT = "pfaas:byok-master-vault:changed";
const masterVaultChannel = makeByokSyncChannel(BYOK_MASTER_VAULT_KEY, BYOK_MASTER_VAULT_EVENT);

function buildDefaultMasterVault(): Record<string, MasterVaultRecord> {
  const map: Record<string, MasterVaultRecord> = {};
  const pooledProviders = BYOK_PROVIDER_CATALOG.filter(
    (p) => p.ownershipPolicy === "hybrid_pool_or_byok" || p.ownershipPolicy === "platform_brokered",
  );
  pooledProviders.forEach((p, idx) => {
    const tail = ((idx * 4099 + 0x1a2b) & 0xffff).toString(16).toUpperCase().padStart(4, "0");
    map[p.id] = {
      providerId: p.id,
      fingerprint: `pk_pool_••••${tail}`,
      lastRotatedAt: new Date(Date.now() - (idx % 45 + 3) * 86_400_000).toISOString(),
      rotatedBy: "Elena Vance",
      circuitBreakerTripped: false,
      status: idx === 5 || idx === 17 ? "degraded" : "operational",
      latencyMs: 92 + ((idx * 47) % 340),
      errorRatePct: idx === 5 ? 2.4 : idx === 17 ? 1.8 : Number(((idx % 5) * 0.08).toFixed(2)),
      tenantsUsingPool: 6 + ((idx * 7) % 34),
      tenantsUsingByok: 2 + ((idx * 5) % 19),
    };
  });
  return map;
}

let memoryMasterVault: Record<string, MasterVaultRecord> | null = null;

export function readMasterVaultMap(): Record<string, MasterVaultRecord> {
  if (typeof window === "undefined") {
    return memoryMasterVault ?? buildDefaultMasterVault();
  }
  try {
    const raw = window.localStorage.getItem(BYOK_MASTER_VAULT_KEY);
    if (!raw) return buildDefaultMasterVault();
    return { ...buildDefaultMasterVault(), ...(JSON.parse(raw) as Record<string, MasterVaultRecord>) };
  } catch {
    return buildDefaultMasterVault();
  }
}

export function rotateMasterVaultKey(
  providerId: string,
  newRawSecret: string,
  actorName: string,
  dualKeyGraceHours: number,
): MasterVaultRecord {
  const current = readMasterVaultMap();
  const existing = current[providerId] ?? {
    providerId,
    fingerprint: "••••0000",
    lastRotatedAt: new Date().toISOString(),
    rotatedBy: actorName,
    circuitBreakerTripped: false,
    status: "operational" as const,
    latencyMs: 140,
    errorRatePct: 0.1,
    tenantsUsingPool: 12,
    tenantsUsingByok: 5,
  };
  const updated: MasterVaultRecord = {
    ...existing,
    graceFingerprint: dualKeyGraceHours > 0 ? existing.fingerprint : undefined,
    fingerprint: maskSecretFingerprint(newRawSecret),
    lastRotatedAt: new Date().toISOString(),
    rotatedBy: actorName,
    status: existing.circuitBreakerTripped ? "down" : "operational",
  };
  const next = { ...current, [providerId]: updated };
  memoryMasterVault = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BYOK_MASTER_VAULT_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  masterVaultChannel.notify();
  return updated;
}

export function toggleMasterCircuitBreaker(
  providerId: string,
  tripped: boolean,
  actorName: string,
): MasterVaultRecord {
  const current = readMasterVaultMap();
  const existing = current[providerId] ?? {
    providerId,
    fingerprint: "••••0000",
    lastRotatedAt: new Date().toISOString(),
    rotatedBy: actorName,
    circuitBreakerTripped: false,
    status: "operational" as const,
    latencyMs: 140,
    errorRatePct: 0.1,
    tenantsUsingPool: 12,
    tenantsUsingByok: 5,
  };
  const updated: MasterVaultRecord = {
    ...existing,
    circuitBreakerTripped: tripped,
    status: tripped ? "down" : "operational",
    rotatedBy: actorName,
  };
  const next = { ...current, [providerId]: updated };
  memoryMasterVault = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BYOK_MASTER_VAULT_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  masterVaultChannel.notify();
  return updated;
}

export const subscribeMasterVault = masterVaultChannel.subscribe;
export const getMasterVaultVersion = masterVaultChannel.getVersion;

/* -------------------------------------------------------------------------- */
/* Fleet BYOK Adoption & Degraded Connector Telemetry (Super Admin)           */
/* -------------------------------------------------------------------------- */

export interface FleetTenantConnectorIssue {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantTier: SaasPlanTier;
  providerId: string;
  providerName: string;
  category: IntegrationCategoryId;
  ownershipMode: "platform_pool" | "tenant_byok";
  status: "degraded" | "error";
  errorCode: string;
  errorSummary: string;
  dlqCount: number;
  failoverActive: boolean;
  failoverTargetName?: string;
  lastIncidentAt: string;
  notifiedAt?: string;
}

export const FLEET_BYOK_TELEMETRY_KEY = "pfaas:fleet-byok-telemetry:v1";
export const FLEET_BYOK_TELEMETRY_EVENT = "pfaas:fleet-byok-telemetry:changed";
const fleetTelemetryChannel = makeByokSyncChannel(
  FLEET_BYOK_TELEMETRY_KEY,
  FLEET_BYOK_TELEMETRY_EVENT,
);

export const DEFAULT_FLEET_BYOK_ISSUES: FleetTenantConnectorIssue[] = [
  {
    id: "flt-1",
    tenantId: "alpha-capital",
    tenantName: "Alpha Capital",
    tenantTier: "growth",
    providerId: "meta-pixel",
    providerName: "Meta Pixel & Conversions API",
    category: "ads_analytics",
    ownershipMode: "tenant_byok",
    status: "degraded",
    errorCode: "HTTP_429_RATE_LIMIT",
    errorSummary: "Meta Graph API rate limit hit; 14 events queued in DLQ with backoff.",
    dlqCount: 14,
    failoverActive: false,
    lastIncidentAt: "2026-12-23T19:40:00Z",
  },
  {
    id: "flt-2",
    tenantId: "alpha-capital",
    tenantName: "Alpha Capital",
    tenantTier: "growth",
    providerId: "hubspot",
    providerName: "HubSpot CRM",
    category: "crm_automation",
    ownershipMode: "tenant_byok",
    status: "error",
    errorCode: "OAUTH_INVALID_GRANT",
    errorSummary: "Tenant OAuth refresh token expired; CRM sync paused until re-authorized.",
    dlqCount: 38,
    failoverActive: false,
    lastIncidentAt: "2026-12-23T20:15:00Z",
  },
  {
    id: "flt-3",
    tenantId: "apex-funded",
    tenantName: "Apex Funded Markets",
    tenantTier: "enterprise",
    providerId: "nmi",
    providerName: "NMI High-Risk Gateway",
    category: "payment_gateways_apms",
    ownershipMode: "tenant_byok",
    status: "degraded",
    errorCode: "MID_SOFT_DECLINE_SPIKE",
    errorSummary: "Soft decline ratio crossed 11.4%; checkout cascade routed to Stripe fallback.",
    dlqCount: 3,
    failoverActive: true,
    failoverTargetName: "Stripe",
    lastIncidentAt: "2026-12-23T21:05:00Z",
  },
  {
    id: "flt-4",
    tenantId: "nordic-prop",
    tenantName: "Nordic Prop Desk",
    tenantTier: "enterprise",
    providerId: "resend",
    providerName: "Resend",
    category: "transactional_email",
    ownershipMode: "tenant_byok",
    status: "error",
    errorCode: "DKIM_DNS_MISMATCH",
    errorSummary: "Tenant DNS CNAME changed; outbound breach emails automatically failed over to AWS SES.",
    dlqCount: 9,
    failoverActive: true,
    failoverTargetName: "AWS SES",
    lastIncidentAt: "2026-12-23T21:30:00Z",
  },
  {
    id: "flt-5",
    tenantId: "solaris-trading",
    tenantName: "Solaris Trading Group",
    tenantTier: "growth",
    providerId: "zendesk",
    providerName: "Zendesk Support & Messaging",
    category: "helpdesk_live_chat",
    ownershipMode: "tenant_byok",
    status: "degraded",
    errorCode: "JWT_CLOCK_SKEW",
    errorSummary: "Sidebar context webhook returned HTTP 401 on 6% of ticket opens.",
    dlqCount: 5,
    failoverActive: false,
    lastIncidentAt: "2026-12-23T22:10:00Z",
  },
  {
    id: "flt-6",
    tenantId: "alpha-capital",
    tenantName: "Alpha Capital",
    tenantTier: "growth",
    providerId: "openai-api",
    providerName: "OpenAI API (GPT-4o / Assistants)",
    category: "ai_support_voice",
    ownershipMode: "tenant_byok",
    status: "degraded",
    errorCode: "TOKEN_BUDGET_90PCT",
    errorSummary: "Tenant approaching 90% of configured monthly LLM token budget ($450 / $500).",
    dlqCount: 0,
    failoverActive: true,
    failoverTargetName: "Anthropic Claude API",
    lastIncidentAt: "2026-12-23T22:45:00Z",
  },
  {
    id: "flt-7",
    tenantId: "apex-funded",
    tenantName: "Apex Funded Markets",
    tenantTier: "enterprise",
    providerId: "cloudflare-dns-waf",
    providerName: "Cloudflare DNS, Edge WAF & Turnstile",
    category: "dns_waf_links",
    ownershipMode: "tenant_byok",
    status: "degraded",
    errorCode: "SSL_DCV_PENDING",
    errorSummary: "Custom hostname SSL DCV pending CNAME verification for app.apexfunding.io.",
    dlqCount: 2,
    failoverActive: false,
    lastIncidentAt: "2026-12-23T23:05:00Z",
  },
  {
    id: "flt-8",
    tenantId: "nordic-prop",
    tenantName: "Nordic Prop Desk",
    tenantTier: "enterprise",
    providerId: "onezero-ecosystem",
    providerName: "oneZero EcoSystem Hub",
    category: "prime_liquidity_abook",
    ownershipMode: "platform_pool",
    status: "degraded",
    errorCode: "FIX_HEARTBEAT_LATENCY",
    errorSummary: "LD4 A-Book FIX quote latency crossed 180ms; STP router failed over to PrimeXM XCore.",
    dlqCount: 1,
    failoverActive: true,
    failoverTargetName: "PrimeXM XCore Bridge",
    lastIncidentAt: "2026-12-23T23:22:00Z",
  },
  {
    id: "flt-9",
    tenantId: "solaris-trading",
    tenantName: "Solaris Trading Group",
    tenantTier: "growth",
    providerId: "atlassian-statuspage",
    providerName: "Atlassian Statuspage",
    category: "status_pages_uptime",
    ownershipMode: "tenant_byok",
    status: "degraded",
    errorCode: "COMPONENT_SYNC_429",
    errorSummary: "Volatility-spike incident burst hit Statuspage rate limit; mirrored to Better Stack backup.",
    dlqCount: 4,
    failoverActive: true,
    failoverTargetName: "Better Stack (Better Uptime)",
    lastIncidentAt: "2026-12-23T23:40:00Z",
  },
];

let memoryFleetIssues: FleetTenantConnectorIssue[] | null = null;

export function readFleetByokIssues(): FleetTenantConnectorIssue[] {
  if (typeof window === "undefined") {
    return memoryFleetIssues ?? DEFAULT_FLEET_BYOK_ISSUES;
  }
  try {
    const raw = window.localStorage.getItem(FLEET_BYOK_TELEMETRY_KEY);
    if (!raw) return DEFAULT_FLEET_BYOK_ISSUES;
    const parsed = JSON.parse(raw) as FleetTenantConnectorIssue[];
    return Array.isArray(parsed) ? parsed : DEFAULT_FLEET_BYOK_ISSUES;
  } catch {
    return DEFAULT_FLEET_BYOK_ISSUES;
  }
}

export function notifyTenantAdminOfIssue(issueId: string): FleetTenantConnectorIssue[] {
  const next = readFleetByokIssues().map((item) =>
    item.id === issueId ? { ...item, notifiedAt: new Date().toISOString() } : item,
  );
  memoryFleetIssues = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(FLEET_BYOK_TELEMETRY_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  fleetTelemetryChannel.notify();
  return next;
}

export const subscribeFleetByokTelemetry = fleetTelemetryChannel.subscribe;
export const getFleetByokTelemetryVersion = fleetTelemetryChannel.getVersion;

export interface FleetByokAdoptionSummary {
  totalActiveConnectors: number;
  poolCount: number;
  byokCount: number;
  byokSharePct: number;
  webhookSuccessRatePct: number;
  openDlqItems: number;
  categoryBreakdown: Array<{
    categoryId: IntegrationCategoryId;
    label: string;
    shortLabel: string;
    providerCount: number;
    poolTenants: number;
    byokTenants: number;
  }>;
}

export function computeFleetByokSummary(issues: FleetTenantConnectorIssue[]): FleetByokAdoptionSummary {
  const categoryBreakdown = INTEGRATION_CATEGORIES.map((cat, idx) => {
    const providerCount = BYOK_PROVIDER_CATALOG.filter((p) => p.category === cat.id).length;
    const poolTenants =
      cat.ownershipPolicy === "pure_byok" ? 0 : 14 + ((idx * 5) % 24);
    const byokTenants =
      cat.ownershipPolicy === "platform_brokered" ? 4 + (idx % 7) : 11 + ((idx * 7) % 31);
    return {
      categoryId: cat.id,
      label: cat.label,
      shortLabel: cat.shortLabel,
      providerCount,
      poolTenants,
      byokTenants,
    };
  });
  const poolCount = categoryBreakdown.reduce((s, r) => s + r.poolTenants, 0);
  const byokCount = categoryBreakdown.reduce((s, r) => s + r.byokTenants, 0);
  const totalActiveConnectors = poolCount + byokCount;
  const openDlqItems = issues.reduce((s, i) => s + i.dlqCount, 0);
  return {
    totalActiveConnectors,
    poolCount,
    byokCount,
    byokSharePct: totalActiveConnectors > 0 ? Math.round((byokCount / totalActiveConnectors) * 100) : 0,
    webhookSuccessRatePct: Number((99.84 - Math.min(1.5, openDlqItems * 0.004)).toFixed(2)),
    openDlqItems,
    categoryBreakdown,
  };
}

/* -------------------------------------------------------------------------- */
/* Cross-App Tenant Delegated Connector Store (Super Admin <-> Prop Admin)    */
/* -------------------------------------------------------------------------- */

export const TENANT_DELEGATED_CONNECTORS_KEY = "pfaas:tenant-delegated-connectors:v1";
export const TENANT_DELEGATED_CONNECTORS_EVENT = "tenant-delegated-connectors";

export interface TenantDelegatedConnectorConfig {
  id: string;
  tenantId: string;
  tenantName: string;
  providerId: string;
  category: IntegrationCategoryId;
  ownershipMode: "platform_pool" | "tenant_byok";
  environment: "sandbox" | "live";
  /** Sanitized config map — secret fields store non-reversible fingerprints only. */
  config: Record<string, string>;
  webhookSecretFingerprint?: string;
  configuredBy: "platform_super_admin" | "tenant_admin";
  configuredByName: string;
  dryRunPassed: boolean;
  dryRunLatencyMs?: number;
  status: "connected" | "disconnected";
  updatedAt: string;
}

const delegatedConnectorsChannel = makeByokSyncChannel(
  TENANT_DELEGATED_CONNECTORS_KEY,
  TENANT_DELEGATED_CONNECTORS_EVENT,
);

let memoryDelegatedConnectors: TenantDelegatedConnectorConfig[] | null = null;

function sanitizeDelegatedConfig(
  providerId: string,
  config: Record<string, string>,
): Record<string, string> {
  const def = getCanonicalProviderById(providerId);
  const out: Record<string, string> = { ...config };
  if (!def) return out;
  for (const field of def.fields) {
    if (!field.secret && field.type !== "secret") continue;
    const raw = out[field.key];
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (field.json) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (
          parsed &&
          typeof parsed === "object" &&
          !Array.isArray(parsed) &&
          Object.keys(parsed as Record<string, unknown>).length === 1 &&
          typeof (parsed as Record<string, unknown>).masked === "string" &&
          ((parsed as Record<string, unknown>).masked as string).includes("••••")
        ) {
          out[field.key] = trimmed;
          continue;
        }
      } catch {
        // Fall through to mask raw/invalid string safely.
      }
      out[field.key] = JSON.stringify({ masked: maskSecretFingerprint(trimmed) });
    } else if (trimmed.includes("••••")) {
      out[field.key] = trimmed;
    } else {
      out[field.key] = maskSecretFingerprint(trimmed);
    }
  }
  return out;
}

export function readTenantDelegatedConnectors(): TenantDelegatedConnectorConfig[] {
  if (typeof window === "undefined") {
    return memoryDelegatedConnectors ?? [];
  }
  try {
    const raw = window.localStorage.getItem(TENANT_DELEGATED_CONNECTORS_KEY);
    if (!raw) return memoryDelegatedConnectors ?? [];
    const parsed = JSON.parse(raw) as TenantDelegatedConnectorConfig[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return memoryDelegatedConnectors ?? [];
  }
}

function writeTenantDelegatedConnectors(next: TenantDelegatedConnectorConfig[]): void {
  memoryDelegatedConnectors = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(TENANT_DELEGATED_CONNECTORS_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
  }
  delegatedConnectorsChannel.notify();
}

export function readTenantDelegatedConnectorsForTenant(
  tenantId: string,
  tenantSlug?: string,
): TenantDelegatedConnectorConfig[] {
  const targets = new Set(
    [tenantId, tenantSlug]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase()),
  );
  if (targets.size === 0) return [];
  return readTenantDelegatedConnectors().filter((item) => {
    const itemId = item.tenantId.trim().toLowerCase();
    const itemName = item.tenantName.trim().toLowerCase();
    return targets.has(itemId) || targets.has(itemName);
  });
}

export function upsertTenantDelegatedConnector(
  input: Omit<TenantDelegatedConnectorConfig, "id" | "updatedAt">,
): TenantDelegatedConnectorConfig {
  const canonical = getCanonicalProviderById(input.providerId);
  const providerId = canonical?.legacyRegistryId ?? canonical?.id ?? input.providerId;
  const id = `${input.tenantId}:${providerId}`;
  const entry: TenantDelegatedConnectorConfig = {
    ...input,
    id,
    providerId,
    config: sanitizeDelegatedConfig(providerId, input.config),
    updatedAt: new Date().toISOString(),
  };
  const current = readTenantDelegatedConnectors();
  const exists = current.some(
    (c) =>
      c.id === id ||
      (c.tenantId === input.tenantId &&
        (c.providerId === input.providerId || c.providerId === providerId)),
  );
  const next = exists
    ? current.map((c) =>
        c.id === id ||
        (c.tenantId === input.tenantId &&
          (c.providerId === input.providerId || c.providerId === providerId))
          ? entry
          : c,
      )
    : [entry, ...current];
  writeTenantDelegatedConnectors(next);
  return entry;
}

export function removeTenantDelegatedConnector(
  tenantId: string,
  providerId: string,
): void {
  const canonical = getCanonicalProviderById(providerId);
  const resolvedId = canonical?.legacyRegistryId ?? canonical?.id ?? providerId;
  const next = readTenantDelegatedConnectors().filter(
    (c) =>
      !(
        c.tenantId === tenantId &&
        (c.providerId === providerId || c.providerId === resolvedId)
      ),
  );
  writeTenantDelegatedConnectors(next);
}

export function resetTenantDelegatedConnectorsForTests(): void {
  memoryDelegatedConnectors = [];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(TENANT_DELEGATED_CONNECTORS_KEY);
    } catch {
      /* ignore */
    }
  }
}

export const subscribeTenantDelegatedConnectors = delegatedConnectorsChannel.subscribe;
export const getTenantDelegatedConnectorsVersion = delegatedConnectorsChannel.getVersion;

export function buildTenantConnectorSetupUrl(
  propAdminBaseUrl: string,
  tenantSlug: string,
  providerId: string,
): string {
  const base = (propAdminBaseUrl || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}/?view=marketing-integrations&connect=${encodeURIComponent(providerId)}&tenant=${encodeURIComponent(tenantSlug)}`;
}
