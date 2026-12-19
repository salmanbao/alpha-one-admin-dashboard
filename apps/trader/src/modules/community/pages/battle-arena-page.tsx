"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Eye,
  Lock,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Swords,
  Terminal,
  Trophy,
  Zap,
} from "lucide-react";
import {
  ARENA_CHALLENGERS_DIRECTORY,
  simulateBattleSessionTick,
  validateBattleJoin,
  type BattleMatch,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  getActiveAccount,
  setActiveAccountId,
  useTraderStore,
} from "@/lib/trader-store";
import { useTraderBattleArena } from "@/lib/battle-arena-hook";
import {
  AcceptBattleDialog,
  BattleInspectorDialog,
  CreateBattleDialog,
} from "../components/battle-arena-dialogs";
import { cn } from "@/lib/utils";

type LobbyFilter = "all" | "same_challenge" | "cross_challenge" | "my_duels" | "history";

function statusToneClasses(status: BattleMatch["status"]): string {
  switch (status) {
    case "live":
      return "text-emerald-700 dark:text-emerald-400";
    case "open":
      return "text-amber-700 dark:text-amber-400";
    case "flagged":
      return "text-destructive";
    case "settled":
      return "text-primary";
    case "voided":
      return "text-muted-foreground";
  }
}

export function BattleArenaPage() {
  const store = useTraderStore();
  const activeAccount = getActiveAccount(store);
  const { toast } = useToast();
  const { globalPolicy, policy, tenantConfig, matches } = useTraderBattleArena();

  const traderId = store.profile.traderId;
  const traderName = store.profile.fullName;
  const traderHandle = useMemo(() => {
    if (store.profile.publicHandle?.trim()) {
      const h = store.profile.publicHandle.trim();
      return h.startsWith("@") ? h : `@${h}`;
    }
    const slug = store.profile.fullName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    return `@${slug || "trader"}`;
  }, [store.profile.publicHandle, store.profile.fullName]);

  const [filter, setFilter] = useState<LobbyFilter>("all");
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [directTargetId, setDirectTargetId] = useState<string | undefined>(undefined);
  const [acceptTarget, setAcceptTarget] = useState<BattleMatch | null>(null);
  const [inspectTarget, setInspectTarget] = useState<BattleMatch | null>(null);
  const [sandboxOpen, setSandboxOpen] = useState(false);

  const activeShowdown = useMemo(() => {
    const myLive = matches.find(
      (m) =>
        m.status === "live" &&
        (m.challenger.traderId === traderId || m.opponent?.traderId === traderId),
    );
    return (
      myLive ??
      matches.find((m) => m.status === "live") ??
      matches.find((m) => m.status === "open") ??
      matches[0]
    );
  }, [matches, traderId]);

  // Keep inspector synced with latest store updates (e.g. after tick)
  const syncedInspectTarget = useMemo(
    () => (inspectTarget ? matches.find((m) => m.id === inspectTarget.id) ?? inspectTarget : null),
    [inspectTarget, matches],
  );

  const metrics = useMemo(() => {
    const openCount = matches.filter((m) => m.status === "open").length;
    const liveCount = matches.filter((m) => m.status === "live").length;
    const mySettled = matches.filter(
      (m) =>
        m.status === "settled" &&
        (m.challenger.traderId === traderId || m.opponent?.traderId === traderId),
    );
    const wins = mySettled.filter((m) => m.winnerTraderId === traderId).length;
    const losses = mySettled.length - wins;
    const wonUsd = mySettled
      .filter((m) => m.winnerTraderId === traderId)
      .reduce((acc, m) => acc + m.winnerPayoutUsd, 0);

    const baseElo = 1500 + store.accounts.filter((a) => a.phase === "funded").length * 140 + Math.min(120, Math.round(store.loyaltyPoints / 25));

    return {
      openCount,
      liveCount,
      wins,
      losses,
      wonUsd,
      elo: baseElo + wins * 18 - losses * 12,
    };
  }, [matches, traderId, store.accounts, store.loyaltyPoints]);

  // Available Arena escrow wallet balance (earned bounties + available partner commission + base reserve)
  const escrowBalanceUsd = useMemo(
    () => Math.round(500 + metrics.wonUsd + store.referralStats.availableCommissionUsd),
    [metrics.wonUsd, store.referralStats.availableCommissionUsd],
  );

  const lobbyMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matches.filter((m) => {
      if (filter === "history") {
        if (m.status !== "settled" && m.status !== "voided") return false;
      } else {
        if (m.status === "settled" || m.status === "voided") return false;
      }
      if (filter === "same_challenge" && m.compatibilityMode !== "same_challenge") return false;
      if (filter === "cross_challenge" && m.compatibilityMode !== "cross_challenge") return false;
      if (
        filter === "my_duels" &&
        m.challenger.traderId !== traderId &&
        m.opponent?.traderId !== traderId
      ) {
        return false;
      }
      if (!q) return true;
      const hay = `${m.id} ${m.title} ${m.challenger.traderName} ${m.challenger.challengeTierLabel} ${m.opponent?.traderName ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [matches, filter, query, traderId]);

  const settledLedger = useMemo(
    () => matches.filter((m) => m.status === "settled" || m.status === "voided" || m.status === "flagged"),
    [matches],
  );

  const openIssueModal = (targetId?: string) => {
    setDirectTargetId(targetId);
    setCreateOpen(true);
  };

  const handleHeroTick = () => {
    if (!activeShowdown || activeShowdown.status !== "live") return;
    const updated = simulateBattleSessionTick(activeShowdown.id, 0.65, 0.42);
    if (updated) {
      toast({
        title: "Live Arena Session Tick",
        description: `${updated.challenger.traderName} (${updated.challenger.normalizedScore.toFixed(1)} pts) vs ${updated.opponent?.traderName ?? "Open"} (${updated.opponent?.normalizedScore.toFixed(1) ?? "0"} pts)`,
      });
    }
  };

  const spotlightChallenger = activeShowdown?.challenger;
  const spotlightOpponent = activeShowdown?.opponent;
  const spotlightTotal = spotlightChallenger
    ? Math.max(
        1,
        Math.abs(spotlightChallenger.normalizedScore) +
          Math.abs(spotlightOpponent?.normalizedScore ?? 0),
      )
    : 1;
  const spotlightLeadPct =
    spotlightChallenger && spotlightOpponent
      ? Math.min(
          84,
          Math.max(
            16,
            Math.round((Math.max(1, spotlightChallenger.normalizedScore) / spotlightTotal) * 100),
          ),
        )
      : 50;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Battle Arena"
        description={policy.featuredArenaHeadline}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/competitions" className="whitespace-nowrap">
                <Trophy className="mr-1.5 h-4 w-4" />
                Tournaments
              </Link>
            </Button>
            <Button
              size="sm"
              disabled={!policy.arenaAvailable}
              onClick={() => openIssueModal(undefined)}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Issue Challenge
            </Button>
          </div>
        }
      />

      {/* Platform / Firm Governance Banner when paused or restricted */}
      {(!policy.arenaAvailable || !policy.crossChallengeEnabled) && (
        <div
          className={cn(
            "flex flex-col gap-2 rounded-xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between",
            !policy.arenaAvailable
              ? "border-destructive/40 bg-destructive/5 text-destructive"
              : "border-amber-500/40 bg-amber-50/60 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200",
          )}
        >
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <span className="font-semibold">
                {!policy.arenaAvailable
                  ? "Battle Arena Paused"
                  : "Same-Challenge Mirror Mode Only"}
              </span>
              <span className="mx-1.5">·</span>
              <span>
                {!policy.arenaAvailable
                  ? policy.unavailableReason
                  : "Cross-Challenge Open Battles are currently restricted by Prop Firm or Platform policy. You can still compete against traders on identical challenge tiers."}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Hero Live 1v1 VS Showdown Card */}
      {activeShowdown && spotlightChallenger && (
        <div className="relative overflow-hidden rounded-2xl border border-emerald-950/30 bg-[#08160f] text-white shadow-sm">
          <Image
            src="/images/competition_featured_backdrop_1796653677606.jpg"
            alt="Battle Arena trading desk backdrop"
            fill
            sizes="100vw"
            loading="eager"
            referrerPolicy="no-referrer"
            className="object-cover opacity-35"
          />
          <div className="relative z-10 bg-gradient-to-r from-[#07150e]/95 via-[#0b1f15]/90 to-[#112a1d]/80 p-5 sm:p-7">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-300">
                  <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    {activeShowdown.status === "live" ? "Live 1v1 Showdown" : "Featured Arena Match"}
                  </span>
                  <span aria-hidden="true" className="text-emerald-200/40">·</span>
                  <span>
                    {activeShowdown.compatibilityMode === "cross_challenge"
                      ? "Cross-Challenge Normalized"
                      : "Same-Challenge Mirror"}
                  </span>
                  <span aria-hidden="true" className="text-emerald-200/40">·</span>
                  <span className="font-mono">{activeShowdown.timeRemainingLabel}</span>
                </div>

                <h2 className="font-serif text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  {activeShowdown.title}
                </h2>
                <p className="max-w-2xl text-xs text-emerald-100/75 sm:text-sm">
                  {activeShowdown.compatibilityMode === "cross_challenge"
                    ? "Different account sizes competing on equal risk-normalized footing — Return %, Max Drawdown discipline, and Win Rate decide the winner."
                    : `Strict mirror duel for ${spotlightChallenger.challengeTierLabel} traders competing under identical rules.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Button
                  size="sm"
                  asChild
                  className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400 font-semibold"
                >
                  <Link
                    href={`/web-terminal?accountId=${encodeURIComponent(
                      activeShowdown.challenger.traderId === traderId
                        ? activeShowdown.challenger.accountId
                        : activeShowdown.opponent?.traderId === traderId
                          ? activeShowdown.opponent.accountId
                          : activeAccount.id,
                    )}`}
                  >
                    <Terminal className="mr-1.5 h-3.5 w-3.5" />
                    Open Terminal to Trade Duel
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="bg-white/10 text-white hover:bg-white/20 border-white/15"
                  onClick={() => setInspectTarget(activeShowdown)}
                >
                  <Eye className="mr-1.5 h-3.5 w-3.5" />
                  Inspect VS Duel
                </Button>
              </div>
            </div>

            {activeShowdown.status === "live" ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSandboxOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-200/70 hover:text-emerald-100"
                >
                  <span>Sandbox Controls</span>
                  <ChevronDown
                    className={cn("h-3 w-3 transition-transform", sandboxOpen && "rotate-180")}
                  />
                </button>
                {sandboxOpen ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-6 bg-white/10 px-2.5 text-[11px] text-white hover:bg-white/20 border-white/15"
                    onClick={handleHeroTick}
                  >
                    <Play className="mr-1 h-3 w-3" />
                    Simulate Session Tick
                  </Button>
                ) : null}
              </div>
            ) : null}

            {/* Side-by-Side VS Meter */}
            <div className="mt-6 grid gap-4 border-t border-white/15 pt-5 md:grid-cols-11 md:items-center">
              <div className="md:col-span-4 space-y-1">
                <div className="text-[11px] uppercase tracking-wide text-emerald-200/70">
                  {spotlightChallenger.challengeTierLabel}
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-base font-semibold text-white">
                    {spotlightChallenger.traderName}
                  </span>
                  <span className="font-mono text-lg font-bold tabular-nums text-emerald-300">
                    {spotlightChallenger.normalizedScore.toFixed(1)} pts
                  </span>
                </div>
                <div className="text-xs font-mono tabular-nums text-emerald-100/80">
                  +{spotlightChallenger.returnPct.toFixed(2)}% ROI ·{" "}
                  {spotlightChallenger.maxDrawdownUsedPct.toFixed(2)}% Max Drawdown
                </div>
              </div>

              <div className="md:col-span-3 space-y-2 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-emerald-200/80">
                  {activeShowdown.winnerPayoutUsd > 0
                    ? `${formatUsd(activeShowdown.winnerPayoutUsd)} Winner Payout`
                    : "Ranked ELO Match"}
                </div>
                <Progress value={spotlightLeadPct} className="h-2 bg-white/15" />
                <div className="text-[11px] text-emerald-100/65">
                  {activeShowdown.entryFeeUsd > 0
                    ? `$${activeShowdown.entryFeeUsd} stake per side · ${activeShowdown.rakePct}% rake`
                    : activeShowdown.bountyLabel ?? "Firm Sponsored"}
                </div>
              </div>

              <div className="md:col-span-4 space-y-1 md:text-right">
                {spotlightOpponent ? (
                  <>
                    <div className="text-[11px] uppercase tracking-wide text-emerald-200/70">
                      {spotlightOpponent.challengeTierLabel}
                    </div>
                    <div className="flex items-baseline justify-between gap-2 md:flex-row-reverse">
                      <span className="text-base font-semibold text-white">
                        {spotlightOpponent.traderName}
                      </span>
                      <span className="font-mono text-lg font-bold tabular-nums text-white">
                        {spotlightOpponent.normalizedScore.toFixed(1)} pts
                      </span>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-emerald-100/80">
                      {spotlightOpponent.returnPct >= 0 ? "+" : ""}
                      {spotlightOpponent.returnPct.toFixed(2)}% ROI ·{" "}
                      {spotlightOpponent.maxDrawdownUsedPct.toFixed(2)}% Max Drawdown
                    </div>
                  </>
                ) : (
                  <div className="text-sm text-emerald-100/80">
                    Open Challenger Slot · Waiting for opponent
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4-KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiMetricCard
          label="Open & Live Duels"
          value={String(metrics.openCount + metrics.liveCount)}
          hint={`${metrics.liveCount} live · ${metrics.openCount} open in lobby`}
          tone="positive"
          icon={<Swords className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Arena Record & ELO"
          value={`${metrics.wins}W – ${metrics.losses}L`}
          hint={`${metrics.elo} ELO · ${traderHandle}`}
          icon={<Zap className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Escrow Wallet Balance"
          value={formatUsd(escrowBalanceUsd)}
          hint={`${formatUsd(metrics.wonUsd)} net bounties won`}
          tone="positive"
          icon={<Trophy className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Active Match Modes"
          value={
            policy.crossChallengeEnabled
              ? "Same + Cross"
              : policy.sameChallengeEnabled
                ? "Same-Tier"
                : "Paused"
          }
          hint={`Max stake $${policy.effectiveMaxEntryFeeUsd} · ${policy.effectiveRakePct}% rake`}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      {/* Filter Bar + Active Account Selector */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "All Active & Open" },
                { id: "same_challenge", label: "Same-Challenge Mirror" },
                { id: "cross_challenge", label: "Cross-Challenge Open" },
                { id: "my_duels", label: "My Duels" },
                { id: "history", label: "Settled" },
              ] as const
            ).map((item) => (
              <Button
                key={item.id}
                size="sm"
                variant={filter === item.id ? "default" : "outline"}
                className="h-8 text-xs"
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                Duel as:
              </span>
              <Select
                value={activeAccount.id}
                onValueChange={(id) => setActiveAccountId(id)}
              >
                <SelectTrigger className="h-8 w-[220px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {store.accounts
                    .filter((a) => a.status === "active")
                    .map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.programName} ({acc.id})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="relative w-full sm:w-[210px]">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search duels or traders..."
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Arena Lobby Grid */}
      {lobbyMatches.length === 0 ? (
        <EmptySectionCard
          title="No duels match this filter"
          description="Try switching challenge compatibility filters or issue a new 1v1 challenge."
          action={
            <Button size="sm" onClick={() => setFilter("all")}>
              Show All Battles
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {lobbyMatches.map((match) => {
            const joinCheck = validateBattleJoin({
              match,
              policy,
              joinerTraderId: traderId,
              joinerAccount: {
                id: activeAccount.id,
                status: activeAccount.status,
                programName: activeAccount.programName,
                startingBalance: activeAccount.startingBalance,
                phase: activeAccount.phase,
              },
            });

            const isMyDuel =
              match.challenger.traderId === traderId ||
              match.opponent?.traderId === traderId;

            return (
              <Card
                key={match.id}
                className="flex flex-col justify-between transition-colors hover:border-border"
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                        <span className={statusToneClasses(match.status)}>
                          {match.status === "live"
                            ? "Live"
                            : match.status === "open"
                              ? "Open Lobby"
                              : match.status === "flagged"
                                ? "Integrity Hold"
                                : "Settled"}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <span className="text-foreground">
                          {match.compatibilityMode === "same_challenge"
                            ? "Same-Challenge Mirror"
                            : "Cross-Challenge Open"}
                        </span>
                        {match.sponsored && (
                          <>
                            <span className="text-muted-foreground">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-primary">
                              <Sparkles className="h-3 w-3" />
                              Firm Sponsored
                            </span>
                          </>
                        )}
                        {match.directTargetTraderId && (
                          <>
                            <span className="text-muted-foreground">·</span>
                            <span className="font-semibold text-amber-700 dark:text-amber-400">
                              Direct Invite
                            </span>
                          </>
                        )}
                      </div>
                      <CardTitle className="text-base leading-snug">
                        {match.title}
                      </CardTitle>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                      {match.id}
                    </span>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Combatants Summary */}
                  <div className="grid grid-cols-2 gap-3 border-y py-3 text-xs">
                    <div>
                      <div className="text-[11px] text-muted-foreground">Challenger</div>
                      <div className="mt-0.5 font-semibold text-foreground">
                        {match.challenger.traderName}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {match.challenger.challengeTierLabel} · {match.challenger.eloRating} ELO
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[11px] text-muted-foreground">
                        {match.opponent ? "Opponent" : "Compatibility Rule"}
                      </div>
                      {match.opponent ? (
                        <>
                          <div className="mt-0.5 font-semibold text-foreground">
                            {match.opponent.traderName}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {match.opponent.challengeTierLabel}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="mt-0.5 font-semibold text-foreground">
                            {match.compatibilityMode === "same_challenge"
                              ? match.requiredTierLabel ?? match.challenger.challengeTierLabel
                              : "Any Active Tier ($25K–$200K)"}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {match.durationLabel}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Compatibility / Stake Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="text-[11px] text-muted-foreground">
                        {match.bountyLabel ? "Bounty Reward" : "Winner Payout"}
                      </div>
                      <div className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {match.winnerPayoutUsd > 0
                          ? formatUsd(match.winnerPayoutUsd)
                          : "Ranked +28 ELO"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {match.bountyLabel
                          ? match.bountyLabel
                          : match.entryFeeUsd > 0
                            ? `$${match.entryFeeUsd} entry stake · ${match.durationLabel}`
                            : `Free entry · ${match.durationLabel}`}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {match.status === "open" ? (
                        <Button
                          size="sm"
                          disabled={!policy.arenaAvailable}
                          variant={joinCheck.ok ? "default" : "outline"}
                          onClick={() => setAcceptTarget(match)}
                        >
                          {joinCheck.ok ? "Accept Duel" : "Check Tier"}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant={isMyDuel ? "default" : "outline"}
                          onClick={() => setInspectTarget(match)}
                        >
                          Inspect VS
                          <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Subtle active-account compatibility hint on open duels */}
                  {match.status === "open" && (
                    <div
                      className={cn(
                        "flex items-center gap-1.5 text-[11px]",
                        joinCheck.ok
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-amber-700 dark:text-amber-400",
                      )}
                    >
                      {joinCheck.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>
                        {joinCheck.ok
                          ? `Ready with ${activeAccount.id} (${activeAccount.programName})`
                          : joinCheck.reason}
                      </span>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Active Challengers Directory — Direct 1v1 Invite */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Challengers Online for Direct Duels</CardTitle>
          <CardDescription>
            Invite any trader directly for a Same-Challenge Mirror Duel or Cross-Challenge Open Clash.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {ARENA_CHALLENGERS_DIRECTORY.map((c) => (
            <div
              key={c.traderId}
              className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-0.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">{c.name}</span>
                  <span className="font-mono text-muted-foreground">{c.handle}</span>
                  <span className="text-muted-foreground">·</span>
                  <span className="font-mono font-medium text-primary tabular-nums">
                    {c.eloRating} ELO
                  </span>
                </div>
                <div className="text-muted-foreground">
                  {c.preferredTierLabel} · {c.winStreak}W streak · Avg +{c.avgReturnPct}% ROI · {c.region}
                </div>
              </div>

              <Button
                size="sm"
                variant="outline"
                disabled={!policy.arenaAvailable || !policy.allowDirectInvites}
                onClick={() => openIssueModal(c.traderId)}
              >
                <Swords className="mr-1.5 h-3.5 w-3.5" />
                Challenge {c.name.split(" ")[0]}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Settled & Audited Battles Ledger Table */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b bg-muted/20 px-5 py-3.5">
          <CardTitle className="text-base">Settled Battles &amp; Verification Ledger</CardTitle>
          <CardDescription>
            Audited head-to-head results across Same-Challenge Mirror and Cross-Challenge Open formats.
          </CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/20 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Match</th>
                <th className="px-4 py-3">Format &amp; Tiers</th>
                <th className="px-4 py-3">Normalized Score</th>
                <th className="px-4 py-3">Outcome &amp; Payout</th>
                <th className="px-5 py-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {settledLedger.map((m) => {
                const winnerName =
                  m.winnerTraderId === m.challenger.traderId
                    ? m.challenger.traderName
                    : m.opponent?.traderName ?? "—";
                return (
                  <tr key={m.id} className="hover:bg-muted/20">
                    <td className="px-5 py-3.5 align-top">
                      <div className="font-semibold text-foreground">{m.title}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {m.id} · {m.durationLabel}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-medium text-foreground">
                        {m.compatibilityMode === "same_challenge"
                          ? "Same-Challenge Mirror"
                          : "Cross-Challenge Open"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {m.challenger.challengeTierLabel}
                        {m.opponent ? ` vs ${m.opponent.challengeTierLabel}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top font-mono tabular-nums">
                      <div className="text-foreground">
                        {m.challenger.normalizedScore.toFixed(1)} pts vs{" "}
                        {m.opponent ? `${m.opponent.normalizedScore.toFixed(1)} pts` : "—"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {m.challenger.returnPct >= 0 ? "+" : ""}
                        {m.challenger.returnPct.toFixed(2)}% vs{" "}
                        {m.opponent
                          ? `${m.opponent.returnPct >= 0 ? "+" : ""}${m.opponent.returnPct.toFixed(2)}%`
                          : "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      {m.status === "flagged" ? (
                        <span className="font-medium text-destructive">
                          Escrow Frozen (${m.prizePoolUsd})
                        </span>
                      ) : m.status === "voided" ? (
                        <span className="text-muted-foreground">Voided · Escrow Refunded</span>
                      ) : (
                        <>
                          <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                            Winner: {winnerName}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {m.winnerPayoutUsd > 0 ? formatUsd(m.winnerPayoutUsd) : m.bountyLabel}
                          </div>
                        </>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right align-top">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => setInspectTarget(m)}
                      >
                        Details
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modals */}
      <CreateBattleDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        accounts={store.accounts}
        activeAccount={activeAccount}
        traderId={traderId}
        traderName={traderName}
        traderHandle={traderHandle}
        traderElo={metrics.elo}
        kycStatus={store.kyc.status}
        country={store.profile.country}
        escrowBalanceUsd={escrowBalanceUsd}
        policy={policy}
        tenantConfig={tenantConfig}
        preselectedTargetId={directTargetId}
      />

      <AcceptBattleDialog
        match={acceptTarget}
        onOpenChange={(open) => !open && setAcceptTarget(null)}
        accounts={store.accounts}
        activeAccount={activeAccount}
        traderId={traderId}
        traderName={traderName}
        traderHandle={traderHandle}
        traderElo={metrics.elo}
        kycStatus={store.kyc.status}
        country={store.profile.country}
        escrowBalanceUsd={escrowBalanceUsd}
        policy={policy}
      />

      <BattleInspectorDialog
        match={syncedInspectTarget}
        normalizationWeights={globalPolicy.normalizationWeights}
        activeAccountId={activeAccount.id}
        traderId={traderId}
        onRematch={(opponentId) => openIssueModal(opponentId)}
        onOpenChange={(open) => !open && setInspectTarget(null)}
      />
    </div>
  );
}
