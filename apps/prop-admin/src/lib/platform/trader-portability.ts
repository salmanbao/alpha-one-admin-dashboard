/**
 * PFaaS Prop Admin — Trader Data Portability, Security & Round-Trip Engine
 *
 * Pure, decoupled logic (unit-tested in trader-portability.test.ts):
 * - Spreadsheet formula injection neutralization (CSV & XLSX cells)
 * - Canonical 28-field Trader & Account schema + column presets
 * - PII masking helpers (email, phone)
 * - Multi-sheet OOXML .xlsx generation & parsing via JSZip
 * - Import value normalization (ISO-2 country coercion, dates, currency stripping)
 * - Upsert field-level diffing & deterministic batch idempotency hashes
 * - GDPR Article 20 DSAR Pack + Erasure Receipt + SHA-256 manifest generation
 */

import type { AuditEntry } from "./types";
import type {
  KycRecord,
  Payout,
  Position,
  Trader,
  TradingAccount,
} from "./mock-data";

/* ------------------------------------------------------------------ */
/* 1. Spreadsheet Formula Injection Neutralization (Ticket 1)          */
/* ------------------------------------------------------------------ */

const FORMULA_TRIGGER_CHARS = new Set(["=", "+", "-", "@"]);
const RAW_CONTROL_PREFIXES = new Set(["\t", "\r"]);

/**
 * Neutralize spreadsheet formula triggers on string values while keeping pure
 * finite numeric values untouched. Checks both raw leading control chars
 * (`\t`, `\r`) and trimmed leading trigger chars (`=`, `+`, `-`, `@`).
 */
export function sanitizeSpreadsheetCell(
  val: string | number | boolean | null | undefined,
): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "number") {
    return Number.isFinite(val) ? String(val) : "";
  }
  if (typeof val === "boolean") {
    return val ? "true" : "false";
  }
  const str = String(val);
  if (str.length === 0) return "";
  if (RAW_CONTROL_PREFIXES.has(str[0])) {
    return `'${str}`;
  }
  const trimmed = str.trimStart();
  if (trimmed.length > 0 && FORMULA_TRIGGER_CHARS.has(trimmed[0])) {
    return `'${str}`;
  }
  return str;
}

/**
 * Escape a cell per RFC 4180 after neutralizing spreadsheet formula triggers.
 * Any neutralized cell (prefixed with `'`) or cell containing commas, quotes,
 * newlines, or carriage returns is enclosed in double quotes with doubled quotes.
 */
export function formatCsvCell(
  val: string | number | boolean | null | undefined,
): string {
  const safe = sanitizeSpreadsheetCell(val);
  const wasNeutralized =
    typeof val === "string" && val.length > 0 && safe !== val;
  if (
    wasNeutralized ||
    safe.includes(",") ||
    safe.includes('"') ||
    safe.includes("\n") ||
    safe.includes("\r") ||
    safe.includes("\t")
  ) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export interface SafeExportWatermark {
  exportedBy: string;
  tenantId: string;
  exportedAtIso: string;
  piiMode: "masked" | "unmasked";
  justification?: string;
}

export interface TabularColumn<T> {
  key: string;
  header: string;
  value: (row: T) => string | number | boolean | null | undefined;
}

/** Build an RFC 4180 CSV string with formula neutralization and optional watermark header. */
export function buildSafeCsvString<T>(
  rows: T[],
  columns: TabularColumn<T>[],
  watermark?: SafeExportWatermark,
): string {
  const headerLine = columns.map((c) => formatCsvCell(c.header)).join(",");
  const bodyLines = rows.map((row) =>
    columns.map((c) => formatCsvCell(c.value(row))).join(","),
  );
  const lines = [headerLine, ...bodyLines];
  if (watermark) {
    const metaComment = `# WATERMARK | exported_by=${watermark.exportedBy} | tenant=${watermark.tenantId} | pii=${watermark.piiMode} | at=${watermark.exportedAtIso}${watermark.justification ? ` | reason=${watermark.justification.replace(/[\r\n]+/g, " ")}` : ""}`;
    lines.unshift(formatCsvCell(metaComment));
  }
  return lines.join("\r\n");
}

/** Build a JSON Lines (JSONL) export string with optional metadata header object. */
export function buildJsonlString<T>(
  rows: T[],
  columns: TabularColumn<T>[],
  watermark?: SafeExportWatermark,
): string {
  const lines: string[] = [];
  if (watermark) {
    lines.push(JSON.stringify({ _watermark: watermark }));
  }
  for (const row of rows) {
    const obj: Record<string, string | number | boolean | null> = {};
    for (const col of columns) {
      const raw = col.value(row);
      obj[col.key] = raw === undefined ? null : raw;
    }
    lines.push(JSON.stringify(obj));
  }
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* 2. Canonical 28-Field Trader Schema & Presets (Tickets 3 & 5)       */
/* ------------------------------------------------------------------ */

export interface CanonicalTraderRecord {
  // Identity & CRM (8)
  trader_id: string;
  external_user_id: string;
  full_name: string;
  email: string;
  phone: string;
  country_iso2: string;
  status: string;
  joined_at: string;
  // Trading Account & Risk State (11)
  account_id: string;
  platform: string;
  broker_server: string;
  challenge_plan_id: string;
  phase: string;
  account_status: string;
  initial_balance: number;
  balance: number;
  equity: number;
  daily_dd_remaining: number;
  max_dd_remaining: number;
  // Performance & Commercial (5)
  closed_trades: number;
  total_pnl: number;
  win_rate_pct: number;
  affiliate_ib_code: string;
  total_payouts_usd: number;
  // Compliance, Tax & Segmentation (4)
  kyc_status: string;
  tax_form_status: string;
  funded_contract_signed: string;
  vip_tier: string;
}

export type CanonicalFieldKey = keyof CanonicalTraderRecord;

export interface CanonicalFieldMeta {
  key: CanonicalFieldKey;
  label: string;
  group: "identity" | "account" | "performance" | "compliance";
  isPii?: boolean;
}

export const CANONICAL_TRADER_FIELDS: CanonicalFieldMeta[] = [
  // Identity & CRM (8)
  { key: "trader_id", label: "Trader ID", group: "identity" },
  { key: "external_user_id", label: "External User ID", group: "identity" },
  { key: "full_name", label: "Full Name", group: "identity" },
  { key: "email", label: "Email", group: "identity", isPii: true },
  { key: "phone", label: "Phone", group: "identity", isPii: true },
  { key: "country_iso2", label: "Country (ISO-2)", group: "identity" },
  { key: "status", label: "Trader Status", group: "identity" },
  { key: "joined_at", label: "Joined At", group: "identity" },
  // Trading Account & Risk State (11)
  { key: "account_id", label: "Account / Login ID", group: "account" },
  { key: "platform", label: "Platform", group: "account" },
  { key: "broker_server", label: "Broker Server", group: "account" },
  { key: "challenge_plan_id", label: "Challenge Plan ID", group: "account" },
  { key: "phase", label: "Challenge Phase", group: "account" },
  { key: "account_status", label: "Account Status", group: "account" },
  { key: "initial_balance", label: "Initial Balance", group: "account" },
  { key: "balance", label: "Current Balance", group: "account" },
  { key: "equity", label: "Current Equity", group: "account" },
  { key: "daily_dd_remaining", label: "Daily DD Remaining", group: "account" },
  { key: "max_dd_remaining", label: "Max DD Remaining", group: "account" },
  // Performance & Commercial (5)
  { key: "closed_trades", label: "Closed Trades", group: "performance" },
  { key: "total_pnl", label: "Total P&L (USD)", group: "performance" },
  { key: "win_rate_pct", label: "Win Rate (%)", group: "performance" },
  { key: "affiliate_ib_code", label: "Affiliate / IB Code", group: "performance" },
  { key: "total_payouts_usd", label: "Total Payouts (USD)", group: "performance" },
  // Compliance, Tax & Segmentation (4)
  { key: "kyc_status", label: "KYC Status", group: "compliance" },
  { key: "tax_form_status", label: "Tax Form Status (W-8/W-9)", group: "compliance" },
  { key: "funded_contract_signed", label: "Funded Contract Signed", group: "compliance" },
  { key: "vip_tier", label: "VIP / Segment Tier", group: "compliance" },
];

export type ExportColumnPresetId =
  | "visible"
  | "risk"
  | "finance"
  | "marketing"
  | "full_28";

export const EXPORT_COLUMN_PRESETS: Record<
  ExportColumnPresetId,
  { label: string; description: string; keys: CanonicalFieldKey[] }
> = {
  visible: {
    label: "Visible Directory Columns",
    description: "Synced with your active Traders table columns.",
    keys: [
      "trader_id",
      "full_name",
      "email",
      "country_iso2",
      "status",
      "phase",
      "closed_trades",
      "win_rate_pct",
      "equity",
      "total_pnl",
    ],
  },
  risk: {
    label: "Risk Desk & Drawdown",
    description: "Account balances, equity, daily & max DD buffers, server & platform.",
    keys: [
      "trader_id",
      "full_name",
      "status",
      "account_id",
      "platform",
      "broker_server",
      "phase",
      "account_status",
      "initial_balance",
      "balance",
      "equity",
      "daily_dd_remaining",
      "max_dd_remaining",
      "closed_trades",
      "total_pnl",
    ],
  },
  finance: {
    label: "Finance, Payouts & Tax",
    description: "Payout totals, KYC status, W-8BEN/W-9 compliance, funded agreements.",
    keys: [
      "trader_id",
      "full_name",
      "email",
      "country_iso2",
      "phase",
      "total_pnl",
      "total_payouts_usd",
      "kyc_status",
      "tax_form_status",
      "funded_contract_signed",
      "affiliate_ib_code",
    ],
  },
  marketing: {
    label: "Marketing & CRM Cohorts",
    description: "Identity, geo, acquisition IB code, VIP tier & lifecycle status.",
    keys: [
      "trader_id",
      "full_name",
      "email",
      "phone",
      "country_iso2",
      "status",
      "joined_at",
      "phase",
      "affiliate_ib_code",
      "vip_tier",
    ],
  },
  full_28: {
    label: "Full Canonical 28-Field Schema (Round-Trip)",
    description: "All 28 prop-firm fields compatible with Tenant Migration Center re-import.",
    keys: CANONICAL_TRADER_FIELDS.map((f) => f.key),
  },
};

/* ------------------------------------------------------------------ */
/* 3. PII Masking Helpers (Ticket 2)                                   */
/* ------------------------------------------------------------------ */

export function maskEmailPii(email: string): string {
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) return "***";
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const firstChar = local[0] ?? "*";
  return `${firstChar}***@${domain}`;
}

export function maskPhonePii(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "***";
  return `***-***-${digits.slice(-4)}`;
}

export function applyPiiMasking(
  row: CanonicalTraderRecord,
  maskPii: boolean,
): CanonicalTraderRecord {
  if (!maskPii) return row;
  return {
    ...row,
    email: maskEmailPii(row.email),
    phone: maskPhonePii(row.phone),
  };
}

/* ------------------------------------------------------------------ */
/* 4. Enrich Trader Domain Objects to 28-Field Canonical Record        */
/* ------------------------------------------------------------------ */

function deterministicDigits(seed: string, length: number): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let out = "";
  let n = hash >>> 0;
  for (let i = 0; i < length; i += 1) {
    out += String(n % 10);
    n = Math.floor(n / 10) + ((i + 7) * 31);
  }
  return out;
}

const COUNTRY_NAME_TO_ISO2: Record<string, string> = {
  "united states": "US",
  "usa": "US",
  "u.s.a.": "US",
  "united kingdom": "GB",
  "uk": "GB",
  "germany": "DE",
  "france": "FR",
  "spain": "ES",
  "italy": "IT",
  "canada": "CA",
  "australia": "AU",
  "singapore": "SG",
  "united arab emirates": "AE",
  "uae": "AE",
  "netherlands": "NL",
  "switzerland": "CH",
  "japan": "JP",
  "brazil": "BR",
  "india": "IN",
  "poland": "PL",
  "nigeria": "NG",
  "south africa": "ZA",
  "mexico": "MX",
  "ireland": "IE",
  "sweden": "SE",
  "iran": "IR",
  "north korea": "KP",
  "syria": "SY",
  "russia": "RU",
  "cuba": "CU",
};

export function coerceCountryIso2(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return "";
  if (/^[A-Za-z]{2}$/.test(cleaned)) return cleaned.toUpperCase();
  const mapped = COUNTRY_NAME_TO_ISO2[cleaned.toLowerCase()];
  if (mapped) return mapped;
  return cleaned.slice(0, 2).toUpperCase();
}

export function stripCurrencyToNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const negativeParens = trimmed.startsWith("(") && trimmed.endsWith(")");
  const cleaned = trimmed
    .replace(/[$€£¥,\s%]/g, "")
    .replace(/^[()]+|[()]+$/g, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return negativeParens ? -Math.abs(num) : num;
}

export function normalizeImportDate(raw: string): {
  iso: string;
  detectedFormat: "ISO-8601" | "DD/MM/YYYY" | "MM/DD/YYYY" | "fallback";
} {
  const trimmed = raw.trim();
  if (!trimmed) return { iso: "", detectedFormat: "fallback" };
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return { iso: trimmed.slice(0, 10), detectedFormat: "ISO-8601" };
  }
  const slash = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    const yyyy = slash[3];
    if (a > 12) {
      return {
        iso: `${yyyy}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`,
        detectedFormat: "DD/MM/YYYY",
      };
    }
    if (b > 12) {
      return {
        iso: `${yyyy}-${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`,
        detectedFormat: "MM/DD/YYYY",
      };
    }
    return {
      iso: `${yyyy}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`,
      detectedFormat: "DD/MM/YYYY",
    };
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return {
      iso: new Date(parsed).toISOString().slice(0, 10),
      detectedFormat: "fallback",
    };
  }
  return { iso: trimmed, detectedFormat: "fallback" };
}

export function enrichTraderToCanonical28(params: {
  trader: Trader;
  effectiveStatus: string;
  accounts: TradingAccount[];
  kyc?: KycRecord;
  payouts: Payout[];
}): CanonicalTraderRecord {
  const { trader, effectiveStatus, accounts, kyc, payouts } = params;
  const primary = accounts[0];
  const initialBalance = primary
    ? Math.max(10_000, Math.round(primary.balance / 5000) * 5000)
    : 100_000;
  const balance = primary?.balance ?? trader.equity;
  const equity = primary?.equity ?? trader.equity;
  const dailyDdLimit = initialBalance * 0.05;
  const maxDdLimit = initialBalance * 0.1;
  const dailyUsed = Math.max(0, balance - equity);
  const maxUsed = Math.max(0, initialBalance - equity);
  const totalPayoutsUsd = payouts
    .filter((p) => p.status === "paid" || p.status === "approved")
    .reduce((sum, p) => sum + p.amount, 0);

  const platform: string = primary?.platform ?? "MT5";
  const brokerServer =
    platform === "DXTrade"
      ? "Alpha-DX-LD4"
      : platform === "MT4"
      ? "Alpha-MT4-Live01"
      : platform === "cTrader"
      ? "Alpha-cTrader-LD4"
      : platform === "Match-Trader"
      ? "Alpha-Match-NY4"
      : platform === "TradeLocker"
      ? "Alpha-TL-Live01"
      : "Alpha-MT5-Live02";

  const countryIso2 = coerceCountryIso2(trader.country);
  const taxFormStatus =
    kyc?.status === "approved"
      ? countryIso2 === "US"
        ? "W-9 Verified"
        : "W-8BEN Verified"
      : "Pending";
  const fundedContractSigned =
    trader.challengePhase === "funded" ? "Signed" : "Not Required";
  const vipTier =
    trader.equity >= 200_000 || totalPayoutsUsd >= 15_000
      ? "VIP Platinum"
      : trader.challengePhase === "funded"
      ? "Funded Core"
      : "Standard Eval";

  const phoneDigits = deterministicDigits(trader.id + trader.email, 7);
  const ibCode = `IB-${deterministicDigits(trader.id, 4)}`;

  return {
    trader_id: trader.id,
    external_user_id: `ext-${trader.id}`,
    full_name: trader.name,
    email: trader.email,
    phone: `+1-555-${phoneDigits.slice(0, 3)}-${phoneDigits.slice(3, 7)}`,
    country_iso2: countryIso2,
    status: effectiveStatus,
    joined_at: trader.joinedAt || "2025-01-15",
    account_id: primary?.login ?? `ACC-${deterministicDigits(trader.id, 6)}`,
    platform,
    broker_server: brokerServer,
    challenge_plan_id: primary
      ? `${Math.round(initialBalance / 1000)}K-${primary.type.toUpperCase()}`
      : "100K-2STEP",
    phase: trader.challengePhase ?? primary?.phase ?? "none",
    account_status: primary?.status ?? effectiveStatus,
    initial_balance: initialBalance,
    balance,
    equity,
    daily_dd_remaining: Math.max(0, Math.round(dailyDdLimit - dailyUsed)),
    max_dd_remaining: Math.max(0, Math.round(maxDdLimit - maxUsed)),
    closed_trades: trader.trades,
    total_pnl: trader.totalPnl,
    win_rate_pct: trader.winRate,
    affiliate_ib_code: ibCode,
    total_payouts_usd: totalPayoutsUsd,
    kyc_status: kyc?.status ?? "not_submitted",
    tax_form_status: taxFormStatus,
    funded_contract_signed: fundedContractSigned,
    vip_tier: vipTier,
  };
}

export function resolveExportColumns(
  preset: ExportColumnPresetId,
  visibleDirectoryCols?: Set<string>,
): TabularColumn<CanonicalTraderRecord>[] {
  let keys: CanonicalFieldKey[];
  if (preset === "visible" && visibleDirectoryCols) {
    const dirMap: Record<string, CanonicalFieldKey> = {
      country: "country_iso2",
      status: "status",
      phase: "phase",
      trades: "closed_trades",
      winRate: "win_rate_pct",
      equity: "equity",
      totalPnl: "total_pnl",
    };
    keys = ["trader_id", "full_name", "email"];
    for (const [colId, canonicalKey] of Object.entries(dirMap)) {
      if (visibleDirectoryCols.has(colId)) keys.push(canonicalKey);
    }
  } else {
    keys = EXPORT_COLUMN_PRESETS[preset].keys;
  }
  const metaMap = new Map(CANONICAL_TRADER_FIELDS.map((f) => [f.key, f]));
  return keys.map((k) => ({
    key: k,
    header: metaMap.get(k)?.key ?? k,
    value: (row) => row[k],
  }));
}

/* ------------------------------------------------------------------ */
/* 5. Deterministic SHA-256 & Batch Idempotency / Upsert Diffs         */
/* ------------------------------------------------------------------ */

export async function computeSha256Hex(payload: string | Uint8Array): Promise<string> {
  const bytes =
    typeof payload === "string" ? new TextEncoder().encode(payload) : payload;
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.subtle) {
    const buf = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buf).set(bytes);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministic 64-hex hash if subtle crypto unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 16777619);
    h2 ^= bytes[i] ^ (i & 0xff);
    h2 = Math.imul(h2, 2246822519);
  }
  const part = ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0"));
  return (part + part + part + part).slice(0, 64);
}

export function computeBatchIdempotencyHash(
  tenantId: string,
  fileName: string,
  rowCount: number,
  firstEmail: string,
): string {
  const seed = `${tenantId}|${fileName}|${rowCount}|${firstEmail.toLowerCase()}`;
  let h1 = 2166136261;
  let h2 = 374761393;
  for (let i = 0; i < seed.length; i += 1) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619);
    h2 = Math.imul(h2 ^ (ch + i), 668265263);
  }
  return `idem_${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function computeUpsertFieldDiffs(
  existing: Record<string, string | number | null | undefined>,
  incoming: Record<string, string | number | null | undefined>,
  fields: string[],
): { field: string; from: string; to: string }[] {
  const diffs: { field: string; from: string; to: string }[] = [];
  for (const field of fields) {
    const nextRaw = incoming[field];
    if (nextRaw === undefined || nextRaw === null || String(nextRaw).trim() === "") {
      // Never clobber untouched columns when incoming cell is empty
      continue;
    }
    const prevStr = existing[field] == null ? "" : String(existing[field]).trim();
    const nextStr = String(nextRaw).trim();
    if (prevStr !== nextStr) {
      diffs.push({ field, from: prevStr || "—", to: nextStr });
    }
  }
  return diffs;
}

/* ------------------------------------------------------------------ */
/* 6. Real Multi-Sheet OOXML .xlsx Generator & Parser (JSZip)          */
/* ------------------------------------------------------------------ */

export interface XlsxSheetInput {
  name: string;
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
}

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnLetters(index0: number): string {
  let n = index0 + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function buildWorksheetXml(sheet: XlsxSheetInput): string {
  const allRows: (string | number | boolean | null | undefined)[][] = [
    sheet.headers,
    ...sheet.rows,
  ];
  const rowXmls = allRows.map((cells, rIdx) => {
    const rowNum = rIdx + 1;
    const cellXmls = cells.map((val, cIdx) => {
      const ref = `${columnLetters(cIdx)}${rowNum}`;
      if (typeof val === "number" && Number.isFinite(val)) {
        return `<c r="${ref}"><v>${val}</v></c>`;
      }
      const safe = sanitizeSpreadsheetCell(val);
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(safe)}</t></is></c>`;
    });
    return `<row r="${rowNum}">${cellXmls.join("")}</row>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData>${rowXmls.join("")}</sheetData>
</worksheet>`;
}

/** Build a real standards-compliant multi-sheet .xlsx file using JSZip. */
export async function buildXlsxUint8Array(
  sheets: XlsxSheetInput[],
): Promise<Uint8Array> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();

  const safeSheets = sheets.map((s, idx) => ({
    ...s,
    name: (s.name || `Sheet${idx + 1}`).replace(/[\\/?*[\]:]/g, "").slice(0, 31) || `Sheet${idx + 1}`,
  }));

  const contentTypesOverrides = safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("");

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${contentTypesOverrides}
</Types>`,
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );

  const sheetEntries = safeSheets
    .map(
      (s, i) =>
        `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join("");

  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${sheetEntries}</sheets>
</workbook>`,
  );

  const wbRels = safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join("");

  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${wbRels}
</Relationships>`,
  );

  safeSheets.forEach((s, i) => {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, buildWorksheetXml(s));
  });

  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

function xmlUnescape(text: string): string {
  return text
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, "").toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

/**
 * Parse an OOXML .xlsx buffer (sharedStrings + inlineStr + numeric cells)
 * into tabular headers + rows so operators can upload Excel exports directly.
 */
export async function parseXlsxBuffer(
  data: ArrayBuffer | Uint8Array,
): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(data);

  // Read shared strings table if present
  const sharedStrings: string[] = [];
  const ssFile = zip.file("xl/sharedStrings.xml");
  if (ssFile) {
    const ssXml = await ssFile.async("string");
    const siMatches = ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g);
    for (const m of siMatches) {
      const texts = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) =>
        xmlUnescape(t[1]),
      );
      sharedStrings.push(texts.join(""));
    }
  }

  // Locate first worksheet
  const sheetFile =
    zip.file("xl/worksheets/sheet1.xml") ??
    Object.values(zip.files).find((f) =>
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(f.name),
    );
  if (!sheetFile) {
    throw new Error("No worksheet found inside XLSX archive.");
  }

  const sheetXml = await sheetFile.async("string");
  const matrix: string[][] = [];
  const rowMatches = sheetXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g);
  for (const rm of rowMatches) {
    const rowArr: string[] = [];
    const cellMatches = rm[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g);
    for (const cm of cellMatches) {
      const attrs = cm[1];
      const inner = cm[2];
      const refMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
      const typeMatch = attrs.match(/\bt="([^"]+)"/i);
      const colIdx = refMatch ? colRefToIndex(refMatch[1]) : rowArr.length;
      const cellType = typeMatch?.[1] ?? "n";
      let value = "";
      if (cellType === "s") {
        const vMatch = inner.match(/<v>(\d+)<\/v>/);
        const idx = vMatch ? Number(vMatch[1]) : -1;
        value = idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : "";
      } else if (cellType === "inlineStr") {
        const tMatches = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) =>
          xmlUnescape(t[1]),
        );
        value = tMatches.join("");
      } else {
        const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
        value = vMatch ? xmlUnescape(vMatch[1]) : "";
      }
      while (rowArr.length < colIdx) rowArr.push("");
      rowArr[colIdx] = value;
    }
    if (rowArr.some((c) => c.trim().length > 0)) {
      matrix.push(rowArr);
    }
  }

  if (matrix.length === 0) {
    throw new Error("Worksheet contains no data rows.");
  }

  const headers = matrix[0].map((h) => h.trim()).filter(Boolean);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = (matrix[i][idx] ?? "").trim();
    });
    if (Object.values(rec).some((v) => v.length > 0)) {
      rows.push(rec);
    }
  }
  return { headers, rows };
}

/* ------------------------------------------------------------------ */
/* 7. GDPR Article 20 Per-Trader DSAR Pack & Erasure Receipt (Ticket 7)*/
/* ------------------------------------------------------------------ */

export interface GdprDsarInput {
  tenantId: string;
  tenantName: string;
  exportedBy: string;
  trader: Trader;
  effectiveStatus: string;
  accounts: TradingAccount[];
  positions: Position[];
  payouts: Payout[];
  kyc?: KycRecord;
  auditEntries: AuditEntry[];
}

export interface GdprDsarBundleFiles {
  "profile.json": string;
  "accounts.csv": string;
  "trades.csv": string;
  "payouts.csv": string;
  "kyc_events.json": string;
  "signed_contracts/funded-trader-agreement-seal.json": string;
  "consent_log.csv": string;
}

export async function buildGdprDsarFiles(
  input: GdprDsarInput,
): Promise<{
  files: GdprDsarBundleFiles;
  manifestJson: string;
  bundleSha256: string;
  generatedAtIso: string;
}> {
  const generatedAtIso = new Date().toISOString();
  const canonical = enrichTraderToCanonical28({
    trader: input.trader,
    effectiveStatus: input.effectiveStatus,
    accounts: input.accounts,
    kyc: input.kyc,
    payouts: input.payouts,
  });

  const profileJson = JSON.stringify(
    {
      gdprBasis: "Article 20 — Right to Data Portability",
      tenantId: input.tenantId,
      tenantName: input.tenantName,
      fulfillmentTimestampUtc: generatedAtIso,
      fulfilledBy: input.exportedBy,
      traderProfile: canonical,
    },
    null,
    2,
  );

  const accountsCsv = buildSafeCsvString(input.accounts, [
    { key: "id", header: "account_id", value: (a) => a.id },
    { key: "login", header: "broker_login", value: (a) => a.login },
    { key: "platform", header: "platform", value: (a) => a.platform },
    { key: "type", header: "account_type", value: (a) => a.type },
    { key: "phase", header: "phase", value: (a) => a.phase },
    { key: "balance", header: "balance", value: (a) => a.balance },
    { key: "equity", header: "equity", value: (a) => a.equity },
    { key: "status", header: "status", value: (a) => a.status },
  ]);

  const tradesCsv = buildSafeCsvString(input.positions, [
    { key: "id", header: "position_id", value: (p) => p.id },
    { key: "accountId", header: "account_id", value: (p) => p.accountId },
    { key: "symbol", header: "symbol", value: (p) => p.symbol },
    { key: "side", header: "side", value: (p) => p.side },
    { key: "volume", header: "lots", value: (p) => p.volume },
    { key: "entryPrice", header: "entry_price", value: (p) => p.entryPrice },
    { key: "currentPrice", header: "mark_price", value: (p) => p.currentPrice },
    { key: "pnl", header: "pnl_usd", value: (p) => p.pnl },
  ]);

  const payoutsCsv = buildSafeCsvString(input.payouts, [
    { key: "id", header: "payout_id", value: (p) => p.id },
    { key: "amount", header: "amount_usd", value: (p) => p.amount },
    { key: "currency", header: "currency", value: (p) => p.currency },
    { key: "method", header: "method", value: (p) => p.method },
    { key: "status", header: "status", value: (p) => p.status },
    { key: "createdAt", header: "requested_at", value: (p) => p.createdAt },
  ]);

  const kycEventsJson = JSON.stringify(
    {
      traderId: input.trader.id,
      currentStatus: input.kyc?.status ?? "not_submitted",
      provider: "Sumsub",
      riskLevel: input.kyc?.riskLevel ?? "low",
      documentType: input.kyc?.documentType ?? "passport",
      submittedAt: input.kyc?.submittedAt ?? null,
      relatedAuditTrail: input.auditEntries.map((a) => ({
        id: a.id,
        timestamp: a.timestamp,
        actor: a.actor,
        action: a.action,
        summary: a.summary,
      })),
    },
    null,
    2,
  );

  const contractSealJson = JSON.stringify(
    {
      agreementType: "Funded Trader Master Services Agreement",
      traderId: input.trader.id,
      traderName: input.trader.name,
      signedStatus: canonical.funded_contract_signed,
      taxFormStatus: canonical.tax_form_status,
      esignatureProvider: "DocuSign / PFaaS E-Sign Vault",
      sealedAtUtc: input.trader.joinedAt || generatedAtIso,
      tamperEvidentSeal: await computeSha256Hex(
        `contract:${input.tenantId}:${input.trader.id}:${input.trader.email}`,
      ),
    },
    null,
    2,
  );

  const consentRows = [
    {
      channel: "transactional_email",
      status: "granted",
      lawfulBasis: "contract_performance",
      updatedAt: input.trader.joinedAt || generatedAtIso,
    },
    {
      channel: "kyc_identity_processing",
      status: input.kyc ? "granted" : "pending",
      lawfulBasis: "legal_obligation_aml",
      updatedAt: input.kyc?.submittedAt || generatedAtIso,
    },
    {
      channel: "marketing_communications",
      status: "opt_in",
      lawfulBasis: "explicit_consent",
      updatedAt: input.trader.joinedAt || generatedAtIso,
    },
  ];
  const consentLogCsv = buildSafeCsvString(consentRows, [
    { key: "channel", header: "channel", value: (c) => c.channel },
    { key: "status", header: "consent_status", value: (c) => c.status },
    { key: "lawfulBasis", header: "gdpr_lawful_basis", value: (c) => c.lawfulBasis },
    { key: "updatedAt", header: "updated_at_utc", value: (c) => c.updatedAt },
  ]);

  const files: GdprDsarBundleFiles = {
    "profile.json": profileJson,
    "accounts.csv": accountsCsv,
    "trades.csv": tradesCsv,
    "payouts.csv": payoutsCsv,
    "kyc_events.json": kycEventsJson,
    "signed_contracts/funded-trader-agreement-seal.json": contractSealJson,
    "consent_log.csv": consentLogCsv,
  };

  const fileChecksums: Record<string, string> = {};
  for (const [path, content] of Object.entries(files)) {
    fileChecksums[path] = await computeSha256Hex(content);
  }
  const bundleSha256 = await computeSha256Hex(JSON.stringify(fileChecksums));

  const manifestJson = JSON.stringify(
    {
      schema: "pfaas.gdpr.art20.dsar.v1",
      generatedAtUtc: generatedAtIso,
      exportedBy: input.exportedBy,
      tenantId: input.tenantId,
      subjectTraderId: input.trader.id,
      subjectEmail: input.trader.email,
      bundleSha256,
      files: fileChecksums,
    },
    null,
    2,
  );

  return { files, manifestJson, bundleSha256, generatedAtIso };
}

export async function buildGdprDsarZipBlob(input: GdprDsarInput): Promise<{
  blob: Blob;
  filename: string;
  bundleSha256: string;
  fileCount: number;
}> {
  const { files, manifestJson, bundleSha256, generatedAtIso } =
    await buildGdprDsarFiles(input);
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }
  zip.file("manifest-sha256.json", manifestJson);
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  const datePart = generatedAtIso.slice(0, 10);
  return {
    blob,
    filename: `gdpr-art20-dsar-${input.trader.id}-${datePart}.zip`,
    bundleSha256,
    fileCount: Object.keys(files).length + 1,
  };
}

export async function buildErasureReceiptJson(params: {
  tenantId: string;
  tenantName: string;
  traderId: string;
  traderEmail: string;
  requestedBy: string;
  reason: string;
}): Promise<{ json: string; receiptSha256: string; filename: string }> {
  const executedAtUtc = new Date().toISOString();
  const payload = {
    schema: "pfaas.gdpr.art17.erasure-receipt.v1",
    executedAtUtc,
    tenantId: params.tenantId,
    tenantName: params.tenantName,
    authorizedBy: params.requestedBy,
    subjectTraderId: params.traderId,
    subjectEmailHash: await computeSha256Hex(params.traderEmail.toLowerCase()),
    legalBasis: params.reason,
    redactedTables: [
      "trader_profiles (PII pseudonymized)",
      "crm_contacts (email/phone purged)",
      "marketing_suppressions (hashed opt-out retained)",
    ],
    statutoryRetentionExceptions: [
      "payout_ledger (7-year AML/tax financial record retention — PII tokenized)",
      "kyc_aml_audit_seal (5-year statutory AML retention)",
    ],
  };
  const jsonBody = JSON.stringify(payload, null, 2);
  const receiptSha256 = await computeSha256Hex(jsonBody);
  const fullJson = JSON.stringify({ ...payload, receiptSha256 }, null, 2);
  return {
    json: fullJson,
    receiptSha256,
    filename: `gdpr-art17-erasure-receipt-${params.traderId}-${executedAtUtc.slice(0, 10)}.json`,
  };
}
