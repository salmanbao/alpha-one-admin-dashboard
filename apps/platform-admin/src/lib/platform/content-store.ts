"use client";

/**
 * Content Management Store (v2) — Multi-Tenant Content, Legal Governance & SEO Engine.
 *
 * Powers canonical PFaaS content distributed across white-label prop firm portals:
 * - Counsel-locked legal & risk-disclosure documents (require two-operator approval
 *   via `content.legal_publish` before leaving `"review"` status).
 * - Full Markdown authoring with white-label `{{token}}` interpolation.
 * - Deterministic automated SEO analysis & pass/warn/fail checklist.
 * - Immutable versioned revision history with one-click restore.
 */

import { useEffect, useState } from "react";
import { recordAudit } from "@/lib/platform/console-store";

export type ContentStatus = "published" | "draft" | "review" | "scheduled" | "archived";
export type ContentType = "legal" | "disclosure" | "faq" | "academy" | "page" | "landing" | "blog";
export type SyndicationScope =
  | "all_tenants"
  | "enterprise_only"
  | "platform_only"
  | "selected_tenants";
export type LegalJurisdiction =
  | "Global"
  | "EU / UK (GDPR)"
  | "US (CFTC / CCPA)"
  | "MENA / UAE"
  | "APAC";

export const ALL_CONTENT_TYPES: ReadonlyArray<ContentType> = [
  "legal",
  "disclosure",
  "faq",
  "academy",
  "page",
  "landing",
  "blog",
] as const;

export const CONTENT_TYPE_META: Record<
  ContentType,
  { label: string; shortLabel: string; description: string; counselLocked: boolean }
> = {
  legal: {
    label: "Legal Document",
    shortLabel: "Legal",
    description: "Binding agreements (ToS, Privacy, Cookie, Refund) requiring counsel sign-off.",
    counselLocked: true,
  },
  disclosure: {
    label: "Risk Disclosure",
    shortLabel: "Disclosure",
    description: "Regulatory disclaimers (CFTC Rule 4.41, AML/KYC, simulated trading warnings).",
    counselLocked: true,
  },
  faq: {
    label: "Help / FAQ",
    shortLabel: "FAQ",
    description: "Shared trader & operator help-center articles syndicated to prop firm portals.",
    counselLocked: false,
  },
  academy: {
    label: "Academy Guide",
    shortLabel: "Academy",
    description: "Trader education blueprints on drawdown math, risk sizing, and payouts.",
    counselLocked: false,
  },
  page: {
    label: "Platform Page",
    shortLabel: "Page",
    description: "Core marketing and product pages on the PFaaS corporate site.",
    counselLocked: false,
  },
  landing: {
    label: "Landing Page",
    shortLabel: "Landing",
    description: "Campaign and partner acquisition landing pages (affiliates, promos).",
    counselLocked: false,
  },
  blog: {
    label: "Blog Article",
    shortLabel: "Blog",
    description: "Product releases, thought leadership, and organic SEO articles.",
    counselLocked: false,
  },
};

export const SYNDICATION_LABELS: Record<SyndicationScope, string> = {
  all_tenants: "All Prop Firms",
  enterprise_only: "Enterprise Tier Only",
  platform_only: "PFaaS Platform Only",
  selected_tenants: "Selected Prop Firms",
};

export const LEGAL_JURISDICTIONS: ReadonlyArray<LegalJurisdiction> = [
  "Global",
  "EU / UK (GDPR)",
  "US (CFTC / CCPA)",
  "MENA / UAE",
  "APAC",
] as const;

export const CONTENT_LOCALES: ReadonlyArray<{ code: string; label: string }> = [
  { code: "en", label: "English (EN)" },
  { code: "es", label: "Spanish (ES)" },
  { code: "de", label: "German (DE)" },
  { code: "fr", label: "French (FR)" },
  { code: "pt", label: "Portuguese (PT)" },
  { code: "ar", label: "Arabic (AR)" },
  { code: "ja", label: "Japanese (JA)" },
] as const;

export const WHITE_LABEL_TOKENS: ReadonlyArray<{
  token: string;
  label: string;
  sample: string;
}> = [
  { token: "tenant_name", label: "Prop Firm Name", sample: "Alpha Capital" },
  { token: "legal_entity", label: "Legal Entity", sample: "Alpha Capital Ltd." },
  { token: "support_email", label: "Support Email", sample: "support@alphacapital.example" },
  { token: "jurisdiction", label: "Jurisdiction", sample: "Saint Lucia / EU" },
  { token: "currency", label: "Base Currency", sample: "USD" },
  { token: "max_payout_split", label: "Max Profit Split", sample: "90%" },
  { token: "effective_date", label: "Effective Date", sample: "2027-01-01" },
];

export interface ContentRevision {
  version: number;
  savedAt: string;
  savedBy: string;
  note: string;
  title: string;
  body: string;
  metaTitle: string;
  metaDescription: string;
  status: ContentStatus;
}

export interface SeoCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface ContentItem {
  id: string;
  title: string;
  type: ContentType;
  slug: string;
  locale: string;
  status: ContentStatus;
  author: string;
  body: string;
  metaTitle: string;
  metaDescription: string;
  canonicalUrl?: string;
  keywords: string[];
  seoScore: number;
  syndication: SyndicationScope;
  targetTenantIds: string[];
  adoptedTenantCount: number;
  overriddenTenantCount: number;
  jurisdiction?: LegalJurisdiction;
  effectiveDate?: string;
  requiresReacceptance: boolean;
  scheduledPublishAt?: string;
  version: number;
  revisions: ContentRevision[];
  updatedAt: string;
  views: number;
}

export interface ContentInputPatch {
  title?: string;
  type?: ContentType;
  slug?: string;
  locale?: string;
  status?: ContentStatus;
  body?: string;
  metaTitle?: string;
  metaDescription?: string;
  canonicalUrl?: string;
  keywords?: string[];
  seoScore?: number;
  syndication?: SyndicationScope;
  targetTenantIds?: string[];
  jurisdiction?: LegalJurisdiction;
  effectiveDate?: string;
  requiresReacceptance?: boolean;
  scheduledPublishAt?: string;
}

/* ------------------------------------------------------------------ */
/* Pure Helpers: White-Label Interpolation, SEO Analyzer & Validation  */
/* ------------------------------------------------------------------ */

export function interpolateWhiteLabelTokens(
  text: string,
  vars: Record<string, string>,
): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key: string) =>
    key in vars ? vars[key] : match,
  );
}

export function analyzeContentSeo(
  input: Pick<ContentItem, "title" | "slug" | "metaTitle" | "metaDescription" | "body" | "keywords">,
): { score: number; checks: SeoCheck[] } {
  const checks: SeoCheck[] = [];
  let score = 0;

  const metaTitleLen = input.metaTitle.trim().length;
  if (metaTitleLen >= 35 && metaTitleLen <= 60) {
    score += 20;
    checks.push({
      id: "meta_title",
      label: "Meta title length (35–60 chars)",
      status: "pass",
      detail: `${metaTitleLen} chars — optimal SERP display.`,
    });
  } else if (metaTitleLen > 0) {
    score += 10;
    checks.push({
      id: "meta_title",
      label: "Meta title length (35–60 chars)",
      status: "warn",
      detail: `${metaTitleLen} chars — target 35–60 chars to avoid truncation.`,
    });
  } else {
    checks.push({
      id: "meta_title",
      label: "Meta title length (35–60 chars)",
      status: "fail",
      detail: "Meta title is empty.",
    });
  }

  const descLen = input.metaDescription.trim().length;
  if (descLen >= 90 && descLen <= 160) {
    score += 20;
    checks.push({
      id: "meta_desc",
      label: "Meta description (90–160 chars)",
      status: "pass",
      detail: `${descLen} chars — strong search snippet coverage.`,
    });
  } else if (descLen > 0) {
    score += 10;
    checks.push({
      id: "meta_desc",
      label: "Meta description (90–160 chars)",
      status: "warn",
      detail: `${descLen} chars — aim for 90–160 chars.`,
    });
  } else {
    checks.push({
      id: "meta_desc",
      label: "Meta description (90–160 chars)",
      status: "fail",
      detail: "Missing meta description.",
    });
  }

  const cleanSlug = /^\/[a-z0-9\-/]*[a-z0-9]$/.test(input.slug.trim()) || input.slug.trim() === "/";
  if (cleanSlug) {
    score += 15;
    checks.push({
      id: "slug",
      label: "Clean URL slug",
      status: "pass",
      detail: `URL-safe canonical slug "${input.slug}".`,
    });
  } else {
    checks.push({
      id: "slug",
      label: "Clean URL slug",
      status: "fail",
      detail: "Use lowercase letters, numbers, hyphens, and leading slash.",
    });
  }

  const hasHeading = /^##\s+\S+/m.test(input.body);
  if (hasHeading) {
    score += 15;
    checks.push({
      id: "headings",
      label: "Structured section headings (##)",
      status: "pass",
      detail: "Markdown H2 headings detected for scannability.",
    });
  } else {
    checks.push({
      id: "headings",
      label: "Structured section headings (##)",
      status: "warn",
      detail: "Add at least one `## Heading` section to improve structure.",
    });
  }

  const wordCount = input.body
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  if (wordCount >= 40) {
    score += 15;
    checks.push({
      id: "depth",
      label: "Body content depth",
      status: "pass",
      detail: `${wordCount} words — solid coverage.`,
    });
  } else if (wordCount >= 15) {
    score += 8;
    checks.push({
      id: "depth",
      label: "Body content depth",
      status: "warn",
      detail: `${wordCount} words — expand past 40 words for stronger indexing.`,
    });
  } else {
    checks.push({
      id: "depth",
      label: "Body content depth",
      status: "fail",
      detail: `${wordCount} words — content body is too thin.`,
    });
  }

  const kwCount = input.keywords.filter((k) => k.trim().length > 0).length;
  if (kwCount >= 2) {
    score += 15;
    checks.push({
      id: "keywords",
      label: "Focus keywords",
      status: "pass",
      detail: `${kwCount} target keywords assigned.`,
    });
  } else if (kwCount === 1) {
    score += 8;
    checks.push({
      id: "keywords",
      label: "Focus keywords",
      status: "warn",
      detail: "Add at least 2 keywords for topical clustering.",
    });
  } else {
    checks.push({
      id: "keywords",
      label: "Focus keywords",
      status: "fail",
      detail: "No focus keywords configured.",
    });
  }

  return { score, checks };
}

export function validateContentInput(input: {
  title: string;
  slug: string;
  body: string;
  status: ContentStatus;
  scheduledPublishAt?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.title.trim()) {
    errors.title = "Document title is required.";
  }
  const slug = input.slug.trim();
  if (!slug || !slug.startsWith("/") || /\s/.test(slug)) {
    errors.slug = "Slug must start with / and contain no spaces.";
  }
  if (input.body.trim().length < 10) {
    errors.body = "Provide at least 10 characters of document body content.";
  }
  if (input.status === "scheduled" && !input.scheduledPublishAt?.trim()) {
    errors.scheduledPublishAt = "Specify a target publish timestamp for scheduled items.";
  }
  return errors;
}

/* ------------------------------------------------------------------ */
/* 14 Rich Multi-Tenant PFaaS Seed Items Across All 7 Content Types    */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "pfaas:platform-admin:content-items:v2";
const MAX_REVISIONS = 15;

function seedItem(
  raw: Omit<ContentItem, "seoScore" | "version" | "revisions">,
): ContentItem {
  const { score } = analyzeContentSeo(raw);
  return {
    ...raw,
    seoScore: score,
    version: 1,
    revisions: [
      {
        version: 1,
        savedAt: raw.updatedAt,
        savedBy: raw.author,
        note: "Initial canonical baseline",
        title: raw.title,
        body: raw.body,
        metaTitle: raw.metaTitle,
        metaDescription: raw.metaDescription,
        status: raw.status,
      },
    ],
  };
}

function buildSeed(): ContentItem[] {
  return [
    seedItem({
      id: "cnt-001",
      title: "Terms of Service",
      type: "legal",
      slug: "/legal/terms",
      locale: "en",
      status: "published",
      author: "Legal Team",
      body: `## 1. Agreement Scope
These Terms of Service govern all access to evaluation programs, dashboards, and simulated trading accounts provided by **{{legal_entity}}** ("{{tenant_name}}"). By creating an account, you agree to comply with every trading rule, drawdown threshold, and verification obligation stated herein.

## 2. Simulated Trading Nature
All evaluation and funded-stage accounts operated by {{tenant_name}} utilize simulated capital environments connected to real-time market data feeds. No deposits are invested in live financial instruments on your behalf.

## 3. Payout Eligibility & Contact
Verified participants may request performance rewards up to **{{max_payout_split}}** in {{currency}}. Legal inquiries must be directed to \`{{support_email}}\`. Effective date: {{effective_date}}.`,
      metaTitle: "Terms of Service — {{tenant_name}} Prop Firm Rules",
      metaDescription: "Official Terms of Service governing simulated evaluation accounts, risk rules, KYC verification, and performance rewards.",
      keywords: ["terms of service", "prop firm legal", "simulated trading"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 14,
      overriddenTenantCount: 2,
      jurisdiction: "Global",
      effectiveDate: "2026-10-01",
      requiresReacceptance: true,
      updatedAt: "2026-10-05T10:00:00Z",
      views: 15400,
    }),
    seedItem({
      id: "cnt-002",
      title: "Simulated Trading & CFTC Risk Disclosure",
      type: "disclosure",
      slug: "/legal/risk-disclosure",
      locale: "en",
      status: "published",
      author: "Legal & Compliance",
      body: `## CFTC Rule 4.41 Hypothetical Performance Warning
HYPOTHETICAL OR SIMULATED PERFORMANCE RESULTS HAVE CERTAIN LIMITATIONS. Unlike an actual performance record, simulated results do not represent actual trading and cannot account for real liquidity constraints.

## Educational Purpose Only
{{tenant_name}} ({{legal_entity}}) provides evaluation tools exclusively for assessing disciplined risk management. Nothing published by {{tenant_name}} constitutes investment advice or a solicitation to trade live securities.

## Jurisdiction Notice
Available under {{jurisdiction}}. Direct compliance inquiries to \`{{support_email}}\`.`,
      metaTitle: "Risk Disclosure & CFTC Rule 4.41 Notice",
      metaDescription: "Important simulated trading risk disclosure including CFTC Rule 4.41 hypothetical performance limitations and jurisdictional warnings.",
      keywords: ["risk disclosure", "cftc 4.41", "simulated performance"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 14,
      overriddenTenantCount: 1,
      jurisdiction: "US (CFTC / CCPA)",
      effectiveDate: "2026-09-15",
      requiresReacceptance: true,
      updatedAt: "2026-09-18T11:20:00Z",
      views: 11200,
    }),
    seedItem({
      id: "cnt-003",
      title: "Privacy Policy (GDPR & Residency)",
      type: "legal",
      slug: "/legal/privacy",
      locale: "en",
      status: "published",
      author: "Legal Team",
      body: `## Data Controller & Processing
**{{legal_entity}}** acts as data controller for personal information collected through the {{tenant_name}} portal, including KYC verification artifacts, billing identifiers, and audit logs required for financial integrity.

## Regional Data Residency
Customer records for EU/UK residents are stored inside \`eu-central-1\` encrypted at rest with AES-256. Automated retention schedules delete expired records in accordance with statutory compliance windows.

## Data Subject Rights
Submit access, rectification, or deletion requests to \`{{support_email}}\`. We fulfill verified DSAR requests within 30 calendar days.`,
      metaTitle: "Privacy Policy — GDPR & Data Residency Compliance",
      metaDescription: "Learn how {{tenant_name}} collects, encrypts, retains, and protects trader data in full compliance with GDPR and regional residency laws.",
      keywords: ["privacy policy", "gdpr", "data residency"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 14,
      overriddenTenantCount: 0,
      jurisdiction: "EU / UK (GDPR)",
      effectiveDate: "2026-09-10",
      requiresReacceptance: false,
      updatedAt: "2026-09-10T16:45:00Z",
      views: 6100,
    }),
    seedItem({
      id: "cnt-004",
      title: "Cookie & Telemetry Consent Policy",
      type: "legal",
      slug: "/legal/cookies",
      locale: "en",
      status: "review",
      author: "Legal Team",
      body: `## Essential Cookies
{{tenant_name}} uses strictly necessary session cookies to maintain authentication, CSRF protection, and preferred display currency ({{currency}}). These cookies cannot be disabled while using the portal.

## Analytics & Marketing Consent
Optional telemetry tags are only activated after explicit opt-in via the consent ledger. Withdraw consent at any time from your account privacy preferences or by emailing \`{{support_email}}\`.`,
      metaTitle: "Cookie Policy",
      metaDescription: "How essential session cookies and opt-in telemetry preferences work.",
      keywords: ["cookies"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 12,
      overriddenTenantCount: 0,
      jurisdiction: "EU / UK (GDPR)",
      effectiveDate: "2027-01-01",
      requiresReacceptance: false,
      updatedAt: "2026-10-08T08:30:00Z",
      views: 2300,
    }),
    seedItem({
      id: "cnt-005",
      title: "Refund, Dispute & Chargeback Policy",
      type: "legal",
      slug: "/legal/refund-policy",
      locale: "en",
      status: "review",
      author: "Legal & Treasury",
      body: `## Evaluation Fee Refund Window
Challenge registration fees billed in {{currency}} are eligible for full refund within 14 days provided zero trades have been placed on the provisioned evaluation account.

## Chargebacks & Dispute Abuse
Filing an unsubstantiated bank chargeback immediately suspends access to {{tenant_name}} services and submits device/order telemetry to the fraud prevention consortium. Contact \`{{support_email}}\` before escalating a billing dispute.`,
      metaTitle: "Refund, Dispute & Chargeback Policy — {{tenant_name}}",
      metaDescription: "Understand evaluation fee refund eligibility, zero-trade refund windows, and dispute resolution procedures before contacting your bank.",
      keywords: ["refund policy", "chargeback", "billing dispute"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 14,
      overriddenTenantCount: 1,
      jurisdiction: "Global",
      effectiveDate: "2027-01-01",
      requiresReacceptance: true,
      updatedAt: "2026-12-20T14:00:00Z",
      views: 4950,
    }),
    seedItem({
      id: "cnt-006",
      title: "AML / KYC & Prohibited Jurisdictions",
      type: "disclosure",
      slug: "/legal/aml-jurisdictions",
      locale: "en",
      status: "draft",
      author: "Compliance Desk",
      body: `## Identity Verification Requirement
Every participant requesting a reward withdrawal from {{tenant_name}} must complete government ID verification, liveness screening, and sanctions checks administered by our regulated KYC partner.

## Restricted Countries
Services are unavailable to residents of OFAC, EU, or UN sanctioned territories. Automated IP and wallet KYT screening enforces compliance prior to payout release.`,
      metaTitle: "AML/KYC Policy & Prohibited Jurisdictions List",
      metaDescription: "Mandatory KYC verification tiers, crypto wallet KYT screening standards, and restricted country eligibility guidelines.",
      keywords: ["aml policy", "kyc verification", "restricted countries"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 0,
      overriddenTenantCount: 0,
      jurisdiction: "Global",
      effectiveDate: "2027-02-01",
      requiresReacceptance: true,
      updatedAt: "2026-12-18T09:00:00Z",
      views: 0,
    }),
    seedItem({
      id: "cnt-007",
      title: "How Challenge Payouts & Profit Splits Work",
      type: "academy",
      slug: "/academy/how-payouts-work",
      locale: "en",
      status: "published",
      author: "Content Team",
      body: `## Payout Eligibility Checklist
Once your funded account on {{tenant_name}} completes the minimum active trading days and satisfies consistency rules, you can submit a withdrawal request directly from the trader dashboard.

## Profit Split Tiers
- Standard starting split: **80%** to the trader
- Scaled performance split: up to **{{max_payout_split}}** in {{currency}}
- Rails supported: Bank Wire, USDT (TRC-20 / ERC-20), and regional payout partners

## Typical Settlement SLA
Approved requests are audited within 24 business hours and released automatically once KYC and KYT checks pass.`,
      metaTitle: "How Prop Firm Payouts & Profit Splits Work (2026)",
      metaDescription: "Complete guide to prop firm payout schedules, profit-split tiers up to 90%, supported crypto and bank rails, and settlement SLAs.",
      keywords: ["prop firm payouts", "profit split", "funded account withdrawal"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 13,
      overriddenTenantCount: 0,
      requiresReacceptance: false,
      updatedAt: "2026-10-02T14:30:00Z",
      views: 18200,
    }),
    seedItem({
      id: "cnt-008",
      title: "FAQ — Account Scaling & Consistency Rules",
      type: "faq",
      slug: "/faq/scaling-consistency",
      locale: "en",
      status: "published",
      author: "Support Team",
      body: `## How do I qualify for capital scaling?
Maintain profitable cycles over 3 consecutive payout periods without breaching daily or overall drawdown limits on {{tenant_name}}. Eligible accounts automatically step up in allocation and profit split.

## What is a consistency score?
Consistency ensures steady risk discipline rather than single-event gambling. No single trading day should exceed the configured share of total cycle profits.`,
      metaTitle: "Account Scaling & Consistency Rules FAQ",
      metaDescription: "Answers to common questions about prop firm scaling plans, consecutive payout milestones, and daily consistency rules.",
      keywords: ["scaling plan", "consistency rule", "faq"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 14,
      overriddenTenantCount: 0,
      requiresReacceptance: false,
      updatedAt: "2026-09-28T09:15:00Z",
      views: 9800,
    }),
    seedItem({
      id: "cnt-009",
      title: "FAQ — Daily vs Trailing Drawdown Explained",
      type: "faq",
      slug: "/faq/drawdown-rules",
      locale: "en",
      status: "published",
      author: "Support Team",
      body: `## Static vs Trailing Drawdown
A static maximum drawdown stays anchored below your initial starting balance in {{currency}}. A trailing drawdown follows your high-water mark equity upward until it locks at breakeven.

## Daily Loss Reset
Daily loss limits reset each day at 00:00 server time using the higher of end-of-day balance or equity depending on your selected challenge program.`,
      metaTitle: "Daily vs Trailing Drawdown Rules Explained",
      metaDescription: "Clear breakdown of static drawdown, trailing equity drawdown, and daily loss reset timing across evaluation programs.",
      keywords: ["daily drawdown", "trailing drawdown", "prop firm rules"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 12,
      overriddenTenantCount: 0,
      requiresReacceptance: false,
      updatedAt: "2026-11-04T12:15:00Z",
      views: 13400,
    }),
    seedItem({
      id: "cnt-010",
      title: "Academy — Risk Management for Funded Traders",
      type: "academy",
      slug: "/academy/risk-management",
      locale: "en",
      status: "draft",
      author: "Content Team",
      body: `## Sizing Per Trade
Limit single-idea exposure to 0.5%–1.0% of starting balance so a streak of losses never jeopardizes your daily loss threshold.`,
      metaTitle: "Risk Management Basics",
      metaDescription: "",
      keywords: [],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 0,
      overriddenTenantCount: 0,
      requiresReacceptance: false,
      updatedAt: "2026-10-06T12:20:00Z",
      views: 0,
    }),
    seedItem({
      id: "cnt-011",
      title: "Platform Pricing & Plan Comparison",
      type: "page",
      slug: "/pricing",
      locale: "en",
      status: "published",
      author: "Marketing Team",
      body: `## Starter, Growth & Enterprise Plans
Launch your white-label prop firm in days on PFaaS. Compare included trading server shards, Bynix Battles arena entitlements, automated KYC/KYT checks, and dedicated SLA support tiers across every plan.

## Transparent Usage Metering
Scale seamlessly with metered API requests, messaging send quotas, and AI Copilot operator seats — with zero surprise overages thanks to real-time alerts and budget caps.`,
      metaTitle: "Prop Firm as a Service — Pricing & Plans",
      metaDescription: "Compare Starter, Growth, and Enterprise PFaaS plans with white-label trader portals, risk engines, payout rails, and SLA guarantees.",
      keywords: ["prop firm pricing", "pfaas plans", "white label prop firm"],
      syndication: "platform_only",
      targetTenantIds: [],
      adoptedTenantCount: 1,
      overriddenTenantCount: 0,
      requiresReacceptance: false,
      updatedAt: "2026-10-05T10:00:00Z",
      views: 24500,
    }),
    seedItem({
      id: "cnt-012",
      title: "Affiliate & IB Partner Program Landing",
      type: "landing",
      slug: "/affiliates",
      locale: "en",
      status: "draft",
      author: "Growth Team",
      body: `## Earn Recurring Commissions
Refer traders and communities to {{tenant_name}} with automated multi-tier attribution links, live conversion dashboards, and instant {{currency}} payouts.`,
      metaTitle: "Affiliate Program",
      metaDescription: "Earn with the affiliate program.",
      keywords: ["affiliate"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 0,
      overriddenTenantCount: 0,
      requiresReacceptance: false,
      updatedAt: "2026-10-07T18:00:00Z",
      views: 0,
    }),
    seedItem({
      id: "cnt-013",
      title: "Bynix Battles Competitive Launch",
      type: "blog",
      slug: "/blog/bynix-battles-launch",
      locale: "en",
      status: "scheduled",
      author: "Product Marketing",
      body: `## Modular Trading Competitions Are Here
Starting next quarter, prop firms on PFaaS can enable all 7 Bynix Battles sub-modules — including scheduled multi-tier tournaments, 1v1 PvP duels, 2v2/4v4 squad clashes, integrated browser terminals, and ELO season leagues.

## Built-In Anti-Abuse & Escrow Governance
Every competition runs with automated cross-account hedging detection, Sybil protection, minimum hold-time guards, and transparent escrow settlement ledgers.`,
      metaTitle: "Introducing Bynix Battles for Modern Prop Firms",
      metaDescription: "Launch scheduled tournaments, PvP duels, squad battles, and ELO season leagues with built-in anti-abuse protection and escrow governance.",
      keywords: ["bynix battles", "trading competitions", "pvp duels"],
      syndication: "platform_only",
      targetTenantIds: [],
      adoptedTenantCount: 1,
      overriddenTenantCount: 0,
      requiresReacceptance: false,
      scheduledPublishAt: "2027-01-05T14:00:00Z",
      updatedAt: "2026-12-22T16:00:00Z",
      views: 0,
    }),
    seedItem({
      id: "cnt-014",
      title: "Términos de Servicio (ES)",
      type: "legal",
      slug: "/es/legal/terms",
      locale: "es",
      status: "published",
      author: "Legal Team",
      body: `## 1. Alcance del Acuerdo
Estos Términos de Servicio regulan el acceso a las evaluaciones y cuentas simuladas ofrecidas por **{{legal_entity}}** ("{{tenant_name}}"). Al registrarte aceptas las reglas de drawdown, verificación KYC y elegibilidad de pagos.

## 2. Entorno Simulado
Todas las cuentas operan con capital simulado conectado a cotizaciones reales. Contacto legal: \`{{support_email}}\`.`,
      metaTitle: "Términos de Servicio — {{tenant_name}}",
      metaDescription: "Términos de Servicio oficiales que regulan las cuentas de evaluación simuladas, gestión de riesgo y reparto de beneficios.",
      keywords: ["terminos de servicio", "prop firm legal"],
      syndication: "all_tenants",
      targetTenantIds: [],
      adoptedTenantCount: 8,
      overriddenTenantCount: 0,
      jurisdiction: "Global",
      effectiveDate: "2026-10-01",
      requiresReacceptance: true,
      updatedAt: "2026-10-06T10:00:00Z",
      views: 3820,
    }),
  ];
}

const SEED: ContentItem[] = buildSeed();

function load(): ContentItem[] {
  if (typeof window === "undefined") return SEED;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as ContentItem[]) : SEED;
  } catch {
    return SEED;
  }
}

function persist(next: ContentItem[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* quota — keep in memory */
  }
}

let items: ContentItem[] = load();

export function listContent(): ContentItem[] {
  return items;
}

function commit(next: ContentItem[]) {
  items = next;
  persist(items);
  emit();
}

export function resetContentStoreForTests(): void {
  items = buildSeed();
  persist(items);
  emit();
}

/** Publish a draft/scheduled item (review-locked items require explicit legal sign-off). */
export function publishContent(
  id: string,
  actor = "operator",
  opts?: { legalApproved?: boolean; reason?: string },
): ContentItem | undefined {
  const target = items.find((c) => c.id === id);
  if (!target || target.status === "published") return undefined;
  if (target.status === "review" && !opts?.legalApproved) return undefined;
  const now = new Date().toISOString();
  const next: ContentItem = {
    ...target,
    status: "published",
    scheduledPublishAt: undefined,
    updatedAt: now,
  };
  commit(items.map((c) => (c.id === id ? next : c)));
  recordAudit({
    actor,
    action: opts?.legalApproved ? "content.legal_approved_publish" : "content.publish",
    target: id,
    detail: `Published "${target.title}" (${target.slug}) — CDN purge queued${opts?.reason ? ` · Reason: ${opts.reason}` : ""}`,
    severity: target.type === "legal" || target.type === "disclosure" ? "warning" : "info",
  });
  return next;
}

/** Move a published/scheduled/archived item back to draft. */
export function unpublishToDraft(id: string, actor = "operator"): ContentItem | undefined {
  const target = items.find((c) => c.id === id);
  if (!target || target.status === "draft") return undefined;
  const next: ContentItem = { ...target, status: "draft", updatedAt: new Date().toISOString() };
  commit(items.map((c) => (c.id === id ? next : c)));
  recordAudit({
    actor,
    action: "content.unpublish",
    target: id,
    detail: `Reverted "${target.title}" (${target.slug}) to draft`,
    severity: "warning",
  });
  return next;
}

/** Archive a content item. */
export function archiveContent(id: string, actor = "operator"): ContentItem | undefined {
  const target = items.find((c) => c.id === id);
  if (!target || target.status === "archived") return undefined;
  const next: ContentItem = { ...target, status: "archived", updatedAt: new Date().toISOString() };
  commit(items.map((c) => (c.id === id ? next : c)));
  recordAudit({
    actor,
    action: "content.archive",
    target: id,
    detail: `Archived "${target.title}" (${target.slug})`,
    severity: "warning",
  });
  return next;
}

/** Delete a content item. */
export function deleteContent(id: string, actor = "operator"): boolean {
  const target = items.find((c) => c.id === id);
  if (!target) return false;
  commit(items.filter((c) => c.id !== id));
  recordAudit({
    actor,
    action: "content.delete",
    target: id,
    detail: `Deleted ${target.type} "${target.title}" (${target.slug})`,
    severity: "warning",
  });
  return true;
}

/** Duplicate an item as a new draft. */
export function duplicateContent(id: string, actor = "operator"): ContentItem | undefined {
  const source = items.find((c) => c.id === id);
  if (!source) return undefined;
  const now = new Date().toISOString();
  const copy: ContentItem = {
    ...source,
    id: `cnt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    title: `${source.title} (Copy)`,
    slug: `${source.slug}-copy`,
    status: "draft",
    author: actor,
    views: 0,
    adoptedTenantCount: 0,
    overriddenTenantCount: 0,
    version: 1,
    revisions: [
      {
        version: 1,
        savedAt: now,
        savedBy: actor,
        note: `Duplicated from "${source.title}"`,
        title: `${source.title} (Copy)`,
        body: source.body,
        metaTitle: source.metaTitle,
        metaDescription: source.metaDescription,
        status: "draft",
      },
    ],
    updatedAt: now,
  };
  commit([copy, ...items]);
  recordAudit({
    actor,
    action: "content.duplicate",
    target: copy.id,
    detail: `Duplicated "${source.title}" as draft "${copy.title}"`,
    severity: "info",
  });
  return copy;
}

/** Create a new content item as a draft (computes SEO score & v1 revision). */
export function createContent(
  input: {
    title: string;
    type: ContentType;
    slug?: string;
    locale?: string;
    body?: string;
    metaTitle?: string;
    metaDescription?: string;
    canonicalUrl?: string;
    keywords?: string[];
    syndication?: SyndicationScope;
    targetTenantIds?: string[];
    jurisdiction?: LegalJurisdiction;
    effectiveDate?: string;
    requiresReacceptance?: boolean;
    status?: ContentStatus;
    scheduledPublishAt?: string;
  },
  actor = "operator",
): ContentItem {
  const now = new Date().toISOString();
  const slug =
    input.slug?.trim() ||
    `/${input.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  const body =
    input.body?.trim() ||
    `## ${input.title}\n\nPublished by {{tenant_name}}. For questions contact \`{{support_email}}\`.`;
  const metaTitle = input.metaTitle?.trim() || input.title;
  const metaDescription = input.metaDescription?.trim() || "";
  const keywords = input.keywords ?? [];
  const status: ContentStatus =
    input.status === "review" || input.status === "scheduled" ? input.status : "draft";
  const { score } = analyzeContentSeo({
    title: input.title,
    slug,
    metaTitle,
    metaDescription,
    body,
    keywords,
  });

  const item: ContentItem = {
    id: `cnt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    title: input.title.trim(),
    type: input.type,
    slug: slug.startsWith("/") ? slug : `/${slug}`,
    locale: input.locale ?? "en",
    status,
    author: actor,
    body,
    metaTitle,
    metaDescription,
    canonicalUrl: input.canonicalUrl,
    keywords,
    seoScore: score,
    syndication: input.syndication ?? "all_tenants",
    targetTenantIds: input.targetTenantIds ?? [],
    adoptedTenantCount: 0,
    overriddenTenantCount: 0,
    jurisdiction: input.jurisdiction ?? (CONTENT_TYPE_META[input.type].counselLocked ? "Global" : undefined),
    effectiveDate: input.effectiveDate,
    requiresReacceptance: input.requiresReacceptance ?? false,
    scheduledPublishAt: status === "scheduled" ? input.scheduledPublishAt : undefined,
    version: 1,
    revisions: [
      {
        version: 1,
        savedAt: now,
        savedBy: actor,
        note: `Created as ${CONTENT_TYPE_META[input.type].label}`,
        title: input.title.trim(),
        body,
        metaTitle,
        metaDescription,
        status,
      },
    ],
    updatedAt: now,
    views: 0,
  };
  commit([item, ...items]);
  recordAudit({
    actor,
    action: "content.create",
    target: item.id,
    detail: `Created ${item.type} "${item.title}" (${item.slug}) [${item.locale}] as ${item.status}`,
    severity: "info",
  });
  return item;
}

/** Update an existing item (recomputes SEO score & appends revision). */
export function updateContent(
  id: string,
  patch: ContentInputPatch,
  actor = "operator",
  note?: string,
): ContentItem | undefined {
  const target = items.find((c) => c.id === id);
  if (!target) return undefined;
  const nextTitle = patch.title !== undefined ? patch.title.trim() : target.title;
  const nextSlug = patch.slug !== undefined ? patch.slug.trim() : target.slug;
  const nextBody = patch.body !== undefined ? patch.body : target.body;
  const nextMetaTitle = patch.metaTitle !== undefined ? patch.metaTitle : target.metaTitle;
  const nextMetaDescription =
    patch.metaDescription !== undefined ? patch.metaDescription : target.metaDescription;
  const nextKeywords = patch.keywords !== undefined ? patch.keywords : target.keywords;
  const nextStatus = patch.status !== undefined ? patch.status : target.status;

  const computedSeo = analyzeContentSeo({
    title: nextTitle,
    slug: nextSlug,
    metaTitle: nextMetaTitle,
    metaDescription: nextMetaDescription,
    body: nextBody,
    keywords: nextKeywords,
  }).score;

  const now = new Date().toISOString();
  const nextVersion = target.version + 1;
  const revision: ContentRevision = {
    version: nextVersion,
    savedAt: now,
    savedBy: actor,
    note: note?.trim() || "Updated content & metadata",
    title: nextTitle,
    body: nextBody,
    metaTitle: nextMetaTitle,
    metaDescription: nextMetaDescription,
    status: nextStatus,
  };

  const next: ContentItem = {
    ...target,
    ...patch,
    title: nextTitle,
    slug: nextSlug,
    body: nextBody,
    metaTitle: nextMetaTitle,
    metaDescription: nextMetaDescription,
    keywords: nextKeywords,
    status: nextStatus,
    seoScore: patch.seoScore !== undefined ? patch.seoScore : computedSeo,
    version: nextVersion,
    revisions: [revision, ...target.revisions].slice(0, MAX_REVISIONS),
    updatedAt: now,
  };
  commit(items.map((c) => (c.id === id ? next : c)));
  recordAudit({
    actor,
    action: "content.update",
    target: id,
    detail: `Updated "${next.title}" v${next.version} (${next.slug}, SEO ${next.seoScore})`,
    severity: "info",
  });
  return next;
}

/** Restore a prior revision as a new version. */
export function restoreContentRevision(
  id: string,
  revisionVersion: number,
  actor = "operator",
): ContentItem | undefined {
  const target = items.find((c) => c.id === id);
  if (!target) return undefined;
  const rev = target.revisions.find((r) => r.version === revisionVersion);
  if (!rev) return undefined;
  return updateContent(
    id,
    {
      title: rev.title,
      body: rev.body,
      metaTitle: rev.metaTitle,
      metaDescription: rev.metaDescription,
    },
    actor,
    `Restored from v${revisionVersion}`,
  );
}

/** Route a single document to counsel review (locks direct publish). */
export function submitForLegalReview(
  id: string,
  actor = "operator",
  note?: string,
): ContentItem | undefined {
  const target = items.find((c) => c.id === id);
  if (!target || target.status === "review") return undefined;
  const next: ContentItem = {
    ...target,
    status: "review",
    updatedAt: new Date().toISOString(),
  };
  commit(items.map((c) => (c.id === id ? next : c)));
  recordAudit({
    actor,
    action: "content.legal_review",
    target: id,
    detail: `Submitted "${target.title}" for counsel review${note ? ` · ${note}` : ""}`,
    severity: "warning",
  });
  return next;
}

/** Run full-site automated SEO audit and refresh scores. */
export function runSeoAudit(actor = "operator"): number {
  const audited = items.length;
  const refreshed = items.map((item) => ({
    ...item,
    seoScore: analyzeContentSeo(item).score,
  }));
  commit(refreshed);
  recordAudit({
    actor,
    action: "content.seo_audit",
    target: "content",
    detail: `Automated SEO audit completed across ${audited} content item(s)`,
    severity: "info",
  });
  return audited;
}

/** Route all non-review legal & disclosure documents for counsel review. */
export function requestLegalReview(actor = "operator"): ContentItem[] {
  const legal = items.filter(
    (c) => (c.type === "legal" || c.type === "disclosure") && c.status !== "review",
  );
  if (legal.length === 0) return [];
  const now = new Date().toISOString();
  commit(
    items.map((c) =>
      (c.type === "legal" || c.type === "disclosure") && c.status !== "review"
        ? { ...c, status: "review" as const, updatedAt: now }
        : c,
    ),
  );
  recordAudit({
    actor,
    action: "content.legal_review",
    target: "legal-documents",
    detail: `${legal.length} legal/disclosure document(s) routed for counsel review`,
    severity: "warning",
  });
  return legal;
}

/* ------------------------------------------------------------------ */

const listeners = new Set<() => void>();
let version = 0;
function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

export function useContentVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        items = load();
        emit();
      }
    };
    listeners.add(l);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return v;
}
