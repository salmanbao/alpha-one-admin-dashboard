"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  Clock,
  Flag,
  Lock,
  Play,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react";
import {
  BATTLE_MARKET_QUOTES,
  closeBattleTerminalPosition,
  computeReturnPct,
  finishAndSettleBattleAccount,
  placeBattleTerminalOrder,
  simulateBattleMarketTick,
  validateBattleOrder,
  type BattleDemoAccount,
  type BattleMarketQuote,
  type EffectiveBattlesPolicy,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { formatUsd } from "@/components/trader/shared";

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function BattleTerminalView({
  account,
  allAccounts,
  quotes,
  policy,
  onSelectAccount,
}: {
  account: BattleDemoAccount | undefined;
  allAccounts: BattleDemoAccount[];
  quotes: Record<string, BattleMarketQuote>;
  policy: EffectiveBattlesPolicy;
  onSelectAccount: (accountCode: string) => void;
}) {
  const { toast } = useToast();
  const defaultSymbol = useMemo(() => {
    if (!account) return "XAUUSD";
    return account.allowedSymbols === "ALL" ? "XAUUSD" : account.allowedSymbols[0] ?? "XAUUSD";
  }, [account]);

  const [selectedSymbol, setSelectedSymbol] = useState<string>(defaultSymbol);
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT" | "STOP">("MARKET");
  const [volumeLots, setVolumeLots] = useState<string>("0.50");
  const [stopLoss, setStopLoss] = useState<string>("");
  const [takeProfit, setTakeProfit] = useState<string>("");
  const [blotterTab, setBlotterTab] = useState<"open" | "closed">("open");
  const [showSettlementModal, setShowSettlementModal] = useState(false);

  const activeQuote = quotes[selectedSymbol] ?? BATTLE_MARKET_QUOTES[0];

  if (!policy.subModules.battle_web_terminal) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <h3 className="text-base font-semibold text-foreground">
            Battle Web Terminal Not Enabled
          </h3>
          <p className="max-w-md text-sm text-muted-foreground">
            The Integrated Battle Web Terminal sub-module is currently disabled by your prop firm.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!account) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          No Battle Demo Account found. Join a tournament or Arena duel to auto-provision a $10,000 BTL demo account.
        </CardContent>
      </Card>
    );
  }

  const returnPct = computeReturnPct(account.equityUsd, account.startingBalanceUsd);
  const rivalReturn = account.opponentReturnPct ?? 0;
  const deltaPct = Math.round((returnPct - rivalReturn) * 100) / 100;
  const isLeading = deltaPct >= 0;

  const isSymbolAllowed = (sym: string) =>
    account.allowedSymbols === "ALL" || account.allowedSymbols.includes(sym);

  const preTradeCheck = validateBattleOrder(
    account,
    {
      symbol: selectedSymbol,
      side: "BUY",
      orderType,
      volumeLots: Number(volumeLots),
    },
    activeQuote,
  );

  const handlePlaceOrder = (side: "BUY" | "SELL") => {
    const res = placeBattleTerminalOrder(account.accountCode, {
      symbol: selectedSymbol,
      side,
      orderType,
      volumeLots: Number(volumeLots),
      stopLoss: stopLoss ? Number(stopLoss) : undefined,
      takeProfit: takeProfit ? Number(takeProfit) : undefined,
    });
    if (!res.ok) {
      toast({
        title: "Pre-Trade Validation Blocked",
        description: res.error,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: `${side} ${volumeLots} ${selectedSymbol} Executed`,
      description: `Filled on ${account.accountCode} at ${res.position?.entryPrice}.`,
    });
  };

  const handleClosePosition = (positionId: string) => {
    const res = closeBattleTerminalPosition(account.accountCode, positionId);
    if (res.ok) {
      toast({
        title: "Position closed",
        description: `Realized PnL: ${(res.realizedPnlUsd ?? 0) >= 0 ? "+" : ""}${formatUsd(res.realizedPnlUsd ?? 0)}`,
      });
    }
  };

  const handleTick = (bias: "favorable" | "adverse" | "neutral") => {
    const updated = simulateBattleMarketTick(account.accountCode, bias);
    if (updated?.status === "BREACHED") {
      toast({
        title: "Max Drawdown Breached — Auto-Liquidated",
        description: `${account.accountCode} exceeded ${account.maxAllowedDrawdownPct}% drawdown and is locked.`,
        variant: "destructive",
      });
    }
  };

  const handleFinishMatch = () => {
    const settled = finishAndSettleBattleAccount(account.accountCode);
    if (settled?.settlementSummary) {
      setShowSettlementModal(true);
    }
  };

  // Build crisp SVG sparkline/price path from candles
  const candles = activeQuote.candles;
  const minVal = Math.min(...candles);
  const maxVal = Math.max(...candles);
  const range = Math.max(activeQuote.tickSize, maxVal - minVal);
  const points = candles
    .map((val, idx) => {
      const x = (idx / Math.max(1, candles.length - 1)) * 560 + 20;
      const y = 170 - ((val - minVal) / range) * 130;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="space-y-4">
      {/* Persistent Arena HUD Bar + Floating Live Battle Rank Indicator */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Switch Battle Demo Account"
              value={account.accountCode}
              onChange={(e) => onSelectAccount(e.target.value)}
              className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-semibold font-mono text-foreground"
            >
              {allAccounts.map((acc) => (
                <option key={acc.accountCode} value={acc.accountCode}>
                  {acc.accountCode} · {acc.battleTitle} ({acc.status})
                </option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">
              {account.modeLabel} · Leverage 1:{account.leverage}
            </span>
          </div>

          {/* Live HUD Metrics */}
          <div className="flex flex-wrap items-center gap-5 font-mono tabular-nums">
            <div className="flex items-center gap-1.5 text-xs">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="font-semibold text-foreground">
                {formatClock(account.remainingSeconds)}
              </span>
            </div>

            <div className="text-xs">
              <span className="text-muted-foreground">You </span>
              <span
                className={`font-bold ${
                  returnPct >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-destructive"
                }`}
              >
                {returnPct >= 0 ? "+" : ""}
                {returnPct.toFixed(2)}%
              </span>
            </div>

            <div className="text-xs">
              <span className="text-muted-foreground">
                {account.opponentHandle ?? "Leader"}{" "}
              </span>
              <span className="font-semibold text-foreground">
                {rivalReturn >= 0 ? "+" : ""}
                {rivalReturn.toFixed(2)}%
              </span>
            </div>

            <div className="text-xs">
              <span
                className={`font-semibold ${
                  isLeading
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {isLeading ? "Lead" : "Behind"} {deltaPct >= 0 ? "+" : ""}
                {deltaPct.toFixed(2)}%
              </span>
            </div>

            {/* Live Battle Rank Pill */}
            <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              <Trophy className="h-3.5 w-3.5" />
              Rank #{account.currentRank} / {account.totalParticipants}
            </div>
          </div>
        </div>

        {/* Account Balance & Drawdown Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 border-t border-border/70 pt-3 text-xs font-mono tabular-nums">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <span className="font-sans text-muted-foreground">Equity</span>
              <p className="text-sm font-semibold text-foreground">{formatUsd(account.equityUsd)}</p>
            </div>
            <div>
              <span className="font-sans text-muted-foreground">Balance</span>
              <p className="text-sm font-semibold text-foreground">{formatUsd(account.balanceUsd)}</p>
            </div>
            <div>
              <span className="font-sans text-muted-foreground">Max DD Used</span>
              <p className="text-sm font-semibold text-foreground">
                {account.maxIntradayDrawdownPct.toFixed(2)}% / {account.maxAllowedDrawdownPct}%
              </p>
            </div>
            <div>
              <span className="font-sans text-muted-foreground">Closed Trades</span>
              <p className="text-sm font-semibold text-foreground">
                {account.closedTrades.length} / {account.minTradesRequired} min
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {account.status === "ACTIVE" && (
              <>
                <Button size="sm" variant="outline" onClick={() => handleTick("favorable")}>
                  <TrendingUp className="mr-1 h-3.5 w-3.5 text-emerald-500" />
                  Tick +
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleTick("adverse")}>
                  <TrendingDown className="mr-1 h-3.5 w-3.5 text-destructive" />
                  Tick -
                </Button>
                <Button size="sm" variant="secondary" onClick={handleFinishMatch}>
                  <Flag className="mr-1 h-3.5 w-3.5" />
                  End & Settle
                </Button>
              </>
            )}
            {account.status === "SETTLED" && account.settlementSummary && (
              <Button size="sm" onClick={() => setShowSettlementModal(true)}>
                View Receipt
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Main 3-Column Execution Workspace */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Battle-Filtered Market Watchlist */}
        <Card className="lg:col-span-3">
          <CardHeader className="border-b border-border pb-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Battle Watchlist
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Scope:{" "}
              <span className="font-semibold text-foreground">
                {account.allowedSymbols === "ALL"
                  ? "All Markets"
                  : `${account.allowedSymbols.join(", ")} Only`}
              </span>
            </p>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {Object.values(quotes).map((q) => {
              const allowed = isSymbolAllowed(q.symbol);
              const selected = selectedSymbol === q.symbol;
              return (
                <button
                  key={q.symbol}
                  type="button"
                  onClick={() => setSelectedSymbol(q.symbol)}
                  className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors ${
                    selected ? "bg-muted/80" : "hover:bg-muted/40"
                  } ${!allowed ? "opacity-60" : ""}`}
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-foreground">{q.symbol}</span>
                      {!allowed && <Ban className="h-3 w-3 text-destructive" />}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {allowed ? q.assetClass : "Blocked in Sprint"}
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs tabular-nums">
                    <p className="font-semibold text-foreground">{q.bid}</p>
                    <p
                      className={`text-[11px] ${
                        q.changePct24h >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-destructive"
                      }`}
                    >
                      {q.changePct24h >= 0 ? "+" : ""}
                      {q.changePct24h}%
                    </p>
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Center: Live Price Chart & Floating PnL Blotter */}
        <div className="space-y-4 lg:col-span-6">
          <Card>
            <CardHeader className="border-b border-border pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-foreground">{activeQuote.symbol}</h2>
                    <span className="text-xs text-muted-foreground">{activeQuote.name}</span>
                  </div>
                </div>
                <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                  <span>
                    Bid <strong className="text-foreground">{activeQuote.bid}</strong>
                  </span>
                  <span>
                    Ask <strong className="text-foreground">{activeQuote.ask}</strong>
                  </span>
                  <span className="text-muted-foreground">
                    Spread {activeQuote.spreadPips}
                  </span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4">
              {!isSymbolAllowed(activeQuote.symbol) && (
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>
                    {activeQuote.symbol} is restricted in this battle. Switch to{" "}
                    <strong>
                      {account.allowedSymbols === "ALL"
                        ? "any instrument"
                        : account.allowedSymbols.join(", ")}
                    </strong>{" "}
                    to execute trades.
                  </span>
                </div>
              )}

              <div className="rounded-lg border border-border/70 bg-muted/20 p-2">
                <svg
                  viewBox="0 0 600 190"
                  className="h-48 w-full"
                  role="img"
                  aria-label={`${activeQuote.symbol} live battle price chart`}
                >
                  <line x1="20" y1="40" x2="580" y2="40" stroke="currentColor" strokeOpacity="0.1" />
                  <line x1="20" y1="105" x2="580" y2="105" stroke="currentColor" strokeOpacity="0.1" />
                  <line x1="20" y1="170" x2="580" y2="170" stroke="currentColor" strokeOpacity="0.1" />
                  <polyline
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    className="text-primary"
                    points={points}
                  />
                  {candles.map((val, idx) => {
                    const x = (idx / Math.max(1, candles.length - 1)) * 560 + 20;
                    const y = 170 - ((val - minVal) / range) * 130;
                    return (
                      <circle
                        key={`${idx}-${val}`}
                        cx={x}
                        cy={y}
                        r={idx === candles.length - 1 ? 4.5 : 2.2}
                        className="fill-primary"
                      />
                    );
                  })}
                </svg>
              </div>
            </CardContent>
          </Card>

          {/* Blotter: Open Floating PnL & Closed Audit Log */}
          <Card>
            <CardHeader className="border-b border-border py-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBlotterTab("open")}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    blotterTab === "open"
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Open Positions ({account.positions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBlotterTab("closed")}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    blotterTab === "closed"
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Closed Trades ({account.closedTrades.length})
                </button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {blotterTab === "open" ? (
                account.positions.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    No open battle positions. Use the order ticket to place a trade.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {account.positions.map((pos) => (
                      <div
                        key={pos.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs font-mono tabular-nums"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-semibold ${
                              pos.side === "BUY"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {pos.side}
                          </span>
                          <span className="font-semibold text-foreground">{pos.symbol}</span>
                          <span className="text-muted-foreground">{pos.volumeLots} lots</span>
                        </div>
                        <span className="text-muted-foreground">
                          {pos.entryPrice} → {pos.currentPrice}
                        </span>
                        <div className="flex items-center gap-3">
                          <span
                            className={`font-semibold ${
                              pos.floatingPnlUsd >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {pos.floatingPnlUsd >= 0 ? "+" : ""}
                            {formatUsd(pos.floatingPnlUsd)}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => handleClosePosition(pos.id)}
                          >
                            <X className="mr-1 h-3 w-3" />
                            Close
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : account.closedTrades.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No closed trades recorded on this battle demo account yet.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {account.closedTrades.map((tr) => (
                    <div
                      key={tr.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs font-mono tabular-nums"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{tr.symbol}</span>
                        <span className="text-muted-foreground">
                          {tr.side} {tr.volumeLots} lots · {tr.closeReason.replace("_", " ")}
                        </span>
                      </div>
                      <span
                        className={`font-semibold ${
                          tr.realizedPnlUsd >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {tr.realizedPnlUsd >= 0 ? "+" : ""}
                        {formatUsd(tr.realizedPnlUsd)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Order Ticket */}
        <Card className="lg:col-span-3">
          <CardHeader className="border-b border-border pb-2.5">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Order Ticket — {selectedSymbol}
              </h3>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <div className="grid grid-cols-3 gap-1 rounded-md border border-border bg-muted/40 p-1">
              {(["MARKET", "LIMIT", "STOP"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setOrderType(t)}
                  className={`rounded py-1 text-[11px] font-semibold transition-colors ${
                    orderType === t
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Volume (Lots)</Label>
              <Input
                type="number"
                step="0.1"
                min="0.01"
                max="20"
                className="font-mono tabular-nums"
                value={volumeLots}
                onChange={(e) => setVolumeLots(e.target.value)}
              />
              <div className="flex gap-1.5">
                {["0.10", "0.25", "0.50", "1.00"].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setVolumeLots(preset)}
                    className="flex-1 rounded border border-border py-1 text-[11px] font-mono text-muted-foreground hover:text-foreground"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Stop Loss</Label>
                <Input
                  type="number"
                  placeholder="Optional"
                  className="font-mono text-xs tabular-nums"
                  value={stopLoss}
                  onChange={(e) => setStopLoss(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Take Profit</Label>
                <Input
                  type="number"
                  placeholder="Optional"
                  className="font-mono text-xs tabular-nums"
                  value={takeProfit}
                  onChange={(e) => setTakeProfit(e.target.value)}
                />
              </div>
            </div>

            {!preTradeCheck.valid && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-[11px] text-amber-700 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{preTradeCheck.reason}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                className="h-auto flex-col gap-0.5 bg-emerald-600 py-2 text-white hover:bg-emerald-700"
                disabled={!preTradeCheck.valid}
                onClick={() => handlePlaceOrder("BUY")}
              >
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Buy
                </span>
                <span className="font-mono text-xs tabular-nums">{activeQuote.ask}</span>
              </Button>
              <Button
                variant="destructive"
                className="h-auto flex-col gap-0.5 py-2"
                disabled={!preTradeCheck.valid}
                onClick={() => handlePlaceOrder("SELL")}
              >
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide">
                  <ArrowDownRight className="h-3.5 w-3.5" />
                  Sell
                </span>
                <span className="font-mono text-xs tabular-nums">{activeQuote.bid}</span>
              </Button>
            </div>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Zero-install execution · Mandatory auto-flatten at battle close · Min{" "}
              {account.minTradesRequired} closed trade(s) required for prize qualification.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Post-Match Summary & Settlement Modal */}
      <Dialog open={showSettlementModal} onOpenChange={setShowSettlementModal}>
        {account.settlementSummary && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-500" />
                Battle Settled — Final Rank #{account.settlementSummary.finalRank}
              </DialogTitle>
              <DialogDescription>{account.battleTitle}</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-4 text-xs font-mono tabular-nums">
              <div>
                <span className="font-sans text-muted-foreground">Final Net Return</span>
                <p className="text-base font-bold text-foreground">
                  {account.settlementSummary.finalReturnPct >= 0 ? "+" : ""}
                  {account.settlementSummary.finalReturnPct.toFixed(2)}%
                </p>
              </div>
              <div>
                <span className="font-sans text-muted-foreground">Instant Wallet Payout</span>
                <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                  {formatUsd(account.settlementSummary.payoutUsd)}
                </p>
              </div>
              <div>
                <span className="font-sans text-muted-foreground">ELO Duel Rating</span>
                <p className="text-sm font-semibold text-foreground">
                  {account.settlementSummary.eloBefore} → {account.settlementSummary.eloAfter} (
                  {account.settlementSummary.eloDelta >= 0 ? "+" : ""}
                  {account.settlementSummary.eloDelta})
                </p>
              </div>
              <div>
                <span className="font-sans text-muted-foreground">Season Points Earned</span>
                <p className="text-sm font-semibold text-primary">
                  +{account.settlementSummary.seasonPointsEarned} pts
                </p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Mandatory End-of-Match Auto-Flatten closed {account.settlementSummary.autoFlattenedCount}{" "}
              open position(s) at market price before final scoring.
            </p>
            <DialogFooter>
              <Button onClick={() => setShowSettlementModal(false)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
