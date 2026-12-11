import test from "node:test";
import assert from "node:assert/strict";
import {
  INITIAL_PLATFORM_PROP_FIRM_ROLES,
  PLATFORM_PROP_MODULES,
  buildPermissionsPreset,
  canDeletePlatformPropFirmRole,
  cloneRoleRecord,
  computeEntitlementGaps,
  computeRoleCoverage,
  createRoleRecord,
  normalizePermissions,
  setCategoryPermissions,
  slugifyPropRoleId,
  toggleModulePermission,
  validateRoleInput,
} from "./platform-prop-firm-roles-store";

test("buildPermissionsPreset produces all 12 modules with valid Read/Write invariants", () => {
  const full = buildPermissionsPreset("full-rw");
  assert.equal(full.length, PLATFORM_PROP_MODULES.length);
  assert.equal(full.every((p) => p.canRead && p.canWrite), true);

  const subAdmin = buildPermissionsPreset("sub-admin");
  const settingsPerm = subAdmin.find((p) => p.moduleId === "settings");
  const accountingPerm = subAdmin.find((p) => p.moduleId === "accounting");
  const tradingPerm = subAdmin.find((p) => p.moduleId === "trading");
  assert.equal(settingsPerm?.canRead, true);
  assert.equal(settingsPerm?.canWrite, false);
  assert.equal(accountingPerm?.canWrite, false);
  assert.equal(tradingPerm?.canWrite, true);

  const readOnly = buildPermissionsPreset("read-only");
  assert.equal(readOnly.every((p) => p.canRead && !p.canWrite), true);

  const none = buildPermissionsPreset("none");
  assert.equal(none.every((p) => !p.canRead && !p.canWrite), true);
});

test("toggleModulePermission enforces Read/Write dependency invariant", () => {
  const base = buildPermissionsPreset("none");

  // Enabling write must auto-enable read
  const withWrite = toggleModulePermission(base, "payouts", "canWrite");
  const payoutsAfterWrite = withWrite.find((p) => p.moduleId === "payouts");
  assert.equal(payoutsAfterWrite?.canRead, true);
  assert.equal(payoutsAfterWrite?.canWrite, true);

  // Disabling read must auto-disable write
  const afterDisableRead = toggleModulePermission(withWrite, "payouts", "canRead");
  const payoutsAfterReadOff = afterDisableRead.find((p) => p.moduleId === "payouts");
  assert.equal(payoutsAfterReadOff?.canRead, false);
  assert.equal(payoutsAfterReadOff?.canWrite, false);

  // Disabling write keeps read enabled
  const withWriteAgain = toggleModulePermission(afterDisableRead, "payouts", "canWrite");
  const readOnlyPayouts = toggleModulePermission(withWriteAgain, "payouts", "canWrite");
  const payoutsFinal = readOnlyPayouts.find((p) => p.moduleId === "payouts");
  assert.equal(payoutsFinal?.canRead, true);
  assert.equal(payoutsFinal?.canWrite, false);
});

test("setCategoryPermissions updates only modules in the requested category", () => {
  const base = buildPermissionsPreset("none");
  const next = setCategoryPermissions(base, "risk-finance", "rw");

  const riskFinanceIds = PLATFORM_PROP_MODULES.filter((m) => m.category === "risk-finance").map(
    (m) => m.id,
  );
  for (const perm of next) {
    if (riskFinanceIds.includes(perm.moduleId)) {
      assert.equal(perm.canRead, true);
      assert.equal(perm.canWrite, true);
    } else {
      assert.equal(perm.canRead, false);
      assert.equal(perm.canWrite, false);
    }
  }
});

test("computeEntitlementGaps flags role permissions exceeding tenant enabledModules", () => {
  const superAdmin = INITIAL_PLATFORM_PROP_FIRM_ROLES.find((r) => r.id === "prop-super-admin")!;
  // Tenant only has core modules enabled (missing battle-arena, ai, economics, affiliates, accounting, kyc, crm)
  const gaps = computeEntitlementGaps(superAdmin, [
    "trading",
    "challenges",
    "risk",
    "payouts",
    "settings",
  ]);
  const gapIds = gaps.map((g) => g.moduleId);
  assert.equal(gapIds.includes("battle_arena"), true);
  assert.equal(gapIds.includes("ai"), true);
  assert.equal(gapIds.includes("trading"), false);
  assert.equal(gaps.find((g) => g.moduleId === "battle_arena")?.catalogId, "battle-arena");
  assert.equal(gaps.find((g) => g.moduleId === "battle_arena")?.grantedLevel, "R/W");
});

test("validateRoleInput rejects blank titles and zero-permission roles", () => {
  assert.equal(
    validateRoleInput({ name: " ", permissions: buildPermissionsPreset("full-rw") }).valid,
    false,
  );
  assert.equal(
    validateRoleInput({ name: "Empty Role", permissions: buildPermissionsPreset("none") }).valid,
    false,
  );
  assert.equal(
    validateRoleInput({ name: "Regional Sub-Admin", permissions: buildPermissionsPreset("sub-admin") })
      .valid,
    true,
  );
});

test("canDeletePlatformPropFirmRole blocks system roles and roles with assigned operators", () => {
  const systemRole = INITIAL_PLATFORM_PROP_FIRM_ROLES.find((r) => r.isSystem)!;
  const customRole = INITIAL_PLATFORM_PROP_FIRM_ROLES.find((r) => !r.isSystem)!;

  assert.equal(canDeletePlatformPropFirmRole(systemRole, 0).allowed, false);
  assert.equal(canDeletePlatformPropFirmRole(customRole, 2).allowed, false);
  assert.equal(canDeletePlatformPropFirmRole(customRole, 0).allowed, true);
});

test("createRoleRecord and cloneRoleRecord generate unique ids and normalized permissions", () => {
  const existingIds = INITIAL_PLATFORM_PROP_FIRM_ROLES.map((r) => r.id);
  const created = createRoleRecord(
    {
      name: "Regional Sub-Admin",
      description: "EMEA desk sub-admin",
      roleType: "sub-admin",
      color: "#0284c7",
      permissions: [{ moduleId: "payouts", moduleName: "Payouts", canRead: false, canWrite: true }],
    },
    existingIds,
    "2026-01-01T00:00:00.000Z",
  );

  assert.equal(created.id, "prop-regional-sub-admin");
  assert.equal(created.isSystem, false);
  assert.equal(created.permissions.length, PLATFORM_PROP_MODULES.length);
  // normalizePermissions must auto-heal canWrite=true -> canRead=true
  const payoutPerm = created.permissions.find((p) => p.moduleId === "payouts");
  assert.equal(payoutPerm?.canRead, true);
  assert.equal(payoutPerm?.canWrite, true);

  const coverage = computeRoleCoverage(created);
  assert.equal(coverage.readCount, 1);
  assert.equal(coverage.writeCount, 1);

  const cloned = cloneRoleRecord(created, [...existingIds, created.id], "2026-01-02T00:00:00.000Z");
  assert.notEqual(cloned.id, created.id);
  assert.equal(cloned.name, "Regional Sub-Admin (Copy)");
  assert.equal(cloned.isSystem, false);
  assert.equal(cloned.assignedTenantsCount, 0);

  // Ensure slug deduplication works
  const dupId = slugifyPropRoleId("Regional Sub-Admin", [...existingIds, created.id]);
  assert.equal(dupId, "prop-regional-sub-admin-2");
});

test("normalizePermissions fills missing modules with false/false", () => {
  const normalized = normalizePermissions([]);
  assert.equal(normalized.length, PLATFORM_PROP_MODULES.length);
  assert.equal(normalized.every((p) => !p.canRead && !p.canWrite), true);
});
