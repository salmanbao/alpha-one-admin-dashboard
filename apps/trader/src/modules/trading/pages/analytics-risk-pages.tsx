"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Download,
  Gauge,
  ListChecks,
  Plus,
  Trash2,
} from "lucide-react";
import {
  calculatePositionRisk,
  computeDrawdownHeadroom,
  evaluateNewsBlackout,
  summarizeTradePerformance,
} from "@pfaas/platform-core";
import { AreaSeries, BarSeries } from "@pfaas/ui/platform-charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
  MARKET_WATCH_QUOTES,
  addJournalEntry,
  addTradingPlanRule,
  deleteJournalEntry,
  getActiveAccount,
  toggleTradingPlanRule,
  useTraderStore,
  type JournalEntry,
  type TradingPlanRule,
} from "@/lib/trader-store";
import {
  AccountContextBar,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";

export function RiskCalculatorPage() {
  const store = useTraderStore();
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

  const [symbol, setSymbol] = useState("EURUSD");
  const [riskPct, setRiskPct] = useState("0.75");
  const [stopLossPips, setStopLossPips] = useState("22");

  const quote =
    MARKET_WATCH_QUOTES.find((q) => q.symbol === symbol) ?? MARKET_WATCH_QUOTES[0];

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
            <div className="space-y-1.5">
              <Label>Instrument</Label>
              <Select value={symbol} onValueChange={setSymbol}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MARKET_WATCH_QUOTES.map((q) => (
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
                step="0.1"
                min="0.1"
                max="10"
                value={riskPct}
                onChange={(e) => setRiskPct(e.target.value)}
              />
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
              Remaining Daily Buffer: <strong className="font-mono text-foreground">{formatUsd(headroom.dailyBufferUsd)}</strong>
              <br />
              Remaining Max Buffer: <strong className="font-mono text-foreground">{formatUsd(headroom.maxBufferUsd)}</strong>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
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
                <div className="font-mono text-base font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatUsd(calc.tp1ProfitUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-xs text-muted-foreground">1:2 Reward (2R)</div>
                <div className="font-mono text-base font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatUsd(calc.tp2ProfitUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-xs text-muted-foreground">1:3 Reward (3R)</div>
                <div className="font-mono text-base font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatUsd(calc.tp3ProfitUsd, true)}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <Button asChild>
                <Link href={`/web-terminal?symbol=${symbol}`}>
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
  const openRiskUsd = positions.reduce(
    (s, p) => s + Math.abs(p.openPrice - p.stopLoss) * p.lots * (p.symbol === "XAUUSD" ? 100 : 10000),
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk & Exposure Monitor"
        description="Real-time drawdown utilization, open stop-out exposure, and server reset countdown."
        actions={
          <Button asChild>
            <Link href="/risk-calculator">Open Position Calculator</Link>
          </Button>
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
          label="Max Loss Used"
          value={`${dd.maxUsedPct}%`}
          hint={`Floor ${formatUsd(dd.maxFloorEquity)}`}
        />
        <KpiMetricCard
          label="Open Lots"
          value={positions.reduce((s, p) => s + p.lots, 0).toFixed(2)}
          hint={`Est. SL risk ~${formatUsd(Math.min(openRiskUsd, dd.dailyLossLimitUsd))}`}
        />
        <KpiMetricCard
          label="Rollover Reset"
          value="22:00 UTC"
          hint="Daily loss snapshot recalculates automatically"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Drawdown Buffers</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span>Daily Loss Allowance Used</span>
              <span className="font-mono font-semibold">
                {formatUsd(dd.dailyBufferUsd)} remaining ({dd.dailyUsedPct}% used)
              </span>
            </div>
            <Progress value={dd.dailyUsedPct} className="h-2.5" />
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span>Overall Drawdown Allowance Used</span>
              <span className="font-mono font-semibold">
                {formatUsd(dd.maxBufferUsd)} remaining ({dd.maxUsedPct}% used)
              </span>
            </div>
            <Progress value={dd.maxUsedPct} className="h-2.5" />
          </div>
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
        description="Statistical edge, expectancy, Long vs Short attribution, session breakdown, and symbol profitability."
        actions={
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="mr-1.5 h-4 w-4" />
            Export Summary CSV
          </Button>
        }
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard label="Win Rate" value={`${perf.winRatePct}%`} hint={`${perf.wins}W / ${perf.losses}L (${perf.totalTrades} trades)`} tone="positive" />
        <KpiMetricCard label="Profit Factor" value={perf.profitFactor.toFixed(2)} hint={`Avg Win ${formatUsd(perf.avgWinUsd)} · Avg Loss ${formatUsd(perf.avgLossUsd)}`} />
        <KpiMetricCard label="Expectancy / Trade" value={formatUsd(perf.expectancyUsd, true)} hint={`Avg R-Multiple: ${perf.avgRMultiple}R`} tone={perf.expectancyUsd >= 0 ? "positive" : "danger"} />
        <KpiMetricCard label="Net Closed P&L" value={formatUsd(perf.netPnlUsd, true)} hint={`Max win streak: ${perf.maxConsecutiveWins} · Avg hold ${perf.avgDurationMins}m`} tone={perf.netPnlUsd >= 0 ? "positive" : "danger"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Equity Trajectory</CardTitle>
            <CardDescription>Mark-to-market equity growth</CardDescription>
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
            <CardTitle className="text-base">Net P&L by Instrument</CardTitle>
            <CardDescription>Realized dollar attribution across symbols</CardDescription>
          </CardHeader>
          <CardContent>
            <BarSeries
              data={perf.bySymbol.map((s) => ({ symbol: s.symbol, netPnl: s.netPnl }))}
              xKey="symbol"
              yKey="netPnl"
              color="#705c30"
              height={230}
              formatValue={(v) => `$${Number(v).toLocaleString()}`}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Long vs Short Bias</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 text-sm">
            <div className="rounded-lg border border-border p-4">
              <div className="text-xs text-muted-foreground">Long (BUY)</div>
              <div className="mt-1 font-serif text-xl font-semibold">{perf.longWinRatePct}% WR</div>
              <div className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                {formatUsd(perf.longPnlUsd, true)}
              </div>
            </div>
            <div className="rounded-lg border border-border p-4">
              <div className="text-xs text-muted-foreground">Short (SELL)</div>
              <div className="mt-1 font-serif text-xl font-semibold">{perf.shortWinRatePct}% WR</div>
              <div className="font-mono text-xs text-muted-foreground">
                {formatUsd(perf.shortPnlUsd, true)}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Session Performance</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Session</TableHead>
                  <TableHead>Trades</TableHead>
                  <TableHead>Win Rate</TableHead>
                  <TableHead className="text-right">Net P&L</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {perf.bySession.map((s) => (
                  <TableRow key={s.session}>
                    <TableCell className="font-medium">{s.session}</TableCell>
                    <TableCell className="font-mono">{s.trades}</TableCell>
                    <TableCell className="font-mono">{s.winRatePct}%</TableCell>
                    <TableCell className="text-right font-mono font-semibold">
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

  const byDay = new Map<string, { pnl: number; count: number }>();
  for (const t of trades) {
    const key = t.closedAt.slice(0, 10);
    const cur = byDay.get(key) ?? { pnl: 0, count: 0 };
    cur.pnl += t.netPnl;
    cur.count += 1;
    byDay.set(key, cur);
  }

  const days = Array.from({ length: 28 }, (_, i) => {
    const dayNum = i + 1;
    const key = `2026-11-${String(dayNum).padStart(2, "0")}`;
    return { dayNum, key, stat: byDay.get(key) };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="P&L Trading Calendar"
        description="Daily profit and loss heatmap for consistency and tilt control."
      />
      <AccountContextBar />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Calendar className="h-4 w-4 text-primary" />
            November 2026 Daily Realized P&L
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-7">
            {days.map(({ dayNum, key, stat }) => (
              <div
                key={key}
                className={`min-h-20 rounded-xl border p-2.5 text-xs ${
                  stat
                    ? stat.pnl >= 0
                      ? "border-emerald-500/40 bg-emerald-500/10"
                      : "border-destructive/40 bg-destructive/10"
                    : "border-border bg-muted/20"
                }`}
              >
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Nov {dayNum}</span>
                  {stat ? <span>{stat.count}t</span> : null}
                </div>
                {stat ? (
                  <div
                    className={`mt-2 font-mono text-sm font-semibold ${
                      stat.pnl >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-destructive"
                    }`}
                  >
                    {formatUsd(stat.pnl, true)}
                  </div>
                ) : (
                  <div className="mt-2 text-[11px] text-muted-foreground/60">No trades</div>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function EconomicCalendarPage() {
  const [impactFilter, setImpactFilter] = useState<"ALL" | "high" | "medium" | "low">("ALL");
  const [currencyFilter, setCurrencyFilter] = useState("ALL");
  const newsGuard = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);

  const events = ECONOMIC_CALENDAR_EVENTS.filter((e) => {
    if (impactFilter !== "ALL" && e.impact !== impactFilter) return false;
    if (currencyFilter !== "ALL" && e.currency !== currencyFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Economic Calendar & News Windows"
        description="Tier-1 macroeconomic releases with automated prop-firm blackout window detection."
      />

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
          <Select
            value={impactFilter}
            onValueChange={(v) => setImpactFilter(v as "ALL" | "high" | "medium" | "low")}
          >
            <SelectTrigger className="w-40">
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
                  <TableCell className="font-mono text-xs">{ev.timeLabel}</TableCell>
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
                  <TableCell className="font-mono text-xs">
                    {ev.forecast} / {ev.previous}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{ev.propFirmRuleNote}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export function TradingJournalPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const { toast } = useToast();

  const [title, setTitle] = useState("");
  const [symbol, setSymbol] = useState("EURUSD");
  const [setup, setSetup] = useState("London Break & Retest");
  const [emotion, setEmotion] = useState<JournalEntry["emotion"]>("Calm & Disciplined");
  const [followedPlan, setFollowedPlan] = useState(true);
  const [rResult, setRResult] = useState("1.5");
  const [pnlUsd, setPnlUsd] = useState("950");
  const [notes, setNotes] = useState("");
  const [lesson, setLesson] = useState("");

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast({ title: "Headline required", variant: "destructive" });
      return;
    }
    addJournalEntry({
      accountId: active.id,
      title: title.trim(),
      symbol,
      setup,
      emotion,
      followedPlan,
      rResult: Number(rResult) || 0,
      pnlUsd: Number(pnlUsd) || 0,
      notes: notes.trim() || "Reviewed structure and risk execution.",
      lesson: lesson.trim() || "Maintain position sizing discipline.",
    });
    setTitle("");
    setNotes("");
    setLesson("");
    toast({ title: "Journal entry saved" });
  };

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
        <KpiMetricCard label="Journal Entries" value={String(store.journal.length)} hint="Persisted across sessions" icon={<BookOpen className="h-4 w-4" />} />
        <KpiMetricCard label="Plan Adherence" value={`${adherencePct}%`} hint="Trades following checklist rules" tone="positive" icon={<CheckCircle2 className="h-4 w-4" />} />
        <KpiMetricCard
          label="Avg Journaled R"
          value={`${(store.journal.reduce((s, j) => s + j.rResult, 0) / Math.max(1, store.journal.length)).toFixed(2)}R`}
          hint="Across logged setups"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Log New Review</CardTitle>
            <CardDescription>Attached to active account {active.id}</CardDescription>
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
                <div className="space-y-1">
                  <Label>Symbol</Label>
                  <Select value={symbol} onValueChange={setSymbol}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {MARKET_WATCH_QUOTES.map((q) => (
                        <SelectItem key={q.symbol} value={q.symbol}>{q.symbol}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Mindset</Label>
                  <Select
                    value={emotion}
                    onValueChange={(v) => setEmotion(v as JournalEntry["emotion"])}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Calm & Disciplined">Calm & Disciplined</SelectItem>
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
                  <Input id="jrn-r" type="number" step="0.1" value={rResult} onChange={(e) => setRResult(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="jrn-pnl">Net P&L ($)</Label>
                  <Input id="jrn-pnl" type="number" step="10" value={pnlUsd} onChange={(e) => setPnlUsd(e.target.value)} />
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="jrn-plan"
                  checked={followedPlan}
                  onCheckedChange={(v) => setFollowedPlan(Boolean(v))}
                />
                <Label htmlFor="jrn-plan" className="text-xs">Followed Trading Plan Checklist</Label>
              </div>
              <div className="space-y-1">
                <Label htmlFor="jrn-notes">Execution Notes</Label>
                <Textarea id="jrn-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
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

        <div className="space-y-4 lg:col-span-2">
          {store.journal.map((entry) => (
            <Card key={entry.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{entry.title}</CardTitle>
                    <Badge variant="outline" className="font-mono">{entry.symbol}</Badge>
                    <Badge variant={entry.followedPlan ? "default" : "destructive"}>
                      {entry.followedPlan ? "Plan Followed" : "Rule Deviation"}
                    </Badge>
                  </div>
                  <CardDescription>
                    {entry.createdAt} · {entry.setup} · {entry.emotion}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div
                      className={`font-mono text-sm font-semibold ${
                        entry.pnlUsd >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {formatUsd(entry.pnlUsd, true)}
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {entry.rResult >= 0 ? "+" : ""}
                      {entry.rResult}R
                    </div>
                  </div>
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
              <CardContent className="space-y-2 text-sm">
                <p className="text-muted-foreground">{entry.notes}</p>
                <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs">
                  <strong>Lesson:</strong> {entry.lesson}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TradingPlanBuilderPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [category, setCategory] = useState<TradingPlanRule["category"]>("Entry Criteria");
  const [ruleText, setRuleText] = useState("");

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
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ListChecks className="h-4 w-4 text-primary" />
            Active Pre-Trade Rules ({store.tradingPlan.filter((r) => r.active).length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {store.tradingPlan.map((rule) => (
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
                    {rule.category} · {rule.adherencePct}% adherence
                  </div>
                </div>
              </div>
              <Badge variant={rule.active ? "default" : "outline"}>
                {rule.active ? "Active" : "Paused"}
              </Badge>
            </div>
          ))}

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
                <SelectItem value="Session & News">Session & News</SelectItem>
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
