import test from "node:test";
import assert from "node:assert/strict";
import type { Trader, TradingAccount } from "@/lib/platform/mock-data";
import type { BridgeServer } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  PASSWORD_POLICY_MAX_AGE_DAYS,
  buildConnectionCardText,
  buildCredentialVaultRows,
  buildOneTimeHandoffLink,
  buildServerConfigFile,
  buildVaultAuditCsvRows,
  computeVaultMetrics,
  evaluatePasswordStrength,
  filterAndSortVaultRows,
  generateStrongTradingPassword,
  validateDispatchInput,
  validateIpOrCidr,
  validatePasswordRotationInput,
  validateRevealAuditReason,
} from "@/modules/trading/trading-credentials-logic";

const NOW_ISO = "2026-12-30T12:00:00.000Z";

const SAMPLE_SERVERS: BridgeServer[] = [
  {
    id: "srv-mt5-ld4",
    name: "Terra-LD4-01",
    platform: "MT5",
    region: "EU West (LD4)",
    endpoint: "terra-ld4-01.equinix.com:443",
    status: "online",
    latencyMs: 12,
    accounts: 140,
    maxAccounts: 500,
    routingMode: "A-Book (STP)",
    spreadMarkupPips: 0.2,
    lpProvider: "LMAX",
  },
  {
    id: "srv-dx-ny4",
    name: "DX-NY4-02",
    platform: "DXTrade",
    region: "US East (NY4)",
    endpoint: "dx-ny4-02.equinix.com:443",
    status: "degraded",
    latencyMs: 41,
    accounts: 95,
    maxAccounts: 250,
    routingMode: "Hybrid Threshold",
    spreadMarkupPips: 0.3,
    lpProvider: "CFH",
  },
];

const SAMPLE_TRADERS: Trader[] = [
  {
    id: "tr-1",
    tenantId: "t-1",
    name: "Elena Rostova",
    email: "elena@example.com",
    country: "GB",
    status: "active",
    joinedAt: "2026-01-10",
    challengePhase: "funded",
    accountBalance: 100000,
    equity: 102400,
    totalPnl: 2400,
    winRate: 64,
    trades: 42,
  },
  {
    id: "tr-2",
    tenantId: "t-1",
    name: "Marcus Chen",
    email: "marcus@example.com",
    country: "US",
    status: "active",
    joinedAt: "2026-02-14",
    challengePhase: "phase-1",
    accountBalance: 50000,
    equity: 49800,
    totalPnl: -200,
    winRate: 48,
    trades: 15,
  },
  {
    id: "tr-3",
    tenantId: "t-1",
    name: "Nadia Benali",
    email: "nadia@example.com",
    country: "DE",
    status: "active",
    joinedAt: "2026-03-01",
    challengePhase: "phase-2",
    accountBalance: 200000,
    equity: 200000,
    totalPnl: 0,
    winRate: 0,
    trades: 0,
  },
];

const SAMPLE_ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "t-1",
    traderId: "tr-1",
    traderName: "Elena Rostova",
    login: "882049",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100000,
    equity: 102400,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-06-01T10:00:00.000Z",
  },
  {
    id: "acc-2",
    tenantId: "t-1",
    traderId: "tr-2",
    traderName: "Marcus Chen",
    login: "441200",
    platform: "DXTrade",
    type: "challenge",
    phase: "phase-1",
    balance: 50000,
    equity: 49800,
    leverage: "1:50",
    currency: "USD",
    status: "active",
    createdAt: "2026-07-01T10:00:00.000Z",
  },
  {
    id: "acc-3",
    tenantId: "t-1",
    traderId: "tr-3",
    traderName: "Nadia Benali",
    login: "771410",
    platform: "MT4",
    type: "challenge",
    phase: "phase-2",
    balance: 200000,
    equity: 200000,
    leverage: "1:100",
    currency: "USD",
    status: "pending",
    createdAt: "2026-12-28T10:00:00.000Z",
  },
];

test("password strength evaluation and generator meet institutional policy", () => {
  assert.equal(evaluatePasswordStrength("abc").label, "Weak");
  assert.equal(evaluatePasswordStrength("Abcd1234").label, "Fair");
  assert.equal(evaluatePasswordStrength("Abcd1234!").label, "Strong");

  const generated = generateStrongTradingPassword("seed-test-42");
  assert.equal(generated.length, 14);
  assert.match(generated, /[A-Z]/);
  assert.match(generated, /[a-z]/);
  assert.match(generated, /\d/);
  assert.match(generated, /[^A-Za-z0-9]/);
  assert.equal(evaluatePasswordStrength(generated).label, "Institutional");
});

test("buildCredentialVaultRows merges bridge servers, account locks, and overrides", () => {
  const rows = buildCredentialVaultRows({
    accounts: SAMPLE_ACCOUNTS,
    traders: SAMPLE_TRADERS,
    bridgeServers: SAMPLE_SERVERS,
    manualRecords: [],
    provisioningOverrides: {},
    accountStates: {
      "acc-2": { status: "blocked", blockedAt: NOW_ISO },
    },
    vaultOverrides: {
      "acc-1": {
        masterPassword: "NewStrong#Password99",
        lastRotatedAt: "2026-12-29T12:00:00.000Z",
      },
    },
    nowIso: NOW_ISO,
  });

  assert.equal(rows.length, 3);

  const acc1 = rows.find((r) => r.accountId === "acc-1")!;
  assert.equal(acc1.serverName, "Terra-LD4-01");
  assert.equal(acc1.serverEndpoint, "terra-ld4-01.equinix.com:443");
  assert.equal(acc1.masterPassword, "NewStrong#Password99");
  assert.equal(acc1.passwordAgeDays, 1);
  assert.equal(acc1.rotationDue, false);
  assert.equal(acc1.multiCountrySession, true);

  const acc2 = rows.find((r) => r.accountId === "acc-2")!;
  assert.equal(acc2.serverName, "DX-NY4-02");
  assert.equal(acc2.serverStatus, "degraded");
  assert.equal(acc2.readOnlyLocked, true);
  assert.equal(acc2.passwordAgeDays >= PASSWORD_POLICY_MAX_AGE_DAYS, true);
  assert.equal(acc2.rotationDue, true);

  const acc3 = rows.find((r) => r.accountId === "acc-3")!;
  assert.equal(acc3.neverLoggedIn, true);
  assert.equal(acc3.deliveryStatus, "bounced");

  // Revoking second session clears multi-country alert
  const activeIds = acc1.sessions.map((s) => s.id);
  const rowsAfterRevoke = buildCredentialVaultRows({
    accounts: SAMPLE_ACCOUNTS,
    traders: SAMPLE_TRADERS,
    bridgeServers: SAMPLE_SERVERS,
    manualRecords: [],
    provisioningOverrides: {},
    accountStates: {},
    vaultOverrides: {
      "acc-1": {
        revokedSessionIds: [activeIds[1]!],
      },
    },
    nowIso: NOW_ISO,
  });
  const acc1After = rowsAfterRevoke.find((r) => r.accountId === "acc-1")!;
  assert.equal(acc1After.multiCountrySession, false);
  assert.equal(acc1After.activeSessionsCount, 1);
});

test("computeVaultMetrics and filterAndSortVaultRows classify all queue tabs", () => {
  const rows = buildCredentialVaultRows({
    accounts: SAMPLE_ACCOUNTS,
    traders: SAMPLE_TRADERS,
    bridgeServers: SAMPLE_SERVERS,
    manualRecords: [],
    provisioningOverrides: {},
    accountStates: { "acc-2": { status: "blocked" } },
    vaultOverrides: {},
    nowIso: NOW_ISO,
  });

  const metrics = computeVaultMetrics(rows);
  assert.equal(metrics.totalAccounts, 3);
  assert.equal(metrics.activeLogins, 2);
  assert.equal(metrics.readOnlyCount, 1);
  assert.equal(metrics.neverLoggedInCount, 1);
  assert.ok(metrics.rotationDueCount >= 1);
  assert.ok(metrics.sessionAlertCount >= 1);
  assert.ok(metrics.deliveryIssueCount >= 1);

  assert.equal(
    filterAndSortVaultRows(rows, { tab: "read-only", search: "", platform: "all", sortBy: "risk-desc" }).length,
    1,
  );
  assert.equal(
    filterAndSortVaultRows(rows, { tab: "never-logged-in", search: "", platform: "all", sortBy: "login-asc" })[0]?.accountId,
    "acc-3",
  );
  assert.equal(
    filterAndSortVaultRows(rows, { tab: "all", search: "dx-ny4-02", platform: "DXTrade", sortBy: "risk-desc" }).length,
    1,
  );
  assert.equal(
    filterAndSortVaultRows(rows, { tab: "all", search: "441200", platform: "all", sortBy: "age-desc" })[0]?.login,
    "441200",
  );
});

test("strict validators enforce reveal reason, password complexity, IPv4/CIDR, and email", () => {
  assert.equal(validateRevealAuditReason("ok").valid, false);
  assert.equal(validateRevealAuditReason("Ticket #4419 diagnostics").valid, true);

  assert.equal(
    validatePasswordRotationInput({
      scope: "master",
      masterPassword: "short",
      investorPassword: "",
      reason: "Valid reason",
    }).valid,
    false,
  );
  assert.equal(
    validatePasswordRotationInput({
      scope: "both",
      masterPassword: "Strong#Password1",
      investorPassword: "Strong#Password1",
      reason: "Valid reason",
    }).valid,
    false,
  );
  assert.equal(
    validatePasswordRotationInput({
      scope: "both",
      masterPassword: "Strong#Password1",
      investorPassword: "Other!Password2",
      reason: "Policy rotation",
    }).valid,
    true,
  );

  assert.equal(validateIpOrCidr("185.193.38.10").valid, true);
  assert.equal(validateIpOrCidr("185.193.38.0/24").valid, true);
  assert.equal(validateIpOrCidr("999.1.1.1").valid, false);
  assert.equal(validateIpOrCidr("185.193.38.0/33").valid, false);
  assert.equal(validateIpOrCidr("not-an-ip").valid, false);

  assert.equal(validateDispatchInput({ channel: "email", emailOverride: "bad-email" }).valid, false);
  assert.equal(validateDispatchInput({ channel: "email", emailOverride: "ops@firm.io" }).valid, true);
  assert.equal(validateDispatchInput({ channel: "one-time-link", emailOverride: "" }).valid, true);
});

test("artifact builders redact secrets and enforce 15-minute handoff link TTL", () => {
  const rows = buildCredentialVaultRows({
    accounts: [SAMPLE_ACCOUNTS[0]!],
    traders: [SAMPLE_TRADERS[0]!],
    bridgeServers: SAMPLE_SERVERS,
    manualRecords: [],
    provisioningOverrides: {},
    accountStates: {},
    vaultOverrides: {
      "acc-1": {
        masterPassword: "TOP_SECRET_MASTER_!99",
        investorPassword: "TOP_SECRET_INVESTOR_!88",
      },
    },
    nowIso: NOW_ISO,
  });
  const row = rows[0]!;

  const srv = buildServerConfigFile(row);
  assert.equal(srv.filename, "MT5-882049.srv");
  assert.ok(srv.content.includes("terra-ld4-01.equinix.com:443"));

  const safeCard = buildConnectionCardText(row, false);
  assert.equal(safeCard.includes("TOP_SECRET_MASTER_!99"), false);
  assert.equal(safeCard.includes("TOP_SECRET_INVESTOR_!88"), false);
  assert.ok(safeCard.includes("REDACTED"));

  const link = buildOneTimeHandoffLink(row.accountId, row.login, "admin", NOW_ISO);
  assert.ok(link.url.startsWith("https://portal.pfaas.local/vault/handoff/otl_"));
  assert.equal(
    Date.parse(link.expiresAt) - Date.parse(link.createdAt),
    15 * 60_000,
  );

  const csvRows = buildVaultAuditCsvRows(rows);
  const serialized = JSON.stringify(csvRows);
  assert.equal(serialized.includes("TOP_SECRET_MASTER_!99"), false);
  assert.equal(serialized.includes("TOP_SECRET_INVESTOR_!88"), false);
});
