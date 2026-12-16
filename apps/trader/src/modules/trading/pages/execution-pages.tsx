"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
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
} from "lucide-react";
import {
  computePositionMetrics,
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
import { Slider } from "@/components/ui/slider";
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
  addJournalEntry,
  cancelPendingOrder,
  closeAllAccountPositions,
  fillPendingOrderNow,
  getActiveAccount,
  movePositionToBreakeven,
  partialClosePosition,
  simulateMarketTick,
  updatePositionStops,
  useTraderStore,
  type OpenPosition,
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
          <div className="hidden md:block">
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
          </div>

          <div className="space-y-3 md:hidden">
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
                          t.side === "BUY" ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                        }`}
                      >
                        {t.side} · {t.lots.toFixed(2)}L
                      </span>
                    </div>
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        t.netPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {formatUsd(t.netPnl, true)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                    <div>
                      Ticket: <span className="text-foreground">{t.id}</span>
                    </div>
                    <div className="text-right">
                      {typeof t.rMultiple === "number"
                        ? `${t.rMultiple >= 0 ? "+" : ""}${t.rMultiple.toFixed(2)}R`
                        : "—"}
                    </div>
                    <div className="col-span-2">
                      {t.entryPrice} → {t.exitPrice} · {t.setupTag}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 border-t border-border/60 pt-2">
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
  const { toast } = useToast();
  const id = params.get("id");
  const trade = store.closedTrades.find((t) => t.id === id) ?? store.closedTrades[0];
  const [barIndex, setBarIndex] = useState(4);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [quickJournalSaved, setQuickJournalSaved] = useState(false);

  const TOTAL_BARS = 20;
  const ENTRY_BAR = 3;
  const EXIT_BAR = 17;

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
      const wickScale = absMove * (0.07 + (Math.abs(Math.sin(i * 1.9 + seed)) * 0.06));
      const h = Number((Math.max(o, c) + wickScale).toFixed(dec));
      const l = Number((Math.min(o, c) - wickScale).toFixed(dec));
      const label =
        i === ENTRY_BAR
          ? "ENTRY FILL"
          : i === EXIT_BAR
            ? "TARGET EXIT"
            : `Bar ${i + 1}`;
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

  if (!trade || replayBars.length === 0) {
    return <PageHeader title="Trade Replay" description="No trades available to replay." />;
  }

  const dec = getSymbolDecimals(trade.symbol);
  const pip = getSymbolPipStep(trade.symbol);
  const quote = store.quotes.find((q) => q.symbol === trade.symbol) ?? store.quotes[0];
  const visibleBars = replayBars.slice(0, barIndex + 1);
  const currentBar = visibleBars[visibleBars.length - 1];

  const isOpenAtBar = barIndex >= ENTRY_BAR && barIndex <= EXIT_BAR;
  const markPrice =
    barIndex < ENTRY_BAR
      ? trade.entryPrice
      : barIndex >= EXIT_BAR
        ? trade.exitPrice
        : currentBar.c;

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

  // Compute MFE & MAE from bars between entry and current/exit
  const excursionSlice = replayBars.slice(ENTRY_BAR, Math.min(EXIT_BAR + 1, barIndex + 1));
  const mfePips = excursionSlice.reduce((best, b) => {
    const fav = trade.side === "BUY" ? (b.h - trade.entryPrice) / pip : (trade.entryPrice - b.l) / pip;
    return Math.max(best, fav);
  }, 0);
  const maePips = excursionSlice.reduce((worst, b) => {
    const adv = trade.side === "BUY" ? (trade.entryPrice - b.l) / pip : (b.h - trade.entryPrice) / pip;
    return Math.max(worst, adv);
  }, 0);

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
      notes: `Replayed 20-bar OHLC sequence from ${trade.entryPrice} to ${trade.exitPrice}. MFE +${mfePips.toFixed(1)}p / MAE -${maePips.toFixed(1)}p.`,
      lesson:
        trade.netPnl >= 0
          ? "Maintained execution discipline through mid-trade excursion to target."
          : "Review stop placement relative to session MAE before entry.",
    });
    setQuickJournalSaved(true);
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
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={quickJournalSaved ? "secondary" : "default"}
              onClick={handleQuickJournal}
              disabled={quickJournalSaved}
            >
              <BookOpen className="mr-1.5 h-3.5 w-3.5" />
              {quickJournalSaved ? "Logged to Journal" : "Quick-Journal Replay"}
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/trading-journal?tradeId=${trade.id}`}>Full Journal Form</Link>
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
              <Badge variant={barIndex >= EXIT_BAR ? "default" : isOpenAtBar ? "secondary" : "outline"}>
                {barIndex < ENTRY_BAR
                  ? "Pre-Entry Context"
                  : barIndex < EXIT_BAR
                    ? "Position Active"
                    : "Exit Settled"}
              </Badge>
            </CardTitle>
            <CardDescription className="font-mono text-xs tabular-nums">
              Entry {trade.entryPrice.toFixed(dec)} · Exit {trade.exitPrice.toFixed(dec)} · SL{" "}
              {trade.stopLoss.toFixed(dec)} · TP {trade.takeProfit.toFixed(dec)}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
              size="sm"
              variant="outline"
              onClick={() => {
                setPlaying(false);
                setBarIndex(0);
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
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
                  <Pause className="mr-1.5 h-3.5 w-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="mr-1.5 h-3.5 w-3.5" />
                  Play
                </>
              )}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
            <svg
              viewBox="0 0 640 228"
              className="h-56 w-full overflow-visible"
              role="img"
              aria-label={`20-bar animated OHLC replay chart for ${trade.symbol}`}
            >
              {[maxP, (maxP + minP) / 2, minP].map((lvl, idx) => (
                <g key={idx}>
                  <line
                    x1="56"
                    x2="564"
                    y1={yOf(lvl)}
                    y2={yOf(lvl)}
                    stroke="currentColor"
                    strokeOpacity="0.08"
                  />
                  <text
                    x="570"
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

              {/* TP, Entry, SL Reference Lines */}
              {trade.takeProfit > 0 ? (
                <g>
                  <line x1="56" x2="564" y1={yOf(trade.takeProfit)} y2={yOf(trade.takeProfit)} stroke="#16a34a" strokeWidth="1.25" strokeDasharray="5 4" />
                  <text x="6" y={yOf(trade.takeProfit) + 3} fill="#16a34a" fontSize="9" fontWeight="700" fontFamily="monospace">TP</text>
                </g>
              ) : null}
              <g>
                <line x1="56" x2="564" y1={yOf(trade.entryPrice)} y2={yOf(trade.entryPrice)} stroke="#705c30" strokeWidth="1.25" strokeDasharray="3 3" />
                <text x="6" y={yOf(trade.entryPrice) + 3} fill="#705c30" fontSize="9" fontWeight="700" fontFamily="monospace">ENTRY</text>
              </g>
              {trade.stopLoss > 0 ? (
                <g>
                  <line x1="56" x2="564" y1={yOf(trade.stopLoss)} y2={yOf(trade.stopLoss)} stroke="#dc2626" strokeWidth="1.25" strokeDasharray="5 4" />
                  <text x="6" y={yOf(trade.stopLoss) + 3} fill="#dc2626" fontSize="9" fontWeight="700" fontFamily="monospace">SL</text>
                </g>
              ) : null}

              {/* Rendered OHLC Candles up to current replay bar */}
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
            </svg>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Scrub Playback Timeline</span>
              <span className="font-mono font-semibold text-foreground">
                Bar {barIndex + 1} of {TOTAL_BARS} · O {currentBar.o.toFixed(dec)} · H {currentBar.h.toFixed(dec)} · L {currentBar.l.toFixed(dec)} · C {currentBar.c.toFixed(dec)}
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
