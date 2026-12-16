"use client";

import { useMemo } from "react";
import { getSymbolDecimals } from "@pfaas/platform-core";
import type { MarketQuoteItem } from "@/lib/trader-store";
import { buildDepthOfMarket } from "./terminal-types";

export function TerminalDomLadder({
  quote,
  lots,
  disabled,
  onPlaceLevelOrder,
}: {
  quote: MarketQuoteItem;
  lots: number;
  disabled?: boolean;
  onPlaceLevelOrder: (side: "BUY" | "SELL", orderKind: "LIMIT" | "STOP", price: number) => void;
}) {
  const dec = getSymbolDecimals(quote.symbol);
  const book = useMemo(
    () => buildDepthOfMarket(quote.symbol, quote.bid, quote.ask, 6),
    [quote.ask, quote.bid, quote.symbol],
  );

  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center justify-between text-[10.5px] text-muted-foreground">
        <span>L2 Liquidity Ladder · {quote.symbol}</span>
        <span className="font-mono font-semibold text-foreground">{lots.toFixed(2)}L click</span>
      </div>

      <div className="overflow-hidden rounded-lg border border-border/80 bg-muted/15 font-mono text-[11px] tabular-nums">
        {/* Header */}
        <div className="grid grid-cols-12 border-b border-border/70 bg-muted/40 px-2 py-1 text-[9.5px] font-semibold uppercase text-muted-foreground">
          <span className="col-span-3">Bid L</span>
          <span className="col-span-6 text-center">Price</span>
          <span className="col-span-3 text-right">Ask L</span>
        </div>

        {/* Ask Side (Sell Limit / Buy Stop) */}
        <div className="divide-y divide-border/35">
          {book.asks.map((lvl) => (
            <div
              key={`ask-${lvl.price}`}
              className="relative grid grid-cols-12 items-center px-2 py-1 hover:bg-rose-500/10"
            >
              <div
                className="pointer-events-none absolute inset-y-0 right-0 bg-rose-500/12"
                style={{ width: `${Math.round(lvl.ratio * 65)}%` }}
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPlaceLevelOrder("BUY", "STOP", lvl.price)}
                title={`Place BUY STOP ${lots}L @ ${lvl.price.toFixed(dec)}`}
                className="relative z-10 col-span-3 text-left text-[10px] text-muted-foreground hover:font-bold hover:text-emerald-600 disabled:opacity-40"
              >
                +B.Stp
              </button>
              <span className="relative z-10 col-span-6 text-center font-semibold text-rose-600 dark:text-rose-400">
                {lvl.price.toFixed(dec)}
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPlaceLevelOrder("SELL", "LIMIT", lvl.price)}
                title={`Place SELL LIMIT ${lots}L @ ${lvl.price.toFixed(dec)}`}
                className="relative z-10 col-span-3 text-right font-semibold text-rose-700 hover:underline disabled:opacity-40 dark:text-rose-300"
              >
                {lvl.lots.toFixed(1)}
              </button>
            </div>
          ))}
        </div>

        {/* Live Spread Divider */}
        <div className="flex items-center justify-between border-y border-border/80 bg-muted/60 px-2.5 py-1 text-[10px]">
          <span className="text-muted-foreground">Spread</span>
          <span className="font-bold text-foreground">{quote.spreadPips} pips</span>
          <span className="text-muted-foreground">NY4 ECN</span>
        </div>

        {/* Bid Side (Buy Limit / Sell Stop) */}
        <div className="divide-y divide-border/35">
          {book.bids.map((lvl) => (
            <div
              key={`bid-${lvl.price}`}
              className="relative grid grid-cols-12 items-center px-2 py-1 hover:bg-emerald-500/10"
            >
              <div
                className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-500/12"
                style={{ width: `${Math.round(lvl.ratio * 65)}%` }}
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPlaceLevelOrder("BUY", "LIMIT", lvl.price)}
                title={`Place BUY LIMIT ${lots}L @ ${lvl.price.toFixed(dec)}`}
                className="relative z-10 col-span-3 text-left font-semibold text-emerald-700 hover:underline disabled:opacity-40 dark:text-emerald-300"
              >
                {lvl.lots.toFixed(1)}
              </button>
              <span className="relative z-10 col-span-6 text-center font-semibold text-emerald-600 dark:text-emerald-400">
                {lvl.price.toFixed(dec)}
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPlaceLevelOrder("SELL", "STOP", lvl.price)}
                title={`Place SELL STOP ${lots}L @ ${lvl.price.toFixed(dec)}`}
                className="relative z-10 col-span-3 text-right text-[10px] text-muted-foreground hover:font-bold hover:text-rose-600 disabled:opacity-40"
              >
                +S.Stp
              </button>
            </div>
          ))}
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-muted-foreground">
        Click any <strong className="text-emerald-600 dark:text-emerald-400">Bid size</strong> for Buy Limit,{" "}
        <strong className="text-rose-600 dark:text-rose-400">Ask size</strong> for Sell Limit, or opposite side for Stop Breakout orders.
      </p>
    </div>
  );
}
