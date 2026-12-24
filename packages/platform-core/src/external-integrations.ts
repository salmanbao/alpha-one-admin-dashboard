/**
 * PFaaS External Integrations — Two-Tier Control Plane (Platform Shared Pool vs. Tenant BYOK)
 *
 * Implements the 10-domain integration architecture across Platform Admin, Prop Firm Admin,
 * and Trader Portal:
 *  1. KYC, KYB & AML Screening (Sumsub, Veriff, Persona, ComplyAdvantage)
 *  2. Trader Payout Rails & Treasury (Riseworks / Rise, Wise, Confirmo, NOWPayments, Match2Pay)
 *  3. Checkout PSPs & Smart Cascading (BridgerPay, Praxis, Checkout.com, Stripe, Nuvei)
 *  4. Chargeback RDR & Pre-Checkout Fraud (Ethoca, Verifi RDR, SEON, Fingerprint)
 *  5. Trading Platforms, Bridges & Futures Feeds (MT5, TradeLocker, cTrader, Rithmic, Tradovate)
 *  6. Contract E-Sign & Tax Filing (DocuSign, PandaDoc, Track1099)
 *  7. Transactional Email, SMS, WhatsApp & Push (Postmark, Resend, SendGrid, Twilio, Meta WA)
 *  8. CRM, Support Desk & Community Bots (Intercom, Zendesk, HubSpot, Klaviyo, Discord, Telegram)
 *  9. Affiliate Attribution & Ad CAPI (Tracknow, Everflow, Meta CAPI, Google Enhanced Conv.)
 * 10. Enterprise SSO, KMS Vault & SIEM (Okta, Microsoft Entra ID, AWS KMS, Datadog SIEM)
 */

import { computeSaltedAuditHash } from "./audit-workflows";

/* -------------------------------------------------------------------------- */
/* Synced Channel Helper                                                      */
/* -------------------------------------------------------------------------- */

function makeIntegrationChannel(storageKey: string, eventName: string) {
  let version = 0;
  const listeners = new Set<() => void>();
  let bound = false;
  let bc: BroadcastChannel | null = null;

  function bump() {
    version += 1;
    listeners.forEach((fn) => fn());
  }

  function notify() {
    bump();
    if (typeof window !== "undefined") {
      try {
        window.dispatchEvent(new CustomEvent(eventName));
      } catch {
        // ignore
      }
      try {
        if (!bc && typeof BroadcastChannel !== "undefined") {
          bc = new BroadcastChannel("pfaas-integrations-sync");
        }
        bc?.postMessage({ key: storageKey, ts: Date.now() });
      } catch {
        // ignore
      }
    }
  }

  function bind() {
    if (bound || typeof window === "undefined") return;
    bound = true;
    window.addEventListener("storage", (e) => {
      if (e.key === storageKey || e.key === null) bump();
    });
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("pfaas-integrations-sync");
        bc.onmessage = (msg) => {
          if (msg.data?.key === storageKey) bump();
        };
      } catch {
        // ignore
      }
    }
  }

  return {
    subscribe(fn: () => void): () => void {
      bind();
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    getVersion(): number {
      return version;
    },
    notify,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. 10-Domain External Integration Catalog & Pool vs. BYOK Control Plane    */
/* -------------------------------------------------------------------------- */

export type IntegrationDomainId =
  | "kyc_aml"
  | "payout_rails"
  | "checkout_psp"
  | "chargeback_rdr"
  | "trading_bridges"
  | "esign_tax"
  | "comms_channels"
  | "crm_community"
  | "attribution_capi"
  | "sso_vault_siem";

export type OwnershipMode = "platform_pool" | "tenant_byok";

export interface IntegrationDomainMeta {
  id: IntegrationDomainId;
  order: number;
  label: string;
  shortLabel: string;
  supportsPool: boolean;
  supportsByok: boolean;
  description: string;
}

export const INTEGRATION_DOMAINS: IntegrationDomainMeta[] = [
  {
    id: "kyc_aml",
    order: 1,
    label: "KYC, KYB & AML Screening",
    shortLabel: "KYC / AML",
    supportsPool: true,
    supportsByok: true,
    description: "Identity liveness, PoA verification, UBO KYB, and sanctions screening with geo waterfall.",
  },
  {
    id: "payout_rails",
    order: 2,
    label: "Trader Payout Rails & Treasury",
    shortLabel: "Payout Rails",
    supportsPool: true,
    supportsByok: true,
    description: "Riseworks payroll, Wise, and stablecoin disbursement rails with prefunded escrow balance.",
  },
  {
    id: "checkout_psp",
    order: 3,
    label: "Checkout PSPs & Smart Cascading",
    shortLabel: "Checkout PSPs",
    supportsPool: true,
    supportsByok: true,
    description: "Multi-MID card orchestration, soft-decline failover, and crypto partial-payment settlement.",
  },
  {
    id: "chargeback_rdr",
    order: 4,
    label: "Chargeback RDR & Pre-Checkout Fraud",
    shortLabel: "RDR & Fraud",
    supportsPool: true,
    supportsByok: true,
    description: "Ethoca / Verifi RDR 24h auto-refund alerts and SEON / Fingerprint checkout risk scoring.",
  },
  {
    id: "trading_bridges",
    order: 5,
    label: "Trading Platforms, Bridges & Futures Feeds",
    shortLabel: "Bridges",
    supportsPool: true,
    supportsByok: true,
    description: "MT5, cTrader, TradeLocker, Match-Trader, Rithmic, and Tradovate provisioning & risk feeds.",
  },
  {
    id: "esign_tax",
    order: 6,
    label: "Contract E-Sign & Tax Filing",
    shortLabel: "E-Sign & Tax",
    supportsPool: true,
    supportsByok: true,
    description: "DocuSign / PandaDoc funded contractor envelopes, IRS W-9 TIN-Match, W-8BEN & 1099-NEC.",
  },
  {
    id: "comms_channels",
    order: 7,
    label: "Email, SMS, WhatsApp & Push",
    shortLabel: "Comms",
    supportsPool: true,
    supportsByok: true,
    description: "Isolated transactional vs. marketing delivery streams, DNS verification, and failover.",
  },
  {
    id: "crm_community",
    order: 8,
    label: "CRM, Support Desk & Community Bots",
    shortLabel: "CRM & Bots",
    supportsPool: false,
    supportsByok: true,
    description: "Intercom/Zendesk trader-context widgets, HubSpot/Klaviyo sync, and Discord/Telegram role bots.",
  },
  {
    id: "attribution_capi",
    order: 9,
    label: "Affiliate Attribution & Ad CAPI",
    shortLabel: "CAPI & S2S",
    supportsPool: false,
    supportsByok: true,
    description: "Server-side Meta CAPI / Google Enhanced Conversions and S2S affiliate postback webhooks.",
  },
  {
    id: "sso_vault_siem",
    order: 10,
    label: "Enterprise SSO, KMS Vault & SIEM",
    shortLabel: "SSO & SIEM",
    supportsPool: true,
    supportsByok: true,
    description: "Okta / Microsoft Entra SAML 2.0, write-only KMS secrets, and Datadog/Splunk SIEM streaming.",
  },
];

export interface ExternalProviderRecord {
  id: string;
  name: string;
  domain: IntegrationDomainId;
  categoryLabel: string;
  authKind: "api_key" | "oauth2" | "hmac_webhook" | "saml_xml" | "manager_socket";
  /** Platform-tier wholesale pool governance */
  poolSupported: boolean;
  poolEnabled: boolean;
  wholesaleUnitCostUsd: number;
  tenantBilledPriceUsd: number;
  unitLabel: string;
  circuitBreakerTripped: boolean;
  status: "operational" | "degraded" | "down";
  p95LatencyMs: number;
  errorRatePct: number;
  /** Tenant-tier active configuration (5-step wizard output) */
  mode: OwnershipMode;
  connected: boolean;
  maskedSecret: string;
  webhookUrl: string;
  webhookSecretMasked: string;
  webhookVerified: boolean;
  routingRegion: string;
  routingRuleSummary: string;
  fallbackProviderId: string | null;
  lastDryRun?: {
    ok: boolean;
    latencyMs: number;
    checkedAt: string;
    summary: string;
  };
  updatedAt: string;
}

export function maskVaultSecret(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "••••0000";
  const tail = trimmed.slice(-4);
  return `••••••••${tail}`;
}

export const DEFAULT_EXTERNAL_PROVIDERS: ExternalProviderRecord[] = [
  {
    id: "sumsub",
    name: "Sumsub",
    domain: "kyc_aml",
    categoryLabel: "KYC / KYB / AML",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 1.1,
    tenantBilledPriceUsd: 1.85,
    unitLabel: "/ check",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 280,
    errorRatePct: 0.2,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••9F4A",
    webhookUrl: "https://ingress.pfaas.io/webhooks/kyc/sumsub/tenant-alpha",
    webhookSecretMasked: "whsec_••••41c8",
    webhookVerified: true,
    routingRegion: "Global (Primary)",
    routingRuleSummary: "Pre-Funding KYC + First Payout PoA + $10K+ EDD",
    fallbackProviderId: "veriff",
    lastDryRun: {
      ok: true,
      latencyMs: 245,
      checkedAt: "2026-12-17T08:10:00.000Z",
      summary: "WebSDK token minted & applicantReviewed HMAC verified",
    },
    updatedAt: "2026-12-17T08:10:00.000Z",
  },
  {
    id: "veriff",
    name: "Veriff",
    domain: "kyc_aml",
    categoryLabel: "KYC / Liveness",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 1.25,
    tenantBilledPriceUsd: 2.0,
    unitLabel: "/ check",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 310,
    errorRatePct: 0.1,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••F19C",
    webhookUrl: "https://ingress.pfaas.io/webhooks/kyc/veriff/tenant-alpha",
    webhookSecretMasked: "whsec_••••8a2b",
    webhookVerified: true,
    routingRegion: "US / EU Fallback #1",
    routingRuleSummary: "Auto-fallback when Sumsub p95 > 15s or US driver license",
    fallbackProviderId: "complyadvantage",
    updatedAt: "2026-12-16T19:00:00.000Z",
  },
  {
    id: "complyadvantage",
    name: "ComplyAdvantage",
    domain: "kyc_aml",
    categoryLabel: "AML / PEP / Sanctions",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 0.25,
    tenantBilledPriceUsd: 0.45,
    unitLabel: "/ screen",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 190,
    errorRatePct: 0.05,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••77E1",
    webhookUrl: "https://ingress.pfaas.io/webhooks/aml/comply/tenant-alpha",
    webhookSecretMasked: "whsec_••••3d91",
    webhookVerified: true,
    routingRegion: "Global Mandatory",
    routingRuleSummary: "OFAC/EU/UN sanctions + ongoing PEP monitoring",
    fallbackProviderId: null,
    updatedAt: "2026-12-16T15:00:00.000Z",
  },
  {
    id: "riseworks",
    name: "Rise (Riseworks)",
    domain: "payout_rails",
    categoryLabel: "Global Contractor Payouts",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 18.0,
    tenantBilledPriceUsd: 25.0,
    unitLabel: "/ payout",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 340,
    errorRatePct: 0.15,
    mode: "tenant_byok",
    connected: true,
    maskedSecret: "••••••••R15E",
    webhookUrl: "https://ingress.pfaas.io/webhooks/payouts/riseworks/tenant-alpha",
    webhookSecretMasked: "whsec_••••9f10",
    webhookVerified: true,
    routingRegion: "Global (Payouts ≥ $1,000)",
    routingRuleSummary: "Auto-route ≥ $1,000 payouts; contractor.onboarded gate active",
    fallbackProviderId: "wise",
    lastDryRun: {
      ok: true,
      latencyMs: 312,
      checkedAt: "2026-12-17T08:40:00.000Z",
      summary: "Escrow balance $184,200 verified; RiseID webhook signature OK",
    },
    updatedAt: "2026-12-17T08:40:00.000Z",
  },
  {
    id: "wise",
    name: "Wise Business",
    domain: "payout_rails",
    categoryLabel: "Fiat Bank Wire",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 4.5,
    tenantBilledPriceUsd: 8.0,
    unitLabel: "/ wire",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 420,
    errorRatePct: 0.3,
    mode: "tenant_byok",
    connected: true,
    maskedSecret: "••••••••W15E",
    webhookUrl: "https://ingress.pfaas.io/webhooks/payouts/wise/tenant-alpha",
    webhookSecretMasked: "whsec_••••2b4c",
    webhookVerified: true,
    routingRegion: "EU / UK / APAC Fallback",
    routingRuleSummary: "Fallback rail when Rise invite unaccepted > 72h",
    fallbackProviderId: "confirmo",
    updatedAt: "2026-12-16T12:00:00.000Z",
  },
  {
    id: "confirmo",
    name: "Confirmo / NOWPayments",
    domain: "payout_rails",
    categoryLabel: "Instant USDC / USDT",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 1.5,
    tenantBilledPriceUsd: 3.0,
    unitLabel: "/ transfer",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 210,
    errorRatePct: 0.25,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••3B7E",
    webhookUrl: "https://ingress.pfaas.io/webhooks/payouts/crypto/tenant-alpha",
    webhookSecretMasked: "whsec_••••7c2a",
    webhookVerified: true,
    routingRegion: "Global (Payouts < $1,000)",
    routingRuleSummary: "Auto-route < $1,000 to instant USDC/TRC-20",
    fallbackProviderId: "riseworks",
    updatedAt: "2026-12-16T11:30:00.000Z",
  },
  {
    id: "bridgerpay",
    name: "BridgerPay Orchestrator",
    domain: "checkout_psp",
    categoryLabel: "Payment Orchestration",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 0.08,
    tenantBilledPriceUsd: 0.15,
    unitLabel: "/ txn",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 165,
    errorRatePct: 0.12,
    mode: "tenant_byok",
    connected: true,
    maskedSecret: "••••••••BR90",
    webhookUrl: "https://ingress.pfaas.io/webhooks/checkout/bridger/tenant-alpha",
    webhookSecretMasked: "whsec_••••5e01",
    webhookVerified: true,
    routingRegion: "Global Card Cascading",
    routingRuleSummary: "Checkout.com EU → Nuvei US → NMI Fallback (soft-decline cascade)",
    fallbackProviderId: "checkout_com",
    updatedAt: "2026-12-17T07:20:00.000Z",
  },
  {
    id: "checkout_com",
    name: "Checkout.com",
    domain: "checkout_psp",
    categoryLabel: "Card Acquiring MID #1",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 0.15,
    tenantBilledPriceUsd: 0.25,
    unitLabel: "/ auth",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 220,
    errorRatePct: 0.4,
    mode: "tenant_byok",
    connected: true,
    maskedSecret: "••••••••CK01",
    webhookUrl: "https://ingress.pfaas.io/webhooks/checkout/cko/tenant-alpha",
    webhookSecretMasked: "whsec_••••1a92",
    webhookVerified: true,
    routingRegion: "EU / UK Primary",
    routingRuleSummary: "Primary Visa/MC BIN router · 3DS2 frictionless < $500",
    fallbackProviderId: "bridgerpay",
    updatedAt: "2026-12-16T22:00:00.000Z",
  },
  {
    id: "ethoca_verifi",
    name: "Ethoca & Verifi RDR",
    domain: "chargeback_rdr",
    categoryLabel: "Chargeback Deflection",
    authKind: "hmac_webhook",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 16.0,
    tenantBilledPriceUsd: 24.0,
    unitLabel: "/ alert",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 295,
    errorRatePct: 0.08,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••RDR4",
    webhookUrl: "https://ingress.pfaas.io/webhooks/rdr/ethoca-verifi/tenant-alpha",
    webhookSecretMasked: "whsec_••••8d72",
    webhookVerified: true,
    routingRegion: "Global Visa + Mastercard",
    routingRuleSummary: "Auto-refund ≤ $250 inside 24h SLA + auto-ban + IB clawback",
    fallbackProviderId: null,
    updatedAt: "2026-12-17T06:45:00.000Z",
  },
  {
    id: "seon",
    name: "SEON / Fingerprint",
    domain: "chargeback_rdr",
    categoryLabel: "Pre-Checkout Fraud Score",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 0.05,
    tenantBilledPriceUsd: 0.12,
    unitLabel: "/ score",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 115,
    errorRatePct: 0.02,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••SE09",
    webhookUrl: "https://ingress.pfaas.io/webhooks/fraud/seon/tenant-alpha",
    webhookSecretMasked: "whsec_••••44ab",
    webhookVerified: true,
    routingRegion: "All Checkouts",
    routingRuleSummary: "0–40 Allow · 41–75 Force 3DS2/KYC · 76–100 Block",
    fallbackProviderId: null,
    updatedAt: "2026-12-16T21:10:00.000Z",
  },
  {
    id: "mt5_tradelocker",
    name: "MT5 / TradeLocker Bridge",
    domain: "trading_bridges",
    categoryLabel: "Execution & Risk Bridge",
    authKind: "manager_socket",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 1.8,
    tenantBilledPriceUsd: 3.5,
    unitLabel: "/ active login",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 88,
    errorRatePct: 0.18,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••8A42",
    webhookUrl: "https://ingress.pfaas.io/webhooks/bridge/mt5-tl/tenant-alpha",
    webhookSecretMasked: "whsec_••••aa19",
    webhookVerified: true,
    routingRegion: "LD4 / NY4 Low-Latency",
    routingRuleSummary: "Idempotent order_id provisioning + sub-second hard-breach close-all",
    fallbackProviderId: "rithmic_tradovate",
    updatedAt: "2026-12-17T08:00:00.000Z",
  },
  {
    id: "rithmic_tradovate",
    name: "Rithmic & Tradovate CME",
    domain: "trading_bridges",
    categoryLabel: "Futures Execution & Data",
    authKind: "manager_socket",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 12.0,
    tenantBilledPriceUsd: 18.0,
    unitLabel: "/ CME seat",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 62,
    errorRatePct: 0.09,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••CME2",
    webhookUrl: "https://ingress.pfaas.io/webhooks/bridge/futures/tenant-alpha",
    webhookSecretMasked: "whsec_••••c02e",
    webhookVerified: true,
    routingRegion: "CME Aurora / Chicago",
    routingRuleSummary: "EOD/Intraday DD sync + Non-Pro/Pro CME market-data entitlement",
    fallbackProviderId: null,
    updatedAt: "2026-12-17T07:50:00.000Z",
  },
  {
    id: "docusign",
    name: "DocuSign",
    domain: "esign_tax",
    categoryLabel: "Contract E-Signature",
    authKind: "oauth2",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 0.95,
    tenantBilledPriceUsd: 1.75,
    unitLabel: "/ envelope",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 410,
    errorRatePct: 0.1,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••DS26",
    webhookUrl: "https://ingress.pfaas.io/webhooks/esign/docusign/tenant-alpha",
    webhookSecretMasked: "whsec_••••d901",
    webhookVerified: true,
    routingRegion: "Global Funded Contracts",
    routingRuleSummary: "Template TMPL-DOCUSIGN-FTA-2026 · embedded signing in /funded-agreement",
    fallbackProviderId: "track1099",
    updatedAt: "2026-12-17T08:15:00.000Z",
  },
  {
    id: "track1099",
    name: "Track1099 / TaxBit",
    domain: "esign_tax",
    categoryLabel: "IRS TIN-Match & 1099-NEC",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 0.65,
    tenantBilledPriceUsd: 1.25,
    unitLabel: "/ filing",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 360,
    errorRatePct: 0.04,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••1099",
    webhookUrl: "https://ingress.pfaas.io/webhooks/tax/track1099/tenant-alpha",
    webhookSecretMasked: "whsec_••••t109",
    webhookVerified: true,
    routingRegion: "US W-9 + Non-US W-8BEN",
    routingRuleSummary: "Real-time IRS TIN-Match + 3-year W-8BEN expiry alerts + 1099-NEC e-file",
    fallbackProviderId: null,
    updatedAt: "2026-12-16T20:00:00.000Z",
  },
  {
    id: "postmark",
    name: "Postmark + SendGrid Failover",
    domain: "comms_channels",
    categoryLabel: "Transactional Email",
    authKind: "api_key",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 0.0008,
    tenantBilledPriceUsd: 0.0015,
    unitLabel: "/ email",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 145,
    errorRatePct: 0.14,
    mode: "platform_pool",
    connected: true,
    maskedSecret: "••••••••C2D5",
    webhookUrl: "https://ingress.pfaas.io/webhooks/comms/postmark/tenant-alpha",
    webhookSecretMasked: "whsec_••••pm88",
    webhookVerified: true,
    routingRegion: "Isolated Transactional IP Pool",
    routingRuleSummary: "2FA, credentials & breach alerts via Postmark → SendGrid auto-failover",
    fallbackProviderId: null,
    updatedAt: "2026-12-16T18:30:00.000Z",
  },
  {
    id: "discord_intercom",
    name: "Discord Bot & Intercom",
    domain: "crm_community",
    categoryLabel: "Community & Support Desk",
    authKind: "oauth2",
    poolSupported: false,
    poolEnabled: false,
    wholesaleUnitCostUsd: 0,
    tenantBilledPriceUsd: 0,
    unitLabel: "BYOK",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 175,
    errorRatePct: 0.05,
    mode: "tenant_byok",
    connected: true,
    maskedSecret: "••••••••DC44",
    webhookUrl: "https://ingress.pfaas.io/webhooks/community/discord/tenant-alpha",
    webhookSecretMasked: "whsec_••••dc12",
    webhookVerified: true,
    routingRegion: "Guild #994120884 + Intercom Canvas",
    routingRuleSummary: "Auto-assign @Funded-Trader / @Verified-Payout + live support sidebar",
    fallbackProviderId: null,
    updatedAt: "2026-12-17T07:10:00.000Z",
  },
  {
    id: "meta_capi_tracknow",
    name: "Meta CAPI & Tracknow S2S",
    domain: "attribution_capi",
    categoryLabel: "Attribution & Ad CAPI",
    authKind: "api_key",
    poolSupported: false,
    poolEnabled: false,
    wholesaleUnitCostUsd: 0,
    tenantBilledPriceUsd: 0,
    unitLabel: "BYOK",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 205,
    errorRatePct: 0.22,
    mode: "tenant_byok",
    connected: true,
    maskedSecret: "••••••••EAAG",
    webhookUrl: "https://ingress.pfaas.io/webhooks/capi/tracknow/tenant-alpha",
    webhookSecretMasked: "whsec_••••ca91",
    webhookVerified: true,
    routingRegion: "EMQ 8.7/10 · Dedup Active",
    routingRuleSummary: "Server-side purchase events + negative chargeback clawback postbacks",
    fallbackProviderId: null,
    updatedAt: "2026-12-17T06:00:00.000Z",
  },
  {
    id: "okta_kms_siem",
    name: "Okta SSO & Datadog SIEM",
    domain: "sso_vault_siem",
    categoryLabel: "Enterprise SSO & SIEM",
    authKind: "saml_xml",
    poolSupported: true,
    poolEnabled: true,
    wholesaleUnitCostUsd: 0,
    tenantBilledPriceUsd: 0,
    unitLabel: "Enterprise",
    circuitBreakerTripped: false,
    status: "operational",
    p95LatencyMs: 92,
    errorRatePct: 0.01,
    mode: "tenant_byok",
    connected: true,
    maskedSecret: "••••••••SAML",
    webhookUrl: "https://ingress.pfaas.io/webhooks/siem/datadog/tenant-alpha",
    webhookSecretMasked: "whsec_••••dd04",
    webhookVerified: true,
    routingRegion: "SAML 2.0 + AWS KMS",
    routingRuleSummary: "IdP groups → Risk-Desk & Finance-Checker + 90-day KMS rotation",
    fallbackProviderId: null,
    updatedAt: "2026-12-17T05:30:00.000Z",
  },
];

export const EXTERNAL_INTEGRATIONS_KEY = "pfaas:demo:external-integrations";
export const EXTERNAL_INTEGRATIONS_EVENT = "pfaas:external-integrations-updated";

const integrationsChannel = makeIntegrationChannel(
  EXTERNAL_INTEGRATIONS_KEY,
  EXTERNAL_INTEGRATIONS_EVENT,
);
export const subscribeExternalIntegrations = integrationsChannel.subscribe;
export const getExternalIntegrationsVersion = integrationsChannel.getVersion;

export function readExternalProviders(): ExternalProviderRecord[] {
  if (typeof window === "undefined") return DEFAULT_EXTERNAL_PROVIDERS;
  try {
    const raw = window.localStorage.getItem(EXTERNAL_INTEGRATIONS_KEY);
    if (!raw) return DEFAULT_EXTERNAL_PROVIDERS;
    const parsed = JSON.parse(raw) as ExternalProviderRecord[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_EXTERNAL_PROVIDERS;
  } catch {
    return DEFAULT_EXTERNAL_PROVIDERS;
  }
}

export function writeExternalProviders(list: ExternalProviderRecord[]): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(EXTERNAL_INTEGRATIONS_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  }
  integrationsChannel.notify();
}

export function updatePlatformPoolGovernance(
  providerId: string,
  patch: Partial<
    Pick<
      ExternalProviderRecord,
      | "poolEnabled"
      | "wholesaleUnitCostUsd"
      | "tenantBilledPriceUsd"
      | "circuitBreakerTripped"
      | "status"
    >
  >,
): ExternalProviderRecord[] {
  const nowIso = new Date().toISOString();
  const next = readExternalProviders().map((p) => {
    if (p.id !== providerId) return p;
    const nextBreaker = patch.circuitBreakerTripped ?? p.circuitBreakerTripped;
    const nextStatus =
      patch.status ?? (nextBreaker ? "down" : p.status === "down" ? "operational" : p.status);
    return {
      ...p,
      ...patch,
      circuitBreakerTripped: nextBreaker,
      status: nextStatus,
      updatedAt: nowIso,
    };
  });
  writeExternalProviders(next);
  return next;
}

export function saveTenantIntegrationWizard(
  providerId: string,
  input: {
    mode: OwnershipMode;
    rawSecret?: string;
    webhookUrl: string;
    webhookSecret?: string;
    routingRegion: string;
    routingRuleSummary: string;
    fallbackProviderId: string | null;
    dryRunSummary: string;
    dryRunLatencyMs: number;
  },
): ExternalProviderRecord[] {
  const nowIso = new Date().toISOString();
  const next = readExternalProviders().map((p) => {
    if (p.id !== providerId) return p;
    return {
      ...p,
      mode: input.mode,
      connected: true,
      maskedSecret: input.rawSecret?.trim() ? maskVaultSecret(input.rawSecret) : p.maskedSecret,
      webhookUrl: input.webhookUrl.trim() || p.webhookUrl,
      webhookSecretMasked: input.webhookSecret?.trim()
        ? `whsec_${maskVaultSecret(input.webhookSecret)}`
        : p.webhookSecretMasked,
      webhookVerified: true,
      routingRegion: input.routingRegion,
      routingRuleSummary: input.routingRuleSummary,
      fallbackProviderId: input.fallbackProviderId,
      lastDryRun: {
        ok: true,
        latencyMs: input.dryRunLatencyMs,
        checkedAt: nowIso,
        summary: input.dryRunSummary,
      },
      updatedAt: nowIso,
    };
  });
  writeExternalProviders(next);
  return next;
}

/* -------------------------------------------------------------------------- */
/* 2. Shared Live Webhook Diagnostics & DLQ Replay Store (6 Failure Contracts)*/
/* -------------------------------------------------------------------------- */

export type WebhookDlqStatus = "delivered" | "quarantined_dlq" | "replayed" | "auto_recovered";

export interface WebhookDiagnosticEvent {
  id: string;
  providerId: string;
  providerName: string;
  domain: IntegrationDomainId;
  eventType: string;
  contractLabel: string;
  hmacStatus: "pass" | "fail";
  httpCode: number;
  latencyMs: number;
  status: WebhookDlqStatus;
  attempts: number;
  receivedAt: string;
  replayedAt?: string;
  uiSurfaceImpact: string;
  recommendedRecovery: string;
  rawPayloadJson: string;
  normalizedDiffJson: string;
}

export function computeWebhookHmacSeal(payload: string, secret: string): string {
  return `sha256=${computeSaltedAuditHash(payload, secret)}`;
}

export function verifyWebhookHmacSignature(
  payload: string,
  secret: string,
  providedHeader: string,
): { valid: boolean; expected: string } {
  const expected = computeWebhookHmacSeal(payload, secret);
  return { valid: providedHeader.trim() === expected, expected };
}

export const DEFAULT_WEBHOOK_DIAGNOSTICS: WebhookDiagnosticEvent[] = [
  {
    id: "WH-DLQ-9401",
    providerId: "sumsub",
    providerName: "Sumsub",
    domain: "kyc_aml",
    eventType: "applicantReviewed (RED + RETRY)",
    contractLabel: "KYC Blurry / Resubmittable",
    hmacStatus: "pass",
    httpCode: 200,
    latencyMs: 242,
    status: "auto_recovered",
    attempts: 1,
    receivedAt: "2026-12-17T08:52:00.000Z",
    uiSurfaceImpact: "Trader sees inline PoA resubmission banner; Prop Admin holds row in Needs Info (not Rejected).",
    recommendedRecovery: "Fresh WebSDK link auto-minted without forfeiting funded eligibility.",
    rawPayloadJson: JSON.stringify(
      { applicantId: "sum_88412", externalUserId: "TR-1044", reviewResult: { reviewAnswer: "RED", reviewRejectType: "RETRY", rejectLabels: ["UNSATISFACTORY_PHOTOS"] } },
      null,
      2,
    ),
    normalizedDiffJson: JSON.stringify(
      { status: "review -> needs_info", websdkTokenIssued: true, accountLocked: false },
      null,
      2,
    ),
  },
  {
    id: "WH-DLQ-9402",
    providerId: "riseworks",
    providerName: "Rise (Riseworks)",
    domain: "payout_rails",
    eventType: "invite.sent (unaccepted > 72h)",
    contractLabel: "Riseworks Invite Pending",
    hmacStatus: "pass",
    httpCode: 200,
    latencyMs: 318,
    status: "quarantined_dlq",
    attempts: 2,
    receivedAt: "2026-12-17T08:31:00.000Z",
    uiSurfaceImpact: "Prop Admin shows 'Awaiting Trader Onboarding' chip; Trader sees Rise invite action card.",
    recommendedRecovery: "Re-send Rise invite or switch rail to Wise / USDC from Payout Provider Status.",
    rawPayloadJson: JSON.stringify(
      { event: "invite.sent", inviteId: "ris_inv_7721", email: "elena.r@propdesk.co", payoutRef: "PO-99412", amountUsd: 4250, elapsedHours: 74 },
      null,
      2,
    ),
    normalizedDiffJson: JSON.stringify(
      { payoutState: "approved -> awaiting_rise_invite", reminderSent: true },
      null,
      2,
    ),
  },
  {
    id: "WH-DLQ-9403",
    providerId: "bridgerpay",
    providerName: "BridgerPay Orchestrator",
    domain: "checkout_psp",
    eventType: "payment.soft_decline (do_not_honor → Nuvei)",
    contractLabel: "Card Soft Decline Cascade",
    hmacStatus: "pass",
    httpCode: 200,
    latencyMs: 1180,
    status: "auto_recovered",
    attempts: 2,
    receivedAt: "2026-12-17T08:19:00.000Z",
    uiSurfaceImpact: "Seamless single checkout for Trader; MID #1 soft-decline logged in Prop Admin analytics.",
    recommendedRecovery: "Auto-cascaded from Checkout.com EU to Nuvei US in 1.18s (approved).",
    rawPayloadJson: JSON.stringify(
      { orderId: "ORD-91882", primaryMid: "MID-CKO-EU", primaryCode: "do_not_honor", cascadeMid: "MID-NUVEI-US", finalStatus: "APPROVED", amountUsd: 549 },
      null,
      2,
    ),
    normalizedDiffJson: JSON.stringify(
      { cascadeTriggered: true, hardDeclineStopped: false, recoveredRevenueUsd: 549 },
      null,
      2,
    ),
  },
  {
    id: "WH-DLQ-9404",
    providerId: "ethoca_verifi",
    providerName: "Ethoca & Verifi RDR",
    domain: "chargeback_rdr",
    eventType: "rdr.alert.received (24h SLA)",
    contractLabel: "Ethoca / Verifi RDR Alert",
    hmacStatus: "pass",
    httpCode: 200,
    latencyMs: 260,
    status: "delivered",
    attempts: 1,
    receivedAt: "2026-12-17T08:05:00.000Z",
    uiSurfaceImpact: "P0 countdown banner in Chargeback Defense + Platform Admin VAMP ticker updated.",
    recommendedRecovery: "Amount ($249 ≤ $250 threshold): auto-refunded, trader auto-banned, IB clawback queued.",
    rawPayloadJson: JSON.stringify(
      { alertId: "ETH-88291", descriptor: "APEXMARKETS*EVAL", amountUsd: 249, cardBin: "542418", slaRemainingHours: 23.5 },
      null,
      2,
    ),
    normalizedDiffJson: JSON.stringify(
      { rdrAutoRefund: true, traderSuspended: true, affiliateClawbackUsd: 37.35 },
      null,
      2,
    ),
  },
  {
    id: "WH-DLQ-9405",
    providerId: "mt5_tradelocker",
    providerName: "MT5 / TradeLocker Bridge",
    domain: "trading_bridges",
    eventType: "account.provision.timeout (504)",
    contractLabel: "Bridge Provisioning Timeout",
    hmacStatus: "pass",
    httpCode: 504,
    latencyMs: 10040,
    status: "quarantined_dlq",
    attempts: 3,
    receivedAt: "2026-12-17T07:54:00.000Z",
    uiSurfaceImpact: "Trader sees 'Queued — retrying automatically'; Prop Admin shows amber row in provisioning queue.",
    recommendedRecovery: "Replay idempotently using order_id ORD-91804 so no duplicate $100K login is minted.",
    rawPayloadJson: JSON.stringify(
      { idempotencyKey: "ORD-91804", server: "MT5-LIVE-LD4", group: "pro\\100k-phase1", error: "504 Gateway Timeout" },
      null,
      2,
    ),
    normalizedDiffJson: JSON.stringify(
      { duplicateLoginPrevented: true, retryBackoff: "5s -> 30s -> 2m", awaitingOperatorReplay: true },
      null,
      2,
    ),
  },
  {
    id: "WH-DLQ-9406",
    providerId: "docusign",
    providerName: "DocuSign",
    domain: "esign_tax",
    eventType: "envelope.completed (HMAC mismatch)",
    contractLabel: "Webhook Signature / DLQ Failure",
    hmacStatus: "fail",
    httpCode: 401,
    latencyMs: 44,
    status: "quarantined_dlq",
    attempts: 1,
    receivedAt: "2026-12-17T07:40:00.000Z",
    uiSurfaceImpact: "Platform Admin red DLQ badge; Prop Admin connector shows 'Webhook Delivery Degraded'.",
    recommendedRecovery: "Rotate signing secret to match DocuSign Connect key, then replay chronologically.",
    rawPayloadJson: JSON.stringify(
      { envelopeId: "ENV-2026-8841", accountId: "ACC-88412", status: "completed", headerSignature: "sha256=invalid_old_key_sig" },
      null,
      2,
    ),
    normalizedDiffJson: JSON.stringify(
      { hmacVerified: false, quarantinedDays: 14, credentialsReleased: false },
      null,
      2,
    ),
  },
];

export const WEBHOOK_DLQ_KEY = "pfaas:demo:webhook-dlq";
export const WEBHOOK_DLQ_EVENT = "pfaas:webhook-dlq-updated";
const webhookDlqChannel = makeIntegrationChannel(WEBHOOK_DLQ_KEY, WEBHOOK_DLQ_EVENT);
export const subscribeWebhookDiagnostics = webhookDlqChannel.subscribe;
export const getWebhookDiagnosticsVersion = webhookDlqChannel.getVersion;

export function readWebhookDiagnostics(): WebhookDiagnosticEvent[] {
  if (typeof window === "undefined") return DEFAULT_WEBHOOK_DIAGNOSTICS;
  try {
    const raw = window.localStorage.getItem(WEBHOOK_DLQ_KEY);
    if (!raw) return DEFAULT_WEBHOOK_DIAGNOSTICS;
    const parsed = JSON.parse(raw) as WebhookDiagnosticEvent[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_WEBHOOK_DIAGNOSTICS;
  } catch {
    return DEFAULT_WEBHOOK_DIAGNOSTICS;
  }
}

export function writeWebhookDiagnostics(list: WebhookDiagnosticEvent[]): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WEBHOOK_DLQ_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  }
  webhookDlqChannel.notify();
}

export function replayWebhookEventState(
  events: WebhookDiagnosticEvent[],
  eventId: string,
  nowIso = new Date().toISOString(),
): WebhookDiagnosticEvent[] {
  return events.map((ev) =>
    ev.id === eventId
      ? {
          ...ev,
          hmacStatus: "pass",
          httpCode: 200,
          status: "replayed",
          attempts: ev.attempts + 1,
          replayedAt: nowIso,
          normalizedDiffJson: JSON.stringify(
            { replayed: true, hmacVerified: true, replayedAt: nowIso, stateReconciled: true },
            null,
            2,
          ),
        }
      : ev,
  );
}

export function replayWebhookDiagnosticEvent(eventId: string): WebhookDiagnosticEvent[] {
  const next = replayWebhookEventState(readWebhookDiagnostics(), eventId);
  writeWebhookDiagnostics(next);
  return next;
}

export function replayAllQuarantinedWebhooks(): WebhookDiagnosticEvent[] {
  const nowIso = new Date().toISOString();
  const next = readWebhookDiagnostics().map((ev) =>
    ev.status === "quarantined_dlq"
      ? {
          ...ev,
          hmacStatus: "pass" as const,
          httpCode: 200,
          status: "replayed" as const,
          attempts: ev.attempts + 1,
          replayedAt: nowIso,
        }
      : ev,
  );
  writeWebhookDiagnostics(next);
  return next;
}

/* -------------------------------------------------------------------------- */
/* 3. Riseworks (Rise) Prefunded Treasury & Contractor Invite Tracker         */
/* -------------------------------------------------------------------------- */

export type RiseInviteStage =
  | "awaiting_rise_invite"
  | "contractor_onboarded"
  | "batch_dispatched"
  | "settled";

export interface RiseContractorInvite {
  id: string;
  payoutRef: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  amountUsd: number;
  stage: RiseInviteStage;
  rail: "riseworks" | "wise" | "usdc_confirmo";
  riseId?: string;
  inviteSentAt: string;
  elapsedHours: number;
  lastActionNote: string;
}

export interface RiseTreasuryState {
  escrowBalanceUsd: number;
  reservedBatchUsd: number;
  autoCryptoThresholdUsd: number;
  fourEyes2faRequired: boolean;
  invites: RiseContractorInvite[];
}

export const DEFAULT_RISE_TREASURY_STATE: RiseTreasuryState = {
  escrowBalanceUsd: 184_200,
  reservedBatchUsd: 29_450,
  autoCryptoThresholdUsd: 1000,
  fourEyes2faRequired: true,
  invites: [
    {
      id: "RIS-INV-7721",
      payoutRef: "PO-99412",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      traderEmail: "alex.rivera@apexmarkets.io",
      amountUsd: 4250,
      stage: "awaiting_rise_invite",
      rail: "riseworks",
      inviteSentAt: "2026-12-14T08:30:00.000Z",
      elapsedHours: 74,
      lastActionNote: "Rise invite sent 74h ago — awaiting contractor RiseID verification",
    },
    {
      id: "RIS-INV-7719",
      payoutRef: "PO-99388",
      traderId: "TR-1044",
      traderName: "Elena Rostova",
      traderEmail: "elena.r@propdesk.co",
      amountUsd: 6800,
      stage: "contractor_onboarded",
      rail: "riseworks",
      riseId: "RISE-ID-884920",
      inviteSentAt: "2026-12-15T14:15:00.000Z",
      elapsedHours: 18,
      lastActionNote: "contractor.onboarded webhook verified — ready for batch dispatch",
    },
    {
      id: "RIS-INV-7712",
      payoutRef: "PO-99301",
      traderId: "TR-1099",
      traderName: "Marcus Vance",
      traderEmail: "m.vance@quantflow.io",
      amountUsd: 11400,
      stage: "settled",
      rail: "riseworks",
      riseId: "RISE-ID-551029",
      inviteSentAt: "2026-12-12T11:00:00.000Z",
      elapsedHours: 4,
      lastActionNote: "Settled via Riseworks batch #B-2026-418",
    },
  ],
};

export function resolveSmartPayoutRail(
  amountUsd: number,
  cryptoThresholdUsd = 1000,
): "usdc_confirmo" | "riseworks" {
  return amountUsd < cryptoThresholdUsd ? "usdc_confirmo" : "riseworks";
}

export const RISE_TREASURY_KEY = "pfaas:demo:rise-treasury";
export const RISE_TREASURY_EVENT = "pfaas:rise-treasury-updated";
const riseChannel = makeIntegrationChannel(RISE_TREASURY_KEY, RISE_TREASURY_EVENT);
export const subscribeRiseTreasury = riseChannel.subscribe;
export const getRiseTreasuryVersion = riseChannel.getVersion;

export function readRiseTreasuryState(): RiseTreasuryState {
  if (typeof window === "undefined") return DEFAULT_RISE_TREASURY_STATE;
  try {
    const raw = window.localStorage.getItem(RISE_TREASURY_KEY);
    if (!raw) return DEFAULT_RISE_TREASURY_STATE;
    const parsed = JSON.parse(raw) as RiseTreasuryState;
    return parsed && Array.isArray(parsed.invites) ? parsed : DEFAULT_RISE_TREASURY_STATE;
  } catch {
    return DEFAULT_RISE_TREASURY_STATE;
  }
}

export function writeRiseTreasuryState(next: RiseTreasuryState): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RISE_TREASURY_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  riseChannel.notify();
}

export function applyRiseInviteAction(
  state: RiseTreasuryState,
  inviteId: string,
  action: "resend_invite" | "mark_onboarded" | "dispatch_batch" | "switch_to_wise" | "switch_to_usdc",
  nowIso = new Date().toISOString(),
): RiseTreasuryState {
  let escrowDelta = 0;
  const invites = state.invites.map((inv) => {
    if (inv.id !== inviteId) return inv;
    if (action === "resend_invite") {
      return {
        ...inv,
        inviteSentAt: nowIso,
        elapsedHours: 0,
        lastActionNote: "Fresh Riseworks onboarding invite re-dispatched to trader email",
      };
    }
    if (action === "mark_onboarded") {
      return {
        ...inv,
        stage: "contractor_onboarded" as const,
        riseId: inv.riseId ?? `RISE-ID-${inv.payoutRef.replace(/\D/g, "")}`,
        lastActionNote: "contractor.onboarded verified — unlocked for batch disbursement",
      };
    }
    if (action === "dispatch_batch") {
      escrowDelta = -inv.amountUsd;
      return {
        ...inv,
        stage: "settled" as const,
        lastActionNote: `Disbursed $${inv.amountUsd.toLocaleString()} from Rise Escrow`,
      };
    }
    const nextRail = action === "switch_to_wise" ? ("wise" as const) : ("usdc_confirmo" as const);
    return {
      ...inv,
      rail: nextRail,
      stage: "batch_dispatched" as const,
      lastActionNote: `Rerouted from Riseworks to ${nextRail === "wise" ? "Wise Business" : "Instant USDC (Confirmo)"}`,
    };
  });

  return {
    ...state,
    escrowBalanceUsd: Math.max(0, state.escrowBalanceUsd + escrowDelta),
    invites,
  };
}

export function mutateRiseInvite(
  inviteId: string,
  action: "resend_invite" | "mark_onboarded" | "dispatch_batch" | "switch_to_wise" | "switch_to_usdc",
): RiseTreasuryState {
  const next = applyRiseInviteAction(readRiseTreasuryState(), inviteId, action);
  writeRiseTreasuryState(next);
  return next;
}

/* -------------------------------------------------------------------------- */
/* 4. DocuSign / PandaDoc E-Sign & Track1099 Tax Store                        */
/* -------------------------------------------------------------------------- */

export type EsignProviderId = "docusign" | "pandadoc" | "dropbox_sign";
export type EnvelopeStatus = "sent" | "viewed" | "completed" | "voided";

export interface EsignEnvelopeRecord {
  id: string;
  accountId: string;
  traderName: string;
  traderEmail: string;
  provider: EsignProviderId;
  templateId: string;
  status: EnvelopeStatus;
  taxFormType: "W-9" | "W-8BEN";
  tinMatchStatus: "verified" | "pending" | "expiring_soon";
  w8ExpiryDate?: string;
  ytdPaidUsd: number;
  updatedAt: string;
}

export interface EsignTaxConfigState {
  provider: EsignProviderId;
  mode: OwnershipMode;
  templateId: string;
  templateVersion: string;
  embeddedSigningEnabled: boolean;
  track1099Connected: boolean;
  mergeFields: Record<string, string>;
  envelopes: EsignEnvelopeRecord[];
}

export const DEFAULT_ESIGN_TAX_STATE: EsignTaxConfigState = {
  provider: "docusign",
  mode: "platform_pool",
  templateId: "TMPL-DOCUSIGN-FTA-2026",
  templateVersion: "FTA-2026.4-REV2",
  embeddedSigningEnabled: true,
  track1099Connected: true,
  mergeFields: {
    "{{trader_full_name}}": "profile.legalFullName",
    "{{kyc_address}}": "kyc.verifiedResidentialAddress",
    "{{account_size}}": "account.startingBalanceUsd",
    "{{profit_split}}": "account.profitSplitPct",
  },
  envelopes: [
    {
      id: "ENV-2026-8841",
      accountId: "ACC-90210",
      traderName: "Alex Rivera",
      traderEmail: "alex.rivera@apexmarkets.io",
      provider: "docusign",
      templateId: "TMPL-DOCUSIGN-FTA-2026",
      status: "sent",
      taxFormType: "W-9",
      tinMatchStatus: "verified",
      ytdPaidUsd: 14_860,
      updatedAt: "2026-12-17T07:30:00.000Z",
    },
    {
      id: "ENV-2026-8835",
      accountId: "ACC-88412",
      traderName: "Elena Rostova",
      traderEmail: "elena.r@propdesk.co",
      provider: "docusign",
      templateId: "TMPL-DOCUSIGN-FTA-2026",
      status: "completed",
      taxFormType: "W-8BEN",
      tinMatchStatus: "expiring_soon",
      w8ExpiryDate: "2027-01-12",
      ytdPaidUsd: 18_900,
      updatedAt: "2026-12-15T16:10:00.000Z",
    },
    {
      id: "ENV-2026-8829",
      accountId: "ACC-74209",
      traderName: "Marcus Vance",
      traderEmail: "m.vance@quantflow.io",
      provider: "docusign",
      templateId: "TMPL-DOCUSIGN-FTA-2026",
      status: "viewed",
      taxFormType: "W-9",
      tinMatchStatus: "pending",
      ytdPaidUsd: 24_000,
      updatedAt: "2026-12-16T11:20:00.000Z",
    },
  ],
};

export const ESIGN_TAX_KEY = "pfaas:demo:esign-tax";
export const ESIGN_TAX_EVENT = "pfaas:esign-tax-updated";
const esignChannel = makeIntegrationChannel(ESIGN_TAX_KEY, ESIGN_TAX_EVENT);
export const subscribeEsignTax = esignChannel.subscribe;
export const getEsignTaxVersion = esignChannel.getVersion;

export function readEsignTaxState(): EsignTaxConfigState {
  if (typeof window === "undefined") return DEFAULT_ESIGN_TAX_STATE;
  try {
    const raw = window.localStorage.getItem(ESIGN_TAX_KEY);
    if (!raw) return DEFAULT_ESIGN_TAX_STATE;
    const parsed = JSON.parse(raw) as EsignTaxConfigState;
    return parsed && Array.isArray(parsed.envelopes) ? parsed : DEFAULT_ESIGN_TAX_STATE;
  } catch {
    return DEFAULT_ESIGN_TAX_STATE;
  }
}

export function writeEsignTaxState(next: EsignTaxConfigState): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ESIGN_TAX_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  esignChannel.notify();
}

export function updateEsignTaxConfig(
  patch: Partial<Omit<EsignTaxConfigState, "envelopes">>,
): EsignTaxConfigState {
  const cur = readEsignTaxState();
  const next: EsignTaxConfigState = { ...cur, ...patch };
  writeEsignTaxState(next);
  return next;
}

export function mutateEsignEnvelope(
  envelopeId: string,
  action: "void_and_resend" | "mark_completed" | "verify_tin",
): EsignTaxConfigState {
  const nowIso = new Date().toISOString();
  const cur = readEsignTaxState();
  const envelopes = cur.envelopes.map((env) => {
    if (env.id !== envelopeId) return env;
    if (action === "void_and_resend") {
      return {
        ...env,
        status: "sent" as const,
        templateId: cur.templateId,
        provider: cur.provider,
        updatedAt: nowIso,
      };
    }
    if (action === "mark_completed") {
      return { ...env, status: "completed" as const, updatedAt: nowIso };
    }
    return { ...env, tinMatchStatus: "verified" as const, updatedAt: nowIso };
  });
  const next = { ...cur, envelopes };
  writeEsignTaxState(next);
  return next;
}

export function syncTraderAgreementToEsignEnvelope(input: {
  accountId: string;
  traderName: string;
  traderEmail: string;
  taxFormType: "W-9" | "W-8BEN" | "W-8BEN-E";
}): EsignTaxConfigState {
  const nowIso = new Date().toISOString();
  const cur = readEsignTaxState();
  const normalizedTax: "W-9" | "W-8BEN" = input.taxFormType === "W-9" ? "W-9" : "W-8BEN";
  const exists = cur.envelopes.some((e) => e.accountId === input.accountId);
  const envelopes = exists
    ? cur.envelopes.map((e) =>
        e.accountId === input.accountId
          ? {
              ...e,
              traderName: input.traderName,
              traderEmail: input.traderEmail,
              status: "completed" as const,
              taxFormType: normalizedTax,
              tinMatchStatus: "verified" as const,
              updatedAt: nowIso,
            }
          : e,
      )
    : [
        {
          id: `ENV-${Date.now().toString(36).toUpperCase().slice(-6)}`,
          accountId: input.accountId,
          traderName: input.traderName,
          traderEmail: input.traderEmail,
          provider: cur.provider,
          templateId: cur.templateId,
          status: "completed" as const,
          taxFormType: normalizedTax,
          tinMatchStatus: "verified" as const,
          ytdPaidUsd: 0,
          updatedAt: nowIso,
        },
        ...cur.envelopes,
      ];
  const next = { ...cur, envelopes };
  writeEsignTaxState(next);
  return next;
}

/* -------------------------------------------------------------------------- */
/* 5. Pure Helpers: Pre-Checkout SEON Risk, Crypto Triage, S2S Postbacks      */
/* -------------------------------------------------------------------------- */

export interface PreCheckoutRiskDecision {
  action: "allow" | "force_3ds2_kyc" | "block_checkout";
  reason: string;
}

export function evaluatePreCheckoutRisk(
  score: number,
  allowMax = 40,
  challengeMax = 75,
): PreCheckoutRiskDecision {
  if (score <= allowMax) {
    return { action: "allow", reason: `SEON score ${score} ≤ ${allowMax}: frictionless checkout allowed.` };
  }
  if (score <= challengeMax) {
    return {
      action: "force_3ds2_kyc",
      reason: `SEON score ${score} (${allowMax + 1}–${challengeMax}): step-up 3DS2 challenge + KYC-first required.`,
    };
  }
  return {
    action: "block_checkout",
    reason: `SEON score ${score} > ${challengeMax}: checkout blocked to protect VAMP ratio.`,
  };
}

export interface CryptoPartialPayCase {
  id: string;
  orderId: string;
  traderName: string;
  traderEmail: string;
  challengePlan: string;
  asset: "USDT-TRC20" | "USDC-ERC20" | "BTC";
  expectedUsd: number;
  receivedUsd: number;
  issueType: "underpayment" | "overpayment" | "late_confirmation";
  status: "open" | "provisioned" | "refunded" | "credited";
  txHash: string;
  detectedAt: string;
}

export const DEFAULT_CRYPTO_PARTIAL_CASES: CryptoPartialPayCase[] = [
  {
    id: "CRY-4101",
    orderId: "ORD-91890",
    traderName: "Lucas Ferreira",
    traderEmail: "lucas.f@fxlatam.br",
    challengePlan: "$100K 2-Step Prime",
    asset: "USDT-TRC20",
    expectedUsd: 549,
    receivedUsd: 544.5,
    issueType: "underpayment",
    status: "open",
    txHash: "0x8a42...f91c",
    detectedAt: "14m ago",
  },
  {
    id: "CRY-4102",
    orderId: "ORD-91871",
    traderName: "Nadia Al-Khouri",
    traderEmail: "nadia.k@gulfdesk.ae",
    challengePlan: "$200K Prime Funded Eval",
    asset: "USDC-ERC20",
    expectedUsd: 999,
    receivedUsd: 1025,
    issueType: "overpayment",
    status: "open",
    txHash: "0x2b19...9a44",
    detectedAt: "42m ago",
  },
  {
    id: "CRY-4103",
    orderId: "ORD-91840",
    traderName: "Tomasz Zielinski",
    traderEmail: "tomasz.z@warsawquant.pl",
    challengePlan: "$50K Classic Eval",
    asset: "BTC",
    expectedUsd: 299,
    receivedUsd: 299,
    issueType: "late_confirmation",
    status: "open",
    txHash: "bc1q9f...3e21",
    detectedAt: "1h ago",
  },
];

export function interpolateS2SPostbackUrl(
  template: string,
  sample: {
    click_id: string;
    order_id: string;
    net_revenue: number;
    coupon: string;
    event_type?: string;
  },
): string {
  return template
    .replace(/\{click_id\}/g, encodeURIComponent(sample.click_id))
    .replace(/\{order_id\}/g, encodeURIComponent(sample.order_id))
    .replace(/\{net_revenue\}/g, encodeURIComponent(String(sample.net_revenue)))
    .replace(/\{coupon\}/g, encodeURIComponent(sample.coupon))
    .replace(/\{event_type\}/g, encodeURIComponent(sample.event_type ?? "purchase"));
}

export function evaluateSoftDeclineCascade(input: {
  declineCode: string;
  cascadeEnabled: boolean;
  primaryMidName: string;
  fallbackMidName: string;
}): { shouldCascade: boolean; targetMid: string; reason: string } {
  const hardDeclines = new Set([
    "stolen_card",
    "lost_card",
    "fraud_suspected",
    "pickup_card",
    "invalid_account_number",
  ]);
  const code = input.declineCode.trim().toLowerCase();
  if (hardDeclines.has(code)) {
    return {
      shouldCascade: false,
      targetMid: input.primaryMidName,
      reason: `Hard decline (${code}) — cascade strictly halted to protect acquirer compliance.`,
    };
  }
  if (!input.cascadeEnabled) {
    return {
      shouldCascade: false,
      targetMid: input.primaryMidName,
      reason: "Soft-decline auto-cascade disabled by firm operator.",
    };
  }
  return {
    shouldCascade: true,
    targetMid: input.fallbackMidName,
    reason: `Soft decline (${code}) — invisibly cascaded to ${input.fallbackMidName} inside 1.5s window.`,
  };
}

export * from "./byok-integrations-catalog";

