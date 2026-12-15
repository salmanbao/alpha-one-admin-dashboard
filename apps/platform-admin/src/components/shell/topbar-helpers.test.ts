import test from "node:test";
import assert from "node:assert/strict";
import {
  compactBreadcrumbTrail,
  formatApprovalAriaLabel,
  formatRoleLabel,
  formatTenantTriggerLabel,
} from "./topbar-helpers";

test("compactBreadcrumbTrail handles empty, single, and deep platform trails", () => {
  assert.deepEqual(compactBreadcrumbTrail([]), { current: "Platform Overview" });
  assert.deepEqual(compactBreadcrumbTrail([{ label: "Tenants" }]), { current: "Tenants" });
  assert.deepEqual(
    compactBreadcrumbTrail([
      { label: "Platform", href: "super-overview" },
      { label: "Tenants", href: "tenants" },
      { label: "Apex Capital" },
    ]),
    {
      parent: { label: "Tenants", href: "tenants" },
      current: "Apex Capital",
    },
  );
});

test("formatRoleLabel formats super-admin role slugs cleanly", () => {
  assert.equal(formatRoleLabel("super-admin"), "Super Admin");
  assert.equal(formatRoleLabel("security_officer"), "Security Officer");
  assert.equal(formatRoleLabel(undefined), "Super Admin");
});

test("formatTenantTriggerLabel distinguishes platform pseudo-tenant from firm tenants", () => {
  assert.equal(formatTenantTriggerLabel({ id: "platform", name: "PFaaS" }), "Platform");
  assert.equal(formatTenantTriggerLabel({ id: "apex", name: "Apex Capital" }), "Apex Capital");
});

test("formatApprovalAriaLabel pluralizes pending request counts accurately", () => {
  assert.equal(formatApprovalAriaLabel(0), "Approval center — no pending requests");
  assert.equal(formatApprovalAriaLabel(1), "Approval center — 1 pending request");
  assert.equal(formatApprovalAriaLabel(4), "Approval center — 4 pending requests");
});
