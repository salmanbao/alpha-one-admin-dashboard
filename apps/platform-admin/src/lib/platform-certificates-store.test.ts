import test from "node:test";
import assert from "node:assert/strict";
import {
  cloneGlobalCertTemplate,
  createGlobalCertTemplate,
  deleteGlobalCertTemplate,
  getPlatformCertsSnapshot,
  getTenantCertificateSummary,
  issueCrossTenantCertificate,
  reinstateCrossTenantCertificate,
  resetPlatformCertsStore,
  revokeCrossTenantCertificate,
  toggleGlobalTemplatePublished,
  updateGlobalCertTemplate,
  updatePlatformCertPolicy,
} from "./platform-certificates-store";
import { verifyCertificateByCode } from "@pfaas/platform-core";

test("global master template lifecycle: create, update, publish, clone, delete", () => {
  resetPlatformCertsStore();
  const initialCount = getPlatformCertsSnapshot().templates.length;
  assert.equal(initialCount, 4);

  const created = createGlobalCertTemplate({
    name: "Scaling Tier $500K Milestone",
    description: "Awarded on reaching institutional $500K scaled allocation",
    certType: "scaling_milestone",
    triggerEvent: "scaling.upgraded",
    theme: "emerald-inst",
    publishedToFirms: false,
    actor: "Super Admin",
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  assert.equal(getPlatformCertsSnapshot().templates.length, initialCount + 1);
  assert.equal(created.template.version, 1);

  const updated = updateGlobalCertTemplate(
    created.template.id,
    { name: "Scaling Tier $500K Milestone (v2)" },
    "Super Admin",
  );
  assert.equal(updated.ok, true);
  if (updated.ok) {
    assert.equal(updated.template.version, 2);
  }

  const published = toggleGlobalTemplatePublished(created.template.id, true, "Super Admin");
  assert.equal(published?.publishedToFirms, true);

  const cloned = cloneGlobalCertTemplate(created.template.id, "Super Admin");
  assert.ok(cloned);
  assert.equal(cloned.publishedToFirms, false);
  assert.equal(getPlatformCertsSnapshot().templates.length, initialCount + 2);

  const deleted = deleteGlobalCertTemplate(cloned.id, "Super Admin");
  assert.equal(deleted, true);
  assert.equal(getPlatformCertsSnapshot().templates.length, initialCount + 1);
});

test("cross-tenant issuance, fraud revocation enforcement, verification lookup, and reinstatement", () => {
  resetPlatformCertsStore();
  const issued = issueCrossTenantCertificate({
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital Funding",
    templateId: "gtpl-payout-obsidian",
    traderName: "Nadia Vance",
    traderEmail: "nadia@alpha-traders.io",
    accountId: "ALP-200K-9991",
    accountSize: "$200,000",
    challengeName: "2-Step Elite",
    payoutAmount: "$9,500.00",
    profitSplit: "90%",
    metricDisplay: "$9,500.00 Profit Payout",
    actor: "Platform Ops",
  });
  assert.equal(issued.ok, true);
  if (!issued.ok) return;

  const verifyValid = verifyCertificateByCode(
    issued.certificate.verificationCode,
    getPlatformCertsSnapshot().ledger,
  );
  assert.equal(verifyValid.status, "valid");

  // Governance policy requires a revocation reason >= 5 chars
  const badRevoke = revokeCrossTenantCertificate(issued.certificate.id, "no", "Risk Lead");
  assert.equal(badRevoke.ok, false);

  const revoked = revokeCrossTenantCertificate(
    issued.certificate.id,
    "Chargeback dispute upheld by processor",
    "Risk Lead",
  );
  assert.equal(revoked.ok, true);

  const verifyRevoked = verifyCertificateByCode(
    issued.certificate.verificationCode,
    getPlatformCertsSnapshot().ledger,
  );
  assert.equal(verifyRevoked.status, "revoked");
  assert.ok(verifyRevoked.message.includes("Chargeback dispute"));

  const reinstated = reinstateCrossTenantCertificate(issued.certificate.id, "Risk Lead");
  assert.equal(reinstated?.status, "active");
});

test("policy update enforces mandatory QR seal and aggregates tenant adoption summary", () => {
  resetPlatformCertsStore();
  const policy = updatePlatformCertPolicy(
    {
      mandatoryQrSeal: true,
      verificationDomainPattern: "https://trust.{tenant}.io/verify/{code}",
      defaultExpiryDays: 365,
    },
    "Platform CISO",
  );
  assert.equal(policy.defaultExpiryDays, 365);
  assert.ok(getPlatformCertsSnapshot().templates.every((t) => t.qr.enabled));

  const summary = getTenantCertificateSummary(getPlatformCertsSnapshot());
  assert.ok(summary.length >= 3);
  assert.ok(summary.some((row) => row.tenantId === "tenant-alpha" && row.totalIssued >= 2));
});
