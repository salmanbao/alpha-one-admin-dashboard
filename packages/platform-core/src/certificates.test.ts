import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCertificateSvg,
  buildVerificationUrl,
  computeCertFingerprint,
  createDefaultCertFields,
  createSeedGlobalTemplates,
  formatCertDate,
  generateVerificationCode,
  interpolateCertText,
  serializeCertificatesCsv,
  validateCertTemplate,
  verifyCertificateByCode,
  type IssuedCertificateRecord,
} from "./certificates";

const SAMPLE_DATA = {
  traderName: "elena rostova",
  accountSize: "$100,000",
  challengeName: "2-Step Evaluation",
  payoutAmount: "$8,420.00",
  profitSplit: "85%",
  issuedDateIso: "2026-04-14T10:30:00.000Z",
  verificationCode: "CERT-7A9C-4F12",
  firmName: "Alpha Capital Funding",
};

test("formatCertDate formats ISO timestamps across all supported patterns", () => {
  assert.equal(formatCertDate("2026-04-14T10:30:00.000Z", "DD MMM YYYY"), "14 Apr 2026");
  assert.equal(formatCertDate("2026-04-14T10:30:00.000Z", "YYYY-MM-DD"), "2026-04-14");
  assert.equal(formatCertDate("2026-04-14T10:30:00.000Z", "MMM DD, YYYY"), "Apr 14, 2026");
  assert.equal(formatCertDate("2026-04-14T10:30:00.000Z", "DD/MM/YYYY"), "14/04/2026");
});

test("interpolateCertText substitutes variables, applies casing, and truncates cleanly", () => {
  const name = interpolateCertText("{{trader_name}}", SAMPLE_DATA, {
    textCase: "capitalize",
  });
  assert.equal(name, "Elena Rostova");

  const metric = interpolateCertText(
    "Payout {{payout_amount}} ({{profit_split}}) on {{issued_date}}",
    SAMPLE_DATA,
    { textCase: "uppercase", dateFormat: "YYYY-MM-DD" },
  );
  assert.equal(metric, "PAYOUT $8,420.00 (85%) ON 2026-04-14");

  const truncated = interpolateCertText("{{firm_name}} — {{challenge_name}}", SAMPLE_DATA, {
    maxChars: 14,
  });
  assert.equal(truncated.length, 14);
  assert.ok(truncated.endsWith("…"));
});

test("generateVerificationCode and computeCertFingerprint produce deterministic formatted tokens", () => {
  const c1 = generateVerificationCode("seed-cert-1");
  const c2 = generateVerificationCode("seed-cert-1");
  assert.equal(c1, c2);
  assert.match(c1, /^CERT-[A-F0-9]{4}-[A-F0-9]{4}$/);

  const fp1 = computeCertFingerprint({
    id: "cert-1",
    verificationCode: c1,
    traderEmail: "elena@example.com",
    certType: "funded_trader",
    issuedAt: "2026-04-14T10:30:00.000Z",
    metricDisplay: "$100,000 Funded",
  });
  const fp2 = computeCertFingerprint({
    id: "cert-1",
    verificationCode: c1,
    traderEmail: "ELENA@EXAMPLE.COM",
    certType: "funded_trader",
    issuedAt: "2026-04-14T10:30:00.000Z",
    metricDisplay: "$100,000 Funded",
  });
  assert.equal(fp1, fp2);
  assert.match(fp1, /^PF-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);
});

test("buildVerificationUrl substitutes tenant slug and verification code", () => {
  const url = buildVerificationUrl(
    "CERT-7A9C-4F12",
    "https://verify.{tenant}.pfaas.io/c/{code}",
    "Alpha Capital Funding",
  );
  assert.equal(url, "https://verify.alpha-capital-funding.pfaas.io/c/CERT-7A9C-4F12");
});

test("validateCertTemplate rejects invalid templates and accepts seed templates", () => {
  const seeds = createSeedGlobalTemplates();
  assert.equal(seeds.length, 4);
  for (const tpl of seeds) {
    const res = validateCertTemplate(tpl);
    assert.equal(res.valid, true, `Expected ${tpl.id} to be valid: ${res.errors.join("; ")}`);
  }

  const bad = validateCertTemplate({
    name: "A",
    theme: "classic-gold",
    fields: [],
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 2);
});

test("buildCertificateSvg embeds interpolated fields, signatory, QR image, and hash seal", () => {
  const tpl = createSeedGlobalTemplates()[0];
  const svg = buildCertificateSvg(tpl, SAMPLE_DATA, {
    qrDataUrl: "data:image/png;base64,FAKEQR",
    showHashFooter: true,
    fingerprint: "PF-1111-2222-3333-4444",
    verificationUrl: "https://verify.alpha.pfaas.io/c/CERT-7A9C-4F12",
  });

  assert.ok(svg.startsWith("<svg"));
  assert.ok(svg.includes("Elena Rostova"));
  assert.ok(svg.includes("ALPHA CAPITAL FUNDING"));
  assert.ok(svg.includes("data:image/png;base64,FAKEQR"));
  assert.ok(svg.includes("PF-1111-2222-3333-4444"));
  assert.ok(svg.includes("Marcus Vance"));
});

test("verifyCertificateByCode classifies valid, revoked, expired, superseded, and unknown codes", () => {
  const base: IssuedCertificateRecord = {
    id: "CERT-1001",
    verificationCode: "CERT-AAAA-1111",
    fingerprint: "PF-0001-0002-0003-0004",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    templateId: "gtpl-funded-gold",
    templateName: "Official Funded Trader",
    certType: "funded_trader",
    traderId: "t-1",
    traderName: "Elena Rostova",
    traderEmail: "elena@example.com",
    accountId: "ACC-9001",
    accountSize: "$100,000",
    challengeName: "2-Step Evaluation",
    payoutAmount: "$0",
    profitSplit: "80%",
    metricDisplay: "$100,000 Funded Account",
    status: "active",
    issuedAt: "2026-04-01T00:00:00.000Z",
    issuedBy: "Admin",
    emailSentCount: 1,
    verificationCount: 2,
  };

  const ledger: IssuedCertificateRecord[] = [
    base,
    {
      ...base,
      id: "CERT-1002",
      verificationCode: "CERT-BBBB-2222",
      status: "revoked",
      revokedAt: "2026-04-05T00:00:00.000Z",
      revokedReason: "Chargeback fraud confirmed",
    },
    {
      ...base,
      id: "CERT-1003",
      verificationCode: "CERT-CCCC-3333",
      status: "active",
      expiresAt: "2026-03-01T00:00:00.000Z",
    },
    {
      ...base,
      id: "CERT-1004",
      verificationCode: "CERT-DDDD-4444",
      status: "superseded",
      supersededById: "CERT-1005",
    },
  ];

  const valid = verifyCertificateByCode("cert-aaaa-1111", ledger, "2026-04-10T00:00:00.000Z");
  assert.equal(valid.status, "valid");

  const revoked = verifyCertificateByCode("CERT-BBBB-2222", ledger, "2026-04-10T00:00:00.000Z");
  assert.equal(revoked.status, "revoked");
  assert.ok(revoked.message.includes("Chargeback fraud confirmed"));

  const expired = verifyCertificateByCode("CERT-CCCC-3333", ledger, "2026-04-10T00:00:00.000Z");
  assert.equal(expired.status, "expired");

  const superseded = verifyCertificateByCode("CERT-DDDD-4444", ledger, "2026-04-10T00:00:00.000Z");
  assert.equal(superseded.status, "superseded");
  assert.ok(superseded.message.includes("CERT-1005"));

  const missing = verifyCertificateByCode("CERT-ZZZZ-9999", ledger, "2026-04-10T00:00:00.000Z");
  assert.equal(missing.status, "not_found");
});

test("serializeCertificatesCsv produces RFC-4180 escaped CSV output", () => {
  const fields = createDefaultCertFields("payout", "obsidian-exec");
  assert.ok(fields.length >= 6);

  const csv = serializeCertificatesCsv([
    {
      id: "CERT-2001",
      verificationCode: "CERT-1234-ABCD",
      fingerprint: "PF-AAAA-BBBB-CCCC-DDDD",
      tenantId: "tenant-alpha",
      tenantName: 'Alpha, "Prime" Capital',
      templateId: "gtpl-payout-obsidian",
      templateName: "Verified Profit Payout",
      certType: "payout",
      traderId: "t-2",
      traderName: "Marcus Chen",
      traderEmail: "marcus@example.com",
      accountId: "ACC-4421",
      accountSize: "$200,000",
      challengeName: "2-Step Pro",
      payoutAmount: "$12,450.00",
      profitSplit: "90%",
      metricDisplay: "$12,450.00 Payout",
      status: "active",
      issuedAt: "2026-04-12T12:00:00.000Z",
      issuedBy: "Treasury Desk",
      emailSentCount: 1,
      verificationCount: 5,
    },
  ]);

  const lines = csv.split("\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith("Certificate ID,Verification Code"));
  assert.ok(lines[1].includes('"Alpha, ""Prime"" Capital"'));
  assert.ok(lines[1].includes('"$12,450.00 Payout"'));
});
