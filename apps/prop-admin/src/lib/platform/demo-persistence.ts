/**
 * PFaaS Platform — Demo-session persistence (localStorage)
 *
 * Gap analysis quick-win #12: mock decisions (payout/KYC/evaluation
 * reviews, breach resolutions, risk cases, CRM edits, announcements,
 * ticket actions, trader status changes) used to die with the tab, so a
 * demo couldn't survive F5. Every session-scoped store now mirrors its
 * mutation state into localStorage under the `pfaas:demo:` prefix —
 * clearly labelled demo data, never read outside these stores — and
 * rehydrates from it at module load.
 *
 * Payloads validate through zod schemas (lib/platform/validation.ts):
 * corrupt or hand-edited storage degrades to the seeded mock data
 * instead of crashing a store. Writes are best-effort (storage full /
 * private mode just means no persistence).
 *
 * `resetDemoState()` (topbar → Switch user (demo) → "Reset demo
 * session") clears every demo key plus the session audit trail and
 * reloads, restoring the pristine seed state.
 *
 * SSR-safe: both load and save are no-ops without a `window`, so module
 * init on the server keeps the seeded fallback (the boot screen is the
 * only server-rendered surface anyway).
 */

import type { ZodType } from "zod";
import { clearLifecycleLog } from "@pfaas/lifecycle";
import {
  clearCrossAppEvents,
  clearHandoffSession,
  resetAllCrossAppSharedStores,
  resetGlobalIncidentBanners,
} from "@pfaas/platform-core";

const PREFIX = "pfaas:demo:";

/** Store ids → localStorage suffix. Keep in sync with the wired stores. */
const DEMO_STORES = [
  "traders",
  "crm",
  "kyc",
  "payouts",
  "breaches",
  "risk-cases",
  "announcements",
  "tickets",
  "evaluations",
  "affiliate-kpis",
  "affiliate-payouts",
  // R7 I4 — payout rules engine (replaces the single auto-approve rule).
  "payout-rules",
  // R7 I5 — risk rule engine (rules + alert queue + account state).
  "risk-rules",
  // R9 W1 — rule versioning (version history + per-account pins).
  "rules-versions",
  // R9 W1 — appeals queue (escalations + decided verdict snapshots).
  "appeals",
  // R9 W2 — payout fraud flags (verdicts keyed by flag id).
  "payout-fraud",
  // R9 W4 — collusion cluster overrides (status/notes).
  "clusters",
  "connectors",
  "kyc-provider-config",
  "challenge-funding",
  "purchase-ops",
  "provisioning-ops",
  "competitions-ops",
  "user-management",
  "kyc-doc-requests",
  "account-state",
  "trader-profile",
  // R7 I10 — session-only stores migrated to persistence.
  "aml-cases",
  "screening",
  "str-filings",
  "compliance-workspace",
  "brand-governance",
  "campaign-studio",
  "segments",
  "send-queue",
  "ad-budget",
  "forms",
  "lead-inbox",
  "locales",
  "message-archive",
  "onsite",
  "surveys",
  "landing-pages",
  "asset-library",
  "link-tracking",
  "channel-infra",
  "deliverability-incidents",
  "marketing-ops",
  "webhooks",
  // R10 W1 — gap-closure stores (P0: A1/A2/B1/B2/D1/F1 + P1: A3/A4).
  "scaling-plan",
  "profit-split-tiers",
  "drawdown-model",
  "pre-trade-restrictions",
  "portfolio-screening",
  "operator-security",
  "challenge-commercial-policy",
  "add-on-entitlements",
  "accounting-reconciliation",
  "vpn-proxy-blocks",
  "trading-positions-ops",
  "bridge-infrastructure",
  "payout-compliance-ops",
  "challenge-overrides",
  "book-routing",
  // Audit-closure stores (challenge templates, affiliate IB console, abandoned checkouts).
  "challenge-templates",
  "challenge-wizard-draft",
  "challenge-types-ops",
  "challenge-config-v2",
  "phase-management-ops",
  "challenge-edit-versions",
  "program-models-ledger",
  "scaling-policy-ops",
  "leaderboard-management-ops",
  "challenge-marketplace-ops",
  "competitive-analysis-ops",
  "checkout-providers-ops",
  "purchase-queue-holds",
  "battle-arena-ops",
  "risk-hub-ops",
  "pre-payout-audit-ops",
  "execution-forensics-ops",
  "near-breach-radar-ops",
  "news-embargo-ops",
  "risk-overview-ops",
  "trader-risk-scoring-ops",
  "breaches-ops",
  "risk-statistics-ops",
  "risk-label-payouts-ops",
  "risk-highest-earners-ops",
  "risk-group-payouts-ops",
  "risk-coupon-payouts-ops",
  "risk-account-label-analysis-ops",
  "risk-addon-revenue-ops",
  "trading-events-ops",
  "copy-trading-events-ops",
  "copy-trading-analysis-ops",
  "inverse-trading-events-ops",
  "weekend-trades-ops",
  "risk-unprofitable-countries-ops",
  "account-ip-addresses-ops",
  "risk-rule-engine-ops",
  "drawdown-model-ops",
  "pre-trade-restrictions-ops",
  "appeals-queue-ops",
  "correlation-clusters-ops",
  "sim-to-live-desk-ops",
  "crypto-funding-wash-ops",
  "affiliate-ib",
  "abandoned-checkouts",
  // Sprint 1–4 migrated & persisted operational stores.
  "trader-journal",
  "account-interventions",
  "team-roles",
  "rule-versions",
  "kyc-blacklist",
  "payout-batches",
  "trading-event-rules",
  "book-routing-rules",
  "broker-groups",
  "accounting-invoices",
  "crm-live-rules",
  "vip-campaigns",
  "channel-providers",
  "support-sla",
  "api-tokens",
  "settings-webhooks",
  "kyc-providers-list",
  "group-management",
  "banner-management",
  "content-management",
  "manual-accounts",
  "trading-orders-ops",
  "account-provisioning-ops",
  "account-provisioning-config",
  "account-pauses-ops",
  "trading-credentials-vault",
  "account-configuration-ops",
  "trading-terminal-control-ops",
  "copy-mirroring-ops",
  "bulk-account-ops",
  "server-catalog-ops",
  "bridge-sync-ops",
  "tenant-migration-ops",
  "data-jobs-ops",
  "instrument-specs-ops",
  "account-merge-ops",
  "inactivity-sweeper-ops",
  "failed-challenges-ops",
  "notifications-management",
  "support-macros",
  "add-account-draft",
  "grid-layout",
] as const;

/**
 * Read + validate a persisted demo payload. Any failure (no storage,
 * bad JSON, schema mismatch) returns `fallback` — the seeded state.
 */
export function loadDemoState<T>(store: string, schema: ZodType<T>, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(PREFIX + store);
    if (!raw) return fallback;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

/** Persist a demo payload (best-effort). Called from each store's emit(). */
export function saveDemoState(store: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFIX + store, JSON.stringify(value));
  } catch {
    /* storage full / private mode — demo persistence is best-effort */
  }
}

/**
 * Clear every demo-store payload plus the session audit trail (it
 * records the very decisions being reset) and reload the app so all
 * stores rehydrate from the pristine seed data.
 */
export function resetDemoState(): void {
  if (typeof window === "undefined") return;
  try {
    for (const s of DEMO_STORES) window.localStorage.removeItem(PREFIX + s);
    window.localStorage.removeItem("pfaas:auditSession");
    // Standalone legacy & dynamic prop-admin keys
    window.localStorage.removeItem("pfaas:prop-admin:account-interventions:v1");
    window.localStorage.removeItem("pfaas:challenge-global-config");
    window.localStorage.removeItem("pfaas:demoUser");
    window.localStorage.removeItem("pfaas:demoTenant");
    window.localStorage.removeItem("pfaas:prop:team-roles:v1");
    window.localStorage.removeItem("pfaas:prop-admin:rule-versions:v1");
    window.localStorage.removeItem("pfaas:prop-admin:kyc-blacklist:v1");
    window.localStorage.removeItem("pfaas:prop-admin:trader-journal");
    window.localStorage.removeItem("pfaas:prop-admin:support-macros:v1");
    window.localStorage.removeItem("pfaas:add-account-draft");
    // Clear dynamic tenant-scoped keys (support tickets, grid layouts, app configs, module settings)
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k.startsWith("pfaas:demo:support-tickets:") ||
          k.startsWith("pfaas:prop-admin:support-tickets:") ||
          k.startsWith("pfaas:demo:grid-layout:") ||
          k.startsWith("pfaas:app-config:") ||
          k.startsWith("pfaas:prop-admin:module-settings:"))
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) window.localStorage.removeItem(k);
    // Legacy slot written before provisioning-operator-store declared its
    // bare id (the layer above already prefixes) — clear the orphan once.
    window.localStorage.removeItem("pfaas:demo:pfaas:demo:provisioning-ops");
    window.sessionStorage.removeItem("pfaas:demo:impersonation");
    clearLifecycleLog();
    clearHandoffSession();
    resetGlobalIncidentBanners();
    clearCrossAppEvents();
    resetAllCrossAppSharedStores();
  } catch {
    /* ignore */
  }
  window.location.reload();
}
