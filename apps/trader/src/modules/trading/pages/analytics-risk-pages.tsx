"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  BellRing,
  BookOpen,
  Brain,
  Calculator,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Flame,
  Gauge,
  Image as ImageIcon,
  ListChecks,
  Lock,
  Pencil,
  Play,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
  getSymbolDecimals,
  getSymbolPipStep,
  summarizeTradePerformance,
} from "@pfaas/platform-core/trader-math";
import { BarSeries } from "@pfaas/ui/platform-charts";
import {
  TraderDrawdownBufferChart,
  TraderEquityCurveChart,
  TraderSignedBarChart,
} from "@/components/charts/trader-analytics-charts";
import { TraderDetailDrawer, TraderEmptyState } from "@/components/trader/page-micro-states";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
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
import { formatCountLabel } from "@/components/shell/header-helpers";
import {
  ECONOMIC_CALENDAR_EVENTS,
  MARKET_WATCH_QUOTES,
  addJournalEntry,
  addTradingPlanRule,
  deleteJournalEntry,
  deleteTradingPlanRule,
  getActiveAccount,
  movePositionToBreakeven,
  partialClosePosition,
  toggleTradingPlanRule,
  updateJournalEntry,
  updateProfileSettings,
  useTraderStore,
  type EconomicCalendarItem,
  type JournalEntry,
  type TradingPlanRule,
} from "@/lib/trader-store";
import { classifyMarketAsset, resolveLatestTradeMonth } from "@/lib/trader-flow-helpers";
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
  if (
    c === "USD" &&
    (s === "NAS100" ||
      s === "US30" ||
      s === "SPX500" ||
      s.startsWith("XAU") ||
      s.startsWith("XAG") ||
      s.startsWith("BTC") ||
      s.startsWith("ETH"))
  ) {
    return true;
  }
  return false;
}

function affectedInstrumentsForCurrency(currency: string): string[] {
  switch (currency.toUpperCase()) {
    case "USD":
      return ["EURUSD", "XAUUSD", "NAS100", "US30", "USDJPY"];
    case "EUR":
      return ["EURUSD"];
    case "GBP":
      return ["GBPUSD"];
    case "JPY":
      return ["USDJPY"];
    case "CAD":
      return ["USDCAD", "US30"];
    default:
      return ["EURUSD"];
  }
}

function computeExecutionGrade(entry: JournalEntry): { grade: string; tone: string } {
  const mistakes = entry.mistakeTags?.length ?? 0;
  let score = entry.followedPlan ? 85 : 55;
  score -= mistakes * 12;
  if (entry.emotion === "Calm & Disciplined") score += 12;
  if (entry.emotion === "FOMO" || entry.emotion === "Frustrated") score -= 10;
  if (entry.rResult >= 2) score += 5;

  if (score >= 95) return { grade: "A+", tone: "text-emerald-700 dark:text-emerald-400 border-emerald-500/40 bg-emerald-500/10" };
  if (score >= 85) return { grade: "A", tone: "text-emerald-700 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/5" };
  if (score >= 72) return { grade: "B", tone: "text-sky-700 dark:text-sky-400 border-sky-500/30 bg-sky-500/5" };
  if (score >= 60) return { grade: "C", tone: "text-amber-700 dark:text-amber-400 border-amber-500/30 bg-amber-500/5" };
  return { grade: "D", tone: "text-destructive border-destructive/40 bg-destructive/10" };
}

/* ========================================================================== */
/* 1. RISK CALCULATOR PAGE                                                    */
/* ========================================================================== */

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
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [inputMode, setInputMode] = useState<"pips" | "prices">("pips");
  const [riskMode, setRiskMode] = useState<"pct" | "usd">("pct");
  const [riskPct, setRiskPct] = useState(initialRiskPct);
  const [fixedRiskUsd, setFixedRiskUsd] = useState(
    String(Math.round((active.equity * (Number(initialRiskPct) || 0.75)) / 100)),
  );
  const [stopLossPips, setStopLossPips] = useState("22");
  const [targetRr, setTargetRr] = useState("2.0");

  const quote = store.quotes.find((q) => q.symbol === symbol) ?? store.quotes[0];
  const pipStep = getSymbolPipStep(symbol);
  const dec = getSymbolDecimals(symbol);

  const defaultEntry = side === "BUY" ? quote.ask : quote.bid;
  const [entryPriceInput, setEntryPriceInput] = useState(defaultEntry.toFixed(dec));
  const [slPriceInput, setSlPriceInput] = useState(
    (side === "BUY" ? defaultEntry - 22 * pipStep : defaultEntry + 22 * pipStep).toFixed(dec),
  );
  const [tpPriceInput, setTpPriceInput] = useState(
    (side === "BUY" ? defaultEntry + 44 * pipStep : defaultEntry - 44 * pipStep).toFixed(dec),
  );

  const syncPriceInputsForSymbol = (nextSymbol: string, nextSide: "BUY" | "SELL") => {
    const q = store.quotes.find((item) => item.symbol === nextSymbol) ?? store.quotes[0];
    const p = getSymbolPipStep(nextSymbol);
    const d = getSymbolDecimals(nextSymbol);
    const ent = nextSide === "BUY" ? q.ask : q.bid;
    const pips = Math.max(5, Number(stopLossPips) || 22);
    setEntryPriceInput(ent.toFixed(d));
    setSlPriceInput((nextSide === "BUY" ? ent - pips * p : ent + pips * p).toFixed(d));
    setTpPriceInput((nextSide === "BUY" ? ent + pips * 2 * p : ent - pips * 2 * p).toFixed(d));
  };

  const effectiveSlPips =
    inputMode === "pips"
      ? Math.max(1, Number(stopLossPips) || 10)
      : Math.max(
          1,
          Number(
            (
              Math.abs((Number(entryPriceInput) || defaultEntry) - (Number(slPriceInput) || defaultEntry)) /
              pipStep
            ).toFixed(1),
          ),
        );

  const effectiveTpPips =
    inputMode === "pips"
      ? effectiveSlPips * Math.max(0.5, Number(targetRr) || 2)
      : Math.max(
          1,
          Number(
            (
              Math.abs((Number(tpPriceInput) || defaultEntry) - (Number(entryPriceInput) || defaultEntry)) /
              pipStep
            ).toFixed(1),
          ),
        );

  const effectiveRiskPct =
    riskMode === "pct"
      ? Math.max(0.05, Number(riskPct) || 0.5)
      : Number((((Math.max(10, Number(fixedRiskUsd) || 250)) / Math.max(1, active.equity)) * 100).toFixed(3));

  const calc = calculatePositionRisk({
    accountBalance: active.equity,
    riskPct: effectiveRiskPct,
    stopLossPips: effectiveSlPips,
    pipValuePerLot: quote.pipValuePerLot,
    contractSizeUsd: quote.contractSizeUsd,
    leverage: active.leverage,
    dailyRemainingUsd: headroom.dailyBufferUsd,
    maxDrawdownRemainingUsd: headroom.maxBufferUsd,
  });

  // Stacked open risk on active account
  const existingOpenSlRiskUsd = store.positions
    .filter((p) => p.accountId === active.id && p.stopLoss > 0)
    .reduce((sum, p) => {
      const q = store.quotes.find((i) => i.symbol === p.symbol) ?? quote;
      const m = computePositionMetrics({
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
      });
      return sum + m.riskUsd;
    }, 0);

  const stackedRiskUsd = Number((existingOpenSlRiskUsd + calc.riskAmountUsd).toFixed(2));
  const stackedPctDaily =
    headroom.dailyBufferUsd > 0
      ? Number(((stackedRiskUsd / headroom.dailyBufferUsd) * 100).toFixed(1))
      : 100;
  const stackedBreachesDaily = stackedRiskUsd >= headroom.dailyBufferUsd;

  // Spread & Commission Net R:R + Breakeven Win Rate
  const spreadCostUsd = Number((quote.spreadPips * quote.pipValuePerLot * calc.recommendedLots).toFixed(2));
  const commissionCostUsd = Number((7 * calc.recommendedLots).toFixed(2));
  const totalCostUsd = Number((spreadCostUsd + commissionCostUsd).toFixed(2));
  const grossRr = effectiveSlPips > 0 ? effectiveTpPips / effectiveSlPips : 2;
  const grossRewardUsd = calc.riskAmountUsd * grossRr;
  const netRewardUsd = Math.max(0, grossRewardUsd - totalCostUsd);
  const netRiskUsd = calc.riskAmountUsd + totalCostUsd;
  const netRr = netRiskUsd > 0 ? Number((netRewardUsd / netRiskUsd).toFixed(2)) : 0;
  const breakevenWinRatePct = netRr > 0 ? Number(((1 / (1 + netRr)) * 100).toFixed(1)) : 50;

  // News Blackout check for selected symbol
  const symbolNewsHit = ECONOMIC_CALENDAR_EVENTS.find(
    (ev) => ev.impact === "high" && ev.minutesUntil <= 15 && symbolMatchesCurrency(symbol, ev.currency),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Position Size & Drawdown Risk Calculator"
        description="Compute exact lot sizing by pips or price levels, verify stacked open risk, net R:R after fees, and live news blackouts."
      />
      <AccountContextBar />

      {symbolNewsHit ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs ${
            active.phase === "funded"
              ? "border-destructive/40 bg-destructive/[0.06] text-destructive"
              : "border-amber-500/40 bg-amber-500/[0.08] text-amber-800 dark:text-amber-300"
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong>
                {active.phase === "funded" ? "Funded Blackout Alert" : "News Caution"} on {symbol}:
              </strong>{" "}
              {symbolNewsHit.currency} {symbolNewsHit.title} releases in{" "}
              <strong className="font-mono">{symbolNewsHit.minutesUntil} min</strong> (±5 min window).
            </span>
          </div>
          <Link href="/economic-calendar" className="font-medium underline">
            View Calendar
          </Link>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calculator className="h-4 w-4 text-primary" />
              Trade Risk Parameters
            </CardTitle>
            <CardDescription>
              Uses {active.id} live equity ({formatUsd(active.equity)}) at 1:{active.leverage}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0 space-y-1">
                <Label>Instrument</Label>
                <Select
                  value={symbol}
                  onValueChange={(nextSym) => {
                    setSymbol(nextSym);
                    syncPriceInputsForSymbol(nextSym, side);
                  }}
                >
                  <SelectTrigger className="w-full truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {store.quotes.map((q) => (
                      <SelectItem key={q.symbol} value={q.symbol}>
                        {q.symbol} (${q.pipValuePerLot}/pip)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Direction</Label>
                <div className="grid grid-cols-2 gap-1 rounded-md border p-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={side === "BUY" ? "default" : "ghost"}
                    className="h-8 text-xs"
                    onClick={() => {
                      setSide("BUY");
                      syncPriceInputsForSymbol(symbol, "BUY");
                    }}
                  >
                    BUY
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={side === "SELL" ? "destructive" : "ghost"}
                    className="h-8 text-xs"
                    onClick={() => {
                      setSide("SELL");
                      syncPriceInputsForSymbol(symbol, "SELL");
                    }}
                  >
                    SELL
                  </Button>
                </div>
              </div>
            </div>

            {/* % Equity vs Fixed $ toggle */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="rc-risk-input">
                  {riskMode === "pct" ? "Risk per Trade (% Equity)" : "Fixed Dollar Risk ($)"}
                </Label>
                <div className="inline-flex rounded border p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setRiskMode("pct")}
                    className={`rounded px-2 py-0.5 ${riskMode === "pct" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    % Eq
                  </button>
                  <button
                    type="button"
                    onClick={() => setRiskMode("usd")}
                    className={`rounded px-2 py-0.5 ${riskMode === "usd" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    Fixed $
                  </button>
                </div>
              </div>
              {riskMode === "pct" ? (
                <>
                  <Input
                    id="rc-risk-input"
                    type="number"
                    step="0.05"
                    min="0.1"
                    max="10"
                    value={riskPct}
                    onChange={(e) => setRiskPct(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-1 pt-1">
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
                </>
              ) : (
                <Input
                  id="rc-risk-input"
                  type="number"
                  step="50"
                  min="10"
                  value={fixedRiskUsd}
                  onChange={(e) => setFixedRiskUsd(e.target.value)}
                />
              )}
            </div>

            {/* By Pips vs By Price Levels toggle */}
            <div className="space-y-2 border-t pt-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Stop / Target Mode</Label>
                <div className="inline-flex rounded border p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setInputMode("pips")}
                    className={`rounded px-2 py-0.5 ${inputMode === "pips" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    By Pips
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode("prices")}
                    className={`rounded px-2 py-0.5 ${inputMode === "prices" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    By Price Levels
                  </button>
                </div>
              </div>

              {inputMode === "pips" ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="rc-sl-pips" className="text-xs">
                      SL Distance (Pips)
                    </Label>
                    <Input
                      id="rc-sl-pips"
                      type="number"
                      step="1"
                      min="1"
                      value={stopLossPips}
                      onChange={(e) => setStopLossPips(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rc-rr" className="text-xs">
                      Target R:R
                    </Label>
                    <Input
                      id="rc-rr"
                      type="number"
                      step="0.25"
                      min="0.5"
                      value={targetRr}
                      onChange={(e) => setTargetRr(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="rc-ent" className="text-[11px]">
                      Entry
                    </Label>
                    <Input
                      id="rc-ent"
                      type="number"
                      step="any"
                      value={entryPriceInput}
                      onChange={(e) => setEntryPriceInput(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rc-slp" className="text-[11px]">
                      Stop Loss
                    </Label>
                    <Input
                      id="rc-slp"
                      type="number"
                      step="any"
                      value={slPriceInput}
                      onChange={(e) => setSlPriceInput(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rc-tpp" className="text-[11px]">
                      Take Profit
                    </Label>
                    <Input
                      id="rc-tpp"
                      type="number"
                      step="any"
                      value={tpPriceInput}
                      onChange={(e) => setTpPriceInput(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
              <div className="flex justify-between">
                <span>Stop-loss / target:</span>
                <strong className="font-mono tabular-nums text-foreground">
                  {effectiveSlPips} pips / {effectiveTpPips.toFixed(1)} pips
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Daily loss buffer left:</span>
                <strong className="font-mono tabular-nums text-foreground">
                  {formatUsd(headroom.dailyBufferUsd)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Current open risk:</span>
                <strong className="font-mono tabular-nums text-foreground">
                  {formatUsd(existingOpenSlRiskUsd)}
                </strong>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Recommended Lot Size &amp; Combined Risk Check
              </CardTitle>
              <CardDescription>
                {side} {symbol} · {quote.spreadPips} pip spread + $7/lot round-trip fee included
              </CardDescription>
            </div>
            <Badge
              variant={
                stackedBreachesDaily || calc.riskLevel === "breach-risk"
                  ? "destructive"
                  : calc.riskLevel === "elevated"
                    ? "secondary"
                    : "default"
              }
            >
              {stackedBreachesDaily
                ? "Over daily limit"
                : calc.riskLevel === "safe"
                  ? "Within limits"
                  : calc.riskLevel === "elevated"
                    ? "High risk"
                    : "Breach risk"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            {stackedBreachesDaily ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>Combined risk warning:</strong> Adding {formatUsd(calc.riskAmountUsd)} to
                  your current {formatUsd(existingOpenSlRiskUsd)} open stop-loss risk totals{" "}
                  <strong>{formatUsd(stackedRiskUsd)}</strong> ({stackedPctDaily}% of your daily limit).
                  If all stops hit together, your daily loss limit would breach.
                </span>
              </div>
            ) : calc.warningText ? (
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
                <div className="text-xs text-muted-foreground">Total Open + New Risk</div>
                <div
                  className={`mt-1 font-serif text-2xl font-semibold tabular-nums ${
                    stackedBreachesDaily ? "text-destructive" : "text-foreground"
                  }`}
                >
                  {formatUsd(stackedRiskUsd)}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {stackedPctDaily}% of daily limit (New trade: {formatUsd(calc.riskAmountUsd)})
                </div>
              </div>
              <div className="rounded-xl border border-border p-4">
                <div className="text-xs text-muted-foreground">Reward : Risk (After Fees)</div>
                <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  1 : {netRr}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Break-even at {breakevenWinRatePct}% win rate · Fees {formatUsd(totalCostUsd)}
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-xs text-muted-foreground">Net 1R Profit (after fees)</div>
                <div className="font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUsd(Math.max(0, calc.tp1ProfitUsd - totalCostUsd), true)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-xs text-muted-foreground">Net 2R Profit (after fees)</div>
                <div className="font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUsd(Math.max(0, calc.tp2ProfitUsd - totalCostUsd), true)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-xs text-muted-foreground">Est. Margin Required</div>
                <div className="font-mono text-base font-semibold tabular-nums text-foreground">
                  {formatUsd(calc.estimatedMarginUsd)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2">
              <Button variant="outline" asChild>
                <Link href="/simulator">Monte Carlo Simulator</Link>
              </Button>
              <Button asChild>
                <Link
                  href={`/web-terminal?symbol=${encodeURIComponent(symbol)}&side=${side}&lots=${calc.recommendedLots.toFixed(2)}&slPips=${Math.max(1, Math.round(effectiveSlPips))}`}
                >
                  Stage {side} {calc.recommendedLots.toFixed(2)} Lots in Terminal
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* 2. RISK DASHBOARD PAGE                                                     */
/* ========================================================================== */

export function RiskDashboardPage() {
  const store = useTraderStore();
  const { toast } = useToast();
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

  const [pdllPct, setPdllPct] = useState(
    String(store.profile.personalDailyLossLimitPct ?? 2.5),
  );
  const [pdptPct, setPdptPct] = useState(
    String(store.profile.personalDailyProfitTargetPct ?? 3.0),
  );
  const [autoFlatten, setAutoFlatten] = useState(
    Boolean(store.profile.autoFlattenOnPersonalLimit ?? true),
  );
  const [whatIfLossUsd, setWhatIfLossUsd] = useState<number>(1000);
  const [inspectedRiskPosId, setInspectedRiskPosId] = useState<string | null>(null);

  const positions = store.positions.filter((p) => p.accountId === active.id);
  const trades = store.closedTrades.filter((t) => t.accountId === active.id);
  const consistency = evaluateConsistencyRule(trades, 45);
  const rolloverRemaining = useUtcRolloverCountdown();

  const positionRisks = positions.map((p) => {
    const q =
      store.quotes.find((item) => item.symbol === p.symbol) ??
      MARKET_WATCH_QUOTES.find((item) => item.symbol === p.symbol) ??
      store.quotes[0];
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
    const newsHit = ECONOMIC_CALENDAR_EVENTS.find(
      (ev) => ev.impact === "high" && ev.minutesUntil <= 15 && symbolMatchesCurrency(p.symbol, ev.currency),
    );
    return { pos: p, metrics, hasSl: p.stopLoss > 0, newsHit };
  });

  const unprotectedPositions = positionRisks.filter((r) => !r.hasSl);
  const newsExposedPositions = positionRisks.filter((r) => Boolean(r.newsHit));

  const totalOpenSlRiskUsd = Number(
    positionRisks.reduce((s, r) => s + (r.hasSl ? r.metrics.riskUsd : 0), 0).toFixed(2),
  );
  const totalMarginUsd = Number(
    positionRisks.reduce((s, r) => s + r.metrics.marginRequiredUsd, 0).toFixed(2),
  );
  const marginLevelPct =
    totalMarginUsd > 0 ? Math.round((active.equity / totalMarginUsd) * 100) : null;

  const worstCaseEquityAfterStops = Number((active.balance - totalOpenSlRiskUsd).toFixed(2));
  const worstCaseDailySafe =
    unprotectedPositions.length === 0 && worstCaseEquityAfterStops > dd.dailyFloorEquity;

  // Correlated Exposure Buckets
  const correlatedExposure = (() => {
    let usdNetLots = 0;
    let metalsNetLots = 0;
    let indicesNetLots = 0;
    let cryptoNetLots = 0;

    for (const { pos } of positionRisks) {
      const dir = pos.side === "BUY" ? 1 : -1;
      const cls = classifyMarketAsset(pos.symbol);
      if (cls === "Metals") {
        metalsNetLots += dir * pos.lots;
        usdNetLots -= dir * pos.lots;
      } else if (cls === "Indices") {
        indicesNetLots += dir * pos.lots;
      } else if (cls === "Crypto") {
        cryptoNetLots += dir * pos.lots;
      } else {
        if (pos.symbol.startsWith("USD")) usdNetLots += dir * pos.lots;
        else if (pos.symbol.endsWith("USD")) usdNetLots -= dir * pos.lots;
      }
    }
    return [
      { bucket: "Net USD Exposure", lots: Number(usdNetLots.toFixed(2)) },
      { bucket: "Metals (XAU/XAG)", lots: Number(metalsNetLots.toFixed(2)) },
      { bucket: "US Equity Indices", lots: Number(indicesNetLots.toFixed(2)) },
      { bucket: "Crypto Beta", lots: Number(cryptoNetLots.toFixed(2)) },
    ];
  })();

  // Day-by-Day Consistency Breakdown + Max Safe Profit Today
  const dailyBreakdown = (() => {
    const map = new Map<string, number>();
    for (const t of trades) {
      const d = t.closedAt.slice(0, 10);
      map.set(d, (map.get(d) ?? 0) + t.netPnl);
    }
    const entries = Array.from(map.entries())
      .map(([day, pnl]) => ({ day, pnl: Number(pnl.toFixed(2)) }))
      .sort((a, b) => b.day.localeCompare(a.day));
    const totalPos = Math.max(0, consistency.totalPositiveProfitUsd);
    // Max profit today such that today / (totalPos + today) <= 0.45  => today <= (0.45 / 0.55) * totalPos
    const maxSafeProfitToday =
      totalPos > 0 ? Number(((0.45 / 0.55) * totalPos).toFixed(2)) : Number((active.startingBalance * 0.02).toFixed(2));
    return { entries: entries.slice(0, 7), maxSafeProfitToday };
  })();

  // What-if simulator math
  const simEquity = active.equity - whatIfLossUsd;
  const simDailyBreach = simEquity <= dd.dailyFloorEquity;
  const simMaxBreach = simEquity <= dd.maxFloorEquity;

  const handleSavePersonalLimits = () => {
    const nextPdll = Math.max(0.5, Math.min(active.maxDailyLossPct, Number(pdllPct) || 2.5));
    const nextPdpt = Math.max(0.5, Math.min(15, Number(pdptPct) || 3));
    updateProfileSettings({
      personalDailyLossLimitPct: nextPdll,
      personalDailyProfitTargetPct: nextPdpt,
      autoFlattenOnPersonalLimit: autoFlatten,
    });
    toast({
      title: "Personal risk guardrails saved",
      description: `PDLL ${nextPdll}% · Daily Profit Lock +${nextPdpt}% · Auto-Flatten ${autoFlatten ? "ON" : "OFF"}.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk & Exposure Monitor"
        description="Real-time drawdown protection, personal daily loss locks, correlated beta exposure, what-if stress testing, and consistency audit."
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Risk & Exposure Monitor" }]}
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

      {unprotectedPositions.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-xs text-destructive">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Missing stop-loss: {formatCountLabel(unprotectedPositions.length, "open position")} (
            {unprotectedPositions.map((u) => u.pos.symbol).join(", ")}) have uncapped loss risk.
          </div>
          <Button variant="destructive" size="sm" asChild className="whitespace-nowrap">
            <Link href="/trading-positions">Add stop-loss</Link>
          </Button>
        </div>
      ) : null}

      {newsExposedPositions.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 shrink-0" />
            <span>
              <strong>Upcoming news risk:</strong> {formatCountLabel(newsExposedPositions.length, "open position")} exposed
              to high-impact news within 15 minutes.
            </span>
          </div>
          <Link href="/economic-calendar" className="font-medium underline whitespace-nowrap">
            View calendar
          </Link>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Daily Loss Used"
          value={`${dd.dailyUsedPct}%`}
          hint={`Floor ${formatUsd(dd.dailyFloorEquity)} · Resets in ${rolloverRemaining}`}
          tone={dd.dailyUsedPct >= 75 ? "danger" : dd.dailyUsedPct >= 45 ? "warning" : "positive"}
          icon={<Gauge className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Worst-Case Stop-Loss Risk"
          value={
            unprotectedPositions.length > 0 ? "Uncapped" : formatUsd(totalOpenSlRiskUsd)
          }
          hint={
            unprotectedPositions.length > 0
              ? `${formatCountLabel(unprotectedPositions.length, "trade")} missing stop-loss`
              : worstCaseDailySafe
                ? `Stays above daily floor (${formatUsd(worstCaseEquityAfterStops)})`
                : `Exceeds daily limit by ${formatUsd(dd.dailyFloorEquity - worstCaseEquityAfterStops)}`
          }
          tone={worstCaseDailySafe ? "positive" : "danger"}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Consistency Rule (≤ 45%)"
          value={`${consistency.bestDaySharePct}%`}
          hint={`Max safe profit today: ${formatUsd(dailyBreakdown.maxSafeProfitToday)}`}
          tone={consistency.passesRule ? "positive" : "warning"}
        />
        <KpiMetricCard
          label="Margin Level"
          value={marginLevelPct !== null ? `${marginLevelPct.toLocaleString()}%` : "No trades"}
          hint={`Used ${formatUsd(totalMarginUsd)} · Free ${formatUsd(Math.max(0, active.equity - totalMarginUsd))}`}
          tone={marginLevelPct !== null && marginLevelPct < 300 ? "warning" : "default"}
        />
      </div>

      {/* Personal Daily Loss Limit (PDLL) & Daily Profit Lock + What-If Breach Simulator */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-primary" />
              Personal Daily Safety Limits
            </CardTitle>
            <CardDescription>
              Optional loss cap and profit lock tighter than your {active.maxDailyLossPct}% firm daily limit
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pdll-pct" className="text-xs">
                  Personal Daily Loss Limit (%)
                </Label>
                <Input
                  id="pdll-pct"
                  type="number"
                  step="0.25"
                  min="0.5"
                  max={active.maxDailyLossPct}
                  value={pdllPct}
                  onChange={(e) => setPdllPct(e.target.value)}
                />
                <div className="text-[11px] text-muted-foreground">
                  Soft lock at -{formatUsd((active.dailyStartEquity * (Number(pdllPct) || 2.5)) / 100)}
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="pdpt-pct" className="text-xs">
                  Daily Profit Target Lock (%)
                </Label>
                <Input
                  id="pdpt-pct"
                  type="number"
                  step="0.25"
                  min="0.5"
                  max="15"
                  value={pdptPct}
                  onChange={(e) => setPdptPct(e.target.value)}
                />
                <div className="text-[11px] text-muted-foreground">
                  Lock session at +{formatUsd((active.dailyStartEquity * (Number(pdptPct) || 3)) / 100)}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <div className="font-medium text-foreground">Auto-Flatten on Personal Limit</div>
                <div className="text-[11px] text-muted-foreground">
                  Closes positions and locks terminal until 22:00 UTC rollover
                </div>
              </div>
              <Switch
                checked={autoFlatten}
                onCheckedChange={setAutoFlatten}
                aria-label="Toggle auto flatten on personal limit"
              />
            </div>
            <Button size="sm" onClick={handleSavePersonalLimits}>
              Save Personal Risk Guardrails
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Interactive Drawdown Breach What-If Simulator</CardTitle>
            <CardDescription>
              Slide a hypothetical adverse loss to inspect exact breach trigger distance
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Simulated Additional Intraday Loss</span>
                <span className="font-mono font-semibold text-destructive">
                  -{formatUsd(whatIfLossUsd)}
                </span>
              </div>
              <Slider
                min={0}
                max={Math.max(2000, Math.round(dd.maxBufferUsd * 1.15))}
                step={100}
                value={[whatIfLossUsd]}
                onValueChange={(vals) => setWhatIfLossUsd(vals[0] ?? 0)}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border p-2.5">
                <div className="text-[11px] text-muted-foreground">Resulting Equity</div>
                <div className="mt-0.5 font-mono text-sm font-semibold">{formatUsd(simEquity)}</div>
              </div>
              <div className="rounded-lg border p-2.5">
                <div className="text-[11px] text-muted-foreground">Daily Floor</div>
                <div
                  className={`mt-0.5 font-mono text-sm font-semibold ${
                    simDailyBreach ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {simDailyBreach ? "BREACHED" : "Safe"}
                </div>
              </div>
              <div className="rounded-lg border p-2.5">
                <div className="text-[11px] text-muted-foreground">Max loss floor</div>
                <div
                  className={`mt-0.5 font-mono text-sm font-semibold ${
                    simMaxBreach ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {simMaxBreach ? "BREACHED" : "Safe"}
                </div>
              </div>
            </div>
            <div className="rounded-lg border bg-muted/30 p-2.5 text-muted-foreground">
              {simDailyBreach || simMaxBreach ? (
                <span className="font-medium text-destructive">
                  Hard breach triggered: {simDailyBreach ? "Daily Loss Limit" : "Max Overall Drawdown"}{" "}
                  hit first at {formatUsd(Math.max(dd.dailyFloorEquity, dd.maxFloorEquity))}.
                </span>
              ) : (
                <span>
                  Account survives with{" "}
                  <strong className="font-mono text-foreground">
                    {formatUsd(simEquity - dd.dailyFloorEquity)}
                  </strong>{" "}
                  daily headroom remaining.
                </span>
              )}
            </div>
            <TraderDrawdownBufferChart
              dailyFloor={dd.dailyFloorEquity}
              maxFloor={dd.maxFloorEquity}
              height={180}
              data={[0, 0.25, 0.5, 0.75, 1].map((frac) => ({
                step: frac === 0 ? "Now" : `-${Math.round(frac * 100)}%`,
                equity: Number((active.equity - whatIfLossUsd * frac).toFixed(2)),
                dailyFloor: Number(dd.dailyFloorEquity.toFixed(2)),
                maxFloor: Number(dd.maxFloorEquity.toFixed(2)),
              }))}
            />
          </CardContent>
        </Card>
      </div>

      {/* Correlated Exposure + Consistency Day-by-Day */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Correlated Exposure Breakdown</CardTitle>
            <CardDescription>Net directional lot exposure across macro beta buckets</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <TraderSignedBarChart
              data={correlatedExposure.map((item) => ({
                bucket: item.bucket.replace(" Exposure", "").replace(" (XAU/XAG)", ""),
                lots: item.lots,
              }))}
              xKey="bucket"
              yKey="lots"
              unit="L"
              height={185}
              testId="recharts-correlated-exposure"
            />
            <div className="grid grid-cols-2 gap-3">
              {correlatedExposure.map((item) => (
                <div key={item.bucket} className="rounded-lg border p-3">
                  <div className="text-muted-foreground">{item.bucket}</div>
                  <div
                    className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                      item.lots > 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : item.lots < 0
                          ? "text-destructive"
                          : "text-muted-foreground"
                    }`}
                  >
                    {item.lots > 0 ? `+${item.lots}L Long` : item.lots < 0 ? `${item.lots}L Short` : "0.00L Flat"}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Consistency Day-by-Day Breakdown</CardTitle>
            <CardDescription>
              Best day {consistency.bestDaySharePct}% / 45% cap · Max safe profit today:{" "}
              <strong className="font-mono text-foreground">
                {formatUsd(dailyBreakdown.maxSafeProfitToday)}
              </strong>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {dailyBreakdown.entries.length === 0 ? (
              <p className="text-muted-foreground">No closed trading days recorded yet.</p>
            ) : (
              dailyBreakdown.entries.map((d) => {
                const share =
                  consistency.totalPositiveProfitUsd > 0 && d.pnl > 0
                    ? Number(((d.pnl / consistency.totalPositiveProfitUsd) * 100).toFixed(1))
                    : 0;
                const exceeds = share > 45;
                return (
                  <div key={d.day} className="space-y-1">
                    <div className="flex justify-between font-mono">
                      <span>{d.day}</span>
                      <span
                        className={
                          d.pnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                        }
                      >
                        {formatUsd(d.pnl, true)} ({share}%)
                      </span>
                    </div>
                    <Progress value={Math.min(100, share)} className={`h-1.5 ${exceeds ? "bg-destructive/20" : ""}`} />
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Open Exposure Table with Actionable BE / Close / Terminal Controls */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open Exposure by Position ({positionRisks.length})</CardTitle>
          <CardDescription>
            Exact SL risk with immediate risk-reduction actions (BE / Close / Terminal)
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {positionRisks.length === 0 ? (
            <TraderEmptyState
              icon={ShieldCheck}
              title={`Account ${active.id} is 100% flat`}
              description="No open positions are consuming margin or intraday drawdown headroom right now."
              action={
                <Button size="sm" asChild>
                  <Link href="/web-terminal">Open Web Terminal</Link>
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Side / Lots</TableHead>
                  <TableHead>SL Distance</TableHead>
                  <TableHead>Stop-Out Risk</TableHead>
                  <TableHead>Margin Used</TableHead>
                  <TableHead className="text-end">Floating P&amp;L</TableHead>
                  <TableHead className="text-end">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {positionRisks.map(({ pos, metrics, hasSl }) => {
                  const canBe = pos.unrealizedPnl > 0 && pos.stopLoss !== pos.openPrice;
                  return (
                    <TableRow key={pos.id} className={!hasSl ? "bg-destructive/[0.04]" : undefined}>
                      <TableCell className="font-mono font-semibold">{pos.symbol}</TableCell>
                      <TableCell className="text-xs font-semibold">
                        <span
                          className={
                            pos.side === "BUY"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }
                        >
                          {pos.side}
                        </span>{" "}
                        <span className="font-mono">{pos.lots.toFixed(2)}L</span>
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {hasSl ? (
                          `${metrics.slPips} pips`
                        ) : (
                          <Badge variant="destructive" className="text-[10px]">
                            UNPROTECTED — NO SL
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {hasSl ? (
                          formatUsd(metrics.riskUsd)
                        ) : (
                          <span className="font-semibold text-destructive">UNCAPPED</span>
                        )}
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
                      <TableCell className="text-end">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            disabled={!canBe}
                            title={canBe ? "Move SL to breakeven" : "Must be in profit for BE"}
                            onClick={() => {
                              const moved = movePositionToBreakeven(pos.id);
                              if (moved) toast({ title: `SL moved to BE (${moved.openPrice})` });
                            }}
                          >
                            BE
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              const closed = partialClosePosition(pos.id, 1);
                              toast({
                                title: `Closed ${pos.symbol}`,
                                description: closed ? formatUsd(closed.netPnl, true) : undefined,
                              });
                            }}
                          >
                            Close
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => setInspectedRiskPosId(pos.id)}
                          >
                            Inspect
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
                            <Link href={`/web-terminal?symbol=${pos.symbol}`}>Terminal</Link>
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

      {(() => {
        const inspected = positionRisks.find((r) => r.pos.id === inspectedRiskPosId);
        return (
          <TraderDetailDrawer
            open={Boolean(inspected)}
            onClose={() => setInspectedRiskPosId(null)}
            title={inspected ? `${inspected.pos.symbol} Risk Audit` : "Position Risk Audit"}
            subtitle={inspected ? `${inspected.pos.side} ${inspected.pos.lots.toFixed(2)}L · Ticket ${inspected.pos.id}` : undefined}
            footer={
              inspected ? (
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => setInspectedRiskPosId(null)}>
                    Close
                  </Button>
                  <Button size="sm" asChild>
                    <Link href={`/web-terminal?symbol=${inspected.pos.symbol}`}>Manage in Terminal</Link>
                  </Button>
                </div>
              ) : null
            }
          >
            {inspected ? (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Entry → Mark</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">
                    {inspected.pos.openPrice} → {inspected.pos.currentPrice}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Stop-Out Risk</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">
                    {inspected.hasSl ? formatUsd(inspected.metrics.riskUsd) : "UNCAPPED (No SL)"}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Margin Allocated</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">
                    {formatUsd(inspected.metrics.marginRequiredUsd)}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Floating P&amp;L</div>
                  <div
                    className={`mt-1 font-mono font-semibold tabular-nums ${
                      inspected.pos.unrealizedPnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {formatUsd(inspected.pos.unrealizedPnl, true)}
                  </div>
                </div>
              </div>
            ) : null}
          </TraderDetailDrawer>
        );
      })()}
    </div>
  );
}

/* ========================================================================== */
/* 3. PERFORMANCE ANALYTICS PAGE                                              */
/* ========================================================================== */

export function PerformanceAnalyticsPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const [symbolFilter, setSymbolFilter] = useState("ALL");
  const [sessionFilter, setSessionFilter] = useState("ALL");
  const [inspectedCell, setInspectedCell] = useState<{ day: string; session: string } | null>(null);

  const accountTrades = store.closedTrades.filter((t) => t.accountId === active.id);
  const allSymbols = Array.from(new Set(accountTrades.map((t) => t.symbol)));
  const allSessions = Array.from(
    new Set(
      accountTrades
        .map((t) => t.session)
        .filter((s): s is NonNullable<typeof s> => Boolean(s)),
    ),
  );

  const trades = accountTrades.filter((t) => {
    if (symbolFilter !== "ALL" && t.symbol !== symbolFilter) return false;
    if (sessionFilter !== "ALL" && (t.session ?? "") !== sessionFilter) return false;
    return true;
  });

  const perf = summarizeTradePerformance(trades);
  const consistency = evaluateConsistencyRule(trades, 45);
  const ddSeries = buildEquityDrawdownSeries(active.equitySeries);
  const maxHistoricalDdPct = ddSeries.reduce((m, pt) => Math.max(m, pt.drawdownPct), 0);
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

  // Institutional Quant Metrics (Sharpe, Sortino, Recovery Factor, Payoff Ratio, Z-Score, Fees Drag)
  const quantMetrics = (() => {
    const returns = trades.map((t) => t.netPnl / Math.max(1, active.startingBalance));
    const n = returns.length;
    const mean = n > 0 ? returns.reduce((s, r) => s + r, 0) / n : 0;
    const variance =
      n > 1 ? returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (n - 1) : 0;
    const std = Math.sqrt(variance);
    const downReturns = returns.filter((r) => r < 0);
    const downVar =
      downReturns.length > 0
        ? downReturns.reduce((s, r) => s + r * r, 0) / downReturns.length
        : 0;
    const downStd = Math.sqrt(downVar);

    const sharpe = std > 0 ? Number(((mean / std) * Math.sqrt(252)).toFixed(2)) : 0;
    const sortino = downStd > 0 ? Number(((mean / downStd) * Math.sqrt(252)).toFixed(2)) : 0;
    const maxDdUsd = (maxHistoricalDdPct / 100) * active.startingBalance;
    const recoveryFactor =
      maxDdUsd > 0 ? Number((perf.netPnlUsd / maxDdUsd).toFixed(2)) : perf.netPnlUsd > 0 ? 9.9 : 0;
    const payoffRatio =
      Math.abs(perf.avgLossUsd) > 0
        ? Number((perf.avgWinUsd / Math.abs(perf.avgLossUsd)).toFixed(2))
        : 0;
    const feesDragUsd = Number(
      trades.reduce((s, t) => s + Math.abs(t.commissionUsd) + Math.abs(t.swapUsd), 0).toFixed(2),
    );

    // Wald-Wolfowitz Z-Score for streak dependency
    let zScore = 0;
    if (perf.wins > 0 && perf.losses > 0 && n >= 4) {
      let runs = 1;
      for (let i = 1; i < n; i += 1) {
        if ((trades[i].netPnl >= 0) !== (trades[i - 1].netPnl >= 0)) runs += 1;
      }
      const p = 2 * perf.wins * perf.losses;
      const denom = Math.sqrt((p * (p - n)) / (n * n * (n - 1)));
      if (denom > 0) zScore = Number(((n * (runs - 0.5) - p) / denom).toFixed(2));
    }

    return { sharpe, sortino, recoveryFactor, payoffRatio, zScore, feesDragUsd };
  })();

  // R-Multiple Distribution Histogram
  const rHistogram = (() => {
    const buckets = [
      { label: "≤ -1R", count: 0, positive: false },
      { label: "-1..0R", count: 0, positive: false },
      { label: "0..1R", count: 0, positive: true },
      { label: "1..2R", count: 0, positive: true },
      { label: "2..3R", count: 0, positive: true },
      { label: "> 3R", count: 0, positive: true },
    ];
    for (const t of trades) {
      const r = t.rMultiple ?? 0;
      if (r <= -1) buckets[0].count += 1;
      else if (r < 0) buckets[1].count += 1;
      else if (r < 1) buckets[2].count += 1;
      else if (r < 2) buckets[3].count += 1;
      else if (r < 3) buckets[4].count += 1;
      else buckets[5].count += 1;
    }
    return buckets;
  })();

  // Weekday x Session Heatmap
  const weekdaySessionHeatmap = (() => {
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;
    const sessions = ["Asian", "London", "New York"] as const;
    const grid = new Map<string, { pnl: number; count: number }>();

    for (const t of trades) {
      const dt = new Date(t.closedAt);
      if (Number.isNaN(dt.getTime())) continue;
      const dow = dt.getUTCDay();
      const dayLbl = days[dow - 1];
      if (!dayLbl) continue;
      const rawSess = (t.session ?? "New York").toLowerCase();
      const sessLbl = rawSess.includes("asia") || rawSess.includes("tokyo")
        ? "Asian"
        : rawSess.includes("london")
          ? "London"
          : "New York";
      const key = `${dayLbl}:${sessLbl}`;
      const curr = grid.get(key) ?? { pnl: 0, count: 0 };
      curr.pnl += t.netPnl;
      curr.count += 1;
      grid.set(key, curr);
    }
    return { days, sessions, grid };
  })();

  const exportFullCsv = () => {
    const header =
      "TradeID,Symbol,Side,Lots,Entry,Exit,Pips,Commission,Swap,NetPnL,RMultiple,DurationMins,Session,Setup,ClosedAt\n";
    const rows = trades
      .map((t) =>
        [
          t.id,
          t.symbol,
          t.side,
          t.lots,
          t.entryPrice,
          t.exitPrice,
          t.pips,
          t.commissionUsd,
          t.swapUsd,
          t.netPnl,
          t.rMultiple ?? "",
          t.durationMins ?? "",
          t.session ?? "",
          `"${t.setupTag.replaceAll('"', '""')}"`,
          t.closedAt,
        ].join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${active.id}-full-analytics-trades.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Analytics"
        description="Institutional edge telemetry: Equity vs Balance, Sharpe/Sortino, R-distribution, Weekday × Session heatmap, and full trade CSV."
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Performance Analytics" }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={symbolFilter} onValueChange={setSymbolFilter}>
              <SelectTrigger className="w-32 h-8 text-xs" aria-label="Filter analytics by symbol">
                <SelectValue placeholder="Symbol" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Symbols</SelectItem>
                {allSymbols.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sessionFilter} onValueChange={setSessionFilter}>
              <SelectTrigger className="w-36 h-8 text-xs" aria-label="Filter analytics by session">
                <SelectValue placeholder="Session" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Sessions</SelectItem>
                {allSessions.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={exportFullCsv}>
              <Download className="me-1.5 h-4 w-4" />
              Export Full Trade CSV
            </Button>
          </div>
        }
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Win Rate & Streaks"
          value={`${perf.winRatePct}%`}
          hint={`${perf.wins}W/${perf.losses}L · Max ${perf.maxConsecutiveWins}W / ${perf.maxConsecutiveLosses}L`}
          tone={perf.winRatePct >= 50 ? "positive" : "default"}
        />
        <KpiMetricCard
          label="Profit Factor / Payoff"
          value={`${perf.profitFactor.toFixed(2)} · ${quantMetrics.payoffRatio}:1`}
          hint={`Best ${formatUsd(perf.largestWinUsd, true)} · Worst ${formatUsd(perf.largestLossUsd, true)}`}
          tone={perf.profitFactor >= 1.5 ? "positive" : "default"}
        />
        <KpiMetricCard
          label="Sharpe / Sortino"
          value={`${quantMetrics.sharpe} / ${quantMetrics.sortino}`}
          hint={`Recovery ${quantMetrics.recoveryFactor}x · Z-Score ${quantMetrics.zScore}`}
          tone={quantMetrics.sharpe >= 1 ? "positive" : "default"}
        />
        <KpiMetricCard
          label="Expectancy & Fee Drag"
          value={formatUsd(perf.expectancyUsd, true)}
          hint={`Avg ${perf.avgRMultiple}R · Hold ${perf.avgDurationMins}m · Fees ${formatUsd(quantMetrics.feesDragUsd)}`}
          tone={perf.expectancyUsd >= 0 ? "positive" : "danger"}
        />
      </div>

      {trades.length === 0 ? (
        <TraderEmptyState
          icon={Sparkles}
          title="No closed trades match your active filter"
          description="Clear the symbol or session filter to inspect your complete institutional performance telemetry."
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSymbolFilter("ALL");
                setSessionFilter("ALL");
              }}
            >
              Reset Analytics Filters
            </Button>
          }
        />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Equity vs Balance + Guardrail Floors</CardTitle>
            <CardDescription>
              Interactive Recharts curve · Solid green = Equity · Dashed blue = Balance · Dashed red = Max loss floor
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TraderEquityCurveChart
              data={active.equitySeries}
              maxFloor={headroom.maxFloorEquity}
              profitTargetEquity={
                active.profitTargetPct > 0
                  ? active.startingBalance * (1 + active.profitTargetPct / 100)
                  : undefined
              }
              height={235}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Drawdown % Under High-Water Mark</CardTitle>
            <CardDescription>
              Peak historical drawdown: -{maxHistoricalDdPct.toFixed(2)}%
            </CardDescription>
          </CardHeader>
          <CardContent>
            <BarSeries
              data={ddSeries.map((d) => ({ day: d.day, drawdownPct: d.drawdownPct }))}
              xKey="day"
              yKey="drawdownPct"
              color="#b45309"
              height={235}
              formatValue={(v) => `${Number(v).toFixed(2)}%`}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Net P&amp;L by Instrument (Polarity Colored)</CardTitle>
            <CardDescription>Interactive Recharts attribution · Green = profitable · Red = net drag</CardDescription>
          </CardHeader>
          <CardContent>
            {perf.bySymbol.length === 0 ? (
              <TraderEmptyState
                title="No instrument executions yet"
                description="Close trades across instruments to see per-symbol net P&L attribution."
              />
            ) : (
              <TraderSignedBarChart
                data={perf.bySymbol.map((item) => ({
                  symbol: item.symbol,
                  netPnl: Number(item.netPnl.toFixed(2)),
                }))}
                xKey="symbol"
                yKey="netPnl"
                unit=" USD"
                height={225}
                testId="recharts-symbol-pnl"
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">R-Multiple Distribution Histogram</CardTitle>
            <CardDescription>
              Payoff skew across {trades.length} closed executions
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {rHistogram.map((b) => {
              const maxCount = Math.max(1, ...rHistogram.map((x) => x.count));
              const widthPct = Math.round((b.count / maxCount) * 100);
              return (
                <div key={b.label} className="flex items-center gap-3 text-xs">
                  <span className="w-16 font-mono text-muted-foreground">{b.label}</span>
                  <div className="flex-1 h-4 rounded bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded ${b.positive ? "bg-emerald-500/80" : "bg-destructive/80"}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="w-8 text-end font-mono font-semibold">{b.count}</span>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Weekday x Session Heatmap + Directional Attribution */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Weekday × Session Performance Heatmap</CardTitle>
            <CardDescription>Realized P&amp;L across Mon–Fri and global liquidity sessions</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Day</TableHead>
                  {weekdaySessionHeatmap.sessions.map((s) => (
                    <TableHead key={s} className="text-center">
                      {s}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs font-mono">
                {weekdaySessionHeatmap.days.map((d) => (
                  <TableRow key={d}>
                    <TableCell className="font-sans font-semibold">{d}</TableCell>
                    {weekdaySessionHeatmap.sessions.map((s) => {
                      const cell = weekdaySessionHeatmap.grid.get(`${d}:${s}`);
                      const tone = !cell
                        ? "bg-muted/20 text-muted-foreground"
                        : cell.pnl > 0
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold"
                          : "bg-destructive/15 text-destructive font-semibold";
                      return (
                        <TableCell key={s} className="p-1.5 text-center">
                          <button
                            type="button"
                            disabled={!cell}
                            onClick={() => cell && setInspectedCell({ day: d, session: s })}
                            className={`w-full rounded-md px-2 py-1.5 transition hover:ring-1 hover:ring-primary/50 disabled:cursor-default disabled:hover:ring-0 ${tone}`}
                          >
                            {cell ? `${formatUsd(cell.pnl, true)} (${cell.count})` : "—"}
                          </button>
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Session &amp; Directional Attribution</CardTitle>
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
                <div
                  className={`font-mono text-xs tabular-nums ${
                    perf.longPnlUsd >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                  }`}
                >
                  {formatUsd(perf.longPnlUsd, true)}
                </div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">Short (SELL)</div>
                <div className="mt-1 font-serif text-lg font-semibold tabular-nums">
                  {perf.shortWinRatePct}% WR
                </div>
                <div
                  className={`font-mono text-xs tabular-nums ${
                    perf.shortPnlUsd >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                  }`}
                >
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
                  <TableHead className="text-end">Net P&amp;L</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {perf.bySession.map((s) => (
                  <TableRow key={s.session}>
                    <TableCell className="font-medium">{s.session}</TableCell>
                    <TableCell className="font-mono tabular-nums">{s.trades}</TableCell>
                    <TableCell className="font-mono tabular-nums">{s.winRatePct}%</TableCell>
                    <TableCell
                      className={`text-right font-mono font-semibold tabular-nums ${
                        s.netPnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {formatUsd(s.netPnl, true)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <TraderDetailDrawer
        open={Boolean(inspectedCell)}
        onClose={() => setInspectedCell(null)}
        title={inspectedCell ? `${inspectedCell.day} · ${inspectedCell.session} Session` : "Session Drill-Down"}
        subtitle={`Closed executions on ${active.id}`}
      >
        {inspectedCell ? (
          <div className="space-y-3 text-xs">
            {trades
              .filter((t) => {
                const dt = new Date(t.closedAt);
                const dayLbl = ["Mon", "Tue", "Wed", "Thu", "Fri"][dt.getUTCDay() - 1];
                const rawSess = (t.session ?? "New York").toLowerCase();
                const sessLbl =
                  rawSess.includes("asia") || rawSess.includes("tokyo")
                    ? "Asian"
                    : rawSess.includes("london")
                      ? "London"
                      : "New York";
                return dayLbl === inspectedCell.day && sessLbl === inspectedCell.session;
              })
              .map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <div className="font-mono font-semibold text-foreground">
                      {t.symbol} · {t.side} {t.lots}L
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {t.setupTag} · {t.closedAt.slice(0, 10)}
                    </div>
                  </div>
                  <div className="text-end">
                    <div
                      className={`font-mono font-semibold tabular-nums ${
                        t.netPnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {formatUsd(t.netPnl, true)}
                    </div>
                    <Link
                      href={`/trade-replay?id=${t.id}`}
                      className="text-[11px] text-primary hover:underline"
                    >
                      Replay →
                    </Link>
                  </div>
                </div>
              ))}
          </div>
        ) : null}
      </TraderDetailDrawer>
    </div>
  );
}

/* ========================================================================== */
/* 4. TRADING CALENDAR PAGE                                                   */
/* ========================================================================== */

const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function TradingCalendarPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const trades = store.closedTrades.filter((t) => t.accountId === active.id);
  const latest = useMemo(() => resolveLatestTradeMonth(trades), [trades]);
  const consistency = useMemo(() => evaluateConsistencyRule(trades, 45), [trades]);

  // Derived cleanly without synchronous setState during render!
  const [cursorState, setCursorState] = useState<{
    accountId: string;
    year: number;
    month: number;
  } | null>(null);
  const [selectedDayState, setSelectedDayState] = useState<{
    accountId: string;
    dayKey: string | null;
  } | null>(null);
  const [metricMode, setMetricMode] = useState<"usd" | "pct" | "r">("usd");

  const cursor =
    cursorState && cursorState.accountId === active.id
      ? { year: cursorState.year, month: cursorState.month }
      : { year: latest.year, month: latest.month };

  const selectedDayKey =
    selectedDayState && selectedDayState.accountId === active.id
      ? selectedDayState.dayKey
      : latest.latestDayKey;

  const grid = useMemo(
    () => buildMonthlyCalendarGrid(cursor.year, cursor.month, trades),
    [cursor.month, cursor.year, trades],
  );

  // Per-day R-multiple & journaled lookup
  const dayStats = useMemo(() => {
    const rByDay = new Map<string, number>();
    for (const t of trades) {
      const d = t.closedAt.slice(0, 10);
      rByDay.set(d, Number(((rByDay.get(d) ?? 0) + (t.rMultiple ?? 0)).toFixed(2)));
    }
    const journaledDays = new Set<string>();
    for (const j of store.journal) {
      if (j.accountId === active.id) journaledDays.add(j.createdAt.slice(0, 10));
    }
    return { rByDay, journaledDays };
  }, [active.id, store.journal, trades]);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
    setCursorState({ accountId: active.id, year: d.getUTCFullYear(), month: d.getUTCMonth() });
    setSelectedDayState({ accountId: active.id, dayKey: null });
  };

  const jumpToLatest = () => {
    setCursorState({ accountId: active.id, year: latest.year, month: latest.month });
    setSelectedDayState({ accountId: active.id, dayKey: latest.latestDayKey });
  };

  const selectedDayTrades = selectedDayKey
    ? trades.filter((t) => t.closedAt.slice(0, 10) === selectedDayKey)
    : [];

  const dayAudit = useMemo(() => {
    const net = selectedDayTrades.reduce((s, t) => s + t.netPnl, 0);
    const wins = selectedDayTrades.filter((t) => t.netPnl >= 0).length;
    const avgR =
      selectedDayTrades.length > 0
        ? selectedDayTrades.reduce((s, t) => s + (t.rMultiple ?? 0), 0) / selectedDayTrades.length
        : 0;
    const fees = selectedDayTrades.reduce(
      (s, t) => s + Math.abs(t.commissionUsd) + Math.abs(t.swapUsd),
      0,
    );
    return {
      net,
      winRate: selectedDayTrades.length > 0 ? Math.round((wins / selectedDayTrades.length) * 100) : 0,
      avgR: Number(avgR.toFixed(2)),
      fees: Number(fees.toFixed(2)),
    };
  }, [selectedDayTrades]);

  const isOnLatestMonth = cursor.year === latest.year && cursor.month === latest.month;

  return (
    <div className="space-y-6">
      <PageHeader
        title="P&L Trading Calendar"
        description="Monday–Sunday heatmap with $, Return %, and R-Multiple views, consistency highlights, and day trade audit."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-md border bg-muted/40 p-0.5 text-xs">
              {(
                [
                  { id: "usd", label: "$ P&L" },
                  { id: "pct", label: "% Ret" },
                  { id: "r", label: "R-Mult" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetricMode(m.id)}
                  className={`rounded px-2 py-1 font-medium ${
                    metricMode === m.id
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-28 text-center font-mono text-xs font-semibold text-foreground">
              {grid.monthLabel}
            </span>
            <Button variant="outline" size="sm" aria-label="Next month" onClick={() => shiftMonth(1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant={isOnLatestMonth ? "secondary" : "default"} size="sm" onClick={jumpToLatest}>
              Latest
            </Button>
          </div>
        }
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label={`${grid.monthLabel} Net P&L`}
          value={formatUsd(grid.monthlyPnl, true)}
          hint={`${grid.tradingDays} active session ${grid.tradingDays === 1 ? "day" : "days"}`}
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
          label="Min Trading Days"
          value={`${active.tradingDaysCompleted} / ${active.minTradingDays}`}
          hint={
            active.tradingDaysCompleted >= active.minTradingDays
              ? "Program cadence requirement met"
              : (() => {
                  const left = active.minTradingDays - active.tradingDaysCompleted;
                  return `${left} ${left === 1 ? "day" : "days"} left`;
                })()
          }
          tone={active.tradingDaysCompleted >= active.minTradingDays ? "positive" : "warning"}
        />
        <KpiMetricCard
          label="Consistency Best Day"
          value={`${consistency.bestDaySharePct}%`}
          hint={consistency.bestDayDate ?? "No positive day yet"}
          tone={consistency.passesRule ? "positive" : "warning"}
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
            {WEEKDAY_SHORT.map((d) => (
              <div key={d}>{d}</div>
            ))}
            <div className="text-foreground">Week Total</div>
          </div>

          <div className="space-y-2">
            {grid.weeks.map((week) => (
              <div key={week.weekIndex} className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-8">
                {week.cells.map((cell, cellIdx) => {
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
                  const isBestDay = consistency.bestDayDate === cell.dateKey;
                  const isJournaled = dayStats.journaledDays.has(cell.dateKey);
                  const dayR = dayStats.rByDay.get(cell.dateKey) ?? 0;
                  const dayPct = Number(((cell.pnl / active.startingBalance) * 100).toFixed(2));
                  const metricText =
                    metricMode === "usd"
                      ? formatUsd(cell.pnl, true)
                      : metricMode === "pct"
                        ? `${dayPct >= 0 ? "+" : ""}${dayPct}%`
                        : `${dayR >= 0 ? "+" : ""}${dayR}R`;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedDayState({ accountId: active.id, dayKey: cell.dateKey })}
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
                        <span className="font-mono">
                          <span className="me-1 font-sans text-[10px] md:hidden">
                            {WEEKDAY_SHORT[cellIdx]}
                          </span>
                          {cell.dayNum}
                        </span>
                        <div className="flex items-center gap-1">
                          {isJournaled ? (
                            <span title="Journaled day" className="h-2 w-2 rounded-full bg-primary" />
                          ) : null}
                          {hasTrades ? (
                            <span className="font-mono text-[10px]">{cell.tradesCount}t</span>
                          ) : null}
                        </div>
                      </div>
                      {hasTrades ? (
                        <div
                          className={`mt-1.5 font-mono text-sm font-semibold tabular-nums ${
                            cell.pnl >= 0
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-destructive"
                          }`}
                        >
                          {metricText}
                        </div>
                      ) : (
                        <div className="mt-1.5 text-[11px] text-muted-foreground/60">—</div>
                      )}
                      {isBestDay ? (
                        <div className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                          ★ Best ({consistency.bestDaySharePct}%)
                        </div>
                      ) : null}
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
          <CardContent className="space-y-4">
            {/* Day Audit Summary Strip */}
            <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-xs sm:grid-cols-4">
              <div>
                <div className="text-muted-foreground">Day Net P&amp;L</div>
                <div
                  className={`font-mono font-semibold ${
                    dayAudit.net >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                  }`}
                >
                  {formatUsd(dayAudit.net, true)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Session Win Rate</div>
                <div className="font-mono font-semibold">{dayAudit.winRate}%</div>
              </div>
              <div>
                <div className="text-muted-foreground">Avg R / Fees</div>
                <div className="font-mono font-semibold">
                  {dayAudit.avgR >= 0 ? "+" : ""}
                  {dayAudit.avgR}R · {formatUsd(dayAudit.fees)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Journal Coverage</div>
                <div className="font-semibold">
                  {dayStats.journaledDays.has(selectedDayKey) ? "Logged" : "Not Journaled"}
                </div>
              </div>
            </div>

            {selectedDayTrades.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No closed executions recorded on {selectedDayKey} for {active.id}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ticket</TableHead>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Side</TableHead>
                      <TableHead>Setup</TableHead>
                      <TableHead>R-Multiple</TableHead>
                      <TableHead className="text-end">Net P&amp;L</TableHead>
                      <TableHead className="text-end">Action</TableHead>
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
                        <TableCell className="text-end">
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
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

/* ========================================================================== */
/* 5. ECONOMIC CALENDAR PAGE                                                  */
/* ========================================================================== */

function formatCountdownSeconds(totalSec: number): string {
  if (totalSec <= 0) return "RELEASING";
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function EconomicCalendarPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const [impactFilter, setImpactFilter] = useState<"ALL" | "high" | "medium" | "low">("ALL");
  const [currencyFilter, setCurrencyFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [reminders, setReminders] = useState<string[]>([]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const newsGuard = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
  const highImpactCount = ECONOMIC_CALENDAR_EVENTS.filter((e) => e.impact === "high").length;

  const activePositions = store.positions.filter((p) => p.accountId === active.id);
  const activePending = store.pendingOrders.filter(
    (o) => o.accountId === active.id && o.status === "working",
  );
  const imminentEvents = ECONOMIC_CALENDAR_EVENTS.filter(
    (e) => e.impact === "high" && e.minutesUntil <= 15,
  );
  const exposedPositions = activePositions.filter((pos) =>
    imminentEvents.some((ev) => symbolMatchesCurrency(pos.symbol, ev.currency)),
  );
  const exposedPending = activePending.filter((ord) =>
    imminentEvents.some((ev) => symbolMatchesCurrency(ord.symbol, ev.currency)),
  );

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

  const toggleReminder = (ev: EconomicCalendarItem) => {
    setReminders((prev) => {
      const exists = prev.includes(ev.id);
      toast({
        title: exists ? `Reminder removed: ${ev.title}` : `Reminder armed: ${ev.title}`,
        description: exists
          ? "Alert muted for this release."
          : `You will be notified 5 minutes before ${ev.currency} ${ev.title}.`,
      });
      return exists ? prev.filter((id) => id !== ev.id) : [...prev, ev.id];
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Economic Calendar & News Windows"
        description="Tier-1 macroeconomic releases with unified ±5 min funded blackout guard, exposed position alerts, and live countdowns."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/web-terminal">Open Web Terminal</Link>
          </Button>
        }
      />

      <AccountContextBar />

      {/* Exposed Open Positions / Pending Orders Alert */}
      {exposedPositions.length > 0 || exposedPending.length > 0 ? (
        <Card className="border-destructive/40 bg-destructive/[0.06]">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-xs">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <div className="font-semibold text-destructive">
                  Exposed Account Instruments Detected ({exposedPositions.length} open ·{" "}
                  {exposedPending.length} pending)
                </div>
                <p className="text-muted-foreground">
                  Active tickets affected by imminent Tier-1 news:{" "}
                  {[...exposedPositions.map((p) => `${p.symbol} (${p.id})`), ...exposedPending.map((o) => `${o.symbol} (${o.id})`)].join(", ")}
                </p>
              </div>
            </div>
            <Button variant="destructive" size="sm" asChild className="shrink-0">
              <Link href="/trading-positions">Manage Exposed Positions</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Scheduled Releases"
          value={String(ECONOMIC_CALENDAR_EVENTS.length)}
          hint={`${events.length} matching filters · ${reminders.length} ${reminders.length === 1 ? "reminder" : "reminders"} set`}
          icon={<CalendarClock className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Tier-1 High-Impact"
          value={String(highImpactCount)}
          hint="±5 min execution restriction on Funded accounts"
          tone="warning"
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Blackout Guard (±5 min)"
          value={
            newsGuard.restrictedActive && newsGuard.activeEvent
              ? formatCountdownSeconds(Math.max(0, newsGuard.activeEvent.minutesUntil * 60 - elapsedSec))
              : "Clear to Trade"
          }
          hint={
            newsGuard.restrictedActive && newsGuard.activeEvent
              ? `${newsGuard.activeEvent.currency} ${newsGuard.activeEvent.title}`
              : "No active ±5 min Tier-1 blackout"
          }
          tone={newsGuard.restrictedActive ? "danger" : "positive"}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 py-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search event, currency, or rule..."
              className="ps-8"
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
              <SelectItem value="JPY">JPY</SelectItem>
              <SelectItem value="CAD">CAD</SelectItem>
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
              <RotateCcw className="me-1.5 h-3.5 w-3.5" />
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
        <CardContent className="overflow-x-auto">
          {events.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              No scheduled releases match your filters.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time / T-Minus</TableHead>
                  <TableHead>CCY / Impact</TableHead>
                  <TableHead>Event &amp; Affected Pairs</TableHead>
                  <TableHead className="text-end">Actual</TableHead>
                  <TableHead className="text-end">Forecast / Prev</TableHead>
                  <TableHead>Rule Note</TableHead>
                  <TableHead className="text-end">Alert</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((ev) => {
                  const remainSec = Math.max(0, ev.minutesUntil * 60 - elapsedSec);
                  const armed = reminders.includes(ev.id);
                  const instruments = affectedInstrumentsForCurrency(ev.currency);
                  return (
                    <TableRow key={ev.id}>
                      <TableCell className="whitespace-nowrap font-mono text-xs">
                        <div>{ev.timeLabel}</div>
                        <div className="text-[11px] font-semibold text-primary">
                          T-{formatCountdownSeconds(remainSec)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold">{ev.currency}</span>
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
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">{ev.title}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {instruments.map((sym) => (
                            <Badge key={sym} variant="outline" className="px-1.5 py-0 font-mono text-[10px]">
                              {sym}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-end font-mono text-xs font-semibold">
                        {ev.actual ? (
                          <Badge
                            variant={ev.actual === ev.forecast ? "secondary" : "default"}
                            className="font-mono text-[11px]"
                          >
                            {ev.actual}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">Pending</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-end font-mono text-xs">
                        {ev.forecast} / {ev.previous}
                      </TableCell>
                      <TableCell className="max-w-xs text-xs text-muted-foreground">
                        {ev.propFirmRuleNote}
                      </TableCell>
                      <TableCell className="text-end">
                        <Button
                          variant={armed ? "default" : "ghost"}
                          size="icon"
                          className="h-8 w-8"
                          aria-label={`Toggle reminder for ${ev.title}`}
                          onClick={() => toggleReminder(ev)}
                        >
                          {armed ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ========================================================================== */
/* 6. TRADING JOURNAL PAGE                                                    */
/* ========================================================================== */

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
  onSaved,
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
  onSaved?: () => void;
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
    onSaved?.();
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
            <Plus className="me-1.5 h-4 w-4" />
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

  const [queuePrefillId, setQueuePrefillId] = useState<string>(tradeIdParam);
  const prefillTrade = useMemo(
    () => (queuePrefillId ? store.closedTrades.find((t) => t.id === queuePrefillId) : undefined),
    [queuePrefillId, store.closedTrades],
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [adherenceFilter, setAdherenceFilter] = useState<"ALL" | "followed" | "deviation">("ALL");
  const [accountScope, setAccountScope] = useState<"active" | "all">("active");

  // Full Edit Modal state
  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSetup, setEditSetup] = useState("");
  const [editEmotion, setEditEmotion] = useState<JournalEntry["emotion"]>("Calm & Disciplined");
  const [editMistakeTags, setEditMistakeTags] = useState<string[]>([]);
  const [editR, setEditR] = useState("0");
  const [editPnl, setEditPnl] = useState("0");
  const [editNotes, setEditNotes] = useState("");
  const [editLesson, setEditLesson] = useState("");
  const [editFollowedPlan, setEditFollowedPlan] = useState(true);

  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);

  const openEditModal = (entry: JournalEntry) => {
    setEditingEntry(entry);
    setEditTitle(entry.title);
    setEditSetup(entry.setup);
    setEditEmotion(entry.emotion);
    setEditMistakeTags(entry.mistakeTags ?? []);
    setEditR(String(entry.rResult));
    setEditPnl(String(entry.pnlUsd));
    setEditNotes(entry.notes);
    setEditLesson(entry.lesson);
    setEditFollowedPlan(entry.followedPlan);
  };

  const handleSaveEdit = () => {
    if (!editingEntry || !editTitle.trim()) return;
    updateJournalEntry(editingEntry.id, {
      title: editTitle.trim(),
      setup: editSetup.trim() || editingEntry.setup,
      emotion: editEmotion,
      mistakeTags: editMistakeTags.length > 0 ? editMistakeTags : undefined,
      rResult: Number(editR) || 0,
      pnlUsd: Number(editPnl) || 0,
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

  // KPIs accurately computed from scopedJournal!
  const adherencePct = scopedJournal.length
    ? Math.round((scopedJournal.filter((j) => j.followedPlan).length / scopedJournal.length) * 100)
    : 100;
  const avgScopedR =
    scopedJournal.length > 0
      ? (scopedJournal.reduce((s, j) => s + j.rResult, 0) / scopedJournal.length).toFixed(2)
      : "0.00";

  // Unjournaled Closed Trades Queue
  const journaledTradeIds = useMemo(
    () => new Set(store.journal.map((j) => j.tradeId).filter(Boolean)),
    [store.journal],
  );
  const unjournaledQueue = useMemo(
    () =>
      store.closedTrades
        .filter((t) => t.accountId === active.id && !journaledTradeIds.has(t.id))
        .slice(0, 5),
    [active.id, journaledTradeIds, store.closedTrades],
  );

  // Mistake-Cost Attribution & Emotion Expectancy
  const psychAnalytics = useMemo(() => {
    const mistakeMap = new Map<string, { count: number; pnl: number }>();
    const emotionMap = new Map<string, { count: number; pnl: number; totalR: number }>();
    for (const j of scopedJournal) {
      const em = emotionMap.get(j.emotion) ?? { count: 0, pnl: 0, totalR: 0 };
      em.count += 1;
      em.pnl += j.pnlUsd;
      em.totalR += j.rResult;
      emotionMap.set(j.emotion, em);
      for (const m of j.mistakeTags ?? []) {
        const cur = mistakeMap.get(m) ?? { count: 0, pnl: 0 };
        cur.count += 1;
        cur.pnl += j.pnlUsd;
        mistakeMap.set(m, cur);
      }
    }
    return {
      emotions: Array.from(emotionMap.entries()).map(([k, v]) => ({ emotion: k, ...v })),
      mistakes: Array.from(mistakeMap.entries()).map(([k, v]) => ({ tag: k, ...v })),
    };
  }, [scopedJournal]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Journal & Execution Review"
        description="Document rationale, grade execution discipline (A+–D), clear unjournaled trades, and quantify emotion & mistake cost."
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Scoped Journal Entries"
          value={String(scopedJournal.length)}
          hint={accountScope === "active" ? `On ${active.id}` : "Across all accounts"}
          icon={<BookOpen className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Scoped Plan Adherence"
          value={`${adherencePct}%`}
          hint="Trades following checklist rules"
          tone={adherencePct >= 80 ? "positive" : "warning"}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Avg Journaled R"
          value={`${Number(avgScopedR) >= 0 ? "+" : ""}${avgScopedR}R`}
          hint={`${unjournaledQueue.length} unjournaled ${unjournaledQueue.length === 1 ? "trade" : "trades"} in queue`}
        />
      </div>

      {/* Unjournaled Closed Trades Queue + Mistake & Emotion Analytics */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Unjournaled Closed Trades Queue ({unjournaledQueue.length})
            </CardTitle>
            <CardDescription>1-click prefill to review recent executions on {active.id}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {unjournaledQueue.length === 0 ? (
              <p className="text-muted-foreground">
                All recent closed trades on {active.id} have been reviewed!
              </p>
            ) : (
              unjournaledQueue.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-lg border p-2.5"
                >
                  <div>
                    <div className="font-mono font-semibold text-foreground">
                      {t.id} · {t.symbol} {t.side} ({t.setupTag})
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {t.closedAt.slice(0, 10)} · {formatUsd(t.netPnl, true)} ({t.rMultiple ?? 0}R)
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setQueuePrefillId(t.id)}>
                    Review Trade
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Brain className="h-4 w-4 text-primary" />
              Mistake-Cost &amp; Emotion Expectancy
            </CardTitle>
            <CardDescription>
              Scoped attribution across {scopedJournal.length}{" "}
              {scopedJournal.length === 1 ? "review" : "reviews"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              {psychAnalytics.emotions.map((e) => (
                <div key={e.emotion} className="rounded-lg border bg-muted/30 px-2.5 py-1.5">
                  <div className="font-semibold text-foreground">{e.emotion}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {e.count}x · {(e.totalR / Math.max(1, e.count)).toFixed(2)}R ·{" "}
                    <span className={e.pnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                      {formatUsd(e.pnl, true)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            {psychAnalytics.mistakes.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 border-t pt-2">
                {psychAnalytics.mistakes.map((m) => (
                  <Badge key={m.tag} variant="destructive" className="font-mono text-[10px]">
                    {m.tag} ({m.count}x · {formatUsd(m.pnl, true)})
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground">No mistake tags logged in current scope.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <JournalComposeCard
          key={prefillTrade?.id ?? "blank"}
          activeAccountId={active.id}
          prefillTrade={prefillTrade}
          symbols={store.quotes.map((q) => q.symbol)}
          onSaved={() => setQueuePrefillId("")}
        />

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardContent className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search journal entries by symbol, setup, mistake tag..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="ps-8"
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
                    { key: "followed", label: "Followed" },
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
            filteredJournal.map((entry) => {
              const grade = computeExecutionGrade(entry);
              return (
                <Card key={entry.id}>
                  <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded border px-1.5 font-mono text-xs font-bold ${grade.tone}`}
                          title="Execution Discipline Grade"
                        >
                          {grade.grade}
                        </span>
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
                      <div className="text-end">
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
                        onClick={() => setDeleteTargetId(entry.id)}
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
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({ src: entry.screenshotDataUrl!, title: entry.title })
                        }
                        className="block w-full overflow-hidden rounded-lg border border-border"
                      >
                        <img
                          src={entry.screenshotDataUrl}
                          alt={`Chart snapshot for ${entry.title}`}
                          className="max-h-48 w-full object-cover transition hover:opacity-90"
                        />
                      </button>
                    ) : null}
                    <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs">
                      <strong>Lesson:</strong> {entry.lesson}
                    </div>
                    {entry.tradeId ? (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                          <Link href={`/trade-detail?id=${entry.tradeId}`}>
                            <ExternalLink className="me-1 h-3 w-3" />
                            Trade Detail ({entry.tradeId})
                          </Link>
                        </Button>
                        <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                          <Link href={`/trade-replay?id=${entry.tradeId}`}>
                            <Play className="me-1 h-3 w-3" />
                            Replay 20-Bar OHLC
                          </Link>
                        </Button>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {/* Full Edit Modal */}
      <Dialog open={editingEntry !== null} onOpenChange={(open) => !open && setEditingEntry(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Journal Review</DialogTitle>
            <DialogDescription>
              Update setup, mindset, mistake tags, R-result, P&amp;L, and notes for {editingEntry?.symbol}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="edit-jrn-title">Headline</Label>
              <Input id="edit-jrn-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="edit-jrn-setup">Setup</Label>
                <Input id="edit-jrn-setup" value={editSetup} onChange={(e) => setEditSetup(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Mindset</Label>
                <Select
                  value={editEmotion}
                  onValueChange={(v) => setEditEmotion(v as JournalEntry["emotion"])}
                >
                  <SelectTrigger>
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
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="edit-jrn-r">R-Result</Label>
                <Input id="edit-jrn-r" type="number" step="0.1" value={editR} onChange={(e) => setEditR(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-jrn-pnl">Net P&amp;L ($)</Label>
                <Input id="edit-jrn-pnl" type="number" step="10" value={editPnl} onChange={(e) => setEditPnl(e.target.value)} />
              </div>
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
              <Label className="text-xs">Mistake Tags</Label>
              <div className="flex flex-wrap gap-1.5">
                {MISTAKE_TAG_OPTIONS.map((tag) => {
                  const sel = editMistakeTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setEditMistakeTags((prev) =>
                          prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
                        )
                      }
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        sel
                          ? "border-destructive bg-destructive/15 text-destructive"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-jrn-notes">Execution Notes</Label>
              <Textarea id="edit-jrn-notes" rows={3} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-jrn-lesson">Key Lesson</Label>
              <Input id="edit-jrn-lesson" value={editLesson} onChange={(e) => setEditLesson(e.target.value)} />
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

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        open={deleteTargetId !== null}
        onOpenChange={(open) => !open && setDeleteTargetId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete journal review?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes this review and its mistake/emotion analytics from your journal.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteTargetId) {
                  deleteJournalEntry(deleteTargetId);
                  toast({ title: "Journal entry deleted" });
                }
                setDeleteTargetId(null);
              }}
            >
              Delete Entry
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Screenshot Lightbox Dialog */}
      <Dialog open={lightboxImage !== null} onOpenChange={(open) => !open && setLightboxImage(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{lightboxImage?.title}</DialogTitle>
          </DialogHeader>
          {lightboxImage ? (
            <img
              src={lightboxImage.src}
              alt={lightboxImage.title}
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ========================================================================== */
/* 7. TRADING PLAN BUILDER PAGE                                               */
/* ========================================================================== */

const PLAYBOOK_TEMPLATES: Record<
  string,
  { name: string; rules: Array<{ category: TradingPlanRule["category"]; text: string }> }
> = {
  ftmo_conservative: {
    name: "FTMO 2-Step Conservative",
    rules: [
      { category: "Risk Guardrail", text: "Cap risk per trade at 0.50% equity; stop trading after -1.5% daily loss." },
      { category: "Entry Criteria", text: "Only enter on HTF structure alignment with ≥ 1:2.0 R:R." },
      { category: "Session & News", text: "Stay flat ±15 min around USD CPI, NFP, and FOMC prints." },
    ],
  },
  funded_preservation: {
    name: "Funded Payout Preservation",
    rules: [
      { category: "Risk Guardrail", text: "Never risk more than 0.40% per setup once payout buffer is > +3%." },
      { category: "Psychology", text: "Stop trading immediately after hitting +1.5% daily profit lock to protect consistency ≤ 45%." },
      { category: "Session & News", text: "Verify zero active ±5 min funded blackout events before clicking buy/sell." },
    ],
  },
  ny_momentum: {
    name: "NY Session Momentum",
    rules: [
      { category: "Entry Criteria", text: "Trade NAS100 / XAUUSD only between 13:30–16:00 UTC post-cash open sweep." },
      { category: "Risk Guardrail", text: "Move SL to breakeven at +1.2R and trim 50% at +2.0R." },
      { category: "Psychology", text: "Maximum 3 executions per NY session — zero revenge entries after a full stop." },
    ],
  },
};

export function TradingPlanBuilderPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const [category, setCategory] = useState<TradingPlanRule["category"]>("Entry Criteria");
  const [filterCat, setFilterCat] = useState<"ALL" | TradingPlanRule["category"]>("ALL");
  const [ruleText, setRuleText] = useState("");
  const [checkedTodayIds, setCheckedTodayIds] = useState<string[]>([]);

  const activeRules = store.tradingPlan.filter((r) => r.active);
  const checkedActiveCount = activeRules.filter((r) => checkedTodayIds.includes(r.id)).length;
  const readinessPct =
    activeRules.length > 0 ? Math.round((checkedActiveCount / activeRules.length) * 100) : 100;
  const readyToTrade = activeRules.length > 0 && checkedActiveCount === activeRules.length;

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

  const applyTemplate = (templateKey: string) => {
    const tpl = PLAYBOOK_TEMPLATES[templateKey];
    if (!tpl) return;
    const existingTexts = new Set(store.tradingPlan.map((r) => r.text.toLowerCase()));
    let added = 0;
    for (const item of tpl.rules) {
      if (!existingTexts.has(item.text.toLowerCase())) {
        addTradingPlanRule(item.category, item.text);
        added += 1;
      }
    }
    toast({
      title: `Applied "${tpl.name}" template`,
      description:
        added > 0
          ? `Added ${added} new ${added === 1 ? "rule" : "rules"} to your playbook.`
          : "All template rules are already in your plan.",
    });
  };

  const handleExportPrintable = () => {
    const lines = [
      `# Trading Plan & Risk Guardrails — ${active.id} (${active.label})`,
      `Firm Daily Loss Limit: ${active.maxDailyLossPct}% | Firm Max Drawdown: ${active.maxDrawdownPct}% | Personal Daily Loss Limit: ${store.profile.personalDailyLossLimitPct ?? 2.5}% | Daily Profit Lock: +${store.profile.personalDailyProfitTargetPct ?? 3}%`,
      "",
      "## Active Rules",
      ...activeRules.map((r, i) => `${i + 1}. [${r.category}] ${r.text} (Adherence ${r.adherencePct}%)`),
    ].join("\n");
    const blob = new Blob([lines], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${active.id}-trading-plan.md`;
    link.click();
    URL.revokeObjectURL(url);
    toast({ title: "Exported printable Trading Plan (.md)" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Plan & Pre-Session Checklist"
        description="Complete your daily pre-session readiness checklist, manage rule library toggles, and sync quantitative risk caps."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={handleExportPrintable}>
              <Printer className="me-1.5 h-4 w-4" />
              Export Plan
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/trading-journal">Open Trade Journal</Link>
            </Button>
          </div>
        }
      />

      <AccountContextBar />

      {/* Quantitative Risk Guardrails Summary (Synced with PDLL) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Daily Readiness"
          value={`${checkedActiveCount}/${activeRules.length}`}
          hint={readyToTrade ? "Cleared — Ready to Trade!" : `${readinessPct}% checked off today`}
          tone={readyToTrade ? "positive" : "warning"}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Personal Daily Loss Cap"
          value={`${store.profile.personalDailyLossLimitPct ?? 2.5}%`}
          hint={`Firm hard cap ${active.maxDailyLossPct}% · Auto-flatten ${store.profile.autoFlattenOnPersonalLimit ? "ON" : "OFF"}`}
        />
        <KpiMetricCard
          label="Daily Profit Lock"
          value={`+${store.profile.personalDailyProfitTargetPct ?? 3.0}%`}
          hint="Protects 45% consistency score"
          tone="positive"
        />
        <KpiMetricCard
          label="Historical Adherence"
          value={`${avgAdherence}%`}
          hint={`${activeRules.length} active / ${store.tradingPlan.length - activeRules.length} paused`}
          tone={avgAdherence >= 85 ? "positive" : "warning"}
        />
      </div>

      {/* Daily Pre-Session Readiness Checklist (Separate from Active/Paused toggle!) */}
      <Card className={readyToTrade ? "border-emerald-500/40 bg-emerald-500/[0.04]" : undefined}>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Today&apos;s Pre-Session Readiness Checklist
            </CardTitle>
            <CardDescription>
              Check off every active rule before placing your first execution today
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={readyToTrade ? "default" : "secondary"}>
              {readyToTrade ? "READY TO TRADE" : `${readinessPct}% Complete`}
            </Badge>
            {checkedActiveCount > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => setCheckedTodayIds([])}>
                Reset Today
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={readinessPct} className="h-2" />
          <div className="grid gap-2 md:grid-cols-2">
            {activeRules.map((rule) => {
              const done = checkedTodayIds.includes(rule.id);
              return (
                <label
                  key={rule.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition ${
                    done ? "border-emerald-500/40 bg-emerald-500/10" : "border-border hover:bg-muted/30"
                  }`}
                >
                  <Checkbox
                    checked={done}
                    onCheckedChange={() =>
                      setCheckedTodayIds((prev) =>
                        prev.includes(rule.id)
                          ? prev.filter((id) => id !== rule.id)
                          : [...prev, rule.id],
                      )
                    }
                  />
                  <div>
                    <div className={`font-medium ${done ? "line-through text-muted-foreground" : "text-foreground"}`}>
                      {rule.text}
                    </div>
                    <div className="text-[10px] text-muted-foreground">{rule.category}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* 1-Click Prop Playbook Templates */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">1-Click Prop Playbook Templates</CardTitle>
          <CardDescription>Append institutional prop-firm guardrails directly to your rule library</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {Object.entries(PLAYBOOK_TEMPLATES).map(([key, tpl]) => (
            <Button key={key} variant="outline" size="sm" onClick={() => applyTemplate(key)}>
              <Plus className="me-1.5 h-3.5 w-3.5" />
              {tpl.name}
            </Button>
          ))}
        </CardContent>
      </Card>

      {/* Rule Library (Active / Paused Management) */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ListChecks className="h-4 w-4 text-primary" />
              Playbook Rule Library ({visibleRules.length})
            </CardTitle>
            <CardDescription>Enable/pause rules in your permanent playbook or add custom criteria</CardDescription>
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
                <div className="min-w-0">
                  <div
                    className={`text-sm font-medium ${!rule.active ? "line-through text-muted-foreground" : ""}`}
                  >
                    {rule.text}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {rule.category} ·{" "}
                    <span className="font-mono tabular-nums">{rule.adherencePct}%</span> adherence
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        rule.active ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"
                      }`}
                    >
                      {rule.active ? "Active" : "Paused"}
                    </span>
                    <Switch
                      checked={rule.active}
                      onCheckedChange={() => toggleTradingPlanRule(rule.id)}
                      aria-label={`Toggle active state for ${rule.text}`}
                    />
                  </div>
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
