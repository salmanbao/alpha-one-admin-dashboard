"use client";

import { useState } from "react";
import {
  ArrowDownUp,
  Layers,
  Lock,
  Minus,
  Plus,
  ShieldAlert,
  Unlock,
  Zap,
} from "lucide-react";
import {
  computeProportionalCopyLots,
  getSymbolDecimals,
  getSymbolPipStep,
  type CrossAccountHedgeAlert,
  type DrawdownHeadroomOutput,
  type SymbolPositionMetrics,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatUsd } from "@/components/trader/shared";
import type { MarketQuoteItem, TraderAccount } from "@/lib/trader-store";
import { TerminalDomLadder } from "./terminal-dom-ladder";
import { splitDealerQuote } from "./terminal-types";

export function TerminalOrderPanel({
  account,
  quote,
  side,
  orderKind,
  lots,
  limitPrice,
  stopLoss,
  takeProfit,
  trailingStopPips,
  timeInForce,
  orderComment,
  oneClickEnabled,
  previewMetrics,
  dd,
  usedMargin,
  freeMargin,
  onToggleOneClick,
  onChangeSide,
  onChangeOrderKind,
  onChangeLots,
  onChangeLimitPrice,
  onChangeStopLoss,
  onChangeTakeProfit,
  onChangeTrailingStopPips,
  onChangeTimeInForce,
  onChangeOrderComment,
  onApplyDollarRisk,
  onOneClickExecute,
  onSubmitOrder,
  onPlaceDomOrder,
  hedgeWarning,
  copierEnabled = false,
  copierFollowers = [],
  followerAccounts = [],
  onToggleCopier,
  onToggleCopierFollower,
  sizeUnitLabel = "lots",
  allowOneClick = true,
  allowPendingOrders = true,
  allowDomLadder = true,
  allowRiskSizing = true,
  allowTrailingStops = true,
  allowCopier = true,
  closeOnlyMode = false,
  requireStopLoss = false,
  maxOrderLots = 50,
}: {
  account: TraderAccount;
  quote: MarketQuoteItem;
  side: "BUY" | "SELL";
  orderKind: "MARKET" | "LIMIT" | "STOP";
  lots: string;
  limitPrice: string;
  stopLoss: string;
  takeProfit: string;
  trailingStopPips: string;
  timeInForce: "GTC" | "DAY" | "IOC";
  orderComment: string;
  oneClickEnabled: boolean;
  previewMetrics: SymbolPositionMetrics;
  dd: DrawdownHeadroomOutput;
  usedMargin: number;
  freeMargin: number;
  onToggleOneClick: () => void;
  onChangeSide: (next: "BUY" | "SELL") => void;
  onChangeOrderKind: (next: "MARKET" | "LIMIT" | "STOP") => void;
  onChangeLots: (next: string) => void;
  onChangeLimitPrice: (next: string) => void;
  onChangeStopLoss: (next: string) => void;
  onChangeTakeProfit: (next: string) => void;
  onChangeTrailingStopPips: (next: string) => void;
  onChangeTimeInForce: (next: "GTC" | "DAY" | "IOC") => void;
  onChangeOrderComment: (next: string) => void;
  onApplyDollarRisk: (usd: number) => void;
  onOneClickExecute: (execSide: "BUY" | "SELL") => void;
  onSubmitOrder: (e: React.FormEvent) => void;
  onPlaceDomOrder: (execSide: "BUY" | "SELL", kind: "LIMIT" | "STOP", price: number) => void;
  hedgeWarning?: CrossAccountHedgeAlert;
  copierEnabled?: boolean;
  copierFollowers?: string[];
  followerAccounts?: TraderAccount[];
  onToggleCopier?: () => void;
  onToggleCopierFollower?: (accountId: string) => void;
  sizeUnitLabel?: "lots" | "contracts" | "shares" | "units";
  allowOneClick?: boolean;
  allowPendingOrders?: boolean;
  allowDomLadder?: boolean;
  allowRiskSizing?: boolean;
  allowTrailingStops?: boolean;
  allowCopier?: boolean;
  closeOnlyMode?: boolean;
  requireStopLoss?: boolean;
  maxOrderLots?: number;
}) {
  const unitTitle = sizeUnitLabel.charAt(0).toUpperCase() + sizeUnitLabel.slice(1);
  const unitShort =
    sizeUnitLabel === "contracts"
      ? "ct"
      : sizeUnitLabel === "shares"
        ? "sh"
        : sizeUnitLabel === "units"
          ? "u"
          : "L";
  const [sizingTab, setSizingTab] = useState<"lots" | "pct" | "usd">("lots");
  const [riskDollarInput, setRiskDollarInput] = useState("500");
  const [slTpMode, setSlTpMode] = useState<"price" | "pips">("price");

  const dec = getSymbolDecimals(quote.symbol);
  const pip = getSymbolPipStep(quote.symbol);
  const numericLots = Math.max(0.01, Number(lots) || 0.1);
  const entryPrice =
    orderKind !== "MARKET" && Number(limitPrice) > 0
      ? Number(limitPrice)
      : side === "BUY"
        ? quote.ask
        : quote.bid;

  const isDisabled = account.status === "breached" || account.status === "locked" || closeOnlyMode;
  const effectiveOneClick = allowOneClick && !closeOnlyMode && oneClickEnabled;
  const effectiveOrderKind = allowPendingOrders ? orderKind : "MARKET";
  const effectiveSizingTab = allowRiskSizing ? sizingTab : "lots";
  const exceedsMaxLots = numericLots > maxOrderLots;
  const missingRequiredSl = requireStopLoss && (!Number.isFinite(Number(stopLoss)) || Number(stopLoss) <= 0);
  const pctOfDailyBuffer =
    dd.dailyBufferUsd > 0 ? Math.round((previewMetrics.riskUsd / dd.dailyBufferUsd) * 100) : 100;
  const estCommission = Number((7 * numericLots).toFixed(2));
  const projectedMarginUsed = usedMargin + previewMetrics.marginRequiredUsd;
  const projectedFreeMargin = account.equity - projectedMarginUsed;
  const projectedMarginLevel =
    projectedMarginUsed > 0 ? Math.round((account.equity / projectedMarginUsed) * 100) : null;

  const bidParts = splitDealerQuote(quote.bid, quote.symbol);
  const askParts = splitDealerQuote(quote.ask, quote.symbol);

  const stepLots = (delta: number) => {
    const next = Math.max(0.01, Math.min(maxOrderLots, Number((numericLots + delta).toFixed(2))));
    onChangeLots(next.toFixed(2));
  };

  const applyPipsLevel = (kind: "sl" | "tp", pipsVal: number) => {
    if (!Number.isFinite(pipsVal) || pipsVal <= 0) {
      if (kind === "sl") onChangeStopLoss("0");
      else onChangeTakeProfit("0");
      return;
    }
    const dir = side === "BUY" ? (kind === "sl" ? -1 : 1) : kind === "sl" ? 1 : -1;
    const price = Number((entryPrice + dir * pipsVal * pip).toFixed(dec));
    if (kind === "sl") onChangeStopLoss(String(price));
    else onChangeTakeProfit(String(price));
  };

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/90 bg-card shadow-xs">
      <Tabs defaultValue="ticket" className="flex h-full flex-col">
        {/* Header Tabs + 1-Click Lock Toggle */}
        <div className="flex items-center justify-between border-b border-border/80 bg-muted/30 px-2 py-1">
          <TabsList className="h-7 bg-transparent p-0">
            <TabsTrigger
              value="ticket"
              className="h-7 gap-1 rounded-b-none border-b-2 border-transparent px-2 text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              <ArrowDownUp className="h-3 w-3" />
              Order Desk
            </TabsTrigger>
            {allowDomLadder ? (
              <TabsTrigger
                value="dom"
                className="h-7 gap-1 rounded-b-none border-b-2 border-transparent px-2 text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <Layers className="h-3 w-3" />
                DOM (L2)
              </TabsTrigger>
            ) : null}
          </TabsList>

          {allowOneClick && !closeOnlyMode ? (
            <button
              type="button"
              data-readonly-allow="true"
              onClick={onToggleOneClick}
              title={
                oneClickEnabled
                  ? "1-Click Instant Market Execution ON"
                  : "1-Click Execution Locked (Ticket Submit Only)"
              }
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold transition ${
                oneClickEnabled
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-border bg-background text-muted-foreground"
              }`}
            >
              {oneClickEnabled ? <Unlock className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
              1-Click
            </button>
          ) : null}
        </div>

        {/* ORDER TICKET TAB */}
        <TabsContent value="ticket" className="m-0 flex-1 overflow-y-auto p-2.5">
          <div className="space-y-3">
            {/* Institutional Dual Bid / Ask Dealer Buttons with Center Spread Pill */}
            <div className="relative grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => {
                  onChangeSide("SELL");
                  if (effectiveOneClick && effectiveOrderKind === "MARKET") {
                    onOneClickExecute("SELL");
                  }
                }}
                className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition disabled:opacity-45 ${
                  side === "SELL"
                    ? "border-rose-600 bg-rose-600 text-white shadow-sm"
                    : "border-rose-500/35 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                }`}
              >
                <span className="flex w-full items-center justify-between text-[9.5px] font-bold uppercase tracking-wider opacity-85">
                  <span>Sell</span>
                  {effectiveOneClick && effectiveOrderKind === "MARKET" ? <Zap className="h-2.5 w-2.5" /> : null}
                </span>
                <span className="mt-0.5 font-mono text-xs tabular-nums">
                  {bidParts.prefix}
                  <strong className="text-lg font-bold leading-none">{bidParts.big}</strong>
                  <sup className="text-[10px]">{bidParts.tail}</sup>
                </span>
              </button>

              <button
                type="button"
                disabled={isDisabled}
                onClick={() => {
                  onChangeSide("BUY");
                  if (effectiveOneClick && effectiveOrderKind === "MARKET") {
                    onOneClickExecute("BUY");
                  }
                }}
                className={`flex flex-col items-end rounded-lg border px-2.5 py-2 text-right transition disabled:opacity-45 ${
                  side === "BUY"
                    ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                    : "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                }`}
              >
                <span className="flex w-full items-center justify-between text-[9.5px] font-bold uppercase tracking-wider opacity-85">
                  {effectiveOneClick && effectiveOrderKind === "MARKET" ? <Zap className="h-2.5 w-2.5" /> : <span />}
                  <span>Buy</span>
                </span>
                <span className="mt-0.5 font-mono text-xs tabular-nums">
                  {askParts.prefix}
                  <strong className="text-lg font-bold leading-none">{askParts.big}</strong>
                  <sup className="text-[10px]">{askParts.tail}</sup>
                </span>
              </button>

              {/* Center Spread Badge */}
              <div className="pointer-events-none absolute start-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-border bg-card px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-foreground shadow-xs tabular-nums">
                {quote.spreadPips}p
              </div>
            </div>

            <form onSubmit={onSubmitOrder} className="space-y-3">
              {/* Order Kind: MARKET / LIMIT / STOP */}
              {allowPendingOrders ? (
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-border/80 bg-muted/40 p-0.5">
                  {(["MARKET", "LIMIT", "STOP"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => onChangeOrderKind(kind)}
                      className={`rounded-md py-1 font-mono text-[10.5px] font-semibold transition ${
                        effectiveOrderKind === kind
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {kind}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-lg border border-border/80 bg-muted/30 px-2.5 py-1 text-[10.5px]">
                  <span className="font-mono font-semibold text-foreground">MARKET ONLY</span>
                  <span className="text-muted-foreground">Pending orders disabled</span>
                </div>
              )}

              {/* Trigger Price for LIMIT / STOP */}
              {effectiveOrderKind !== "MARKET" ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <Label htmlFor="pro-trigger" className="text-[11px]">
                      {orderKind === "STOP" ? "Stop Trigger Price" : "Limit Entry Price"}
                    </Label>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {Math.abs(
                        Number(((entryPrice - (side === "BUY" ? quote.ask : quote.bid)) / pip).toFixed(1)),
                      )}
                      p away
                    </span>
                  </div>
                  <Input
                    id="pro-trigger"
                    type="number"
                    step="any"
                    value={limitPrice}
                    onChange={(e) => onChangeLimitPrice(e.target.value)}
                    placeholder={String(side === "BUY" ? quote.ask : quote.bid)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
              ) : null}

              {/* Volume & Risk Sizing */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="pro-lots" className="text-[11px]">
                    Size{allowRiskSizing ? " / Risk" : ""} (Max {maxOrderLots})
                  </Label>
                  {allowRiskSizing ? (
                    <div className="inline-flex rounded border border-border bg-muted/40 p-0.5 text-[9.5px]">
                      {(
                        [
                          { id: "lots", label: unitTitle },
                          { id: "pct", label: "Risk %" },
                          { id: "usd", label: "Risk $" },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSizingTab(m.id)}
                          className={`rounded px-1.5 py-0.5 font-mono font-semibold ${
                            effectiveSizingTab === m.id
                              ? "bg-background text-foreground shadow-xs"
                              : "text-muted-foreground"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Lot Input with Stepper */}
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={() => stepLots(-0.1)}
                    aria-label="Decrease lots"
                  >
                    <Minus className="h-3 w-3" />
                  </Button>
                  <Input
                    id="pro-lots"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={lots}
                    onChange={(e) => onChangeLots(e.target.value)}
                    className="h-8 text-center font-mono text-xs font-bold"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={() => stepLots(0.1)}
                    aria-label="Increase lots"
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>

                {effectiveSizingTab === "lots" ? (
                  <div className="grid grid-cols-5 gap-1">
                    {["0.10", "0.25", "0.50", "1.00", "2.00"].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => onChangeLots(preset)}
                        className={`rounded border py-0.5 font-mono text-[10px] transition ${
                          lots === preset
                            ? "border-primary bg-primary/10 font-bold text-primary"
                            : "border-border text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                ) : effectiveSizingTab === "pct" ? (
                  <div className="grid grid-cols-4 gap-1">
                    {[0.25, 0.5, 1, 2].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => onApplyDollarRisk((account.balance * pct) / 100)}
                        className="rounded border border-border py-1 font-mono text-[10px] font-medium text-muted-foreground transition hover:border-primary hover:text-foreground"
                      >
                        {pct}% (${Math.round((account.balance * pct) / 100)})
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <span className="pointer-events-none absolute start-2 top-1.5 font-mono text-xs text-muted-foreground">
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
                          onApplyDollarRisk(Number(e.target.value));
                        }}
                        className="h-7 ps-5 font-mono text-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[10.5px]"
                      onClick={() => onApplyDollarRisk(Number(riskDollarInput))}
                    >
                      Auto-Size
                    </Button>
                  </div>
                )}
              </div>

              {/* Stop Loss / Take Profit with Price <-> Pips Toggle */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-foreground">
                    Bracket Protection (SL / TP)
                  </span>
                  <div className="inline-flex rounded border border-border bg-muted/40 p-0.5 text-[9.5px]">
                    <button
                      type="button"
                      onClick={() => setSlTpMode("price")}
                      className={`rounded px-1.5 py-0.5 font-mono font-semibold ${
                        slTpMode === "price"
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground"
                      }`}
                    >
                      Price
                    </button>
                    <button
                      type="button"
                      onClick={() => setSlTpMode("pips")}
                      className={`rounded px-1.5 py-0.5 font-mono font-semibold ${
                        slTpMode === "pips"
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground"
                      }`}
                    >
                      Pips
                    </button>
                  </div>
                </div>

                {slTpMode === "price" ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="pro-sl" className="text-[10px] text-destructive">
                        Stop Loss{requireStopLoss ? " (Required)" : ""}
                      </Label>
                      <Input
                        id="pro-sl"
                        type="number"
                        step="any"
                        value={stopLoss}
                        onChange={(e) => onChangeStopLoss(e.target.value)}
                        className="h-8 border-destructive/30 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pro-tp" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                        Take Profit
                      </Label>
                      <Input
                        id="pro-tp"
                        type="number"
                        step="any"
                        value={takeProfit}
                        onChange={(e) => onChangeTakeProfit(e.target.value)}
                        className="h-8 border-emerald-500/35 font-mono text-xs"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="pro-sl-pips" className="text-[10px] text-destructive">
                        SL Distance (pips)
                      </Label>
                      <Input
                        id="pro-sl-pips"
                        type="number"
                        min="0"
                        step="1"
                        value={previewMetrics.slPips || ""}
                        onChange={(e) => applyPipsLevel("sl", Number(e.target.value))}
                        className="h-8 border-destructive/30 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pro-tp-pips" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                        TP Distance (pips)
                      </Label>
                      <Input
                        id="pro-tp-pips"
                        type="number"
                        min="0"
                        step="1"
                        value={previewMetrics.tpPips || ""}
                        onChange={(e) => applyPipsLevel("tp", Number(e.target.value))}
                        className="h-8 border-emerald-500/35 font-mono text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* Quick R:R Snap Pills */}
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-muted-foreground">Snap R:R</span>
                  <div className="flex gap-1">
                    {[1, 1.5, 2, 3].map((rr) => (
                      <button
                        key={rr}
                        type="button"
                        onClick={() => {
                          const slVal = Number(stopLoss);
                          if (!Number.isFinite(slVal) || slVal <= 0) return;
                          const dist = Math.abs(entryPrice - slVal);
                          if (dist <= 0) return;
                          const nextTp =
                            side === "BUY" ? entryPrice + dist * rr : entryPrice - dist * rr;
                          onChangeTakeProfit(String(Number(nextTp.toFixed(dec))));
                        }}
                        className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:border-primary hover:text-foreground"
                      >
                        1:{rr}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Trailing Stop + TIF + Setup Comment */}
              <div className={`grid gap-2 ${allowTrailingStops ? "grid-cols-2" : "grid-cols-1"}`}>
                {allowTrailingStops ? (
                  <div className="space-y-1">
                    <Label htmlFor="pro-trail" className="text-[10px] text-muted-foreground">
                      Trailing SL (pips)
                    </Label>
                    <Input
                      id="pro-trail"
                      type="number"
                      min="0"
                      step="1"
                      placeholder="Off"
                      value={trailingStopPips}
                      onChange={(e) => onChangeTrailingStopPips(e.target.value)}
                      className="h-7 font-mono text-xs"
                    />
                  </div>
                ) : null}
                <div className="space-y-1">
                  <Label className="text-[10px] text-muted-foreground">Time-in-Force</Label>
                  <Select
                    value={timeInForce}
                    onValueChange={(v) => onChangeTimeInForce(v as "GTC" | "DAY" | "IOC")}
                  >
                    <SelectTrigger className="h-7 font-mono text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GTC">GTC</SelectItem>
                      <SelectItem value="DAY">DAY</SelectItem>
                      <SelectItem value="IOC">IOC</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Input
                aria-label="Order setup tag or comment"
                placeholder="Setup tag / comment (e.g. London Sweep)..."
                value={orderComment}
                onChange={(e) => onChangeOrderComment(e.target.value)}
                className="h-7 text-[11px]"
              />

              {/* Live Prop-Firm Pre-Trade Risk & Margin Summary */}
              <div className="space-y-1.5 rounded-lg border border-border/80 bg-muted/30 p-2.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Stop-loss risk ({previewMetrics.slPips} pips)</span>
                  <span className="font-mono font-semibold text-destructive tabular-nums">
                    -{formatUsd(previewMetrics.riskUsd)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Target reward ({previewMetrics.tpPips} pips)</span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                    +{formatUsd(previewMetrics.rewardUsd)} (1:{previewMetrics.riskRewardRatio})
                  </span>
                </div>

                {/* Daily Loss Impact Meter */}
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">Daily Loss Buffer Impact</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        pctOfDailyBuffer > 75
                          ? "text-destructive"
                          : pctOfDailyBuffer > 40
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {pctOfDailyBuffer}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full transition-all ${
                        pctOfDailyBuffer > 75
                          ? "bg-destructive"
                          : pctOfDailyBuffer > 40
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                      }`}
                      style={{ width: `${Math.min(100, pctOfDailyBuffer)}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-2 gap-y-1 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                  <div className="flex justify-between">
                    <span>Margin</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {formatUsd(previewMetrics.marginRequiredUsd)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Comm.</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      ${estCommission.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Post-Free</span>
                    <span
                      className={`font-mono font-medium tabular-nums ${
                        projectedFreeMargin < 0 ? "text-destructive" : "text-foreground"
                      }`}
                    >
                      {formatUsd(Math.max(0, projectedFreeMargin))}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Post-Lvl</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {projectedMarginLevel ? `${projectedMarginLevel}%` : "∞"}
                    </span>
                  </div>
                </div>
              </div>

              {projectedFreeMargin < 0 ? (
                <div className="flex items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[10.5px] text-destructive">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  Exceeds free margin ({formatUsd(freeMargin)} available).
                </div>
              ) : null}

              {/* Cross-Account Hedging Pre-Trade Guardrail */}
              {hedgeWarning?.detected ? (
                <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-[10.5px] text-amber-900 dark:text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    Cross-Account Hedge Guardrail
                  </div>
                  <p className="mt-0.5 leading-snug opacity-90">{hedgeWarning.message}</p>
                </div>
              ) : null}

              {/* Own-Account Proportional Trade Copier */}
              {allowCopier && followerAccounts.length > 0 && onToggleCopier && onToggleCopierFollower ? (
                <div className="space-y-1.5 rounded-lg border border-border/80 bg-muted/25 p-2 text-[10.5px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground">Own-Account Copier</span>
                    <button
                      type="button"
                      onClick={onToggleCopier}
                      className={`rounded border px-2 py-0.5 font-mono text-[9.5px] font-semibold transition ${
                        copierEnabled
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "border-border bg-background text-muted-foreground"
                      }`}
                    >
                      {copierEnabled ? `ON (${copierFollowers.length})` : "OFF"}
                    </button>
                  </div>
                  {copierEnabled ? (
                    <div className="space-y-1 pt-0.5">
                      {followerAccounts.map((fa) => {
                        const checked = copierFollowers.includes(fa.id);
                        const scaledLots = computeProportionalCopyLots(
                          numericLots,
                          account.startingBalance,
                          fa.startingBalance,
                        );
                        return (
                          <label
                            key={fa.id}
                            className="flex cursor-pointer items-center justify-between rounded border border-border/60 bg-background px-2 py-1 text-[10px]"
                          >
                            <span className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => onToggleCopierFollower(fa.id)}
                                className="h-3 w-3 accent-primary"
                              />
                              <span className="font-mono font-medium">{fa.id}</span>
                              <span className="text-muted-foreground">
                                ({formatUsd(fa.startingBalance)})
                              </span>
                            </span>
                            <span className="font-mono font-semibold text-primary tabular-nums">
                              {scaledLots.toFixed(2)}L
                            </span>
                          </label>
                        );
                      })}
                      <p className="text-[11px] text-muted-foreground">
                        Only replicates across your own active accounts. Lot sizes scale proportionally.
                      </p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      Copy fills proportionally to your {followerAccounts.length} other active{" "}
                      {followerAccounts.length === 1 ? "account" : "accounts"}.
                    </p>
                  )}
                </div>
              ) : null}

              {exceedsMaxLots ? (
                <div className="flex items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[10.5px] text-destructive">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  Order size exceeds cap ({maxOrderLots} max {sizeUnitLabel}).
                </div>
              ) : null}

              {missingRequiredSl ? (
                <div className="flex items-center gap-1.5 rounded-md border border-amber-500/45 bg-amber-500/10 px-2 py-1.5 text-[10.5px] text-amber-800 dark:text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  A protective Stop-Loss is required by firm policy.
                </div>
              ) : null}

              <Button
                type="submit"
                disabled={isDisabled || exceedsMaxLots || missingRequiredSl}
                className={`h-9 w-full font-mono text-xs font-bold ${
                  side === "BUY"
                    ? "bg-emerald-600 text-white hover:bg-emerald-700"
                    : "bg-rose-600 text-white hover:bg-rose-700"
                }`}
              >
                {closeOnlyMode
                  ? "Close-Only Mode · Entries Disabled"
                  : effectiveOrderKind === "MARKET"
                    ? `Place ${side} ${numericLots.toFixed(2)}${unitShort} @ Market${allowCopier && copierEnabled && copierFollowers.length > 0 ? ` (+${copierFollowers.length} Copy)` : ""}`
                    : `Place ${side} ${effectiveOrderKind} ${numericLots.toFixed(2)}${unitShort} @ ${entryPrice.toFixed(dec)}`}
              </Button>
            </form>
          </div>
        </TabsContent>

        {/* DOM (DEPTH OF MARKET) TAB */}
        {allowDomLadder ? (
          <TabsContent value="dom" className="m-0 flex-1 overflow-y-auto p-2.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <Badge variant="outline" className="font-mono text-[10px]">
                {quote.symbol}
              </Badge>
              <div className="flex items-center gap-1">
                {["0.25", "0.50", "1.00", "2.00"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onChangeLots(p)}
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                      lots === p
                        ? "border-primary bg-primary/10 font-bold text-primary"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    {p}L
                  </button>
                ))}
              </div>
            </div>
            <TerminalDomLadder
              quote={quote}
              lots={numericLots}
              disabled={isDisabled || exceedsMaxLots}
              onPlaceLevelOrder={onPlaceDomOrder}
            />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
