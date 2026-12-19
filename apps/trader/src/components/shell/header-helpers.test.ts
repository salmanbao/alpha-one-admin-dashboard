import test from "node:test";
import assert from "node:assert/strict";
import { DEMO_SCENARIOS, type GlobalIncidentBanner } from "@pfaas/platform-core";
import {
  filterVisibleIncidentBanners,
  formatAccountTriggerMeta,
  formatIncidentCategoryLabel,
  resolveHeaderBreadcrumb,
  resolveTraderScenarioPersona,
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

test("formatIncidentCategoryLabel maps all global banner categories", () => {
  assert.equal(formatIncidentCategoryLabel("lp-latency"), "LP Latency");
  assert.equal(formatIncidentCategoryLabel("maintenance"), "Maintenance");
  assert.equal(formatIncidentCategoryLabel("bridge-degradation"), "Bridge Degradation");
  assert.equal(formatIncidentCategoryLabel("payout-advisory"), "Payout Advisory");
  assert.equal(formatIncidentCategoryLabel("security"), "Security");
});

test("filterVisibleIncidentBanners dismisses info locally but keeps warning and critical visible", () => {
  const banners: GlobalIncidentBanner[] = [
    {
      id: "b-info",
      title: "Scheduled Maintenance",
      message: "Info banner",
      category: "maintenance",
      severity: "info",
      target: "all",
      publishedBy: "SRE",
      publishedAt: "2026-12-15T10:00:00.000Z",
      active: true,
    },
    {
      id: "b-warn",
      title: "Bridge Latency",
      message: "Warning banner",
      category: "lp-latency",
      severity: "warning",
      target: "trader",
      publishedBy: "SRE",
      publishedAt: "2026-12-15T10:05:00.000Z",
      active: true,
    },
    {
      id: "b-crit",
      title: "Execution Halt",
      message: "Critical banner",
      category: "security",
      severity: "critical",
      target: "all",
      publishedBy: "SecOps",
      publishedAt: "2026-12-15T10:10:00.000Z",
      active: true,
    },
    {
      id: "b-resolved",
      title: "Resolved Banner",
      message: "Should not render",
      category: "maintenance",
      severity: "critical",
      target: "all",
      publishedBy: "SRE",
      publishedAt: "2026-12-15T09:00:00.000Z",
      active: false,
    },
  ];

  const visible = filterVisibleIncidentBanners(banners, ["b-info", "b-warn", "b-crit"]);
  assert.deepEqual(
    visible.map((b) => b.id),
    ["b-warn", "b-crit"],
  );
});

test("resolveTraderScenarioPersona maps all 4 trader DEMO_SCENARIOS and ignores other surfaces", () => {
  const traderSpecs = DEMO_SCENARIOS.filter((s) => s.surface === "trader");
  assert.equal(traderSpecs.length, 4);
  assert.deepEqual(
    traderSpecs.map((s) => resolveTraderScenarioPersona(s)),
    ["phase1", "funded", "breached", "affiliate"],
  );

  const nonTraderSpecs = DEMO_SCENARIOS.filter((s) => s.surface !== "trader");
  assert.equal(nonTraderSpecs.length, 4);
  for (const spec of nonTraderSpecs) {
    assert.equal(resolveTraderScenarioPersona(spec), null);
  }
});

test("sidebar.tsx exposes all 9 required routes, points My Challenges to /my-challenges, and command-palette.tsx imports it", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const shellDir = path.join(process.cwd(), "apps/trader/src/components/shell");
  const sidebarSrc = fs.readFileSync(path.join(shellDir, "sidebar.tsx"), "utf8");
  const paletteSrc = fs.readFileSync(path.join(shellDir, "command-palette.tsx"), "utf8");

  assert.match(paletteSrc, /from "\.\/sidebar"/);
  const requiredRoutes = [
    "/funded-agreement",
    "/futures-hub",
    "/account-merge",
    "/live-graduation",
    "/partner-portal",
    "/my-challenges",
    "/battle-arena",
    "/ai-copilot",
    "/risk-calculator",
  ];
  for (const route of requiredRoutes) {
    assert.ok(sidebarSrc.includes(`href: "${route}"`), `sidebar.tsx must include ${route}`);
  }
  assert.match(sidebarSrc, /href:\s*"\/my-challenges",\s*label:\s*"My Challenges"/);
  assert.doesNotMatch(sidebarSrc, /href:\s*"\/my-accounts",\s*label:\s*"My Challenges"/);
});

test("filterTraderCommandItems matches by title, slug href, and keywords", async () => {
  const { filterTraderCommandItems } = await import("./header-helpers");
  const items = [
    { kind: "Page" as const, title: "My Challenges", subtitle: "Marketplace", href: "/my-challenges", keywords: ["evaluations"] },
    { kind: "Page" as const, title: "AI Task Assistant", subtitle: "Overview", href: "/ai-copilot", keywords: ["ai-copilot", "copilot"] },
    { kind: "Page" as const, title: "Contract & Tax Gate", subtitle: "Payouts", href: "/funded-agreement", keywords: ["w-8ben", "w-9"] },
    { kind: "Page" as const, title: "Merge & Add-Ons", subtitle: "Overview", href: "/account-merge", keywords: ["copier", "hedge"] },
  ];

  assert.equal(filterTraderCommandItems(items, "my challenges")[0]?.href, "/my-challenges");
  assert.equal(filterTraderCommandItems(items, "ai-copilot")[0]?.href, "/ai-copilot");
  assert.equal(filterTraderCommandItems(items, "w-8ben")[0]?.href, "/funded-agreement");
  assert.equal(filterTraderCommandItems(items, "Account Merge")[0]?.href, "/account-merge");
});

test("filterTraderNavGroups filters by item label, keyword, slug, and group name", async () => {
  const { filterTraderNavGroups } = await import("./header-helpers");
  const groups = [
    {
      label: "Overview & Accounts",
      items: [
        { href: "/dashboard", label: "Dashboard", keywords: ["home"] },
        { href: "/rules", label: "Trading Rules", keywords: ["drawdown"] },
      ],
    },
    {
      label: "Payouts & Finance",
      items: [
        { href: "/payout-request", label: "Request Payout", keywords: ["withdraw"] },
        { href: "/withdrawal-methods", label: "Withdrawal Methods", keywords: ["rise", "bank"] },
      ],
    },
  ];

  assert.equal(filterTraderNavGroups(groups, "").length, 2);
  assert.deepEqual(
    filterTraderNavGroups(groups, "withdraw").map((g) => g.items.map((i) => i.href)),
    [["/payout-request", "/withdrawal-methods"]],
  );
  assert.deepEqual(
    filterTraderNavGroups(groups, "payouts").map((g) => g.label),
    ["Payouts & Finance"],
  );
  assert.deepEqual(filterTraderNavGroups(groups, "drawdown")[0]?.items.map((i) => i.href), [
    "/rules",
  ]);
  assert.equal(filterTraderNavGroups(groups, "nonexistent-tool").length, 0);
});

test("resolveActiveNavGroupLabel finds the parent section for nested and root routes", async () => {
  const { resolveActiveNavGroupLabel, DEFAULT_EXPANDED_NAV_GROUPS } = await import("./header-helpers");
  assert.equal(resolveActiveNavGroupLabel("/", SAMPLE_GROUPS), "Overview & Accounts");
  assert.equal(
    resolveActiveNavGroupLabel("/web-terminal/XAUUSD", SAMPLE_GROUPS),
    "Trading & Analytics",
  );
  assert.equal(resolveActiveNavGroupLabel("/unknown-page", SAMPLE_GROUPS), null);
  assert.ok(DEFAULT_EXPANDED_NAV_GROUPS.includes("Overview & Accounts"));
  assert.ok(DEFAULT_EXPANDED_NAV_GROUPS.includes("Payouts & Finance"));
});

test("formatCountLabel handles singular, zero, and plural nouns cleanly", async () => {
  const { formatCountLabel } = await import("./header-helpers");
  assert.equal(formatCountLabel(0, "position"), "0 positions");
  assert.equal(formatCountLabel(1, "position"), "1 position");
  assert.equal(formatCountLabel(3, "position"), "3 positions");
  assert.equal(formatCountLabel(1, "winner"), "1 winner");
  assert.equal(formatCountLabel(2, "verified rail"), "2 verified rails");
  assert.equal(formatCountLabel(1, "entry", "entries"), "1 entry");
  assert.equal(formatCountLabel(4, "entry", "entries"), "4 entries");
});
