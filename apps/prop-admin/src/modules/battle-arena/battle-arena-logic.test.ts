import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type {
  ArenaRoom,
  BattleWalletState,
  ScheduledTournament,
} from "@pfaas/platform-core";
import {
  buildBattlesOperationsCsvRows,
  computeArenaRoomEconomics,
  computeBattlesSuiteEconomics,
  computeTournamentOverlayEconomics,
  evaluateWithdrawalComplianceGate,
  validateIntegrityNote,
  validateTournamentLauncher,
} from "@/modules/battle-arena/battle-arena-logic";

const SAMPLE_TOURNAMENT: ScheduledTournament = {
  id: "bt-1",
  tenantId: "tenant-alpha",
  title: "London Gold Sprint",
  subtitle: "2-hour XAUUSD showdown",
  tier: "sprint",
  status: "live",
  entryFeeUsd: 20,
  prizePoolUsd: 2000,
  startingBalanceUsd: 10000,
  maxDrawdownPct: 6,
  maxDailyDrawdownPct: 4,
  maxOverallDrawdownPct: 6,
  leverage: 50,
  minTradesRequired: 5,
  allowedSymbols: ["XAUUSD"],
  durationLabel: "2 Hours",
  startsAtIso: "2027-01-01T14:00:00.000Z",
  endsAtIso: "2027-01-01T16:00:00.000Z",
  countdownSeconds: 3600,
  participantsCount: 60,
  maxCapacity: 200,
  seasonPointsMultiplier: 1,
  prizeBreakdown: [],
  leaderboard: [],
};

const SAMPLE_ROOM: ArenaRoom = {
  id: "rm-1",
  tenantId: "tenant-alpha",
  title: "1v1 Gold Duel",
  mode: "1v1",
  duration: "15m",
  entryFeeUsd: 50,
  potUsd: 100,
  rakePct: 10,
  startingBalanceUsd: 10000,
  maxDrawdownPct: 5,
  allowedSymbols: ["XAUUSD"],
  status: "live",
  partyCode: "GOLD1",
  remainingSeconds: 600,
  createdAt: "2027-01-01T14:00:00.000Z",
  participants: [
    {
      traderId: "t1",
      handle: "AlphaWolf",
      displayName: "Alpha Wolf",
      eloRating: 1420,
      team: "A",
      ready: true,
      returnPct: 1.5,
      equity: 10150,
      maxDrawdownPct: 0.8,
      tradesCount: 4,
      status: "ACTIVE",
    },
    {
      traderId: "t2",
      handle: "PipHunter",
      displayName: "Pip Hunter",
      eloRating: 1290,
      team: "B",
      ready: true,
      returnPct: -0.4,
      equity: 9960,
      maxDrawdownPct: 1.1,
      tradesCount: 3,
      status: "ACTIVE",
    },
  ],
};

const SAMPLE_WALLET: BattleWalletState = {
  availableUsd: 500,
  escrowedUsd: 100,
  withdrawableUsd: 400,
  lifetimeWinningsUsd: 1200,
  kycVerified: false,
  transactions: [
    {
      id: "tx-1",
      type: "withdrawal",
      amountUsd: -300,
      description: "USDT withdrawal request",
      status: "pending",
      createdAtIso: "2027-01-01T12:00:00.000Z",
    },
    {
      id: "tx-2",
      type: "withdrawal",
      amountUsd: -50,
      description: "Small withdrawal",
      status: "pending",
      createdAtIso: "2027-01-01T12:30:00.000Z",
    },
  ],
};

describe("battle-arena-logic", () => {
  it("computes tournament overlay deficit, surplus, break-even entrants, and fill pct", () => {
    const deficit = computeTournamentOverlayEconomics(SAMPLE_TOURNAMENT);
    assert.equal(deficit.grossEntryRevenueUsd, 1200);
    assert.equal(deficit.overlayExposureUsd, 800);
    assert.equal(deficit.coveragePct, 60);
    assert.equal(deficit.breakEvenEntrants, 100);
    assert.equal(deficit.fillPct, 30);
    assert.equal(deficit.isOverlayRisk, true);

    const surplus = computeTournamentOverlayEconomics({
      entryFeeUsd: 25,
      prizePoolUsd: 1000,
      participantsCount: 80,
      maxCapacity: 100,
    });
    assert.equal(surplus.grossEntryRevenueUsd, 2000);
    assert.equal(surplus.overlayExposureUsd, -1000);
    assert.equal(surplus.isOverlayRisk, false);

    const free = computeTournamentOverlayEconomics({
      entryFeeUsd: 0,
      prizePoolUsd: 500,
      participantsCount: 50,
      maxCapacity: 100,
    });
    assert.equal(free.breakEvenEntrants, null);
    assert.equal(free.isOverlayRisk, false);
  });

  it("computes arena room rake, platform cut, net firm rake, and ELO spread", () => {
    const econ = computeArenaRoomEconomics(SAMPLE_ROOM, 20);
    assert.equal(econ.grossPotUsd, 100);
    assert.equal(econ.totalRakeUsd, 10);
    assert.equal(econ.netPayoutPoolUsd, 90);
    assert.equal(econ.platformCutUsd, 2);
    assert.equal(econ.firmNetRakeUsd, 8);
    assert.equal(econ.eloSpread, 130);
  });

  it("aggregates suite economics and enforces withdrawal KYC compliance gate", () => {
    const rollup = computeBattlesSuiteEconomics({
      tournaments: [SAMPLE_TOURNAMENT],
      arenaRooms: [SAMPLE_ROOM],
      wallet: SAMPLE_WALLET,
      platformRevSharePct: 20,
      withdrawalKycThresholdUsd: 100,
    });
    assert.equal(rollup.liveTournamentsCount, 1);
    assert.equal(rollup.totalOverlayDeficitUsd, 800);
    assert.equal(rollup.activeEscrowPotUsd, 100);
    assert.equal(rollup.projectedArenaFirmRakeUsd, 8);
    assert.equal(rollup.pendingWithdrawalsCount, 2);
    assert.equal(rollup.kycBlockedWithdrawalsCount, 1);

    const blocked = evaluateWithdrawalComplianceGate(
      { amountUsd: -300, status: "pending" },
      { kycVerified: false, kycThresholdUsd: 100, openIntegrityFlagsCount: 2 },
    );
    assert.equal(blocked.canApprove, false);
    assert.equal(blocked.blockers.length, 1);
    assert.equal(blocked.warnings.length, 1);

    const allowed = evaluateWithdrawalComplianceGate(
      { amountUsd: -50, status: "pending" },
      { kycVerified: false, kycThresholdUsd: 100, openIntegrityFlagsCount: 0 },
    );
    assert.equal(allowed.canApprove, true);
  });

  it("validates tournament launcher, integrity notes, and exports operations CSV rows", () => {
    assert.equal(
      validateTournamentLauncher({
        title: "Gold Sprint",
        entryFeeUsd: 20,
        maxEntryCapUsd: 100,
        prizePoolUsd: 2000,
        capacity: 100,
        maxCapacityCap: 500,
        dailyDdPct: 4,
        overallDdPct: 6,
      }).length,
      0,
    );
    assert.ok(
      validateTournamentLauncher({
        title: "",
        entryFeeUsd: 200,
        maxEntryCapUsd: 100,
        prizePoolUsd: 50,
        capacity: 5,
        maxCapacityCap: 500,
        dailyDdPct: 8,
        overallDdPct: 5,
      }).length >= 5,
    );

    assert.ok(validateIntegrityNote("short") !== null);
    assert.equal(validateIntegrityNote("Verified manual trades on MT5"), null);

    const csv = buildBattlesOperationsCsvRows([SAMPLE_TOURNAMENT], [SAMPLE_ROOM], 20);
    assert.equal(csv.length, 2);
    assert.equal(csv[0].Type, "Tournament");
    assert.equal(csv[1].Type, "Arena Room");
  });
});
