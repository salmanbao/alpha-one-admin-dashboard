import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type {
  Breach,
  Challenge,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";
import {
  DEFAULT_LEADERBOARD_CONFIG,
  buildLeaderboardCsvRows,
  buildLeaderboardEntries,
  computeLeaderboardKpis,
  computePrizePoolSummary,
  createFrozenSnapshot,
  formatPublicTraderName,
  rankAndFilterLeaderboard,
  validateLeaderboardConfig,
  validateModerationReason,
  type LeaderboardConfig,
  type LeaderboardOverrideRecord,
  type LeaderboardTraderEntry,
} from "@/modules/challenges/leaderboard-management-logic";

function makeAccount(overrides: Partial<TradingAccount> = {}): TradingAccount {
  return {
    id: "acc-1",
    tenantId: "tenant-alpha",
    traderId: "tr-1",
    traderName: "Liam Smith",
    login: "MT5-1001",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100000,
    equity: 112000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeTrader(overrides: Partial<Trader> = {}): Trader {
  return {
    id: "tr-1",
    tenantId: "tenant-alpha",
    name: "Liam Smith",
    email: "liam@example.com",
    country: "UK",
    status: "active",
    joinedAt: "2026-01-01T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 100000,
    equity: 112000,
    totalPnl: 12000,
    winRate: 62,
    trades: 24,
    ...overrides,
  };
}

function makeEntry(
  overrides: Partial<LeaderboardTraderEntry> = {},
): LeaderboardTraderEntry {
  return {
    accountId: "acc-a",
    login: "MT5-1001",
    traderId: "tr-a",
    traderName: "Liam Smith",
    country: "UK",
    platform: "MT5",
    phase: "funded",
    accountStatus: "active",
    accountSize: 100000,
    balance: 110000,
    equity: 110000,
    profitUsd: 10000,
    gainPct: 10,
    consistencyScore: 82,
    maxDrawdownPct: 2.5,
    riskAdjustedScore: 4,
    trades: 20,
    activeDays: 10,
    daysToTarget: 12,
    totalPayoutsUsd: 4000,
    bestSingleDaySharePct: 30,
    kycVerified: true,
    hasBreach: false,
    anomalies: [],
    hidden: false,
    disqualified: false,
    manualRankOffset: 0,
    exclusionReasons: [],
    ...overrides,
  };
}

describe("leaderboard-management-logic", () => {
  it("builds deterministic entries with anomalies from tenant records", () => {
    const accounts: TradingAccount[] = [
      makeAccount({ id: "acc-1", traderId: "tr-1", traderName: "Liam Smith", equity: 115000, status: "active" }),
      makeAccount({ id: "acc-2", traderId: "tr-2", traderName: "Emma Wilson", equity: 105000, status: "breached", phase: "phase-1", type: "challenge" }),
    ];
    const traders: Trader[] = [
      makeTrader({ id: "tr-1", name: "Liam Smith", country: "UK", trades: 28 }),
      makeTrader({ id: "tr-2", name: "Emma Wilson", country: "US", trades: 3 }),
    ];
    const challenges: Challenge[] = [
      {
        id: "ch-1",
        tenantId: "tenant-alpha",
        traderId: "tr-1",
        traderName: "Liam Smith",
        name: "100K Pro",
        phase: "funded",
        accountSize: 100000,
        profitTarget: 10000,
        maxDrawdown: 10000,
        dailyDrawdown: 5000,
        progressPct: 100,
        daysLeft: 0,
        currentProfit: 15000,
        status: "funded",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ];
    const breaches: Breach[] = [
      {
        id: "br-1",
        tenantId: "tenant-alpha",
        traderId: "tr-2",
        traderName: "Emma Wilson",
        accountId: "acc-2",
        type: "daily-drawdown",
        rule: "Max daily loss 5%",
        triggeredAt: "2026-01-05T00:00:00.000Z",
        severity: "critical",
        status: "open",
      },
    ];
    const payouts: Payout[] = [
      {
        id: "pay-1",
        tenantId: "tenant-alpha",
        traderId: "tr-1",
        traderName: "Liam Smith",
        accountId: "acc-1",
        amount: 4500,
        currency: "USD",
        method: "bank-transfer",
        status: "paid",
        profitSplit: 80,
        createdAt: "2026-01-10T00:00:00.000Z",
        reference: "PAY-001",
      },
    ];
    const kyc = [{ traderId: "tr-1", status: "approved" }];
    const overrides: Record<string, LeaderboardOverrideRecord> = {
      "acc-2": {
        accountId: "acc-2",
        hidden: true,
        disqualified: false,
        manualRankOffset: 0,
        reason: "Under review",
        updatedBy: "Admin",
        updatedAt: "2026-01-11T00:00:00.000Z",
      },
    };

    const run1 = buildLeaderboardEntries({ accounts, traders, challenges, breaches, payouts, kyc, overrides });
    const run2 = buildLeaderboardEntries({ accounts, traders, challenges, breaches, payouts, kyc, overrides });
    assert.deepEqual(run1, run2);

    const acc1 = run1.find((e) => e.accountId === "acc-1")!;
    assert.equal(acc1.gainPct, 15);
    assert.equal(acc1.totalPayoutsUsd, 4500);
    assert.equal(acc1.kycVerified, true);

    const acc2 = run1.find((e) => e.accountId === "acc-2")!;
    assert.equal(acc2.hasBreach, true);
    assert.equal(acc2.hidden, true);
    assert.ok(acc2.anomalies.includes("open_breach"));
    assert.ok(acc2.anomalies.includes("low_trade_count"));
  });

  it("re-ranks dynamically across all 5 metrics and 3 tie-breakers", () => {
    const entries: LeaderboardTraderEntry[] = [
      makeEntry({ accountId: "a", gainPct: 20, profitUsd: 2000, accountSize: 10000, consistencyScore: 70, riskAdjustedScore: 2.5, totalPayoutsUsd: 500, trades: 15, daysToTarget: 10, maxDrawdownPct: 8 }),
      makeEntry({ accountId: "b", gainPct: 12, profitUsd: 24000, accountSize: 200000, consistencyScore: 95, riskAdjustedScore: 6.0, totalPayoutsUsd: 9000, trades: 40, daysToTarget: 20, maxDrawdownPct: 2 }),
      makeEntry({ accountId: "c", gainPct: 10, profitUsd: 5000, accountSize: 50000, consistencyScore: 88, riskAdjustedScore: 3.2, totalPayoutsUsd: 12000, trades: 30, daysToTarget: 5, maxDrawdownPct: 3 }),
    ];

    const byPct = rankAndFilterLeaderboard(entries, { ...DEFAULT_LEADERBOARD_CONFIG, metric: "profit-pct" });
    assert.deepEqual(byPct.ranked.map((e) => e.accountId), ["a", "b", "c"]);

    const byUsd = rankAndFilterLeaderboard(entries, { ...DEFAULT_LEADERBOARD_CONFIG, metric: "profit-usd" });
    assert.deepEqual(byUsd.ranked.map((e) => e.accountId), ["b", "c", "a"]);

    const byCons = rankAndFilterLeaderboard(entries, { ...DEFAULT_LEADERBOARD_CONFIG, metric: "consistency" });
    assert.deepEqual(byCons.ranked.map((e) => e.accountId), ["b", "c", "a"]);

    const byRisk = rankAndFilterLeaderboard(entries, { ...DEFAULT_LEADERBOARD_CONFIG, metric: "risk-adjusted" });
    assert.deepEqual(byRisk.ranked.map((e) => e.accountId), ["b", "c", "a"]);

    const byPayout = rankAndFilterLeaderboard(entries, { ...DEFAULT_LEADERBOARD_CONFIG, metric: "payouts-usd" });
    assert.deepEqual(byPayout.ranked.map((e) => e.accountId), ["c", "b", "a"]);

    // Tie-breakers when primary metric ties
    const tied = [
      makeEntry({ accountId: "t1", gainPct: 10, trades: 12, daysToTarget: 20, maxDrawdownPct: 4.5 }),
      makeEntry({ accountId: "t2", gainPct: 10, trades: 35, daysToTarget: 15, maxDrawdownPct: 5.5 }),
      makeEntry({ accountId: "t3", gainPct: 10, trades: 10, daysToTarget: 6, maxDrawdownPct: 1.5 }),
    ];
    assert.equal(rankAndFilterLeaderboard(tied, { ...DEFAULT_LEADERBOARD_CONFIG, tieBreaker: "trades" }).ranked[0].accountId, "t2");
    assert.equal(rankAndFilterLeaderboard(tied, { ...DEFAULT_LEADERBOARD_CONFIG, tieBreaker: "speed" }).ranked[0].accountId, "t3");
    assert.equal(rankAndFilterLeaderboard(tied, { ...DEFAULT_LEADERBOARD_CONFIG, tieBreaker: "lower-dd" }).ranked[0].accountId, "t3");
  });

  it("enforces eligibility filters, topN cap, and manual rank offsets cleanly", () => {
    const entries = [
      makeEntry({ accountId: "r1", phase: "funded", accountSize: 100000, gainPct: 18, trades: 20, activeDays: 10, kycVerified: true }),
      makeEntry({ accountId: "r2", phase: "funded", accountSize: 50000, gainPct: 15, trades: 12, activeDays: 8, kycVerified: false }),
      makeEntry({ accountId: "r3", phase: "phase-1", accountSize: 25000, gainPct: 22, trades: 25, activeDays: 7, kycVerified: true }),
      makeEntry({ accountId: "r4", phase: "funded", accountSize: 200000, gainPct: 14, trades: 3, activeDays: 5, kycVerified: true }),
      makeEntry({ accountId: "r5", phase: "funded", accountSize: 100000, gainPct: 11, trades: 14, activeDays: 6, hasBreach: true }),
      makeEntry({ accountId: "r6", phase: "funded", accountSize: 100000, gainPct: 25, trades: 18, activeDays: 9, disqualified: true, moderationReason: "Copy-ring collusion" }),
      makeEntry({ accountId: "r7", phase: "funded", accountSize: 100000, gainPct: 10, trades: 18, activeDays: 9, hidden: true }),
    ];

    const cfg: LeaderboardConfig = {
      ...DEFAULT_LEADERBOARD_CONFIG,
      segment: "funded",
      requireKyc: true,
      minTrades: 5,
      excludeBreached: true,
      topNLimit: 10,
    };

    const res = rankAndFilterLeaderboard(entries, cfg);
    assert.deepEqual(res.ranked.map((e) => e.accountId), ["r1"]);
    assert.equal(res.excluded.length, 6);

    // Manual rank offset pushes #2 to #1 without duplicating ranks
    const pinEntries = [
      makeEntry({ accountId: "p1", gainPct: 15, manualRankOffset: 0 }),
      makeEntry({ accountId: "p2", gainPct: 12, manualRankOffset: -1 }),
      makeEntry({ accountId: "p3", gainPct: 10, manualRankOffset: 0 }),
    ];
    const pinned = rankAndFilterLeaderboard(pinEntries, DEFAULT_LEADERBOARD_CONFIG);
    assert.deepEqual(pinned.ranked.map((e) => e.accountId), ["p2", "p1", "p3"]);
    assert.deepEqual(pinned.ranked.map((e) => e.displayRank), [1, 2, 3]);
  });

  it("anonymizes trader names, computes prize summaries, validates configs & builds snapshots/CSV", () => {
    assert.equal(formatPublicTraderName("Liam Smith", true), "Liam S.");
    assert.equal(formatPublicTraderName("Liam Smith", false), "Liam Smith");
    assert.equal(formatPublicTraderName("Cher", true), "Cher");

    const entries = [
      makeEntry({ accountId: "w1", traderName: "Liam Smith", gainPct: 19 }),
      makeEntry({ accountId: "w2", traderName: "Emma Wilson", gainPct: 16 }),
      makeEntry({ accountId: "w3", traderName: "Noah Brown", gainPct: 14 }),
    ];
    const { ranked, excluded } = rankAndFilterLeaderboard(entries, DEFAULT_LEADERBOARD_CONFIG);

    assert.equal(ranked[0].assignedPrize?.cashValueUsd, 2500);
    assert.equal(ranked[1].assignedPrize?.cashValueUsd, 1500);
    assert.equal(ranked[2].assignedPrize?.cashValueUsd, 750);

    const prizeSummary = computePrizePoolSummary(ranked, DEFAULT_LEADERBOARD_CONFIG.prizeTiers);
    assert.equal(prizeSummary.awardedCashUsd, 4750);
    assert.equal(prizeSummary.configuredCashBudgetUsd, 6500);
    assert.equal(prizeSummary.prizeWinnersCount, 3);

    const snap = createFrozenSnapshot({
      label: "December 2026 Final",
      ranked,
      config: DEFAULT_LEADERBOARD_CONFIG,
      actor: "Sarah Chen",
      at: "2026-12-31T00:00:00.000Z",
    });
    assert.equal(snap.totalPrizeLiabilityUsd, 4750);
    assert.equal(snap.topWinners[0].publicName, "Liam S.");

    const kpis = computeLeaderboardKpis(entries, ranked, excluded, DEFAULT_LEADERBOARD_CONFIG, [snap]);
    assert.equal(kpis.rankedCount, 3);
    assert.equal(kpis.snapshotCount, 1);

    const csv = buildLeaderboardCsvRows(ranked, DEFAULT_LEADERBOARD_CONFIG);
    assert.equal(csv.length, 3);
    assert.equal(csv[0]["Public Name"], "Liam S.");
    assert.equal(csv[0]["Prize Cash ($)"], 2500);

    // Validation checks
    assert.equal(validateLeaderboardConfig(DEFAULT_LEADERBOARD_CONFIG).length, 0);
    const badCfg: LeaderboardConfig = {
      ...DEFAULT_LEADERBOARD_CONFIG,
      minTrades: -1,
      topNLimit: 2,
      prizeTiers: [
        { id: "a", rankFrom: 1, rankTo: 3, rewardLabel: "A", cashValueUsd: 500, challengeGrantSizeUsd: 0 },
        { id: "b", rankFrom: 3, rankTo: 5, rewardLabel: "B", cashValueUsd: 200, challengeGrantSizeUsd: 0 },
      ],
    };
    const errs = validateLeaderboardConfig(badCfg);
    assert.ok(errs.length >= 3);

    assert.ok(validateModerationReason("short") !== null);
    assert.equal(validateModerationReason("Copy-ring collusion confirmed"), null);
  });
});
