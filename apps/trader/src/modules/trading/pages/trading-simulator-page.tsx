"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Calculator,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { simulateChallengeTrajectory } from "@pfaas/platform-core";
import { AreaSeries } from "@pfaas/ui/platform-charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AccountContextBar,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";
import { getActiveAccount, useTraderStore } from "@/lib/trader-store";

export function TradingSimulatorPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);

  const [winRatePct, setWinRatePct] = useState("52");
  const [rewardToRisk, setRewardToRisk] = useState("2.0");
  const [riskPerTradePct, setRiskPerTradePct] = useState("0.75");
  const [tradesPerDay, setTradesPerDay] = useState("2");
  const [plannedTrades, setPlannedTrades] = useState("40");

  const effectiveTargetPct = active.profitTargetPct > 0 ? active.profitTargetPct : 8;

  const sim = useMemo(
    () =>
      simulateChallengeTrajectory({
        accountSizeUsd: active.startingBalance,
        winRatePct: Number(winRatePct) || 50,
        rewardToRisk: Number(rewardToRisk) || 2,
        riskPerTradePct: Number(riskPerTradePct) || 0.75,
        profitTargetPct: effectiveTargetPct,
        maxDrawdownPct: active.maxDrawdownPct,
        maxDailyLossPct: active.maxDailyLossPct,
        tradesPerDay: Number(tradesPerDay) || 2,
        plannedTrades: Number(plannedTrades) || 40,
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
      winRatePct,
    ],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Challenge & Risk-of-Ruin Simulator"
        description="Stress-test your win rate, reward-to-risk ratio, and risk per trade against daily and max drawdown prop guardrails before deploying capital."
        actions={
          <div className="flex flex-wrap gap-2">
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Estimated Pass Odds"
          value={`${sim.passProbabilityPct}%`}
          hint={`+${effectiveTargetPct}% target vs ${active.maxDrawdownPct}% max DD`}
          tone={sim.passProbabilityPct >= 65 ? "positive" : sim.passProbabilityPct >= 40 ? "warning" : "danger"}
          icon={<Target className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Expectancy / Trade"
          value={`${sim.expectancyR >= 0 ? "+" : ""}${sim.expectancyR}R`}
          hint={
            sim.expectedTradesToTarget
              ? `~${sim.expectedTradesToTarget} trades (~${sim.expectedTradingDays} days) to target`
              : "Negative expectancy — adjust WR or R:R"
          }
          tone={sim.expectancyR > 0 ? "positive" : "danger"}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Daily Loss Streak Cap"
          value={`${sim.maxLossStreakBeforeDailyStop} losses`}
          hint={`At ${riskPerTradePct}% risk vs ${active.maxDailyLossPct}% daily limit`}
          tone={sim.maxLossStreakBeforeDailyStop <= 2 ? "danger" : "default"}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <KpiMetricCard
          label={`Projected Equity (${plannedTrades}T)`}
          value={formatUsd(sim.projectedFinalEquity)}
          hint={`${sim.maxLossStreakBeforeMaxDd} consecutive losses to max drawdown`}
          tone={sim.projectedFinalEquity >= active.startingBalance ? "positive" : "danger"}
          icon={<Sparkles className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Strategy Assumptions</CardTitle>
            <CardDescription>
              Calibrated to {active.id} ({formatUsd(active.startingBalance)}) rules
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
                <Label htmlFor="sim-n">Sample Trades</Label>
                <Input
                  id="sim-n"
                  type="number"
                  min="10"
                  max="100"
                  step="5"
                  value={plannedTrades}
                  onChange={(e) => setPlannedTrades(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <div className="flex items-center justify-between font-medium text-foreground">
                <span>Prop Breach Risk Rating</span>
                <Badge
                  variant={
                    sim.breachRiskRating === "high"
                      ? "destructive"
                      : sim.breachRiskRating === "moderate"
                        ? "secondary"
                        : "default"
                  }
                >
                  {sim.breachRiskRating.toUpperCase()}
                </Badge>
              </div>
              <p className="mt-1.5 text-muted-foreground">
                {sim.breachRiskRating === "low"
                  ? "Healthy drawdown buffer. Even an adverse 4-loss streak preserves daily headroom."
                  : sim.breachRiskRating === "moderate"
                    ? "Trimming risk to 0.50%–0.75% reduces daily breach risk during choppy sessions."
                    : "Dangerous sizing relative to daily loss limit. Lower risk per trade immediately."}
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
            <CardTitle className="text-base">Expected Equity Trajectory</CardTitle>
            <CardDescription>
              Mean expected equity curve across {plannedTrades} trades under current sizing
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <AreaSeries
              data={sim.series.map((p) => ({
                trade: `T${p.trade}`,
                expectedEquity: p.expectedEquity,
              }))}
              xKey="trade"
              yKey="expectedEquity"
              color="#4a7c59"
              height={280}
              formatValue={(v) => `$${Number(v).toLocaleString()}`}
              label="Simulated expected equity curve"
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border/80 bg-card p-3">
                <div className="text-xs font-medium text-muted-foreground">
                  Optimistic Band
                </div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUsd(sim.series[sim.series.length - 1]?.optimisticEquity ?? active.startingBalance)}
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-card p-3">
                <div className="text-xs font-medium text-muted-foreground">
                  Expected Mean
                </div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                  {formatUsd(sim.projectedFinalEquity)}
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-card p-3">
                <div className="text-xs font-medium text-muted-foreground">
                  Adverse Stress Band
                </div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {formatUsd(sim.series[sim.series.length - 1]?.conservativeEquity ?? active.startingBalance)}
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
    </div>
  );
}
