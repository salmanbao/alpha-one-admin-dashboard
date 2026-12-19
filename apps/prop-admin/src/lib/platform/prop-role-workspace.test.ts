import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { AuthUser, NavigationItem } from "./types";
import {
  PROP_ROLE_PROFILES,
  resolvePropRoleId,
  getPropRoleWorkspaceProfile,
  getDefaultDeskRoleForUser,
  getOverviewRoleCapabilities,
  filterSidebarNavForRole,
  shouldRedirectOnRoleSwitch,
} from "./prop-role-workspace";

function makeUser(role: string, permissions: string[]): AuthUser {
  return {
    id: `u-${role}`,
    tenantId: "tenant-alpha",
    name: `Test ${role}`,
    email: `${role}@firm.io`,
    initials: "TU",
    roles: [role],
    permissions,
    application: "prop-admin",
    lastActiveAt: "2026-01-01T00:00:00.000Z",
  };
}

test("every quickTask viewId across all 5 prop firm role profiles resolves in view-router.tsx", () => {
  const routerSrc = fs.readFileSync(
    path.resolve(process.cwd(), "apps/prop-admin/src/lib/platform/view-router.tsx"),
    "utf8",
  );
  const registered = new Set(
    [...routerSrc.matchAll(/^\s*"([^"]+)":\s*dynamic\(/gm)].map((m) => m[1]),
  );

  for (const profile of Object.values(PROP_ROLE_PROFILES)) {
    assert.ok(profile.quickTasks.length >= 3, `${profile.id} should define at least 3 quick tasks`);
    for (const task of profile.quickTasks) {
      const cleanId = task.viewId.split("?")[0];
      assert.ok(
        registered.has(cleanId),
        `Expected viewId "${cleanId}" from ${profile.id} quickTasks to exist in view-router.tsx`,
      );
    }
  }
});

test("resolvePropRoleId and getDefaultDeskRoleForUser map all 5 firm roles accurately", () => {
  assert.equal(resolvePropRoleId("risk-manager"), "risk-manager");
  assert.equal(resolvePropRoleId("unknown-role"), "prop-admin");
  assert.equal(getDefaultDeskRoleForUser(makeUser("prop-admin", ["*"])), "ceo");
  assert.equal(getDefaultDeskRoleForUser(makeUser("risk-manager", ["risk.read"])), "risk");
  assert.equal(getDefaultDeskRoleForUser(makeUser("finance-manager", ["payout.approve"])), "finance");
  assert.equal(getDefaultDeskRoleForUser(makeUser("support-agent", ["support.read"])), "support");
  assert.equal(getDefaultDeskRoleForUser(makeUser("marketing-manager", ["marketing.read"])), "growth");
  assert.equal(getPropRoleWorkspaceProfile("support-agent").canSwitchAllDesks, false);
  assert.equal(getPropRoleWorkspaceProfile("prop-admin").canSwitchAllDesks, true);
});

test("getOverviewRoleCapabilities gates executive, emergency, payout, and risk panels by role & permissions", () => {
  const modules = ["trading", "risk", "payouts", "support", "marketing", "settings"];

  const adminCaps = getOverviewRoleCapabilities(
    makeUser("prop-admin", ["settings.manage", "risk.read", "risk.configure", "breach.read", "payout.read", "payout.approve", "account.read"]),
    modules,
  );
  assert.equal(adminCaps.canSeeGoLiveChecklist, true);
  assert.equal(adminCaps.canUseEmergencyDeskControls, true);
  assert.equal(adminCaps.canSeeRecentPayouts, true);
  assert.equal(adminCaps.canSeeRiskAlerts, true);

  const supportCaps = getOverviewRoleCapabilities(
    makeUser("support-agent", ["support.read", "support.configure", "trader.read", "account.read"]),
    modules,
  );
  assert.equal(supportCaps.canSeeGoLiveChecklist, false);
  assert.equal(supportCaps.canSeeLiquidityDesk, false);
  assert.equal(supportCaps.canUseEmergencyDeskControls, false);
  assert.equal(supportCaps.canSeeRecentPayouts, false);
  assert.equal(supportCaps.canSeeRiskAlerts, false);

  const financeCaps = getOverviewRoleCapabilities(
    makeUser("finance-manager", ["payout.read", "payout.approve", "accounting.read", "account.read"]),
    modules,
  );
  assert.equal(financeCaps.canSeeGoLiveChecklist, false);
  assert.equal(financeCaps.canSeeLiquidityDesk, true);
  assert.equal(financeCaps.canUseEmergencyDeskControls, false);
  assert.equal(financeCaps.canSeeRecentPayouts, true);
  assert.equal(financeCaps.canSeeRiskAlerts, false);

  const marketingCaps = getOverviewRoleCapabilities(
    makeUser("marketing-manager", ["marketing.read", "affiliate.read", "analytics.read", "trader.read"]),
    modules,
  );
  assert.equal(marketingCaps.canSeeGoLiveChecklist, false);
  assert.equal(marketingCaps.canSeeLiquidityDesk, false);
  assert.equal(marketingCaps.canSeeRecentPayouts, false);
  assert.equal(marketingCaps.canSeeRiskAlerts, false);
});

test("filterSidebarNavForRole trims Prop Admin in focused mode, preserves active view, and supports search", () => {
  const nav: NavigationItem[] = [
    { id: "trading", label: "Trading", href: "trading", children: [{ id: "t.traders", label: "Traders", href: "trading-traders" }] },
    { id: "battle-arena", label: "Battle Arena", href: "battle-arena" },
    { id: "payouts", label: "Payouts", href: "payouts", children: [{ id: "p.pending", label: "Pending Approval", href: "payouts-pending" }] },
  ];

  // Focused mode hides non-core modules like battle-arena when not active
  const focused = filterSidebarNavForRole({
    items: nav,
    roleSlug: "prop-admin",
    activeView: "trading-traders",
    query: "",
    focusedMode: true,
  });
  assert.deepEqual(focused.map((i) => i.id), ["trading", "payouts"]);

  // Active route is ALWAYS preserved even in focused mode
  const focusedActive = filterSidebarNavForRole({
    items: nav,
    roleSlug: "prop-admin",
    activeView: "battle-arena",
    query: "",
    focusedMode: true,
  });
  assert.deepEqual(focusedActive.map((i) => i.id), ["trading", "battle-arena", "payouts"]);

  // Search filters across all items and trims unmatched children
  const searched = filterSidebarNavForRole({
    items: nav,
    roleSlug: "prop-admin",
    activeView: "overview",
    query: "pending",
    focusedMode: true,
  });
  assert.deepEqual(searched.map((i) => i.id), ["payouts"]);
  assert.equal(searched[0].children?.length, 1);
});

test("shouldRedirectOnRoleSwitch prevents sub-roles from landing on unauthorized or disabled routes", () => {
  const supportUser = makeUser("support-agent", ["support.read", "trader.read", "account.read"]);

  // Unauthorized permission
  assert.equal(
    shouldRedirectOnRoleSwitch(
      "payouts-pending",
      supportUser,
      ["trading", "support", "payouts"],
      "tenant-alpha",
      { viewId: "payouts-pending", module: "payouts", permission: "payout.approve" },
    ),
    true,
  );

  // Disabled module
  assert.equal(
    shouldRedirectOnRoleSwitch(
      "support-tickets",
      supportUser,
      ["trading"],
      "tenant-beta",
      { viewId: "support-tickets", module: "support", permission: "support.read" },
    ),
    true,
  );

  // Authorized and enabled stays put
  assert.equal(
    shouldRedirectOnRoleSwitch(
      "trading-traders",
      supportUser,
      ["trading", "support"],
      "tenant-alpha",
      { viewId: "trading-traders", module: "trading", permission: "trader.read" },
    ),
    false,
  );

  // Overview never redirects
  assert.equal(
    shouldRedirectOnRoleSwitch("overview", supportUser, ["trading"], "tenant-alpha"),
    false,
  );
});

test("canAccessSearchCategory and getRoleSearchPlaceholder prevent unauthorized search leaks", async () => {
  const mod = await import("./prop-role-workspace");
  const allModules = [
    "trading",
    "challenges",
    "risk",
    "payouts",
    "affiliates",
    "accounting",
    "support",
    "kyc",
    "settings",
    "audit",
    "ai",
  ];

  const support = makeUser("support-agent", ["support.read", "trader.read", "account.read"]);
  assert.equal(mod.canAccessSearchCategory(support, allModules, "traders"), true);
  assert.equal(mod.canAccessSearchCategory(support, allModules, "accounts"), true);
  assert.equal(mod.canAccessSearchCategory(support, allModules, "tickets"), true);
  assert.equal(mod.canAccessSearchCategory(support, allModules, "payouts"), false);
  assert.equal(mod.canAccessSearchCategory(support, allModules, "settings"), false);
  assert.equal(mod.canAccessSearchCategory(support, allModules, "audit"), false);
  assert.equal(mod.canAccessSearchCategory(support, allModules, "kyc"), false);
  assert.equal(
    mod.getRoleSearchPlaceholder(support, allModules),
    "Search traders, accounts, support tickets…",
  );

  const finance = makeUser("finance-manager", ["payout.read", "payout.approve", "accounting.read", "trader.read"]);
  assert.equal(mod.canAccessSearchCategory(finance, allModules, "payouts"), true);
  assert.equal(mod.canAccessSearchCategory(finance, allModules, "transactions"), true);
  assert.equal(mod.canAccessSearchCategory(finance, allModules, "settings"), false);
  assert.equal(mod.canAccessSearchCategory(finance, allModules, "tickets"), false);
  assert.match(mod.getRoleSearchPlaceholder(finance, allModules), /payouts/);
  assert.doesNotMatch(mod.getRoleSearchPlaceholder(finance, allModules), /settings/);
});

test("isActivityItemAllowedForUser filters live feed events by role permissions and enabled modules", async () => {
  const mod = await import("./prop-role-workspace");
  const modules = ["trading", "risk", "payouts", "kyc", "support", "settings", "marketing", "affiliates"];

  const support = makeUser("support-agent", ["support.read", "trader.read", "account.read"]);
  assert.equal(mod.isActivityItemAllowedForUser(support, modules, "support"), true);
  assert.equal(mod.isActivityItemAllowedForUser(support, modules, "trading"), true);
  assert.equal(mod.isActivityItemAllowedForUser(support, modules, "payouts"), false);
  assert.equal(mod.isActivityItemAllowedForUser(support, modules, "risk"), false);
  assert.equal(mod.isActivityItemAllowedForUser(support, modules, "settings"), false);

  const risk = makeUser("risk-manager", ["risk.read", "breach.read", "payout.read", "trader.read"]);
  assert.equal(mod.isActivityItemAllowedForUser(risk, modules, "risk"), true);
  assert.equal(mod.isActivityItemAllowedForUser(risk, modules, "payouts"), true);
  assert.equal(mod.isActivityItemAllowedForUser(risk, modules, "settings"), false);

  // Disabled module is always blocked even if user has permission
  assert.equal(mod.isActivityItemAllowedForUser(risk, ["trading"], "risk"), false);
});

test("getCopilotDeskFocusForRole aligns default AI copilot lens to each operator role", async () => {
  const mod = await import("./prop-role-workspace");
  assert.equal(mod.getCopilotDeskFocusForRole("prop-admin"), "all");
  assert.equal(mod.getCopilotDeskFocusForRole("risk-manager"), "risk");
  assert.equal(mod.getCopilotDeskFocusForRole("finance-manager"), "payouts");
  assert.equal(mod.getCopilotDeskFocusForRole("marketing-manager"), "growth");
  assert.equal(mod.getCopilotDeskFocusForRole("support-agent"), "growth");
});

test("isNotificationAllowedForUser and getInboxCategoriesForUser prevent cross-role inbox leaks", async () => {
  const mod = await import("./prop-role-workspace");
  const allModules = ["trading", "risk", "payouts", "kyc", "support", "settings", "marketing", "affiliates"];

  const admin = makeUser("prop-admin", ["*"]);
  const risk = makeUser("risk-manager", ["risk.read", "breach.read", "payout.read", "trader.read"]);
  const finance = makeUser("finance-manager", ["payout.read", "payout.approve", "accounting.read"]);
  const support = makeUser("support-agent", ["support.read", "trader.read", "account.read"]);
  const marketing = makeUser("marketing-manager", ["marketing.read", "affiliate.read", "analytics.read"]);

  // Category classification
  assert.equal(mod.classifyPropNotificationCategory({ module: "support", title: "Urgent ticket" }), "support");
  assert.equal(mod.classifyPropNotificationCategory({ module: "risk", title: "Daily drawdown alert" }), "risk");
  assert.equal(mod.classifyPropNotificationCategory({ module: "payouts", title: "Withdrawal requested" }), "payouts");
  assert.equal(mod.classifyPropNotificationCategory({ module: "kyc", title: "KYC document submitted" }), "kyc");
  assert.equal(mod.classifyPropNotificationCategory({ module: "platform", title: "Scheduled maintenance" }), "system");

  // Support Agent sees support & system only — never risk, payouts, kyc, or settings
  assert.equal(mod.isNotificationAllowedForUser(support, allModules, { module: "support", title: "Urgent ticket" }), true);
  assert.equal(mod.isNotificationAllowedForUser(support, allModules, { module: "platform", title: "Maintenance" }), true);
  assert.equal(mod.isNotificationAllowedForUser(support, allModules, { module: "risk", title: "Daily drawdown" }), false);
  assert.equal(mod.isNotificationAllowedForUser(support, allModules, { module: "payouts", title: "Payout requested" }), false);
  assert.equal(mod.isNotificationAllowedForUser(support, allModules, { module: "kyc", title: "KYC hold" }), false);
  assert.equal(mod.isNotificationAllowedForUser(support, allModules, { module: "settings", title: "Webhook rotated" }), false);
  // Title-based fallback also blocks unscoped payout/risk alerts for support
  assert.equal(mod.isNotificationAllowedForUser(support, allModules, { title: "Payout hold triggered" }), false);

  // Role-tailored inbox tabs
  assert.deepEqual(
    mod.getInboxCategoriesForUser(admin, allModules).map((t) => t.id),
    ["all", "risk", "payouts", "kyc", "support", "system"],
  );
  assert.deepEqual(
    mod.getInboxCategoriesForUser(risk, allModules).map((t) => t.id),
    ["all", "risk", "payouts", "system"],
  );
  assert.deepEqual(
    mod.getInboxCategoriesForUser(finance, allModules).map((t) => t.id),
    ["all", "payouts", "system"],
  );
  assert.deepEqual(
    mod.getInboxCategoriesForUser(support, allModules).map((t) => t.id),
    ["all", "support", "system"],
  );
  assert.deepEqual(
    mod.getInboxCategoriesForUser(marketing, allModules).map((t) => t.id),
    ["all", "system"],
  );

  // Description accurately reflects role's streams
  assert.match(mod.getInboxDescriptionForUser(support, allModules), /support tickets/i);
  assert.doesNotMatch(mod.getInboxDescriptionForUser(support, allModules), /payout|kyc|risk/i);
  assert.match(mod.getInboxDescriptionForUser(marketing, allModules), /relevant to your role/i);
});

test("summarizePermissionsByDomain translates raw RBAC keys into plain-English domain access levels", async () => {
  const mod = await import("./prop-role-workspace");

  // Wildcard Firm Admin
  const adminSummary = mod.summarizePermissionsByDomain(["*"]);
  assert.equal(adminSummary.length, 1);
  assert.equal(adminSummary[0].accessLevel, "Full access");

  // Support Agent: Support Desk = View & manage, Trading & Accounts = View only
  const supportSummary = mod.summarizePermissionsByDomain([
    "support.read",
    "support.configure",
    "trader.read",
    "account.read",
  ]);
  const supportDesk = supportSummary.find((s) => s.id === "support");
  const trading = supportSummary.find((s) => s.id === "trading");
  assert.ok(supportDesk);
  assert.equal(supportDesk.accessLevel, "View & manage");
  assert.ok(trading);
  assert.equal(trading.accessLevel, "View only");
  assert.equal(supportSummary.find((s) => s.id === "payouts"), undefined);

  // Finance Manager: Payouts = View & manage, Accounting = View only
  const financeSummary = mod.summarizePermissionsByDomain([
    "payout.read",
    "payout.approve",
    "accounting.read",
  ]);
  assert.equal(financeSummary.find((s) => s.id === "payouts")?.accessLevel, "View & manage");
  assert.equal(financeSummary.find((s) => s.id === "accounting")?.accessLevel, "View only");
});

test("formatPermissionRequirement translates internal RBAC slugs into plain-English labels", async () => {
  const mod = await import("./prop-role-workspace");
  assert.equal(mod.formatPermissionRequirement("payout.approve"), "Requires Payout Approval access");
  assert.equal(mod.formatPermissionRequirement("risk.configure"), "Requires Risk Rule Configuration access");
  assert.equal(mod.formatPermissionRequirement("challenge.update"), "Requires Challenge Management access");
  assert.equal(mod.formatPermissionRequirement("kyc.approve"), "Requires KYC & Compliance Approval access");
  assert.equal(mod.formatPermissionRequirement("compliance.aml.approve"), "Requires AML Sign-Off (MLRO) access");
  assert.equal(mod.formatPermissionRequirement("custom.feature_edit"), "Requires Custom Feature Edit access");
  assert.doesNotMatch(mod.formatPermissionRequirement("payout.approve"), /\./);
});

test("getOverviewRoleCapabilities strictly separates Close-Only from Checkout Pause for Risk Manager", () => {
  const modules = ["trading", "risk", "payouts", "settings"];

  const riskCaps = getOverviewRoleCapabilities(
    makeUser("risk-manager", ["risk.read", "risk.configure", "breach.read", "payout.read", "account.read"]),
    modules,
  );
  assert.equal(riskCaps.canUseCloseOnly, true);
  assert.equal(riskCaps.canPauseCheckout, false);
  assert.equal(riskCaps.canUseEmergencyDeskControls, true);

  const adminCaps = getOverviewRoleCapabilities(makeUser("prop-admin", ["*"]), modules);
  assert.equal(adminCaps.canUseCloseOnly, true);
  assert.equal(adminCaps.canPauseCheckout, true);
  assert.equal(adminCaps.canSeeGoLiveChecklist, true);
  assert.equal(adminCaps.canSeeRecentPayouts, true);
  assert.equal(adminCaps.canSeeRiskAlerts, true);
});

test("groupSidebarNavItems organizes top-level modules into clear operational groups and drops empty groups", async () => {
  const mod = await import("./prop-role-workspace");
  const nav: NavigationItem[] = [
    { id: "trading", label: "Trading" },
    { id: "risk", label: "Risk" },
    { id: "payouts", label: "Payouts" },
    { id: "settings", label: "Settings" },
    { id: "pendings", label: "Pending Tasks" },
  ];

  const grouped = mod.groupSidebarNavItems(nav);
  assert.deepEqual(
    grouped.map((g) => g.id),
    ["operations", "risk-finance", "growth-admin"],
  );
  assert.deepEqual(grouped[0].items.map((i) => i.id), ["trading", "pendings"]);
  assert.deepEqual(grouped[1].items.map((i) => i.id), ["risk", "payouts"]);
  assert.deepEqual(grouped[2].items.map((i) => i.id), ["settings"]);

  // Single-domain sub-role (e.g. Support Agent) yields just 1 group
  const supportOnly = mod.groupSidebarNavItems([
    { id: "support", label: "Support" },
    { id: "trading", label: "Trading" },
  ]);
  assert.equal(supportOnly.length, 1);
  assert.equal(supportOnly[0].id, "operations");
});

test("getSwitchablePropAdminUsers isolates prop-admin accounts and puts active firm team first", async () => {
  const mod = await import("./prop-role-workspace");
  const list: AuthUser[] = [
    { ...makeUser("support-agent", ["support.read"]), id: "a-sup", tenantId: "tenant-alpha" },
    { ...makeUser("prop-admin", ["*"]), id: "b-adm", tenantId: "tenant-beta" },
    { ...makeUser("prop-admin", ["*"]), id: "a-adm", tenantId: "tenant-alpha" },
    { ...makeUser("risk-manager", ["risk.read"]), id: "a-rsk", tenantId: "tenant-alpha" },
    { ...makeUser("trader", ["trader.read"]), id: "t-1", tenantId: "tenant-alpha", application: "trader" },
  ];

  const grouped = mod.getSwitchablePropAdminUsers(list, "tenant-alpha");
  assert.equal(grouped.totalCount, 4);
  assert.deepEqual(
    grouped.currentFirmUsers.map((u) => u.id),
    ["a-adm", "a-rsk", "a-sup"],
  );
  assert.deepEqual(
    grouped.otherFirmUsers.map((u) => u.id),
    ["b-adm"],
  );
});

test("prioritizeOverviewKpis orders metrics by active role priorities", async () => {
  const mod = await import("./prop-role-workspace");
  const kpis = [
    { moduleId: "trading", label: "Active Traders" },
    { moduleId: "support", label: "Open Tickets" },
    { moduleId: "risk", label: "Open Breaches" },
    { moduleId: "payouts", label: "Pending Payouts" },
    { moduleId: "analytics", label: "Revenue" },
  ];

  assert.equal(mod.prioritizeOverviewKpis(kpis, "support-agent")[0].moduleId, "support");
  assert.equal(mod.prioritizeOverviewKpis(kpis, "risk-manager")[0].moduleId, "risk");
  assert.equal(mod.prioritizeOverviewKpis(kpis, "finance-manager")[0].moduleId, "payouts");
  assert.equal(mod.prioritizeOverviewKpis(kpis, "marketing-manager")[0].moduleId, "analytics");
});

test("resolvePayoutDestinationForUser prevents read-only payout roles from hitting approval queue", async () => {
  const mod = await import("./prop-role-workspace");
  const risk = makeUser("risk-manager", ["risk.read", "payout.read"]);
  const finance = makeUser("finance-manager", ["payout.read", "payout.approve"]);
  const admin = makeUser("prop-admin", ["*"]);

  assert.deepEqual(mod.resolvePayoutDestinationForUser(risk), {
    viewId: "payouts",
    label: "View payouts",
  });
  assert.deepEqual(mod.resolvePayoutDestinationForUser(finance), {
    viewId: "payouts-pending",
    label: "Review payouts",
  });
  assert.deepEqual(mod.resolvePayoutDestinationForUser(admin), {
    viewId: "payouts-pending",
    label: "Review payouts",
  });
});

test("getRepresentativeRolePersonas excludes non-prop-admin accounts and deduplicates by firm role", async () => {
  const mod = await import("./prop-role-workspace");
  const list: AuthUser[] = [
    { ...makeUser("super-admin", ["*"]), id: "plat-1", tenantId: "platform", application: "super-admin" },
    { ...makeUser("trader", ["trader.read"]), id: "trd-1", tenantId: "tenant-alpha", application: "trader" },
    { ...makeUser("risk-manager", ["risk.read"]), id: "beta-risk", tenantId: "tenant-beta" },
    { ...makeUser("risk-manager", ["risk.read"]), id: "alpha-risk", tenantId: "tenant-alpha" },
    { ...makeUser("finance-manager", ["payout.approve"]), id: "beta-fin", tenantId: "tenant-beta" },
    { ...makeUser("prop-admin", ["*"]), id: "alpha-admin", tenantId: "tenant-alpha" },
    { ...makeUser("support-agent", ["support.read"]), id: "alpha-sup", tenantId: "tenant-alpha" },
  ];

  const personas = mod.getRepresentativeRolePersonas(list, "tenant-alpha");
  assert.deepEqual(
    personas.map((u) => u.id),
    ["alpha-admin", "alpha-risk", "beta-fin", "alpha-sup"],
  );
  assert.equal(personas.every((u) => u.application === "prop-admin"), true);
});

test("getTradingRoleCapabilities strictly gates audit, trader writes, exports, account writes, and position interventions per role", async () => {
  const mod = await import("./prop-role-workspace");

  const admin = mod.getTradingRoleCapabilities(makeUser("prop-admin", ["*"]));
  assert.equal(admin.canReadAudit, true);
  assert.equal(admin.canManageInfra, true);
  assert.equal(admin.canManageTraders, true);
  assert.equal(admin.canMessageTraders, true);
  assert.equal(admin.canImportTraders, true);
  assert.equal(admin.canExportTraders, true);
  assert.equal(admin.canImpersonateTrader, true);
  assert.equal(admin.canWriteAccounts, true);
  assert.equal(admin.canIntervenePositions, true);

  const risk = mod.getTradingRoleCapabilities(
    makeUser("risk-manager", ["risk.read", "risk.configure", "trader.read", "trader.export", "account.read"]),
  );
  assert.equal(risk.canReadAudit, false);
  assert.equal(risk.canManageInfra, true);
  assert.equal(risk.canManageTraders, false);
  assert.equal(risk.canImportTraders, false);
  assert.equal(risk.canExportTraders, true);
  assert.equal(risk.canImpersonateTrader, false);
  assert.equal(risk.canWriteAccounts, false);
  assert.equal(risk.canIntervenePositions, true);
  assert.equal(risk.canNotifyTraderFromPosition, true);

  const finance = mod.getTradingRoleCapabilities(
    makeUser("finance-manager", ["payout.read", "payout.approve", "trader.read", "trader.export", "account.read"]),
  );
  assert.equal(finance.canReadAudit, false);
  assert.equal(finance.canManageInfra, false);
  assert.equal(finance.canManageTraders, false);
  assert.equal(finance.canMessageTraders, false);
  assert.equal(finance.canExportTraders, true);
  assert.equal(finance.canWriteAccounts, false);
  assert.equal(finance.canIntervenePositions, false);
  assert.equal(finance.canNotifyTraderFromPosition, false);

  const marketing = mod.getTradingRoleCapabilities(
    makeUser("marketing-manager", ["marketing.read", "affiliate.read", "trader.read", "trader.export"]),
  );
  assert.equal(marketing.canInspectAccounts, false);
  assert.equal(marketing.canManageInfra, false);
  assert.equal(marketing.canManageTraders, false);
  assert.equal(marketing.canExportTraders, true);
  assert.equal(marketing.canIntervenePositions, false);

  const support = mod.getTradingRoleCapabilities(
    makeUser("support-agent", ["support.read", "support.configure", "trader.read", "account.read"]),
  );
  assert.equal(support.canReadAudit, false);
  assert.equal(support.canManageInfra, false);
  assert.equal(support.canManageTraders, false);
  assert.equal(support.canMessageTraders, true);
  assert.equal(support.canImportTraders, false);
  assert.equal(support.canExportTraders, false);
  assert.equal(support.canExportAccounts, false);
  assert.equal(support.canImpersonateTrader, false);
  assert.equal(support.canWriteAccounts, false);
  assert.equal(support.canIntervenePositions, false);
  assert.equal(support.canNotifyTraderFromPosition, true);
});

test("getRiskRoleCapabilities restricts risk case mutations and breach resolution strictly to risk.configure", async () => {
  const mod = await import("./prop-role-workspace");

  const admin = mod.getRiskRoleCapabilities(makeUser("prop-admin", ["*"]));
  assert.equal(admin.canConfigureRisk, true);
  assert.equal(admin.canManageRiskCases, true);
  assert.equal(admin.canResolveBreaches, true);
  assert.equal(admin.canInspectTraders, true);

  const risk = mod.getRiskRoleCapabilities(
    makeUser("risk-manager", ["risk.read", "risk.configure", "breach.read", "trader.read"]),
  );
  assert.equal(risk.canConfigureRisk, true);
  assert.equal(risk.canManageRiskCases, true);
  assert.equal(risk.canResolveBreaches, true);

  const readOnlyObserver = mod.getRiskRoleCapabilities(
    makeUser("support-agent", ["breach.read", "trader.read"]),
  );
  assert.equal(readOnlyObserver.canConfigureRisk, false);
  assert.equal(readOnlyObserver.canManageRiskCases, false);
  assert.equal(readOnlyObserver.canResolveBreaches, false);
  assert.equal(readOnlyObserver.canInspectTraders, true);

  const finance = mod.getRiskRoleCapabilities(
    makeUser("finance-manager", ["payout.read", "payout.approve"]),
  );
  assert.equal(finance.canManageRiskCases, false);
  assert.equal(finance.canInspectTraders, false);
});

test("getSupportRoleCapabilities gates ticket mutations, macros, appeals handoff, and knowledge base writes", async () => {
  const mod = await import("./prop-role-workspace");

  const admin = mod.getSupportRoleCapabilities(makeUser("prop-admin", ["*"]));
  assert.equal(admin.canCreateTicket, true);
  assert.equal(admin.canManageTickets, true);
  assert.equal(admin.canManageMacros, true);
  assert.equal(admin.canEscalateToAppeal, true);
  assert.equal(admin.canManageKnowledgeBase, true);

  const support = mod.getSupportRoleCapabilities(
    makeUser("support-agent", ["support.read", "support.configure", "trader.read"]),
  );
  assert.equal(support.canCreateTicket, true);
  assert.equal(support.canManageTickets, true);
  assert.equal(support.canManageMacros, true);
  assert.equal(support.canEscalateToAppeal, true);
  assert.equal(support.canManageKnowledgeBase, true);

  const readOnlySupport = mod.getSupportRoleCapabilities(
    makeUser("finance-manager", ["support.read"]),
  );
  assert.equal(readOnlySupport.canCreateTicket, true);
  assert.equal(readOnlySupport.canManageTickets, false);
  assert.equal(readOnlySupport.canManageMacros, false);
  assert.equal(readOnlySupport.canEscalateToAppeal, false);
  assert.equal(readOnlySupport.canManageKnowledgeBase, false);

  const marketing = mod.getSupportRoleCapabilities(
    makeUser("marketing-manager", ["marketing.read"]),
  );
  assert.equal(marketing.canCreateTicket, false);
  assert.equal(marketing.canManageTickets, false);
  assert.equal(marketing.canManageKnowledgeBase, false);
});

test("getKycRoleCapabilities gates KYC decisions, compliance lists, and exports across firm roles", async () => {
  const mod = await import("./prop-role-workspace");

  const admin = mod.getKycRoleCapabilities(makeUser("prop-admin", ["*"]));
  assert.equal(admin.canApproveKyc, true);
  assert.equal(admin.canManageComplianceLists, true);
  assert.equal(admin.canExportKyc, true);

  const riskApprover = mod.getKycRoleCapabilities(
    makeUser("risk-manager", ["kyc.read", "kyc.approve", "risk.configure"]),
  );
  assert.equal(riskApprover.canApproveKyc, true);
  assert.equal(riskApprover.canManageComplianceLists, true);
  assert.equal(riskApprover.canExportKyc, true);

  const readOnlyObserver = mod.getKycRoleCapabilities(
    makeUser("support-agent", ["kyc.read", "support.read"]),
  );
  assert.equal(readOnlyObserver.canApproveKyc, false);
  assert.equal(readOnlyObserver.canManageComplianceLists, false);
  assert.equal(readOnlyObserver.canExportKyc, false);

  const auditor = mod.getKycRoleCapabilities(
    makeUser("finance-manager", ["kyc.read", "audit.read"]),
  );
  assert.equal(auditor.canApproveKyc, false);
  assert.equal(auditor.canManageComplianceLists, false);
  assert.equal(auditor.canExportKyc, true);

  const marketing = mod.getKycRoleCapabilities(
    makeUser("marketing-manager", ["marketing.read"]),
  );
  assert.equal(marketing.canApproveKyc, false);
  assert.equal(marketing.canManageComplianceLists, false);
  assert.equal(marketing.canExportKyc, false);
});

test("filterDomainModules and resolveDomainRouteMeta ignore unguarded stitch shadow routes", async () => {
  const mod = await import("./prop-role-workspace");
  const modules = [
    {
      manifest: { id: "stitch" },
      routes: [
        { viewId: "payout-detail", label: "Shadow Payout", permission: undefined },
        { viewId: "audit-siem", label: "Shadow SIEM", permission: undefined },
      ],
    },
    {
      manifest: { id: "payouts" },
      routes: [
        { viewId: "payout-detail", label: "Payout Detail", permission: "payout.read" },
      ],
    },
  ];

  assert.deepEqual(
    mod.filterDomainModules(modules).map((m) => m.manifest.id),
    ["payouts"],
  );
  assert.deepEqual(mod.resolveDomainRouteMeta(modules, "payout-detail"), {
    label: "Payout Detail",
    moduleId: "payouts",
    permission: "payout.read",
  });
  assert.equal(mod.resolveDomainRouteMeta(modules, "audit-siem"), undefined);
  assert.equal(
    mod.formatPermissionRequirement("marketing.leads.operate"),
    "Requires Lead Management access",
  );
});


