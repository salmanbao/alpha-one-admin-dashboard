"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Clock,
  Eye,
  Lock,
  Play,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import {
  depositToBattleWallet,
  joinScheduledTournament,
  TOURNAMENT_TIER_CATALOG,
  type BattleDemoAccount,
  type BattleStatus,
  type EffectiveBattlesPolicy,
  type ScheduledTournament,
  type TournamentTierId,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { formatUsd } from "@/components/trader/shared";

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return "Ended";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  return `${h}h ${m}m`;
}

export function BattlesLobbyView({
  tournaments,
  demoAccounts,
  policy,
  walletAvailableUsd,
  onOpenTerminal,
  onOpenHost,
}: {
  tournaments: ScheduledTournament[];
  demoAccounts: BattleDemoAccount[];
  policy: EffectiveBattlesPolicy;
  walletAvailableUsd: number;
  onOpenTerminal: (accountCode: string) => void;
  onOpenHost?: () => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<"all" | BattleStatus>("all");
  const [tierFilter, setTierFilter] = useState<"all" | TournamentTierId>("all");
  const [detailTournament, setDetailTournament] = useState<ScheduledTournament | null>(null);
  const [depositPrompt, setDepositPrompt] = useState<{
    tournament: ScheduledTournament;
    shortfallUsd: number;
  } | null>(null);

  const visibleTournaments = useMemo(() => {
    return tournaments.filter((t) => {
      if (!policy.enabledTiers[t.tier]) return false;
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (tierFilter !== "all" && t.tier !== tierFilter) return false;
      return true;
    });
  }, [tournaments, policy.enabledTiers, statusFilter, tierFilter]);

  const joinedByBattleId = useMemo(() => {
    const map = new Map<string, BattleDemoAccount>();
    for (const acc of demoAccounts) {
      if (acc.battleType === "tournament") map.set(acc.battleId, acc);
    }
    return map;
  }, [demoAccounts]);

  const handleJoin = (tournament: ScheduledTournament) => {
    const existing = joinedByBattleId.get(tournament.id);
    if (existing) {
      onOpenTerminal(existing.accountCode);
      return;
    }
    const res = joinScheduledTournament(tournament.id);
    if (!res.ok) {
      if (res.needsDepositUsd && res.needsDepositUsd > 0) {
        setDepositPrompt({ tournament, shortfallUsd: res.needsDepositUsd });
        return;
      }
      toast({ title: "Unable to join battle", description: res.error, variant: "destructive" });
      return;
    }
    if (res.account) {
      toast({
        title: `Provisioned ${res.account.accountCode} ($10,000 Demo)`,
        description:
          res.account.status === "ACTIVE"
            ? `Launching Battle Web Terminal for ${tournament.title}.`
            : `Registered in STANDBY. Account unlocks automatically at countdown 00:00.`,
      });
      setDetailTournament(null);
      if (policy.subModules.battle_web_terminal) {
        onOpenTerminal(res.account.accountCode);
      } else {
        router.push("/battles");
      }
    }
  };

  const handleQuickDepositAndJoin = () => {
    if (!depositPrompt) return;
    const depositAmt = Math.max(25, depositPrompt.shortfallUsd);
    depositToBattleWallet(depositAmt, "USDT_TRC20");
    const target = depositPrompt.tournament;
    setDepositPrompt(null);
    handleJoin(target);
  };

  if (!policy.subModules.scheduled_tournaments) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-foreground">
              Scheduled Tournaments Not Enabled
            </h3>
            <p className="max-w-md text-sm text-muted-foreground">
              Your prop firm has not enabled the Multi-Tier Scheduled Tournament Ladder sub-module.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Filter Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-muted/40 p-1">
          {(
            [
              { id: "all", label: "All Battles" },
              { id: "live", label: "Live" },
              { id: "coming_soon", label: "Coming Soon" },
              { id: "finished", label: "Finished" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === tab.id
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTierFilter("all")}
            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              tierFilter === "all"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            All Tiers
          </button>
          {TOURNAMENT_TIER_CATALOG.filter((tier) => policy.enabledTiers[tier.id]).map((tier) => (
            <button
              key={tier.id}
              type="button"
              onClick={() => setTierFilter(tier.id)}
              className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                tierFilter === tier.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {tier.label.split(" /")[0]}
            </button>
          ))}
          {onOpenHost && (
            <Button
              size="sm"
              className="ml-1 whitespace-nowrap shrink-0"
              onClick={onOpenHost}
            >
              <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
              Host a Battle
            </Button>
          )}
        </div>
      </div>

      {/* Tournament Grid */}
      {visibleTournaments.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No scheduled tournaments match your current filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleTournaments.map((tr) => {
            const tierMeta = TOURNAMENT_TIER_CATALOG.find((t) => t.id === tr.tier);
            const capacityPct = Math.min(
              100,
              Math.round((tr.participantsCount / Math.max(1, tr.maxCapacity)) * 100),
            );
            const joinedAccount = joinedByBattleId.get(tr.id);
            const marketLabel =
              tr.allowedSymbols === "ALL" ? "All Markets" : `${tr.allowedSymbols.join(", ")} Only`;

            return (
              <Card key={tr.id} className="flex flex-col justify-between transition-colors hover:border-primary/40">
                <CardHeader className="space-y-2 pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-semibold text-primary">
                          {tierMeta?.label.split(" /")[0]}
                        </span>
                        <span>·</span>
                        <span>{tr.durationLabel}</span>
                        <span>·</span>
                        <span>{marketLabel}</span>
                        {tr.seasonPointsMultiplier > 1 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                              <Sparkles className="h-3 w-3" />
                              {tr.seasonPointsMultiplier}x Season Points
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-semibold leading-snug text-foreground">
                        <button
                          type="button"
                          onClick={() => setDetailTournament(tr)}
                          className="text-left transition-colors hover:text-primary hover:underline"
                        >
                          {tr.title}
                        </button>
                      </h3>
                    </div>
                    <span
                      className={`shrink-0 text-xs font-semibold uppercase tracking-wide ${
                        tr.status === "live"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : tr.status === "coming_soon"
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-muted-foreground"
                      }`}
                    >
                      {tr.status === "live"
                        ? "Live"
                        : tr.status === "coming_soon"
                          ? "Coming Soon"
                          : "Finished"}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{tr.subtitle}</p>
                </CardHeader>

                <CardContent className="space-y-4 pt-0">
                  {/* Key Figures Strip */}
                  <div className="grid grid-cols-3 gap-3 rounded-lg border border-border/70 bg-muted/30 p-3">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Prize Pool</p>
                      <p className="text-sm font-semibold text-foreground font-mono tabular-nums">
                        {formatUsd(tr.prizePoolUsd)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Entry Fee</p>
                      <p className="text-sm font-semibold text-foreground font-mono tabular-nums">
                        {tr.entryFeeUsd === 0 ? "Free ($0)" : formatUsd(tr.entryFeeUsd)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">
                        {tr.status === "coming_soon" ? "Starts In" : "Time Left"}
                      </p>
                      <p className="flex items-center gap-1 text-sm font-semibold text-foreground font-mono tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        {formatCountdown(tr.countdownSeconds)}
                      </p>
                    </div>
                  </div>

                  {/* Capacity Meter */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        Capacity
                      </span>
                      <span className="font-mono tabular-nums text-foreground">
                        {tr.participantsCount} / {tr.maxCapacity} ({capacityPct}%)
                      </span>
                    </div>
                    <Progress value={capacityPct} className="h-1.5" />
                  </div>

                  {/* Footer Meta + Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                    <span className="text-xs text-muted-foreground font-mono tabular-nums">
                      $10,000 Demo · Max {tr.maxDrawdownPct}% DD · 1:{tr.leverage}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDetailTournament(tr)}
                      >
                        <Eye className="mr-1.5 h-3.5 w-3.5" />
                        Rules & Prizes
                      </Button>
                      {tr.status !== "finished" && (
                        <Button
                          size="sm"
                          variant={joinedAccount ? "secondary" : "default"}
                          onClick={() => handleJoin(tr)}
                        >
                          <Play className="mr-1.5 h-3.5 w-3.5" />
                          {joinedAccount
                            ? `Trade (${joinedAccount.accountCode})`
                            : tr.entryFeeUsd === 0
                              ? "Join Free"
                              : `Join · ${formatUsd(tr.entryFeeUsd)}`}
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Battle Detail & Prize Breakdown Dialog */}
      <Dialog
        open={Boolean(detailTournament)}
        onOpenChange={(open) => !open && setDetailTournament(null)}
      >
        {detailTournament && (
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>{detailTournament.title}</DialogTitle>
              <DialogDescription>{detailTournament.subtitle}</DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3 text-xs sm:grid-cols-5">
                <div>
                  <span className="text-muted-foreground">Starting Balance</span>
                  <p className="font-mono font-semibold text-foreground tabular-nums">
                    {formatUsd(detailTournament.startingBalanceUsd)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Max Daily DD</span>
                  <p className="font-mono font-semibold text-foreground tabular-nums">
                    {detailTournament.maxDailyDrawdownPct ??
                      Math.max(2, Math.round(detailTournament.maxDrawdownPct * 0.65))}
                    %
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Max Overall DD</span>
                  <p className="font-mono font-semibold text-foreground tabular-nums">
                    {detailTournament.maxOverallDrawdownPct ?? detailTournament.maxDrawdownPct}%
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Leverage</span>
                  <p className="font-mono font-semibold text-foreground tabular-nums">
                    1:{detailTournament.leverage}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Min Activity</span>
                  <p className="font-mono font-semibold text-foreground tabular-nums">
                    {detailTournament.minTradesRequired}+ trades
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Trophy className="h-3.5 w-3.5" />
                  Prize Pool Distribution ({formatUsd(detailTournament.prizePoolUsd)})
                </h4>
                <div className="divide-y divide-border rounded-lg border border-border text-xs">
                  {detailTournament.prizeBreakdown.map((row) => (
                    <div
                      key={row.place}
                      className="flex items-center justify-between px-3 py-2 font-mono tabular-nums"
                    >
                      <span className="font-sans font-medium text-foreground">{row.place}</span>
                      <span className="text-muted-foreground">{row.pct}%</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatUsd(row.amountUsd)}
                      </span>
                      <span className="text-muted-foreground">+{row.seasonPoints} pts</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-border/70 bg-muted/20 p-3 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  Auto-provisions an isolated <span className="font-mono text-foreground">BTL-XXXXXX</span> demo
                  account. All open positions auto-flatten at battle expiry. Anti-hedging, Sybil 1-entry, and
                  4-step deterministic tie-breakers apply.
                </span>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setDetailTournament(null)}>
                Close
              </Button>
              {detailTournament.status !== "finished" && (
                <Button onClick={() => handleJoin(detailTournament)}>
                  {joinedByBattleId.has(detailTournament.id)
                    ? "Open Battle Terminal"
                    : detailTournament.entryFeeUsd === 0
                      ? "Join Free & Provision Account"
                      : `Escrow ${formatUsd(detailTournament.entryFeeUsd)} & Join`}
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* Quick Deposit Prompt when Wallet Balance is Short */}
      <Dialog open={Boolean(depositPrompt)} onOpenChange={(o) => !o && setDepositPrompt(null)}>
        {depositPrompt && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Wallet className="h-4 w-4" />
                Top Up Battle Wallet to Join
              </DialogTitle>
              <DialogDescription>
                {depositPrompt.tournament.title} requires{" "}
                {formatUsd(depositPrompt.tournament.entryFeeUsd)} entry fee. Your available wallet
                balance is {formatUsd(walletAvailableUsd)}.
              </DialogDescription>
            </DialogHeader>
            <p className="text-xs text-muted-foreground">
              Deposit {formatUsd(Math.max(25, depositPrompt.shortfallUsd))} instantly via USDT TRC20
              to unlock entry and auto-provision your $10,000 battle demo account.
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDepositPrompt(null)}>
                Cancel
              </Button>
              <Button onClick={handleQuickDepositAndJoin}>
                Deposit {formatUsd(Math.max(25, depositPrompt.shortfallUsd))} & Join Battle
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
