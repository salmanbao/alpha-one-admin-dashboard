"use client";

import Link from "next/link";
import { Award, Copy, Trophy, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { joinCompetition, useTraderStore } from "@/lib/trader-store";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";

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
              <div className="flex items-center justify-between">
                <Badge variant={comp.status === "live" ? "default" : "secondary"}>
                  {comp.status.toUpperCase()}
                </Badge>
                <span className="text-xs text-muted-foreground">{comp.monthLabel}</span>
              </div>
              <CardTitle className="mt-2 flex items-center gap-2 text-lg">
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
                  <Link href={`/competitions/${comp.id}`}>Rules & Prizes</Link>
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
            <Badge>Registered (#{comp.myRank})</Badge>
          )
        }
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Prize Breakdown & Rules</CardTitle>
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
  const rows = [
    { rank: 1, handle: "MacroVanguard", country: "UK", returnPct: "+24.8%", winRate: "69%", profit: "$24,800" },
    { rank: 2, handle: "NordicPips", country: "SE", returnPct: "+21.4%", winRate: "64%", profit: "$21,400" },
    { rank: 3, handle: "GoldVector", country: "AE", returnPct: "+19.1%", winRate: "61%", profit: "$19,100" },
    { rank: 34, handle: "Alex Rivera (You)", country: "US", returnPct: "+7.4%", winRate: "67%", profit: "$7,420" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Global Funded Leaderboard"
        description="Verified monthly percentage return rankings across active Apex Markets traders."
      />
      <Card>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rank</TableHead>
                <TableHead>Trader</TableHead>
                <TableHead>Region</TableHead>
                <TableHead>Win Rate</TableHead>
                <TableHead>Return %</TableHead>
                <TableHead className="text-right">Net Gain</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.rank} className={r.rank === 34 ? "bg-primary/5 font-semibold" : ""}>
                  <TableCell className="font-mono">#{r.rank}</TableCell>
                  <TableCell>{r.handle}</TableCell>
                  <TableCell className="font-mono text-xs">{r.country}</TableCell>
                  <TableCell className="font-mono">{r.winRate}</TableCell>
                  <TableCell className="font-mono text-emerald-600 dark:text-emerald-400">{r.returnPct}</TableCell>
                  <TableCell className="text-right font-mono">{r.profit}</TableCell>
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

  const copyCode = () => {
    const link = `https://trader.apexmarkets.io/?ref=${store.profile.referralCode}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(link).catch(() => {});
    }
    toast({ title: "Referral link copied", description: link });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trader Referral Partner Program"
        description="Earn 15% recurring commission when referred traders enroll in funded challenges."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard label="Referred Traders" value="18" hint="Active signups via your link" icon={<Users className="h-4 w-4" />} />
        <KpiMetricCard label="Earned Commission" value="$1,420.00" hint="15% tier unlocked" tone="positive" icon={<Award className="h-4 w-4" />} />
        <KpiMetricCard label="Available to Claim" value="$340.00" hint="Transfers directly to payout wallet" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your Referral Link</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <code className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
            https://trader.apexmarkets.io/?ref={store.profile.referralCode}
          </code>
          <Button onClick={copyCode}>
            <Copy className="mr-1.5 h-4 w-4" />
            Copy Partner Link
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
