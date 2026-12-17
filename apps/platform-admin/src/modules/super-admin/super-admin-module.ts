/**
 * Super Admin Module — manifest + navigation.
 *
 * Spec section 6. Super Admin controls the PFaaS platform itself:
 * tenants, subscriptions, service catalog, modules, integrations,
 * platform users, roles, global feature flags, billing, audit, health.
 *
 * Round 8: expanded navigation per the Platform Admin Dashboard research
 * inventory — added Operations, Emergency Controls, Cross-Tenant Queues,
 * Provider Registry, Jobs, Deployments, Backups/DR, Approval Center,
 * Incident Center, Feature Flags.
 */

import {
  Building2,
  Server,
  Package,
  BarChart3,
  ShieldCheck,
  Plus,
  Rocket,
  GitBranch,
  UserCog,
  LayoutDashboard,
  ScrollText,
  Activity,
  AlertTriangle,
  AlertOctagon,
  Zap,
  Database,
  Layers,
  Flag,
  Bell,
  ShieldAlert,
  Globe,
  Users,
  DollarSign,
  Eye,
  BookOpen,
  Settings2,
  Lock,
  Shield,
  CreditCard,
  HardDrive,
  Percent,
  Sparkles,
  LifeBuoy,
  Gauge,
  Key,
  Webhook,
  Plug,
  FileCheck,
  FileCode,
  FileText,
  Megaphone,
  TrendingDown,
  CalendarClock,
  MonitorSmartphone,
  HeartPulse,
  History,
  ArrowRightLeft,
  Network,
  Archive,
  Receipt,
  Code2,
  Target,
  Wallet,
  Funnel,
  Timer,
  Swords,
  Award,
} from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition } from "@/lib/platform/types";

const navigation: NavigationItem[] = [
  {
    id: "super",
    label: "Platform",
    icon: Building2,
    order: 5,
    application: ["super-admin"],
    children: [
      // ───────── Tenant Management ─────────
      { id: "super.overview", label: "Overview", href: "super-overview", icon: BarChart3, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.tenants", label: "Tenants", href: "tenants", icon: Building2, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.create-tenant", label: "Create Tenant", href: "create-tenant", icon: Plus, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.provisioning", label: "Provisioning Queue", href: "provisioning-saga", icon: Server, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.go-live", label: "Go-Live Wizard", href: "go-live-wizard", icon: Rocket, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.migration-oversight", label: "Migration Oversight", href: "migration-oversight", icon: History, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.lifecycle", label: "Lifecycle", href: "tenant-lifecycle", icon: GitBranch, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.contracts", label: "Contracts & Quotas", href: "tenant-contracts", icon: FileText, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.adoption", label: "Adoption Funnel", href: "adoption-funnel", icon: Funnel, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.tenant-offboarding", label: "Tenant Offboarding", href: "tenant-offboarding", icon: Package, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.tenant-health", label: "Tenant Health", href: "tenant-health", icon: HeartPulse, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.tenant-risk", label: "Tenant Risk & Limits", href: "tenant-risk", icon: ShieldAlert, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.tenant-branding", label: "Custom Domains & Branding", href: "tenant-branding", icon: Globe, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.tenant-checkout-methods", label: "Checkout Payment Methods", href: "tenant-checkout-methods", icon: CreditCard, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.benchmarking", label: "Benchmarking", href: "tenant-benchmarking", icon: BarChart3, application: ["super-admin"], group: "Tenant Management" },
      { id: "super.kyb-status", label: "KYB, Rollouts & Status", href: "platform-kyb-status", icon: FileCheck, application: ["super-admin"], group: "Tenant Management" },

      // ───────── Operations ─────────
      { id: "super.ai-copilot", label: "AI Task Copilot", href: "ai-copilot", icon: Sparkles, application: ["super-admin"], group: "Operations", order: 1 },
      { id: "super.operations", label: "Operations Home", href: "platform-operations", icon: Activity, application: ["super-admin"], group: "Operations", permission: "platform.operations.read" },
      { id: "super.emergency", label: "Emergency Controls", href: "emergency-controls", icon: ShieldAlert, application: ["super-admin"], group: "Operations", permission: "platform.emergency.manage" },
      { id: "super.halt", label: "Platform Halt", href: "platform-halt", icon: AlertOctagon, application: ["super-admin"], group: "Operations", permission: "platform.halt.manage" },
      { id: "super.incidents", label: "Incidents", href: "incident-center", icon: AlertTriangle, application: ["super-admin"], group: "Operations", permission: "platform.incidents.read" },
      { id: "super.jobs", label: "Jobs", href: "jobs-dashboard", icon: Zap, application: ["super-admin"], group: "Operations", permission: "platform.jobs.read" },
      { id: "super.approvals", label: "Approval Center", href: "approval-center", icon: ShieldCheck, application: ["super-admin"], group: "Operations", permission: "platform.approvals.read" },
      { id: "super.support-assist", label: "Support Assist", href: "support-assist", icon: LifeBuoy, application: ["super-admin"], group: "Operations", permission: "platform.support-assist.read" },
      { id: "super.provider-registry", label: "Provider Registry", href: "provider-registry", icon: Plug, application: ["super-admin"], group: "Operations", permission: "platform.provider-registry.read" },
      { id: "super.provider-incident-runbook", label: "Provider Incident Runbook", href: "provider-incident-runbook", icon: BookOpen, application: ["super-admin"], group: "Operations", permission: ["payout.read", "payout.*"] },

      // ───────── Observability ─────────
      { id: "super.system-health", label: "System Health", href: "system-health", icon: Server, application: ["super-admin"], group: "Observability", permission: "platform.system-health.read" },
      { id: "super.sla", label: "SLA Monitoring", href: "sla-monitoring", icon: Timer, application: ["super-admin"], group: "Observability", permission: "platform.sla.read" },
      { id: "super.queues", label: "Cross-Tenant Queues", href: "cross-tenant-queues", icon: Layers, application: ["super-admin"], group: "Observability", permission: "platform.queues.read" },
      { id: "super.bridge-sync", label: "Bridge Sync Log", href: "bridge-sync-log", icon: Webhook, application: ["super-admin"], group: "Observability" },
      { id: "super.platform-audit", label: "Platform Audit", href: "platform-audit", icon: ScrollText, application: ["super-admin"], permission: "platform.audit.read", order: 65, group: "Observability" },
      { id: "super.usage-metering", label: "Tenant Usage & Overage", href: "usage-metering", icon: Gauge, application: ["super-admin"], group: "Observability" },
      { id: "super.tenant-api-usage", label: "Tenant API Usage", href: "tenant-api-usage", icon: Server, application: ["super-admin"], group: "Observability" },
      // `audit-log` nav entry folded into the Platform Audit page's chain
      // (platform-audit → audit-log → model-audit-log); route stays registered.

      // ───────── Infrastructure ─────────
      { id: "super.broker-servers", label: "Trading Servers & Bridges", href: "broker-servers", icon: Server, application: ["super-admin"], group: "Infrastructure" },
      { id: "super.broker-sharding", label: "Broker Sharding & Ranges", href: "broker-sharding", icon: Server, application: ["super-admin"], group: "Infrastructure" },
      { id: "super.tenant-sandbox", label: "Tenant Sandboxes", href: "tenant-sandbox", icon: Layers, application: ["super-admin"], group: "Infrastructure" },
      { id: "super.mobile-releases", label: "Mobile App Releases", href: "mobile-releases", icon: MonitorSmartphone, application: ["super-admin"], group: "Infrastructure" },
      { id: "super.deployments", label: "Deployments", href: "deployments", icon: GitBranch, application: ["super-admin"], group: "Infrastructure" },
      { id: "super.backups", label: "Backups & DR", href: "backups-dr", icon: Database, application: ["super-admin"], group: "Infrastructure" },
      { id: "super.backup-policies", label: "Backup Policies", href: "backup-policies", icon: HardDrive, application: ["super-admin"], group: "Infrastructure" },

      // ───────── Platform Config ─────────
      { id: "super.catalog", label: "Service Catalog", href: "module-catalog", icon: Package, application: ["super-admin"], group: "Platform Config" },
      { id: "super.dashboard-manager", label: "Dashboard Manager", href: "dashboard-manager", icon: LayoutDashboard, application: ["super-admin"], group: "Platform Config" },
      { id: "super.feature-flags", label: "Feature Flags", href: "feature-flags", icon: Flag, application: ["super-admin"], group: "Platform Config" },
      { id: "super.global-defaults", label: "Global Defaults", href: "global-defaults", icon: Settings2, application: ["super-admin"], group: "Platform Config" },
      { id: "super.challenge-programs", label: "Challenge Programs", href: "challenge-programs", icon: Target, application: ["super-admin"], group: "Platform Config", permission: "platform.modules.manage" },
      { id: "super.battle-arena", label: "Battle Arena", href: "battle-arena", icon: Swords, application: ["super-admin"], group: "Platform Config" },
      { id: "super.reference-data", label: "Reference Data", href: "reference-data", icon: BookOpen, application: ["super-admin"], group: "Platform Config" },
      { id: "super.risk-engine", label: "Risk Engine", href: "risk-engine", icon: Gauge, application: ["super-admin"], group: "Platform Config" },
      { id: "super.fleet-risk", label: "Fleet Risk & Capital", href: "fleet-risk-exposure", icon: ShieldAlert, application: ["super-admin"], group: "Platform Config" },
      { id: "super.announcements", label: "Announcements", href: "announcements", icon: Bell, application: ["super-admin"], group: "Platform Config" },
      { id: "super.notifications", label: "Notifications", href: "notifications", icon: Bell, application: ["super-admin"], group: "Platform Config" },
      { id: "super.notification-templates", label: "Notification Templates", href: "notification-templates", icon: FileCode, application: ["super-admin"], group: "Platform Config" },

      // ───────── Security ─────────
      { id: "super.profile", label: "My Profile", href: "profile", icon: UserCog, application: ["super-admin"], group: "Security" },
      { id: "super.security", label: "Security Overview", href: "security-overview", icon: Lock, application: ["super-admin"], group: "Security" },
      { id: "super.sessions", label: "My Sessions", href: "my-sessions", icon: ShieldCheck, application: ["super-admin"], group: "Security" },
      { id: "super.tenant-sessions", label: "Tenant Sessions", href: "tenant-sessions", icon: MonitorSmartphone, application: ["super-admin"], group: "Security" },
      // `operator-directory` nav entry folded into Platform Staff (Governance);
      // route stays registered and is linked from the platform-staff page.
      // `role-management` nav entry folded into Platform Roles (Governance);
      // route stays registered and is linked from the platform-roles page.
      { id: "super.view-as", label: "Tenant View-As", href: "tenant-view-as", icon: Eye, application: ["super-admin"], group: "Security" },
      { id: "super.impersonation-audit", label: "Impersonation Audit", href: "impersonation-audit", icon: ScrollText, application: ["super-admin"], group: "Security" },
      { id: "super.abuse-signals", label: "Abuse Signals", href: "abuse-signals", icon: ShieldAlert, application: ["super-admin"], group: "Security" },
      { id: "super.fraud-consortium", label: "Fraud Consortium Shield", href: "fraud-consortium", icon: ShieldCheck, application: ["super-admin"], group: "Security" },

      // ───────── Finance ─────────
      { id: "super.plans", label: "Plans & Subscriptions", href: "plans", icon: CreditCard, application: ["super-admin"], group: "Finance" },
      { id: "super.plan-transition", label: "Plan Transition", href: "plan-transition", icon: ArrowRightLeft, application: ["super-admin"], group: "Finance" },
      { id: "super.billing", label: "Billing & Invoices", href: "platform-billing", icon: CreditCard, application: ["super-admin"], group: "Finance" },
      { id: "super.rev-share-margin", label: "Rev-Share & Tenant Margin", href: "rev-share-margin", icon: Percent, application: ["super-admin"], group: "Finance" },
      { id: "super.financials", label: "Financial Overview", href: "platform-financials", icon: DollarSign, application: ["super-admin"], group: "Finance" },
      { id: "super.transactions", label: "Transactions", href: "platform-transactions", icon: CreditCard, application: ["super-admin"], group: "Finance" },
      // R9 W6 UC-P2 — verifiable payout statistics (declare + register)
      { id: "super.payout-statistics", label: "Payout Statistics", href: "payout-statistics", icon: BarChart3, application: ["super-admin"], group: "Finance" },
      // R10 PS-01 — cross-tenant payout operations console (money liability + interventions)
      { id: "super.payout-operations", label: "Payout Operations", href: "payout-operations", icon: Wallet, application: ["super-admin"], group: "Finance" },
      // R10 PS-08 — append-only payout money-movement ledger
      { id: "super.payout-ledger", label: "Payout Ledger", href: "payout-ledger", icon: ScrollText, application: ["super-admin"], group: "Finance" },
      // R10 PS-03 — payout exception console (failed + stuck)
      { id: "super.payout-exceptions", label: "Payout Exceptions", href: "payout-exceptions", icon: AlertTriangle, application: ["super-admin"], group: "Finance" },
      // R10 PS-04/PF-04 — payout provider health board (per rail + per provider)
      { id: "super.payout-provider-health", label: "Payout Provider Health", href: "payout-provider-health", icon: Network, application: ["super-admin"], group: "Finance" },
      // R10 PF-07/PS-05 — payout policy console (SLA, caps, velocity, thresholds)
      { id: "super.payout-policy", label: "Payout Policy", href: "payout-policy", icon: Settings2, application: ["super-admin"], group: "Finance" },
      // R10 PU-01/PU-05 — cross-tenant disputes & time-to-first-payout health
      { id: "super.trader-disputes", label: "Trader Disputes", href: "trader-disputes", icon: ShieldAlert, application: ["super-admin"], group: "Finance" },
      { id: "super.time-to-first-payout", label: "Time-to-First Payout", href: "time-to-first-payout", icon: Timer, application: ["super-admin"], group: "Finance" },
      { id: "super.tax-currency", label: "Tax & Currency", href: "tax-currency", icon: Percent, application: ["super-admin"], group: "Finance" },
      { id: "super.churn-prevention", label: "Churn Prevention", href: "churn-prevention", icon: TrendingDown, application: ["super-admin"], group: "Finance" },
      // N16
      { id: "super.send-billing", label: "Send-Based Usage Billing", href: "send-billing", icon: Receipt, application: ["super-admin"], permission: ["platform.developer.manage", "platform.billing.manage"], group: "Finance" },

      // ───────── Governance ─────────
      { id: "super.platform-roles", label: "Platform Roles", href: "platform-roles", icon: Settings2, application: ["super-admin"], group: "Governance" },
      { id: "super.prop-firm-roles", label: "Prop Firm Role Templates", href: "platform-prop-firm-roles", icon: ShieldCheck, application: ["super-admin"], group: "Governance" },
      { id: "super.certificates", label: "Certificate Governance", href: "platform-certificates", icon: Award, application: ["super-admin"], group: "Governance" },
      { id: "super.staff", label: "Platform Staff", href: "platform-staff", icon: Users, application: ["super-admin"], group: "Governance" },
      { id: "super.residency", label: "Data Residency", href: "residency-report", icon: Globe, application: ["super-admin"], group: "Governance" },
      { id: "super.pending-tasks", label: "Pending Tasks", href: "pending-tasks", icon: AlertTriangle, application: ["super-admin"], group: "Operations" },

      // ───────── Developer (API Gateway) ─────────
      { id: "super.api-keys", label: "API Keys", href: "api-keys", icon: Key, application: ["super-admin"], group: "Developer" },
      { id: "super.rate-limits", label: "Rate Limits", href: "rate-limits", icon: Lock, application: ["super-admin"], group: "Developer" },
      { id: "super.api-analytics", label: "API Analytics", href: "api-analytics", icon: Activity, application: ["super-admin"], group: "Developer" },
      // R2-12
      { id: "super.marketing-api", label: "Marketing API Console", href: "marketing-api-console", icon: Code2, application: ["super-admin"], permission: ["platform.developer.manage"], group: "Developer" },

      // ───────── Integrations ─────────
      { id: "super.webhooks", label: "Webhooks", href: "webhooks", icon: Webhook, application: ["super-admin"], group: "Integrations" },
      { id: "super.integrations", label: "Integrations", href: "integrations", icon: Plug, application: ["super-admin"], group: "Integrations" },
      { id: "super.marketplace-review", label: "Marketplace App Review", href: "marketplace-review", icon: Plug, application: ["super-admin"], group: "Integrations" },
      { id: "super.compliance-reports", label: "Compliance Reports", href: "compliance-reports", icon: FileCheck, application: ["super-admin"], group: "Integrations" },

      // ───────── Analytics ─────────
      { id: "super.analytics", label: "Platform Analytics", href: "platform-analytics", icon: BarChart3, application: ["super-admin"], group: "Analytics" },
      { id: "super.ai-quota", label: "AI Usage Quota", href: "ai-usage-quota", icon: Gauge, application: ["super-admin"], group: "Analytics" },
      { id: "super.scheduled-reports", label: "Scheduled Reports", href: "scheduled-reports", icon: CalendarClock, application: ["super-admin"], group: "Analytics" },

      // ───────── Content & Marketing ─────────
      { id: "super.content-management", label: "Content Management", href: "content-management", icon: FileText, application: ["super-admin"], group: "Content & Marketing" },
      { id: "super.marketing", label: "Tenant Marketing Usage", href: "marketing", icon: Megaphone, application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"], group: "Content & Marketing" },
      { id: "super.template-library", label: "Template Library", href: "template-library-admin", icon: FileCode, application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"], group: "Content & Marketing" },
      { id: "super.provider-pool", label: "Provider Pool", href: "provider-pool", icon: Network, application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"], group: "Content & Marketing" },
      { id: "super.channel-entitlements", label: "Tenant Channel Entitlements", href: "tenant-channel-entitlements", icon: Network, application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"], group: "Content & Marketing" },
      { id: "super.global-consent", label: "Global Consent & Suppression", href: "global-consent-ledger", icon: Shield, application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"], group: "Content & Marketing" },
      { id: "super.cross-tenant-archive", label: "Cross-Tenant Archive (eDiscovery)", href: "cross-tenant-archive", icon: Archive, application: ["super-admin"], permission: ["platform.archive.read", "platform.marketing.manage"], group: "Content & Marketing" },

      // ───────── Platform Docs & Config ─────────
      { id: "super.knowledge-base", label: "Knowledge Base", href: "knowledge-base", icon: BookOpen, application: ["super-admin"], group: "Platform Docs" },
      { id: "super.changelog", label: "What's New", href: "changelog", icon: GitBranch, application: ["super-admin"], group: "Platform Docs" },
      { id: "super.architecture", label: "Platform Architecture", href: "platform-architecture", icon: Server, application: ["super-admin"], group: "Platform Docs" },
      { id: "super.getting-started", label: "Getting Started", href: "getting-started", icon: Sparkles, application: ["super-admin"], group: "Platform Docs" },
    ],
  },
];

const routes: RouteDefinition[] = [
  { path: "super-overview", viewId: "super-overview", label: "Platform Overview", application: ["super-admin"] },
  { path: "tenants", viewId: "tenants", label: "Tenants", application: ["super-admin"] },
  { path: "create-tenant", viewId: "create-tenant", label: "Create Tenant", application: ["super-admin"] },
  // S4/F5 — P1-1 shipped the store + page with no permission guard; V5
  // expects billing-scoped access plus an audit row on open (below).
  { path: "invoice-detail", viewId: "invoice-detail", label: "Invoice Detail", application: ["super-admin"], permission: "platform.billing.manage" },
  { path: "tenant-detail", viewId: "tenant-detail", label: "Tenant Detail", application: ["super-admin"] },
  { path: "tenant-lifecycle", viewId: "tenant-lifecycle", label: "Tenant Lifecycle", application: ["super-admin"] },
  { path: "tenant-health", viewId: "tenant-health", label: "Tenant Health", application: ["super-admin"] },
  { path: "tenant-risk", viewId: "tenant-risk", label: "Tenant Risk & Limits", application: ["super-admin"] },
  { path: "tenant-branding", viewId: "tenant-branding", label: "Custom Domains & Branding", application: ["super-admin"] },
  { path: "tenant-checkout-methods", viewId: "tenant-checkout-methods", label: "Checkout Payment Methods", application: ["super-admin"] },
  { path: "tenant-contracts", viewId: "tenant-contracts", label: "Contracts & Quotas", application: ["super-admin"] },
  { path: "sla-monitoring", viewId: "sla-monitoring", label: "SLA Monitoring", application: ["super-admin"], permission: "platform.sla.read" },
  { path: "provisioning-saga", viewId: "provisioning-saga", label: "Provisioning Queue", application: ["super-admin"] },
  { path: "usage-metering", viewId: "usage-metering", label: "Tenant Usage & Overage", application: ["super-admin"] },
  { path: "tenant-api-usage", viewId: "tenant-api-usage", label: "Tenant API Usage", application: ["super-admin"] },
  { path: "support-assist", viewId: "support-assist", label: "Support Assist", application: ["super-admin"] },
  { path: "platform-operations", viewId: "platform-operations", label: "Operations Home", application: ["super-admin"], permission: "platform.operations.read" },
  { path: "emergency-controls", viewId: "emergency-controls", label: "Emergency Controls", application: ["super-admin"], permission: "platform.emergency.manage" },
  { path: "platform-halt", viewId: "platform-halt", label: "Platform Halt", application: ["super-admin"], permission: "platform.halt.manage" },
  { path: "incident-center", viewId: "incident-center", label: "Incident Center", application: ["super-admin"], permission: "platform.incidents.read" },
  { path: "jobs-dashboard", viewId: "jobs-dashboard", label: "Jobs Dashboard", application: ["super-admin"], permission: "platform.jobs.read" },
  { path: "approval-center", viewId: "approval-center", label: "Approval Center", application: ["super-admin"], permission: "platform.approvals.read" },
  { path: "provider-registry", viewId: "provider-registry", label: "Provider Registry", application: ["super-admin"], permission: "platform.provider-registry.read" },
  { path: "cross-tenant-queues", viewId: "cross-tenant-queues", label: "Cross-Tenant Queues", application: ["super-admin"], permission: "platform.queues.read" },
  { path: "deployments", viewId: "deployments", label: "Deployments", application: ["super-admin"] },
  { path: "backups-dr", viewId: "backups-dr", label: "Backups & DR", application: ["super-admin"] },
  { path: "module-catalog", viewId: "module-catalog", label: "Service Catalog", application: ["super-admin"] },
  { path: "dashboard-manager", viewId: "dashboard-manager", label: "Dashboard Manager", application: ["super-admin"] },
  { path: "feature-flags", viewId: "feature-flags", label: "Feature Flags", application: ["super-admin"] },
  { path: "global-defaults", viewId: "global-defaults", label: "Global Defaults", application: ["super-admin"] },
  { path: "reference-data", viewId: "reference-data", label: "Reference Data", application: ["super-admin"] },
  { path: "risk-engine", viewId: "risk-engine", label: "Risk & Evaluation Engine", application: ["super-admin"] },
  { path: "announcements", viewId: "announcements", label: "Announcements", application: ["super-admin"] },
  { path: "notifications", viewId: "notifications", label: "Notifications", application: ["super-admin"] },
  { path: "profile", viewId: "profile", label: "My Profile", application: ["super-admin"] },
  { path: "security-overview", viewId: "security-overview", label: "Security Overview", application: ["super-admin"] },
  { path: "my-sessions", viewId: "my-sessions", label: "My Sessions", application: ["super-admin"] },
  { path: "tenant-sessions", viewId: "tenant-sessions", label: "Tenant Sessions", application: ["super-admin"] },
  { path: "operator-directory", viewId: "operator-directory", label: "Operator Directory", application: ["super-admin"] },
  { path: "role-management", viewId: "role-management", label: "Role Management", application: ["super-admin"] },
  // R4-03 — role creation / permission editing are real surfaces reached
  // from Role Management; declared so guards + R9 parity cover them.
  { path: "create-role", viewId: "create-role", label: "Create Role", application: ["super-admin"] },
  { path: "manage-permissions", viewId: "manage-permissions", label: "Manage Permissions", application: ["super-admin"] },
  { path: "tenant-view-as", viewId: "tenant-view-as", label: "Tenant View-As", application: ["super-admin"] },
  { path: "abuse-signals", viewId: "abuse-signals", label: "Abuse Signals", application: ["super-admin"] },
  { path: "plans", viewId: "plans", label: "Plans & Subscriptions", application: ["super-admin"] },
  { path: "plan-transition", viewId: "plan-transition", label: "Plan Transition", application: ["super-admin"] },
  { path: "platform-billing", viewId: "platform-billing", label: "Billing & Invoices", application: ["super-admin"] },
  { path: "platform-financials", viewId: "platform-financials", label: "Platform Financials", application: ["super-admin"] },
  { path: "platform-analytics", viewId: "platform-analytics", label: "Platform Analytics", application: ["super-admin"] },
  { path: "tenant-benchmarking", viewId: "tenant-benchmarking", label: "Tenant Benchmarking", application: ["super-admin"] },
  { path: "platform-audit", viewId: "platform-audit", label: "Platform Audit Log", application: ["super-admin"], permission: "platform.audit.read" },
  { path: "knowledge-base", viewId: "knowledge-base", label: "Knowledge Base", application: ["super-admin"] },
  { path: "changelog", viewId: "changelog", label: "What's New", application: ["super-admin"] },
  { path: "module-detail", viewId: "module-detail", label: "Module Detail", application: ["super-admin"] },
  { path: "module-settings", viewId: "module-settings", label: "Module Settings", application: ["super-admin"] },
  { path: "model-audit-log", viewId: "model-audit-log", label: "Model Audit Log", application: ["super-admin"] },
  { path: "impersonation-audit", viewId: "impersonation-audit", label: "Impersonation Audit", application: ["super-admin"] },
  { path: "ai-usage-quota", viewId: "ai-usage-quota", label: "AI Usage Quota", application: ["super-admin"] },
  { path: "bridge-sync-log", viewId: "bridge-sync-log", label: "Bridge Sync Log", application: ["super-admin"] },
  { path: "getting-started", viewId: "getting-started", label: "Getting Started", application: ["super-admin"] },
  { path: "platform-architecture", viewId: "platform-architecture", label: "Platform Architecture", application: ["super-admin"] },
  { path: "platform-overview", viewId: "platform-overview", label: "Platform Overview", application: ["super-admin"] },
  { path: "platform-roles", viewId: "platform-roles", label: "Platform Roles", application: ["super-admin"] },
  { path: "platform-staff", viewId: "platform-staff", label: "Platform Staff", application: ["super-admin"] },
  { path: "pending-tasks", viewId: "pending-tasks", label: "Pending Tasks", application: ["super-admin"] },
  { path: "platform-transactions", viewId: "platform-transactions", label: "Platform Transactions", application: ["super-admin"] },
  // R9 W6 UC-P2 — payout statistics (cross-tenant aggregates + methodology)
  { path: "payout-statistics", viewId: "payout-statistics", label: "Payout Statistics", application: ["super-admin"] },
  // R10 PS-01/PF-01 — cross-tenant payout operations console (money liability + audited interventions)
  { path: "payout-operations", viewId: "payout-operations", label: "Payout Operations", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  // R10 PS-03/PW-03 — payout exception console (failed + stuck, reason codes, retry)
  { path: "payout-exceptions", viewId: "payout-exceptions", label: "Payout Exceptions", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  // R10 PS-04/PF-04 — payout provider health board (per rail + per provider)
  { path: "payout-provider-health", viewId: "payout-provider-health", label: "Payout Provider Health", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  // R10 PF-07/PS-05 — payout policy console (SLA, caps, velocity, thresholds)
  { path: "payout-policy", viewId: "payout-policy", label: "Payout Policy", application: ["super-admin"], permission: ["payout.read", "payout.*", "payout.policy"] },
  // R10 orphans (S7/F1 parity) — these pages + registry entries shipped in
  // a830464e with no route declaration, so the R9 reverse gate flagged them
  // as unreachable dead weight. Declared here so every registry key resolves
  // to a guarded route.
  { path: "payout-detail", viewId: "payout-detail", label: "Payout Detail", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "payout-anomaly", viewId: "payout-anomaly", label: "Payout Anomaly Detection", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "payout-compliance-hold", viewId: "payout-compliance-hold", label: "Payout Compliance Holds", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "payout-currency-exposure", viewId: "payout-currency-exposure", label: "Payout Currency Exposure", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "payout-profit-split", viewId: "payout-profit-split", label: "Payout Profit Split", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "payout-stage-composition", viewId: "payout-stage-composition", label: "Payout Stage Composition", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "kill-switch-verification", viewId: "kill-switch-verification", label: "Kill-Switch Verification", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "auditor-evidence-pack", viewId: "auditor-evidence-pack", label: "Auditor Evidence Pack", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "provider-incident-runbook", viewId: "provider-incident-runbook", label: "Provider Incident Runbook", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  // R9 W6 UC-P6 — data-residency report (declare + register parity)
  { path: "residency-report", viewId: "residency-report", label: "Data Residency", application: ["super-admin"] },
  { path: "system-health", viewId: "system-health", label: "System Health", application: ["super-admin"], permission: "platform.system-health.read" },
  { path: "audit-log", viewId: "audit-log", label: "Audit Log", application: ["super-admin"], permission: "platform.audit.read" },
  { path: "api-keys", viewId: "api-keys", label: "API Keys", application: ["super-admin"] },
  { path: "rate-limits", viewId: "rate-limits", label: "Rate Limits", application: ["super-admin"] },
  { path: "api-analytics", viewId: "api-analytics", label: "API Analytics", application: ["super-admin"] },
  { path: "webhooks", viewId: "webhooks", label: "Webhooks", application: ["super-admin"] },
  { path: "integrations", viewId: "integrations", label: "Integrations", application: ["super-admin"] },
  { path: "compliance-reports", viewId: "compliance-reports", label: "Compliance Reports", application: ["super-admin"] },
  { path: "notification-templates", viewId: "notification-templates", label: "Notification Templates", application: ["super-admin"] },
  { path: "backup-policies", viewId: "backup-policies", label: "Backup Policies", application: ["super-admin"] },
  { path: "content-management", viewId: "content-management", label: "Content Management", application: ["super-admin"] },
  { path: "marketing", viewId: "marketing", label: "Tenant Marketing Usage", application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"] },
  { path: "template-library-admin", viewId: "template-library-admin", label: "Shared Templates", application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"] },
  { path: "provider-pool", viewId: "provider-pool", label: "Provider Pool", application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"] },
  { path: "global-consent-ledger", viewId: "global-consent-ledger", label: "Global Consent & Suppression", application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"] },
  { path: "cross-tenant-archive", viewId: "cross-tenant-archive", label: "Cross-Tenant Archive (eDiscovery)", application: ["super-admin"], permission: ["platform.archive.read", "platform.marketing.manage"] },
  // SF-28 — these three views were registered in the view-router but had no
  // route definition, so the dashboard router never attached a permission
  // guard and they rendered for any authenticated operator.
  // P1-7 note: the catalog reuses `platform.modules.manage` ("Manage module
  // catalog") because no challenge-catalog-specific permission exists in the
  // catalog yet; route-level enforcement happens in dashboard-router.tsx via
  // this route definition. A dedicated `platform.challenge.manage` id is a
  // permission-catalog change, tracked separately.
  { path: "challenge-programs", viewId: "challenge-programs", label: "Challenge Programs", application: ["super-admin"], permission: "platform.modules.manage" },
  { path: "tenant-channel-entitlements", viewId: "tenant-channel-entitlements", label: "Tenant Channel Entitlements", application: ["super-admin"], permission: ["platform.marketing.manage", "platform.marketing.read"] },
  { path: "churn-prevention", viewId: "churn-prevention", label: "Churn Prevention", application: ["super-admin"] },
  { path: "scheduled-reports", viewId: "scheduled-reports", label: "Scheduled Reports", application: ["super-admin"] },
  { path: "tax-currency", viewId: "tax-currency", label: "Tax & Currency", application: ["super-admin"] },
  // R2-12, N15, N16
  { path: "marketing-api-console", viewId: "marketing-api-console", label: "Marketing API Gateway Console", application: ["super-admin"], permission: ["platform.developer.manage"] },
  { path: "marketplace-review", viewId: "marketplace-review", label: "Marketplace App Review", application: ["super-admin"] },
  { path: "send-billing", viewId: "send-billing", label: "Send-Based Usage Billing", application: ["super-admin"], permission: ["platform.developer.manage", "platform.billing.manage"] },
  { path: "tenant-offboarding", viewId: "tenant-offboarding", label: "Tenant Offboarding", application: ["super-admin"] },
  { path: "go-live-wizard", viewId: "go-live-wizard", label: "Go-Live Wizard", application: ["super-admin"] },
  { path: "migration-oversight", viewId: "migration-oversight", label: "Migration Oversight", application: ["super-admin"] },
  { path: "adoption-funnel", viewId: "adoption-funnel", label: "Adoption Funnel", application: ["super-admin"] },
  { path: "whats-new", viewId: "whats-new", label: "What's New", application: ["super-admin"] },
  { path: "export-platform-report", viewId: "export-platform-report", label: "Export Platform Report", application: ["super-admin"] },
  { path: "payout-ledger", viewId: "payout-ledger", label: "Payout Ledger", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "time-to-first-payout", viewId: "time-to-first-payout", label: "Time-to-First Payout", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "trader-disputes", viewId: "trader-disputes", label: "Trader Disputes", application: ["super-admin"], permission: ["payout.read", "payout.*"] },
  { path: "fleet-risk-exposure", viewId: "fleet-risk-exposure", label: "Fleet Risk & Funded Capital", application: ["super-admin"] },
  { path: "broker-servers", viewId: "broker-servers", label: "Trading Servers & Bridges", application: ["super-admin"] },
  { path: "battle-arena", viewId: "battle-arena", label: "Battle Arena Governance", application: ["super-admin"] },
  { path: "platform-prop-firm-roles", viewId: "platform-prop-firm-roles", label: "Prop Firm Role Templates & Access Governance", application: ["super-admin"] },
  { path: "platform-certificates", viewId: "platform-certificates", label: "Certificate Governance", application: ["super-admin"] },
  { path: "platform-kyb-status", viewId: "platform-kyb-status", label: "Tenant KYB, Engine Rollouts & Status Page", application: ["super-admin"] },
  { path: "ai-copilot", viewId: "ai-copilot", label: "AI Task Copilot", application: ["super-admin"] },
  { path: "rev-share-margin", viewId: "rev-share-margin", label: "GMV Rev-Share & Tenant Margin", application: ["super-admin"] },
  { path: "broker-sharding", viewId: "broker-sharding", label: "Broker Server Licensing & Sharding", application: ["super-admin"] },
  { path: "fraud-consortium", viewId: "fraud-consortium", label: "Cross-Tenant Fraud Consortium", application: ["super-admin"] },
  { path: "tenant-sandbox", viewId: "tenant-sandbox", label: "Tenant Sandboxes & Staging Promotion", application: ["super-admin"] },
  { path: "mobile-releases", viewId: "mobile-releases", label: "White-Label Mobile Releases", application: ["super-admin"] },
];

export const superAdminModule: FrontendModule = {
  manifest: {
    id: "super-admin",
    name: "Super Admin",
    version: "1.0.0",
    description: "Platform-wide administration for the PFaaS operator.",
    category: "core",
    supportedApplications: ["super-admin"],
    permissions: [
      { id: "platform.tenants.read", label: "View tenants" },
      { id: "platform.tenants.manage", label: "Manage tenants" },
      { id: "platform.tenants.impersonate", label: "Impersonate Tenant", description: "Login-as any tenant admin" },
      { id: "platform.tenants.export", label: "Export Tenant Data", description: "Bulk-export tenant configuration and data" },
      { id: "platform.modules.manage", label: "Manage module catalog" },
      { id: "platform.health.read", label: "View system health" },
      { id: "platform.audit.read", label: "Read Platform Audit", description: "Cross-tenant audit log access" },
      { id: "platform.billing.manage", label: "Manage Billing", description: "View invoices, update payment methods, manage plans" },
      { id: "platform.emergency.manage", label: "Emergency Controls", description: "Tenant halt, maintenance mode, relay pause, kill switches" },
      { id: "platform.halt.manage", label: "Platform Halt Manage", description: "Emergency halt control per-control scoping for Platform Halt and Relay Pause" },
      { id: "platform.operations.read", label: "View Operations Home", description: "Platform operations console access and attention signals" },
      { id: "platform.approve", label: "Approve Actions", description: "Two-operator approve decisions (2FA required)" },
      { id: "platform.approvals.decide", label: "Decide Approval", description: "Approve or reject pending approvals" },
      { id: "platform.jobs.manage", label: "Manage Jobs", description: "Run, pause, resume, and retry background jobs" },
      { id: "platform.marketing.read", label: "View Tenant Marketing Usage", description: "Cross-tenant send metering, quota meters and anomaly flags" },
      { id: "platform.marketing.manage", label: "Manage Marketing Console", description: "Quota approvals, shared template lifecycle, provider pool + quarantine" },
      { id: "platform.archive.read", label: "Read Cross-Tenant Archive", description: "e-Discovery search across tenant sent messages (R2-11)" },
      { id: "platform.archive.export", label: "Export Cross-Tenant Archive", description: "Sealed case bundle export (R2-11)" },
      { id: "platform.developer.manage", label: "Manage Marketing API Gateway", description: "Marketing API products, keys, scopes, playground, send-billing rollups (R2-12, N16)" },
    ],
    icon: ShieldCheck,
    accentColor: "#0a0a0a",
  },
  navigation,
  routes,
};
