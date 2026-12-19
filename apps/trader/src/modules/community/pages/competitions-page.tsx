"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Swords,
  Terminal,
  Trophy,
} from "lucide-react";
import {
  computeCompetitionPercentile,
  computePrizeCutoffGap,
  filterAndSortCompetitions,
  type CompetitionSortBy,
  type CompetitionStatus,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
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
  type TradingPlatformType,
} from "@/lib/trader-store";
import {
  competitionStatusClass,
  competitionStatusLabel,
} from "../components/competition-shared";

const PLATFORM_OPTIONS: Array<{
  id: TradingPlatformType;
  server: string;
  tagline: string;
  latency: string;
}> = [
  {
    id: "MetaTrader 5",
    server: "ApexMarkets-Comp01",
    tagline: "Raw ECN bridge · Full EA & indicator support",
    latency: "LD4 12ms",
  },
  {
    id: "cTrader",
    server: "Apex-cTrader-Comp01",
    tagline: "Level II Depth of Market · Native cBots",
    latency: "LD4 11ms",
  },
  {
    id: "TradeLocker",
    server: "Apex-TL-Comp01",
    tagline: "TradingView-powered web & mobile execution",
    latency: "NY4 16ms",
  },
];

function computeUtcSettlementCountdown(nowMs: number, daysHint = 6): string {
  const now = new Date(nowMs);
  const target = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysHint,
      22,
      0,
      0,
    ),
  );
  const diffMs = Math.max(0, target.getTime() - nowMs);
  const totalMins = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  return `${String(days).padStart(2, "0")}d ${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m`;
}

function derivePrizeSplitLabel(comp: CompetitionItem): string {
  const hasCash = comp.prizes.some((p) => (p.cashUsd ?? 0) > 0);
  const hasGrant = comp.prizes.some((p) => Boolean(p.accountGrant));
  if (hasCash && hasGrant) return "Cash + Funded Grants";
  if (hasCash) return "Cash Pool";
  return "Challenge Vouchers";
}

function deriveMaxLotCap(comp: CompetitionItem): string {
  const eq = comp.startingEquityUsd ?? 100_000;
  if (eq >= 100_000) return "Max 5.0 Lots";
  if (eq >= 50_000) return "Max 3.0 Lots";
  return "Max 2.0 Lots";
}

export function CompetitionsPage() {
  const store = useTraderStore();
  const { toast } = useToast();

  const [statusFilter, setStatusFilter] = useState<"all" | CompetitionStatus>("all");
  const [joinedOnly, setJoinedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<CompetitionSortBy>("recommended");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Platform Selection & Instant Credentials Modal state
  const [enrollTarget, setEnrollTarget] = useState<CompetitionItem | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<TradingPlatformType>("MetaTrader 5");
  const [provisionedCreds, setProvisionedCreds] = useState<{
    accountId: string;
    platform: TradingPlatformType;
    server: string;
    loginId: string;
    masterPassword: string;
    investorPassword: string;
    compId: string;
    compTitle: string;
  } | null>(null);
  const [showModalPwd, setShowModalPwd] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const isCompetitionBreached = (comp: CompetitionItem): boolean => {
    if (!comp.joined) return false;
    const linked = comp.competitionAccountId
      ? store.accounts.find((a) => a.id === comp.competitionAccountId)
      : undefined;
    if (linked && linked.status === "breached") return true;
    if ((comp.myMaxDrawdownUsedPct ?? 0) >= (comp.maxDrawdownPct ?? 10)) return true;
    if ((comp.myDailyDrawdownUsedPct ?? 0) >= (comp.maxDailyLossPct ?? 5)) return true;
    return false;
  };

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

  const spotlightBreached = spotlightComp ? isCompetitionBreached(spotlightComp) : false;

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

  const liveCountdownLabel = computeUtcSettlementCountdown(nowMs, 6);

  const openEnrollModal = (comp: CompetitionItem) => {
    setEnrollTarget(comp);
    setSelectedPlatform("MetaTrader 5");
    setProvisionedCreds(null);
    setShowModalPwd(false);
  };

  const confirmJoinWithPlatform = () => {
    if (!enrollTarget) return;
    const res = joinCompetition(enrollTarget.id);
    if (!res.ok) {
      toast({
        title: "Cannot register",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    const platMeta =
      PLATFORM_OPTIONS.find((p) => p.id === selectedPlatform) ?? PLATFORM_OPTIONS[0];
    const loginSuffix = res.competitionAccountId.replace(/[^0-9]/g, "").slice(-5) || "40821";
    const generatedLogin = `9${loginSuffix.padStart(7, "4")}`;
    setProvisionedCreds({
      accountId: res.competitionAccountId,
      platform: selectedPlatform,
      server: platMeta.server,
      loginId: generatedLogin,
      masterPassword: `Cmp#${loginSuffix.slice(-4)}!Trd`,
      investorPassword: `Obs#${loginSuffix.slice(-4)}!Ro`,
      compId: enrollTarget.id,
      compTitle: enrollTarget.title,
    });
    toast({
      title: `Entered ${enrollTarget.title}`,
      description: `${selectedPlatform} demo account ${res.competitionAccountId} provisioned with ${formatUsd(enrollTarget.startingEquityUsd ?? 100_000)}.`,
    });
  };

  const copyField = (label: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    toast({ title: `${label} copied`, description: value });
  };

  const resetFilters = () => {
    setStatusFilter("all");
    setJoinedOnly(false);
    setQuery("");
    setSortBy("recommended");
  };

  const terminalHrefFor = (accountId?: string) =>
    accountId ? `/web-terminal?accountId=${encodeURIComponent(accountId)}` : "/web-terminal";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Competitions"
        description="Compete in monthly risk-adjusted tournaments for funded account grants and cash rewards with zero entry fees."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/battle-arena" className="whitespace-nowrap">
                <Swords className="mr-1.5 h-4 w-4" />
                Battle Arena
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/leaderboard" className="whitespace-nowrap">
                <BarChart3 className="mr-1.5 h-4 w-4" />
                Global Leaderboard
              </Link>
            </Button>
          </div>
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
        <Card className="relative overflow-hidden border-[#2c4736]/70 bg-gradient-to-br from-[#13221a] via-[#17291f] to-[#0f1914] text-white shadow-sm">
          <CardContent className="relative z-10 p-6">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
              <div className="space-y-4 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
                  <span className="font-semibold text-[#96dfb0]">
                    {spotlightComp.joined ? "Featured Active Entry" : "Flagship Live Bracket"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{spotlightComp.monthLabel}</span>
                  {spotlightComp.status !== "completed" ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#96dfb0]">
                        <Clock className="h-3 w-3" />
                        Settles in {liveCountdownLabel} (22:00 UTC)
                      </span>
                    </>
                  ) : null}
                  {spotlightBreached ? (
                    <Badge variant="destructive" className="text-[10px]">
                      Disqualified · Drawdown Breached
                    </Badge>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl text-balance">
                    {spotlightComp.title}
                  </h2>
                  <p className="max-w-2xl text-sm text-white/80">
                    {spotlightComp.subtitle ?? spotlightComp.rulesSummary}
                  </p>
                </div>

                {spotlightComp.joined ? (
                  <div className="grid grid-cols-2 gap-4 border-t border-white/15 pt-4 sm:grid-cols-4">
                    <div>
                      <div className="text-xs text-white/70">Current Rank</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-white">
                        #{spotlightComp.myRank}
                      </div>
                      {spotlightPercentile ? (
                        <div className="text-xs font-medium text-[#8ee0aa]">
                          Top {spotlightPercentile.topPct}%
                        </div>
                      ) : null}
                    </div>
                    <div>
                      <div className="text-xs text-white/70">Tournament Return</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#8ee0aa]">
                        +{(spotlightComp.myReturnPct ?? 0).toFixed(2)}%
                      </div>
                      <div className="font-mono text-xs text-white/70 tabular-nums">
                        {formatUsd(
                          Math.round(
                            (spotlightComp.startingEquityUsd ?? 100_000) *
                              (1 + (spotlightComp.myReturnPct ?? 0) / 100),
                          ),
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-white/70">Prize Pool</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-white">
                        {formatUsd(spotlightComp.prizePoolUsd)}
                      </div>
                      <div className="text-xs text-white/70">
                        Top {spotlightComp.prizeSpotsPaid ?? 10} paid
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-white/70">Demo Account</div>
                      <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
                        {spotlightComp.competitionAccountId ?? "Provisioned"}
                      </div>
                      <div className="font-mono text-xs text-white/70 tabular-nums">
                        {spotlightComp.myTradesCount ?? 0} trades executed
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3 border-y border-white/15 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-xs text-white/70">Total Prize Pool</div>
                      <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums text-[#8ee0aa]">
                        {formatUsd(spotlightComp.prizePoolUsd)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs text-white/70">Entrants</div>
                      <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums text-white">
                        {spotlightComp.entrants.toLocaleString()}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs text-white/70">Risk Caps</div>
                      <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums text-white">
                        {spotlightComp.maxDailyLossPct ?? 5}% Daily / {spotlightComp.maxDrawdownPct ?? 10}% Max
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between gap-4 border-t border-white/15 pt-5 lg:col-span-5 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
                {spotlightComp.joined ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-white/75">Daily Drawdown Used</span>
                        <span className="font-mono font-medium tabular-nums text-white">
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
                        className="h-1.5 bg-white/15 [&>div]:bg-[#77d498]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-white/75">Max Overall Drawdown</span>
                        <span className="font-mono font-medium tabular-nums text-white">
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
                        className="h-1.5 bg-white/15 [&>div]:bg-[#77d498]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-1 text-xs text-white/75">
                      <span>Minimum Trading Days</span>
                      <span className="font-mono font-semibold tabular-nums text-white">
                        {spotlightComp.myTradingDays ?? 0} / {spotlightComp.minTradingDays ?? 5} days
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 text-xs text-white/75">
                    <div className="text-sm font-medium text-white">
                      Top 1st Place Award: {spotlightComp.prizes[0]?.reward}
                    </div>
                    <p>
                      Eligible Instruments: {spotlightComp.allowedInstruments ?? "FX & Metals"}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button
                    asChild
                    className="whitespace-nowrap bg-[#f7f4ee] text-[#13221a] hover:bg-white"
                  >
                    <Link href={`/competitions/${spotlightComp.id}`}>
                      {spotlightComp.joined ? "View Standings & Rules" : "Inspect Rules & Prizes"}
                      <ArrowRight className="ml-1.5 h-4 w-4" />
                    </Link>
                  </Button>
                  {spotlightComp.joined ? (
                    spotlightBreached ? (
                      <Button
                        variant="outline"
                        disabled
                        className="whitespace-nowrap border-destructive/40 bg-destructive/15 text-red-200"
                      >
                        <ShieldAlert className="mr-1.5 h-4 w-4" />
                        Entry Disqualified
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        asChild
                        className="whitespace-nowrap border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                      >
                        <Link href={terminalHrefFor(spotlightComp.competitionAccountId)}>
                          <Terminal className="mr-1.5 h-4 w-4" />
                          Open Terminal
                        </Link>
                      </Button>
                    )
                  ) : (
                    <Button
                      variant="outline"
                      className="whitespace-nowrap border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                      onClick={() => openEnrollModal(spotlightComp)}
                    >
                      Enter Free
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 select-none">
            <Image
              src="/images/competition_featured_backdrop_1796653677606.jpg"
              alt=""
              fill
              priority
              sizes="(max-width: 1280px) 100vw, 1280px"
              referrerPolicy="no-referrer"
              className="object-cover object-center opacity-70"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0c1913]/92 via-[#102018]/82 to-[#0b1610]/88" />
          </div>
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
          {filteredCompetitions.map((comp, idx) => {
            const pct = comp.joined
              ? computeCompetitionPercentile(comp.myRank, comp.entrants)
              : null;
            const compBreached = isCompetitionBreached(comp);
            const cardCountdown =
              comp.status === "live"
                ? computeUtcSettlementCountdown(nowMs, 6 + idx * 3)
                : comp.status === "upcoming"
                  ? computeUtcSettlementCountdown(nowMs, 14 + idx * 5)
                  : null;

            const headerToneClass =
              compBreached
                ? "bg-gradient-to-br from-destructive/[0.08] via-card to-card"
                : comp.status === "live"
                  ? "bg-gradient-to-br from-emerald-500/[0.08] via-card to-card"
                  : comp.status === "upcoming"
                    ? "bg-gradient-to-br from-amber-500/[0.08] via-card to-card"
                    : "bg-gradient-to-br from-muted/55 via-card to-card";

            return (
              <Card
                key={comp.id}
                className="group flex h-full flex-col justify-between gap-0 overflow-hidden border-border/85 py-0 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
              >
                <CardHeader className={`space-y-2.5 border-b border-border/65 px-6 pt-5 pb-4 [.border-b]:pb-4 ${headerToneClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-2">
                      {compBreached ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-destructive">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Breached / Disqualified
                        </span>
                      ) : (
                        <span className={competitionStatusClass(comp.status)}>
                          {competitionStatusLabel(comp.status)}
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {comp.monthLabel}
                      </span>
                    </div>
                    {cardCountdown ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium tabular-nums text-foreground/80">
                        <Clock className="h-3 w-3 text-muted-foreground" />
                        {comp.status === "upcoming" ? "Starts " : ""}
                        {cardCountdown}
                      </span>
                    ) : comp.daysRemainingLabel ? (
                      <span className="font-mono text-[11px] font-medium tabular-nums text-foreground/75">
                        {comp.daysRemainingLabel}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <CardTitle className="text-lg font-semibold leading-snug text-foreground">
                        <Link
                          href={`/competitions/${comp.id}`}
                          className="inline-flex items-center gap-1 transition-colors group-hover:text-primary"
                        >
                          <span className="text-balance">{comp.title}</span>
                          <ArrowUpRight className="h-4 w-4 shrink-0 opacity-40 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                        </Link>
                      </CardTitle>
                      <CardDescription className="line-clamp-2 text-xs leading-relaxed">
                        {comp.subtitle ?? comp.rulesSummary}
                      </CardDescription>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="text-[11px] font-medium text-muted-foreground">
                        Prize Pool
                      </div>
                      <div className="font-mono text-lg font-bold tracking-tight text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatUsd(comp.prizePoolUsd)}
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col justify-between space-y-4 px-6 pt-4 pb-5">
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 divide-x divide-border/60 border-b border-border/60 pb-3.5">
                      <div className="min-w-0 pr-3">
                        <div className="truncate text-[11px] text-muted-foreground">
                          Entrants
                        </div>
                        <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums text-foreground">
                          {comp.entrants.toLocaleString()}
                        </div>
                      </div>
                      <div className="min-w-0 px-3">
                        <div className="truncate text-[11px] text-muted-foreground">
                          Daily / Max Loss
                        </div>
                        <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums text-foreground">
                          {comp.maxDailyLossPct ?? 5}% / {comp.maxDrawdownPct ?? 10}%
                        </div>
                      </div>
                      <div className="min-w-0 pl-3">
                        <div className="truncate text-[11px] text-muted-foreground">
                          Paid Spots
                        </div>
                        <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums text-foreground">
                          Top {comp.prizeSpotsPaid ?? 10}
                        </div>
                      </div>
                    </div>

                    {/* Bracket Rule Badges */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="text-[10px] font-medium">
                        {deriveMaxLotCap(comp)}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] font-medium">
                        ≤30% Consistency
                      </Badge>
                      <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                        {derivePrizeSplitLabel(comp)}
                      </Badge>
                      {!comp.newsTradingAllowed ? (
                        <Badge variant="outline" className="border-amber-500/30 bg-amber-500/5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                          News Blackout ±2m
                        </Badge>
                      ) : null}
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-muted-foreground">
                          <Trophy className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                          1st Place Award
                        </span>
                        <span className="max-w-[65%] truncate text-right font-semibold text-foreground">
                          {comp.prizes[0]?.reward ?? "Cash + Funded Account"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="shrink-0 text-muted-foreground">
                          Instruments
                        </span>
                        <span className="max-w-[65%] truncate text-right text-foreground/85">
                          {comp.allowedInstruments ?? "FX Majors & Metals"}
                        </span>
                      </div>
                    </div>

                    {comp.joined ? (
                      <div className="space-y-2 border-t border-border/60 pt-3 text-xs">
                        {compBreached ? (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive">
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              Disqualified — Drawdown Ceiling Exceeded
                            </span>
                            <span className="font-mono text-[11px]">Locked</span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {comp.status === "completed" ? "Completed Entry" : "Entered"} · Rank{" "}
                              <span className="font-mono tabular-nums">#{comp.myRank}</span>
                            </span>
                            <span className="font-mono font-medium text-foreground/80 tabular-nums">
                              {comp.status === "upcoming"
                                ? `${comp.competitionAccountId ?? "Pre-registered"}`
                                : `+${(comp.myReturnPct ?? 0).toFixed(2)}%${pct ? ` · Top ${pct.topPct}%` : ""}`}
                            </span>
                          </div>
                        )}
                        {comp.status === "live" && comp.myMaxDrawdownUsedPct !== undefined ? (
                          <div className="flex items-center gap-2.5 text-[11px] text-muted-foreground">
                            <span className="shrink-0">Drawdown buffer</span>
                            <Progress
                              value={Math.min(
                                100,
                                (comp.myMaxDrawdownUsedPct / (comp.maxDrawdownPct ?? 10)) * 100,
                              )}
                              className="h-1.5 flex-1"
                            />
                            <span className="shrink-0 font-mono tabular-nums">
                              {comp.myMaxDrawdownUsedPct.toFixed(1)}% / {comp.maxDrawdownPct ?? 10}%
                            </span>
                          </div>
                        ) : null}
                      </div>
                    ) : comp.status === "completed" && comp.winnerHandle ? (
                      <div className="flex items-center justify-between border-t border-border/60 pt-3 text-xs text-muted-foreground">
                        <span>1st Place Winner: <strong className="font-medium text-foreground">{comp.winnerHandle}</strong></span>
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          +{comp.winnerReturnPct?.toFixed(2)}%
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between border-t border-border/60 pt-3 text-xs text-muted-foreground">
                        <span>
                          {formatUsd(comp.startingEquityUsd ?? 100_000)} demo allocation
                        </span>
                        <span className="font-medium text-foreground/85">$0 Entry Fee</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {!comp.joined && comp.status !== "completed" ? (
                      <>
                        <Button
                          size="sm"
                          className="flex-1 whitespace-nowrap"
                          onClick={() => openEnrollModal(comp)}
                        >
                          Enter Free
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          asChild
                          className="flex-1 whitespace-nowrap"
                        >
                          <Link href={`/competitions/${comp.id}`}>
                            Rules &amp; Standings
                          </Link>
                        </Button>
                      </>
                    ) : comp.joined && comp.status === "live" && !compBreached ? (
                      <>
                        <Button size="sm" asChild className="flex-1 whitespace-nowrap">
                          <Link href={terminalHrefFor(comp.competitionAccountId)}>
                            <Terminal className="mr-1.5 h-3.5 w-3.5" />
                            Trade Arena
                          </Link>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          asChild
                          className="flex-1 whitespace-nowrap"
                        >
                          <Link href={`/competitions/${comp.id}`}>
                            Rules &amp; Standings
                          </Link>
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        asChild
                        className="w-full whitespace-nowrap"
                      >
                        <Link href={`/competitions/${comp.id}`}>
                          {comp.status === "completed"
                            ? "Final Standings & Results"
                            : "Rules & Standings"}
                          <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    )}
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

      {/* Platform Selection & Instant Credentials Modal */}
      <Dialog
        open={enrollTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEnrollTarget(null);
            setProvisionedCreds(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {enrollTarget && !provisionedCreds ? (
            <>
              <DialogHeader>
                <DialogTitle>Select Tournament Trading Platform</DialogTitle>
                <DialogDescription>
                  Choose your execution platform for{" "}
                  <strong className="text-foreground">{enrollTarget.title}</strong> (
                  {formatUsd(enrollTarget.startingEquityUsd ?? 100_000)} demo capital · $0 entry).
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-2.5 py-2">
                {PLATFORM_OPTIONS.map((plat) => {
                  const active = selectedPlatform === plat.id;
                  return (
                    <button
                      key={plat.id}
                      type="button"
                      onClick={() => setSelectedPlatform(plat.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                        active
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">{plat.id}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {plat.latency}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{plat.tagline}</p>
                      <div className="mt-1.5 font-mono text-[11px] text-muted-foreground">
                        Server: {plat.server}
                      </div>
                    </button>
                  );
                })}
              </div>

              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setEnrollTarget(null)}>
                  Cancel
                </Button>
                <Button onClick={confirmJoinWithPlatform}>
                  Confirm &amp; Provision Account
                </Button>
              </DialogFooter>
            </>
          ) : provisionedCreds ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-5 w-5" />
                  Tournament Credentials Ready
                </DialogTitle>
                <DialogDescription>
                  Your {provisionedCreds.platform} account for{" "}
                  <strong className="text-foreground">{provisionedCreds.compTitle}</strong> is
                  provisioned and isolated from your funded accounts.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-2.5 rounded-xl border bg-muted/25 p-4 text-xs">
                {[
                  { label: "Tournament Account ID", value: provisionedCreds.accountId },
                  { label: "Platform", value: provisionedCreds.platform },
                  { label: "Broker Server", value: provisionedCreds.server },
                  { label: "Login ID", value: provisionedCreds.loginId },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-2 border-b border-border/50 pb-2 last:border-b-0 last:pb-0"
                  >
                    <span className="text-muted-foreground">{row.label}</span>
                    <div className="flex items-center gap-1.5">
                      <code className="font-mono font-semibold text-foreground">{row.value}</code>
                      <button
                        type="button"
                        onClick={() => copyField(row.label, row.value)}
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={`Copy ${row.label}`}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2">
                  <span className="text-muted-foreground">Master Password</span>
                  <div className="flex items-center gap-1.5">
                    <code className="font-mono font-semibold text-foreground">
                      {showModalPwd ? provisionedCreds.masterPassword : "••••••••••••"}
                    </code>
                    <button
                      type="button"
                      onClick={() => setShowModalPwd((v) => !v)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label="Toggle master password"
                    >
                      {showModalPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyField("Master Password", provisionedCreds.masterPassword)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label="Copy Master Password"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <DialogFooter className="gap-2 sm:justify-between">
                <Button variant="outline" asChild>
                  <Link href={`/competitions/${provisionedCreds.compId}`}>
                    View Standings
                  </Link>
                </Button>
                <Button asChild>
                  <Link href={terminalHrefFor(provisionedCreds.accountId)}>
                    <Terminal className="mr-1.5 h-4 w-4" />
                    Launch Web Terminal
                  </Link>
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
