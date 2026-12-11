import test from "node:test";
import assert from "node:assert/strict";
import {
  PROP_MODULE_RESOURCES,
  buildPropPermissionsPreset,
  togglePropModulePermission,
  setPropCategoryPermissions,
  normalizePropPermissions,
  computePropRoleCoverage,
  computePropEntitlementGaps,
  validatePropRoleInput,
  validateStaffInviteInput,
  canDeletePropRole,
  getEffectivePermissionsForStaff,
  mergePlatformRoles,
  syncAssignedUserCounts,
  type CustomRole,
  type StaffMember,
} from "./team-roles-store";

test("PROP_MODULE_RESOURCES covers all 12 prop firm modules across 4 categories", () => {
  assert.equal(PROP_MODULE_RESOURCES.length, 12);
  const categories = new Set(PROP_MODULE_RESOURCES.map((m) => m.category));
  assert.deepEqual(
    [...categories].sort(),
    ["compliance-ops", "core", "growth", "risk-finance"],
  );
});

test("buildPropPermissionsPreset produces accurate least-privilege presets", () => {
  const full = buildPropPermissionsPreset("full-rw");
  assert.equal(full.filter((p) => p.canRead).length, 12);
  assert.equal(full.filter((p) => p.canWrite).length, 12);

  const subAdmin = buildPropPermissionsPreset("sub-admin");
  assert.equal(subAdmin.filter((p) => p.canRead).length, 12);
  assert.equal(subAdmin.filter((p) => p.canWrite).length, 11);
  assert.equal(subAdmin.find((p) => p.moduleId === "settings")?.canWrite, false);

  const readOnly = buildPropPermissionsPreset("read-only");
  assert.equal(readOnly.filter((p) => p.canRead).length, 12);
  assert.equal(readOnly.filter((p) => p.canWrite).length, 0);

  const riskOps = buildPropPermissionsPreset("risk-ops");
  assert.equal(riskOps.find((p) => p.moduleId === "risk")?.canWrite, true);
  assert.equal(riskOps.find((p) => p.moduleId === "payouts")?.canWrite, false);
  assert.equal(riskOps.find((p) => p.moduleId === "payouts")?.canRead, true);
});

test("togglePropModulePermission enforces Read/Write dependency invariant", () => {
  const none = buildPropPermissionsPreset("none");

  // Enabling write must auto-enable read
  const withRiskWrite = togglePropModulePermission(none, "risk", "canWrite");
  const riskPerm = withRiskWrite.find((p) => p.moduleId === "risk")!;
  assert.equal(riskPerm.canRead, true);
  assert.equal(riskPerm.canWrite, true);

  // Disabling read must auto-disable write
  const afterDisableRead = togglePropModulePermission(withRiskWrite, "risk", "canRead");
  const riskCleared = afterDisableRead.find((p) => p.moduleId === "risk")!;
  assert.equal(riskCleared.canRead, false);
  assert.equal(riskCleared.canWrite, false);
});

test("setPropCategoryPermissions updates all modules in a category cleanly", () => {
  const none = buildPropPermissionsPreset("none");
  const withRiskFinanceRW = setPropCategoryPermissions(none, "risk-finance", "rw");
  const riskFinanceIds = PROP_MODULE_RESOURCES.filter((m) => m.category === "risk-finance").map(
    (m) => m.id,
  );

  for (const id of riskFinanceIds) {
    const p = withRiskFinanceRW.find((x) => x.moduleId === id)!;
    assert.equal(p.canRead, true);
    assert.equal(p.canWrite, true);
  }
  assert.equal(withRiskFinanceRW.find((x) => x.moduleId === "trading")?.canRead, false);

  const downgraded = setPropCategoryPermissions(withRiskFinanceRW, "risk-finance", "read");
  for (const id of riskFinanceIds) {
    const p = downgraded.find((x) => x.moduleId === id)!;
    assert.equal(p.canRead, true);
    assert.equal(p.canWrite, false);
  }
});

test("computePropEntitlementGaps flags role permissions on disabled tenant modules", () => {
  const fullRole = { permissions: buildPropPermissionsPreset("full-rw") };
  // Alpha Capital does not have affiliates, accounting, kyc, crm, or support enabled
  const alphaModules = [
    "ai-copilot",
    "trading",
    "challenges",
    "risk",
    "payouts",
    "economics",
    "battle-arena",
    "settings",
    "team-roles",
  ];
  const gaps = computePropEntitlementGaps(fullRole, alphaModules);
  const gapIds = gaps.map((g) => g.moduleId).sort();
  assert.deepEqual(gapIds, ["accounting", "affiliates", "crm", "kyc"]);
  assert.equal(gaps[0]?.grantedLevel, "R/W");
});

test("validatePropRoleInput enforces name, duplicate check, and minimum 1 Read permission", () => {
  const existing: CustomRole[] = [
    {
      id: "r1",
      name: "Risk Manager",
      description: "Risk ops",
      roleType: "risk-manager",
      color: "#b91c1c",
      isSystem: true,
      source: "firm",
      permissions: buildPropPermissionsPreset("risk-ops"),
      assignedUsersCount: 1,
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-01T00:00:00.000Z",
    },
  ];

  const emptyErr = validatePropRoleInput(
    {
      name: " ",
      description: "",
      roleType: "sub-admin",
      color: "#0284c7",
      permissions: buildPropPermissionsPreset("none"),
    },
    existing,
  );
  assert.equal(emptyErr.valid, false);
  assert.equal(emptyErr.errors.length, 2);

  const dupErr = validatePropRoleInput(
    {
      name: "risk manager",
      description: "Duplicate",
      roleType: "risk-manager",
      color: "#b91c1c",
      permissions: buildPropPermissionsPreset("risk-ops"),
    },
    existing,
  );
  assert.equal(dupErr.valid, false);
  assert.ok(dupErr.errors.some((e) => e.includes("already exists")));

  // Editing the same role keeps its name valid
  const editOk = validatePropRoleInput(
    {
      name: "Risk Manager",
      description: "Updated",
      roleType: "risk-manager",
      color: "#b91c1c",
      permissions: buildPropPermissionsPreset("risk-ops"),
    },
    existing,
    "r1",
  );
  assert.equal(editOk.valid, true);
});

test("validateStaffInviteInput and canDeletePropRole enforce guardrails", () => {
  const customRole: CustomRole = {
    id: "custom-ops",
    name: "Night Desk Sub-Admin",
    description: "Overnight desk ops",
    roleType: "sub-admin",
    color: "#0284c7",
    isSystem: false,
    source: "firm",
    permissions: buildPropPermissionsPreset("sub-admin"),
    assignedUsersCount: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const platformRole: CustomRole = {
    ...customRole,
    id: "plat-template",
    name: "Platform Template",
    source: "platform",
    assignedUsersCount: 0,
  };
  const staff: StaffMember[] = [
    {
      id: "s1",
      tenantId: "tenant-alpha",
      name: "Jordan Lee",
      email: "jordan@alphacapital.io",
      initials: "JL",
      roleId: "custom-ops",
      roleName: "Night Desk Sub-Admin",
      status: "active",
      tenantAccess: "Night Desk",
      lastActiveAt: "2026-04-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  // Duplicate email rejected
  const dupInvite = validateStaffInviteInput(
    {
      name: "Jordan Duplicate",
      email: "JORDAN@alphacapital.io",
      roleId: "custom-ops",
      tenantAccess: "Night Desk",
    },
    staff,
    [customRole],
  );
  assert.equal(dupInvite.valid, false);

  // Role with active assignee cannot be deleted
  assert.equal(canDeletePropRole(customRole, staff).allowed, false);
  // Platform-governed template cannot be deleted by prop firm admin
  assert.equal(canDeletePropRole(platformRole, staff).allowed, false);
  // Once assignee is offboarded, firm custom role can be deleted
  const offboardedStaff: StaffMember[] = [{ ...staff[0]!, status: "offboarded" }];
  assert.equal(canDeletePropRole(customRole, offboardedStaff).allowed, true);
});

test("mergePlatformRoles preserves 8 role types, marks platform source, and syncs coverage", () => {
  const baseRoles: CustomRole[] = [
    {
      id: "prop-admin",
      name: "Prop Firm Super Admin",
      description: "Full admin",
      roleType: "super-admin",
      color: "#0f766e",
      isSystem: true,
      source: "firm",
      permissions: buildPropPermissionsPreset("full-rw"),
      assignedUsersCount: 1,
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-01T00:00:00.000Z",
    },
  ];
  const platformJson = JSON.stringify([
    {
      id: "plat-treasury",
      name: "Global Treasury Lead",
      description: "Platform-governed treasury role",
      roleType: "finance-manager",
      color: "#15803d",
      isSystem: false,
      permissions: normalizePropPermissions([
        { moduleId: "payouts", canRead: false, canWrite: true },
        { moduleId: "accounting", canRead: true, canWrite: false },
      ]),
      createdAt: "2026-03-01T00:00:00.000Z",
    },
  ]);

  const merged = mergePlatformRoles(baseRoles, platformJson);
  assert.equal(merged.length, 2);
  const treasury = merged.find((r) => r.id === "plat-treasury")!;
  assert.equal(treasury.roleType, "finance-manager");
  assert.equal(treasury.source, "platform");

  const coverage = computePropRoleCoverage(treasury);
  assert.equal(coverage.readCount, 2); // canWrite on payouts forced canRead=true
  assert.equal(coverage.writeCount, 1);

  const staff: StaffMember[] = [
    {
      id: "s-treasury",
      tenantId: "tenant-alpha",
      name: "Priya",
      email: "priya@alphacapital.io",
      initials: "PR",
      roleId: "plat-treasury",
      roleName: "Global Treasury Lead",
      status: "active",
      tenantAccess: "Treasury",
      lastActiveAt: "2026-04-01T00:00:00.000Z",
      createdAt: "2026-03-01T00:00:00.000Z",
    },
  ];
  const synced = syncAssignedUserCounts(merged, staff);
  assert.equal(synced.find((r) => r.id === "plat-treasury")?.assignedUsersCount, 1);

  const effective = getEffectivePermissionsForStaff(staff[0]!, synced, ["payouts"]);
  assert.equal(effective.coverage.writeCount, 1);
  assert.equal(effective.entitlementGaps.length, 1);
  assert.equal(effective.entitlementGaps[0]?.moduleId, "accounting");
});
