/**
 * Headless Frontend & Provider-Governed CRM API Control Plane.
 *
 * Addresses a core PFaaS industry reality:
 * - Many prop firms prefer building their own custom Trader Portal, Checkout,
 *   and Mobile App over API endpoints rather than using provider white-label UIs.
 * - Providers normally keep Back-Office / CRM API endpoints closed by default
 *   (provider-hosted only) to prevent unauthorized sub-reselling, PII scraping,
 *   uncontrolled payout/bridge mutations, and billing bypass.
 * - This module provides the pure zero-trust policy engine + cross-app persistent
 *   store allowing the Platform Super Admin to govern every endpoint (Trader,
 *   Storefront, Telemetry, Webhooks, and Restricted CRM) per tenant under
 *   explicit Terms & Conditions, security rules (mTLS, HMAC, Idempotency,
 *   IP CIDR, CORS origin pinning, PII masking), and Maker-Checker approvals,
 *   while giving Prop Firm Admins a live portal to inspect entitlements and
 *   request endpoint unlocks.
 */

import { publishCrossAppEvent } from "./cross-app-broadcast";

export const HEADLESS_API_STORAGE_KEY = "pfaas:core:headless-api-governance:v1";
export const HEADLESS_API_EVENT = "pfaas:headless-api-governance-changed";

export const CURRENT_API_TOS_VERSION = "API-TOS-2026.4";
export const CURRENT_CRM_ADDENDUM_VERSION = "CRM-API-ADDENDUM-2026.2";

export type ApiSurfaceCategory =
  | "trader_frontend"
  | "storefront_checkout"
  | "risk_telemetry"
  | "webhooks_events"
  | "crm_backoffice";

export type FrontendDeliveryMode =
  | "white_label_hosted"
  | "hybrid_headless_trader"
  | "full_headless_with_crm";

export type EndpointAccessLevel =
  | "blocked"
  | "sandbox_only"
  | "read_only"
  | "production_allowed";

export type ApiTermsStatus =
  | "not_signed"
  | "pending_verification"
  | "signed_active"
  | "suspended_violation"
  | "expired";

export type PiiMaskingMode =
  | "strict_masked"
  | "partial_last4"
  | "unmasked_dpa_approved";

export interface ApiEndpointSpec {
  id: string;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  title: string;
  surface: ApiSurfaceCategory;
  riskTier: "low" | "medium" | "high" | "critical";
  isWriteOperation: boolean;
  /** True for CRM endpoints that providers keep hosted-only by default. */
  providerHostedByDefault: boolean;
  defaultAccess: EndpointAccessLevel;
  requiresCrmAddendum: boolean;
  requiresMtls: boolean;
  requiresHmac: boolean;
  requiresIdempotency: boolean;
  requiresIpAllowlist: boolean;
  exposesPii: boolean;
  /** Optional financial payout endpoint flag (subject to single-call payout cap). */
  isPayoutExecution?: boolean;
  /** Provider global emergency kill-switch / maintenance lock for this endpoint. */
  globallyDisabled?: boolean;
  disabledReason?: string;
  defaultRpmCap: number;
  description: string;
  version: string;
}

export interface ApiTermsClause {
  id: string;
  title: string;
  appliesTo: "all_api" | "crm_only";
  summary: string;
  mandatory: boolean;
}

export interface TenantApiTermsRecord {
  status: ApiTermsStatus;
  tosVersion: string;
  crmAddendumSigned: boolean;
  crmAddendumVersion: string | null;
  dpaGdprSigned: boolean;
  noSubResellAttested: boolean;
  acceptedClauseIds: string[];
  signatoryName: string | null;
  signatoryTitle: string | null;
  signedAt: string | null;
  violationReason?: string;
}

export interface TenantApiSecurityPolicy {
  requireMtlsForCrm: boolean;
  mtlsCertFingerprint: string | null;
  requireHmacSigning: boolean;
  hmacReplayWindowSec: number;
  requireIdempotencyKey: boolean;
  allowedIpCidrs: string[];
  allowedCorsOrigins: string[];
  piiMaskingMode: PiiMaskingMode;
  maxRpmGlobal: number;
  maxRpmCrm: number;
  maxPayoutApiSingleCallUsd: number;
  autoCircuitBreakerEnabled: boolean;
  max401PerMinuteBeforeLock: number;
  noResellWatermarkEnforced: boolean;
}

export interface TenantEndpointGrant {
  access: EndpointAccessLevel;
  customRpmCap?: number;
  requireDualApprovalHeader?: boolean;
  /** Optional ISO date/timestamp for time-boxed temporary unlocks. */
  expiresAt?: string | null;
  grantedBy?: string;
  grantedAt?: string;
  note?: string;
}

export interface TenantHeadlessApiProfile {
  tenantId: string;
  tenantName: string;
  plan: "starter" | "growth" | "enterprise" | "institutional";
  deliveryMode: FrontendDeliveryMode;
  customFrontendDomain: string | null;
  terms: TenantApiTermsRecord;
  security: TenantApiSecurityPolicy;
  endpointGrants: Record<string, TenantEndpointGrant>;
  monthlyApiCalls: number;
  crmApiCalls30d: number;
  blockedCalls30d: number;
  lastAuditAt: string;
}

export interface EndpointAccessRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  requestedDeliveryMode: FrontendDeliveryMode;
  requestedEndpointIds: string[];
  requestedOrigin: string;
  requestedCidrs: string[];
  businessJustification: string;
  acceptedClauseIds: string[];
  signatoryName: string;
  signatoryTitle: string;
  status: "pending" | "approved_sandbox" | "approved_production" | "rejected";
  submittedAt: string;
  submittedBy: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}

export interface GatewaySimulationInput {
  environment: "sandbox" | "production";
  sourceIp: string;
  origin: string;
  hasValidBearerToken: boolean;
  hasMtlsCert: boolean;
  hasValidHmacSignature: boolean;
  hmacTimestampSkewSec: number;
  hasIdempotencyKey: boolean;
  hasDualApprovalHeader: boolean;
  currentRpmLoad: number;
  payoutAmountUsd?: number;
}

export interface GatewayRuleFailure {
  code: string;
  category:
    | "terms"
    | "delivery_mode"
    | "endpoint_grant"
    | "security"
    | "network"
    | "rate_limit"
    | "pii";
  message: string;
}

export interface GatewaySimulationResult {
  decision: "ALLOW" | "ALLOW_SANDBOX_ONLY" | "DENY";
  httpStatus: 200 | 401 | 403 | 422 | 429 | 451;
  effectiveAccess: EndpointAccessLevel;
  effectiveRpmCap: number;
  passedChecks: string[];
  failedRules: GatewayRuleFailure[];
  appliedTransformations: string[];
}

export interface SecurityPostureReport {
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  findings: Array<{ severity: "critical" | "warning" | "info"; message: string }>;
}

export interface GatewayEnforcementEvent {
  id: string;
  timestamp: string;
  tenantId: string;
  tenantName: string;
  endpointId: string;
  method: ApiEndpointSpec["method"];
  path: string;
  environment: "sandbox" | "production";
  sourceIp: string;
  origin: string;
  decision: GatewaySimulationResult["decision"];
  httpStatus: GatewaySimulationResult["httpStatus"];
  ruleCodes: string[];
  summary: string;
  source: "gateway_live" | "simulator_dry_run";
}

export interface HeadlessApiGovernanceState {
  catalog: ApiEndpointSpec[];
  tenants: TenantHeadlessApiProfile[];
  requests: EndpointAccessRequest[];
  enforcementEvents: GatewayEnforcementEvent[];
}

/* ------------------------------------------------------------------ */
/* Legal Terms & Conditions Clauses                                    */
/* ------------------------------------------------------------------ */

export const API_TERMS_CLAUSES: ApiTermsClause[] = [
  {
    id: "clause-no-resell",
    title: "Anti-Reselling & Rival White-Label Prohibition",
    appliesTo: "all_api",
    summary:
      "Tenant may only consume APIs for its own branded proprietary trading firm. Sub-licensing, proxying, or packaging provider endpoints as a third-party PFaaS is strictly prohibited and triggers immediate API revocation.",
    mandatory: true,
  },
  {
    id: "clause-disclosures",
    title: "Mandatory Simulated-Trading & Regulatory Disclosures",
    appliesTo: "all_api",
    summary:
      "Custom frontends built on Headless Trader & Storefront APIs must visibly display provider-mandated FTC/ESMA/FCA simulated-account disclaimers and rule-version hashes prior to checkout.",
    mandatory: true,
  },
  {
    id: "clause-security-posture",
    title: "Zero-Trust Security, Secret Rotation & Audit Right",
    appliesTo: "all_api",
    summary:
      "Tenant agrees to enforce TLS 1.3, 90-day credential rotation, pinned HTTPS CORS origins (no wildcards), and grants provider automated circuit-breaker authority upon anomalous traffic.",
    mandatory: true,
  },
  {
    id: "clause-crm-dpa",
    title: "CRM PII Data Processing Addendum (GDPR / CCPA)",
    appliesTo: "crm_only",
    summary:
      "Required for any CRM endpoint returning trader PII or KYC artifacts. Tenant acts as joint data controller, enforces field encryption at rest, and honors provider DSAR deletion webhooks within 24h.",
    mandatory: true,
  },
  {
    id: "clause-crm-liability",
    title: "CRM Write-Mutation & Programmatic Payout Indemnification",
    appliesTo: "crm_only",
    summary:
      "Tenant assumes full financial liability for accounts provisioned, rules modified, breaches overridden, or payouts disbursed via CRM write endpoints, and mandates mTLS + HMAC-SHA256 + CIDR allowlisting.",
    mandatory: true,
  },
];

/* ------------------------------------------------------------------ */
/* Master Provider-Managed Endpoint Catalog                            */
/* ------------------------------------------------------------------ */

export const API_ENDPOINT_CATALOG: ApiEndpointSpec[] = [
  // ── Trader Frontend Headless APIs ──
  {
    id: "ep-trader-auth",
    method: "POST",
    path: "/v2/trader/auth/session",
    title: "Trader SSO & Session Exchange",
    surface: "trader_frontend",
    riskTier: "medium",
    isWriteOperation: true,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: true,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 600,
    description: "Issues short-lived JWTs for custom prop-firm trader portals and native mobile apps.",
    version: "v2.4",
  },
  {
    id: "ep-trader-accounts",
    method: "GET",
    path: "/v2/trader/accounts",
    title: "Trader Accounts & Equity Snapshot",
    surface: "trader_frontend",
    riskTier: "low",
    isWriteOperation: false,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: false,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 1200,
    description: "Returns live balance, equity, daily drawdown headroom, and phase status for trader UIs.",
    version: "v2.4",
  },
  {
    id: "ep-trader-trades",
    method: "GET",
    path: "/v2/trader/accounts/:id/trades",
    title: "Trade History & Execution Journal",
    surface: "trader_frontend",
    riskTier: "low",
    isWriteOperation: false,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: false,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 900,
    description: "Paginated trade fills, commissions, swaps, and consistency attribution for custom dashboards.",
    version: "v2.4",
  },
  {
    id: "ep-trader-orders",
    method: "POST",
    path: "/v2/trader/orders",
    title: "Headless Order Execution & Close",
    surface: "trader_frontend",
    riskTier: "high",
    isWriteOperation: true,
    providerHostedByDefault: false,
    defaultAccess: "sandbox_only",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 300,
    description: "Submits signed market/limit orders from custom web terminals with idempotent execution guards.",
    version: "v2.4",
  },
  {
    id: "ep-trader-objectives",
    method: "GET",
    path: "/v2/trader/objectives",
    title: "Challenge Rules & Consistency Progress",
    surface: "trader_frontend",
    riskTier: "low",
    isWriteOperation: false,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: false,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 1200,
    description: "Exposes real-time profit target, min trading days, consistency cap, and rulebook hash.",
    version: "v2.4",
  },
  {
    id: "ep-trader-payout-req",
    method: "POST",
    path: "/v2/trader/payouts/request",
    title: "Trader Withdrawal Request Submission",
    surface: "trader_frontend",
    riskTier: "high",
    isWriteOperation: true,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: false,
    exposesPii: true,
    defaultRpmCap: 120,
    description: "Allows traders on custom portals to submit withdrawal requests into provider compliance queues.",
    version: "v2.4",
  },
  {
    id: "ep-trader-certs",
    method: "GET",
    path: "/v2/trader/certificates",
    title: "Verified Certificates & Badges",
    surface: "trader_frontend",
    riskTier: "low",
    isWriteOperation: false,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: false,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 600,
    description: "Fetches cryptographically verifiable passed-phase and payout certificates for custom UIs.",
    version: "v2.4",
  },
  {
    id: "ep-trader-battles",
    method: "GET",
    path: "/v2/trader/battles",
    title: "Competitions & Battles Leaderboard",
    surface: "trader_frontend",
    riskTier: "low",
    isWriteOperation: false,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: false,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 900,
    description: "Serves live tournament standings, ELO ratings, and synchronized battle clocks.",
    version: "v2.4",
  },

  // ── Storefront & Checkout Headless APIs ──
  {
    id: "ep-store-plans",
    method: "GET",
    path: "/v2/storefront/plans",
    title: "Challenge Catalog & Dynamic Pricing",
    surface: "storefront_checkout",
    riskTier: "low",
    isWriteOperation: false,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: false,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 2000,
    description: "Public catalog of active challenge programs, add-ons, and localized checkout rules.",
    version: "v2.4",
  },
  {
    id: "ep-store-checkout",
    method: "POST",
    path: "/v2/storefront/checkout/sessions",
    title: "Create Headless Checkout Session",
    surface: "storefront_checkout",
    riskTier: "high",
    isWriteOperation: true,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: false,
    exposesPii: true,
    defaultRpmCap: 300,
    description: "Creates payment-intent & account-provisioning checkout sessions from custom marketing sites.",
    version: "v2.4",
  },
  {
    id: "ep-store-coupons",
    method: "POST",
    path: "/v2/storefront/coupons/validate",
    title: "Promo & Affiliate Code Validation",
    surface: "storefront_checkout",
    riskTier: "low",
    isWriteOperation: false,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: false,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 800,
    description: "Validates affiliate codes and discount eligibility against Fraud Consortium bans.",
    version: "v2.4",
  },

  // ── Risk Telemetry & Webhooks ──
  {
    id: "ep-tel-equity",
    method: "GET",
    path: "/v2/telemetry/equity-stream",
    title: "Real-Time Equity & Drawdown Stream",
    surface: "risk_telemetry",
    riskTier: "medium",
    isWriteOperation: false,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: true,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 600,
    description: "Authenticated SSE/WebSocket token minting for live trader equity curves.",
    version: "v2.4",
  },
  {
    id: "ep-tel-calendar",
    method: "GET",
    path: "/v2/telemetry/market-calendar",
    title: "News Blackout & Session Calendar",
    surface: "risk_telemetry",
    riskTier: "low",
    isWriteOperation: false,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: false,
    requiresIdempotency: false,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 1500,
    description: "Publishes high-impact news blackout windows enforced by the risk engine.",
    version: "v2.4",
  },
  {
    id: "ep-wh-subs",
    method: "POST",
    path: "/v2/webhooks/subscriptions",
    title: "Manage Signed Webhook Subscriptions",
    surface: "webhooks_events",
    riskTier: "medium",
    isWriteOperation: true,
    providerHostedByDefault: false,
    defaultAccess: "production_allowed",
    requiresCrmAddendum: false,
    requiresMtls: false,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: false,
    exposesPii: false,
    defaultRpmCap: 60,
    description: "Registers outbound webhook receivers for breach, pass, and payout lifecycle events.",
    version: "v2.4",
  },

  // ── Restricted Provider-Hosted CRM Back-Office APIs (BLOCKED BY DEFAULT!) ──
  {
    id: "ep-crm-traders",
    method: "GET",
    path: "/v2/crm/traders",
    title: "CRM Trader Directory & Profile Query",
    surface: "crm_backoffice",
    riskTier: "high",
    isWriteOperation: false,
    providerHostedByDefault: true,
    defaultAccess: "blocked",
    requiresCrmAddendum: true,
    requiresMtls: true,
    requiresHmac: true,
    requiresIdempotency: false,
    requiresIpAllowlist: true,
    exposesPii: true,
    defaultRpmCap: 120,
    description: "Provider-hosted CRM directory. Blocked by default; requires signed CRM Addendum, CIDR allowlist, and PII masking.",
    version: "v2.4-crm",
  },
  {
    id: "ep-crm-provision",
    method: "POST",
    path: "/v2/crm/accounts/provision",
    title: "CRM Direct Account Provisioning",
    surface: "crm_backoffice",
    riskTier: "critical",
    isWriteOperation: true,
    providerHostedByDefault: true,
    defaultAccess: "blocked",
    requiresCrmAddendum: true,
    requiresMtls: true,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: true,
    exposesPii: false,
    defaultRpmCap: 60,
    description: "Provisions live/eval trading accounts directly on broker servers bypassing hosted checkout.",
    version: "v2.4-crm",
  },
  {
    id: "ep-crm-rules-patch",
    method: "PATCH",
    path: "/v2/crm/accounts/:id/rules",
    title: "CRM Mutate Drawdown & Leverage Rules",
    surface: "crm_backoffice",
    riskTier: "critical",
    isWriteOperation: true,
    providerHostedByDefault: true,
    defaultAccess: "blocked",
    requiresCrmAddendum: true,
    requiresMtls: true,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: true,
    exposesPii: false,
    defaultRpmCap: 30,
    description: "Mutates active account drawdown limits, profit targets, or leverage via API. High risk of retrospective rule disputes.",
    version: "v2.4-crm",
  },
  {
    id: "ep-crm-reset",
    method: "POST",
    path: "/v2/crm/accounts/:id/reset",
    title: "CRM Programmatic Account Reset / Upgrade",
    surface: "crm_backoffice",
    riskTier: "high",
    isWriteOperation: true,
    providerHostedByDefault: true,
    defaultAccess: "blocked",
    requiresCrmAddendum: true,
    requiresMtls: true,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: true,
    exposesPii: false,
    defaultRpmCap: 60,
    description: "Resets breached evaluations or promotes accounts to Funded stage from an external CRM.",
    version: "v2.4-crm",
  },
  {
    id: "ep-crm-payout-approve",
    method: "POST",
    path: "/v2/crm/payouts/:id/approve",
    title: "CRM Programmatic Payout Disbursement",
    surface: "crm_backoffice",
    riskTier: "critical",
    isWriteOperation: true,
    providerHostedByDefault: true,
    defaultAccess: "blocked",
    requiresCrmAddendum: true,
    requiresMtls: true,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: true,
    exposesPii: true,
    isPayoutExecution: true,
    defaultRpmCap: 20,
    description: "Approves and dispatches live trader payouts via Rise/Wise/Crypto rails. Enforces single-call USD ceiling & mTLS.",
    version: "v2.4-crm",
  },
  {
    id: "ep-crm-kyc-docs",
    method: "GET",
    path: "/v2/crm/kyc/:traderId/documents",
    title: "CRM Sensitive KYC Document Export",
    surface: "crm_backoffice",
    riskTier: "critical",
    isWriteOperation: false,
    providerHostedByDefault: true,
    defaultAccess: "blocked",
    requiresCrmAddendum: true,
    requiresMtls: true,
    requiresHmac: true,
    requiresIdempotency: false,
    requiresIpAllowlist: true,
    exposesPii: true,
    defaultRpmCap: 30,
    description: "Exports passport/ID verification records. Requires signed GDPR DPA and explicit unmasked PII approval.",
    version: "v2.4-crm",
  },
  {
    id: "ep-crm-breach-override",
    method: "POST",
    path: "/v2/crm/risk/breach-override",
    title: "CRM Manual Risk Breach Override",
    surface: "crm_backoffice",
    riskTier: "critical",
    isWriteOperation: true,
    providerHostedByDefault: true,
    defaultAccess: "blocked",
    requiresCrmAddendum: true,
    requiresMtls: true,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: true,
    exposesPii: false,
    defaultRpmCap: 15,
    description: "Reinstates breached trading accounts programmatically. Subject to strict dual-approval header & audit trail.",
    version: "v2.4-crm",
  },
  {
    id: "ep-crm-affiliates",
    method: "POST",
    path: "/v2/crm/affiliates/payouts",
    title: "CRM Affiliate / IB Commission Settlement",
    surface: "crm_backoffice",
    riskTier: "high",
    isWriteOperation: true,
    providerHostedByDefault: true,
    defaultAccess: "blocked",
    requiresCrmAddendum: true,
    requiresMtls: true,
    requiresHmac: true,
    requiresIdempotency: true,
    requiresIpAllowlist: true,
    exposesPii: true,
    isPayoutExecution: true,
    defaultRpmCap: 30,
    description: "Triggers affiliate commission settlements subject to Fraud Consortium holdback verification.",
    version: "v2.4-crm",
  },
];

/* ------------------------------------------------------------------ */
/* Pure Validation & Zero-Trust Policy Evaluation Engine               */
/* ------------------------------------------------------------------ */

const IPV4_CIDR_RE =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}\/(3[0-2]|[12]?\d)$/;

const IPV4_RE =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export function isValidIpv4Cidr(cidr: string): boolean {
  return IPV4_CIDR_RE.test(cidr.trim());
}

export function isValidCorsOrigin(origin: string): boolean {
  const trimmed = origin.trim();
  if (!trimmed || trimmed === "*" || trimmed.includes("*")) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.pathname !== "/" && parsed.pathname !== "") return false;
    if (parsed.protocol === "https:") return Boolean(parsed.hostname);
    if (parsed.protocol === "http:" && parsed.hostname === "localhost") return true;
    return false;
  } catch {
    return false;
  }
}

const MTLS_HEX_PIN_RE = /^SHA256:([0-9A-Fa-f]{2}:){7,}[0-9A-Fa-f]{2}$/;
const MTLS_PENDING_RE = /^SHA256:PENDING:ENROLL:[A-Z0-9_-]+$/;

export function isValidMtlsFingerprint(fp: string): boolean {
  const trimmed = fp.trim();
  if (!trimmed) return false;
  return MTLS_HEX_PIN_RE.test(trimmed) || MTLS_PENDING_RE.test(trimmed);
}

function ipv4ToUint32(ip: string): number | null {
  if (!IPV4_RE.test(ip.trim())) return null;
  const parts = ip.trim().split(".").map((n) => Number(n));
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

export function ipMatchesCidr(ip: string, cidr: string): boolean {
  if (!isValidIpv4Cidr(cidr)) return false;
  const [netIp, prefixStr] = cidr.trim().split("/");
  const ipNum = ipv4ToUint32(ip);
  const netNum = ipv4ToUint32(netIp);
  if (ipNum === null || netNum === null) return false;
  const prefix = Number(prefixStr);
  if (prefix === 0) return true;
  const mask = (~0 << (32 - prefix)) >>> 0;
  return (ipNum & mask) === (netNum & mask);
}

export function resolveEffectiveEndpointAccess(
  profile: TenantHeadlessApiProfile,
  endpoint: ApiEndpointSpec,
): { access: EndpointAccessLevel; reason: string; effectiveRpm: number } {
  if (endpoint.globallyDisabled) {
    return {
      access: "blocked",
      reason: `Endpoint globally locked by Provider: ${endpoint.disabledReason ?? "Maintenance / security advisory"}`,
      effectiveRpm: 0,
    };
  }

  const grant = profile.endpointGrants[endpoint.id];
  const baseRpm =
    grant?.customRpmCap ??
    (endpoint.surface === "crm_backoffice"
      ? Math.min(endpoint.defaultRpmCap, profile.security.maxRpmCrm)
      : Math.min(endpoint.defaultRpmCap, profile.security.maxRpmGlobal));

  if (grant?.expiresAt && Number.isFinite(Date.parse(grant.expiresAt)) && Date.parse(grant.expiresAt) < Date.now()) {
    return {
      access: "blocked",
      reason: `Time-boxed grant expired on ${grant.expiresAt.slice(0, 10)}.`,
      effectiveRpm: 0,
    };
  }

  if (profile.terms.status === "suspended_violation") {
    return {
      access: "blocked",
      reason: `API access suspended for T&C violation: ${profile.terms.violationReason ?? "Policy breach"}`,
      effectiveRpm: 0,
    };
  }

  if (profile.terms.status === "not_signed" || profile.terms.status === "expired") {
    return {
      access: "blocked",
      reason: `API Terms & Conditions (${CURRENT_API_TOS_VERSION}) are ${profile.terms.status.replace("_", " ")}.`,
      effectiveRpm: 0,
    };
  }

  // Delivery mode gate
  if (
    profile.deliveryMode === "white_label_hosted" &&
    (endpoint.surface === "trader_frontend" || endpoint.surface === "crm_backoffice")
  ) {
    return {
      access: "blocked",
      reason:
        "Tenant is on White-Label Hosted mode — custom Trader Frontend and CRM endpoints are disabled.",
      effectiveRpm: 0,
    };
  }

  if (
    endpoint.surface === "crm_backoffice" &&
    profile.deliveryMode !== "full_headless_with_crm"
  ) {
    return {
      access: "blocked",
      reason:
        "CRM API endpoints are Provider-Hosted Only unless tenant is upgraded to Full Headless + CRM API.",
      effectiveRpm: 0,
    };
  }

  // CRM addendum legal gate
  if (endpoint.requiresCrmAddendum && !profile.terms.crmAddendumSigned) {
    return {
      access: "blocked",
      reason: `Requires signed ${CURRENT_CRM_ADDENDUM_VERSION} before CRM endpoints can be activated.`,
      effectiveRpm: 0,
    };
  }

  // Explicit per-tenant grant takes precedence over catalog default
  if (grant) {
    return {
      access: grant.access,
      reason:
        grant.access === "blocked"
          ? grant.note ?? "Explicitly blocked by Platform Super Admin."
          : grant.note ?? `Tenant policy grant (${grant.access.replace("_", " ")}).`,
      effectiveRpm: grant.access === "blocked" ? 0 : baseRpm,
    };
  }

  // Fallback to catalog default (all CRM endpoints default to "blocked")
  return {
    access: endpoint.defaultAccess,
    reason: endpoint.providerHostedByDefault
      ? "Provider-hosted CRM default-deny policy — requires explicit Super Admin unlock."
      : `Catalog default (${endpoint.defaultAccess.replace("_", " ")}).`,
    effectiveRpm: endpoint.defaultAccess === "blocked" ? 0 : baseRpm,
  };
}

export function computeSecurityPostureScore(
  profile: TenantHeadlessApiProfile,
): SecurityPostureReport {
  let score = 100;
  const findings: SecurityPostureReport["findings"] = [];

  if (profile.terms.status !== "signed_active") {
    score -= 25;
    findings.push({
      severity: "critical",
      message: `API Terms status is "${profile.terms.status}" (must be signed_active).`,
    });
  }
  if (!profile.terms.noSubResellAttested) {
    score -= 15;
    findings.push({
      severity: "critical",
      message: "Anti-reselling / no rival white-labeling clause has not been attested.",
    });
  }

  const hasWildcardCors = profile.security.allowedCorsOrigins.some(
    (o) => !isValidCorsOrigin(o),
  );
  if (hasWildcardCors) {
    score -= 20;
    findings.push({
      severity: "critical",
      message: "Invalid or wildcard CORS origin detected — exact HTTPS origins are required.",
    });
  } else if (
    profile.deliveryMode !== "white_label_hosted" &&
    profile.security.allowedCorsOrigins.length === 0
  ) {
    score -= 10;
    findings.push({
      severity: "warning",
      message: "No custom frontend CORS origins pinned for headless mode.",
    });
  }

  if (!profile.security.requireHmacSigning) {
    score -= 12;
    findings.push({
      severity: "warning",
      message: "HMAC-SHA256 request signing is disabled for write operations.",
    });
  }

  if (!profile.security.requireIdempotencyKey) {
    score -= 8;
    findings.push({
      severity: "warning",
      message: "Idempotency-Key enforcement is disabled on checkout/payout POSTs.",
    });
  }

  if (profile.deliveryMode === "full_headless_with_crm") {
    if (!profile.security.requireMtlsForCrm || !profile.security.mtlsCertFingerprint) {
      score -= 20;
      findings.push({
        severity: "critical",
        message: "CRM API mode active without pinned mTLS client certificate.",
      });
    }
    if (profile.security.allowedIpCidrs.length === 0) {
      score -= 18;
      findings.push({
        severity: "critical",
        message: "CRM API mode active with empty IP/CIDR allowlist.",
      });
    }
    if (
      profile.security.piiMaskingMode === "unmasked_dpa_approved" &&
      !profile.terms.dpaGdprSigned
    ) {
      score -= 20;
      findings.push({
        severity: "critical",
        message: "Unmasked PII export enabled without a signed GDPR/CCPA DPA.",
      });
    }
  }

  if (!profile.security.autoCircuitBreakerEnabled) {
    score -= 6;
    findings.push({
      severity: "info",
      message: "Automated 401/replay circuit breaker is disabled.",
    });
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const grade: SecurityPostureReport["grade"] =
    clamped >= 90
      ? "A"
      : clamped >= 80
        ? "B"
        : clamped >= 65
          ? "C"
          : clamped >= 50
            ? "D"
            : "F";

  return { score: clamped, grade, findings };
}

export function evaluateApiGatewayRequest(
  profile: TenantHeadlessApiProfile,
  endpoint: ApiEndpointSpec,
  input: GatewaySimulationInput,
): GatewaySimulationResult {
  const passedChecks: string[] = [];
  const failedRules: GatewayRuleFailure[] = [];
  const appliedTransformations: string[] = [];

  if (!input.hasValidBearerToken) {
    failedRules.push({
      code: "AUTH_BEARER_INVALID",
      category: "security",
      message: "Missing or revoked OAuth2/API Bearer credential.",
    });
  } else {
    passedChecks.push("Scoped Bearer credential verified");
  }

  const resolved = resolveEffectiveEndpointAccess(profile, endpoint);
  const effectiveAccess = resolved.access;
  const effectiveRpmCap = resolved.effectiveRpm;

  // 1. Terms & Legal Gate
  if (profile.terms.status === "suspended_violation") {
    failedRules.push({
      code: "TOS_SUSPENDED_VIOLATION",
      category: "terms",
      message: `Tenant API suspended for T&C breach (${profile.terms.violationReason ?? "policy violation"}).`,
    });
  } else if (profile.terms.status !== "signed_active") {
    failedRules.push({
      code: "TOS_NOT_SIGNED",
      category: "terms",
      message: `API Terms & Conditions (${profile.terms.tosVersion}) are ${profile.terms.status}.`,
    });
  } else {
    passedChecks.push(`Signed API Terms (${profile.terms.tosVersion}) active`);
  }

  // 2. Delivery Mode & Endpoint Grant Gate
  const grant = profile.endpointGrants[endpoint.id];
  const grantExpired =
    Boolean(grant?.expiresAt) &&
    Number.isFinite(Date.parse(grant!.expiresAt!)) &&
    Date.parse(grant!.expiresAt!) < Date.now();

  if (endpoint.globallyDisabled) {
    failedRules.push({
      code: "ENDPOINT_GLOBALLY_DISABLED",
      category: "endpoint_grant",
      message: resolved.reason,
    });
  } else if (grantExpired) {
    failedRules.push({
      code: "ENDPOINT_GRANT_EXPIRED",
      category: "endpoint_grant",
      message: resolved.reason,
    });
  } else if (effectiveAccess === "blocked") {
    failedRules.push({
      code:
        endpoint.surface === "crm_backoffice"
          ? "CRM_ENDPOINT_HOSTED_ONLY"
          : "ENDPOINT_NOT_ENTITLED",
      category:
        endpoint.surface === "crm_backoffice" && profile.deliveryMode !== "full_headless_with_crm"
          ? "delivery_mode"
          : "endpoint_grant",
      message: resolved.reason,
    });
  } else if (effectiveAccess === "sandbox_only" && input.environment === "production") {
    failedRules.push({
      code: "SANDBOX_ONLY_RESTRICTION",
      category: "endpoint_grant",
      message: "Endpoint is entitled for Sandbox only — Production traffic rejected.",
    });
  } else if (effectiveAccess === "read_only" && endpoint.isWriteOperation) {
    failedRules.push({
      code: "READ_ONLY_MUTATION_BLOCKED",
      category: "endpoint_grant",
      message: "Endpoint is locked to Read-Only mode; write mutations are prohibited.",
    });
  } else {
    passedChecks.push(
      `Endpoint entitled (${effectiveAccess.replace("_", " ")} · ${input.environment})`,
    );
  }

  // 3. mTLS check
  if (
    (endpoint.requiresMtls ||
      (endpoint.surface === "crm_backoffice" && profile.security.requireMtlsForCrm)) &&
    !input.hasMtlsCert
  ) {
    failedRules.push({
      code: "MTLS_CLIENT_CERT_REQUIRED",
      category: "security",
      message: "Mutual TLS (mTLS) client certificate matching pinned fingerprint is required.",
    });
  } else if (endpoint.requiresMtls || endpoint.surface === "crm_backoffice") {
    passedChecks.push("mTLS client certificate fingerprint verified");
  }

  // 4. HMAC-SHA256 & replay window check
  if (endpoint.requiresHmac || (endpoint.isWriteOperation && profile.security.requireHmacSigning)) {
    if (!input.hasValidHmacSignature) {
      failedRules.push({
        code: "HMAC_SIGNATURE_INVALID",
        category: "security",
        message: "Missing or invalid X-PFaaS-Signature (HMAC-SHA256) digest.",
      });
    } else if (Math.abs(input.hmacTimestampSkewSec) > profile.security.hmacReplayWindowSec) {
      failedRules.push({
        code: "HMAC_REPLAY_WINDOW_EXCEEDED",
        category: "security",
        message: `Timestamp skew (${input.hmacTimestampSkewSec}s) exceeds anti-replay window (${profile.security.hmacReplayWindowSec}s).`,
      });
    } else {
      passedChecks.push(
        `HMAC-SHA256 verified (skew ${input.hmacTimestampSkewSec}s <= ${profile.security.hmacReplayWindowSec}s)`,
      );
    }
  }

  // 5. Idempotency-Key check
  if (
    endpoint.requiresIdempotency &&
    profile.security.requireIdempotencyKey &&
    !input.hasIdempotencyKey
  ) {
    failedRules.push({
      code: "IDEMPOTENCY_KEY_MISSING",
      category: "security",
      message: "Idempotency-Key header is mandatory to prevent duplicate provisioning or double payouts.",
    });
  } else if (endpoint.requiresIdempotency) {
    passedChecks.push("Idempotency-Key deduplication guard active");
    appliedTransformations.push("Idempotency replay ledger lock (24h TTL)");
  }

  // 6. Dual-approval header check (if configured on tenant grant)
  if (grant?.requireDualApprovalHeader && !input.hasDualApprovalHeader) {
    failedRules.push({
      code: "DUAL_APPROVAL_TOKEN_REQUIRED",
      category: "security",
      message: "X-PFaaS-CoSign-Token (secondary operator sign-off) required by tenant endpoint policy.",
    });
  } else if (grant?.requireDualApprovalHeader) {
    passedChecks.push("Secondary operator X-PFaaS-CoSign-Token validated");
  }

  // 7. IP / CIDR Allowlist check
  if (endpoint.requiresIpAllowlist || endpoint.surface === "crm_backoffice") {
    const cidrs = profile.security.allowedIpCidrs;
    if (cidrs.length === 0) {
      failedRules.push({
        code: "IP_ALLOWLIST_EMPTY",
        category: "network",
        message: "No static egress IP/CIDR configured for protected endpoint.",
      });
    } else if (!cidrs.some((cidr) => ipMatchesCidr(input.sourceIp, cidr))) {
      failedRules.push({
        code: "IP_NOT_ALLOWLISTED",
        category: "network",
        message: `Caller IP ${input.sourceIp || "(empty)"} is outside tenant CIDR allowlist (${cidrs.join(", ")}).`,
      });
    } else {
      passedChecks.push(`Source IP ${input.sourceIp} matched CIDR allowlist`);
    }
  }

  // 8. CORS Origin pinning for browser-facing headless surfaces
  if (
    (endpoint.surface === "trader_frontend" || endpoint.surface === "storefront_checkout") &&
    input.origin.trim() !== ""
  ) {
    const origins = profile.security.allowedCorsOrigins;
    if (!isValidCorsOrigin(input.origin)) {
      failedRules.push({
        code: "CORS_ORIGIN_MALFORMED",
        category: "network",
        message: `Origin "${input.origin}" is invalid or uses forbidden wildcard.`,
      });
    } else if (origins.length > 0 && !origins.includes(input.origin.trim())) {
      failedRules.push({
        code: "CORS_ORIGIN_NOT_PINNED",
        category: "network",
        message: `Origin "${input.origin}" is not pinned in tenant allowedCorsOrigins.`,
      });
    } else if (origins.length > 0) {
      passedChecks.push(`CORS origin "${input.origin}" matched pinned frontend domain`);
    }
  }

  // 9. Single-call CRM payout cap
  if (
    endpoint.isPayoutExecution &&
    typeof input.payoutAmountUsd === "number" &&
    input.payoutAmountUsd > profile.security.maxPayoutApiSingleCallUsd
  ) {
    failedRules.push({
      code: "PAYOUT_API_CEILING_EXCEEDED",
      category: "security",
      message: `Requested payout ($${input.payoutAmountUsd.toLocaleString()}) exceeds single-call CRM API ceiling ($${profile.security.maxPayoutApiSingleCallUsd.toLocaleString()}).`,
    });
  }

  // 10. Rate limit check
  if (effectiveRpmCap > 0 && input.currentRpmLoad > effectiveRpmCap) {
    failedRules.push({
      code: "RATE_LIMIT_EXCEEDED",
      category: "rate_limit",
      message: `Current RPM (${input.currentRpmLoad}) exceeds endpoint policy cap (${effectiveRpmCap} RPM).`,
    });
  } else if (effectiveRpmCap > 0) {
    passedChecks.push(`Within endpoint quota (${input.currentRpmLoad} / ${effectiveRpmCap} RPM)`);
  }

  // 11. PII redaction / GDPR DPA gate
  if (endpoint.exposesPii) {
    if (
      endpoint.id === "ep-crm-kyc-docs" &&
      (profile.security.piiMaskingMode !== "unmasked_dpa_approved" || !profile.terms.dpaGdprSigned)
    ) {
      failedRules.push({
        code: "PII_DPA_UNMASKED_REQUIRED",
        category: "pii",
        message:
          "Raw KYC document export requires both signed GDPR DPA and unmasked_dpa_approved PII policy.",
      });
    } else if (profile.security.piiMaskingMode === "strict_masked") {
      appliedTransformations.push("PII redactor: email/phone/IBAN/KYC IDs strictly masked");
    } else if (profile.security.piiMaskingMode === "partial_last4") {
      appliedTransformations.push("PII redactor: partial last-4 visibility applied");
    } else {
      appliedTransformations.push("PII unmasked under signed GDPR/CCPA DPA (access logged)");
    }
  }

  if (profile.security.noResellWatermarkEnforced) {
    appliedTransformations.push("Anti-resell X-PFaaS-Tenant-Watermark header injected");
  }

  // Determine HTTP status & verdict
  if (failedRules.length > 0) {
    const hasAuthFail = failedRules.some((r) => r.code === "AUTH_BEARER_INVALID");
    const hasTosViolation = failedRules.some((r) => r.code === "TOS_SUSPENDED_VIOLATION");
    const hasRateLimit = failedRules.some((r) => r.category === "rate_limit");
    const hasIdempotency = failedRules.some((r) => r.code === "IDEMPOTENCY_KEY_MISSING");
    const httpStatus: GatewaySimulationResult["httpStatus"] = hasAuthFail
      ? 401
      : hasTosViolation
        ? 451
        : hasRateLimit
          ? 429
          : hasIdempotency
            ? 422
            : 403;

    return {
      decision: "DENY",
      httpStatus,
      effectiveAccess,
      effectiveRpmCap,
      passedChecks,
      failedRules,
      appliedTransformations,
    };
  }

  return {
    decision: effectiveAccess === "sandbox_only" ? "ALLOW_SANDBOX_ONLY" : "ALLOW",
    httpStatus: 200,
    effectiveAccess,
    effectiveRpmCap,
    passedChecks,
    failedRules: [],
    appliedTransformations,
  };
}

/* ------------------------------------------------------------------ */
/* Seed State (Aligned with real platform seed tenants)                */
/* ------------------------------------------------------------------ */

function buildDefaultState(): HeadlessApiGovernanceState {
  return {
    catalog: API_ENDPOINT_CATALOG.map((e) => ({ ...e })),
    tenants: [
      {
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        plan: "enterprise",
        deliveryMode: "hybrid_headless_trader",
        customFrontendDomain: "https://portal.alphacapital.io",
        terms: {
          status: "signed_active",
          tosVersion: CURRENT_API_TOS_VERSION,
          crmAddendumSigned: false,
          crmAddendumVersion: null,
          dpaGdprSigned: true,
          noSubResellAttested: true,
          acceptedClauseIds: ["clause-no-resell", "clause-disclosures", "clause-security-posture"],
          signatoryName: "Elena Rostova",
          signatoryTitle: "Chief Operating Officer",
          signedAt: "2026-10-14T09:20:00Z",
        },
        security: {
          requireMtlsForCrm: true,
          mtlsCertFingerprint: null,
          requireHmacSigning: true,
          hmacReplayWindowSec: 30,
          requireIdempotencyKey: true,
          allowedIpCidrs: ["185.214.12.0/24", "34.142.88.19/32"],
          allowedCorsOrigins: [
            "https://portal.alphacapital.io",
            "https://checkout.alphacapital.io",
          ],
          piiMaskingMode: "strict_masked",
          maxRpmGlobal: 1200,
          maxRpmCrm: 60,
          maxPayoutApiSingleCallUsd: 10_000,
          autoCircuitBreakerEnabled: true,
          max401PerMinuteBeforeLock: 60,
          noResellWatermarkEnforced: true,
        },
        endpointGrants: {
          "ep-trader-orders": {
            access: "production_allowed",
            customRpmCap: 350,
            grantedBy: "Platform Security Ops",
            grantedAt: "2026-11-02T14:10:00Z",
            note: "Approved for custom React web terminal after load test.",
          },
        },
        monthlyApiCalls: 14_820_400,
        crmApiCalls30d: 0,
        blockedCalls30d: 412,
        lastAuditAt: "2026-12-27T18:00:00Z",
      },
      {
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        plan: "institutional",
        deliveryMode: "full_headless_with_crm",
        customFrontendDomain: "https://app.gammafutures.com",
        terms: {
          status: "signed_active",
          tosVersion: CURRENT_API_TOS_VERSION,
          crmAddendumSigned: true,
          crmAddendumVersion: CURRENT_CRM_ADDENDUM_VERSION,
          dpaGdprSigned: true,
          noSubResellAttested: true,
          acceptedClauseIds: API_TERMS_CLAUSES.map((c) => c.id),
          signatoryName: "Marcus Vance",
          signatoryTitle: "Managing Director & General Counsel",
          signedAt: "2026-09-04T16:45:00Z",
        },
        security: {
          requireMtlsForCrm: true,
          mtlsCertFingerprint: "SHA256:9F:3A:8B:44:C1:0E:7D:21:6A:55:B2:E9",
          requireHmacSigning: true,
          hmacReplayWindowSec: 20,
          requireIdempotencyKey: true,
          allowedIpCidrs: ["198.51.100.0/28", "203.0.113.42/32"],
          allowedCorsOrigins: ["https://app.gammafutures.com", "https://trade.gammafutures.com"],
          piiMaskingMode: "partial_last4",
          maxRpmGlobal: 2400,
          maxRpmCrm: 120,
          maxPayoutApiSingleCallUsd: 25_000,
          autoCircuitBreakerEnabled: true,
          max401PerMinuteBeforeLock: 30,
          noResellWatermarkEnforced: true,
        },
        endpointGrants: {
          "ep-trader-orders": {
            access: "production_allowed",
            customRpmCap: 600,
            grantedBy: "Platform Root",
            grantedAt: "2026-09-10T10:00:00Z",
          },
          "ep-crm-traders": {
            access: "read_only",
            customRpmCap: 120,
            grantedBy: "Platform Root",
            grantedAt: "2026-09-10T10:00:00Z",
            note: "Read-only CRM sync to internal Salesforce desk.",
          },
          "ep-crm-provision": {
            access: "production_allowed",
            customRpmCap: 60,
            grantedBy: "Platform Root",
            grantedAt: "2026-09-10T10:00:00Z",
            note: "Institutional Rithmic/CQG provisioning bridge.",
          },
          "ep-crm-reset": {
            access: "production_allowed",
            customRpmCap: 60,
            grantedBy: "Platform Root",
            grantedAt: "2026-09-10T10:00:00Z",
          },
          "ep-crm-payout-approve": {
            access: "sandbox_only",
            customRpmCap: 15,
            requireDualApprovalHeader: true,
            grantedBy: "Platform Risk Committee",
            grantedAt: "2026-12-10T11:30:00Z",
            note: "Staged in Sandbox pending SOC2 payout-webhook verification.",
          },
        },
        monthlyApiCalls: 31_450_000,
        crmApiCalls30d: 482_900,
        blockedCalls30d: 189,
        lastAuditAt: "2026-12-28T04:15:00Z",
      },
      {
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        plan: "growth",
        deliveryMode: "white_label_hosted",
        customFrontendDomain: null,
        terms: {
          status: "signed_active",
          tosVersion: CURRENT_API_TOS_VERSION,
          crmAddendumSigned: false,
          crmAddendumVersion: null,
          dpaGdprSigned: false,
          noSubResellAttested: true,
          acceptedClauseIds: ["clause-no-resell", "clause-disclosures", "clause-security-posture"],
          signatoryName: "Tariq Al-Mansoor",
          signatoryTitle: "Founder",
          signedAt: "2026-11-18T12:00:00Z",
        },
        security: {
          requireMtlsForCrm: true,
          mtlsCertFingerprint: null,
          requireHmacSigning: true,
          hmacReplayWindowSec: 30,
          requireIdempotencyKey: true,
          allowedIpCidrs: [],
          allowedCorsOrigins: ["https://betatrading.com"],
          piiMaskingMode: "strict_masked",
          maxRpmGlobal: 500,
          maxRpmCrm: 0,
          maxPayoutApiSingleCallUsd: 0,
          autoCircuitBreakerEnabled: true,
          max401PerMinuteBeforeLock: 50,
          noResellWatermarkEnforced: true,
        },
        endpointGrants: {},
        monthlyApiCalls: 1_920_000,
        crmApiCalls30d: 0,
        blockedCalls30d: 1_840,
        lastAuditAt: "2026-12-26T09:00:00Z",
      },
      {
        tenantId: "tenant-delta",
        tenantName: "Delta Equities",
        plan: "enterprise",
        deliveryMode: "hybrid_headless_trader",
        customFrontendDomain: "https://desk.deltaequities.io",
        terms: {
          status: "pending_verification",
          tosVersion: CURRENT_API_TOS_VERSION,
          crmAddendumSigned: false,
          crmAddendumVersion: null,
          dpaGdprSigned: true,
          noSubResellAttested: true,
          acceptedClauseIds: ["clause-no-resell", "clause-disclosures", "clause-security-posture"],
          signatoryName: "Claire Beaumont",
          signatoryTitle: "Head of Engineering",
          signedAt: "2026-12-22T15:30:00Z",
        },
        security: {
          requireMtlsForCrm: true,
          mtlsCertFingerprint: null,
          requireHmacSigning: false,
          hmacReplayWindowSec: 60,
          requireIdempotencyKey: true,
          allowedIpCidrs: ["52.14.99.200/32"],
          allowedCorsOrigins: ["https://desk.deltaequities.io"],
          piiMaskingMode: "strict_masked",
          maxRpmGlobal: 900,
          maxRpmCrm: 40,
          maxPayoutApiSingleCallUsd: 5_000,
          autoCircuitBreakerEnabled: true,
          max401PerMinuteBeforeLock: 40,
          noResellWatermarkEnforced: true,
        },
        endpointGrants: {},
        monthlyApiCalls: 6_140_000,
        crmApiCalls30d: 0,
        blockedCalls30d: 924,
        lastAuditAt: "2026-12-27T21:10:00Z",
      },
    ],
    requests: [
      {
        id: "HREQ-401",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        requestedDeliveryMode: "full_headless_with_crm",
        requestedEndpointIds: ["ep-crm-traders", "ep-crm-provision", "ep-crm-reset"],
        requestedOrigin: "https://portal.alphacapital.io",
        requestedCidrs: ["185.214.12.0/24", "34.142.88.19/32"],
        businessJustification:
          "Replacing manual Zapier provisioning with direct server-to-server challenge creation and HubSpot CRM read-only sync under mTLS.",
        acceptedClauseIds: API_TERMS_CLAUSES.map((c) => c.id),
        signatoryName: "Elena Rostova",
        signatoryTitle: "Chief Operating Officer",
        status: "pending",
        submittedAt: "2026-12-28T05:40:00Z",
        submittedBy: "Elena Rostova (Alpha Admin)",
      },
      {
        id: "HREQ-402",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        requestedDeliveryMode: "hybrid_headless_trader",
        requestedEndpointIds: [
          "ep-trader-auth",
          "ep-trader-accounts",
          "ep-trader-trades",
          "ep-trader-objectives",
          "ep-trader-payout-req",
        ],
        requestedOrigin: "https://app.betatrading.com",
        requestedCidrs: ["45.67.89.10/32"],
        businessJustification:
          "Migrating from provider white-label portal to custom Next.js Trader Frontend while keeping Provider-Hosted Prop CRM.",
        acceptedClauseIds: ["clause-no-resell", "clause-disclosures", "clause-security-posture"],
        signatoryName: "Tariq Al-Mansoor",
        signatoryTitle: "Founder",
        status: "pending",
        submittedAt: "2026-12-28T06:15:00Z",
        submittedBy: "Tariq Al-Mansoor (Beta Admin)",
      },
    ],
    enforcementEvents: [
      {
        id: "EVT-901",
        timestamp: "2026-12-28T16:48:12Z",
        tenantId: "tenant-alpha",
        tenantName: "Alpha Capital",
        endpointId: "ep-crm-provision",
        method: "POST",
        path: "/v2/crm/accounts/provision",
        environment: "production",
        sourceIp: "185.214.12.44",
        origin: "",
        decision: "DENY",
        httpStatus: 403,
        ruleCodes: ["CRM_ENDPOINT_HOSTED_ONLY", "MTLS_CLIENT_CERT_REQUIRED"],
        summary: "Blocked direct CRM provisioning attempt — tenant is on Hybrid Headless without CRM Addendum or mTLS cert.",
        source: "gateway_live",
      },
      {
        id: "EVT-902",
        timestamp: "2026-12-28T16:22:05Z",
        tenantId: "tenant-beta",
        tenantName: "Beta Trading",
        endpointId: "ep-trader-accounts",
        method: "GET",
        path: "/v2/trader/accounts",
        environment: "production",
        sourceIp: "45.67.89.10",
        origin: "https://rival-reseller.example.com",
        decision: "DENY",
        httpStatus: 403,
        ruleCodes: ["ENDPOINT_NOT_ENTITLED", "CORS_ORIGIN_NOT_PINNED"],
        summary: "White-label tenant attempted cross-origin browser call from unpinned domain.",
        source: "gateway_live",
      },
      {
        id: "EVT-903",
        timestamp: "2026-12-28T15:54:33Z",
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        endpointId: "ep-crm-provision",
        method: "POST",
        path: "/v2/crm/accounts/provision",
        environment: "production",
        sourceIp: "198.51.100.4",
        origin: "",
        decision: "DENY",
        httpStatus: 403,
        ruleCodes: ["MTLS_CLIENT_CERT_REQUIRED"],
        summary: "CRM request arrived from allowlisted CIDR but lacked pinned mTLS client certificate.",
        source: "gateway_live",
      },
      {
        id: "EVT-904",
        timestamp: "2026-12-28T15:11:19Z",
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        endpointId: "ep-crm-reset",
        method: "POST",
        path: "/v2/crm/accounts/:id/reset",
        environment: "production",
        sourceIp: "203.0.113.42",
        origin: "",
        decision: "DENY",
        httpStatus: 403,
        ruleCodes: ["HMAC_REPLAY_WINDOW_EXCEEDED"],
        summary: "HMAC timestamp skew (94s) exceeded 20s anti-replay window on account reset mutation.",
        source: "gateway_live",
      },
      {
        id: "EVT-905",
        timestamp: "2026-12-28T14:40:02Z",
        tenantId: "tenant-gamma",
        tenantName: "Gamma Futures",
        endpointId: "ep-crm-payout-approve",
        method: "POST",
        path: "/v2/crm/payouts/:id/approve",
        environment: "sandbox",
        sourceIp: "203.0.113.42",
        origin: "",
        decision: "DENY",
        httpStatus: 403,
        ruleCodes: ["DUAL_APPROVAL_TOKEN_REQUIRED", "PAYOUT_API_CEILING_EXCEEDED"],
        summary: "Sandbox payout call ($48,000) exceeded $25,000 single-call ceiling without X-PFaaS-CoSign-Token.",
        source: "gateway_live",
      },
      {
        id: "EVT-906",
        timestamp: "2026-12-28T13:18:47Z",
        tenantId: "tenant-delta",
        tenantName: "Delta Equities",
        endpointId: "ep-trader-orders",
        method: "POST",
        path: "/v2/trader/orders",
        environment: "production",
        sourceIp: "52.14.99.200",
        origin: "https://desk.deltaequities.io",
        decision: "DENY",
        httpStatus: 403,
        ruleCodes: ["TOS_NOT_SIGNED", "HMAC_SIGNATURE_INVALID"],
        summary: "Rejected headless order placement — API Terms & Conditions still pending_verification.",
        source: "gateway_live",
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Persistent Reactive Cross-App Store                                 */
/* ------------------------------------------------------------------ */

let storeVersion = 0;
let cachedRaw: string | null = null;
let cachedState: HeadlessApiGovernanceState | null = null;
const SERVER_DEFAULT = buildDefaultState();
const listeners = new Set<() => void>();
let storageBound = false;

function notify() {
  storeVersion += 1;
  cachedRaw = null;
  cachedState = null;
  listeners.forEach((fn) => fn());
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(HEADLESS_API_EVENT));
    } catch {
      /* ignore */
    }
  }
}

function bindStorage() {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === HEADLESS_API_STORAGE_KEY || e.key === null) {
      storeVersion += 1;
      cachedRaw = null;
      cachedState = null;
      listeners.forEach((fn) => fn());
    }
  });
  window.addEventListener(HEADLESS_API_EVENT, () => {
    storeVersion += 1;
    cachedRaw = null;
    cachedState = null;
    listeners.forEach((fn) => fn());
  });
}

export function subscribeHeadlessApiGovernance(listener: () => void): () => void {
  bindStorage();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getHeadlessApiGovernanceVersion(): number {
  return storeVersion;
}

export function readHeadlessApiGovernance(): HeadlessApiGovernanceState {
  if (typeof window === "undefined") return SERVER_DEFAULT;
  try {
    const raw = window.localStorage.getItem(HEADLESS_API_STORAGE_KEY);
    if (raw && raw === cachedRaw && cachedState) return cachedState;
    if (raw) {
      const parsed = JSON.parse(raw) as HeadlessApiGovernanceState;
      if (
        parsed &&
        Array.isArray(parsed.catalog) &&
        Array.isArray(parsed.tenants) &&
        Array.isArray(parsed.requests)
      ) {
        const normalized: HeadlessApiGovernanceState = {
          ...parsed,
          enforcementEvents: Array.isArray(parsed.enforcementEvents)
            ? parsed.enforcementEvents
            : buildDefaultState().enforcementEvents,
        };
        cachedRaw = raw;
        cachedState = normalized;
        return normalized;
      }
    }
  } catch {
    /* fall through to seed */
  }
  const fresh = buildDefaultState();
  cachedRaw = null;
  cachedState = fresh;
  return fresh;
}

function writeHeadlessApiGovernance(next: HeadlessApiGovernanceState): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(HEADLESS_API_STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedState = next;
  } catch {
    /* ignore storage quota */
  }
  notify();
}

export function resetHeadlessApiGovernanceStore(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(HEADLESS_API_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
  notify();
}

export function getTenantHeadlessApiProfile(
  tenantId: string,
  tenantNameFallback?: string,
): TenantHeadlessApiProfile {
  const state = readHeadlessApiGovernance();
  const found = state.tenants.find((t) => t.tenantId === tenantId);
  if (found) return found;
  return {
    tenantId,
    tenantName: tenantNameFallback ?? tenantId,
    plan: "growth",
    deliveryMode: "white_label_hosted",
    customFrontendDomain: null,
    terms: {
      status: "not_signed",
      tosVersion: CURRENT_API_TOS_VERSION,
      crmAddendumSigned: false,
      crmAddendumVersion: null,
      dpaGdprSigned: false,
      noSubResellAttested: false,
      acceptedClauseIds: [],
      signatoryName: null,
      signatoryTitle: null,
      signedAt: null,
    },
    security: {
      requireMtlsForCrm: true,
      mtlsCertFingerprint: null,
      requireHmacSigning: true,
      hmacReplayWindowSec: 30,
      requireIdempotencyKey: true,
      allowedIpCidrs: [],
      allowedCorsOrigins: [],
      piiMaskingMode: "strict_masked",
      maxRpmGlobal: 500,
      maxRpmCrm: 0,
      maxPayoutApiSingleCallUsd: 0,
      autoCircuitBreakerEnabled: true,
      max401PerMinuteBeforeLock: 50,
      noResellWatermarkEnforced: true,
    },
    endpointGrants: {},
    monthlyApiCalls: 0,
    crmApiCalls30d: 0,
    blockedCalls30d: 0,
    lastAuditAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Mutations (Platform Super Admin & Prop Firm Admin)                  */
/* ------------------------------------------------------------------ */

function ensureTenantInState(
  state: HeadlessApiGovernanceState,
  tenantId: string,
  tenantNameFallback?: string,
  planFallback?: TenantHeadlessApiProfile["plan"],
): TenantHeadlessApiProfile[] {
  if (state.tenants.some((t) => t.tenantId === tenantId)) return state.tenants;
  const created = getTenantHeadlessApiProfile(tenantId, tenantNameFallback);
  if (planFallback) created.plan = planFallback;
  return [...state.tenants, created];
}

export function ensureTenantHeadlessProfile(
  tenantId: string,
  tenantName: string,
  plan?: TenantHeadlessApiProfile["plan"],
): TenantHeadlessApiProfile {
  const state = readHeadlessApiGovernance();
  const existing = state.tenants.find((t) => t.tenantId === tenantId);
  if (existing) return existing;
  const profile = getTenantHeadlessApiProfile(tenantId, tenantName);
  if (plan) profile.plan = plan;
  writeHeadlessApiGovernance({ ...state, tenants: [...state.tenants, profile] });
  return profile;
}

export function updateTenantDeliveryMode(
  tenantId: string,
  deliveryMode: FrontendDeliveryMode,
  actor: string,
  customFrontendDomain?: string | null,
  tenantNameFallback?: string,
): void {
  const state = readHeadlessApiGovernance();
  const now = new Date().toISOString();
  const baseTenants = ensureTenantInState(state, tenantId, tenantNameFallback);
  const nextTenants = baseTenants.map((t) => {
    if (t.tenantId !== tenantId) return t;
    // Downgrading out of full_headless_with_crm automatically revokes active CRM endpoint grants
    const nextGrants = { ...t.endpointGrants };
    if (deliveryMode !== "full_headless_with_crm") {
      for (const ep of state.catalog) {
        if (ep.surface === "crm_backoffice" && nextGrants[ep.id]) {
          nextGrants[ep.id] = {
            ...nextGrants[ep.id],
            access: "blocked",
            grantedBy: actor,
            grantedAt: now,
            note: `Auto-blocked when switching delivery mode to ${deliveryMode}.`,
          };
        }
      }
    }
    return {
      ...t,
      deliveryMode,
      customFrontendDomain:
        customFrontendDomain !== undefined ? customFrontendDomain : t.customFrontendDomain,
      endpointGrants: nextGrants,
      lastAuditAt: now,
    };
  });
  writeHeadlessApiGovernance({ ...state, tenants: nextTenants });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId,
    actor,
    title: "API Delivery Mode Updated",
    detail: `Updated delivery mode to ${deliveryMode} for ${tenantId}.`,
    severity: deliveryMode === "full_headless_with_crm" ? "warning" : "info",
  });
}

export function setTenantEndpointGrant(
  tenantId: string,
  endpointId: string,
  grant: TenantEndpointGrant,
  actor: string,
  tenantNameFallback?: string,
): void {
  const state = readHeadlessApiGovernance();
  const now = new Date().toISOString();
  const ep = state.catalog.find((e) => e.id === endpointId);
  const baseTenants = ensureTenantInState(state, tenantId, tenantNameFallback);
  const nextTenants = baseTenants.map((t) => {
    if (t.tenantId !== tenantId) return t;
    return {
      ...t,
      endpointGrants: {
        ...t.endpointGrants,
        [endpointId]: {
          ...grant,
          grantedBy: grant.grantedBy ?? actor,
          grantedAt: grant.grantedAt ?? now,
        },
      },
      lastAuditAt: now,
    };
  });
  writeHeadlessApiGovernance({ ...state, tenants: nextTenants });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId,
    actor,
    title: `Endpoint Policy Updated (${ep?.path ?? endpointId})`,
    detail: `Set ${ep?.path ?? endpointId} to ${grant.access} for ${tenantId}.`,
    severity: ep?.surface === "crm_backoffice" ? "warning" : "info",
  });
}

export function updateTenantSecurityPolicy(
  tenantId: string,
  patch: Partial<TenantApiSecurityPolicy>,
  actor: string,
  tenantNameFallback?: string,
): void {
  const state = readHeadlessApiGovernance();
  const now = new Date().toISOString();
  const baseTenants = ensureTenantInState(state, tenantId, tenantNameFallback);
  const nextTenants = baseTenants.map((t) =>
    t.tenantId === tenantId
      ? {
          ...t,
          security: { ...t.security, ...patch },
          lastAuditAt: now,
        }
      : t,
  );
  writeHeadlessApiGovernance({ ...state, tenants: nextTenants });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId,
    actor,
    title: "Headless API Security Policy Saved",
    detail: `Updated zero-trust API security rules for ${tenantId}.`,
    severity: "info",
  });
}

export function updateTenantTermsStatus(
  tenantId: string,
  patch: Partial<TenantApiTermsRecord>,
  actor: string,
  tenantNameFallback?: string,
): void {
  const state = readHeadlessApiGovernance();
  const now = new Date().toISOString();
  const baseTenants = ensureTenantInState(state, tenantId, tenantNameFallback);
  const nextTenants = baseTenants.map((t) =>
    t.tenantId === tenantId
      ? {
          ...t,
          terms: { ...t.terms, ...patch },
          lastAuditAt: now,
        }
      : t,
  );
  writeHeadlessApiGovernance({ ...state, tenants: nextTenants });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId,
    actor,
    title: "API Terms & Conditions Updated",
    detail: `Updated T&C status (${patch.status ?? "addendum"}) for ${tenantId}.`,
    severity: patch.status === "suspended_violation" ? "critical" : "info",
  });
}

export function suspendTenantApiForViolation(
  tenantId: string,
  actor: string,
  reason: string,
  tenantNameFallback?: string,
): void {
  const state = readHeadlessApiGovernance();
  const now = new Date().toISOString();
  const baseTenants = ensureTenantInState(state, tenantId, tenantNameFallback);
  const nextTenants = baseTenants.map((t) => {
    if (t.tenantId !== tenantId) return t;
    return {
      ...t,
      terms: {
        ...t.terms,
        status: "suspended_violation" as const,
        violationReason: reason,
      },
      lastAuditAt: now,
    };
  });
  writeHeadlessApiGovernance({ ...state, tenants: nextTenants });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId,
    actor,
    title: "Headless & CRM API Access Suspended",
    detail: `Immediate API lockout enforced for ${tenantId}: ${reason}`,
    severity: "critical",
  });
}

export function addCatalogEndpoint(
  spec: Omit<ApiEndpointSpec, "id"> & { id?: string },
): ApiEndpointSpec {
  const state = readHeadlessApiGovernance();
  const normalizedPath = spec.path.trim().startsWith("/")
    ? spec.path.trim()
    : `/${spec.path.trim()}`;
  const duplicate = state.catalog.some(
    (e) =>
      e.method === spec.method &&
      e.path.trim().toLowerCase() === normalizedPath.toLowerCase(),
  );
  if (duplicate) {
    throw new Error(`Endpoint ${spec.method} ${normalizedPath} already exists in catalog.`);
  }
  const slug = normalizedPath
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  const id =
    spec.id?.trim() ||
    `ep-${spec.surface === "crm_backoffice" ? "crm-" : ""}${slug}-${Math.floor(100 + Math.random() * 899)}`;
  const created: ApiEndpointSpec = {
    ...spec,
    id,
    path: normalizedPath,
    title: spec.title.trim(),
    description: spec.description.trim(),
  };
  writeHeadlessApiGovernance({
    ...state,
    catalog: [...state.catalog, created],
  });
  return created;
}

export function updateCatalogEndpointSpec(
  endpointId: string,
  patch: Partial<Omit<ApiEndpointSpec, "id">>,
): void {
  const state = readHeadlessApiGovernance();
  const nextCatalog = state.catalog.map((ep) =>
    ep.id === endpointId ? { ...ep, ...patch } : ep,
  );
  writeHeadlessApiGovernance({ ...state, catalog: nextCatalog });
}

export function updateCatalogEndpointDefault(
  endpointId: string,
  patch: Partial<
    Pick<
      ApiEndpointSpec,
      | "defaultAccess"
      | "requiresMtls"
      | "requiresHmac"
      | "requiresIdempotency"
      | "requiresIpAllowlist"
      | "defaultRpmCap"
    >
  >,
): void {
  updateCatalogEndpointSpec(endpointId, patch);
}

export function applyHeadlessFrontendBundle(
  tenantId: string,
  actor: string,
  tenantNameFallback?: string,
): void {
  const state = readHeadlessApiGovernance();
  const now = new Date().toISOString();
  const baseTenants = ensureTenantInState(state, tenantId, tenantNameFallback);
  const nextTenants = baseTenants.map((t) => {
    if (t.tenantId !== tenantId) return t;
    const nextGrants = { ...t.endpointGrants };
    for (const ep of state.catalog) {
      if (ep.surface === "crm_backoffice") {
        nextGrants[ep.id] = {
          ...nextGrants[ep.id],
          access: "blocked",
          grantedBy: actor,
          grantedAt: now,
          note: "Provider-hosted CRM remains locked by Standard Headless Frontend bundle.",
        };
      } else {
        nextGrants[ep.id] = {
          ...nextGrants[ep.id],
          access: "production_allowed",
          grantedBy: actor,
          grantedAt: now,
          note: "Enabled via Standard Headless Frontend bundle.",
        };
      }
    }
    return {
      ...t,
      deliveryMode:
        t.deliveryMode === "white_label_hosted"
          ? ("hybrid_headless_trader" as const)
          : t.deliveryMode,
      endpointGrants: nextGrants,
      lastAuditAt: now,
    };
  });
  writeHeadlessApiGovernance({ ...state, tenants: nextTenants });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId,
    actor,
    title: "Headless Frontend Bundle Applied",
    detail: `Enabled all non-CRM Headless APIs for ${tenantId} while keeping CRM endpoints blocked.`,
    severity: "info",
  });
}

export function lockAllTenantCrmEndpoints(
  tenantId: string,
  actor: string,
  reason?: string,
  tenantNameFallback?: string,
): void {
  const state = readHeadlessApiGovernance();
  const now = new Date().toISOString();
  const baseTenants = ensureTenantInState(state, tenantId, tenantNameFallback);
  const nextTenants = baseTenants.map((t) => {
    if (t.tenantId !== tenantId) return t;
    const nextGrants = { ...t.endpointGrants };
    for (const ep of state.catalog) {
      if (ep.surface === "crm_backoffice") {
        nextGrants[ep.id] = {
          ...nextGrants[ep.id],
          access: "blocked",
          grantedBy: actor,
          grantedAt: now,
          note: reason ?? "Locked by Platform Super Admin (CRM hosted-only enforced).",
        };
      }
    }
    return {
      ...t,
      deliveryMode:
        t.deliveryMode === "full_headless_with_crm"
          ? ("hybrid_headless_trader" as const)
          : t.deliveryMode,
      endpointGrants: nextGrants,
      lastAuditAt: now,
    };
  });
  writeHeadlessApiGovernance({ ...state, tenants: nextTenants });
  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId,
    actor,
    title: "All CRM Endpoints Locked",
    detail: `Locked all provider-hosted CRM endpoints for ${tenantId}.`,
    severity: "warning",
  });
}

export function recordGatewayEnforcementEvent(
  event: Omit<GatewayEnforcementEvent, "id" | "timestamp">,
): GatewayEnforcementEvent {
  const state = readHeadlessApiGovernance();
  const created: GatewayEnforcementEvent = {
    ...event,
    id: `EVT-${Math.floor(1000 + Math.random() * 8999)}`,
    timestamp: new Date().toISOString(),
  };
  const nextEvents = [created, ...state.enforcementEvents].slice(0, 50);
  const nextTenants =
    event.decision === "DENY"
      ? state.tenants.map((t) =>
          t.tenantId === event.tenantId
            ? { ...t, blockedCalls30d: t.blockedCalls30d + 1 }
            : t,
        )
      : state.tenants;
  writeHeadlessApiGovernance({
    ...state,
    tenants: nextTenants,
    enforcementEvents: nextEvents,
  });
  return created;
}

export function submitEndpointAccessRequest(input: {
  tenantId: string;
  tenantName: string;
  requestedDeliveryMode: FrontendDeliveryMode;
  requestedEndpointIds: string[];
  requestedOrigin: string;
  requestedCidrs: string[];
  businessJustification: string;
  acceptedClauseIds: string[];
  signatoryName: string;
  signatoryTitle: string;
  submittedBy: string;
}): EndpointAccessRequest {
  const state = readHeadlessApiGovernance();
  const req: EndpointAccessRequest = {
    id: `HREQ-${Math.floor(410 + Math.random() * 580)}`,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    requestedDeliveryMode: input.requestedDeliveryMode,
    requestedEndpointIds: input.requestedEndpointIds,
    requestedOrigin: input.requestedOrigin.trim(),
    requestedCidrs: input.requestedCidrs.map((c) => c.trim()).filter(Boolean),
    businessJustification: input.businessJustification.trim(),
    acceptedClauseIds: input.acceptedClauseIds,
    signatoryName: input.signatoryName.trim(),
    signatoryTitle: input.signatoryTitle.trim(),
    status: "pending",
    submittedAt: new Date().toISOString(),
    submittedBy: input.submittedBy,
  };

  writeHeadlessApiGovernance({
    ...state,
    requests: [req, ...state.requests],
  });

  publishCrossAppEvent({
    type: "saas.upgrade-requested",
    source: "prop-admin",
    tenantId: input.tenantId,
    actor: input.submittedBy,
    title: `Headless / CRM API Request (${req.id})`,
    detail: `${input.tenantName} requested ${input.requestedDeliveryMode} with ${input.requestedEndpointIds.length} endpoint(s).`,
    severity: input.requestedDeliveryMode === "full_headless_with_crm" ? "warning" : "info",
    targetView: "headless-api-governance",
  });

  return req;
}

export function decideEndpointAccessRequest(
  requestId: string,
  decision: "approved_sandbox" | "approved_production" | "rejected",
  actor: string,
  note?: string,
  approvedEndpointIds?: string[],
): EndpointAccessRequest | null {
  const state = readHeadlessApiGovernance();
  const target = state.requests.find((r) => r.id === requestId);
  if (!target) return null;

  const now = new Date().toISOString();
  const updatedReq: EndpointAccessRequest = {
    ...target,
    status: decision,
    decidedAt: now,
    decidedBy: actor,
    decisionNote: note,
  };

  const nextRequests = state.requests.map((r) => (r.id === requestId ? updatedReq : r));
  let nextTenants = state.tenants;

  if (decision === "approved_sandbox" || decision === "approved_production") {
    const grantAccess: EndpointAccessLevel =
      decision === "approved_production" ? "production_allowed" : "sandbox_only";

    const selectiveIds =
      Array.isArray(approvedEndpointIds) && approvedEndpointIds.length > 0
        ? target.requestedEndpointIds.filter((id) => approvedEndpointIds.includes(id))
        : target.requestedEndpointIds;

    const grantedSet = selectiveIds.length > 0 ? selectiveIds : target.requestedEndpointIds;
    const includesCrmGrant = grantedSet.some((epId) => {
      const spec = state.catalog.find((e) => e.id === epId);
      return spec?.surface === "crm_backoffice" || epId.startsWith("ep-crm-");
    });
    const effectiveMode: FrontendDeliveryMode =
      includesCrmGrant
        ? "full_headless_with_crm"
        : target.requestedDeliveryMode === "full_headless_with_crm"
          ? "hybrid_headless_trader"
          : target.requestedDeliveryMode;

    const baseList = ensureTenantInState(state, target.tenantId, target.tenantName);

    nextTenants = baseList.map((t) => {
      if (t.tenantId !== target.tenantId) return t;
      const nextGrants = { ...t.endpointGrants };
      for (const epId of grantedSet) {
        nextGrants[epId] = {
          access: grantAccess,
          grantedBy: actor,
          grantedAt: now,
          note: note || `Approved via request ${target.id}`,
        };
      }
      const nextOrigins = Array.from(
        new Set(
          [...t.security.allowedCorsOrigins, target.requestedOrigin].filter((o) =>
            isValidCorsOrigin(o),
          ),
        ),
      );
      const nextCidrs = Array.from(
        new Set([...t.security.allowedIpCidrs, ...target.requestedCidrs].filter(isValidIpv4Cidr)),
      );
      const wantsCrm = effectiveMode === "full_headless_with_crm";
      return {
        ...t,
        deliveryMode: effectiveMode,
        customFrontendDomain: target.requestedOrigin || t.customFrontendDomain,
        terms: {
          ...t.terms,
          status: "signed_active",
          tosVersion: CURRENT_API_TOS_VERSION,
          crmAddendumSigned: wantsCrm ? true : t.terms.crmAddendumSigned,
          crmAddendumVersion: wantsCrm ? CURRENT_CRM_ADDENDUM_VERSION : t.terms.crmAddendumVersion,
          dpaGdprSigned: wantsCrm ? true : t.terms.dpaGdprSigned,
          noSubResellAttested: true,
          acceptedClauseIds: Array.from(
            new Set([...t.terms.acceptedClauseIds, ...target.acceptedClauseIds]),
          ),
          signatoryName: target.signatoryName || t.terms.signatoryName,
          signatoryTitle: target.signatoryTitle || t.terms.signatoryTitle,
          signedAt: now,
        },
        security: {
          ...t.security,
          allowedCorsOrigins: nextOrigins,
          allowedIpCidrs: nextCidrs,
          mtlsCertFingerprint:
            wantsCrm && !t.security.mtlsCertFingerprint
              ? `SHA256:PENDING:ENROLL:${target.tenantId.toUpperCase()}`
              : t.security.mtlsCertFingerprint,
          maxRpmCrm: wantsCrm ? Math.max(t.security.maxRpmCrm, 60) : t.security.maxRpmCrm,
        },
        endpointGrants: nextGrants,
        lastAuditAt: now,
      };
    });
  }

  writeHeadlessApiGovernance({
    ...state,
    tenants: nextTenants,
    requests: nextRequests,
  });

  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId: target.tenantId,
    actor,
    title: `API Access Request ${decision.replace("_", " ")} (${target.id})`,
    detail: `Platform Admin ${decision.replace("_", " ")} ${target.id} for ${target.tenantName}.`,
    severity: decision === "rejected" ? "warning" : "info",
  });

  return updatedReq;
}
