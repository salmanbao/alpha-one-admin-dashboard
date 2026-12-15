"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Award,
  BookOpen,
  Calculator,
  CalendarClock,
  CandlestickChart,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  computeDrawdownHeadroom,
  evaluateConsistencyRule,
  evaluateNewsBlackout,
  evaluatePhasePromotion,
  resolveScalingMilestone,
  summarizeTradePerformance,
} from "@pfaas/platform-core/trader-math";
import { AreaSeries } from "@pfaas/ui/platform-charts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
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
  ECONOMIC_CALENDAR_EVENTS,
  getActiveAccount,
  movePositionToBreakeven,
  partialClosePosition,
  promoteEvaluationAccount,
  simulateMarketTick,
  useTraderStore,
} from "@/lib/trader-store";
import {
  AccountContextBar,
  KpiMetricCard,
  PageHeader,
  formatUsd,
  useUtcRolloverCountdown,
} from "@/components/trader/shared";

export function DashboardPage() {
  const store = useTraderStore();
  const router = useRouter();
  const { toast } = useToast();
  const active = getActiveAccount(store);

  const headroom = computeDrawdownHeadroom({
    startingBalance: active.startingBalance,
    balance: active.balance,
    equity: active.equity,
    dailyStartEquity: active.dailyStartEquity,
    maxDailyLossPct: active.maxDailyLossPct,
    maxDrawdownPct: active.maxDrawdownPct,
    profitTargetPct: active.profitTargetPct,
    trailingDrawdown: active.trailingDrawdown,
    highWaterMarkEquity: active.highWaterMarkEquity,
  });

  const openPositions = store.positions.filter((p) => p.accountId === active.id);
  const closedTrades = store.closedTrades.filter((t) => t.accountId === active.id);
  const perf = summarizeTradePerformance(closedTrades);
  const consistency = evaluateConsistencyRule(closedTrades, 45);
  const newsAlert = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
  const promotion = evaluatePhasePromotion({
    phase: active.phase,
    status: active.status,
    startingBalance: active.startingBalance,
    balance: active.balance,
    equity: active.equity,
    profitTargetPct: active.profitTargetPct,
    tradingDaysCompleted: active.tradingDaysCompleted,
    minTradingDays: active.minTradingDays,
    openPositionsCount: openPositions.length,
  });

  const cumulativeReturnPct = Number(
    (
      ((active.equity - active.startingBalance + active.totalWithdrawnUsd) /
        active.startingBalance) *
      100
    ).toFixed(2),
  );
  const scaling = resolveScalingMilestone({
    baseCapitalUsd: active.startingBalance,
    cumulativeReturnPct: Math.max(0, cumulativeReturnPct),
    completedPayouts: active.completedPayouts,
  });

  const netPnl = active.equity - active.startingBalance;
  const withdrawableUsd =
    active.phase === "funded" ? Math.max(0, active.balance - active.startingBalance) : 0;
  const rolloverIn = useUtcRolloverCountdown();

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <PageHeader
          title="Trader Command Center"
          description="Real-time equity guardrails, open exposure, and payout readiness."
          actions={
            <>
              <Button variant="outline" size="sm" asChild className="whitespace-nowrap">
                <Link href="/web-terminal">
                  <CandlestickChart className="mr-1.5 h-4 w-4" />
                  Web Terminal
                </Link>
              </Button>
              {active.phase === "funded" ? (
                <Button size="sm" asChild className="whitespace-nowrap">
                  <Link href={`/payout-request?account=${active.id}`}>
                    <Wallet className="mr-1.5 h-4 w-4" />
                    Request Payout
                  </Link>
                </Button>
              ) : (
                <Button size="sm" asChild className="whitespace-nowrap">
                  <Link href="/objectives">
                    <TrendingUp className="mr-1.5 h-4 w-4" />
                    Track Objectives
                  </Link>
                </Button>
              )}
            </>
          }
        />

        <AccountContextBar showEquity={false} />
      </div>

      {active.status === "breached" ? (
        <div className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div>
              <div className="text-sm font-semibold text-destructive">
                Account {active.id} Breached — Trading Disabled
              </div>
              <p className="text-xs text-muted-foreground">
                {active.breachReason ?? "Drawdown guardrail exceeded."}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/account-breach">Review Incident</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/marketplace">Start Fresh Challenge</Link>
            </Button>
          </div>
        </div>
      ) : null}

      {newsAlert.restrictedActive && newsAlert.activeEvent ? (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3.5 py-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-foreground/90">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong className="font-semibold">High-Impact News Window:</strong>{" "}
              {newsAlert.activeEvent.title} ({newsAlert.activeEvent.currency}) in{" "}
              <strong className="font-semibold tabular-nums">
                {newsAlert.activeEvent.minutesUntil} min
              </strong>{" "}
              — funded accounts must stay flat ±5 min.
            </span>
          </div>
          <Link
            href="/economic-calendar"
            className="inline-flex shrink-0 items-center text-xs font-medium text-primary whitespace-nowrap hover:underline"
          >
            Economic Calendar
            <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/performance-analytics"
          className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <KpiMetricCard
            label="Live Equity"
            value={formatUsd(active.equity)}
            hint={`Balance ${formatUsd(active.balance)} · Start ${formatUsd(active.startingBalance)}`}
            tone={netPnl >= 0 ? "positive" : "danger"}
            icon={<Activity className="h-4 w-4" />}
            className="h-full transition-colors group-hover:border-primary/45"
          />
        </Link>
        <Link
          href="/risk-dashboard"
          className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <KpiMetricCard
            label="Daily Loss Buffer"
            value={formatUsd(headroom.dailyBufferUsd)}
            hint={`Floor ${formatUsd(headroom.dailyFloorEquity)} · Reset in ${rolloverIn}`}
            tone={
              headroom.overallStatus === "critical"
                ? "danger"
                : headroom.overallStatus === "caution"
                  ? "warning"
                  : "positive"
            }
            icon={<ShieldAlert className="h-4 w-4" />}
            className="h-full transition-colors group-hover:border-primary/45"
          />
        </Link>
        <Link
          href="/objectives"
          className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <KpiMetricCard
            label="Max Drawdown Buffer"
            value={formatUsd(headroom.maxBufferUsd)}
            hint={`${active.trailingDrawdown ? "Trailing HWM" : "Static"} floor ${formatUsd(headroom.maxFloorEquity)}`}
            tone={headroom.maxUsedPct >= 75 ? "danger" : "default"}
            icon={<TrendingUp className="h-4 w-4" />}
            className="h-full transition-colors group-hover:border-primary/45"
          />
        </Link>
        <Link
          href={active.phase === "funded" ? `/payout-request?account=${active.id}` : "/objectives"}
          className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <KpiMetricCard
            label={active.phase === "funded" ? "Withdrawable Profit" : "Target Progress"}
            value={
              active.phase === "funded"
                ? formatUsd(withdrawableUsd)
                : `${headroom.profitProgressPct}%`
            }
            hint={
              active.phase === "funded"
                ? `${active.profitSplitPct}% split · Total withdrawn ${formatUsd(active.totalWithdrawnUsd)}`
                : `Target ${formatUsd(headroom.profitTargetUsd)} (${active.profitTargetPct}%)`
            }
            tone="positive"
            icon={active.phase === "funded" ? <Wallet className="h-4 w-4" /> : <Award className="h-4 w-4" />}
            className="h-full transition-colors group-hover:border-primary/45"
          />
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Equity Curve & Drawdown Trajectory</CardTitle>
              <CardDescription>
                Account {active.id} daily close & live mark-to-market equity
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/performance-analytics">Deep Analytics</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <AreaSeries
              data={active.equitySeries}
              xKey="day"
              yKey="equity"
              color="#4a7c59"
              height={250}
              formatValue={(v) => `$${Number(v).toLocaleString()}`}
              label={`Equity curve for ${active.id}`}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">Trading Objectives &amp; Guardrails</CardTitle>
              <CardDescription>Real-time rule compliance for {active.id}</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild className="shrink-0 whitespace-nowrap">
              <Link href="/objectives">Full Tracker</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Daily Loss Used ({active.maxDailyLossPct}% limit)</span>
                <span className="font-mono font-semibold tabular-nums">{headroom.dailyUsedPct}%</span>
              </div>
              <Progress value={headroom.dailyUsedPct} className="h-2" />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Max Drawdown Used ({active.maxDrawdownPct}% limit)</span>
                <span className="font-mono font-semibold tabular-nums">{headroom.maxUsedPct}%</span>
              </div>
              <Progress value={headroom.maxUsedPct} className="h-2" />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">
                  Min Trading Days ({active.tradingDaysCompleted}/{active.minTradingDays})
                </span>
                <span className="font-mono font-semibold">
                  {active.tradingDaysCompleted >= active.minTradingDays ? "Met" : "In Progress"}
                </span>
              </div>
              <Progress
                value={Math.min(
                  100,
                  Math.round((active.tradingDaysCompleted / Math.max(1, active.minTradingDays)) * 100),
                )}
                className="h-2"
              />
            </div>

            {active.profitTargetPct > 0 ? (
              <div className="space-y-2">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">
                      Profit Target ({active.profitTargetPct}%)
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{headroom.profitProgressPct}%</span>
                  </div>
                  <Progress value={headroom.profitProgressPct} className="h-2" />
                </div>
                {promotion.eligible ? (
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      const res = promoteEvaluationAccount(active.id);
                      if (res.ok) {
                        toast({ title: `Account ${active.id} promoted to ${res.nextPhase}!` });
                        router.push("/evaluation-passed");
                      }
                    }}
                  >
                    Claim Phase Upgrade
                  </Button>
                ) : (
                  <p className="text-[11px] text-muted-foreground">{promotion.reason}</p>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
                <div className="flex items-center justify-between font-semibold text-foreground">
                  <span>{scaling.currentTier.name}</span>
                  <span className="font-mono text-primary">
                    {scaling.currentTier.profitSplitPct}% Split
                  </span>
                </div>
                <p className="mt-1 text-muted-foreground">
                  {scaling.nextTier
                    ? `Cumulative +${cumulativeReturnPct}% (${active.completedPayouts} payouts). Next tier ${scaling.nextTier.name} (${formatUsd(scaling.nextCapitalUsd ?? 0)}): ${scaling.returnGapPct}% gain & ${scaling.payoutsGap} payouts left.`
                    : "Maximum Prime Elite scaling tier reached."}
                </p>
                <Link
                  href="/scaling-tracker"
                  className="mt-2 inline-flex items-center font-medium text-primary hover:underline"
                >
                  Open Scaling Roadmap
                  <ArrowUpRight className="ml-1 h-3 w-3" />
                </Link>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Win Rate: <strong className="font-mono text-foreground">{perf.winRatePct}%</strong>
              </span>
              <span className="text-muted-foreground">
                PF: <strong className="font-mono text-foreground">{perf.profitFactor}</strong>
              </span>
              <span className="text-muted-foreground">
                Best Day:{" "}
                <strong
                  className={`font-mono ${
                    consistency.passesRule ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {consistency.bestDaySharePct}%
                </strong>
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Open Positions ({openPositions.length})</CardTitle>
              <CardDescription>Live exposure on {active.id}</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  simulateMarketTick("random");
                  toast({ title: "Market quotes stepped", description: "Open positions and equity marked to market." });
                }}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Step Quotes
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href="/trading-positions">Manage All</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {openPositions.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                <p className="text-sm text-muted-foreground">No open positions on {active.id}.</p>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/web-terminal">Launch Web Terminal</Link>
                </Button>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Symbol</TableHead>
                    <TableHead>Side</TableHead>
                    <TableHead>Lots</TableHead>
                    <TableHead>Entry</TableHead>
                    <TableHead>SL / TP</TableHead>
                    <TableHead className="text-right">Unrealized</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {openPositions.map((pos) => (
                    <TableRow key={pos.id}>
                      <TableCell className="font-mono font-semibold">{pos.symbol}</TableCell>
                      <TableCell className="text-xs font-semibold">
                        <span className={pos.side === "BUY" ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                          {pos.side}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">{pos.lots.toFixed(2)}</TableCell>
                      <TableCell className="font-mono tabular-nums">{pos.openPrice}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {pos.stopLoss} / {pos.takeProfit}
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono font-semibold tabular-nums ${
                          pos.unrealizedPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                        }`}
                      >
                        {formatUsd(pos.unrealizedPnl, true)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {pos.stopLoss !== pos.openPrice ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Move ${pos.symbol} stop loss to breakeven`}
                              onClick={() => {
                                const moved = movePositionToBreakeven(pos.id);
                                if (moved) {
                                  toast({
                                    title: `SL moved to breakeven (${moved.openPrice})`,
                                    description: `${pos.symbol} risk protected at entry.`,
                                  });
                                }
                              }}
                            >
                              BE
                            </Button>
                          ) : null}
                          {pos.lots >= 0.04 ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Close 50 percent of ${pos.symbol}`}
                              onClick={() => {
                                const partial = partialClosePosition(pos.id, 0.5);
                                toast({
                                  title: `Trimmed 50% of ${pos.symbol}`,
                                  description: partial
                                    ? `Booked ${formatUsd(partial.netPnl, true)} realized P&L.`
                                    : undefined,
                                });
                              }}
                            >
                              50%
                            </Button>
                          ) : null}
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Close ${pos.symbol} position`}
                            onClick={() => {
                              const closed = partialClosePosition(pos.id, 1);
                              toast({
                                title: `Closed ${pos.symbol} (${pos.side})`,
                                description: closed
                                  ? `Realized ${formatUsd(closed.netPnl, true)} on ${active.id}.`
                                  : undefined,
                              });
                            }}
                          >
                            Close
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Trader Workflow Shortcuts</CardTitle>
            <CardDescription>Daily execution, simulation, and review tools</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5">
            <Button variant="outline" className="justify-between" asChild>
              <Link href="/risk-calculator">
                <span className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-primary" />
                  Position Size & Risk Guard
                </span>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </Button>
            <Button variant="outline" className="justify-between" asChild>
              <Link href="/simulator">
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-primary" />
                  Challenge Risk Simulator
                </span>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </Button>
            <Button variant="outline" className="justify-between" asChild>
              <Link href="/trading-journal">
                <span className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-primary" />
                  Trading Journal ({store.journal.length})
                </span>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </Button>
            <Button variant="outline" className="justify-between" asChild>
              <Link href="/economic-calendar">
                <span className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-primary" />
                  Economic News & Blackouts
                </span>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </Button>
            <Button variant="outline" className="justify-between" asChild>
              <Link href="/trading-credentials">
                <span className="flex items-center gap-2">
                  <CandlestickChart className="h-4 w-4 text-primary" />
                  Platform Login Credentials
                </span>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
