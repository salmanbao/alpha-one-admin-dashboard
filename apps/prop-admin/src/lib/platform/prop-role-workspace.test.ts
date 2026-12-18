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

