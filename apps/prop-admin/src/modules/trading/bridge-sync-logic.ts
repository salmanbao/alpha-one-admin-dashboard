/**
 * Pure Domain Logic for the Bridge Reconciliation & Drift Control Desk
 * (`?view=bridge-sync-log`).
 *
 * Zero React, DOM, or runtime store imports — directly testable via `bun test`.
 *
 * Encodes institutional prop-firm bridge sync & reconciliation ops:
 * - Failure taxonomy & remediation hints (SOCKET_RESET, BATCH_TIMEOUT,
 *   EQUITY_DRIFT, AUTH_EXPIRED, NODE_OFFLINE)
 * - Side-by-side Broker vs. PFaaS Ledger Diff (balance, equity, positions)
 * - Per-server watermark & staleness health rollup
 * - P95 latency, success rate, and unresolved drift metrics
 * - Sync cadence, drift alert threshold, retry cap, and risk-eval pause policy
 */

import type {
  BridgeServer,
  BridgeSyncRun,
} from "@/modules/trading/pages/bridge-infrastructure-pages";

export type SyncFailureCode =
  | "SOCKET_RESET"
  | "BATCH_TIMEOUT"
  | "EQUITY_DRIFT"
  | "AUTH_EXPIRED"
  | "NODE_OFFLINE"
  | "NONE";

export interface SyncPolicyConfig {
  pollIntervalSec: number;
  driftAlertThresholdUsd: number;
  maxAutoRetries: number;
  pauseRiskEvalOnStale: boolean;
  staleThresholdSec: number;
}

export interface SyncRunMetaOverride {
  retryCount?: number;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  acknowledgeReason?: string;
}

export interface SyncRunLedgerDiff {
  brokerBalanceUsd: number;
  platformBalanceUsd: number;
  brokerEquityUsd: number;
  platformEquityUsd: number;
  brokerPositions: number;
  platformPositions: number;
  equityDriftUsd: number;
  severity: "matched" | "minor" | "critical";
}

export interface EnrichedSyncRun extends BridgeSyncRun {
  failureCode: SyncFailureCode;
  remediationHint: string;
  retryCount: number;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  acknowledgeReason: string | null;
  ledgerDiff: SyncRunLedgerDiff;
  exceedsDriftThreshold: boolean;
  serverStatus: "online" | "degraded" | "offline";
}

export interface ServerSyncHealthSummary {
  serverId: string;
  serverName: string;
  platform: BridgeServer["platform"];
  serverStatus: BridgeServer["status"];
  totalRuns: number;
  completedRuns: number;
  failedOrPartialRuns: number;
  successRatePct: number;
  unresolvedDriftUsd: number;
  p95LatencyMs: number;
  lastSyncAt: string | null;
  health: "healthy" | "warning" | "critical";
}

export interface SyncLogMetrics {
  totalRuns: number;
  completedCount: number;
  partialCount: number;
  failedCount: number;
  successRatePct: number;
  unresolvedDriftUsd: number;
  p95LatencyMs: number;
  unhealthyServerCount: number;
  alertRunCount: number;
}

export interface BridgeSyncAuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  severity: "info" | "warning" | "critical";
  summary: string;
  reason?: string;
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function computeP95(values: number[]): number {
  const valid = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (valid.length === 0) return 0;
  const idx = Math.min(valid.length - 1, Math.floor(valid.length * 0.95));
  return Math.round(valid[idx]!);
}

export function createDefaultSyncPolicy(): SyncPolicyConfig {
  return {
    pollIntervalSec: 15,
    driftAlertThresholdUsd: 50,
    maxAutoRetries: 3,
    pauseRiskEvalOnStale: true,
    staleThresholdSec: 90,
  };
}

export function classifySyncFailure(run: BridgeSyncRun): {
  code: SyncFailureCode;
  hint: string;
} {
  const d = run.detail.toLowerCase();
  const absDrift = Math.abs(run.equityDriftUsd ?? 0);

  if (run.status === "completed" && absDrift === 0) {
    return {
      code: "NONE",
      hint: "Broker and PFaaS ledgers are fully reconciled.",
    };
  }
  if (d.includes("offline") || d.includes("unreachable") || d.includes("refused")) {
    return {
      code: "NODE_OFFLINE",
      hint: "Bridge node is offline. Check Server Catalog health or trigger emergency failover.",
    };
  }
  if (d.includes("auth") || d.includes("token") || d.includes("401")) {
    return {
      code: "AUTH_EXPIRED",
      hint: "Bridge API credentials expired. Rotate API key in Server Catalog → Ops.",
    };
  }
  if (d.includes("socket") || d.includes("reset") || d.includes("fix gateway")) {
    return {
      code: "SOCKET_RESET",
      hint: "Transient FIX/socket drop during rollover. Replay batch to pull missed deals.",
    };
  }
  if (d.includes("timed out") || d.includes("timeout")) {
    return {
      code: "BATCH_TIMEOUT",
      hint: "Partial batch exceeded RPC timeout. Replay to backfill remaining rows.",
    };
  }
  if (absDrift > 0) {
    return {
      code: "EQUITY_DRIFT",
      hint: "Equity variance detected between broker and PFaaS ledger. Replay or acknowledge with reason.",
    };
  }
  return {
    code: "NONE",
    hint: "Inspect diagnostics detail and replay if mismatch persists.",
  };
}

export function buildEnrichedSyncRuns(
  runs: BridgeSyncRun[],
  servers: BridgeServer[],
  metaById: Record<string, SyncRunMetaOverride | undefined>,
  policy: SyncPolicyConfig,
): EnrichedSyncRun[] {
  const serverByName = new Map<string, BridgeServer>();
  for (const s of servers) serverByName.set(s.name, s);

  return runs.map((run) => {
    const hash = stableHash(run.id);
    const server = serverByName.get(run.server);
    const meta = metaById[run.id];
    const classification = classifySyncFailure(run);

    const equityDriftUsd = Number((run.equityDriftUsd ?? 0).toFixed(2));
    const baseBalance = 100_000 + (hash % 5) * 25_000;
    const brokerBalanceUsd = baseBalance;
    const platformBalanceUsd = Number(
      (baseBalance - (run.status === "failed" ? equityDriftUsd * 0.4 : 0)).toFixed(2),
    );
    const brokerEquityUsd = Number((baseBalance + ((hash % 9) - 3) * 420).toFixed(2));
    const platformEquityUsd = Number((brokerEquityUsd - equityDriftUsd).toFixed(2));
    const brokerPositions = Math.max(0, run.rows > 0 ? Math.min(24, run.rows % 18) : 0);
    const platformPositions =
      run.status === "partial"
        ? Math.max(0, brokerPositions - 2)
        : run.status === "failed"
          ? 0
          : brokerPositions;

    const absDrift = Math.abs(equityDriftUsd);
    const severity: SyncRunLedgerDiff["severity"] =
      absDrift === 0
        ? "matched"
        : absDrift >= policy.driftAlertThresholdUsd
          ? "critical"
          : "minor";

    const exceedsDriftThreshold =
      absDrift >= policy.driftAlertThresholdUsd && !meta?.acknowledgedAt;

    return {
      ...run,
      failureCode: classification.code,
      remediationHint: classification.hint,
      retryCount: meta?.retryCount ?? (run.status === "completed" ? 0 : 1),
      acknowledgedAt: meta?.acknowledgedAt ?? null,
      acknowledgedBy: meta?.acknowledgedBy ?? null,
      acknowledgeReason: meta?.acknowledgeReason ?? null,
      ledgerDiff: {
        brokerBalanceUsd,
        platformBalanceUsd,
        brokerEquityUsd,
        platformEquityUsd,
        brokerPositions,
        platformPositions,
        equityDriftUsd,
        severity,
      },
      exceedsDriftThreshold,
      serverStatus: server?.status ?? "online",
    };
  });
}

export function computeServerSyncHealth(
  servers: BridgeServer[],
  runs: EnrichedSyncRun[],
): ServerSyncHealthSummary[] {
  return servers.map((server) => {
    const serverRuns = runs.filter((r) => r.server === server.name);
    const totalRuns = serverRuns.length;
    const completedRuns = serverRuns.filter((r) => r.status === "completed").length;
    const failedOrPartialRuns = totalRuns - completedRuns;
    const successRatePct =
      totalRuns > 0 ? Math.round((completedRuns / totalRuns) * 1000) / 10 : 100;

    const unresolvedDriftUsd = Number(
      serverRuns
        .filter((r) => !r.acknowledgedAt)
        .reduce((sum, r) => sum + Math.abs(r.equityDriftUsd ?? 0), 0)
        .toFixed(2),
    );
    const p95LatencyMs = computeP95(serverRuns.map((r) => r.latencyMs));
    const lastSyncAt =
      serverRuns.length > 0
        ? [...serverRuns].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]!.at
        : null;

    const health: ServerSyncHealthSummary["health"] =
      server.status === "offline" ||
      serverRuns.some((r) => r.status === "failed" && !r.acknowledgedAt)
        ? "critical"
        : server.status === "degraded" || failedOrPartialRuns > 0 || unresolvedDriftUsd > 0
          ? "warning"
          : "healthy";

    return {
      serverId: server.id,
      serverName: server.name,
      platform: server.platform,
      serverStatus: server.status,
      totalRuns,
      completedRuns,
      failedOrPartialRuns,
      successRatePct,
      unresolvedDriftUsd,
      p95LatencyMs,
      lastSyncAt,
      health,
    };
  });
}

export function computeSyncLogMetrics(
  runs: EnrichedSyncRun[],
  serverHealth: ServerSyncHealthSummary[],
): SyncLogMetrics {
  const totalRuns = runs.length;
  const completedCount = runs.filter((r) => r.status === "completed").length;
  const partialCount = runs.filter((r) => r.status === "partial").length;
  const failedCount = runs.filter((r) => r.status === "failed").length;
  const successRatePct =
    totalRuns > 0 ? Math.round((completedCount / totalRuns) * 1000) / 10 : 100;
  const unresolvedDriftUsd = Number(
    runs
      .filter((r) => !r.acknowledgedAt)
      .reduce((sum, r) => sum + Math.abs(r.equityDriftUsd ?? 0), 0)
      .toFixed(2),
  );
  const p95LatencyMs = computeP95(runs.map((r) => r.latencyMs));
  const unhealthyServerCount = serverHealth.filter((s) => s.health !== "healthy").length;
  const alertRunCount = runs.filter(
    (r) => (r.status !== "completed" || r.exceedsDriftThreshold) && !r.acknowledgedAt,
  ).length;

  return {
    totalRuns,
    completedCount,
    partialCount,
    failedCount,
    successRatePct,
    unresolvedDriftUsd,
    p95LatencyMs,
    unhealthyServerCount,
    alertRunCount,
  };
}

export function filterSyncRuns(
  runs: EnrichedSyncRun[],
  filters: {
    search: string;
    status: string;
    server: string;
    type: string;
    driftOnly: boolean;
  },
): EnrichedSyncRun[] {
  const q = filters.search.trim().toLowerCase();
  return runs.filter((r) => {
    if (filters.status !== "all" && r.status !== filters.status) return false;
    if (filters.server !== "all" && r.server !== filters.server) return false;
    if (filters.type !== "all" && r.type !== filters.type) return false;
    if (filters.driftOnly && Math.abs(r.equityDriftUsd ?? 0) === 0) return false;
    if (q) {
      return `${r.id} ${r.server} ${r.account} ${r.type} ${r.failureCode} ${r.detail}`
        .toLowerCase()
        .includes(q);
    }
    return true;
  });
}

export function validateSyncPolicyInput(policy: SyncPolicyConfig): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!Number.isFinite(policy.pollIntervalSec) || policy.pollIntervalSec < 5 || policy.pollIntervalSec > 300) {
    errors.push("Poll interval must be between 5 and 300 seconds.");
  }
  if (!Number.isFinite(policy.driftAlertThresholdUsd) || policy.driftAlertThresholdUsd < 1) {
    errors.push("Drift alert threshold must be at least $1.");
  }
  if (!Number.isFinite(policy.maxAutoRetries) || policy.maxAutoRetries < 0 || policy.maxAutoRetries > 10) {
    errors.push("Max auto-retries must be between 0 and 10.");
  }
  if (!Number.isFinite(policy.staleThresholdSec) || policy.staleThresholdSec < 15 || policy.staleThresholdSec > 3600) {
    errors.push("Stale sync threshold must be between 15 and 3600 seconds.");
  }
  return { valid: errors.length === 0, errors };
}

export function validateAcknowledgeReason(reason: string): {
  valid: boolean;
  error: string | null;
} {
  if (reason.trim().length < 5) {
    return {
      valid: false,
      error: "Provide an audit reason (minimum 5 characters) to acknowledge drift.",
    };
  }
  return { valid: true, error: null };
}

export interface BridgeSyncCsvRow {
  id: string;
  at: string;
  type: string;
  server: string;
  account: string;
  status: string;
  failureCode: string;
  latencyMs: number;
  rows: number;
  equityDriftUsd: number;
  retryCount: number;
  acknowledged: string;
  detail: string;
}

export function buildBridgeSyncCsvRows(runs: EnrichedSyncRun[]): BridgeSyncCsvRow[] {
  return runs.map((r) => ({
    id: r.id,
    at: r.at,
    type: r.type,
    server: r.server,
    account: r.account,
    status: r.status,
    failureCode: r.failureCode,
    latencyMs: r.latencyMs,
    rows: r.rows,
    equityDriftUsd: r.equityDriftUsd ?? 0,
    retryCount: r.retryCount,
    acknowledged: r.acknowledgedAt ? `Yes (${r.acknowledgedBy ?? "ops"})` : "No",
    detail: r.detail,
  }));
}
