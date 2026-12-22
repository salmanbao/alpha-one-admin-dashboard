"use client";

import { useMemo, useState } from "react";
import { Award, Lock, Scale, Sparkles, Trophy } from "lucide-react";
import {
  rankBattleParticipants,
  type EffectiveBattlesPolicy,
  type ScheduledTournament,
  type SeasonStandingRow,
} from "@pfaas/platform-core";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export function SeasonLeadersView({
  seasonLeaderboard,
  tournaments,
  policy,
}: {
  seasonLeaderboard: SeasonStandingRow[];
  tournaments: ScheduledTournament[];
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
