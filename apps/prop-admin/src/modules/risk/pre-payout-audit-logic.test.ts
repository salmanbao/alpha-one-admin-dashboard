import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_AUDIT_POLICY,
  buildPrePayoutAuditCsvRows,
  buildTraderDeductionStatementText,
  evaluatePrePayoutForensics,
  validateAuditDecision,
} from "./pre-payout-audit-logic";
import { computeDeductedPayoutSplit } from "@/lib/platform/trader-desk-logic";
import type { PrePayoutAuditCase } from "@/lib/platform/trader-desk-store";

const CLEAN_CASE: PrePayoutAuditCase = {
  id: "PPA-CLEAN",
  payoutRef: "PAY-CLEAN-01",
  traderId: "TR-100",
  traderName: "Clean Trader",
  accountId: "ACC-100",
  programName: "$100K 2-Step",
  startingBalanceUsd: 100_000,
  profitSplitPct: 80,
  requestedAt: "2026-12-18T02:00:00Z",
  status: "pending_audit",
  deductedTicketIds: [],
  trades: [
    {
      ticketId: "TK-1",
      symbol: "EURUSD",
      side: "BUY",
      lots: 1.5,
      openTimeUtc: "2026-12-14T09:00:00Z",
      closeTimeUtc: "2026-12-14T12:00:00Z",
      durationSeconds: 10800,
      pnlUsd: 1000,
      tradingDay: "2026-12-14",
      marginUsedPct: 10,
    },
    {
      ticketId: "TK-2",
      symbol: "GBPUSD",
      side: "SELL",
      lots: 1.5,
      openTimeUtc: "2026-12-15T09:00:00Z",
      closeTimeUtc: "2026-12-15T13:00:00Z",
      durationSeconds: 14400,
      pnlUsd: 1100,
      tradingDay: "2026-12-15",
      marginUsedPct: 12,
    },
    {
      ticketId: "TK-3",
      symbol: "USDJPY",
      side: "BUY",
      lots: 1.5,
      openTimeUtc: "2026-12-16T09:00:00Z",
      closeTimeUtc: "2026-12-16T11:30:00Z",
      durationSeconds: 9000,
      pnlUsd: 1050,
      tradingDay: "2026-12-16",
      marginUsedPct: 11,
    },
    {
      ticketId: "TK-4",
      symbol: "EURUSD",
      side: "SELL",
      lots: 1.5,
      openTimeUtc: "2026-12-17T09:00:00Z",
      closeTimeUtc: "2026-12-17T12:00:00Z",
      durationSeconds: 10800,
      pnlUsd: 950,
      tradingDay: "2026-12-17",
      marginUsedPct: 9,
    },
  ],
};

const RISKY_CASE: PrePayoutAuditCase = {
  id: "PPA-RISK",
  payoutRef: "PAY-RISK-99",
  traderId: "TR-999",
  traderName: "Risky Trader",
  accountId: "ACC-999",
  programName: "$200K Prime",
  startingBalanceUsd: 200_000,
  profitSplitPct: 85,
  requestedAt: "2026-12-17T06:00:00Z",
  status: "pending_audit",
  deductedTicketIds: ["TK-R1"],
  trades: [
    {
      ticketId: "TK-R1",
      symbol: "US30",
      side: "BUY",
      lots: 6.0,
      prevLots: 2.0,
      openTimeUtc: "2026-12-15T13:29:10Z",
      closeTimeUtc: "2026-12-15T13:29:28Z",
      durationSeconds: 18,
      pnlUsd: 6000,
      tradingDay: "2026-12-15",
      secondsFromHighImpactNews: 40,
      marginUsedPct: 82,
    },
    {
      ticketId: "TK-R2",
      symbol: "EURUSD",
      side: "SELL",
      lots: 1.5,
      openTimeUtc: "2026-12-16T10:00:00Z",
      closeTimeUtc: "2026-12-16T14:00:00Z",
      durationSeconds: 14400,
      pnlUsd: 2000,
      tradingDay: "2026-12-16",
      marginUsedPct: 12,
    },
    {
      ticketId: "TK-R3",
      symbol: "XAUUSD",
      side: "BUY",
      lots: 1.5,
      openTimeUtc: "2026-12-17T08:00:00Z",
      closeTimeUtc: "2026-12-17T09:00:00Z",
      durationSeconds: 3600,
      pnlUsd: -500,
      tradingDay: "2026-12-17",
      marginUsedPct: 10,
    },
  ],
};

describe("pre-payout-audit-logic", () => {
  it("passes a clean cycle across all 6 compliance gates and recommends clean_pass", () => {
    const split = computeDeductedPayoutSplit({
      startingBalanceUsd: CLEAN_CASE.startingBalanceUsd,
      trades: CLEAN_CASE.trades,
      deductedTicketIds: CLEAN_CASE.deductedTicketIds,
      profitSplitPct: CLEAN_CASE.profitSplitPct,
    });
    const report = evaluatePrePayoutForensics(CLEAN_CASE, DEFAULT_AUDIT_POLICY, {
      amlHoldActive: false,
      openBreachCount: 0,
      openRiskCaseCount: 0,
      payoutAutoHoldActive: false,
      adjustedTraderShareUsd: split.traderShareUsd,
      referenceNowMs: Date.parse("2026-12-18T12:00:00Z"),
    });

    assert.equal(report.flaggedCount, 0);
    assert.equal(report.consistencyBreached, false);
    assert.equal(report.additionalProfitNeededToCureUsd, 0);
    assert.equal(report.hasHardComplianceBlock, false);
    assert.equal(report.complianceGates.length, 6);
    assert.ok(report.complianceGates.every((g) => g.status === "pass"));
    assert.equal(report.recommendedAction, "clean_pass");
    assert.equal(report.slaState, "on_track");
    assert.equal(report.requiresFourEyes, false);
  });

  it("flags custom policy rules, lot_size_outlier, losing-trade profit factor, and exact consistency cure math", () => {
    const split = computeDeductedPayoutSplit({
      startingBalanceUsd: RISKY_CASE.startingBalanceUsd,
      trades: RISKY_CASE.trades,
      deductedTicketIds: RISKY_CASE.deductedTicketIds,
      profitSplitPct: RISKY_CASE.profitSplitPct,
    });
    const report = evaluatePrePayoutForensics(RISKY_CASE, DEFAULT_AUDIT_POLICY, {
      amlHoldActive: true,
      amlHoldReason: "Sanctions screening hold",
      openBreachCount: 1,
      openRiskCaseCount: 1,
      payoutAutoHoldActive: true,
      adjustedTraderShareUsd: 6500,
      referenceNowMs: Date.parse("2026-12-18T12:00:00Z"),
    });

    // Total profit = 6000 + 2000 - 500 = 7500; max day = 6000 (80%)
    // Cure needed at 30% cap: ceil(6000 / 0.30 - 7500) = ceil(20000 - 7500) = 12500
    assert.equal(report.totalCycleProfitUsd, 7500);
    assert.equal(report.maxSingleDaySharePct, 80);
    assert.equal(report.consistencyBreached, true);
    assert.equal(report.additionalProfitNeededToCureUsd, 12500);

    // Profit factor = 8000 / 500 = 16
    assert.equal(report.profitFactor, 16);
    assert.equal(report.winCount, 2);
    assert.equal(report.lossCount, 1);

    // TK-R1: medianLots = 1.5, lots = 6.0 -> 4.0x outlier
    const r1 = report.tradeEvals.find((e) => e.ticketId === "TK-R1")!;
    assert.equal(r1.severity, "hard");
    assert.ok(r1.flags.includes("news_window_2m"));
    assert.ok(r1.flags.includes("martingale_doubling"));
    assert.ok(r1.flags.includes("tick_scalp_lt_30s"));
    assert.ok(r1.flags.includes("all_in_gambling"));
    assert.ok(r1.flags.includes("lot_size_outlier"));
    assert.ok(r1.flags.includes("consistency_gt_30"));

    assert.equal(report.hasHardComplianceBlock, true);
    assert.equal(report.requiresFourEyes, true);
    assert.equal(report.slaState, "breached");
    assert.equal(report.recommendedAction, "hard_breach");
    assert.equal(report.complianceGates.find((g) => g.id === "aml-clear")?.status, "block");
    assert.equal(report.complianceGates.find((g) => g.id === "risk-breaches")?.status, "block");
    assert.equal(report.complianceGates.find((g) => g.id === "global-hold")?.status, "warning");
    assert.ok(split.deductedPnlUsd === 6000);
  });

  it("enforces validateAuditDecision guards for deductions, rationale, AML hold, auto-hold, and Four-Eyes", () => {
    assert.ok(
      validateAuditDecision({
        outcome: "partial_deduction",
        deductedTicketIds: [],
        rationale: "Valid rationale text",
        requiresFourEyes: false,
        hasSupervisorSignoff: true,
        amlHoldActive: false,
        payoutAutoHoldActive: false,
      }),
    );

    assert.ok(
      validateAuditDecision({
        outcome: "hard_breach",
        deductedTicketIds: ["TK-1"],
        rationale: "short",
        requiresFourEyes: false,
        hasSupervisorSignoff: true,
        amlHoldActive: false,
        payoutAutoHoldActive: false,
      }),
    );

    assert.ok(
      validateAuditDecision({
        outcome: "clean_pass",
        deductedTicketIds: [],
        rationale: "Looks fine overall",
        requiresFourEyes: false,
        hasSupervisorSignoff: true,
        amlHoldActive: true,
        payoutAutoHoldActive: false,
      }),
    );

    assert.ok(
      validateAuditDecision({
        outcome: "clean_pass",
        deductedTicketIds: [],
        rationale: "Short note",
        requiresFourEyes: false,
        hasSupervisorSignoff: true,
        amlHoldActive: false,
        payoutAutoHoldActive: true,
      }),
    );

    assert.ok(
      validateAuditDecision({
        outcome: "partial_deduction",
        deductedTicketIds: ["TK-1"],
        rationale: "Deducted violating news trade.",
        requiresFourEyes: true,
        hasSupervisorSignoff: false,
        amlHoldActive: false,
        payoutAutoHoldActive: false,
      }),
    );

    assert.equal(
      validateAuditDecision({
        outcome: "partial_deduction",
        deductedTicketIds: ["TK-1"],
        rationale: "Deducted violating news trade after review.",
        requiresFourEyes: true,
        hasSupervisorSignoff: true,
        amlHoldActive: false,
        payoutAutoHoldActive: false,
      }),
      null,
    );
  });

  it("builds itemized statement text and forensic CSV rows", () => {
    const split = computeDeductedPayoutSplit({
      startingBalanceUsd: RISKY_CASE.startingBalanceUsd,
      trades: RISKY_CASE.trades,
      deductedTicketIds: RISKY_CASE.deductedTicketIds,
      profitSplitPct: RISKY_CASE.profitSplitPct,
    });
    const report = evaluatePrePayoutForensics(RISKY_CASE, DEFAULT_AUDIT_POLICY, {
      amlHoldActive: false,
      openBreachCount: 0,
      openRiskCaseCount: 0,
      payoutAutoHoldActive: false,
      adjustedTraderShareUsd: split.traderShareUsd,
      referenceNowMs: Date.parse("2026-12-18T12:00:00Z"),
    });

    const text = buildTraderDeductionStatementText(RISKY_CASE, split, report, "USD");
    assert.ok(text.includes("PAY-RISK-99"));
    assert.ok(text.includes("[DEDUCTED] TK-R1"));
    assert.ok(text.includes("Additional profit needed to cure consistency"));

    const rows = buildPrePayoutAuditCsvRows(RISKY_CASE, split, report);
    assert.equal(rows.length, 3);
    assert.equal(rows[0].deducted, "YES");
    assert.equal(rows[1].deducted, "NO");
    assert.equal(rows[0].consistencyCureUsd, 12500);
  });
});
