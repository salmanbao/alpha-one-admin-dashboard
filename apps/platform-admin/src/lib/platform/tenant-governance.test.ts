import test from "node:test";
import assert from "node:assert/strict";

function installStorageMock() {
  const store = new Map<string, string>();
  const listeners = new Map<string, Set<() => void>>();
  (globalThis as unknown as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    addEventListener: (ev: string, fn: () => void) => {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev)!.add(fn);
    },
    removeEventListener: (ev: string, fn: () => void) => {
      listeners.get(ev)?.delete(fn);
    },
  };
  return store;
}

test("tenant-risk-store: reads real tenants, validates bounds, and persists risk updates", async () => {
  const mem = installStorageMock();
  const { readTenantRiskProfiles, updateTenantRiskProfile } = await import(
    "./tenant-risk-store"
  );

  const initial = readTenantRiskProfiles();
  assert.ok(initial.some((p) => p.tenantId === "tenant-alpha"));
  assert.ok(initial.every((p) => p.tenantId !== "platform"));

  // Reject out-of-range drawdown and leverage
  const badDd = updateTenantRiskProfile("tenant-alpha", { maxFleetDrawdownPct: 75 });
  assert.equal(badDd.ok, false);
  const badLev = updateTenantRiskProfile("tenant-alpha", { maxLeverage: 0 });
  assert.equal(badLev.ok, false);

  // Valid update persists to localStorage
  const okRes = updateTenantRiskProfile("tenant-alpha", {
    maxFleetDrawdownPct: 9.5,
    maxLeverage: 150,
    bridgeMode: "A-Book",
    status: "Watchlist",
  });
  assert.equal(okRes.ok, true);

  const updated = readTenantRiskProfiles().find((p) => p.tenantId === "tenant-alpha");
  assert.ok(updated);
  assert.equal(updated.maxFleetDrawdownPct, 9.5);
  assert.equal(updated.maxLeverage, 150);
  assert.equal(updated.bridgeMode, "A-Book");
  assert.equal(updated.status, "Watchlist");
  assert.ok(mem.has("pfaas:platform-admin:tenant-risk"));
});

test("tenant-branding-store: validates domain/hex, verifies DNS/SSL/DKIM, and syncs tenant store", async () => {
  const mem = installStorageMock();
  const {
    readTenantBrandingConfigs,
    updateTenantBranding,
    verifyTenantDnsAndSsl,
    verifyTenantEmailAuth,
  } = await import("./tenant-branding-store");
  const { readTenants } = await import("./tenant-store");

  const initial = readTenantBrandingConfigs();
  const gamma = initial.find((c) => c.tenantId === "tenant-gamma");
  assert.ok(gamma);
  assert.equal(gamma.cnameVerified, false);

  // Reject malformed hostnames and invalid hex colors
  const badDomain = updateTenantBranding("tenant-gamma", { customDomain: "not a domain" });
  assert.equal(badDomain.ok, false);
  const badColor = updateTenantBranding("tenant-gamma", { brandAccentColor: "blue" });
  assert.equal(badColor.ok, false);

  // Quick verification helpers update CNAME, SSL, and DKIM
  const dnsRes = verifyTenantDnsAndSsl("tenant-gamma");
  assert.equal(dnsRes.ok, true);
  const dkimRes = verifyTenantEmailAuth("tenant-gamma");
  assert.equal(dkimRes.ok, true);

  // Custom domain + color edit syncs into tenant-store
  const editRes = updateTenantBranding("tenant-gamma", {
    customDomain: "portal.gammafutures.io",
    brandAccentColor: "#1d4ed8",
  });
  assert.equal(editRes.ok, true);

  const afterBranding = readTenantBrandingConfigs().find(
    (c) => c.tenantId === "tenant-gamma",
  );
  assert.ok(afterBranding);
  assert.equal(afterBranding.customDomain, "portal.gammafutures.io");
  assert.equal(afterBranding.cnameVerified, true);
  assert.equal(afterBranding.sslStatus, "Issued");
  assert.equal(afterBranding.emailDkimVerified, true);

  const syncedTenant = readTenants().find((t) => t.id === "tenant-gamma");
  assert.equal(syncedTenant?.domain, "portal.gammafutures.io");
  assert.equal(syncedTenant?.branding.primaryColor, "#1d4ed8");
  assert.ok(mem.has("pfaas:platform-admin:tenant-branding"));
});
