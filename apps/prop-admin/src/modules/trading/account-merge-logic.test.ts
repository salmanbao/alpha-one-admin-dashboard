import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMergeSplitAuditCsvRows,
  computeMergeSplitMetrics,
  createDefaultMergeSplitPolicy,
  evaluateAccountSplit,
  evaluateDeepAccountMerge,
  validateMergeOrSplitApproval,
  validateMergeSplitPolicy,
  validateRejectionReason,
  type AccountSplitRequest,
} from "./account-merge-logic";

test("validates merge and split policy bounds", () => {
  const def = createDefaultMergeSplitPolicy();
  assert.equal(validateMergeSplitPolicy(def), null);
  assert.notEqual(validateMergeSplitPolicy({ ...def, maxAllocationCapUsd: 10_000 }), null);
  assert.notEqual(validateMergeSplitPolicy({ ...def, minSplitTrancheUsd: 1_000 }), null);
  assert.notEqual(validateMergeSplitPolicy({ ...def, maxDrawdownPct: 5, dailyLossPct: 5 }), null);
});

test("evaluates deep account merge blockers, warnings, and profit split rules", () => {
  const policy = createDefaultMergeSplitPolicy();
  const sources = [
    { id: "A1", programName: "2-Step", phase: "funded", status: "active", startingBalance: 100_000, openPositionCount: 0 },
    { id: "A2", programName: "2-Step", phase: "funded", status: "active", startingBalance: 200_000, openPositionCount: 0 },
  ];

  const clean = evaluateDeepAccountMerge({
    sources,
    telemetryByAccountId: {
      A1: { currentEquityUsd: 101_000, pendingOrdersCount: 0, unsettledProfitUsd: 1000, pendingPayoutCount: 0, platform: "MT5", profitSplitPct: 80, kycVerified: true, hasActiveRiskFlag: false },
      A2: { currentEquityUsd: 200_000, pendingOrdersCount: 0, unsettledProfitUsd: 0, pendingPayoutCount: 0, platform: "cTrader", profitSplitPct: 90, kycVerified: true, hasActiveRiskFlag: false },
    },
    policy,
  });
  assert.equal(clean.eligible, true);
  assert.equal(clean.requiresDualControl, true);
  assert.equal(clean.preview.resultingProfitSplitPct, 80); // min rule
  assert.equal(clean.preview.dailyLossLimitUsd, 15_000);
  assert.equal(clean.preview.maxDrawdownLimitUsd, 30_000);
  assert.equal(clean.warnings.length, 2); // unsettled profit + cross-platform

  const weighted = evaluateDeepAccountMerge({
    sources,
    telemetryByAccountId: {
      A1: { currentEquityUsd: 100_000, pendingOrdersCount: 0, unsettledProfitUsd: 0, pendingPayoutCount: 0, platform: "MT5", profitSplitPct: 80, kycVerified: true, hasActiveRiskFlag: false },
      A2: { currentEquityUsd: 200_000, pendingOrdersCount: 0, unsettledProfitUsd: 0, pendingPayoutCount: 0, platform: "MT5", profitSplitPct: 90, kycVerified: true, hasActiveRiskFlag: false },
    },
    policy: { ...policy, profitSplitRule: "weighted" },
  });
  assert.equal(weighted.preview.resultingProfitSplitPct, 87);

  const blocked = evaluateDeepAccountMerge({
    sources,
    telemetryByAccountId: {
      A1: { currentEquityUsd: 95_000, pendingOrdersCount: 2, unsettledProfitUsd: 0, pendingPayoutCount: 1, platform: "MT5", profitSplitPct: 80, kycVerified: false, hasActiveRiskFlag: true },
      A2: { currentEquityUsd: 200_000, pendingOrdersCount: 0, unsettledProfitUsd: 0, pendingPayoutCount: 0, platform: "MT5", profitSplitPct: 90, kycVerified: true, hasActiveRiskFlag: false },
    },
    policy,
    targetBridgeStatus: "offline",
  });
  assert.equal(blocked.eligible, false);
  const codes = new Set(blocked.blockers.map((b) => b.code));
  assert.equal(codes.has("zero_drawdown"), true);
  assert.equal(codes.has("pending_orders"), true);
  assert.equal(codes.has("settled_payouts"), true);
  assert.equal(codes.has("kyc_and_risk"), true);
  assert.equal(codes.has("bridge_health"), true);
});

test("evaluates account splits and approval/rejection governance", () => {
  const policy = createDefaultMergeSplitPolicy();
  const baseSplit: AccountSplitRequest = {
    id: "SPL-2026-01",
    traderId: "TR-1",
    traderName: "Trader One",
    traderEmail: "t1@example.com",
    sourceAccountId: "ACC-1",
    programName: "2-Step",
    platform: "MT5",
    sourceBalanceUsd: 200_000,
    currentEquityUsd: 200_000,
    openPositionCount: 0,
    pendingOrdersCount: 0,
    targetTranchesUsd: [100_000, 100_000],
    requestedAt: "2026-12-30T00:00:00Z",
    status: "pending",
  };

  const ok = evaluateAccountSplit(baseSplit, policy);
  assert.equal(ok.eligible, true);
  assert.equal(ok.requiresDualControl, true);
  assert.deepEqual(ok.trancheDailyLossUsd, [5_000, 5_000]);

  const bad = evaluateAccountSplit(
    { ...baseSplit, currentEquityUsd: 190_000, openPositionCount: 1, targetTranchesUsd: [10_000, 150_000] },
    policy,
  );
  assert.equal(bad.eligible, false);
  assert.equal(bad.blockers.length, 4);

  assert.equal(
    validateMergeOrSplitApproval({
      requestId: "MRG-2026-01",
      actionType: "MERGE",
      requiresDualControl: true,
      currentOperator: "Alice",
      secondApprover: "alice",
      typedPhrase: "MERGE MRG-2026-01",
      targetBridgeId: "srv-1",
    }).valid,
    false,
  );
  assert.equal(
    validateMergeOrSplitApproval({
      requestId: "MRG-2026-01",
      actionType: "MERGE",
      requiresDualControl: true,
      currentOperator: "Alice",
      secondApprover: "Bob Risk",
      typedPhrase: "merge mrg-2026-01",
      targetBridgeId: "srv-1",
    }).valid,
    true,
  );
  assert.notEqual(validateRejectionReason("no"), null);
  assert.equal(validateRejectionReason("Close open position on ACC-1 first."), null);

  const metrics = computeMergeSplitMetrics(
    [{ status: "pending", sources: [{ id: "A", programName: "P", phase: "funded", status: "active", startingBalance: 100_000, openPositionCount: 0 }] }],
    [baseSplit],
  );
  assert.equal(metrics.pendingMerges, 1);
  assert.equal(metrics.pendingSplits, 1);
  assert.equal(metrics.pendingCapitalUsd, 300_000);

  const csvRows = buildMergeSplitAuditCsvRows([], [baseSplit]);
  assert.equal(csvRows.length, 1);
  assert.equal(csvRows[0].type, "SPLIT");
});
