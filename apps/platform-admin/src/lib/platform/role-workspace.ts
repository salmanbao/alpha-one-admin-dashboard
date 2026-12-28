/**
 * Role-Aware Workspace & Navigation Intelligence for Platform Admin.
 *
 * Pure, decoupled configuration & helper module that tailors navigation,
 * overview priorities, plain-English role guidance, and safe route fallbacks
 * for Super Admin and every platform sub-role.
 */

import type { AuthUser, NavigationItem } from "./types";

export type PlatformRoleId =
  | "super-admin"
  | "billing-admin"
  | "security-officer"
  | "tenant-operator"
  | "audit-reviewer"
  | "platform-support-agent";

export type OverviewTabId = "triage" | "fleet" | "governance";

export interface RoleShortcut {
  viewId: string;
  label: string;
  description: string;
  metricKey?:
    | "activeTenants"
    | "pendingApprovals"
    | "openQueues"
    | "openIncidents"
    | "failedJobs"
    | "openTasks"
    | "payoutQueue"
    | "supportQueue"
    | "kycQueue"
    | "riskQueue"
    | "auditCount";
  ctaLabel: string;
}

export interface RoleWorkspaceProfile {
  id: PlatformRoleId;
  title: string;
  shortTitle: string;
  badgeLabel: string;
  accessLevel: "Full platform control" | "Scoped operations" | "Read-only review";
  headline: string;
  subtitle: string;
  mission: string;
  /** Primary button shown in the overview PageHeader for this role. */
  primaryAction: {
    label: string;
    viewId: string;
  };
  /** Secondary action in the overview PageHeader (or report export). */
  secondaryAction: {
    label: string;
    kind: "export-report" | "navigate";
    viewId?: string;
  };
  /** Default overview section tab for this role. */
  defaultTab: OverviewTabId;
  /** Which sidebar groups start expanded by default for this role. */
  defaultOpenGroups: string[];
  /** Curated everyday views shown in Focus/Essential mode (and pinned workspace). */
  essentialViews: string[];
  /**
   * For non-super-admin sub-roles: the views relevant to this role's job.
   * Keeps the sidebar focused and prevents sub-roles from wading through 120 unrelated links.
   */
  roleRelevantViews?: string[];
  /** Plain-English 4-card workspace shortcuts on the overview page. */
  shortcuts: RoleShortcut[];
  /** Plain-English capabilities shown in the Role & Access Guide sheet. */
  canDo: string[];
  /** Plain-English boundaries / escalation notes shown in the Role & Access Guide sheet. */
  boundaries: string[];
}

export const ROLE_WORKSPACE_PROFILES: Record<PlatformRoleId, RoleWorkspaceProfile> = {
  "super-admin": {
    id: "super-admin",
    title: "Super Admin",
    shortTitle: "Super Admin",
    badgeLabel: "Full Control",
    accessLevel: "Full platform control",
    headline: "Platform Overview",
    subtitle: "Fleet health, tenant operations, revenue, and governance across every prop firm.",
    mission:
      "Own global infrastructure, tenant lifecycle, treasury risk, emergency kill switches, and platform staff governance.",
    primaryAction: { label: "Create Tenant", viewId: "create-tenant" },
    secondaryAction: { label: "Export Snapshot", kind: "export-report" },
    defaultTab: "triage",
    defaultOpenGroups: ["Command Center", "Tenants & Channels"],
    essentialViews: [
      "super-overview",
      "platform-operations",
      "pending-tasks",
      "approval-center",
      "incident-center",
      "emergency-controls",
      "tenants",
      "create-tenant",
      "platform-kyb-status",
      "go-live-wizard",
      "tenant-health",
      "fleet-risk-exposure",
      "fraud-consortium",
      "security-overview",
      "platform-billing",
      "platform-financials",
      "payout-operations",
      "payout-exceptions",
      "payout-compliance-hold",
      "payout-anomaly",
      "dunning-collections",
      "system-health",
      "trading-terminal-governance",
      "broker-servers",
      "bridge-cluster-telemetry",
      "exchange-data-metering",
      "corporate-actions-feed",
      "clearing-opra-console",
      "crypto-treasury-monitor",
      "crypto-kyt-governance",
      "cross-tenant-queues",
      "platform-audit",
      "auditor-evidence-pack",
      "module-catalog",
      "module-settings",
      "feature-flags",
      "platform-roles",
      "role-management",
      "operator-directory",
      "platform-staff",
      "platform-analytics",
      "headless-api-governance",
      "user-guide",
    ],
    shortcuts: [
      {
        viewId: "approval-center",
        label: "Maker-Checker Approvals",
        description: "Review two-operator sign-offs for halts, role changes, and key rotations.",
        metricKey: "pendingApprovals",
        ctaLabel: "Review requests",
      },
      {
        viewId: "tenants",
        label: "Tenant Fleet Directory",
        description: "Inspect live prop firms, plans, health scores, and provisioning status.",
        metricKey: "activeTenants",
        ctaLabel: "Manage tenants",
      },
      {
        viewId: "cross-tenant-queues",
        label: "Cross-Tenant Triage",
        description: "Resolve SLA-sensitive KYC, risk, payout, and ticket escalations.",
        metricKey: "openQueues",
        ctaLabel: "Open queues",
      },
      {
        viewId: "incident-center",
        label: "Incidents & Emergency",
        description: "Track active platform incidents and verify emergency guardrails.",
        metricKey: "openIncidents",
        ctaLabel: "Inspect status",
      },
    ],
    canDo: [
      "Create, configure, suspend, and offboard prop firm tenants across all regions.",
      "Approve or initiate sensitive two-operator (Maker-Checker) governance actions.",
      "Manage global billing, payout rails, risk thresholds, and emergency kill switches.",
      "Configure platform staff, role templates, feature flags, and module entitlements.",
    ],
    boundaries: [
      "Two-operator rule: you cannot self-approve a Maker-Checker request you initiated (another Super Admin or Security Officer must approve).",
      "Tenant View-As sessions are strictly read-only, time-boxed to 15 minutes, and logged to the Impersonation Audit.",
    ],
  },

  "billing-admin": {
    id: "billing-admin",
    title: "Billing Admin",
    shortTitle: "Billing Admin",
    badgeLabel: "Treasury & Billing",
    accessLevel: "Scoped operations",
    headline: "Treasury & Billing Desk",
    subtitle: "Invoices, tenant subscriptions, payout disbursements, dunning, and margin oversight.",
    mission:
      "Keep platform revenue healthy, settle cross-tenant payouts safely, and resolve billing or rail exceptions on time.",
    primaryAction: { label: "Payout Operations", viewId: "payout-operations" },
    secondaryAction: { label: "Export Billing Snapshot", kind: "export-report" },
    defaultTab: "fleet",
    defaultOpenGroups: ["Treasury, Billing & Payouts", "Tenants & Channels"],
    essentialViews: [
      "super-overview",
      "pending-tasks",
      "platform-billing",
      "platform-financials",
      "payout-operations",
      "payout-exceptions",
      "dunning-collections",
      "plans",
      "rev-share-margin",
      "tenants",
      "tenant-contracts",
    ],
    roleRelevantViews: [
      "super-overview",
      "pending-tasks",
      "provider-incident-runbook",
      "tenants",
      "tenant-contracts",
      "tenant-checkout-methods",
      "deal-desk",
      "plans",
      "plan-transition",
      "platform-billing",
      "dunning-collections",
      "rev-share-margin",
      "fleet-vamp-reserves",
      "vendor-payables",
      "platform-financials",
      "platform-transactions",
      "payout-operations",
      "payout-statistics",
      "payout-ledger",
      "payout-exceptions",
      "payout-compliance-hold",
      "payout-anomaly",
      "payout-profit-split",
      "payout-currency-exposure",
      "payout-stage-composition",
      "payout-provider-health",
      "payout-policy",
      "crypto-treasury-monitor",
      "trader-disputes",
      "time-to-first-payout",
      "tax-currency",
      "churn-prevention",
      "send-billing",
      "platform-analytics",
      "scheduled-reports",
      "my-sessions",
      "profile",
      "knowledge-base",
      "user-guide",
    ],
    shortcuts: [
      {
        viewId: "payout-operations",
        label: "Payout Operations",
        description: "Monitor pending cross-tenant disbursements and settlement velocity.",
        metricKey: "payoutQueue",
        ctaLabel: "Open payouts",
      },
      {
        viewId: "platform-billing",
        label: "Billing & Invoices",
        description: "Review tenant monthly invoices, custom pricing, and payment status.",
        metricKey: "activeTenants",
        ctaLabel: "View invoices",
      },
      {
        viewId: "dunning-collections",
        label: "Dunning & Soft-Locks",
        description: "Follow up on overdue balances before automated account restrictions.",
        metricKey: "openTasks",
        ctaLabel: "Check collections",
      },
      {
        viewId: "payout-exceptions",
        label: "Payout Exceptions",
        description: "Resolve failed rails, beneficiary rejections, and stuck transfers.",
        metricKey: "payoutQueue",
        ctaLabel: "Resolve exceptions",
      },
    ],
    canDo: [
      "View and manage tenant invoices, plans, rev-share margins, and dunning schedules.",
      "Review, approve, and reconcile cross-tenant payouts and exception queues.",
      "Inspect tenant contracts, checkout methods, and financial analytics.",
    ],
    boundaries: [
      "Cannot trigger Platform Halt, Emergency Controls, or modify platform staff roles.",
      "Cannot alter broker infrastructure, feature flags, or cross-tenant security policies.",
    ],
  },

  "security-officer": {
    id: "security-officer",
    title: "Security Officer",
    shortTitle: "Security Officer",
    badgeLabel: "Security & Risk",
    accessLevel: "Scoped operations",
    headline: "Security & Governance Desk",
    subtitle: "Two-operator approvals, active incidents, fraud signals, and platform audit trails.",
    mission:
      "Enforce dual-control governance, investigate fraud and abuse clusters, and safeguard session and compliance integrity.",
    primaryAction: { label: "Approval Center", viewId: "approval-center" },
    secondaryAction: { label: "Incident Center", kind: "navigate", viewId: "incident-center" },
    defaultTab: "triage",
    defaultOpenGroups: ["Command Center", "Fleet Risk & Compliance"],
    essentialViews: [
      "super-overview",
      "approval-center",
      "incident-center",
      "pending-tasks",
      "security-overview",
      "fraud-consortium",
      "abuse-signals",
      "impersonation-audit",
      "platform-audit",
      "system-health",
      "sla-monitoring",
      "headless-api-governance",
    ],
    roleRelevantViews: [
      "super-overview",
      "pending-tasks",
      "approval-center",
      "incident-center",
      "kill-switch-verification",
      "public-status-publisher",
      "systemic-symbol-radar",
      "fleet-risk-exposure",
      "fraud-consortium",
      "abuse-signals",
      "global-market-calendar",
      "jurisdiction-matrix",
      "dsar-legal-hold",
      "compliance-reports",
      "auditor-evidence-pack",
      "audit-log",
      "crypto-kyt-governance",
      "residency-report",
      "global-consent-ledger",
      "cross-tenant-archive",
      "security-overview",
      "impersonation-audit",
      "tenant-sessions",
      "my-sessions",
      "profile",
      "system-health",
      "sla-monitoring",
      "platform-audit",
      "headless-api-governance",
      "knowledge-base",
      "user-guide",
    ],
    shortcuts: [
      {
        viewId: "approval-center",
        label: "Two-Operator Approvals",
        description: "Approve or reject pending sensitive changes initiated by platform operators.",
        metricKey: "pendingApprovals",
        ctaLabel: "Decide requests",
      },
      {
        viewId: "incident-center",
        label: "Active Incidents",
        description: "Track severity, owners, and response timelines across the fleet.",
        metricKey: "openIncidents",
        ctaLabel: "Inspect incidents",
      },
      {
        viewId: "abuse-signals",
        label: "Fraud & Abuse Signals",
        description: "Investigate cross-tenant latency arbitrage and coordinated trading rings.",
        metricKey: "riskQueue",
        ctaLabel: "Review alerts",
      },
      {
        viewId: "platform-audit",
        label: "Platform Audit Log",
        description: "Verify immutable operator trails, impersonations, and policy edits.",
        metricKey: "auditCount",
        ctaLabel: "Open audit log",
      },
    ],
    canDo: [
      "Act as second-operator approver for Maker-Checker security and governance requests.",
      "Inspect system health, SLA compliance, incident timelines, and full audit logs.",
      "Review fraud consortium hits, abuse signals, active sessions, and DSAR holds.",
    ],
    boundaries: [
      "Emergency kill switches (Platform Halt / Emergency Controls) require Super Admin execution.",
      "Billing adjustments, plan pricing, and payout disbursements are managed by Billing Admin.",
    ],
  },

  "tenant-operator": {
    id: "tenant-operator",
    title: "Tenant Operator",
    shortTitle: "Tenant Ops",
    badgeLabel: "Tenant Operations",
    accessLevel: "Scoped operations",
    headline: "Tenant Operations Desk",
    subtitle: "Prop firm onboarding, provisioning queues, tenant health, and daily cross-tenant triage.",
    mission:
      "Launch new prop firms smoothly, keep existing tenants healthy, and clear operational bottlenecks fast.",
    primaryAction: { label: "Create Tenant", viewId: "create-tenant" },
    secondaryAction: { label: "Operations Home", kind: "navigate", viewId: "platform-operations" },
    defaultTab: "triage",
    defaultOpenGroups: ["Tenants & Channels", "Command Center"],
    essentialViews: [
      "super-overview",
      "platform-operations",
      "tenants",
      "create-tenant",
      "provisioning-saga",
      "go-live-wizard",
      "platform-kyb-status",
      "tenant-health",
      "cross-tenant-queues",
      "support-assist",
      "provider-registry",
    ],
    roleRelevantViews: [
      "super-overview",
      "platform-operations",
      "pending-tasks",
      "support-assist",
      "tenants",
      "create-tenant",
      "holding-groups",
      "reseller-partners",
      "tenant-blueprints",
      "platform-kyb-status",
      "provisioning-saga",
      "go-live-wizard",
      "migration-oversight",
      "tenant-lifecycle",
      "tenant-contracts",
      "adoption-funnel",
      "tenant-health",
      "tenant-risk",
      "tenant-branding",
      "tenant-benchmarking",
      "cross-tenant-queues",
      "provider-registry",
      "tenant-view-as",
      "my-sessions",
      "profile",
      "knowledge-base",
      "user-guide",
      "getting-started",
    ],
    shortcuts: [
      {
        viewId: "tenants",
        label: "Manage Prop Firms",
        description: "Open tenant profiles, check health scores, and configure domains.",
        metricKey: "activeTenants",
        ctaLabel: "Open directory",
      },
      {
        viewId: "go-live-wizard",
        label: "Onboarding & Go-Live",
        description: "Guide new firms through KYB sign-off, provisioning, and launch checks.",
        metricKey: "kycQueue",
        ctaLabel: "Launch wizard",
      },
      {
        viewId: "cross-tenant-queues",
        label: "Cross-Tenant Queues",
        description: "Triage KYC, risk, payout, and support backlogs across every firm.",
        metricKey: "openQueues",
        ctaLabel: "Open queues",
      },
      {
        viewId: "support-assist",
        label: "Support Assist",
        description: "Step in on escalated tenant questions and provider setup issues.",
        metricKey: "supportQueue",
        ctaLabel: "Assist tenants",
      },
    ],
    canDo: [
      "Create and onboard prop firm tenants, run the Go-Live Wizard, and monitor provisioning.",
      "Triage cross-tenant operational queues and inspect provider registry connections.",
      "Track tenant health, adoption funnels, custom domains, and migration readiness.",
    ],
    boundaries: [
      "Financial invoicing, dunning overrides, and payout approvals belong to Billing Admin.",
      "Emergency halts and two-operator security approvals require Super Admin or Security Officer.",
    ],
  },

  "audit-reviewer": {
    id: "audit-reviewer",
    title: "Audit Reviewer",
    shortTitle: "Audit Reviewer",
    badgeLabel: "Read-Only Audit",
    accessLevel: "Read-only review",
    headline: "Audit & Compliance Review",
    subtitle: "Immutable platform audit trails, system reliability, SLA adherence, and regulatory evidence.",
    mission:
      "Independently verify operator actions, system uptime, and regulatory compliance without mutating live state.",
    primaryAction: { label: "Platform Audit Log", viewId: "platform-audit" },
    secondaryAction: { label: "Export Audit Snapshot", kind: "export-report" },
    defaultTab: "governance",
    defaultOpenGroups: ["Fleet Risk & Compliance", "Trading Infra & Releases"],
    essentialViews: [
      "super-overview",
      "platform-audit",
      "compliance-reports",
      "impersonation-audit",
      "residency-report",
      "system-health",
      "sla-monitoring",
    ],
    roleRelevantViews: [
      "super-overview",
      "compliance-reports",
      "auditor-evidence-pack",
      "audit-log",
      "crypto-kyt-governance",
      "residency-report",
      "global-consent-ledger",
      "cross-tenant-archive",
      "dsar-legal-hold",
      "exchange-data-compliance",
      "impersonation-audit",
      "security-overview",
      "system-health",
      "sla-monitoring",
      "platform-audit",
      "headless-api-governance",
      "my-sessions",
      "profile",
      "knowledge-base",
      "user-guide",
      "platform-architecture",
    ],
    shortcuts: [
      {
        viewId: "platform-audit",
        label: "Platform Audit Log",
        description: "Inspect chronological operator mutations, approvals, and exports.",
        metricKey: "auditCount",
        ctaLabel: "Browse logs",
      },
      {
        viewId: "compliance-reports",
        label: "Compliance Reports",
        description: "Generate regulatory evidence packs and verify audit readiness.",
        metricKey: "activeTenants",
        ctaLabel: "View reports",
      },
      {
        viewId: "system-health",
        label: "System Health & Uptime",
        description: "Check core service availability, error budgets, and telemetry.",
        metricKey: "openIncidents",
        ctaLabel: "Inspect health",
      },
      {
        viewId: "sla-monitoring",
        label: "SLA Monitoring",
        description: "Verify contractual uptime and response commitments per tenant.",
        metricKey: "openQueues",
        ctaLabel: "Review SLAs",
      },
    ],
    canDo: [
      "Read and export the full cross-tenant Platform Audit Log and Impersonation Audit.",
      "Inspect System Health, SLA Monitoring, Data Residency, and Compliance Reports.",
      "Verify governance controls and review evidence packs independently.",
    ],
    boundaries: [
      "Strict read-only posture: cannot create tenants, approve requests, or trigger halts.",
      "Operational changes must be requested from Super Admin, Tenant Operator, or Billing Admin.",
    ],
  },

  "platform-support-agent": {
    id: "platform-support-agent",
    title: "Support Agent",
    shortTitle: "Support Agent",
    badgeLabel: "Platform Support",
    accessLevel: "Scoped operations",
    headline: "Support Operations Desk",
    subtitle: "Tenant escalations, read-only diagnostics, cross-tenant ticket queues, and runbooks.",
    mission:
      "Unblock prop firm operators quickly using read-only diagnostics, ticket triage, and verified knowledge base runbooks.",
    primaryAction: { label: "Support Assist", viewId: "support-assist" },
    secondaryAction: { label: "Cross-Tenant Queues", kind: "navigate", viewId: "cross-tenant-queues" },
    defaultTab: "triage",
    defaultOpenGroups: ["Command Center", "Tenants & Channels"],
    essentialViews: [
      "super-overview",
      "support-assist",
      "cross-tenant-queues",
      "pending-tasks",
      "tenants",
      "tenant-health",
      "tenant-view-as",
      "knowledge-base",
      "user-guide",
    ],
    roleRelevantViews: [
      "super-overview",
      "pending-tasks",
      "support-assist",
      "tenants",
      "tenant-health",
      "tenant-branding",
      "tenant-view-as",
      "cross-tenant-queues",
      "announcements",
      "notifications",
      "knowledge-base",
      "user-guide",
      "getting-started",
      "changelog",
      "my-sessions",
      "profile",
    ],
    shortcuts: [
      {
        viewId: "support-assist",
        label: "Support Assist",
        description: "Handle active tenant support escalations and guided troubleshooting.",
        metricKey: "supportQueue",
        ctaLabel: "Open workbench",
      },
      {
        viewId: "cross-tenant-queues",
        label: "Cross-Tenant Queues",
        description: "Check aging tickets, KYC holds, and escalation SLA timers.",
        metricKey: "openQueues",
        ctaLabel: "Triage queues",
      },
      {
        viewId: "tenant-view-as",
        label: "Read-Only Tenant View-As",
        description: "Start an audited 15-minute read-only session to reproduce an issue.",
        metricKey: "activeTenants",
        ctaLabel: "Start View-As",
      },
      {
        viewId: "knowledge-base",
        label: "Knowledge Base & Runbooks",
        description: "Look up verified troubleshooting guides and escalation paths.",
        metricKey: "openTasks",
        ctaLabel: "Open docs",
      },
    ],
    canDo: [
      "Triage cross-tenant queues and assist prop firm teams via Support Assist.",
      "Inspect tenant profiles, health indicators, and launch read-only View-As sessions.",
      "Reference the Knowledge Base, announcements, and platform changelog.",
    ],
    boundaries: [
      "Cannot modify tenant billing, approve payouts, or change platform security controls.",
      "Account suspensions, kill switches, and policy changes require Super Admin approval.",
    ],
  },
};

/** Resolve the active PlatformRoleId from an AuthUser, falling back cleanly to super-admin. */
export function resolvePlatformRoleId(user?: Pick<AuthUser, "roles"> | null): PlatformRoleId {
  const raw = user?.roles?.[0];
  if (raw && raw in ROLE_WORKSPACE_PROFILES) {
    return raw as PlatformRoleId;
  }
  return "super-admin";
}

export function getRoleWorkspaceProfile(user?: Pick<AuthUser, "roles"> | null): RoleWorkspaceProfile {
  return ROLE_WORKSPACE_PROFILES[resolvePlatformRoleId(user)];
}

export type SidebarScopeMode = "focused" | "all";

export interface NavGroupInput {
  label: string;
  items: NavigationItem[];
}

/**
 * Filter navigation groups by:
 *  1. Role relevance (sub-roles only see views relevant to their department unless in "all" mode)
 *  2. Focus mode ("focused" shows curated everyday essentials; "all" shows every permitted view)
 *  3. Inline search query (matches item label, group label, or href slug; searches across ALL
 *     role-permitted items so searching always finds hidden/advanced views too!)
 */
export function filterNavGroupsForRole<T extends NavGroupInput>(
  groups: T[],
  roleId: PlatformRoleId,
  mode: SidebarScopeMode,
  query: string,
  activeView?: string,
): {
  groups: T[];
  totalPermittedCount: number;
  visibleCount: number;
  hiddenByFocusCount: number;
} {
  const profile = ROLE_WORKSPACE_PROFILES[roleId];
  const normalizedQuery = query.trim().toLowerCase();
  const essentialSet = new Set(profile.essentialViews);
  const relevantSet = profile.roleRelevantViews ? new Set(profile.roleRelevantViews) : null;

  const baseHrefOf = (href?: string) => (href ?? "").split("?")[0];

  // Step 1: Restrict sub-roles to relevant views in focused mode; in "all" mode keep all permitted views.
  const roleScopedGroups = groups
    .map((g) => {
      const items = g.items.filter((item) => {
        const view = baseHrefOf(item.href);
        if (!relevantSet) return true; // super-admin sees all permitted groups
        if (mode === "all") return true;
        return relevantSet.has(view) || (activeView && view === activeView);
      });
      return { ...g, items };
    })
    .filter((g) => g.items.length > 0);

  const totalPermittedCount = groups.reduce((acc, g) => acc + g.items.length, 0);

  // Step 2: If searching, search across ALL permitted items (so search never hides an advanced tool)
  if (normalizedQuery.length > 0) {
    const matched = groups
      .map((g) => {
        const groupMatch = g.label.toLowerCase().includes(normalizedQuery);
        const items = g.items.filter((item) => {
          if (groupMatch) return true;
          const labelMatch = item.label.toLowerCase().includes(normalizedQuery);
          const hrefMatch = baseHrefOf(item.href).toLowerCase().includes(normalizedQuery);
          return labelMatch || hrefMatch;
        });
        return { ...g, items };
      })
      .filter((g) => g.items.length > 0);

    const visibleCount = matched.reduce((acc, g) => acc + g.items.length, 0);
    return {
      groups: matched,
      totalPermittedCount,
      visibleCount,
      hiddenByFocusCount: Math.max(0, totalPermittedCount - visibleCount),
    };
  }

  // Step 3: Apply Focus Mode vs All Mode
  const finalGroups =
    mode === "all"
      ? groups
      : roleScopedGroups
          .map((g) => {
            const items = g.items.filter((item) => {
              const view = baseHrefOf(item.href);
              // Keep essential views + active route so the user never loses sight of where they are
              if (activeView && view === activeView) return true;
              if (roleId === "super-admin") return essentialSet.has(view);
              // For sub-roles, show their role-relevant views cleanly
              return relevantSet ? relevantSet.has(view) : essentialSet.has(view);
            });
            return { ...g, items };
          })
          .filter((g) => g.items.length > 0);

  const visibleCount = finalGroups.reduce((acc, g) => acc + g.items.length, 0);
  return {
    groups: finalGroups,
    totalPermittedCount,
    visibleCount,
    hiddenByFocusCount: Math.max(0, totalPermittedCount - visibleCount),
  };
}

/**
 * Plain-English description of a role for persona switchers and guides.
 */
export function describeRoleForSwitcher(roleId: PlatformRoleId): string {
  const profile = ROLE_WORKSPACE_PROFILES[roleId];
  return `${profile.accessLevel} · ${profile.badgeLabel}`;
}

/**
 * Determine whether switching to a target role while viewing `currentView` should
 * redirect back to `super-overview` (when the target user lacks permission for the route).
 */
export function shouldRedirectOnRoleSwitch(
  targetUserCanAccessCurrentView: boolean,
  currentView: string,
): boolean {
  if (currentView === "super-overview") return false;
  return !targetUserCanAccessCurrentView;
}

export type ApprovalActionability = "ready_for_me" | "awaiting_peer" | "closed";

/**
 * Classify a Maker-Checker approval request from the perspective of the signed-in operator.
 * Helps Super Admins and Security Officers immediately separate items they can approve now
 * from items they initiated (which require a peer operator).
 */
export function classifyApprovalForOperator(
  request: { status: string; initiator: { id: string } },
  currentUserId: string,
): ApprovalActionability {
  if (request.status !== "pending_approval") return "closed";
  return request.initiator.id === currentUserId ? "awaiting_peer" : "ready_for_me";
}

export type RoleTaskCategory = "billing" | "approval" | "security" | "compliance" | "operations";

/**
 * Return the task categories primarily owned by a platform role.
 * `null` means the role owns all categories (Super Admin).
 */
export function getRoleTaskCategories(roleId: PlatformRoleId): RoleTaskCategory[] | null {
  switch (roleId) {
    case "super-admin":
      return null;
    case "billing-admin":
      return ["billing"];
    case "security-officer":
      return ["approval", "security", "compliance"];
    case "tenant-operator":
      return ["operations", "compliance"];
    case "audit-reviewer":
      return ["compliance", "security"];
    case "platform-support-agent":
      return ["operations"];
  }
}

/**
 * Map a stored platform role ID (e.g. `platform-admin`, `billing-admin`) to its
 * plain-English workspace profile, or `null` for custom roles.
 */
export function resolveRoleProfileForStoredRole(
  storedRoleId: string,
): RoleWorkspaceProfile | null {
  if (storedRoleId === "platform-admin" || storedRoleId === "super-admin") {
    return ROLE_WORKSPACE_PROFILES["super-admin"];
  }
  if (storedRoleId in ROLE_WORKSPACE_PROFILES) {
    return ROLE_WORKSPACE_PROFILES[storedRoleId as PlatformRoleId];
  }
  return null;
}

/**
 * Check whether an operator has permission to open a given viewId according to
 * route definitions (matches the exact gate enforced by DashboardRouter).
 */
export function canAccessRouteView(
  viewId: string,
  routes: ReadonlyArray<{ viewId: string; permission?: string | string[] }>,
  hasPermission: (permission: string | string[]) => boolean,
): boolean {
  const route = routes.find((r) => r.viewId === viewId);
  if (!route || !route.permission) return true;
  return hasPermission(route.permission);
}

export interface LoginRolePersona {
  id: string;
  name: string;
  email: string;
  roleId: PlatformRoleId;
  roleTitle: string;
  badgeLabel: string;
  accessLevel: RoleWorkspaceProfile["accessLevel"];
  isPeerSuperAdmin: boolean;
}

const LOGIN_ROLE_ORDER: PlatformRoleId[] = [
  "super-admin",
  "billing-admin",
  "security-officer",
  "tenant-operator",
  "audit-reviewer",
  "platform-support-agent",
];

/**
 * Build a clear, ordered list of platform console personas for the sign-in screen
 * so Super Admins and sub-roles can immediately recognize every role's scope.
 */
export function getLoginRolePersonas(
  users: ReadonlyArray<Pick<AuthUser, "id" | "name" | "email" | "roles" | "application">>,
): LoginRolePersona[] {
  const platformUsers = users.filter((u) => u.application === "super-admin");
  let superAdminSeen = 0;

  return [...platformUsers]
    .sort((a, b) => {
      const ra = LOGIN_ROLE_ORDER.indexOf(resolvePlatformRoleId(a));
      const rb = LOGIN_ROLE_ORDER.indexOf(resolvePlatformRoleId(b));
      return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb);
    })
    .map((u) => {
      const roleId = resolvePlatformRoleId(u);
      const profile = ROLE_WORKSPACE_PROFILES[roleId];
      const isPeerSuperAdmin = roleId === "super-admin" && superAdminSeen > 0;
      if (roleId === "super-admin") superAdminSeen += 1;
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        roleId,
        roleTitle: isPeerSuperAdmin ? "Super Admin (Peer)" : profile.title,
        badgeLabel: profile.badgeLabel,
        accessLevel: profile.accessLevel,
        isPeerSuperAdmin,
      };
    });
}

/**
 * Filter console audit entries down to emergency control engagements,
 * releases, and escalations for the Emergency Controls activity log.
 */
export function filterEmergencyAuditEvents<
  T extends { action: string; target?: string; detail?: string },
>(entries: ReadonlyArray<T>): T[] {
  return entries.filter((entry) => {
    const target = entry.target ?? "";
    const detail = (entry.detail ?? "").toLowerCase();
    return (
      target.startsWith("control.") ||
      target === "platform_halt" ||
      target === "relay_pause" ||
      target === "maintenance_mode" ||
      target === "flag_kill_switches" ||
      detail.includes("platform halt") ||
      detail.includes("relay pause") ||
      detail.includes("maintenance mode") ||
      detail.includes("kill switch")
    );
  });
}

/**
 * The 6 lean top-level Platform Admin sidebar pillars.
 */
export const PLATFORM_SIX_PILLARS = [
  "Command Center",
  "Tenants & Channels",
  "Risk & Compliance",
  "Treasury & Billing",
  "Trading Infrastructure",
  "Platform & Analytics",
] as const;

export type PlatformPillarLabel = (typeof PLATFORM_SIX_PILLARS)[number];

const GROUP_TO_PILLAR: Record<string, PlatformPillarLabel> = {
  "Command Center": "Command Center",
  Operations: "Command Center",
  "Tenants & Channels": "Tenants & Channels",
  "Tenant Management": "Tenants & Channels",
  "Risk & Compliance": "Risk & Compliance",
  "Fleet Risk & Compliance": "Risk & Compliance",
  Security: "Risk & Compliance",
  Governance: "Risk & Compliance",
  "Treasury & Billing": "Treasury & Billing",
  "Treasury, Billing & Payouts": "Treasury & Billing",
  Finance: "Treasury & Billing",
  "Trading Infrastructure": "Trading Infrastructure",
  "Trading Infra & Releases": "Trading Infrastructure",
  Infrastructure: "Trading Infrastructure",
  Observability: "Trading Infrastructure",
  "Platform & Analytics": "Platform & Analytics",
  "Platform Config & Ecosystem": "Platform & Analytics",
  "Analytics, Content & Docs": "Platform & Analytics",
  "Platform Config": "Platform & Analytics",
  Developer: "Platform & Analytics",
  Integrations: "Platform & Analytics",
  Analytics: "Platform & Analytics",
  "Content & Marketing": "Platform & Analytics",
  "Platform Docs": "Platform & Analytics",
  General: "Platform & Analytics",
};

/**
 * Map any raw manifest group label (or legacy alias) onto one of the 6 pillars.
 */
export function mapGroupToPillar(rawLabel: string): PlatformPillarLabel {
  const key = rawLabel.trim();
  return GROUP_TO_PILLAR[key] ?? "Platform & Analytics";
}

/**
 * Collapse 7+ raw manifest navigation groups into at most 6 ordered top-level pillars
 * without dropping or duplicating any items.
 */
export function collapseToSixPillars<T extends NavGroupInput>(
  groups: ReadonlyArray<T>,
): Array<NavGroupInput & { label: PlatformPillarLabel }> {
  const buckets = new Map<PlatformPillarLabel, NavigationItem[]>();
  const seenKeys = new Map<PlatformPillarLabel, Set<string>>();

  for (const group of groups) {
    const pillar = mapGroupToPillar(group.label);
    if (!buckets.has(pillar)) {
      buckets.set(pillar, []);
      seenKeys.set(pillar, new Set());
    }
    const list = buckets.get(pillar)!;
    const seen = seenKeys.get(pillar)!;
    for (const item of group.items) {
      const dedupeKey = `${item.id}:${item.href ?? ""}`;
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        list.push(item);
      }
    }
  }

  return PLATFORM_SIX_PILLARS.filter((pillar) => (buckets.get(pillar)?.length ?? 0) > 0).map(
    (pillar) => ({
      label: pillar,
      items: buckets.get(pillar)!,
    }),
  );
}
