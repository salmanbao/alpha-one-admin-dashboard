import type {
  MigrationField,
  MigrationFieldDiff,
  MigrationImportMode,
  MigrationRow,
  MigrationScope,
} from "@pfaas/platform-core";
import {
  buildSafeCsvString,
  coerceCountryIso2,
  computeUpsertFieldDiffs,
  normalizeImportDate,
  stripCurrencyToNumber,
} from "../../lib/platform/trader-portability";

export interface MigrationFieldMeta {
  field: MigrationField;
  /** Alias for `field` */
  key?: MigrationField;
  label: string;
  required?: boolean;
  group: "identity" | "account" | "performance" | "compliance";
  aliases: string[];
}

export const MAX_MIGRATION_ROWS = 500_000;
export const ASYNC_MIGRATION_THRESHOLD = 5_000;

export const MIGRATION_FIELDS: MigrationFieldMeta[] = [
  // Identity & CRM (8)
  {
    field: "traderId",
    label: "Trader ID (Canonical)",
    group: "identity",
    aliases: ["trader_id", "traderid", "pfaas_trader_id"],
  },
  {
    field: "externalUserId",
    label: "External user ID",
    group: "identity",
    aliases: ["external_user_id", "user_id", "legacy_user_id", "customer_id", "customer_uid", "fpfx_user_id", "uid"],
  },
  {
    field: "fullName",
    label: "Full name",
    required: true,
    group: "identity",
    aliases: ["full_name", "name", "trader_name", "trader_full_name", "client_name", "customer_name"],
  },
  {
    field: "email",
    label: "Email",
    required: true,
    group: "identity",
    aliases: ["email", "email_address", "user_email", "trader_email"],
  },
  {
    field: "phone",
    label: "Phone",
    group: "identity",
    aliases: ["phone", "phone_number", "mobile", "mobile_phone", "tel"],
  },
  {
    field: "country",
    label: "Country (ISO-2)",
    group: "identity",
    aliases: ["country", "country_iso2", "country_code", "jurisdiction", "nation"],
  },
  {
    field: "traderStatus",
    label: "Trader status",
    group: "identity",
    aliases: ["status", "trader_status", "profile_status", "user_status"],
  },
  {
    field: "joinedAt",
    label: "Joined date",
    group: "identity",
    aliases: ["joined_at", "created_at", "signup_date", "registered_at", "registered_date"],
  },
  // Trading Account & Risk State (11 + currency/leverage)
  {
    field: "accountId",
    label: "External account / Login ID",
    group: "account",
    aliases: ["external_account_id", "account_id", "login", "account_login", "broker_login", "mt5_login", "account_number"],
  },
  {
    field: "accountPlatform",
    label: "Platform",
    group: "account",
    aliases: ["platform", "trading_platform", "broker_platform"],
  },
  {
    field: "brokerServer",
    label: "Broker server",
    group: "account",
    aliases: ["broker_server", "mt5_server", "server", "trading_server"],
  },
  {
    field: "challengePlanId",
    label: "Challenge plan ID",
    group: "account",
    aliases: ["challenge_plan_id", "plan_id", "plan_sku", "challenge_sku", "product_id"],
  },
  {
    field: "challengePhase",
    label: "Challenge phase",
    group: "account",
    aliases: ["challenge_phase", "phase", "stage", "stage_name", "account_stage"],
  },
  {
    field: "accountStatus",
    label: "Account status",
    group: "account",
    aliases: ["account_status", "acct_status", "acct_state", "legacy_status"],
  },
  {
    field: "initialBalance",
    label: "Initial balance",
    group: "account",
    aliases: ["initial_balance", "starting_balance", "account_size", "plan_balance"],
  },
  {
    field: "balance",
    label: "Current balance",
    group: "account",
    aliases: ["balance", "current_balance", "account_balance", "balance_usd"],
  },
  {
    field: "equity",
    label: "Current equity",
    group: "account",
    aliases: ["equity", "current_equity", "account_equity", "equity_usd"],
  },
  {
    field: "dailyDdRemaining",
    label: "Daily DD remaining",
    group: "account",
    aliases: ["daily_dd_remaining", "daily_loss_buffer", "daily_dd_left"],
  },
  {
    field: "maxDdRemaining",
    label: "Max DD remaining",
    group: "account",
    aliases: ["max_dd_remaining", "max_dd_buffer", "overall_dd_left"],
  },
  {
    field: "currency",
    label: "Currency",
    group: "account",
    aliases: ["currency", "account_currency", "ccy"],
  },
  {
    field: "leverage",
    label: "Leverage",
    group: "account",
    aliases: ["leverage", "account_leverage"],
  },
  // Performance & Commercial (5)
  {
    field: "closedTrades",
    label: "Closed trades",
    group: "performance",
    aliases: ["closed_trades", "trades", "trade_count", "total_trades"],
  },
  {
    field: "totalPnl",
    label: "Total P&L (USD)",
    group: "performance",
    aliases: ["total_pnl", "pnl", "net_pnl", "net_pnl_usd", "profit_loss"],
  },
  {
    field: "winRate",
    label: "Win rate (%)",
    group: "performance",
    aliases: ["win_rate", "win_rate_pct", "win_pct", "win_percent"],
  },
  {
    field: "affiliateIbCode",
    label: "Affiliate / IB code",
    group: "performance",
    aliases: ["affiliate_ib_code", "affiliate_code", "ib_code", "ib_ref_code", "referral_code"],
  },
  {
    field: "totalPayoutsUsd",
    label: "Total payouts (USD)",
    group: "performance",
    aliases: ["total_payouts_usd", "lifetime_payouts", "total_payouts", "payouts_usd"],
  },
  // Compliance, Tax & Segmentation (4)
  {
    field: "kycStatus",
    label: "KYC status",
    group: "compliance",
    aliases: ["kyc_status", "kyc", "kyc_state", "verification_status"],
  },
  {
    field: "taxFormStatus",
    label: "Tax form status (W-8/W-9)",
    group: "compliance",
    aliases: ["tax_form_status", "tax_doc_state", "tax_status", "w8_w9_status"],
  },
  {
    field: "fundedContractSigned",
    label: "Funded contract signed",
    group: "compliance",
    aliases: ["funded_contract_signed", "agreement_signed", "contract_signed"],
  },
  {
    field: "vipTier",
    label: "VIP / Segment tier",
    group: "compliance",
    aliases: ["vip_tier", "loyalty_tier", "segment_tier", "tier"],
  },
];

export const SAMPLE_LEGACY_CSV = [
  "trader_id,external_user_id,full_name,email,phone,country_iso2,status,joined_at,account_id,platform,broker_server,challenge_plan_id,phase,account_status,initial_balance,balance,equity,daily_dd_remaining,max_dd_remaining,closed_trades,total_pnl,win_rate_pct,affiliate_ib_code,total_payouts_usd,kyc_status,tax_form_status,funded_contract_signed,vip_tier",
  "trd-ext-01,FPFX-1042,Nadia Al-Mansoor,nadia.almansoor@example.com,+971-50-442-8812,United Arab Emirates,active,14/08/2024,MT5-880141,MT5,FPFX-MT5-Live01,100K-2STEP,funded,active,$100,000,$108,420,$109,150,$4,820,$9,150,94,$8,420,63.8,IB-4012,$6,200,approved,W-8BEN Verified,Signed,VIP Platinum",
  "trd-ext-02,FPFX-1043,Tomasz Kowalski,tomasz.kowalski@example.com,+48-512-339-104,Poland,active,2024-10-03,CT-441092,cTrader,FPFX-cTrader-LD4,50K-2STEP,phase-2,active,$50,000,$52,980,$53,110,$2,450,$4,890,41,$2,980,58.5,IB-1190,$0,approved,W-8BEN Verified,Not Required,Standard Eval",
  "trd-ext-03,FPFX-1044,Devon Brooks,devon.brooks@example.com,+1-415-882-9910,United States,active,01/19/2025,MT5-880149,MT5,FPFX-MT5-Live02,25K-1STEP,phase-1,active,$25,000,$26,140,$26,010,$1,120,$2,370,22,$1,140,54.5,IB-2088,$0,pending,Pending,Not Required,Standard Eval",
  "trd-ext-04,FPFX-1045,Priya Subramanian,priya.subramanian@example.com,+65-8122-4091,Singapore,active,2024-06-21,MT5-880155,Match-Trader,FPFX-Match-SG1,200K-2STEP,funded,active,$200,000,$214,600,$215,900,$9,800,$19,400,138,$14,600,66.2,IB-4012,$11,400,approved,W-8BEN Verified,Signed,VIP Platinum",
  "trd-ext-05,FPFX-1046,Mateo Herrera,mateo.herrera@example.com,+52-55-4910-2218,Mexico,active,2025-02-11,TL-319044,TradeLocker,FPFX-TL-NY4,10K-2STEP,phase-1,paused,$10,000,$9,650,$9,650,$410,$650,15,-$350,46.7,IB-0092,$0,not_submitted,Pending,Not Required,Standard Eval",
].join("\n");

export const MIGRATION_SAMPLE_CSV = SAMPLE_LEGACY_CSV;

export const MIGRATION_TEMPLATE_HEADERS: string[] = [
  "trader_id",
  "external_user_id",
  "full_name",
  "email",
  "phone",
  "country_iso2",
  "status",
  "joined_at",
  "account_id",
  "platform",
  "broker_server",
  "challenge_plan_id",
  "phase",
  "account_status",
  "initial_balance",
  "balance",
  "equity",
  "daily_dd_remaining",
  "max_dd_remaining",
  "closed_trades",
  "total_pnl",
  "win_rate_pct",
  "affiliate_ib_code",
  "total_payouts_usd",
  "kyc_status",
  "tax_form_status",
  "funded_contract_signed",
  "vip_tier",
];

export const COMPETITOR_SAMPLE_CSVS: Record<
  "fpfx" | "propaccount" | "tradeify",
  { label: string; provider: string; fileName: string; csv: string }
> = {
  fpfx: {
    label: "FPFX Tech Weekly Export",
    provider: "FPFX Tech",
    fileName: "fpfx-weekly-traders-export.csv",
    csv: SAMPLE_LEGACY_CSV,
  },
  propaccount: {
    label: "PropAccount Cohort Export",
    provider: "PropAccount",
    fileName: "propaccount-cohort-export.csv",
    csv: [
      "customer_uid,full_name,email,phone,country_iso2,created_at,broker_login,platform,broker_server,challenge_plan_id,phase,account_status,initial_balance,balance,equity,closed_trades,total_pnl,win_rate_pct,kyc_status",
      "PA-9001,Liam O'Connor,liam.oconnor@example.com,+353-87-221-4091,Ireland,2024-11-02,CT-77821,cTrader,PropAccount-LD4,100K-2STEP,funded,active,100000,104800,105120,64,4800,61.2,approved",
      "PA-9002,Hannah Lindqvist,hannah.lindqvist@example.com,+46-70-441-8890,Sweden,2025-01-14,MT5-77822,MT5,PropAccount-NY4,50K-1STEP,phase-2,active,50000,51920,52040,33,1920,57.6,approved",
      "PA-9003,Kenji Takahashi,kenji.takahashi@example.com,+81-90-1182-3304,Japan,2025-02-05,MT5-77823,Match-Trader,PropAccount-TY3,25K-2STEP,phase-1,active,25000,25610,25590,19,610,52.6,pending",
    ].join("\n"),
  },
  tradeify: {
    label: "Tradeify / MyFundedFX Export",
    provider: "Tradeify / MyFundedFX",
    fileName: "tradeify-myfundedfx-export.csv",
    csv: [
      "trader_id,external_user_id,full_name,email,phone,country_iso2,status,joined_at,account_id,platform,broker_server,challenge_plan_id,phase,account_status,initial_balance,balance,equity,daily_dd_remaining,max_dd_remaining,closed_trades,total_pnl,win_rate_pct,affiliate_ib_code,total_payouts_usd,kyc_status,tax_form_status,funded_contract_signed,vip_tier",
      "mffx-301,MFFX-7101,Caleb Ramirez,caleb.ramirez@example.com,+1-312-904-1188,US,active,2024-09-18,DX-50411,DXTrade,MFFX-DX-CME01,150K-FUTURES,funded,active,150000,159400,160250,4200,7900,82,9400,64.6,IB-7741,7200,approved,W-9 Verified,Signed,VIP Platinum",
      "mffx-302,MFFX-7102,Sofia Rossi,sofia.rossi@example.com,+39-348-901-2241,IT,active,2025-01-22,TL-50412,TradeLocker,MFFX-TL-EU01,50K-2STEP,phase-2,active,50000,52400,52610,2100,4600,37,2400,59.5,IB-7741,0,approved,W-8BEN Verified,Not Required,Funded Core",
    ].join("\n"),
  },
};

const normalizeHeader = (header: string) =>
  header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

export function parseMigrationCsv(content: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const clean = content.replace(/^\uFEFF/, "");
  const matrix: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < clean.length; index += 1) {
    const ch = clean[index];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true;
      } else {
        field += ch;
      }
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) matrix.push(row);
      row = [];
      field = "";
    } else if (ch === "\r") {
      if (clean[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) matrix.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error("The CSV file has an unclosed quoted value.");
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) matrix.push(row);

  // Skip optional watermark comment header line if re-importing a watermarked export
  while (matrix.length > 0 && matrix[0][0]?.startsWith("# WATERMARK")) {
    matrix.shift();
  }

  if (matrix.length === 0) {
    throw new Error("The CSV file is empty.");
  }

  const headers = matrix[0].map((header) => header.trim());
  if (headers.some((header) => !header)) {
    throw new Error("Every CSV column must have a header name.");
  }
  const seen = new Set<string>();
  for (const header of headers) {
    const key = header.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`CSV header "${header}" is duplicated. Headers must be unique.`);
    }
    seen.add(key);
  }

  const rows: Record<string, string>[] = [];
  for (let rowIndex = 1; rowIndex < matrix.length; rowIndex += 1) {
    if (rows.length >= MAX_MIGRATION_ROWS) {
      throw new Error(`Imports are capped at ${MAX_MIGRATION_ROWS.toLocaleString()} rows per batch.`);
    }
    const cells = matrix[rowIndex];
    const record: Record<string, string> = {};
    headers.forEach((header, columnIndex) => {
      record[header] = (cells[columnIndex] ?? "").trim();
    });
    if (Object.values(record).some((value) => value.length > 0)) {
      rows.push(record);
    }
  }

  if (rows.length === 0) {
    throw new Error("No data rows were found below the CSV header.");
  }

  return { headers, rows };
}

export function parseMigrationJson(content: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const parsed: unknown = JSON.parse(content);
  const rawList = Array.isArray(parsed)
    ? parsed
    : typeof parsed === "object" && parsed !== null && Array.isArray((parsed as Record<string, unknown>).rows)
    ? ((parsed as Record<string, unknown>).rows as unknown[])
    : null;
  if (!rawList || rawList.length === 0) {
    throw new Error("JSON must contain an array of trader records (or { rows: [...] }).");
  }
  if (rawList.length > MAX_MIGRATION_ROWS) {
    throw new Error(`Imports are capped at ${MAX_MIGRATION_ROWS.toLocaleString()} rows per batch.`);
  }
  const headerSet = new Set<string>();
  const rows: Record<string, string>[] = [];
  for (const item of rawList) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw new Error("Every JSON row must be an object.");
    }
    const rec: Record<string, string> = {};
    for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
      if (k === "_watermark") continue;
      headerSet.add(k);
      rec[k] = v == null ? "" : String(v).trim();
    }
    if (Object.keys(rec).length > 0) rows.push(rec);
  }
  const headers = [...headerSet];
  if (headers.length === 0 || rows.length === 0) {
    throw new Error("No usable rows found in JSON file.");
  }
  return { headers, rows };
}

export function autoMapMigrationHeaders(
  headers: string[],
): Partial<Record<MigrationField, string>> {
  const normalized = headers.map((header) => ({
    raw: header,
    key: normalizeHeader(header),
  }));
  const mapping: Partial<Record<MigrationField, string>> = {};
  const used = new Set<string>();

  for (const meta of MIGRATION_FIELDS) {
    const match = normalized.find(
      (header) => !used.has(header.raw) && meta.aliases.includes(header.key),
    );
    if (match) {
      mapping[meta.field] = match.raw;
      used.add(match.raw);
    }
  }
  return mapping;
}

const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export interface ExistingTraderSnapshot {
  id: string;
  fullName?: string;
  country?: string;
  challengePhase?: string;
  status?: string;
  equity?: number;
  totalPnl?: number;
  trades?: number;
  winRate?: number;
}

export interface NormalizeMigrationOptions {
  importMode?: MigrationImportMode;
  blockedCountries?: string[];
  existingRecordsByEmail?: Map<string, ExistingTraderSnapshot>;
}

export function normalizeMigrationRows(
  sourceRows: Record<string, string>[],
  mapping: Partial<Record<MigrationField, string>>,
  scope: MigrationScope,
  existingTenantEmails: ReadonlyMap<string, string> | ReadonlySet<string>,
  options?: NormalizeMigrationOptions,
): MigrationRow[] {
  const read = (source: Record<string, string>, field: MigrationField) => {
    const header = mapping[field];
    return header ? (source[header] ?? "").trim() : "";
  };

  const importMode: MigrationImportMode = options?.importMode ?? "create_only";
  const blockedSet = new Set(
    (options?.blockedCountries ?? []).map((c) => coerceCountryIso2(c).toUpperCase()),
  );
  const existingMap = options?.existingRecordsByEmail;

  const accountCounts = new Map<string, number>();
  const rows: MigrationRow[] = sourceRows.map((source, index) => {
    const traderId = read(source, "traderId");
    const externalUserId = read(source, "externalUserId");
    const fullName = read(source, "fullName");
    const email = read(source, "email");
    const phone = read(source, "phone");
    const rawCountry = read(source, "country");
    const country = rawCountry ? coerceCountryIso2(rawCountry) : "";
    const traderStatus = read(source, "traderStatus");
    const rawJoined = read(source, "joinedAt");
    const joinedAt = rawJoined ? normalizeImportDate(rawJoined).iso : "";
    const accountId = read(source, "accountId");
    const accountPlatform = read(source, "accountPlatform");
    const brokerServer = read(source, "brokerServer");
    const challengePlanId = read(source, "challengePlanId");
    const challengePhase = read(source, "challengePhase");
    const accountStatus = read(source, "accountStatus");
    const initialBalanceRaw = read(source, "initialBalance");
    const balanceRaw = read(source, "balance");
    const equityRaw = read(source, "equity");
    const dailyDdRaw = read(source, "dailyDdRemaining");
    const maxDdRaw = read(source, "maxDdRemaining");
    const currency = read(source, "currency") || "USD";
    const leverage = read(source, "leverage");
    const closedTradesRaw = read(source, "closedTrades");
    const totalPnlRaw = read(source, "totalPnl");
    const winRateRaw = read(source, "winRate");
    const affiliateIbCode = read(source, "affiliateIbCode");
    const totalPayoutsRaw = read(source, "totalPayoutsUsd");
    const kycStatus = read(source, "kycStatus");
    const taxFormStatus = read(source, "taxFormStatus");
    const fundedContractSigned = read(source, "fundedContractSigned");
    const vipTier = read(source, "vipTier");

    const initialBalance = stripCurrencyToNumber(initialBalanceRaw);
    const balance = stripCurrencyToNumber(balanceRaw);
    const equity = stripCurrencyToNumber(equityRaw);
    const dailyDdRemaining = stripCurrencyToNumber(dailyDdRaw);
    const maxDdRemaining = stripCurrencyToNumber(maxDdRaw);
    const closedTrades = stripCurrencyToNumber(closedTradesRaw);
    const totalPnl = stripCurrencyToNumber(totalPnlRaw);
    const winRate = stripCurrencyToNumber(winRateRaw);
    const totalPayoutsUsd = stripCurrencyToNumber(totalPayoutsRaw);

    const issues: string[] = [];
    if (!fullName && importMode !== "link_only") issues.push("Missing full name");
    if (!email) issues.push("Missing email address");
    else if (!isValidEmail(email)) issues.push("Invalid email format");

    const emailKey = email.toLowerCase();
    const targetUserId =
      existingTenantEmails instanceof Map
        ? existingTenantEmails.get(emailKey)
        : existingTenantEmails.has(emailKey)
        ? emailKey
        : undefined;

    let action: MigrationRow["action"] = "include";
    let upsertDiffs: MigrationFieldDiff[] | undefined;

    if (email && targetUserId) {
      if (importMode === "upsert") {
        action = "upsert";
        const existingSnap = existingMap?.get(emailKey);
        if (existingSnap) {
          upsertDiffs = computeUpsertFieldDiffs(
            {
              fullName: existingSnap.fullName,
              country: existingSnap.country,
              challengePhase: existingSnap.challengePhase,
              traderStatus: existingSnap.status,
              equity: existingSnap.equity,
              totalPnl: existingSnap.totalPnl,
              closedTrades: existingSnap.trades,
              winRate: existingSnap.winRate,
            },
            {
              fullName,
              country,
              challengePhase,
              traderStatus,
              equity,
              totalPnl,
              closedTrades,
              winRate,
            },
            [
              "fullName",
              "country",
              "challengePhase",
              "traderStatus",
              "equity",
              "totalPnl",
              "closedTrades",
              "winRate",
            ],
          );
        }
      } else if (importMode === "link_only") {
        action = "link";
      } else {
        issues.push("Email already belongs to a trader in this tenant");
      }
    } else if (email && !targetUserId && importMode === "link_only") {
      issues.push("No existing trader found in tenant for link-only mode");
      action = "skip";
    }

    let sanctionFlag: string | undefined;
    if (country && blockedSet.has(country.toUpperCase())) {
      sanctionFlag = `Geo-sanctioned jurisdiction (${country.toUpperCase()})`;
      issues.push(sanctionFlag);
    }

    if (scope.accountSnapshots) {
      if (accountId) {
        accountCounts.set(
          accountId.toLowerCase(),
          (accountCounts.get(accountId.toLowerCase()) ?? 0) + 1,
        );
      }
      if (initialBalanceRaw && initialBalance === null) issues.push("Initial balance must be a number");
      if (balanceRaw && balance === null) issues.push("Balance must be a number");
      if (equityRaw && equity === null) issues.push("Equity must be a number");
      if (dailyDdRaw && dailyDdRemaining === null) issues.push("Daily DD remaining must be a number");
      if (maxDdRaw && maxDdRemaining === null) issues.push("Max DD remaining must be a number");
    }
    if (scope.tradingSummary) {
      if (closedTradesRaw && closedTrades === null) issues.push("Closed trades must be a number");
      if (totalPnlRaw && totalPnl === null) issues.push("Total P&L must be a number");
      if (winRateRaw && winRate === null) issues.push("Win rate must be a number");
      if (totalPayoutsRaw && totalPayoutsUsd === null) issues.push("Total payouts must be a number");
    }

    return {
      id: `row-${index + 1}`,
      sourceRow: index + 2,
      traderId: traderId || undefined,
      externalUserId,
      fullName,
      email,
      phone: phone || undefined,
      targetUserId,
      country,
      traderStatus: traderStatus || undefined,
      joinedAt,
      accountId,
      accountPlatform,
      brokerServer: brokerServer || undefined,
      challengePlanId: challengePlanId || undefined,
      challengePhase,
      accountStatus,
      initialBalance,
      balance,
      equity,
      dailyDdRemaining,
      maxDdRemaining,
      currency,
      leverage,
      closedTrades,
      totalPnl,
      winRate,
      affiliateIbCode: affiliateIbCode || undefined,
      totalPayoutsUsd,
      kycStatus,
      taxFormStatus: taxFormStatus || undefined,
      fundedContractSigned: fundedContractSigned || undefined,
      vipTier: vipTier || undefined,
      sanctionFlag,
      upsertDiffs,
      action,
      issues,
    };
  });

  if (scope.accountSnapshots) {
    for (const row of rows) {
      const key = row.accountId.toLowerCase();
      if (key && (accountCounts.get(key) ?? 0) > 1) {
        row.issues.push("External account ID is duplicated in this file");
      }
    }
  }

  return rows;
}

export function countMigrationUsers(rows: MigrationRow[]): number {
  const emails = new Set<string>();
  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    if (email) emails.add(email);
  }
  return emails.size;
}

export function countLinkedMigrationUsers(rows: MigrationRow[]): number {
  const emails = new Set<string>();
  for (const row of rows) {
    if (row.action !== "link" && row.action !== "upsert") continue;
    const email = row.email.trim().toLowerCase();
    if (email) emails.add(email);
  }
  return emails.size;
}

export function countUpsertMigrationUsers(rows: MigrationRow[]): number {
  const emails = new Set<string>();
  for (const row of rows) {
    if (row.action !== "upsert") continue;
    const email = row.email.trim().toLowerCase();
    if (email) emails.add(email);
  }
  return emails.size;
}

export function unresolvedMigrationIssues(
  row: MigrationRow,
  allRows?: readonly MigrationRow[],
): string[] {
  if (row.action === "skip") return [];
  const activeAccountCounts = allRows
    ? allRows.reduce((counts, candidate) => {
        if (candidate.action === "skip") return counts;
        const key = candidate.accountId.trim().toLowerCase();
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
        return counts;
      }, new Map<string, number>())
    : null;
  return row.issues.filter((issue) => {
    if (
      (row.action === "link" || row.action === "upsert") &&
      issue === "Email already belongs to a trader in this tenant"
    ) {
      return false;
    }
    if (
      activeAccountCounts &&
      issue === "External account ID is duplicated in this file"
    ) {
      const key = row.accountId.trim().toLowerCase();
      return (activeAccountCounts.get(key) ?? 0) > 1;
    }
    return true;
  });
}

/** Build a 1-click downloadable Error Report CSV containing only failed/conflicted rows with `_error_reason`. */
export function buildMigrationErrorReportCsv(rows: MigrationRow[]): string {
  const failed = rows.filter((r) => unresolvedMigrationIssues(r, rows).length > 0);
  return buildSafeCsvString(failed, [
    { key: "sourceRow", header: "source_row", value: (r) => r.sourceRow },
    { key: "externalUserId", header: "external_user_id", value: (r) => r.externalUserId },
    { key: "fullName", header: "full_name", value: (r) => r.fullName },
    { key: "email", header: "email", value: (r) => r.email },
    { key: "country", header: "country_iso2", value: (r) => r.country },
    { key: "accountId", header: "account_id", value: (r) => r.accountId },
    { key: "balance", header: "balance", value: (r) => r.balance ?? "" },
    { key: "equity", header: "equity", value: (r) => r.equity ?? "" },
    {
      key: "_error_reason",
      header: "_error_reason",
      value: (r) => unresolvedMigrationIssues(r, rows).join("; "),
    },
  ]);
}
