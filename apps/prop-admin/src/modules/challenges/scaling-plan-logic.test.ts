import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Breach, KycRecord, Position, TradingAccount } from "@/lib/platform/mock-data";
import type { ScalingMilestone, ScalingProgress } from "@/lib/scaling-plan-store";
import {
  DEFAULT_SCALING_FIRM_POLICY,
  SCALING_POLICY_PRESETS,
  buildScalingQueueCsvRows,
  computeScalingDeskKpis,
  computeScalingProjectionLadder,
  evaluateScalingCandidates,
  filterScalingCandidates,
  validateDecisionReason,
  validateMilestoneInput,
  validateScalingPolicy,
} from "./scaling-plan-logic";

const MILESTONES: ScalingMilestone[] = [
  {
    id: "m1",
    name: "Tier 1 (+25% & 85%)",
    description: "10% profit, 10 trading days",
    profitTargetPct: 10,
    minTradingDays: 10,
    requireZeroBreaches: true,
    newAccountSize: 125000,
    newProfitSplitPct: 85,
  },
];

const ACCOUNTS: TradingAccount[] = [
  { id: "acc-ready", tenantId: "t", traderId: "tr-1", traderName: "Alice", login: "1001", platform: "MT5", type: "funded", phase: "funded", balance: 100000, equity: 112000, leverage: "1:100", currency: "USD", status: "active", createdAt: "2026-11-01T00:00:00Z" },
  { id: "acc-openpos", tenantId: "t", traderId: "tr-2", traderName: "Bob", login: "1002", platform: "MT5", type: "funded", phase: "funded", balance: 100000, equity: 113000, leverage: "1:100", currency: "USD", status: "active", createdAt: "2026-11-01T00:00:00Z" },
  { id: "acc-kyc", tenantId: "t", traderId: "tr-3", traderName: "Cara", login: "1003", platform: "MT5", type: "funded", phase: "funded", balance: 100000, equity: 114000, leverage: "1:100", currency: "USD", status: "active", createdAt: "2026-11-01T00:00:00Z" },
  { id: "acc-low", tenantId: "t", traderId: "tr-4", traderName: "Dan", login: "1004", platform: "MT5", type: "funded", phase: "funded", balance: 100000, equity: 103000, leverage: "1:100", currency: "USD", status: "active", createdAt: "2026-11-01T00:00:00Z" },
];

const PROGRESS: ScalingProgress[] = [
  { accountId: "acc-ready", traderId: "tr-1", traderName: "Alice", currentPhase: "funded", currentMilestoneIndex: 0, profitableDays: 8, tradingDays: 14, currentProfitPct: 12, totalBreaches: 0, cumulativeProfit: 12000, peakEquity: 112000, currentAccountSize: 100000, currentProfitSplitPct: 80 },
  { accountId: "acc-openpos", traderId: "tr-2", traderName: "Bob", currentPhase: "funded", currentMilestoneIndex: 0, profitableDays: 9, tradingDays: 15, currentProfitPct: 13, totalBreaches: 0, cumulativeProfit: 13000, peakEquity: 113000, currentAccountSize: 100000, currentProfitSplitPct: 80 },
  { accountId: "acc-kyc", traderId: "tr-3", traderName: "Cara", currentPhase: "funded", currentMilestoneIndex: 0, profitableDays: 10, tradingDays: 16, currentProfitPct: 14, totalBreaches: 0, cumulativeProfit: 14000, peakEquity: 114000, currentAccountSize: 100000, currentProfitSplitPct: 80 },
  { accountId: "acc-low", traderId: "tr-4", traderName: "Dan", currentPhase: "funded", currentMilestoneIndex: 0, profitableDays: 4, tradingDays: 12, currentProfitPct: 3, totalBreaches: 0, cumulativeProfit: 3000, peakEquity: 103000, currentAccountSize: 100000, currentProfitSplitPct: 80 },
];

const POSITIONS: Position[] = [
  { id: "p-1", tenantId: "t", accountId: "acc-openpos", traderId: "tr-2", symbol: "EURUSD", side: "buy", volume: 1, entryPrice: 1.08, currentPrice: 1.081, pnl: 100, pnlPct: 0.1, swap: 0, openedAt: "2026-12-30T00:00:00Z" },
];

const KYC: KycRecord[] = [
  { id: "k-1", tenantId: "t", traderId: "tr-1", traderName: "Alice", status: "approved", documentType: "passport", country: "US", submittedAt: "2026-11-01T00:00:00Z", riskLevel: "low" },
  { id: "k-2", tenantId: "t", traderId: "tr-3", traderName: "Cara", status: "pending", documentType: "passport", country: "GB", submittedAt: "2026-12-20T00:00:00Z", riskLevel: "medium" },
];

const BREACHES: Breach[] = [];

describe("scaling-plan-logic", () => {
  it("all 3 policy presets pass validation cleanly", () => {
    for (const preset of SCALING_POLICY_PRESETS) {
      assert.equal(validateScalingPolicy(preset.policy).length, 0);
    }
  });

  it("evaluates 6 qualification gates and classifies ready, blocked, and approaching", () => {
    const evaluated = evaluateScalingCandidates({
      progressRows: PROGRESS,
      milestones: MILESTONES,
      policy: DEFAULT_SCALING_FIRM_POLICY,
      accounts: ACCOUNTS,
      positions: POSITIONS,
      breaches: BREACHES,
      kycRecords: KYC,
      decisionsByAccountId: {},
    });

    assert.equal(evaluated.find((c) => c.accountId === "acc-ready")?.status, "ready");
    assert.equal(evaluated.find((c) => c.accountId === "acc-openpos")?.status, "blocked");
    assert.equal(evaluated.find((c) => c.accountId === "acc-kyc")?.status, "blocked");
    assert.equal(evaluated.find((c) => c.accountId === "acc-low")?.status, "approaching");

    const kpis = computeScalingDeskKpis(evaluated, PROGRESS);
    assert.equal(kpis.readyCount, 1);
    assert.equal(kpis.blockedCount, 2);
    assert.equal(kpis.approachingCount, 1);
    assert.equal(kpis.pendingCapitalCommitmentUsd, 25000);

    const readyOnly = filterScalingCandidates(evaluated, { search: "alice", status: "ready" });
    assert.equal(readyOnly.length, 1);
    assert.equal(buildScalingQueueCsvRows(readyOnly).length, 1);
  });

  it("computes scaling projection ladder respecting caps and validates inputs", () => {
    const ladder = computeScalingProjectionLadder(100000, 80, {
      ...DEFAULT_SCALING_FIRM_POLICY,
      maxAllocationCapUsd: 160000,
      maxProfitSplitPct: 85,
    });
    const last = ladder[ladder.length - 1];
    assert.equal(last.accountSizeUsd, 160000);
    assert.equal(last.profitSplitPct, 85);
    assert.equal(last.dailyLossLimitUsd, 8000);
    assert.equal(last.maxDrawdownLimitUsd, 16000);

    assert.ok(validateDecisionReason("declined", "no") !== null);
    assert.equal(validateDecisionReason("deferred", "Pending consistency review"), null);
    assert.ok(
      validateMilestoneInput({
        name: "",
        profitTargetPct: 0,
        minTradingDays: -1,
        minProfitableDays: 0,
        holdDays: 0,
        newProfitSplitPct: 40,
      }).length >= 4,
    );
  });
});
