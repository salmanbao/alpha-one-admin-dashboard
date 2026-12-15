import test from "node:test";
import assert from "node:assert/strict";
import {
  compactBreadcrumbTrail,
  formatRoleLabel,
  formatTenantTriggerLabel,
} from "./topbar-helpers";

test("compactBreadcrumbTrail returns fallback for empty trails", () => {
  assert.deepEqual(compactBreadcrumbTrail([]), { current: "Overview" });
});

test("compactBreadcrumbTrail preserves single segment and trims deep trails to last two", () => {
  assert.deepEqual(compactBreadcrumbTrail([{ label: "Dashboard" }]), {
    current: "Dashboard",
  });
  assert.deepEqual(
    compactBreadcrumbTrail([
      { label: "Operations", href: "ops" },
      { label: "Risk", href: "risk" },
      { label: "Breach Forensics" },
    ]),
    {
      parent: { label: "Risk", href: "risk" },
      current: "Breach Forensics",
    },
  );
});

test("formatRoleLabel converts hyphenated role slugs into clean title case", () => {
  assert.equal(formatRoleLabel("firm-admin"), "Firm Admin");
  assert.equal(formatRoleLabel("risk_analyst"), "Risk Analyst");
  assert.equal(formatRoleLabel(undefined), "Operator");
});

test("formatTenantTriggerLabel returns Platform for platform pseudo-tenant and tenant name otherwise", () => {
  assert.equal(formatTenantTriggerLabel({ id: "platform", name: "PFaaS" }), "Platform");
  assert.equal(formatTenantTriggerLabel({ id: "apex", name: "Apex Markets" }), "Apex Markets");
});
