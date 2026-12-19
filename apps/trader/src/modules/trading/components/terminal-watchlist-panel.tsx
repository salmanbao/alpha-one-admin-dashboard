"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  FileSpreadsheet,
  Search,
  Star,
  TrendingUp,
} from "lucide-react";
import { getSymbolDecimals, getSymbolPipStep } from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ECONOMIC_CALENDAR_EVENTS,
  type MarketQuoteItem,
  type OpenPosition,
} from "@/lib/trader-store";
import { classifyMarketAsset, type MarketAssetClass } from "@/lib/trader-flow-helpers";
import { splitDealerQuote } from "./terminal-types";

type WatchlistFilter = "ALL" | "FAV" | MarketAssetClass;

export function TerminalWatchlistPanel({
  quotes,
  activeSymbol,
  leverage,
  openPositions,
  favorites,
  onToggleFavorite,
  onSelectSymbol,
  onQuickTrade,
}: {
  quotes: MarketQuoteItem[];
  activeSymbol: string;
  leverage: number;
  openPositions: OpenPosition[];
  favorites: string[];
  onToggleFavorite: (symbol: string) => void;
  onSelectSymbol: (symbol: string) => void;
  onQuickTrade: (symbol: string, side: "BUY" | "SELL") => void;
}) {
  const [filter, setFilter] = useState<WatchlistFilter>("ALL");
  const [query, setQuery] = useState("");
  const [quoteTracker, setQuoteTracker] = useState<{
    bids: Record<string, number>;
    flash: Record<string, "up" | "down">;
  }>(() => ({
    bids: Object.fromEntries(quotes.map((q) => [q.symbol, q.bid])),
    flash: {},
  }));

  // Detect per-symbol tick direction during render (avoids synchronous setState in effect)
  let bidsChanged = false;
  const nextFlash: Record<string, "up" | "down"> = {};
  for (const q of quotes) {
    const prev = quoteTracker.bids[q.symbol];
    if (typeof prev === "number" && prev !== q.bid) {
      nextFlash[q.symbol] = q.bid > prev ? "up" : "down";
      bidsChanged = true;
    }
  }
  if (bidsChanged) {
    setQuoteTracker({
      bids: Object.fromEntries(quotes.map((q) => [q.symbol, q.bid])),
      flash: nextFlash,
    });
  }

  const flashDir = quoteTracker.flash;
  const hasFlash = Object.keys(flashDir).length > 0;
  useEffect(() => {
    if (!hasFlash) return;
    const timer = window.setTimeout(() => {
      setQuoteTracker((curr) => ({ ...curr, flash: {} }));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [hasFlash, quoteTracker.bids]);

  const filteredQuotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quotes.filter((item) => {
      if (filter === "FAV" && !favorites.includes(item.symbol)) return false;
      if (filter !== "ALL" && filter !== "FAV" && classifyMarketAsset(item.symbol) !== filter) {
        return false;
      }
      if (q) {
        const hay = `${item.symbol} ${item.session} ${classifyMarketAsset(item.symbol)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [favorites, filter, query, quotes]);

  const activeQuote = quotes.find((q) => q.symbol === activeSymbol) ?? quotes[0];
  const activeDec = getSymbolDecimals(activeQuote.symbol);
  const activePip = getSymbolPipStep(activeQuote.symbol);
  const oneLotMargin = Number((activeQuote.contractSizeUsd / Math.max(1, leverage)).toFixed(2));

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/90 bg-card shadow-xs">
      <Tabs defaultValue="markets" className="flex h-full flex-col">
        <div className="border-b border-border/80 bg-muted/30 px-2 pt-1.5">
          <TabsList className="grid h-8 w-full grid-cols-3 bg-transparent p-0">
            <TabsTrigger
              value="markets"
              className="h-7 gap-1 rounded-b-none border-b-2 border-transparent text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              <TrendingUp className="h-3 w-3" />
              Markets
            </TabsTrigger>
            <TabsTrigger
              value="specs"
              className="h-7 gap-1 rounded-b-none border-b-2 border-transparent text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              <FileSpreadsheet className="h-3 w-3" />
              Specs
            </TabsTrigger>
            <TabsTrigger
              value="news"
              className="h-7 gap-1 rounded-b-none border-b-2 border-transparent text-[11px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              <CalendarClock className="h-3 w-3" />
              News
            </TabsTrigger>
          </TabsList>
        </div>

        {/* MARKETS TAB */}
        <TabsContent value="markets" className="m-0 flex flex-1 flex-col overflow-hidden">
          <div className="space-y-2 border-b border-border/70 p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                aria-label="Search watchlist symbols"
                placeholder="Search symbol (XAU, EUR, NAS)..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-7 pl-7 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "FAV", label: "★" },
                  { id: "FX", label: "FX" },
                  { id: "Metals", label: "Metals" },
                  { id: "Indices", label: "Indices" },
                  { id: "Energies", label: "Energy" },
                  { id: "Futures", label: "Futures" },
                  { id: "Equities", label: "Stocks" },
                  { id: "Options", label: "Options" },
                  { id: "Crypto", label: "Crypto" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-readonly-allow="true"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                    filter === tab.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Column Header */}
          <div className="grid grid-cols-12 border-b border-border/60 bg-muted/20 px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            <span className="col-span-5">Symbol</span>
            <span className="col-span-3 text-right">Bid</span>
            <span className="col-span-4 text-right">Ask / Spd</span>
          </div>

          <div className="flex-1 divide-y divide-border/50 overflow-y-auto">
            {filteredQuotes.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No matching instruments.
              </p>
            ) : (
              filteredQuotes.map((q) => {
                const isSelected = q.symbol === activeSymbol;
                const isFav = favorites.includes(q.symbol);
                const posCount = openPositions.filter((p) => p.symbol === q.symbol).length;
                const flash = flashDir[q.symbol];
                const bidParts = splitDealerQuote(q.bid, q.symbol);
                const askParts = splitDealerQuote(q.ask, q.symbol);
                return (
                  <div
                    key={q.symbol}
                    onClick={() => onSelectSymbol(q.symbol)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectSymbol(q.symbol);
                      }
                    }}
                    className={`group grid cursor-pointer grid-cols-12 items-center gap-1 px-2 py-2 text-xs transition ${
                      isSelected
                        ? "border-l-2 border-l-primary bg-primary/[0.08]"
                        : "hover:bg-muted/40"
                    } ${
                      flash === "up"
                        ? "bg-emerald-500/10"
                        : flash === "down"
                          ? "bg-rose-500/10"
                          : ""
                    }`}
                  >
                    <div className="col-span-5 flex min-w-0 items-center gap-1.5">
                      <button
                        type="button"
                        data-readonly-allow="true"
                        aria-label={`Toggle favorite ${q.symbol}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(q.symbol);
                        }}
                        className="shrink-0 text-muted-foreground/60 hover:text-amber-500"
                      >
                        <Star
                          className={`h-3 w-3 ${
                            isFav ? "fill-amber-400 text-amber-500" : ""
                          }`}
                        />
                      </button>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="truncate font-mono text-[11px] font-bold text-foreground">
                            {q.symbol}
                          </span>
                          {posCount > 0 ? (
                            <span
                              title={`${posCount} open ${posCount === 1 ? "position" : "positions"}`}
                              className="inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-sky-600 px-1 font-mono text-[8.5px] font-bold text-white"
                            >
                              {posCount}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1 text-[9.5px]">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              q.sessionOpen ? "bg-emerald-500" : "bg-muted-foreground/40"
                            }`}
                          />
                          <span
                            className={`font-mono tabular-nums ${
                              q.changePct >= 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {q.changePct >= 0 ? "+" : ""}
                            {q.changePct.toFixed(2)}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickTrade(q.symbol, "SELL");
                      }}
                      title={`Sell ${q.symbol} @ ${q.bid}`}
                      className={`col-span-3 rounded px-1 py-0.5 text-right font-mono text-[10.5px] tabular-nums transition hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 ${
                        flash === "down"
                          ? "font-bold text-rose-600 dark:text-rose-400"
                          : "text-foreground"
                      }`}
                    >
                      {bidParts.prefix}
                      <strong className="font-bold">{bidParts.big}</strong>
                      <span className="text-[9px] opacity-75">{bidParts.tail}</span>
                    </button>

                    <div className="col-span-4 flex flex-col items-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickTrade(q.symbol, "BUY");
                        }}
                        title={`Buy ${q.symbol} @ ${q.ask}`}
                        className={`rounded px-1 py-0.5 text-right font-mono text-[10.5px] tabular-nums transition hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 ${
                          flash === "up"
                            ? "font-bold text-emerald-600 dark:text-emerald-400"
                            : "text-foreground"
                        }`}
                      >
                        {askParts.prefix}
                        <strong className="font-bold">{askParts.big}</strong>
                        <span className="text-[9px] opacity-75">{askParts.tail}</span>
                      </button>
                      <span className="pr-1 font-mono text-[9px] text-muted-foreground tabular-nums">
                        {q.spreadPips}p
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </TabsContent>

        {/* CONTRACT SPECIFICATIONS TAB */}
        <TabsContent value="specs" className="m-0 flex-1 overflow-y-auto p-3 text-xs">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="font-mono text-sm font-bold text-foreground">
                {activeQuote.symbol}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {classifyMarketAsset(activeQuote.symbol)} · {activeQuote.session}
              </div>
            </div>
            <Badge
              variant={activeQuote.sessionOpen ? "secondary" : "outline"}
              className={
                activeQuote.sessionOpen
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : ""
              }
            >
              {activeQuote.sessionOpen ? "Market Open" : "Session Closed"}
            </Badge>
          </div>

          <div className="divide-y divide-border/60 rounded-lg border border-border/80 bg-muted/20">
            {[
              { k: "Contract Size", v: `$${activeQuote.contractSizeUsd.toLocaleString()}` },
              { k: "Price Precision", v: `${activeDec} decimals (pip ${activePip})` },
              { k: "Pip Value (1.00L)", v: `$${activeQuote.pipValuePerLot.toFixed(2)} / pip` },
              { k: "Typical Spread", v: `${activeQuote.spreadPips} pips (Raw ECN)` },
              { k: "Commission", v: "$7.00 / standard lot RT" },
              { k: "Account Leverage", v: `1:${leverage}` },
              { k: "Margin Req (1.00L)", v: `$${oneLotMargin.toLocaleString()}` },
              { k: "Min / Max / Step", v: "0.01 / 50.00 / 0.01 lots" },
              {
                k: "Swap Long / Short",
                v: `${activeQuote.swapLong >= 0 ? "+" : ""}${activeQuote.swapLong} / ${
                  activeQuote.swapShort >= 0 ? "+" : ""
                }${activeQuote.swapShort} pts`,
              },
              { k: "Triple Swap Day", v: "Wednesday 21:00 UTC" },
              { k: "Trading Window", v: activeQuote.sessionWindow },
              { k: "Execution Venue", v: "NY4 Equinix LP Bridge" },
            ].map((row) => (
              <div key={row.k} className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px]">
                <span className="text-muted-foreground">{row.k}</span>
                <span className="font-mono font-medium text-foreground tabular-nums">{row.v}</span>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* COMPACT ECONOMIC NEWS TAB */}
        <TabsContent value="news" className="m-0 flex-1 space-y-2 overflow-y-auto p-2.5 text-xs">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-semibold text-foreground">
              Upcoming Macro Releases
            </span>
            <Link href="/economic-calendar" className="text-[10px] font-medium text-primary hover:underline">
              Full Calendar →
            </Link>
          </div>
          {ECONOMIC_CALENDAR_EVENTS.map((ev) => {
            const isBlackout = ev.impact === "high" && ev.minutesUntil <= 5;
            return (
              <div
                key={ev.id}
                className={`space-y-1 rounded-lg border p-2.5 ${
                  isBlackout
                    ? "border-amber-500/50 bg-amber-500/10"
                    : "border-border/70 bg-muted/20"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <Badge
                      variant={ev.impact === "high" ? "destructive" : "outline"}
                      className="h-4 px-1 font-mono text-[9px] uppercase"
                    >
                      {ev.currency}
                    </Badge>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {ev.minutesUntil < 60
                        ? `in ${ev.minutesUntil}m`
                        : `in ${Math.round(ev.minutesUntil / 60)}h`}
                    </span>
                  </div>
                  {isBlackout ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[9.5px] font-bold text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="h-3 w-3" />
                      ±5m LOCK
                    </span>
                  ) : null}
                </div>
                <div className="font-medium leading-snug text-foreground">{ev.title}</div>
                <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                  <span>Fcst: {ev.forecast}</span>
                  <span>Prev: {ev.previous}</span>
                </div>
              </div>
            );
          })}
        </TabsContent>
      </Tabs>
    </div>
  );
}
