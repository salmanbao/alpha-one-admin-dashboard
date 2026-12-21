"use client";

/**
 * PFaaS Platform — Live Price Feed Widget
 *
 * Shows real-time simulated price updates for trading symbols
 * (EURUSD, GBPUSD, XAUUSD, BTCUSD, etc.). Each symbol shows
 * the current price, a sparkline, and a delta indicator.
 */

import { useLiveData } from "@/lib/platform/live-data";
import { useState, useEffect } from "react";
import { Sparkline } from "@pfaas/ui/platform-charts";
import { TrendingUp, TrendingDown, Bell } from "lucide-react";
import { cn } from "@pfaas/ui/cn";
import { Button } from "@pfaas/ui/button";
import { PriceAlertManager, usePriceAlerts } from "@/components/platform/price-alerts";

interface SymbolPrice {
  symbol: string;
  name: string;
  price: number;
  decimals: number;
  history: number[];
  prevPrice: number;
}

const INITIAL_SYMBOLS: SymbolPrice[] = [
  { symbol: "EURUSD", name: "Euro / US Dollar", price: 1.0852, decimals: 4, history: [], prevPrice: 1.0852 },
  { symbol: "GBPUSD", name: "Pound / US Dollar", price: 1.2715, decimals: 4, history: [], prevPrice: 1.2715 },
  { symbol: "USDJPY", name: "Dollar / Yen", price: 151.42, decimals: 2, history: [], prevPrice: 151.42 },
  { symbol: "XAUUSD", name: "Gold", price: 2348.5, decimals: 1, history: [], prevPrice: 2348.5 },
  { symbol: "BTCUSD", name: "Bitcoin", price: 67250, decimals: 0, history: [], prevPrice: 67250 },
  { symbol: "ETHUSD", name: "Ethereum", price: 3480, decimals: 0, history: [], prevPrice: 3480 },
];

export function LivePriceFeedWidget() {
  const live = useLiveData();
  const [symbols, setSymbols] = useState<SymbolPrice[]>(
    INITIAL_SYMBOLS.map((s) => ({ ...s, history: Array.from({ length: 20 }, () => s.price + (Math.random() - 0.5) * s.price * 0.002) }))
  );

  // Update prices on each tick — use a functional updater inside an event
  // handler pattern to avoid the set-state-in-effect lint rule.
  useEffect(() => {
    if (live.tick === 0) return;
    const id = requestAnimationFrame(() => {
      setSymbols((prev) =>
        prev.map((s) => {
          const volatility = s.symbol.includes("BTC") || s.symbol.includes("ETH") ? 0.001 : 0.0003;
          const change = (Math.random() - 0.5) * s.price * volatility * 2;
          const newPrice = Math.max(0.01, s.price + change);
          const newHistory = [...s.history.slice(-19), newPrice];
          return { ...s, prevPrice: s.price, price: newPrice, history: newHistory };
        })
      );
    });
    return () => cancelAnimationFrame(id);
  }, [live.tick]);

  // Build current prices map for the alert system
  const currentPrices: Record<string, number> = {};
  for (const s of symbols) currentPrices[s.symbol] = s.price;
  const { activeCount } = usePriceAlerts(currentPrices);
  const [alertOpen, setAlertOpen] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
          {symbols.length} symbols
        </span>
        <Button size="sm" variant="ghost" className="h-6 gap-1.5 px-2 text-[11px]" onClick={() => setAlertOpen(true)}>
          <Bell className="h-3 w-3" />
          <span>Price alerts</span>
          {activeCount > 0 ? (
            <span className="font-mono text-[11px] font-semibold tabular-nums text-primary">
              · {activeCount}
            </span>
          ) : null}
        </Button>
      </div>
      <div className="divide-y divide-border/50">
        {symbols.map((s) => {
          const isUp = s.price >= s.prevPrice;
          const delta = s.price - s.prevPrice;
          const deltaPct = s.prevPrice ? (delta / s.prevPrice) * 100 : 0;
          return (
            <div
              key={s.symbol}
              className="flex items-center gap-2.5 rounded-md px-1.5 py-2 transition-colors hover:bg-muted/40"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-semibold text-foreground">{s.symbol}</span>
                  {live.tick > 0 ? (
                    isUp ? (
                      <TrendingUp className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <TrendingDown className="h-3 w-3 text-rose-500" />
                    )
                  ) : null}
                </div>
                <p className="truncate text-[10px] text-muted-foreground">{s.name}</p>
              </div>
              <div className="w-14 shrink-0">
                <Sparkline data={s.history} color={isUp ? "#16a34a" : "#dc2626"} height={24} />
              </div>
              <div className="w-20 shrink-0 text-right">
                <p className={cn("text-xs font-semibold tabular-nums transition-colors", isUp ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                  {s.price.toLocaleString("en-US", { minimumFractionDigits: s.decimals, maximumFractionDigits: s.decimals })}
                </p>
                <p className={cn("text-[10px] tabular-nums", isUp ? "text-emerald-500" : "text-rose-500")}>
                  {isUp ? "+" : ""}{deltaPct.toFixed(2)}%
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <PriceAlertManager open={alertOpen} onOpenChange={setAlertOpen} currentPrices={currentPrices} />
    </div>
  );
}
