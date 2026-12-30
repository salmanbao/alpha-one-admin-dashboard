import test from "node:test";
import assert from "node:assert/strict";
import type { Position, TradingAccount } from "@/lib/platform/mock-data";
import {
  buildBulkCandidateAccounts,
  buildBulkRunCsvRows,
  evaluateBulkDryRun,
  filterBulkCandidates,
  parseBulkLoginPaste,
  validateBulkOperationParams,
  type BulkOperationParams,
} from "@/modules/trading/bulk-account-ops-logic";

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
    balance: 100_000,
    equity: 102_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-10-01",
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
    balance: 50_000,
    equity: 49_500,
    leverage: "1:50",
    currency: "USD",
    status: "active",
    createdAt: "2026-10-05",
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
    balance: 200_000,
    equity: 200_000,
    leverage: "1:100",
    currency: "USD",
    status: "blocked",
    createdAt: "2026-10-10",
  },
];

const SAMPLE_POSITIONS: Position[] = [
  {
    id: "p-1",
    tenantId: "t-1",
    accountId: "acc-2",
    traderId: "tr-2",
    symbol: "EURUSD",
    side: "buy",
    volume: 1.5,
    entryPrice: 1.08,
    currentPrice: 1.082,
    pnl: 300,
    pnlPct: 0.3,
    swap: 0,
    openedAt: "2026-12-30T10:00:00.000Z",
  },
];

const BASE_PARAMS: BulkOperationParams = {
  reason: "Verified maintenance compensation",
  schedule: "immediate",
  notifyTraders: true,
  extendDays: 7,
  balanceDeltaUsd: 500,
  targetServerGroup: "mt5\\funded\\stp",
  targetLeverage: 50,
  revokeSessionsOnRotate: true,
  forceIncludeOpenPositions: false,
  closeOnlyTarget: true,
};

test("buildBulkCandidateAccounts, filterBulkCandidates, and parseBulkLoginPaste work cleanly", () => {
  const candidates = buildBulkCandidateAccounts(
    SAMPLE_ACCOUNTS,
    SAMPLE_POSITIONS,
    {
      "acc-1": { balanceDeltaUsd: 1000, extendedDays: 0, closeOnlyOverride: true },
    },
    {
      "acc-3": { status: "disabled" },
    },
  );

  assert.equal(candidates[0]!.effectiveEquity, 103_000);
  assert.equal(candidates[0]!.closeOnlyActive, true);
  assert.equal(candidates[1]!.openPositionsCount, 1);
  assert.equal(candidates[2]!.effectiveStatus, "disabled");

  assert.equal(
    filterBulkCandidates(candidates, {
      search: "",
      platform: "all",
      phase: "all",
      status: "blocked",
    }).length,
    1,
  );
  assert.equal(
    filterBulkCandidates(candidates, {
      search: "elena",
      platform: "MT5",
      phase: "funded",
      status: "all",
    }).length,
    1,
  );

  const pasted = parseBulkLoginPaste("#882049, 441200\n999999", candidates);
  assert.deepEqual(pasted.matchedIds, ["acc-1", "acc-2"]);
  assert.deepEqual(pasted.unmatchedTokens, ["999999"]);
});

test("validateBulkOperationParams enforces reason and op-specific bounds", () => {
  assert.equal(
    validateBulkOperationParams("block", { ...BASE_PARAMS, reason: "no" }).valid,
    false,
  );
  assert.equal(
    validateBulkOperationParams("extend_days", { ...BASE_PARAMS, extendDays: 0 }).valid,
    false,
  );
  assert.equal(
    validateBulkOperationParams("balance_adjust", { ...BASE_PARAMS, balanceDeltaUsd: 0 }).valid,
    false,
  );
  assert.equal(
    validateBulkOperationParams("group_swap", { ...BASE_PARAMS, targetServerGroup: "" }).valid,
    false,
  );
  assert.equal(
    validateBulkOperationParams("leverage_swap", { ...BASE_PARAMS, targetLeverage: 999 }).valid,
    false,
  );
  assert.equal(validateBulkOperationParams("balance_adjust", BASE_PARAMS).valid, true);
});

test("evaluateBulkDryRun skips ineligible rows, computes financial delta, and triggers typed confirm", () => {
  const candidates = buildBulkCandidateAccounts(
    SAMPLE_ACCOUNTS,
    SAMPLE_POSITIONS,
    {},
    {},
  );

  // Unblock skips active accounts
  const unblockRun = evaluateBulkDryRun("unblock", candidates, BASE_PARAMS);
  assert.equal(unblockRun.executableCount, 1);
  assert.equal(unblockRun.skippedCount, 2);

  // Reset skips open-position account unless forced
  const resetSafe = evaluateBulkDryRun("reset", candidates, BASE_PARAMS);
  assert.equal(resetSafe.skippedCount, 1);
  assert.equal(resetSafe.executableCount, 2);
  assert.equal(resetSafe.requiresTypedConfirm, true);

  const resetForced = evaluateBulkDryRun("reset", candidates, {
    ...BASE_PARAMS,
    forceIncludeOpenPositions: true,
  });
  assert.equal(resetForced.skippedCount, 0);
  assert.equal(resetForced.executableCount, 3);

  // Balance adjust computes exact totalFinancialDeltaUsd & funded triggers typed confirm
  const balAdj = evaluateBulkDryRun("balance_adjust", candidates, {
    ...BASE_PARAMS,
    balanceDeltaUsd: 250,
  });
  assert.equal(balAdj.totalFinancialDeltaUsd, 750);
  assert.equal(balAdj.fundedCount, 1);
  assert.equal(balAdj.requiresTypedConfirm, true);
  assert.equal(balAdj.expectedConfirmPhrase, "EXECUTE 3");

  // CSV export rows
  const csvRows = buildBulkRunCsvRows({
    id: "BULK-1",
    tenantId: "t-1",
    opId: "block",
    opLabel: "Block / Disable Accounts",
    executedAt: "2026-12-30T12:00:00.000Z",
    actor: "admin",
    reason: "Policy hold",
    schedule: "immediate",
    notifyTraders: true,
    reversible: true,
    rolledBackAt: null,
    totalTargeted: 1,
    succeededCount: 1,
    skippedCount: 0,
    failedCount: 0,
    status: "completed",
    paramsSnapshot: {},
    items: [
      {
        accountId: "acc-1",
        login: "882049",
        traderName: "Elena Rostova",
        outcome: "succeeded",
        detail: "Blocked",
      },
    ],
  });
  assert.equal(csvRows.length, 1);
  assert.equal(csvRows[0]!.outcome, "succeeded");
});
