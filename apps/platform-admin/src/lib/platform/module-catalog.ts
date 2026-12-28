/**
 * Tenant Module Catalog — the platform's sellable module set.
 *
 * The console (platform-admin) manages entitlements for tenant modules that
 * physically live in the prop-admin app bundle. Those manifests cannot be
 * imported across apps, so this file mirrors the prop-admin registry
 * (`apps/prop-admin/src/lib/platform/module-bootstrap.ts`) as manifest-only
 * stubs: id, name, description, category, accent, version.
 *
 * Deliberately NO navigation / routes / widgets / settings — those belong to
 * the prop-admin runtime. Registering these stubs makes every console
 * catalog surface work against the real module set:
 *  - create-tenant wizard module picker (ids match tenant.enabledModules)
 *  - tenant-detail module adoption + entitlements tab
 *  - Service Catalog / module detail / module settings pages
 *  - platform overview adoption metrics, onboarding wizard
 *
 * `supportedApplications: ["prop-admin"]` keeps them out of the platform
 * shell's own navigation resolution (getEnabledModules filters by app).
 *
 * When prop-admin adds or renames a module, update this catalog too.
 */

import type {
  ApplicationId,
  FrontendModule,
  ModuleManifest,
  PermissionDefinition,
  WidgetCategory,
} from "@/lib/platform/types";
import {
  Award,
  BarChart3,
  Bell,
  Brain,
  Calculator,
  CandlestickChart,
  CheckSquare,
  Code2,
  Contact,
  CreditCard,
  GitBranch,
  Handshake,
  LifeBuoy,
  Megaphone,
  Monitor,
  Plug,
  Radio,
  Receipt,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Swords,
  Target,
  TrendingUp,
  UserCog,
  Users,
  Vault,
  Wallet,
} from "lucide-react";

interface CatalogEntry {
  id: string;
  name: string;
  description: string;
  category: ModuleManifest["category"];
  accentColor: string;
  optional?: boolean;
  icon: ModuleManifest["icon"];
  /** Target runtime applications (defaults to ["prop-admin"]; never "super-admin"). */
  supportedApplications?: ApplicationId[];
  /** Module ids this module depends on (mirrors prop-admin). */
  dependencies?: string[];
  /** Canonical RBAC permission scopes declared by this module. */
  permissions?: PermissionDefinition[];
  /** High-level capability tags surfaced in catalog & detail views. */
  capabilities?: string[];
  /** Widget definitions (metadata only; components are in prop-admin bundle). */
  widgets?: Array<{
    id: string;
    title: string;
    module: string;
    category: WidgetCategory;
    component?: never;
    permission: string;
    feature?: string;
    defaultSize: { w: number; h: number };
    description?: string;
  }>;
}

export interface ModuleGovernanceLink {
  viewId: string;
  label: string;
}

/** Keep in lockstep with prop-admin's module-bootstrap registration list. */
const CATALOG: CatalogEntry[] = [
  // Core — the baseline every prop firm runs.
  {
    id: "settings",
    name: "Settings",
    description: "Platform and tenant settings.",
    category: "core",
    accentColor: "#404040",
    icon: Settings,
    capabilities: ["branding", "domains", "terminology", "localization"],
    permissions: [
      { id: "settings.read", label: "View settings", description: "Inspect tenant workspace preferences and branding." },
      { id: "settings.manage", label: "Manage settings", description: "Edit branding, locale, domains, and system defaults." },
    ],
    widgets: [],
  },
  {
    id: "trading",
    name: "Trading",
    description: "Core trading module — traders, accounts, positions.",
    category: "core",
    accentColor: "#0f766e",
    icon: CandlestickChart,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["live-positions", "execution-sync", "account-lifecycle"],
    permissions: [
      { id: "trader.read", label: "View traders", description: "Browse trader directory, accounts, and positions." },
      { id: "trader.manage", label: "Manage traders", description: "Edit trader statuses, notes, and account assignments." },
      { id: "account.read", label: "View trading accounts", description: "Inspect balances, equity, and leverage settings." },
      { id: "account.manage", label: "Manage trading accounts", description: "Adjust leverage, freeze accounts, or trigger resets." },
    ],
    widgets: [
      { id: "trading-overview", title: "Trading Overview", module: "trading", category: "metric", permission: "trader.read", defaultSize: { w: 12, h: 1 }, description: "Aggregate trading KPIs across all traders." },
      { id: "account-balance", title: "Account Balances", module: "trading", category: "chart", permission: "account.read", defaultSize: { w: 6, h: 2 }, description: "Distribution of account balances." },
      { id: "trader-performance", title: "Trader Performance", module: "trading", category: "leaderboard", permission: "trader.read", defaultSize: { w: 6, h: 2 }, description: "Top trader performance leaderboard." },
      { id: "open-positions", title: "Open Positions", module: "trading", category: "table", permission: "trader.read", defaultSize: { w: 12, h: 3 }, description: "Active position summary across all traders." },
      { id: "position-pnl", title: "Position P&L", module: "trading", category: "chart", permission: "trader.read", defaultSize: { w: 6, h: 2 }, description: "Aggregate P&L by symbol and P&L %." },
    ],
  },
  {
    id: "challenges",
    name: "Challenges",
    description: "Trader evaluation challenges and phases.",
    category: "core",
    accentColor: "#15803d",
    icon: Target,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["multi-phase-rules", "coupons", "free-retries"],
    permissions: [
      { id: "challenge.read", label: "View challenges", description: "View challenge plans, phases, and progress." },
      { id: "challenge.manage", label: "Manage challenges", description: "Configure profit targets, drawdown rules, and promo codes." },
    ],
    widgets: [
      { id: "challenge-overview", title: "Challenge Overview", module: "challenges", category: "metric", permission: "challenge.read", defaultSize: { w: 12, h: 1 } },
      { id: "challenge-progress", title: "Challenge Progress", module: "challenges", category: "progress", permission: "challenge.read", defaultSize: { w: 6, h: 2 } },
      { id: "challenge-phases", title: "Phase Distribution", module: "challenges", category: "chart", permission: "challenge.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "risk",
    name: "Risk Management",
    description: "Drawdown monitoring, risk scoring, and breach tracking.",
    category: "core",
    accentColor: "#b91c1c",
    icon: ShieldCheck,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["real-time-drawdown", "auto-flatten", "news-guard"],
    permissions: [
      { id: "risk.read", label: "View risk telemetry", description: "Monitor exposure, drawdown buffers, and risk scores." },
      { id: "risk.manage", label: "Manage risk rules", description: "Update thresholds, leverage limits, and news blackouts." },
      { id: "breach.read", label: "View breaches", description: "Inspect soft and hard breach events." },
      { id: "breach.resolve", label: "Resolve breaches", description: "Override or finalize breached trading accounts." },
    ],
    widgets: [
      { id: "risk-overview", title: "Risk Overview", module: "risk", category: "metric", permission: "risk.read", defaultSize: { w: 12, h: 1 } },
      { id: "risk-distribution", title: "Risk Distribution", module: "risk", category: "chart", permission: "risk.read", defaultSize: { w: 6, h: 2 } },
      { id: "breach-trend", title: "Breach Trend (30d)", module: "risk", category: "chart", permission: "breach.read", defaultSize: { w: 6, h: 2 } },
      { id: "open-breaches", title: "Open Breaches", module: "risk", category: "alert", permission: "breach.read", defaultSize: { w: 12, h: 2 } },
    ],
  },
  {
    id: "payouts",
    name: "Payouts",
    description: "Trader withdrawal requests, approvals, and history.",
    category: "core",
    accentColor: "#15803d",
    icon: Wallet,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["dual-signoff", "multi-rail", "aml-screening"],
    permissions: [
      { id: "payout.read", label: "View payouts", description: "Inspect withdrawal queues, history, and rails." },
      { id: "payout.approve", label: "Approve payouts", description: "Approve, hold, reject, or disburse trader payouts." },
      { id: "payout.policy.manage", label: "Manage payout policy", description: "Configure auto-approval limits and profit splits." },
    ],
    widgets: [
      { id: "payout-overview", title: "Payout Overview", module: "payouts", category: "metric", permission: "payout.read", defaultSize: { w: 12, h: 1 } },
      { id: "payout-queue", title: "Pending Approvals", module: "payouts", category: "table", permission: "payout.approve", defaultSize: { w: 6, h: 3 } },
      { id: "payout-trend", title: "Payout Trend (30d)", module: "payouts", category: "chart", permission: "payout.read", defaultSize: { w: 6, h: 2 } },
      { id: "payout-method", title: "By Method", module: "payouts", category: "chart", permission: "payout.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "support",
    name: "Support",
    description: "Ticketing, knowledge base, and SLA metrics for trader support.",
    category: "core",
    accentColor: "#c2410c",
    optional: true,
    dependencies: ["trading"],
    icon: LifeBuoy,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["ticketing", "sla-tracking", "macro-replies"],
    permissions: [
      { id: "support.read", label: "View support queue", description: "Read trader tickets and SLA dashboards." },
      { id: "support.manage", label: "Manage tickets", description: "Assign, reply, escalate, and close support tickets." },
    ],
    widgets: [
      { id: "support-overview", title: "Support Overview", module: "support", category: "metric", permission: "support.read", defaultSize: { w: 12, h: 1 } },
      { id: "support-recent-tickets", title: "Recent Tickets", module: "support", category: "table", permission: "support.read", defaultSize: { w: 12, h: 2 } },
      { id: "support-priority", title: "Ticket Priority", module: "support", category: "chart", permission: "support.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "stitch",
    name: "Stitch",
    description: "Screens converted from stitch_screens reference renders.",
    category: "core",
    accentColor: "#0a0a0a",
    optional: true,
    dependencies: ["trading"],
    icon: Monitor,
    capabilities: ["reference-ui", "read-only-views"],
    permissions: [
      { id: "stitch.read", label: "View Stitch screens", description: "Access reference layout screens and tables." },
    ],
    widgets: [
      { id: "stitch-overview", title: "Stitch Overview", module: "stitch", category: "metric", permission: "stitch.read", defaultSize: { w: 12, h: 1 } },
      { id: "stitch-positions", title: "Positions", module: "stitch", category: "table", permission: "stitch.read", defaultSize: { w: 12, h: 3 } },
      { id: "stitch-orders", title: "Order History", module: "stitch", category: "table", permission: "stitch.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  // Growth — opt-in modules that expand the tenant's business surface.
  {
    id: "analytics",
    name: "Analytics",
    description: "Business intelligence and reporting. First optional plug-and-play module.",
    category: "growth",
    accentColor: "#0d9488",
    optional: true,
    dependencies: ["trading", "challenges"],
    icon: BarChart3,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["bi-dashboards", "scheduled-exports", "cohort-metrics"],
    permissions: [
      { id: "analytics.read", label: "View analytics", description: "Inspect revenue, growth, and risk trend charts." },
      { id: "analytics.advanced.read", label: "View advanced analytics", description: "Access predictive insights and cohort attribution." },
      { id: "analytics.export", label: "Export reports", description: "Download CSV/PDF analytics packs." },
    ],
    widgets: [
      { id: "analytics-overview", title: "Analytics Overview", module: "analytics", category: "metric", permission: "analytics.read", defaultSize: { w: 12, h: 1 } },
      { id: "revenue", title: "Revenue (30d)", module: "analytics", category: "chart", permission: "analytics.read", defaultSize: { w: 6, h: 2 } },
      { id: "trader-growth", title: "Trader Growth", module: "analytics", category: "chart", permission: "analytics.read", defaultSize: { w: 6, h: 2 } },
      { id: "analytics-risk-distribution", title: "Risk Distribution", module: "analytics", category: "chart", permission: "analytics.read", defaultSize: { w: 6, h: 2 } },
      { id: "analytics-breach-trend", title: "Breach Trend", module: "analytics", category: "chart", permission: "analytics.read", defaultSize: { w: 6, h: 2 } },
      { id: "advanced-analytics", title: "Advanced Analytics", module: "analytics", category: "ai", permission: "analytics.advanced.read", feature: "analytics.advanced", defaultSize: { w: 12, h: 2 } },
    ],
  },
  {
    id: "affiliates",
    name: "Affiliates",
    description: "Affiliate partner management, campaigns, and commission tracking.",
    category: "growth",
    accentColor: "#b45309",
    optional: true,
    dependencies: ["trading"],
    icon: Megaphone,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["tiered-commissions", "referral-links", "payout-batches"],
    permissions: [
      { id: "affiliate.read", label: "View affiliates", description: "Inspect partner directory and attributed revenue." },
      { id: "affiliate.manage", label: "Manage affiliates", description: "Configure tiers, links, and commission approvals." },
    ],
    widgets: [
      { id: "affiliate-overview", title: "Affiliate Overview", module: "affiliates", category: "metric", permission: "affiliate.read", defaultSize: { w: 12, h: 1 } },
      { id: "top-affiliates", title: "Top Affiliates", module: "affiliates", category: "leaderboard", permission: "affiliate.read", defaultSize: { w: 6, h: 2 } },
      { id: "affiliate-revenue", title: "Affiliate Revenue", module: "affiliates", category: "chart", permission: "affiliate.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "marketing",
    name: "Marketing",
    description: "Campaigns, spend, channel performance and ROI tracking.",
    category: "growth",
    accentColor: "#b45309",
    optional: true,
    dependencies: ["trading"],
    icon: Megaphone,
    capabilities: ["omnichannel-campaigns", "quiet-hours", "suppression-sync"],
    permissions: [
      { id: "marketing.read", label: "View marketing", description: "Inspect campaigns, funnels, and channel spend." },
      { id: "marketing.manage", label: "Manage campaigns", description: "Launch, pause, and schedule outbound campaigns." },
    ],
    widgets: [
      { id: "marketing-overview", title: "Marketing Overview", module: "marketing", category: "metric", permission: "marketing.read", defaultSize: { w: 12, h: 1 } },
      { id: "campaign-performance", title: "Campaign Performance", module: "marketing", category: "chart", permission: "marketing.read", defaultSize: { w: 6, h: 2 } },
      { id: "channel-breakdown", title: "Channel Breakdown", module: "marketing", category: "chart", permission: "marketing.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "crm",
    name: "CRM",
    description: "Contacts, pipeline stages, and lead tracking.",
    category: "growth",
    accentColor: "#0f766e",
    optional: true,
    dependencies: ["trading"],
    icon: Contact,
    capabilities: ["lead-scoring", "pipeline-automation", "contact-sync"],
    permissions: [
      { id: "crm.read", label: "View CRM", description: "Browse contacts, tags, and pipeline stages." },
      { id: "crm.manage", label: "Manage CRM", description: "Update deals, assignments, and follow-up tasks." },
    ],
    widgets: [
      { id: "crm-overview", title: "CRM Overview", module: "crm", category: "metric", permission: "crm.read", defaultSize: { w: 12, h: 1 } },
      { id: "crm-pipeline", title: "Pipeline", module: "crm", category: "chart", permission: "crm.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "battle-arena",
    name: "Bynix Battles",
    description:
      "Modular browser-native competitive trading suite with 7 granular sub-modules: 4-tier Tournaments, PvP & Squad Arena, Integrated Web Terminal, ELO Season Leagues, Host-a-Battle, and Battle Wallet.",
    category: "growth",
    accentColor: "#4a7c59",
    optional: true,
    dependencies: ["trading", "challenges"],
    icon: Swords,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["tournaments", "pvp-arena", "elo-leagues", "battle-wallet", "fair-play"],
    permissions: [
      { id: "battle_arena.read", label: "View Battle Arena", description: "Inspect active tournaments, rooms, and escrow." },
      { id: "battle_arena.manage", label: "Manage Battle Arena", description: "Create events, set entry caps, and review fair-play flags." },
    ],
    widgets: [
      { id: "battle-arena-overview", title: "Bynix Battles Live Activity", module: "battle-arena", category: "metric", permission: "battle_arena.read", defaultSize: { w: 12, h: 1 }, description: "Active tournaments, PvP/Squad arena rooms, escrow pool, and fair-play flags." },
    ],
  },
  // Advanced / compliance / AI.
  {
    id: "accounting",
    name: "Accounting",
    description: "Financial ledger, transactions, and bank reconciliation.",
    category: "advanced",
    accentColor: "#b45309",
    optional: true,
    dependencies: ["trading"],
    icon: Calculator,
    capabilities: ["double-entry-ledger", "bank-recon", "tax-exports"],
    permissions: [
      { id: "accounting.read", label: "View accounting", description: "Inspect ledgers, revenue entries, and reconciliations." },
      { id: "accounting.manage", label: "Manage accounting", description: "Post adjustments and finalize period closes." },
    ],
    widgets: [
      { id: "accounting-overview", title: "Accounting Overview", module: "accounting", category: "metric", permission: "accounting.read", defaultSize: { w: 12, h: 1 } },
      { id: "revenue-by-type", title: "Revenue by Type", module: "accounting", category: "chart", permission: "accounting.read", defaultSize: { w: 6, h: 2 } },
      { id: "transaction-flow", title: "Transaction Flow", module: "accounting", category: "chart", permission: "accounting.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "kyc",
    name: "KYC / AML",
    description: "Identity verification, document reviews, and AML risk scoring.",
    category: "compliance",
    accentColor: "#475569",
    optional: true,
    dependencies: ["trading"],
    icon: ShieldCheck,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["biometric-liveness", "sanctions-screening", "str-workflow"],
    permissions: [
      { id: "kyc.read", label: "View KYC queue", description: "Inspect identity submissions and AML risk scores." },
      { id: "kyc.review", label: "Review KYC cases", description: "Approve, request resubmission, or reject verifications." },
    ],
    widgets: [
      { id: "kyc-overview", title: "KYC Overview", module: "kyc", category: "metric", permission: "kyc.read", defaultSize: { w: 12, h: 1 } },
      { id: "kyc-queue", title: "KYC Queue", module: "kyc", category: "alert", permission: "kyc.read", defaultSize: { w: 12, h: 2 } },
    ],
  },
  {
    id: "audit",
    name: "Audit & Compliance",
    description:
      "Comprehensive audit log, user events, change history, and compliance reporting.",
    category: "compliance",
    accentColor: "#475569",
    optional: true,
    dependencies: ["settings"],
    icon: ShieldCheck,
    capabilities: ["immutable-logs", "change-diffs", "regulatory-exports"],
    permissions: [
      { id: "audit.read", label: "Read audit logs", description: "Inspect operator actions and event history." },
      { id: "audit.export", label: "Export audit packs", description: "Generate sealed audit archives for external review." },
    ],
    widgets: [],
  },
  {
    id: "ai",
    name: "AI / LLM",
    description: "AI-generated insights, an assistant chat, and model configuration.",
    category: "ai",
    accentColor: "#0d9488",
    optional: true,
    dependencies: ["trading", "analytics"],
    icon: Brain,
    capabilities: ["insight-generation", "pii-redaction", "quota-enforcement"],
    permissions: [
      { id: "ai.read", label: "View AI insights", description: "Read generated anomalies, summaries, and confidence scores." },
      { id: "ai.manage", label: "Manage AI settings", description: "Configure prompts, quotas, and model thresholds." },
    ],
    widgets: [
      { id: "ai-overview", title: "AI Overview", module: "ai", category: "metric", permission: "ai.read", defaultSize: { w: 12, h: 1 } },
      { id: "ai-insights", title: "AI Insights", module: "ai", category: "ai", permission: "ai.read", defaultSize: { w: 12, h: 2 } },
      { id: "ai-confidence", title: "AI Confidence", module: "ai", category: "chart", permission: "ai.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "pendings",
    name: "Pending Tasks",
    description: "Unified cross-module approval queues, KYC reviews, payout holds, and account pauses.",
    category: "core",
    accentColor: "#0f766e",
    dependencies: ["trading"],
    icon: CheckSquare,
    capabilities: ["unified-queue", "sla-reminders", "bulk-triage"],
    permissions: [
      { id: "pendings.read", label: "View pending queue", description: "View unified cross-module operational tasks." },
      { id: "pendings.resolve", label: "Resolve pending tasks", description: "Approve, dismiss, or assign queue items." },
    ],
    widgets: [
      { id: "pending-tasks-overview", title: "Pending Tasks Summary", module: "pendings", category: "metric", permission: "trader.read", defaultSize: { w: 12, h: 1 } },
    ],
  },
  {
    id: "economics",
    name: "Economics & Exposure",
    description: "Cohort economics cockpit, firm exposure stress-testing, and commercial add-on entitlements.",
    category: "advanced",
    accentColor: "#15803d",
    optional: true,
    dependencies: ["trading", "challenges"],
    icon: TrendingUp,
    capabilities: ["var-stress-tests", "cohort-roi", "addon-entitlements"],
    permissions: [
      { id: "economics.read", label: "View economics cockpit", description: "Inspect cohort margins and exposure stress tests." },
      { id: "economics.manage", label: "Manage stress models", description: "Configure VaR caps and attribution rules." },
    ],
    widgets: [
      { id: "economics-cockpit", title: "Economics Cockpit", module: "economics", category: "metric", permission: "analytics.read", defaultSize: { w: 12, h: 1 } },
      { id: "firm-exposure", title: "Firm Exposure", module: "economics", category: "chart", permission: "risk.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "integrations",
    name: "Connectors & Hub",
    description: "Webhook connectors, CRM sync bridges, and custom third-party integrations.",
    category: "growth",
    accentColor: "#475569",
    optional: true,
    dependencies: ["settings"],
    icon: Plug,
    capabilities: ["byok-vault", "webhook-delivery", "dry-run-probes"],
    permissions: [
      { id: "integrations.read", label: "View connectors", description: "Inspect integration status and delivery logs." },
      { id: "integrations.manage", label: "Manage connectors", description: "Configure credentials, webhooks, and retry policies." },
    ],
    widgets: [
      { id: "connector-health", title: "Connector Health", module: "integrations", category: "status", permission: "settings.manage", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "compliance",
    name: "Compliance Workspace",
    description: "Regulatory deadlines, AML case tracker, STR filings, and immutable compliance archives.",
    category: "compliance",
    accentColor: "#475569",
    optional: true,
    dependencies: ["kyc"],
    icon: ShieldCheck,
    capabilities: ["aml-cases", "str-filings", "legal-holds"],
    permissions: [
      { id: "compliance.workspace.read", label: "View compliance workspace", description: "Inspect regulatory deadlines and AML cases." },
      { id: "compliance.workspace.manage", label: "Manage compliance cases", description: "File STRs and update legal hold records." },
    ],
    widgets: [
      { id: "compliance-deadlines", title: "Compliance Deadlines", module: "compliance", category: "alert", permission: "compliance.workspace.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
  {
    id: "notifications",
    name: "Notification Center",
    description: "Multi-channel tenant alerts, inbox feed, and operator escalation delivery.",
    category: "core",
    accentColor: "#0d9488",
    dependencies: ["settings"],
    icon: Bell,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["multi-channel", "digest-batching", "escalation-routing"],
    permissions: [
      { id: "notifications.read", label: "View notifications", description: "Read operator inbox and delivery history." },
      { id: "notifications.manage", label: "Manage alert rules", description: "Configure routing channels and escalation SLAs." },
    ],
    widgets: [],
  },
  {
    id: "ai-copilot",
    name: "AI Task Copilot",
    description: "Plain-language operator prompt workspace for Battle Arena, Payouts, Risk, KYC, and Checkout tasks.",
    category: "core",
    accentColor: "#4a7c59",
    icon: Sparkles,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["natural-language-ops", "secret-redaction", "dry-run-confirmation"],
    permissions: [
      { id: "copilot.use", label: "Use AI Task Copilot", description: "Run guided operator tasks via natural language." },
      { id: "copilot.manage", label: "Configure AI Copilot", description: "Manage BYOK provider presets and safety guardrails." },
    ],
    widgets: [],
  },
  // Additional core, growth, advanced & compliance modules across platform-admin, prop-admin, and trader.
  {
    id: "team-roles",
    name: "Team & Access",
    description: "Staff management, sub-admin role templates, and granular per-module RBAC access matrices.",
    category: "core",
    accentColor: "#0f766e",
    dependencies: ["settings"],
    icon: Users,
    supportedApplications: ["prop-admin"],
    capabilities: ["staff-directory", "role-templates", "rbac-matrix"],
    permissions: [
      { id: "users.read", label: "View staff and roles", description: "Inspect team members, assigned roles, and permission coverage." },
      { id: "users.manage", label: "Manage team members", description: "Invite, suspend, and assign roles to firm staff." },
      { id: "roles.manage", label: "Manage firm roles", description: "Create and customize prop firm RBAC role templates." },
    ],
    widgets: [],
  },
  {
    id: "self-service",
    name: "Trader Self-Service Portal",
    description: "Dedicated trader hub with risk calculator, trading journal, economic calendar, statements, and onboarding flows.",
    category: "core",
    accentColor: "#4a7c59",
    dependencies: ["trading", "challenges"],
    icon: UserCog,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["trader-hub", "trading-journal", "risk-calculator", "economic-calendar"],
    permissions: [
      { id: "self_service.read", label: "View self-service portal", description: "Inspect trader portal modules and self-service telemetry." },
      { id: "self_service.configure", label: "Configure self-service portal", description: "Toggle trader-facing tools, widgets, and onboarding steps." },
    ],
    widgets: [],
  },
  {
    id: "checkout-payments",
    name: "Checkout & Payment Rails",
    description: "Firm checkout payment methods, PSP failover routing, chargeback VAMP shields, and rolling reserve rules.",
    category: "core",
    accentColor: "#15803d",
    dependencies: ["settings", "challenges"],
    icon: CreditCard,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["psp-routing", "checkout-methods", "rolling-reserves", "chargeback-shield"],
    permissions: [
      { id: "checkout.read", label: "View checkout settings", description: "Inspect active payment methods, conversion rates, and PSP health." },
      { id: "checkout.manage", label: "Manage checkout methods", description: "Enable, reorder, or gate payment methods per region." },
      { id: "payments.routing.manage", label: "Manage payment routing", description: "Configure PSP failover rules and reserve caps." },
    ],
    widgets: [
      { id: "checkout-health", title: "Checkout Rail Health", module: "checkout-payments", category: "status", permission: "checkout.read", defaultSize: { w: 6, h: 2 }, description: "Live PSP authorization rates and failover status." },
    ],
  },
  {
    id: "web-terminal",
    name: "Web Trading Terminal",
    description: "Browser-native execution terminal governance, order-ticket guardrails, symbol restrictions, and bridge telemetry.",
    category: "core",
    accentColor: "#0f766e",
    optional: true,
    dependencies: ["trading"],
    icon: Monitor,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["browser-terminal", "order-ticket-guards", "bridge-routing"],
    permissions: [
      { id: "terminal.read", label: "View terminal config", description: "Inspect web terminal availability, sessions, and latency." },
      { id: "terminal.manage", label: "Manage terminal governance", description: "Toggle order types, symbol halts, and terminal pinning." },
    ],
    widgets: [
      { id: "terminal-sessions", title: "Active Web Terminal Sessions", module: "web-terminal", category: "metric", permission: "terminal.read", defaultSize: { w: 6, h: 1 } },
    ],
  },
  {
    id: "certificates",
    name: "Certificates & Track Record",
    description: "Verified phase-pass and payout certificates, public trader track records, and brand template governance.",
    category: "growth",
    accentColor: "#705c30",
    optional: true,
    dependencies: ["challenges", "payouts"],
    icon: Award,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["verified-certificates", "public-track-record", "qr-attestation"],
    permissions: [
      { id: "certificates.read", label: "View certificates", description: "Browse issued pass, funded, and payout certificates." },
      { id: "certificates.manage", label: "Manage certificate templates", description: "Configure branding, verification URLs, and revocation." },
    ],
    widgets: [],
  },
  {
    id: "mobile-app",
    name: "White-Label Mobile App",
    description: "Branded iOS & Android companion app builds, store submission tracking, push channels, and version enforcement.",
    category: "growth",
    accentColor: "#0369a1",
    optional: true,
    dependencies: ["self-service", "notifications"],
    icon: Smartphone,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["ios-android-builds", "push-notifications", "force-upgrade"],
    permissions: [
      { id: "mobile.read", label: "View mobile releases", description: "Inspect active app versions, store status, and adoption." },
      { id: "mobile.releases.manage", label: "Manage mobile builds", description: "Submit releases, toggle minimum versions, and push alerts." },
    ],
    widgets: [],
  },
  {
    id: "trader-marketplace",
    name: "Trader Marketplace & Community",
    description: "Challenge marketplace storefront, promo bundles, loyalty rewards, community channels, and appeals center.",
    category: "growth",
    accentColor: "#4a7c59",
    optional: true,
    dependencies: ["challenges", "self-service"],
    icon: Store,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["challenge-storefront", "community-hub", "loyalty-rewards", "appeals"],
    permissions: [
      { id: "marketplace.read", label: "View marketplace", description: "Inspect catalog listings, promos, and redemption rates." },
      { id: "marketplace.manage", label: "Manage marketplace", description: "Publish bundles, rewards, and storefront campaigns." },
      { id: "community.moderate", label: "Moderate community", description: "Moderate trader channels, announcements, and appeals." },
    ],
    widgets: [],
  },
  {
    id: "channels-resellers",
    name: "Holding Groups & Reseller Channels",
    description: "Parent holding group hierarchies, multi-brand rollups, white-label reseller partners, and B2B deal desk quotes.",
    category: "growth",
    accentColor: "#8a6d30",
    optional: true,
    dependencies: ["settings"],
    icon: Handshake,
    supportedApplications: ["prop-admin"],
    capabilities: ["multi-brand-hierarchy", "reseller-partners", "deal-desk-quotes"],
    permissions: [
      { id: "channels.read", label: "View channels & groups", description: "Inspect holding groups, reseller partners, and quotes." },
      { id: "channels.manage", label: "Manage channels & groups", description: "Provision partner brands and approve revenue-share terms." },
    ],
    widgets: [],
  },
  {
    id: "developer-api",
    name: "Developer API & Webhooks",
    description: "Tenant API keys, scoped marketing gateway products, webhook endpoints, rate limits, and usage analytics.",
    category: "advanced",
    accentColor: "#334155",
    optional: true,
    dependencies: ["settings"],
    icon: Code2,
    supportedApplications: ["prop-admin"],
    capabilities: ["api-keys", "headless-crm-governance", "webhooks", "rate-limiting", "api-analytics"],
    permissions: [
      { id: "developer.keys.read", label: "View API keys", description: "Inspect active keys, scopes, and request analytics." },
      { id: "developer.keys.manage", label: "Manage API keys", description: "Issue, scope, rotate, and revoke API credentials." },
      { id: "webhooks.manage", label: "Manage webhooks", description: "Configure endpoints, signing secrets, and retries." },
    ],
    widgets: [],
  },
  {
    id: "market-data",
    name: "Exchange Data & Market Feeds",
    description: "CME/OPRA/FX market data vendor metering, redistribution audits, corporate actions feeds, and global market calendars.",
    category: "advanced",
    accentColor: "#0d9488",
    optional: true,
    dependencies: ["trading"],
    icon: Radio,
    supportedApplications: ["prop-admin", "trader"],
    capabilities: ["vendor-metering", "corporate-actions", "market-calendar", "exchange-audits"],
    permissions: [
      { id: "market_data.read", label: "View market data feeds", description: "Inspect active feed subscriptions, calendars, and metering." },
      { id: "market_data.manage", label: "Manage market feeds", description: "Configure feed licenses, symbol halts, and compliance exports." },
    ],
    widgets: [],
  },
  {
    id: "crypto-treasury",
    name: "Crypto Treasury & KYT",
    description: "MPC hot/cold treasury monitoring, automated KYT wallet screening, sanctions rules, and on-chain payout sweeps.",
    category: "advanced",
    accentColor: "#705c30",
    optional: true,
    dependencies: ["payouts", "kyc"],
    icon: Vault,
    supportedApplications: ["prop-admin"],
    capabilities: ["mpc-wallets", "kyt-screening", "sanctions-rules", "treasury-sweeps"],
    permissions: [
      { id: "crypto_treasury.read", label: "View crypto treasury", description: "Inspect MPC wallet balances, liquidity, and sweep logs." },
      { id: "crypto_treasury.manage", label: "Manage crypto treasury", description: "Configure sweep thresholds and treasury policies." },
      { id: "kyt.review", label: "Review KYT alerts", description: "Triage flagged wallet addresses and sanctions matches." },
    ],
    widgets: [],
  },
  {
    id: "sandbox-staging",
    name: "Tenant Sandboxes & Release Rings",
    description: "Isolated staging sandboxes, golden blueprint cloning, config drift detection, and canary UI/API version pinning.",
    category: "advanced",
    accentColor: "#475569",
    optional: true,
    dependencies: ["settings"],
    icon: GitBranch,
    supportedApplications: ["prop-admin"],
    capabilities: ["staging-sandboxes", "blueprint-cloning", "drift-detection", "canary-rings"],
    permissions: [
      { id: "sandbox.read", label: "View sandboxes & rings", description: "Inspect staging clones, drift diffs, and pinned versions." },
      { id: "sandbox.manage", label: "Manage sandboxes", description: "Create staging environments and promote blueprints." },
      { id: "releases.pin", label: "Pin release rings", description: "Assign tenant workspaces to canary, stable, or pinned tracks." },
    ],
    widgets: [],
  },
  {
    id: "billing-invoicing",
    name: "Billing, Plans & Dunning",
    description: "Subscription plans, proration transitions, rev-share margin tracking, send-based usage billing, and dunning soft-locks.",
    category: "advanced",
    accentColor: "#b45309",
    optional: true,
    dependencies: ["settings"],
    icon: Receipt,
    supportedApplications: ["prop-admin"],
    capabilities: ["subscriptions", "usage-billing", "dunning-soft-locks", "rev-share-margin"],
    permissions: [
      { id: "billing.read", label: "View billing & invoices", description: "Inspect plans, invoices, and usage charges." },
      { id: "billing.manage", label: "Manage billing & plans", description: "Adjust plan tiers, discounts, and billing cycles." },
      { id: "dunning.manage", label: "Manage dunning actions", description: "Configure grace periods, reminders, and soft-lock escalations." },
    ],
    widgets: [],
  },
  {
    id: "fraud-shield",
    name: "Fraud Consortium & Abuse Shield",
    description: "Cross-tenant fraud signal sharing, systemic toxic-flow radar, jurisdiction geo-fencing, and coordinated abuse detection.",
    category: "compliance",
    accentColor: "#b91c1c",
    optional: true,
    dependencies: ["risk", "kyc"],
    icon: ShieldAlert,
    supportedApplications: ["prop-admin"],
    capabilities: ["fraud-consortium", "toxic-flow-radar", "geo-fencing", "abuse-signals"],
    permissions: [
      { id: "fraud_shield.read", label: "View fraud & abuse signals", description: "Inspect consortium matches, radar alerts, and geo rules." },
      { id: "fraud_shield.manage", label: "Manage fraud rules", description: "Update blocked jurisdictions, consortium feeds, and alert rules." },
    ],
    widgets: [
      { id: "fraud-signals-feed", title: "Active Abuse Signals", module: "fraud-shield", category: "alert", permission: "fraud_shield.read", defaultSize: { w: 6, h: 2 } },
    ],
  },
];

/**
 * Direct mappings from every registered module ID to its primary Platform Admin
 * governance console views. Every `viewId` must exist in `lib/platform/view-router.tsx`.
 */
export const MODULE_GOVERNANCE_VIEWS: Record<string, ModuleGovernanceLink[]> = {
  "super-admin": [
    { viewId: "super-overview", label: "Platform Overview" },
    { viewId: "platform-operations", label: "Operations Home" },
    { viewId: "approval-center", label: "Approval Center" },
    { viewId: "emergency-controls", label: "Emergency Controls" },
    { viewId: "security-overview", label: "Security Overview" },
  ],
  settings: [
    { viewId: "global-defaults", label: "Global Defaults" },
    { viewId: "tenant-branding", label: "Custom Domains & Branding" },
    { viewId: "reference-data", label: "Reference Data" },
    { viewId: "feature-flags", label: "Feature Flags" },
  ],
  trading: [
    { viewId: "broker-servers", label: "Trading Servers & Bridges" },
    { viewId: "broker-sharding", label: "Broker Sharding & Ranges" },
    { viewId: "bridge-cluster-telemetry", label: "Bridge Cluster Telemetry" },
    { viewId: "bridge-sync-log", label: "Bridge Sync Log" },
  ],
  challenges: [
    { viewId: "challenge-programs", label: "Challenge Programs" },
    { viewId: "adoption-funnel", label: "Adoption Funnel" },
    { viewId: "global-defaults", label: "Global Defaults" },
  ],
  risk: [
    { viewId: "risk-engine", label: "Risk Engine" },
    { viewId: "fleet-risk-exposure", label: "Fleet Risk & Capital" },
    { viewId: "tenant-risk", label: "Tenant Risk & Limits" },
    { viewId: "systemic-symbol-radar", label: "Systemic Symbol Radar" },
  ],
  payouts: [
    { viewId: "payout-operations", label: "Payout Operations" },
    { viewId: "payout-exceptions", label: "Payout Exceptions" },
    { viewId: "payout-compliance-hold", label: "Compliance Holds" },
    { viewId: "payout-policy", label: "Payout Policy" },
  ],
  support: [
    { viewId: "support-assist", label: "Support Assist" },
    { viewId: "trader-disputes", label: "Trader Disputes" },
    { viewId: "incident-center", label: "Incident Center" },
  ],
  stitch: [
    { viewId: "dashboard-manager", label: "Dashboard Manager" },
    { viewId: "feature-flags", label: "Feature Flags" },
  ],
  analytics: [
    { viewId: "platform-analytics", label: "Platform Analytics" },
    { viewId: "tenant-benchmarking", label: "Benchmarking" },
    { viewId: "scheduled-reports", label: "Scheduled Reports" },
  ],
  affiliates: [
    { viewId: "rev-share-margin", label: "Rev-Share & Tenant Margin" },
    { viewId: "reseller-partners", label: "Reseller Partners" },
  ],
  marketing: [
    { viewId: "marketing", label: "Tenant Marketing Usage" },
    { viewId: "template-library-admin", label: "Template Library" },
    { viewId: "tenant-channel-entitlements", label: "Channel Entitlements" },
    { viewId: "global-consent-ledger", label: "Consent & Suppression" },
  ],
  crm: [
    { viewId: "deal-desk", label: "Deal Desk & Quotes" },
    { viewId: "tenant-health", label: "Tenant Health" },
    { viewId: "churn-prevention", label: "Churn Prevention" },
  ],
  "battle-arena": [
    { viewId: "battle-arena", label: "Bynix Battles Governance" },
    { viewId: "abuse-signals", label: "Abuse Signals" },
  ],
  accounting: [
    { viewId: "platform-financials", label: "Financial Overview" },
    { viewId: "platform-transactions", label: "Transactions" },
    { viewId: "vendor-payables", label: "Vendor Payables (AP)" },
    { viewId: "tax-currency", label: "Tax & Currency" },
  ],
  kyc: [
    { viewId: "platform-kyb-status", label: "KYB, Rollouts & Status" },
    { viewId: "crypto-kyt-governance", label: "Crypto KYT Governance" },
    { viewId: "compliance-reports", label: "Compliance Reports" },
  ],
  audit: [
    { viewId: "platform-audit", label: "Platform Audit" },
    { viewId: "audit-log", label: "Compliance Audit Log" },
    { viewId: "auditor-evidence-pack", label: "Auditor Evidence Pack" },
    { viewId: "impersonation-audit", label: "Impersonation Audit" },
  ],
  ai: [
    { viewId: "ai-usage-quota", label: "AI Usage Quota" },
    { viewId: "model-audit-log", label: "AI Model Audit Log" },
    { viewId: "feature-flags", label: "Feature Flags" },
  ],
  pendings: [
    { viewId: "pending-tasks", label: "Pending Tasks" },
    { viewId: "cross-tenant-queues", label: "Cross-Tenant Queues" },
    { viewId: "approval-center", label: "Approval Center" },
  ],
  economics: [
    { viewId: "fleet-risk-exposure", label: "Fleet Risk & Capital" },
    { viewId: "rev-share-margin", label: "Rev-Share & Tenant Margin" },
    { viewId: "payout-statistics", label: "Payout Statistics" },
  ],
  integrations: [
    { viewId: "integrations", label: "Integrations" },
    { viewId: "provider-registry", label: "Provider Registry" },
    { viewId: "provider-pool", label: "Provider Pool & BYOK" },
    { viewId: "marketplace-review", label: "Marketplace App Review" },
  ],
  compliance: [
    { viewId: "compliance-reports", label: "Compliance Reports" },
    { viewId: "dsar-legal-hold", label: "DSAR & Legal Hold" },
    { viewId: "cross-tenant-archive", label: "Cross-Tenant Archive" },
    { viewId: "residency-report", label: "Data Residency" },
  ],
  notifications: [
    { viewId: "notifications", label: "Notifications" },
    { viewId: "notification-templates", label: "Notification Templates" },
    { viewId: "announcements", label: "Announcements" },
    { viewId: "public-status-publisher", label: "Public Status Publisher" },
  ],
  "ai-copilot": [
    { viewId: "ai-copilot", label: "AI Task Copilot" },
    { viewId: "ai-usage-quota", label: "AI Usage Quota" },
    { viewId: "model-audit-log", label: "AI Model Audit Log" },
  ],
  "team-roles": [
    { viewId: "platform-prop-firm-roles", label: "Prop Firm Role Templates" },
    { viewId: "platform-roles", label: "Platform Roles" },
    { viewId: "role-management", label: "Role Management" },
    { viewId: "manage-permissions", label: "Manage Permissions" },
  ],
  "self-service": [
    { viewId: "tenant-view-as", label: "Tenant View-As" },
    { viewId: "tenant-sessions", label: "Tenant Sessions" },
    { viewId: "adoption-funnel", label: "Adoption Funnel" },
  ],
  "checkout-payments": [
    { viewId: "tenant-checkout-methods", label: "Checkout Payment Methods" },
    { viewId: "fleet-vamp-reserves", label: "Fleet VAMP & Reserves" },
    { viewId: "provider-registry", label: "Provider Registry" },
    { viewId: "payout-provider-health", label: "Payout Provider Health" },
  ],
  "web-terminal": [
    { viewId: "trading-terminal-governance", label: "Web Terminal Governance" },
    { viewId: "broker-servers", label: "Trading Servers & Bridges" },
    { viewId: "release-rings", label: "Release Rings & Pinning" },
  ],
  certificates: [
    { viewId: "platform-certificates", label: "Certificate Governance" },
    { viewId: "content-management", label: "Content Management" },
  ],
  "mobile-app": [
    { viewId: "mobile-releases", label: "Mobile App Releases" },
    { viewId: "notification-templates", label: "Notification Templates" },
    { viewId: "release-rings", label: "Release Rings & Pinning" },
  ],
  "trader-marketplace": [
    { viewId: "marketplace-review", label: "Marketplace App Review" },
    { viewId: "challenge-programs", label: "Challenge Programs" },
    { viewId: "content-management", label: "Content Management" },
  ],
  "channels-resellers": [
    { viewId: "holding-groups", label: "Holding Groups" },
    { viewId: "reseller-partners", label: "Reseller Partners" },
    { viewId: "deal-desk", label: "Deal Desk & Quotes" },
    { viewId: "tenant-contracts", label: "Contracts & Quotas" },
  ],
  "developer-api": [
    { viewId: "api-keys", label: "API Keys" },
    { viewId: "headless-api-governance", label: "Headless & CRM API Governance" },
    { viewId: "webhooks", label: "Webhooks" },
    { viewId: "rate-limits", label: "Rate Limits" },
    { viewId: "api-analytics", label: "API Analytics" },
    { viewId: "marketing-api-console", label: "Marketing API Console" },
  ],
  "market-data": [
    { viewId: "exchange-data-metering", label: "Exchange Data Metering" },
    { viewId: "exchange-data-compliance", label: "CME Exchange Audits" },
    { viewId: "corporate-actions-feed", label: "Corporate Actions Feed" },
    { viewId: "global-market-calendar", label: "Global Market Calendar" },
    { viewId: "clearing-opra-console", label: "Clearing & OPRA Console" },
  ],
  "crypto-treasury": [
    { viewId: "crypto-treasury-monitor", label: "Crypto Treasury Monitor" },
    { viewId: "crypto-kyt-governance", label: "Crypto KYT Governance" },
    { viewId: "payout-currency-exposure", label: "Payout Currency Exposure" },
  ],
  "sandbox-staging": [
    { viewId: "tenant-sandbox", label: "Tenant Sandboxes" },
    { viewId: "tenant-blueprints", label: "Golden Blueprints & Drift" },
    { viewId: "release-rings", label: "Release Rings & Pinning" },
    { viewId: "deployments", label: "Deployments" },
  ],
  "billing-invoicing": [
    { viewId: "plans", label: "Plans & Subscriptions" },
    { viewId: "plan-transition", label: "Plan Transition" },
    { viewId: "platform-billing", label: "Billing & Invoices" },
    { viewId: "dunning-collections", label: "Dunning & Soft-Locks" },
    { viewId: "send-billing", label: "Send-Based Usage Billing" },
  ],
  "fraud-shield": [
    { viewId: "fraud-consortium", label: "Fraud Consortium Shield" },
    { viewId: "abuse-signals", label: "Abuse Signals" },
    { viewId: "systemic-symbol-radar", label: "Systemic Symbol Radar" },
    { viewId: "jurisdiction-matrix", label: "Jurisdiction Geo-Fence" },
  ],
};

export function getModuleGovernanceViews(moduleId: string): ModuleGovernanceLink[] {
  return MODULE_GOVERNANCE_VIEWS[moduleId] ?? [];
}

/** Manifest-only modules for every tenant-facing module the platform ships. */
export const tenantModuleCatalog: FrontendModule[] = CATALOG.map((e) => ({
  manifest: {
    id: e.id,
    name: e.name,
    version: "1.0.0",
    description: e.description,
    category: e.category,
    accentColor: e.accentColor,
    optional: e.optional,
    icon: e.icon,
    supportedApplications: e.supportedApplications ?? ["prop-admin"],
    dependencies: e.dependencies,
    permissions: e.permissions,
    capabilities: e.capabilities,
  },
  widgets: e.widgets as FrontendModule["widgets"],
}));

/** Catalog lookup for a single module id (e.g. provisioning step 6 refs). */
export function catalogEntry(id: string): ModuleManifest | undefined {
  return tenantModuleCatalog.find((m) => m.manifest.id === id)?.manifest;
}
