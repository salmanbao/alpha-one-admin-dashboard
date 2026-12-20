import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { NavigationItem } from "./types";
import { countSidebarItems, filterSidebarNavForRole } from "./prop-role-workspace";
import { buildPendingTaskQueueCounts, computeSidebarBadgeMap } from "./pending-counts";
import { clearNavBadges, getNavBadge, setNavBadge, setNavBadges } from "./nav-badges";

test("countSidebarItems accurately counts top-level rows, module sections, and total navigable views", () => {
  const nav: NavigationItem[] = [
    {
      id: "pendings",
      label: "Pendings",
      href: "pending-tasks",
      children: [{ id: "pendings.tasks", label: "Pending Tasks", href: "pending-tasks" }],
    },
    {
      id: "trading",
      label: "Trading",
      href: "trading",
      children: [
        { id: "t.overview", label: "Overview", href: "trading" },
        { id: "t.traders", label: "Traders", href: "trading-traders" },
        { id: "t.evals", label: "Evaluation Queue", href: "evaluation-queue" },
      ],
    },
    {
      id: "battle-arena",
      label: "Battle Arena",
      href: "battle-arena",
    },
  ];

  // With standalone Overview row included
  const withOverview = countSidebarItems(nav, { includeOverview: true });
  assert.equal(withOverview.moduleCount, 3);
  assert.equal(withOverview.topLevelCount, 4); // Overview + 3 modules
  assert.equal(withOverview.viewCount, 6); // Overview + 1 (pendings) + 3 (trading) + 1 (battle-arena)

  // When searching (standalone Overview hidden)
  const withoutOverview = countSidebarItems(nav, { includeOverview: false });
  assert.equal(withoutOverview.moduleCount, 3);
  assert.equal(withoutOverview.topLevelCount, 3);
  assert.equal(withoutOverview.viewCount, 5);
});

test("Focused vs All sidebar view counts sum cleanly with hidden modules", () => {
  const nav: NavigationItem[] = [
    {
      id: "trading",
      label: "Trading",
      href: "trading",
      children: [
        { id: "t.1", label: "Overview", href: "trading" },
        { id: "t.2", label: "Accounts", href: "trading-accounts" },
      ],
    },
    {
      id: "payouts",
      label: "Payouts",
      href: "payouts",
      children: [{ id: "p.1", label: "Pending Approval", href: "payouts-pending" }],
    },
    {
      id: "battle-arena",
      label: "Battle Arena",
      href: "battle-arena",
    },
    {
      id: "marketing",
      label: "Marketing",
      href: "marketing",
      children: [
        { id: "m.1", label: "Campaigns", href: "marketing-campaigns" },
        { id: "m.2", label: "Funnels", href: "marketing-funnels" },
      ],
    },
  ];

  const allCounts = countSidebarItems(nav, { includeOverview: true });
  assert.equal(allCounts.viewCount, 7); // Overview + 2 + 1 + 1 + 2

  const focusedItems = filterSidebarNavForRole({
    items: nav,
    roleSlug: "prop-admin",
    activeView: "overview",
    query: "",
    focusedMode: true,
  });
  const focusedCounts = countSidebarItems(focusedItems, { includeOverview: true });
  assert.deepEqual(focusedItems.map((i) => i.id), ["trading", "payouts"]);
  assert.equal(focusedCounts.viewCount, 4); // Overview + 2 + 1
  assert.equal(nav.length - focusedItems.length, 2); // battle-arena & marketing hidden
});

test("computeSidebarBadgeMap matches PendingTasksPage total, clears overview keys, and enforces role permissions", () => {
  const input = {
    pendingEvaluations: 5,
    openBreaches: 3,
    phase1Passed: 2,
    phase2Passed: 1,
    kycReviews: 4,
    pendingWithdrawals: 6,
    affiliatePayouts: 2,
    purchaseCount: 1,
    provisioningCount: 1,
    escalationCount: 2,
    methodCount: 1,
    pauseCount: 1,
    criticalRiskCases: 2,
    openSupportTickets: 7,
  };

  // Prop Firm Admin (access to all views)
  const adminBadges = computeSidebarBadgeMap(input, () => true);
  const expectedPendingTasksTotal = buildPendingTaskQueueCounts(input).reduce(
    (s, q) => s + q.count,
    0,
  );
  assert.equal(expectedPendingTasksTotal, 29);
  assert.equal(adminBadges["pending-tasks"], 29);
  assert.equal(adminBadges["evaluation-queue"], 5);
  assert.equal(adminBadges["payouts-pending"], 6);
  assert.equal(adminBadges["kyc-reviews"], 4);
  assert.equal(adminBadges["risk-cases"], 2);
  assert.equal(adminBadges.breaches, 3);
  assert.equal(adminBadges["support-tickets"], 7);
  // Legacy overview keys must stay 0 so badges only sit on actionable queues
  assert.equal(adminBadges.kyc, 0);
  assert.equal(adminBadges.risk, 0);
  assert.equal(adminBadges.support, 0);

  // Finance Manager (only payouts & payout detail queues permitted)
  const financeViews = new Set(["payouts-pending", "payout-detail", "payout-methods-review"]);
  const financeBadges = computeSidebarBadgeMap(input, (v) => financeViews.has(v));
  assert.equal(financeBadges["payouts-pending"], 6);
  assert.equal(financeBadges["pending-tasks"], 6 + 2 + 1); // withdrawals + escalations + method changes
  assert.equal(financeBadges["kyc-reviews"], 0);
  assert.equal(financeBadges["risk-cases"], 0);
  assert.equal(financeBadges.breaches, 0);
  assert.equal(financeBadges["support-tickets"], 0);
});

test("nav-badges store supports atomic batch updates and removes zero counts", () => {
  clearNavBadges();
  setNavBadge("payouts-pending", 4);
  assert.equal(getNavBadge("payouts-pending"), 4);

  setNavBadges({
    "payouts-pending": 0,
    "kyc-reviews": 3,
    "pending-tasks": 12,
    "support-tickets": -2,
  });
  assert.equal(getNavBadge("payouts-pending"), undefined);
  assert.equal(getNavBadge("kyc-reviews"), 3);
  assert.equal(getNavBadge("pending-tasks"), 12);
  assert.equal(getNavBadge("support-tickets"), undefined);

  clearNavBadges();
  assert.equal(getNavBadge("kyc-reviews"), undefined);
});

test("sidebar count and badge architecture invariants hold across prop-admin shell and stores", () => {
  const root = path.resolve(process.cwd(), "apps/prop-admin/src");
  const sidebarSrc = fs.readFileSync(path.join(root, "components/shell/sidebar.tsx"), "utf8");
  const appShellSrc = fs.readFileSync(path.join(root, "components/shell/app-shell.tsx"), "utf8");

  assert.match(sidebarSrc, /countSidebarItems\(/, "Sidebar must compute counts via countSidebarItems");
  assert.match(sidebarSrc, /Focused \(\{focusedCounts\.viewCount\}\)/, "Focused toggle must show exact view count");
  assert.match(sidebarSrc, /All \(\{allCounts\.viewCount\}\)/, "All toggle must show exact total view count");
  assert.match(appShellSrc, /useSyncSidebarBadges\(\)/, "AppShell must mount useSyncSidebarBadges at boot");

  // Individual queue stores must not push cross-tenant setNavBadge side effects
  const stores = [
    "modules/payouts/payout-store.ts",
    "modules/kyc/kyc-store.ts",
    "modules/risk/risk-case-store.ts",
    "modules/support/support-store.ts",
    "modules/trading/evaluation-store.ts",
  ];
  for (const rel of stores) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.doesNotMatch(
      src,
      /\bsetNavBadge\s*\(/,
      `${rel} should not call setNavBadge directly (centralized in useSyncSidebarBadges)`,
    );
  }
});

