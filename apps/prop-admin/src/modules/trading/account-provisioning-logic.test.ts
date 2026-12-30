import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WARM_POOL_BUCKETS,
  buildCredentialsCardText,
  buildProvisioningDiagnosticReport,
  buildProvisioningRows,
  computeProvisioningMetrics,
  computeServerPoolHealth,
  filterAndSortProvisioningRows,
  validateEmailOverrideInput,
  validateHoldReleaseInput,
  validateMarkFailedInput,
  validatePasswordRotationInput,
  validateServerReassignInput,
  type AccountLike,
  type BridgeServerLike,
  type ManualRecordLike,
} from "./account-provisioning-logic";

const SAMPLE_ACCOUNTS: AccountLike[] = Array.from({ length: 14 }, (_, idx) => ({
  id: `acc-${idx + 1}`,
  tenantId: "t-alpha",
  traderId: `tr-${idx + 1}`,
  traderName: `Trader ${idx + 1}`,
  login: `MT5-700${String(idx + 1).padStart(2, "0")}`,
  platform: idx % 5 === 0 ? "DXTrade" : idx % 7 === 0 ? "MT4" : "MT5",
  type: idx % 3 === 0 ? "funded" : "challenge",
  phase: idx % 3 === 0 ? "funded" : idx % 2 === 0 ? "phase-2" : "phase-1",
  balance: idx % 2 === 0 ? 100_000 : 50_000,
  equity: idx % 2 === 0 ? 100_000 : 50_000,
  leverage: "1:100",
  currency: "USD",
  status: "active",
  createdAt: "2026-12-29T10:00:00.000Z",
}));

const MANUAL_RECORDS: ManualRecordLike[] = [
  {
    account: { id: "acc-1" },
    brokerServer: "MT5-NY4-02",
    managerGroup: "real\\funded-ny4-stp",
    origin: "comp-vip",
    credentials: {
      masterPassword: "Vip!Pass99",
      investorPassword: "Inv!Pass99",
      bridgeDispatchId: "BRG-VIP01",
    },
  },
];

const FIXED_NOW = Date.parse("2026-12-30T12:00:00.000Z");

test("buildProvisioningRows produces 6-stage pipeline with root-cause failures, compliance holds, and manual metadata", () => {
  const rows = buildProvisioningRows("t-alpha", SAMPLE_ACCOUNTS, MANUAL_RECORDS, {}, FIXED_NOW);
  assert.equal(rows.length, 14);
  assert.ok(rows.every((r) => r.stages.length === 6));

  const manualRow = rows.find((r) => r.account.id === "acc-1")!;
  assert.equal(manualRow.status, "ready");
  assert.equal(manualRow.server, "MT5-NY4-02");
  assert.equal(manualRow.managerGroup, "real\\funded-ny4-stp");
  assert.equal(manualRow.revealedPassword, "Vip!Pass99");
  assert.ok(manualRow.originLabel.includes("comp-vip"));

  const failed = rows.filter((r) => r.status === "failed");
  assert.ok(failed.length >= 2);
  assert.ok(failed.every((r) => r.failureCode !== null && r.slaBreached));

  const held = rows.filter((r) => r.status === "held");
  assert.ok(held.length >= 1);
  assert.ok(held.every((r) => r.failureCode === "COMPLIANCE_HOLD"));
});

test("overrides update status, server failover, risk hook, and password rotation cleanly", () => {
  const rows = buildProvisioningRows(
    "t-alpha",
    SAMPLE_ACCOUNTS,
    MANUAL_RECORDS,
    {
      "acc-2": {
        status: "ready",
        failureCode: null,
        server: "MT5-NY4-02",
        managerGroup: "demo\\eval-phase-1-ny4-raw",
        riskEngineBound: true,
        smtpStatus: "delivered",
        tradeEnabled: true,
        rotatedAt: "2026-12-30T11:50:00.000Z",
        rotatedPasswordPreview: "Rot!NEW99",
        retriedCount: 3,
      },
    },
    FIXED_NOW,
  );
  const patched = rows.find((r) => r.account.id === "acc-2")!;
  assert.equal(patched.status, "ready");
  assert.equal(patched.server, "MT5-NY4-02");
  assert.equal(patched.riskEngineBound, true);
  assert.equal(patched.tradeEnabled, true);
  assert.equal(patched.revealedPassword, "Rot!NEW99");
  assert.equal(patched.retriedCount, 3);
});

test("computeProvisioningMetrics, computeServerPoolHealth, filtering, sorting, and validators work end-to-end", () => {
  const rows = buildProvisioningRows("t-alpha", SAMPLE_ACCOUNTS, MANUAL_RECORDS, {}, FIXED_NOW);
  const metrics = computeProvisioningMetrics(rows, 3);
  assert.equal(metrics.total, 14);
  assert.equal(metrics.pendingOrdersCount, 3);
  assert.ok(metrics.successRatePct > 0 && metrics.successRatePct < 100);
  assert.ok(metrics.p95ProvisioningSec >= metrics.avgProvisioningSec);
  assert.ok(metrics.slaBreachCount > 0);

  const pool = computeServerPoolHealth(rows);
  assert.equal(pool.length, 4);
  assert.ok(pool.some((p) => p.server === "MT5-LD4-01" && p.utilizationPct > 50));

  const urgent = filterAndSortProvisioningRows(rows, {
    tab: "all",
    platform: "all",
    server: "all",
    phase: "all",
    query: "",
    sortBy: "urgency",
  });
  assert.equal(urgent[0]!.status, "failed");

  const slaOnly = filterAndSortProvisioningRows(rows, {
    tab: "sla_breach",
    platform: "all",
    server: "all",
    phase: "all",
    query: "",
    sortBy: "sla-desc",
  });
  assert.ok(slaOnly.length > 0 && slaOnly.every((r) => r.slaBreached));

  assert.ok(validatePasswordRotationInput("no"));
  assert.equal(validatePasswordRotationInput("Device compromise ticket #441"), null);

  assert.ok(
    validateServerReassignInput({
      currentServer: "MT5-LD4-01",
      currentGroup: "g1",
      targetServer: "MT5-LD4-01",
      targetGroup: "g1",
      reason: "Testing same",
    }),
  );
  assert.equal(
    validateServerReassignInput({
      currentServer: "MT5-LD4-01",
      currentGroup: "g1",
      targetServer: "MT5-NY4-02",
      targetGroup: "g2",
      reason: "Primary group quota exhausted",
    }),
    null,
  );

  assert.ok(validateHoldReleaseInput("ok"));
  assert.equal(validateHoldReleaseInput("KYC verified and SoF approved"), null);

  assert.equal(validateEmailOverrideInput(""), null);
  assert.ok(validateEmailOverrideInput("not-an-email"));
  assert.equal(validateEmailOverrideInput("trader@desk.io"), null);

  const report = buildProvisioningDiagnosticReport(urgent[0]!);
  assert.ok(report.includes("ACCOUNT PROVISIONING & BRIDGE DIAGNOSTIC REPORT"));
  assert.ok(report.includes(urgent[0]!.account.login));
  assert.ok(report.includes("PIPELINE STAGES"));
  assert.ok(report.includes("BRIDGE TRACE LOGS"));
});

test("triggers, spec drift, DLQ, warm pool metrics, live bridge server merge, and credentials card work accurately", () => {
  const rows = buildProvisioningRows("t-alpha", SAMPLE_ACCOUNTS, MANUAL_RECORDS, {}, FIXED_NOW, 3);
  assert.ok(rows.some((r) => r.specDrift?.hasDrift));
  assert.ok(rows.some((r) => r.isDeadLetter));
  assert.ok(rows.some((r) => r.promotedFromLogin !== null));

  const resolvedRows = buildProvisioningRows(
    "t-alpha",
    SAMPLE_ACCOUNTS,
    MANUAL_RECORDS,
    { "acc-4": { specDriftResolved: true }, "acc-8": { specDriftResolved: true } },
    FIXED_NOW,
    3,
  );
  assert.equal(resolvedRows.filter((r) => r.specDrift?.hasDrift).length, 0);

  const metrics = computeProvisioningMetrics(rows, 2, DEFAULT_WARM_POOL_BUCKETS);
  assert.ok(metrics.deadLetterCount >= 1);
  assert.ok(metrics.specDriftCount >= 1);
  assert.ok(metrics.warmPoolReadyTotal > 0);
  assert.ok(metrics.warmPoolLowBucketsCount >= 1);

  const liveServers: BridgeServerLike[] = [
    {
      name: "Terra-LD4-01",
      platform: "MT5",
      region: "London Equinix LD4",
      status: "online",
      latencyMs: 6,
      accounts: 412,
      maxAccounts: 1000,
      routingMode: "Hybrid Threshold",
      lpProvider: "LMAX Digital",
      draining: true,
    },
  ];
  const mergedPool = computeServerPoolHealth(rows, liveServers);
  assert.ok(mergedPool.some((s) => s.server === "Terra-LD4-01" && s.draining === true));
  assert.ok(mergedPool.some((s) => s.server === "MT5-LD4-01" && s.routingMode === "Hybrid Threshold"));

  const dlqOnly = filterAndSortProvisioningRows(rows, {
    tab: "dlq",
    platform: "all",
    server: "all",
    phase: "all",
    query: "",
    sortBy: "urgency",
  });
  assert.ok(dlqOnly.length > 0 && dlqOnly.every((r) => r.isDeadLetter));

  const driftOnly = filterAndSortProvisioningRows(rows, {
    tab: "spec_drift",
    platform: "all",
    server: "all",
    phase: "all",
    query: "",
    sortBy: "urgency",
  });
  assert.ok(driftOnly.length > 0 && driftOnly.every((r) => Boolean(r.specDrift?.hasDrift)));

  const manualOnly = filterAndSortProvisioningRows(rows, {
    tab: "all",
    platform: "all",
    server: "all",
    phase: "all",
    trigger: "Manual Desk",
    query: "",
    sortBy: "urgency",
  });
  assert.equal(manualOnly.length, 1);

  assert.ok(validateMarkFailedInput("no"));
  assert.equal(validateMarkFailedInput("Drawdown hook missing after restart"), null);

  const card = buildCredentialsCardText(manualOnly[0]!);
  assert.ok(card.includes("TRADING ACCOUNT ACCESS CREDENTIALS"));
  assert.ok(card.includes(manualOnly[0]!.account.login));
  assert.ok(card.includes(manualOnly[0]!.revealedPassword));
});
