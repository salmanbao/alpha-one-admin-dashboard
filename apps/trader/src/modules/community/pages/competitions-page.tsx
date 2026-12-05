"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Search,
  SlidersHorizontal,
  Terminal,
  Trophy,
  Users,
} from "lucide-react";
import {
  computeCompetitionPercentile,
  computePrizeCutoffGap,
  filterAndSortCompetitions,
  type CompetitionSortBy,
  type CompetitionStatus,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  EmptySectionCard,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";
import { useToast } from "@/hooks/use-toast";
import {
  joinCompetition,
  useTraderStore,
  type CompetitionItem,
} from "@/lib/trader-store";
import {
  CompetitionMetaStrip,
  competitionStatusClass,
  competitionStatusLabel,
} from "../components/competition-shared";

export function CompetitionsPage() {
  const store = useTraderStore();
  const { toast } = useToast();

  const [statusFilter, setStatusFilter] = useState<"all" | CompetitionStatus>("all");
  const [joinedOnly, setJoinedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<CompetitionSortBy>("recommended");

  const counts = useMemo(() => {
    return {
      all: store.competitions.length,
      live: store.competitions.filter((c) => c.status === "live").length,
      upcoming: store.competitions.filter((c) => c.status === "upcoming").length,
      completed: store.competitions.filter((c) => c.status === "completed").length,
    };
  }, [store.competitions]);

  const filteredCompetitions = useMemo(
    () =>
      filterAndSortCompetitions(store.competitions, {
        status: statusFilter,
        query,
        joinedOnly,
        sortBy,
      }),
    [store.competitions, statusFilter, query, joinedOnly, sortBy],
  );

  const activePoolsUsd = useMemo(
    () =>
      store.competitions
        .filter((c) => c.status !== "completed")
        .reduce((acc, c) => acc + c.prizePoolUsd, 0),
    [store.competitions],
  );

  const activeEntries = useMemo(
    () => store.competitions.filter((c) => c.joined && c.status !== "completed"),
    [store.competitions],
  );

  const bestLiveEntry = useMemo(() => {
    const joinedLive = store.competitions
      .filter((c) => c.joined && c.status === "live")
      .sort((a, b) => (a.myRank ?? 9999) - (b.myRank ?? 9999));
    return joinedLive[0] ?? null;
  }, [store.competitions]);

  const spotlightComp: CompetitionItem | undefined =
    bestLiveEntry ??
    store.competitions.find((c) => c.status === "live") ??
    store.competitions[0];

  const spotlightPercentile = spotlightComp?.joined
    ? computeCompetitionPercentile(spotlightComp.myRank, spotlightComp.entrants)
    : null;

  const spotlightCutoff =
    spotlightComp?.joined && spotlightComp.standings?.length
      ? computePrizeCutoffGap(
          spotlightComp.myRank,
          spotlightComp.myReturnPct,
          spotlightComp.standings,
          spotlightComp.prizeSpotsPaid ?? 10,
        )
      : null;

  const handleJoin = (comp: CompetitionItem) => {
    const res = joinCompetition(comp.id);
    if (!res.ok) {
      toast({
        title: "Cannot register",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: `Entered ${comp.title}`,
      description: `Demo account ${res.competitionAccountId} provisioned with ${formatUsd(comp.startingEquityUsd ?? 100_000)}.`,
    });
  };

  const resetFilters = () => {
    setStatusFilter("all");
    setJoinedOnly(false);
    setQuery("");
    setSortBy("recommended");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Competitions"
        description="Compete in monthly risk-adjusted tournaments for funded account grants and cash rewards with zero entry fees."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/leaderboard" className="whitespace-nowrap">
              <BarChart3 className="mr-1.5 h-4 w-4" />
              Global Leaderboard
            </Link>
          </Button>
        }
      />

      {/* Full-width 4-column KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiMetricCard
          label="Open & Live Prize Pools"
          value={formatUsd(activePoolsUsd)}
          hint={`${counts.live} live · ${counts.upcoming} upcoming`}
          tone="positive"
          icon={<Trophy className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="My Active Entries"
          value={String(activeEntries.length)}
          hint={
            activeEntries.length > 0
              ? `${activeEntries[0].competitionAccountId ?? "Demo Account"} active`
              : "No active tournament registered"
          }
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Best Live Standing"
          value={bestLiveEntry?.myRank ? `#${bestLiveEntry.myRank}` : "—"}
          hint={
            bestLiveEntry && spotlightPercentile
              ? `Top ${spotlightPercentile.topPct}% of ${bestLiveEntry.entrants.toLocaleString()} traders`
              : "Join a live bracket to rank"
          }
          tone={bestLiveEntry ? "positive" : "default"}
        />
        <KpiMetricCard
          label="Prize Zone Cutoff"
          value={
            spotlightCutoff
              ? spotlightCutoff.inPrizeZone
                ? "In the Money"
                : `+${spotlightCutoff.gapPct.toFixed(2)}% needed`
              : "Top 10 Paid"
          }
          hint={
            spotlightCutoff
              ? `#${spotlightCutoff.cutoffRank} threshold is +${spotlightCutoff.cutoffReturnPct.toFixed(2)}%`
              : "Cash + funded account tiers"
          }
          tone={spotlightCutoff?.inPrizeZone ? "positive" : "warning"}
        />
      </div>

      {/* Single Dominant Focal Anchor: Active Tournament Cockpit or Flagship Open Spotlight */}
      {spotlightComp ? (
        <Card className="border-border/90">
          <CardContent className="p-6">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
              <div className="space-y-4 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className={competitionStatusClass(spotlightComp.status)}>
                    {spotlightComp.joined ? "Featured Active Entry" : "Flagship Live Bracket"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{spotlightComp.monthLabel}</span>
                  {spotlightComp.daysRemainingLabel ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{spotlightComp.daysRemainingLabel}</span>
                    </>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl text-balance">
                    {spotlightComp.title}
                  </h2>
                  <p className="max-w-2xl text-sm text-muted-foreground">
                    {spotlightComp.subtitle ?? spotlightComp.rulesSummary}
                  </p>
                </div>

                {spotlightComp.joined ? (
                  <div className="grid grid-cols-2 gap-4 border-t border-border/70 pt-4 sm:grid-cols-4">
                    <div>
                      <div className="text-xs text-muted-foreground">Current Rank</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-foreground">
                        #{spotlightComp.myRank}
                      </div>
                      {spotlightPercentile ? (
                        <div className="text-xs text-emerald-700 dark:text-emerald-400">
                          Top {spotlightPercentile.topPct}%
                        </div>
                      ) : null}
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Tournament Return</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        +{(spotlightComp.myReturnPct ?? 0).toFixed(2)}%
                      </div>
                      <div className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatUsd(
                          Math.round(
                            (spotlightComp.startingEquityUsd ?? 100_000) *
                              (1 + (spotlightComp.myReturnPct ?? 0) / 100),
                          ),
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Prize Pool</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-foreground">
                        {formatUsd(spotlightComp.prizePoolUsd)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Top {spotlightComp.prizeSpotsPaid ?? 10} paid
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Demo Account</div>
                      <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-foreground">
                        {spotlightComp.competitionAccountId ?? "Provisioned"}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground tabular-nums">
                        {spotlightComp.myTradesCount ?? 0} trades executed
                      </div>
                    </div>
                  </div>
                ) : (
                  <CompetitionMetaStrip
                    items={[
                      {
                        label: "Total Prize Pool",
                        value: formatUsd(spotlightComp.prizePoolUsd),
                        tone: "positive",
                      },
                      {
                        label: "Entrants",
                        value: spotlightComp.entrants.toLocaleString(),
                      },
                      {
                        label: "Risk Caps",
                        value: `${spotlightComp.maxDailyLossPct ?? 5}% Daily / ${spotlightComp.maxDrawdownPct ?? 10}% Max`,
                      },
                    ]}
                  />
                )}
              </div>

              <div className="flex flex-col justify-between gap-4 border-t border-border/70 pt-5 lg:col-span-5 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
                {spotlightComp.joined ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Daily Drawdown Used</span>
                        <span className="font-mono font-medium tabular-nums text-foreground">
                          {(spotlightComp.myDailyDrawdownUsedPct ?? 0).toFixed(2)}% /{" "}
                          {spotlightComp.maxDailyLossPct ?? 5}%
                        </span>
                      </div>
                      <Progress
                        value={Math.min(
                          100,
                          ((spotlightComp.myDailyDrawdownUsedPct ?? 0) /
                            (spotlightComp.maxDailyLossPct ?? 5)) *
                            100,
                        )}
                        className="h-1.5"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Max Overall Drawdown</span>
                        <span className="font-mono font-medium tabular-nums text-foreground">
                          {(spotlightComp.myMaxDrawdownUsedPct ?? 0).toFixed(2)}% /{" "}
                          {spotlightComp.maxDrawdownPct ?? 10}%
                        </span>
                      </div>
                      <Progress
                        value={Math.min(
                          100,
                          ((spotlightComp.myMaxDrawdownUsedPct ?? 0) /
                            (spotlightComp.maxDrawdownPct ?? 10)) *
                            100,
                        )}
                        className="h-1.5"
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                      <span>Minimum Trading Days</span>
                      <span className="font-mono font-semibold tabular-nums text-foreground">
                        {spotlightComp.myTradingDays ?? 0} / {spotlightComp.minTradingDays ?? 5} days
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 text-xs text-muted-foreground">
                    <div className="text-sm font-medium text-foreground">
                      Top 1st Place Award: {spotlightComp.prizes[0]?.reward}
                    </div>
                    <p>
                      Eligible Instruments: {spotlightComp.allowedInstruments ?? "FX & Metals"}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button asChild className="whitespace-nowrap">
                    <Link href={`/competitions/${spotlightComp.id}`}>
                      {spotlightComp.joined ? "View Standings & Rules" : "Inspect Rules & Prizes"}
                      <ArrowRight className="ml-1.5 h-4 w-4" />
                    </Link>
                  </Button>
                  {spotlightComp.joined ? (
                    <Button variant="outline" asChild className="whitespace-nowrap">
                      <Link href="/web-terminal">
                        <Terminal className="mr-1.5 h-4 w-4" />
                        Open Terminal
                      </Link>
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      className="whitespace-nowrap"
                      onClick={() => handleJoin(spotlightComp)}
                    >
                      Enter Free
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Filter tournaments by status"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1"
          >
            {(
              [
                { id: "all", label: `All (${counts.all})` },
                { id: "live", label: `Live (${counts.live})` },
                { id: "upcoming", label: `Upcoming (${counts.upcoming})` },
                { id: "completed", label: `Completed (${counts.completed})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? "bg-card text-foreground shadow-xs border border-border/60"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-pressed={joinedOnly}
            onClick={() => setJoinedOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
              joinedOnly
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            My Entries Only
          </button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search competitions"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search brackets, pairs, rules..."
              className="pl-8"
            />
          </div>

          <Select
            value={sortBy}
            onValueChange={(v) => setSortBy(v as CompetitionSortBy)}
          >
            <SelectTrigger aria-label="Sort competitions" className="w-full sm:w-48">
              <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recommended">Recommended</SelectItem>
              <SelectItem value="prize_desc">Highest Prize Pool</SelectItem>
              <SelectItem value="entrants_desc">Most Entrants</SelectItem>
              <SelectItem value="my_rank">Best My Standing</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Tournament Directory Grid */}
      {filteredCompetitions.length === 0 ? (
        <EmptySectionCard
          title="No matching tournaments"
          description="Try clearing your search query or switching the tournament status filter."
          action={
            <Button variant="outline" size="sm" onClick={resetFilters}>
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {filteredCompetitions.map((comp) => {
            const pct = comp.joined
              ? computeCompetitionPercentile(comp.myRank, comp.entrants)
              : null;

            return (
              <Card
                key={comp.id}
                className="flex h-full flex-col justify-between border-border/85 transition-colors hover:border-border"
              >
                <CardHeader className="space-y-3 pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className={competitionStatusClass(comp.status)}>
                      {competitionStatusLabel(comp.status)}
                    </span>
                    <span className="font-mono tabular-nums">
                      {comp.monthLabel}
                      {comp.daysRemainingLabel ? ` · ${comp.daysRemainingLabel}` : ""}
                    </span>
                  </div>

                  <div>
                    <CardTitle className="text-lg font-semibold leading-snug text-foreground">
                      <Link
                        href={`/competitions/${comp.id}`}
                        className="hover:text-primary transition-colors"
                      >
                        {comp.title}
                      </Link>
                    </CardTitle>
                    <CardDescription className="mt-1 line-clamp-2 text-xs leading-relaxed">
                      {comp.subtitle ?? comp.rulesSummary}
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col justify-between space-y-4 pt-0">
                  <div className="space-y-4">
                    <CompetitionMetaStrip
                      items={[
                        {
                          label: "Prize Pool",
                          value: formatUsd(comp.prizePoolUsd),
                          tone: "positive",
                        },
                        {
                          label: "Entrants",
                          value: comp.entrants.toLocaleString(),
                        },
                        {
                          label: "Risk Limits",
                          value: `${comp.maxDailyLossPct ?? 5}% / ${comp.maxDrawdownPct ?? 10}% DD`,
                        },
                      ]}
                    />

                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">1st Place</span>
                        <span className="font-medium text-foreground truncate max-w-[70%] text-right">
                          {comp.prizes[0]?.reward ?? "Cash + Funded Account"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Instruments</span>
                        <span className="text-foreground truncate max-w-[70%] text-right">
                          {comp.allowedInstruments ?? "FX Majors & Metals"}
                        </span>
                      </div>
                    </div>

                    {comp.joined ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {comp.status === "completed" ? "Completed Entry" : "Entered"} · Rank{" "}
                          <span className="font-mono tabular-nums">#{comp.myRank}</span>
                        </span>
                        <span className="font-mono text-muted-foreground tabular-nums">
                          {comp.status === "upcoming"
                            ? `${comp.competitionAccountId ?? "Pre-registered"}`
                            : `+${(comp.myReturnPct ?? 0).toFixed(2)}%${pct ? ` · Top ${pct.topPct}%` : ""}`}
                        </span>
                      </div>
                    ) : comp.status === "completed" && comp.winnerHandle ? (
                      <div className="flex items-center justify-between border-t border-border/60 pt-3 text-xs text-muted-foreground">
                        <span>Winner: {comp.winnerHandle}</span>
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          +{comp.winnerReturnPct?.toFixed(2)}%
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between border-t border-border/60 pt-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          Top {comp.prizeSpotsPaid ?? 10} positions paid
                        </span>
                        <span>$0 Entry Fee</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button variant="outline" size="sm" asChild className="whitespace-nowrap">
                      <Link href={`/competitions/${comp.id}`}>
                        {comp.status === "completed"
                          ? "Final Standings & Results"
                          : "Rules & Standings"}
                      </Link>
                    </Button>
                    {!comp.joined && comp.status !== "completed" ? (
                      <Button
                        size="sm"
                        className="whitespace-nowrap"
                        onClick={() => handleJoin(comp)}
                      >
                        Enter Free
                      </Button>
                    ) : comp.joined && comp.status === "live" ? (
                      <Button size="sm" variant="secondary" asChild className="whitespace-nowrap">
                        <Link href="/web-terminal">Trade Arena</Link>
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Concise Tournament Mechanics Strip */}
      <Card className="border-border/80">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">How Monthly Tournaments Work</CardTitle>
          <CardDescription>
            Every Apex Markets bracket uses standardized simulated capital so risk discipline—not account size—decides the leaderboard.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 md:grid-cols-3 md:divide-x md:divide-border/70">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-primary">01. Zero-Cost Registration</div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Verify your trader profile once and enroll in any live or upcoming bracket with an instant {formatUsd(100_000)} tournament demo account.
              </p>
            </div>
            <div className="space-y-1 md:pl-6">
              <div className="text-xs font-semibold text-primary">02. Respect Drawdown &amp; Min Days</div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Breaching daily or max overall equity loss locks your tournament entry while keeping your live funded accounts completely isolated.
              </p>
            </div>
            <div className="space-y-1 md:pl-6">
              <div className="text-xs font-semibold text-primary">03. Automatic Settlement</div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Final standings settle at 22:00 UTC on closing day. Cash rewards credit to your payout wallet and challenge vouchers auto-issue.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
