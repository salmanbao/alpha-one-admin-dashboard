"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  BookOpen,
  Brain,
  Clock,
  Download,
  Flame,
  ListChecks,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  summarizeTradePerformance,
  summarizeTradingPatterns,
} from "@pfaas/platform-core/trader-math";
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

function PolarityBarChart({
  items,
  height = 220,
}: {
  items: Array<{ label: string; value: number; sub?: string }>;
  height?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (items.length === 0) {
    return (
      <div className="flex h-[200px] items-center justify-center text-xs text-muted-foreground">
        No data available.
      </div>
    );
  }

  const width = 560;
  const padL = 56;
  const padR = 14;
  const padT = 18;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxAbs = Math.max(100, ...items.map((i) => Math.abs(i.value)));
  const maxY = Math.max(0, ...items.map((i) => i.value), maxAbs * 0.2);
  const minY = Math.min(0, ...items.map((i) => i.value), -maxAbs * 0.15);
  const range = Math.max(1, maxY - minY);

  const yOf = (v: number) => padT + ((maxY - v) / range) * plotH;
  const zeroY = yOf(0);
  const stepW = plotW / items.length;
  const barW = Math.min(44, Math.max(12, stepW * 0.62));
  const hovered = hoverIdx !== null ? items[hoverIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs min-h-[18px]">
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
            Positive Edge
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-destructive" />
            Negative Leak
          </span>
        </div>
        {hovered ? (
          <span className="font-mono font-semibold text-foreground">
            {hovered.label}:{" "}
            <span
              className={
                hovered.value >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-destructive"
              }
            >
              {formatUsd(hovered.value, true)}
            </span>
            {hovered.sub ? ` (${hovered.sub})` : ""}
          </span>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        style={{ height }}
        role="img"
        aria-label="Positive versus negative net P&L bar chart"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {[maxY, 0, minY].map((tick, idx) => {
          const y = yOf(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke={tick === 0 ? "var(--foreground)" : "var(--border)"}
                strokeOpacity={tick === 0 ? 0.35 : 0.8}
                strokeDasharray={tick === 0 ? undefined : "3 3"}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-muted-foreground text-[10px] font-mono"
              >
                {tick === 0 ? "$0" : `${tick > 0 ? "+" : "-"}$${Math.round(Math.abs(tick)).toLocaleString()}`}
              </text>
            </g>
          );
        })}

        {items.map((item, idx) => {
          const cx = padL + idx * stepW + stepW / 2;
          const x = cx - barW / 2;
          const valY = yOf(item.value);
          const barTop = item.value >= 0 ? valY : zeroY;
          const barH = Math.max(2, Math.abs(valY - zeroY));
          const isPositive = item.value >= 0;
          const isHover = hoverIdx === idx;
          const shortLbl = item.label.length > 11 ? `${item.label.slice(0, 10)}…` : item.label;

          return (
            <g
              key={`${item.label}-${idx}`}
              onMouseEnter={() => setHoverIdx(idx)}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={barTop}
                width={barW}
                height={barH}
                rx={3}
                fill={isPositive ? "#10b981" : "#ef4444"}
                fillOpacity={isHover ? 1 : 0.82}
              />
              <text
                x={cx}
                y={height - 18}
                textAnchor="middle"
                className="fill-muted-foreground text-[10px]"
              >
                {shortLbl}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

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

  // Emotion & Mistake-Tag Dollar Leak Attribution
  const behavioralAttribution = useMemo(() => {
    const byEmotion = new Map<
      string,
      { emotion: string; count: number; wins: number; netPnl: number; totalR: number }
    >();
    const byMistake = new Map<string, { tag: string; count: number; netPnl: number }>();

    for (const j of scopedJournal) {
      const curr = byEmotion.get(j.emotion) ?? {
        emotion: j.emotion,
        count: 0,
        wins: 0,
        netPnl: 0,
        totalR: 0,
      };
      curr.count += 1;
      if (j.pnlUsd > 0) curr.wins += 1;
      curr.netPnl += j.pnlUsd;
      curr.totalR += j.rResult;
      byEmotion.set(j.emotion, curr);

      for (const tag of j.mistakeTags ?? []) {
        const clean = tag.trim();
        if (!clean) continue;
        const m = byMistake.get(clean) ?? { tag: clean, count: 0, netPnl: 0 };
        m.count += 1;
        m.netPnl += j.pnlUsd;
        byMistake.set(clean, m);
      }
    }

    return {
      emotions: Array.from(byEmotion.values()).sort((a, b) => a.netPnl - b.netPnl),
      mistakes: Array.from(byMistake.values()).sort((a, b) => a.netPnl - b.netPnl),
    };
  }, [scopedJournal]);

  // Trade Sequence / Revenge-Trading Tilt Detector
  const sequenceTilt = useMemo(() => {
    const sorted = [...scopedTrades].sort((a, b) => a.closedAt.localeCompare(b.closedAt));
    const dayCounts = new Map<string, number>();

    const buckets = {
      first: { label: "Trade #1 of Day", count: 0, wins: 0, netPnl: 0 },
      second: { label: "Trade #2 of Day", count: 0, wins: 0, netPnl: 0 },
      thirdPlus: { label: "Trade #3+ of Day", count: 0, wins: 0, netPnl: 0 },
    };

    const postWin = { count: 0, wins: 0, netPnl: 0 };
    const postLoss = { count: 0, wins: 0, netPnl: 0 };
    let prevPnl: number | null = null;

    for (const tr of sorted) {
      const day = tr.closedAt.slice(0, 10);
      const seq = (dayCounts.get(day) ?? 0) + 1;
      dayCounts.set(day, seq);

      const target = seq === 1 ? buckets.first : seq === 2 ? buckets.second : buckets.thirdPlus;
      target.count += 1;
      if (tr.netPnl > 0) target.wins += 1;
      target.netPnl += tr.netPnl;

      if (prevPnl !== null) {
        const post = prevPnl >= 0 ? postWin : postLoss;
        post.count += 1;
        if (tr.netPnl > 0) post.wins += 1;
        post.netPnl += tr.netPnl;
      }
      prevPnl = tr.netPnl;
    }

    const postLossAvg = postLoss.count > 0 ? postLoss.netPnl / postLoss.count : 0;
    const postWinAvg = postWin.count > 0 ? postWin.netPnl / postWin.count : 0;
    const tiltDetected = postLoss.count >= 2 && postLossAvg < 0;

    return {
      buckets: [buckets.first, buckets.second, buckets.thirdPlus],
      postWin,
      postLoss,
      postWinAvg,
      postLossAvg,
      tiltDetected,
    };
  }, [scopedTrades]);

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
          s.trades < 5 ? "Low Sample" : s.edgeRating,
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
        description="Isolate repeatable setup expectancy, hold-time sweet spots, emotion leaks, and revenge-trading tilt."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={exportCsv}
              disabled={patterns.bySetup.length === 0}
            >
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
                  ? `${formatUsd(patterns.topSetup.netPnlUsd, true)} · ${patterns.topSetup.winRatePct}% WR · n=${patterns.topSetup.trades}`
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
                  : `${patterns.disciplineImpact.followedTrades} journaled plan ${patterns.disciplineImpact.followedTrades === 1 ? "trade" : "trades"}`
              }
              tone={patterns.disciplineImpact.planEdgeDeltaUsd >= 0 ? "positive" : "warning"}
              icon={<ListChecks className="h-4 w-4" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Net P&amp;L by Playbook Setup</CardTitle>
                <CardDescription>
                  Green = positive expectancy edge · Red = capital leak
                </CardDescription>
              </CardHeader>
              <CardContent>
                <PolarityBarChart
                  items={patterns.bySetup.map((s) => ({
                    label: s.setupTag,
                    value: s.netPnlUsd,
                    sub: `${s.trades}t · ${s.winRatePct}% WR`,
                  }))}
                  height={230}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Holding Duration &amp; Day-of-Week Edge</CardTitle>
                <CardDescription>
                  Compare trade duration sweet spots against balanced weekday consistency
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <PolarityBarChart
                  items={patterns.byHoldWindow.map((w) => ({
                    label: w.windowLabel,
                    value: w.netPnlUsd,
                    sub: `${w.trades}t`,
                  }))}
                  height={165}
                />
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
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
                      {patterns.totalTrades} trades
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Setup Attribution Matrix with Low-Sample Warning & Drill-Down */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Setup Attribution Matrix ({filteredSetups.length})
              </CardTitle>
              <CardDescription>
                Click any setup to inspect its closed trades. Setups with n &lt; 5 trades are flagged
                as Low Sample before promoting to Core Edge.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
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
                    {filteredSetups.map((row) => {
                      const isLowSample = row.trades < 5;
                      const displayRating = isLowSample
                        ? row.netPnlUsd < 0
                          ? "Leak (Low n)"
                          : "Low Sample (n<5)"
                        : row.edgeRating;
                      return (
                        <TableRow key={row.setupTag}>
                          <TableCell className="font-medium">
                            <Link
                              href={`/trade-history?setup=${encodeURIComponent(row.setupTag)}`}
                              className="inline-flex items-center gap-1 text-primary hover:underline"
                            >
                              {row.setupTag}
                              <ArrowUpRight className="h-3 w-3" />
                            </Link>
                          </TableCell>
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
                                isLowSample
                                  ? row.netPnlUsd < 0
                                    ? "destructive"
                                    : "outline"
                                  : row.edgeRating === "Core Edge"
                                    ? "default"
                                    : row.edgeRating === "Leak"
                                      ? "destructive"
                                      : "secondary"
                              }
                            >
                              {displayRating}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Emotion & Mistake-Tag Dollar Leak + Trade Sequence Tilt Detector */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Brain className="h-4 w-4 text-primary" />
                  Emotion &amp; Mistake-Tag Dollar Leak Attribution
                </CardTitle>
                <CardDescription>
                  Quantifies how emotional state and tagged execution mistakes impact realized P&amp;L
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {behavioralAttribution.emotions.length === 0 ? (
                  <p className="text-muted-foreground">
                    Log journal entries with emotion &amp; mistake tags to unlock psychology attribution.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="font-semibold text-foreground">By Emotional State</div>
                    {behavioralAttribution.emotions.map((e) => (
                      <div
                        key={e.emotion}
                        className="flex items-center justify-between rounded-lg border p-2.5"
                      >
                        <div>
                          <div className="font-medium text-foreground">{e.emotion}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {e.count} logged · {Math.round((e.wins / Math.max(1, e.count)) * 100)}% WR ·{" "}
                            {(e.totalR / Math.max(1, e.count)).toFixed(2)}R avg
                          </div>
                        </div>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            e.netPnl >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(e.netPnl, true)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {behavioralAttribution.mistakes.length > 0 ? (
                  <div className="space-y-2 border-t pt-3">
                    <div className="font-semibold text-foreground">Costliest Mistake Tags</div>
                    <div className="flex flex-wrap gap-2">
                      {behavioralAttribution.mistakes.map((m) => (
                        <div
                          key={m.tag}
                          className="inline-flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/[0.06] px-2.5 py-1"
                        >
                          <span className="font-medium text-foreground">{m.tag}</span>
                          <span className="text-muted-foreground">({m.count}x)</span>
                          <span className="font-mono font-semibold text-destructive">
                            {formatUsd(m.netPnl, true)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Flame className="h-4 w-4 text-amber-600" />
                    Trade Sequence &amp; Revenge-Trading Tilt Detector
                  </CardTitle>
                  <Badge variant={sequenceTilt.tiltDetected ? "destructive" : "secondary"}>
                    {sequenceTilt.tiltDetected ? "Tilt Leak Flagged" : "Disciplined Cadence"}
                  </Badge>
                </div>
                <CardDescription>
                  Compares intraday trade sequence (#1 vs #2 vs #3+) and post-loss expectancy
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-3 gap-2.5">
                  {sequenceTilt.buckets.map((b) => (
                    <div key={b.label} className="rounded-lg border p-2.5">
                      <div className="text-[11px] text-muted-foreground">{b.label}</div>
                      <div
                        className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                          b.count === 0
                            ? "text-muted-foreground"
                            : b.netPnl >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                        }`}
                      >
                        {b.count === 0 ? "—" : formatUsd(b.netPnl, true)}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {b.count}t · {b.count > 0 ? Math.round((b.wins / b.count) * 100) : 0}% WR
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3 border-t pt-3">
                  <div className="rounded-lg border bg-muted/25 p-3">
                    <div className="text-[11px] text-muted-foreground">
                      Next Trade After a WIN ({sequenceTilt.postWin.count}t)
                    </div>
                    <div
                      className={`mt-1 font-mono text-sm font-semibold ${
                        sequenceTilt.postWinAvg >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-destructive"
                      }`}
                    >
                      {formatUsd(sequenceTilt.postWinAvg, true)}/trade
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Win rate:{" "}
                      {sequenceTilt.postWin.count > 0
                        ? Math.round((sequenceTilt.postWin.wins / sequenceTilt.postWin.count) * 100)
                        : 0}
                      %
                    </div>
                  </div>
                  <div
                    className={`rounded-lg border p-3 ${
                      sequenceTilt.tiltDetected
                        ? "border-destructive/40 bg-destructive/[0.06]"
                        : "bg-muted/25"
                    }`}
                  >
                    <div className="text-[11px] text-muted-foreground">
                      Next Trade After a LOSS ({sequenceTilt.postLoss.count}t)
                    </div>
                    <div
                      className={`mt-1 font-mono text-sm font-semibold ${
                        sequenceTilt.postLossAvg >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-destructive"
                      }`}
                    >
                      {formatUsd(sequenceTilt.postLossAvg, true)}/trade
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Win rate:{" "}
                      {sequenceTilt.postLoss.count > 0
                        ? Math.round(
                            (sequenceTilt.postLoss.wins / sequenceTilt.postLoss.count) * 100,
                          )
                        : 0}
                      %
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <TrendingUp className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  Repeatable Edge Guardrails
                </CardTitle>
                <CardDescription>
                  Where to concentrate risk budget across upcoming sessions
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {patterns.topSetup ? (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
                    <div className="font-medium text-foreground">
                      Primary Scale Candidate: {patterns.topSetup.setupTag}
                      {patterns.topSetup.trades < 5 ? " (Early sample — log at least 5 trades)" : ""}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Generated {formatUsd(patterns.topSetup.netPnlUsd, true)} across{" "}
                      {patterns.topSetup.trades} {patterns.topSetup.trades === 1 ? "trade" : "trades"} with{" "}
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
                <CardDescription>
                  Negative-expectancy setups and off-plan emotional drag
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {patterns.weakestSetup ? (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3">
                    <div className="font-medium text-foreground">
                      Review or Pause: {patterns.weakestSetup.setupTag}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Realized {formatUsd(patterns.weakestSetup.netPnlUsd, true)} on{" "}
                      {patterns.weakestSetup.symbols.join(", ")} (
                      {patterns.weakestSetup.avgRMultiple}R avg). Tag these executions in your
                      journal before allocating further daily risk.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                    No negative-expectancy setup tags detected in the current scope. Keep adhering to
                    your stop-loss and session blackout guardrails.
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
