"use client";

import { useMemo, useState } from "react";
import { Award, Clock, Lock, Scale, Sparkles, Target, Trophy } from "lucide-react";
import {
  rankBattleParticipants,
  type EffectiveBattlesPolicy,
  type ScheduledTournament,
  type SeasonStandingRow,
  type TraderBattleProfile,
} from "@pfaas/platform-core";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export function SeasonLeadersView({
  seasonLeaderboard,
  tournaments,
  traderProfile,
  policy,
}: {
  seasonLeaderboard: SeasonStandingRow[];
  tournaments: ScheduledTournament[];
  traderProfile: TraderBattleProfile;
  policy: EffectiveBattlesPolicy;
}) {
  const [boardTab, setBoardTab] = useState<"season" | "elo" | "live_tournament">("season");
  const liveWithEntries = useMemo(
    () => tournaments.filter((t) => t.leaderboard.length > 0),
    [tournaments],
  );
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>(
    () => liveWithEntries[0]?.id ?? "",
  );

  const selectedTournament = useMemo(
    () =>
      liveWithEntries.find((t) => t.id === selectedTournamentId) ?? liveWithEntries[0],
    [liveWithEntries, selectedTournamentId],
  );

  const rankedBySeason = useMemo(
    () => [...seasonLeaderboard].sort((a, b) => b.seasonPoints - a.seasonPoints),
    [seasonLeaderboard],
  );

  const rankedByElo = useMemo(
    () => [...seasonLeaderboard].sort((a, b) => b.eloRating - a.eloRating),
    [seasonLeaderboard],
  );

  const rankedLiveEntries = useMemo(() => {
    if (!selectedTournament) return [];
    return rankBattleParticipants(
      selectedTournament.leaderboard,
      selectedTournament.minTradesRequired,
    );
  }, [selectedTournament]);

  if (!policy.subModules.elo_season_leagues) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <h3 className="text-base font-semibold text-foreground">
            ELO Ratings & Season Leagues Disabled
          </h3>
          <p className="max-w-md text-sm text-muted-foreground">
            Your prop firm has not enabled ELO Duel Standings and Seasonal Points Leagues.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Season Header & Mode Switch */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
            <Sparkles className="h-3.5 w-3.5" />
            Season 4 Winter League · $100,000 End-of-Season Pool · {policy.championshipPointsMultiplier}x Championship Points
          </div>
          <h2 className="mt-0.5 text-base font-semibold text-foreground">
            Season Leaders, ELO Duel Standings & Live Tie-Breaker Rankings
          </h2>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {(
            [
              { id: "season", label: "Season Points" },
              { id: "elo", label: "ELO Duel Rating" },
              { id: "live_tournament", label: "Live Tournament" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setBoardTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                boardTab === t.id
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Personal Season Progress Card + End-of-Season Reward Tiers */}
      {(() => {
        const myIndex = rankedBySeason.findIndex((r) => r.isCurrentUser);
        const myRank = myIndex >= 0 ? myIndex + 1 : rankedBySeason.length + 1;
        const myPoints =
          myIndex >= 0 ? rankedBySeason[myIndex].seasonPoints : traderProfile.seasonPoints;
        const nextTierTargetIndex = myRank > 3 ? 2 : 0;
        const nextTierRow = rankedBySeason[nextTierTargetIndex];
        const nextTierPts = nextTierRow ? nextTierRow.seasonPoints : myPoints + 250;
        const ptsNeeded = Math.max(0, nextTierPts - myPoints + 1);
        const nextTierLabel =
          myRank > 3
            ? "Top 3 Tier ($10,000 + $100K Funded Challenge)"
            : myRank > 1
              ? "#1 Champion ($25,000 + $200K Funded Challenge)"
              : "Holding #1 Champion Seat";
        const progressPct = Math.min(100, Math.round((myPoints / Math.max(1, nextTierPts)) * 100));

        return (
          <Card>
            <CardContent className="space-y-4 p-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 font-mono tabular-nums">
                <div>
                  <p className="font-sans text-xs text-muted-foreground">Your Season Rank</p>
                  <p className="mt-1 text-xl font-bold text-foreground">
                    #{myRank} <span className="text-xs font-normal text-muted-foreground">/ 1,420</span>
                  </p>
                </div>
                <div>
                  <p className="font-sans text-xs text-muted-foreground">Total Season Points</p>
                  <p className="mt-1 text-xl font-bold text-primary">
                    {myPoints.toLocaleString()} pts
                  </p>
                </div>
                <div>
                  <p className="font-sans text-xs text-muted-foreground">Distance to Next Prize Tier</p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Target className="h-4 w-4 text-emerald-500" />
                    {ptsNeeded === 0 ? "Leading Season!" : `${ptsNeeded.toLocaleString()} pts needed`}
                  </p>
                  <p className="font-sans text-[11px] text-muted-foreground">{nextTierLabel}</p>
                </div>
                <div>
                  <p className="font-sans text-xs text-muted-foreground">Days Remaining in Season</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xl font-bold text-foreground">
                    <Clock className="h-4 w-4 text-amber-500" />
                    14d 06h
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Progress toward {nextTierLabel}</span>
                  <span className="font-mono tabular-nums text-foreground">{progressPct}%</span>
                </div>
                <Progress value={progressPct} className="h-1.5" />
              </div>

              <div className="grid gap-2 border-t border-border pt-3 text-xs sm:grid-cols-4">
                {[
                  { tier: "1st Place", reward: "$25,000 + $200K Funded" },
                  { tier: "2nd – 3rd", reward: "$10,000 + $100K Funded" },
                  { tier: "4th – 10th", reward: "$2,500 + $50K Funded" },
                  { tier: "11th – 50th", reward: "$500 + Battle Tickets" },
                ].map((prize) => (
                  <div
                    key={prize.tier}
                    className="rounded-md border border-border/70 bg-muted/25 px-3 py-2"
                  >
                    <p className="font-semibold text-foreground">{prize.tier}</p>
                    <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                      {prize.reward}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Main Standings Table */}
      {boardTab !== "live_tournament" ? (
        <Card>
          <CardHeader className="border-b border-border pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {boardTab === "season" ? (
                  <Trophy className="h-4 w-4 text-amber-500" />
                ) : (
                  <Award className="h-4 w-4 text-primary" />
                )}
                <h3 className="text-sm font-semibold text-foreground">
                  {boardTab === "season"
                    ? "Cumulative Season Points Leaderboard"
                    : "All-Time ELO Duel Rating Leaderboard (1200 Baseline)"}
                </h3>
              </div>
              <span className="text-xs text-muted-foreground">
                Verified battle accounts only
              </span>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Trader</th>
                  <th className="px-4 py-3 text-right">Season Pts</th>
                  <th className="px-4 py-3 text-right">ELO Rating</th>
                  <th className="px-4 py-3 text-right">W / L</th>
                  <th className="px-4 py-3 text-right">Win Rate</th>
                  <th className="px-4 py-3 text-right">Best Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono tabular-nums">
                {(boardTab === "season" ? rankedBySeason : rankedByElo).map((row, idx) => (
                  <tr
                    key={row.traderId}
                    className={row.isCurrentUser ? "bg-primary/5" : "hover:bg-muted/30"}
                  >
                    <td className="px-4 py-3 font-bold text-foreground">#{idx + 1}</td>
                    <td className="px-4 py-3 font-sans">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{row.displayName}</span>
                        <span className="text-muted-foreground">{row.handle}</span>
                        {row.isCurrentUser && (
                          <span className="font-semibold text-primary">· You</span>
                        )}
                        {row.hasDoublePointsBoost && (
                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                            · 2x Boost
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-foreground">
                      {row.seasonPoints.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-primary">
                      {row.eloRating}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {row.wins}W-{row.losses}L
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-600 dark:text-emerald-400">
                      {row.winRatePct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-600 dark:text-emerald-400">
                      +{row.bestReturnPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="border-b border-border pb-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Live Tournament Streaming Leaderboard (% Return)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Formula: % Return = ((Current Equity − Starting Balance) / Starting Balance) × 100
                </p>
              </div>
              <select
                aria-label="Select tournament leaderboard"
                value={selectedTournament?.id ?? ""}
                onChange={(e) => setSelectedTournamentId(e.target.value)}
                className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground"
              >
                {liveWithEntries.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Trader / Account</th>
                  <th className="px-4 py-3 text-right">% Return</th>
                  <th className="px-4 py-3 text-right">Max Intraday DD</th>
                  <th className="px-4 py-3 text-right">Win Rate</th>
                  <th className="px-4 py-3 text-right">Trades</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono tabular-nums">
                {rankedLiveEntries.map((entry, idx) => (
                  <tr
                    key={entry.accountCode}
                    className={entry.isCurrentUser ? "bg-primary/5" : "hover:bg-muted/30"}
                  >
                    <td className="px-4 py-3 font-bold text-foreground">#{idx + 1}</td>
                    <td className="px-4 py-3 font-sans">
                      <span className="font-semibold text-foreground">{entry.handle}</span>
                      <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                        {entry.accountCode}
                      </span>
                      {entry.isCurrentUser && (
                        <span className="ml-1.5 font-semibold text-primary">· You</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                      {entry.returnPct >= 0 ? "+" : ""}
                      {entry.returnPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-3 text-right text-foreground">
                      {entry.maxIntradayDrawdownPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-3 text-right text-foreground">
                      {entry.winRatePct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {entry.tradesCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* 4-Step Deterministic Tie-Breaker Spec Panel */}
      <Card>
        <CardContent className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:gap-4">
          <Scale className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="space-y-1 text-xs">
            <h4 className="font-semibold text-foreground">
              4-Step Deterministic Tie-Breaker Protocol
            </h4>
            <p className="text-muted-foreground">
              When two contenders finish with identical net % Return (for example +3.65% in the XAUUSD Sprint),
              final placement is automatically resolved in order: (1) Minimum activity met ({policy.antiAbuse.minTradesRequired}+ trades),
              (2) Lowest maximum intraday drawdown %, (3) Higher closed-trade win rate %, and (4) Earlier timestamp of reaching high-water mark (HWM).
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
