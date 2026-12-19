"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Calculator,
  CheckCircle2,
  Download,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { summarizeTradePerformance } from "@pfaas/platform-core/trader-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  AccountContextBar,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";
import { getActiveAccount, useTraderStore } from "@/lib/trader-store";

interface MonteCarloPoint {
  trade: number;
  p10: number;
  p50: number;
  p90: number;
}

interface MonteCarloOutput {
  runs: number;
  passRatePct: number;
  dailyBreachPct: number;
  maxDdBreachPct: number;
  riskOfRuinPct: number;
  medianDaysToPass: number | null;
  expectancyR: number;
  maxLossStreakDaily: number;
  maxLossStreakOverall: number;
  breachRiskRating: "low" | "moderate" | "high";
  fanSeries: MonteCarloPoint[];
  targetEquity: number;
  staticFloorEquity: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

function runMonteCarloSimulation(params: {
  accountSizeUsd: number;
  winRatePct: number;
  rewardToRisk: number;
  riskPerTradePct: number;
  profitTargetPct: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  trailingDrawdown: boolean;
  tradesPerDay: number;
  plannedTrades: number;
  runs?: number;
  seed?: number;
}): MonteCarloOutput {
  const runs = params.runs ?? 500;
  const wr = Math.max(0.05, Math.min(0.95, params.winRatePct / 100));
  const rr = Math.max(0.2, params.rewardToRisk);
  const riskPct = Math.max(0.1, params.riskPerTradePct);
  const tpd = Math.max(1, Math.round(params.tradesPerDay));
  const maxTrades = Math.max(10, Math.min(200, Math.round(params.plannedTrades)));
  const start = params.accountSizeUsd;
  const targetEquity = start * (1 + params.profitTargetPct / 100);
  const staticFloorEquity = start * (1 - params.maxDrawdownPct / 100);

  const rand = mulberry32(params.seed ?? 20261216);

  const stepBuckets: number[][] = Array.from({ length: maxTrades + 1 }, () => []);
  let passedCount = 0;
  let dailyBreachCount = 0;
  let maxDdBreachCount = 0;
  const daysToPassList: number[] = [];

  for (let r = 0; r < runs; r++) {
    let eq = start;
    let hwm = start;
    let dayStartEq = start;
    let outcome: "open" | "pass" | "daily_breach" | "max_breach" = "open";

    stepBuckets[0].push(eq);

    for (let t = 1; t <= maxTrades; t++) {
      if (outcome === "open") {
        if ((t - 1) % tpd === 0) {
          dayStartEq = eq;
        }
        const riskUsd = eq * (riskPct / 100);
        const win = rand() < wr;
        eq = win ? eq + riskUsd * rr : eq - riskUsd;
        if (eq > hwm) hwm = eq;

        const dailyFloor = dayStartEq * (1 - params.maxDailyLossPct / 100);
        const maxFloor = params.trailingDrawdown
          ? Math.min(start, hwm * (1 - params.maxDrawdownPct / 100))
          : staticFloorEquity;

        if (eq <= dailyFloor) {
          eq = dailyFloor;
          outcome = "daily_breach";
          dailyBreachCount += 1;
        } else if (eq <= maxFloor) {
          eq = maxFloor;
          outcome = "max_breach";
          maxDdBreachCount += 1;
        } else if (eq >= targetEquity) {
          eq = targetEquity;
          outcome = "pass";
          passedCount += 1;
          daysToPassList.push(Math.ceil(t / tpd));
        }
      }
      stepBuckets[t].push(eq);
    }
  }

  const fanSeries: MonteCarloPoint[] = stepBuckets.map((vals, trade) => {
    const sorted = [...vals].sort((a, b) => a - b);
    return {
      trade,
      p10: Math.round(percentile(sorted, 10)),
      p50: Math.round(percentile(sorted, 50)),
      p90: Math.round(percentile(sorted, 90)),
    };
  });

  daysToPassList.sort((a, b) => a - b);
  const medianDaysToPass =
    daysToPassList.length > 0 ? percentile(daysToPassList, 50) : null;

  const passRatePct = Number(((passedCount / runs) * 100).toFixed(1));
  const dailyBreachPct = Number(((dailyBreachCount / runs) * 100).toFixed(1));
  const maxDdBreachPct = Number(((maxDdBreachCount / runs) * 100).toFixed(1));
  const riskOfRuinPct = Number((((dailyBreachCount + maxDdBreachCount) / runs) * 100).toFixed(1));
  const expectancyR = Number((wr * rr - (1 - wr)).toFixed(2));
  const maxLossStreakDaily = Math.max(1, Math.floor(params.maxDailyLossPct / riskPct));
  const maxLossStreakOverall = Math.max(1, Math.floor(params.maxDrawdownPct / riskPct));

  const breachRiskRating: "low" | "moderate" | "high" =
    riskOfRuinPct >= 35 || maxLossStreakDaily <= 2
      ? "high"
      : riskOfRuinPct >= 15 || maxLossStreakDaily <= 4
        ? "moderate"
        : "low";

  return {
    runs,
    passRatePct,
    dailyBreachPct,
    maxDdBreachPct,
    riskOfRuinPct,
    medianDaysToPass,
    expectancyR,
    maxLossStreakDaily,
    maxLossStreakOverall,
    breachRiskRating,
    fanSeries,
    targetEquity,
    staticFloorEquity,
  };
}

function MonteCarloFanChart({
  series,
  targetEquity,
  floorEquity,
  startingBalance,
}: {
  series: MonteCarloPoint[];
  targetEquity: number;
  floorEquity: number;
  startingBalance: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 760;
  const height = 285;
  const padL = 70;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = [
    ...series.flatMap((s) => [s.p10, s.p50, s.p90]),
    targetEquity,
    floorEquity,
    startingBalance,
  ];
  const minY = Math.min(...allVals) - 300;
  const maxY = Math.max(...allVals) + 300;
  const span = Math.max(500, maxY - minY);

  const xOf = (i: number) => padL + (i / Math.max(1, series.length - 1)) * plotW;
  const yOf = (val: number) => padT + ((maxY - val) / span) * plotH;

  const p90Path = series
    .map((pt, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(pt.p90).toFixed(1)}`)
    .join(" ");
  const p50Path = series
    .map((pt, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(pt.p50).toFixed(1)}`)
    .join(" ");
  const p10Path = series
    .map((pt, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(pt.p10).toFixed(1)}`)
    .join(" ");

  const fanPolygon = [
    ...series.map((pt, i) => `${xOf(i).toFixed(1)},${yOf(pt.p90).toFixed(1)}`),
    ...[...series]
      .reverse()
      .map((pt, idx) => `${xOf(series.length - 1 - idx).toFixed(1)},${yOf(pt.p10).toFixed(1)}`),
  ].join(" ");

  const activePt = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => minY + t * span);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium text-foreground">Trade #{activePt.trade}</span>
          <span className="font-mono text-emerald-700 dark:text-emerald-400">
            p90: {formatUsd(activePt.p90)}
          </span>
          <span className="font-mono font-semibold text-primary">
            p50: {formatUsd(activePt.p50)}
          </span>
          <span className="font-mono text-amber-700 dark:text-amber-400">
            p10: {formatUsd(activePt.p10)}
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <span className="h-0.5 w-3 border-t border-dashed border-emerald-600" />
            Target ({formatUsd(targetEquity)})
          </span>
          <span className="inline-flex items-center gap-1 text-destructive">
            <span className="h-0.5 w-3 border-t border-dashed border-destructive" />
            Max loss floor ({formatUsd(floorEquity)})
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[280px] w-full overflow-visible"
        role="img"
        aria-label="500-run Monte Carlo equity fan chart showing p10, p50, and p90 paths"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {ticks.map((t, idx) => {
          const y = yOf(t);
          return (
            <g key={idx}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="var(--border)" strokeDasharray="2 3" />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-muted-foreground text-[10px] font-mono"
              >
                ${Math.round(t).toLocaleString()}
              </text>
            </g>
          );
        })}

        {/* Reference Lines */}
        <line
          x1={padL}
          x2={width - padR}
          y1={yOf(targetEquity)}
          y2={yOf(targetEquity)}
          stroke="#10b981"
          strokeDasharray="5 4"
          strokeWidth="1.5"
        />
        <line
          x1={padL}
          x2={width - padR}
          y1={yOf(floorEquity)}
          y2={yOf(floorEquity)}
          stroke="#ef4444"
          strokeDasharray="5 4"
          strokeWidth="1.5"
        />
        <line
          x1={padL}
          x2={width - padR}
          y1={yOf(startingBalance)}
          y2={yOf(startingBalance)}
          stroke="var(--muted-foreground)"
          strokeDasharray="3 3"
          strokeOpacity="0.5"
        />

        {/* p10–p90 Shaded Band */}
        <polygon points={fanPolygon} fill="#10b981" fillOpacity="0.14" />
        <path d={p90Path} fill="none" stroke="#10b981" strokeWidth="1.35" strokeDasharray="4 3" />
        <path d={p10Path} fill="none" stroke="#f59e0b" strokeWidth="1.35" strokeDasharray="4 3" />
        <path d={p50Path} fill="none" stroke="var(--primary)" strokeWidth="2.4" />

        {series.map((pt, idx) => {
          const showTick =
            idx === 0 || idx === series.length - 1 || idx % Math.max(1, Math.floor(series.length / 8)) === 0;
          const cx = xOf(idx);
          return (
            <g key={pt.trade}>
              {showTick ? (
                <text
                  x={cx}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-muted-foreground text-[10px] font-mono"
                >
                  T{pt.trade}
                </text>
              ) : null}
              {hoverIdx === idx ? (
                <line
                  x1={cx}
                  x2={cx}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="2 2"
                  strokeOpacity="0.6"
                />
              ) : null}
              <rect
                x={cx - plotW / Math.max(2, series.length) / 2}
                y={padT}
                width={plotW / Math.max(1, series.length)}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const RECOVERY_LEVELS = [2, 4, 5, 8, 10, 15, 20];

export function TradingSimulatorPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);

  const [winRatePct, setWinRatePct] = useState("52");
  const [rewardToRisk, setRewardToRisk] = useState("2.0");
  const [riskPerTradePct, setRiskPerTradePct] = useState("0.75");
  const [tradesPerDay, setTradesPerDay] = useState("2");
  const [plannedTrades, setPlannedTrades] = useState("45");
  const [useTrailingDd, setUseTrailingDd] = useState<boolean>(active.trailingDrawdown);

  const effectiveTargetPct = active.profitTargetPct > 0 ? active.profitTargetPct : 8;

  const mc = useMemo(
    () =>
      runMonteCarloSimulation({
        accountSizeUsd: active.startingBalance,
        winRatePct: Number(winRatePct) || 50,
        rewardToRisk: Number(rewardToRisk) || 2,
        riskPerTradePct: Number(riskPerTradePct) || 0.75,
        profitTargetPct: effectiveTargetPct,
        maxDailyLossPct: active.maxDailyLossPct,
        maxDrawdownPct: active.maxDrawdownPct,
        trailingDrawdown: useTrailingDd,
        tradesPerDay: Number(tradesPerDay) || 2,
        plannedTrades: Number(plannedTrades) || 45,
        runs: 500,
        seed: 20261216,
      }),
    [
      active.maxDailyLossPct,
      active.maxDrawdownPct,
      active.startingBalance,
      effectiveTargetPct,
      plannedTrades,
      rewardToRisk,
      riskPerTradePct,
      tradesPerDay,
      useTrailingDd,
      winRatePct,
    ],
  );

  // 2-Step Combined Pass Odds (Phase 1 8% * Phase 2 5%)
  const twoStepOdds = useMemo(() => {
    const p1 = runMonteCarloSimulation({
      accountSizeUsd: active.startingBalance,
      winRatePct: Number(winRatePct) || 50,
      rewardToRisk: Number(rewardToRisk) || 2,
      riskPerTradePct: Number(riskPerTradePct) || 0.75,
      profitTargetPct: 8,
      maxDailyLossPct: active.maxDailyLossPct,
      maxDrawdownPct: active.maxDrawdownPct,
      trailingDrawdown: useTrailingDd,
      tradesPerDay: Number(tradesPerDay) || 2,
      plannedTrades: Number(plannedTrades) || 45,
      runs: 500,
      seed: 10101,
    });
    const p2 = runMonteCarloSimulation({
      accountSizeUsd: active.startingBalance,
      winRatePct: Number(winRatePct) || 50,
      rewardToRisk: Number(rewardToRisk) || 2,
      riskPerTradePct: Number(riskPerTradePct) || 0.75,
      profitTargetPct: 5,
      maxDailyLossPct: active.maxDailyLossPct,
      maxDrawdownPct: active.maxDrawdownPct,
      trailingDrawdown: useTrailingDd,
      tradesPerDay: Number(tradesPerDay) || 2,
      plannedTrades: Number(plannedTrades) || 45,
      runs: 500,
      seed: 20202,
    });
    const combinedPct = Number(((p1.passRatePct * p2.passRatePct) / 100).toFixed(1));
    return { p1Pct: p1.passRatePct, p2Pct: p2.passRatePct, combinedPct };
  }, [
    active.maxDailyLossPct,
    active.maxDrawdownPct,
    active.startingBalance,
    plannedTrades,
    rewardToRisk,
    riskPerTradePct,
    tradesPerDay,
    useTrailingDd,
    winRatePct,
  ]);

  const handleLoadAccountStats = () => {
    const accountTrades = store.closedTrades.filter((t) => t.accountId === active.id);
    const sourceTrades = accountTrades.length >= 3 ? accountTrades : store.closedTrades;
    if (sourceTrades.length === 0) {
      toast({
        title: "No closed trades found",
        description: "Close trades first to calibrate simulator inputs from your live history.",
        variant: "destructive",
      });
      return;
    }
    const perf = summarizeTradePerformance(sourceTrades);
    const payoff =
      Math.abs(perf.avgLossUsd) > 0
        ? Math.max(0.5, Math.min(6, Number((perf.avgWinUsd / Math.abs(perf.avgLossUsd)).toFixed(2))))
        : 2.0;
    setWinRatePct(String(Math.max(15, Math.min(85, Math.round(perf.winRatePct)))));
    setRewardToRisk(String(payoff));
    setUseTrailingDd(active.trailingDrawdown);
    toast({
      title: `Loaded stats from ${accountTrades.length >= 3 ? active.id : "Portfolio"} (${sourceTrades.length} trades)`,
      description: `Win Rate ${perf.winRatePct}% · Payoff ${payoff}R · ${active.trailingDrawdown ? "Trailing" : "Static"} DD.`,
    });
  };

  const finalPoint = mc.fanSeries[mc.fanSeries.length - 1];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monte Carlo Challenge & Risk-of-Ruin Simulator"
        description="500-run deterministic Monte Carlo simulation testing your edge against daily loss limits, static/trailing max drawdown, and 2-step pass odds."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={handleLoadAccountStats}>
              <Download className="mr-1.5 h-4 w-4" />
              Load My Account Stats
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/risk-calculator?riskPct=${encodeURIComponent(riskPerTradePct)}`}>
                <Calculator className="mr-1.5 h-4 w-4" />
                Position Size Calc
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/web-terminal">
                <Activity className="mr-1.5 h-4 w-4" />
                Open Web Terminal
              </Link>
            </Button>
          </div>
        }
      />

      <AccountContextBar />

      {/* 5 Monte Carlo Output KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiMetricCard
          label="Simulated Pass %"
          value={`${mc.passRatePct}%`}
          hint={`500 runs · +${effectiveTargetPct}% target`}
          tone={mc.passRatePct >= 60 ? "positive" : mc.passRatePct >= 35 ? "warning" : "danger"}
          icon={<Target className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Daily Loss Breach Risk"
          value={`${mc.dailyBreachPct}%`}
          hint={`${mc.maxLossStreakDaily} losses in a row hits ${active.maxDailyLossPct}% daily`}
          tone={mc.dailyBreachPct >= 25 ? "danger" : mc.dailyBreachPct >= 10 ? "warning" : "positive"}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Max Drawdown Breach Risk"
          value={`${mc.maxDdBreachPct}%`}
          hint={`${useTrailingDd ? "Trailing peak" : "Static"} ${active.maxDrawdownPct}% limit`}
          tone={mc.maxDdBreachPct >= 20 ? "danger" : mc.maxDdBreachPct >= 8 ? "warning" : "positive"}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Risk of Breach"
          value={`${mc.riskOfRuinPct}%`}
          hint={`Avg outcome ${mc.expectancyR >= 0 ? "+" : ""}${mc.expectancyR}R per trade`}
          tone={mc.riskOfRuinPct >= 30 ? "danger" : mc.riskOfRuinPct >= 15 ? "warning" : "positive"}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Median Days to Pass"
          value={mc.medianDaysToPass !== null ? `${mc.medianDaysToPass}d` : "—"}
          hint={`At ${tradesPerDay} ${Number(tradesPerDay) === 1 ? "trade" : "trades"} per day`}
          tone={mc.medianDaysToPass !== null ? "positive" : "warning"}
          icon={<Sparkles className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Simulation Parameters</CardTitle>
            <CardDescription>
              Calibrated to {active.id} ({formatUsd(active.startingBalance)})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="sim-wr">Historical Win Rate (%)</Label>
              <Input
                id="sim-wr"
                type="number"
                min="10"
                max="90"
                step="1"
                value={winRatePct}
                onChange={(e) => setWinRatePct(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sim-rr">Average Reward : Risk (R)</Label>
              <Input
                id="sim-rr"
                type="number"
                min="0.5"
                max="8"
                step="0.1"
                value={rewardToRisk}
                onChange={(e) => setRewardToRisk(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sim-risk">Risk per Trade (%)</Label>
              <Input
                id="sim-risk"
                type="number"
                min="0.2"
                max="5"
                step="0.05"
                value={riskPerTradePct}
                onChange={(e) => setRiskPerTradePct(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="sim-tpd">Trades / Day</Label>
                <Input
                  id="sim-tpd"
                  type="number"
                  min="1"
                  max="15"
                  value={tradesPerDay}
                  onChange={(e) => setTradesPerDay(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sim-n">Horizon Trades</Label>
                <Input
                  id="sim-n"
                  type="number"
                  min="15"
                  max="150"
                  step="5"
                  value={plannedTrades}
                  onChange={(e) => setPlannedTrades(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3 text-xs">
              <div>
                <div className="font-medium text-foreground">Trailing Peak Drawdown</div>
                <div className="text-[11px] text-muted-foreground">
                  {useTrailingDd ? "On (follows your highest equity)" : "Off (fixed static floor)"}
                </div>
              </div>
              <Switch
                checked={useTrailingDd}
                onCheckedChange={setUseTrailingDd}
                aria-label="Toggle trailing versus static drawdown"
              />
            </div>

            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <div className="flex items-center justify-between font-medium text-foreground">
                <span>Prop Breach Risk Rating</span>
                <Badge
                  variant={
                    mc.breachRiskRating === "high"
                      ? "destructive"
                      : mc.breachRiskRating === "moderate"
                        ? "secondary"
                        : "default"
                  }
                >
                  {mc.breachRiskRating.toUpperCase()}
                </Badge>
              </div>
              <p className="mt-1.5 text-muted-foreground">
                {mc.breachRiskRating === "low"
                  ? "Healthy drawdown buffer across 500 stochastic paths."
                  : mc.breachRiskRating === "moderate"
                    ? "Trimming risk to 0.50%–0.75% meaningfully lowers tail breach probability."
                    : "Elevated breach probability! Reduce risk per trade or tighten loss clustering."}
              </p>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setWinRatePct("54");
                  setRewardToRisk("2.2");
                  setRiskPerTradePct("0.5");
                }}
              >
                Conservative 0.5%
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setWinRatePct("48");
                  setRewardToRisk("2.5");
                  setRiskPerTradePct("1.0");
                }}
              >
                Balanced 1.0%
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setWinRatePct("42");
                  setRewardToRisk("1.8");
                  setRiskPerTradePct("2.0");
                }}
              >
                Aggressive 2.0%
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">
              Monte Carlo Equity Fan (500 Deterministic Runs)
            </CardTitle>
            <CardDescription>
              p10 / p50 median / p90 percentile envelope across {plannedTrades} trades ({useTrailingDd ? "Trailing" : "Static"} DD)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <MonteCarloFanChart
              series={mc.fanSeries}
              targetEquity={mc.targetEquity}
              floorEquity={mc.staticFloorEquity}
              startingBalance={active.startingBalance}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border/80 bg-card p-3">
                <div className="text-xs font-medium text-muted-foreground">p90 Upper Band</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUsd(finalPoint?.p90 ?? active.startingBalance)}
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-card p-3">
                <div className="text-xs font-medium text-muted-foreground">p50 Median Outcome</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                  {formatUsd(finalPoint?.p50 ?? active.startingBalance)}
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-card p-3">
                <div className="text-xs font-medium text-muted-foreground">p10 Adverse Tail</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {formatUsd(finalPoint?.p10 ?? active.startingBalance)}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Recommended workflow: size every trade at or below{" "}
                <strong className="text-foreground">0.75%</strong> risk in{" "}
                <Link
                  href={`/risk-calculator?riskPct=${encodeURIComponent(riskPerTradePct)}`}
                  className="font-medium text-primary underline"
                >
                  Risk Calculator
                </Link>{" "}
                to stay well inside {active.maxDailyLossPct}% daily drawdown limits.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 2-Step Combined Pass Odds + Drawdown Recovery Math Table */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">2-Step Combined Pass Odds</CardTitle>
            <CardDescription>
              Compounded probability of passing Phase 1 (+8%) AND Phase 2 (+5%)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="text-muted-foreground">Phase 1 (+8% target)</span>
              <span className="font-mono font-semibold text-foreground">{twoStepOdds.p1Pct}%</span>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="text-muted-foreground">Phase 2 (+5% target)</span>
              <span className="font-mono font-semibold text-foreground">{twoStepOdds.p2Pct}%</span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-primary/40 bg-primary/5 p-3">
              <span className="font-semibold text-foreground">Combined Funded Odds</span>
              <span className="font-mono text-base font-bold text-primary">
                {twoStepOdds.combinedPct}%
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Drawdown Recovery Math Table</CardTitle>
            <CardDescription>
              Asymmetric gain required to recover back to breakeven — and estimated trades needed at
              your simulated expectancy ({mc.expectancyR >= 0 ? "+" : ""}
              {mc.expectancyR}R @ {riskPerTradePct}% risk)
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Drawdown Depth</TableHead>
                  <TableHead className="text-right">Dollar Loss</TableHead>
                  <TableHead className="text-right">Gain Needed to Recover</TableHead>
                  <TableHead className="text-right">Est. Recovery Trades</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs font-mono">
                {RECOVERY_LEVELS.map((ddPct) => {
                  const gainNeededPct = (ddPct / (100 - ddPct)) * 100;
                  const lossUsd = (active.startingBalance * ddPct) / 100;
                  const expPctPerTrade = mc.expectancyR * (Number(riskPerTradePct) || 0.75);
                  const tradesToRecover =
                    expPctPerTrade > 0 ? Math.ceil(gainNeededPct / expPctPerTrade) : null;
                  const exceedsMax = ddPct >= active.maxDrawdownPct;
                  return (
                    <TableRow
                      key={ddPct}
                      className={exceedsMax ? "bg-destructive/[0.04]" : undefined}
                    >
                      <TableCell className="font-semibold">
                        -{ddPct}%
                        {exceedsMax ? (
                          <Badge variant="destructive" className="ml-2 text-[10px] font-sans">
                            Breach Zone
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right text-destructive">
                        -{formatUsd(lossUsd)}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-foreground">
                        +{gainNeededPct.toFixed(2)}%
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {tradesToRecover !== null ? `~${tradesToRecover} trades` : "N/A (≤0R)"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
