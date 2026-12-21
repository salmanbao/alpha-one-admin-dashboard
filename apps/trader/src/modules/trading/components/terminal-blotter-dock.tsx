"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bell,
  BookOpen,
  ChevronDown,
  Clock,
  CopyPlus,
  History,
  Pencil,
  Play,
  Repeat2,
  Scissors,
  Terminal,
  Trash2,
} from "lucide-react";
import { getSymbolDecimals, getSymbolPipStep } from "@pfaas/platform-core";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatUsd } from "@/components/trader/shared";
import type {
  ClosedTrade,
  ExecutionLogItem,
  MarketQuoteItem,
  OpenPosition,
  PendingOrder,
  PriceAlertItem,
} from "@/lib/trader-store";

function PositionStopsPopover({
  pos,
  onSave,
  onSetTrailing,
  allowTrailingStops = true,
}: {
  pos: OpenPosition;
  onSave: (positionId: string, sl: number, tp: number) => void;
  onSetTrailing: (positionId: string, pips: number) => void;
  allowTrailingStops?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sl, setSl] = useState(String(pos.stopLoss));
  const [tp, setTp] = useState(String(pos.takeProfit));
  const [trail, setTrail] = useState(String(pos.trailingStopPips ?? ""));

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setSl(String(pos.stopLoss));
          setTp(String(pos.takeProfit));
          setTrail(String(pos.trailingStopPips ?? ""));
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" title="Edit SL/TP & Trailing Stop">
          <Pencil className="mr-1 h-3 w-3" />
          SL/TP
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
        <div>
          <div className="text-xs font-semibold">Modify Stops · {pos.id}</div>
          <div className="font-mono text-[10.5px] text-muted-foreground">
            {pos.symbol} {pos.side} {pos.lots}L @ {pos.openPrice}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor={`b-sl-${pos.id}`} className="text-[10.5px]">Stop Loss</Label>
            <Input
              id={`b-sl-${pos.id}`}
              type="number"
              step="any"
              value={sl}
              onChange={(e) => setSl(e.target.value)}
              className="h-7 font-mono text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`b-tp-${pos.id}`} className="text-[10.5px]">Take Profit</Label>
            <Input
              id={`b-tp-${pos.id}`}
              type="number"
              step="any"
              value={tp}
              onChange={(e) => setTp(e.target.value)}
              className="h-7 font-mono text-xs"
            />
          </div>
        </div>
        {allowTrailingStops ? (
          <div className="space-y-1">
            <Label htmlFor={`b-tr-${pos.id}`} className="text-[10.5px]">Trailing Stop (pips, 0 = Off)</Label>
            <Input
              id={`b-tr-${pos.id}`}
              type="number"
              min="0"
              step="1"
              placeholder="0"
              value={trail}
              onChange={(e) => setTrail(e.target.value)}
              className="h-7 font-mono text-xs"
            />
          </div>
        ) : null}
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-7 text-xs"
            onClick={() => {
              onSave(pos.id, Number(sl), Number(tp));
              if (allowTrailingStops) {
                onSetTrailing(pos.id, Number(trail) || 0);
              }
              setOpen(false);
            }}
          >
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function PendingEditPopover({
  ord,
  onModify,
}: {
  ord: PendingOrder;
  onModify: (orderId: string, patch: { triggerPrice?: number; stopLoss?: number; takeProfit?: number }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [trigger, setTrigger] = useState(String(ord.triggerPrice));
  const [sl, setSl] = useState(String(ord.stopLoss));
  const [tp, setTp] = useState(String(ord.takeProfit));

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setTrigger(String(ord.triggerPrice));
          setSl(String(ord.stopLoss));
          setTp(String(ord.takeProfit));
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]">
          <Pencil className="mr-1 h-3 w-3" />
          Edit
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-2.5">
        <div className="text-xs font-semibold">Edit {ord.orderType} · {ord.id}</div>
        <div className="space-y-1">
          <Label htmlFor={`o-tr-${ord.id}`} className="text-[10.5px]">Trigger Price</Label>
          <Input
            id={`o-tr-${ord.id}`}
            type="number"
            step="any"
            value={trigger}
            onChange={(e) => setTrigger(e.target.value)}
            className="h-7 font-mono text-xs"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor={`o-sl-${ord.id}`} className="text-[10.5px]">SL</Label>
            <Input
              id={`o-sl-${ord.id}`}
              type="number"
              step="any"
              value={sl}
              onChange={(e) => setSl(e.target.value)}
              className="h-7 font-mono text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`o-tp-${ord.id}`} className="text-[10.5px]">TP</Label>
            <Input
              id={`o-tp-${ord.id}`}
              type="number"
              step="any"
              value={tp}
              onChange={(e) => setTp(e.target.value)}
              className="h-7 font-mono text-xs"
            />
          </div>
        </div>
        <Button
          size="sm"
          className="h-7 w-full text-xs"
          onClick={() => {
            onModify(ord.id, {
              triggerPrice: Number(trigger),
              stopLoss: Number(sl),
              takeProfit: Number(tp),
            });
            setOpen(false);
          }}
        >
          Update Order
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function PartialScalePopover({
  pos,
  onPartialClose,
}: {
  pos: OpenPosition;
  onPartialClose: (positionId: string, pct: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pct, setPct] = useState(50);
  const closingLots = Math.max(0.01, Number(((pos.lots * pct) / 100).toFixed(2)));
  const estRealized = Number(((pos.unrealizedPnl * pct) / 100).toFixed(2));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" title="Partial Scale-Out">
          <Scissors className="h-3 w-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold">Scale Out {pos.symbol}</span>
          <span className="font-mono font-bold text-primary">{pct}%</span>
        </div>
        <Slider
          min={10}
          max={90}
          step={10}
          value={[pct]}
          onValueChange={(vals) => setPct(vals[0] ?? 50)}
        />
        <div className="flex justify-between font-mono text-[10.5px] text-muted-foreground">
          <span>{closingLots.toFixed(2)}L</span>
          <span className={estRealized >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}>
            Est. {formatUsd(estRealized, true)}
          </span>
        </div>
        <Button
          size="sm"
          className="h-7 w-full text-xs"
          onClick={() => {
            onPartialClose(pos.id, pct);
            setOpen(false);
          }}
        >
          Close {pct}% ({closingLots.toFixed(2)}L)
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export function TerminalBlotterDock({
  accountId,
  accountBalance,
  quotes,
  activeSymbol,
  openPositions,
  pendingOrders,
  closedTrades,
  priceAlerts,
  executionLog,
  onSelectSymbol,
  onMoveBreakeven,
  onSaveLevels,
  onSetTrailingStop,
  onPartialClosePercent,
  onReversePosition,
  onDoubleUpPosition,
  onFullClose,
  onFlattenAll,
  onCloseProfitable,
  onCloseLosing,
  onModifyPending,
  onFillPending,
  onCancelPending,
  onCancelAllPending,
  onAddAlert,
  onToggleAlert,
  onRemoveAlert,
  allowPendingOrders = true,
  allowPartialAndReverse = true,
  allowBulkFlatten = true,
  allowTrailingStops = true,
  allowPriceAlerts = true,
  allowExecutionLog = true,
  closeOnlyMode = false,
}: {
  accountId: string;
  accountBalance: number;
  quotes: MarketQuoteItem[];
  activeSymbol: string;
  openPositions: OpenPosition[];
  pendingOrders: PendingOrder[];
  closedTrades: ClosedTrade[];
  priceAlerts: PriceAlertItem[];
  executionLog: ExecutionLogItem[];
  onSelectSymbol: (symbol: string) => void;
  onMoveBreakeven: (positionId: string) => void;
  onSaveLevels: (positionId: string, sl: number, tp: number) => void;
  onSetTrailingStop: (positionId: string, pips: number) => void;
  onPartialClosePercent: (positionId: string, pct: number) => void;
  onReversePosition: (positionId: string) => void;
  onDoubleUpPosition: (positionId: string) => void;
  onFullClose: (positionId: string) => void;
  onFlattenAll: () => void;
  onCloseProfitable: () => void;
  onCloseLosing: () => void;
  onModifyPending: (
    orderId: string,
    patch: { triggerPrice?: number; stopLoss?: number; takeProfit?: number },
  ) => void;
  onFillPending: (orderId: string) => void;
  onCancelPending: (orderId: string) => void;
  onCancelAllPending: () => void;
  onAddAlert: (input: {
    symbol: string;
    condition: "above" | "below";
    targetPrice: number;
    note?: string;
  }) => void;
  onToggleAlert: (alertId: string) => void;
  onRemoveAlert: (alertId: string) => void;
  allowPendingOrders?: boolean;
  allowPartialAndReverse?: boolean;
  allowBulkFlatten?: boolean;
  allowTrailingStops?: boolean;
  allowPriceAlerts?: boolean;
  allowExecutionLog?: boolean;
  closeOnlyMode?: boolean;
}) {
  const [alertSymbol, setAlertSymbol] = useState(activeSymbol);
  const [alertCond, setAlertCond] = useState<"above" | "below">("above");
  const [alertPrice, setAlertPrice] = useState("");
  const [alertNote, setAlertNote] = useState("");

  const totalFloating = openPositions.reduce((s, p) => s + p.unrealizedPnl, 0);
  const profitableCount = openPositions.filter((p) => p.unrealizedPnl > 0).length;
  const losingCount = openPositions.filter((p) => p.unrealizedPnl < 0).length;
  const activeAlertCount = priceAlerts.filter((a) => a.active).length;

  return (
    <div className="overflow-hidden rounded-xl border border-border/90 bg-card shadow-xs">
      <Tabs defaultValue="positions" className="flex flex-col">
        {/* Compact Blotter Tab Strip + Bulk Execution Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-muted/30 px-2.5 py-1">
          <TabsList className="h-7 flex-wrap bg-transparent p-0">
            <TabsTrigger
              value="positions"
              className="h-7 gap-1 rounded-b-none border-b-2 border-transparent px-2.5 text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              <Activity className="h-3 w-3" />
              Positions ({openPositions.length})
            </TabsTrigger>
            {allowPendingOrders || pendingOrders.length > 0 ? (
              <TabsTrigger
                value="orders"
                className="h-7 gap-1 rounded-b-none border-b-2 border-transparent px-2.5 text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <Clock className="h-3 w-3" />
                Orders ({pendingOrders.length})
              </TabsTrigger>
            ) : null}
            <TabsTrigger
              value="history"
              className="h-7 gap-1 rounded-b-none border-b-2 border-transparent px-2.5 text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              <History className="h-3 w-3" />
              History ({closedTrades.length})
            </TabsTrigger>
            {allowPriceAlerts ? (
              <TabsTrigger
                value="alerts"
                className="h-7 gap-1 rounded-b-none border-b-2 border-transparent px-2.5 text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <Bell className="h-3 w-3" />
                Alerts ({activeAlertCount})
              </TabsTrigger>
            ) : null}
            {allowExecutionLog ? (
              <TabsTrigger
                value="journal"
                className="h-7 gap-1 rounded-b-none border-b-2 border-transparent px-2.5 text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <Terminal className="h-3 w-3" />
                Execution Log ({executionLog.length})
              </TabsTrigger>
            ) : null}
          </TabsList>

          {/* Right: Live Net P&L + Bulk Close Controls */}
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] tabular-nums">
              <span className="mr-1 text-muted-foreground">Open P&amp;L:</span>
              <strong
                className={
                  totalFloating >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-destructive"
                }
              >
                {formatUsd(totalFloating, true)}
              </strong>
            </span>

            {allowBulkFlatten && openPositions.length > 0 ? (
              <div className="flex items-center gap-1">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-6 gap-1 px-2 text-[10.5px]">
                      Bulk Close
                      <ChevronDown className="h-3 w-3" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem
                      disabled={profitableCount === 0}
                      onClick={onCloseProfitable}
                    >
                      Close Profitable ({profitableCount})
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={losingCount === 0}
                      onClick={onCloseLosing}
                    >
                      Close Losing ({losingCount})
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={pendingOrders.length === 0}
                      onClick={onCancelAllPending}
                    >
                      Cancel All Pending ({pendingOrders.length})
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="sm" className="h-6 px-2 text-[10.5px]">
                      Flatten All ({openPositions.length})
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        Close all {openPositions.length} open{" "}
                        {openPositions.length === 1 ? "position" : "positions"}?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Closes every open position on {accountId} immediately at current market
                        prices (est. {formatUsd(totalFloating, true)}). This action cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={onFlattenAll}>
                        Close all positions
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            ) : null}
          </div>
        </div>

        {/* 1. OPEN POSITIONS */}
        <TabsContent value="positions" className="m-0 max-h-64 overflow-y-auto p-2">
          {openPositions.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No open positions on {accountId}. Use 1-Click Buy/Sell, DOM Ladder, or Order Desk to enter a trade.
            </p>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="text-[10.5px]">
                      <TableHead className="h-7">Symbol / Ticket</TableHead>
                      <TableHead className="h-7">Side / Lots</TableHead>
                      <TableHead className="h-7">Entry → Mark</TableHead>
                      <TableHead className="h-7">Pips</TableHead>
                      <TableHead className="h-7">SL / TP</TableHead>
                      <TableHead className="h-7">Comm / Swap</TableHead>
                      <TableHead className="h-7 text-right">Net P&amp;L</TableHead>
                      <TableHead className="h-7 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {openPositions.map((p) => {
                      const pip = getSymbolPipStep(p.symbol);
                      const dec = getSymbolDecimals(p.symbol);
                      const pips = Number(
                        (((p.currentPrice - p.openPrice) / pip) * (p.side === "BUY" ? 1 : -1)).toFixed(1),
                      );
                      const pctBal =
                        accountBalance > 0 ? ((p.unrealizedPnl / accountBalance) * 100).toFixed(2) : "0.00";
                      return (
                        <TableRow key={p.id} className="text-xs">
                          <TableCell className="py-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectSymbol(p.symbol)}
                              className="text-left hover:underline"
                            >
                              <div className="font-mono text-xs font-bold">{p.symbol}</div>
                              <div className="font-mono text-[9.5px] text-muted-foreground">
                                {p.id}
                                {p.comment ? ` · ${p.comment}` : ""}
                              </div>
                            </button>
                          </TableCell>
                          <TableCell className="py-1.5 font-mono text-xs">
                            <span
                              className={`font-bold ${
                                p.side === "BUY"
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-destructive"
                              }`}
                            >
                              {p.side}
                            </span>{" "}
                            <span className="tabular-nums">{p.lots.toFixed(2)}L</span>
                          </TableCell>
                          <TableCell className="py-1.5 font-mono text-[11px] tabular-nums">
                            {p.openPrice.toFixed(dec)} → {p.currentPrice.toFixed(dec)}
                          </TableCell>
                          <TableCell
                            className={`py-1.5 font-mono text-[11px] font-semibold tabular-nums ${
                              pips >= 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {pips >= 0 ? "+" : ""}
                            {pips}p
                          </TableCell>
                          <TableCell className="py-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                            <div>
                              {p.stopLoss > 0 ? p.stopLoss.toFixed(dec) : "—"} /{" "}
                              {p.takeProfit > 0 ? p.takeProfit.toFixed(dec) : "—"}
                            </div>
                            {p.trailingStopPips ? (
                              <Badge variant="outline" className="mt-0.5 h-4 px-1 text-[9px] text-sky-600">
                                Trail {p.trailingStopPips}p
                              </Badge>
                            ) : null}
                          </TableCell>
                          <TableCell className="py-1.5 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                            {formatUsd(p.commissionUsd)} / {formatUsd(p.swapUsd)}
                          </TableCell>
                          <TableCell
                            className={`py-1.5 text-right font-mono text-xs font-bold tabular-nums ${
                              p.unrealizedPnl >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            <div>{formatUsd(p.unrealizedPnl, true)}</div>
                            <div className="text-[9.5px] font-normal opacity-80">
                              ({p.unrealizedPnl >= 0 ? "+" : ""}
                              {pctBal}%)
                            </div>
                          </TableCell>
                          <TableCell className="py-1.5 text-right">
                            <div className="flex flex-wrap justify-end gap-0.5">
                              <PositionStopsPopover
                                pos={p}
                                onSave={onSaveLevels}
                                onSetTrailing={onSetTrailingStop}
                                allowTrailingStops={allowTrailingStops}
                              />
                              {allowPartialAndReverse && p.stopLoss !== p.openPrice ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 px-1.5 text-[11px]"
                                  title="Move Stop Loss to Breakeven"
                                  onClick={() => onMoveBreakeven(p.id)}
                                >
                                  BE
                                </Button>
                              ) : null}
                              {allowPartialAndReverse && p.lots >= 0.04 ? (
                                <PartialScalePopover pos={p} onPartialClose={onPartialClosePercent} />
                              ) : null}
                              {allowPartialAndReverse && !closeOnlyMode ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 px-1.5 text-[11px]"
                                  title="Double Up (Scale In +100%)"
                                  onClick={() => onDoubleUpPosition(p.id)}
                                >
                                  <CopyPlus className="h-3 w-3" />
                                </Button>
                              ) : null}
                              {allowPartialAndReverse && !closeOnlyMode ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 px-1.5 text-[11px]"
                                  title="Reverse Position (Flip Side)"
                                  onClick={() => onReversePosition(p.id)}
                                >
                                  <Repeat2 className="h-3 w-3" />
                                </Button>
                              ) : null}
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 px-2 text-[11px]"
                                onClick={() => onFullClose(p.id)}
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

              {/* Mobile Stacked Cards */}
              <div className="space-y-2 md:hidden">
                {openPositions.map((p) => (
                  <div
                    key={p.id}
                    className="space-y-2 rounded-lg border border-border/80 bg-muted/20 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold">{p.symbol}</span>
                        <span
                          className={`font-bold ${
                            p.side === "BUY" ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                          }`}
                        >
                          {p.side} {p.lots.toFixed(2)}L
                        </span>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          p.unrealizedPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                        }`}
                      >
                        {formatUsd(p.unrealizedPnl, true)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 border-t border-border/60 pt-1.5">
                      <PositionStopsPopover
                        pos={p}
                        onSave={onSaveLevels}
                        onSetTrailing={onSetTrailingStop}
                        allowTrailingStops={allowTrailingStops}
                      />
                      {allowPartialAndReverse ? (
                        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" onClick={() => onMoveBreakeven(p.id)}>
                          BE
                        </Button>
                      ) : null}
                      {allowPartialAndReverse && !closeOnlyMode ? (
                        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" onClick={() => onReversePosition(p.id)}>
                          Flip
                        </Button>
                      ) : null}
                      <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={() => onFullClose(p.id)}>
                        Close
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </TabsContent>

        {/* 2. PENDING ORDERS */}
        <TabsContent value="orders" className="m-0 max-h-64 overflow-y-auto p-2">
          {pendingOrders.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No working LIMIT or STOP orders on {accountId}. Place one via the Order Desk or click any level on the DOM Ladder.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="text-[10.5px]">
                  <TableHead className="h-7">Order</TableHead>
                  <TableHead className="h-7">Symbol</TableHead>
                  <TableHead className="h-7">Type / TIF</TableHead>
                  <TableHead className="h-7">Lots</TableHead>
                  <TableHead className="h-7">Trigger (Dist)</TableHead>
                  <TableHead className="h-7">SL / TP</TableHead>
                  <TableHead className="h-7 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendingOrders.map((ord) => {
                  const q = quotes.find((item) => item.symbol === ord.symbol);
                  const pip = getSymbolPipStep(ord.symbol);
                  const dec = getSymbolDecimals(ord.symbol);
                  const ref = q ? (ord.orderType.startsWith("BUY") ? q.ask : q.bid) : ord.triggerPrice;
                  const distPips = Math.abs(Number(((ord.triggerPrice - ref) / pip).toFixed(1)));
                  return (
                    <TableRow key={ord.id} className="text-xs">
                      <TableCell className="py-1.5 font-mono text-[11px]">{ord.id}</TableCell>
                      <TableCell className="py-1.5 font-mono font-bold">
                        <button type="button" onClick={() => onSelectSymbol(ord.symbol)} className="hover:underline">
                          {ord.symbol}
                        </button>
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {ord.orderType} · {ord.timeInForce ?? "GTC"}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-1.5 font-mono tabular-nums">{ord.lots.toFixed(2)}L</TableCell>
                      <TableCell className="py-1.5 font-mono tabular-nums">
                        {ord.triggerPrice.toFixed(dec)}{" "}
                        <span className="text-[10px] text-muted-foreground">({distPips}p)</span>
                      </TableCell>
                      <TableCell className="py-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                        {ord.stopLoss > 0 ? ord.stopLoss.toFixed(dec) : "—"} /{" "}
                        {ord.takeProfit > 0 ? ord.takeProfit.toFixed(dec) : "—"}
                      </TableCell>
                      <TableCell className="py-1.5 text-right">
                        <div className="flex justify-end gap-1">
                          <PendingEditPopover ord={ord} onModify={onModifyPending} />
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => onFillPending(ord.id)}
                          >
                            Fill Now
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11px] text-destructive hover:text-destructive"
                            onClick={() => onCancelPending(ord.id)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </TabsContent>

        {/* 3. RECENT CLOSED HISTORY */}
        <TabsContent value="history" className="m-0 max-h-64 overflow-y-auto p-2">
          {closedTrades.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No closed trades recorded on {accountId} yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="text-[10.5px]">
                  <TableHead className="h-7">Ticket</TableHead>
                  <TableHead className="h-7">Symbol</TableHead>
                  <TableHead className="h-7">Side / Lots</TableHead>
                  <TableHead className="h-7">Entry → Exit</TableHead>
                  <TableHead className="h-7">Setup / Reason</TableHead>
                  <TableHead className="h-7 text-right">R-Mult</TableHead>
                  <TableHead className="h-7 text-right">Net P&amp;L</TableHead>
                  <TableHead className="h-7 text-right">Review</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {closedTrades.slice(0, 15).map((t) => (
                  <TableRow key={t.id} className="text-xs">
                    <TableCell className="py-1.5 font-mono text-[11px]">{t.id}</TableCell>
                    <TableCell className="py-1.5 font-mono font-bold">{t.symbol}</TableCell>
                    <TableCell className="py-1.5 font-mono text-[11px]">
                      <span className={t.side === "BUY" ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}>
                        {t.side}
                      </span>{" "}
                      {t.lots.toFixed(2)}L
                    </TableCell>
                    <TableCell className="py-1.5 font-mono text-[11px] tabular-nums">
                      {t.entryPrice} → {t.exitPrice}
                    </TableCell>
                    <TableCell className="py-1.5 text-[11px] text-muted-foreground">{t.setupTag}</TableCell>
                    <TableCell className="py-1.5 text-right font-mono text-[11px] tabular-nums">
                      {typeof t.rMultiple === "number"
                        ? `${t.rMultiple >= 0 ? "+" : ""}${t.rMultiple.toFixed(2)}R`
                        : "—"}
                    </TableCell>
                    <TableCell
                      className={`py-1.5 text-right font-mono font-bold tabular-nums ${
                        t.netPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {formatUsd(t.netPnl, true)}
                    </TableCell>
                    <TableCell className="py-1.5 text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[10.5px]" asChild>
                          <Link href={`/trade-replay?id=${t.id}`}>
                            <Play className="mr-1 h-2.5 w-2.5" />
                            Replay
                          </Link>
                        </Button>
                        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[10.5px]" asChild>
                          <Link href={`/trading-journal?tradeId=${t.id}`}>
                            <BookOpen className="mr-1 h-2.5 w-2.5" />
                            Journal
                          </Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>

        {/* 4. PRICE ALERTS MANAGER */}
        <TabsContent value="alerts" className="m-0 max-h-64 space-y-2.5 overflow-y-auto p-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const priceNum = Number(alertPrice);
              if (!Number.isFinite(priceNum) || priceNum <= 0) return;
              onAddAlert({
                symbol: alertSymbol,
                condition: alertCond,
                targetPrice: priceNum,
                note: alertNote,
              });
              setAlertPrice("");
              setAlertNote("");
            }}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-border/80 bg-muted/25 p-2"
          >
            <Select value={alertSymbol} onValueChange={setAlertSymbol}>
              <SelectTrigger className="h-7 w-28 font-mono text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {quotes.map((q) => (
                  <SelectItem key={q.symbol} value={q.symbol} className="font-mono text-xs">
                    {q.symbol}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={alertCond} onValueChange={(v) => setAlertCond(v as "above" | "below")}>
              <SelectTrigger className="h-7 w-28 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="above">Crosses Above</SelectItem>
                <SelectItem value="below">Crosses Below</SelectItem>
              </SelectContent>
            </Select>
            <Input
              aria-label="Alert target price"
              type="number"
              step="any"
              placeholder="Target price"
              value={alertPrice}
              onChange={(e) => setAlertPrice(e.target.value)}
              className="h-7 w-32 font-mono text-xs"
              required
            />
            <Input
              aria-label="Alert note"
              placeholder="Note (optional)..."
              value={alertNote}
              onChange={(e) => setAlertNote(e.target.value)}
              className="h-7 min-w-36 flex-1 text-xs"
            />
            <Button type="submit" size="sm" className="h-7 text-xs">
              Arm Alert
            </Button>
          </form>

          {priceAlerts.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No price alerts armed. Use the form above or click the Bell Pin tool on the chart.
            </p>
          ) : (
            <div className="divide-y divide-border/60 rounded-lg border border-border/70">
              {priceAlerts.map((alr) => (
                <div
                  key={alr.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant={alr.active ? "default" : "secondary"} className="h-4 px-1.5 font-mono text-[9.5px]">
                      {alr.active ? "ARMED" : "TRIGGERED"}
                    </Badge>
                    <span className="font-mono font-bold">{alr.symbol}</span>
                    <span className="text-muted-foreground">{alr.condition}</span>
                    <span className="font-mono font-semibold text-foreground">{alr.targetPrice}</span>
                    {alr.note ? <span className="text-muted-foreground">· {alr.note}</span> : null}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => onToggleAlert(alr.id)}
                    >
                      {alr.active ? "Pause" : "Re-Arm"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground hover:text-destructive"
                      onClick={() => onRemoveAlert(alr.id)}
                      aria-label={`Remove alert ${alr.id}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* 5. EXECUTION JOURNAL / ROUTING LOG */}
        <TabsContent value="journal" className="m-0 max-h-64 overflow-y-auto p-2">
          <div className="divide-y divide-border/50 font-mono text-[11px]">
            {executionLog.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted-foreground tabular-nums">
                    {log.at.slice(11, 23)} UTC
                  </span>
                  <Badge
                    variant="outline"
                    className={`h-4 px-1.5 text-[9px] uppercase ${
                      log.category === "fill"
                        ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                        : log.category === "risk"
                          ? "border-destructive/40 text-destructive"
                          : log.category === "alert"
                            ? "border-amber-500/40 text-amber-700 dark:text-amber-400"
                            : ""
                    }`}
                  >
                    {log.category}
                  </Badge>
                  <span className="text-foreground">{log.message}</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground tabular-nums">
                  {typeof log.latencyMs === "number" ? <span>{log.latencyMs}ms</span> : null}
                  {typeof log.slippagePips === "number" ? <span>slip {log.slippagePips}p</span> : null}
                </div>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
