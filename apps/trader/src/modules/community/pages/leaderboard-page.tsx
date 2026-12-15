"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Globe,
  Medal,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Terminal,
  Trophy,
} from "lucide-react";
import {
  computeLeaderboardGap,
  deriveInitials,
  filterAndSortLeaderboard,
  summarizeLeaderboardField,
  summarizeTradePerformance,
  type LeaderboardEntryRecord,
  type LeaderboardRegionFilter,
  type LeaderboardSortBy,
  type LeaderboardTierFilter,
} from "@pfaas/platform-core";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";
import { getActiveAccount, useTraderStore } from "@/lib/trader-store";

const BASE_LEADERBOARD: LeaderboardEntryRecord[] = [
  { rank: 1, handle: "MacroVanguard", country: "UK", tier: "Funded Live", returnPct: 24.8, winRate: "69%", profitFactor: 2.64, consistencyPct: 28, payoutsCount: 6, profitUsd: 24800 },
  { rank: 2, handle: "NordicPips", country: "SE", tier: "Funded Live", returnPct: 21.4, winRate: "64%", profitFactor: 2.31, consistencyPct: 31, payoutsCount: 5, profitUsd: 21400 },
  { rank: 3, handle: "GoldVector", country: "AE", tier: "Funded Live", returnPct: 19.1, winRate: "61%", profitFactor: 2.18, consistencyPct: 34, payoutsCount: 4, profitUsd: 19100 },
  { rank: 4, handle: "LondonOpenFX", country: "DE", tier: "Funded Live", returnPct: 16.5, winRate: "58%", profitFactor: 1.96, consistencyPct: 29, payoutsCount: 4, profitUsd: 16500 },
  { rank: 5, handle: "TokyoSessionX", country: "JP", tier: "Evaluation", returnPct: 14.2, winRate: "62%", profitFactor: 2.04, consistencyPct: 36, payoutsCount: 0, profitUsd: 14200 },
  { rank: 6, handle: "ZurichYield", country: "CH", tier: "Funded Live", returnPct: 12.9, winRate: "66%", profitFactor: 2.11, consistencyPct: 25, payoutsCount: 3, profitUsd: 12900 },
  { rank: 7, handle: "ApexQuantNY", country: "US", tier: "Funded Live", returnPct: 11.3, winRate: "57%", profitFactor: 1.88, consistencyPct: 33, payoutsCount: 3, profitUsd: 11300 },
  { rank: 8, handle: "MapleScalper", country: "CA", tier: "Evaluation", returnPct: 9.8, winRate: "55%", profitFactor: 1.79, consistencyPct: 38, payoutsCount: 0, profitUsd: 9800 },
];

const TIER_TABS: { id: LeaderboardTierFilter; label: string }[] = [
  { id: "ALL", label: "All Verified" },
  { id: "Funded Live", label: "Funded Live" },
  { id: "Evaluation", label: "Evaluation" },
  { id: "CONSISTENT", label: "Consistent (<=33%)" },
];

function podiumHeaderClass(rank: number): string {
  if (rank === 1) {
    return "border-b border-amber-500/20 bg-gradient-to-br from-amber-500/[0.12] via-card to-card";
  }
  if (rank === 2) {
    return "border-b border-slate-500/20 bg-gradient-to-br from-slate-500/[0.09] via-card to-card";
  }
  return "border-b border-orange-500/20 bg-gradient-to-br from-orange-500/[0.09] via-card to-card";
}

function rankMedalIcon(rank: number) {
  if (rank === 1) {
    return <Trophy className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />;
  }
  if (rank === 2) {
    return <Medal className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-300" />;
  }
  if (rank === 3) {
    return <Medal className="h-4 w-4 shrink-0 text-amber-800/85 dark:text-amber-500/85" />;
  }
  return null;
}

function deltaLabel(diff: number, suffix: string, invertGood = false): { text: string; positive: boolean } {
  const rounded = Number(diff.toFixed(2));
  if (rounded === 0) return { text: "Parity", positive: true };
  const sign = rounded > 0 ? "+" : "";
  const isPositive = invertGood ? rounded < 0 : rounded > 0;
  return { text: `${sign}${rounded}${suffix}`, positive: isPositive };
}

export function LeaderboardPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const perf = summarizeTradePerformance(
    store.closedTrades.filter((t) => t.accountId === active.id),
  );

  const [tierFilter, setTierFilter] = useState<LeaderboardTierFilter>("ALL");
  const [regionFilter, setRegionFilter] = useState<LeaderboardRegionFilter>("ALL");
  const [sortBy, setSortBy] = useState<LeaderboardSortBy>("return_desc");
  const [query, setQuery] = useState("");
  const [selectedTrader, setSelectedTrader] = useState<LeaderboardEntryRecord | null>(null);

  const selfReturnPct = Number(
    (
      ((active.equity - active.startingBalance + active.totalWithdrawnUsd) /
        active.startingBalance) *
      100
    ).toFixed(1),
  );

  const selfRow: LeaderboardEntryRecord = useMemo(
    () => ({
      rank: 24,
      handle: `${store.profile.fullName} (You)`,
      country: "US",
      tier: active.phase === "funded" ? "Funded Live" : "Evaluation",
      returnPct: selfReturnPct,
      winRate: `${perf.winRatePct}%`,
      profitFactor: perf.profitFactor,
      consistencyPct: 32,
      payoutsCount: active.completedPayouts,
      profitUsd: Math.round(active.equity - active.startingBalance + active.totalWithdrawnUsd),
      isSelf: true,
    }),
    [
      store.profile.fullName,
      active.phase,
      active.completedPayouts,
      active.equity,
      active.startingBalance,
      active.totalWithdrawnUsd,
      selfReturnPct,
      perf.winRatePct,
      perf.profitFactor,
    ],
  );

  const allEntries = useMemo(() => [...BASE_LEADERBOARD, selfRow], [selfRow]);
  const podiumEntries = useMemo(() => BASE_LEADERBOARD.slice(0, 3), []);
  const summary = useMemo(() => summarizeLeaderboardField(allEntries), [allEntries]);
  const gap = useMemo(() => computeLeaderboardGap(selfRow, BASE_LEADERBOARD), [selfRow]);

  const rows = useMemo(
    () =>
      filterAndSortLeaderboard(allEntries, {
        tierFilter,
        regionFilter,
        query,
        sortBy,
      }),
    [allEntries, tierFilter, regionFilter, query, sortBy],
  );

  const hasActiveFilters =
    tierFilter !== "ALL" || regionFilter !== "ALL" || query.trim() !== "" || sortBy !== "return_desc";

  const resetFilters = () => {
    setTierFilter("ALL");
    setRegionFilter("ALL");
    setSortBy("return_desc");
    setQuery("");
  };

  const maxReturn = Math.max(1, summary.leaderReturnPct || 24.8);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Global Funded Leaderboard"
        description="Verified monthly net return, profit factor, and single-day consistency standings across active Apex Markets traders."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/competitions" className="whitespace-nowrap">
                <Trophy className="mr-1.5 h-4 w-4" />
                Live Competitions
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/performance-analytics" className="whitespace-nowrap">
                <BarChart3 className="mr-1.5 h-4 w-4" />
                My Performance
              </Link>
            </Button>
          </div>
        }
      />

      {/* Full-width 4-column KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiMetricCard
          label="Leader Benchmark"
          value={`+${summary.leaderReturnPct}%`}
          hint={`${summary.leaderHandle} · Top verified return`}
          tone="positive"
          icon={<Trophy className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Your Global Rank"
          value={`#${selfRow.rank}`}
          hint={`${selfReturnPct >= 0 ? "+" : ""}${selfReturnPct}% net · ${active.label}`}
          tone={selfReturnPct >= 0 ? "positive" : "default"}
          icon={<Target className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Median Field PF"
          value={summary.medianProfitFactor.toFixed(2)}
          hint={`Avg win rate ${summary.avgWinRatePct}% across verified field`}
          icon={<Scale className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Consistency Compliance"
          value={`${summary.consistentCount} / ${allEntries.length}`}
          hint="Single-day profit share <=33% threshold"
          tone="positive"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      {/* Focal Showcase: Top 3 Podium Cards + Dark Forest-Emerald Personal Standing Gap Card */}
      <div className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
        <div className="grid gap-4 sm:grid-cols-3 lg:col-span-8">
          {podiumEntries.map((trader) => {
            const initials = deriveInitials(trader.handle);
            const isFirst = trader.rank === 1;
            return (
              <Card
                key={trader.handle}
                onClick={() => setSelectedTrader(trader)}
                className="group flex cursor-pointer flex-col justify-between gap-0 overflow-hidden border-border/85 py-0 shadow-xs transition-all hover:border-primary/45 hover:shadow-sm"
              >
                <div>
                  <CardHeader
                    className={`flex flex-row items-center justify-between gap-2 px-5 pt-4 pb-3 [.border-b]:pb-3 ${podiumHeaderClass(trader.rank)}`}
                  >
                    <div className="flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums">
                      {rankMedalIcon(trader.rank)}
                      <span className={isFirst ? "text-amber-700 dark:text-amber-300" : "text-foreground"}>
                        #{trader.rank}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {trader.tier}
                    </span>
                  </CardHeader>

                  <CardContent className="space-y-4 px-5 pt-4 pb-4">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-9 w-9 shrink-0 border border-border/80">
                        <AvatarFallback
                          className={
                            isFirst
                              ? "bg-amber-500/15 text-xs font-semibold text-amber-800 dark:text-amber-300"
                              : "bg-muted text-xs font-semibold text-foreground/85"
                          }
                        >
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground">
                          {trader.handle}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className="font-mono">{trader.country}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {trader.payoutsCount} {trader.payoutsCount === 1 ? "payout" : "payouts"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-3 border-t border-border/60 pt-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-muted-foreground">Net Return</div>
                        <div className="font-serif text-[22px] leading-tight font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          +{trader.returnPct}%
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-[11px] font-medium text-muted-foreground">Net Gain</div>
                        <div className="font-mono text-[13px] font-semibold text-foreground tabular-nums">
                          {formatUsd(trader.profitUsd, true)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-3 text-xs">
                      <div>
                        <div className="text-[11px] text-muted-foreground">Win</div>
                        <div className="mt-0.5 font-mono font-semibold text-foreground tabular-nums">
                          {trader.winRate}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">PF</div>
                        <div className="mt-0.5 font-mono font-semibold text-foreground tabular-nums">
                          {trader.profitFactor.toFixed(2)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">Best Day</div>
                        <div
                          className={`mt-0.5 font-mono font-semibold tabular-nums ${
                            trader.consistencyPct <= 33
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-amber-700 dark:text-amber-400"
                          }`}
                        >
                          {trader.consistencyPct}%
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </div>

                <div className="flex items-center justify-between border-t border-border/60 bg-muted/25 px-5 py-2.5 text-xs font-medium text-primary">
                  <span>Compare vs You</span>
                  <ArrowLeftRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Card>
            );
          })}
        </div>

        {/* Single Dark Anchor Card: Personal Standing & Podium Pursuit */}
        <Card className="relative flex flex-col justify-between gap-0 overflow-hidden border-[#2c4736]/75 bg-gradient-to-br from-[#13221a] via-[#17291f] to-[#0f1914] py-0 text-white shadow-sm lg:col-span-4">
          <CardHeader className="border-b border-white/15 px-5 pt-5 pb-3.5 [.border-b]:pb-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#96dfb0]">Your Verified Standing</span>
              <span className="font-mono text-white/75 tabular-nums">
                #{selfRow.rank} Global
              </span>
            </div>
            <CardTitle className="mt-1 text-lg font-semibold text-white">
              {store.profile.fullName}
            </CardTitle>
            <CardDescription className="text-xs text-white/70">
              {active.label} · {selfRow.tier}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 px-5 py-4">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-[11px] text-white/70">Account Return</div>
                <div className="font-serif text-3xl font-semibold text-[#8ee0aa] tabular-nums">
                  {selfReturnPct >= 0 ? "+" : ""}
                  {selfReturnPct}%
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-white/70">Cumulative Net</div>
                <div className="font-mono text-base font-semibold text-white tabular-nums">
                  {formatUsd(selfRow.profitUsd, true)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/75">Pace vs #1 ({summary.leaderHandle})</span>
                <span className="font-mono font-semibold text-[#8ee0aa] tabular-nums">
                  {gap.progressToLeaderPct}%
                </span>
              </div>
              <Progress
                value={gap.progressToLeaderPct}
                className="h-2 bg-white/15 [&>div]:bg-[#8ee0aa]"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-white/15 pt-3 text-xs">
              <div>
                <div className="text-[11px] text-white/65">To Podium #3</div>
                <div className="mt-0.5 font-mono font-semibold text-white tabular-nums">
                  +{gap.gapToPodiumPct}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-white/65">To Leader #1</div>
                <div className="mt-0.5 font-mono font-semibold text-white tabular-nums">
                  +{gap.gapToLeaderPct}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-white/65">Best Day</div>
                <div className="mt-0.5 flex items-center gap-1 font-mono font-semibold text-[#8ee0aa] tabular-nums">
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                  {selfRow.consistencyPct}%
                </div>
              </div>
            </div>
          </CardContent>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/15 bg-black/20 px-5 py-3.5">
            <Button
              size="sm"
              className="flex-1 bg-white text-[#102018] hover:bg-white/90 whitespace-nowrap"
              asChild
            >
              <Link href="/web-terminal">
                <Terminal className="mr-1.5 h-3.5 w-3.5" />
                Trade Arena
              </Link>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSelectedTrader(podiumEntries[0] ?? null)}
              className="border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white whitespace-nowrap"
            >
              <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
              Compare vs #1
            </Button>
          </div>
        </Card>
      </div>

      {/* Interactive Filter, Region, Search & Sort Toolbar */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {TIER_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTierFilter(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tierFilter === t.id
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:w-52">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter handle, tier, or #rank..."
              className="pl-8"
            />
          </div>

          <Select
            value={regionFilter}
            onValueChange={(val) => setRegionFilter(val as LeaderboardRegionFilter)}
          >
            <SelectTrigger className="w-full sm:w-40" aria-label="Filter by region">
              <Globe className="mr-1.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="All Regions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Regions</SelectItem>
              <SelectItem value="US">North America (US/CA)</SelectItem>
              <SelectItem value="UK">United Kingdom (UK)</SelectItem>
              <SelectItem value="EU">Europe (EU)</SelectItem>
              <SelectItem value="APAC">APAC &amp; UAE</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sortBy}
            onValueChange={(val) => setSortBy(val as LeaderboardSortBy)}
          >
            <SelectTrigger className="w-full sm:w-52" aria-label="Sort leaderboard">
              <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="Sort standings" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="return_desc">Rank &amp; Return %</SelectItem>
              <SelectItem value="pf_desc">Highest Profit Factor</SelectItem>
              <SelectItem value="consistency_asc">Best Day Discipline</SelectItem>
              <SelectItem value="gain_desc">Cumulative Gain ($)</SelectItem>
            </SelectContent>
          </Select>

          {hasActiveFilters ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="whitespace-nowrap text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset
            </Button>
          ) : null}
        </div>
      </div>

      {/* Verified Trader Standings Table Card */}
      <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs">
        <CardHeader className="flex flex-col gap-3 border-b border-border/65 bg-gradient-to-br from-emerald-500/[0.06] via-card to-card px-6 pt-5 pb-4 sm:flex-row sm:items-end sm:justify-between [.border-b]:pb-4">
          <div className="space-y-1">
            <CardTitle className="text-base font-semibold text-foreground">
              Verified Trader Standings
            </CardTitle>
            <CardDescription className="text-xs">
              Ranked by verified net return with profit factor and single-day consistency rules. Click any row to compare head-to-head.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>
              Top Return{" "}
              <strong className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                +{summary.leaderReturnPct}%
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Your Standing{" "}
              <strong className="font-mono font-semibold text-foreground tabular-nums">
                #{selfRow.rank}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {rows.length} {rows.length === 1 ? "trader" : "traders"} shown
            </span>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  No traders match &ldquo;{query.trim() || "this filter combination"}&rdquo;
                </p>
                <p className="text-xs text-muted-foreground">
                  Clear your search query, region filter, or tier selection to view all verified standings.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={resetFilters}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset Filters
              </Button>
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-border/70 bg-muted/35 hover:bg-muted/35">
                      <TableHead className="w-20 pl-6 text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Rank
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Trader
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Account Tier
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Win / PF
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Best Day Share
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Return %
                      </TableHead>
                      <TableHead className="text-right text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Cumulative Gain
                      </TableHead>
                      <TableHead className="w-12 pr-6 text-right text-[11px] font-semibold tracking-tight text-muted-foreground">
                        <span className="sr-only">Compare</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => {
                      const returnBarPct = Math.max(
                        6,
                        Math.min(100, Math.round((Math.max(0, r.returnPct) / maxReturn) * 100)),
                      );
                      const displayName = r.handle.replace(" (You)", "");
                      const initials = deriveInitials(displayName);
                      const isPodium = r.rank <= 3;

                      return (
                        <TableRow
                          key={`${r.rank}-${r.handle}`}
                          onClick={() => {
                            if (!r.isSelf) {
                              setSelectedTrader(r);
                            } else {
                              setSelectedTrader(podiumEntries[0] ?? null);
                            }
                          }}
                          className={
                            r.isSelf
                              ? "cursor-pointer bg-emerald-500/[0.08] hover:bg-emerald-500/[0.13] dark:bg-emerald-500/[0.12] dark:hover:bg-emerald-500/[0.18]"
                              : "cursor-pointer transition-colors hover:bg-muted/40"
                          }
                        >
                          <TableCell className="pl-6 py-3.5 align-middle">
                            <div className="flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums">
                              {rankMedalIcon(r.rank)}
                              <span
                                className={
                                  r.rank === 1
                                    ? "text-amber-700 dark:text-amber-300"
                                    : r.isSelf
                                      ? "font-bold text-primary"
                                      : isPodium
                                        ? "text-foreground"
                                        : "text-muted-foreground"
                                }
                              >
                                #{r.rank}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell className="py-3.5 align-middle">
                            <div className="flex items-center gap-3">
                              <Avatar className="h-8 w-8 shrink-0 border border-border/80">
                                <AvatarFallback
                                  className={
                                    r.isSelf
                                      ? "bg-primary text-[11px] font-semibold text-primary-foreground"
                                      : isPodium
                                        ? "bg-amber-500/15 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                                        : "bg-muted text-[11px] font-semibold text-foreground/80"
                                  }
                                >
                                  {initials}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                                  <span className="truncate">{displayName}</span>
                                  {r.isSelf ? (
                                    <span className="text-xs font-semibold text-primary">
                                      (You)
                                    </span>
                                  ) : null}
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                  <span className="font-mono">{r.country}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    {r.payoutsCount} {r.payoutsCount === 1 ? "payout" : "payouts"}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </TableCell>

                          <TableCell className="py-3.5 align-middle">
                            <span
                              className={
                                r.tier === "Funded Live"
                                  ? "text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                                  : "text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap"
                              }
                            >
                              {r.tier}
                            </span>
                          </TableCell>

                          <TableCell className="py-3.5 align-middle">
                            <div className="font-mono text-xs tabular-nums">
                              <span className="font-semibold text-foreground">{r.winRate}</span>
                              <span className="mx-1.5 text-muted-foreground">·</span>
                              <span className="text-muted-foreground">PF {r.profitFactor.toFixed(2)}</span>
                            </div>
                          </TableCell>

                          <TableCell className="py-3.5 align-middle">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
                                <div
                                  className={`h-full rounded-full ${
                                    r.consistencyPct <= 33
                                      ? "bg-emerald-600 dark:bg-emerald-400"
                                      : "bg-amber-600 dark:bg-amber-400"
                                  }`}
                                  style={{ width: `${Math.min(100, r.consistencyPct * 2)}%` }}
                                />
                              </div>
                              <span className="font-mono text-xs tabular-nums text-foreground">
                                {r.consistencyPct}%
                              </span>
                            </div>
                          </TableCell>

                          <TableCell className="py-3.5 align-middle">
                            <div className="flex items-center gap-2.5">
                              <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:block">
                                <div
                                  className={`h-full rounded-full ${
                                    r.returnPct >= 0
                                      ? "bg-emerald-600 dark:bg-emerald-400"
                                      : "bg-destructive"
                                  }`}
                                  style={{ width: `${returnBarPct}%` }}
                                />
                              </div>
                              <span
                                className={`font-mono text-sm font-semibold tabular-nums ${
                                  r.returnPct >= 0
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-destructive"
                                }`}
                              >
                                {r.returnPct >= 0 ? "+" : ""}
                                {r.returnPct}%
                              </span>
                            </div>
                          </TableCell>

                          <TableCell className="py-3.5 text-right align-middle font-mono text-sm font-semibold tabular-nums text-foreground">
                            {formatUsd(r.profitUsd, true)}
                          </TableCell>

                          <TableCell className="pr-6 py-3.5 text-right align-middle">
                            <ArrowLeftRight className="ml-auto h-3.5 w-3.5 text-muted-foreground" />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile <768px Stacked Cards */}
              <div className="divide-y divide-border/70 md:hidden">
                {rows.map((r) => {
                  const displayName = r.handle.replace(" (You)", "");
                  return (
                    <button
                      key={`${r.rank}-${r.handle}`}
                      type="button"
                      data-readonly-allow="true"
                      onClick={() => setSelectedTrader(r.isSelf ? (podiumEntries[0] ?? null) : r)}
                      className={`w-full space-y-2 p-4 text-left text-xs transition ${
                        r.isSelf ? "bg-emerald-500/[0.08]" : "hover:bg-muted/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-foreground">#{r.rank}</span>
                          <span className="text-sm font-semibold text-foreground">{displayName}</span>
                          {r.isSelf ? (
                            <span className="text-[11px] font-semibold text-primary">(You)</span>
                          ) : null}
                        </div>
                        <span
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            r.returnPct >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {r.returnPct >= 0 ? "+" : ""}
                          {r.returnPct}%
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                        <div>
                          {r.country} · <span className="text-foreground">{r.tier}</span>
                        </div>
                        <div>
                          {r.winRate} · PF {r.profitFactor.toFixed(2)}
                        </div>
                        <div className="text-right font-semibold text-foreground">
                          {formatUsd(r.profitUsd, true)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/65 bg-muted/20 px-6 py-3 text-xs text-muted-foreground">
          <span>
            High consistency threshold: single-day profit share &le;33% across settled trading days.
          </span>
          <Link
            href="/competitions"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap"
          >
            Enter Live Competitions
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>

      {/* Head-to-Head Trader Comparison Dialog */}
      <Dialog
        open={selectedTrader !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTrader(null);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          {selectedTrader ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-lg">
                  <span>Head-to-Head Benchmark</span>
                  <span className="font-mono text-sm font-semibold text-muted-foreground">
                    #{selectedTrader.rank} vs #{selfRow.rank}
                  </span>
                </DialogTitle>
                <DialogDescription>
                  Comparing verified performance metrics for {selectedTrader.handle} ({selectedTrader.country} · {selectedTrader.tier}) against your active account ({active.label}).
                </DialogDescription>
              </DialogHeader>

              <div className="divide-y divide-border/70 rounded-lg border border-border/80 bg-muted/20">
                <div className="grid grid-cols-12 items-center gap-2 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <div className="col-span-3">Metric</div>
                  <div className="col-span-3 text-right truncate">{selectedTrader.handle}</div>
                  <div className="col-span-3 text-right">You</div>
                  <div className="col-span-3 text-right">Delta</div>
                </div>

                {[
                  {
                    label: "Net Return %",
                    targetVal: `+${selectedTrader.returnPct}%`,
                    selfVal: `${selfReturnPct >= 0 ? "+" : ""}${selfReturnPct}%`,
                    delta: deltaLabel(selfReturnPct - selectedTrader.returnPct, "%"),
                  },
                  {
                    label: "Cumulative Gain",
                    targetVal: formatUsd(selectedTrader.profitUsd, true),
                    selfVal: formatUsd(selfRow.profitUsd, true),
                    delta: {
                      text:
                        Math.round(selfRow.profitUsd - selectedTrader.profitUsd) === 0
                          ? "Parity"
                          : formatUsd(
                              Math.round(selfRow.profitUsd - selectedTrader.profitUsd),
                              true,
                            ),
                      positive: selfRow.profitUsd >= selectedTrader.profitUsd,
                    },
                  },
                  {
                    label: "Profit Factor",
                    targetVal: selectedTrader.profitFactor.toFixed(2),
                    selfVal: selfRow.profitFactor.toFixed(2),
                    delta: deltaLabel(
                      selfRow.profitFactor - selectedTrader.profitFactor,
                      "",
                    ),
                  },
                  {
                    label: "Win Rate",
                    targetVal: selectedTrader.winRate,
                    selfVal: selfRow.winRate,
                    delta: deltaLabel(
                      (Number.parseFloat(selfRow.winRate) || 0) -
                        (Number.parseFloat(selectedTrader.winRate) || 0),
                      "%",
                    ),
                  },
                  {
                    label: "Best Day Share",
                    targetVal: `${selectedTrader.consistencyPct}%`,
                    selfVal: `${selfRow.consistencyPct}%`,
                    delta: deltaLabel(
                      selfRow.consistencyPct - selectedTrader.consistencyPct,
                      "%",
                      true,
                    ),
                  },
                  {
                    label: "Verified Payouts",
                    targetVal: String(selectedTrader.payoutsCount),
                    selfVal: String(selfRow.payoutsCount),
                    delta: deltaLabel(
                      selfRow.payoutsCount - selectedTrader.payoutsCount,
                      "",
                    ),
                  },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="grid grid-cols-12 items-center gap-2 px-4 py-2.5 text-xs"
                  >
                    <div className="col-span-3 font-medium text-foreground">
                      {metric.label}
                    </div>
                    <div className="col-span-3 text-right font-mono font-semibold text-foreground tabular-nums">
                      {metric.targetVal}
                    </div>
                    <div className="col-span-3 text-right font-mono font-semibold text-primary tabular-nums">
                      {metric.selfVal}
                    </div>
                    <div
                      className={`col-span-3 text-right font-mono font-medium tabular-nums ${
                        metric.delta.positive
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {metric.delta.text}
                    </div>
                  </div>
                ))}
              </div>

              <DialogFooter className="gap-2 sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedTrader(null)}>
                  Close
                </Button>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/performance-analytics">
                      <BarChart3 className="mr-1.5 h-3.5 w-3.5" />
                      My Analytics
                    </Link>
                  </Button>
                  <Button size="sm" asChild>
                    <Link href="/web-terminal">
                      <Terminal className="mr-1.5 h-3.5 w-3.5" />
                      Open Terminal
                    </Link>
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
