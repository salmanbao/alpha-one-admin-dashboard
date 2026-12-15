"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  BookOpen,
  CandlestickChart,
  Download,
  ExternalLink,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import {
  computeDrawdownHeadroom,
  computePositionMetrics,
  evaluateNewsBlackout,
  getSymbolDecimals,
  getSymbolPipStep,
} from "@pfaas/platform-core";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
  ECONOMIC_CALENDAR_EVENTS,
  cancelPendingOrder,
  closeAllAccountPositions,
  fillPendingOrderNow,
  flattenAllPositions,
  getActiveAccount,
  movePositionToBreakeven,
  partialClosePosition,
  partialClosePositionPercent,
  placeSimulatedOrder,
  simulateMarketTick,
  updatePositionLevels,
  updatePositionStops,
  useTraderStore,
  type OpenPosition,
} from "@/lib/trader-store";
import {
  InteractiveTerminalChart,
  TerminalBlotterCard,
  type TerminalTimeframe,
} from "../components/terminal-chart-and-blotter";
import {
  AccountContextBar,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";
import {
  classifyMarketAsset,
  filterMarketQuotes,
  parseTerminalQueryParams,
  summarizeFilteredTrades,
  type MarketAssetClass,
} from "@/lib/trader-flow-helpers";

function defaultLevelsForSymbol(
  symbol: string,
  side: "BUY" | "SELL",
  bid: number,
  ask: number,
  customRiskPips?: number | null,
) {
  const pip = getSymbolPipStep(symbol);
  const decimals = getSymbolDecimals(symbol);
  const entry = side === "BUY" ? ask : bid;
  const riskPips =
    customRiskPips && customRiskPips >= 1
      ? customRiskPips
      : symbol === "XAUUSD"
        ? 90
        : symbol === "NAS100" || symbol === "US30"
          ? 45
          : symbol === "BTCUSD"
            ? 450
            : 28;
  const rewardPips = riskPips * 2;
  const sl = side === "BUY" ? entry - riskPips * pip : entry + riskPips * pip;
  const tp = side === "BUY" ? entry + rewardPips * pip : entry - rewardPips * pip;
  return {
    sl: String(Number(sl.toFixed(decimals))),
    tp: String(Number(tp.toFixed(decimals))),
  };
}

function MiniPriceActionSvg({
  symbol,
  bid,
  ask,
  side,
  stopLoss,
  takeProfit,
}: {
  symbol: string;
  bid: number;
  ask: number;
  side: "BUY" | "SELL";
  stopLoss: number;
  takeProfit: number;
}) {
  const pip = getSymbolPipStep(symbol);
  const entry = side === "BUY" ? ask : bid;

  const candles = useMemo(() => {
    const seedOffset = symbol.split("").reduce((s, ch) => s + ch.charCodeAt(0), 0);
    const pts: Array<{ o: number; h: number; l: number; c: number }> = [];
    let prev = entry - pip * 22;
    for (let i = 0; i < 16; i++) {
      const wave = Math.sin((i + seedOffset) * 0.72) * 14 * pip + 1.4 * pip;
      const o = prev;
      const c = i === 15 ? entry : o + wave;
      const h = Math.max(o, c) + (Math.abs(Math.cos(i + seedOffset)) * 7 + 3) * pip;
      const l = Math.min(o, c) - (Math.abs(Math.sin(i + seedOffset)) * 7 + 3) * pip;
      pts.push({ o, h, l, c });
      prev = c;
    }
    return pts;
  }, [entry, pip, symbol]);

  const prices = [
    ...candles.flatMap((c) => [c.h, c.l]),
    entry,
    ...(stopLoss > 0 ? [stopLoss] : []),
    ...(takeProfit > 0 ? [takeProfit] : []),
  ];
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const span = Math.max(pip * 4, maxP - minP);
  const dec = getSymbolDecimals(symbol);
  const yOf = (val: number) => 154 - ((val - minP) / span) * 134;
  const midP = (minP + maxP) / 2;

  return (
    <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-mono font-semibold text-foreground">
          {symbol} Intraday Structure (M15)
        </span>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-muted-foreground tabular-nums">
          <span>Entry: {entry}</span>
          {stopLoss > 0 ? <span className="text-destructive">SL: {stopLoss}</span> : null}
          {takeProfit > 0 ? <span className="text-emerald-700 dark:text-emerald-400">TP: {takeProfit}</span> : null}
        </div>
      </div>
      <svg
        viewBox="0 0 620 172"
        className="h-44 w-full overflow-visible"
        role="img"
        aria-label={`${symbol} chart with Entry, Stop Loss, and Take Profit levels`}
      >
        {[maxP, midP, minP].map((lvl, idx) => (
          <g key={idx}>
            <line
              x1="54"
              x2="550"
              y1={yOf(lvl)}
              y2={yOf(lvl)}
              stroke="currentColor"
              strokeOpacity="0.08"
              strokeWidth="1"
            />
            <text
              x="556"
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
              x1="54"
              x2="550"
              y1={yOf(takeProfit)}
              y2={yOf(takeProfit)}
              stroke="#4a7c59"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <text
              x="4"
              y={yOf(takeProfit) + 3}
              fill="#4a7c59"
              fontSize="9"
              fontWeight="700"
              fontFamily="monospace"
            >
              TP
            </text>
          </g>
        ) : null}
        <g>
          <line
            x1="54"
            x2="550"
            y1={yOf(entry)}
            y2={yOf(entry)}
            stroke="#705c30"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <text
            x="4"
            y={yOf(entry) + 3}
            fill="#705c30"
            fontSize="9"
            fontWeight="700"
            fontFamily="monospace"
          >
            ENTRY
          </text>
        </g>
        {stopLoss > 0 ? (
          <g>
            <line
              x1="54"
              x2="550"
              y1={yOf(stopLoss)}
              y2={yOf(stopLoss)}
              stroke="#b54848"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <text
              x="4"
              y={yOf(stopLoss) + 3}
              fill="#b54848"
              fontSize="9"
              fontWeight="700"
              fontFamily="monospace"
            >
              SL
            </text>
          </g>
        ) : null}

        {candles.map((c, idx) => {
          const x = 68 + idx * 30;
          const up = c.c >= c.o;
          const top = Math.min(yOf(c.o), yOf(c.c));
          const bodyH = Math.max(3, Math.abs(yOf(c.c) - yOf(c.o)));
          const color = up ? "#4a7c59" : "#b54848";
          return (
            <g key={idx}>
              <line x1={x} x2={x} y1={yOf(c.h)} y2={yOf(c.l)} stroke={color} strokeWidth="1.5" />
              <rect x={x - 6} y={top} width="12" height={bodyH} rx="2" fill={color} />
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
  const pending = store.pendingOrders.filter((o) => o.accountId === active.id);

  const [editingPos, setEditingPos] = useState<OpenPosition | null>(null);
  const [editSl, setEditSl] = useState("");
  const [editTp, setEditTp] = useState("");

  const totalFloating = positions.reduce((s, p) => s + p.unrealizedPnl, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Open Positions & Working Orders"
        description="Monitor live unrealized P&L, adjust protective stops, scale out partials, or execute working limit orders."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                simulateMarketTick("random");
                toast({ title: "Market quotes stepped" });
              }}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Step Quotes
            </Button>
            {positions.length > 0 ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm">
                    Flatten All ({positions.length})
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Flatten all {positions.length} open position(s)?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This immediately closes every active trade on {active.id} at current market prices (floating P&amp;L{" "}
                      {formatUsd(totalFloating, true)}).
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => {
                        const count = closeAllAccountPositions(active.id);
                        toast({ title: `Closed ${count} open position(s) on ${active.id}` });
                      }}
                    >
                      Confirm Flatten All
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : null}
            <Button size="sm" asChild>
              <Link href="/web-terminal">
                <CandlestickChart className="mr-1.5 h-4 w-4" />
                New Execution
              </Link>
            </Button>
          </div>
        }
      />
      <AccountContextBar />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Open Lots"
          value={positions.reduce((s, p) => s + p.lots, 0).toFixed(2)}
          hint={`${positions.length} active position(s)`}
        />
        <KpiMetricCard
          label="Floating P&L"
          value={formatUsd(totalFloating, true)}
          hint="Includes commission & swap"
          tone={totalFloating >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="Working Orders"
          value={String(pending.length)}
          hint="Pending limits & stops"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open Positions ({positions.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {positions.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No open positions on {active.id}. Open a trade in Web Terminal or Order Ticket.
            </p>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ticket</TableHead>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Side</TableHead>
                      <TableHead>Lots</TableHead>
                      <TableHead>Entry → Mark</TableHead>
                      <TableHead>SL / TP</TableHead>
                      <TableHead className="text-right">Net Floating</TableHead>
                      <TableHead className="text-right">Manage</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {positions.map((pos) => (
                      <TableRow key={pos.id}>
                        <TableCell className="font-mono text-xs">{pos.id}</TableCell>
                        <TableCell className="font-mono font-semibold">{pos.symbol}</TableCell>
                        <TableCell className="text-xs font-semibold">
                          <span className={pos.side === "BUY" ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                            {pos.side}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">{pos.lots.toFixed(2)}</TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {pos.openPrice} → {pos.currentPrice}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                          {pos.stopLoss} / {pos.takeProfit}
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
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingPos(pos);
                                setEditSl(String(pos.stopLoss));
                                setEditTp(String(pos.takeProfit));
                              }}
                            >
                              <Pencil className="mr-1 h-3 w-3" />
                              SL/TP
                            </Button>
                            {pos.stopLoss !== pos.openPrice ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  const moved = movePositionToBreakeven(pos.id);
                                  if (moved) {
                                    toast({
                                      title: `Moved ${pos.symbol} stop to breakeven`,
                                      description: `SL locked at ${moved.openPrice}.`,
                                    });
                                  }
                                }}
                              >
                                Move BE
                              </Button>
                            ) : null}
                            {pos.lots >= 0.04 ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  const closed = partialClosePosition(pos.id, 0.5);
                                  toast({
                                    title: `Scaled out 50% of ${pos.symbol}`,
                                    description: closed
                                      ? `Realized ${formatUsd(closed.netPnl, true)}`
                                      : undefined,
                                  });
                                }}
                              >
                                Close 50%
                              </Button>
                            ) : null}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                const closed = partialClosePosition(pos.id, 1);
                                toast({
                                  title: `Position ${pos.id} closed`,
                                  description: closed
                                    ? `${pos.symbol} settled for ${formatUsd(closed.netPnl, true)}.`
                                    : undefined,
                                });
                              }}
                            >
                              Close
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="space-y-3 md:hidden">
                {positions.map((pos) => (
                  <div
                    key={pos.id}
                    className="space-y-2.5 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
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
                    <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                      <div>
                        Ticket: <span className="text-foreground">{pos.id}</span>
                      </div>
                      <div>
                        Mark: <span className="text-foreground">{pos.openPrice} → {pos.currentPrice}</span>
                      </div>
                      <div className="col-span-2">
                        SL / TP: <span className="text-foreground">{pos.stopLoss} / {pos.takeProfit}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          setEditingPos(pos);
                          setEditSl(String(pos.stopLoss));
                          setEditTp(String(pos.takeProfit));
                        }}
                      >
                        <Pencil className="mr-1 h-3 w-3" />
                        SL/TP
                      </Button>
                      {pos.stopLoss !== pos.openPrice ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            const moved = movePositionToBreakeven(pos.id);
                            if (moved) {
                              toast({
                                title: `Moved ${pos.symbol} stop to breakeven`,
                                description: `SL locked at ${moved.openPrice}.`,
                              });
                            }
                          }}
                        >
                          Move BE
                        </Button>
                      ) : null}
                      {pos.lots >= 0.04 ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            const closed = partialClosePosition(pos.id, 0.5);
                            toast({
                              title: `Scaled out 50% of ${pos.symbol}`,
                              description: closed
                                ? `Realized ${formatUsd(closed.netPnl, true)}`
                                : undefined,
                            });
                          }}
                        >
                          Close 50%
                        </Button>
                      ) : null}
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          const closed = partialClosePosition(pos.id, 1);
                          toast({
                            title: `Position ${pos.id} closed`,
                            description: closed
                              ? `${pos.symbol} settled for ${formatUsd(closed.netPnl, true)}.`
                              : undefined,
                          });
                        }}
                      >
                        Close
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pending Orders ({pending.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {pending.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No working pending orders on {active.id}.
            </p>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order ID</TableHead>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Lots</TableHead>
                      <TableHead>Trigger</TableHead>
                      <TableHead>SL / TP</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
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
                        <TableCell className="space-x-2 text-right">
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
                            Simulate Fill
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
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="space-y-3 md:hidden">
                {pending.map((ord) => (
                  <div
                    key={ord.id}
                    className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold">{ord.symbol}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {ord.orderType}
                        </Badge>
                      </div>
                      <span className="font-mono text-muted-foreground">{ord.lots.toFixed(2)}L</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                      <div>
                        Order: <span className="text-foreground">{ord.id}</span>
                      </div>
                      <div>
                        Trigger: <span className="text-foreground">{ord.triggerPrice}</span>
                      </div>
                      <div className="col-span-2">
                        SL / TP: <span className="text-foreground">{ord.stopLoss} / {ord.takeProfit}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          const pos = fillPendingOrderNow(ord.id);
                          toast({
                            title: pos ? `Filled ${ord.symbol} @ ${ord.triggerPrice}` : "Order not found",
                          });
                        }}
                      >
                        Simulate Fill
                      </Button>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
                        <Link href={`/order-detail?id=${ord.id}`}>Inspect</Link>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          cancelPendingOrder(ord.id);
                          toast({ title: `Cancelled ${ord.id}` });
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(editingPos)} onOpenChange={(open) => !open && setEditingPos(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modify Protective Stops · {editingPos?.id}</DialogTitle>
            <DialogDescription>
              {editingPos?.symbol} {editingPos?.side} {editingPos?.lots}L · Entry {editingPos?.openPrice}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="mod-sl">Stop Loss</Label>
              <Input
                id="mod-sl"
                type="number"
                step="any"
                value={editSl}
                onChange={(e) => setEditSl(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mod-tp">Take Profit</Label>
              <Input
                id="mod-tp"
                type="number"
                step="any"
                value={editTp}
                onChange={(e) => setEditTp(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingPos(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!editingPos) return;
                updatePositionStops(editingPos.id, Number(editSl), Number(editTp));
                toast({ title: `Updated stops on ${editingPos.id}` });
                setEditingPos(null);
              }}
            >
              Save Levels
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ClosedPositionsPage() {
  return <TradeHistoryPage titleOverride="Closed Positions Ledger" />;
}

export function TradeHistoryPage({ titleOverride }: { titleOverride?: string }) {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const [symbolFilter, setSymbolFilter] = useState("ALL");
  const [sideFilter, setSideFilter] = useState("ALL");
  const [outcomeFilter, setOutcomeFilter] = useState<"ALL" | "WIN" | "LOSS">("ALL");
  const [query, setQuery] = useState("");

  const accountTrades = store.closedTrades.filter((t) => t.accountId === active.id);
  const symbols = Array.from(new Set(accountTrades.map((t) => t.symbol)));

  const filtered = accountTrades.filter((t) => {
    if (symbolFilter !== "ALL" && t.symbol !== symbolFilter) return false;
    if (sideFilter !== "ALL" && t.side !== sideFilter) return false;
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

  const filteredSummary = summarizeFilteredTrades(filtered);
  const hasFilters =
    symbolFilter !== "ALL" || sideFilter !== "ALL" || outcomeFilter !== "ALL" || query.trim() !== "";

  const exportCsv = () => {
    const header = "TradeID,Symbol,Side,Lots,Entry,Exit,NetPnL,RMultiple,Session,ClosedAt\n";
    const rows = filtered
      .map((t) =>
        [t.id, t.symbol, t.side, t.lots, t.entryPrice, t.exitPrice, t.netPnl, t.rMultiple ?? "", t.session ?? "", t.closedAt].join(","),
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
        description="Immutable execution log with R-multiple attribution, session tags, CSV export, and 1-click journal review."
        actions={
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="mr-1.5 h-4 w-4" />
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
        <CardContent className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search trade history"
              placeholder="Search ticket, symbol, or setup tag..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8"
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
          <div className="flex flex-wrap items-center gap-2">
            <Select value={symbolFilter} onValueChange={setSymbolFilter}>
              <SelectTrigger className="w-36" aria-label="Filter by symbol">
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
              <SelectTrigger className="w-32" aria-label="Filter by side">
                <SelectValue placeholder="Direction" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Sides</SelectItem>
                <SelectItem value="BUY">BUY (Long)</SelectItem>
                <SelectItem value="SELL">SELL (Short)</SelectItem>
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
                  setOutcomeFilter("ALL");
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ticket</TableHead>
                <TableHead>Symbol</TableHead>
                <TableHead>Side</TableHead>
                <TableHead>Lots</TableHead>
                <TableHead>Entry → Exit</TableHead>
                <TableHead>Setup</TableHead>
                <TableHead className="text-right">R-Mult</TableHead>
                <TableHead className="text-right">Net P&L</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-xs">{t.id}</TableCell>
                  <TableCell className="font-mono font-semibold">{t.symbol}</TableCell>
                  <TableCell className="text-xs font-semibold">
                    <span className={t.side === "BUY" ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                      {t.side}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">{t.lots.toFixed(2)}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {t.entryPrice} → {t.exitPrice}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{t.setupTag}</TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {typeof t.rMultiple === "number"
                      ? `${t.rMultiple >= 0 ? "+" : ""}${t.rMultiple.toFixed(2)}R`
                      : "—"}
                  </TableCell>
                  <TableCell
                    className={`text-right font-mono font-semibold tabular-nums ${
                      t.netPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {formatUsd(t.netPnl, true)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/trading-journal?tradeId=${t.id}`}>
                          <BookOpen className="mr-1 h-3 w-3" />
                          Journal
                        </Link>
                      </Button>
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/trade-detail?id=${t.id}`}>
                          Detail
                          <ExternalLink className="ml-1 h-3 w-3" />
                        </Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                    No closed trades match your active filters.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export function TradeDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const id = params.get("id");
  const trade = store.closedTrades.find((t) => t.id === id) ?? store.closedTrades[0];
  const existingJournal = store.journal.find((j) => j.tradeId === trade?.id);

  if (!trade) {
    return (
      <div className="space-y-4">
        <PageHeader title="Trade Detail" description="No trade record available." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Execution ${trade.id} · ${trade.symbol}`}
        description={`${trade.side} ${trade.lots} lots · ${trade.setupTag} (${trade.session ?? "NY"} Session)`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/trade-replay?id=${trade.id}`}>Open Trade Replay</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href={`/trading-journal?tradeId=${trade.id}`}>
                <BookOpen className="mr-1.5 h-4 w-4" />
                {existingJournal ? "View Journal Note" : "Journal This Trade"}
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Net Realized P&L"
          value={formatUsd(trade.netPnl, true)}
          hint={`${trade.pips >= 0 ? "+" : ""}${trade.pips} pips`}
          tone={trade.netPnl >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="R-Multiple"
          value={`${(trade.rMultiple ?? 0) >= 0 ? "+" : ""}${trade.rMultiple ?? 0}R`}
          hint="Risk-adjusted return"
        />
        <KpiMetricCard
          label="Entry / Exit"
          value={`${trade.entryPrice} / ${trade.exitPrice}`}
          hint={`SL ${trade.stopLoss} · TP ${trade.takeProfit}`}
        />
        <KpiMetricCard
          label="Holding Duration"
          value={`${trade.durationMins ?? 60} min`}
          hint={`Comm ${formatUsd(trade.commissionUsd)} · Swap ${formatUsd(trade.swapUsd)}`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Price Excursion & Risk Boundaries</CardTitle>
          <CardDescription>
            Execution trajectory between protective Stop Loss ({trade.stopLoss}) and Take Profit ({trade.takeProfit})
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MiniPriceActionSvg
            symbol={trade.symbol}
            bid={trade.exitPrice}
            ask={trade.exitPrice}
            side={trade.side}
            stopLoss={trade.stopLoss}
            takeProfit={trade.takeProfit}
          />
          {existingJournal ? (
            <div className="mt-4 rounded-xl border border-border bg-muted/30 p-4 text-sm">
              <div className="font-semibold text-foreground">{existingJournal.title}</div>
              <p className="mt-1 text-xs text-muted-foreground">{existingJournal.notes}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

export function TradeReplayPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const id = params.get("id");
  const trade = store.closedTrades.find((t) => t.id === id) ?? store.closedTrades[0];
  const [step, setStep] = useState(2);

  if (!trade) {
    return <PageHeader title="Trade Replay" description="No trades available to replay." />;
  }

  const midPrice = Number(((trade.entryPrice + trade.exitPrice) / 2).toFixed(getSymbolDecimals(trade.symbol)));
  const timeline = [
    { label: "Pre-Trade Setup Identified", price: trade.entryPrice, note: `Setup: ${trade.setupTag}. Stop loss anchored at ${trade.stopLoss}.` },
    { label: "Order Filled at Market", price: trade.entryPrice, note: `Executed ${trade.side} ${trade.lots} lots during ${trade.session ?? "New York"} session.` },
    { label: "Mid-Trade Excursion & Risk Check", price: midPrice, note: "Unrealized excursion aligned with higher timeframe bias; daily risk cap intact." },
    { label: "Target Exit Settled", price: trade.exitPrice, note: `Closed at ${trade.exitPrice} for ${formatUsd(trade.netPnl, true)} (${trade.rMultiple ?? 1}R).` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Trade Replay — ${trade.id}`}
        description={`Step-by-step candle playback for ${trade.symbol} (${trade.side} ${trade.lots}L)`}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href={`/trading-journal?tradeId=${trade.id}`}>Journal This Trade</Link>
          </Button>
        }
      />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">{timeline[step].label}</CardTitle>
            <CardDescription className="font-mono text-xs">
              Replay Price: {timeline[step].price} · SL {trade.stopLoss} · TP {trade.takeProfit}
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              Prev Candle
            </Button>
            <Button
              size="sm"
              disabled={step === timeline.length - 1}
              onClick={() => setStep((s) => Math.min(timeline.length - 1, s + 1))}
            >
              Next Candle
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <MiniPriceActionSvg
            symbol={trade.symbol}
            bid={timeline[step].price}
            ask={timeline[step].price}
            side={trade.side}
            stopLoss={trade.stopLoss}
            takeProfit={trade.takeProfit}
          />
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
            {timeline[step].note}
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            {timeline.map((t, i) => (
              <button
                key={t.label}
                type="button"
                onClick={() => setStep(i)}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  i === step ? "border-primary bg-primary/10 font-semibold" : "border-border hover:bg-muted"
                }`}
              >
                Step {i + 1}: {t.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function OrderTicketPage() {
  return <WebTerminalPage />;
}

export function OrderDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const id = params.get("id");
  const order = store.pendingOrders.find((o) => o.id === id) ?? store.pendingOrders[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={order ? `Working Order ${order.id}` : "Order Detail"}
        description="Pending execution parameters, trigger distance, and risk limits."
      />
      {order ? (
        <Card>
          <CardContent className="grid gap-4 pt-6 text-sm sm:grid-cols-3">
            <div>
              <div className="text-xs text-muted-foreground">Instrument</div>
              <div className="font-mono font-semibold">{order.symbol} ({order.orderType})</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Trigger Price</div>
              <div className="font-mono font-semibold">{order.triggerPrice}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Lot Size / SL / TP</div>
              <div className="font-mono font-semibold">
                {order.lots} lots · {order.stopLoss} / {order.takeProfit}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No pending orders selected.
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function MarketWatchPage() {
  const store = useTraderStore();
  const [assetFilter, setAssetFilter] = useState<"ALL" | MarketAssetClass>("ALL");
  const [query, setQuery] = useState("");

  const filteredQuotes = filterMarketQuotes(store.quotes, assetFilter, query);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Watch & Spreads"
        description="Live raw institutional quotes, typical spreads, pip values, and session liquidity windows."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => simulateMarketTick("random")}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Step Quotes
            </Button>
            <Button size="sm" asChild>
              <Link href="/web-terminal">Open Web Terminal</Link>
            </Button>
          </div>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {(["ALL", "FX", "Metals", "Indices", "Crypto"] as const).map((cls) => (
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
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search market symbols"
            placeholder="Filter symbol or session..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-8"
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
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset Filter
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead>Bid</TableHead>
                  <TableHead>Ask</TableHead>
                  <TableHead>Spread</TableHead>
                  <TableHead>24h Change</TableHead>
                  <TableHead>Session</TableHead>
                  <TableHead className="text-right">Quick Execution</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredQuotes.map((q) => (
                  <TableRow key={q.symbol}>
                    <TableCell className="font-mono font-semibold">{q.symbol}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {classifyMarketAsset(q.symbol)}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums">{q.bid}</TableCell>
                    <TableCell className="font-mono tabular-nums">{q.ask}</TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">{q.spreadPips} pips</TableCell>
                    <TableCell
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        q.changePct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {q.changePct >= 0 ? "+" : ""}
                      {q.changePct}%
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{q.session}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 border-emerald-600/30 px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-800 dark:text-emerald-400"
                          asChild
                        >
                          <Link href={`/web-terminal?symbol=${q.symbol}&side=BUY`}>Buy</Link>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 border-destructive/30 px-2.5 text-xs font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive"
                          asChild
                        >
                          <Link href={`/web-terminal?symbol=${q.symbol}&side=SELL`}>Sell</Link>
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
    </div>
  );
}

export function WebTerminalPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const active = getActiveAccount(store);

  const parsedQuery = parseTerminalQueryParams(
    params,
    store.quotes.map((q) => q.symbol),
  );
  const initialQuote =
    store.quotes.find((q) => q.symbol === parsedQuery.symbol) ?? store.quotes[0];
  const initialLevels = defaultLevelsForSymbol(
    initialQuote.symbol,
    parsedQuery.side,
    initialQuote.bid,
    initialQuote.ask,
    parsedQuery.slPips,
  );

  const [symbol, setSymbol] = useState(initialQuote.symbol);
  const [side, setSide] = useState<"BUY" | "SELL">(parsedQuery.side);
  const [orderKind, setOrderKind] = useState<"MARKET" | "LIMIT" | "STOP">("MARKET");
  const [timeframe, setTimeframe] = useState<TerminalTimeframe>("15m");
  const [liveFeed, setLiveFeed] = useState(true);
  const [lots, setLots] = useState(parsedQuery.lots ?? "1.00");
  const [riskMode, setRiskMode] = useState<"pct" | "usd">("pct");
  const [riskDollarInput, setRiskDollarInput] = useState("500");
  const [limitPrice, setLimitPrice] = useState("");
  const [stopLoss, setStopLoss] = useState(initialLevels.sl);
  const [takeProfit, setTakeProfit] = useState(initialLevels.tp);
  const [prefillBannerDismissed, setPrefillBannerDismissed] = useState(false);
  const hasCalcPrefill = Boolean(parsedQuery.lots || parsedQuery.slPips);

  useEffect(() => {
    if (!liveFeed) return;
    const id = window.setInterval(() => {
      simulateMarketTick("random");
    }, 2000);
    return () => window.clearInterval(id);
  }, [liveFeed]);

  const quote =
    store.quotes.find((q) => q.symbol === symbol) ?? store.quotes[0];
  const openPositions = store.positions.filter((p) => p.accountId === active.id);
  const pendingOrders = store.pendingOrders.filter((o) => o.accountId === active.id);
  const entryPrice =
    (orderKind === "LIMIT" || orderKind === "STOP") && Number(limitPrice) > 0
      ? Number(limitPrice)
      : side === "BUY"
        ? quote.ask
        : quote.bid;

  const previewMetrics = computePositionMetrics({
    symbol: quote.symbol,
    side,
    lots: Math.max(0.01, Number(lots) || 0.1),
    entryPrice,
    currentPrice: entryPrice,
    stopLoss: Number(stopLoss) || 0,
    takeProfit: Number(takeProfit) || 0,
    pipValuePerLot: quote.pipValuePerLot,
    contractSizeUsd: quote.contractSizeUsd,
    leverage: active.leverage,
  });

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

  const newsGuard = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
  const pctOfDailyBuffer =
    dd.dailyBufferUsd > 0 ? Math.round((previewMetrics.riskUsd / dd.dailyBufferUsd) * 100) : 100;

  const switchSymbolOrSide = (nextSymbol: string, nextSide: "BUY" | "SELL") => {
    const q = store.quotes.find((item) => item.symbol === nextSymbol) ?? quote;
    const lv = defaultLevelsForSymbol(nextSymbol, nextSide, q.bid, q.ask);
    setSymbol(nextSymbol);
    setSide(nextSide);
    setStopLoss(lv.sl);
    setTakeProfit(lv.tp);
    if (orderKind !== "MARKET") {
      const dec = getSymbolDecimals(nextSymbol);
      const pip = getSymbolPipStep(nextSymbol);
      const offset = nextSide === "BUY" ? (orderKind === "LIMIT" ? -12 : 12) : orderKind === "LIMIT" ? 12 : -12;
      setLimitPrice(String(Number(((nextSide === "BUY" ? q.ask : q.bid) + offset * pip).toFixed(dec))));
    }
  };

  const applyDollarRiskSizing = (usdAmount: number) => {
    if (!Number.isFinite(usdAmount) || usdAmount <= 0) return;
    const slPipsSafe = Math.max(5, previewMetrics.slPips || 25);
    const computed = Math.max(
      0.01,
      Math.min(50, Number((usdAmount / (slPipsSafe * quote.pipValuePerLot)).toFixed(2))),
    );
    setLots(computed.toFixed(2));
  };

  const handleChartDragLevel = (line: "entry" | "sl" | "tp", nextPrice: number) => {
    if (line === "sl") {
      setStopLoss(String(nextPrice));
    } else if (line === "tp") {
      setTakeProfit(String(nextPrice));
    } else {
      if (orderKind === "MARKET") {
        const refPrice = side === "BUY" ? quote.ask : quote.bid;
        const nextKind: "LIMIT" | "STOP" =
          side === "BUY"
            ? nextPrice < refPrice
              ? "LIMIT"
              : "STOP"
            : nextPrice > refPrice
              ? "LIMIT"
              : "STOP";
        setOrderKind(nextKind);
      }
      setLimitPrice(String(nextPrice));
    }
  };

  const handleOneClickExecute = (execSide: "BUY" | "SELL") => {
    const lv =
      execSide === side
        ? { sl: Number(stopLoss) || 0, tp: Number(takeProfit) || 0 }
        : (() => {
            const auto = defaultLevelsForSymbol(symbol, execSide, quote.bid, quote.ask);
            return { sl: Number(auto.sl), tp: Number(auto.tp) };
          })();
    const res = placeSimulatedOrder({
      accountId: active.id,
      symbol,
      side: execSide,
      lots: Math.max(0.01, Number(lots) || 0.1),
      orderKind: "MARKET",
      stopLoss: lv.sl,
      takeProfit: lv.tp,
    });
    if (!res.ok) {
      toast({ title: "1-Click order rejected", description: res.message, variant: "destructive" });
      return;
    }
    toast({
      title: `1-Click ${execSide} ${symbol} filled`,
      description: `${lots}L @ ${execSide === "BUY" ? quote.ask : quote.bid} (${res.id})`,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = placeSimulatedOrder({
      accountId: active.id,
      symbol,
      side,
      lots: Math.max(0.01, Number(lots) || 0.1),
      orderKind,
      limitPrice: limitPrice ? Number(limitPrice) : side === "BUY" ? quote.ask : quote.bid,
      stopLoss: Number(stopLoss) || 0,
      takeProfit: Number(takeProfit) || 0,
    });
    if (!res.ok) {
      toast({ title: "Order rejected", description: res.message, variant: "destructive" });
      return;
    }
    toast({
      title: `${orderKind} ${side} ${symbol} submitted`,
      description: `Ticket ${res.id} routed on ${active.id}.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Web Execution Terminal"
        description="Live auto-ticking quotes, interactive draggable SL/TP chart, dollar-risk ticket, and inline blotter controls."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant={liveFeed ? "default" : "outline"}
              size="sm"
              data-readonly-allow="true"
              onClick={() => setLiveFeed((prev) => !prev)}
            >
              {liveFeed ? (
                <>
                  <Pause className="mr-1.5 h-3.5 w-3.5" />
                  Live Feed On
                </>
              ) : (
                <>
                  <Play className="mr-1.5 h-3.5 w-3.5" />
                  Live Feed Paused
                </>
              )}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                simulateMarketTick("random");
                toast({ title: "Simulated market tick applied" });
              }}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Step Quotes
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/risk-calculator">
                <SlidersHorizontal className="mr-1.5 h-4 w-4" />
                Risk Calculator
              </Link>
            </Button>
          </div>
        }
      />
      <AccountContextBar />

      {active.phase === "funded" && newsGuard.restrictedActive && newsGuard.activeEvent ? (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Funded News Guardrail:</strong> {newsGuard.activeEvent.title} (
              {newsGuard.activeEvent.currency}) in {newsGuard.activeEvent.minutesUntil}m. Avoid new{" "}
              {newsGuard.activeEvent.currency}-correlated entries inside ±5m window.
            </span>
          </div>
          <Link href="/economic-calendar" className="font-semibold text-primary whitespace-nowrap hover:underline">
            Calendar
          </Link>
        </div>
      ) : null}

      {hasCalcPrefill && !prefillBannerDismissed ? (
        <div className="flex flex-col gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
          <span>
            <strong className="font-semibold text-foreground">Risk Calculator Ticket Loaded:</strong>{" "}
            {symbol} · {parsedQuery.lots ?? lots} lots
            {parsedQuery.slPips ? ` · ${parsedQuery.slPips}-pip protective SL (2R TP preset)` : ""}.
          </span>
          <button
            type="button"
            onClick={() => setPrefillBannerDismissed(true)}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <InteractiveTerminalChart
            symbol={quote.symbol}
            bid={quote.bid}
            ask={quote.ask}
            side={side}
            entryOverride={orderKind !== "MARKET" && Number(limitPrice) > 0 ? Number(limitPrice) : undefined}
            stopLoss={Number(stopLoss) || 0}
            takeProfit={Number(takeProfit) || 0}
            timeframe={timeframe}
            onTimeframeChange={setTimeframe}
            onDragLevel={handleChartDragLevel}
          />

          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                <span className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-primary" />
                  Instrument Watchlist &amp; Contract Specs
                  {liveFeed ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      LIVE 2s
                    </span>
                  ) : null}
                </span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {quote.symbol}: {quote.bid} / {quote.ask}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Session</TableHead>
                      <TableHead>Bid / Ask</TableHead>
                      <TableHead>Spread</TableHead>
                      <TableHead>Swap L / S</TableHead>
                      <TableHead className="text-right">Select</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {store.quotes.map((q) => (
                      <TableRow
                        key={q.symbol}
                        className={q.symbol === symbol ? "bg-primary/5" : undefined}
                      >
                        <TableCell className="font-mono font-semibold">{q.symbol}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant={q.sessionOpen ? "secondary" : "outline"}
                              className={`text-[10px] ${
                                q.sessionOpen
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {q.sessionOpen ? "Open" : "Closed"}
                            </Badge>
                            <span className="text-[11px] text-muted-foreground">{q.sessionWindow}</span>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {q.bid} / {q.ask}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">{q.spreadPips}p</TableCell>
                        <TableCell className="font-mono text-[11px] tabular-nums">
                          <span className={q.swapLong >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>
                            {q.swapLong >= 0 ? "+" : ""}{q.swapLong}
                          </span>
                          {" / "}
                          <span className={q.swapShort >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>
                            {q.swapShort >= 0 ? "+" : ""}{q.swapShort}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant={q.symbol === symbol ? "default" : "outline"}
                            size="sm"
                            data-readonly-allow="true"
                            onClick={() => switchSymbolOrSide(q.symbol, side)}
                          >
                            {q.symbol === symbol ? "Active" : "Load"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="grid gap-2.5 md:hidden">
                {store.quotes.map((q) => (
                  <div
                    key={q.symbol}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-xs ${
                      q.symbol === symbol ? "border-primary bg-primary/5" : "border-border/80 bg-muted/20"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">{q.symbol}</span>
                        <Badge
                          variant={q.sessionOpen ? "secondary" : "outline"}
                          className="text-[10px]"
                        >
                          {q.sessionOpen ? "Open" : "Closed"}
                        </Badge>
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {q.bid} / {q.ask} · {q.spreadPips}p · Swap {q.swapLong}/{q.swapShort}
                      </div>
                    </div>
                    <Button
                      variant={q.symbol === symbol ? "default" : "outline"}
                      size="sm"
                      className="h-7 text-xs"
                      data-readonly-allow="true"
                      onClick={() => switchSymbolOrSide(q.symbol, side)}
                    >
                      {q.symbol === symbol ? "Active" : "Load"}
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ArrowDownUp className="h-4 w-4 text-primary" />
              Smart Order Ticket · {symbol}
            </CardTitle>
            <CardDescription className="font-mono text-xs">
              Spread {quote.spreadPips}p · Swap {quote.swapLong}/{quote.swapShort} · ${quote.pipValuePerLot}/lot
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* 1-Click Direct Execution Bar */}
            <div className="space-y-1.5 rounded-lg border border-border/80 bg-muted/30 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span className="inline-flex items-center gap-1 text-foreground">
                  <Zap className="h-3 w-3 text-primary" />
                  1-Click Market Execution ({lots}L)
                </span>
                <span className="font-mono">{quote.spreadPips}p</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={active.status === "breached" || active.status === "locked"}
                  onClick={() => handleOneClickExecute("SELL")}
                  className="h-9 bg-destructive/90 font-mono text-xs text-white hover:bg-destructive"
                >
                  SELL {quote.bid}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={active.status === "breached" || active.status === "locked"}
                  onClick={() => handleOneClickExecute("BUY")}
                  className="h-9 bg-emerald-600 font-mono text-xs text-white hover:bg-emerald-700"
                >
                  BUY {quote.ask}
                </Button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Order Type Segmented Tabs: MARKET / LIMIT / STOP */}
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted/40 p-1">
                {(["MARKET", "LIMIT", "STOP"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => {
                      setOrderKind(kind);
                      if (kind !== "MARKET" && !limitPrice) {
                        const dec = getSymbolDecimals(symbol);
                        const pip = getSymbolPipStep(symbol);
                        const delta =
                          side === "BUY"
                            ? kind === "LIMIT"
                              ? -12
                              : 12
                            : kind === "LIMIT"
                              ? 12
                              : -12;
                        setLimitPrice(
                          String(Number(((side === "BUY" ? quote.ask : quote.bid) + delta * pip).toFixed(dec))),
                        );
                      }
                    }}
                    className={`rounded-md py-1.5 font-mono text-[11px] font-semibold transition ${
                      orderKind === kind
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {kind}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={side === "BUY" ? "default" : "outline"}
                  onClick={() => switchSymbolOrSide(symbol, "BUY")}
                  className="font-mono text-xs"
                >
                  BUY @ {quote.ask}
                </Button>
                <Button
                  type="button"
                  variant={side === "SELL" ? "destructive" : "outline"}
                  onClick={() => switchSymbolOrSide(symbol, "SELL")}
                  className="font-mono text-xs"
                >
                  SELL @ {quote.bid}
                </Button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="wt-lots" className="text-xs">Volume (Lots)</Label>
                  <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setRiskMode("pct")}
                      className={`rounded px-1.5 py-0.5 font-mono font-medium ${
                        riskMode === "pct" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
                      }`}
                    >
                      Risk %
                    </button>
                    <button
                      type="button"
                      onClick={() => setRiskMode("usd")}
                      className={`rounded px-1.5 py-0.5 font-mono font-medium ${
                        riskMode === "usd" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
                      }`}
                    >
                      Risk $
                    </button>
                  </div>
                </div>
                <Input
                  id="wt-lots"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={lots}
                  onChange={(e) => setLots(e.target.value)}
                />
                <div className="flex flex-wrap gap-1.5">
                  {["0.25", "0.50", "1.00", "2.00"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setLots(preset)}
                      className={`rounded-md border px-2 py-1 font-mono text-[11px] transition ${
                        lots === preset
                          ? "border-primary bg-primary/10 font-semibold text-primary"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {preset}L
                    </button>
                  ))}
                </div>

                {riskMode === "pct" ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground">Risk %:</span>
                    {[0.5, 1, 1.5, 2].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyDollarRiskSizing((active.balance * pct) / 100)}
                        className="rounded-md border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <span className="pointer-events-none absolute left-2.5 top-2 font-mono text-xs text-muted-foreground">
                        $
                      </span>
                      <Input
                        aria-label="Dollar risk amount"
                        type="number"
                        min="25"
                        step="25"
                        value={riskDollarInput}
                        onChange={(e) => {
                          setRiskDollarInput(e.target.value);
                          applyDollarRiskSizing(Number(e.target.value));
                        }}
                        className="h-8 pl-6 font-mono text-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => applyDollarRiskSizing(Number(riskDollarInput))}
                    >
                      Size Lots
                    </Button>
                  </div>
                )}
              </div>

              {orderKind === "LIMIT" || orderKind === "STOP" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="wt-limit">
                    {orderKind === "STOP" ? "Stop Trigger Price" : "Limit Trigger Price"}
                  </Label>
                  <Input
                    id="wt-limit"
                    type="number"
                    step="any"
                    value={limitPrice}
                    onChange={(e) => setLimitPrice(e.target.value)}
                    placeholder={String(side === "BUY" ? quote.ask : quote.bid)}
                  />
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="wt-sl">Stop Loss</Label>
                  <Input
                    id="wt-sl"
                    type="number"
                    step="any"
                    value={stopLoss}
                    onChange={(e) => setStopLoss(e.target.value)}
                  />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="wt-tp">Take Profit</Label>
                  <Input
                    id="wt-tp"
                    type="number"
                    step="any"
                    value={takeProfit}
                    onChange={(e) => setTakeProfit(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">Snap TP R:R:</span>
                {[1, 2, 3].map((rr) => (
                  <button
                    key={rr}
                    type="button"
                    onClick={() => {
                      const slVal = Number(stopLoss);
                      if (!Number.isFinite(slVal) || slVal <= 0) return;
                      const riskDist = Math.abs(entryPrice - slVal);
                      if (riskDist <= 0) return;
                      const dec = getSymbolDecimals(quote.symbol);
                      const nextTp =
                        side === "BUY"
                          ? entryPrice + riskDist * rr
                          : entryPrice - riskDist * rr;
                      setTakeProfit(String(Number(nextTp.toFixed(dec))));
                    }}
                    className="rounded-md border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                  >
                    1:{rr}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 rounded-lg border border-border bg-muted/35 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="whitespace-nowrap text-muted-foreground">SL Risk ({previewMetrics.slPips}p)</span>
                  <span className="whitespace-nowrap font-mono font-semibold text-destructive tabular-nums">
                    -{formatUsd(previewMetrics.riskUsd)} ({pctOfDailyBuffer}%)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="whitespace-nowrap text-muted-foreground">TP Reward ({previewMetrics.tpPips}p)</span>
                  <span className="whitespace-nowrap font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    +{formatUsd(previewMetrics.rewardUsd)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="whitespace-nowrap text-muted-foreground">R:R / Margin</span>
                  <span className="whitespace-nowrap font-mono tabular-nums">
                    1:{previewMetrics.riskRewardRatio} · {formatUsd(previewMetrics.marginRequiredUsd)}
                  </span>
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={active.status === "breached" || active.status === "locked"}>
                Submit {orderKind} {side}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <TerminalBlotterCard
        accountId={active.id}
        openPositions={openPositions}
        pendingOrders={pendingOrders}
        onMoveBreakeven={(posId) => {
          const moved = movePositionToBreakeven(posId);
          if (moved) {
            toast({ title: `Moved ${moved.symbol} SL to breakeven (${moved.openPrice})` });
          }
        }}
        onSaveLevels={(posId, sl, tp) => {
          updatePositionLevels(posId, sl, tp);
          toast({ title: `Updated SL/TP on ${posId}`, description: `SL ${sl} · TP ${tp}` });
        }}
        onPartialClosePercent={(posId, pct) => {
          const closed = partialClosePositionPercent(posId, pct);
          toast({
            title: `Closed ${pct}% of ${closed?.symbol ?? posId}`,
            description: closed ? `Realized ${formatUsd(closed.netPnl, true)}` : undefined,
          });
        }}
        onFullClose={(posId) => {
          const closed = partialClosePosition(posId, 1);
          toast({
            title: `Closed ${closed?.symbol ?? posId}`,
            description: closed ? `Settled for ${formatUsd(closed.netPnl, true)}` : undefined,
          });
        }}
        onFlattenAll={() => {
          const count = flattenAllPositions(active.id);
          toast({ title: `Flattened ${count} open position(s) on ${active.id}` });
        }}
        onFillPending={(orderId) => {
          const pos = fillPendingOrderNow(orderId);
          toast({
            title: pos ? `Filled ${pos.symbol} @ ${pos.openPrice}` : "Order not found",
          });
        }}
        onCancelPending={(orderId) => {
          cancelPendingOrder(orderId);
          toast({ title: `Cancelled pending order ${orderId}` });
        }}
      />
    </div>
  );
}
