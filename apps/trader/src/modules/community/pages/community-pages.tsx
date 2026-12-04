"use client";

import { useState } from "react";
import Link from "next/link";
import { Award, CheckCircle2, Copy, Search, Trophy, Users, Wallet } from "lucide-react";
import { summarizeTradePerformance } from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  claimReferralCommission,
  getActiveAccount,
  joinCompetition,
  useTraderStore,
} from "@/lib/trader-store";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";

interface LeaderboardEntry {
  rank: number;
  handle: string;
  country: string;
  tier: "Funded Live" | "Evaluation";
  returnPct: number;
  winRate: string;
  profitFactor: number;
  consistencyPct: number;
  payoutsCount: number;
  profitUsd: number;
  isSelf?: boolean;
}

const BASE_LEADERBOARD: LeaderboardEntry[] = [
  { rank: 1, handle: "MacroVanguard", country: "UK", tier: "Funded Live", returnPct: 24.8, winRate: "69%", profitFactor: 2.64, consistencyPct: 28, payoutsCount: 6, profitUsd: 24800 },
  { rank: 2, handle: "NordicPips", country: "SE", tier: "Funded Live", returnPct: 21.4, winRate: "64%", profitFactor: 2.31, consistencyPct: 31, payoutsCount: 5, profitUsd: 21400 },
  { rank: 3, handle: "GoldVector", country: "AE", tier: "Funded Live", returnPct: 19.1, winRate: "61%", profitFactor: 2.18, consistencyPct: 34, payoutsCount: 4, profitUsd: 19100 },
  { rank: 4, handle: "LondonOpenFX", country: "DE", tier: "Funded Live", returnPct: 16.5, winRate: "58%", profitFactor: 1.96, consistencyPct: 29, payoutsCount: 4, profitUsd: 16500 },
  { rank: 5, handle: "TokyoSessionX", country: "JP", tier: "Evaluation", returnPct: 14.2, winRate: "62%", profitFactor: 2.04, consistencyPct: 36, payoutsCount: 0, profitUsd: 14200 },
  { rank: 6, handle: "ZurichYield", country: "CH", tier: "Funded Live", returnPct: 12.9, winRate: "66%", profitFactor: 2.11, consistencyPct: 25, payoutsCount: 3, profitUsd: 12900 },
  { rank: 7, handle: "ApexQuantNY", country: "US", tier: "Funded Live", returnPct: 11.3, winRate: "57%", profitFactor: 1.88, consistencyPct: 33, payoutsCount: 3, profitUsd: 11300 },
  { rank: 8, handle: "MapleScalper", country: "CA", tier: "Evaluation", returnPct: 9.8, winRate: "55%", profitFactor: 1.79, consistencyPct: 38, payoutsCount: 0, profitUsd: 9800 },
];

export function CompetitionsPage() {
  const store = useTraderStore();
  const { toast } = useToast();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Competitions"
        description="Compete in monthly simulated tournaments for cash rewards and funded challenges."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/leaderboard">Global Leaderboard</Link>
          </Button>
        }
      />

      <div className="grid gap-5 md:grid-cols-2">
        {store.competitions.map((comp) => (
          <Card key={comp.id}>
            <CardHeader>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className={comp.status === "live" ? "font-semibold text-emerald-700 dark:text-emerald-400" : "font-medium"}>
                  {comp.status === "live" ? "Live Tournament" : comp.status === "upcoming" ? "Upcoming Registration" : "Completed"}
                </span>
                <span>{comp.monthLabel}</span>
              </div>
              <CardTitle className="mt-1.5 flex items-center gap-2 text-lg">
                <Trophy className="h-5 w-5 text-primary" />
                {comp.title}
              </CardTitle>
              <CardDescription>
                {formatUsd(comp.prizePoolUsd)} Prize Pool · {comp.entrants.toLocaleString()} entrants
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground">{comp.rulesSummary}</p>
              {comp.joined ? (
                <div className="rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300">
                  Entered · Rank <strong>#{comp.myRank}</strong> ({comp.myReturnPct ?? 0}% return)
                </div>
              ) : null}
              <div className="flex gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/competitions/${comp.id}`}>Rules &amp; Prizes</Link>
                </Button>
                {!comp.joined ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      joinCompetition(comp.id);
                      toast({ title: `Joined ${comp.title}` });
                    }}
                  >
                    Enter Free
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function CompetitionDetailPage({ id }: { id?: string }) {
  const store = useTraderStore();
  const { toast } = useToast();
  const comp = store.competitions.find((c) => c.id === id) ?? store.competitions[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={comp.title}
        description={`${comp.monthLabel} · ${formatUsd(comp.prizePoolUsd)} Prize Pool`}
        actions={
          !comp.joined ? (
            <Button
              onClick={() => {
                joinCompetition(comp.id);
                toast({ title: `Registered for ${comp.title}` });
              }}
            >
              Join Competition
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Registered (#{comp.myRank})
            </span>
          )
        }
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Prize Breakdown &amp; Rules</CardTitle>
          <CardDescription>{comp.rulesSummary}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {comp.prizes.map((p) => (
            <div key={p.place} className="flex justify-between rounded-lg border border-border p-3 text-sm">
              <span className="font-semibold">{p.place}</span>
              <span className="text-muted-foreground">{p.reward}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export function LeaderboardPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const perf = summarizeTradePerformance(
    store.closedTrades.filter((t) => t.accountId === active.id),
  );
  const [tierFilter, setTierFilter] = useState<"ALL" | "Funded Live" | "CONSISTENT">("ALL");
  const [query, setQuery] = useState("");

  const selfReturnPct = Number(
    (
      ((active.equity - active.startingBalance + active.totalWithdrawnUsd) /
        active.startingBalance) *
      100
    ).toFixed(1),
  );
  const selfRow: LeaderboardEntry = {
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
  };

  const rows = [...BASE_LEADERBOARD, selfRow].filter((r) => {
    if (tierFilter === "Funded Live" && r.tier !== "Funded Live") return false;
    if (tierFilter === "CONSISTENT" && r.consistencyPct > 33) return false;
    if (query.trim() && !`${r.handle} ${r.country}`.toLowerCase().includes(query.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Global Funded Leaderboard"
        description="Verified monthly return, profit factor, and consistency standings across active Apex Markets traders."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {[
            { id: "ALL" as const, label: "All Verified Traders" },
            { id: "Funded Live" as const, label: "Funded Live Only" },
            { id: "CONSISTENT" as const, label: "High Consistency (<=33%)" },
          ].map((t) => (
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
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter handle or region..."
            className="pl-8"
          />
        </div>
      </div>

      <Card>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rank</TableHead>
                <TableHead>Trader</TableHead>
                <TableHead>Tier</TableHead>
                <TableHead>Region</TableHead>
                <TableHead>Win / PF</TableHead>
                <TableHead>Best Day</TableHead>
                <TableHead>Return %</TableHead>
                <TableHead className="text-right">Cumulative Gain</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={`${r.rank}-${r.handle}`} className={r.isSelf ? "bg-primary/5 font-semibold" : ""}>
                  <TableCell className="font-mono tabular-nums">#{r.rank}</TableCell>
                  <TableCell>{r.handle}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.tier}</TableCell>
                  <TableCell className="font-mono text-xs">{r.country}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {r.winRate} · {r.profitFactor}
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">{r.consistencyPct}%</TableCell>
                  <TableCell
                    className={`font-mono font-semibold tabular-nums ${
                      r.returnPct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {r.returnPct >= 0 ? "+" : ""}
                    {r.returnPct}%
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {formatUsd(r.profitUsd, true)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export function ReferralDashboardPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const stats = store.referralStats;

  const copyCode = () => {
    const link = `https://trader.apexmarkets.io/?ref=${store.profile.referralCode}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(link).catch(() => {});
    }
    toast({ title: "Referral link copied", description: link });
  };

  const handleClaim = () => {
    const res = claimReferralCommission();
    if (!res.ok) {
      toast({ title: "No funds to claim", description: res.message, variant: "destructive" });
      return;
    }
    toast({
      title: `Commission ${res.payout.id} queued`,
      description: `${formatUsd(res.payout.netPayoutUsd)} routed to ${res.payout.methodLabel}.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trader Referral Partner Program"
        description="Earn 15% recurring commission when referred traders enroll in funded challenges."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/payout-history">View Payout History</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Referred Traders"
          value={String(stats.referredTraders)}
          hint="Active signups via your link"
          icon={<Users className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Earned Commission"
          value={formatUsd(stats.earnedCommissionUsd)}
          hint="15% partner tier unlocked"
          tone="positive"
          icon={<Award className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Available to Claim"
          value={formatUsd(stats.availableCommissionUsd)}
          hint={
            stats.availableCommissionUsd > 0
              ? "Ready to transfer to payout wallet"
              : "All earned commissions claimed"
          }
          tone={stats.availableCommissionUsd > 0 ? "positive" : "default"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Partner Link &amp; Instant Payout Claim</CardTitle>
          <CardDescription>
            Share your attributed referral URL or transfer accrued affiliate balances to your default withdrawal rail.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <code className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
            https://trader.apexmarkets.io/?ref={store.profile.referralCode}
          </code>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={copyCode}>
              <Copy className="mr-1.5 h-4 w-4" />
              Copy Partner Link
            </Button>
            <Button
              onClick={handleClaim}
              disabled={stats.availableCommissionUsd <= 0}
            >
              <Wallet className="mr-1.5 h-4 w-4" />
              {stats.availableCommissionUsd > 0
                ? `Claim ${formatUsd(stats.availableCommissionUsd)} to Wallet`
                : "Commission Claimed"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
