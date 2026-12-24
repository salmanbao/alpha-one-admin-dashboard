/**
 * M1 — Unified 35-Category Connector Registry (290 Providers).
 *
 * Hydrated directly from `@pfaas/platform-core`'s canonical declarative
 * `BYOK_PROVIDER_CATALOG` so adding a new provider never requires a
 * bespoke page or hardcoded UI card. Preserves backward-compatible
 * resolution for all 15 legacy registry IDs (`klaviyo`, `mailchimp`,
 * `sendgrid`, `listmonk`, `mautic`, `phplist`, `meta-pixel`,
 * `google-ads`, `ga4`, `discord`, `slack`, `n8n`, `zapier`, `hubspot`,
 * `custom-rest`).
 */

import type { ComponentType } from "react";
import {
  Activity,
  ActivitySquare,
  Award,
  BarChart3,
  BookOpenCheck,
  Bot,
  BrainCircuit,
  ClipboardList,
  Code2,
  Coins,
  CreditCard,
  Database,
  FileCheck2,
  FileSignature,
  Globe,
  GraduationCap,
  HardDrive,
  Headphones,
  Kanban,
  KeyRound,
  Landmark,
  Languages,
  Layers,
  LineChart,
  Mail,
  MessageSquare,
  Plug,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Video,
  Wallet,
  Workflow,
} from "lucide-react";
import {
  BYOK_PROVIDER_CATALOG,
  INTEGRATION_CATEGORIES,
  INTEGRATION_CATEGORY_MAP,
  type CanonicalProviderDefinition,
  type IntegrationCategoryId,
} from "@pfaas/platform-core";
import type { ConnectorCategory, ConnectorDefinition } from "./types";

const CATEGORY_ICON_MAP: Record<
  IntegrationCategoryId,
  ComponentType<{ className?: string }>
> = {
  transactional_email: Mail,
  sms_whatsapp_push: MessageSquare,
  payment_gateways_apms: CreditCard,
  payout_rails_treasury: Wallet,
  kyc_kyb_aml: ShieldCheck,
  crypto_kyt: Coins,
  trading_platforms: Activity,
  market_data_news: LineChart,
  esign_tax: FileSignature,
  helpdesk_live_chat: Headphones,
  fraud_chargeback: ShieldAlert,
  affiliate_tracking: Share2,
  reviews_social_proof: Star,
  community_bots: Bot,
  ads_analytics: BarChart3,
  crm_automation: Workflow,
  accounting_erp_bi: Database,
  sso_kms_siem: KeyRound,
  ai_support_voice: BrainCircuit,
  dns_waf_links: Globe,
  cloud_storage_media: HardDrive,
  trader_lms_coaching: GraduationCap,
  storefronts_subscriptions: ShoppingBag,
  journaling_copy_trading: BookOpenCheck,
  gamification_referrals: Award,
  privacy_sanctions_compliance: FileCheck2,
  telephony_video_interviews: Video,
  localization_fx_rates: Languages,
  prime_liquidity_abook: Layers,
  mobile_attribution_iap: Smartphone,
  creators_payout_cards: Sparkles,
  surveys_nps_heatmaps: ClipboardList,
  corporate_treasury_etl: Landmark,
  status_pages_uptime: ActivitySquare,
  internal_ops_wikis: Kanban,
};

function buildSecretExample(p: CanonicalProviderDefinition): string | undefined {
  const sample: Record<string, string> = {};
  for (const f of p.fields.slice(0, 3)) {
    if (f.type === "boolean") continue;
    sample[f.key] = f.placeholder ?? (f.secret ? "sk_live_..." : "value");
  }
  return Object.keys(sample).length > 0 ? JSON.stringify(sample) : undefined;
}

function toConnectorDefinition(p: CanonicalProviderDefinition): ConnectorDefinition {
  const catMeta = INTEGRATION_CATEGORY_MAP[p.category];
  const categoryLabel = (catMeta?.shortLabel ?? "CRM & Automation") as ConnectorCategory;
  const Icon =
    p.id === "custom-rest" || p.legacyRegistryId === "custom-rest"
      ? Code2
      : CATEGORY_ICON_MAP[p.category] ?? Plug;

  return {
    // Keep legacyRegistryId as primary id for the 15 pre-existing connectors so
    // existing seeded records, deep links, and JSON imports resolve seamlessly.
    id: p.legacyRegistryId ?? p.id,
    legacyRegistryId: p.legacyRegistryId,
    name: p.name,
    description: p.description,
    category: categoryLabel,
    categoryId: p.category,
    ownershipPolicy: p.ownershipPolicy,
    minByokPlanTier: p.minByokPlanTier,
    wave: p.wave,
    authKind: p.authKind,
    origin: p.customBuilder && p.id !== "custom-rest" ? "community" : "built-in",
    icon: Icon,
    docsUrl: p.docsUrl,
    scopes:
      p.authKind === "oauth2"
        ? [`${p.category}:read`, `${p.category}:write`, "webhooks:manage"]
        : undefined,
    secretExample: buildSecretExample(p),
    fields: p.fields,
    dryRunProbeLabel: p.dryRunProbeLabel,
    supportsSandbox: p.supportsSandbox,
    supportsFailover: p.supportsFailover,
    webhookInbound: p.webhookInbound,
    webhookEvents: p.webhookEvents,
    requires2FaStepUp: p.requires2FaStepUp,
    tags: p.tags,
    poolUnitPriceUsd: p.poolUnitPriceUsd,
    poolUnitLabel: p.poolUnitLabel,
    customBuilder: p.customBuilder,
  };
}

export const CONNECTOR_DEFINITIONS: ConnectorDefinition[] =
  BYOK_PROVIDER_CATALOG.map(toConnectorDefinition);

const byId = new Map<string, ConnectorDefinition>();
for (let i = 0; i < BYOK_PROVIDER_CATALOG.length; i++) {
  const canonical = BYOK_PROVIDER_CATALOG[i];
  const def = CONNECTOR_DEFINITIONS[i];
  byId.set(def.id, def);
  byId.set(canonical.id, def);
  if (canonical.legacyRegistryId) {
    byId.set(canonical.legacyRegistryId, def);
  }
}

/** Look up a catalog definition by either canonical id or legacy registry id. */
export function getConnectorDefinition(id: string): ConnectorDefinition | undefined {
  return byId.get(id);
}

/** Catalog grouped in canonical 35-category order. */
export function groupDefinitionsByCategory(): Array<{
  categoryId: IntegrationCategoryId;
  category: ConnectorCategory;
  label: string;
  description: string;
  definitions: ConnectorDefinition[];
}> {
  const out: Array<{
    categoryId: IntegrationCategoryId;
    category: ConnectorCategory;
    label: string;
    description: string;
    definitions: ConnectorDefinition[];
  }> = [];

  for (const cat of INTEGRATION_CATEGORIES) {
    const definitions = CONNECTOR_DEFINITIONS.filter((d) => d.categoryId === cat.id);
    if (definitions.length > 0) {
      out.push({
        categoryId: cat.id,
        category: cat.shortLabel as ConnectorCategory,
        label: cat.label,
        description: cat.description,
        definitions,
      });
    }
  }
  return out;
}
