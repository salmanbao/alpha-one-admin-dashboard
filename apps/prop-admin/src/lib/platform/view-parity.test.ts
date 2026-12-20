import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (full.endsWith(".ts") || full.endsWith(".tsx")) out.push(full);
  }
  return out;
}

test("prop-admin view-router registers every declared route, nav target, and settings section", () => {
  const propSrc = path.resolve(process.cwd(), "apps/prop-admin/src");
  const routerSrc = fs.readFileSync(path.join(propSrc, "lib/platform/view-router.tsx"), "utf8");
  const registered = new Set(
    [...routerSrc.matchAll(/^\s*"([^"]+)":\s*dynamic\(/gm)].map((m) => m[1]),
  );

  const manifests = walk(path.join(propSrc, "modules")).filter(
    (f) => f.endsWith("manifest.ts") || f.endsWith("-module.ts"),
  );

  const missingViews: string[] = [];
  for (const file of manifests) {
    const content = fs.readFileSync(file, "utf8");
    for (const m of content.matchAll(/viewId:\s*["']([^"']+)["']/g)) {
      const id = m[1].split("?")[0];
      if (!registered.has(id)) missingViews.push(`${id} (route in ${path.basename(file)})`);
    }
    for (const m of content.matchAll(/href:\s*["']([^"']+)["']/g)) {
      const id = m[1].split("?")[0];
      if (!registered.has(id)) missingViews.push(`${id} (nav in ${path.basename(file)})`);
    }
  }

  assert.deepEqual(missingViews, []);

  // Explicitly confirm previously missing high-value flows are wired
  for (const required of [
    "purchase-history",
    "challenge-commercial-policy",
    "failed-payouts-queue",
    "payout-fraud-queue",
    "payouts-fraud-queue",
    "settings-trading",
    "settings-challenges",
    "settings-risk",
    "settings-payouts",
    "settings-accounting",
    "settings-affiliates",
    "settings-ai",
    "settings-analytics",
    "settings-crm",
    "settings-kyc",
    "settings-marketing",
    "settings-support",
    "economics-settings",
    "audit-change-history",
    "installed-apps",
    "trader-hub",
    "trader-journal",
    "trader-risk-calculator",
    "trader-economic-calendar",
    "trader-certificates",
  ]) {
    assert.ok(registered.has(required), `Expected "${required}" in view-router.tsx`);
  }
});

test("every standalone prop-admin domain route and all archetype operational desks are linked in sidebar navigation", () => {
  const propSrc = path.resolve(process.cwd(), "apps/prop-admin/src");
  const manifests = walk(path.join(propSrc, "modules")).filter(
    (f) =>
      (f.endsWith("manifest.ts") || f.endsWith("-module.ts")) &&
      !f.includes(`${path.sep}stitch${path.sep}`) &&
      !f.includes(`${path.sep}self-service${path.sep}`),
  );

  // Parameterized detail/edit views, exact component aliases, and trader self-service previews
  const allowedNonSidebarRoutes = new Set([
    // Trading row-level detail drilldowns
    "trader-detail",
    "account-broker-details",
    "account-kyc-statuses",
    "account-related-accounts",
    "account-workspace",
    "account-events",
    "account-version-history",
    "closed-position-detail",
    "order-detail",
    // Risk row-level detail
    "aml-case",
    // Payouts row-level detail & trader self-service previews
    "payout-detail",
    "payout-eligibility",
    "payout-request",
    // Challenges row-level detail, exact alias & trader checkout preview
    "phase-detail",
    "checkout",
    "purchase-completed",
    "checkout-payment-methods", // alias of checkout-providers
    // Analytics trader self-service preview
    "trader-performance",
    // Affiliates row-level edit
    "offer-edit",
    // Marketing row-level editors & detail drilldowns
    "automation-flow-detail",
    "campaign-report",
    "connector-new",
    "connector-custom-new",
    "landing-page-editor",
    "form-editor",
    "onsite-designer",
    "survey-builder",
    // Settings row-level detail/edit screens
    "certificate-detail",
    "notification-edit",
    "email-template-edit",
    "marketing-banner-edit",
    "token-detail",
  ]);

  const allNavHrefs = new Set<string>();
  const allStandaloneRoutes: Array<{ id: string; file: string }> = [];

  for (const file of manifests) {
    const src = fs.readFileSync(file, "utf8");
    const routesBlock =
      src.match(/const routes\s*(?::[^=]+)?=\s*\[([\s\S]*?)\n\];/) ??
      src.match(/routes:\s*\[([\s\S]*?)\n\s*\],/);
    const navBlock =
      src.match(/const navigation\s*(?::[^=]+)?=\s*\[([\s\S]*?)\n\];/) ??
      src.match(/navigation:\s*\[([\s\S]*?)\n\s*\],/);

    if (navBlock) {
      for (const m of navBlock[1].matchAll(/href:\s*["']([^"'?]+)/g)) {
        allNavHrefs.add(m[1]);
      }
    }
    if (routesBlock) {
      for (const m of routesBlock[1].matchAll(/viewId:\s*["']([^"']+)["']/g)) {
        const id = m[1].split("?")[0];
        if (!allowedNonSidebarRoutes.has(id)) {
          allStandaloneRoutes.push({ id, file: path.relative(propSrc, file) });
        }
      }
    }
  }

  const missingFromSidebar = allStandaloneRoutes
    .filter((r) => !allNavHrefs.has(r.id))
    .map((r) => `${r.id} (${r.file})`);
  assert.deepEqual(
    missingFromSidebar,
    [],
    `Standalone prop-admin routes missing from sidebar navigation: ${missingFromSidebar.join(", ")}`,
  );

  // Explicitly assert all 9 multi-archetype operational desks are linked in sidebar navigation
  for (const archetypeDesk of [
    "bridge-symbol-mapping",
    "locate-desk",
    "futures-risk-flatten",
    "futures-economics",
    "equity-margin-rules",
    "options-risk-guard",
    "crypto-funding-wash-audit",
    "crypto-risk-breaker",
    "crypto-kyt-payout-desk",
  ]) {
    assert.ok(
      allNavHrefs.has(archetypeDesk),
      `Archetype operational desk "${archetypeDesk}" must be linked in prop-admin sidebar navigation`,
    );
  }
});

test("platform-admin view-router includes super-overview, platform-halt, whats-new, and export-platform-report", () => {
  const routerSrc = fs.readFileSync(
    path.resolve(process.cwd(), "apps/platform-admin/src/lib/platform/view-router.tsx"),
    "utf8",
  );
  for (const key of ["super-overview", "platform-halt", "whats-new", "export-platform-report", "changelog", "tenant-checkout-methods"]) {
    assert.ok(routerSrc.includes(`"${key}"`), `Expected "${key}" in platform-admin view-router.tsx`);
  }
});

test("upgraded prop-admin operational views point to real domain modules instead of Stitch mockups", () => {
  const routerSrc = fs.readFileSync(
    path.resolve(process.cwd(), "apps/prop-admin/src/lib/platform/view-router.tsx"),
    "utf8",
  );
  const realRoutes: Record<string, string> = {
    "breach-detail": "@/modules/risk/pages/breach-detail-page",
    "reconciled-transactions": "@/modules/accounting/pages/accounting-pages",
    "risk-rules-editor": "@/modules/risk/pages/risk-rule-engine-page",
    "vpn-proxy-detection-dashboard": "@/modules/risk/pages/vpn-proxy-detection-page",
    "account-linkage-graph": "@/modules/risk/pages/account-linkage-graph-page",
    "position-detail-live": "@/modules/trading/pages/position-detail-live-page",
    "server-catalog": "@/modules/trading/pages/bridge-infrastructure-pages",
    "bridge-sync-log": "@/modules/trading/pages/bridge-infrastructure-pages",
    "payout-compliance": "@/modules/payouts/pages/payout-compliance-page",
    "payout-reversal": "@/modules/payouts/pages/payout-reversal-page",
    "checkout-providers": "@/modules/challenges/pages/checkout-payment-methods-page",
    "checkout-payment-methods": "@/modules/challenges/pages/checkout-payment-methods-page",
  };
  for (const [viewId, targetModule] of Object.entries(realRoutes)) {
    const lineMatch = routerSrc.split("\n").find((l) => l.includes(`"${viewId}":`));
    assert.ok(lineMatch, `Missing viewId "${viewId}" in view-router.tsx`);
    assert.ok(
      lineMatch.includes(targetModule),
      `Expected "${viewId}" to resolve to "${targetModule}", got: ${lineMatch.trim()}`,
    );
  }
});

test("every prop_admin AI Copilot destination target resolves in prop-admin view-router", async () => {
  const { getUserStoriesForRole } = await import("../../../../../packages/platform-core/src/ai-copilot");
  const routerSrc = fs.readFileSync(
    path.resolve(process.cwd(), "apps/prop-admin/src/lib/platform/view-router.tsx"),
    "utf8",
  );
  const registered = new Set(
    [...routerSrc.matchAll(/^\s*"([^"]+)":\s*dynamic\(/gm)].map((m) => m[1]),
  );

  const stories = getUserStoriesForRole("prop_admin");
  assert.equal(stories.length, 24);

  for (const story of stories) {
    const cleanTarget = story.destinationTarget.split("?")[0];
    assert.ok(
      registered.has(cleanTarget),
      `Expected prop_admin copilot destination "${cleanTarget}" (story ${story.id}) in view-router.tsx`,
    );
  }

  for (const dynamicTarget of ["drawdown-model", "crm", "marketing-campaigns", "affiliates"]) {
    assert.ok(
      registered.has(dynamicTarget),
      `Expected dynamic prop_admin copilot destination "${dynamicTarget}" in view-router.tsx`,
    );
  }
});

test("every literal navigate() call across prop-admin modules resolves in view-router", () => {
  const propSrc = path.resolve(process.cwd(), "apps/prop-admin/src");
  const routerSrc = fs.readFileSync(path.join(propSrc, "lib/platform/view-router.tsx"), "utf8");
  const registered = new Set(
    [...routerSrc.matchAll(/^\s*"([^"]+)":\s*dynamic\(/gm)].map((m) => m[1]),
  );

  const files = walk(path.join(propSrc, "modules")).filter((f) => f.endsWith(".tsx"));
  const broken: string[] = [];
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    for (const m of content.matchAll(/\bnavigate\(\s*["']([^"']+)["']/g)) {
      const target = m[1].split("?")[0];
      if (!registered.has(target)) {
        broken.push(`${path.relative(propSrc, file)} -> "${target}"`);
      }
    }
  }
  assert.deepEqual(broken, []);
});

test("prop-admin module screens have zero placeholder sub-action stubs or empty onClick handlers", () => {
  const propSrc = path.resolve(process.cwd(), "apps/prop-admin/src");
  const files = walk(path.join(propSrc, "modules")).filter((f) => f.endsWith(".tsx"));
  const violations: string[] = [];

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(propSrc, file);
    if (/would open here/i.test(content)) violations.push(`${rel}: contains "would open here" stub`);
    if (/available soon/i.test(content)) violations.push(`${rel}: contains "available soon" disabled placeholder`);
    if (/End of mock data/i.test(content)) violations.push(`${rel}: contains "End of mock data" pagination stub`);
    if (/onClick=\{\(\)\s*=>\s*\{\s*\}\}/.test(content)) violations.push(`${rel}: contains empty onClick={() => {}}`);
  }

  assert.deepEqual(violations, []);
});

test("key prop-admin sub-action screens render real dialogs instead of toast-only stubs", () => {
  const propSrc = path.resolve(process.cwd(), "apps/prop-admin/src/modules");
  const checks: Array<[string, RegExp]> = [
    ["trading/pages/account-provisioning-page.tsx", /Trading Account Credentials/],
    ["settings/pages/group-management-page.tsx", /Create User Group|Add Members/],
    ["settings/pages/user-management-page.tsx", /Import Users from CSV/],
    ["settings/settings-page.tsx", /Configure .* Integration|Connect /],
    ["settings/pages/token-detail-page.tsx", /Token Usage & IP Audit Trail|Token Owner Profile/],
    ["settings/pages/kyc-providers-page.tsx", /KYC Provider Marketplace/],
    ["settings/pages/marketplace-page.tsx", /App Publisher & Connector SDK/],
    ["affiliates/pages/offer-management-page.tsx", /Create Offer/],
    ["challenges/pages/competitive-analysis-page.tsx", /Benchmark Breakdown/],
    ["crm/pages/crm-pages.tsx", /Add Follow-Up Task/],
    ["marketing/pages/landing-pages-list-page.tsx", /Open in Editor/],
    ["marketing/pages/landing-page-editor-page.tsx", /Segment Visibility Rule/],
    ["marketing/pages/survey-builder-page.tsx", /Live Preview/],
    ["marketing/pages/link-tracking-page.tsx", /Campaign QR Code/],
    ["marketing/pages/automation-flow-detail-page.tsx", /Snapshot v/],
    ["marketing/pages/consent-center-page.tsx", /Import Suppression CSV/],
    ["stitch/pages/checkout-refund-dispute.tsx", /WORM Evidence Library/],
    ["stitch/pages/roles-management.tsx", /Role Bulk Actions/],
  ];

  for (const [relPath, pattern] of checks) {
    const content = fs.readFileSync(path.join(propSrc, relPath), "utf8");
    assert.match(content, pattern, `Expected real sub-action screen matching ${pattern} in ${relPath}`);
  }
});

