"use client";

/**
 * Interactive "What-If" Drawdown Stress-Tester
 *
 * Compares Static vs. EOD Trailing vs. Intraday Equity Trailing side-by-side
 * on editable daily PnL + intraday swing trajectories, with 3 one-click
 * scenario presets and a multi-line SVG equity-vs-floor chart.
 */

import { useMemo, useState } from "react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import {
  stressTestDrawdownModels,
  type DrawdownModelKey,
  type DrawdownVerdict,
  type StressTestDayInput,
} from "@/lib/challenges/rule-simulation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Activity, AlertTriangle, CheckCircle2, Plus, Sparkles, Trash2, TrendingDown } from "lucide-react";

export interface DrawdownStressTesterProps {
  initialStartingBalance?: number;
  initialDailyLossPct?: number;
  initialMaxDrawdownPct?: number;
  initialProfitTargetPct?: number;
  compact?: boolean;
  className?: string;
}

interface ScenarioPreset {
  id: string;
  label: string;
  description: string;
  days: StressTestDayInput[];
}

const PRESETS: ScenarioPreset[] = [
  {
    id: "early-win-pullback",
    label: "Early Win + Pullback",
    description: "Strong start (+6% realized) followed by a -8% multi-day pullback — exposes EOD & Intraday trailing floors.",
    days: [
      { day: 1, realizedPnl: 3400, intradayPeakDelta: 4100, intradayTroughDelta: -600 },
      { day: 2, realizedPnl: 2800, intradayPeakDelta: 3300, intradayTroughDelta: -500 },
      { day: 3, realizedPnl: -3600, intradayPeakDelta: 800, intradayTroughDelta: -4100 },
      { day: 4, realizedPnl: -3900, intradayPeakDelta: 500, intradayTroughDelta: -4300 },
      { day: 5, realizedPnl: -2900, intradayPeakDelta: 400, intradayTroughDelta: -3600 },
      { day: 6, realizedPnl: 2400, intradayPeakDelta: 2900, intradayTroughDelta: -400 },
    ],
  },
  {
    id: "intraday-spike-trap",
    label: "Intraday Spike Trap",
    description: "Massive unrealized +$7.5K spike on Day 2 reverses to -$2.8K close — breaches Intraday Trailing while Static & EOD survive.",
    days: [
      { day: 1, realizedPnl: 2200, intradayPeakDelta: 2600, intradayTroughDelta: -400 },
      { day: 2, realizedPnl: -2800, intradayPeakDelta: 7500, intradayTroughDelta: -3200 },
      { day: 3, realizedPnl: 3100, intradayPeakDelta: 3500, intradayTroughDelta: -500 },
      { day: 4, realizedPnl: 3800, intradayPeakDelta: 4200, intradayTroughDelta: -300 },
      { day: 5, realizedPnl: 4100, intradayPeakDelta: 4500, intradayTroughDelta: -200 },
    ],
  },
  {
    id: "volatile-recovery",
    label: "Volatile Recovery",
    description: "Choppy drawdown into Day 3 followed by disciplined recovery to hit the +10% profit target.",
    days: [
      { day: 1, realizedPnl: -2600, intradayPeakDelta: 600, intradayTroughDelta: -3100 },
      { day: 2, realizedPnl: -2400, intradayPeakDelta: 900, intradayTroughDelta: -2900 },
      { day: 3, realizedPnl: 3500, intradayPeakDelta: 4200, intradayTroughDelta: -800 },
      { day: 4, realizedPnl: 4200, intradayPeakDelta: 4700, intradayTroughDelta: -500 },
      { day: 5, realizedPnl: 3900, intradayPeakDelta: 4400, intradayTroughDelta: -400 },
      { day: 6, realizedPnl: 3800, intradayPeakDelta: 4100, intradayTroughDelta: -200 },
    ],
  },
];

function verdictMeta(v: DrawdownVerdict): {
  label: string;
  badgeClass: string;
  icon: typeof CheckCircle2;
} {
  switch (v) {
    case "PASS":
      return {
        label: "PASS",
        badgeClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
        icon: CheckCircle2,
      };
    case "BREACHED_DAILY":
      return {
        label: "BREACHED DAILY",
        badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
        icon: AlertTriangle,
      };
    case "BREACHED_MAX":
      return {
        label: "BREACHED MAX DD",
        badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
        icon: TrendingDown,
      };
    default:
      return {
        label: "IN PROGRESS",
        badgeClass: "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300",
        icon: Activity,
      };
  }
}

export function DrawdownStressTester({
  initialStartingBalance = 100_000,
  initialDailyLossPct = 5,
  initialMaxDrawdownPct = 10,
  initialProfitTargetPct = 10,
  compact = false,
  className,
}: DrawdownStressTesterProps) {
  const [startingBalance, setStartingBalance] = useState(initialStartingBalance);
  const [dailyLossLimitPct, setDailyLossLimitPct] = useState(initialDailyLossPct);
  const [maxDrawdownPct, setMaxDrawdownPct] = useState(initialMaxDrawdownPct);
  const [profitTargetPct, setProfitTargetPct] = useState(initialProfitTargetPct);
  const [activePreset, setActivePreset] = useState<string>("intraday-spike-trap");
  const [days, setDays] = useState<StressTestDayInput[]>(() => PRESETS[1].days);

  const result = useMemo(
    () =>
      stressTestDrawdownModels({
        startingBalance,
        dailyLossLimitPct,
        maxDrawdownPct,
        profitTargetPct,
        days,
      }),
    [startingBalance, dailyLossLimitPct, maxDrawdownPct, profitTargetPct, days],
  );

  const applyPreset = (preset: ScenarioPreset) => {
    const scale = startingBalance / 100_000;
    setActivePreset(preset.id);
    setDays(
      preset.days.map((d) => ({
        ...d,
        realizedPnl: Math.round(d.realizedPnl * scale),
        intradayPeakDelta: Math.round(d.intradayPeakDelta * scale),
        intradayTroughDelta: Math.round(d.intradayTroughDelta * scale),
      })),
    );
  };

  const updateDay = (index: number, patch: Partial<StressTestDayInput>) => {
    setActivePreset("custom");
    setDays((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const addDay = () => {
    setActivePreset("custom");
    setDays((prev) => [
      ...prev,
      {
        day: prev.length + 1,
        realizedPnl: Math.round(startingBalance * 0.015),
        intradayPeakDelta: Math.round(startingBalance * 0.022),
        intradayTroughDelta: Math.round(-startingBalance * 0.006),
      },
    ]);
  };

  const removeDay = (index: number) => {
    if (days.length <= 1) return;
    setActivePreset("custom");
    setDays((prev) =>
      prev.filter((_, i) => i !== index).map((row, idx) => ({ ...row, day: idx + 1 })),
    );
  };

  const modelKeys: DrawdownModelKey[] = ["static", "eod_trailing", "intraday_trailing"];

  return (
    <section
      className={cn(
        "rounded-xl border border-border/80 bg-card p-4 shadow-sm sm:p-5 space-y-5",
        className,
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground sm:text-base">
              Interactive &ldquo;What-If&rdquo; Drawdown Stress-Tester
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Simulate identical daily P&amp;L and intraday equity swings across Static, EOD Trailing,
            and Intraday Equity Trailing rules before publishing.
          </p>
        </div>

        {/* One-click presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map((p) => (
            <Button
              key={p.id}
              type="button"
              size="sm"
              variant={activePreset === p.id ? "default" : "outline"}
              className="h-7 px-2.5 text-[11px]"
              onClick={() => applyPreset(p)}
              title={p.description}
            >
              {p.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Rule parameter inputs */}
      <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/25 p-3 sm:grid-cols-4">
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">Starting Balance ($)</Label>
          <Input
            type="number"
            min={5000}
            step={5000}
            value={startingBalance}
            onChange={(e) => setStartingBalance(Math.max(1000, Number(e.target.value) || 0))}
            className="h-8 text-xs font-mono"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">Daily Loss Limit (%)</Label>
          <Input
            type="number"
            min={1}
            max={25}
            step={0.5}
            value={dailyLossLimitPct}
            onChange={(e) => setDailyLossLimitPct(Math.max(0.5, Number(e.target.value) || 0))}
            className="h-8 text-xs font-mono"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">Max Drawdown (%)</Label>
          <Input
            type="number"
            min={1}
            max={50}
            step={0.5}
            value={maxDrawdownPct}
            onChange={(e) => setMaxDrawdownPct(Math.max(0.5, Number(e.target.value) || 0))}
            className="h-8 text-xs font-mono"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">Profit Target (%)</Label>
          <Input
            type="number"
            min={1}
            max={50}
            step={0.5}
            value={profitTargetPct}
            onChange={(e) => setProfitTargetPct(Math.max(0.5, Number(e.target.value) || 0))}
            className="h-8 text-xs font-mono"
          />
        </div>
      </div>

      {/* Side-by-side comparison cards for all 3 models */}
      <div className="grid gap-3 md:grid-cols-3">
        {modelKeys.map((key) => {
          const outcome = result.models[key];
          const meta = verdictMeta(outcome.verdict);
          const Icon = meta.icon;
          return (
            <div
              key={key}
              className="flex flex-col justify-between rounded-xl border bg-background p-3.5 shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">{outcome.label}</span>
                  <Badge variant="outline" className={cn("gap-1 text-[10px] font-bold", meta.badgeClass)}>
                    <Icon className="h-3 w-3" />
                    {meta.label}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                  {outcome.description}
                </p>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-2.5 text-[11px]">
                <div>
                  <span className="text-muted-foreground">Watermark</span>
                  <p className="font-mono font-semibold text-foreground">
                    {formatCurrencyValue(outcome.finalWatermark, "USD")}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Breach Floor</span>
                  <p className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                    {formatCurrencyValue(outcome.finalMaxFloor, "USD")}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Final Equity</span>
                  <p className="font-mono font-semibold text-foreground">
                    {formatCurrencyValue(outcome.finalBalance, "USD")}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Min Headroom</span>
                  <p
                    className={cn(
                      "font-mono font-semibold",
                      outcome.minHeadroomUsd <= 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-emerald-600 dark:text-emerald-400",
                    )}
                  >
                    {outcome.minHeadroomUsd >= 0 ? "+" : ""}
                    {formatCurrencyValue(outcome.minHeadroomUsd, "USD")}
                  </p>
                </div>
              </div>

              {outcome.breachReason ? (
                <p className="mt-2.5 rounded-md bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                  {outcome.breachReason}
                </p>
              ) : outcome.passDay ? (
                <p className="mt-2.5 rounded-md bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Passed on Day {outcome.passDay} — target{" "}
                  {formatCurrencyValue(outcome.targetEquity, "USD")} reached cleanly.
                </p>
              ) : (
                <p className="mt-2.5 rounded-md bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                  Surviving all {days.length} day(s) —{" "}
                  {formatCurrencyValue(
                    Math.max(0, outcome.targetEquity - outcome.finalBalance),
                    "USD",
                  )}{" "}
                  remaining to target.
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Multi-line SVG Equity vs Floor Chart */}
      <div className="rounded-xl border bg-background p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">
            Equity Trajectory vs. Drawdown Breach Floors
          </span>
          <div className="flex flex-wrap items-center gap-3 text-[10px] font-medium text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-600" /> EOD Equity
            </span>
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-3 bg-slate-500" /> Static Floor
            </span>
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-3 bg-amber-500" /> EOD Trailing Floor
            </span>
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-3 bg-rose-600" /> Intraday Trailing Floor
            </span>
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-3 border-t border-dashed border-emerald-500" /> Profit Target
            </span>
          </div>
        </div>
        <StressTestChart
          startingBalance={result.startingBalance}
          targetEquity={result.targetEquity}
          staticPts={result.models.static.trajectory}
          eodPts={result.models.eod_trailing.trajectory}
          intraPts={result.models.intraday_trailing.trajectory}
          height={compact ? 170 : 210}
        />
      </div>

      {/* Editable daily PnL + intraday swings table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">
            Session-by-Session P&amp;L &amp; Intraday Swing Schedule ({days.length} days)
          </span>
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2.5 text-xs" onClick={addDay}>
            <Plus className="h-3.5 w-3.5" /> Add Day
          </Button>
        </div>

        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Day</th>
                <th className="px-3 py-2">Realized P&amp;L ($)</th>
                <th className="px-3 py-2">Intraday Peak Delta ($)</th>
                <th className="px-3 py-2">Intraday Trough Delta ($)</th>
                <th className="px-3 py-2 text-right">End Balance</th>
                <th className="px-3 py-2 text-right">Intraday Floor</th>
                <th className="w-10 px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {days.map((row, idx) => {
                const intraPt = result.models.intraday_trailing.trajectory[idx];
                return (
                  <tr key={row.day} className={intraPt?.breached ? "bg-rose-500/5" : undefined}>
                    <td className="px-3 py-2 font-mono font-semibold text-foreground">
                      D{row.day}
                    </td>
                    <td className="px-3 py-1.5">
                      <Input
                        type="number"
                        step={100}
                        aria-label={`Day ${row.day} realized PnL`}
                        value={row.realizedPnl}
                        onChange={(e) => updateDay(idx, { realizedPnl: Number(e.target.value) || 0 })}
                        className="h-7 w-28 font-mono text-xs"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <Input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`Day ${row.day} intraday peak delta`}
                        value={row.intradayPeakDelta}
                        onChange={(e) =>
                          updateDay(idx, { intradayPeakDelta: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="h-7 w-28 font-mono text-xs"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <Input
                        type="number"
                        max={0}
                        step={100}
                        aria-label={`Day ${row.day} intraday trough delta`}
                        value={row.intradayTroughDelta}
                        onChange={(e) =>
                          updateDay(idx, { intradayTroughDelta: Math.min(0, Number(e.target.value) || 0) })
                        }
                        className="h-7 w-28 font-mono text-xs"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-medium text-foreground">
                      {intraPt ? formatCurrencyValue(intraPt.endBalance, "USD") : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-rose-600 dark:text-rose-400">
                      {intraPt ? formatCurrencyValue(intraPt.maxFloor, "USD") : "—"}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={days.length <= 1}
                        aria-label={`Remove Day ${row.day}`}
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        onClick={() => removeDay(idx)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function StressTestChart({
  startingBalance,
  targetEquity,
  staticPts,
  eodPts,
  intraPts,
  height,
}: {
  startingBalance: number;
  targetEquity: number;
  staticPts: ReturnType<typeof stressTestDrawdownModels>["models"]["static"]["trajectory"];
  eodPts: ReturnType<typeof stressTestDrawdownModels>["models"]["eod_trailing"]["trajectory"];
  intraPts: ReturnType<typeof stressTestDrawdownModels>["models"]["intraday_trailing"]["trajectory"];
  height: number;
}) {
  const width = 680;
  const padL = 64;
  const padR = 16;
  const padT = 16;
  const padB = 26;

  const equitySeries = [startingBalance, ...staticPts.map((p) => p.endBalance)];
  const staticFloorSeries = [
    staticPts[0]?.maxFloor ?? startingBalance * 0.9,
    ...staticPts.map((p) => p.maxFloor),
  ];
  const eodFloorSeries = [
    eodPts[0]?.maxFloor ?? startingBalance * 0.9,
    ...eodPts.map((p) => p.maxFloor),
  ];
  const intraFloorSeries = [
    intraPts[0]?.maxFloor ?? startingBalance * 0.9,
    ...intraPts.map((p) => p.maxFloor),
  ];
  const troughSeries = [startingBalance, ...intraPts.map((p) => p.intradayTroughEquity)];

  const allVals = [
    targetEquity,
    ...equitySeries,
    ...staticFloorSeries,
    ...eodFloorSeries,
    ...intraFloorSeries,
    ...troughSeries,
  ];
  const minV = Math.min(...allVals) * 0.992;
  const maxV = Math.max(...allVals) * 1.008;
  const span = Math.max(1, maxV - minV);
  const count = Math.max(2, equitySeries.length);

  const xOf = (idx: number) => padL + (idx / (count - 1)) * (width - padL - padR);
  const yOf = (val: number) => padT + (1 - (val - minV) / span) * (height - padT - padB);

  const toPath = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`).join(" ");

  const ticks = [maxV, (maxV + minV) / 2, minV];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible"
      style={{ height }}
      role="img"
      aria-label="Equity trajectory versus static, EOD trailing, and intraday trailing drawdown floors"
    >
      {/* Grid lines */}
      {ticks.map((t, i) => (
        <g key={i}>
          <line
            x1={padL}
            x2={width - padR}
            y1={yOf(t)}
            y2={yOf(t)}
            stroke="currentColor"
            strokeOpacity={0.12}
            strokeDasharray="3 3"
          />
          <text
            x={padL - 8}
            y={yOf(t) + 3}
            textAnchor="end"
            fontSize="10"
            fill="currentColor"
            opacity={0.6}
          >
            ${Math.round(t / 1000)}k
          </text>
        </g>
      ))}

      {/* Profit Target line */}
      <line
        x1={padL}
        x2={width - padR}
        y1={yOf(targetEquity)}
        y2={yOf(targetEquity)}
        stroke="#10b981"
        strokeWidth="1.5"
        strokeDasharray="5 4"
      />

      {/* Static floor */}
      <path d={toPath(staticFloorSeries)} fill="none" stroke="#64748b" strokeWidth="1.75" />
      {/* EOD Trailing floor */}
      <path d={toPath(eodFloorSeries)} fill="none" stroke="#f59e0b" strokeWidth="2" />
      {/* Intraday Trailing floor */}
      <path d={toPath(intraFloorSeries)} fill="none" stroke="#e11d48" strokeWidth="2" strokeDasharray="4 2" />

      {/* Intraday trough whiskers */}
      {intraPts.map((pt, i) => (
        <line
          key={`w-${pt.day}`}
          x1={xOf(i + 1)}
          x2={xOf(i + 1)}
          y1={yOf(pt.intradayPeakEquity)}
          y2={yOf(pt.intradayTroughEquity)}
          stroke="#94a3b8"
          strokeOpacity={0.45}
          strokeWidth="2"
        />
      ))}

      {/* Main EOD Equity curve */}
      <path d={toPath(equitySeries)} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" />

      {/* Dots & X-axis labels */}
      {equitySeries.map((val, i) => {
        const breachedIntra = i > 0 && intraPts[i - 1]?.breached;
        return (
          <g key={`pt-${i}`}>
            <circle
              cx={xOf(i)}
              cy={yOf(val)}
              r={breachedIntra ? 4.5 : 3.2}
              fill={breachedIntra ? "#e11d48" : "#059669"}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
            <text
              x={xOf(i)}
              y={height - 6}
              textAnchor="middle"
              fontSize="10"
              fill="currentColor"
              opacity={0.6}
            >
              {i === 0 ? "Start" : `D${i}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
