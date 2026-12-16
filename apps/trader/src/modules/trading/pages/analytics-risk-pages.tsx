"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Gauge,
  Image as ImageIcon,
  ListChecks,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  buildEquityDrawdownSeries,
  buildMonthlyCalendarGrid,
  calculatePositionRisk,
  computeDrawdownHeadroom,
  computePositionMetrics,
  evaluateConsistencyRule,
  evaluateNewsBlackout,
  summarizeTradePerformance,
} from "@pfaas/platform-core";
import { AreaSeries, BarSeries } from "@pfaas/ui/platform-charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  ECONOMIC_CALENDAR_EVENTS,
  addJournalEntry,
  addTradingPlanRule,
  deleteJournalEntry,
  deleteTradingPlanRule,
  getActiveAccount,
  toggleTradingPlanRule,
  updateJournalEntry,
  useTraderStore,
  type JournalEntry,
  type TradingPlanRule,
} from "@/lib/trader-store";
import { resolveLatestTradeMonth } from "@/lib/trader-flow-helpers";
import {
  AccountContextBar,
  KpiMetricCard,
  PageHeader,
  formatUsd,
  useUtcRolloverCountdown,
} from "@/components/trader/shared";

export function RiskCalculatorPage() {
  const store = useTraderStore();
  const params = useSearchParams();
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

  const initialSymbolParam = (params.get("symbol") ?? "").toUpperCase();
  const initialSymbol = store.quotes.some((q) => q.symbol === initialSymbolParam)
    ? initialSymbolParam
    : "EURUSD";
  const rawRiskParam = Number(params.get("riskPct"));
  const initialRiskPct =
    Number.isFinite(rawRiskParam) && rawRiskParam >= 0.1 && rawRiskParam <= 10
      ? String(rawRiskParam)
      : "0.75";

  const [symbol, setSymbol] = useState(initialSymbol);
  const [riskPct, setRiskPct] = useState(initialRiskPct);
  const [stopLossPips, setStopLossPips] = useState("22");

  const quote = store.quotes.find((q) => q.symbol === symbol) ?? store.quotes[0];

  const calc = calculatePositionRisk({
    accountBalance: active.balance,
    riskPct: Number(riskPct) || 0.5,
    stopLossPips: Number(stopLossPips) || 10,
    pipValuePerLot: quote.pipValuePerLot,
    contractSizeUsd: quote.contractSizeUsd,
    leverage: active.leverage,
    dailyRemainingUsd: headroom.dailyBufferUsd,
    maxDrawdownRemainingUsd: headroom.maxBufferUsd,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Position Size & Drawdown Risk Calculator"
        description="Compute exact lot sizing from your live account balance, stop-loss distance, and daily drawdown headroom."
      />
      <AccountContextBar />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calculator className="h-4 w-4 text-primary" />
              Trade Risk Parameters
            </CardTitle>
            <CardDescription>
              Uses {active.id} balance ({formatUsd(active.balance)}) at 1:{active.leverage} leverage
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="min-w-0 space-y-1.5">
              <Label>Instrument</Label>
              <Select value={symbol} onValueChange={setSymbol}>
                <SelectTrigger className="w-full truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {store.quotes.map((q) => (
                    <SelectItem key={q.symbol} value={q.symbol}>
                      {q.symbol} (${q.pipValuePerLot}/pip per lot)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rc-risk-pct">Risk per Trade (%)</Label>
              <Input
                id="rc-risk-pct"
                type="number"
                step="0.05"
                min="0.1"
                max="10"
                value={riskPct}
                onChange={(e) => setRiskPct(e.target.value)}
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {["0.25", "0.50", "0.75", "1.00", "1.50"].map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={Number(riskPct) === Number(preset) ? "default" : "outline"}
                    className="h-7 px-2 font-mono text-xs"
                    onClick={() => setRiskPct(preset)}
                  >
                    {preset}%
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rc-sl-pips">Stop Loss Distance (Pips / Points)</Label>
              <Input
                id="rc-sl-pips"
                type="number"
                step="1"
                min="1"
                value={stopLossPips}
                onChange={(e) => setStopLossPips(e.target.value)}
              />
            </div>
            <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
              Remaining Daily Buffer:{" "}
              <strong className="font-mono tabular-nums text-foreground">
                {formatUsd(headroom.dailyBufferUsd)}
              </strong>
              <br />
              Remaining Max Buffer:{" "}
              <strong className="font-mono tabular-nums text-foreground">
                {formatUsd(headroom.maxBufferUsd)}
              </strong>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Recommended Sizing & R:R Ladder</CardTitle>
              <CardDescription>Auto-checked against daily & maximum loss breach thresholds</CardDescription>
            </div>
            <Badge
              variant={
                calc.riskLevel === "breach-risk"
                  ? "destructive"
                  : calc.riskLevel === "elevated"
                    ? "secondary"
                    : "default"
              }
            >
              {calc.riskLevel === "safe"
                ? "Within Prop Guardrails"
                : calc.riskLevel === "elevated"
                  ? "Elevated Sizing"
                  : "Breach Risk"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            {calc.warningText ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{calc.warningText}</span>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
                <div className="text-xs text-muted-foreground">Recommended Volume</div>
                <div className="mt-1 font-serif text-3xl font-semibold tabular-nums text-primary">
                  {calc.recommendedLots.toFixed(2)} Lots
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {calc.miniLots} mini · {calc.microLots} micro
                </div>
              </div>
              <div className="rounded-xl border border-border p-4">
                <div className="text-xs text-muted-foreground">Dollar Risk (1R)</div>
                <div className="mt-1 font-serif text-2xl font-semibold tabular-nums">
                  {formatUsd(calc.riskAmountUsd)}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {calc.pctOfDailyRemaining}% of today&apos;s limit
                </div>
              </div>
              <div className="rounded-xl border border-border p-4">
                <div className="text-xs text-muted-foreground">Est. Margin Required</div>
                <div className="mt-1 font-serif text-2xl font-semibold tabular-nums">
                  {formatUsd(calc.estimatedMarginUsd)}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  At 1:{active.leverage} leverage
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-xs text-muted-foreground">1:1 Reward (1R)</div>
                <div className="font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUsd(calc.tp1ProfitUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-xs text-muted-foreground">1:2 Reward (2R)</div>
                <div className="font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUsd(calc.tp2ProfitUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-xs text-muted-foreground">1:3 Reward (3R)</div>
                <div className="font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUsd(calc.tp3ProfitUsd, true)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2">
              <Button variant="outline" asChild>
                <Link href="/simulator">Stress Test Strategy</Link>
              </Button>
              <Button asChild>
                <Link
                  href={`/web-terminal?symbol=${encodeURIComponent(symbol)}&lots=${calc.recommendedLots.toFixed(2)}&slPips=${Math.max(1, Math.round(Number(stopLossPips) || 20))}`}
                >
                  Send {calc.recommendedLots.toFixed(2)} Lots to Web Terminal
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function RiskDashboardPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const dd = computeDrawdownHeadroom({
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

  const positions = store.positions.filter((p) => p.accountId === active.id);
  const trades = store.closedTrades.filter((t) => t.accountId === active.id);
  const consistency = evaluateConsistencyRule(trades, 45);
  const rolloverRemaining = useUtcRolloverCountdown();

  const positionRisks = positions.map((p) => {
    const q = store.quotes.find((item) => item.symbol === p.symbol) ?? store.quotes[0];
    const metrics = computePositionMetrics({
      symbol: p.symbol,
      side: p.side,
      lots: p.lots,
      entryPrice: p.openPrice,
      currentPrice: p.currentPrice,
      stopLoss: p.stopLoss,
      takeProfit: p.takeProfit,
      pipValuePerLot: q.pipValuePerLot,
      contractSizeUsd: q.contractSizeUsd,
      leverage: active.leverage,
      commissionUsd: p.commissionUsd,
      swapUsd: p.swapUsd,
    });
    return { pos: p, metrics };
  });

  const totalOpenSlRiskUsd = Number(
    positionRisks.reduce((s, r) => s + r.metrics.riskUsd, 0).toFixed(2),
  );
  const totalMarginUsd = Number(
    positionRisks.reduce((s, r) => s + r.metrics.marginRequiredUsd, 0).toFixed(2),
  );
  const worstCaseEquityAfterStops = Number(
    (active.balance - totalOpenSlRiskUsd).toFixed(2),
  );
  const worstCaseDailySafe = worstCaseEquityAfterStops > dd.dailyFloorEquity;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk & Exposure Monitor"
        description="Real-time drawdown utilization, exact symbol-calibrated stop-out exposure, consistency score, and server rollover reset."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/trading-positions">Manage Open Positions</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/risk-calculator">Open Position Calculator</Link>
            </Button>
          </div>
        }
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Daily Drawdown Used"
          value={`${dd.dailyUsedPct}%`}
          hint={`Floor ${formatUsd(dd.dailyFloorEquity)}`}
          tone={dd.overallStatus === "critical" ? "danger" : "positive"}
          icon={<Gauge className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Worst-Case All-Stops Risk"
          value={formatUsd(totalOpenSlRiskUsd)}
          hint={
            worstCaseDailySafe
              ? `Survives daily floor (${formatUsd(worstCaseEquityAfterStops)})`
              : `Exceeds daily limit by ${formatUsd(dd.dailyFloorEquity - worstCaseEquityAfterStops)}`
          }
          tone={worstCaseDailySafe ? "positive" : "danger"}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Consistency Rule (Max 45%)"
          value={`${consistency.bestDaySharePct}%`}
          hint={
            consistency.bestDayDate
              ? `Best day ${consistency.bestDayDate} (${formatUsd(consistency.bestDayPnlUsd)})`
              : "No profitable days logged yet"
          }
          tone={consistency.passesRule ? "positive" : "warning"}
        />
        <KpiMetricCard
          label="Rollover Reset (22:00 UTC)"
          value={rolloverRemaining}
          hint={`Margin in use ${formatUsd(totalMarginUsd)}`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Drawdown Buffers</CardTitle>
            <CardDescription>Hard stop-out triggers immediately on equity touch</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span>Daily Loss Allowance Used</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatUsd(dd.dailyBufferUsd)} remaining ({dd.dailyUsedPct}% used)
                </span>
              </div>
              <Progress value={dd.dailyUsedPct} className="h-2.5" />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span>Overall Drawdown Allowance Used</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatUsd(dd.maxBufferUsd)} remaining ({dd.maxUsedPct}% used)
                </span>
              </div>
              <Progress value={dd.maxUsedPct} className="h-2.5" />
            </div>
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <div className="flex items-center justify-between font-medium">
                <span>All-Stops-Hit Survival Check</span>
                <span
                  className={
                    worstCaseDailySafe
                      ? "font-semibold text-emerald-700 dark:text-emerald-400"
                      : "font-semibold text-destructive"
                  }
                >
                  {worstCaseDailySafe ? "Protected" : "Over-Exposed"}
                </span>
              </div>
              <p className="mt-1 text-muted-foreground">
                If all {positions.length} active positions hit stop loss simultaneously, equity lands at{" "}
                <span className="font-mono font-semibold text-foreground">
                  {formatUsd(worstCaseEquityAfterStops)}
                </span>{" "}
                vs daily floor{" "}
                <span className="font-mono font-semibold text-foreground">
                  {formatUsd(dd.dailyFloorEquity)}
                </span>
                .
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Consistency & Concentration Guard</CardTitle>
            <CardDescription>
              Single-day share capped at {consistency.maxAllowedSharePct}% of total positive profit
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span>Best-Day Share of Cumulative Realized Profit</span>
                <span className="font-mono font-semibold tabular-nums">
                  {consistency.bestDaySharePct}% / {consistency.maxAllowedSharePct}%
                </span>
              </div>
              <Progress value={Math.min(100, consistency.bestDaySharePct)} className="h-2.5" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-border/80 p-3">
                <div className="text-muted-foreground">Best Single Day</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                  {formatUsd(consistency.bestDayPnlUsd)}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {consistency.bestDayDate ?? "—"}
                </div>
              </div>
              <div className="rounded-lg border border-border/80 p-3">
                <div className="text-muted-foreground">Compliance Standing</div>
                <div
                  className={`mt-1 text-sm font-semibold ${
                    consistency.passesRule
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {consistency.passesRule ? "Compliant" : "Needs Smoothing"}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {consistency.passesRule
                    ? "Cleared for payout cycle"
                    : `Need +${formatUsd(consistency.additionalProfitNeededUsd)} balanced gain`}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open Exposure by Position ({positionRisks.length})</CardTitle>
          <CardDescription>Exact symbol-adjusted SL dollar exposure and margin allocation</CardDescription>
        </CardHeader>
        <CardContent>
          {positionRisks.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Account {active.id} is currently 100% flat with zero open market exposure.
            </p>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Side</TableHead>
                      <TableHead>Lots</TableHead>
                      <TableHead>SL Distance</TableHead>
                      <TableHead>Stop-Out Risk</TableHead>
                      <TableHead>Margin Used</TableHead>
                      <TableHead className="text-right">Floating P&amp;L</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {positionRisks.map(({ pos, metrics }) => (
                      <TableRow key={pos.id}>
                        <TableCell className="font-mono font-semibold">{pos.symbol}</TableCell>
                        <TableCell>
                          <span
                            className={`text-xs font-semibold ${
                              pos.side === "BUY"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {pos.side}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">{pos.lots.toFixed(2)}</TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {pos.stopLoss > 0 ? `${metrics.slPips} pips` : "No SL"}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {pos.stopLoss > 0 ? formatUsd(metrics.riskUsd) : "Uncapped"}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {formatUsd(metrics.marginRequiredUsd)}
                        </TableCell>
                        <TableCell
                          className={`text-right font-mono font-semibold tabular-nums ${
                            pos.unrealizedPnl >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(pos.unrealizedPnl, true)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="space-y-3 md:hidden">
                {positionRisks.map(({ pos, metrics }) => (
                  <div
                    key={pos.id}
                    className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold">{pos.symbol}</span>
                        <span
                          className={`font-semibold ${
                            pos.side === "BUY"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {pos.side} {pos.lots.toFixed(2)}L
                        </span>
                      </div>
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          pos.unrealizedPnl >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {formatUsd(pos.unrealizedPnl, true)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                      <div>SL: {pos.stopLoss > 0 ? `${metrics.slPips}p` : "None"}</div>
                      <div>Risk: {pos.stopLoss > 0 ? formatUsd(metrics.riskUsd) : "Uncapped"}</div>
                      <div className="text-right">Margin: {formatUsd(metrics.marginRequiredUsd)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function PerformanceAnalyticsPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const trades = store.closedTrades.filter((t) => t.accountId === active.id);
  const perf = summarizeTradePerformance(trades);
  const consistency = evaluateConsistencyRule(trades, 45);
  const ddSeries = buildEquityDrawdownSeries(active.equitySeries);
  const maxHistoricalDdPct = ddSeries.reduce((m, pt) => Math.max(m, pt.drawdownPct), 0);

  const exportCsv = () => {
    const header = "Symbol,Trades,Wins,WinRatePct,NetPnL\n";
    const rows = perf.bySymbol
      .map((s) => [s.symbol, s.trades, s.wins, s.winRatePct, s.netPnl].join(","))
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${active.id}-performance-breakdown.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Analytics"
        description="Statistical edge, HWM drawdown telemetry, Long vs Short attribution, session breakdown, and consistency score."
        actions={
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="mr-1.5 h-4 w-4" />
            Export Summary CSV
          </Button>
        }
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Win Rate"
          value={`${perf.winRatePct}%`}
          hint={`${perf.wins}W / ${perf.losses}L (${perf.totalTrades} trades)`}
          tone="positive"
        />
        <KpiMetricCard
          label="Profit Factor"
          value={perf.profitFactor.toFixed(2)}
          hint={`Avg Win ${formatUsd(perf.avgWinUsd)} · Avg Loss ${formatUsd(perf.avgLossUsd)}`}
        />
        <KpiMetricCard
          label="Expectancy / Trade"
          value={formatUsd(perf.expectancyUsd, true)}
          hint={`Avg R-Multiple: ${perf.avgRMultiple}R`}
          tone={perf.expectancyUsd >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="Peak Drawdown & Streak"
          value={`-${maxHistoricalDdPct.toFixed(2)}%`}
          hint={`Max win streak: ${perf.maxConsecutiveWins} · Avg hold ${perf.avgDurationMins}m`}
          tone={maxHistoricalDdPct <= 2 ? "positive" : "default"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Equity Trajectory</CardTitle>
            <CardDescription>Mark-to-market equity growth vs high-water mark</CardDescription>
          </CardHeader>
          <CardContent>
            <AreaSeries
              data={active.equitySeries}
              xKey="day"
              yKey="equity"
              color="#4a7c59"
              height={230}
              formatValue={(v) => `$${Number(v).toLocaleString()}`}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Drawdown % Under High-Water Mark</CardTitle>
            <CardDescription>Peak-to-trough equity excursion by reporting period</CardDescription>
          </CardHeader>
          <CardContent>
            <BarSeries
              data={ddSeries.map((d) => ({ day: d.day, drawdownPct: d.drawdownPct }))}
              xKey="day"
              yKey="drawdownPct"
              color="#b45309"
              height={230}
              formatValue={(v) => `${Number(v).toFixed(2)}%`}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Net P&amp;L by Instrument</CardTitle>
            <CardDescription>Realized dollar attribution across symbols</CardDescription>
          </CardHeader>
          <CardContent>
            <BarSeries
              data={perf.bySymbol.map((s) => ({ symbol: s.symbol, netPnl: s.netPnl }))}
              xKey="symbol"
              yKey="netPnl"
              color="#705c30"
              height={220}
              formatValue={(v) => `$${Number(v).toLocaleString()}`}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Session & Directional Attribution</CardTitle>
            <CardDescription>
              Best-day share: {consistency.bestDaySharePct}% (
              {consistency.passesRule ? "Within 45% consistency cap" : "Exceeds 45% cap"})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">Long (BUY)</div>
                <div className="mt-1 font-serif text-lg font-semibold tabular-nums">
                  {perf.longWinRatePct}% WR
                </div>
                <div className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUsd(perf.longPnlUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">Short (SELL)</div>
                <div className="mt-1 font-serif text-lg font-semibold tabular-nums">
                  {perf.shortWinRatePct}% WR
                </div>
                <div className="font-mono text-xs tabular-nums text-muted-foreground">
                  {formatUsd(perf.shortPnlUsd, true)}
                </div>
              </div>
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Session</TableHead>
                  <TableHead>Trades</TableHead>
                  <TableHead>Win Rate</TableHead>
                  <TableHead className="text-right">Net P&amp;L</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {perf.bySession.map((s) => (
                  <TableRow key={s.session}>
                    <TableCell className="font-medium">{s.session}</TableCell>
                    <TableCell className="font-mono tabular-nums">{s.trades}</TableCell>
                    <TableCell className="font-mono tabular-nums">{s.winRatePct}%</TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular-nums">
                      {formatUsd(s.netPnl, true)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function TradingCalendarPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const trades = store.closedTrades.filter((t) => t.accountId === active.id);
  const latest = useMemo(() => resolveLatestTradeMonth(trades), [trades]);

  const [cursor, setCursor] = useState<{ year: number; month: number }>({
    year: latest.year,
    month: latest.month,
  });
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(latest.latestDayKey);
  const [trackedAccountId, setTrackedAccountId] = useState(active.id);

  if (trackedAccountId !== active.id) {
    setTrackedAccountId(active.id);
    setCursor({ year: latest.year, month: latest.month });
    setSelectedDayKey(latest.latestDayKey);
  }

  const grid = useMemo(
    () => buildMonthlyCalendarGrid(cursor.year, cursor.month, trades),
    [cursor.month, cursor.year, trades],
  );

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
    setCursor({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
    setSelectedDayKey(null);
  };

  const jumpToLatest = () => {
    setCursor({ year: latest.year, month: latest.month });
    setSelectedDayKey(latest.latestDayKey);
  };

  const selectedDayTrades = selectedDayKey
    ? trades.filter((t) => t.closedAt.slice(0, 10) === selectedDayKey)
    : [];

  const isOnLatestMonth = cursor.year === latest.year && cursor.month === latest.month;

  return (
    <div className="space-y-6">
      <PageHeader
        title="P&L Trading Calendar"
        description="Monday–Sunday daily realized heatmap with weekly rollup totals and clickable day trade audit."
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-28 text-center font-mono text-xs font-semibold text-foreground">
              {grid.monthLabel}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              variant={isOnLatestMonth ? "secondary" : "default"}
              size="sm"
              onClick={jumpToLatest}
            >
              Latest Session
            </Button>
          </div>
        }
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label={`${grid.monthLabel} Net P&L`}
          value={formatUsd(grid.monthlyPnl, true)}
          hint={`${grid.tradingDays} active session day(s)`}
          tone={grid.monthlyPnl >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="Green / Red Days"
          value={`${grid.greenDays}W / ${grid.redDays}L`}
          hint={
            grid.tradingDays > 0
              ? `${Math.round((grid.greenDays / grid.tradingDays) * 100)}% green day rate`
              : "No closed sessions in month"
          }
          tone="positive"
        />
        <KpiMetricCard
          label="Active Day Audit"
          value={selectedDayKey ?? "Select a Day"}
          hint={
            selectedDayTrades.length > 0
              ? `${selectedDayTrades.length} closed trade(s) on selected date`
              : "Click any traded calendar cell below"
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Calendar className="h-4 w-4 text-primary" />
            {grid.monthLabel} Realized P&amp;L Matrix
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="hidden grid-cols-8 gap-2 text-center text-xs font-medium text-muted-foreground md:grid">
            <div>Mon</div>
            <div>Tue</div>
            <div>Wed</div>
            <div>Thu</div>
            <div>Fri</div>
            <div>Sat</div>
            <div>Sun</div>
            <div className="text-foreground">Week Total</div>
          </div>

          <div className="space-y-2">
            {grid.weeks.map((week) => (
              <div key={week.weekIndex} className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-8">
                {week.cells.map((cell) => {
                  if (cell.dayNum === null) {
                    return (
                      <div
                        key={cell.dateKey}
                        className="hidden min-h-20 rounded-xl border border-dashed border-border/50 bg-muted/10 md:block"
                      />
                    );
                  }
                  const hasTrades = cell.tradesCount > 0;
                  const isSelected = selectedDayKey === cell.dateKey;
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedDayKey(cell.dateKey)}
                      className={`min-h-20 rounded-xl border p-2.5 text-left text-xs transition ${
                        isSelected ? "ring-2 ring-primary" : ""
                      } ${
                        hasTrades
                          ? cell.pnl >= 0
                            ? "border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15"
                            : "border-destructive/40 bg-destructive/10 hover:bg-destructive/15"
                          : "border-border bg-muted/20 hover:bg-muted/35"
                      }`}
                    >
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="font-mono">{cell.dayNum}</span>
                        {hasTrades ? (
                          <span className="font-mono text-[11px]">{cell.tradesCount}t</span>
                        ) : null}
                      </div>
                      {hasTrades ? (
                        <div
                          className={`mt-2 font-mono text-sm font-semibold tabular-nums ${
                            cell.pnl >= 0
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(cell.pnl, true)}
                        </div>
                      ) : (
                        <div className="mt-2 text-[11px] text-muted-foreground/60">—</div>
                      )}
                    </button>
                  );
                })}

                <div className="col-span-2 flex min-h-20 flex-col justify-between rounded-xl border border-border/80 bg-card p-2.5 text-xs sm:col-span-4 md:col-span-1">
                  <span className="text-muted-foreground">Week {week.weekIndex}</span>
                  <div
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      week.weeklyTrades === 0
                        ? "text-muted-foreground"
                        : week.weeklyPnl >= 0
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-destructive"
                    }`}
                  >
                    {week.weeklyTrades > 0 ? formatUsd(week.weeklyPnl, true) : "$0.00"}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {week.weeklyTrades} trade{week.weeklyTrades === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {selectedDayKey ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Session Breakdown · {selectedDayKey} ({selectedDayTrades.length} trades)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {selectedDayTrades.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No closed executions recorded on {selectedDayKey} for {active.id}.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ticket</TableHead>
                    <TableHead>Symbol</TableHead>
                    <TableHead>Side</TableHead>
                    <TableHead>Setup</TableHead>
                    <TableHead>R-Multiple</TableHead>
                    <TableHead className="text-right">Net P&amp;L</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selectedDayTrades.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="font-mono text-xs">{t.id}</TableCell>
                      <TableCell className="font-mono font-semibold">{t.symbol}</TableCell>
                      <TableCell className="text-xs">{t.side}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{t.setupTag}</TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {(t.rMultiple ?? 0) >= 0 ? "+" : ""}
                        {(t.rMultiple ?? 0).toFixed(2)}R
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono font-semibold tabular-nums ${
                          t.netPnl >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {formatUsd(t.netPnl, true)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" asChild>
                            <Link href={`/trade-detail?id=${t.id}`}>Detail</Link>
                          </Button>
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/trading-journal?tradeId=${t.id}`}>Journal</Link>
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
      ) : null}
    </div>
  );
}

export function EconomicCalendarPage() {
  const [impactFilter, setImpactFilter] = useState<"ALL" | "high" | "medium" | "low">("ALL");
  const [currencyFilter, setCurrencyFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const newsGuard = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);

  const highImpactCount = ECONOMIC_CALENDAR_EVENTS.filter((e) => e.impact === "high").length;

  const events = ECONOMIC_CALENDAR_EVENTS.filter((e) => {
    if (impactFilter !== "ALL" && e.impact !== impactFilter) return false;
    if (currencyFilter !== "ALL" && e.currency !== currencyFilter) return false;
    const q = query.trim().toLowerCase();
    if (q && !`${e.title} ${e.currency} ${e.propFirmRuleNote}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const hasFilters = impactFilter !== "ALL" || currencyFilter !== "ALL" || query.trim() !== "";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Economic Calendar & News Windows"
        description="Tier-1 macroeconomic releases with automated prop-firm blackout window detection."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/web-terminal">Open Web Terminal</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Scheduled Releases"
          value={String(ECONOMIC_CALENDAR_EVENTS.length)}
          hint={`${events.length} matching current filters`}
          icon={<CalendarClock className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Tier-1 High-Impact"
          value={String(highImpactCount)}
          hint="±2 min execution restriction window"
          tone="warning"
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Blackout Guard"
          value={newsGuard.restrictedActive ? "Active Window" : "Clear to Trade"}
          hint={
            newsGuard.restrictedActive && newsGuard.activeEvent
              ? `${newsGuard.activeEvent.currency} ${newsGuard.activeEvent.title}`
              : "No immediate Tier-1 restriction"
          }
          tone={newsGuard.restrictedActive ? "danger" : "positive"}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      {newsGuard.restrictedActive && newsGuard.activeEvent ? (
        <Card className="border-amber-500/40 bg-amber-500/10">
          <CardContent className="flex items-center gap-3 py-4 text-sm">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <strong>Active News Blackout Window:</strong> {newsGuard.activeEvent.title} (
              {newsGuard.activeEvent.currency}) in {newsGuard.activeEvent.minutesUntil} minutes.{" "}
              {ECONOMIC_CALENDAR_EVENTS.find((e) => e.id === newsGuard.activeEvent?.id)?.propFirmRuleNote ?? ""}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 py-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search event, currency, or rule..."
              className="pl-8"
            />
          </div>

          <Button
            type="button"
            size="sm"
            variant={impactFilter === "high" ? "destructive" : "outline"}
            onClick={() => setImpactFilter((prev) => (prev === "high" ? "ALL" : "high"))}
          >
            High-Impact Only ({highImpactCount})
          </Button>

          <Select
            value={impactFilter}
            onValueChange={(v) => setImpactFilter(v as "ALL" | "high" | "medium" | "low")}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Impact" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Impacts</SelectItem>
              <SelectItem value="high">High Impact</SelectItem>
              <SelectItem value="medium">Medium Impact</SelectItem>
              <SelectItem value="low">Low Impact</SelectItem>
            </SelectContent>
          </Select>

          <Select value={currencyFilter} onValueChange={setCurrencyFilter}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Currency" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Currencies</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
              <SelectItem value="EUR">EUR</SelectItem>
              <SelectItem value="GBP">GBP</SelectItem>
            </SelectContent>
          </Select>

          {hasFilters ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setImpactFilter("ALL");
                setCurrencyFilter("ALL");
                setQuery("");
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="h-4 w-4 text-primary" />
            Scheduled Macro Events ({events.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                No scheduled macroeconomic releases match your current filters.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setImpactFilter("ALL");
                  setCurrencyFilter("ALL");
                  setQuery("");
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset Filters
              </Button>
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Time</TableHead>
                      <TableHead>Currency</TableHead>
                      <TableHead>Impact</TableHead>
                      <TableHead>Event</TableHead>
                      <TableHead>Forecast / Prev</TableHead>
                      <TableHead>Rule Note</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {events.map((ev) => (
                      <TableRow key={ev.id}>
                        <TableCell className="whitespace-nowrap font-mono text-xs">{ev.timeLabel}</TableCell>
                        <TableCell className="font-mono font-semibold">{ev.currency}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              ev.impact === "high"
                                ? "destructive"
                                : ev.impact === "medium"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {ev.impact.toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-medium">{ev.title}</TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-xs">
                          {ev.forecast} / {ev.previous}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{ev.propFirmRuleNote}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile <768px Stacked Cards */}
              <div className="space-y-3 md:hidden">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold">{ev.currency}</span>
                        <Badge
                          variant={
                            ev.impact === "high"
                              ? "destructive"
                              : ev.impact === "medium"
                                ? "secondary"
                                : "outline"
                          }
                          className="text-[10px]"
                        >
                          {ev.impact.toUpperCase()}
                        </Badge>
                      </div>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {ev.timeLabel}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-foreground">{ev.title}</div>
                    <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
                      <span>Forecast: <strong className="text-foreground">{ev.forecast}</strong></span>
                      <span>Prev: <strong className="text-foreground">{ev.previous}</strong></span>
                    </div>
                    <p className="border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                      {ev.propFirmRuleNote}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const MISTAKE_TAG_OPTIONS = [
  "Early Exit",
  "Moved SL",
  "Revenge Trade",
  "Oversized",
  "News Spike",
  "FOMO",
] as const;

function JournalComposeCard({
  activeAccountId,
  prefillTrade,
  symbols,
}: {
  activeAccountId: string;
  prefillTrade?: {
    id: string;
    side: "BUY" | "SELL";
    symbol: string;
    setupTag: string;
    rMultiple?: number;
    netPnl: number;
    lots: number;
    entryPrice: number;
    exitPrice: number;
    pips: number;
  };
  symbols: string[];
}) {
  const { toast } = useToast();
  const [linkedTradeId, setLinkedTradeId] = useState(prefillTrade?.id ?? "");
  const [title, setTitle] = useState(
    prefillTrade ? `${prefillTrade.side} ${prefillTrade.symbol} · ${prefillTrade.setupTag}` : "",
  );
  const [symbol, setSymbol] = useState(prefillTrade?.symbol ?? "EURUSD");
  const [setup, setSetup] = useState(prefillTrade?.setupTag ?? "London Break & Retest");
  const [emotion, setEmotion] = useState<JournalEntry["emotion"]>("Calm & Disciplined");
  const [followedPlan, setFollowedPlan] = useState(true);
  const [mistakeTags, setMistakeTags] = useState<string[]>([]);
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | undefined>(undefined);
  const [rResult, setRResult] = useState(
    prefillTrade ? String(prefillTrade.rMultiple ?? 1.5) : "1.5",
  );
  const [pnlUsd, setPnlUsd] = useState(prefillTrade ? String(prefillTrade.netPnl) : "950");
  const [notes, setNotes] = useState(
    prefillTrade
      ? `Executed ${prefillTrade.lots.toFixed(2)} lots from ${prefillTrade.entryPrice} to ${prefillTrade.exitPrice} (${prefillTrade.pips} pips).`
      : "",
  );
  const [lesson, setLesson] = useState("");

  const toggleMistakeTag = (tag: string) => {
    setMistakeTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleScreenshotChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === "string") {
        setScreenshotDataUrl(ev.target.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast({ title: "Headline required", variant: "destructive" });
      return;
    }
    addJournalEntry({
      accountId: activeAccountId,
      tradeId: linkedTradeId || undefined,
      title: title.trim(),
      symbol,
      setup,
      emotion,
      followedPlan,
      mistakeTags: mistakeTags.length > 0 ? mistakeTags : undefined,
      screenshotDataUrl,
      rResult: Number(rResult) || 0,
      pnlUsd: Number(pnlUsd) || 0,
      notes: notes.trim() || "Reviewed structure and risk execution.",
      lesson: lesson.trim() || "Maintain position sizing discipline.",
    });
    setLinkedTradeId("");
    setTitle("");
    setNotes("");
    setLesson("");
    setMistakeTags([]);
    setScreenshotDataUrl(undefined);
    toast({ title: "Journal entry saved" });
  };

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle className="text-base">Log New Review</CardTitle>
        <CardDescription>
          {linkedTradeId
            ? `Pre-filled from Closed Trade ${linkedTradeId}`
            : `Attached to active account ${activeAccountId}`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="jrn-title">Entry Headline</Label>
            <Input
              id="jrn-title"
              placeholder="e.g. Clean NY Open Sweep on XAUUSD"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0 space-y-1">
              <Label>Symbol</Label>
              <Select value={symbol} onValueChange={setSymbol}>
                <SelectTrigger className="w-full truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {symbols.map((sym) => (
                    <SelectItem key={sym} value={sym}>
                      {sym}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1">
              <Label>Mindset</Label>
              <Select
                value={emotion}
                onValueChange={(v) => setEmotion(v as JournalEntry["emotion"])}
              >
                <SelectTrigger className="w-full truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Calm & Disciplined">Calm &amp; Disciplined</SelectItem>
                  <SelectItem value="FOMO">FOMO</SelectItem>
                  <SelectItem value="Hesitant">Hesitant</SelectItem>
                  <SelectItem value="Overconfident">Overconfident</SelectItem>
                  <SelectItem value="Frustrated">Frustrated</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="jrn-setup">Playbook Setup</Label>
            <Input id="jrn-setup" value={setup} onChange={(e) => setSetup(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="jrn-r">R-Result</Label>
              <Input
                id="jrn-r"
                type="number"
                step="0.1"
                value={rResult}
                onChange={(e) => setRResult(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="jrn-pnl">Net P&amp;L ($)</Label>
              <Input
                id="jrn-pnl"
                type="number"
                step="10"
                value={pnlUsd}
                onChange={(e) => setPnlUsd(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Checkbox
              id="jrn-plan"
              checked={followedPlan}
              onCheckedChange={(v) => setFollowedPlan(Boolean(v))}
            />
            <Label htmlFor="jrn-plan" className="text-xs">
              Followed Trading Plan Checklist
            </Label>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Mistake Tags (Optional)</Label>
            <div className="flex flex-wrap gap-1.5">
              {MISTAKE_TAG_OPTIONS.map((tag) => {
                const selected = mistakeTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleMistakeTag(tag)}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                      selected
                        ? "border-destructive bg-destructive/15 text-destructive"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="jrn-shot" className="text-xs">
              Chart Screenshot (Optional)
            </Label>
            <Input
              id="jrn-shot"
              type="file"
              accept="image/*"
              className="text-xs"
              onChange={handleScreenshotChange}
            />
            {screenshotDataUrl ? (
              <div className="flex items-center justify-between rounded bg-muted/40 px-2 py-1 text-[11px]">
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <ImageIcon className="h-3 w-3" />
                  Screenshot attached
                </span>
                <button
                  type="button"
                  onClick={() => setScreenshotDataUrl(undefined)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              </div>
            ) : null}
          </div>
          <div className="space-y-1">
            <Label htmlFor="jrn-notes">Execution Notes</Label>
            <Textarea
              id="jrn-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="jrn-lesson">Key Lesson</Label>
            <Input id="jrn-lesson" value={lesson} onChange={(e) => setLesson(e.target.value)} />
          </div>
          <Button type="submit" className="w-full">
            <Plus className="mr-1.5 h-4 w-4" />
            Save Journal Entry
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function TradingJournalPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const searchParams = useSearchParams();
  const tradeIdParam = searchParams.get("tradeId") ?? "";
  const { toast } = useToast();

  const prefillTrade = useMemo(
    () => (tradeIdParam ? store.closedTrades.find((t) => t.id === tradeIdParam) : undefined),
    [store.closedTrades, tradeIdParam],
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [adherenceFilter, setAdherenceFilter] = useState<"ALL" | "followed" | "deviation">("ALL");
  const [accountScope, setAccountScope] = useState<"active" | "all">("all");

  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editLesson, setEditLesson] = useState("");
  const [editFollowedPlan, setEditFollowedPlan] = useState(true);

  const openEditModal = (entry: JournalEntry) => {
    setEditingEntry(entry);
    setEditTitle(entry.title);
    setEditNotes(entry.notes);
    setEditLesson(entry.lesson);
    setEditFollowedPlan(entry.followedPlan);
  };

  const handleSaveEdit = () => {
    if (!editingEntry || !editTitle.trim()) return;
    updateJournalEntry(editingEntry.id, {
      title: editTitle.trim(),
      notes: editNotes.trim(),
      lesson: editLesson.trim(),
      followedPlan: editFollowedPlan,
    });
    toast({ title: "Journal review updated" });
    setEditingEntry(null);
  };

  const scopedJournal =
    accountScope === "active"
      ? store.journal.filter((entry) => entry.accountId === active.id)
      : store.journal;

  const filteredJournal = scopedJournal.filter((entry) => {
    if (adherenceFilter === "followed" && !entry.followedPlan) return false;
    if (adherenceFilter === "deviation" && entry.followedPlan) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return `${entry.title} ${entry.symbol} ${entry.setup} ${entry.notes} ${(entry.mistakeTags ?? []).join(" ")}`
        .toLowerCase()
        .includes(q);
    }
    return true;
  });

  const adherencePct = store.journal.length
    ? Math.round((store.journal.filter((j) => j.followedPlan).length / store.journal.length) * 100)
    : 100;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Journal & Execution Review"
        description="Document trade rationale, emotional discipline, plan adherence, and post-session lessons."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Journal Entries"
          value={String(store.journal.length)}
          hint="Persisted across sessions"
          icon={<BookOpen className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Plan Adherence"
          value={`${adherencePct}%`}
          hint="Trades following checklist rules"
          tone="positive"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Avg Journaled R"
          value={`${(store.journal.reduce((s, j) => s + j.rResult, 0) / Math.max(1, store.journal.length)).toFixed(2)}R`}
          hint="Across logged setups"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <JournalComposeCard
          key={prefillTrade?.id ?? "blank"}
          activeAccountId={active.id}
          prefillTrade={prefillTrade}
          symbols={store.quotes.map((q) => q.symbol)}
        />

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardContent className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search journal entries by symbol, setup, mistake tag..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                />
              </div>
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setAccountScope("active")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    accountScope === "active"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Active ({active.id})
                </button>
                <button
                  type="button"
                  onClick={() => setAccountScope("all")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    accountScope === "all"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All Accounts
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "ALL", label: "All" },
                    { key: "followed", label: "Followed Plan" },
                    { key: "deviation", label: "Deviations" },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.key}
                    type="button"
                    size="sm"
                    variant={adherenceFilter === item.key ? "default" : "outline"}
                    onClick={() => setAdherenceFilter(item.key)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          {filteredJournal.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No journal reviews match the current filter.
              </CardContent>
            </Card>
          ) : (
            filteredJournal.map((entry) => (
              <Card key={entry.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">{entry.title}</CardTitle>
                      <span className="font-mono text-xs font-semibold text-primary">
                        {entry.symbol}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          entry.followedPlan
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {entry.followedPlan ? "Plan Followed" : "Rule Deviation"}
                      </span>
                    </div>
                    <CardDescription>
                      {entry.createdAt} · {entry.setup} · {entry.emotion}
                      {entry.tradeId ? ` · Trade ${entry.tradeId}` : ""}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          entry.pnlUsd >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {formatUsd(entry.pnlUsd, true)}
                      </div>
                      <div className="font-mono text-xs tabular-nums text-muted-foreground">
                        {entry.rResult >= 0 ? "+" : ""}
                        {entry.rResult}R
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Edit journal entry"
                      onClick={() => openEditModal(entry)}
                    >
                      <Pencil className="h-4 w-4 text-muted-foreground" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete journal entry"
                      onClick={() => deleteJournalEntry(entry.id)}
                    >
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm">
                  {entry.mistakeTags && entry.mistakeTags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {entry.mistakeTags.map((tag) => (
                        <Badge key={tag} variant="destructive" className="text-[10px]">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  <p className="text-muted-foreground">{entry.notes}</p>
                  {entry.screenshotDataUrl ? (
                    <img
                      src={entry.screenshotDataUrl}
                      alt={`Chart snapshot for ${entry.title}`}
                      className="max-h-48 w-full rounded-lg border border-border object-cover"
                    />
                  ) : null}
                  <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs">
                    <strong>Lesson:</strong> {entry.lesson}
                  </div>
                  {entry.tradeId ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                        <Link href={`/trade-detail?id=${entry.tradeId}`}>
                          <ExternalLink className="mr-1 h-3 w-3" />
                          Trade Detail ({entry.tradeId})
                        </Link>
                      </Button>
                      <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                        <Link href={`/trade-replay?id=${entry.tradeId}`}>
                          <Play className="mr-1 h-3 w-3" />
                          Replay 20-Bar OHLC
                        </Link>
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>

      <Dialog open={editingEntry !== null} onOpenChange={(open) => !open && setEditingEntry(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Journal Review</DialogTitle>
            <DialogDescription>
              Update notes, headline, or rule compliance for {editingEntry?.symbol}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="edit-jrn-title">Headline</Label>
              <Input
                id="edit-jrn-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="edit-jrn-plan"
                checked={editFollowedPlan}
                onCheckedChange={(v) => setEditFollowedPlan(Boolean(v))}
              />
              <Label htmlFor="edit-jrn-plan" className="text-xs">
                Followed Trading Plan Checklist
              </Label>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-jrn-notes">Execution Notes</Label>
              <Textarea
                id="edit-jrn-notes"
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-jrn-lesson">Key Lesson</Label>
              <Input
                id="edit-jrn-lesson"
                value={editLesson}
                onChange={(e) => setEditLesson(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingEntry(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEdit}>Save Update</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function TradingPlanBuilderPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [category, setCategory] = useState<TradingPlanRule["category"]>("Entry Criteria");
  const [filterCat, setFilterCat] = useState<"ALL" | TradingPlanRule["category"]>("ALL");
  const [ruleText, setRuleText] = useState("");

  const activeRules = store.tradingPlan.filter((r) => r.active);
  const avgAdherence =
    store.tradingPlan.length > 0
      ? Math.round(
          store.tradingPlan.reduce((s, r) => s + r.adherencePct, 0) / store.tradingPlan.length,
        )
      : 0;

  const visibleRules =
    filterCat === "ALL"
      ? store.tradingPlan
      : store.tradingPlan.filter((r) => r.category === filterCat);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleText.trim()) return;
    addTradingPlanRule(category, ruleText);
    setRuleText("");
    toast({ title: "Rule added to your trading plan" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Plan & Pre-Session Checklist"
        description="Codify your entry criteria, daily risk caps, and psychological rules."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/trading-journal">Open Trade Journal</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Active Pre-Trade Rules"
          value={String(activeRules.length)}
          hint={`of ${store.tradingPlan.length} total checklist rules`}
          tone="positive"
          icon={<ListChecks className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Average Plan Adherence"
          value={`${avgAdherence}%`}
          hint="Weighted across recent journaled sessions"
          tone={avgAdherence >= 85 ? "positive" : "warning"}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Paused Rules"
          value={String(store.tradingPlan.length - activeRules.length)}
          hint="Unchecked rules skipped in pre-session review"
        />
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ListChecks className="h-4 w-4 text-primary" />
              Checklist Rules ({visibleRules.length})
            </CardTitle>
            <CardDescription>Toggle rules active/paused or remove outdated criteria</CardDescription>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
            {(["ALL", "Entry Criteria", "Risk Guardrail", "Session & News", "Psychology"] as const).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCat(cat)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    filterCat === cat
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {cat === "ALL" ? "All" : cat}
                </button>
              ),
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {visibleRules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No rules in {filterCat} yet. Add one below to strengthen your pre-session routine.
            </div>
          ) : (
            visibleRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-border p-3"
              >
                <div className="flex items-center gap-3">
                  <Checkbox
                    checked={rule.active}
                    onCheckedChange={() => toggleTradingPlanRule(rule.id)}
                  />
                  <div>
                    <div className={`text-sm font-medium ${!rule.active ? "line-through text-muted-foreground" : ""}`}>
                      {rule.text}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {rule.category} · <span className="font-mono tabular-nums">{rule.adherencePct}%</span> adherence
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      rule.active ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"
                    }`}
                  >
                    {rule.active ? "Active" : "Paused"}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete rule: ${rule.text}`}
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      deleteTradingPlanRule(rule.id);
                      toast({ title: "Rule removed from trading plan" });
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))
          )}

          <form onSubmit={handleAdd} className="flex flex-col gap-2 pt-3 sm:flex-row">
            <Select
              value={category}
              onValueChange={(v) => setCategory(v as TradingPlanRule["category"])}
            >
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Entry Criteria">Entry Criteria</SelectItem>
                <SelectItem value="Risk Guardrail">Risk Guardrail</SelectItem>
                <SelectItem value="Session & News">Session &amp; News</SelectItem>
                <SelectItem value="Psychology">Psychology</SelectItem>
              </SelectContent>
            </Select>
            <Input
              placeholder="Add new rule to checklist..."
              value={ruleText}
              onChange={(e) => setRuleText(e.target.value)}
              className="flex-1"
            />
            <Button type="submit">Add Rule</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
