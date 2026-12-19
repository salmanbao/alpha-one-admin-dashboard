"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  CalendarClock,
  CandlestickChart,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  Flame,
  KeyRound,
  LayoutGrid,
  Layers,
  List,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  XCircle,
} from "lucide-react";
import {
  DEFAULT_SCALING_TIERS,
  computeDrawdownHeadroom,
  evaluateConsistencyRule,
  evaluateNewsBlackout,
  evaluatePhasePromotion,
  resolveScalingMilestone,
  summarizeTradePerformance,
} from "@pfaas/platform-core/trader-math";
import { AreaSeries } from "@pfaas/ui/platform-charts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import {
  ECONOMIC_CALENDAR_EVENTS,
  claimScalingUpgrade,
  getActiveAccount,
  promoteEvaluationAccount,
  resetBreachedAccount,
  setActiveAccountId,
  useTraderStore,
  type TraderAccount,
} from "@/lib/trader-store";
import {
  AccountContextBar,
  AccountPhaseBadge,
  KpiMetricCard,
  PageHeader,
  formatUsd,
  useUtcRolloverCountdown,
} from "@/components/trader/shared";
import { latestVersion, newerVersions, useRulesStore } from "@/lib/rules/rules-store";
import { FirmMarketContextLine } from "@/components/trader/firm-market-context-line";

const MAX_FIRM_ALLOCATION_USD = 400_000;

type ExtendedAccountFilter = "all" | "funded" | "evaluation" | "competition" | "breached";
type AccountSortKey = "default" | "equity_desc" | "return_desc" | "risk_desc";

function formatShortDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  return new Date(t).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function getHeadroom(acc: TraderAccount) {
  return computeDrawdownHeadroom({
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
}

export function MyAccountsPage() {
  const store = useTraderStore();
  const router = useRouter();
  const { toast } = useToast();
  const active = getActiveAccount(store);

  const [statusFilter, setStatusFilter] = useState<ExtendedAccountFilter>("all");
  const [sortBy, setSortBy] = useState<AccountSortKey>("default");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);

  const totalFundedCapital = store.accounts
    .filter((a) => a.phase === "funded")
    .reduce((sum, a) => sum + a.startingBalance, 0);
  const allocationPct = Math.min(
    100,
    Math.round((totalFundedCapital / MAX_FIRM_ALLOCATION_USD) * 100),
  );
  const remainingAllocationUsd = Math.max(0, MAX_FIRM_ALLOCATION_USD - totalFundedCapital);

  const counts = {
    all: store.accounts.length,
    funded: store.accounts.filter((a) => a.phase === "funded").length,
    evaluation: store.accounts.filter((a) => a.phase === "phase_1" || a.phase === "phase_2").length,
    competition: store.accounts.filter((a) => a.phase === "competition").length,
    breached: store.accounts.filter((a) => a.status === "breached" || a.phase === "breached").length,
  };

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = store.accounts.filter((acc) => {
      if (statusFilter === "funded" && acc.phase !== "funded") return false;
      if (
        statusFilter === "evaluation" &&
        acc.phase !== "phase_1" &&
        acc.phase !== "phase_2"
      ) {
        return false;
      }
      if (statusFilter === "competition" && acc.phase !== "competition") return false;
      if (statusFilter === "breached" && acc.status !== "breached" && acc.phase !== "breached") {
        return false;
      }
      if (q) {
        const hay = `${acc.id} ${acc.label} ${acc.programName} ${acc.platform} ${acc.loginId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === "default") return list;
    return [...list].sort((a, b) => {
      if (sortBy === "equity_desc") return b.equity - a.equity;
      if (sortBy === "return_desc") {
        const retA = (a.equity - a.startingBalance) / a.startingBalance;
        const retB = (b.equity - b.startingBalance) / b.startingBalance;
        return retB - retA;
      }
      const ddA = getHeadroom(a).dailyUsedPct;
      const ddB = getHeadroom(b).dailyUsedPct;
      return ddB - ddA;
    });
  }, [searchQuery, sortBy, statusFilter, store.accounts]);

  const resetTarget = store.accounts.find((a) => a.id === resetTargetId) ?? null;

  const handleCopyLogin = (loginId: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(loginId);
    }
    toast({ title: `Copied login #${loginId}`, description: "Ready to paste in your trading platform." });
  };

  const handleTradeAccount = (accountId: string) => {
    setActiveAccountId(accountId);
    router.push("/web-terminal");
  };

  const confirmReset = () => {
    if (!resetTarget) return;
    const refreshed = resetBreachedAccount(resetTarget.id);
    setResetTargetId(null);
    if (refreshed) {
      toast({
        title: `Account ${refreshed.id} reset to Phase 1`,
        description: `Balance restored to ${formatUsd(refreshed.startingBalance)} and selected as active workspace.`,
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Trading Accounts"
        description="Manage funded portfolios, active evaluations, competitions, credentials, and breached accounts."
        actions={
          <Button asChild>
            <Link href="/marketplace">New Challenge</Link>
          </Button>
        }
      />

      <FirmMarketContextLine tenantId={store.profile.tenantId} />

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
          hint={`${allocationPct}% of $400,000 max cap`}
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

      {/* Total Funded Allocation Cap Meter */}
      <Card>
        <CardContent className="space-y-2 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-semibold text-foreground">
              Total Funded Allocation Cap Meter
            </div>
            <div className="font-mono tabular-nums">
              <strong className="text-foreground">{formatUsd(totalFundedCapital)}</strong>{" "}
              <span className="text-muted-foreground">
                / {formatUsd(MAX_FIRM_ALLOCATION_USD)} Max Allocation ({allocationPct}%)
              </span>
            </div>
          </div>
          <Progress value={allocationPct} className="h-2" />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              Remaining allocation room: <strong className="font-mono text-foreground">{formatUsd(remainingAllocationUsd)}</strong>
            </span>
            <Link href="/scaling-tracker" className="font-medium text-primary hover:underline">
              View Scaling Roadmap →
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Filters, Sort, View Toggle & Search */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {(
            [
              { id: "all", label: `All (${counts.all})` },
              { id: "funded", label: `Funded (${counts.funded})` },
              { id: "evaluation", label: `Evaluations (${counts.evaluation})` },
              { id: "competition", label: `Competition (${counts.competition})` },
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search accounts"
              placeholder="Search ID, program, login..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8"
            />
          </div>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as AccountSortKey)}>
            <SelectTrigger className="w-[175px]" aria-label="Sort accounts">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Sort: Default</SelectItem>
              <SelectItem value="equity_desc">Equity (High → Low)</SelectItem>
              <SelectItem value="return_desc">Return % (High → Low)</SelectItem>
              <SelectItem value="risk_desc">Daily Loss Used (Highest)</SelectItem>
            </SelectContent>
          </Select>

          <div className="inline-flex rounded-md border border-border p-0.5">
            <Button
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="icon"
              className="h-8 w-8"
              aria-label="Grid view"
              onClick={() => setViewMode("grid")}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
            <Button
              variant={viewMode === "table" ? "secondary" : "ghost"}
              size="icon"
              className="h-8 w-8"
              aria-label="Table view"
              onClick={() => setViewMode("table")}
            >
              <List className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {filteredAccounts.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              No accounts match your current filter.
            </p>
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
      ) : viewMode === "table" ? (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead>Phase / Specs</TableHead>
                  <TableHead className="text-right">Balance / Equity</TableHead>
                  <TableHead className="text-right">Target / Withdrawable</TableHead>
                  <TableHead>Daily / Max Loss</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAccounts.map((acc) => {
                  const dd = getHeadroom(acc);
                  const retPct = Number(
                    (((acc.equity - acc.startingBalance) / acc.startingBalance) * 100).toFixed(2),
                  );
                  const withdrawable =
                    acc.phase === "funded" ? Math.max(0, acc.balance - acc.startingBalance) : 0;
                  return (
                    <TableRow key={acc.id} className={acc.id === active.id ? "bg-primary/[0.03]" : undefined}>
                      <TableCell>
                        <div className="font-medium text-foreground">{acc.label}</div>
                        <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                          <span>{acc.id}</span>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={() => handleCopyLogin(acc.loginId)}
                            className="inline-flex items-center gap-1 hover:text-foreground"
                          >
                            #{acc.loginId}
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <AccountPhaseBadge phase={acc.phase} />
                          <span className="text-[11px] text-muted-foreground">
                            1:{acc.leverage} · {acc.trailingDrawdown ? "Trailing" : "Static"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        <div className="font-semibold text-foreground">{formatUsd(acc.equity)}</div>
                        <div className="text-muted-foreground">
                          Bal {formatUsd(acc.balance)} ({retPct >= 0 ? "+" : ""}
                          {retPct}%)
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {acc.phase === "funded" ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatUsd(withdrawable)}
                          </span>
                        ) : acc.profitTargetPct > 0 ? (
                          <span>
                            {dd.profitProgressPct}% / {acc.profitTargetPct}%
                          </span>
                        ) : (
                          <span>Comp</span>
                        )}
                      </TableCell>
                      <TableCell className="min-w-[140px]">
                        <div className="space-y-1 text-[11px]">
                          <div className="flex justify-between font-mono">
                            <span className="text-muted-foreground">Daily</span>
                            <span>{dd.dailyUsedPct}%</span>
                          </div>
                          <Progress value={dd.dailyUsedPct} className="h-1" />
                          <div className="flex justify-between font-mono">
                            <span className="text-muted-foreground">Max</span>
                            <span>{dd.maxUsedPct}%</span>
                          </div>
                          <Progress value={dd.maxUsedPct} className="h-1" />
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {acc.status === "breached" ? (
                            <>
                              <Button variant="outline" size="sm" asChild>
                                <Link href="/account-breach">Report</Link>
                              </Button>
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => setResetTargetId(acc.id)}
                              >
                                Reset
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleTradeAccount(acc.id)}
                            >
                              Trade
                            </Button>
                          )}
                          <Button size="sm" asChild>
                            <Link href={`/account-detail?id=${acc.id}`}>Inspect</Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredAccounts.map((acc) => {
            const dd = getHeadroom(acc);
            const returnPct = Number(
              (((acc.equity - acc.startingBalance) / acc.startingBalance) * 100).toFixed(2),
            );
            const withdrawableUsd =
              acc.phase === "funded" ? Math.max(0, acc.balance - acc.startingBalance) : 0;

            return (
              <Card
                key={acc.id}
                className={acc.id === active.id ? "border-primary ring-1 ring-primary/40" : ""}
              >
                <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">{acc.label}</CardTitle>
                      {acc.id === active.id ? (
                        <span className="text-[11px] font-medium text-primary">
                          · Active
                        </span>
                      ) : null}
                    </div>
                    <CardDescription className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                      <span>{acc.id}</span>
                      <span>·</span>
                      <span>{acc.platform}</span>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() => handleCopyLogin(acc.loginId)}
                        className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-foreground hover:bg-muted"
                        title="Copy broker login ID"
                      >
                        Login #{acc.loginId}
                        <Copy className="h-3 w-3 text-muted-foreground" />
                      </button>
                    </CardDescription>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5 text-[11px] text-muted-foreground">
                      <span>1:{acc.leverage} leverage</span>
                      <span aria-hidden="true" className="opacity-50">·</span>
                      <span>{acc.trailingDrawdown ? "Trailing peak limit" : "Static balance limit"}</span>
                      {acc.phase === "funded" ? (
                        <>
                          <span aria-hidden="true" className="opacity-50">·</span>
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            {acc.profitSplitPct}% profit split
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <AccountPhaseBadge phase={acc.phase} />
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3 text-xs sm:grid-cols-4">
                    <div>
                      <div className="text-muted-foreground">Equity</div>
                      <div className="font-mono font-semibold tabular-nums">
                        {formatUsd(acc.equity)}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Balance</div>
                      <div className="font-mono font-semibold tabular-nums">
                        {formatUsd(acc.balance)}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Net Return</div>
                      <div
                        className={`font-mono font-semibold tabular-nums ${
                          returnPct >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {returnPct >= 0 ? "+" : ""}
                        {returnPct}%
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">
                        {acc.phase === "funded"
                          ? "Withdrawable"
                          : acc.profitTargetPct > 0
                            ? `Target (${acc.profitTargetPct}%)`
                            : "Daily Buffer"}
                      </div>
                      <div className="font-mono font-semibold tabular-nums">
                        {acc.phase === "funded"
                          ? formatUsd(withdrawableUsd)
                          : acc.profitTargetPct > 0
                            ? `${dd.profitProgressPct}%`
                            : formatUsd(dd.dailyBufferUsd)}
                      </div>
                    </div>
                  </div>

                  {/* Daily and Max Loss usage bars */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Daily Loss Used ({acc.maxDailyLossPct}%)</span>
                        <span className="font-mono tabular-nums">{dd.dailyUsedPct}%</span>
                      </div>
                      <Progress value={dd.dailyUsedPct} className="h-1.5" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Max Drawdown Used ({acc.maxDrawdownPct}%)</span>
                        <span className="font-mono tabular-nums">{dd.maxUsedPct}%</span>
                      </div>
                      <Progress value={dd.maxUsedPct} className="h-1.5" />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {acc.status === "breached" ? (
                        <>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => setResetTargetId(acc.id)}
                          >
                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                            Reset Account
                          </Button>
                          <Button variant="outline" size="sm" asChild>
                            <Link href="/account-breach">
                              <ShieldAlert className="mr-1.5 h-3.5 w-3.5" />
                              Breach Report
                            </Link>
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setActiveAccountId(acc.id);
                              toast({ title: `Active workspace switched to ${acc.id}` });
                            }}
                          >
                            {acc.id === active.id ? "Selected" : "Set Active"}
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleTradeAccount(acc.id)}
                          >
                            <CandlestickChart className="mr-1.5 h-3.5 w-3.5" />
                            Trade
                          </Button>
                        </>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/trading-credentials?id=${acc.id}`}>
                          <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                          Creds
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

      {/* Reset Confirmation AlertDialog */}
      <AlertDialog
        open={resetTarget !== null}
        onOpenChange={(open) => {
          if (!open) setResetTargetId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset breached account {resetTarget?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              This restores {resetTarget?.id} ({resetTarget?.label}) to Phase 1 with a fresh{" "}
              {resetTarget ? formatUsd(resetTarget.startingBalance) : ""} starting balance and resets
              trading days to 0. Historical breach records remain archived.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmReset}>Confirm Reset to Phase 1</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function AccountDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const requestedId = params.get("id");
  const account =
    store.accounts.find((a) => a.id === requestedId) ?? getActiveAccount(store);
  const openPositions = store.positions.filter((p) => p.accountId === account.id);
  const pendingOrders = store.pendingOrders.filter(
    (o) => o.accountId === account.id && o.status === "working",
  );
  const trades = store.closedTrades.filter((t) => t.accountId === account.id);
  const accountPayouts = store.payouts.filter((p) => p.accountId === account.id);
  const accountDocs = store.documents.filter((d) => d.accountId === account.id);

  const perf = summarizeTradePerformance(trades);
  const consistency = evaluateConsistencyRule(trades, 45);
  const dd = getHeadroom(account);

  const handleResetBreached = () => {
    const refreshed = resetBreachedAccount(account.id);
    setConfirmResetOpen(false);
    if (refreshed) {
      toast({
        title: `Account ${refreshed.id} reset to Phase 1`,
        description: `Balance restored to ${formatUsd(refreshed.startingBalance)}.`,
      });
    }
  };

  const equityTone: "positive" | "danger" =
    account.status === "breached" || account.equity < account.startingBalance
      ? "danger"
      : "positive";
  const dailyTone: "positive" | "warning" | "danger" =
    account.status === "breached" || dd.dailyUsedPct >= 80
      ? "danger"
      : dd.dailyUsedPct >= 50
        ? "warning"
        : "positive";
  const maxTone: "default" | "warning" | "danger" =
    account.status === "breached" || dd.maxUsedPct >= 75
      ? "danger"
      : dd.maxUsedPct >= 50
        ? "warning"
        : "default";

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          href="/accounts"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Accounts
        </Link>
        <PageHeader
          title={`${account.label} (${account.id})`}
          description={`${account.programName} · ${account.platform} (${account.server}) · Login #${account.loginId}`}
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
      </div>

      {/* Inline Breach Forensics Card when breached */}
      {account.status === "breached" ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div>
                  <CardTitle className="text-base text-destructive">
                    Breach Forensics — {account.breachForensics?.ruleName ?? "Account Breached"}
                  </CardTitle>
                  <CardDescription>
                    {account.breachReason ??
                      "Drawdown guardrail threshold crossed during live trading."}
                  </CardDescription>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/outage-claim?accountId=${account.id}`}>File Dispute</Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/account-breach">Full Incident Report</Link>
                </Button>
                <Button size="sm" variant="destructive" onClick={() => setConfirmResetOpen(true)}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Reset Account
                </Button>
              </div>
            </div>
          </CardHeader>
          {account.breachForensics ? (
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-lg border border-destructive/20 bg-background/80 p-2.5">
                  <div className="text-muted-foreground">Rule Version / Code</div>
                  <div className="font-mono font-semibold">
                    {account.breachForensics.ruleCode} ({account.breachForensics.ruleVersion})
                  </div>
                </div>
                <div className="rounded-lg border border-destructive/20 bg-background/80 p-2.5">
                  <div className="text-muted-foreground">Limit vs Actual</div>
                  <div className="font-mono font-semibold text-destructive">
                    {account.breachForensics.thresholdLabel} →{" "}
                    {account.breachForensics.actualValueLabel}
                  </div>
                </div>
                <div className="rounded-lg border border-destructive/20 bg-background/80 p-2.5">
                  <div className="text-muted-foreground">Causing Ticket</div>
                  <div className="font-mono font-semibold">
                    {account.breachForensics.causingTrade.ticketId} ·{" "}
                    {account.breachForensics.causingTrade.symbol}{" "}
                    {account.breachForensics.causingTrade.side}
                  </div>
                </div>
                <div className="rounded-lg border border-destructive/20 bg-background/80 p-2.5">
                  <div className="text-muted-foreground">Breach Equity (UTC)</div>
                  <div className="font-mono font-semibold text-destructive">
                    {formatUsd(account.breachForensics.equityAtBreachUsd)}
                  </div>
                </div>
              </div>
              {account.breachForensics.timeline.length > 0 ? (
                <div className="rounded-lg border border-destructive/20 bg-background/70 p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-foreground">Audit Event Timeline</div>
                  {account.breachForensics.timeline.map((ev, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {ev.timeUtc}
                      </span>
                      <Badge
                        variant={
                          ev.severity === "breach"
                            ? "destructive"
                            : ev.severity === "warning"
                              ? "outline"
                              : "secondary"
                        }
                        className="text-[10px]"
                      >
                        {ev.severity}
                      </Badge>
                      <span>{ev.event}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </CardContent>
          ) : null}
        </Card>
      ) : null}

      {/* Top KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Current Balance"
          value={formatUsd(account.balance)}
          hint={`Start ${formatUsd(account.startingBalance)} · Login #${account.loginId}`}
          tone={account.balance >= account.startingBalance ? "default" : "warning"}
        />
        <KpiMetricCard
          label="Live Equity"
          value={formatUsd(account.equity)}
          hint={`Peak equity ${formatUsd(account.highWaterMarkEquity)}`}
          tone={equityTone}
        />
        <KpiMetricCard
          label="Daily Equity Floor"
          value={formatUsd(dd.dailyFloorEquity)}
          hint={`${formatUsd(dd.dailyBufferUsd)} remaining (${dd.dailyUsedPct}% used)`}
          tone={dailyTone}
        />
        <KpiMetricCard
          label="Max Loss Floor"
          value={formatUsd(dd.maxFloorEquity)}
          hint={`${formatUsd(dd.maxBufferUsd)} headroom (${dd.maxUsedPct}% used)`}
          tone={maxTone}
        />
      </div>

      {/* Inline Objectives & Consistency Summary */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Objectives &amp; Consistency Summary</CardTitle>
          <CardDescription>Rule progress and consistency overview for {account.id}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <div className="space-y-1.5 rounded-lg border p-3">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Daily Loss ({account.maxDailyLossPct}%)</span>
              <span className="font-mono font-semibold tabular-nums">{dd.dailyUsedPct}%</span>
            </div>
            <Progress value={dd.dailyUsedPct} className="h-1.5" />
            <div className="text-[11px] text-muted-foreground">
              {formatUsd(dd.dailyBufferUsd)} buffer
            </div>
          </div>
          <div className="space-y-1.5 rounded-lg border p-3">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Max Drawdown ({account.maxDrawdownPct}%)</span>
              <span className="font-mono font-semibold tabular-nums">{dd.maxUsedPct}%</span>
            </div>
            <Progress value={dd.maxUsedPct} className="h-1.5" />
            <div className="text-[11px] text-muted-foreground">
              {account.trailingDrawdown ? "Trailing peak" : "Static balance"}
            </div>
          </div>
          <div className="space-y-1.5 rounded-lg border p-3">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Min Days</span>
              <span className="font-mono font-semibold">
                {account.tradingDaysCompleted}/{account.minTradingDays}
              </span>
            </div>
            <Progress
              value={Math.min(
                100,
                Math.round((account.tradingDaysCompleted / Math.max(1, account.minTradingDays)) * 100),
              )}
              className="h-1.5"
            />
            <div className="text-[11px] text-muted-foreground">
              {account.tradingDaysCompleted >= account.minTradingDays ? "Met" : "In progress"}
            </div>
          </div>
          <div className="space-y-1.5 rounded-lg border p-3">
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {account.profitTargetPct > 0 ? `Target (${account.profitTargetPct}%)` : "Profit Split"}
              </span>
              <span className="font-mono font-semibold">
                {account.profitTargetPct > 0
                  ? `${dd.profitProgressPct}%`
                  : `${account.profitSplitPct}%`}
              </span>
            </div>
            <Progress
              value={account.profitTargetPct > 0 ? dd.profitProgressPct : 100}
              className="h-1.5"
            />
            <div className="text-[11px] text-muted-foreground">
              {account.profitTargetPct > 0
                ? formatUsd(dd.profitTargetUsd)
                : `Withdrawn ${formatUsd(account.totalWithdrawnUsd)}`}
            </div>
          </div>
          <div className="space-y-1.5 rounded-lg border p-3">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Consistency (≤45%)</span>
              <span
                className={`font-mono font-semibold ${
                  consistency.passesRule
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {consistency.bestDaySharePct}%
              </span>
            </div>
            <Progress value={Math.min(100, consistency.bestDaySharePct)} className="h-1.5" />
            <div className="text-[11px] text-muted-foreground">
              {consistency.passesRule
                ? "Passing rule"
                : `Need +${formatUsd(consistency.additionalProfitNeededUsd)}`}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Equity Trajectory + Full MetriX Statistics */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Equity Trajectory</CardTitle>
            <CardDescription>Daily account valuation curve for {account.id}</CardDescription>
          </CardHeader>
          <CardContent>
            <AreaSeries
              data={account.equitySeries}
              xKey="day"
              yKey="equity"
              color={account.status === "breached" ? "#dc2626" : "#4a7c59"}
              height={250}
              formatValue={(v) => `$${Number(v).toLocaleString()}`}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Full Performance Telemetry</CardTitle>
            <CardDescription>Complete statistical summary ({perf.totalTrades} trades)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Win Rate / Profit Factor</span>
              <span className="font-mono font-semibold tabular-nums">
                {perf.winRatePct}% · {perf.profitFactor}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Expectancy / Avg R</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatUsd(perf.expectancyUsd, true)} · {perf.avgRMultiple >= 0 ? "+" : ""}
                {perf.avgRMultiple}R
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Avg Win / Avg Loss</span>
              <span className="font-mono font-semibold tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">
                  {formatUsd(perf.avgWinUsd, true)}
                </span>{" "}
                /{" "}
                <span className="text-destructive">
                  -{formatUsd(Math.abs(perf.avgLossUsd))}
                </span>
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Best / Worst Trade</span>
              <span className="font-mono font-semibold tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">
                  {formatUsd(perf.largestWinUsd, true)}
                </span>{" "}
                /{" "}
                <span className="text-destructive">
                  {formatUsd(perf.largestLossUsd, true)}
                </span>
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Average Hold Time</span>
              <span className="font-mono font-semibold tabular-nums">
                {perf.avgDurationMins} min
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Streaks (Win / Loss)</span>
              <span className="font-mono font-semibold tabular-nums">
                {perf.maxConsecutiveWins}W / {perf.maxConsecutiveLosses}L
              </span>
            </div>
            <div className="flex justify-between border-t pt-2">
              <span className="text-muted-foreground">Long Win% / P&amp;L</span>
              <span className="font-mono font-semibold tabular-nums">
                {perf.longWinRatePct}% ({formatUsd(perf.longPnlUsd, true)})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Short Win% / P&amp;L</span>
              <span className="font-mono font-semibold tabular-nums">
                {perf.shortWinRatePct}% ({formatUsd(perf.shortPnlUsd, true)})
              </span>
            </div>
            <div className="border-t pt-2">
              <div className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                Top Instruments
              </div>
              {perf.bySymbol.length === 0 ? (
                <div className="text-muted-foreground">No closed instruments yet.</div>
              ) : (
                <div className="space-y-1">
                  {perf.bySymbol.slice(0, 4).map((s) => (
                    <div key={s.symbol} className="flex items-center justify-between font-mono">
                      <span>
                        {s.symbol}{" "}
                        <span className="text-muted-foreground">({s.trades}t · {s.winRatePct}%)</span>
                      </span>
                      <span
                        className={
                          s.netPnl >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive"
                        }
                      >
                        {formatUsd(s.netPnl, true)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Account-Scoped Tabs */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Account Ledger &amp; Artifacts</CardTitle>
          <CardDescription>Scoped to {account.id}</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="positions" className="space-y-4">
            <TabsList className="flex flex-wrap h-auto">
              <TabsTrigger value="positions">Open Positions ({openPositions.length})</TabsTrigger>
              <TabsTrigger value="orders">Pending Orders ({pendingOrders.length})</TabsTrigger>
              <TabsTrigger value="trades">Closed Trades ({trades.length})</TabsTrigger>
              <TabsTrigger value="payouts">
                Payouts &amp; Certs ({accountPayouts.length + accountDocs.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="positions" className="overflow-x-auto">
              {openPositions.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No open positions on {account.id}.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Side</TableHead>
                      <TableHead>Lots</TableHead>
                      <TableHead>Entry</TableHead>
                      <TableHead>Current</TableHead>
                      <TableHead>SL / TP</TableHead>
                      <TableHead className="text-right">Unrealized P&amp;L</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {openPositions.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono font-semibold">{p.symbol}</TableCell>
                        <TableCell className="text-xs font-semibold">{p.side}</TableCell>
                        <TableCell className="font-mono">{p.lots.toFixed(2)}</TableCell>
                        <TableCell className="font-mono">{p.openPrice}</TableCell>
                        <TableCell className="font-mono">{p.currentPrice}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {p.stopLoss > 0 ? p.stopLoss : "None"} /{" "}
                          {p.takeProfit > 0 ? p.takeProfit : "None"}
                        </TableCell>
                        <TableCell
                          className={`text-right font-mono font-semibold ${
                            p.unrealizedPnl >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(p.unrealizedPnl, true)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="orders" className="overflow-x-auto">
              {pendingOrders.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No working pending orders on {account.id}.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order ID</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Lots</TableHead>
                      <TableHead>Trigger</TableHead>
                      <TableHead>SL / TP</TableHead>
                      <TableHead className="text-right">Inspect</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendingOrders.map((o) => (
                      <TableRow key={o.id}>
                        <TableCell className="font-mono text-xs">{o.id}</TableCell>
                        <TableCell className="text-xs font-semibold">{o.orderType}</TableCell>
                        <TableCell className="font-mono font-semibold">{o.symbol}</TableCell>
                        <TableCell className="font-mono">{o.lots.toFixed(2)}</TableCell>
                        <TableCell className="font-mono">{o.triggerPrice}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {o.stopLoss} / {o.takeProfit}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" asChild>
                            <Link href={`/order-detail?id=${o.id}`}>Inspect</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="trades" className="overflow-x-auto">
              {trades.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No closed trades on {account.id}.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ticket</TableHead>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Side</TableHead>
                      <TableHead>Setup</TableHead>
                      <TableHead>Closed</TableHead>
                      <TableHead className="text-right">R</TableHead>
                      <TableHead className="text-right">Net P&amp;L</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {trades.slice(0, 15).map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="font-mono text-xs">
                          <Link href={`/trade-detail?id=${t.id}`} className="text-primary hover:underline">
                            {t.id}
                          </Link>
                        </TableCell>
                        <TableCell className="font-mono font-semibold">{t.symbol}</TableCell>
                        <TableCell className="text-xs font-semibold">{t.side}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{t.setupTag}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {t.closedAt}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {(t.rMultiple ?? 0) >= 0 ? "+" : ""}
                          {(t.rMultiple ?? 0).toFixed(2)}R
                        </TableCell>
                        <TableCell
                          className={`text-right font-mono font-semibold ${
                            t.netPnl >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(t.netPnl, true)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="payouts" className="space-y-4">
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Payout Records ({accountPayouts.length})
                </h4>
                {accountPayouts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No payouts recorded for this account yet.</p>
                ) : (
                  <div className="space-y-2">
                    {accountPayouts.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                      >
                        <div>
                          <div className="font-mono font-semibold">{p.id}</div>
                          <div className="text-muted-foreground">
                            {p.methodLabel} · Requested {p.requestedAt}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right font-mono">
                            <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatUsd(p.netPayoutUsd)}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {p.traderSharePct}% of {formatUsd(p.grossProfitUsd)}
                            </div>
                          </div>
                          <Badge variant="secondary">{p.status}</Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Certificates &amp; Documents ({accountDocs.length})
                </h4>
                {accountDocs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No certificates issued for this account yet.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {accountDocs.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between rounded-lg border p-3 text-xs">
                        <div>
                          <div className="font-semibold text-foreground">{doc.title}</div>
                          <div className="text-muted-foreground">
                            {doc.subtitle} · {doc.issuedAt}
                          </div>
                        </div>
                        <Button variant="ghost" size="sm" asChild>
                          <Link href="/certificates">View</Link>
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <AlertDialog open={confirmResetOpen} onOpenChange={setConfirmResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset breached account {account.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              Resets {account.id} back to Phase 1 with a fresh {formatUsd(account.startingBalance)}{" "}
              starting balance.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleResetBreached}>Confirm Reset</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function ObjectivesPage() {
  const store = useTraderStore();
  const router = useRouter();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const rolloverIn = useUtcRolloverCountdown();

  const openPositions = store.positions.filter((p) => p.accountId === active.id);
  const closedTrades = store.closedTrades.filter((t) => t.accountId === active.id);
  const dd = getHeadroom(active);
  const consistency = evaluateConsistencyRule(closedTrades, 45);
  const newsAlert = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
  const unprotectedOpenCount = openPositions.filter((p) => p.stopLoss <= 0).length;

  const promo = evaluatePhasePromotion({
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

  const isBreached = active.status === "breached";
  const isCompetition = active.phase === "competition";
  const isFunded = active.phase === "funded";

  const linkedComp =
    store.competitions.find((c) => c.competitionAccountId === active.id) ??
    store.competitions.find((c) => c.joined && c.status === "live");

  const dailyBreached = isBreached || dd.dailyBufferUsd <= 0;
  const maxBreached = isBreached || dd.maxBufferUsd <= 0;
  const newsPassing = !isFunded || !newsAlert.restrictedActive;

  type GateStatus = "passing" | "in_progress" | "breached" | "warning";

  const rows: Array<{
    objective: string;
    category: string;
    required: string;
    current: string;
    note: string;
    barPct: number;
    barTone: "emerald" | "amber" | "red" | "primary";
    status: GateStatus;
  }> = [
    {
      objective: `Max Daily Loss (${active.maxDailyLossPct}%)`,
      category: "Intraday Risk Cap",
      required: `>= ${formatUsd(dd.dailyFloorEquity)}`,
      current: formatUsd(active.equity),
      note: `${dd.dailyUsedPct}% used · ${formatUsd(dd.dailyBufferUsd)} buffer`,
      barPct: Math.min(100, Math.max(0, Math.round(dd.dailyUsedPct))),
      barTone: dailyBreached ? "red" : dd.dailyUsedPct >= 60 ? "amber" : "emerald",
      status: dailyBreached ? "breached" : "passing",
    },
    {
      objective: `Max Overall Drawdown (${active.maxDrawdownPct}% ${active.trailingDrawdown ? "Trailing" : "Static"})`,
      category: "Account Protection",
      required: `>= ${formatUsd(dd.maxFloorEquity)}`,
      current: formatUsd(active.equity),
      note: `${dd.maxUsedPct}% used · ${formatUsd(dd.maxBufferUsd)} buffer`,
      barPct: Math.min(100, Math.max(0, Math.round(dd.maxUsedPct))),
      barTone: maxBreached ? "red" : dd.maxUsedPct >= 60 ? "amber" : "emerald",
      status: maxBreached ? "breached" : "passing",
    },
    {
      objective: isCompetition
        ? "Competition Standing & Return"
        : active.profitTargetPct > 0
          ? `Profit Target (+${active.profitTargetPct}%)`
          : `Profit Split Eligibility (${active.profitSplitPct}%)`,
      category: isCompetition
        ? "Tournament Ranking"
        : active.profitTargetPct > 0
          ? "Advancement Target"
          : "Withdrawal Gate",
      required: isCompetition
        ? `Top ${linkedComp?.prizeSpotsPaid ?? 25} prize zone`
        : active.profitTargetPct > 0
          ? formatUsd(active.startingBalance + dd.profitTargetUsd)
          : "Positive net profit",
      current: isCompetition
        ? `#${linkedComp?.myRank ?? "—"} (${linkedComp?.myReturnPct ?? 0}%)`
        : formatUsd(active.equity),
      note: isCompetition
        ? `${linkedComp?.title ?? "Monthly Championship"}`
        : active.profitTargetPct > 0
          ? `${Math.max(0, Math.round(dd.profitProgressPct))}% of target realized`
          : `${formatUsd(active.balance - active.startingBalance, true)} net realized`,
      barPct: isCompetition
        ? Math.min(100, Math.max(0, Math.round((linkedComp?.myReturnPct ?? 0) * 5)))
        : active.profitTargetPct > 0
          ? Math.min(100, Math.max(0, Math.round(dd.profitProgressPct)))
          : active.balance > active.startingBalance
            ? 100
            : 0,
      barTone: isBreached
        ? "red"
        : isCompetition
          ? "primary"
          : active.profitTargetPct > 0
            ? dd.profitProgressPct >= 100
              ? "emerald"
              : "primary"
            : active.balance > active.startingBalance
              ? "emerald"
              : "amber",
      status: isBreached
        ? "breached"
        : isCompetition
          ? (linkedComp?.myRank ?? 999) <= (linkedComp?.prizeSpotsPaid ?? 25)
            ? "passing"
            : "in_progress"
          : active.profitTargetPct > 0
            ? dd.profitProgressPct >= 100
              ? "passing"
              : "in_progress"
            : active.balance > active.startingBalance
              ? "passing"
              : "in_progress",
    },
    {
      objective: `Minimum Trading Days (${active.minTradingDays} days)`,
      category: "Participation Cadence",
      required: `${active.minTradingDays} days`,
      current: `${active.tradingDaysCompleted} days`,
      note:
        active.tradingDaysCompleted >= active.minTradingDays
          ? "Minimum cadence met"
          : (() => {
              const left = Math.max(0, active.minTradingDays - active.tradingDaysCompleted);
              return `${left} ${left === 1 ? "day" : "days"} remaining`;
            })(),
      barPct: Math.min(
        100,
        Math.max(0, Math.round((active.tradingDaysCompleted / Math.max(1, active.minTradingDays)) * 100)),
      ),
      barTone: active.tradingDaysCompleted >= active.minTradingDays ? "emerald" : "primary",
      status: active.tradingDaysCompleted >= active.minTradingDays ? "passing" : "in_progress",
    },
    {
      objective: "Consistency Score (Best Day ≤ 45%)",
      category: "Payout Integrity",
      required: "≤ 45.0% best day share",
      current: `${consistency.bestDaySharePct}%`,
      note: consistency.passesRule
        ? consistency.bestDayDate
          ? `Best day ${consistency.bestDayDate} (${formatUsd(consistency.bestDayPnlUsd, true)})`
          : "No concentrated day detected"
        : `Need +${formatUsd(consistency.additionalProfitNeededUsd)} additional profit to dilute best day`,
      barPct: Math.min(100, Math.max(0, Math.round(consistency.bestDaySharePct))),
      barTone: consistency.passesRule ? "emerald" : "amber",
      status: consistency.passesRule ? "passing" : "warning",
    },
    {
      objective: "News Blackout Compliance (±5 min)",
      category: "Macro Event Rule",
      required: isFunded ? "No executions ±5 min tier-1" : "Unrestricted in Eval",
      current: newsAlert.restrictedActive
        ? `${newsAlert.activeEvent?.currency ?? "USD"} in ${newsAlert.activeEvent?.minutesUntil ?? 0}m`
        : "Clear Window",
      note: isFunded
        ? newsAlert.restrictedActive
          ? "Funded blackout window currently active — stay flat"
          : "No funded blackout active right now"
        : "Evaluation phase permits news trading (slippage applies)",
      barPct: newsPassing ? 100 : 100,
      barTone: newsPassing ? "emerald" : "amber",
      status: newsPassing ? "passing" : "warning",
    },
    {
      objective: "Execution Hygiene (Hard SL Attached)",
      category: "Risk Discipline",
      required: "100% open trades with SL",
      current:
        openPositions.length === 0
          ? "Flat (0 open)"
          : `${openPositions.length - unprotectedOpenCount}/${openPositions.length} protected`,
      note:
        unprotectedOpenCount > 0
          ? `${unprotectedOpenCount} open ${unprotectedOpenCount === 1 ? "position" : "positions"} missing a stop-loss — add protection now`
          : "All active positions carry protective stop losses",
      barPct:
        openPositions.length === 0
          ? 100
          : Math.round(((openPositions.length - unprotectedOpenCount) / openPositions.length) * 100),
      barTone: unprotectedOpenCount > 0 ? "red" : "emerald",
      status: unprotectedOpenCount > 0 ? "warning" : "passing",
    },
  ];

  const passedCount = rows.filter((r) => r.status === "passing").length;
  const breachedCount = rows.filter((r) => r.status === "breached").length;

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

  const funnelSteps = [
    { key: "phase_1", label: "Phase 1 Eval", sub: "8% Target · 5% daily / 10% max loss" },
    { key: "phase_2", label: "Phase 2 Verification", sub: "5% Target · 5% daily / 10% max loss" },
    { key: "funded", label: "Funded Live", sub: `${active.profitSplitPct}% Split · Bi-Weekly` },
    { key: "scaled", label: "Scaled Elite", sub: "Up to $400K · 90% Split" },
  ];
  const activeFunnelIdx =
    active.phase === "phase_1"
      ? 0
      : active.phase === "phase_2"
        ? 1
        : active.phase === "funded"
          ? (active.scalingLevel ?? 0) > 0
            ? 3
            : 2
          : -1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Objectives Tracker"
        description="Live 7-gate verification matrix against your program's evaluation and funded compliance rules."
        badge={<AccountPhaseBadge phase={active.phase} />}
      />
      <AccountContextBar />

      {/* 2-Step Funnel Stepper */}
      <Card>
        <CardContent className="grid gap-2 py-4 sm:grid-cols-4">
          {funnelSteps.map((step, idx) => {
            const done = !isBreached && activeFunnelIdx > idx;
            const current = !isBreached && activeFunnelIdx === idx;
            return (
              <div
                key={step.key}
                className={`rounded-lg border p-3 text-xs ${
                  current
                    ? "border-primary bg-primary/10"
                    : done
                      ? "border-emerald-500/40 bg-emerald-500/[0.05]"
                      : "border-border/70 bg-muted/20"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-muted-foreground">Step {idx + 1}</span>
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : current ? (
                    <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                      Active
                    </Badge>
                  ) : null}
                </div>
                <div className="mt-1 font-semibold text-foreground">{step.label}</div>
                <div className="text-[11px] text-muted-foreground">{step.sub}</div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {active.phase === "phase_1" || active.phase === "phase_2" ? (
        <Card className={promo.eligible ? "border-emerald-500/40 bg-emerald-500/5" : "border-primary/25"}>
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>{promo.eligible ? "Ready for Phase Promotion" : "Promotion Readiness"}</span>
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
              7-Gate Compliance Matrix — {active.id}
            </CardTitle>
            <CardDescription className="text-xs">
              Evaluated continuously on every closed trade and real-time equity tick.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold tabular-nums shrink-0">
            {breachedCount > 0 ? (
              <>
                <XCircle className="h-4 w-4 text-destructive" />
                <span className="text-destructive">Breached ({breachedCount} hard violation)</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-700 dark:text-emerald-400">
                  {passedCount} of {rows.length} Gates Passing
                </span>
              </>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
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
                        ? "bg-destructive"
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
                          r.status === "breached"
                            ? "text-destructive"
                            : r.status === "passing"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {r.status === "breached" ? (
                          <XCircle className="h-3.5 w-3.5" />
                        ) : r.status === "passing" ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : r.status === "warning" ? (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {r.status === "breached"
                          ? "Breached"
                          : r.status === "passing"
                            ? "Passing"
                            : r.status === "warning"
                              ? "Attention"
                              : "In Progress"}
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/20 px-6 py-3 text-xs text-muted-foreground">
          <span>
            Daily drawdown floor recalculates at 22:00 UTC rollover —{" "}
            <strong className="font-mono text-foreground">reset in {rolloverIn}</strong>.
          </span>
          <Link
            href="/rules"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            Inspect Program Rules
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>

      {/* Drawdown Math Transparency Card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Drawdown Math Transparency — {active.id}</CardTitle>
          <CardDescription>Exact equity floor calculations applied by the risk engine</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3 text-xs">
          <div className="rounded-lg border bg-muted/25 p-3 space-y-1">
            <div className="font-semibold text-foreground">Daily Loss Floor</div>
            <div className="font-mono text-[11px] tabular-nums text-muted-foreground">
              Day start ({formatUsd(active.dailyStartEquity)}) × (1 − {active.maxDailyLossPct}%)
            </div>
            <div className="font-mono text-sm font-semibold tabular-nums text-foreground">
              = {formatUsd(dd.dailyFloorEquity)}
            </div>
          </div>
          <div className="rounded-lg border bg-muted/25 p-3 space-y-1">
            <div className="font-semibold text-foreground">
              {active.trailingDrawdown ? "Trailing Peak Max Floor" : "Static Max Loss Floor"}
            </div>
            <div className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {active.trailingDrawdown
                ? `Peak equity (${formatUsd(active.highWaterMarkEquity)}) × (1 − ${active.maxDrawdownPct}%)`
                : `Starting balance (${formatUsd(active.startingBalance)}) × (1 − ${active.maxDrawdownPct}%)`}
            </div>
            <div className="font-mono text-sm font-semibold tabular-nums text-foreground">
              = {formatUsd(dd.maxFloorEquity)}
            </div>
          </div>
          <div className="rounded-lg border bg-muted/25 p-3 space-y-1">
            <div className="font-semibold text-foreground">Active Stop-Out Floor Today</div>
            <div className="text-[11px] text-muted-foreground">
              Higher of daily floor or max loss floor
            </div>
            <div className="font-mono text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-400">
              = {formatUsd(Math.max(dd.dailyFloorEquity, dd.maxFloorEquity))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

type RuleCategory = "All" | "Drawdown" | "Execution" | "News & Holding" | "Payouts & Scaling";

export function RulesPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const rulesState = useRulesStore();
  const pinnedVersion =
    rulesState.history.find((v) => v.id === rulesState.pinnedVersionId) ??
    latestVersion(rulesState);
  const newerRuleVersions = newerVersions(rulesState);

  const [category, setCategory] = useState<RuleCategory>("All");
  const [query, setQuery] = useState("");
  const [showVersionHistory, setShowVersionHistory] = useState(false);

  const dd = getHeadroom(active);
  const dailyLossDollars = Number(
    ((active.dailyStartEquity * active.maxDailyLossPct) / 100).toFixed(2),
  );
  const maxLossDollars = Number(
    (
      ((active.trailingDrawdown ? active.highWaterMarkEquity : active.startingBalance) *
        active.maxDrawdownPct) /
      100
    ).toFixed(2),
  );

  const rules: Array<{
    title: string;
    category: Exclude<RuleCategory, "All">;
    detail: string;
    status: string;
  }> = [
    {
      title: "Daily Drawdown Reset (17:00 EST / 22:00 UTC)",
      category: "Drawdown",
      detail: `Your ${active.maxDailyLossPct}% daily loss limit recalculates from the higher of daily closing balance or equity at server rollover (currently ${formatUsd(active.dailyStartEquity)}).`,
      status: "Active",
    },
    {
      title: `${active.trailingDrawdown ? "Trailing Peak" : "Static Balance"} Max Drawdown (${active.maxDrawdownPct}%)`,
      category: "Drawdown",
      detail: active.trailingDrawdown
        ? "Trailing drawdown tracks your highest recorded equity peak and locks at starting balance once you pass +max drawdown."
        : `Static drawdown remains fixed at ${active.maxDrawdownPct}% below your starting balance (${formatUsd(dd.maxFloorEquity)}) regardless of realized profit.`,
      status: "Hard Limit",
    },
    {
      title: "High-Impact News Execution Window (±5 Minutes)",
      category: "News & Holding",
      detail:
        active.phase === "funded"
          ? "Funded phase restricts opening or closing positions within 5 minutes before/after tier-1 USD/EUR/GBP/JPY/CAD releases."
          : "Evaluation phase permits news trading, though slippage and spread widening risk remains yours.",
      status: active.phase === "funded" ? "Enforced" : "Permitted in Eval",
    },
    {
      title: "Weekend & Overnight Holding",
      category: "News & Holding",
      detail:
        "Standard 2-Step evaluation and funded accounts may hold swing trades over weekends unless explicitly flagged on Express plans.",
      status: "Allowed",
    },
    {
      title: "Copy Trading & Signal Sharing",
      category: "Execution",
      detail:
        "You may mirror trades across your own Apex Markets accounts up to $400,000 total allocation. Third-party signal copiers are prohibited.",
      status: "Active",
    },
    {
      title: "Prohibited Execution Patterns",
      category: "Execution",
      detail:
        "Latency arbitrage, tick scalping under 15s, grid martingale without hard SL, reverse hedging across accounts, and account sharing result in immediate breach.",
      status: "Strict",
    },
    {
      title: "Consistency Rule (45% Best-Day Share)",
      category: "Payouts & Scaling",
      detail:
        "No single trading day may account for more than 45% of total cumulative profit at payout request time. Continue trading to dilute an oversized day.",
      status: "Payout Gate",
    },
    {
      title: "30-Day Inactivity Policy & Max Allocation",
      category: "Payouts & Scaling",
      detail:
        "Place at least one trade every 30 calendar days to keep funded accounts active. Maximum combined funded capital across all accounts is $400,000.",
      status: "Active",
    },
  ];

  const filteredRules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rules.filter((r) => {
      if (category !== "All" && r.category !== category) return false;
      if (q && !`${r.title} ${r.detail} ${r.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [category, query, rules]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Rules & Guardrails"
        description="Transparent rulebook governing drawdown math, news windows, execution hygiene, and grandfathered versions."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/objectives">
                <Target className="mr-1.5 h-3.5 w-3.5" />
                Objectives
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/economic-calendar">
                <CalendarClock className="mr-1.5 h-3.5 w-3.5" />
                News Calendar
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/documents">
                <FileText className="mr-1.5 h-3.5 w-3.5" />
                Agreements
              </Link>
            </Button>
          </div>
        }
      />
      <AccountContextBar />

      {/* Grandfathered Rule Version Provenance Card */}
      <Card className="border-emerald-500/30 bg-emerald-500/[0.03]">
        <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Grandfathered Rule Version Provenance
            </CardTitle>
            <CardDescription>
              Your account stays pinned to the exact rule version active when you enrolled.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="font-mono">
              Pinned: Rules v{rulesState.pinnedVersion}
            </Badge>
            <Badge variant="outline">Unchanged Since Signup</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background/80 p-3">
            <div>
              <span className="font-semibold text-foreground">
                Rules v{pinnedVersion?.version ?? rulesState.pinnedVersion}
              </span>{" "}
              <span className="text-muted-foreground">
                — {pinnedVersion?.rules.length ?? 3} automated risk thresholds active since{" "}
                {formatShortDate(pinnedVersion?.effectiveAt ?? rulesState.pinnedAt)}.
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowVersionHistory((prev) => !prev)}
            >
              {showVersionHistory
                ? "Hide History"
                : `View History (${rulesState.history.length})`}
            </Button>
          </div>

          {newerRuleVersions.length > 0 ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.06] p-3 text-amber-800 dark:text-amber-300">
              {newerRuleVersions.length} newer rule{" "}
              {newerRuleVersions.length === 1 ? "version has" : "versions have"} been published since
              your signup — informational only. Your account stays under Rules v
              {rulesState.pinnedVersion}.
            </div>
          ) : null}

          {showVersionHistory ? (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Version</TableHead>
                    <TableHead>Effective</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Notes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rulesState.history.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="font-mono font-semibold">
                        v{v.version}
                        {v.id === rulesState.pinnedVersionId ? " (Yours)" : ""}
                      </TableCell>
                      <TableCell className="font-mono text-muted-foreground">
                        {formatShortDate(v.effectiveAt)}
                      </TableCell>
                      <TableCell>{v.programScope.join(", ")}</TableCell>
                      <TableCell className="text-muted-foreground">{v.notes}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Active Account Quantitative Spec Table + Live Worked Drawdown Example */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Quantitative Program Specifications</CardTitle>
            <CardDescription>
              Active contract parameters for {active.id} ({active.programName})
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableBody className="text-xs">
                <TableRow>
                  <TableCell className="font-medium text-muted-foreground">FX Leverage</TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    1:{active.leverage}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium text-muted-foreground">
                    Metals / Indices / Crypto
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    1:30 · 1:20 · 1:2
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium text-muted-foreground">Drawdown Model</TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    {active.trailingDrawdown ? "Trailing Peak" : "Static Balance"} (
                    {active.maxDailyLossPct}% / {active.maxDrawdownPct}%)
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium text-muted-foreground">Consistency Cap</TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    45% Max Best-Day Share
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium text-muted-foreground">
                    Max Firm Allocation
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold">$400,000</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium text-muted-foreground">
                    Inactivity Expiry
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    30 Calendar Days
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" />
              Live Worked Drawdown Example ({active.id})
            </CardTitle>
            <CardDescription>
              Computed directly from your account&apos;s live rollover equity
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-lg border bg-muted/30 p-3 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Today&apos;s 22:00 UTC Rollover Anchor</span>
                <span className="font-mono font-semibold">{formatUsd(active.dailyStartEquity)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Max Daily Loss ({active.maxDailyLossPct}%)
                </span>
                <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                  -{formatUsd(dailyLossDollars)}
                </span>
              </div>
              <div className="flex justify-between border-t pt-1.5">
                <span className="font-medium text-foreground">Hard Daily Breach Equity</span>
                <span className="font-mono font-semibold text-destructive">
                  {formatUsd(dd.dailyFloorEquity)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  {active.trailingDrawdown ? "Highest Equity Peak" : "Starting Balance"}
                </span>
                <span className="font-mono font-semibold">
                  {formatUsd(
                    active.trailingDrawdown ? active.highWaterMarkEquity : active.startingBalance,
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Max Overall Loss ({active.maxDrawdownPct}%)
                </span>
                <span className="font-mono font-semibold text-destructive">
                  -{formatUsd(maxLossDollars)}
                </span>
              </div>
              <div className="flex justify-between border-t pt-1.5">
                <span className="font-medium text-foreground">Hard Overall Breach Equity</span>
                <span className="font-mono font-semibold text-destructive">
                  {formatUsd(dd.maxFloorEquity)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Category Filter + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border bg-muted/40 p-1">
          {(["All", "Drawdown", "Execution", "News & Holding", "Payouts & Scaling"] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  category === cat
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            ),
          )}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search trading rules"
            placeholder="Search rules..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-8"
          />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {filteredRules.map((r) => (
          <Card key={r.title}>
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Scale className="h-4 w-4 text-primary shrink-0" />
                  {r.title}
                </CardTitle>
                <p className="text-[11px] font-medium text-muted-foreground">{r.category}</p>
              </div>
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

  const fundedAccounts = store.accounts.filter((a) => a.phase === "funded");
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    active.phase === "funded" ? active.id : fundedAccounts[0]?.id ?? active.id,
  );
  const [assumedMonthlyReturnPct, setAssumedMonthlyReturnPct] = useState<number>(4);

  const targetAccount =
    store.accounts.find((a) => a.id === selectedAccountId) ??
    fundedAccounts[0] ??
    active;
  const isFundedTarget = targetAccount.phase === "funded";
  const openPosCount = store.positions.filter((p) => p.accountId === targetAccount.id).length;

  const baseCapitalUsd = targetAccount.baseCapitalUsd ?? targetAccount.startingBalance;
  const currentScalingLevel = targetAccount.scalingLevel ?? 0;

  const cumulativeReturnPct = Number(
    (
      ((targetAccount.equity - targetAccount.startingBalance + targetAccount.totalWithdrawnUsd) /
        baseCapitalUsd) *
      100
    ).toFixed(1),
  );
  const scaling = resolveScalingMilestone({
    baseCapitalUsd,
    cumulativeReturnPct: Math.max(0, cumulativeReturnPct),
    completedPayouts: targetAccount.completedPayouts,
  });

  const projectedTierCapital = Math.min(MAX_FIRM_ALLOCATION_USD, scaling.currentCapitalUsd);
  const canApplyUpgrade =
    isFundedTarget &&
    openPosCount === 0 &&
    scaling.currentTier.level > currentScalingLevel &&
    (projectedTierCapital > targetAccount.startingBalance ||
      scaling.currentTier.profitSplitPct > targetAccount.profitSplitPct);

  const nextReturnTarget = scaling.nextTier?.requiredReturnPct ?? scaling.currentTier.requiredReturnPct;
  const nextPayoutsTarget = scaling.nextTier?.requiredPayouts ?? scaling.currentTier.requiredPayouts;
  const returnProgressPct =
    nextReturnTarget > 0
      ? Math.min(100, Math.max(0, Math.round((Math.max(0, cumulativeReturnPct) / nextReturnTarget) * 100)))
      : 100;
  const payoutsProgressPct =
    nextPayoutsTarget > 0
      ? Math.min(100, Math.max(0, Math.round((targetAccount.completedPayouts / nextPayoutsTarget) * 100)))
      : 100;

  const handleClaimUpgrade = () => {
    const res = claimScalingUpgrade(targetAccount.id);
    if (!res.ok) {
      toast({
        title: "Upgrade not yet available",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: `Capital Scaled to ${formatUsd(res.newCapitalUsd)}`,
      description: `Profit split locked at ${res.splitPct}%.`,
    });
  };

  const currentMonthlyTakeHome =
    (targetAccount.startingBalance * (assumedMonthlyReturnPct / 100) * targetAccount.profitSplitPct) /
    100;
  const nextTierCapital = Math.min(
    MAX_FIRM_ALLOCATION_USD,
    scaling.nextCapitalUsd ?? projectedTierCapital,
  );
  const nextTierSplit = scaling.nextTier?.profitSplitPct ?? scaling.currentTier.profitSplitPct;
  const nextMonthlyTakeHome =
    (nextTierCapital * (assumedMonthlyReturnPct / 100) * nextTierSplit) / 100;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Capital Scaling Plan"
        description="Track cumulative profit and completed payouts to unlock up to $400,000 capital and 90/10 profit splits."
        actions={
          <div className="flex flex-wrap gap-2">
            {canApplyUpgrade ? (
              <Button variant="outline" onClick={handleClaimUpgrade}>
                Claim {scaling.currentTier.name} ({formatUsd(projectedTierCapital)})
              </Button>
            ) : null}
            <Button asChild>
              <Link href={`/payout-request?account=${targetAccount.id}`}>
                Request Payout
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </div>
        }
      />

      <AccountContextBar />

      {/* Account Selector + Preview Banner */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Scaling Account:</span>
          <Select value={targetAccount.id} onValueChange={setSelectedAccountId}>
            <SelectTrigger className="w-[260px]" aria-label="Select account for scaling">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {store.accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.label} ({a.id}) — {a.phase === "funded" ? "Funded" : a.phase}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="text-xs text-muted-foreground">
          Base Capital: <strong className="font-mono text-foreground">{formatUsd(baseCapitalUsd)}</strong> ·
          Current Level: <strong className="font-mono text-foreground">Tier {currentScalingLevel}</strong>
        </div>
      </div>

      {!isFundedTarget ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/[0.06] px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <Flame className="h-4 w-4 shrink-0" />
          <span>
            <strong>Preview Mode:</strong> {targetAccount.id} is currently in{" "}
            <strong>{targetAccount.phase}</strong>. Scaling upgrades activate once the account
            reaches Funded Live status.
          </span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Active Tier"
          value={scaling.currentTier.name}
          hint={`${targetAccount.profitSplitPct}% profit split · Every ${scaling.currentTier.payoutCadenceDays}d`}
          tone="positive"
        />
        <KpiMetricCard
          label="Current Capital"
          value={formatUsd(targetAccount.startingBalance)}
          hint={`Base ${formatUsd(baseCapitalUsd)} · Cap $400,000`}
        />
        <KpiMetricCard
          label="Cumulative Net Return"
          value={`+${Math.max(0, cumulativeReturnPct)}%`}
          hint={`${targetAccount.completedPayouts} completed payouts`}
          tone="positive"
        />
        <KpiMetricCard
          label="Next Milestone"
          value={scaling.nextTier ? scaling.nextTier.name : "Max Tier"}
          hint={
            scaling.nextTier
              ? `${formatUsd(nextTierCapital)} (${scaling.progressPct}% complete)`
              : "Top tier unlocked"
          }
        />
      </div>

      {/* Dual Progress Bars + Flat Prerequisite */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Progression Roadmap — {targetAccount.id}</CardTitle>
          <CardDescription>
            {scaling.nextTier
              ? `Complete +${scaling.returnGapPct}% more cumulative profit and ${scaling.payoutsGap} additional ${scaling.payoutsGap === 1 ? "payout" : "payouts"} to unlock ${scaling.nextTier.name}.`
              : "You have unlocked the highest scaling tier."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3 text-xs">
            <div className="space-y-1.5 rounded-lg border p-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground">1. Cumulative Profit %</span>
                <span className="font-mono font-semibold">
                  +{Math.max(0, cumulativeReturnPct)}% / +{nextReturnTarget}%
                </span>
              </div>
              <Progress value={returnProgressPct} className="h-2" />
            </div>
            <div className="space-y-1.5 rounded-lg border p-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground">2. Completed Payouts</span>
                <span className="font-mono font-semibold">
                  {targetAccount.completedPayouts} / {nextPayoutsTarget}
                </span>
              </div>
              <Progress value={payoutsProgressPct} className="h-2" />
            </div>
            <div className="space-y-1.5 rounded-lg border p-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground">3. Flat Positions Prerequisite</span>
                <span
                  className={`font-semibold ${
                    openPosCount === 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {openPosCount === 0 ? "Flat · Ready" : `${openPosCount} Open`}
                </span>
              </div>
              <Progress value={openPosCount === 0 ? 100 : 20} className="h-2" />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4">
            {DEFAULT_SCALING_TIERS.map((tier) => {
              const unlocked = scaling.currentTier.level >= tier.level;
              const isCurrent = scaling.currentTier.level === tier.level;
              const tierCap = Math.min(MAX_FIRM_ALLOCATION_USD, baseCapitalUsd * tier.multiplier);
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
                    {formatUsd(tierCap)}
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

      {/* Dollar-Impact Perks Table + Next-Tier Monthly Income Calculator */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Dollar-Impact Perks Comparison</CardTitle>
            <CardDescription>
              How each scaling tier expands your daily risk budget and trader take-home (capped at $400K)
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tier</TableHead>
                  <TableHead className="text-right">Capital</TableHead>
                  <TableHead className="text-right">Daily Loss $</TableHead>
                  <TableHead className="text-right">Max Loss $</TableHead>
                  <TableHead className="text-right">Split / Cycle</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs font-mono">
                {DEFAULT_SCALING_TIERS.map((tier) => {
                  const cap = Math.min(MAX_FIRM_ALLOCATION_USD, baseCapitalUsd * tier.multiplier);
                  return (
                    <TableRow key={tier.level}>
                      <TableCell className="font-sans font-semibold">{tier.name}</TableCell>
                      <TableCell className="text-right">{formatUsd(cap)}</TableCell>
                      <TableCell className="text-right">
                        {formatUsd((cap * targetAccount.maxDailyLossPct) / 100)}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatUsd((cap * targetAccount.maxDrawdownPct) / 100)}
                      </TableCell>
                      <TableCell className="text-right">
                        {tier.profitSplitPct}% · {tier.payoutCadenceDays}d
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Trophy className="h-4 w-4 text-primary" />
              Next-Tier Income Estimator
            </CardTitle>
            <CardDescription>Compare monthly take-home at your target monthly return</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Assumed Monthly Return</span>
                <span className="font-mono font-semibold">+{assumedMonthlyReturnPct}% / mo</span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                value={assumedMonthlyReturnPct}
                onChange={(e) => setAssumedMonthlyReturnPct(Number(e.target.value))}
                className="w-full accent-primary"
                aria-label="Assumed monthly return percentage"
              />
            </div>
            <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Current ({targetAccount.profitSplitPct}%)</span>
                <span className="font-mono font-semibold">{formatUsd(currentMonthlyTakeHome)}/mo</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Next Tier ({nextTierSplit}%)
                </span>
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatUsd(nextMonthlyTakeHome)}/mo
                </span>
              </div>
              <div className="flex justify-between border-t pt-2">
                <span className="font-medium text-foreground">Monthly Uplift</span>
                <span className="font-mono font-semibold text-primary">
                  +{formatUsd(Math.max(0, nextMonthlyTakeHome - currentMonthlyTakeHome))}/mo
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Scaling History Log */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Scaling History Log — {targetAccount.id}</CardTitle>
          <CardDescription>Audited capital upgrades and profit split adjustments</CardDescription>
        </CardHeader>
        <CardContent>
          {(targetAccount.scalingHistory?.length ?? 0) === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No scaling upgrades applied on {targetAccount.id} yet. Complete your first scaling
              milestone to record an upgrade here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Upgrade ID</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Tier</TableHead>
                    <TableHead className="text-right">Capital Expansion</TableHead>
                    <TableHead className="text-right">New Split</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="text-xs">
                  {targetAccount.scalingHistory?.map((h) => (
                    <TableRow key={h.id}>
                      <TableCell className="font-mono">{h.id}</TableCell>
                      <TableCell className="font-mono text-muted-foreground">{h.at}</TableCell>
                      <TableCell className="font-semibold">{h.tierLabel}</TableCell>
                      <TableCell className="text-right font-mono">
                        {formatUsd(h.fromUsd)} → {formatUsd(h.toUsd)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {h.newSplitPct}%
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
