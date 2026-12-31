import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Competition } from "@/lib/competitions-operator-store";
import {
  buildCompetitionCloneDraft,
  buildSettlementCsvRows,
  buildStandingsCsvRows,
  computeCompetitionEconomics,
  computePortfolioCompetitionKpis,
  countUnresolvedPayoutBandFlags,
  evaluateEntrantQualification,
  filterCompetitions,
  parseStructuredRules,
} from "@/modules/challenges/competitions-logic";

function makeCompetition(overrides: Partial<Competition> = {}): Competition {
  return {
    id: "COMP-100",
    name: "Q4 Global Sprint",
    tagline: "Top % return wins",
    status: "active",
    templateId: "profit-sprint",
    participants: 100,
    participantCap: 200,
    entryFeeUsd: 50,
    startingBalanceUsd: 100000,
    allowedSymbols: ["EURUSD", "XAUUSD", "NAS100"],
    allowResets: true,
    maxResetsPerEntrant: 2,
    resetFeeUsd: 20,
    prizePool: 10000,
    payoutPlaces: 3,
    split: { first: 50, second: 30, third: 20 },
    startDate: "2026-10-01",
    endDate: "2026-10-31",
    rules: [
      "Max daily loss 4%",
      "Max overall drawdown 8%",
      "Minimum 15 trades to qualify",
      "Consistency score >= 75%",
      "No copy trading between participants",
    ],
    registrationOpen: false,
    paused: false,
    winnersAnnounced: false,
    prizesDistributed: false,
    entrants: [
      { id: "e1", trader: "Alice", status: "approved" },
      { id: "e2", trader: "Bob", status: "pending" },
    ],
    leaderboard: [
      { rank: 1, trader: "Alice", score: 15.5, prizeAmount: 5000 },
      { rank: 2, trader: "Bob", score: 12.0, prizeAmount: 3000 },
    ],
    warRoomEntrants: [
      {
        id: "w1",
        trader: "Alice",
        login: "MT5-101",
        equity: 115500,
        returnPct: 15.5,
        drawdownPct: 3.2,
        trades: 22,
        suspiciousFlags: [],
      },
      {
        id: "w2",
        trader: "Viktor",
        login: "MT5-102",
        equity: 114000,
        returnPct: 14.0,
        drawdownPct: 9.5,
        trades: 10,
        suspiciousFlags: ["HFT Tick-Scalping"],
      },
      {
        id: "w3",
        trader: "Carol",
        login: "MT5-103",
        equity: 112000,
        returnPct: 12.0,
        drawdownPct: 2.1,
        trades: 19,
        suspiciousFlags: ["Correlated Hedging"],
        disqualified: true,
      },
      {
        id: "w4",
        trader: "Dave",
        login: "MT5-104",
        equity: 108000,
        returnPct: 8.0,
        drawdownPct: 1.5,
        trades: 20,
        suspiciousFlags: [],
      },
      {
        id: "w5",
        trader: "Eve",
        login: "MT5-105",
        equity: 104000,
        returnPct: 4.0,
        drawdownPct: 1.1,
        trades: 18,
        suspiciousFlags: ["Outside Top 3 Band"],
      },
    ],
    winners: [],
    ...overrides,
  };
}

describe("competitions-logic", () => {
  it("parses structured rules cleanly and preserves custom rules without duplication", () => {
    const parsed = parseStructuredRules([
      "Max daily loss 4.5%",
      "Max overall drawdown 9%",
      "Minimum 20 trades to qualify",
      "Consistency score ≥ 70%",
      "No copy trading between participants",
      "News straddling prohibited",
    ]);

    assert.equal(parsed.maxDailyLossPct, 4.5);
    assert.equal(parsed.maxOverallDdPct, 9);
    assert.equal(parsed.minTrades, 20);
    assert.equal(parsed.minConsistencyScore, 70);
    assert.deepEqual(parsed.customRules, [
      "No copy trading between participants",
      "News straddling prohibited",
    ]);
  });

  it("computes tournament economics for paid, reset, and non-cash prize tiers", () => {
    const paid = makeCompetition();
    const econ = computeCompetitionEconomics(paid);
    assert.equal(econ.buyInRevenueUsd, 5000);
    assert.equal(econ.estimatedResetsCount, 35);
    assert.equal(econ.resetRevenueUsd, 700);
    assert.equal(econ.grossRevenueUsd, 5700);
    assert.equal(econ.cashPrizeLiabilityUsd, 10000);
    assert.equal(econ.netMarginUsd, -4300);
    assert.equal(econ.coverageRatioPct, 57);
    assert.equal(econ.breakEvenEntrants, 200);
    assert.equal(econ.seatUtilizationPct, 50);
    assert.equal(econ.remainingSeats, 100);

    const tiered = makeCompetition({
      entryFeeUsd: 0,
      allowResets: false,
      participantCap: undefined,
      prizeTiers: [
        { rankFrom: 1, rankTo: 1, kind: "cash", label: "$5K Cash", valueUsd: 5000 },
        { rankFrom: 2, rankTo: 3, kind: "funded-account", label: "$50K Challenge", valueUsd: 300 },
      ],
    });
    const tEcon = computeCompetitionEconomics(tiered);
    assert.equal(tEcon.buyInRevenueUsd, 0);
    assert.equal(tEcon.cashPrizeLiabilityUsd, 5000);
    assert.equal(tEcon.nonCashRewardValueUsd, 600);
    assert.equal(tEcon.totalPrizeLiabilityUsd, 5600);
    assert.equal(tEcon.breakEvenEntrants, null);
    assert.equal(tEcon.seatUtilizationPct, null);
    assert.equal(tEcon.remainingSeats, null);
  });

  it("evaluates entrant qualification and counts only active payout-band flags", () => {
    const comp = makeCompetition();
    assert.equal(countUnresolvedPayoutBandFlags(comp), 1);

    const viktor = comp.warRoomEntrants!.find((w) => w.trader === "Viktor")!;
    const qual = evaluateEntrantQualification(viktor, comp.rules);
    assert.equal(qual.qualified, false);
    assert.equal(qual.reasons.length, 2);
    assert.ok(qual.reasons[0].includes("min trades"));
    assert.ok(qual.reasons[1].includes("DD > cap"));

    const alice = comp.warRoomEntrants!.find((w) => w.trader === "Alice")!;
    assert.equal(evaluateEntrantQualification(alice, comp.rules).qualified, true);
  });

  it("clones drafts cleanly, computes portfolio KPIs, filters, and builds CSV rows", () => {
    const source = makeCompetition({
      prizeSettlement: {
        settledAt: "2026-11-01T00:00:00.000Z",
        settledBy: "Sarah Chen",
        allocations: [
          { rank: 1, trader: "Alice", kind: "cash", rewardLabel: "$5,000 cash", cashUsd: 5000 },
        ],
      },
    });
    const clone = buildCompetitionCloneDraft(source, "COMP-101", 30);
    assert.equal(clone.id, "COMP-101");
    assert.equal(clone.status, "upcoming");
    assert.equal(clone.participants, 0);
    assert.equal(clone.registrationOpen, true);
    assert.equal(clone.startDate, "2026-10-31");
    assert.equal(clone.endDate, "2026-11-30");
    assert.equal(clone.entrants.length, 0);
    assert.equal(clone.warRoomEntrants, undefined);
    assert.equal(clone.prizeSettlement, undefined);

    const kpis = computePortfolioCompetitionKpis([source, clone]);
    assert.equal(kpis.total, 2);
    assert.equal(kpis.active, 1);
    assert.equal(kpis.upcoming, 1);
    assert.equal(kpis.totalParticipants, 100);
    assert.equal(kpis.pendingApprovalsCount, 1);
    assert.equal(kpis.unresolvedIntegrityFlagsCount, 1);

    assert.equal(filterCompetitions([source, clone], "active", "").length, 1);
    assert.equal(filterCompetitions([source, clone], "all", "xauusd").length, 2);
    assert.equal(filterCompetitions([source, clone], "all", "COMP-101").length, 1);

    const standingsCsv = buildStandingsCsvRows(source);
    assert.equal(standingsCsv.length, 5);
    assert.equal(standingsCsv[0].Trader, "Alice");
    assert.equal(standingsCsv[4].Rank, "DQ");

    const settlementCsv = buildSettlementCsvRows(source);
    assert.equal(settlementCsv.length, 1);
    assert.equal(settlementCsv[0]["Cash Paid ($)"], 5000);
  });
});
