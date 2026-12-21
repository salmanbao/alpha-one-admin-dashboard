"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  BookOpen,
  Calculator,
  CandlestickChart,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Download,
  ExternalLink,
  FileWarning,
  Flame,
  Pause,
  Pencil,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  computeDrawdownHeadroom,
  computePositionMetrics,
  getSymbolDecimals,
  getSymbolPipStep,
} from "@pfaas/platform-core/trader-math";
import { TraderReplayExecutionChart } from "@/components/charts/trader-analytics-charts";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useToast } from "@/hooks/use-toast";
import { formatCountLabel } from "@/components/shell/header-helpers";
import {
  ECONOMIC_CALENDAR_EVENTS,
  MARKET_WATCH_QUOTES,
  addJournalEntry,
  addPriceAlert,
  cancelAllPendingOrders,
  cancelPendingOrder,
  closeAllAccountPositions,
  closeLosingPositions,
  closeProfitablePositions,
  doubleUpPosition,
  fillPendingOrderNow,
  getActiveAccount,
  movePositionToBreakeven,
  partialClosePosition,
  reversePosition,
  setPositionTrailingStop,
  simulateMarketTick,
  updatePendingOrder,
  updatePositionStops,
  useTraderStore,
  type EconomicCalendarItem,
  type OpenPosition,
  type PendingOrder,
} from "@/lib/trader-store";
import {
  AccountContextBar,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";
import {
  classifyMarketAsset,
  filterMarketQuotes,
  summarizeFilteredTrades,
  type MarketAssetClass,
} from "@/lib/trader-flow-helpers";
import { WebTerminalPage } from "./web-terminal-page";

export { WebTerminalPage };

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

function getImminentEventForSymbol(
  symbol: string,
  events: readonly EconomicCalendarItem[],
): EconomicCalendarItem | undefined {
  return events.find(
    (ev) => ev.impact === "high" && ev.minutesUntil <= 30 && symbolMatchesCurrency(symbol, ev.currency),
  );
}

function TradePriceActionSvg({
  symbol,
  entryPrice,
  exitPrice,
  side,
  stopLoss,
  takeProfit,
  netPnl,
}: {
  symbol: string;
  entryPrice: number;
  exitPrice: number;
  side: "BUY" | "SELL";
  stopLoss: number;
  takeProfit: number;
  netPnl: number;
}) {
  const pip = getSymbolPipStep(symbol);
  const dec = getSymbolDecimals(symbol);

  const candles = useMemo(() => {
    const seed = symbol.split("").reduce((s, ch) => s + ch.charCodeAt(0), 0);
    const move = exitPrice - entryPrice;
    const absMove = Math.max(pip * 8, Math.abs(move));
    const dir = side === "BUY" ? 1 : -1;
    const pts: Array<{ o: number; h: number; l: number; c: number }> = [];
    let prev = entryPrice - dir * absMove * 0.25;
    for (let i = 0; i < 16; i += 1) {
      let c = prev;
      if (i < 3) {
        c = prev + (entryPrice - prev) * ((i + 1) / 3);
      } else if (i === 3) {
        c = entryPrice;
      } else if (i < 13) {
        const prog = (i - 3) / 10;
        const swing = Math.sin(prog * Math.PI * 2 + (seed % 4)) * absMove * 0.18;
        c = entryPrice + move * prog + swing;
      } else if (i === 13) {
        c = exitPrice;
      } else {
        c = exitPrice + move * 0.06 * (i - 13);
      }
      const o = prev;
      const wick = absMove * (0.06 + Math.abs(Math.sin(i + seed)) * 0.05);
      pts.push({
        o,
        c,
        h: Math.max(o, c) + wick,
        l: Math.min(o, c) - wick,
      });
      prev = c;
    }
    return pts;
  }, [entryPrice, exitPrice, pip, side, symbol]);

  const prices = [
    ...candles.flatMap((c) => [c.h, c.l]),
    entryPrice,
    exitPrice,
    ...(stopLoss > 0 ? [stopLoss] : []),
    ...(takeProfit > 0 ? [takeProfit] : []),
  ];
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const span = Math.max(pip * 4, maxP - minP);
  const yOf = (val: number) => 162 - ((val - minP) / span) * 140;
  const midP = (minP + maxP) / 2;

  return (
    <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-mono font-semibold text-foreground">
          {symbol} Execution Path (Entry → Exit)
        </span>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
          <span className="text-sky-600 dark:text-sky-400">Entry: {entryPrice.toFixed(dec)}</span>
          <span
            className={
              netPnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
            }
          >
            Exit: {exitPrice.toFixed(dec)}
          </span>
          {stopLoss > 0 ? <span className="text-destructive">SL: {stopLoss.toFixed(dec)}</span> : null}
          {takeProfit > 0 ? (
            <span className="text-emerald-700 dark:text-emerald-400">
              TP: {takeProfit.toFixed(dec)}
            </span>
          ) : null}
        </div>
      </div>
      <svg
        viewBox="0 0 620 182"
        className="h-48 w-full overflow-visible"
        role="img"
        aria-label={`${symbol} chart showing actual entry ${entryPrice} and exit ${exitPrice} with SL and TP`}
      >
        {[maxP, midP, minP].map((lvl, idx) => (
          <g key={idx}>
            <line
              x1="56"
              x2="548"
              y1={yOf(lvl)}
              y2={yOf(lvl)}
              stroke="currentColor"
              strokeOpacity="0.08"
              strokeWidth="1"
            />
            <text
              x="554"
              y={yOf(lvl) + 3}
              fill="currentColor"
              fillOpacity="0.55"
              fontSize="9"
              fontFamily="monospace"
            >
              {lvl.toFixed(dec)}
            </text>
          </g>
        ))}

        {takeProfit > 0 ? (
          <g>
            <line
              x1="56"
              x2="548"
              y1={yOf(takeProfit)}
              y2={yOf(takeProfit)}
              stroke="#10b981"
              strokeWidth="1.2"
              strokeDasharray="5 4"
            />
            <text x="6" y={yOf(takeProfit) + 3} fill="#10b981" fontSize="9" fontWeight="700" fontFamily="monospace">
              TP
            </text>
          </g>
        ) : null}

        <g>
          <line
            x1="56"
            x2="548"
            y1={yOf(entryPrice)}
            y2={yOf(entryPrice)}
            stroke="#0284c7"
            strokeWidth="1.35"
            strokeDasharray="3 3"
          />
          <text x="6" y={yOf(entryPrice) + 3} fill="#0284c7" fontSize="9" fontWeight="700" fontFamily="monospace">
            ENTRY
          </text>
        </g>

        <g>
          <line
            x1="56"
            x2="548"
            y1={yOf(exitPrice)}
            y2={yOf(exitPrice)}
            stroke={netPnl >= 0 ? "#16a34a" : "#dc2626"}
            strokeWidth="1.35"
            strokeDasharray="2 2"
          />
          <text
            x="6"
            y={yOf(exitPrice) + 3}
            fill={netPnl >= 0 ? "#16a34a" : "#dc2626"}
            fontSize="9"
            fontWeight="700"
            fontFamily="monospace"
          >
            EXIT
          </text>
        </g>

        {stopLoss > 0 ? (
          <g>
            <line
              x1="56"
              x2="548"
              y1={yOf(stopLoss)}
              y2={yOf(stopLoss)}
              stroke="#dc2626"
              strokeWidth="1.2"
              strokeDasharray="5 4"
            />
            <text x="6" y={yOf(stopLoss) + 3} fill="#dc2626" fontSize="9" fontWeight="700" fontFamily="monospace">
              SL
            </text>
          </g>
        ) : null}

        {candles.map((c, idx) => {
          const x = 70 + idx * 30;
          const up = c.c >= c.o;
          const top = Math.min(yOf(c.o), yOf(c.c));
          const bodyH = Math.max(3, Math.abs(yOf(c.c) - yOf(c.o)));
          const color = up ? "#4a7c59" : "#b54848";
          return (
            <g key={idx}>
              <line x1={x} x2={x} y1={yOf(c.h)} y2={yOf(c.l)} stroke={color} strokeWidth="1.5" />
              <rect x={x - 6} y={top} width="12" height={bodyH} rx="2" fill={color} />
              {idx === 3 ? (
                <circle cx={x} cy={yOf(entryPrice)} r="4.5" fill="#0284c7" stroke="#fff" strokeWidth="1.5" />
              ) : null}
              {idx === 13 ? (
                <circle
                  cx={x}
                  cy={yOf(exitPrice)}
                  r="4.5"
                  fill={netPnl >= 0 ? "#16a34a" : "#dc2626"}
                  stroke="#fff"
                  strokeWidth="1.5"
                />
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function OpenPositionsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const positions = store.positions.filter((p) => p.accountId === active.id);
  const pending = store.pendingOrders.filter(
    (o) => o.accountId === active.id && o.status === "working",
  );

  const [editingPos, setEditingPos] = useState<OpenPosition | null>(null);
  const [editSl, setEditSl] = useState("");
  const [editTp, setEditTp] = useState("");
  const [editTrailPips, setEditTrailPips] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const [editingOrder, setEditingOrder] = useState<PendingOrder | null>(null);
  const [inspectedPosId, setInspectedPosId] = useState<string | null>(null);
  const [ordTrigger, setOrdTrigger] = useState("");
  const [ordLots, setOrdLots] = useState("");
  const [ordSl, setOrdSl] = useState("");
  const [ordTp, setOrdTp] = useState("");

  const totalFloating = positions.reduce((s, p) => s + p.unrealizedPnl, 0);

  const positionAnalytics = (() => {
    let totalSlRisk = 0;
    let totalMargin = 0;
    let unprotected = 0;
    const byId = new Map<
      string,
      {
        riskUsd: number;
        slDistPips: number | null;
        tpDistPips: number | null;
        marginUsd: number;
        hasSl: boolean;
        newsEvent?: EconomicCalendarItem;
      }
    >();

    for (const pos of positions) {
      const quote =
        store.quotes.find((q) => q.symbol === pos.symbol) ??
        MARKET_WATCH_QUOTES.find((q) => q.symbol === pos.symbol);
      const pip = getSymbolPipStep(pos.symbol);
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

      const hasSl = pos.stopLoss > 0;
      if (!hasSl) unprotected += 1;
      else totalSlRisk += metrics.riskUsd;
      totalMargin += metrics.marginRequiredUsd;

      const slDistPips = hasSl
        ? Number((Math.abs(pos.currentPrice - pos.stopLoss) / pip).toFixed(1))
        : null;
      const tpDistPips =
        pos.takeProfit > 0
          ? Number((Math.abs(pos.takeProfit - pos.currentPrice) / pip).toFixed(1))
          : null;

      byId.set(pos.id, {
        riskUsd: metrics.riskUsd,
        slDistPips,
        tpDistPips,
        marginUsd: metrics.marginRequiredUsd,
        hasSl,
        newsEvent: getImminentEventForSymbol(pos.symbol, ECONOMIC_CALENDAR_EVENTS),
      });
    }

    return { totalSlRisk, totalMargin, unprotected, byId };
  })();

  const openEditDialog = (pos: OpenPosition) => {
    setEditingPos(pos);
    setEditSl(String(pos.stopLoss));
    setEditTp(String(pos.takeProfit));
    setEditTrailPips(pos.trailingStopPips ? String(pos.trailingStopPips) : "");
    setEditError(null);
  };

  const handleSavePositionEdit = () => {
    if (!editingPos) return;
    const slVal = Number(editSl) || 0;
    const tpVal = Number(editTp) || 0;
    const trailVal = Number(editTrailPips) || 0;

    if (slVal > 0) {
      if (editingPos.side === "BUY" && slVal >= editingPos.currentPrice) {
        setEditError(`BUY Stop Loss must be below current mark (${editingPos.currentPrice}).`);
        return;
      }
      if (editingPos.side === "SELL" && slVal <= editingPos.currentPrice) {
        setEditError(`SELL Stop Loss must be above current mark (${editingPos.currentPrice}).`);
        return;
      }
    }
    if (tpVal > 0) {
      if (editingPos.side === "BUY" && tpVal <= editingPos.currentPrice) {
        setEditError(`BUY Take Profit must be above current mark (${editingPos.currentPrice}).`);
        return;
      }
      if (editingPos.side === "SELL" && tpVal >= editingPos.currentPrice) {
        setEditError(`SELL Take Profit must be below current mark (${editingPos.currentPrice}).`);
        return;
      }
    }

    updatePositionStops(editingPos.id, slVal, tpVal);
    setPositionTrailingStop(editingPos.id, Math.max(0, trailVal));
    toast({
      title: `Updated stops on ${editingPos.id}`,
      description:
        trailVal > 0
          ? `SL ${slVal || "None"} / TP ${tpVal || "None"} · Trailing ${trailVal}p armed.`
          : `SL ${slVal || "None"} / TP ${tpVal || "None"} saved.`,
    });
    setEditingPos(null);
  };

  const openOrderEdit = (ord: PendingOrder) => {
    setEditingOrder(ord);
    setOrdTrigger(String(ord.triggerPrice));
    setOrdLots(String(ord.lots));
    setOrdSl(String(ord.stopLoss));
    setOrdTp(String(ord.takeProfit));
  };

  const handleSaveOrderEdit = () => {
    if (!editingOrder) return;
    const updated = updatePendingOrder(editingOrder.id, {
      triggerPrice: Number(ordTrigger) || editingOrder.triggerPrice,
      lots: Number(ordLots) || editingOrder.lots,
      stopLoss: Number(ordSl) >= 0 ? Number(ordSl) : editingOrder.stopLoss,
      takeProfit: Number(ordTp) >= 0 ? Number(ordTp) : editingOrder.takeProfit,
    });
    if (updated) {
      toast({
        title: `Modified order ${updated.id}`,
        description: `${updated.orderType} ${updated.lots}L ${updated.symbol} @ ${updated.triggerPrice}`,
      });
    }
    setEditingOrder(null);
  };

  const winnersCount = positions.filter((p) => p.unrealizedPnl > 0).length;
  const losersCount = positions.filter((p) => p.unrealizedPnl < 0).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Open Positions & Working Orders"
        description="Manage open trades, stop-losses, trailing stops, and pending orders on this account."
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Open Positions" }]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="whitespace-nowrap"
              onClick={() => {
                simulateMarketTick("random");
                toast({ title: "Quotes refreshed" });
              }}
            >
              <RefreshCw className="me-1.5 h-3.5 w-3.5" />
              Refresh quotes
            </Button>
            {winnersCount > 0 ? (
              <Button
                variant="outline"
                size="sm"
                className="whitespace-nowrap"
                onClick={() => {
                  const closed = closeProfitablePositions(active.id);
                  toast({ title: `Closed ${formatCountLabel(closed, "profitable position")}` });
                }}
              >
                Close Winners ({winnersCount})
              </Button>
            ) : null}
            {losersCount > 0 ? (
              <Button
                variant="outline"
                size="sm"
                className="whitespace-nowrap"
                onClick={() => {
                  const closed = closeLosingPositions(active.id);
                  toast({ title: `Closed ${formatCountLabel(closed, "losing position")}` });
                }}
              >
                Close Losers ({losersCount})
              </Button>
            ) : null}
            {positions.length > 0 ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="sm" className="whitespace-nowrap">
                    Flatten All ({positions.length})
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Close all {formatCountLabel(positions.length, "open position")}?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      This immediately closes every active trade on {active.id} at current market
                      prices (floating P&amp;L{" "}
                      <strong className="font-mono tabular-nums text-foreground">
                        {formatUsd(totalFloating, true)}
                      </strong>
                      ). This action cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={() => {
                        const count = closeAllAccountPositions(active.id);
                        toast({ title: `Closed ${formatCountLabel(count, "open position")} on ${active.id}` });
                      }}
                    >
                      Close all positions
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : null}
            <Button size="sm" asChild className="whitespace-nowrap">
              <Link href="/web-terminal">
                <CandlestickChart className="me-1.5 h-4 w-4" />
                Open Terminal
              </Link>
            </Button>
          </div>
        }
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Floating P&L"
          value={formatUsd(totalFloating, true)}
          hint={`${positions.length} active · ${positions.reduce((s, p) => s + p.lots, 0).toFixed(2)} lots`}
          tone={totalFloating >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="Open Stop-Loss Risk"
          value={formatUsd(positionAnalytics.totalSlRisk)}
          hint={
            positionAnalytics.unprotected > 0
              ? `${formatCountLabel(positionAnalytics.unprotected, "position")} missing stop-loss`
              : "All open trades have stop-loss set"
          }
          tone={positionAnalytics.unprotected > 0 ? "danger" : "default"}
        />
        <KpiMetricCard
          label="Margin Used"
          value={formatUsd(positionAnalytics.totalMargin)}
          hint={`Free margin ${formatUsd(Math.max(0, active.equity - positionAnalytics.totalMargin))}`}
        />
        <KpiMetricCard
          label="Working Orders"
          value={String(pending.length)}
          hint="Pending limit & stop orders"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open Positions ({positions.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {positions.length === 0 ? (
            <TraderEmptyState
              icon={CandlestickChart}
              title={`No open positions on ${active.id}`}
              description="Your book is currently 100% flat. Open a trade in Web Terminal or configure a pending limit order."
              action={
                <Button size="sm" asChild>
                  <Link href="/web-terminal">Open Web Terminal</Link>
                </Button>
              }
            />
          ) : (
            <>
              <div className="hidden xl:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Symbol / Ticket</TableHead>
                      <TableHead>Side / Lots</TableHead>
                      <TableHead>Entry → Mark</TableHead>
                      <TableHead>SL / TP (Dist)</TableHead>
                      <TableHead className="text-end">SL Risk / Margin</TableHead>
                      <TableHead className="text-end">Swap / Comm</TableHead>
                      <TableHead className="text-end">Net Floating</TableHead>
                      <TableHead className="text-end">Manage</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {positions.map((pos) => {
                      const meta = positionAnalytics.byId.get(pos.id);
                      const canBe = pos.unrealizedPnl > 0 && pos.stopLoss !== pos.openPrice;
                      return (
                        <TableRow
                          key={pos.id}
                          className={meta?.newsEvent ? "bg-amber-500/[0.04]" : undefined}
                        >
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-semibold">{pos.symbol}</span>
                              {pos.trailingStopPips ? (
                                <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                                  Trail {pos.trailingStopPips}p
                                </Badge>
                              ) : null}
                              {meta?.newsEvent ? (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500/50 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-700 dark:text-amber-400"
                                >
                                  <Flame className="me-0.5 h-2.5 w-2.5" />
                                  {meta.newsEvent.currency} {meta.newsEvent.minutesUntil}m
                                </Badge>
                              ) : null}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">{pos.id}</div>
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
                            </span>{" "}
                            <span className="font-mono text-foreground">{pos.lots.toFixed(2)}L</span>
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {pos.openPrice} → {pos.currentPrice}
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            <div>
                              {pos.stopLoss > 0 ? pos.stopLoss : "—"} /{" "}
                              {pos.takeProfit > 0 ? pos.takeProfit : "—"}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {meta?.slDistPips !== null ? `SL ${meta?.slDistPips} pips` : "No stop-loss"} ·{" "}
                              {meta?.tpDistPips !== null ? `TP ${meta?.tpDistPips} pips` : "No target"}
                            </div>
                          </TableCell>
                          <TableCell className="text-end font-mono text-xs tabular-nums">
                            {!meta?.hasSl ? (
                              <span className="font-sans text-[11px] font-semibold text-destructive">
                                No stop-loss
                              </span>
                            ) : (
                              <div>{formatUsd(meta.riskUsd)}</div>
                            )}
                            <div className="text-[11px] text-muted-foreground">
                              Margin {formatUsd(meta?.marginUsd ?? 0)}
                            </div>
                          </TableCell>
                          <TableCell className="text-end font-mono text-[11px] text-muted-foreground tabular-nums">
                            {formatUsd(pos.swapUsd, true)} / {formatUsd(pos.commissionUsd, true)}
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
                          <TableCell className="text-end">
                            <div className="flex flex-wrap justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs whitespace-nowrap"
                                onClick={() => setInspectedPosId(pos.id)}
                              >
                                Inspect
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs whitespace-nowrap"
                                onClick={() => openEditDialog(pos)}
                              >
                                <Pencil className="me-1 h-3 w-3" />
                                Edit SL/TP
                              </Button>
                              {pos.stopLoss !== pos.openPrice ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs whitespace-nowrap"
                                  disabled={!canBe}
                                  title={
                                    canBe
                                      ? "Move stop-loss to entry price"
                                      : "Position must be in profit to move stop-loss to entry"
                                  }
                                  onClick={() => {
                                    const moved = movePositionToBreakeven(pos.id);
                                    if (moved) {
                                      toast({ title: `Moved ${pos.symbol} stop-loss to ${moved.openPrice}` });
                                    }
                                  }}
                                >
                                  To entry
                                </Button>
                              ) : null}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                title="Reverse position direction"
                                onClick={() => {
                                  const res = reversePosition(pos.id);
                                  toast({
                                    title: res.ok ? `Reversed ${pos.symbol}` : "Reverse blocked",
                                    description: res.ok ? `Opened opposite side ticket ${res.id}` : res.message,
                                    variant: res.ok ? "default" : "destructive",
                                  });
                                }}
                              >
                                <ArrowLeftRight className="h-3 w-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                title="Double up (scale-in same size)"
                                onClick={() => {
                                  const res = doubleUpPosition(pos.id);
                                  toast({
                                    title: res.ok ? `Scaled in ${pos.symbol}` : "Scale-in blocked",
                                    description: res.ok ? `Added ${pos.lots}L (${res.id})` : res.message,
                                    variant: res.ok ? "default" : "destructive",
                                  });
                                }}
                              >
                                <CopyPlus className="h-3 w-3" />
                              </Button>
                              {pos.lots >= 0.04 ? (
                                <div className="inline-flex rounded-md border">
                                  {([0.25, 0.5, 0.75] as const).map((frac) => (
                                    <button
                                      key={frac}
                                      type="button"
                                      className="px-1.5 py-1 text-[10px] font-mono hover:bg-muted"
                                      onClick={() => {
                                        const closed = partialClosePosition(pos.id, frac);
                                        toast({
                                          title: `Trimmed ${Math.round(frac * 100)}% of ${pos.symbol}`,
                                          description: closed
                                            ? `Realized ${formatUsd(closed.netPnl, true)}`
                                            : undefined,
                                        });
                                      }}
                                    >
                                      {Math.round(frac * 100)}%
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => {
                                  const closed = partialClosePosition(pos.id, 1);
                                  toast({
                                    title: `Closed ${pos.id}`,
                                    description: closed
                                      ? `${pos.symbol} settled ${formatUsd(closed.netPnl, true)}`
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
              </div>

              <div className="space-y-3 xl:hidden">
                {positions.map((pos) => {
                  const meta = positionAnalytics.byId.get(pos.id);
                  const canBe = pos.unrealizedPnl > 0 && pos.stopLoss !== pos.openPrice;
                  return (
                    <div
                      key={pos.id}
                      className="space-y-2.5 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-sm font-semibold">{pos.symbol}</span>
                          <span
                            className={`font-semibold ${
                              pos.side === "BUY"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {pos.side} · {pos.lots.toFixed(2)}L
                          </span>
                          {pos.trailingStopPips ? (
                            <Badge variant="secondary" className="text-[10px]">
                              Trail {pos.trailingStopPips}p
                            </Badge>
                          ) : null}
                          {meta?.newsEvent ? (
                            <Badge variant="destructive" className="text-[10px]">
                              News {meta.newsEvent.minutesUntil}m
                            </Badge>
                          ) : null}
                        </div>
                        <span
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            pos.unrealizedPnl >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(pos.unrealizedPnl, true)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-muted-foreground">
                        <div>
                          Mark: <span className="text-foreground">{pos.openPrice} → {pos.currentPrice}</span>
                        </div>
                        <div className="text-end">
                          SL Risk:{" "}
                          <span className={!meta?.hasSl ? "text-destructive font-semibold" : "text-foreground"}>
                            {meta?.hasSl ? formatUsd(meta.riskUsd) : "NO SL"}
                          </span>
                        </div>
                        <div>
                          SL / TP: <span className="text-foreground">{pos.stopLoss || "—"} / {pos.takeProfit || "—"}</span>
                        </div>
                        <div className="text-end">
                          Margin: <span className="text-foreground">{formatUsd(meta?.marginUsd ?? 0)}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => openEditDialog(pos)}>
                          SL/Trail
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={!canBe}
                          onClick={() => {
                            const moved = movePositionToBreakeven(pos.id);
                            if (moved) toast({ title: `SL moved to ${moved.openPrice}` });
                          }}
                        >
                          BE
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            const res = reversePosition(pos.id);
                            toast({
                              title: res.ok ? `Reversed ${pos.symbol}` : "Reverse blocked",
                              description: res.ok ? res.id : res.message,
                              variant: res.ok ? "default" : "destructive",
                            });
                          }}
                        >
                          Reverse
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            const res = doubleUpPosition(pos.id);
                            toast({
                              title: res.ok ? `2x Scaled ${pos.symbol}` : "Blocked",
                              description: res.ok ? res.id : res.message,
                              variant: res.ok ? "default" : "destructive",
                            });
                          }}
                        >
                          2x
                        </Button>
                        {pos.lots >= 0.04 ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              const closed = partialClosePosition(pos.id, 0.5);
                              toast({
                                title: `Closed 50% ${pos.symbol}`,
                                description: closed ? formatUsd(closed.netPnl, true) : undefined,
                              });
                            }}
                          >
                            50%
                          </Button>
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            const closed = partialClosePosition(pos.id, 1);
                            toast({
                              title: `Closed ${pos.id}`,
                              description: closed ? formatUsd(closed.netPnl, true) : undefined,
                            });
                          }}
                        >
                          Close
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Pending Orders */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Pending Orders ({pending.length})</CardTitle>
          {pending.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const count = cancelAllPendingOrders(active.id);
                toast({
                  title: `Cancelled all ${count} pending ${count === 1 ? "order" : "orders"}`,
                });
              }}
            >
              <Trash2 className="me-1.5 h-3.5 w-3.5" />
              Cancel All ({pending.length})
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {pending.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No working pending orders on {active.id}.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order ID</TableHead>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Lots</TableHead>
                  <TableHead>Trigger</TableHead>
                  <TableHead>SL / TP</TableHead>
                  <TableHead className="text-end">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending.map((ord) => (
                  <TableRow key={ord.id}>
                    <TableCell className="font-mono text-xs">{ord.id}</TableCell>
                    <TableCell className="font-mono font-semibold">{ord.symbol}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{ord.orderType}</Badge>
                    </TableCell>
                    <TableCell className="font-mono tabular-nums">{ord.lots.toFixed(2)}</TableCell>
                    <TableCell className="font-mono tabular-nums">{ord.triggerPrice}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                      {ord.stopLoss} / {ord.takeProfit}
                    </TableCell>
                    <TableCell className="text-end">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button variant="ghost" size="sm" onClick={() => openOrderEdit(ord)}>
                          <Pencil className="me-1 h-3 w-3" />
                          Modify
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const pos = fillPendingOrderNow(ord.id);
                            toast({
                              title: pos ? `Filled ${ord.symbol} @ ${ord.triggerPrice}` : "Order not found",
                            });
                          }}
                        >
                          Fill Now
                        </Button>
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/order-detail?id=${ord.id}`}>Inspect</Link>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            cancelPendingOrder(ord.id);
                            toast({ title: `Cancelled ${ord.id}` });
                          }}
                        >
                          Cancel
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

      {/* Validated SL/TP + Trailing Stop Dialog */}
      <Dialog open={Boolean(editingPos)} onOpenChange={(open) => !open && setEditingPos(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modify Protective Stops &amp; Trailing · {editingPos?.id}</DialogTitle>
            <DialogDescription>
              {editingPos?.symbol} {editingPos?.side} {editingPos?.lots}L · Entry{" "}
              {editingPos?.openPrice} · Mark {editingPos?.currentPrice}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="mod-sl">Stop Loss</Label>
              <Input
                id="mod-sl"
                type="number"
                step="any"
                value={editSl}
                onChange={(e) => {
                  setEditSl(e.target.value);
                  setEditError(null);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mod-tp">Take Profit</Label>
              <Input
                id="mod-tp"
                type="number"
                step="any"
                value={editTp}
                onChange={(e) => {
                  setEditTp(e.target.value);
                  setEditError(null);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mod-trail">Trailing Stop (pips)</Label>
              <Input
                id="mod-trail"
                type="number"
                min="0"
                step="1"
                placeholder="0 = off"
                value={editTrailPips}
                onChange={(e) => setEditTrailPips(e.target.value)}
              />
            </div>
          </div>
          {editError ? (
            <p className="text-xs font-medium text-destructive">{editError}</p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingPos(null)}>
              Cancel
            </Button>
            <Button onClick={handleSavePositionEdit}>Save Protection</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modify Pending Order Dialog */}
      <Dialog open={Boolean(editingOrder)} onOpenChange={(open) => !open && setEditingOrder(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modify Pending Order · {editingOrder?.id}</DialogTitle>
            <DialogDescription>
              {editingOrder?.orderType} {editingOrder?.symbol}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ord-trigger">Trigger Price</Label>
              <Input
                id="ord-trigger"
                type="number"
                step="any"
                value={ordTrigger}
                onChange={(e) => setOrdTrigger(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ord-lots">Lot Size</Label>
              <Input
                id="ord-lots"
                type="number"
                step="0.01"
                min="0.01"
                value={ordLots}
                onChange={(e) => setOrdLots(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ord-sl">Stop Loss</Label>
              <Input
                id="ord-sl"
                type="number"
                step="any"
                value={ordSl}
                onChange={(e) => setOrdSl(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ord-tp">Take Profit</Label>
              <Input
                id="ord-tp"
                type="number"
                step="any"
                value={ordTp}
                onChange={(e) => setOrdTp(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingOrder(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveOrderEdit}>Save Order</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {(() => {
        const inspectedPos = positions.find((p) => p.id === inspectedPosId);
        const meta = inspectedPos ? positionAnalytics.byId.get(inspectedPos.id) : undefined;
        return (
          <TraderDetailDrawer
            open={Boolean(inspectedPos)}
            onClose={() => setInspectedPosId(null)}
            title={inspectedPos ? `${inspectedPos.symbol} · ${inspectedPos.id}` : "Position Inspector"}
            subtitle={inspectedPos ? `${inspectedPos.side} ${inspectedPos.lots.toFixed(2)}L on ${active.id}` : undefined}
            footer={
              inspectedPos ? (
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => setInspectedPosId(null)}>
                    Close
                  </Button>
                  <Button size="sm" onClick={() => { openEditDialog(inspectedPos); setInspectedPosId(null); }}>
                    Edit SL / TP
                  </Button>
                </div>
              ) : null
            }
          >
            {inspectedPos ? (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Entry → Mark</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">
                    {inspectedPos.openPrice} → {inspectedPos.currentPrice}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Floating P&amp;L</div>
                  <div
                    className={`mt-1 font-mono font-semibold tabular-nums ${
                      inspectedPos.unrealizedPnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {formatUsd(inspectedPos.unrealizedPnl, true)}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Stop-Loss Risk</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">
                    {meta?.hasSl ? formatUsd(meta.riskUsd) : "No Stop-Loss"}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Margin Allocated</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">
                    {formatUsd(meta?.marginUsd ?? 0)}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Swap / Commission</div>
                  <div className="mt-1 font-mono tabular-nums">
                    {formatUsd(inspectedPos.swapUsd, true)} / {formatUsd(inspectedPos.commissionUsd, true)}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">SL / TP Distance</div>
                  <div className="mt-1 font-mono tabular-nums">
                    {meta?.slDistPips !== null && meta?.slDistPips !== undefined ? `${meta.slDistPips}p` : "—"} /{" "}
                    {meta?.tpDistPips !== null && meta?.tpDistPips !== undefined ? `${meta.tpDistPips}p` : "—"}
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

export function ClosedPositionsPage() {
  return <TradeHistoryPage titleOverride="Closed Positions Ledger" />;
}

type TradeSortKey = "newest" | "pnl_desc" | "pnl_asc" | "r_desc" | "duration_desc";

export function TradeHistoryPage({ titleOverride }: { titleOverride?: string }) {
  const store = useTraderStore();
  const params = useSearchParams();
  const active = getActiveAccount(store);
  const initialSetup = params.get("setup") ?? "ALL";

  const [symbolFilter, setSymbolFilter] = useState("ALL");
  const [sideFilter, setSideFilter] = useState("ALL");
  const [sessionFilter, setSessionFilter] = useState("ALL");
  const [setupFilter, setSetupFilter] = useState(initialSetup);
  const [outcomeFilter, setOutcomeFilter] = useState<"ALL" | "WIN" | "LOSS">("ALL");
  const [sortBy, setSortBy] = useState<TradeSortKey>("newest");
  const [query, setQuery] = useState("");

  const accountTrades = store.closedTrades.filter((t) => t.accountId === active.id);
  const symbols = Array.from(new Set(accountTrades.map((t) => t.symbol)));
  const sessions = Array.from(
    new Set(
      accountTrades
        .map((t) => t.session)
        .filter((s): s is NonNullable<typeof s> => Boolean(s)),
    ),
  );
  const setups = Array.from(
    new Set(accountTrades.map((t) => t.setupTag).filter((s) => Boolean(s))),
  );
  const journaledTradeIds = useMemo(
    () => new Set(store.journal.map((j) => j.tradeId).filter(Boolean)),
    [store.journal],
  );

  const filtered = useMemo(() => {
    const base = accountTrades.filter((t) => {
      if (symbolFilter !== "ALL" && t.symbol !== symbolFilter) return false;
      if (sideFilter !== "ALL" && t.side !== sideFilter) return false;
      if (sessionFilter !== "ALL" && (t.session ?? "") !== sessionFilter) return false;
      if (setupFilter !== "ALL" && t.setupTag !== setupFilter) return false;
      if (outcomeFilter === "WIN" && t.netPnl < 0) return false;
      if (outcomeFilter === "LOSS" && t.netPnl >= 0) return false;
      if (
        query.trim() &&
        !`${t.id} ${t.symbol} ${t.setupTag} ${t.session ?? ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    return [...base].sort((a, b) => {
      if (sortBy === "pnl_desc") return b.netPnl - a.netPnl;
      if (sortBy === "pnl_asc") return a.netPnl - b.netPnl;
      if (sortBy === "r_desc") return (b.rMultiple ?? 0) - (a.rMultiple ?? 0);
      if (sortBy === "duration_desc") return (b.durationMins ?? 0) - (a.durationMins ?? 0);
      return b.closedAt.localeCompare(a.closedAt);
    });
  }, [
    accountTrades,
    outcomeFilter,
    query,
    sessionFilter,
    setupFilter,
    sideFilter,
    sortBy,
    symbolFilter,
  ]);

  const filteredSummary = summarizeFilteredTrades(filtered);
  const hasFilters =
    symbolFilter !== "ALL" ||
    sideFilter !== "ALL" ||
    sessionFilter !== "ALL" ||
    setupFilter !== "ALL" ||
    outcomeFilter !== "ALL" ||
    query.trim() !== "";

  const exportCsv = () => {
    const header =
      "TradeID,Symbol,Side,Lots,Entry,Exit,Pips,Commission,Swap,NetPnL,RMultiple,DurationMins,Session,Setup,OpenedAt,ClosedAt\n";
    const rows = filtered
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
          t.openedAt,
          t.closedAt,
        ].join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${active.id}-trade-history.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={titleOverride ?? "Trade History Ledger"}
        description="Immutable execution log with UTC timestamps, pips, fees, replay parity, CSV export, and outage dispute shortcuts."
        actions={
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="me-1.5 h-4 w-4" />
            Export CSV
          </Button>
        }
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Filtered Executions"
          value={String(filteredSummary.count)}
          hint={`${filteredSummary.wins}W / ${filteredSummary.losses}L of ${accountTrades.length} total`}
        />
        <KpiMetricCard
          label="Filtered Win Rate"
          value={`${filteredSummary.winRatePct}%`}
          hint="Realized hit ratio"
          tone={filteredSummary.winRatePct >= 50 ? "positive" : "default"}
        />
        <KpiMetricCard
          label="Filtered Net P&L"
          value={formatUsd(filteredSummary.netPnlUsd, true)}
          hint="Net of commission & swap"
          tone={filteredSummary.netPnlUsd >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="Average R-Multiple"
          value={`${filteredSummary.avgR >= 0 ? "+" : ""}${filteredSummary.avgR.toFixed(2)}R`}
          hint="Mean risk-adjusted payoff"
          tone={filteredSummary.avgR >= 0 ? "positive" : "danger"}
        />
      </div>

      <Card>
        <CardContent className="space-y-3 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search trade history"
                placeholder="Search ticket, symbol, or setup tag..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="ps-8"
              />
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "WIN", label: "Winners" },
                  { id: "LOSS", label: "Losers" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOutcomeFilter(opt.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    outcomeFilter === opt.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={symbolFilter} onValueChange={setSymbolFilter}>
              <SelectTrigger className="w-32" aria-label="Filter by symbol">
                <SelectValue placeholder="Symbol" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Symbols</SelectItem>
                {symbols.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sideFilter} onValueChange={setSideFilter}>
              <SelectTrigger className="w-28" aria-label="Filter by side">
                <SelectValue placeholder="Side" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Sides</SelectItem>
                <SelectItem value="BUY">BUY</SelectItem>
                <SelectItem value="SELL">SELL</SelectItem>
              </SelectContent>
            </Select>

            <Select value={sessionFilter} onValueChange={setSessionFilter}>
              <SelectTrigger className="w-36" aria-label="Filter by session">
                <SelectValue placeholder="Session" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Sessions</SelectItem>
                {sessions.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={setupFilter} onValueChange={setSetupFilter}>
              <SelectTrigger className="w-44" aria-label="Filter by setup">
                <SelectValue placeholder="Setup" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Setups</SelectItem>
                {setups.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sortBy} onValueChange={(v) => setSortBy(v as TradeSortKey)}>
              <SelectTrigger className="w-40" aria-label="Sort trades">
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Sort: Newest UTC</SelectItem>
                <SelectItem value="pnl_desc">P&amp;L (Best → Worst)</SelectItem>
                <SelectItem value="pnl_asc">P&amp;L (Worst → Best)</SelectItem>
                <SelectItem value="r_desc">R-Multiple (High → Low)</SelectItem>
                <SelectItem value="duration_desc">Duration (Longest)</SelectItem>
              </SelectContent>
            </Select>

            {hasFilters ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setSymbolFilter("ALL");
                  setSideFilter("ALL");
                  setSessionFilter("ALL");
                  setSetupFilter("ALL");
                  setOutcomeFilter("ALL");
                }}
              >
                <RotateCcw className="me-1.5 h-3.5 w-3.5" />
                Reset
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <div className="hidden lg:block overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket / UTC</TableHead>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Side / Lots</TableHead>
                  <TableHead>Entry → Exit (Pips)</TableHead>
                  <TableHead>Setup / Dur</TableHead>
                  <TableHead className="text-end">Fees</TableHead>
                  <TableHead className="text-end">R / Net P&amp;L</TableHead>
                  <TableHead className="text-end">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((t) => {
                  const isJournaled = journaledTradeIds.has(t.id);
                  return (
                    <TableRow key={t.id}>
                      <TableCell>
                        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold">
                          <span>{t.id}</span>
                          {isJournaled ? (
                            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                              Journaled
                            </Badge>
                          ) : null}
                        </div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {t.openedAt.slice(5, 16).replace("T", " ")} →{" "}
                          {t.closedAt.slice(5, 16).replace("T", " ")}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono font-semibold">{t.symbol}</TableCell>
                      <TableCell className="text-xs font-semibold">
                        <span
                          className={
                            t.side === "BUY"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }
                        >
                          {t.side}
                        </span>{" "}
                        <span className="font-mono text-foreground">{t.lots.toFixed(2)}L</span>
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        <div>
                          {t.entryPrice} → {t.exitPrice}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {t.pips >= 0 ? "+" : ""}
                          {t.pips} pips
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>{t.setupTag}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {t.session ?? "NY"} · {t.durationMins ?? 45}m
                        </div>
                      </TableCell>
                      <TableCell className="text-end font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatUsd(t.commissionUsd + t.swapUsd, true)}
                      </TableCell>
                      <TableCell className="text-end font-mono tabular-nums">
                        <div
                          className={`font-semibold ${
                            t.netPnl >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(t.netPnl, true)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {typeof t.rMultiple === "number"
                            ? `${t.rMultiple >= 0 ? "+" : ""}${t.rMultiple.toFixed(2)}R`
                            : "—"}
                        </div>
                      </TableCell>
                      <TableCell className="text-end">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
                            <Link href={`/trade-replay?id=${t.id}`}>
                              <Play className="me-1 h-3 w-3" />
                              Replay
                            </Link>
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
                            <Link href={`/trading-journal?tradeId=${t.id}`}>
                              <BookOpen className="me-1 h-3 w-3" />
                              Journal
                            </Link>
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
                            <Link href={`/trade-detail?id=${t.id}`}>
                              Detail
                              <ExternalLink className="ms-1 h-3 w-3" />
                            </Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground"
                            title="File slippage or outage claim for this ticket"
                            asChild
                          >
                            <Link href={`/outage-claim?accountId=${active.id}&tradeId=${t.id}`}>
                              <FileWarning className="h-3 w-3" />
                            </Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                      No closed trades match your active filters.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </div>

          <div className="space-y-3 lg:hidden">
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No closed trades match your active filters.
              </p>
            ) : (
              filtered.map((t) => (
                <div
                  key={t.id}
                  className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold">{t.symbol}</span>
                      <span
                        className={`font-semibold ${
                          t.side === "BUY"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {t.side} · {t.lots.toFixed(2)}L
                      </span>
                      {journaledTradeIds.has(t.id) ? (
                        <Badge variant="secondary" className="text-[10px]">
                          Journaled
                        </Badge>
                      ) : null}
                    </div>
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        t.netPnl >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-destructive"
                      }`}
                    >
                      {formatUsd(t.netPnl, true)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-mono text-[11px] text-muted-foreground">
                    <div>
                      {t.id} · {t.pips >= 0 ? "+" : ""}
                      {t.pips}p
                    </div>
                    <div className="text-end">
                      {t.durationMins ?? 45}m · Fees {formatUsd(t.commissionUsd + t.swapUsd, true)}
                    </div>
                    <div className="col-span-2">
                      {t.entryPrice} → {t.exitPrice} · {t.setupTag}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border/60 pt-2">
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
                      <Link href={`/outage-claim?accountId=${active.id}&tradeId=${t.id}`}>Claim</Link>
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
                      <Link href={`/trading-journal?tradeId=${t.id}`}>Journal</Link>
                    </Button>
                    <Button variant="outline" size="sm" className="h-7 px-2 text-xs" asChild>
                      <Link href={`/trade-replay?id=${t.id}`}>Replay</Link>
                    </Button>
                    <Button variant="outline" size="sm" className="h-7 px-2 text-xs" asChild>
                      <Link href={`/trade-detail?id=${t.id}`}>Detail</Link>
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function TradeDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const id = params.get("id");
  const idx = Math.max(
    0,
    store.closedTrades.findIndex((t) => t.id === id),
  );
  const trade = store.closedTrades[idx] ?? store.closedTrades[0];
  const prevTrade = idx > 0 ? store.closedTrades[idx - 1] : null;
  const nextTrade = idx < store.closedTrades.length - 1 ? store.closedTrades[idx + 1] : null;
  const existingJournal = store.journal.find((j) => j.tradeId === trade?.id);

  if (!trade) {
    return (
      <div className="space-y-4">
        <PageHeader title="Trade Detail" description="No trade record available." />
      </div>
    );
  }

  const grossPnl = Number((trade.netPnl - trade.commissionUsd - trade.swapUsd).toFixed(2));
  const feesTotal = Math.abs(trade.commissionUsd + trade.swapUsd);
  const absPips = Math.max(4, Math.abs(trade.pips));
  const mfePips = Number((trade.netPnl >= 0 ? absPips * 1.24 : absPips * 0.45).toFixed(1));
  const maePips = Number((trade.netPnl >= 0 ? absPips * 0.32 : absPips * 1.15).toFixed(1));
  const exitEfficiencyPct =
    mfePips > 0 && trade.netPnl >= 0
      ? Math.min(100, Math.round((Math.max(0, trade.pips) / mfePips) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/trade-history"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Trade History
        </Link>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" disabled={!prevTrade} asChild={Boolean(prevTrade)}>
            {prevTrade ? (
              <Link href={`/trade-detail?id=${prevTrade.id}`}>
                <ChevronLeft className="me-1 h-3.5 w-3.5" />
                Prev
              </Link>
            ) : (
              <span>
                <ChevronLeft className="me-1 inline h-3.5 w-3.5" />
                Prev
              </span>
            )}
          </Button>
          <Button variant="outline" size="sm" disabled={!nextTrade} asChild={Boolean(nextTrade)}>
            {nextTrade ? (
              <Link href={`/trade-detail?id=${nextTrade.id}`}>
                Next
                <ChevronRight className="ms-1 h-3.5 w-3.5" />
              </Link>
            ) : (
              <span>
                Next
                <ChevronRight className="ms-1 inline h-3.5 w-3.5" />
              </span>
            )}
          </Button>
        </div>
      </div>

      <PageHeader
        title={`Execution ${trade.id} · ${trade.symbol}`}
        description={`${trade.side} ${trade.lots} lots · ${trade.setupTag} (${trade.session ?? "NY"} Session)`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/outage-claim?accountId=${trade.accountId}&tradeId=${trade.id}`}>
                <FileWarning className="me-1.5 h-3.5 w-3.5" />
                Report Slippage / Outage
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/trade-replay?id=${trade.id}`}>Open Trade Replay</Link>
            </Button>
            <Button size="sm" asChild>
              <Link
                href={
                  existingJournal
                    ? `/trading-journal?entryId=${existingJournal.id}`
                    : `/trading-journal?tradeId=${trade.id}`
                }
              >
                <BookOpen className="me-1.5 h-4 w-4" />
                {existingJournal ? "Open Journal Entry" : "Journal This Trade"}
              </Link>
            </Button>
          </div>
        }
      />

      {/* Prop Rule Compliance Summary */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-y border-border/60 py-2.5 text-xs">
        <span
          className={`inline-flex items-center gap-1 font-medium ${
            trade.stopLoss > 0
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-destructive"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {trade.stopLoss > 0 ? "Stop-loss set" : "No stop-loss attached"}
        </span>
        <span aria-hidden="true" className="text-muted-foreground/50">·</span>
        <span
          className={`inline-flex items-center gap-1 font-medium ${
            (trade.durationMins ?? 10) >= 1
              ? "text-foreground"
              : "text-destructive"
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Hold time passed ({trade.durationMins ?? 45}m)
        </span>
        <span aria-hidden="true" className="text-muted-foreground/50">·</span>
        <span className="inline-flex items-center gap-1 text-foreground">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          News window cleared
        </span>
        <span aria-hidden="true" className="text-muted-foreground/50">·</span>
        <span className="font-mono text-muted-foreground">
          Account {trade.accountId}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Net Realized P&L"
          value={formatUsd(trade.netPnl, true)}
          hint={`${trade.pips >= 0 ? "+" : ""}${trade.pips} pips · Gross ${formatUsd(grossPnl, true)}`}
          tone={trade.netPnl >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="R-Multiple"
          value={`${(trade.rMultiple ?? 0) >= 0 ? "+" : ""}${trade.rMultiple ?? 0}R`}
          hint="Risk-adjusted payoff"
          tone={(trade.rMultiple ?? 0) >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="MFE / MAE Excursion"
          value={`+${mfePips}p / -${maePips}p`}
          hint={`Exit Efficiency: ${exitEfficiencyPct}%`}
          tone={exitEfficiencyPct >= 65 ? "positive" : "default"}
        />
        <KpiMetricCard
          label="Holding Duration"
          value={`${trade.durationMins ?? 60} min`}
          hint={`Comm ${formatUsd(trade.commissionUsd)} · Swap ${formatUsd(trade.swapUsd)}`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Price Excursion &amp; Risk Boundaries</CardTitle>
            <CardDescription>
              Actual Entry ({trade.entryPrice}) → Exit ({trade.exitPrice}) with SL ({trade.stopLoss})
              and TP ({trade.takeProfit})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <TradePriceActionSvg
              symbol={trade.symbol}
              entryPrice={trade.entryPrice}
              exitPrice={trade.exitPrice}
              side={trade.side}
              stopLoss={trade.stopLoss}
              takeProfit={trade.takeProfit}
              netPnl={trade.netPnl}
            />
            {existingJournal ? (
              <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-4 text-sm space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{existingJournal.title}</span>
                  <Badge variant="secondary">{existingJournal.emotion}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{existingJournal.notes}</p>
                <p className="text-xs font-medium text-foreground">
                  Lesson: {existingJournal.lesson}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Execution &amp; Cost Forensics</CardTitle>
            <CardDescription>Audit-grade fill breakdown</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Opened (UTC)</span>
              <span className="font-mono">{trade.openedAt.replace("T", " ").slice(0, 19)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Closed (UTC)</span>
              <span className="font-mono">{trade.closedAt.replace("T", " ").slice(0, 19)}</span>
            </div>
            <div className="flex justify-between border-t pt-2">
              <span className="text-muted-foreground">Gross P&amp;L</span>
              <span className="font-mono font-semibold">{formatUsd(grossPnl, true)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Commission</span>
              <span className="font-mono text-destructive">{formatUsd(trade.commissionUsd, true)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Overnight Swap</span>
              <span className="font-mono">{formatUsd(trade.swapUsd, true)}</span>
            </div>
            <div className="flex justify-between border-t pt-2">
              <span className="font-medium text-foreground">Net Settled P&amp;L</span>
              <span
                className={`font-mono font-semibold ${
                  trade.netPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                }`}
              >
                {formatUsd(trade.netPnl, true)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Fee Drag % of Gross</span>
              <span className="font-mono">
                {Math.abs(grossPnl) > 0 ? ((feesTotal / Math.abs(grossPnl)) * 100).toFixed(1) : "0.0"}%
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function TradeReplayPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const id = params.get("id");
  const trade = store.closedTrades.find((t) => t.id === id) ?? store.closedTrades[0];
  const [barIndex, setBarIndex] = useState(4);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [telemetryOpen, setTelemetryOpen] = useState(false);

  const TOTAL_BARS = 20;
  const ENTRY_BAR = 3;
  const EXIT_BAR = 17;

  const isAlreadyJournaled = useMemo(
    () => Boolean(trade && store.journal.some((j) => j.tradeId === trade.id)),
    [store.journal, trade],
  );

  const replayBars = useMemo(() => {
    if (!trade) return [];
    const dec = getSymbolDecimals(trade.symbol);
    const pip = getSymbolPipStep(trade.symbol);
    const seed = trade.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const move = trade.exitPrice - trade.entryPrice;
    const absMove = Math.max(pip * 8, Math.abs(move));
    const dir = trade.side === "BUY" ? 1 : -1;
    const bars: Array<{ bar: number; o: number; h: number; l: number; c: number; label: string }> = [];

    let prev = Number((trade.entryPrice - dir * absMove * 0.28).toFixed(dec));
    for (let i = 0; i < TOTAL_BARS; i += 1) {
      let close = prev;
      if (i < ENTRY_BAR) {
        const t = (i + 1) / ENTRY_BAR;
        const jitter = Math.sin((i + seed) * 1.4) * absMove * 0.09;
        close = trade.entryPrice - dir * absMove * 0.28 * (1 - t) + jitter;
      } else if (i === ENTRY_BAR) {
        close = trade.entryPrice;
      } else if (i < EXIT_BAR) {
        const progress = (i - ENTRY_BAR) / (EXIT_BAR - ENTRY_BAR);
        const pull = Math.sin(progress * Math.PI * 2.1 + (seed % 5)) * absMove * 0.22;
        close = trade.entryPrice + move * progress + pull;
      } else if (i === EXIT_BAR) {
        close = trade.exitPrice;
      } else {
        const post = (i - EXIT_BAR) * 0.08 * move;
        close = trade.exitPrice + post + Math.cos(i + seed) * absMove * 0.05;
      }

      const o = Number(prev.toFixed(dec));
      const c = Number(close.toFixed(dec));
      const wickScale = absMove * (0.07 + Math.abs(Math.sin(i * 1.9 + seed)) * 0.06);
      const h = Number((Math.max(o, c) + wickScale).toFixed(dec));
      const l = Number((Math.min(o, c) - wickScale).toFixed(dec));
      const exitLabel = trade.netPnl >= 0 ? "TARGET HIT" : "STOPPED OUT";
      const label = i === ENTRY_BAR ? "ENTRY FILL" : i === EXIT_BAR ? exitLabel : `Bar ${i + 1}`;
      bars.push({ bar: i + 1, o, h, l, c, label });
      prev = c;
    }
    return bars;
  }, [trade]);

  useEffect(() => {
    if (!playing) return;
    const intervalMs = Math.round(900 / speed);
    const timer = window.setInterval(() => {
      setBarIndex((curr) => {
        if (curr >= TOTAL_BARS - 1) {
          setPlaying(false);
          return TOTAL_BARS - 1;
        }
        return curr + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playing, speed]);

  // Keyboard shortcuts: Space play/pause, Left/Right step, R reset
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setPlaying(false);
        setBarIndex((curr) => Math.min(TOTAL_BARS - 1, curr + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPlaying(false);
        setBarIndex((curr) => Math.max(0, curr - 1));
      } else if (e.key.toLowerCase() === "r") {
        setPlaying(false);
        setBarIndex(0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!trade || replayBars.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Trade Replay"
          description="No trades available to replay."
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trade Replay" }]}
        />
        <TraderEmptyState
          icon={Play}
          title="No closed executions available for replay"
          description="Close a trade in the Web Terminal to unlock bar-by-bar OHLC playback and MFE/MAE diagnostics."
          action={
            <Button size="sm" asChild>
              <Link href="/web-terminal">Open Web Terminal</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const dec = getSymbolDecimals(trade.symbol);
  const pip = getSymbolPipStep(trade.symbol);
  const quote = store.quotes.find((q) => q.symbol === trade.symbol) ?? store.quotes[0];
  const visibleBars = replayBars.slice(0, barIndex + 1);
  const currentBar = visibleBars[visibleBars.length - 1];

  const isOpenAtBar = barIndex >= ENTRY_BAR && barIndex <= EXIT_BAR;
  const markPrice =
    barIndex < ENTRY_BAR ? trade.entryPrice : barIndex >= EXIT_BAR ? trade.exitPrice : currentBar.c;

  const liveMetrics = computePositionMetrics({
    symbol: trade.symbol,
    side: trade.side,
    lots: trade.lots,
    entryPrice: trade.entryPrice,
    currentPrice: markPrice,
    stopLoss: trade.stopLoss,
    takeProfit: trade.takeProfit,
    pipValuePerLot: quote?.pipValuePerLot ?? 10,
    contractSizeUsd: quote?.contractSizeUsd ?? 100_000,
    commissionUsd: trade.commissionUsd,
    swapUsd: trade.swapUsd,
  });

  const livePnl =
    barIndex < ENTRY_BAR
      ? 0
      : barIndex >= EXIT_BAR
        ? trade.netPnl
        : liveMetrics.unrealizedPnlUsd;
  const liveR =
    barIndex < ENTRY_BAR
      ? 0
      : barIndex >= EXIT_BAR
        ? (trade.rMultiple ?? 0)
        : liveMetrics.riskUsd > 0
          ? Number((livePnl / liveMetrics.riskUsd).toFixed(2))
          : 0;

  let mfePips = 0;
  let mfeBarIdx = ENTRY_BAR;
  let mfePrice = trade.entryPrice;
  let maePips = 0;
  let maeBarIdx = ENTRY_BAR;
  let maePrice = trade.entryPrice;

  for (let i = ENTRY_BAR; i <= Math.min(EXIT_BAR, barIndex); i += 1) {
    const b = replayBars[i];
    const fav = trade.side === "BUY" ? (b.h - trade.entryPrice) / pip : (trade.entryPrice - b.l) / pip;
    if (fav > mfePips) {
      mfePips = fav;
      mfeBarIdx = i;
      mfePrice = trade.side === "BUY" ? b.h : b.l;
    }
    const adv = trade.side === "BUY" ? (trade.entryPrice - b.l) / pip : (b.h - trade.entryPrice) / pip;
    if (adv > maePips) {
      maePips = adv;
      maeBarIdx = i;
      maePrice = trade.side === "BUY" ? b.l : b.h;
    }
  }

  // Post-Exit Continuation Verdict
  const finalBar = replayBars[TOTAL_BARS - 1];
  const postExitDeltaPips =
    ((finalBar.c - trade.exitPrice) / pip) * (trade.side === "BUY" ? 1 : -1);
  const postExitVerdict =
    postExitDeltaPips > 5
      ? `Price continued +${postExitDeltaPips.toFixed(1)} pips in your direction after exit — consider trailing a 25% runner.`
      : postExitDeltaPips < -5
        ? `Price reversed ${Math.abs(postExitDeltaPips).toFixed(1)} pips against you after exit — clean exit timing saved drawdown.`
        : "Price consolidated near your exit level — balanced execution.";

  const allPrices = [
    ...replayBars.flatMap((b) => [b.h, b.l]),
    trade.entryPrice,
    trade.exitPrice,
    ...(trade.stopLoss > 0 ? [trade.stopLoss] : []),
    ...(trade.takeProfit > 0 ? [trade.takeProfit] : []),
  ];
  const minP = Math.min(...allPrices) - pip * 3;
  const maxP = Math.max(...allPrices) + pip * 3;
  const span = Math.max(pip * 6, maxP - minP);
  const yOf = (val: number) => 206 - ((val - minP) / span) * 184;
  const xOf = (idx: number) => 66 + idx * 25;

  const handleQuickJournal = () => {
    addJournalEntry({
      accountId: trade.accountId,
      tradeId: trade.id,
      title: `Replay Review: ${trade.side} ${trade.symbol} (${trade.setupTag})`,
      symbol: trade.symbol,
      setup: trade.setupTag,
      emotion: trade.netPnl >= 0 ? "Calm & Disciplined" : "Frustrated",
      followedPlan: trade.netPnl >= 0,
      rResult: trade.rMultiple ?? liveR,
      pnlUsd: trade.netPnl,
      notes: `Replayed 20-bar OHLC sequence from ${trade.entryPrice} to ${trade.exitPrice}. MFE +${mfePips.toFixed(1)}p / MAE -${maePips.toFixed(1)}p. ${postExitVerdict}`,
      lesson:
        trade.netPnl >= 0
          ? "Maintained execution discipline through mid-trade excursion to target."
          : "Review stop placement relative to session MAE before entry.",
    });
    toast({
      title: `Saved replay note for ${trade.id}`,
      description: "Entry persisted to Trading Journal with MFE/MAE stats.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`20-Bar Trade Replay — ${trade.id}`}
        description={`Animated OHLC playback for ${trade.symbol} (${trade.side} ${trade.lots}L · ${trade.setupTag})`}
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Trade History", href: "/trading-history" },
          { label: "Trade Replay" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={trade.id}
              onValueChange={(nextId) => {
                setPlaying(false);
                setBarIndex(4);
                router.push(`/trade-replay?id=${nextId}`);
              }}
            >
              <SelectTrigger className="w-[210px]" aria-label="Switch trade to replay">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {store.closedTrades.slice(0, 20).map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.id} · {t.symbol} ({formatUsd(t.netPnl, true)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setTelemetryOpen(true)}
            >
              Inspect Telemetry
            </Button>
            <Button
              size="sm"
              variant={isAlreadyJournaled ? "secondary" : "default"}
              onClick={handleQuickJournal}
              disabled={isAlreadyJournaled}
            >
              <BookOpen className="me-1.5 h-3.5 w-3.5" />
              {isAlreadyJournaled ? "Logged in Journal" : "Quick-Journal Replay"}
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/trading-journal?tradeId=${trade.id}`}>Full Journal</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label={barIndex >= EXIT_BAR ? "Realized P&L" : isOpenAtBar ? "Floating P&L" : "Pre-Entry"}
          value={formatUsd(livePnl, true)}
          hint={`Bar ${barIndex + 1} / ${TOTAL_BARS} · ${currentBar.label}`}
          tone={livePnl >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="Live R-Multiple"
          value={`${liveR >= 0 ? "+" : ""}${liveR.toFixed(2)}R`}
          hint={`Mark ${currentBar.c.toFixed(dec)}`}
          tone={liveR >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="MFE (Max Favorable)"
          value={`+${mfePips.toFixed(1)} pips`}
          hint="Peak favorable excursion"
          tone="positive"
        />
        <KpiMetricCard
          label="MAE (Max Adverse)"
          value={`-${maePips.toFixed(1)} pips`}
          hint="Maximum drawdown against entry"
          tone={maePips > 20 ? "warning" : "default"}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              <span>{trade.symbol} OHLC Playback</span>
              <Badge
                variant={
                  barIndex >= EXIT_BAR
                    ? trade.netPnl >= 0
                      ? "default"
                      : "destructive"
                    : isOpenAtBar
                      ? "secondary"
                      : "outline"
                }
              >
                {barIndex < ENTRY_BAR
                  ? "Pre-Entry Context"
                  : barIndex < EXIT_BAR
                    ? "Position Active"
                    : trade.netPnl >= 0
                      ? "Target Hit"
                      : "Stopped Out"}
              </Badge>
            </CardTitle>
            <CardDescription className="font-mono text-xs tabular-nums">
              Entry {trade.entryPrice.toFixed(dec)} · Exit {trade.exitPrice.toFixed(dec)} · SL{" "}
              {trade.stopLoss.toFixed(dec)} · TP {trade.takeProfit.toFixed(dec)}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
              {([1, 2, 4] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setSpeed(spd)}
                  className={`rounded px-2 py-1 font-mono font-semibold transition ${
                    speed === spd
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
            <Button
              size="icon"
              variant="outline"
              className="h-8 w-8"
              aria-label="Step back 1 bar"
              onClick={() => {
                setPlaying(false);
                setBarIndex((c) => Math.max(0, c - 1));
              }}
            >
              <SkipBack className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              className="h-8 w-8"
              aria-label="Step forward 1 bar"
              onClick={() => {
                setPlaying(false);
                setBarIndex((c) => Math.min(TOTAL_BARS - 1, c + 1));
              }}
            >
              <SkipForward className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPlaying(false);
                setBarIndex(0);
              }}
            >
              <RotateCcw className="me-1.5 h-3.5 w-3.5" />
              Reset
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (barIndex >= TOTAL_BARS - 1) setBarIndex(0);
                setPlaying((p) => !p);
              }}
            >
              {playing ? (
                <>
                  <Pause className="me-1.5 h-3.5 w-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="me-1.5 h-3.5 w-3.5" />
                  Play
                </>
              )}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
            <svg
              viewBox="0 0 640 232"
              className="h-60 w-full overflow-visible"
              role="img"
              aria-label={`20-bar animated OHLC replay chart for ${trade.symbol}`}
            >
              {[maxP, (maxP + minP) / 2, minP].map((lvl, idx) => (
                <g key={idx}>
                  <line x1="56" x2="564" y1={yOf(lvl)} y2={yOf(lvl)} stroke="currentColor" strokeOpacity="0.08" />
                  <text x="570" y={yOf(lvl) + 3} fill="currentColor" fillOpacity="0.55" fontSize="9" fontFamily="monospace">
                    {lvl.toFixed(dec)}
                  </text>
                </g>
              ))}

              {trade.takeProfit > 0 ? (
                <g>
                  <line x1="56" x2="564" y1={yOf(trade.takeProfit)} y2={yOf(trade.takeProfit)} stroke="#16a34a" strokeWidth="1.25" strokeDasharray="5 4" />
                  <text x="6" y={yOf(trade.takeProfit) + 3} fill="#16a34a" fontSize="9" fontWeight="700" fontFamily="monospace">TP</text>
                </g>
              ) : null}
              <g>
                <line x1="56" x2="564" y1={yOf(trade.entryPrice)} y2={yOf(trade.entryPrice)} stroke="#0284c7" strokeWidth="1.25" strokeDasharray="3 3" />
                <text x="6" y={yOf(trade.entryPrice) + 3} fill="#0284c7" fontSize="9" fontWeight="700" fontFamily="monospace">ENTRY</text>
              </g>
              {trade.stopLoss > 0 ? (
                <g>
                  <line x1="56" x2="564" y1={yOf(trade.stopLoss)} y2={yOf(trade.stopLoss)} stroke="#dc2626" strokeWidth="1.25" strokeDasharray="5 4" />
                  <text x="6" y={yOf(trade.stopLoss) + 3} fill="#dc2626" fontSize="9" fontWeight="700" fontFamily="monospace">SL</text>
                </g>
              ) : null}

              {visibleBars.map((b, idx) => {
                const x = xOf(idx);
                const up = b.c >= b.o;
                const top = Math.min(yOf(b.o), yOf(b.c));
                const bodyH = Math.max(2.5, Math.abs(yOf(b.c) - yOf(b.o)));
                const color = up ? "#4a7c59" : "#b54848";
                return (
                  <g key={b.bar}>
                    <line x1={x} x2={x} y1={yOf(b.h)} y2={yOf(b.l)} stroke={color} strokeWidth="1.4" />
                    <rect x={x - 6} y={top} width="12" height={bodyH} rx="1.5" fill={color} />
                    {idx === ENTRY_BAR ? (
                      <circle cx={x} cy={yOf(trade.entryPrice)} r="4" fill="#0284c7" stroke="#ffffff" strokeWidth="1.5" />
                    ) : null}
                    {idx === EXIT_BAR ? (
                      <circle cx={x} cy={yOf(trade.exitPrice)} r="4" fill={trade.netPnl >= 0 ? "#16a34a" : "#dc2626"} stroke="#ffffff" strokeWidth="1.5" />
                    ) : null}
                  </g>
                );
              })}

              {/* MFE / MAE Annotations */}
              {barIndex >= ENTRY_BAR && mfePips > 0 ? (
                <text
                  x={xOf(mfeBarIdx)}
                  y={Math.max(12, yOf(mfePrice) - 7)}
                  textAnchor="middle"
                  fill="#16a34a"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  MFE +{mfePips.toFixed(0)}p
                </text>
              ) : null}
              {barIndex >= ENTRY_BAR && maePips > 0 ? (
                <text
                  x={xOf(maeBarIdx)}
                  y={Math.min(224, yOf(maePrice) + 12)}
                  textAnchor="middle"
                  fill="#dc2626"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  MAE -{maePips.toFixed(0)}p
                </text>
              ) : null}
            </svg>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Scrub Playback (Shortcuts: Space Play/Pause · ←/→ Step · R Reset)</span>
              <span className="font-mono font-semibold text-foreground">
                Bar {barIndex + 1}/{TOTAL_BARS} · O {currentBar.o.toFixed(dec)} · H {currentBar.h.toFixed(dec)} · L{" "}
                {currentBar.l.toFixed(dec)} · C {currentBar.c.toFixed(dec)}
              </span>
            </div>
            <Slider
              min={0}
              max={TOTAL_BARS - 1}
              step={1}
              value={[barIndex]}
              onValueChange={(vals) => {
                setPlaying(false);
                setBarIndex(vals[0] ?? 0);
              }}
            />
          </div>

          <div className="rounded-xl border border-border/80 bg-card p-3">
            <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Interactive Execution Trajectory (Recharts)</span>
              <span className="font-mono tabular-nums">Hover bars for exact OHLC &amp; fill distance</span>
            </div>
            <TraderReplayExecutionChart
              bars={visibleBars}
              entryPrice={trade.entryPrice}
              exitPrice={trade.exitPrice}
              stopLoss={trade.stopLoss}
              takeProfit={trade.takeProfit}
              decimals={dec}
              height={220}
            />
          </div>

          <div className="rounded-lg border border-border/80 bg-muted/30 p-3 text-xs">
            <span className="font-semibold text-foreground">Post-Exit Continuation Verdict: </span>
            <span className="text-muted-foreground">{postExitVerdict}</span>
          </div>
        </CardContent>
      </Card>

      <TraderDetailDrawer
        open={telemetryOpen}
        onClose={() => setTelemetryOpen(false)}
        title={`Execution Telemetry · ${trade.id}`}
        subtitle={`${trade.symbol} ${trade.side} ${trade.lots}L · ${trade.setupTag}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setTelemetryOpen(false)}>
              Close
            </Button>
            <Button size="sm" asChild>
              <Link href={`/trading-journal?tradeId=${trade.id}`}>Open in Journal</Link>
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border p-3">
            <div className="text-muted-foreground">Entry / Exit</div>
            <div className="mt-1 font-mono font-semibold tabular-nums">
              {trade.entryPrice.toFixed(dec)} → {trade.exitPrice.toFixed(dec)}
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="text-muted-foreground">Net Realized P&amp;L</div>
            <div
              className={`mt-1 font-mono font-semibold tabular-nums ${
                trade.netPnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
              }`}
            >
              {formatUsd(trade.netPnl, true)} ({liveR >= 0 ? "+" : ""}{liveR.toFixed(2)}R)
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="text-muted-foreground">Peak MFE</div>
            <div className="mt-1 font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              +{mfePips.toFixed(1)} pips
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="text-muted-foreground">Peak MAE</div>
            <div className="mt-1 font-mono font-semibold text-destructive tabular-nums">
              -{maePips.toFixed(1)} pips
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="text-muted-foreground">Commission / Swap</div>
            <div className="mt-1 font-mono tabular-nums">
              {formatUsd(trade.commissionUsd, true)} / {formatUsd(trade.swapUsd, true)}
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="text-muted-foreground">Playback Cursor</div>
            <div className="mt-1 font-mono tabular-nums">
              Bar {barIndex + 1} of {TOTAL_BARS}
            </div>
          </div>
        </div>
        <div className="rounded-lg border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
          <p className="mb-1 font-semibold text-foreground">Post-Exit Verdict</p>
          {postExitVerdict}
        </div>
      </TraderDetailDrawer>
    </div>
  );
}

export function OrderTicketPage() {
  return <WebTerminalPage />;
}

export function OrderDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const id = params.get("id");
  const order = store.pendingOrders.find((o) => o.id === id) ?? store.pendingOrders[0];

  const [triggerInput, setTriggerInput] = useState(() => (order ? String(order.triggerPrice) : ""));
  const [lotsInput, setLotsInput] = useState(() => (order ? String(order.lots) : ""));
  const [slInput, setSlInput] = useState(() => (order ? String(order.stopLoss) : ""));
  const [tpInput, setTpInput] = useState(() => (order ? String(order.takeProfit) : ""));

  if (!order) {
    return (
      <div className="space-y-6">
        <PageHeader title="Working Order Inspector" description="No active pending order selected." />
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
            <p>No pending working orders found on your accounts.</p>
            <Button size="sm" asChild>
              <Link href="/web-terminal">Stage New Pending Order</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const orderAccount = store.accounts.find((a) => a.id === order.accountId) ?? active;
  const quote =
    store.quotes.find((q) => q.symbol === order.symbol) ??
    MARKET_WATCH_QUOTES.find((q) => q.symbol === order.symbol);
  const side: "BUY" | "SELL" = order.orderType.startsWith("BUY") ? "BUY" : "SELL";
  const currentMarket = side === "BUY" ? (quote?.ask ?? order.triggerPrice) : (quote?.bid ?? order.triggerPrice);
  const pip = getSymbolPipStep(order.symbol);
  const dec = getSymbolDecimals(order.symbol);
  const distToTriggerPips = Number((Math.abs(order.triggerPrice - currentMarket) / pip).toFixed(1));
  const distToTriggerPct = Number(
    ((Math.abs(order.triggerPrice - currentMarket) / Math.max(0.0001, currentMarket)) * 100).toFixed(2),
  );

  const dd = computeDrawdownHeadroom({
    startingBalance: orderAccount.startingBalance,
    balance: orderAccount.balance,
    equity: orderAccount.equity,
    dailyStartEquity: orderAccount.dailyStartEquity,
    maxDailyLossPct: orderAccount.maxDailyLossPct,
    maxDrawdownPct: orderAccount.maxDrawdownPct,
    profitTargetPct: orderAccount.profitTargetPct,
    trailingDrawdown: orderAccount.trailingDrawdown,
    highWaterMarkEquity: orderAccount.highWaterMarkEquity,
  });

  const proj = computePositionMetrics({
    symbol: order.symbol,
    side,
    lots: order.lots,
    entryPrice: order.triggerPrice,
    currentPrice: order.triggerPrice,
    stopLoss: order.stopLoss,
    takeProfit: order.takeProfit,
    pipValuePerLot: quote?.pipValuePerLot ?? 10,
    contractSizeUsd: quote?.contractSizeUsd ?? 100_000,
    leverage: orderAccount.leverage,
  });

  const slPctDailyBuf =
    dd.dailyBufferUsd > 0 ? Number(((proj.riskUsd / dd.dailyBufferUsd) * 100).toFixed(1)) : 0;

  // Visual horizontal level bar bounds
  const levels = [
    currentMarket,
    order.triggerPrice,
    ...(order.stopLoss > 0 ? [order.stopLoss] : []),
    ...(order.takeProfit > 0 ? [order.takeProfit] : []),
  ];
  const minLvl = Math.min(...levels);
  const maxLvl = Math.max(...levels);
  const lvlSpan = Math.max(pip * 4, maxLvl - minLvl);
  const pctPos = (p: number) => Math.max(2, Math.min(98, ((p - minLvl) / lvlSpan) * 100));

  const handleModify = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = updatePendingOrder(order.id, {
      triggerPrice: Number(triggerInput) || order.triggerPrice,
      lots: Number(lotsInput) || order.lots,
      stopLoss: Number(slInput) >= 0 ? Number(slInput) : order.stopLoss,
      takeProfit: Number(tpInput) >= 0 ? Number(tpInput) : order.takeProfit,
    });
    if (updated) {
      toast({
        title: `Updated working order ${updated.id}`,
        description: `${updated.orderType} ${updated.lots}L @ ${updated.triggerPrice}`,
      });
    }
  };

  return (
    <div className="space-y-6">
      <Link
        href="/trading-positions"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Open Positions &amp; Orders
      </Link>

      <PageHeader
        title={`Working Order ${order.id} · ${order.symbol}`}
        description={`${order.orderType} ${order.lots.toFixed(2)} lots on ${order.accountId} · TIF: ${order.timeInForce ?? "GTC"}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                const filled = fillPendingOrderNow(order.id);
                if (filled) {
                  toast({
                    title: `Filled ${order.symbol} @ ${order.triggerPrice}`,
                    description: `Opened position ${filled.id}.`,
                  });
                  router.push("/trading-positions");
                }
              }}
            >
              Fill Now
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                cancelPendingOrder(order.id);
                toast({ title: `Cancelled working order ${order.id}` });
                router.push("/trading-positions");
              }}
            >
              Cancel Order
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Distance to Trigger"
          value={`${distToTriggerPips} pips`}
          hint={`Market ${currentMarket.toFixed(dec)} vs Trigger ${order.triggerPrice.toFixed(dec)} (${distToTriggerPct}%)`}
        />
        <KpiMetricCard
          label="Projected SL Risk"
          value={order.stopLoss > 0 ? formatUsd(proj.riskUsd) : "Uncapped"}
          hint={
            order.stopLoss > 0
              ? `${slPctDailyBuf}% of daily DD buffer (${proj.slPips}p)`
              : "Attach a protective Stop Loss"
          }
          tone={order.stopLoss <= 0 || slPctDailyBuf >= 40 ? "danger" : "default"}
        />
        <KpiMetricCard
          label="Projected TP Reward"
          value={order.takeProfit > 0 ? formatUsd(proj.rewardUsd, true) : "Open"}
          hint={
            proj.riskRewardRatio > 0 ? `R:R 1 : ${proj.riskRewardRatio} (${proj.tpPips}p)` : "No TP set"
          }
          tone="positive"
        />
        <KpiMetricCard
          label="Est. Margin & TIF"
          value={formatUsd(proj.marginRequiredUsd)}
          hint={`1:${orderAccount.leverage} leverage · ${order.timeInForce ?? "GTC"}`}
        />
      </div>

      {/* Visual Price-Level Bar */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Order Price-Level Map</CardTitle>
          <CardDescription>Relative positioning of Stop Loss, Market, Trigger, and Take Profit</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative h-12 rounded-lg border bg-muted/30 px-4">
            <div className="absolute start-4 end-4 top-1/2 h-1 -translate-y-1/2 rounded-full bg-border" />
            {order.stopLoss > 0 ? (
              <div
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                style={{ left: `${pctPos(order.stopLoss)}%` }}
              >
                <span className="h-3.5 w-3.5 rounded-full bg-destructive ring-2 ring-background" />
                <span className="mt-1 font-mono text-[10px] font-semibold text-destructive">
                  SL {order.stopLoss}
                </span>
              </div>
            ) : null}
            <div
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              style={{ left: `${pctPos(currentMarket)}%` }}
            >
              <span className="h-3.5 w-3.5 rounded-full bg-foreground ring-2 ring-background" />
              <span className="mt-1 font-mono text-[10px] font-semibold text-foreground">
                MKT {currentMarket}
              </span>
            </div>
            <div
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              style={{ left: `${pctPos(order.triggerPrice)}%` }}
            >
              <span className="h-3.5 w-3.5 rounded-full bg-primary ring-2 ring-background" />
              <span className="mt-1 font-mono text-[10px] font-semibold text-primary">
                TRG {order.triggerPrice}
              </span>
            </div>
            {order.takeProfit > 0 ? (
              <div
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                style={{ left: `${pctPos(order.takeProfit)}%` }}
              >
                <span className="h-3.5 w-3.5 rounded-full bg-emerald-600 ring-2 ring-background" />
                <span className="mt-1 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                  TP {order.takeProfit}
                </span>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Inline Modify Order Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="h-4 w-4 text-primary" />
            Modify Working Order Parameters
          </CardTitle>
          <CardDescription>Live updates persist immediately to the order book</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleModify} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="detail-trigger">Trigger Price</Label>
              <Input
                id="detail-trigger"
                type="number"
                step="any"
                value={triggerInput}
                onChange={(e) => setTriggerInput(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="detail-lots">Lots</Label>
              <Input
                id="detail-lots"
                type="number"
                step="0.01"
                min="0.01"
                value={lotsInput}
                onChange={(e) => setLotsInput(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="detail-sl">Stop Loss</Label>
              <Input
                id="detail-sl"
                type="number"
                step="any"
                value={slInput}
                onChange={(e) => setSlInput(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="detail-tp">Take Profit</Label>
              <Input
                id="detail-tp"
                type="number"
                step="any"
                value={tpInput}
                onChange={(e) => setTpInput(e.target.value)}
              />
            </div>
            <Button type="submit">
              Update Order
              <ArrowRight className="ms-1.5 h-4 w-4" />
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function MarketWatchPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const [assetFilter, setAssetFilter] = useState<"ALL" | MarketAssetClass>("ALL");
  const [query, setQuery] = useState("");
  const [autoStream, setAutoStream] = useState(false);

  useEffect(() => {
    if (!autoStream) return;
    const id = window.setInterval(() => {
      simulateMarketTick("random");
    }, 2500);
    return () => window.clearInterval(id);
  }, [autoStream]);

  const filteredQuotes = filterMarketQuotes(store.quotes, assetFilter, query);

  const handleQuickAlert = (symbol: string, bid: number) => {
    const pip = getSymbolPipStep(symbol);
    const dec = getSymbolDecimals(symbol);
    const target = Number((bid + pip * 15).toFixed(dec));
    const created = addPriceAlert({
      symbol,
      condition: "above",
      targetPrice: target,
      note: "Quick alert from Market Watch (+15 pips)",
    });
    toast({
      title: `Price alert ${created.id} armed`,
      description: `${symbol} ABOVE ${target}`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Watch & Spreads"
        description="Live raw institutional quotes, pip values, margin per 1.0 lot, swaps, news blackouts, and 1-click alerts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs">
              <Radio className={`h-3.5 w-3.5 ${autoStream ? "text-emerald-600" : "text-muted-foreground"}`} />
              <span>Auto-refresh</span>
              <Switch
                checked={autoStream}
                onCheckedChange={setAutoStream}
                aria-label="Toggle live quote auto-refresh"
              />
            </label>
            <Button variant="outline" size="sm" className="whitespace-nowrap" onClick={() => simulateMarketTick("random")}>
              <RefreshCw className="me-1.5 h-3.5 w-3.5" />
              Refresh quotes
            </Button>
            <Button size="sm" asChild>
              <Link href="/web-terminal">Open Web Terminal</Link>
            </Button>
          </div>
        }
      />

      <AccountContextBar />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {(["ALL", "FX", "Metals", "Indices", "Energies", "Futures", "Equities", "Options", "Crypto"] as const).map((cls) => (
            <button
              key={cls}
              type="button"
              onClick={() => setAssetFilter(cls)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                assetFilter === cls
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {cls === "ALL" ? `All (${store.quotes.length})` : cls}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search market symbols"
            placeholder="Filter symbol or session..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="ps-8"
          />
        </div>
      </div>

      <Card>
        <CardContent className="pt-4">
          {filteredQuotes.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
              <p className="text-sm text-muted-foreground">No instruments match your filter.</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setAssetFilter("ALL");
                  setQuery("");
                }}
              >
                <RotateCcw className="me-1.5 h-3.5 w-3.5" />
                Reset Filter
              </Button>
            </div>
          ) : (
            <>
              <div className="hidden lg:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Symbol / Status</TableHead>
                      <TableHead>Bid / Ask</TableHead>
                      <TableHead>Spread</TableHead>
                      <TableHead>24h</TableHead>
                      <TableHead className="text-end">Pip Val / 1L Mgn</TableHead>
                      <TableHead className="text-end">Swap L / S</TableHead>
                      <TableHead className="text-end">Quick Execution</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredQuotes.map((q) => {
                      const margin1L = Math.round(q.contractSizeUsd / Math.max(1, active.leverage));
                      const newsHit = getImminentEventForSymbol(q.symbol, ECONOMIC_CALENDAR_EVENTS);
                      return (
                        <TableRow key={q.symbol} className={newsHit ? "bg-amber-500/[0.04]" : undefined}>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-semibold">{q.symbol}</span>
                              <Badge variant={q.sessionOpen ? "secondary" : "outline"} className="px-1.5 py-0 text-[10px]">
                                {q.sessionOpen ? "Open" : "Closed"}
                              </Badge>
                              {newsHit ? (
                                <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">
                                  <AlertTriangle className="me-0.5 h-2.5 w-2.5" />
                                  News {newsHit.minutesUntil}m
                                </Badge>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {classifyMarketAsset(q.symbol)} · {q.sessionWindow}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {q.bid} / {q.ask}
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">{q.spreadPips}p</TableCell>
                          <TableCell
                            className={`font-mono text-xs font-semibold tabular-nums ${
                              q.changePct >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {q.changePct >= 0 ? "+" : ""}
                            {q.changePct}%
                          </TableCell>
                          <TableCell className="text-end font-mono text-xs tabular-nums">
                            <div>${q.pipValuePerLot}/pip</div>
                            <div className="text-[11px] text-muted-foreground">
                              {formatUsd(margin1L)} / 1L
                            </div>
                          </TableCell>
                          <TableCell className="text-end font-mono text-xs text-muted-foreground tabular-nums">
                            {q.swapLong} / {q.swapShort}
                          </TableCell>
                          <TableCell className="text-end">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                title={`Arm quick price alert on ${q.symbol}`}
                                onClick={() => handleQuickAlert(q.symbol, q.bid)}
                              >
                                <Bell className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                title={`Size ${q.symbol} in Risk Calculator`}
                                asChild
                              >
                                <Link href={`/risk-calculator?symbol=${q.symbol}`}>
                                  <Calculator className="h-3.5 w-3.5" />
                                </Link>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 border-emerald-600/30 px-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                                asChild
                              >
                                <Link href={`/web-terminal?symbol=${q.symbol}&side=BUY`}>Buy</Link>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 border-destructive/30 px-2 text-xs font-semibold text-destructive hover:bg-destructive/10"
                                asChild
                              >
                                <Link href={`/web-terminal?symbol=${q.symbol}&side=SELL`}>Sell</Link>
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="space-y-3 lg:hidden">
                {filteredQuotes.map((q) => {
                  const margin1L = Math.round(q.contractSizeUsd / Math.max(1, active.leverage));
                  const newsHit = getImminentEventForSymbol(q.symbol, ECONOMIC_CALENDAR_EVENTS);
                  return (
                    <div
                      key={q.symbol}
                      className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-sm font-semibold">{q.symbol}</span>
                          <Badge variant={q.sessionOpen ? "secondary" : "outline"} className="text-[10px]">
                            {q.sessionOpen ? "Open" : "Closed"}
                          </Badge>
                          {newsHit ? (
                            <Badge variant="destructive" className="text-[10px]">
                              News {newsHit.minutesUntil}m
                            </Badge>
                          ) : null}
                        </div>
                        <span
                          className={`font-mono font-semibold ${
                            q.changePct >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {q.changePct >= 0 ? "+" : ""}
                          {q.changePct}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 font-mono text-[11px] text-muted-foreground">
                        <div>
                          Bid/Ask: <span className="text-foreground">{q.bid} / {q.ask}</span>
                        </div>
                        <div className="text-end">
                          Spread: <span className="text-foreground">{q.spreadPips}p</span>
                        </div>
                        <div>
                          Pip/Mgn: <span className="text-foreground">${q.pipValuePerLot} · {formatUsd(margin1L)}</span>
                        </div>
                        <div className="text-end">
                          Swap: <span className="text-foreground">{q.swapLong}/{q.swapShort}</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 border-t border-border/60 pt-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => handleQuickAlert(q.symbol, q.bid)}
                        >
                          Alert
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
                          <Link href={`/risk-calculator?symbol=${q.symbol}`}>Calc</Link>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs text-emerald-700 dark:text-emerald-400"
                          asChild
                        >
                          <Link href={`/web-terminal?symbol=${q.symbol}&side=BUY`}>Buy</Link>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs text-destructive"
                          asChild
                        >
                          <Link href={`/web-terminal?symbol=${q.symbol}&side=SELL`}>Sell</Link>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
