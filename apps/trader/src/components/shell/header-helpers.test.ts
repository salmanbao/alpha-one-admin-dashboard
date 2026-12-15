import test from "node:test";
import assert from "node:assert/strict";
import {
  formatAccountTriggerMeta,
  resolveHeaderBreadcrumb,
  type NavRouteGroup,
} from "./header-helpers";

const SAMPLE_GROUPS: NavRouteGroup[] = [
  {
    label: "Overview & Accounts",
    items: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/my-accounts", label: "My Accounts" },
    ],
  },
  {
    label: "Trading & Analytics",
    items: [
      { href: "/web-terminal", label: "Web Terminal" },
      { href: "/risk-calculator", label: "Risk Calculator" },
    ],
  },
];

test("resolveHeaderBreadcrumb maps root and nested paths to nav group and page label", () => {
  assert.deepEqual(resolveHeaderBreadcrumb("/", SAMPLE_GROUPS), {
    section: "Overview & Accounts",
    page: "Dashboard",
  });
  assert.deepEqual(resolveHeaderBreadcrumb("/dashboard", SAMPLE_GROUPS), {
    section: "Overview & Accounts",
    page: "Dashboard",
  });
  assert.deepEqual(resolveHeaderBreadcrumb("/web-terminal/EURUSD", SAMPLE_GROUPS), {
    section: "Trading & Analytics",
    page: "Web Terminal",
  });
});

test("resolveHeaderBreadcrumb formats unknown routes into clean title case", () => {
  assert.deepEqual(resolveHeaderBreadcrumb("/account-detail", SAMPLE_GROUPS), {
    section: "Workspace",
    page: "Account Detail",
  });
});

test("formatAccountTriggerMeta splits label and id cleanly without equity overflow", () => {
  assert.deepEqual(
    formatAccountTriggerMeta({ id: "ACC-90210", label: "$200K Prime Funded" }),
    {
      primary: "$200K Prime Funded",
      secondary: "ACC-90210",
    },
  );
});
