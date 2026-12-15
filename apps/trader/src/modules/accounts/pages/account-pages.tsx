"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  KeyRound,
  Layers,
  RotateCcw,
  Scale,
  Search,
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
import { Input } from "@/components/ui/input";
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
import {
  filterAccountsByStatus,
  type AccountStatusFilter,
} from "@/lib/trader-flow-helpers";

export function MyAccountsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const totalFundedCapital = store.accounts
    .filter((a) => a.phase === "funded")
    .reduce((sum, a) => sum + a.startingBalance, 0);

  const counts = {
    all: store.accounts.length,
    funded: store.accounts.filter((a) => a.phase === "funded").length,
    evaluation: store.accounts.filter((a) => a.phase === "phase_1" || a.phase === "phase_2").length,
    breached: store.accounts.filter((a) => a.status === "breached" || a.phase === "breached").length,
  };

  const filteredAccounts = filterAccountsByStatus(store.accounts, statusFilter, searchQuery);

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

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {(
            [
              { id: "all", label: `All (${counts.all})` },
              { id: "funded", label: `Funded (${counts.funded})` },
              { id: "evaluation", label: `Evaluations (${counts.evaluation})` },
              { id: "breached", label: `Breached (${counts.breached})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === tab.id
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search accounts"
            placeholder="Search ID, program, platform..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8"
          />
        </div>
      </div>

      {filteredAccounts.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-sm font-medium text-foreground">No accounts match your current filter.</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setStatusFilter("all");
                setSearchQuery("");
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset Filters
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredAccounts.map((acc) => {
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
                    {acc.status === "breached" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const refreshed = resetBreachedAccount(acc.id);
                          if (refreshed) {
                            toast({
                              title: `Account ${refreshed.id} reset to Phase 1`,
                              description: `Balance restored to ${formatUsd(refreshed.startingBalance)} and selected as active workspace.`,
                            });
                          }
                        }}
                      >
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                        Reset Account
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setActiveAccountId(acc.id);
                          toast({ title: `Active workspace switched to ${acc.id}` });
                        }}
                      >
                        {acc.id === active.id ? "Selected in Workspace" : "Set Active"}
                      </Button>
                    )}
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
      )}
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
            {store.activeAccountId !== account.id ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setActiveAccountId(account.id);
                  toast({ title: `Active workspace switched to ${account.id}` });
                }}
              >
                Set Active Workspace
              </Button>
            ) : null}
            <Button variant="outline" size="sm" asChild>
              <Link href={`/trading-credentials?id=${account.id}`}>Credentials</Link>
            </Button>
            <Button
              size="sm"
              asChild
              onClick={() => {
                if (store.activeAccountId !== account.id) {
                  setActiveAccountId(account.id);
                }
              }}
            >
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
                Reset Account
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
      category: "Consistency Gate",
      required: `${active.minTradingDays} days`,
      current: `${active.tradingDaysCompleted} days`,
      note:
        active.tradingDaysCompleted >= active.minTradingDays
          ? "Minimum cadence met"
          : `${Math.max(0, active.minTradingDays - active.tradingDaysCompleted)} day(s) remaining`,
      barPct: Math.min(
        100,
        Math.round((active.tradingDaysCompleted / Math.max(1, active.minTradingDays)) * 100),
      ),
      barTone: active.tradingDaysCompleted >= active.minTradingDays ? "emerald" : "primary",
      passed: active.tradingDaysCompleted >= active.minTradingDays,
    },
    {
      objective: `Max Daily Loss (${active.maxDailyLossPct}%)`,
      category: "Intraday Risk Cap",
      required: `>= ${formatUsd(dd.dailyFloorEquity)}`,
      current: formatUsd(active.equity),
      note: `${dd.dailyUsedPct}% used · ${formatUsd(dd.dailyBufferUsd)} buffer`,
      barPct: Math.max(6, Math.min(100, Math.round(dd.dailyUsedPct))),
      barTone: dd.dailyBufferUsd <= 0 ? "red" : dd.dailyUsedPct >= 60 ? "amber" : "emerald",
      passed: dd.dailyBufferUsd > 0,
    },
    {
      objective: `Max Overall Drawdown (${active.maxDrawdownPct}% ${active.trailingDrawdown ? "Trailing" : "Static"})`,
      category: "Account Protection",
      required: `>= ${formatUsd(dd.maxFloorEquity)}`,
      current: formatUsd(active.equity),
      note: `${dd.maxUsedPct}% used · ${formatUsd(dd.maxBufferUsd)} buffer`,
      barPct: Math.max(6, Math.min(100, Math.round(dd.maxUsedPct))),
      barTone: dd.maxBufferUsd <= 0 ? "red" : dd.maxUsedPct >= 60 ? "amber" : "emerald",
      passed: dd.maxBufferUsd > 0,
    },
    {
      objective:
        active.profitTargetPct > 0
          ? `Profit Target (+${active.profitTargetPct}%)`
          : "Profit Split Eligibility",
      category: active.profitTargetPct > 0 ? "Advancement Target" : "Withdrawal Gate",
      required:
        active.profitTargetPct > 0
          ? formatUsd(active.startingBalance + dd.profitTargetUsd)
          : "Positive net profit",
      current: formatUsd(active.equity),
      note:
        active.profitTargetPct > 0
          ? `${Math.max(0, Math.round(dd.profitProgressPct))}% of target realized`
          : `${formatUsd(active.balance - active.startingBalance, true)} net realized`,
      barPct:
        active.profitTargetPct > 0
          ? Math.max(6, Math.min(100, Math.round(dd.profitProgressPct)))
          : active.balance > active.startingBalance
            ? 100
            : 8,
      barTone:
        active.profitTargetPct > 0
          ? dd.profitProgressPct >= 100
            ? "emerald"
            : "primary"
          : active.balance > active.startingBalance
            ? "emerald"
            : "amber",
      passed:
        active.profitTargetPct > 0
          ? dd.profitProgressPct >= 100
          : active.balance > active.startingBalance,
    },
  ] as const;

  const passedCount = rows.filter((r) => r.passed).length;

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

      <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs">
        <CardHeader className="flex flex-col gap-3 border-b border-border/65 bg-gradient-to-br from-emerald-500/[0.06] via-card to-card px-6 pt-5 pb-4 sm:flex-row sm:items-end sm:justify-between [.border-b]:pb-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Target className="h-4 w-4 text-primary" />
              Compliance Matrix — {active.id}
            </CardTitle>
            <CardDescription className="text-xs">
              Evaluated continuously on every closed trade and real-time equity tick.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold tabular-nums shrink-0">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span className="text-emerald-700 dark:text-emerald-400">
              {passedCount} of {rows.length} Gates Passing
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-border/70 bg-muted/35 hover:bg-muted/35">
                <TableHead className="pl-6 text-[11px] font-semibold tracking-tight text-muted-foreground">
                  Objective Gate
                </TableHead>
                <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                  Requirement
                </TableHead>
                <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                  Current Standing
                </TableHead>
                <TableHead className="pr-6 text-right text-[11px] font-semibold tracking-tight text-muted-foreground">
                  Verification
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const barClass =
                  r.barTone === "emerald"
                    ? "bg-emerald-500/80"
                    : r.barTone === "amber"
                      ? "bg-amber-500/80"
                      : r.barTone === "red"
                        ? "bg-red-500/85"
                        : "bg-primary/80";

                return (
                  <TableRow key={r.objective} className="transition-colors hover:bg-muted/35">
                    <TableCell className="pl-6 py-3.5 align-middle">
                      <div className="text-sm font-medium text-foreground">{r.objective}</div>
                      <div className="text-[11px] text-muted-foreground">{r.category}</div>
                    </TableCell>
                    <TableCell className="py-3.5 align-middle font-mono text-xs font-medium tabular-nums text-foreground/90">
                      {r.required}
                    </TableCell>
                    <TableCell className="py-3.5 align-middle">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                            {r.current}
                          </span>
                          <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-muted sm:block">
                            <div
                              className={`h-full rounded-full ${barClass}`}
                              style={{ width: `${r.barPct}%` }}
                            />
                          </div>
                        </div>
                        <span className="text-[11px] text-muted-foreground tabular-nums">{r.note}</span>
                      </div>
                    </TableCell>
                    <TableCell className="pr-6 py-3.5 text-right align-middle">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          r.passed
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {r.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {r.passed ? "Passing" : "In Progress"}
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/20 px-6 py-3 text-xs text-muted-foreground">
          <span>Drawdown floors recalculate automatically at 17:00 EST daily rollover.</span>
          <Link
            href="/rules"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            Inspect Program Rules
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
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
