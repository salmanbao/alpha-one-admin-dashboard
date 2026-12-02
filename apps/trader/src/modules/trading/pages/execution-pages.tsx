"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowDownUp,
  CandlestickChart,
  Download,
  ExternalLink,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  MARKET_WATCH_QUOTES,
  cancelPendingOrder,
  closeOpenPosition,
  getActiveAccount,
  placeSimulatedOrder,
  useTraderStore,
} from "@/lib/trader-store";
import {
  AccountContextBar,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";

export function OpenPositionsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const positions = store.positions.filter((p) => p.accountId === active.id);
  const pending = store.pendingOrders.filter((o) => o.accountId === active.id);

  const totalFloating = positions.reduce((s, p) => s + p.unrealizedPnl, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Open Positions & Working Orders"
        description="Monitor live unrealized P&L, stops, targets, and working limit/stop orders."
        actions={
          <Button asChild>
            <Link href="/web-terminal">
              <CandlestickChart className="mr-1.5 h-4 w-4" />
              New Execution
            </Link>
          </Button>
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
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket</TableHead>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Side</TableHead>
                  <TableHead>Lots</TableHead>
                  <TableHead>Entry</TableHead>
                  <TableHead>Current</TableHead>
                  <TableHead>SL / TP</TableHead>
                  <TableHead className="text-right">Net Floating</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {positions.map((pos) => (
                  <TableRow key={pos.id}>
                    <TableCell className="font-mono text-xs">{pos.id}</TableCell>
                    <TableCell className="font-mono font-semibold">{pos.symbol}</TableCell>
                    <TableCell>
                      <Badge variant={pos.side === "BUY" ? "default" : "secondary"}>
                        {pos.side}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono">{pos.lots.toFixed(2)}</TableCell>
                    <TableCell className="font-mono">{pos.openPrice}</TableCell>
                    <TableCell className="font-mono">{pos.currentPrice}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {pos.stopLoss} / {pos.takeProfit}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono font-semibold ${
                        pos.unrealizedPnl >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-destructive"
                      }`}
                    >
                      {formatUsd(pos.unrealizedPnl, true)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          closeOpenPosition(pos.id);
                          toast({
                            title: `Position ${pos.id} closed`,
                            description: `${pos.symbol} settled for ${formatUsd(pos.unrealizedPnl, true)}.`,
                          });
                        }}
                      >
                        Close Position
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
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
                    <TableCell className="font-mono">{ord.lots.toFixed(2)}</TableCell>
                    <TableCell className="font-mono">{ord.triggerPrice}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {ord.stopLoss} / {ord.takeProfit}
                    </TableCell>
                    <TableCell className="space-x-2 text-right">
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
          )}
        </CardContent>
      </Card>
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
  const [query, setQuery] = useState("");

  const accountTrades = store.closedTrades.filter((t) => t.accountId === active.id);
  const symbols = Array.from(new Set(accountTrades.map((t) => t.symbol)));

  const filtered = accountTrades.filter((t) => {
    if (symbolFilter !== "ALL" && t.symbol !== symbolFilter) return false;
    if (sideFilter !== "ALL" && t.side !== sideFilter) return false;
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
        description="Immutable execution log with R-multiple attribution, session tags, and CSV export."
        actions={
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="mr-1.5 h-4 w-4" />
            Export CSV
          </Button>
        }
      />
      <AccountContextBar />

      <Card>
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search ticket, symbol, or setup tag..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8"
            />
          </div>
          <Select value={symbolFilter} onValueChange={setSymbolFilter}>
            <SelectTrigger className="w-40">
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
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Direction" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Sides</SelectItem>
              <SelectItem value="BUY">BUY (Long)</SelectItem>
              <SelectItem value="SELL">SELL (Short)</SelectItem>
            </SelectContent>
          </Select>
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
                <TableHead className="text-right">Inspect</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-xs">{t.id}</TableCell>
                  <TableCell className="font-mono font-semibold">{t.symbol}</TableCell>
                  <TableCell>
                    <Badge variant={t.side === "BUY" ? "default" : "secondary"}>{t.side}</Badge>
                  </TableCell>
                  <TableCell className="font-mono">{t.lots.toFixed(2)}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {t.entryPrice} → {t.exitPrice}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{t.setupTag}</TableCell>
                  <TableCell className="text-right font-mono text-xs">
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
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/trade-detail?id=${t.id}`}>
                        Detail
                        <ExternalLink className="ml-1 h-3 w-3" />
                      </Link>
                    </Button>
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
          <Button variant="outline" size="sm" asChild>
            <Link href={`/trade-replay?id=${trade.id}`}>Open Trade Replay</Link>
          </Button>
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

  const timeline = [
    { label: "Pre-Trade Setup Identified", price: trade.entryPrice, note: `Setup: ${trade.setupTag}. Stop loss anchored at ${trade.stopLoss}.` },
    { label: "Order Filled at Market", price: trade.entryPrice, note: `Executed ${trade.side} ${trade.lots} lots during ${trade.session ?? "New York"} session.` },
    { label: "Mid-Trade Excursion & Risk Check", price: Number(((trade.entryPrice + trade.exitPrice) / 2).toFixed(4)), note: "Unrealized excursion aligned with higher timeframe bias; daily risk cap intact." },
    { label: "Target Exit Settled", price: trade.exitPrice, note: `Closed at ${trade.exitPrice} for ${formatUsd(trade.netPnl, true)} (${trade.rMultiple ?? 1}R).` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Trade Replay — ${trade.id}`}
        description={`Step-by-step execution playback for ${trade.symbol} (${trade.side})`}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">{timeline[step].label}</CardTitle>
            <CardDescription>Snapshot Price: {timeline[step].price}</CardDescription>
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
          <div className="rounded-xl border border-border bg-muted/40 p-5 text-sm">
            {timeline[step].note}
          </div>
          <div className="grid grid-cols-4 gap-2">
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
          <CardContent className="grid gap-4 pt-6 sm:grid-cols-3 text-sm">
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
  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Watch & Spreads"
        description="Live raw institutional quotes, typical spreads, pip values, and session liquidity windows."
        actions={
          <Button asChild>
            <Link href="/web-terminal">Open Web Terminal</Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Symbol</TableHead>
                <TableHead>Bid</TableHead>
                <TableHead>Ask</TableHead>
                <TableHead>Spread</TableHead>
                <TableHead>24h Change</TableHead>
                <TableHead>Session</TableHead>
                <TableHead className="text-right">Trade</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {MARKET_WATCH_QUOTES.map((q) => (
                <TableRow key={q.symbol}>
                  <TableCell className="font-mono font-semibold">{q.symbol}</TableCell>
                  <TableCell className="font-mono">{q.bid}</TableCell>
                  <TableCell className="font-mono">{q.ask}</TableCell>
                  <TableCell className="font-mono text-xs">{q.spreadPips} pips</TableCell>
                  <TableCell
                    className={`font-mono text-xs font-semibold ${
                      q.changePct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {q.changePct >= 0 ? "+" : ""}
                    {q.changePct}%
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{q.session}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/web-terminal?symbol=${q.symbol}`}>Trade</Link>
                    </Button>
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

export function WebTerminalPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const active = getActiveAccount(store);

  const initialSym = params.get("symbol") ?? "EURUSD";
  const [symbol, setSymbol] = useState(
    MARKET_WATCH_QUOTES.some((q) => q.symbol === initialSym) ? initialSym : "EURUSD",
  );
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [orderKind, setOrderKind] = useState<"MARKET" | "LIMIT">("MARKET");
  const [lots, setLots] = useState("1.00");
  const [limitPrice, setLimitPrice] = useState("");
  const [stopLoss, setStopLoss] = useState("1.0780");
  const [takeProfit, setTakeProfit] = useState("1.0920");

  const quote =
    MARKET_WATCH_QUOTES.find((q) => q.symbol === symbol) ?? MARKET_WATCH_QUOTES[0];
  const openPositions = store.positions.filter((p) => p.accountId === active.id);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = placeSimulatedOrder({
      accountId: active.id,
      symbol,
      side,
      lots: Math.max(0.01, Number(lots) || 0.1),
      orderKind,
      limitPrice: limitPrice ? Number(limitPrice) : quote.bid,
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
        description="Instant paper-execution order ticket bridged directly to your active trader ledger."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/risk-calculator">
              <SlidersHorizontal className="mr-1.5 h-4 w-4" />
              Size via Risk Calculator
            </Link>
          </Button>
        }
      />
      <AccountContextBar />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                Instrument Watchlist
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                Selected: {quote.symbol} ({quote.bid} / {quote.ask})
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Bid</TableHead>
                  <TableHead>Ask</TableHead>
                  <TableHead>Spread</TableHead>
                  <TableHead className="text-right">Select</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {MARKET_WATCH_QUOTES.map((q) => (
                  <TableRow
                    key={q.symbol}
                    className={q.symbol === symbol ? "bg-primary/5" : undefined}
                  >
                    <TableCell className="font-mono font-semibold">{q.symbol}</TableCell>
                    <TableCell className="font-mono">{q.bid}</TableCell>
                    <TableCell className="font-mono">{q.ask}</TableCell>
                    <TableCell className="font-mono text-xs">{q.spreadPips}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant={q.symbol === symbol ? "default" : "outline"}
                        size="sm"
                        onClick={() => {
                          setSymbol(q.symbol);
                          setStopLoss(String(Number((q.bid * 0.996).toFixed(3))));
                          setTakeProfit(String(Number((q.ask * 1.008).toFixed(3))));
                        }}
                      >
                        {q.symbol === symbol ? "Active" : "Load"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ArrowDownUp className="h-4 w-4 text-primary" />
              Order Ticket · {symbol}
            </CardTitle>
            <CardDescription>
              Spread {quote.spreadPips} pips · Pip value ${quote.pipValuePerLot}/lot
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={side === "BUY" ? "default" : "outline"}
                  onClick={() => setSide("BUY")}
                >
                  BUY @ {quote.ask}
                </Button>
                <Button
                  type="button"
                  variant={side === "SELL" ? "destructive" : "outline"}
                  onClick={() => setSide("SELL")}
                >
                  SELL @ {quote.bid}
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Order Type</Label>
                  <Select
                    value={orderKind}
                    onValueChange={(v) => setOrderKind(v as "MARKET" | "LIMIT")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MARKET">Market</SelectItem>
                      <SelectItem value="LIMIT">Limit</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wt-lots">Volume (Lots)</Label>
                  <Input
                    id="wt-lots"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={lots}
                    onChange={(e) => setLots(e.target.value)}
                  />
                </div>
              </div>

              {orderKind === "LIMIT" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="wt-limit">Trigger Price</Label>
                  <Input
                    id="wt-limit"
                    type="number"
                    step="any"
                    value={limitPrice}
                    onChange={(e) => setLimitPrice(e.target.value)}
                    placeholder={String(quote.bid)}
                  />
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="wt-sl">Stop Loss</Label>
                  <Input
                    id="wt-sl"
                    type="number"
                    step="any"
                    value={stopLoss}
                    onChange={(e) => setStopLoss(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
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

              <Button type="submit" className="w-full">
                Submit {orderKind} {side}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Positions on {active.id} ({openPositions.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {openPositions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No open trades on this account.</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {openPositions.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs"
                >
                  <span>
                    <strong className="font-mono">{p.symbol}</strong> {p.side} {p.lots}L
                  </span>
                  <span className="font-mono font-semibold">
                    {formatUsd(p.unrealizedPnl, true)}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => closeOpenPosition(p.id)}>
                    Close
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
