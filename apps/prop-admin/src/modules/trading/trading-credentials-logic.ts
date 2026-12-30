/**
 * Pure Domain Logic for the Trading Credentials & Terminal Access Vault
 * (`?view=trading-credentials`).
 *
 * Zero React, DOM, or runtime store imports — directly testable via `bun test`.
 *
 * Encodes institutional prop-firm credential security & operations:
 * - Multi-account Credentials Vault merged with Bridge Servers, Manual
 *   Provisioned Accounts, Provisioning Overrides, and Account State locks
 * - Password strength evaluation, high-entropy password generator, and
 *   90-day rotation compliance tracking
 * - Active terminal session telemetry with Multi-Country (account-sharing /
 *   passing-service) and VPN/Proxy login detection
 * - Authorized VPS / Residential IP allowlist validation (strict IPv4 + CIDR)
 * - Burn-after-reading 15-minute encrypted handoff links & redacted connection
 *   cards (plaintext passwords never appear in CSV metadata exports)
 */

import type { Trader, TradingAccount } from "@/lib/platform/mock-data";
import type { BridgeServer } from "@/modules/trading/pages/bridge-infrastructure-pages";
import type { ManualProvisionedAccountRecord } from "@/modules/trading/manual-accounts-store";
import type { ProvisioningOverrideRecord } from "@/modules/trading/account-provisioning-logic";

export type CredentialDeliveryStatus = "delivered" | "bounced" | "pending";
export type CredentialDeliveryChannel = "one-time-link" | "portal-inbox" | "email";
export type PasswordRotationScope = "master" | "investor" | "both";
export type SessionNetworkClass = "residential" | "vps" | "vpn-proxy" | "datacenter";

export interface TerminalSession {
  id: string;
  ip: string;
  city: string;
  country: string;
  countryCode: string;
  networkClass: SessionNetworkClass;
  deviceBuild: string;
  connectedAt: string;
  pingMs: number;
  ordersPlaced: number;
  active: boolean;
}

export interface OneTimeHandoffLink {
  token: string;
  url: string;
  createdAt: string;
  expiresAt: string;
  createdBy: string;
  consumed: boolean;
}

export type CredentialAuditAction =
  | "reveal_master"
  | "copy_secret"
  | "rotate_password"
  | "revoke_sessions"
  | "toggle_read_only"
  | "dispatch_credentials"
  | "create_handoff_link"
  | "update_ip_allowlist"
  | "toggle_force_change";

export interface CredentialAuditEvent {
  id: string;
  at: string;
  actor: string;
  action: CredentialAuditAction;
  summary: string;
  reason?: string;
  severity: "info" | "warning" | "critical";
}

export interface CredentialVaultOverride {
  masterPassword?: string;
  investorPassword?: string;
  lastRotatedAt?: string;
  forceChangeOnNextLogin?: boolean;
  readOnlyLocked?: boolean;
  readOnlyReason?: string;
  deliveryStatus?: CredentialDeliveryStatus;
  lastDispatchedAt?: string;
  lastDispatchChannel?: CredentialDeliveryChannel;
  emailOverride?: string;
  revokedSessionIds?: string[];
  ipAllowlist?: string[];
  enforceIpAllowlist?: boolean;
  activeHandoffLink?: OneTimeHandoffLink | null;
  auditLog?: CredentialAuditEvent[];
}

export type CredentialSecurityAlertCode =
  | "MULTI_COUNTRY_SESSION"
  | "VPN_PROXY_LOGIN"
  | "ROTATION_OVERDUE"
  | "DELIVERY_BOUNCED"
  | "NEVER_LOGGED_IN"
  | "READ_ONLY_LOCKED";

export interface CredentialSecurityAlert {
  code: CredentialSecurityAlertCode;
  severity: "warning" | "critical" | "info";
  title: string;
  detail: string;
}

export interface PasswordStrengthResult {
  score: number;
  label: "Weak" | "Fair" | "Strong" | "Institutional";
}

export interface CredentialVaultRow {
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  platform: "MT5" | "MT4" | "DXTrade";
  phase: TradingAccount["phase"];
  effectiveAccountStatus: string;
  balance: number;
  leverage: string;
  serverName: string;
  serverEndpoint: string;
  serverRegion: string;
  serverStatus: "online" | "degraded" | "offline";
  serverLatencyMs: number;
  managerGroup: string;
  executionBook: string;
  masterPassword: string;
  investorPassword: string;
  passwordStrength: PasswordStrengthResult;
  lastRotatedAt: string;
  passwordAgeDays: number;
  rotationDue: boolean;
  forceChangeOnNextLogin: boolean;
  readOnlyLocked: boolean;
  readOnlyReason: string | null;
  deliveryStatus: CredentialDeliveryStatus;
  lastDispatchedAt: string | null;
  lastDispatchChannel: CredentialDeliveryChannel;
  emailTarget: string;
  sessions: TerminalSession[];
  activeSessionsCount: number;
  neverLoggedIn: boolean;
  multiCountrySession: boolean;
  hasVpnOrProxySession: boolean;
  distinctCountries: string[];
  ipAllowlist: string[];
  enforceIpAllowlist: boolean;
  activeHandoffLink: OneTimeHandoffLink | null;
  alerts: CredentialSecurityAlert[];
  riskLevel: "clean" | "elevated" | "critical";
  auditLog: CredentialAuditEvent[];
}

export type CredentialVaultQueueTab =
  | "all"
  | "alerts"
  | "rotation-due"
  | "read-only"
  | "delivery-issues"
  | "never-logged-in";

export type CredentialVaultSortKey =
  | "risk-desc"
  | "age-desc"
  | "sessions-desc"
  | "login-asc";

export interface AccountStateSnapshot {
  status?: string;
  blockedAt?: string;
  failedAt?: string;
  failedReason?: string;
}

export interface VaultMetrics {
  totalAccounts: number;
  activeLogins: number;
  totalActiveSessions: number;
  rotationDueCount: number;
  sessionAlertCount: number;
  readOnlyCount: number;
  deliveryIssueCount: number;
  neverLoggedInCount: number;
}

export const PASSWORD_POLICY_MAX_AGE_DAYS = 90;
export const MASTER_REVEAL_TTL_SECONDS = 30;
export const HANDOFF_LINK_TTL_MINUTES = 15;

export const REVEAL_REASON_PRESETS = [
  "Trader Support Ticket",
  "Bridge Connection Diagnostics",
  "Pre-Payout Security Audit",
  "Account Migration Verification",
  "Escalated Login Recovery",
] as const;

export const ROTATION_REASON_PRESETS = [
  "Suspected credential leak / sharing",
  "90-day policy rotation",
  "Trader requested reset",
  "Post-payout security hygiene",
  "Unauthorized VPS / EA access",
] as const;

const DEFAULT_FALLBACK_NOW_ISO = "2026-12-30T12:00:00.000Z";
const DAY_MS = 24 * 60 * 60 * 1000;

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function deterministicPick<T>(arr: readonly T[], hash: number, shift = 0): T {
  return arr[(hash + shift) % arr.length]!;
}

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*-_+=?";
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

export function generateStrongTradingPassword(seed?: string): string {
  const length = 14;
  if (seed !== undefined) {
    const base = stableHash(seed);
    const chars: string[] = [
      UPPER[base % UPPER.length]!,
      LOWER[(base >>> 3) % LOWER.length]!,
      DIGITS[(base >>> 6) % DIGITS.length]!,
      SYMBOLS[(base >>> 9) % SYMBOLS.length]!,
    ];
    for (let i = 4; i < length; i += 1) {
      const stepHash = stableHash(`${seed}:${i}:${base}`);
      chars.push(ALL_CHARS[stepHash % ALL_CHARS.length]!);
    }
    return chars.join("");
  }

  const randByte = (max: number) => Math.floor(Math.random() * max);
  const chars: string[] = [
    UPPER[randByte(UPPER.length)]!,
    LOWER[randByte(LOWER.length)]!,
    DIGITS[randByte(DIGITS.length)]!,
    SYMBOLS[randByte(SYMBOLS.length)]!,
  ];
  for (let i = 4; i < length; i += 1) {
    chars.push(ALL_CHARS[randByte(ALL_CHARS.length)]!);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randByte(i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }
  return chars.join("");
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password || password.length < 8) {
    return { score: Math.min(25, password.length * 3), label: "Weak" };
  }
  let score = 0;
  if (password.length >= 8) score += 20;
  if (password.length >= 12) score += 15;
  if (password.length >= 14) score += 10;
  if (/[A-Z]/.test(password)) score += 14;
  if (/[a-z]/.test(password)) score += 14;
  if (/\d/.test(password)) score += 13;
  if (/[^A-Za-z0-9]/.test(password)) score += 14;
  const clamped = Math.min(100, score);
  if (clamped >= 90) return { score: clamped, label: "Institutional" };
  if (clamped >= 70) return { score: clamped, label: "Strong" };
  if (clamped >= 45) return { score: clamped, label: "Fair" };
  return { score: clamped, label: "Weak" };
}

function defaultServerForPlatform(
  platform: TradingAccount["platform"],
  bridgeServers: BridgeServer[],
): {
  serverName: string;
  serverEndpoint: string;
  serverRegion: string;
  serverStatus: "online" | "degraded" | "offline";
  serverLatencyMs: number;
} {
  const matched =
    bridgeServers.find((s) => s.platform === platform && s.status === "online") ??
    bridgeServers.find((s) => s.platform === platform);
  if (matched) {
    return {
      serverName: matched.name,
      serverEndpoint: matched.endpoint,
      serverRegion: matched.region,
      serverStatus: matched.status,
      serverLatencyMs: matched.latencyMs,
    };
  }
  if (platform === "DXTrade") {
    return {
      serverName: "DX-NY4-02",
      serverEndpoint: "dx-ny4-02.equinix.com:443",
      serverRegion: "US East (NY4)",
      serverStatus: "online",
      serverLatencyMs: 11,
    };
  }
  if (platform === "MT4") {
    return {
      serverName: "Terra-LD4-04",
      serverEndpoint: "terra-ld4-04.equinix.com:443",
      serverRegion: "EU West (LD4)",
      serverStatus: "online",
      serverLatencyMs: 16,
    };
  }
  return {
    serverName: "Terra-LD4-01",
    serverEndpoint: "terra-ld4-01.equinix.com:443",
    serverRegion: "EU West (LD4)",
    serverStatus: "online",
    serverLatencyMs: 14,
  };
}

function defaultGroupForAccount(account: TradingAccount): string {
  const prefix = account.platform === "DXTrade" ? "dx" : account.platform.toLowerCase();
  const tier = account.phase === "funded" ? "funded\\stp" : `eval\\${account.phase}`;
  return `${prefix}\\${tier}\\${Math.round(account.balance / 1000)}k`;
}

const SESSION_LOCATIONS = [
  { city: "London", country: "United Kingdom", countryCode: "GB", ipBase: "185.193.38" },
  { city: "New York", country: "United States", countryCode: "US", ipBase: "198.51.100" },
  { city: "Frankfurt", country: "Germany", countryCode: "DE", ipBase: "194.25.134" },
  { city: "Singapore", country: "Singapore", countryCode: "SG", ipBase: "103.21.244" },
  { city: "Dubai", country: "United Arab Emirates", countryCode: "AE", ipBase: "94.200.14" },
  { city: "Amsterdam", country: "Netherlands", countryCode: "NL", ipBase: "145.97.39" },
] as const;

const DEVICE_BUILDS: Record<TradingAccount["platform"], readonly string[]> = {
  MT5: ["MT5 Desktop Build 4620", "MT5 WebTerminal v5.12", "MT5 iOS 4615"],
  MT4: ["MT4 Desktop Build 1420", "MT4 WebTerminal v4.8", "MT4 Android 1418"],
  DXTrade: ["DXTrade Web v4.18", "DXTrade Desktop 4.15", "DXTrade Mobile 4.12"],
};

export interface SeededCredentialProfile {
  masterPassword: string;
  investorPassword: string;
  lastRotatedAt: string;
  deliveryStatus: CredentialDeliveryStatus;
  lastDispatchedAt: string | null;
  lastDispatchChannel: CredentialDeliveryChannel;
  executionBook: string;
  sessions: TerminalSession[];
  ipAllowlist: string[];
  auditLog: CredentialAuditEvent[];
}

export function deriveSeededCredentials(
  account: TradingAccount,
  index: number,
  manualRecord: ManualProvisionedAccountRecord | undefined,
  provisioningOverride: ProvisioningOverrideRecord | undefined,
  nowMs: number,
): SeededCredentialProfile {
  const hash = stableHash(account.id);
  const masterPassword =
    manualRecord?.credentials.masterPassword ??
    generateStrongTradingPassword(`${account.id}:master`);
  const investorPassword =
    manualRecord?.credentials.investorPassword ??
    generateStrongTradingPassword(`${account.id}:investor`);

  const forceOld = index === 1 || hash % 4 === 0;
  const ageDays = forceOld ? 96 + (hash % 48) : 6 + (hash % 62);
  const lastRotatedAt = provisioningOverride?.rotatedAt
    ? provisioningOverride.rotatedAt
    : new Date(nowMs - ageDays * DAY_MS).toISOString();

  const isDeliveryBounced =
    provisioningOverride?.smtpStatus === "bounced" || index === 2;
  const isDeliveryPending =
    provisioningOverride?.smtpStatus === "pending" ||
    (account.status === "pending" && !isDeliveryBounced);
  const deliveryStatus: CredentialDeliveryStatus = isDeliveryBounced
    ? "bounced"
    : isDeliveryPending
      ? "pending"
      : "delivered";

  const lastDispatchedAt =
    provisioningOverride?.credentialsSentAt ??
    (deliveryStatus === "pending"
      ? null
      : new Date(nowMs - Math.min(ageDays, 12) * DAY_MS).toISOString());

  const lastDispatchChannel: CredentialDeliveryChannel =
    index % 3 === 0 ? "one-time-link" : index % 2 === 0 ? "portal-inbox" : "email";

  const isNeverLoggedIn =
    account.status === "pending" || (index === 3 && deliveryStatus !== "delivered");

  const primaryLoc = deterministicPick(SESSION_LOCATIONS, hash, index);
  const secondaryLoc = deterministicPick(SESSION_LOCATIONS, hash, index + 2);
  const builds = DEVICE_BUILDS[account.platform];

  const sessions: TerminalSession[] = [];
  if (!isNeverLoggedIn) {
    const primaryIp = `${primaryLoc.ipBase}.${20 + (hash % 180)}`;
    const primaryNetwork: SessionNetworkClass =
      index === 1 ? "vpn-proxy" : index % 2 === 0 ? "vps" : "residential";
    sessions.push({
      id: `sess-${account.id}-1`,
      ip: primaryIp,
      city: primaryLoc.city,
      country: primaryLoc.country,
      countryCode: primaryLoc.countryCode,
      networkClass: primaryNetwork,
      deviceBuild: deterministicPick(builds, hash, 0),
      connectedAt: new Date(nowMs - (1 + (hash % 18)) * 3600_000).toISOString(),
      pingMs: 9 + (hash % 42),
      ordersPlaced: hash % 14,
      active: true,
    });

    // Seed an explicit multi-country account-sharing signal on index 0 (or deterministic subset)
    if (index === 0 || (index > 3 && hash % 7 === 0)) {
      sessions.push({
        id: `sess-${account.id}-2`,
        ip: `${secondaryLoc.ipBase}.${10 + (hash % 190)}`,
        city: secondaryLoc.city,
        country: secondaryLoc.country,
        countryCode: secondaryLoc.countryCode,
        networkClass: index === 0 ? "vpn-proxy" : "datacenter",
        deviceBuild: deterministicPick(builds, hash, 1),
        connectedAt: new Date(nowMs - 24 * 60_000).toISOString(),
        pingMs: 48 + (hash % 90),
        ordersPlaced: 1 + (hash % 6),
        active: true,
      });
    } else if (hash % 3 === 0) {
      sessions.push({
        id: `sess-${account.id}-2`,
        ip: `${primaryLoc.ipBase}.${80 + (hash % 110)}`,
        city: primaryLoc.city,
        country: primaryLoc.country,
        countryCode: primaryLoc.countryCode,
        networkClass: "residential",
        deviceBuild: deterministicPick(builds, hash, 2),
        connectedAt: new Date(nowMs - 3 * 3600_000).toISOString(),
        pingMs: 18 + (hash % 28),
        ordersPlaced: 0,
        active: true,
      });
    }
  }

  const executionBook =
    manualRecord?.executionBook ??
    (account.phase === "funded" ? "A-Book (STP Live)" : "B-Book (Simulated)");

  const ipAllowlist: string[] =
    sessions.length > 0 ? [sessions[0]!.ip] : [];

  const auditLog: CredentialAuditEvent[] = [
    {
      id: `aud-${account.id}-init`,
      at: account.createdAt.includes("T") ? account.createdAt : new Date(nowMs - ageDays * DAY_MS).toISOString(),
      actor: manualRecord?.createdBy ?? "provisioning-engine",
      action: "dispatch_credentials",
      summary:
        deliveryStatus === "bounced"
          ? `Credential email bounced for login #${account.login} (mailbox rejected).`
          : `Initial ${account.platform} credentials dispatched via ${lastDispatchChannel}.`,
      severity: deliveryStatus === "bounced" ? "warning" : "info",
    },
  ];

  return {
    masterPassword,
    investorPassword,
    lastRotatedAt,
    deliveryStatus,
    lastDispatchedAt,
    lastDispatchChannel,
    executionBook,
    sessions,
    ipAllowlist,
    auditLog,
  };
}

export interface BuildCredentialVaultInput {
  accounts: TradingAccount[];
  traders: Trader[];
  bridgeServers: BridgeServer[];
  manualRecords: ManualProvisionedAccountRecord[];
  provisioningOverrides: Record<string, ProvisioningOverrideRecord>;
  accountStates: Record<string, AccountStateSnapshot | undefined>;
  vaultOverrides: Record<string, CredentialVaultOverride | undefined>;
  nowIso?: string;
  maxPasswordAgeDays?: number;
}

export function buildCredentialVaultRows(
  input: BuildCredentialVaultInput,
): CredentialVaultRow[] {
  const nowMs = Date.parse(input.nowIso ?? DEFAULT_FALLBACK_NOW_ISO) || Date.now();
  const maxAgeDays = input.maxPasswordAgeDays ?? PASSWORD_POLICY_MAX_AGE_DAYS;

  const traderById = new Map<string, Trader>();
  for (const t of input.traders) traderById.set(t.id, t);

  const manualByAccountId = new Map<string, ManualProvisionedAccountRecord>();
  for (const r of input.manualRecords) manualByAccountId.set(r.account.id, r);

  return input.accounts.map((account, index) => {
    const trader = traderById.get(account.traderId);
    const manual = manualByAccountId.get(account.id);
    const prov = input.provisioningOverrides[account.id];
    const acctState = input.accountStates[account.id];
    const override = input.vaultOverrides[account.id];

    const seeded = deriveSeededCredentials(account, index, manual, prov, nowMs);
    const fallbackServer = defaultServerForPlatform(account.platform, input.bridgeServers);
    const chosenServerName = prov?.server ?? manual?.brokerServer ?? fallbackServer.serverName;
    const matchedBridgeServer = input.bridgeServers.find((s) => s.name === chosenServerName);

    const serverEndpoint =
      matchedBridgeServer?.endpoint ?? fallbackServer.serverEndpoint;
    const serverRegion = matchedBridgeServer?.region ?? fallbackServer.serverRegion;
    const serverStatus = matchedBridgeServer?.status ?? fallbackServer.serverStatus;
    const serverLatencyMs =
      matchedBridgeServer?.latencyMs ?? fallbackServer.serverLatencyMs;

    const managerGroup =
      prov?.managerGroup ?? manual?.managerGroup ?? defaultGroupForAccount(account);

    const masterPassword = override?.masterPassword ?? seeded.masterPassword;
    const investorPassword = override?.investorPassword ?? seeded.investorPassword;
    const passwordStrength = evaluatePasswordStrength(masterPassword);

    const lastRotatedAt = override?.lastRotatedAt ?? seeded.lastRotatedAt;
    const rotatedMs = Date.parse(lastRotatedAt);
    const passwordAgeDays = Number.isFinite(rotatedMs)
      ? Math.max(0, Math.floor((nowMs - rotatedMs) / DAY_MS))
      : 0;
    const rotationDue = passwordAgeDays >= maxAgeDays;

    const effectiveAccountStatus = acctState?.status ?? account.status;
    const readOnlyLocked =
      override?.readOnlyLocked === true ||
      effectiveAccountStatus === "blocked" ||
      prov?.tradeEnabled === false;

    const readOnlyReason = readOnlyLocked
      ? override?.readOnlyReason ??
        (effectiveAccountStatus === "blocked"
          ? "Account trading access is blocked by account-state policy."
          : prov?.tradeEnabled === false
            ? "Trade execution disabled by provisioning orchestrator."
            : "Investor-only lock enabled by vault operator.")
      : null;

    const deliveryStatus = override?.deliveryStatus ?? seeded.deliveryStatus;
    const lastDispatchedAt = override?.lastDispatchedAt ?? seeded.lastDispatchedAt;
    const lastDispatchChannel =
      override?.lastDispatchChannel ?? seeded.lastDispatchChannel;
    const emailTarget =
      override?.emailOverride ??
      prov?.emailOverride ??
      manual?.traderEmail ??
      trader?.email ??
      `${account.traderName.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@trader.local`;

    const revokedSet = new Set(override?.revokedSessionIds ?? []);
    const sessions = seeded.sessions.map((s) => ({
      ...s,
      active: s.active && !revokedSet.has(s.id),
    }));
    const activeSessions = sessions.filter((s) => s.active);
    const distinctCountries = Array.from(
      new Set(activeSessions.map((s) => s.countryCode)),
    );
    const multiCountrySession = distinctCountries.length >= 2;
    const hasVpnOrProxySession = activeSessions.some(
      (s) => s.networkClass === "vpn-proxy",
    );
    const neverLoggedIn = sessions.length === 0;

    const alerts: CredentialSecurityAlert[] = [];
    if (multiCountrySession) {
      alerts.push({
        code: "MULTI_COUNTRY_SESSION",
        severity: "critical",
        title: "Multi-country concurrent session",
        detail: `Active logins detected from ${distinctCountries.join(" & ")} simultaneously — review for account sharing or passing service.`,
      });
    }
    if (hasVpnOrProxySession) {
      alerts.push({
        code: "VPN_PROXY_LOGIN",
        severity: "warning",
        title: "VPN / Proxy IP detected",
        detail: "At least one active terminal session is routed through a VPN or proxy exit node.",
      });
    }
    if (rotationDue) {
      alerts.push({
        code: "ROTATION_OVERDUE",
        severity: "warning",
        title: `Password age ${passwordAgeDays}d (policy: ${maxAgeDays}d)`,
        detail: "Master password exceeds the firm rotation threshold and should be rotated.",
      });
    }
    if (deliveryStatus === "bounced") {
      alerts.push({
        code: "DELIVERY_BOUNCED",
        severity: "warning",
        title: "Credential delivery bounced",
        detail: `Last dispatch to ${emailTarget} failed. Use a one-time handoff link or portal inbox.`,
      });
    }
    if (readOnlyLocked) {
      alerts.push({
        code: "READ_ONLY_LOCKED",
        severity: "info",
        title: "Read-only / Investor mode active",
        detail: readOnlyReason ?? "New order placement is locked.",
      });
    }
    if (neverLoggedIn) {
      alerts.push({
        code: "NEVER_LOGGED_IN",
        severity: "info",
        title: "No terminal login recorded",
        detail: "Trader has not authenticated to the trading terminal yet.",
      });
    }

    const riskLevel: CredentialVaultRow["riskLevel"] = alerts.some(
      (a) => a.severity === "critical",
    )
      ? "critical"
      : alerts.some((a) => a.severity === "warning")
        ? "elevated"
        : "clean";

    const mergedAuditLog = [
      ...(override?.auditLog ?? []),
      ...seeded.auditLog,
    ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

    return {
      accountId: account.id,
      login: account.login,
      traderId: account.traderId,
      traderName: account.traderName,
      traderEmail: trader?.email ?? manual?.traderEmail ?? emailTarget,
      platform: account.platform,
      phase: account.phase,
      effectiveAccountStatus,
      balance: account.balance,
      leverage: account.leverage,
      serverName: chosenServerName,
      serverEndpoint,
      serverRegion,
      serverStatus,
      serverLatencyMs,
      managerGroup,
      executionBook: seeded.executionBook,
      masterPassword,
      investorPassword,
      passwordStrength,
      lastRotatedAt,
      passwordAgeDays,
      rotationDue,
      forceChangeOnNextLogin: override?.forceChangeOnNextLogin ?? false,
      readOnlyLocked,
      readOnlyReason,
      deliveryStatus,
      lastDispatchedAt,
      lastDispatchChannel,
      emailTarget,
      sessions,
      activeSessionsCount: activeSessions.length,
      neverLoggedIn,
      multiCountrySession,
      hasVpnOrProxySession,
      distinctCountries,
      ipAllowlist: override?.ipAllowlist ?? seeded.ipAllowlist,
      enforceIpAllowlist: override?.enforceIpAllowlist ?? false,
      activeHandoffLink: override?.activeHandoffLink ?? null,
      alerts,
      riskLevel,
      auditLog: mergedAuditLog,
    };
  });
}

export function computeVaultMetrics(rows: CredentialVaultRow[]): VaultMetrics {
  let activeLogins = 0;
  let totalActiveSessions = 0;
  let rotationDueCount = 0;
  let sessionAlertCount = 0;
  let readOnlyCount = 0;
  let deliveryIssueCount = 0;
  let neverLoggedInCount = 0;

  for (const row of rows) {
    if (row.activeSessionsCount > 0) activeLogins += 1;
    totalActiveSessions += row.activeSessionsCount;
    if (row.rotationDue) rotationDueCount += 1;
    if (row.multiCountrySession || row.hasVpnOrProxySession) sessionAlertCount += 1;
    if (row.readOnlyLocked) readOnlyCount += 1;
    if (row.deliveryStatus !== "delivered") deliveryIssueCount += 1;
    if (row.neverLoggedIn) neverLoggedInCount += 1;
  }

  return {
    totalAccounts: rows.length,
    activeLogins,
    totalActiveSessions,
    rotationDueCount,
    sessionAlertCount,
    readOnlyCount,
    deliveryIssueCount,
    neverLoggedInCount,
  };
}

export interface VaultFilterOptions {
  tab: CredentialVaultQueueTab;
  search: string;
  platform: "all" | "MT5" | "MT4" | "DXTrade";
  sortBy: CredentialVaultSortKey;
}

const RISK_WEIGHT: Record<CredentialVaultRow["riskLevel"], number> = {
  critical: 3,
  elevated: 2,
  clean: 1,
};

export function filterAndSortVaultRows(
  rows: CredentialVaultRow[],
  options: VaultFilterOptions,
): CredentialVaultRow[] {
  const q = options.search.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    if (options.platform !== "all" && row.platform !== options.platform) {
      return false;
    }
    if (options.tab === "alerts" && !row.multiCountrySession && !row.hasVpnOrProxySession) {
      return false;
    }
    if (options.tab === "rotation-due" && !row.rotationDue) {
      return false;
    }
    if (options.tab === "read-only" && !row.readOnlyLocked) {
      return false;
    }
    if (options.tab === "delivery-issues" && row.deliveryStatus === "delivered") {
      return false;
    }
    if (options.tab === "never-logged-in" && !row.neverLoggedIn) {
      return false;
    }
    if (q) {
      const hay = [
        row.login,
        row.traderName,
        row.traderEmail,
        row.serverName,
        row.managerGroup,
        row.platform,
        ...row.sessions.map((s) => s.ip),
        ...row.ipAllowlist,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (options.sortBy) {
      case "age-desc":
        return b.passwordAgeDays - a.passwordAgeDays;
      case "sessions-desc":
        return b.activeSessionsCount - a.activeSessionsCount;
      case "login-asc":
        return a.login.localeCompare(b.login);
      case "risk-desc":
      default: {
        const diff = RISK_WEIGHT[b.riskLevel] - RISK_WEIGHT[a.riskLevel];
        if (diff !== 0) return diff;
        if (b.passwordAgeDays !== a.passwordAgeDays) {
          return b.passwordAgeDays - a.passwordAgeDays;
        }
        return a.login.localeCompare(b.login);
      }
    }
  });
}

export interface ValidationResult {
  valid: boolean;
  error: string | null;
}

export function validateRevealAuditReason(reason: string): ValidationResult {
  const trimmed = reason.trim();
  if (trimmed.length < 5) {
    return {
      valid: false,
      error: "Provide an audit reason of at least 5 characters before revealing the master password.",
    };
  }
  return { valid: true, error: null };
}

function meetsPasswordComplexity(pw: string): boolean {
  return (
    pw.length >= 8 &&
    /[A-Z]/.test(pw) &&
    /[a-z]/.test(pw) &&
    /\d/.test(pw) &&
    /[^A-Za-z0-9]/.test(pw)
  );
}

export function validatePasswordRotationInput(input: {
  scope: PasswordRotationScope;
  masterPassword: string;
  investorPassword: string;
  reason: string;
}): ValidationResult {
  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 5) {
    return {
      valid: false,
      error: "Audit reason must be at least 5 characters.",
    };
  }
  const master = input.masterPassword.trim();
  const investor = input.investorPassword.trim();

  if (input.scope === "master" || input.scope === "both") {
    if (!meetsPasswordComplexity(master)) {
      return {
        valid: false,
        error:
          "Master password must be at least 8 characters and include uppercase, lowercase, digit, and symbol.",
      };
    }
  }
  if (input.scope === "investor" || input.scope === "both") {
    if (!meetsPasswordComplexity(investor)) {
      return {
        valid: false,
        error:
          "Investor password must be at least 8 characters and include uppercase, lowercase, digit, and symbol.",
      };
    }
  }
  if (input.scope === "both" && master === investor) {
    return {
      valid: false,
      error: "Master and Investor passwords must be distinct.",
    };
  }
  return { valid: true, error: null };
}

export function validateIpOrCidr(value: string): ValidationResult {
  const trimmed = value.trim();
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(
    trimmed,
  );
  if (!match) {
    return {
      valid: false,
      error: "Enter a valid IPv4 address or CIDR block (e.g. 185.193.38.10 or 185.193.38.0/24).",
    };
  }
  for (let i = 1; i <= 4; i += 1) {
    const octet = Number(match[i]);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
      return {
        valid: false,
        error: "Each IPv4 octet must be between 0 and 255.",
      };
    }
  }
  if (match[5] !== undefined) {
    const prefix = Number(match[5]);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      return {
        valid: false,
        error: "CIDR prefix must be between /0 and /32.",
      };
    }
  }
  return { valid: true, error: null };
}

export function validateDispatchInput(input: {
  channel: CredentialDeliveryChannel;
  emailOverride?: string;
}): ValidationResult {
  if (input.channel === "email" && input.emailOverride && input.emailOverride.trim().length > 0) {
    const email = input.emailOverride.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return {
        valid: false,
        error: "Enter a valid destination email address.",
      };
    }
  }
  return { valid: true, error: null };
}

export function buildServerConfigFile(row: CredentialVaultRow): {
  filename: string;
  content: string;
} {
  const safePlatform = row.platform.replace(/[^A-Za-z0-9]+/g, "-");
  return {
    filename: `${safePlatform}-${row.login}.srv`,
    content: [
      `[PFaaS Terminal Server Profile]`,
      `Platform=${row.platform}`,
      `ServerName=${row.serverName}`,
      `Endpoint=${row.serverEndpoint}`,
      `Region=${row.serverRegion}`,
      `ManagerGroup=${row.managerGroup}`,
      `Login=${row.login}`,
      `Leverage=${row.leverage}`,
      `ForceChangeOnNextLogin=${row.forceChangeOnNextLogin ? "true" : "false"}`,
      ``,
    ].join("\n"),
  };
}

export function buildConnectionCardText(
  row: CredentialVaultRow,
  includeSecrets = false,
): string {
  return [
    `PFaaS Trading Account Connection Card`,
    `=====================================`,
    `Trader:        ${row.traderName}`,
    `Platform:      ${row.platform}`,
    `Login:         ${row.login}`,
    `Server Name:   ${row.serverName}`,
    `Server Host:   ${row.serverEndpoint}`,
    `Region:        ${row.serverRegion}`,
    `Group:         ${row.managerGroup}`,
    `Access Mode:   ${row.readOnlyLocked ? "Read-Only (Investor)" : "Full Trading Enabled"}`,
    `Master Pass:   ${includeSecrets ? row.masterPassword : "•••••••••••• (REDACTED — use One-Time Link)"}`,
    `Investor Pass: ${includeSecrets ? row.investorPassword : "•••••••••••• (REDACTED — use One-Time Link)"}`,
    ``,
    `Setup Steps:`,
    `1. Open ${row.platform} Terminal or WebTerminal.`,
    `2. Choose File -> Login to Trade Account.`,
    `3. Enter Login #${row.login} and select server ${row.serverEndpoint}.`,
    `4. ${row.forceChangeOnNextLogin ? "Change your master password when prompted on first login." : "Keep your credentials confidential and never share them with third parties."}`,
    ``,
  ].join("\n");
}

export function buildOneTimeHandoffLink(
  accountId: string,
  login: string,
  actor: string,
  nowIso: string = new Date().toISOString(),
): OneTimeHandoffLink {
  const createdMs = Date.parse(nowIso) || Date.now();
  const expiresAt = new Date(createdMs + HANDOFF_LINK_TTL_MINUTES * 60_000).toISOString();
  const nonce = `${stableHash(`${accountId}:${login}:${nowIso}`).toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const token = `otl_${nonce}`;
  return {
    token,
    url: `https://portal.pfaas.local/vault/handoff/${token}?login=${encodeURIComponent(login)}`,
    createdAt: new Date(createdMs).toISOString(),
    expiresAt,
    createdBy: actor,
    consumed: false,
  };
}

export interface VaultAuditCsvRow {
  accountId: string;
  login: string;
  traderName: string;
  traderEmail: string;
  platform: string;
  phase: string;
  serverName: string;
  managerGroup: string;
  passwordAgeDays: number;
  passwordStrength: string;
  rotationDue: string;
  forceChangeOnNextLogin: string;
  readOnlyLocked: string;
  deliveryStatus: string;
  activeSessionsCount: number;
  distinctCountries: string;
  riskLevel: string;
  alertCodes: string;
  lastRotatedAt: string;
  enforceIpAllowlist: string;
}

/**
 * Builds metadata-only CSV export rows. Plaintext master and investor
 * passwords are NEVER included in exported files.
 */
export function buildVaultAuditCsvRows(
  rows: CredentialVaultRow[],
): VaultAuditCsvRow[] {
  return rows.map((row) => ({
    accountId: row.accountId,
    login: row.login,
    traderName: row.traderName,
    traderEmail: row.traderEmail,
    platform: row.platform,
    phase: row.phase,
    serverName: row.serverName,
    managerGroup: row.managerGroup,
    passwordAgeDays: row.passwordAgeDays,
    passwordStrength: row.passwordStrength.label,
    rotationDue: row.rotationDue ? "YES" : "NO",
    forceChangeOnNextLogin: row.forceChangeOnNextLogin ? "YES" : "NO",
    readOnlyLocked: row.readOnlyLocked ? "YES" : "NO",
    deliveryStatus: row.deliveryStatus,
    activeSessionsCount: row.activeSessionsCount,
    distinctCountries: row.distinctCountries.join("|") || "none",
    riskLevel: row.riskLevel,
    alertCodes: row.alerts.map((a) => a.code).join("|") || "none",
    lastRotatedAt: row.lastRotatedAt,
    enforceIpAllowlist: row.enforceIpAllowlist ? "YES" : "NO",
  }));
}
