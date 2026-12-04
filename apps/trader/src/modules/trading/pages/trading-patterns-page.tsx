"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Clock,
  Download,
  ListChecks,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  summarizeTradePerformance,
  summarizeTradingPatterns,
} from "@pfaas/platform-core";
import { BarSeries } from "@pfaas/ui/platform-charts";
import { Badge } from "@/components/ui/badge";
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
import {
  AccountContextBar,
  EmptySectionCard,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";
import { getActiveAccount, useTraderStore } from "@/lib/trader-store";

type ScopeMode = "active" | "portfolio";
type EdgeFilter = "all" | "positive" | "negative";

export function TradingPatternsPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const [scope, setScope] = useState<ScopeMode>("active");
  const [edgeFilter, setEdgeFilter] = useState<EdgeFilter>("all");
  const [query, setQuery] = useState("");

  const scopedTrades = useMemo(
    () =>
      scope === "active"
        ? store.closedTrades.filter((t) => t.accountId === active.id)
        : store.closedTrades,
    [active.id, scope, store.closedTrades],
  );

  const scopedJournal = useMemo(
    () =>
      scope === "active"
        ? store.journal.filter((j) => j.accountId === active.id)
        : store.journal,
    [active.id, scope, store.journal],
  );

  const patterns = useMemo(
    () => summarizeTradingPatterns(scopedTrades, scopedJournal),
    [scopedJournal, scopedTrades],
  );

  const perf = useMemo(() => summarizeTradePerformance(scopedTrades), [scopedTrades]);

  const peakSession = useMemo(() => {
    if (perf.bySession.length === 0) return null;
    return [...perf.bySession].sort((a, b) => b.netPnl - a.netPnl)[0] ?? null;
  }, [perf.bySession]);

  const filteredSetups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return patterns.bySetup.filter((row) => {
      if (edgeFilter === "positive" && row.netPnlUsd < 0) return false;
      if (edgeFilter === "negative" && row.netPnlUsd >= 0) return false;
      if (!q) return true;
      return (
        row.setupTag.toLowerCase().includes(q) ||
        row.symbols.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [edgeFilter, patterns.bySetup, query]);

  const exportCsv = () => {
    const header =
      "SetupTag,Trades,Wins,Losses,WinRatePct,ProfitFactor,AvgR,AvgHoldMins,ExpectancyUsd,NetPnlUsd,Rating\n";
    const rows = patterns.bySetup
      .map((s) =>
        [
          `"${s.setupTag.replaceAll('"', '""')}"`,
          s.trades,
          s.wins,
          s.losses,
          s.winRatePct,
          s.profitFactor,
          s.avgRMultiple,
          s.avgDurationMins,
          s.expectancyUsd,
          s.netPnlUsd,
          s.edgeRating,
        ].join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${scope === "active" ? active.id : "portfolio"}-trading-patterns.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Patterns & Edge Attribution"
        description="Isolate repeatable setup expectancy, optimal holding durations, session timing edge, and rule-adherence behavioral leaks."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={patterns.bySetup.length === 0}>
              <Download className="mr-1.5 h-4 w-4" />
              Export Patterns CSV
            </Button>
            <Button size="sm" asChild>
              <Link href="/trading-journal">
                <BookOpen className="mr-1.5 h-4 w-4" />
                Open Trading Journal
              </Link>
            </Button>
          </div>
        }
      />

      <AccountContextBar />

      <Card className="border-border/80">
        <CardContent className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Account scope">
            <Button
              type="button"
              size="sm"
              variant={scope === "active" ? "default" : "outline"}
              onClick={() => setScope("active")}
            >
              Active Account ({active.id})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={scope === "portfolio" ? "default" : "outline"}
              onClick={() => setScope("portfolio")}
            >
              All Accounts ({store.closedTrades.length} trades)
            </Button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-1.5" role="group" aria-label="Edge rating filter">
              <Button
                type="button"
                size="sm"
                variant={edgeFilter === "all" ? "default" : "outline"}
                onClick={() => setEdgeFilter("all")}
              >
                All Setups
              </Button>
              <Button
                type="button"
                size="sm"
                variant={edgeFilter === "positive" ? "default" : "outline"}
                onClick={() => setEdgeFilter("positive")}
              >
                Positive Edge
              </Button>
              <Button
                type="button"
                size="sm"
                variant={edgeFilter === "negative" ? "default" : "outline"}
                onClick={() => setEdgeFilter("negative")}
              >
                Leaks (&lt; $0)
              </Button>
            </div>
            <div className="relative sm:w-60">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search setup or symbol..."
                aria-label="Search setups or symbols"
                className="h-9 pl-8 text-xs"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {patterns.totalTrades === 0 ? (
        <EmptySectionCard
          title={`No closed trades logged on ${active.id} yet`}
          description="Switch to All Accounts to inspect portfolio-wide setup patterns, or place and close trades in the Web Terminal."
          action={
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setScope("portfolio")}>
                View All Portfolio Accounts
              </Button>
              <Button asChild>
                <Link href="/web-terminal">Open Web Terminal</Link>
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetricCard
              label="Top Edge Setup"
              value={patterns.topSetup ? patterns.topSetup.setupTag : "—"}
              hint={
                patterns.topSetup
                  ? `${formatUsd(patterns.topSetup.netPnlUsd, true)} · ${patterns.topSetup.winRatePct}% WR · ${patterns.topSetup.avgRMultiple}R`
                  : "No setup tags found"
              }
              tone="positive"
              icon={<Award className="h-4 w-4" />}
            />
            <KpiMetricCard
              label="Peak Trading Session"
              value={peakSession ? peakSession.session : "—"}
              hint={
                peakSession
                  ? `${formatUsd(peakSession.netPnl, true)} across ${peakSession.trades} trades (${peakSession.winRatePct}% WR)`
                  : "No sessions recorded"
              }
              tone={peakSession && peakSession.netPnl >= 0 ? "positive" : "warning"}
              icon={<Sparkles className="h-4 w-4" />}
            />
            <KpiMetricCard
              label="Optimal Hold Window"
              value={patterns.bestHoldWindow ? patterns.bestHoldWindow.windowLabel : "—"}
              hint={
                patterns.bestHoldWindow
                  ? `${formatUsd(patterns.bestHoldWindow.netPnlUsd, true)} · Avg ${patterns.bestHoldWindow.avgRMultiple}R`
                  : "No holding duration logged"
              }
              tone="positive"
              icon={<Clock className="h-4 w-4" />}
            />
            <KpiMetricCard
              label="Plan Discipline Edge"
              value={
                patterns.disciplineImpact.followedTrades > 0
                  ? `${patterns.disciplineImpact.followedWinRatePct}% WR`
                  : "—"
              }
              hint={
                patterns.disciplineImpact.brokenTrades > 0
                  ? `Followed plan beats off-plan by ${formatUsd(patterns.disciplineImpact.planEdgeDeltaUsd, true)}/trade`
                  : `${patterns.disciplineImpact.followedTrades} journaled plan trade(s)`
              }
              tone={patterns.disciplineImpact.planEdgeDeltaUsd >= 0 ? "positive" : "warning"}
              icon={<ListChecks className="h-4 w-4" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Net P&amp;L by Playbook Setup</CardTitle>
                <CardDescription>Realized dollar attribution grouped by execution tag</CardDescription>
              </CardHeader>
              <CardContent>
                <BarSeries
                  data={patterns.bySetup.map((s) => ({
                    setup: s.setupTag.length > 13 ? `${s.setupTag.slice(0, 12)}…` : s.setupTag,
                    netPnlUsd: s.netPnlUsd,
                  }))}
                  xKey="setup"
                  yKey="netPnlUsd"
                  color="#4a7c59"
                  height={240}
                  formatValue={(v) => `$${Number(v).toLocaleString()}`}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Holding Duration &amp; Day-of-Week Edge</CardTitle>
                <CardDescription>Compare trade duration sweet spots against weekday consistency</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <BarSeries
                  data={patterns.byHoldWindow.map((w) => ({
                    window: w.windowLabel,
                    netPnlUsd: w.netPnlUsd,
                  }))}
                  xKey="window"
                  yKey="netPnlUsd"
                  color="#705c30"
                  height={165}
                  formatValue={(v) => `$${Number(v).toLocaleString()}`}
                />
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {patterns.byWeekday.map((day) => (
                    <div
                      key={day.weekday}
                      className="rounded-lg border border-border/80 bg-muted/25 p-2 text-center"
                    >
                      <div className="text-[11px] font-medium text-muted-foreground">
                        {day.weekday}
                      </div>
                      <div
                        className={`mt-0.5 truncate font-mono text-xs font-semibold tabular-nums ${
                          day.trades === 0
                            ? "text-muted-foreground"
                            : day.netPnlUsd >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                        }`}
                      >
                        {day.trades === 0 ? "—" : formatUsd(day.netPnlUsd, true)}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {day.trades}t · {day.winRatePct}%
                      </div>
                    </div>
                  ))}
                  <div className="rounded-lg border border-primary/25 bg-primary/5 p-2 text-center">
                    <div className="text-[11px] font-medium text-muted-foreground">Best Day</div>
                    <div className="mt-0.5 truncate font-mono text-xs font-semibold text-primary">
                      {[...patterns.byWeekday].sort((a, b) => b.netPnlUsd - a.netPnlUsd)[0]
                        ?.weekday ?? "—"}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {patterns.totalTrades} closed trades
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Setup Attribution Matrix ({filteredSetups.length})
              </CardTitle>
              <CardDescription>
                Profit factor, expectancy per trade, average hold time, and behavioral edge classification
              </CardDescription>
            </CardHeader>
            <CardContent>
              {filteredSetups.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No setup patterns match your current filter criteria.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Setup Playbook</TableHead>
                      <TableHead>Symbols</TableHead>
                      <TableHead>Trades (W/L)</TableHead>
                      <TableHead>Win Rate</TableHead>
                      <TableHead>Profit Factor</TableHead>
                      <TableHead>Avg R</TableHead>
                      <TableHead>Avg Hold</TableHead>
                      <TableHead>Expectancy</TableHead>
                      <TableHead className="text-right">Net P&amp;L</TableHead>
                      <TableHead className="text-right">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSetups.map((row) => (
                      <TableRow key={row.setupTag}>
                        <TableCell className="font-medium">{row.setupTag}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {row.symbols.join(", ")}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {row.trades} ({row.wins}W/{row.losses}L)
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">{row.winRatePct}%</TableCell>
                        <TableCell className="font-mono tabular-nums">
                          {row.profitFactor.toFixed(2)}
                        </TableCell>
                        <TableCell
                          className={`font-mono tabular-nums ${
                            row.avgRMultiple >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {row.avgRMultiple >= 0 ? "+" : ""}
                          {row.avgRMultiple.toFixed(2)}R
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">
                          {row.avgDurationMins}m
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          {formatUsd(row.expectancyUsd, true)}
                        </TableCell>
                        <TableCell
                          className={`text-right font-mono font-semibold tabular-nums ${
                            row.netPnlUsd >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(row.netPnlUsd, true)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Badge
                            variant={
                              row.edgeRating === "Core Edge"
                                ? "default"
                                : row.edgeRating === "Leak"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {row.edgeRating}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <TrendingUp className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  Repeatable Edge Guardrails
                </CardTitle>
                <CardDescription>Where to concentrate risk budget across upcoming sessions</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {patterns.topSetup ? (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
                    <div className="font-medium text-foreground">
                      Primary Scale Candidate: {patterns.topSetup.setupTag}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Generated {formatUsd(patterns.topSetup.netPnlUsd, true)} across{" "}
                      {patterns.topSetup.trades} execution(s) with{" "}
                      {patterns.topSetup.winRatePct}% win rate and average hold{" "}
                      {patterns.topSetup.avgDurationMins}m.
                    </p>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/trading-plan-builder">Update Trading Plan Rules</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/performance-analytics">View Full Analytics</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  {patterns.weakestSetup ? (
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-muted-foreground" />
                  )}
                  Behavioral Leak &amp; Drawdown Audit
                </CardTitle>
                <CardDescription>Negative-expectancy setups and off-plan emotional drag</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {patterns.weakestSetup ? (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3">
                    <div className="font-medium text-foreground">
                      Review or Pause: {patterns.weakestSetup.setupTag}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Realized {formatUsd(patterns.weakestSetup.netPnlUsd, true)} on{" "}
                      {patterns.weakestSetup.symbols.join(", ")} ({patterns.weakestSetup.avgRMultiple}R avg).
                      Tag these executions in your journal before allocating further daily risk.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                    No negative-expectancy setup tags detected in the current scope. Keep adhering to your stop-loss and session blackout guardrails.
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/risk-dashboard">Check Risk Buffers</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/trade-history">Inspect Closed Ledger</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
