/**
 * Prop Firm Admin — Role Workspace Profiles & Navigation Intelligence
 *
 * Pure helpers (zero React/DOM imports) that tailor the Prop Firm Admin
 * dashboard, sidebar, role guide, and overview permissions for:
 * - Prop Firm Admin (`prop-admin`)
 * - Risk Manager (`risk-manager`)
 * - Finance Manager (`finance-manager`)
 * - Marketing Manager (`marketing-manager`)
 * - Support Agent (`support-agent`)
 */

import type { AppNotification, AuthUser, NavigationItem } from "./types";
import type { OverviewDeskRole } from "./trader-desk-store";
import { hasPermission } from "./permission-engine";

export type PropFirmRoleId =
  | "prop-admin"
  | "risk-manager"
  | "finance-manager"
  | "marketing-manager"
  | "support-agent";

export interface PropRoleQuickTask {
  label: string;
  description: string;
  viewId: string;
  params?: Record<string, string>;
  requiredPermission?: string | string[];
  requiredModule?: string;
}

export interface PropRoleWorkspaceProfile {
  id: PropFirmRoleId;
  label: string;
  shortLabel: string;
  deskRole: OverviewDeskRole;
  summary: string;
  accessScope: string;
  canSwitchAllDesks: boolean;
  /** Nav section IDs shown in "Focused" mode (for Prop Admin) or expanded first */
  focusedNavIds: string[];
  /** Default expanded sidebar section IDs when first opening the workspace */
  defaultExpandedNavIds: string[];
  /** Clear checklist of what this role can do */
  canDo: string[];
  /** Clear guardrails of what requires another role or admin sign-off */
  guardrails: string[];
  /** Direct workflow launchers shown in the Role Guide & Overview */
  quickTasks: PropRoleQuickTask[];
}

export const PROP_ROLE_PROFILES: Record<PropFirmRoleId, PropRoleWorkspaceProfile> = {
  "prop-admin": {
    id: "prop-admin",
    label: "Prop Firm Admin",
    shortLabel: "Firm Admin",
    deskRole: "ceo",
    summary:
      "Full operational command over trading programs, risk controls, payout approvals, staff roles, and firm settings.",
    accessScope: "Full firm access",
    canSwitchAllDesks: true,
    focusedNavIds: [
      "trading",
      "challenges",
      "risk",
      "pendings",
      "payouts",
      "kyc",
      "support",
      "analytics",
      "team-roles",
      "settings",
    ],
    defaultExpandedNavIds: ["trading", "payouts"],
    canDo: [
      "Approve payouts, manage challenge templates, and configure trading rules",
      "Operate risk controls, close-only restrictions, and compliance workflows",
      "Manage firm staff, custom roles, branding, checkout rails, and audit logs",
    ],
    guardrails: [
      "Emergency desk actions (Close-Only, Checkout Pause) are recorded in the firm audit log",
      "Separation-of-duties checks highlight roles combining payout approval with risk or settings edits",
    ],
    quickTasks: [
      {
        label: "Pending Tasks Hub",
        description: "Review every operational queue awaiting a decision right now",
        viewId: "pending-tasks",
        requiredPermission: ["payout.approve", "kyc.review"],
        requiredModule: "pendings",
      },
      {
        label: "Pending Payouts",
        description: "Approve, hold, or audit trader withdrawal requests",
        viewId: "payouts-pending",
        requiredPermission: "payout.approve",
        requiredModule: "payouts",
      },
      {
        label: "Risk & Breaches",
        description: "Triage active drawdown breaches and pre-payout audits",
        viewId: "breaches",
        requiredPermission: "breach.read",
        requiredModule: "risk",
      },
      {
        label: "Team & Roles",
        description: "Invite staff and inspect role permissions across modules",
        viewId: "team-roles",
        requiredPermission: "users.manage",
        requiredModule: "team-roles",
      },
    ],
  },
  "risk-manager": {
    id: "risk-manager",
    label: "Risk Manager",
    shortLabel: "Risk Desk",
    deskRole: "risk",
    summary:
      "Monitors drawdown limits, evaluates pre-payout trading behavior, investigates execution forensics, and resolves breaches.",
    accessScope: "Risk, trading & read-only payouts",
    canSwitchAllDesks: false,
    focusedNavIds: ["risk", "trading", "analytics", "economics", "payouts"],
    defaultExpandedNavIds: ["risk"],
    canDo: [
      "Triage open breaches, review appeals, and run pre-payout risk audits",
      "Configure risk rules, drawdown models, news embargoes, and close-only controls",
      "Inspect trader accounts, open positions, execution forensics, and economics",
    ],
    guardrails: [
      "Cannot disburse or approve final payouts (read-only payout visibility for risk checks)",
      "Cannot edit firm settings, staff roles, or checkout payment rails",
    ],
    quickTasks: [
      {
        label: "Pre-Payout Audit Desk",
        description: "Score consistency, martingale, and news-trading rules before payout release",
        viewId: "pre-payout-audit",
        requiredPermission: "risk.read",
        requiredModule: "risk",
      },
      {
        label: "Open Breaches",
        description: "Investigate critical drawdown and rule violations",
        viewId: "breaches",
        requiredPermission: "breach.read",
        requiredModule: "risk",
      },
      {
        label: "Near-Breach Radar",
        description: "Watch funded accounts approaching daily or max drawdown",
        viewId: "near-breach-radar",
        requiredPermission: "risk.read",
        requiredModule: "risk",
      },
      {
        label: "Open Positions",
        description: "Inspect live symbol exposure and trader positions",
        viewId: "trading-positions",
        requiredPermission: "account.read",
        requiredModule: "trading",
      },
    ],
  },
  "finance-manager": {
    id: "finance-manager",
    label: "Finance Manager",
    shortLabel: "Finance",
    deskRole: "finance",
    summary:
      "Reviews withdrawal queues, manages payout rules and fraud checks, reconciles accounting ledgers, and tracks firm unit economics.",
    accessScope: "Payouts, accounting & economics",
    canSwitchAllDesks: false,
    focusedNavIds: ["payouts", "pendings", "accounting", "economics", "analytics", "trading"],
    defaultExpandedNavIds: ["payouts", "accounting"],
    canDo: [
      "Approve, hold, or reject pending withdrawals and manage payout automation rules",
      "Audit payout fraud flags, chargeback defense, and failed settlement retries",
      "Reconcile accounting ledgers, review firm unit economics, and export trader reports",
    ],
    guardrails: [
      "Cannot alter trading risk rules, breach verdicts, or close-only trading switches",
      "Cannot invite staff or modify global tenant settings",
    ],
    quickTasks: [
      {
        label: "Pending Payouts",
        description: "Process trader withdrawals within your SLA target window",
        viewId: "payouts-pending",
        requiredPermission: "payout.approve",
        requiredModule: "payouts",
      },
      {
        label: "Payout Fraud Queue",
        description: "Verify flagged payment methods and velocity alerts before release",
        viewId: "payout-fraud-queue",
        requiredPermission: "payout.approve",
        requiredModule: "payouts",
      },
      {
        label: "Accounting Ledger",
        description: "Track fee intake, payout outflows, and reconciled settlements",
        viewId: "accounting",
        requiredPermission: "accounting.read",
        requiredModule: "accounting",
      },
      {
        label: "Pending Tasks Hub",
        description: "Check aging payout approvals and escalations in one view",
        viewId: "pending-tasks",
        requiredPermission: "payout.approve",
        requiredModule: "pendings",
      },
    ],
  },
  "marketing-manager": {
    id: "marketing-manager",
    label: "Marketing Manager",
    shortLabel: "Growth",
    deskRole: "growth",
    summary:
      "Runs acquisition campaigns, manages affiliate partners and promo offers, tracks conversion funnels, and monitors retention.",
    accessScope: "Marketing, affiliates & analytics",
    canSwitchAllDesks: false,
    focusedNavIds: ["marketing", "affiliates", "analytics", "trading"],
    defaultExpandedNavIds: ["marketing", "affiliates"],
    canDo: [
      "Launch campaigns, landing pages, segments, automation flows, and promo links",
      "Manage affiliate tiers, offers, and partner commission performance",
      "Review acquisition analytics, trader retention cohorts, and export campaign lists",
    ],
    guardrails: [
      "Cannot view or approve payouts, modify risk limits, or pause firm checkout",
      "Cannot manage staff roles, KYC decisions, or trading bridge infrastructure",
    ],
    quickTasks: [
      {
        label: "Marketing Campaigns",
        description: "Manage active campaigns, promos, and conversion attribution",
        viewId: "marketing-campaigns",
        requiredPermission: "marketing.read",
        requiredModule: "marketing",
      },
      {
        label: "Affiliate Partners",
        description: "Track partner referrals, offers, and pending commissions",
        viewId: "affiliates",
        requiredPermission: "affiliate.read",
        requiredModule: "affiliates",
      },
      {
        label: "Firm Analytics",
        description: "Monitor revenue velocity, funnel conversion, and retention",
        viewId: "analytics",
        requiredPermission: "analytics.read",
        requiredModule: "analytics",
      },
      {
        label: "Trader Directory",
        description: "Inspect participant segments and funded conversion milestones",
        viewId: "trading-traders",
        requiredPermission: "trader.read",
        requiredModule: "trading",
      },
    ],
  },
  "support-agent": {
    id: "support-agent",
    label: "Support Agent",
    shortLabel: "Support",
    deskRole: "support",
    summary:
      "Resolves trader support tickets, tracks response SLAs, handles outage inquiries, and inspects trader account status read-only.",
    accessScope: "Support desk & read-only trader lookup",
    canSwitchAllDesks: false,
    focusedNavIds: ["support", "trading"],
    defaultExpandedNavIds: ["support"],
    canDo: [
      "Respond to, prioritize, and resolve trader support tickets within SLA",
      "Use read-only Trader Shadow view and outage compensation tools to assist traders",
      "Look up trader profiles, account credentials, and challenge statuses read-only",
    ],
    guardrails: [
      "Cannot approve payouts, clear risk breaches, or alter account balances",
      "Cannot access financial ledgers, risk rule editors, or firm security settings",
    ],
    quickTasks: [
      {
        label: "Support Tickets",
        description: "Work open and urgent trader inquiries in priority order",
        viewId: "support-tickets",
        requiredPermission: "support.read",
        requiredModule: "support",
      },
      {
        label: "SLA Management",
        description: "Track first-response and resolution time compliance",
        viewId: "support-sla",
        requiredPermission: "support.read",
        requiredModule: "support",
      },
      {
        label: "View As Trader (Shadow)",
        description: "Safely mirror a trader's portal view in audited read-only mode",
        viewId: "trader-shadow-view",
        requiredPermission: "support.read",
        requiredModule: "support",
      },
      {
        label: "Trader Lookup",
        description: "Search trader profiles and active evaluation accounts",
        viewId: "trading-traders",
        requiredPermission: "trader.read",
        requiredModule: "trading",
      },
    ],
  },
};

export function resolvePropRoleId(roleSlug?: string): PropFirmRoleId {
  if (!roleSlug) return "prop-admin";
  if (roleSlug in PROP_ROLE_PROFILES) {
    return roleSlug as PropFirmRoleId;
  }
  return "prop-admin";
}

export function getPropRoleWorkspaceProfile(roleSlug?: string): PropRoleWorkspaceProfile {
  return PROP_ROLE_PROFILES[resolvePropRoleId(roleSlug)];
}

export function getDefaultDeskRoleForUser(user: Pick<AuthUser, "roles"> | undefined): OverviewDeskRole {
  return getPropRoleWorkspaceProfile(user?.roles?.[0]).deskRole;
}

export interface OverviewRoleCapabilities {
  canSeeGoLiveChecklist: boolean;
  canSeeLiquidityDesk: boolean;
  canUseEmergencyDeskControls: boolean;
  canUseCloseOnly: boolean;
  canPauseCheckout: boolean;
  canSeeRecentPayouts: boolean;
  canSeeRiskAlerts: boolean;
  canSeeMarketTelemetry: boolean;
  canSwitchAllDesks: boolean;
  canCustomizeDashboard: boolean;
}

export function getOverviewRoleCapabilities(
  user: AuthUser | undefined,
  enabledModuleIds: readonly string[],
): OverviewRoleCapabilities {
  const hasModule = (id: string) => enabledModuleIds.includes(id);
  const roleId = resolvePropRoleId(user?.roles?.[0]);

  const canManageSettings = hasPermission(user, "settings.manage");
  const canRiskRead = hasModule("risk") && hasPermission(user, "risk.read");
  const canRiskConfigure = hasModule("risk") && hasPermission(user, "risk.configure");
  const canBreachRead = hasModule("risk") && hasPermission(user, "breach.read");
  const canPayoutRead = hasModule("payouts") && hasPermission(user, "payout.read");
  const canUseCloseOnly = canRiskConfigure || canManageSettings;
  const canPauseCheckout = canManageSettings;

  return {
    canSeeGoLiveChecklist: roleId === "prop-admin" && canManageSettings,
    canSeeLiquidityDesk:
      hasModule("trading") &&
      (canRiskRead || hasPermission(user, "payout.approve") || canManageSettings),
    canUseEmergencyDeskControls: canUseCloseOnly || canPauseCheckout,
    canUseCloseOnly,
    canPauseCheckout,
    canSeeRecentPayouts: canPayoutRead,
    canSeeRiskAlerts: canBreachRead,
    canSeeMarketTelemetry: canRiskRead || hasPermission(user, "account.read"),
    canSwitchAllDesks: roleId === "prop-admin",
    canCustomizeDashboard: roleId === "prop-admin" || canRiskRead || canPayoutRead,
  };
}

export interface SidebarFilterOptions {
  items: NavigationItem[];
  roleSlug?: string;
  activeView: string;
  query: string;
  focusedMode: boolean;
  resolveLabel?: (raw: string) => string;
}

/**
 * Filters sidebar navigation items for the active role, search query, and
 * Focused vs. All Tools mode while ALWAYS preserving the currently active route.
 */
export function filterSidebarNavForRole({
  items,
  roleSlug,
  activeView,
  query,
  focusedMode,
  resolveLabel = (s) => s,
}: SidebarFilterOptions): NavigationItem[] {
  const profile = getPropRoleWorkspaceProfile(roleSlug);
  const q = query.trim().toLowerCase();

  const matchesActive = (item: NavigationItem): boolean => {
    const cleanHref = item.href?.split("?")[0];
    if (cleanHref && cleanHref === activeView) return true;
    return (item.children ?? []).some((c) => c.href?.split("?")[0] === activeView);
  };

  if (q.length > 0) {
    const matched: NavigationItem[] = [];
    for (const item of items) {
      const parentLabel = resolveLabel(item.label).toLowerCase();
      const parentMatches = parentLabel.includes(q);
      const matchingChildren = (item.children ?? []).filter((c) => {
        const childLabel = resolveLabel(c.label).toLowerCase();
        const groupLabel = (c.group ?? "").toLowerCase();
        return childLabel.includes(q) || groupLabel.includes(q);
      });

      if (parentMatches) {
        matched.push(item);
      } else if (matchingChildren.length > 0) {
        matched.push({ ...item, children: matchingChildren });
      }
    }
    return matched;
  }

  if (!focusedMode || profile.id !== "prop-admin") {
    return items;
  }

  const focusedSet = new Set(profile.focusedNavIds);
  const filtered = items.filter((item) => focusedSet.has(item.id) || matchesActive(item));
  return filtered.length > 0 ? filtered : items;
}

export interface RouteGuardInput {
  viewId: string;
  module?: string;
  permission?: string | string[];
}

/**
 * Determines whether switching to a new user/tenant requires redirecting to
 * `overview` so the operator never lands on a dead-end ForbiddenState screen.
 */
export function shouldRedirectOnRoleSwitch(
  currentView: string,
  targetUser: AuthUser,
  targetEnabledModules: readonly string[],
  targetTenantId: string,
  routeDef?: RouteGuardInput,
): boolean {
  if (!currentView || currentView === "overview" || currentView === "profile") {
    return false;
  }
  if (!routeDef) {
    return false;
  }
  const isPlatform = targetTenantId === "platform";
  if (routeDef.module && !isPlatform && !targetEnabledModules.includes(routeDef.module)) {
    return true;
  }
  if (routeDef.permission && !hasPermission(targetUser, routeDef.permission)) {
    return true;
  }
  return false;
}

export type PropSearchCategory =
  | "traders"
  | "accounts"
  | "challenges"
  | "payouts"
  | "affiliates"
  | "transactions"
  | "tickets"
  | "kyc"
  | "settings"
  | "audit"
  | "ai";

const SEARCH_CATEGORY_RULES: Record<
  PropSearchCategory,
  { moduleId: string; permission: string | string[]; label: string }
> = {
  traders: { moduleId: "trading", permission: "trader.read", label: "traders" },
  accounts: { moduleId: "trading", permission: "account.read", label: "accounts" },
  challenges: {
    moduleId: "challenges",
    permission: ["challenge.read", "evaluation.read"],
    label: "challenges",
  },
  payouts: { moduleId: "payouts", permission: "payout.read", label: "payouts" },
  affiliates: { moduleId: "affiliates", permission: "affiliate.read", label: "affiliates" },
  transactions: { moduleId: "accounting", permission: "accounting.read", label: "transactions" },
  tickets: { moduleId: "support", permission: "support.read", label: "support tickets" },
  kyc: { moduleId: "kyc", permission: "kyc.read", label: "KYC records" },
  settings: { moduleId: "settings", permission: "settings.manage", label: "settings" },
  audit: { moduleId: "audit", permission: "audit.read", label: "audit logs" },
  ai: { moduleId: "ai", permission: "ai.read", label: "AI insights" },
};

/**
 * Returns true if the current operator is allowed to search and open items in
 * the given Global Search category without hitting ForbiddenState.
 */
export function canAccessSearchCategory(
  user: AuthUser | undefined,
  enabledModuleIds: readonly string[],
  category: PropSearchCategory,
): boolean {
  const rule = SEARCH_CATEGORY_RULES[category];
  if (!rule) return false;
  if (!enabledModuleIds.includes(rule.moduleId)) return false;
  if (Array.isArray(rule.permission)) {
    return rule.permission.some((p) => hasPermission(user, p));
  }
  return hasPermission(user, rule.permission);
}

/**
 * Generates an accurate search input placeholder listing only the top
 * categories the signed-in operator can actually open.
 */
export function getRoleSearchPlaceholder(
  user: AuthUser | undefined,
  enabledModuleIds: readonly string[],
): string {
  const priorityOrder: PropSearchCategory[] = [
    "traders",
    "accounts",
    "payouts",
    "tickets",
    "transactions",
    "affiliates",
    "challenges",
    "kyc",
    "settings",
    "audit",
  ];
  const allowedLabels: string[] = [];
  for (const cat of priorityOrder) {
    if (canAccessSearchCategory(user, enabledModuleIds, cat)) {
      allowedLabels.push(SEARCH_CATEGORY_RULES[cat].label);
      if (allowedLabels.length >= 4) break;
    }
  }
  if (allowedLabels.length === 0) {
    return "Search your workspace…";
  }
  return `Search ${allowedLabels.join(", ")}…`;
}

const ACTIVITY_MODULE_PERMISSIONS: Record<string, string | string[]> = {
  payouts: "payout.read",
  risk: ["risk.read", "breach.read"],
  kyc: "kyc.read",
  settings: "settings.manage",
  ai: "ai.read",
  challenges: ["challenge.read", "evaluation.read"],
  analytics: "analytics.read",
  trading: ["trader.read", "account.read"],
  support: "support.read",
  affiliates: "affiliate.read",
  accounting: "accounting.read",
  marketing: "marketing.read",
  audit: "audit.read",
};

/**
 * Filters Live Activity feed items so sub-roles only see events from modules
 * enabled for the firm AND covered by their role permissions.
 */
export function isActivityItemAllowedForUser(
  user: AuthUser | undefined,
  enabledModuleIds: readonly string[],
  activityModule: string,
): boolean {
  if (!activityModule || activityModule === "platform") return true;
  if (!enabledModuleIds.includes(activityModule)) return false;
  const required = ACTIVITY_MODULE_PERMISSIONS[activityModule];
  if (!required) return true;
  if (Array.isArray(required)) {
    return required.some((p) => hasPermission(user, p));
  }
  return hasPermission(user, required);
}

export type PropCopilotFocusDesk = "all" | "arena" | "risk" | "payouts" | "growth";

export function getCopilotDeskFocusForRole(roleSlug?: string): PropCopilotFocusDesk {
  const id = resolvePropRoleId(roleSlug);
  switch (id) {
    case "risk-manager":
      return "risk";
    case "finance-manager":
      return "payouts";
    case "marketing-manager":
    case "support-agent":
      return "growth";
    default:
      return "all";
  }
}

export type PropInboxCategory = "all" | "risk" | "payouts" | "kyc" | "support" | "system";

export interface PropInboxCategoryTab {
  id: PropInboxCategory;
  label: string;
}

export function classifyPropNotificationCategory(
  notification: Pick<AppNotification, "module" | "title">,
): Exclude<PropInboxCategory, "all"> {
  const mod = (notification.module ?? "").toLowerCase();
  if (mod === "risk" || mod === "breaches" || /breach|drawdown|risk/i.test(notification.title)) {
    return "risk";
  }
  if (mod === "payouts" || /payout|withdrawal/i.test(notification.title)) {
    return "payouts";
  }
  if (mod === "kyc" || mod === "compliance" || /kyc|sanction|pep/i.test(notification.title)) {
    return "kyc";
  }
  if (mod === "support" || /ticket|support|sla/i.test(notification.title)) {
    return "support";
  }
  return "system";
}

/**
 * Ensures notifications in both the Topbar Inbox and Notification Center are
 * strictly scoped to modules enabled for the firm and permitted for the user's role.
 */
export function isNotificationAllowedForUser(
  user: AuthUser | undefined,
  enabledModuleIds: readonly string[],
  notification: Pick<AppNotification, "module" | "title">,
): boolean {
  const mod = notification.module?.toLowerCase();
  if (mod && mod !== "platform" && mod !== "system") {
    if (!isActivityItemAllowedForUser(user, enabledModuleIds, mod)) {
      return false;
    }
  }

  const category = classifyPropNotificationCategory(notification);
  switch (category) {
    case "risk":
      return (
        enabledModuleIds.includes("risk") &&
        (hasPermission(user, "breach.read") || hasPermission(user, "risk.read"))
      );
    case "payouts":
      return enabledModuleIds.includes("payouts") && hasPermission(user, "payout.read");
    case "kyc":
      return enabledModuleIds.includes("kyc") && hasPermission(user, "kyc.read");
    case "support":
      return enabledModuleIds.includes("support") && hasPermission(user, "support.read");
    case "system":
    default:
      return true;
  }
}

/**
 * Returns only the Notification Inbox tabs that match the signed-in role's
 * permitted queues so sub-roles never see empty or inaccessible category tabs.
 */
export function getInboxCategoriesForUser(
  user: AuthUser | undefined,
  enabledModuleIds: readonly string[],
): PropInboxCategoryTab[] {
  const tabs: PropInboxCategoryTab[] = [{ id: "all", label: "All" }];
  if (
    enabledModuleIds.includes("risk") &&
    (hasPermission(user, "breach.read") || hasPermission(user, "risk.read"))
  ) {
    tabs.push({ id: "risk", label: "Risk" });
  }
  if (enabledModuleIds.includes("payouts") && hasPermission(user, "payout.read")) {
    tabs.push({ id: "payouts", label: "Payouts" });
  }
  if (enabledModuleIds.includes("kyc") && hasPermission(user, "kyc.read")) {
    tabs.push({ id: "kyc", label: "KYC" });
  }
  if (enabledModuleIds.includes("support") && hasPermission(user, "support.read")) {
    tabs.push({ id: "support", label: "Support" });
  }
  tabs.push({ id: "system", label: "System" });
  return tabs;
}

export function getInboxDescriptionForUser(
  user: AuthUser | undefined,
  enabledModuleIds: readonly string[],
): string {
  const cats = getInboxCategoriesForUser(user, enabledModuleIds)
    .map((t) => t.id)
    .filter((id) => id !== "all" && id !== "system");

  const labelMap: Record<string, string> = {
    risk: "risk breaches",
    payouts: "payout requests",
    kyc: "KYC holds",
    support: "support tickets",
  };
  const streams = cats.map((c) => labelMap[c]).filter(Boolean);
  if (streams.length === 0) {
    return "Firm updates and system notices relevant to your role.";
  }
  return `Actionable alerts across ${streams.join(", ")}, and firm systems.`;
}

export interface PropPermissionDomainSummary {
  id: string;
  domain: string;
  accessLevel: "Full access" | "View & manage" | "View only";
  count: number;
}

const PERMISSION_DOMAIN_MAP: Array<{
  id: string;
  domain: string;
  prefixes: string[];
}> = [
  { id: "trading", domain: "Trading & Accounts", prefixes: ["trader.", "account.", "position.", "trading."] },
  { id: "challenges", domain: "Challenges & Evaluations", prefixes: ["challenge.", "evaluation."] },
  { id: "risk", domain: "Risk & Breaches", prefixes: ["risk.", "breach."] },
  { id: "payouts", domain: "Payouts & Withdrawals", prefixes: ["payout."] },
  { id: "kyc", domain: "KYC & Compliance", prefixes: ["kyc.", "compliance."] },
  { id: "support", domain: "Support Desk", prefixes: ["support."] },
  { id: "marketing", domain: "Marketing & Campaigns", prefixes: ["marketing.", "crm."] },
  { id: "affiliates", domain: "Affiliate Partners", prefixes: ["affiliate."] },
  { id: "accounting", domain: "Accounting & Ledgers", prefixes: ["accounting.", "economics."] },
  { id: "analytics", domain: "Analytics & Reports", prefixes: ["analytics."] },
  { id: "audit", domain: "Audit Logs", prefixes: ["audit."] },
  { id: "ai", domain: "AI Insights", prefixes: ["ai."] },
  { id: "settings", domain: "Firm Settings & Team", prefixes: ["settings.", "users.", "roles.", "modules."] },
];

const WRITE_ACTION_TOKENS = new Set([
  "write",
  "create",
  "update",
  "delete",
  "manage",
  "configure",
  "approve",
  "resolve",
  "suspend",
  "edit",
  "export",
  "assign",
]);

/**
 * Translates raw internal RBAC permission keys (e.g., `payout.approve`,
 * `breach.read`) into clear, human-readable domain access summaries.
 */
export function summarizePermissionsByDomain(
  permissions: readonly string[],
): PropPermissionDomainSummary[] {
  if (permissions.includes("*")) {
    return [
      {
        id: "all",
        domain: "All Firm Operations & Administration",
        accessLevel: "Full access",
        count: PERMISSION_DOMAIN_MAP.length,
      },
    ];
  }

  const summaries: PropPermissionDomainSummary[] = [];

  for (const entry of PERMISSION_DOMAIN_MAP) {
    const matched = permissions.filter((perm) =>
      entry.prefixes.some((prefix) => perm.startsWith(prefix)),
    );
    if (matched.length === 0) continue;

    const hasWrite = matched.some((perm) => {
      const action = perm.split(".")[1]?.toLowerCase() ?? "";
      return action === "*" || WRITE_ACTION_TOKENS.has(action);
    });

    summaries.push({
      id: entry.id,
      domain: entry.domain,
      accessLevel: hasWrite ? "View & manage" : "View only",
      count: matched.length,
    });
  }

  return summaries;
}

const PERMISSION_REQUIREMENT_LABELS: Record<string, string> = {
  "payout.approve": "Payout Approval",
  "payout.read": "Payout Read",
  "risk.configure": "Risk Rule Configuration",
  "risk.read": "Risk Monitoring",
  "breach.read": "Breach Review",
  "challenge.create": "Challenge Creation",
  "challenge.update": "Challenge Management",
  "kyc.approve": "KYC & Compliance Approval",
  "kyc.read": "KYC Review",
  "economics.configure": "Dealing Desk & Book Routing",
  "accounting.configure": "Accounting Configuration",
  "accounting.read": "Accounting Ledger",
  "impersonation.start": "Trader View-As",
  "trader.export_pii": "Trader Data Export",
  "settings.manage": "Firm Settings",
  "settings.brand.manage": "Brand Governance",
  "compliance.workspace.read": "Compliance Workspace",
  "compliance.aml.read": "AML Case Review",
  "compliance.aml.triage": "AML Case Triage",
  "compliance.aml.investigate": "AML Investigation",
  "compliance.aml.escalate": "AML Escalation",
  "compliance.aml.approve": "AML Sign-Off (MLRO)",
  "compliance.screening.manage": "Sanctions & PEP Screening",
  "compliance.str.manage": "STR Filing",
  "compliance.archive.export": "Compliance Archive Export",
  "compliance.archive.purge": "Compliance Archive Purge",
  "marketing.budget.approve": "Marketing Budget Approval",
  "marketing.leads.operate": "Lead Management",
  "marketing.ads.manage": "Ad Campaign Management",
  "marketing.locales.manage": "Locale Management",
  "marketing.gateway.operate": "Message Delivery Operations",
};

/**
 * Translates an internal RBAC permission slug (e.g. `payout.approve` or
 * `risk.configure`) into a clear, operator-friendly requirement string.
 */
export function formatPermissionRequirement(permission: string): string {
  const mapped = PERMISSION_REQUIREMENT_LABELS[permission];
  if (mapped) {
    return `Requires ${mapped} access`;
  }
  const readable = permission
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
  return readable ? `Requires ${readable} access` : "Insufficient role permissions";
}

export type SidebarNavGroupId = "operations" | "risk-finance" | "growth-admin";

export interface SidebarNavGroup<T extends NavigationItem = NavigationItem> {
  id: SidebarNavGroupId;
  label: string;
  items: T[];
}

const SIDEBAR_GROUP_DEFINITIONS: Array<{
  id: SidebarNavGroupId;
  label: string;
  moduleIds: readonly string[];
}> = [
  {
    id: "operations",
    label: "Daily Operations",
    moduleIds: ["pendings", "trading", "challenges", "support", "battle-arena"],
  },
  {
    id: "risk-finance",
    label: "Risk & Finance",
    moduleIds: ["risk", "payouts", "kyc", "accounting", "economics"],
  },
  {
    id: "growth-admin",
    label: "Growth & Administration",
    moduleIds: ["analytics", "marketing", "affiliates", "crm", "ai", "ai-copilot", "team-roles", "settings", "audit", "self-service"],
  },
];

/**
 * Groups top-level sidebar modules into 3 clear operational domains so Prop Firm Admins
 * and multi-domain managers can scan navigation instantly without a flat wall of modules.
 */
export function groupSidebarNavItems<T extends NavigationItem>(
  items: readonly T[],
): SidebarNavGroup<T>[] {
  const buckets: Record<SidebarNavGroupId, T[]> = {
    operations: [],
    "risk-finance": [],
    "growth-admin": [],
  };

  for (const item of items) {
    const matched = SIDEBAR_GROUP_DEFINITIONS.find((g) => g.moduleIds.includes(item.id));
    buckets[matched?.id ?? "growth-admin"].push(item);
  }

  return SIDEBAR_GROUP_DEFINITIONS
    .map((def) => ({
      id: def.id,
      label: def.label,
      items: buckets[def.id],
    }))
    .filter((group) => group.items.length > 0);
}

export interface SidebarCountSummary {
  /** Total top-level rows in the sidebar (including standalone Overview when shown). */
  topLevelCount: number;
  /** Total top-level module sections (excluding standalone Overview). */
  moduleCount: number;
  /** Total navigable views/links across all visible sections (including Overview when shown). */
  viewCount: number;
}

/**
 * Counts top-level rows, module sections, and total navigable leaf views in the
 * Prop Firm Admin sidebar so header toggles (`Focused (N)` / `All (M)`) and
 * hidden-tool summaries always match the exact rendered items.
 */
export function countSidebarItems(
  items: readonly NavigationItem[],
  opts?: { includeOverview?: boolean },
): SidebarCountSummary {
  const overviewCount = opts?.includeOverview === false ? 0 : 1;
  let leafViews = 0;
  for (const item of items) {
    if (item.children && item.children.length > 0) {
      leafViews += item.children.length;
    } else {
      leafViews += 1;
    }
  }
  return {
    topLevelCount: items.length + overviewCount,
    moduleCount: items.length,
    viewCount: leafViews + overviewCount,
  };
}

const ROLE_SWITCHER_ORDER: Record<PropFirmRoleId, number> = {
  "prop-admin": 0,
  "risk-manager": 1,
  "finance-manager": 2,
  "marketing-manager": 3,
  "support-agent": 4,
};

export interface SwitchablePropAdminUsers {
  currentFirmUsers: AuthUser[];
  otherFirmUsers: AuthUser[];
  totalCount: number;
}

/**
 * Filters switchable personas strictly to Prop Firm Admin app accounts and splits them into
 * the active firm's team first (ordered by role clarity) followed by other firm workspaces.
 */
export function getSwitchablePropAdminUsers(
  allUsers: readonly AuthUser[],
  activeTenantId: string,
): SwitchablePropAdminUsers {
  const propUsers = allUsers.filter((u) => u.application === "prop-admin");
  const sortByRole = (a: AuthUser, b: AuthUser) => {
    const rankA = ROLE_SWITCHER_ORDER[resolvePropRoleId(a.roles[0])] ?? 99;
    const rankB = ROLE_SWITCHER_ORDER[resolvePropRoleId(b.roles[0])] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    return a.name.localeCompare(b.name);
  };

  const currentFirmUsers = propUsers
    .filter((u) => u.tenantId === activeTenantId)
    .sort(sortByRole);
  const otherFirmUsers = propUsers
    .filter((u) => u.tenantId !== activeTenantId)
    .sort((a, b) => {
      const ta = a.tenantId ?? "";
      const tb = b.tenantId ?? "";
      if (ta !== tb) return ta.localeCompare(tb);
      return sortByRole(a, b);
    });

  return {
    currentFirmUsers,
    otherFirmUsers,
    totalCount: currentFirmUsers.length + otherFirmUsers.length,
  };
}

const ROLE_KPI_PRIORITY: Record<PropFirmRoleId, readonly string[]> = {
  "prop-admin": ["payouts", "risk", "analytics", "trading", "challenges", "kyc", "accounting", "support", "affiliates", "ai"],
  "risk-manager": ["risk", "trading", "payouts", "analytics", "challenges"],
  "finance-manager": ["payouts", "accounting", "analytics", "trading"],
  "marketing-manager": ["analytics", "affiliates", "trading", "challenges"],
  "support-agent": ["support", "trading"],
};

/**
 * Orders Overview KPI items so each role's highest-priority operational metrics always lead
 * the top row without visual sprawl.
 */
export function prioritizeOverviewKpis<T extends { moduleId: string }>(
  kpis: readonly T[],
  roleSlug?: string,
): T[] {
  const roleId = resolvePropRoleId(roleSlug);
  const order = ROLE_KPI_PRIORITY[roleId];
  return [...kpis].sort((a, b) => {
    const ia = order.indexOf(a.moduleId);
    const ib = order.indexOf(b.moduleId);
    const ra = ia === -1 ? 999 : ia;
    const rb = ib === -1 ? 999 : ib;
    return ra - rb;
  });
}

export interface PayoutDestination {
  viewId: "payouts-pending" | "payouts";
  label: string;
}

/**
 * Resolves the safest payout destination for a given operator so read-only
 * payout viewers (such as Risk Managers with `payout.read` but without
 * `payout.approve`) never get routed into the approval-only `payouts-pending` queue.
 */
export function resolvePayoutDestinationForUser(
  user: AuthUser | null | undefined,
): PayoutDestination {
  if (hasPermission(user ?? undefined, "payout.approve")) {
    return { viewId: "payouts-pending", label: "Review payouts" };
  }
  return { viewId: "payouts", label: "View payouts" };
}

/**
 * Selects one representative `prop-admin` persona per distinct firm role for
 * the Role Workspace Guide previewer, preferring the active firm's team first
 * and never leaking `platform-admin` or `trader` personas.
 */
export function getRepresentativeRolePersonas(
  allUsers: readonly AuthUser[],
  activeTenantId: string,
): AuthUser[] {
  const { currentFirmUsers, otherFirmUsers } = getSwitchablePropAdminUsers(
    allUsers,
    activeTenantId,
  );
  const byRole = new Map<PropFirmRoleId, AuthUser>();
  for (const candidate of [...currentFirmUsers, ...otherFirmUsers]) {
    const roleId = resolvePropRoleId(candidate.roles[0]);
    if (!byRole.has(roleId)) {
      byRole.set(roleId, candidate);
    }
  }
  return [...byRole.entries()]
    .sort(([a], [b]) => (ROLE_SWITCHER_ORDER[a] ?? 99) - (ROLE_SWITCHER_ORDER[b] ?? 99))
    .map(([, persona]) => persona);
}

export interface TradingRoleCapabilities {
  canReadAudit: boolean;
  canInspectAccounts: boolean;
  canManageInfra: boolean;
  canManageTraders: boolean;
  canMessageTraders: boolean;
  canImportTraders: boolean;
  canExportTraders: boolean;
  canExportAccounts: boolean;
  canImpersonateTrader: boolean;
  canWriteAccounts: boolean;
  canIntervenePositions: boolean;
  canNotifyTraderFromPosition: boolean;
}

/**
 * Computes exact Trading module UI capabilities from an operator's RBAC
 * permissions so Prop Firm Admins, Risk Managers, Finance Managers,
 * Marketing Managers, and Support Agents never see unauthorized mutation
 * controls or dead-end links.
 */
export function getTradingRoleCapabilities(
  user: AuthUser | null | undefined,
): TradingRoleCapabilities {
  const u = user ?? undefined;
  const canInspectAccounts = hasPermission(u, "account.read");
  const canWriteAccounts = hasPermission(u, "account.write");
  const canManageTraders = hasPermission(u, "trader.update");
  const canExportTraders = hasPermission(u, "trader.export");
  const canConfigureRisk = hasPermission(u, "risk.configure");
  const canConfigureSupport = hasPermission(u, "support.configure");

  return {
    canReadAudit: hasPermission(u, "audit.read"),
    canInspectAccounts,
    canManageInfra:
      canInspectAccounts &&
      (hasPermission(u, "settings.manage") || hasPermission(u, "risk.read")),
    canManageTraders,
    canMessageTraders: canManageTraders || canConfigureSupport,
    canImportTraders: canWriteAccounts,
    canExportTraders,
    canExportAccounts: canExportTraders || canWriteAccounts,
    canImpersonateTrader: hasPermission(u, "impersonation.start"),
    canWriteAccounts,
    canIntervenePositions: canWriteAccounts || canConfigureRisk,
    canNotifyTraderFromPosition:
      canWriteAccounts || canConfigureRisk || canConfigureSupport,
  };
}

export interface RiskRoleCapabilities {
  canConfigureRisk: boolean;
  canManageRiskCases: boolean;
  canResolveBreaches: boolean;
  canInspectTraders: boolean;
}

/**
 * Computes exact Risk desk & Risk Case adjudication capabilities from RBAC
 * permissions so read-only breach observers never see case assignment,
 * evidence sign-off, escalation, resolve, or dismiss controls.
 */
export function getRiskRoleCapabilities(
  user: AuthUser | null | undefined,
): RiskRoleCapabilities {
  const u = user ?? undefined;
  const canConfigureRisk = hasPermission(u, "risk.configure");
  return {
    canConfigureRisk,
    canManageRiskCases: canConfigureRisk,
    canResolveBreaches: canConfigureRisk,
    canInspectTraders: hasPermission(u, "trader.read"),
  };
}

export interface SupportRoleCapabilities {
  canCreateTicket: boolean;
  canManageTickets: boolean;
  canManageMacros: boolean;
  canEscalateToAppeal: boolean;
  canManageKnowledgeBase: boolean;
}

/**
 * Computes exact Support desk & Knowledge Base capabilities from RBAC
 * permissions so Support Agents and Firm Admins can handle tickets, macros,
 * appeals handoffs, and SOP articles while read-only observers stay safe.
 */
export function getSupportRoleCapabilities(
  user: AuthUser | null | undefined,
): SupportRoleCapabilities {
  const u = user ?? undefined;
  const canConfigureSupport = hasPermission(u, "support.configure");
  const canReplyOrUpdate =
    canConfigureSupport ||
    hasPermission(u, "support.update") ||
    hasPermission(u, "support.reply");
  return {
    canCreateTicket: canReplyOrUpdate || hasPermission(u, "support.read"),
    canManageTickets: canReplyOrUpdate,
    canManageMacros: canConfigureSupport,
    canEscalateToAppeal: canReplyOrUpdate || hasPermission(u, "risk.configure"),
    canManageKnowledgeBase: canConfigureSupport,
  };
}

export interface KycRoleCapabilities {
  canApproveKyc: boolean;
  canManageComplianceLists: boolean;
  canExportKyc: boolean;
}

/**
 * Computes exact KYC / AML desk capabilities from RBAC permissions so
 * reviewers and firm admins can decide submissions and maintain blacklist or
 * jurisdiction rules while read-only observers see safe, plain-English views.
 */
export function getKycRoleCapabilities(
  user: AuthUser | null | undefined,
): KycRoleCapabilities {
  const u = user ?? undefined;
  const canApproveKyc = hasPermission(u, "kyc.approve");
  return {
    canApproveKyc,
    canManageComplianceLists: canApproveKyc,
    canExportKyc: canApproveKyc || hasPermission(u, "trader.export") || hasPermission(u, "audit.read"),
  };
}

/**
 * Excludes shadow/reference module entries (such as `stitch`) so RBAC route
 * lookups, command-menu indexing, and breadcrumbs always evaluate real domain
 * module permissions rather than unguarded shadow routes.
 */
export function filterDomainModules<T extends { manifest: { id: string } }>(
  modules: T[],
): T[] {
  return modules.filter((m) => m.manifest.id !== "stitch");
}

/**
 * Resolves a route's owning module and permission from real domain modules
 * only (never shadow `stitch` routes that omit permission metadata).
 */
export function resolveDomainRouteMeta(
  modules: Array<{
    manifest: { id: string };
    routes?: Array<{
      viewId: string;
      path?: string;
      label: string;
      module?: string;
      permission?: string | string[];
    }>;
  }>,
  viewId: string,
): { label: string; moduleId: string; permission?: string | string[] } | undefined {
  for (const m of filterDomainModules(modules)) {
    const route = (m.routes ?? []).find((r) => r.viewId === viewId || r.path === viewId);
    if (route) {
      return {
        label: route.label,
        moduleId: route.module ?? m.manifest.id,
        permission: route.permission,
      };
    }
  }
  return undefined;
}


