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

  const { buildTenantDnsRecords, completeDomainDnsDkimSslWizard } = await import(
    "./tenant-branding-store"
  );
  const records = buildTenantDnsRecords({
    tenantId: "tenant-gamma",
    customDomain: "portal.gammafutures.io",
    cnameTarget: "edge-ap.pfaas-gateway.net",
    emailSenderDomain: "mail.gammafutures.io",
    dmarcPolicy: "reject",
  });
  assert.equal(records.length, 5);
  assert.ok(records.some((r) => r.host.startsWith("pfaas._domainkey.")));

  const wizardRes = completeDomainDnsDkimSslWizard("tenant-gamma", {
    customDomain: "portal.gammafutures.io",
    cnameTarget: "edge-ap.pfaas-gateway.net",
    emailSenderDomain: "mail.gammafutures.io",
    dmarcPolicy: "reject",
  });
  assert.equal(wizardRes.ok, true);
  assert.ok(wizardRes.sslExpiresAt.length === 10);
});

test("payout-store compliance hold lifecycle: request doc -> upload proof -> release with evidence", async () => {
  installStorageMock();
  const {
    readPayouts,
    requestComplianceDocument,
    simulateComplianceEvidenceUpload,
    releaseComplianceHoldWithEvidence,
  } = await import("./payout-store");

  const held = readPayouts().find((p) => p.status === "on-hold");
  assert.ok(held, "Expected at least one seeded on-hold compliance payout");

  const reqRes = requestComplianceDocument(
    held.id,
    "Alex Morgan",
    "source-of-funds",
    "Upload signed SOF declaration",
  );
  assert.equal(reqRes.ok, true);
  assert.ok((reqRes.payout?.docRequests?.length ?? 0) >= 1);

  const upRes = simulateComplianceEvidenceUpload(
    held.id,
    "Trader Upload",
    "source-of-funds",
    "sof-2026.pdf",
    "Verified brokerage statement",
  );
  assert.equal(upRes.ok, true);
  assert.equal(upRes.payout?.evidenceAttachments?.length, 1);

  const relRes = releaseComplianceHoldWithEvidence(
    held.id,
    "Alex Morgan",
    "SOF verified and cleared",
  );
  assert.equal(relRes.ok, true);
  assert.notEqual(relRes.payout?.status, "on-hold");
  assert.ok(relRes.payout?.resolutionTimeline?.some((e) => e.stage === "released"));
});

test("permission-engine supports prefix wildcards for restricted platform roles", async () => {
  const { hasPermission } = await import("./permission-engine");
  const { users } = await import("./mock-data");
  const billingAdmin = users.find((u) => u.roles.includes("billing-admin"));
  const auditReviewer = users.find((u) => u.roles.includes("audit-reviewer"));
  assert.ok(billingAdmin);
  assert.ok(auditReviewer);

  assert.equal(hasPermission(billingAdmin, "platform.billing.manage"), true);
  assert.equal(hasPermission(billingAdmin, "platform.emergency.manage"), false);
  assert.equal(hasPermission(auditReviewer, "platform.audit.read"), true);
  assert.equal(hasPermission(auditReviewer, "platform.approvals.approve"), false);
});
