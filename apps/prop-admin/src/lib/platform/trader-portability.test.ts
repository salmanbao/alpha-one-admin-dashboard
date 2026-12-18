import test from "node:test";
import assert from "node:assert/strict";
import {
  applyPiiMasking,
  buildErasureReceiptJson,
  buildGdprDsarFiles,
  buildJsonlString,
  buildSafeCsvString,
  buildXlsxUint8Array,
  CANONICAL_TRADER_FIELDS,
  coerceCountryIso2,
  computeBatchIdempotencyHash,
  computeUpsertFieldDiffs,
  enrichTraderToCanonical28,
  formatCsvCell,
  maskEmailPii,
  maskPhonePii,
  normalizeImportDate,
  parseXlsxBuffer,
  sanitizeSpreadsheetCell,
  stripCurrencyToNumber,
} from "./trader-portability";
import {
  autoMapMigrationHeaders,
  buildMigrationErrorReportCsv,
  MAX_MIGRATION_ROWS,
  normalizeMigrationRows,
  parseMigrationCsv,
  SAMPLE_LEGACY_CSV,
} from "../../modules/trading/migration-utils";
import type { Trader } from "./mock-data";

test("CSV formula injection neutralization blocks DDE, HYPERLINK, arithmetic, and control prefixes", () => {
  const payloads = [
    "=cmd|' /C calc'!A0",
    '=HYPERLINK("http://evil.example","Click")',
    "+1+1",
    "-2+3",
    "@SUM(1+1)",
    "\t=1+1",
    "\r=1+1",
    "  =IMPORTXML(\"http://x\",\"//a\")",
  ];

  for (const payload of payloads) {
    const sanitized = sanitizeSpreadsheetCell(payload);
    assert.ok(
      sanitized.startsWith("'"),
      `Expected leading apostrophe for formula payload: ${JSON.stringify(payload)}`,
    );
    const csvCell = formatCsvCell(payload);
    assert.ok(
      csvCell.startsWith("\"'") && csvCell.endsWith('"'),
      `Expected RFC 4180 quoted neutralized cell for ${JSON.stringify(payload)}, got ${csvCell}`,
    );
  }

  // Normal strings and numbers remain clean
  assert.equal(sanitizeSpreadsheetCell("Elena Althaus"), "Elena Althaus");
  assert.equal(sanitizeSpreadsheetCell(-1250.5), "-1250.5");
  assert.equal(formatCsvCell(-1250.5), "-1250.5");
  assert.equal(formatCsvCell("Normal, Name"), '"Normal, Name"');
});

test("Canonical 28-field schema contains all 28 fields and round-trips through CSV and XLSX", async () => {
  assert.equal(CANONICAL_TRADER_FIELDS.length, 28);

  const sampleTrader: Trader = {
    id: "trd-101",
    tenantId: "tenant-alpha",
    name: "=cmd|' /C calc'!A0",
    email: "nadia@alphacapital.io",
    country: "United Arab Emirates",
    status: "active",
    challengePhase: "funded",
    accountBalance: 100000,
    equity: 109150,
    totalPnl: 9150,
    trades: 84,
    winRate: 63.5,
    joinedAt: "2024-08-14",
  };

  const canonical = enrichTraderToCanonical28({
    trader: sampleTrader,
    effectiveStatus: "active",
    accounts: [],
    payouts: [],
  });

  assert.equal(canonical.country_iso2, "AE");
  assert.equal(canonical.funded_contract_signed, "Signed");

  // CSV with watermark neutralizes the malicious trader name
  const csv = buildSafeCsvString(
    [canonical],
    CANONICAL_TRADER_FIELDS.map((f) => ({
      key: f.key,
      header: f.key,
      value: (r) => r[f.key],
    })),
    {
      exportedBy: "Sarah Chen",
      tenantId: "tenant-alpha",
      exportedAtIso: "2025-05-20T10:00:00Z",
      piiMode: "masked",
      justification: "Monthly audit",
    },
  );
  assert.ok(csv.includes("# WATERMARK | exported_by=Sarah Chen"));
  assert.ok(csv.includes("\"'=cmd|' /C calc'!A0\""));

  // JSONL includes watermark record
  const jsonl = buildJsonlString(
    [canonical],
    [{ key: "trader_id", header: "trader_id", value: (r) => r.trader_id }],
    {
      exportedBy: "Sarah Chen",
      tenantId: "tenant-alpha",
      exportedAtIso: "2025-05-20T10:00:00Z",
      piiMode: "masked",
    },
  );
  const jsonLines = jsonl.split("\n").map((l) => JSON.parse(l));
  assert.equal(jsonLines.length, 2);
  assert.equal(jsonLines[0]._watermark.exportedBy, "Sarah Chen");
  assert.equal(jsonLines[1].trader_id, "trd-101");

  // Multi-sheet XLSX round-trip via JSZip
  const xlsxBytes = await buildXlsxUint8Array([
    {
      name: "Traders",
      headers: ["full_name", "email", "equity"],
      rows: [["=HYPERLINK(\"http://bad\")", "nadia@alphacapital.io", 109150]],
    },
    {
      name: "Metadata",
      headers: ["exported_by"],
      rows: [["Sarah Chen"]],
    },
  ]);
  const parsedXlsx = await parseXlsxBuffer(xlsxBytes);
  assert.deepEqual(parsedXlsx.headers, ["full_name", "email", "equity"]);
  assert.equal(parsedXlsx.rows.length, 1);
  assert.equal(parsedXlsx.rows[0].full_name, "'=HYPERLINK(\"http://bad\")");
  assert.equal(parsedXlsx.rows[0].email, "nadia@alphacapital.io");
  assert.equal(parsedXlsx.rows[0].equity, "109150");
});

test("PII masking masks email and phone accurately", () => {
  assert.equal(maskEmailPii("alex.mercer@alphacapital.io"), "a***@alphacapital.io");
  assert.equal(maskPhonePii("+1-555-824-9914"), "***-***-9914");

  const canonical = enrichTraderToCanonical28({
    trader: {
      id: "t1",
      tenantId: "tenant-alpha",
      name: "Alex Mercer",
      email: "alex.mercer@alphacapital.io",
      country: "US",
      status: "active",
      accountBalance: 50000,
      equity: 50000,
      totalPnl: 1200,
      trades: 12,
      winRate: 58,
      joinedAt: "2025-01-01",
    },
    effectiveStatus: "active",
    accounts: [],
    payouts: [],
  });

  const masked = applyPiiMasking(canonical, true);
  assert.equal(masked.email, "a***@alphacapital.io");
  assert.ok(masked.phone.startsWith("***-***-"));
});

test("Value normalizers handle ISO-2 countries, currency strings, and mixed dates", () => {
  assert.equal(coerceCountryIso2("United Kingdom"), "GB");
  assert.equal(coerceCountryIso2("de"), "DE");
  assert.equal(stripCurrencyToNumber("$108,420.50"), 108420.5);
  assert.equal(stripCurrencyToNumber("($350)"), -350);
  assert.equal(normalizeImportDate("14/08/2024").iso, "2024-08-14");
  assert.equal(normalizeImportDate("01/19/2025").iso, "2025-01-19");
  assert.equal(normalizeImportDate("2025-03-04").iso, "2025-03-04");
});

test("Migration 28-field auto-mapping, upsert diffing, geo-sanction check, and error CSV report", () => {
  assert.equal(MAX_MIGRATION_ROWS, 500_000);
  const parsed = parseMigrationCsv(SAMPLE_LEGACY_CSV);
  const mapping = autoMapMigrationHeaders(parsed.headers);
  assert.equal(Object.keys(mapping).length, 28);

  const normalized = normalizeMigrationRows(
    [
      ...parsed.rows,
      {
        ...parsed.rows[0],
        email: "sanctioned@example.com",
        country_iso2: "Iran",
        account_id: "MT5-SANCTION-99",
      },
    ],
    mapping,
    {
      traderProfiles: true,
      accountSnapshots: true,
      tradingSummary: true,
      kycStatus: true,
    },
    new Map([["nadia.almansoor@example.com", "trd-existing-1"]]),
    {
      importMode: "upsert",
      blockedCountries: ["IR", "KP"],
      existingRecordsByEmail: new Map([
        [
          "nadia.almansoor@example.com",
          {
            id: "trd-existing-1",
            fullName: "Nadia Al-Mansoor",
            country: "AE",
            challengePhase: "phase-2",
            equity: 100000,
          },
        ],
      ]),
    },
  );

  assert.equal(normalized[0].action, "upsert");
  assert.ok(
    normalized[0].upsertDiffs?.some(
      (d) => d.field === "challengePhase" && d.from === "phase-2" && d.to === "funded",
    ),
  );
  const sanctionedRow = normalized[normalized.length - 1];
  assert.ok(sanctionedRow.sanctionFlag?.includes("IR"));

  const errCsv = buildMigrationErrorReportCsv(normalized);
  assert.ok(errCsv.includes("_error_reason"));
  assert.ok(errCsv.includes("sanctioned@example.com"));

  // Upsert diff never clobbers empty incoming fields
  const diffs = computeUpsertFieldDiffs(
    { fullName: "Keep Me", country: "US" },
    { fullName: "", country: "GB" },
    ["fullName", "country"],
  );
  assert.deepEqual(diffs, [{ field: "country", from: "US", to: "GB" }]);

  // Deterministic idempotency key
  const h1 = computeBatchIdempotencyHash("tenant-alpha", "batch.csv", 100, "a@b.com");
  const h2 = computeBatchIdempotencyHash("tenant-alpha", "batch.csv", 100, "A@B.COM");
  assert.equal(h1, h2);
});

test("GDPR Art. 20 DSAR bundle and Art. 17 erasure receipt generate complete manifests with SHA-256", async () => {
  const dsar = await buildGdprDsarFiles({
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    exportedBy: "Sarah Chen",
    trader: {
      id: "trd-42",
      tenantId: "tenant-alpha",
      name: "Elena Althaus",
      email: "elena@example.com",
      country: "DE",
      status: "active",
      challengePhase: "funded",
      accountBalance: 100000,
      equity: 112000,
      totalPnl: 12000,
      trades: 45,
      winRate: 62,
      joinedAt: "2025-01-10",
    },
    effectiveStatus: "active",
    accounts: [],
    positions: [],
    payouts: [],
    auditEntries: [],
  });

  assert.equal(Object.keys(dsar.files).length, 7);
  assert.ok(dsar.bundleSha256.length === 64);
  const manifest = JSON.parse(dsar.manifestJson);
  assert.equal(manifest.schema, "pfaas.gdpr.art20.dsar.v1");
  assert.equal(manifest.subjectTraderId, "trd-42");

  const receipt = await buildErasureReceiptJson({
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    traderId: "trd-42",
    traderEmail: "elena@example.com",
    requestedBy: "Sarah Chen",
    reason: "GDPR Article 17 Verified Data Subject Request",
  });
  assert.equal(receipt.receiptSha256.length, 64);
  assert.ok(receipt.json.includes("pfaas.gdpr.art17.erasure-receipt.v1"));
});
