import test from "node:test";
import assert from "node:assert/strict";
import type {
  BridgeServer,
  BridgeSyncRun,
} from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  buildBridgeSyncCsvRows,
  buildEnrichedSyncRuns,
  classifySyncFailure,
  computeServerSyncHealth,
  computeSyncLogMetrics,
  createDefaultSyncPolicy,
  filterSyncRuns,
  validateAcknowledgeReason,
  validateSyncPolicyInput,
} from "@/modules/trading/bridge-sync-logic";

const SERVERS: BridgeServer[] = [
  {
    id: "s-1",
    name: "Terra-LD4-01",
    platform: "MT5",
    region: "LD4",
    endpoint: "ld4:443",
    status: "online",
    latencyMs: 12,
    accounts: 400,
    maxAccounts: 1000,
    routingMode: "Hybrid Threshold",
    spreadMarkupPips: 0.2,
    lpProvider: "LMAX",
  },
  {
    id: "s-2",
    name: "DX-Cloud-EU",
    platform: "DXTrade",
    region: "FR2",
    endpoint: "fr2:8443",
    status: "degraded",
    latencyMs: 88,
    accounts: 90,
    maxAccounts: 500,
    routingMode: "A-Book (STP)",
    spreadMarkupPips: 0.1,
    lpProvider: "Cboe",
  },
];

const RUNS: BridgeSyncRun[] = [
  {
    id: "sync-1",
    at: "2026-12-30T10:00:00.000Z",
    type: "POSITION_SYNC",
    server: "Terra-LD4-01",
    account: "MT5-100001",
    status: "completed",
    latencyMs: 24,
    rows: 120,
    detail: "Matched cleanly",
    equityDriftUsd: 0,
  },
  {
    id: "sync-2",
    at: "2026-12-30T10:05:00.000Z",
    type: "HISTORY_SYNC",
    server: "DX-Cloud-EU",
    account: "DX-100003",
    status: "failed",
    latencyMs: 0,
    rows: 0,
    detail: "FIX gateway socket reset during rollover",
    equityDriftUsd: -400,
  },
  {
    id: "sync-3",
    at: "2026-12-30T10:10:00.000Z",
    type: "EQUITY_SYNC",
    server: "DX-Cloud-EU",
    account: "DX-100009",
    status: "partial",
    latencyMs: 220,
    rows: 40,
    detail: "Batch timed out waiting for deals",
    equityDriftUsd: 75,
  },
];

test("classifySyncFailure identifies socket, timeout, offline, drift, and clean runs", () => {
  assert.equal(classifySyncFailure(RUNS[0]!).code, "NONE");
  assert.equal(classifySyncFailure(RUNS[1]!).code, "SOCKET_RESET");
  assert.equal(classifySyncFailure(RUNS[2]!).code, "BATCH_TIMEOUT");
  assert.equal(
    classifySyncFailure({ ...RUNS[1]!, detail: "Node offline — refused" }).code,
    "NODE_OFFLINE",
  );
  assert.equal(
    classifySyncFailure({ ...RUNS[0]!, status: "partial", detail: "Variance", equityDriftUsd: 25 }).code,
    "EQUITY_DRIFT",
  );
});

test("buildEnrichedSyncRuns, computeServerSyncHealth, and metrics exclude acknowledged drift", () => {
  const policy = createDefaultSyncPolicy();
  const enriched = buildEnrichedSyncRuns(
    RUNS,
    SERVERS,
    {
      "sync-2": {
        retryCount: 2,
        acknowledgedAt: "2026-12-30T10:30:00.000Z",
        acknowledgedBy: "ops",
        acknowledgeReason: "Verified rollover delta",
      },
    },
    policy,
  );

  const r2 = enriched.find((r) => r.id === "sync-2")!;
  assert.equal(r2.retryCount, 2);
  assert.equal(r2.exceedsDriftThreshold, false);
  assert.equal(r2.ledgerDiff.equityDriftUsd, -400);

  const health = computeServerSyncHealth(SERVERS, enriched);
  assert.equal(health.find((h) => h.serverName === "Terra-LD4-01")?.health, "healthy");
  assert.equal(health.find((h) => h.serverName === "DX-Cloud-EU")?.unresolvedDriftUsd, 75);

  const metrics = computeSyncLogMetrics(enriched, health);
  assert.equal(metrics.totalRuns, 3);
  assert.equal(metrics.unresolvedDriftUsd, 75);
  assert.equal(metrics.p95LatencyMs, 220);
  assert.equal(metrics.unhealthyServerCount, 1);
});

test("filters, validators, and CSV export builder work accurately", () => {
  const policy = createDefaultSyncPolicy();
  const enriched = buildEnrichedSyncRuns(RUNS, SERVERS, {}, policy);

  assert.equal(
    filterSyncRuns(enriched, {
      search: "socket",
      status: "failed",
      server: "DX-Cloud-EU",
      type: "HISTORY_SYNC",
      driftOnly: true,
    }).length,
    1,
  );
  assert.equal(
    filterSyncRuns(enriched, {
      search: "",
      status: "all",
      server: "all",
      type: "all",
      driftOnly: true,
    }).length,
    2,
  );

  assert.equal(validateAcknowledgeReason("ok").valid, false);
  assert.equal(validateAcknowledgeReason("Verified rollover diff").valid, true);
  assert.equal(validateSyncPolicyInput(policy).valid, true);
  assert.equal(
    validateSyncPolicyInput({ ...policy, pollIntervalSec: 1, maxAutoRetries: 99 }).valid,
    false,
  );

  const csvRows = buildBridgeSyncCsvRows(enriched);
  assert.equal(csvRows.length, 3);
  assert.equal(csvRows[1]!.failureCode, "SOCKET_RESET");
  assert.equal(csvRows[1]!.equityDriftUsd, -400);
});
