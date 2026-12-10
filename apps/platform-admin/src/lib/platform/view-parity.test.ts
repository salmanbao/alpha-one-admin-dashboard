import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "apps/platform-admin/src");

function readSrc(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function extractViewRegistryKeys(src: string): string[] {
  const keys: string[] = [];
  // Matches `"view-id": dynamic(` or `tenants: dynamic(` inside viewRegistry
  const match = src.match(/export const viewRegistry[^=]*=\s*\{([\s\S]*?)\n\};/);
  assert.ok(match, "viewRegistry block not found");
  const body = match[1];
  for (const line of body.split("\n")) {
    const m = line.match(/^\s*(?:"([a-z0-9-]+)"|([a-z0-9-]+)):\s*dynamic\(/i);
    if (m) keys.push(m[1] ?? m[2]);
  }
  return keys;
}

function extractRouteViewIds(src: string): string[] {
  const match = src.match(/const routes:\s*RouteDefinition\[\]\s*=\s*\[([\s\S]*?)\n\];/);
  assert.ok(match, "routes block not found");
  const ids: string[] = [];
  const re = /viewId:\s*"([a-z0-9-]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(match[1])) !== null) {
    ids.push(m[1]);
  }
  return ids;
}

function extractNavHrefs(src: string): string[] {
  const match = src.match(/const navigation:\s*NavigationItem\[\]\s*=\s*\[([\s\S]*?)\n\];/);
  assert.ok(match, "navigation block not found");
  const hrefs: string[] = [];
  const re = /href:\s*"([a-z0-9-]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(match[1])) !== null) {
    hrefs.push(m[1]);
  }
  return hrefs;
}

test("every viewRegistry key has a matching route definition and vice versa", () => {
  const routerSrc = readSrc("lib/platform/view-router.tsx");
  const moduleSrc = readSrc("modules/super-admin/super-admin-module.ts");

  const registryKeys = new Set(extractViewRegistryKeys(routerSrc));
  const routeViewIds = new Set(extractRouteViewIds(moduleSrc));
  const navHrefs = extractNavHrefs(moduleSrc);

  for (const key of registryKeys) {
    assert.ok(
      routeViewIds.has(key),
      `viewRegistry entry "${key}" is missing a RouteDefinition in super-admin-module.ts`,
    );
  }
  for (const routeId of routeViewIds) {
    assert.ok(
      registryKeys.has(routeId),
      `RouteDefinition "${routeId}" is missing from viewRegistry in view-router.tsx`,
    );
  }
  for (const href of navHrefs) {
    assert.ok(
      registryKeys.has(href),
      `Navigation href "${href}" does not resolve in viewRegistry`,
    );
  }
});

test("super-admin pages contain zero browser blocking dialogs (alert/prompt/confirm)", () => {
  const dir = path.join(ROOT, "modules/super-admin");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"));
  for (const file of files) {
    const src = fs.readFileSync(path.join(dir, file), "utf8");
    assert.ok(
      !/\b(?:window\.)?(?:alert|prompt|confirm)\(/.test(src),
      `Forbidden browser dialog (alert/prompt/confirm) found in modules/super-admin/${file}`,
    );
  }
});

test("super-admin pages contain zero (demo) toast stubs or empty onClick handlers", () => {
  const dir = path.join(ROOT, "modules/super-admin");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"));
  for (const file of files) {
    const src = fs.readFileSync(path.join(dir, file), "utf8");
    assert.ok(
      !/toast\(\{[^\n]*\(demo\)/i.test(src),
      `Toast stub containing "(demo)" found in modules/super-admin/${file}`,
    );
    assert.ok(
      !/onClick=\{\(\)\s*=>\s*\{\s*\}\}/.test(src),
      `Empty onClick={() => {}} handler found in modules/super-admin/${file}`,
    );
  }
});

test("every platform_admin AI Copilot destination target resolves in platform-admin viewRegistry", async () => {
  const { getUserStoriesForRole } = await import("../../../../../packages/platform-core/src/ai-copilot");
  const routerSrc = readSrc("lib/platform/view-router.tsx");
  const registryKeys = new Set(extractViewRegistryKeys(routerSrc));

  const stories = getUserStoriesForRole("platform_admin");
  assert.equal(stories.length, 25);

  for (const story of stories) {
    const cleanTarget = story.destinationTarget.split("?")[0];
    assert.ok(
      registryKeys.has(cleanTarget),
      `Expected platform_admin copilot destination "${cleanTarget}" (story ${story.id}) in viewRegistry`,
    );
  }

  for (const dynamicTarget of [
    "platform-billing",
    "send-billing",
    "tenant-contracts",
    "impersonation-audit",
    "my-sessions",
    "compliance-reports",
    "marketplace-review",
  ]) {
    assert.ok(
      registryKeys.has(dynamicTarget),
      `Expected dynamic platform_admin copilot destination "${dynamicTarget}" in viewRegistry`,
    );
  }
});
