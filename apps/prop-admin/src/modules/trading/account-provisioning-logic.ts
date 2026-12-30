/**
 * Pure domain logic for the Account Provisioning Operations Console
 * (`?view=account-provisioning`).
 *
 * Zero React, DOM, or runtime store imports — directly testable via `bun test`.
 *
 * Encodes real-world prop-firm broker account provisioning ops:
 * - 6-stage deterministic provisioning pipeline:
 *   Order Verified → Compliance Gate → Broker Login & Group →
 *   Risk Engine Bound → Credentials Delivered → Activated & Trade-Enabled
 * - Root-cause failure taxonomy & targeted remediation metadata
 *   (GROUP_QUOTA_FULL, BRIDGE_AUTH_TIMEOUT, RISK_HOOK_UNBOUND,
 *   SMTP_BOUNCE, COMPLIANCE_HOLD)
 * - SLA tracking (>15m unprovisioned / stuck alert) & P95 latency rollups
 * - Server pool capacity, latency, and group failover telemetry
 * - Strict input validators & diagnostic trace export builder
 */

export type ProvisioningStatus = "ready" | "in_progress" | "failed" | "held";

export type ProvisioningTriggerType =
  | "Initial Purchase"
  | "Phase-2 Promotion"
  | "Funded Promotion"
  | "Account Reset"
  | "Scaling Top-Up"
  | "Manual Desk";

export interface BrokerSpecDrift {
  hasDrift: boolean;
  field: "Leverage" | "Swap-Free Flag" | "Initial Balance";
  expected: string;
  actual: string;
}

export interface OrchestratorPolicy {
  autoProvisionPaused: boolean;
  maxAutoRetries: number;
  autoFailoverOnQuota: boolean;
  lockReadOnlyOnRiskUnbound: boolean;
  useWarmPoolFirst: boolean;
}

export const DEFAULT_ORCHESTRATOR_POLICY: OrchestratorPolicy = {
  autoProvisionPaused: false,
  maxAutoRetries: 3,
  autoFailoverOnQuota: true,
  lockReadOnlyOnRiskUnbound: true,
  useWarmPoolFirst: true,
};

export interface WarmPoolBucket {
  id: string;
  label: string;
  platform: "MT5" | "MT4" | "DXTrade";
  server: string;
  phase: "phase-1" | "phase-2" | "funded";
  sizeUsd: number;
  readyCount: number;
  targetCount: number;
  lowWaterMark: number;
}

export const DEFAULT_WARM_POOL_BUCKETS: readonly WarmPoolBucket[] = [
  {
    id: "wp-mt5-50k-eval",
    label: "MT5 $50K Evaluation",
    platform: "MT5",
    server: "MT5-LD4-01",
    phase: "phase-1",
    sizeUsd: 50_000,
    readyCount: 64,
    targetCount: 80,
    lowWaterMark: 20,
  },
  {
    id: "wp-mt5-100k-eval",
    label: "MT5 $100K Evaluation",
    platform: "MT5",
    server: "MT5-LD4-01",
    phase: "phase-1",
    sizeUsd: 100_000,
    readyCount: 14,
    targetCount: 60,
    lowWaterMark: 20,
  },
  {
    id: "wp-mt5-100k-funded",
    label: "MT5 $100K Funded STP",
    platform: "MT5",
    server: "MT5-NY4-02",
    phase: "funded",
    sizeUsd: 100_000,
    readyCount: 28,
    targetCount: 40,
    lowWaterMark: 10,
  },
  {
    id: "wp-dx-50k-eval",
    label: "DXTrade $50K Eval",
    platform: "DXTrade",
    server: "DXTrade-EU-01",
    phase: "phase-1",
    sizeUsd: 50_000,
    readyCount: 42,
    targetCount: 50,
    lowWaterMark: 15,
  },
  {
    id: "wp-dx-100k-funded",
    label: "DXTrade $100K Funded",
    platform: "DXTrade",
    server: "DXTrade-EU-01",
    phase: "funded",
    sizeUsd: 100_000,
    readyCount: 7,
    targetCount: 30,
    lowWaterMark: 10,
  },
];

export interface BridgeServerLike {
  name: string;
  platform: string;
  region: string;
  status: "online" | "degraded" | "offline";
  latencyMs: number;
  accounts: number;
  maxAccounts: number;
  routingMode?: string;
  lpProvider?: string;
  draining?: boolean;
}

export type ProvisioningFailureCode =
  | "GROUP_QUOTA_FULL"
  | "BRIDGE_AUTH_TIMEOUT"
  | "RISK_HOOK_UNBOUND"
  | "SMTP_BOUNCE"
  | "COMPLIANCE_HOLD";

export const FAILURE_CODE_META: Record<
  ProvisioningFailureCode,
  {
    label: string;
    severity: "high" | "medium";
    recommendedAction: string;
    description: string;
  }
> = {
  GROUP_QUOTA_FULL: {
    label: "Group Quota Exhausted",
    severity: "high",
    recommendedAction: "Failover to an alternate server or manager group.",
    description: "Target broker manager group has reached its maximum login allocation.",
  },
  BRIDGE_AUTH_TIMEOUT: {
    label: "Bridge Timeout / Auth",
    severity: "high",
    recommendedAction: "Retry bridge dispatch or switch to a healthy server node.",
    description: "Broker Manager API did not acknowledge account creation within 30s.",
  },
  RISK_HOOK_UNBOUND: {
    label: "Risk Engine Unbound",
    severity: "high",
    recommendedAction: "Attach risk engine drawdown monitor before enabling trading.",
    description: "Login exists on broker, but daily/max drawdown webhook failed to bind.",
  },
  SMTP_BOUNCE: {
    label: "Credential Email Bounced",
    severity: "medium",
    recommendedAction: "Override email address or resend via Trader Portal inbox.",
    description: "Encrypted welcome email bounced (invalid mailbox or DMARC block).",
  },
  COMPLIANCE_HOLD: {
    label: "Compliance Hold",
    severity: "high",
    recommendedAction: "Review KYC / source-of-funds clearance before releasing hold.",
    description: "Automated risk/KYC gate paused credential release and trading access.",
  },
};

export type ProvisioningStageKey =
  | "order_verified"
  | "compliance_gate"
  | "broker_created"
  | "risk_bound"
  | "credentials_sent"
  | "activated";

export type ProvisioningStageState =
  | "done"
  | "in_progress"
  | "pending"
  | "failed"
  | "held";

export interface ProvisioningStage {
  key: ProvisioningStageKey;
  label: string;
  detail: string;
  state: ProvisioningStageState;
  timestamp: string;
}

export interface ProvisioningLogEntry {
  id: string;
  accountId: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
  level: "info" | "warning" | "error";
}

export interface ProvisioningOverrideRecord {
  status?: ProvisioningStatus;
  failureCode?: ProvisioningFailureCode | null;
  server?: string;
  managerGroup?: string;
  riskEngineBound?: boolean;
  smtpStatus?: "delivered" | "bounced" | "pending";
  tradeEnabled?: boolean;
  rotatedAt?: string;
  rotatedPasswordPreview?: string;
  retriedCount?: number;
  emailOverride?: string;
  credentialsSentAt?: string;
  holdReleasedAt?: string;
  specDriftResolved?: boolean;
  logs?: ProvisioningLogEntry[];
}

export interface ProvisioningServerSpec {
  server: string;
  platform: "MT5" | "MT4" | "DXTrade";
  region: string;
  status: "online" | "degraded";
  latencyMs: number;
  baseAccountsUsed: number;
  maxAccounts: number;
  defaultGroups: string[];
}

export const PROVISIONING_SERVERS: readonly ProvisioningServerSpec[] = [
  {
    server: "MT5-LD4-01",
    platform: "MT5",
    region: "London LD4",
    status: "online",
    latencyMs: 4,
    baseAccountsUsed: 1840,
    maxAccounts: 2500,
    defaultGroups: [
      "demo\\eval-phase-1-mt5-raw",
      "demo\\eval-phase-2-mt5-raw",
      "real\\funded-mt5-stp-lmax",
      "demo\\eval-swapfree-mt5",
    ],
  },
  {
    server: "MT5-NY4-02",
    platform: "MT5",
    region: "New York NY4",
    status: "online",
    latencyMs: 8,
    baseAccountsUsed: 1120,
    maxAccounts: 2500,
    defaultGroups: [
      "demo\\eval-phase-1-ny4-raw",
      "demo\\eval-phase-2-ny4-raw",
      "real\\funded-ny4-stp",
    ],
  },
  {
    server: "DXTrade-EU-01",
    platform: "DXTrade",
    region: "Frankfurt FR2",
    status: "online",
    latencyMs: 11,
    baseAccountsUsed: 980,
    maxAccounts: 1500,
    defaultGroups: [
      "dx-eval-standard-usd",
      "dx-funded-stp-usd",
      "dx-eval-swapfree-usd",
    ],
  },
  {
    server: "MT4-LD4-01",
    platform: "MT4",
    region: "London LD4",
    status: "degraded",
    latencyMs: 42,
    baseAccountsUsed: 1440,
    maxAccounts: 1500,
    defaultGroups: [
      "demo\\mt4-eval-raw",
      "real\\mt4-funded-std",
    ],
  },
];

export interface AccountLike {
  id: string;
  tenantId: string;
  traderId: string;
  traderName: string;
  login: string;
  platform: "MT5" | "MT4" | "DXTrade";
  type: "challenge" | "funded" | "demo";
  phase: "phase-1" | "phase-2" | "funded";
  balance: number;
  equity: number;
  leverage: string;
  currency: string;
  status: string;
  createdAt: string;
}

export interface ManualRecordLike {
  account: { id: string };
  brokerServer: string;
  managerGroup: string;
  origin: string;
  credentials: {
    masterPassword: string;
    investorPassword: string | null;
    bridgeDispatchId: string;
  };
}

export interface ProvisioningAccountRow {
  account: AccountLike;
  status: ProvisioningStatus;
  failureCode: ProvisioningFailureCode | null;
  failureDetail: string | null;
  server: string;
  managerGroup: string;
  originLabel: string;
  riskEngineBound: boolean;
  smtpStatus: "delivered" | "bounced" | "pending";
  tradeEnabled: boolean;
  elapsedSeconds: number;
  slaBreached: boolean;
  retriedCount: number;
  rotatedAt: string | null;
  emailOverride: string | null;
  maskedPassword: string;
  revealedPassword: string;
  triggerType: ProvisioningTriggerType;
  promotedFromLogin: string | null;
  specDrift: BrokerSpecDrift | null;
  isDeadLetter: boolean;
  stages: ProvisioningStage[];
  logs: ProvisioningLogEntry[];
}

export function hashProvisioningKey(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function formatShortTime(ms: number): string {
  return new Date(ms).toISOString().slice(11, 19) + " UTC";
}

function buildDeterministicPassword(id: string, salt = "v1"): string {
  const code = hashProvisioningKey(`${id}:${salt}`).toString(36).toUpperCase().padStart(6, "A").slice(0, 6);
  const digits = String((hashProvisioningKey(`${id}:d:${salt}`) % 89) + 10);
  return `Prv!${code}${digits}`;
}

export function buildProvisioningRows(
  tenantId: string,
  accounts: readonly AccountLike[],
  manualRecords: readonly ManualRecordLike[] = [],
  overrides: Record<string, ProvisioningOverrideRecord> = {},
  nowMs = Date.now(),
  maxAutoRetries = DEFAULT_ORCHESTRATOR_POLICY.maxAutoRetries,
): ProvisioningAccountRow[] {
  const manualByAcctId = new Map<string, ManualRecordLike>();
  for (const m of manualRecords) {
    manualByAcctId.set(m.account.id, m);
  }

  const failureRotation: ProvisioningFailureCode[] = [
    "GROUP_QUOTA_FULL",
    "BRIDGE_AUTH_TIMEOUT",
    "RISK_HOOK_UNBOUND",
    "SMTP_BOUNCE",
  ];

  return accounts.map((acct, idx) => {
    const seed = hashProvisioningKey(`${tenantId}:${acct.id}`);
    const manual = manualByAcctId.get(acct.id);
    const ov = overrides[acct.id];

    const defaultServerSpec =
      PROVISIONING_SERVERS.find((s) => s.platform === acct.platform) ??
      PROVISIONING_SERVERS[0]!;

    // Deterministic mix so the ops queue always showcases real triage cases
    let baseStatus: ProvisioningStatus = "ready";
    let baseFailureCode: ProvisioningFailureCode | null = null;

    if (!manual) {
      if (idx === 1 || idx === 6 || idx === 11 || (seed % 17 === 0 && idx > 0)) {
        baseStatus = "failed";
        baseFailureCode = failureRotation[idx % failureRotation.length]!;
      } else if (idx === 4 && acct.phase === "funded") {
        baseStatus = "held";
        baseFailureCode = "COMPLIANCE_HOLD";
      } else if (idx === 2 || idx === 8 || seed % 13 === 0) {
        baseStatus = "in_progress";
      } else if (idx === 9 && baseStatus === "ready") {
        baseStatus = "held";
        baseFailureCode = "COMPLIANCE_HOLD";
      }
    }

    const status: ProvisioningStatus = ov?.status ?? baseStatus;
    const failureCode: ProvisioningFailureCode | null =
      ov?.failureCode !== undefined
        ? ov.failureCode
        : status === "ready" || status === "in_progress"
          ? null
          : baseFailureCode;

    const server = ov?.server ?? manual?.brokerServer ?? defaultServerSpec.server;
    const managerGroup =
      ov?.managerGroup ??
      manual?.managerGroup ??
      (acct.phase === "funded"
        ? defaultServerSpec.defaultGroups[2] ?? defaultServerSpec.defaultGroups[0]!
        : acct.phase === "phase-2"
          ? defaultServerSpec.defaultGroups[1] ?? defaultServerSpec.defaultGroups[0]!
          : defaultServerSpec.defaultGroups[0]!);

    const riskEngineBound =
      ov?.riskEngineBound ??
      (status === "ready"
        ? true
        : failureCode !== "RISK_HOOK_UNBOUND" &&
          failureCode !== "GROUP_QUOTA_FULL" &&
          failureCode !== "BRIDGE_AUTH_TIMEOUT" &&
          status !== "in_progress");

    const smtpStatus: "delivered" | "bounced" | "pending" =
      ov?.smtpStatus ??
      (status === "ready"
        ? "delivered"
        : failureCode === "SMTP_BOUNCE"
          ? "bounced"
          : "pending");

    const tradeEnabled = ov?.tradeEnabled ?? status === "ready";

    const elapsedSeconds =
      status === "ready"
        ? 38 + (seed % 115)
        : status === "failed"
          ? 960 + (seed % 2100) // >15m SLA breach
          : status === "held"
            ? 1450 + (seed % 3600)
            : idx === 2
              ? 1080 + (seed % 400) // stuck in_progress >15m
              : 180 + (seed % 420);

    const slaBreached = status !== "ready" && elapsedSeconds > 900;

    const failureDetail = failureCode ? FAILURE_CODE_META[failureCode].description : null;
    const baseMs = nowMs - elapsedSeconds * 1000;

    const brokerFailed =
      failureCode === "GROUP_QUOTA_FULL" || failureCode === "BRIDGE_AUTH_TIMEOUT";
    const riskFailed = failureCode === "RISK_HOOK_UNBOUND";
    const smtpFailed = failureCode === "SMTP_BOUNCE";
    const complianceHeld = failureCode === "COMPLIANCE_HOLD";

    const stages: ProvisioningStage[] = [
      {
        key: "order_verified",
        label: "Order & Entitlement Verified",
        detail: manual
          ? `Manual provisioning (${manual.origin}) approved`
          : "Checkout settled & PSP webhook HMAC verified",
        state: "done",
        timestamp: formatShortTime(baseMs),
      },
      {
        key: "compliance_gate",
        label: "Compliance & Sanctions Gate",
        detail: complianceHeld
          ? "Paused — KYC & source-of-funds clearance required before release"
          : ov?.holdReleasedAt
            ? `Hold cleared by compliance desk (${formatShortTime(Date.parse(ov.holdReleasedAt))})`
            : "Passed OFAC, blacklist & $400K capital allocation checks",
        state: complianceHeld ? "held" : "done",
        timestamp: formatShortTime(baseMs + 14_000),
      },
      {
        key: "broker_created",
        label: "Broker Login & Group Created",
        detail: brokerFailed
          ? `${FAILURE_CODE_META[failureCode!].label} on ${server} (${managerGroup})`
          : complianceHeld
            ? "Waiting for compliance hold clearance"
            : `Login ${acct.login} active on ${server} · ${managerGroup}`,
        state: brokerFailed
          ? "failed"
          : complianceHeld
            ? "pending"
            : "done",
        timestamp: brokerFailed || !complianceHeld ? formatShortTime(baseMs + 36_000) : "—",
      },
      {
        key: "risk_bound",
        label: "Risk Engine & Drawdown Hook",
        detail: riskFailed
          ? "Drawdown webhook registration failed — account locked read-only"
          : riskEngineBound
            ? `Daily & max drawdown monitor attached (${acct.leverage})`
            : brokerFailed || complianceHeld
              ? "Blocked pending broker login creation"
              : "Awaiting Risk Engine acknowledgement…",
        state: riskFailed
          ? "failed"
          : riskEngineBound
            ? "done"
            : brokerFailed || complianceHeld
              ? "pending"
              : "in_progress",
        timestamp: riskEngineBound || riskFailed ? formatShortTime(baseMs + 52_000) : "—",
      },
      {
        key: "credentials_sent",
        label: "Credentials Dispatched",
        detail: smtpFailed
          ? `SMTP delivery bounced${ov?.emailOverride ? ` (override: ${ov.emailOverride})` : ""}`
          : smtpStatus === "delivered"
            ? ov?.rotatedAt
              ? `Rotated passwords encrypted & dispatched (${formatShortTime(Date.parse(ov.rotatedAt))})`
              : `Encrypted credentials delivered via SMTP${ov?.emailOverride ? ` to ${ov.emailOverride}` : ""}`
            : brokerFailed || complianceHeld || riskFailed
              ? "Blocked pending upstream pipeline stages"
              : "Queued for SMTP delivery & Trader Portal inbox…",
        state: smtpFailed
          ? "failed"
          : smtpStatus === "delivered"
            ? "done"
            : status === "in_progress"
              ? "in_progress"
              : "pending",
        timestamp: smtpStatus === "delivered" || smtpFailed ? formatShortTime(baseMs + 72_000) : "—",
      },
      {
        key: "activated",
        label: "Activated & Trade-Enabled",
        detail:
          status === "ready"
            ? tradeEnabled
              ? "Live trading enabled & visible in Trader Portal"
              : "Provisioned — trading temporarily locked (read-only)"
            : "Pending upstream completion before enabling trading",
        state: status === "ready" ? "done" : "pending",
        timestamp: status === "ready" ? formatShortTime(baseMs + elapsedSeconds * 1000) : "—",
      },
    ];

    const seedLogs: ProvisioningLogEntry[] = [
      {
        id: `${acct.id}-log-1`,
        accountId: acct.id,
        at: new Date(baseMs).toISOString(),
        actor: "Provisioning Orchestrator",
        action: "order.verified",
        detail: `Verified ${acct.login} (${acct.platform} · $${acct.balance.toLocaleString()}).`,
        level: "info",
      },
    ];

    if (failureCode) {
      seedLogs.unshift({
        id: `${acct.id}-log-err`,
        accountId: acct.id,
        at: new Date(baseMs + 38_000).toISOString(),
        actor: failureCode === "COMPLIANCE_HOLD" ? "Compliance Gate" : "Bridge Dispatcher",
        action: failureCode.toLowerCase(),
        detail: `${FAILURE_CODE_META[failureCode].label}: ${FAILURE_CODE_META[failureCode].description}`,
        level: failureCode === "SMTP_BOUNCE" ? "warning" : "error",
      });
    } else if (status === "ready") {
      seedLogs.unshift({
        id: `${acct.id}-log-ok`,
        accountId: acct.id,
        at: new Date(baseMs + elapsedSeconds * 1000).toISOString(),
        actor: "Bridge Dispatcher",
        action: "provisioning.activated",
        detail: `Account activated on ${server} (${managerGroup}) in ${elapsedSeconds}s.`,
        level: "info",
      });
    }

    const revealedPassword =
      ov?.rotatedPasswordPreview ??
      manual?.credentials.masterPassword ??
      buildDeterministicPassword(acct.id, ov?.rotatedAt ?? "v1");

    const triggerType: ProvisioningTriggerType = manual
      ? "Manual Desk"
      : acct.phase === "funded"
        ? idx % 3 === 0
          ? "Scaling Top-Up"
          : "Funded Promotion"
        : acct.phase === "phase-2"
          ? "Phase-2 Promotion"
          : idx % 5 === 0
            ? "Account Reset"
            : "Initial Purchase";

    const promotedFromLogin =
      triggerType === "Phase-2 Promotion" || triggerType === "Funded Promotion"
        ? `${acct.platform}-${680000 + (seed % 9500)}`
        : null;

    const baseSpecDrift: BrokerSpecDrift | null =
      !manual && idx === 3
        ? {
            hasDrift: true,
            field: "Leverage",
            expected: "1:30",
            actual: acct.leverage === "1:30" ? "1:100" : acct.leverage,
          }
        : !manual && idx === 7
          ? {
              hasDrift: true,
              field: "Swap-Free Flag",
              expected: "Enabled (Islamic)",
              actual: "Standard (Swaps On)",
            }
          : null;

    const specDrift: BrokerSpecDrift | null =
      ov?.specDriftResolved ? null : baseSpecDrift;

    const retriedCount = ov?.retriedCount ?? (failureCode ? (idx === 1 ? maxAutoRetries : 1) : 0);
    const isDeadLetter = status === "failed" && retriedCount >= maxAutoRetries;

    return {
      account: acct,
      status,
      failureCode,
      failureDetail,
      server,
      managerGroup,
      originLabel: manual ? `Manual · ${manual.origin}` : "Automated Checkout",
      riskEngineBound,
      smtpStatus,
      tradeEnabled,
      elapsedSeconds,
      slaBreached,
      retriedCount,
      rotatedAt: ov?.rotatedAt ?? null,
      emailOverride: ov?.emailOverride ?? null,
      maskedPassword: "••••••••••••",
      revealedPassword,
      triggerType,
      promotedFromLogin,
      specDrift,
      isDeadLetter,
      stages,
      logs: [...(ov?.logs ?? []), ...seedLogs],
    };
  });
}

export interface ProvisioningMetrics {
  total: number;
  ready: number;
  inProgress: number;
  failed: number;
  held: number;
  slaBreachCount: number;
  riskUnboundCount: number;
  smtpBounceCount: number;
  avgProvisioningSec: number;
  p95ProvisioningSec: number;
  successRatePct: number;
  pendingOrdersCount: number;
  deadLetterCount: number;
  specDriftCount: number;
  warmPoolReadyTotal: number;
  warmPoolLowBucketsCount: number;
}

export function computeProvisioningMetrics(
  rows: readonly ProvisioningAccountRow[],
  pendingOrdersCount = 0,
  warmPools: readonly WarmPoolBucket[] = DEFAULT_WARM_POOL_BUCKETS,
): ProvisioningMetrics {
  let ready = 0;
  let inProgress = 0;
  let failed = 0;
  let held = 0;
  let slaBreachCount = 0;
  let riskUnboundCount = 0;
  let smtpBounceCount = 0;
  let deadLetterCount = 0;
  let specDriftCount = 0;
  const readyDurations: number[] = [];

  for (const r of rows) {
    if (r.status === "ready") {
      ready += 1;
      readyDurations.push(r.elapsedSeconds);
    } else if (r.status === "in_progress") {
      inProgress += 1;
    } else if (r.status === "failed") {
      failed += 1;
    } else if (r.status === "held") {
      held += 1;
    }
    if (r.slaBreached) slaBreachCount += 1;
    if (!r.riskEngineBound) riskUnboundCount += 1;
    if (r.smtpStatus === "bounced") smtpBounceCount += 1;
    if (r.isDeadLetter) deadLetterCount += 1;
    if (r.specDrift?.hasDrift) specDriftCount += 1;
  }

  let warmPoolReadyTotal = 0;
  let warmPoolLowBucketsCount = 0;
  for (const b of warmPools) {
    warmPoolReadyTotal += b.readyCount;
    if (b.readyCount <= b.lowWaterMark) warmPoolLowBucketsCount += 1;
  }

  readyDurations.sort((a, b) => a - b);
  const avgProvisioningSec =
    readyDurations.length > 0
      ? Math.round(readyDurations.reduce((a, b) => a + b, 0) / readyDurations.length)
      : 0;
  const p95Idx =
    readyDurations.length > 0
      ? Math.min(readyDurations.length - 1, Math.floor(readyDurations.length * 0.95))
      : 0;
  const p95ProvisioningSec = readyDurations.length > 0 ? readyDurations[p95Idx]! : 0;

  const successRatePct =
    rows.length > 0 ? Number(((ready / rows.length) * 100).toFixed(1)) : 100;

  return {
    total: rows.length,
    ready,
    inProgress,
    failed,
    held,
    slaBreachCount,
    riskUnboundCount,
    smtpBounceCount,
    avgProvisioningSec,
    p95ProvisioningSec,
    successRatePct,
    pendingOrdersCount,
    deadLetterCount,
    specDriftCount,
    warmPoolReadyTotal,
    warmPoolLowBucketsCount,
  };
}

export interface ServerPoolHealth {
  server: string;
  platform: "MT5" | "MT4" | "DXTrade";
  region: string;
  status: "online" | "degraded";
  latencyMs: number;
  accountsUsed: number;
  maxAccounts: number;
  utilizationPct: number;
  failedCount: number;
  inProgressCount: number;
  defaultGroups: string[];
  routingMode?: string;
  lpProvider?: string;
  draining?: boolean;
}

export function computeServerPoolHealth(
  rows: readonly ProvisioningAccountRow[],
  liveServers?: readonly BridgeServerLike[],
): ServerPoolHealth[] {
  const baseList: ServerPoolHealth[] = PROVISIONING_SERVERS.map((spec) => {
    const matched = rows.filter((r) => r.server === spec.server);
    const failedCount = matched.filter((r) => r.status === "failed").length;
    const inProgressCount = matched.filter((r) => r.status === "in_progress").length;
    const liveMatch = liveServers?.find(
      (ls) =>
        ls.name.toLowerCase() === spec.server.toLowerCase() ||
        ls.platform.toLowerCase() === spec.platform.toLowerCase(),
    );
    const accountsUsed = spec.baseAccountsUsed + matched.length;
    const maxAccounts = liveMatch?.maxAccounts && liveMatch.maxAccounts > accountsUsed
      ? liveMatch.maxAccounts
      : spec.maxAccounts;
    const utilizationPct = Math.min(
      100,
      Math.round((accountsUsed / maxAccounts) * 100),
    );
    return {
      server: spec.server,
      platform: spec.platform,
      region: liveMatch?.region ?? spec.region,
      status:
        liveMatch?.status === "degraded" || liveMatch?.status === "offline"
          ? "degraded"
          : spec.status,
      latencyMs: liveMatch?.latencyMs ?? spec.latencyMs,
      accountsUsed,
      maxAccounts,
      utilizationPct,
      failedCount,
      inProgressCount,
      defaultGroups: spec.defaultGroups,
      routingMode: liveMatch?.routingMode,
      lpProvider: liveMatch?.lpProvider,
      draining: liveMatch?.draining,
    };
  });

  if (liveServers && liveServers.length > 0) {
    const seen = new Set(baseList.map((b) => b.server.toLowerCase()));
    for (const ls of liveServers) {
      if (seen.has(ls.name.toLowerCase())) continue;
      if (ls.platform !== "MT5" && ls.platform !== "MT4" && ls.platform !== "DXTrade") continue;
      const matched = rows.filter((r) => r.server === ls.name);
      baseList.push({
        server: ls.name,
        platform: ls.platform,
        region: ls.region,
        status: ls.status === "online" ? "online" : "degraded",
        latencyMs: ls.latencyMs,
        accountsUsed: ls.accounts + matched.length,
        maxAccounts: ls.maxAccounts,
        utilizationPct: ls.maxAccounts > 0
          ? Math.min(100, Math.round(((ls.accounts + matched.length) / ls.maxAccounts) * 100))
          : 0,
        failedCount: matched.filter((r) => r.status === "failed").length,
        inProgressCount: matched.filter((r) => r.status === "in_progress").length,
        defaultGroups: [`demo\\eval-${ls.platform.toLowerCase()}-raw`],
        routingMode: ls.routingMode,
        lpProvider: ls.lpProvider,
        draining: ls.draining,
      });
    }
  }

  return baseList;
}

export type ProvisioningQueueTab =
  | "all"
  | "failed"
  | "dlq"
  | "spec_drift"
  | "sla_breach"
  | "held"
  | "in_progress"
  | "ready";

export type ProvisioningSortKey = "urgency" | "sla-desc" | "balance-desc" | "login-asc";

export interface ProvisioningFilterState {
  tab: ProvisioningQueueTab;
  platform: "all" | "MT5" | "MT4" | "DXTrade";
  server: "all" | string;
  phase: "all" | "phase-1" | "phase-2" | "funded";
  trigger?: "all" | ProvisioningTriggerType;
  query: string;
  sortBy: ProvisioningSortKey;
}

export function filterAndSortProvisioningRows(
  rows: readonly ProvisioningAccountRow[],
  filter: ProvisioningFilterState,
): ProvisioningAccountRow[] {
  const q = filter.query.trim().toLowerCase();

  const filtered = rows.filter((r) => {
    if (filter.tab === "failed" && r.status !== "failed") return false;
    if (filter.tab === "dlq" && !r.isDeadLetter) return false;
    if (filter.tab === "spec_drift" && !r.specDrift?.hasDrift) return false;
    if (filter.tab === "sla_breach" && !r.slaBreached) return false;
    if (filter.tab === "held" && r.status !== "held") return false;
    if (filter.tab === "in_progress" && r.status !== "in_progress") return false;
    if (filter.tab === "ready" && r.status !== "ready") return false;

    if (filter.platform !== "all" && r.account.platform !== filter.platform) return false;
    if (filter.server !== "all" && r.server !== filter.server) return false;
    if (filter.phase !== "all" && r.account.phase !== filter.phase) return false;
    if (filter.trigger && filter.trigger !== "all" && r.triggerType !== filter.trigger) return false;

    if (q) {
      const hay = [
        r.account.login,
        r.account.traderName,
        r.server,
        r.managerGroup,
        r.failureCode ?? "",
        r.originLabel,
        r.triggerType,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  const urgencyRank = (r: ProvisioningAccountRow): number => {
    if (r.status === "failed") return 4;
    if (r.status === "held") return 3;
    if (r.status === "in_progress" && r.slaBreached) return 2;
    if (r.status === "in_progress") return 1;
    return 0;
  };

  return [...filtered].sort((a, b) => {
    if (filter.sortBy === "sla-desc") return b.elapsedSeconds - a.elapsedSeconds;
    if (filter.sortBy === "balance-desc") return b.account.balance - a.account.balance;
    if (filter.sortBy === "login-asc") return a.account.login.localeCompare(b.account.login);
    const diff = urgencyRank(b) - urgencyRank(a);
    if (diff !== 0) return diff;
    return b.elapsedSeconds - a.elapsedSeconds;
  });
}

/* -------------------------------------------------------------------------- */
/* Strict Input Validators                                                    */
/* -------------------------------------------------------------------------- */

export function validatePasswordRotationInput(reason: string): string | null {
  if (reason.trim().length < 5) {
    return "Provide a security/support rationale for rotating trading passwords (min 5 chars).";
  }
  return null;
}

export function validateServerReassignInput(input: {
  currentServer: string;
  currentGroup: string;
  targetServer: string;
  targetGroup: string;
  reason: string;
}): string | null {
  if (!input.targetServer.trim() || !input.targetGroup.trim()) {
    return "Select both a destination broker server and manager group.";
  }
  if (
    input.targetServer === input.currentServer &&
    input.targetGroup === input.currentGroup
  ) {
    return "Choose a different server or manager group to perform a failover.";
  }
  if (input.reason.trim().length < 5) {
    return "Provide an operational rationale for server/group reassignment (min 5 chars).";
  }
  return null;
}

export function validateHoldReleaseInput(note: string): string | null {
  if (note.trim().length < 5) {
    return "Provide a compliance clearance note before releasing hold (min 5 chars).";
  }
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmailOverrideInput(email: string): string | null {
  const clean = email.trim();
  if (!clean) return null;
  if (!EMAIL_RE.test(clean)) {
    return "Enter a valid email address for credential delivery override.";
  }
  return null;
}

export function validateMarkFailedInput(detail: string): string | null {
  if (detail.trim().length < 5) {
    return "Provide incident or quarantine details (at least 5 characters).";
  }
  return null;
}

export function buildCredentialsCardText(row: ProvisioningAccountRow): string {
  const lines = [
    "================================================================",
    "TRADING ACCOUNT ACCESS CREDENTIALS",
    "================================================================",
    `Trader:              ${row.account.traderName}`,
    `Platform:            ${row.account.platform}`,
    `Server:              ${row.server}`,
    `Manager Group:       ${row.managerGroup}`,
    `Login ID:            ${row.account.login}`,
    `Master Password:     ${row.revealedPassword}`,
    `Initial Balance:     $${row.account.balance.toLocaleString()} ${row.account.currency}`,
    `Leverage:            ${row.account.leverage}`,
    `Phase:               ${row.account.phase}`,
    `Trigger:             ${row.triggerType}`,
    `Risk Engine Hook:    ${row.riskEngineBound ? "ATTACHED" : "PENDING"}`,
    `Trading Execution:   ${row.tradeEnabled ? "LIVE" : "READ-ONLY"}`,
    "================================================================",
    "Do not share these credentials. Change password on first login.",
  ];
  return lines.join("\n");
}

export function buildProvisioningDiagnosticReport(row: ProvisioningAccountRow): string {
  const lines = [
    "================================================================",
    "ACCOUNT PROVISIONING & BRIDGE DIAGNOSTIC REPORT",
    "================================================================",
    `Account ID:          ${row.account.id}`,
    `Broker Login:        ${row.account.login}`,
    `Trader:              ${row.account.traderName}`,
    `Platform / Server:   ${row.account.platform} / ${row.server}`,
    `Manager Group:       ${row.managerGroup}`,
    `Origin:              ${row.originLabel}`,
    `Pipeline Status:     ${row.status.toUpperCase()}`,
    `Failure Code:        ${row.failureCode ?? "NONE"}`,
    `Risk Engine Bound:   ${row.riskEngineBound ? "YES" : "NO"}`,
    `SMTP Status:         ${row.smtpStatus.toUpperCase()}`,
    `Trade Enabled:       ${row.tradeEnabled ? "LIVE" : "READ-ONLY LOCKED"}`,
    `Elapsed / SLA:       ${row.elapsedSeconds}s (${row.slaBreached ? "SLA BREACHED >15m" : "OK"})`,
    `Retries:             ${row.retriedCount}`,
    "",
    "PIPELINE STAGES",
    ...row.stages.map(
      (s, i) => `  ${i + 1}. [${s.state.toUpperCase()}] ${s.label} (${s.timestamp}) — ${s.detail}`,
    ),
    "",
    "BRIDGE TRACE LOGS",
    ...row.logs.map(
      (l) => `  [${l.level.toUpperCase()}] ${l.at} | ${l.actor} | ${l.action} — ${l.detail}`,
    ),
    "================================================================",
  ];
  return lines.join("\n");
}
