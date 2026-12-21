"use client";

import { useMemo, useState } from "react";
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
  Flame,
  Info,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  Trophy,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ARCHETYPE_FEATURE_CATALOG,
  ARCHETYPE_SHORT_LABELS,
  formatDisplayCurrency,
  getEffectiveTraderArchetypes,
  type UiCurrency,
} from "@pfaas/platform-core";
import {
  computeDrawdownHeadroom,
  computePositionMetrics,
  evaluateConsistencyRule,
  evaluateNewsBlackout,
  evaluatePhasePromotion,
  resolveScalingMilestone,
  summarizeTradePerformance,
} from "@pfaas/platform-core/trader-math";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { formatCountLabel } from "@/components/shell/header-helpers";
import { buildDashboardNextStepSummary } from "@/lib/trader-flow-helpers";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";
import { useUiPreferences } from "@/lib/use-ui-preferences";
import {
  ECONOMIC_CALENDAR_EVENTS,
  MARKET_WATCH_QUOTES,
  flattenAllPositions,
  getActiveAccount,
  movePositionToBreakeven,
  partialClosePosition,
  promoteEvaluationAccount,
  simulateMarketTick,
  useTraderStore,
  type ClosedTrade,
  type EconomicCalendarItem,
} from "@/lib/trader-store";
import {
  AccountContextBar,
  KpiMetricCard,
  PageHeader,
  formatUsd,
  useUtcRolloverCountdown,
} from "@/components/trader/shared";

function symbolMatchesCurrency(symbol: string, currency: string): boolean {
  const s = symbol.toUpperCase();
  const c = currency.toUpperCase();
  if (s.includes(c)) return true;
  if (c === "USD" && (s === "NAS100" || s === "US30" || s === "SPX500" || s.startsWith("XAU") || s.startsWith("XAG") || s.startsWith("BTC") || s.startsWith("ETH"))) {
    return true;
  }
  return false;
}

function getExposedNewsEvent(
  symbol: string,
  imminentEvents: readonly EconomicCalendarItem[],
): EconomicCalendarItem | undefined {
  return imminentEvents.find((ev) => symbolMatchesCurrency(symbol, ev.currency));
}

function DualEquityCurveChart({
  data,
  startingBalance,
  dailyFloor,
  maxFloor,
  profitTargetEquity,
  currency,
}: {
  data: Array<{ day: string; equity: number; balance: number }>;
  startingBalance: number;
  dailyFloor: number;
  maxFloor: number;
  profitTargetEquity?: number;
  currency: UiCurrency;
}) {
  const [range, setRange] = useState<"ALL" | "5D" | "3D">("ALL");

  const slicedData = useMemo(() => {
    if (range === "5D") return data.slice(-5);
    if (range === "3D") return data.slice(-3);
    return data;
  }, [data, range]);

  if (slicedData.length === 0) {
    return (
      <div className="flex h-[260px] flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
        <span>No equity points recorded yet.</span>
        <Button variant="outline" size="sm" asChild>
          <Link href="/web-terminal">Place First Trade</Link>
        </Button>
      </div>
    );
  }

  const allValues = [
    ...slicedData.flatMap((d) => [d.equity, d.balance]),
    startingBalance,
    dailyFloor,
    maxFloor,
    ...(profitTargetEquity ? [profitTargetEquity] : []),
  ];
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(250, rawMax - rawMin);
  const domainMin = Math.floor(rawMin - span * 0.08);
  const domainMax = Math.ceil(rawMax + span * 0.08);
  const latestPoint = slicedData[slicedData.length - 1];

  return (
    <div data-testid="equity-curve-recharts" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            Equity:{" "}
            <span className="font-mono tabular-nums">
              {formatDisplayCurrency(latestPoint.equity, currency)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <span className="h-0.5 w-3 bg-sky-500" />
            Balance:{" "}
            <span className="font-mono tabular-nums">
              {formatDisplayCurrency(latestPoint.balance, currency)}
            </span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden flex-wrap items-center gap-2.5 text-[11px] text-muted-foreground sm:flex">
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
              <span className="h-0.5 w-2.5 border-t border-dashed border-amber-500" />
              Daily Floor
            </span>
            <span className="inline-flex items-center gap-1 text-destructive">
              <span className="h-0.5 w-2.5 border-t border-dashed border-destructive" />
              Max Floor
            </span>
            {profitTargetEquity ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <span className="h-0.5 w-2.5 border-t border-dashed border-emerald-600" />
                Target
              </span>
            ) : null}
          </div>
          <div
            className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-[11px]"
            role="group"
            aria-label="Chart range"
          >
            {(["ALL", "5D", "3D"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded px-2 py-0.5 font-mono font-medium transition-colors ${
                  range === r
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={slicedData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
            <defs>
              <linearGradient id="dashEqRechartsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.24} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="day"
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              domain={[domainMin, domainMax]}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
              width={74}
              tickFormatter={(val: number) =>
                formatDisplayCurrency(val, currency, { compact: true })
              }
            />
            <Tooltip
              content={({ active: isActive, payload, label }) => {
                if (!isActive || !payload || payload.length === 0) return null;
                const eq = Number(payload.find((p) => p.dataKey === "equity")?.value ?? 0);
                const bal = Number(payload.find((p) => p.dataKey === "balance")?.value ?? 0);
                return (
                  <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md">
                    <div className="mb-1 font-semibold text-foreground">{label}</div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-muted-foreground">Equity</span>
                      <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatDisplayCurrency(eq, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-muted-foreground">Balance</span>
                      <span className="font-mono font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                        {formatDisplayCurrency(bal, currency)}
                      </span>
                    </div>
                  </div>
                );
              }}
            />
            <ReferenceLine
              y={startingBalance}
              stroke="var(--muted-foreground)"
              strokeDasharray="4 4"
              strokeOpacity={0.65}
            />
            <ReferenceLine y={dailyFloor} stroke="#f59e0b" strokeDasharray="4 4" />
            <ReferenceLine y={maxFloor} stroke="#ef4444" strokeDasharray="4 4" />
            {profitTargetEquity ? (
              <ReferenceLine y={profitTargetEquity} stroke="#10b981" strokeDasharray="5 4" />
            ) : null}
            <Area
              type="monotone"
              dataKey="equity"
              stroke="#10b981"
              strokeWidth={2.25}
              fill="url(#dashEqRechartsFill)"
              activeDot={{ r: 5, fill: "#10b981" }}
            />
            <Line
              type="monotone"
              dataKey="balance"
              stroke="#0ea5e9"
              strokeWidth={1.75}
              strokeDasharray="5 3"
              dot={{ r: 2.5, fill: "#0ea5e9" }}
              activeDot={{ r: 4, fill: "#0ea5e9" }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const store = useTraderStore();
  const router = useRouter();
  const { toast } = useToast();
  const { prefs: uiPrefs, dir: localeDir } = useUiPreferences();
  const [inspectedTrade, setInspectedTrade] = useState<ClosedTrade | null>(null);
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
  const workingOrders = store.pendingOrders.filter(
    (o) => o.accountId === active.id && o.status === "working",
  );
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

  const baseCapitalUsd = active.baseCapitalUsd ?? active.startingBalance;
  const cumulativeReturnPct = Number(
    (
      ((active.equity - active.startingBalance + active.totalWithdrawnUsd) /
        baseCapitalUsd) *
      100
    ).toFixed(2),
  );
  const scaling = resolveScalingMilestone({
    baseCapitalUsd,
    cumulativeReturnPct: Math.max(0, cumulativeReturnPct),
    completedPayouts: active.completedPayouts,
  });

  const linkedCompetition =
    active.phase !== "competition"
      ? null
      : (store.competitions.find((c) => c.competitionAccountId === active.id) ??
        store.competitions.find((c) => c.joined && c.status === "live") ??
        store.competitions[0] ??
        null);

  const upcomingHighImpact = useMemo(
    () =>
      ECONOMIC_CALENDAR_EVENTS.filter((ev) => ev.impact === "high")
        .sort((a, b) => a.minutesUntil - b.minutesUntil)
        .slice(0, 3),
    [],
  );

  const imminentHighImpact = useMemo(
    () => ECONOMIC_CALENDAR_EVENTS.filter((ev) => ev.impact === "high" && ev.minutesUntil <= 30),
    [],
  );

  const exposureMetrics = (() => {
    let floatingPnl = 0;
    let totalSlRiskUsd = 0;
    let unprotectedCount = 0;
    let usedMarginUsd = 0;
    const riskByPosId = new Map<string, { riskUsd: number; hasSl: boolean; marginUsd: number }>();

    for (const pos of openPositions) {
      floatingPnl += pos.unrealizedPnl;
      const quote =
        store.quotes.find((q) => q.symbol === pos.symbol) ??
        MARKET_WATCH_QUOTES.find((q) => q.symbol === pos.symbol);
      const metrics = computePositionMetrics({
        symbol: pos.symbol,
        side: pos.side,
        lots: pos.lots,
        entryPrice: pos.openPrice,
        currentPrice: pos.currentPrice,
        stopLoss: pos.stopLoss,
        takeProfit: pos.takeProfit,
        pipValuePerLot: quote?.pipValuePerLot ?? 10,
        contractSizeUsd: quote?.contractSizeUsd ?? 100_000,
        leverage: active.leverage,
        commissionUsd: pos.commissionUsd,
        swapUsd: pos.swapUsd,
      });
      usedMarginUsd += metrics.marginRequiredUsd;
      const hasSl = pos.stopLoss > 0;
      if (!hasSl) {
        unprotectedCount += 1;
      } else {
        totalSlRiskUsd += metrics.riskUsd;
      }
      riskByPosId.set(pos.id, {
        riskUsd: metrics.riskUsd,
        hasSl,
        marginUsd: metrics.marginRequiredUsd,
      });
    }

    const freeMarginUsd = Math.max(0, active.equity - usedMarginUsd);
    const slRiskPctDailyBuffer =
      headroom.dailyBufferUsd > 0
        ? Number(((totalSlRiskUsd / headroom.dailyBufferUsd) * 100).toFixed(1))
        : 0;

    return {
      floatingPnl: Number(floatingPnl.toFixed(2)),
      totalSlRiskUsd: Number(totalSlRiskUsd.toFixed(2)),
      unprotectedCount,
      usedMarginUsd: Number(usedMarginUsd.toFixed(2)),
      freeMarginUsd: Number(freeMarginUsd.toFixed(2)),
      slRiskPctDailyBuffer,
      riskByPosId,
    };
  })();

  const netPnl = active.equity - active.startingBalance;
  const todayPnl = Number((active.equity - active.dailyStartEquity).toFixed(2));
  const withdrawableGrossUsd =
    active.phase === "funded" ? Math.max(0, active.balance - active.startingBalance) : 0;
  const withdrawableNetUsd = Number(
    ((withdrawableGrossUsd * active.profitSplitPct) / 100).toFixed(2),
  );

  const payoutBlockers: string[] = [];
  if (active.phase === "funded") {
    if (withdrawableGrossUsd <= 0) payoutBlockers.push("No positive closed balance above starting capital");
    if (openPositions.length > 0) {
      payoutBlockers.push(`${formatCountLabel(openPositions.length, "open position")} must be closed`);
    }
    if (active.tradingDaysCompleted < active.minTradingDays) {
      payoutBlockers.push(
        `Need ${formatCountLabel(active.minTradingDays - active.tradingDaysCompleted, "more trading day")}`,
      );
    }
    if (store.kyc.status !== "verified") payoutBlockers.push("KYC identity verification incomplete");
    if (!consistency.passesRule) {
      payoutBlockers.push(`Best day (${consistency.bestDaySharePct}%) exceeds 45% limit`);
    }
  }

  const rolloverIn = useUtcRolloverCountdown();
  const isCompetition = active.phase === "competition";
  const isFunded = active.phase === "funded";
  const isBreached = active.status === "breached";

  const dailyBufferTone: "positive" | "warning" | "danger" =
    isBreached || headroom.dailyUsedPct >= 80
      ? "danger"
      : headroom.dailyUsedPct >= 50
        ? "warning"
        : "positive";

  const maxBufferTone: "default" | "warning" | "danger" =
    isBreached || headroom.maxUsedPct >= 75
      ? "danger"
      : headroom.maxUsedPct >= 50
        ? "warning"
        : "default";

  const fourthKpiTone: "default" | "positive" | "warning" | "danger" = isBreached
    ? "danger"
    : isCompetition
      ? (linkedCompetition?.myRank ?? 999) <= (linkedCompetition?.prizeSpotsPaid ?? 25)
        ? "positive"
        : "default"
      : isFunded
        ? withdrawableNetUsd > 0
          ? "positive"
          : "default"
        : headroom.profitProgressPct >= 100
          ? "positive"
          : netPnl < 0
            ? "warning"
            : "default";

  const recentFiveTrades = closedTrades.slice(0, 5);
  const winnersReadyForBe = openPositions.filter(
    (p) => p.unrealizedPnl > 0 && p.stopLoss !== p.openPrice,
  );
  const profitTargetEquity =
    active.profitTargetPct > 0
      ? active.startingBalance * (1 + active.profitTargetPct / 100)
      : undefined;

  const { config: archetypeConfig, ops: archetypeOps } = useTenantArchetype();
  const effectiveArchetypes = useMemo(
    () => getEffectiveTraderArchetypes(archetypeConfig),
    [archetypeConfig],
  );
  const marketWorkspaceShortcuts = useMemo(
    () =>
      effectiveArchetypes.flatMap((arch) =>
        ARCHETYPE_FEATURE_CATALOG[arch].traderRoutes.map((r) => ({
          ...r,
          archetypeLabel: ARCHETYPE_SHORT_LABELS[arch],
        })),
      ),
    [effectiveArchetypes],
  );
  const heldSymbols = new Set(openPositions.map((p) => p.symbol.toUpperCase()));
  const heldEmbargos = archetypeOps.newsEvents.filter((ev) =>
    ev.affectedSymbols.some((s) => heldSymbols.has(s.toUpperCase())),
  );

  const nextStep = buildDashboardNextStepSummary({
    accountId: active.id,
    phase: active.phase,
    status: active.status,
    profitTargetUsd: headroom.profitTargetUsd,
    remainingProfitUsd: Math.max(0, headroom.profitTargetUsd - netPnl),
    tradingDaysRemaining: Math.max(0, active.minTradingDays - active.tradingDaysCompleted),
    promotionEligible: promotion.eligible,
    withdrawableNetUsd,
    payoutBlockers,
    competitionRank: linkedCompetition?.myRank ?? null,
    prizeSpotsPaid: linkedCompetition?.prizeSpotsPaid ?? 25,
  });

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <PageHeader
          title="Account Overview"
          description="Live equity, drawdown limits, open risk, and payout readiness."
          actions={
            <>
              <Button variant="outline" size="sm" asChild className="whitespace-nowrap">
                <Link href="/web-terminal">
                  <CandlestickChart className="mr-1.5 h-4 w-4" />
                  Web Terminal
                </Link>
              </Button>
              {isFunded ? (
                <Button size="sm" asChild className="whitespace-nowrap">
                  <Link href={`/payout-request?account=${active.id}`}>
                    <Wallet className="mr-1.5 h-4 w-4" />
                    Request Payout
                  </Link>
                </Button>
              ) : isCompetition ? (
                <Button size="sm" asChild className="whitespace-nowrap">
                  <Link href="/competitions">
                    <Trophy className="mr-1.5 h-4 w-4" />
                    Tournament Standings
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

        {!isBreached ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-card/60 px-3.5 py-2 text-xs">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span
                className={`font-semibold ${
                  nextStep.tone === "positive"
                    ? "text-emerald-700 dark:text-emerald-400"
                    : nextStep.tone === "warning"
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-primary"
                }`}
              >
                {nextStep.label}
              </span>
              <span aria-hidden="true" className="text-muted-foreground/50">·</span>
              <span className="text-muted-foreground">{nextStep.detail}</span>
            </div>
            <Link
              href={nextStep.actionHref}
              className="inline-flex shrink-0 items-center font-medium text-primary whitespace-nowrap hover:underline"
            >
              {nextStep.actionLabel}
              <ArrowUpRight className="ml-0.5 h-3.5 w-3.5" />
            </Link>
          </div>
        ) : null}
      </div>

      {isBreached ? (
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

      {/* Phase-aware News Blackout & Upcoming High-Impact Strip */}
      <div
        className={`flex flex-col gap-2.5 rounded-lg border px-3.5 py-2.5 ${
          newsAlert.restrictedActive && isFunded
            ? "border-destructive/40 bg-destructive/[0.06]"
            : newsAlert.restrictedActive
              ? "border-amber-500/35 bg-amber-500/[0.06]"
              : "border-border/70 bg-muted/30"
        }`}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-foreground/90">
            {newsAlert.restrictedActive && isFunded ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
            ) : newsAlert.restrictedActive ? (
              <Info className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <CalendarClock className="h-4 w-4 shrink-0 text-muted-foreground" />
            )}
            <span>
              {newsAlert.restrictedActive && newsAlert.activeEvent ? (
                <>
                  <span
                    className={`mr-1.5 font-semibold ${
                      isFunded ? "text-destructive" : "text-amber-700 dark:text-amber-400"
                    }`}
                  >
                    {isFunded ? "Funded news blackout" : "Evaluation news notice"}
                  </span>
                  <span aria-hidden="true" className="mr-1.5 text-muted-foreground/60">·</span>
                  <strong className="font-semibold">
                    {newsAlert.activeEvent.title} ({newsAlert.activeEvent.currency})
                  </strong>{" "}
                  in{" "}
                  <strong className="font-mono font-semibold tabular-nums">
                    {newsAlert.activeEvent.minutesUntil} min
                  </strong>{" "}
                  {isFunded
                    ? "— no new trades allowed within ±5 min on funded accounts."
                    : "— evaluation accounts can trade, expect wider spreads and slippage."}
                </>
              ) : (
                <>
                  <strong className="font-semibold">News blackout status:</strong> No active ±5 min
                  restriction right now ({isFunded ? "enforced on funded accounts" : "evaluation accounts unrestricted"}).
                </>
              )}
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

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/50 pt-2 text-[11px]">
          <span className="font-medium text-muted-foreground">Upcoming high-impact news:</span>
          {upcomingHighImpact.map((ev, idx) => (
            <span key={ev.id} className="inline-flex items-center gap-1.5 text-foreground">
              {idx > 0 ? (
                <span aria-hidden="true" className="mr-1 text-muted-foreground/50">·</span>
              ) : null}
              <span className="font-mono font-semibold text-destructive">{ev.currency}</span>
              <span className="max-w-[180px] truncate">{ev.title}</span>
              <span className="font-mono text-muted-foreground tabular-nums">
                {ev.minutesUntil < 60
                  ? `${ev.minutesUntil}m`
                  : `${Math.floor(ev.minutesUntil / 60)}h ${ev.minutesUntil % 60}m`}
              </span>
            </span>
          ))}
          {heldEmbargos.length > 0 ? (
            <span className="ml-auto font-mono font-semibold text-amber-700 dark:text-amber-400">
              Held Exposure Alert: {heldEmbargos[0].title} ({heldEmbargos[0].minutesFromNow}m)
            </span>
          ) : null}
        </div>
      </div>

      {/* Primary KPI Row */}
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
            hint={`Floor ${formatUsd(headroom.dailyFloorEquity)} · Reset ${archetypeConfig.terminology.dailyResetTime} ${archetypeConfig.terminology.dailyResetTimezone} (${rolloverIn})`}
            tone={dailyBufferTone}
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
            hint={`${archetypeConfig.riskEngine.drawdownMode.replace(/_/g, " ")} floor ${formatUsd(headroom.maxFloorEquity)} · Unit: ${archetypeConfig.terminology.sizeUnit}`}
            tone={maxBufferTone}
            icon={<TrendingUp className="h-4 w-4" />}
            className="h-full transition-colors group-hover:border-primary/45"
          />
        </Link>
        <Link
          href={
            isFunded
              ? `/payout-request?account=${active.id}`
              : isCompetition
                ? "/competitions"
                : "/objectives"
          }
          className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <KpiMetricCard
            label={
              isFunded
                ? "Net Trader Take-Home"
                : isCompetition
                  ? "Tournament Standing"
                  : "Target Progress"
            }
            value={
              isFunded
                ? formatUsd(withdrawableNetUsd)
                : isCompetition
                  ? `#${linkedCompetition?.myRank ?? "—"}`
                  : `${headroom.profitProgressPct}%`
            }
            hint={
              isFunded
                ? `Gross ${formatUsd(withdrawableGrossUsd)} @ ${active.profitSplitPct}% · Next ${active.nextPayoutEligibleDate}`
                : isCompetition
                  ? `${linkedCompetition?.myReturnPct ?? cumulativeReturnPct}% return · Top ${linkedCompetition?.prizeSpotsPaid ?? 25} paid`
                  : `Target ${formatUsd(headroom.profitTargetUsd)} (${active.profitTargetPct}%)`
            }
            tone={fourthKpiTone}
            icon={
              isFunded ? (
                <Wallet className="h-4 w-4" />
              ) : isCompetition ? (
                <Trophy className="h-4 w-4" />
              ) : (
                <Award className="h-4 w-4" />
              )
            }
            className="h-full transition-colors group-hover:border-primary/45"
          />
        </Link>
      </div>

      {/* Intraday Exposure & Margin Strip */}
      <div className="grid gap-3 rounded-xl border border-border/80 bg-card/80 p-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-0.5">
          <div className="text-[11px] font-medium text-muted-foreground">Today&apos;s P&amp;L</div>
          <div
            className={`font-mono text-sm font-semibold tabular-nums ${
              todayPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
            }`}
          >
            {formatUsd(todayPnl, true)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Start {formatUsd(active.dailyStartEquity)}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[11px] font-medium text-muted-foreground">Floating P&amp;L</div>
          <div
            className={`font-mono text-sm font-semibold tabular-nums ${
              exposureMetrics.floatingPnl >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-destructive"
            }`}
          >
            {formatUsd(exposureMetrics.floatingPnl, true)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {formatCountLabel(openPositions.length, "open position")}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[11px] font-medium text-muted-foreground">Stop-Loss Risk</div>
          <div
            className={`font-mono text-sm font-semibold tabular-nums ${
              exposureMetrics.unprotectedCount > 0 || exposureMetrics.slRiskPctDailyBuffer >= 60
                ? "text-destructive"
                : "text-foreground"
            }`}
          >
            {formatUsd(exposureMetrics.totalSlRiskUsd)}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              ({exposureMetrics.slRiskPctDailyBuffer}% of daily limit)
            </span>
          </div>
          <div className="text-[11px] text-muted-foreground">
            {exposureMetrics.unprotectedCount > 0 ? (
              <span className="font-medium text-destructive">
                {formatCountLabel(exposureMetrics.unprotectedCount, "position")} missing stop-loss
              </span>
            ) : (
              "All open trades have stop-loss set"
            )}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[11px] font-medium text-muted-foreground">Used / Free Margin</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-foreground">
            {formatUsd(exposureMetrics.usedMarginUsd)}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              / {formatUsd(exposureMetrics.freeMarginUsd)}
            </span>
          </div>
          <div className="text-[11px] text-muted-foreground">Leverage 1:{active.leverage}</div>
        </div>
        <div className="flex items-center justify-between sm:block space-y-0.5">
          <div>
            <div className="text-[11px] font-medium text-muted-foreground">Working Orders</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-foreground">
              {workingOrders.length} active
            </div>
          </div>
          <Link
            href="/trading-positions"
            className="inline-flex items-center text-[11px] font-medium text-primary hover:underline"
          >
            Positions &amp; orders
            <ArrowUpRight className="ml-0.5 h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Main Chart + Objectives */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Equity vs Balance Trajectory</CardTitle>
              <CardDescription>
                Account {active.id} mark-to-market equity against closed balance &amp; drawdown floors
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/performance-analytics">Deep Analytics</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <DualEquityCurveChart
              data={active.equitySeries}
              startingBalance={active.startingBalance}
              dailyFloor={headroom.dailyFloorEquity}
              maxFloor={headroom.maxFloorEquity}
              profitTargetEquity={profitTargetEquity}
              currency={uiPrefs.currency}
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
                <span className="text-muted-foreground">
                  Daily Loss Used ({active.maxDailyLossPct}% limit)
                </span>
                <span className="font-mono font-semibold tabular-nums">{headroom.dailyUsedPct}%</span>
              </div>
              <Progress value={headroom.dailyUsedPct} className="h-2" />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">
                  Max Drawdown Used ({active.maxDrawdownPct}% limit)
                </span>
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

            {isCompetition ? (
              <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/[0.06] p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between font-semibold text-foreground">
                  <span className="flex items-center gap-1.5">
                    <Trophy className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    {linkedCompetition?.title ?? "Monthly Prop Championship"}
                  </span>
                  <span className="font-mono text-indigo-700 dark:text-indigo-400">
                    Rank #{linkedCompetition?.myRank ?? "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>
                    Return:{" "}
                    <strong className="font-mono text-foreground">
                      {cumulativeReturnPct >= 0 ? "+" : ""}
                      {cumulativeReturnPct}%
                    </strong>
                  </span>
                  <span>
                    Prize Zone:{" "}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {(linkedCompetition?.myRank ?? 999) <= (linkedCompetition?.prizeSpotsPaid ?? 25)
                        ? `In Top ${linkedCompetition?.prizeSpotsPaid ?? 25}`
                        : `Outside Top ${linkedCompetition?.prizeSpotsPaid ?? 25}`}
                    </strong>
                  </span>
                </div>
                <Link
                  href="/competitions"
                  className="inline-flex items-center font-medium text-primary hover:underline"
                >
                  Open Competition Leaderboard
                  <ArrowUpRight className="ml-1 h-3 w-3" />
                </Link>
              </div>
            ) : active.profitTargetPct > 0 ? (
              <div className="space-y-2">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">
                      Profit Target ({active.profitTargetPct}%)
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {headroom.profitProgressPct}%
                    </span>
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
              <div className="space-y-2.5">
                <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between font-semibold text-foreground">
                    <span>Payout Readiness</span>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      {active.profitSplitPct}% Split
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-muted-foreground">Gross Profit</span>
                      <div className="font-mono font-semibold text-foreground">
                        {formatUsd(withdrawableGrossUsd)}
                      </div>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Net Take-Home</span>
                      <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatUsd(withdrawableNetUsd)}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Next Payout Date:{" "}
                    <strong className="font-mono text-foreground">
                      {active.nextPayoutEligibleDate}
                    </strong>
                  </div>
                  {payoutBlockers.length > 0 ? (
                    <div className="space-y-1 border-t border-border/50 pt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                      {payoutBlockers.slice(0, 2).map((b) => (
                        <div key={b} className="flex items-start gap-1">
                          <XCircle className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>{b}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 border-t border-border/50 pt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      All payout gates clear — ready to withdraw
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
                  <div className="flex items-center justify-between font-semibold text-foreground">
                    <span>{scaling.currentTier.name}</span>
                    <span className="font-mono text-primary">
                      {active.profitSplitPct}% Split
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
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Win Rate: <strong className="font-mono text-foreground">{perf.winRatePct}%</strong>
              </span>
              <span className="text-muted-foreground">
                Profit Factor: <strong className="font-mono tabular-nums text-foreground">{perf.profitFactor}</strong>
              </span>
              <span className="text-muted-foreground">
                Best Day:{" "}
                <strong
                  className={`font-mono ${
                    consistency.passesRule
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {consistency.bestDaySharePct}%
                </strong>
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Open Positions + Shortcuts */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Open Positions ({openPositions.length})</CardTitle>
              <CardDescription>Live exposure, stop-loss risk, and news alerts on {active.id}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {openPositions.length > 0 ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={winnersReadyForBe.length === 0}
                    className="whitespace-nowrap"
                    title={
                      winnersReadyForBe.length === 0
                        ? "No profitable positions eligible to move stop-loss to entry"
                        : `Move stop-loss to entry on ${formatCountLabel(winnersReadyForBe.length, "winning position")}`
                    }
                    onClick={() => {
                      let moved = 0;
                      for (const pos of winnersReadyForBe) {
                        if (movePositionToBreakeven(pos.id)) moved += 1;
                      }
                      toast({
                        title: `Moved ${formatCountLabel(moved, "winner")} to entry`,
                        description: "Stop losses locked at entry price.",
                      });
                    }}
                  >
                    Break-even winners
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive" size="sm" className="whitespace-nowrap">
                        Flatten All ({openPositions.length})
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Close all {formatCountLabel(openPositions.length, "open position")}?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          This immediately closes every open trade on {active.id} at current market
                          prices. Current floating P&amp;L is{" "}
                          <strong className="font-mono tabular-nums text-foreground">
                            {formatUsd(exposureMetrics.floatingPnl, true)}
                          </strong>
                          . This action cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          onClick={() => {
                            const closedCount = flattenAllPositions(active.id);
                            toast({
                              title: `Closed ${formatCountLabel(closedCount, "open position")}`,
                              description: `Account ${active.id} is now flat.`,
                            });
                          }}
                        >
                          Close all positions
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                className="whitespace-nowrap"
                onClick={() => {
                  simulateMarketTick("random");
                  toast({
                    title: "Quotes refreshed",
                    description: "Open positions and equity updated to latest prices.",
                  });
                }}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Refresh quotes
              </Button>
              <Button variant="outline" size="sm" asChild className="whitespace-nowrap">
                <Link href="/trading-positions">Manage All</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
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
                    <TableHead className="text-right">Risk-to-SL</TableHead>
                    <TableHead className="text-right">Unrealized</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {openPositions.map((pos) => {
                    const riskInfo = exposureMetrics.riskByPosId.get(pos.id);
                    const newsHit = getExposedNewsEvent(pos.symbol, imminentHighImpact);
                    const canMoveBe = pos.unrealizedPnl > 0 && pos.stopLoss !== pos.openPrice;
                    return (
                      <TableRow
                        key={pos.id}
                        className={newsHit ? "bg-amber-500/[0.04]" : undefined}
                      >
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold">{pos.symbol}</span>
                            {newsHit ? (
                              <Badge
                                variant="outline"
                                className="border-amber-500/50 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-700 dark:text-amber-400"
                                title={`Exposed to ${newsHit.title} (${newsHit.currency}) in ${newsHit.minutesUntil}m`}
                              >
                                <Flame className="mr-0.5 h-2.5 w-2.5" />
                                News {newsHit.minutesUntil}m
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs font-semibold">
                          <span
                            className={
                              pos.side === "BUY"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-destructive"
                            }
                          >
                            {pos.side}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          {pos.lots.toFixed(2)}
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">{pos.openPrice}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                          {pos.stopLoss > 0 ? pos.stopLoss : "—"} /{" "}
                          {pos.takeProfit > 0 ? pos.takeProfit : "—"}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {!riskInfo?.hasSl ? (
                            <span className="font-sans text-[11px] font-semibold text-destructive">
                              No stop-loss
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              {formatUsd(riskInfo.riskUsd)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell
                          className={`text-right font-mono font-semibold tabular-nums ${
                            pos.unrealizedPnl >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(pos.unrealizedPnl, true)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {pos.stopLoss !== pos.openPrice ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="whitespace-nowrap"
                                disabled={!canMoveBe}
                                title={
                                  canMoveBe
                                    ? `Move ${pos.symbol} stop-loss to entry (${pos.openPrice})`
                                    : "Position must be in profit to move stop-loss to entry"
                                }
                                aria-label={`Move ${pos.symbol} stop loss to breakeven`}
                                onClick={() => {
                                  if (!canMoveBe) return;
                                  const moved = movePositionToBreakeven(pos.id);
                                  if (moved) {
                                    toast({
                                      title: `Stop-loss moved to entry (${moved.openPrice})`,
                                      description: `${pos.symbol} risk protected at entry.`,
                                    });
                                  }
                                }}
                              >
                                To entry
                              </Button>
                            ) : (
                              <span className="px-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                At entry
                              </span>
                            )}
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
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Trader Workflow Shortcuts</CardTitle>
            <CardDescription>
              Active firm markets:{" "}
              {effectiveArchetypes.map((a) => ARCHETYPE_SHORT_LABELS[a]).join(" · ")}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5">
            {marketWorkspaceShortcuts
              .filter((s) => s.href !== "/risk-calculator" && s.href !== "/economic-calendar")
              .slice(0, 4)
              .map((shortcut) => (
                <Button key={shortcut.href} variant="outline" className="justify-between" asChild>
                  <Link href={shortcut.href}>
                    <span className="flex min-w-0 items-center gap-2">
                      <Layers className="h-4 w-4 shrink-0 text-primary" />
                      <span className="truncate">{shortcut.label}</span>
                      <span className="hidden shrink-0 text-[11px] font-normal text-muted-foreground sm:inline">
                        · {shortcut.archetypeLabel}
                      </span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </Button>
              ))}
            <Button variant="outline" className="justify-between" asChild>
              <Link href="/risk-calculator">
                <span className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-primary" />
                  Position Size &amp; Risk Guard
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
                  Trading Journal ({store.journal.filter((j) => j.accountId === active.id).length})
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

      {/* Consistency & Recent 5 Closed Trades */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Consistency Score &amp; Recent Closed Trades</CardTitle>
            <CardDescription>
              Best trading day share ≤ 45% check plus your latest 5 closed executions on {active.id}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={consistency.passesRule ? "secondary" : "destructive"}>
              Best Day: {consistency.bestDaySharePct}% / 45%
            </Badge>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/trade-history">Full History</Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 rounded-lg border border-border/70 bg-muted/30 p-3 sm:grid-cols-4 text-xs">
            <div>
              <div className="text-muted-foreground">Best Day P&amp;L</div>
              <div className="font-mono font-semibold text-foreground">
                {formatUsd(consistency.bestDayPnlUsd, true)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {consistency.bestDayDate ?? "No positive day yet"}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Total Positive Profit</div>
              <div className="font-mono font-semibold text-foreground">
                {formatUsd(consistency.totalPositiveProfitUsd)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Across {formatCountLabel(closedTrades.length, "closed trade")}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Consistency Status</div>
              <div
                className={`font-semibold ${
                  consistency.passesRule
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {consistency.passesRule ? "Compliant (≤ 45%)" : "Action Needed (> 45%)"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {consistency.passesRule
                  ? "Cleared for payout / phase audit"
                  : `Need +${formatUsd(consistency.additionalProfitNeededUsd)} more profit`}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Avg R / Expectancy</div>
              <div className="font-mono font-semibold tabular-nums text-foreground">
                {perf.avgRMultiple >= 0 ? "+" : ""}
                {perf.avgRMultiple}R · {formatUsd(perf.expectancyUsd, true)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Win Rate {perf.winRatePct}% · Profit Factor {perf.profitFactor}
              </div>
            </div>
          </div>

          {recentFiveTrades.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2.5 rounded-lg border border-dashed border-border py-8 text-center">
              <CandlestickChart className="h-6 w-6 text-muted-foreground/60" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-foreground">
                  No closed trades on {active.id} yet
                </p>
                <p className="text-xs text-muted-foreground">
                  Execute your first setup on the Web Terminal to unlock consistency scoring and R-multiple analytics.
                </p>
              </div>
              <Button size="sm" asChild>
                <Link href="/web-terminal">
                  <CandlestickChart className="me-1.5 h-3.5 w-3.5" />
                  Open Web Terminal
                </Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ticket</TableHead>
                    <TableHead>Symbol</TableHead>
                    <TableHead>Side</TableHead>
                    <TableHead>Setup</TableHead>
                    <TableHead>Closed (UTC)</TableHead>
                    <TableHead className="text-end">R-Mult</TableHead>
                    <TableHead className="text-end">Net P&amp;L</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentFiveTrades.map((tr) => (
                    <TableRow
                      key={tr.id}
                      data-testid={`closed-trade-row-${tr.id}`}
                      onClick={() => setInspectedTrade(tr)}
                      className="cursor-pointer transition-colors hover:bg-muted/50"
                    >
                      <TableCell className="font-mono text-xs font-medium text-primary">
                        {tr.id}
                      </TableCell>
                      <TableCell className="font-mono font-semibold">{tr.symbol}</TableCell>
                      <TableCell className="text-xs font-semibold">
                        <span
                          className={
                            tr.side === "BUY"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }
                        >
                          {tr.side}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{tr.setupTag}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {tr.closedAt}
                      </TableCell>
                      <TableCell
                        className={`text-end font-mono text-xs tabular-nums ${
                          (tr.rMultiple ?? 0) >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {(tr.rMultiple ?? 0) >= 0 ? "+" : ""}
                        {(tr.rMultiple ?? 0).toFixed(2)}R
                      </TableCell>
                      <TableCell
                        className={`text-end font-mono font-semibold tabular-nums ${
                          tr.netPnl >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {formatDisplayCurrency(tr.netPnl, uiPrefs.currency, { signed: true })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Slide-Over Trade Inspection Sheet Drawer */}
      <Sheet
        open={Boolean(inspectedTrade)}
        onOpenChange={(open) => {
          if (!open) setInspectedTrade(null);
        }}
      >
        <SheetContent
          data-testid="trade-inspector-sheet"
          side={localeDir === "rtl" ? "left" : "right"}
          className="flex w-full flex-col gap-5 sm:max-w-md"
        >
          {inspectedTrade ? (
            <>
              <SheetHeader className="border-b border-border/70 pb-4">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={inspectedTrade.side === "BUY" ? "secondary" : "destructive"}
                    className="font-mono text-[11px]"
                  >
                    {inspectedTrade.side}
                  </Badge>
                  <SheetTitle className="font-mono text-lg">
                    {inspectedTrade.symbol} · {inspectedTrade.id}
                  </SheetTitle>
                </div>
                <SheetDescription>
                  Closed {inspectedTrade.closedAt} · Setup: {inspectedTrade.setupTag}
                </SheetDescription>
              </SheetHeader>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-border/80 bg-card p-3">
                  <div className="text-muted-foreground">Net P&amp;L</div>
                  <div
                    className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                      inspectedTrade.netPnl >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-destructive"
                    }`}
                  >
                    {formatDisplayCurrency(inspectedTrade.netPnl, uiPrefs.currency, { signed: true })}
                  </div>
                </div>
                <div className="rounded-lg border border-border/80 bg-card p-3">
                  <div className="text-muted-foreground">R-Multiple</div>
                  <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-foreground">
                    {(inspectedTrade.rMultiple ?? 0) >= 0 ? "+" : ""}
                    {(inspectedTrade.rMultiple ?? 0).toFixed(2)}R
                  </div>
                </div>
                <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                  <div className="text-muted-foreground">Entry Price</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums">
                    {inspectedTrade.entryPrice}
                  </div>
                </div>
                <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                  <div className="text-muted-foreground">Exit Price</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums">
                    {inspectedTrade.exitPrice}
                  </div>
                </div>
                <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                  <div className="text-muted-foreground">Position Size</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums">
                    {inspectedTrade.lots.toFixed(2)} {archetypeConfig.terminology.sizeUnit}
                  </div>
                </div>
                <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                  <div className="text-muted-foreground">Account</div>
                  <div className="mt-0.5 font-mono font-semibold">{inspectedTrade.accountId}</div>
                </div>
              </div>

              <div className="mt-auto flex flex-col gap-2 border-t border-border/70 pt-4 sm:flex-row">
                <Button size="sm" className="flex-1" asChild>
                  <Link href={`/trade-detail?id=${inspectedTrade.id}`}>
                    Full Execution Audit
                    <ArrowUpRight className="ms-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
                <Button size="sm" variant="outline" className="flex-1" asChild>
                  <Link href="/trading-journal">
                    <BookOpen className="me-1.5 h-3.5 w-3.5" />
                    Log to Journal
                  </Link>
                </Button>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
