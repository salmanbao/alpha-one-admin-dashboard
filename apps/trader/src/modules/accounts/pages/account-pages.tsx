"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Eye,
  KeyRound,
  Layers,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  DEFAULT_SCALING_TIERS,
  computeDrawdownHeadroom,
  evaluatePhasePromotion,
  resolveScalingMilestone,
  summarizeTradePerformance,
} from "@pfaas/platform-core";
import { AreaSeries } from "@pfaas/ui/platform-charts";
import { Badge } from "@/components/ui/badge";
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
  claimScalingUpgrade,
  getActiveAccount,
  promoteEvaluationAccount,
  resetBreachedAccount,
  setActiveAccountId,
  useTraderStore,
} from "@/lib/trader-store";
import {
  AccountContextBar,
  AccountPhaseBadge,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";

export function MyAccountsPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);

  const totalFundedCapital = store.accounts
    .filter((a) => a.phase === "funded")
    .reduce((sum, a) => sum + a.startingBalance, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Trading Accounts"
        description="Manage funded portfolios, active evaluations, credentials, and historical breached accounts."
        actions={
          <Button asChild>
            <Link href="/marketplace">New Challenge</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Active Accounts"
          value={String(store.accounts.filter((a) => a.status === "active").length)}
          hint={`${store.accounts.length} total accounts on profile`}
          icon={<Layers className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Funded Allocation"
          value={formatUsd(totalFundedCapital)}
          hint="Combined live funded buying power"
          tone="positive"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Lifetime Payouts"
          value={formatUsd(store.accounts.reduce((s, a) => s + a.totalWithdrawnUsd, 0))}
          hint={`${store.payouts.length} payout records`}
          tone="positive"
          icon={<Award className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {store.accounts.map((acc) => {
          const dd = computeDrawdownHeadroom({
            startingBalance: acc.startingBalance,
            balance: acc.balance,
            equity: acc.equity,
            dailyStartEquity: acc.dailyStartEquity,
            maxDailyLossPct: acc.maxDailyLossPct,
            maxDrawdownPct: acc.maxDrawdownPct,
            profitTargetPct: acc.profitTargetPct,
            trailingDrawdown: acc.trailingDrawdown,
            highWaterMarkEquity: acc.highWaterMarkEquity,
          });
          const returnPct = Number(
            (((acc.equity - acc.startingBalance) / acc.startingBalance) * 100).toFixed(2),
          );
          return (
            <Card key={acc.id} className={acc.id === active.id ? "border-primary ring-1 ring-primary/40" : ""}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-base">{acc.label}</CardTitle>
                    {acc.id === active.id ? (
                      <span className="text-xs font-semibold text-primary">Selected</span>
                    ) : null}
                  </div>
                  <CardDescription className="font-mono text-xs">
                    {acc.id} · {acc.platform} · {acc.server}
                  </CardDescription>
                </div>
                <AccountPhaseBadge phase={acc.phase} />
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-3 rounded-lg bg-muted/40 p-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">Equity</div>
                    <div className="font-mono font-semibold tabular-nums">{formatUsd(acc.equity)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Return</div>
                    <div
                      className={`font-mono font-semibold tabular-nums ${
                        returnPct >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {returnPct >= 0 ? "+" : ""}
                      {returnPct}%
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Daily Buffer</div>
                    <div className="font-mono font-semibold tabular-nums">{formatUsd(dd.dailyBufferUsd)}</div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Max Drawdown Utilization</span>
                    <span className="font-mono tabular-nums">{dd.maxUsedPct}%</span>
                  </div>
                  <Progress value={dd.maxUsedPct} className="h-1.5" />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button variant="outline" size="sm" onClick={() => setActiveAccountId(acc.id)}>
                    {acc.id === active.id ? "Selected in Workspace" : "Set Active"}
                  </Button>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/trading-credentials?id=${acc.id}`}>
                        <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                        Credentials
                      </Link>
                    </Button>
                    <Button size="sm" asChild>
                      <Link href={`/account-detail?id=${acc.id}`}>
                        <Eye className="mr-1.5 h-3.5 w-3.5" />
                        Inspect
                      </Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function AccountDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const requestedId = params.get("id");
  const account =
    store.accounts.find((a) => a.id === requestedId) ?? getActiveAccount(store);
  const trades = store.closedTrades.filter((t) => t.accountId === account.id);
  const perf = summarizeTradePerformance(trades);
  const dd = computeDrawdownHeadroom({
    startingBalance: account.startingBalance,
    balance: account.balance,
    equity: account.equity,
    dailyStartEquity: account.dailyStartEquity,
    maxDailyLossPct: account.maxDailyLossPct,
    maxDrawdownPct: account.maxDrawdownPct,
    profitTargetPct: account.profitTargetPct,
    trailingDrawdown: account.trailingDrawdown,
    highWaterMarkEquity: account.highWaterMarkEquity,
  });

  const handleResetBreached = () => {
    const refreshed = resetBreachedAccount(account.id);
    if (refreshed) {
      toast({
        title: `Account ${refreshed.id} reset to Phase 1`,
        description: `Balance restored to ${formatUsd(refreshed.startingBalance)}.`,
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${account.label} (${account.id})`}
        description={`${account.programName} · ${account.platform} (${account.server})`}
        badge={<AccountPhaseBadge phase={account.phase} />}
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/trading-credentials?id=${account.id}`}>Credentials</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/objectives">View Objectives</Link>
            </Button>
          </>
        }
      />

      {account.status === "breached" ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div>
                <div className="font-semibold text-destructive">Account Breached</div>
                <p className="text-xs text-muted-foreground">
                  {account.breachReason ?? "Drawdown guardrail threshold crossed during live trading."}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link href="/account-breach">Full Incident Report</Link>
              </Button>
              <Button size="sm" onClick={handleResetBreached}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset Account (Demo)
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard label="Current Balance" value={formatUsd(account.balance)} hint={`Login #${account.loginId}`} />
        <KpiMetricCard label="Live Equity" value={formatUsd(account.equity)} hint={`HWM ${formatUsd(account.highWaterMarkEquity)}`} tone="positive" />
        <KpiMetricCard label="Daily Equity Floor" value={formatUsd(dd.dailyFloorEquity)} hint={`${formatUsd(dd.dailyBufferUsd)} remaining today`} />
        <KpiMetricCard label="Max Loss Floor" value={formatUsd(dd.maxFloorEquity)} hint={`${formatUsd(dd.maxBufferUsd)} headroom`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Equity Trajectory</CardTitle>
            <CardDescription>Daily account valuation curve</CardDescription>
          </CardHeader>
          <CardContent>
            <AreaSeries
              data={account.equitySeries}
              xKey="day"
              yKey="equity"
              color="#4a7c59"
              height={240}
              formatValue={(v) => `$${Number(v).toLocaleString()}`}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account Parameters</CardTitle>
            <CardDescription>Risk &amp; statistical snapshot</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Profit Split</span>
              <span className="font-mono font-semibold">{account.profitSplitPct}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Leverage</span>
              <span className="font-mono font-semibold">1:{account.leverage}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Trading Days</span>
              <span className="font-mono font-semibold tabular-nums">
                {account.tradingDaysCompleted} / {account.minTradingDays}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Closed Trades</span>
              <span className="font-mono font-semibold tabular-nums">{perf.totalTrades}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Win Rate / PF</span>
              <span className="font-mono font-semibold tabular-nums">
                {perf.winRatePct}% · {perf.profitFactor}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Expectancy</span>
              <span className="font-mono font-semibold tabular-nums">{formatUsd(perf.expectancyUsd, true)}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ObjectivesPage() {
  const store = useTraderStore();
  const router = useRouter();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const openPosCount = store.positions.filter((p) => p.accountId === active.id).length;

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

  const promo = evaluatePhasePromotion({
    phase: active.phase,
    status: active.status,
    startingBalance: active.startingBalance,
    balance: active.balance,
    equity: active.equity,
    profitTargetPct: active.profitTargetPct,
    tradingDaysCompleted: active.tradingDaysCompleted,
    minTradingDays: active.minTradingDays,
    openPositionsCount: openPosCount,
  });

  const rows = [
    {
      objective: `Minimum Trading Days (${active.minTradingDays} days)`,
      required: `${active.minTradingDays} days`,
      current: `${active.tradingDaysCompleted} days`,
      passed: active.tradingDaysCompleted >= active.minTradingDays,
    },
    {
      objective: `Max Daily Loss (${active.maxDailyLossPct}%)`,
      required: `>= ${formatUsd(dd.dailyFloorEquity)}`,
      current: `${formatUsd(active.equity)} (${dd.dailyUsedPct}% used)`,
      passed: dd.dailyBufferUsd > 0,
    },
    {
      objective: `Max Overall Drawdown (${active.maxDrawdownPct}% ${active.trailingDrawdown ? "Trailing" : "Static"})`,
      required: `>= ${formatUsd(dd.maxFloorEquity)}`,
      current: `${formatUsd(active.equity)} (${dd.maxUsedPct}% used)`,
      passed: dd.maxBufferUsd > 0,
    },
    {
      objective:
        active.profitTargetPct > 0
          ? `Profit Target (+${active.profitTargetPct}%)`
          : "Profit Split Eligibility",
      required:
        active.profitTargetPct > 0
          ? formatUsd(active.startingBalance + dd.profitTargetUsd)
          : "Positive net profit",
      current: formatUsd(active.equity),
      passed:
        active.profitTargetPct > 0
          ? dd.profitProgressPct >= 100
          : active.balance > active.startingBalance,
    },
  ];

  const handlePromote = (simulatePass = false) => {
    const res = promoteEvaluationAccount(active.id, { simulatePass });
    if (!res.ok) {
      toast({ title: "Promotion blocked", description: res.message, variant: "destructive" });
      return;
    }
    toast({
      title: res.nextPhase === "funded" ? "Account Funded!" : "Advanced to Phase 2",
      description: `Certificate ${res.certificateId} generated for ${active.id}.`,
    });
    router.push("/evaluation-passed");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Objectives Tracker"
        description="Live verification matrix against your program's evaluation and funded compliance gates."
        badge={<AccountPhaseBadge phase={active.phase} />}
      />
      <AccountContextBar />

      {active.phase === "phase_1" || active.phase === "phase_2" ? (
        <Card className={promo.eligible ? "border-emerald-500/40 bg-emerald-500/5" : "border-primary/25"}>
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>
                  {promo.eligible ? "Ready for Phase Promotion" : "Promotion Readiness"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{promo.reason}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {promo.eligible ? (
                <Button size="sm" onClick={() => handlePromote(false)}>
                  Claim Phase Upgrade
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => handlePromote(true)}>
                  Simulate Target Met &amp; Test Promotion
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="h-4 w-4 text-primary" />
            Compliance Matrix — {active.id}
          </CardTitle>
          <CardDescription>Evaluated continuously on every closed trade and equity tick.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Objective</TableHead>
                <TableHead>Requirement</TableHead>
                <TableHead>Current Standing</TableHead>
                <TableHead className="text-right">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.objective}>
                  <TableCell className="font-medium">{r.objective}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">{r.required}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">{r.current}</TableCell>
                  <TableCell className="text-right">
                    <Badge variant={r.passed ? "default" : "secondary"}>
                      {r.passed ? "Passing" : "In Progress"}
                    </Badge>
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

export function RulesPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);

  const rules = [
    {
      title: "Daily Drawdown Reset (17:00 EST / 22:00 UTC)",
      detail: `Your ${active.maxDailyLossPct}% daily loss limit recalculates from the higher of daily closing balance or equity at server rollover.`,
      status: "Active",
    },
    {
      title: "High-Impact News Execution Window (±5 Minutes)",
      detail:
        active.phase === "funded"
          ? "Funded phase restricts opening or closing positions within 5 minutes before/after tier-1 USD/EUR/GBP releases."
          : "Evaluation phase permits news trading, though slippage and spread widening risk remains yours.",
      status: active.phase === "funded" ? "Enforced" : "Permitted in Eval",
    },
    {
      title: "Copy Trading & Signal Sharing",
      detail: "You may mirror trades across your own Apex Markets accounts up to $400,000 total allocation. Third-party signal copiers are prohibited.",
      status: "Active",
    },
    {
      title: "Weekend & Overnight Holding",
      detail: "Standard 2-Step evaluation and funded accounts may hold swing trades over weekends unless explicitly flagged on Express plans.",
      status: "Allowed",
    },
    {
      title: "Prohibited Execution Patterns",
      detail: "Latency arbitrage, tick scalping under 15s, grid martingale without hard SL, and account sharing result in immediate breach.",
      status: "Strict",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Rules & Guardrails"
        description="Transparent rulebook governing drawdown math, news windows, EAs, and funded compliance."
      />
      <AccountContextBar />

      <div className="grid gap-4 md:grid-cols-2">
        {rules.map((r) => (
          <Card key={r.title}>
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Scale className="h-4 w-4 text-primary" />
                {r.title}
              </CardTitle>
              <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-primary">
                {r.status}
              </span>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{r.detail}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function ScalingTrackerPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const funded = store.accounts.find((a) => a.phase === "funded") ?? active;

  const cumulativeReturnPct = Number(
    (
      ((funded.equity - funded.startingBalance + funded.totalWithdrawnUsd) /
        funded.startingBalance) *
      100
    ).toFixed(1),
  );
  const scaling = resolveScalingMilestone({
    baseCapitalUsd: funded.startingBalance,
    cumulativeReturnPct: Math.max(0, cumulativeReturnPct),
    completedPayouts: funded.completedPayouts,
  });

  const canApplyUpgrade =
    funded.phase === "funded" &&
    scaling.currentCapitalUsd > funded.startingBalance;

  const handleClaimUpgrade = () => {
    const res = claimScalingUpgrade(funded.id);
    if (!res.ok) {
      toast({ title: "Upgrade not yet available", description: res.message, variant: "destructive" });
      return;
    }
    toast({
      title: `Capital Scaled to ${formatUsd(res.newCapitalUsd)}`,
      description: `Profit split locked at ${res.splitPct}%.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Capital Scaling Plan"
        description="Track cumulative return ((Equity - Base + Withdrawn) / Base) and completed payouts to unlock 2.0x capital and 90/10 profit splits."
        actions={
          <div className="flex flex-wrap gap-2">
            {canApplyUpgrade ? (
              <Button variant="outline" onClick={handleClaimUpgrade}>
                Claim {scaling.currentTier.name} Capital ({formatUsd(scaling.currentCapitalUsd)})
              </Button>
            ) : null}
            <Button asChild>
              <Link href="/payout-request">
                Request Payout
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Current Tier"
          value={scaling.currentTier.name}
          hint={`${scaling.currentTier.profitSplitPct}% profit split · Every ${scaling.currentTier.payoutCadenceDays}d`}
          tone="positive"
        />
        <KpiMetricCard
          label="Scaled Capital"
          value={formatUsd(scaling.currentCapitalUsd)}
          hint={`Base allocation ${formatUsd(funded.startingBalance)}`}
        />
        <KpiMetricCard
          label="Cumulative Net Return"
          value={`+${Math.max(0, cumulativeReturnPct)}%`}
          hint={`${funded.completedPayouts} completed payouts`}
          tone="positive"
        />
        <KpiMetricCard
          label="Next Milestone"
          value={scaling.nextTier ? scaling.nextTier.name : "Max Tier"}
          hint={
            scaling.nextTier
              ? `${formatUsd(scaling.nextCapitalUsd ?? 0)} (${scaling.progressPct}% complete)`
              : "Top tier unlocked"
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Progression Roadmap — {funded.id}</CardTitle>
          <CardDescription>
            {scaling.nextTier
              ? `Complete +${scaling.returnGapPct}% more cumulative profit and ${scaling.payoutsGap} additional payout(s) to unlock ${scaling.nextTier.name}.`
              : "You have unlocked the highest scaling tier."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <Progress value={scaling.progressPct} className="h-2.5" />
          <div className="grid gap-4 md:grid-cols-4">
            {DEFAULT_SCALING_TIERS.map((tier) => {
              const unlocked = scaling.currentTier.level >= tier.level;
              const isCurrent = scaling.currentTier.level === tier.level;
              return (
                <div
                  key={tier.level}
                  className={`rounded-xl border p-4 ${
                    isCurrent
                      ? "border-primary bg-primary/5"
                      : unlocked
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-border bg-card"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-serif text-sm font-semibold">{tier.name}</span>
                    {unlocked ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                  <div className="mt-2 font-mono text-lg font-bold tabular-nums">
                    {formatUsd(funded.startingBalance * tier.multiplier)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {tier.profitSplitPct}% split · {tier.payoutCadenceDays}d cycle
                  </div>
                  <div className="mt-3 border-t pt-2 text-[11px] text-muted-foreground">
                    Requires +{tier.requiredReturnPct}% return &amp; {tier.requiredPayouts} payouts
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
