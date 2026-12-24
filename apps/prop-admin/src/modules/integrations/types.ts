/**
 * M1 — Connector Registry types (Expanded 35-Category BYOK Catalog · 290 Providers).
 *
 * Each connector is a data record driven by `@pfaas/platform-core`'s
 * 35-category canonical provider registry: category, ownership policy,
 * SaaS plan tier gate, authentication kind, declarative config schema,
 * webhook metadata, failover support, and health/sync telemetry.
 */

import type { ComponentType } from "react";
import type {
  ByokAuthKind,
  ConfigFieldType as CoreConfigFieldType,
  IntegrationCategoryId,
  OwnershipPolicy,
  RolloutWave,
  SaasPlanTier,
} from "@pfaas/platform-core";

/* ------------------------------------------------------------------ */
/* Catalog vocabulary — 35 Canonical Categories                        */
/* ------------------------------------------------------------------ */

export const CONNECTOR_CATEGORIES = [
  "Email & ESP",
  "SMS / WA / Push",
  "Payments & APMs",
  "Payouts & Treasury",
  "KYC & AML",
  "Crypto KYT",
  "Trading Bridges",
  "Market Data & News",
  "E-Sign & Tax",
  "Helpdesk & Chat",
  "Fraud & Disputes",
  "Affiliates & S2S",
  "Reviews & Proof",
  "Community & Bots",
  "Ads & Analytics",
  "CRM & Automation",
  "ERP & Warehouses",
  "SSO, KMS & SIEM",
  "AI & Voice Agents",
  "DNS, WAF & Links",
  "Cloud & Media",
  "LMS & Coaching",
  "Storefronts & Billing",
  "Journaling & Copier",
  "Loyalty & Referrals",
  "Privacy & Sanctions",
  "VoIP & Video KYC",
  "i18n & Live FX",
  "Prime & A-Book",
  "Mobile & IAP",
  "Creators & Cards",
  "NPS & Heatmaps",
  "Treasury & ETL",
  "Status & Uptime",
  "Risk Ops & Wikis",
] as const;

export type ConnectorCategory = (typeof CONNECTOR_CATEGORIES)[number];

export type AuthKind = ByokAuthKind;

export const AUTH_KIND_LABEL: Record<AuthKind, string> = {
  api_key: "API Key",
  oauth2: "OAuth 2.0",
  webhook: "Webhook",
  smtp: "SMTP",
  saml_oidc: "SAML / OIDC",
  bridge_creds: "Bridge Creds",
  custom_rest: "Custom REST",
};

export type ConnectorStatus =
  | "connected"
  | "degraded"
  | "error"
  | "disconnected";

export const CONNECTOR_STATUS_LABEL: Record<ConnectorStatus, string> = {
  connected: "Connected",
  degraded: "Degraded",
  error: "Error",
  disconnected: "Disconnected",
};

/** Status → StatusBadge tone. */
export function connectorStatusTone(
  status: ConnectorStatus,
): "success" | "warning" | "danger" | "muted" {
  switch (status) {
    case "connected":
      return "success";
    case "degraded":
      return "warning";
    case "error":
      return "danger";
    default:
      return "muted";
  }
}

/* ------------------------------------------------------------------ */
/* Config schema (drives dynamic forms in the drawer + 5-step wizard)  */
/* ------------------------------------------------------------------ */

export type ConfigFieldType = CoreConfigFieldType;

export interface ConfigFieldOption {
  value: string;
  label: string;
}

export interface ConfigField {
  key: string;
  label: string;
  type: ConfigFieldType;
  required?: boolean;
  placeholder?: string;
  /** Inline help rendered via LabelWithHelp. */
  help?: string;
  options?: ConfigFieldOption[];
  defaultValue?: string;
  /** Secret values are masked with an eye toggle and never rendered in lists. */
  secret?: boolean;
  /**
   * Value must parse as JSON (credential blobs like
   * `{"private_key": "..."}`) — Save blocks with an inline field error.
   */
  json?: boolean;
  /** Number constraints (sync frequency, timeouts, caps). */
  min?: number;
  max?: number;
}

/* ------------------------------------------------------------------ */
/* Connector definition (catalog entry)                                */
/* ------------------------------------------------------------------ */

export type ConnectorOrigin = "built-in" | "community";

export interface ConnectorDefinition {
  /** Stable id used by records, imports and deep links. */
  id: string;
  /** Legacy short id (e.g. `klaviyo`, `ga4`, `meta-pixel`) for backward compatibility. */
  legacyRegistryId?: string;
  name: string;
  description: string;
  category: ConnectorCategory;
  categoryId: IntegrationCategoryId;
  ownershipPolicy: OwnershipPolicy;
  minByokPlanTier: SaasPlanTier;
  wave: RolloutWave;
  authKind: AuthKind;
  origin: ConnectorOrigin;
  icon: ComponentType<{ className?: string }>;
  docsUrl?: string;
  /** Required scopes shown in the wizard help panel for OAuth kinds. */
  scopes?: string[];
  /** JSON example shown in the "API key format" collapsible. */
  secretExample?: string;
  /** Field definitions rendered as the dynamic credential form. */
  fields: ConfigField[];
  /** Live dry-run probe label shown in Step 3 of the 5-step BYOK wizard. */
  dryRunProbeLabel: string;
  supportsSandbox: boolean;
  supportsFailover: boolean;
  webhookInbound?: boolean;
  webhookEvents?: string[];
  requires2FaStepUp?: boolean;
  tags?: string[];
  poolUnitPriceUsd?: number;
  poolUnitLabel?: string;
  /**
   * Community tiles with no built-in adapter (Listmonk, Mautic, phpList,
   * n8n) deep-link to the Custom Connector Builder (spec 5.5).
   */
  customBuilder?: boolean;
}

/* ------------------------------------------------------------------ */
/* Connector record (configured instance in the hub)                   */
/* ------------------------------------------------------------------ */

export type HealthState = "ok" | "warn" | "fail" | "idle";

export interface ConnectorRecord {
  id: string;
  definitionId: string;
  status: ConnectorStatus;
  /** Active switch (optimistic toggles from the hub table). */
  active: boolean;
  /** Event logging switch. */
  eventLogging: boolean;
  /** Config values — secrets are dummy values, masked for display. */
  config: Record<string, string>;
  connectedAt?: string;
  lastSync?: string;
  nextSync?: string;
  /** Last provider failure message (health-dot tooltip). */
  lastError?: string;
  lastErrorAt?: string;
  events24h: number;
  eventsPrev24h: number;
  health: HealthState;
  latencyMs?: number;
  /** Account / workspace label returned by the provider test call. */
  accountLabel?: string;
  /** Sync cadence chosen in the drawer: 15m | hourly | daily. */
  syncFrequency?: "15m" | "hourly" | "daily";
  /** Default audience sync target (ESP connectors only). */
  audienceTarget?: string;
  /** Ownership mode: shared platform pool vs. tenant BYOK credentials. */
  ownershipMode?: "platform_pool" | "tenant_byok";
  /** Runtime environment toggle (sandbox vs. production live). */
  environment?: "sandbox" | "live";
  /** Failover cascade priority (1 = Primary, 2 = Secondary, 3 = Tertiary). */
  failoverPriority?: number;
  /** Masked HMAC-SHA256 webhook signing secret fingerprint (never raw). */
  webhookSecretFingerprint?: string;
  /** Subscribed inbound webhook event types. */
  subscribedEvents?: string[];
}

/** Row-level filter vocabulary for the hub toolbar. */
export type HubStatusFilter = "all" | ConnectorStatus;

/** Preset saved views on the views bar (spec 5.1). */
export type HubPreset = "all" | "attention" | "connected" | "custom";
