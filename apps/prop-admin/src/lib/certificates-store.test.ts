import test from "node:test";
import assert from "node:assert/strict";
import {
  addPropCertFont,
  adoptGlobalCertTemplate,
  clonePropCertTemplate,
  deletePropCertFont,
  deletePropCertificate,
  deletePropCertTemplate,
  getPropCertsSnapshot,
  issuePropCertificate,
  recordCertificateEmailResent,
  reinstatePropCertificate,
  reissuePropCertificate,
  resetPropCertsStore,
  revokePropCertificate,
  savePropCertTemplate,
  togglePropCertFont,
  updatePropCertificate,
} from "./certificates-store";
import { verifyCertificateByCode } from "@pfaas/platform-core";

test("prop firm template CRUD, cloning, and adopting from global catalog", () => {
  resetPropCertsStore();
  const startCount = getPropCertsSnapshot().templates.length;
  assert.ok(startCount >= 4);

  const saved = savePropCertTemplate({
    name: "VIP Emerald Payout Award",
    description: "Custom firm template for VIP payouts over $10K",
    certType: "payout",
    triggerEvent: "payout.completed",
    theme: "emerald-inst",
    active: true,
    autoIssueOnTrigger: true,
    actor: "Firm Admin",
  });
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  assert.equal(getPropCertsSnapshot().templates.length, startCount + 1);

  const updated = savePropCertTemplate({
    id: saved.template.id,
    name: "VIP Emerald Payout Award v2",
    description: saved.template.description,
    certType: saved.template.certType,
    triggerEvent: saved.template.triggerEvent,
    theme: saved.template.theme,
    active: true,
    autoIssueOnTrigger: false,
    actor: "Firm Admin",
  });
  assert.equal(updated.ok, true);
  if (updated.ok) assert.equal(updated.template.version, 2);

  const cloned = clonePropCertTemplate(saved.template.id, "Firm Admin");
  assert.ok(cloned);
  assert.equal(deletePropCertTemplate(cloned.id), true);

  const globalId = getPropCertsSnapshot().globalCatalog[0]?.id;
  assert.ok(globalId);
  const adopted = adoptGlobalCertTemplate(globalId, "Firm Admin");
  assert.ok(adopted);
  assert.equal(adopted.sourceGlobalId, globalId);
});

test("issued certificate lifecycle: issue, edit, resend email, revoke, reinstate, reissue, delete", () => {
  resetPropCertsStore();
  const issued = issuePropCertificate({
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital Funding",
    templateId: "ftpl-1",
    traderName: "Jonas Lind",
    traderEmail: "jonas.lind@traders.io",
    accountId: "ALP-100K-5501",
    accountSize: "$100,000",
    challengeName: "2-Step Pro",
    metricDisplay: "$100,000 Funded Account",
    actor: "Ops Admin",
  });
  assert.equal(issued.ok, true);
  if (!issued.ok) return;

  const certId = issued.certificate.id;
  const origFp = issued.certificate.fingerprint;

  // Edit recomputes cryptographic fingerprint
  const edited = updatePropCertificate(certId, { metricDisplay: "$150,000 Funded Account" });
  assert.ok(edited);
  assert.notEqual(edited.fingerprint, origFp);

  // Resend increments email delivery counter
  const resent = recordCertificateEmailResent(certId);
  assert.equal(resent?.emailSentCount, 2);

  // Revoke enforces minimum reason length
  const shortRevoke = revokePropCertificate(certId, "bad", "Risk Lead");
  assert.equal(shortRevoke.ok, false);

  const revoked = revokePropCertificate(
    certId,
    "Chargeback confirmed by payment processor",
    "Risk Lead",
  );
  assert.equal(revoked.ok, true);
  assert.equal(
    verifyCertificateByCode(issued.certificate.verificationCode, getPropCertsSnapshot().issued)
      .status,
    "revoked",
  );

  // Reinstate restores active status
  const reinstated = reinstatePropCertificate(certId);
  assert.equal(reinstated?.status, "active");

  // Reissue marks old as superseded and mints replacement with new code
  const reissued = reissuePropCertificate(certId, "Ops Admin");
  assert.equal(reissued.ok, true);
  if (!reissued.ok) return;
  assert.equal(reissued.previous.status, "superseded");
  assert.equal(reissued.previous.supersededById, reissued.replacement.id);
  assert.notEqual(reissued.replacement.verificationCode, issued.certificate.verificationCode);

  const oldCheck = verifyCertificateByCode(
    issued.certificate.verificationCode,
    getPropCertsSnapshot().issued,
  );
  assert.equal(oldCheck.status, "superseded");

  assert.equal(deletePropCertificate(reissued.replacement.id), true);
});

test("custom font registry persists uploaded fonts and protects builtin system fonts", () => {
  resetPropCertsStore();
  const added = addPropCertFont({
    name: "Cormorant Garamond Bold",
    family: "Cormorant Garamond",
    style: "normal",
    weight: "700",
    format: "WOFF2",
    sizeBytes: 51200,
    actor: "Brand Manager",
  });
  assert.equal(added.ok, true);
  if (!added.ok) return;

  const toggled = togglePropCertFont(added.font.id, false);
  assert.equal(toggled?.active, false);

  // Builtin fonts cannot be deleted
  assert.equal(deletePropCertFont("font-builtin-georgia"), false);
  // Uploaded fonts can be deleted
  assert.equal(deletePropCertFont(added.font.id), true);
});
