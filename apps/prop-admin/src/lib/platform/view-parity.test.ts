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
  assert.equal(stories.length, 23);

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
