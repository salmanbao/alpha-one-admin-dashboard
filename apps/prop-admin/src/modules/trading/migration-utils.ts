import type {
  MigrationField,
  MigrationRow,
  MigrationScope,
} from "@pfaas/platform-core";

export const MIGRATION_FIELDS: Array<{
  key: MigrationField;
  label: string;
  required: boolean;
  aliases: string[];
}> = [
  { key: "externalUserId", label: "Legacy user ID", required: false, aliases: ["user_id", "external_user_id", "trader_id", "legacy_user_id"] },
  { key: "fullName", label: "Full name", required: true, aliases: ["name", "full_name", "trader_name", "customer_name"] },
  { key: "email", label: "Email address", required: true, aliases: ["email_address", "user_email", "trader_email"] },
  { key: "country", label: "Country", required: false, aliases: ["country_code", "region"] },
  { key: "joinedAt", label: "Joined date", required: false, aliases: ["created_at", "registration_date", "joined_at"] },
  { key: "accountId", label: "Legacy account ID", required: false, aliases: ["account_id", "external_account_id", "legacy_account_id", "login", "login_id"] },
  { key: "accountPlatform", label: "Trading platform", required: false, aliases: ["platform", "broker_platform", "trading_platform"] },
  { key: "challengePhase", label: "Challenge phase", required: false, aliases: ["phase", "challenge_phase", "account_phase"] },
  { key: "accountStatus", label: "Legacy account status", required: false, aliases: ["status", "account_status"] },
  { key: "balance", label: "Balance", required: false, aliases: ["account_balance", "balance_usd"] },
  { key: "equity", label: "Equity", required: false, aliases: ["account_equity", "equity_usd"] },
  { key: "currency", label: "Currency", required: false, aliases: ["account_currency", "currency_code"] },
  { key: "leverage", label: "Leverage", required: false, aliases: ["account_leverage"] },
  { key: "closedTrades", label: "Closed trades", required: false, aliases: ["closed_trades", "trade_count", "trades"] },
  { key: "totalPnl", label: "Historical P&L", required: false, aliases: ["total_pnl", "pnl", "profit_loss"] },
  { key: "winRate", label: "Win rate (%)", required: false, aliases: ["win_rate", "win_rate_pct"] },
  { key: "kycStatus", label: "KYC status (metadata)", required: false, aliases: ["kyc_status", "verification_status"] },
];

export const MIGRATION_TEMPLATE_HEADERS = [
  "legacy_user_id",
  "full_name",
  "email",
  "country",
  "joined_at",
  "external_account_id",
  "trading_platform",
  "challenge_phase",
  "account_status",
  "balance",
  "equity",
  "currency",
  "leverage",
  "closed_trades",
  "total_pnl",
  "win_rate",
  "kyc_status",
];
export const MAX_MIGRATION_ROWS = 2_000;

export const MIGRATION_SAMPLE_CSV = [
  MIGRATION_TEMPLATE_HEADERS.join(","),
  "legacy-1042,Alex Morgan,alex.morgan@northstar.example,United Kingdom,2024-06-11,NS-44018,MT5,phase-2,Passed,100000,103450,USD,1:100,68,3450,61.8,verified",
  "legacy-1043,Samira Khan,samira.khan@northstar.example,United Arab Emirates,2024-09-02,NS-44102,DXTrade,funded,Active,50000,52780,USD,1:50,112,2780,57.1,pending",
  "legacy-1044,Jordan Lee,jordan.lee@northstar.example,Canada,2025-01-19,,,,,,,,,,,,pending",
].join("\n");

export interface ParsedMigrationCsv {
  headers: string[];
  rows: Record<string, string>[];
}

export function parseMigrationCsv(input: string): ParsedMigrationCsv {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (inQuotes) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      inQuotes = true;
    } else if (character === ",") {
      record.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      record.push(field);
      if (record.some((value) => value.trim() !== "")) records.push(record);
      record = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (inQuotes) throw new Error("The CSV has an unclosed quoted field.");
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    if (record.some((value) => value.trim() !== "")) records.push(record);
  }
  if (records.length < 2) throw new Error("Add a header row and at least one data row.");
  if (records.length - 1 > MAX_MIGRATION_ROWS) {
    throw new Error(`Demo imports are limited to ${MAX_MIGRATION_ROWS.toLocaleString()} rows.`);
  }

  const headers = records[0].map((header, index) =>
    (index === 0 ? header.replace(/^\uFEFF/, "") : header).trim(),
  );
  if (headers.some((header) => !header)) throw new Error("Every CSV column needs a header.");
  const headerKeys = headers.map((header) => header.toLowerCase());
  if (new Set(headerKeys).size !== headerKeys.length) {
    throw new Error("Column headers must be unique (ignoring capitalization).");
  }

  const rows = records.slice(1).map((cells, rowIndex) => {
    if (cells.length > headers.length) {
      throw new Error(`Row ${rowIndex + 2} has more values than the header row.`);
    }
    return Object.fromEntries(
      headers.map((header, columnIndex) => [header, (cells[columnIndex] ?? "").trim()]),
    );
  });
  return { headers, rows };
}

export function autoMapMigrationHeaders(
  headers: string[],
): Partial<Record<MigrationField, string>> {
  const normalizedHeaders = headers.map((header) => ({
    original: header,
    normalized: header.trim().toLowerCase().replace(/[\s-]+/g, "_"),
  }));
  const mapping: Partial<Record<MigrationField, string>> = {};
  for (const field of MIGRATION_FIELDS) {
    const target = [field.key, ...field.aliases].map((alias) =>
      alias.toLowerCase().replace(/[\s-]+/g, "_"),
    );
    const matched = normalizedHeaders.find((header) => target.includes(header.normalized));
    if (matched) mapping[field.key] = matched.original;
  }
  return mapping;
}

function parseNumber(value: string | undefined): number | null {
  if (!value?.trim()) return null;
  const normalized = value.replace(/,/g, "").replace(/[$%]/g, "").trim();
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeMigrationRows(
  sourceRows: Record<string, string>[],
  mapping: Partial<Record<MigrationField, string>>,
  scope: MigrationScope,
  existingUsers: ReadonlyMap<string, string> = new Map(),
): MigrationRow[] {
  const get = (source: Record<string, string>, field: MigrationField) => {
    const header = mapping[field];
    return header ? source[header]?.trim() ?? "" : "";
  };
  const rows = sourceRows.map((source, index): MigrationRow => {
    const sourceRow = index + 2;
    const balanceText = get(source, "balance");
    const equityText = get(source, "equity");
    const tradesText = get(source, "closedTrades");
    const pnlText = get(source, "totalPnl");
    const winRateText = get(source, "winRate");
    const hasAccount = scope.accountSnapshots && !!get(source, "accountId");
    const email = get(source, "email");
    const issues: string[] = [];
    if (!get(source, "fullName")) issues.push("Full name is required.");
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      issues.push("Enter a valid email address.");
    } else if (existingUsers.has(email.toLowerCase())) {
      issues.push("This email already belongs to a user in the tenant.");
    }
    if (hasAccount) {
      if (!balanceText || parseNumber(balanceText) === null) {
        issues.push("A valid account balance is required for account snapshots.");
      }
      if (!equityText || parseNumber(equityText) === null) {
        issues.push("A valid account equity is required for account snapshots.");
      }
      if (!get(source, "currency")) issues.push("Currency is required for account snapshots.");
    }
    if (scope.tradingSummary && tradesText && parseNumber(tradesText) === null) {
      issues.push("Closed trades must be a number.");
    }
    if (scope.tradingSummary && pnlText && parseNumber(pnlText) === null) {
      issues.push("Historical P&L must be a number.");
    }
    if (scope.tradingSummary && winRateText && parseNumber(winRateText) === null) {
      issues.push("Win rate must be a number.");
    }
    return {
      id: `row-${sourceRow}`,
      sourceRow,
      externalUserId: get(source, "externalUserId"),
      fullName: get(source, "fullName"),
      email,
      targetUserId: existingUsers.get(email.toLowerCase()),
      country: get(source, "country"),
      joinedAt: get(source, "joinedAt"),
      accountId: hasAccount ? get(source, "accountId") : "",
      accountPlatform: hasAccount ? get(source, "accountPlatform") : "",
      challengePhase: hasAccount ? get(source, "challengePhase") : "",
      accountStatus: hasAccount ? get(source, "accountStatus") : "",
      balance: hasAccount ? parseNumber(balanceText) : null,
      equity: hasAccount ? parseNumber(equityText) : null,
      currency: hasAccount ? get(source, "currency") : "",
      leverage: hasAccount ? get(source, "leverage") : "",
      closedTrades: scope.tradingSummary ? parseNumber(tradesText) : null,
      totalPnl: scope.tradingSummary ? parseNumber(pnlText) : null,
      winRate: scope.tradingSummary ? parseNumber(winRateText) : null,
      kycStatus: scope.kycStatus ? get(source, "kycStatus") : "",
      action: "include",
      issues,
    };
  });

  const accountIds = new Map<string, number>();
  for (const row of rows) {
    if (row.action === "skip" || !row.accountId) continue;
    const key = row.accountId.toLowerCase();
    accountIds.set(key, (accountIds.get(key) ?? 0) + 1);
  }
  return rows.map((row) =>
    row.accountId && (accountIds.get(row.accountId.toLowerCase()) ?? 0) > 1
      ? { ...row, issues: [...row.issues, "Legacy account ID is duplicated in this file."] }
      : row,
  );
}

export function countMigrationUsers(rows: MigrationRow[]): number {
  return new Set(
    rows
      .filter((row) => row.action === "include" && row.email.trim())
      .map((row) => row.email.trim().toLowerCase()),
  ).size;
}

export function countLinkedMigrationUsers(rows: MigrationRow[]): number {
  return new Set(
    rows
      .filter((row) => row.action === "link" && row.targetUserId && row.email.trim())
      .map((row) => row.email.trim().toLowerCase()),
  ).size;
}

export function unresolvedMigrationIssues(row: MigrationRow, allRows: MigrationRow[]): string[] {
  return row.issues.filter(
    (issue) => {
      if (row.action === "link" && row.targetUserId && issue.includes("already belongs")) return false;
      if (issue.includes("Legacy account ID is duplicated")) {
        return allRows.some(
          (other) =>
            other.id !== row.id &&
            other.action !== "skip" &&
            other.accountId.toLowerCase() === row.accountId.toLowerCase(),
        );
      }
      return true;
    },
  );
}
