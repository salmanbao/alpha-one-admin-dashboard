import test from "node:test";
import assert from "node:assert/strict";
import type { MigrationRow } from "@pfaas/platform-core";
import {
  analyzeMigrationCohort,
  buildCrosswalkAuditCsvRows,
  buildReconciliationCertificate,
  DUAL_CONTROL_BALANCE_THRESHOLD_USD,
  evaluateCrosswalkCoverage,
  evaluateCutoverGovernance,
  extractCrosswalkSources,
  filterMigrationValidationRows,
  isRollbackPhraseValid,
  suggestPlanCrosswalk,
  suggestServerCrosswalk,
  type TargetPlanOption,
  type TargetServerOption,
} from "./tenant-migration-logic";

const TARGET_PLANS: TargetPlanOption[] = [
  {
    id: "tpl-2step",
    name: "2-Step Pro",
    type: "2-step",
    drawdownModel: "static",
    profitSplitPct: 80,
    sizes: [10000, 25000, 50000, 100000, 200000],
  },
  {
    id: "tpl-1step",
    name: "1-Step Express",
    type: "1-step",
    drawdownModel: "eod_trailing",
    profitSplitPct: 85,
    sizes: [25000, 50000, 100000, 150000],
  },
  {
    id: "tpl-instant",
    name: "Instant Funded",
    type: "instant",
    drawdownModel: "eod_trailing",
    profitSplitPct: 80,
    sizes: [50000, 100000],
  },
];

const TARGET_SERVERS: TargetServerOption[] = [
  { id: "srv-mt5-1", name: "Terra-LD4-01", platform: "MT5", region: "London LD4", status: "online" },
  { id: "srv-ct-1", name: "cTrader-Ashburn-01", platform: "cTrader", region: "Ashburn", status: "online" },
  { id: "srv-dx-1", name: "DX-Cloud-EU", platform: "DXTrade", region: "Frankfurt", status: "degraded" },
];

function makeRow(overrides: Partial<MigrationRow>): MigrationRow {
  return {
    id: "row-1",
    sourceRow: 2,
    externalUserId: "EXT-1",
    fullName: "Alice Mercer",
    email: "alice@example.com",
    country: "GB",
    joinedAt: "2025-01-10",
    accountId: "MT5-1001",
    accountPlatform: "MT5",
    brokerServer: "Legacy-MT5-Live01",
    challengePlanId: "100K-2STEP",
    challengePhase: "funded",
    accountStatus: "active",
    initialBalance: 100000,
    balance: 104500,
    equity: 104800,
    dailyDdRemaining: 4200,
    maxDdRemaining: 8900,
    currency: "USD",
    leverage: "1:100",
    closedTrades: 42,
    totalPnl: 4500,
    winRate: 62.5,
    affiliateIbCode: "IB-100",
    totalPayoutsUsd: 2500,
    kycStatus: "approved",
    taxFormStatus: "W-8BEN Verified",
    fundedContractSigned: "Signed",
    action: "include",
    issues: [],
    ...overrides,
  };
}

test("extracts SKUs and servers ignoring skipped rows", () => {
  const rows = [
    makeRow({ id: "r1", challengePlanId: "100K-2STEP", brokerServer: "Legacy-MT5-01", accountPlatform: "MT5" }),
    makeRow({ id: "r2", challengePlanId: "100K-2STEP", brokerServer: "Legacy-MT5-01", accountPlatform: "MT5" }),
    makeRow({ id: "r3", challengePlanId: "50K-1STEP", brokerServer: "Legacy-CT-01", accountPlatform: "cTrader" }),
    makeRow({ id: "r4", action: "skip", challengePlanId: "999K-SKIP", brokerServer: "Ignored-SRV" }),
  ];

  const sources = extractCrosswalkSources(rows);
  assert.deepEqual(
    sources.skus.map((s) => `${s.sourceValue}:${s.rowCount}`),
    ["100K-2STEP:2", "50K-1STEP:1"],
  );
  assert.deepEqual(
    sources.servers.map((s) => `${s.sourceValue}:${s.rowCount}`),
    ["Legacy-MT5-01:2", "Legacy-CT-01:1"],
  );
});

test("auto-matches plan SKUs and broker servers and reports degraded target warning", () => {
  const sources = extractCrosswalkSources([
    makeRow({ id: "r1", challengePlanId: "100K-2STEP", brokerServer: "FPFX-MT5-Live", accountPlatform: "MT5" }),
    makeRow({ id: "r2", challengePlanId: "50K-1STEP", brokerServer: "Old-DX-EU", accountPlatform: "DXTrade" }),
  ]);

  const planMap = suggestPlanCrosswalk(sources.skus, TARGET_PLANS);
  assert.equal(planMap["100K-2STEP"], "tpl-2step");
  assert.equal(planMap["50K-1STEP"], "tpl-1step");

  const serverMap = suggestServerCrosswalk(sources.servers, TARGET_SERVERS);
  assert.equal(serverMap["FPFX-MT5-Live"], "srv-mt5-1");
  assert.equal(serverMap["Old-DX-EU"], "srv-dx-1");

  const coverage = evaluateCrosswalkCoverage(
    sources.skus,
    sources.servers,
    planMap,
    serverMap,
    TARGET_SERVERS,
  );
  assert.equal(coverage.coveragePct, 100);
  assert.deepEqual(coverage.degradedTargetServers, ["DX-Cloud-EU (degraded)"]);

  const csvRows = buildCrosswalkAuditCsvRows(
    sources.skus,
    sources.servers,
    planMap,
    serverMap,
    TARGET_PLANS,
    TARGET_SERVERS,
  );
  assert.equal(csvRows.length, 4);
  assert.equal(
    csvRows.some((r) => r.target_id === "tpl-2step"),
    true,
  );
});

test("detects pre-breached, dd mismatch, negative equity, funded compliance gaps, and IB totals", () => {
  const rows = [
    makeRow({
      id: "r1",
      accountId: "MT5-1",
      balance: 100000,
      equity: -50,
      dailyDdRemaining: 0,
      maxDdRemaining: 500,
      kycStatus: "pending",
      fundedContractSigned: "Unsigned",
      taxFormStatus: "Pending",
      affiliateIbCode: "IB-A",
      totalPayoutsUsd: 4000,
    }),
    makeRow({
      id: "r2",
      accountId: "MT5-2",
      challengePhase: "phase-1",
      balance: 50000,
      equity: 51000,
      dailyDdRemaining: 3000,
      maxDdRemaining: 2000,
      affiliateIbCode: "IB-A",
      totalPayoutsUsd: 0,
      challengePlanId: "UNMAPPED-SKU",
      brokerServer: "UNMAPPED-SRV",
    }),
    makeRow({
      id: "r3",
      action: "skip",
      balance: 999999,
      kycStatus: "rejected",
    }),
  ];

  const summary = analyzeMigrationCohort(rows, {
    planMap: { "100K-2STEP": "tpl-2step" },
    serverMap: { "Legacy-MT5-Live01": "srv-mt5-1" },
    targetServers: TARGET_SERVERS,
    acknowledgedAnomalyIds: new Set(["r1:funded_missing_kyc"]),
  });

  assert.equal(summary.activeRows, 2);
  assert.equal(summary.skippedRows, 1);
  assert.equal(summary.fundedAccounts, 1);
  assert.equal(summary.evalAccounts, 1);
  assert.equal(summary.fundedCapitalUsd, 100000);
  assert.equal(summary.evalCapitalUsd, 50000);
  assert.equal(summary.historicalPayoutsUsd, 4000);
  assert.equal(summary.uniqueIbCodes, 1);
  assert.equal(summary.ibAttributedRows, 2);

  const codes = new Set(summary.anomalies.map((a) => a.code));
  assert.equal(codes.has("negative_balance_or_equity"), true);
  assert.equal(codes.has("pre_breached_account"), true);
  assert.equal(codes.has("dd_math_mismatch"), true);
  assert.equal(codes.has("funded_missing_kyc"), true);
  assert.equal(codes.has("funded_missing_contract"), true);
  assert.equal(codes.has("funded_missing_tax_form"), true);
  assert.equal(codes.has("unmapped_plan_sku"), true);
  assert.equal(codes.has("unmapped_broker_server"), true);

  assert.equal(summary.criticalAnomalyCount, 4);
  assert.equal(summary.unacknowledgedCriticalCount, 3);
});

test("filters validation rows across all tabs and search query", () => {
  const rows = [
    makeRow({ id: "r1", fullName: "Alice", issues: ["Bad email"], action: "include" }),
    makeRow({ id: "r2", fullName: "Bob", sanctionFlag: "Geo-sanctioned (IR)", issues: ["Geo-sanctioned (IR)"], action: "include" }),
    makeRow({ id: "r3", fullName: "Cara", action: "upsert", affiliateIbCode: "IB-SPECIAL" }),
    makeRow({ id: "r4", fullName: "Dan", action: "skip", issues: ["Skipped error"] }),
  ];
  const unresolvedFn = (r: MigrationRow) => (r.action === "skip" ? [] : r.issues);
  const anomalyRowIds = new Set(["r3"]);

  assert.equal(
    filterMigrationValidationRows(rows, { filter: "all", query: "", unresolvedFn, anomalyRowIds }).length,
    4,
  );
  assert.deepEqual(
    filterMigrationValidationRows(rows, { filter: "blocking", query: "", unresolvedFn, anomalyRowIds }).map((r) => r.id),
    ["r1", "r2"],
  );
  assert.deepEqual(
    filterMigrationValidationRows(rows, { filter: "anomalies", query: "", unresolvedFn, anomalyRowIds }).map((r) => r.id),
    ["r3"],
  );
  assert.deepEqual(
    filterMigrationValidationRows(rows, { filter: "sanctioned", query: "", unresolvedFn, anomalyRowIds }).map((r) => r.id),
    ["r2"],
  );
  assert.deepEqual(
    filterMigrationValidationRows(rows, { filter: "upsert", query: "", unresolvedFn, anomalyRowIds }).map((r) => r.id),
    ["r3"],
  );
  assert.deepEqual(
    filterMigrationValidationRows(rows, { filter: "skipped", query: "", unresolvedFn, anomalyRowIds }).map((r) => r.id),
    ["r4"],
  );
  assert.deepEqual(
    filterMigrationValidationRows(rows, { filter: "all", query: "ib-special", unresolvedFn, anomalyRowIds }).map((r) => r.id),
    ["r3"],
  );
});

test("enforces dual-control approval and typed phrase for funded or high-value batches", () => {
  const baseAcks = { freeze: true, credentials: true, livePositions: true };

  const lowEval = evaluateCutoverGovernance({
    fundedAccounts: 0,
    totalMigratedBalanceUsd: 100_000,
    eligibleRowCount: 2,
    currentOperatorName: "Alice Admin",
    secondApproverName: "",
    changeTicketRef: "",
    typedConfirmation: "",
    acks: baseAcks,
    unacknowledgedCriticalAnomalies: 0,
  });
  assert.equal(lowEval.requiresDualControl, false);
  assert.equal(lowEval.canExecute, true);

  const fundedSelfApproval = evaluateCutoverGovernance({
    fundedAccounts: 1,
    totalMigratedBalanceUsd: 100_000,
    eligibleRowCount: 5,
    currentOperatorName: "Alice Admin",
    secondApproverName: "alice admin",
    changeTicketRef: "CHG-1",
    typedConfirmation: "CUTOVER 5",
    acks: baseAcks,
    unacknowledgedCriticalAnomalies: 0,
  });
  assert.equal(fundedSelfApproval.requiresDualControl, true);
  assert.equal(fundedSelfApproval.secondApproverValid, false);
  assert.equal(fundedSelfApproval.canExecute, false);

  const highValueValid = evaluateCutoverGovernance({
    fundedAccounts: 0,
    totalMigratedBalanceUsd: DUAL_CONTROL_BALANCE_THRESHOLD_USD,
    eligibleRowCount: 10,
    currentOperatorName: "Alice Admin",
    secondApproverName: "Bob Risk Officer",
    changeTicketRef: "CHG-2026-041",
    typedConfirmation: "cutover 10",
    acks: baseAcks,
    unacknowledgedCriticalAnomalies: 0,
  });
  assert.equal(highValueValid.requiresDualControl, true);
  assert.equal(highValueValid.canExecute, true);

  const blockedByAnomalies = evaluateCutoverGovernance({
    fundedAccounts: 0,
    totalMigratedBalanceUsd: 50_000,
    eligibleRowCount: 1,
    currentOperatorName: "Alice Admin",
    secondApproverName: "",
    changeTicketRef: "",
    typedConfirmation: "",
    acks: baseAcks,
    unacknowledgedCriticalAnomalies: 2,
  });
  assert.equal(blockedByAnomalies.canExecute, false);
});

test("validates rollback phrase and builds reconciliation certificate", () => {
  assert.equal(isRollbackPhraseValid("rollback"), true);
  assert.equal(isRollbackPhraseValid(" ROLLBACK "), true);
  assert.equal(isRollbackPhraseValid("CANCEL"), false);

  const row = makeRow({});
  const sources = extractCrosswalkSources([row]);
  const planMap = suggestPlanCrosswalk(sources.skus, TARGET_PLANS);
  const serverMap = suggestServerCrosswalk(sources.servers, TARGET_SERVERS);
  const coverage = evaluateCrosswalkCoverage(sources.skus, sources.servers, planMap, serverMap, TARGET_SERVERS);
  const summary = analyzeMigrationCohort([row], {
    planMap,
    serverMap,
    targetServers: TARGET_SERVERS,
    acknowledgedAnomalyIds: new Set(),
  });

  const cert = buildReconciliationCertificate({
    projectId: "mig-1",
    projectName: "Q2 Cutover",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Funded",
    sourceProvider: "FPFX Tech",
    idempotencyHash: "abc123",
    completedAt: "2026-12-30T10:00:00.000Z",
    operatorName: "Alice Admin",
    secondApproverName: "Bob Risk",
    changeTicketRef: "CHG-99",
    summary,
    coverage,
    planMap,
    serverMap,
    reconciliation: {
      sourceUsers: 1,
      importedUsers: 1,
      linkedUsers: 0,
      accountSnapshots: 1,
      skippedRows: 0,
      unmatchedRows: 0,
    },
    inviteStats: { total: 1, claimed: 1, pending: 0, claimRatePct: 100 },
  });

  assert.equal(cert.certificateVersion, "1.0");
  assert.equal((cert.governance as Record<string, unknown>).secondApproverName, "Bob Risk");
  assert.equal((cert.infrastructureCrosswalk as Record<string, unknown>).coveragePct, 100);
});
