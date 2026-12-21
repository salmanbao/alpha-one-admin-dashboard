import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PLATFORM_SIX_PILLARS,
  ROLE_WORKSPACE_PROFILES,
  canAccessRouteView,
  classifyApprovalForOperator,
  collapseToSixPillars,
  describeRoleForSwitcher,
  filterEmergencyAuditEvents,
  filterNavGroupsForRole,
  getLoginRolePersonas,
  getRoleTaskCategories,
  getRoleWorkspaceProfile,
  mapGroupToPillar,
  resolvePlatformRoleId,
  resolveRoleProfileForStoredRole,
  shouldRedirectOnRoleSwitch,
  type PlatformRoleId,
} from "./role-workspace";
import type { NavigationItem } from "./types";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function readViewRegistryKeys(): Set<string> {
  const src = fs.readFileSync(path.join(ROOT, "lib/platform/view-router.tsx"), "utf8");
  const match = src.match(/export const viewRegistry[^=]*=\s*\{([\s\S]*?)\n\};/);
  assert.ok(match, "viewRegistry block not found");
  const keys = new Set<string>();
  for (const line of match[1].split("\n")) {
    const m = line.match(/^\s*(?:"([a-z0-9-]+)"|([a-z0-9-]+)):\s*dynamic\(/i);
    if (m) keys.add(m[1] ?? m[2]);
  }
  return keys;
}

test("every viewId referenced across all 6 role workspace profiles resolves in viewRegistry", () => {
  const registryKeys = readViewRegistryKeys();
  const allRoleIds = Object.keys(ROLE_WORKSPACE_PROFILES) as PlatformRoleId[];
  assert.equal(allRoleIds.length, 6);

  for (const roleId of allRoleIds) {
    const profile = ROLE_WORKSPACE_PROFILES[roleId];
    assert.ok(
      registryKeys.has(profile.primaryAction.viewId),
      `[${roleId}] primaryAction.viewId "${profile.primaryAction.viewId}" missing from viewRegistry`,
    );
    if (profile.secondaryAction.viewId) {
      assert.ok(
        registryKeys.has(profile.secondaryAction.viewId),
        `[${roleId}] secondaryAction.viewId "${profile.secondaryAction.viewId}" missing from viewRegistry`,
      );
    }
    assert.equal(profile.shortcuts.length, 4, `[${roleId}] should define exactly 4 workspace shortcuts`);
    for (const sc of profile.shortcuts) {
      assert.ok(
        registryKeys.has(sc.viewId),
        `[${roleId}] shortcut "${sc.viewId}" missing from viewRegistry`,
      );
    }
    for (const v of profile.essentialViews) {
      assert.ok(
        registryKeys.has(v),
        `[${roleId}] essentialView "${v}" missing from viewRegistry`,
      );
    }
    for (const v of profile.roleRelevantViews ?? []) {
      assert.ok(
        registryKeys.has(v),
        `[${roleId}] roleRelevantView "${v}" missing from viewRegistry`,
      );
    }
  }
});

test("resolvePlatformRoleId and getRoleWorkspaceProfile resolve known roles and fall back safely", () => {
  assert.equal(resolvePlatformRoleId({ roles: ["billing-admin"] }), "billing-admin");
  assert.equal(resolvePlatformRoleId({ roles: ["audit-reviewer"] }), "audit-reviewer");
  assert.equal(resolvePlatformRoleId({ roles: ["unknown-role"] }), "super-admin");
  assert.equal(resolvePlatformRoleId(null), "super-admin");

  const billing = getRoleWorkspaceProfile({ roles: ["billing-admin"] });
  assert.equal(billing.headline, "Treasury & Billing Desk");
  assert.equal(
    describeRoleForSwitcher("audit-reviewer"),
    "Read-only review · Read-Only Audit",
  );
});

test("filterNavGroupsForRole trims Super Admin in focused mode, scopes sub-roles, and preserves active route + search", () => {
  const sampleGroups = [
    {
      label: "Command Center",
      items: [
        { id: "1", label: "Overview", href: "super-overview" },
        { id: "2", label: "Approval Center", href: "approval-center" },
        { id: "3", label: "Public Status Publisher", href: "public-status-publisher" },
      ] as NavigationItem[],
    },
    {
      label: "Treasury, Billing & Payouts",
      items: [
        { id: "4", label: "Billing & Invoices", href: "platform-billing" },
        { id: "5", label: "Payout Operations", href: "payout-operations" },
      ] as NavigationItem[],
    },
    {
      label: "Trading Infra & Releases",
      items: [
        { id: "6", label: "Broker Sharding & Ranges", href: "broker-sharding" },
        { id: "7", label: "Mobile App Releases", href: "mobile-releases" },
      ] as NavigationItem[],
    },
  ];

  // Super Admin focused mode hides non-essential deep views unless active
  const superFocused = filterNavGroupsForRole(sampleGroups, "super-admin", "focused", "", "super-overview");
  assert.equal(superFocused.visibleCount, 4);
  assert.equal(superFocused.hiddenByFocusCount, 3);

  // Active deep view stays visible even in focused mode
  const superActiveDeep = filterNavGroupsForRole(sampleGroups, "super-admin", "focused", "", "mobile-releases");
  assert.ok(
    superActiveDeep.groups.some((g) => g.items.some((i) => i.href === "mobile-releases")),
    "Active route must stay visible in focused sidebar",
  );

  // Super Admin "all" mode shows everything
  const superAll = filterNavGroupsForRole(sampleGroups, "super-admin", "all", "");
  assert.equal(superAll.visibleCount, 7);
  assert.equal(superAll.hiddenByFocusCount, 0);

  // Billing Admin focused mode hides Trading Infra & Releases completely
  const billingFocused = filterNavGroupsForRole(sampleGroups, "billing-admin", "focused", "");
  assert.equal(
    billingFocused.groups.some((g) => g.label === "Trading Infra & Releases"),
    false,
  );
  assert.equal(billingFocused.visibleCount, 3); // Overview + Billing + Payout Ops

  // Inline search finds deep/advanced views even when in focused mode
  const searched = filterNavGroupsForRole(sampleGroups, "super-admin", "focused", "sharding");
  assert.equal(searched.visibleCount, 1);
  assert.equal(searched.groups[0].items[0].href, "broker-sharding");
});

test("shouldRedirectOnRoleSwitch protects operators from landing on unauthorized routes after switching roles", () => {
  assert.equal(shouldRedirectOnRoleSwitch(true, "platform-billing"), false);
  assert.equal(shouldRedirectOnRoleSwitch(false, "super-overview"), false);
  assert.equal(shouldRedirectOnRoleSwitch(false, "emergency-controls"), true);
});

test("classifyApprovalForOperator separates ready-for-me, awaiting-peer, and closed requests", () => {
  assert.equal(
    classifyApprovalForOperator(
      { status: "pending_approval", initiator: { id: "user-super-1" } },
      "user-super-2",
    ),
    "ready_for_me",
  );
  assert.equal(
    classifyApprovalForOperator(
      { status: "pending_approval", initiator: { id: "user-super-1" } },
      "user-super-1",
    ),
    "awaiting_peer",
  );
  assert.equal(
    classifyApprovalForOperator(
      { status: "executed", initiator: { id: "user-super-1" } },
      "user-super-2",
    ),
    "closed",
  );
});

test("getRoleTaskCategories scopes sub-roles while giving super-admin full visibility", () => {
  assert.equal(getRoleTaskCategories("super-admin"), null);
  assert.deepEqual(getRoleTaskCategories("billing-admin"), ["billing"]);
  assert.deepEqual(getRoleTaskCategories("security-officer"), ["approval", "security", "compliance"]);
  assert.deepEqual(getRoleTaskCategories("tenant-operator"), ["operations", "compliance"]);
  assert.deepEqual(getRoleTaskCategories("platform-support-agent"), ["operations"]);
});

test("resolveRoleProfileForStoredRole maps built-in and seeded platform roles and returns null for custom roles", () => {
  assert.equal(resolveRoleProfileForStoredRole("platform-admin")?.id, "super-admin");
  assert.equal(resolveRoleProfileForStoredRole("billing-admin")?.id, "billing-admin");
  assert.equal(resolveRoleProfileForStoredRole("security-officer")?.id, "security-officer");
  assert.equal(resolveRoleProfileForStoredRole("custom-regional-ops"), null);
});

test("canAccessRouteView matches route permissions cleanly", () => {
  const routes = [
    { viewId: "tenants" },
    { viewId: "emergency-controls", permission: "platform.emergency.manage" },
    { viewId: "payout-operations", permission: ["payout.read", "payout.*"] },
  ];
  const hasPerm = (p: string | string[]) => {
    const allowed = new Set(["payout.read"]);
    return Array.isArray(p) ? p.some((x) => allowed.has(x)) : allowed.has(p);
  };
  assert.equal(canAccessRouteView("tenants", routes, hasPerm), true);
  assert.equal(canAccessRouteView("emergency-controls", routes, hasPerm), false);
  assert.equal(canAccessRouteView("payout-operations", routes, hasPerm), true);
});

test("getLoginRolePersonas orders all platform roles cleanly and tags peer super admins", () => {
  const personas = getLoginRolePersonas([
    { id: "u-support", name: "Dana", email: "dana@pfaas.io", roles: ["platform-support-agent"], application: "super-admin" },
    { id: "u-prop", name: "Tenant Admin", email: "owner@firm.io", roles: ["prop-admin"], application: "prop-admin" },
    { id: "u-super-1", name: "Alex", email: "alex@pfaas.io", roles: ["super-admin"], application: "super-admin" },
    { id: "u-super-2", name: "Morgan", email: "morgan@pfaas.io", roles: ["super-admin"], application: "super-admin" },
    { id: "u-billing", name: "Sam", email: "sam@pfaas.io", roles: ["billing-admin"], application: "super-admin" },
    { id: "u-audit", name: "Lee", email: "lee@pfaas.io", roles: ["audit-reviewer"], application: "super-admin" },
  ]);

  assert.equal(personas.length, 5);
  assert.deepEqual(
    personas.map((p) => p.roleId),
    ["super-admin", "super-admin", "billing-admin", "audit-reviewer", "platform-support-agent"],
  );
  assert.equal(personas[0].isPeerSuperAdmin, false);
  assert.equal(personas[0].roleTitle, "Super Admin");
  assert.equal(personas[1].isPeerSuperAdmin, true);
  assert.equal(personas[1].roleTitle, "Super Admin (Peer)");
});

test("filterEmergencyAuditEvents isolates emergency control actions from general audit traffic", () => {
  const events = filterEmergencyAuditEvents([
    { action: "tenant.created", target: "tenant:apex", detail: "Provisioned Apex" },
    { action: "control.engaged", target: "control.relay_pause", detail: "Paused order relay" },
    { action: "approval.requested", target: "platform_halt", detail: "Requested Platform Halt" },
    { action: "config.changed", target: "flags", detail: "Engaged kill switch on live feed" },
  ]);

  assert.equal(events.length, 3);
  assert.deepEqual(
    events.map((e) => e.action),
    ["control.engaged", "approval.requested", "config.changed"],
  );
});

test("collapseToSixPillars consolidates 7+ manifest groups and legacy aliases into 6 ordered pillars without dropping items", () => {
  assert.equal(PLATFORM_SIX_PILLARS.length, 6);
  assert.equal(mapGroupToPillar("Fleet Risk & Compliance"), "Risk & Compliance");
  assert.equal(mapGroupToPillar("Treasury, Billing & Payouts"), "Treasury & Billing");
  assert.equal(mapGroupToPillar("Trading Infra & Releases"), "Trading Infrastructure");
  assert.equal(mapGroupToPillar("Platform Config & Ecosystem"), "Platform & Analytics");
  assert.equal(mapGroupToPillar("Analytics, Content & Docs"), "Platform & Analytics");

  const collapsed = collapseToSixPillars([
    { label: "Analytics, Content & Docs", items: [{ id: "a1", label: "Analytics", href: "platform-analytics" }] as NavigationItem[] },
    { label: "Command Center", items: [{ id: "c1", label: "Overview", href: "super-overview" }] as NavigationItem[] },
    { label: "Tenants & Channels", items: [{ id: "t1", label: "Tenants", href: "tenants" }] as NavigationItem[] },
    { label: "Fleet Risk & Compliance", items: [{ id: "r1", label: "Risk", href: "fleet-risk-exposure" }] as NavigationItem[] },
    { label: "Treasury, Billing & Payouts", items: [{ id: "b1", label: "Billing", href: "platform-billing" }] as NavigationItem[] },
    { label: "Trading Infra & Releases", items: [{ id: "i1", label: "Health", href: "system-health" }] as NavigationItem[] },
    { label: "Platform Config & Ecosystem", items: [{ id: "p1", label: "Modules", href: "module-catalog" }] as NavigationItem[] },
  ]);

  assert.deepEqual(
    collapsed.map((g) => g.label),
    [...PLATFORM_SIX_PILLARS],
  );
  const totalItems = collapsed.reduce((sum, g) => sum + g.items.length, 0);
  assert.equal(totalItems, 7);
  const platformAnalytics = collapsed.find((g) => g.label === "Platform & Analytics");
  assert.equal(platformAnalytics?.items.length, 2);
});
