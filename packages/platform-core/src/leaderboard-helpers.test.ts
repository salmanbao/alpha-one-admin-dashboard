import test from "node:test";
import assert from "node:assert/strict";
import {
  computeLeaderboardGap,
  filterAndSortLeaderboard,
  summarizeLeaderboardField,
  type LeaderboardEntryRecord,
} from "./leaderboard-helpers";

const SAMPLE_BOARD: LeaderboardEntryRecord[] = [
  { rank: 1, handle: "MacroVanguard", country: "UK", tier: "Funded Live", returnPct: 24.8, winRate: "69%", profitFactor: 2.64, consistencyPct: 28, payoutsCount: 6, profitUsd: 24800 },
  { rank: 2, handle: "NordicPips", country: "SE", tier: "Funded Live", returnPct: 21.4, winRate: "64%", profitFactor: 2.31, consistencyPct: 31, payoutsCount: 5, profitUsd: 21400 },
  { rank: 3, handle: "GoldVector", country: "AE", tier: "Funded Live", returnPct: 19.1, winRate: "61%", profitFactor: 2.18, consistencyPct: 34, payoutsCount: 4, profitUsd: 19100 },
  { rank: 4, handle: "TokyoSessionX", country: "JP", tier: "Evaluation", returnPct: 14.2, winRate: "62%", profitFactor: 2.04, consistencyPct: 36, payoutsCount: 0, profitUsd: 14200 },
  { rank: 24, handle: "Alex Rivera (You)", country: "US", tier: "Funded Live", returnPct: 13.7, winRate: "66.7%", profitFactor: 6.65, consistencyPct: 32, payoutsCount: 2, profitUsd: 27340, isSelf: true },
];

test("filterAndSortLeaderboard handles tier, region, query, and sorting", () => {
  const fundedEu = filterAndSortLeaderboard(SAMPLE_BOARD, {
    tierFilter: "Funded Live",
    regionFilter: "EU",
  });
  assert.equal(fundedEu.length, 1);
  assert.equal(fundedEu[0].handle, "NordicPips");

  const consistentByPf = filterAndSortLeaderboard(SAMPLE_BOARD, {
    tierFilter: "CONSISTENT",
    sortBy: "pf_desc",
  });
  assert.equal(consistentByPf[0].handle, "Alex Rivera (You)");
  assert.equal(consistentByPf.length, 3);

  const byGain = filterAndSortLeaderboard(SAMPLE_BOARD, {
    tierFilter: "ALL",
    sortBy: "gain_desc",
  });
  assert.equal(byGain[0].handle, "Alex Rivera (You)");
});

test("summarizeLeaderboardField computes leader, median PF, avg win rate, and consistency count", () => {
  const summary = summarizeLeaderboardField(SAMPLE_BOARD.slice(0, 4));
  assert.equal(summary.leaderHandle, "MacroVanguard");
  assert.equal(summary.leaderReturnPct, 24.8);
  assert.equal(summary.medianProfitFactor, 2.25);
  assert.equal(summary.avgWinRatePct, 64);
  assert.equal(summary.consistentCount, 2);
});

test("computeLeaderboardGap calculates return gaps to leader and podium", () => {
  const gap = computeLeaderboardGap(SAMPLE_BOARD[4], SAMPLE_BOARD.slice(0, 4));
  assert.equal(gap.gapToLeaderPct, 11.1);
  assert.equal(gap.podiumThresholdPct, 19.1);
  assert.equal(gap.gapToPodiumPct, 5.4);
  assert.equal(gap.progressToLeaderPct, 55);
});
