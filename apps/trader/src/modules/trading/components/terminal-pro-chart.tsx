"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BellPlus,
  Crosshair,
  GitCommitHorizontal,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Zap,
} from "lucide-react";
import { computePositionMetrics, getSymbolDecimals, getSymbolPipStep } from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatUsd } from "@/components/trader/shared";
import type {
  MarketQuoteItem,
  OpenPosition,
  PendingOrder,
  PriceAlertItem,
} from "@/lib/trader-store";
import {
  ALL_TIMEFRAMES,
  TIMEFRAME_SECONDS,
  computeBollinger,
  computeEma,
  computeHeikinAshi,
  computeRsi,
  computeVwap,
  formatBarTimeLabel,
  formatUtcCountdown,
  generateHistoricalBars,
  splitDealerQuote,
  type ChartDisplayStyle,
  type ChartDrawing,
  type DrawingTool,
  type OhlcBar,
  type TerminalTimeframe,
} from "./terminal-types";

type DragTarget =
  | { kind: "ticket"; line: "entry" | "sl" | "tp" }
  | { kind: "position"; positionId: string; line: "sl" | "tp" }
  | { kind: "pending"; orderId: string }
  | { kind: "pan"; startX: number; startOffset: number };

const FIB_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

export function TerminalProChart({
  quote,
  side,
  lots,
  orderKind,
  entryOverride,
  stopLoss,
  takeProfit,
  timeframe,
  openPositions,
  pendingOrders,
  priceAlerts,
  accountDisabled,
  showQuickTrade,
  onToggleQuickTrade,
  onTimeframeChange,
  onDragTicketLevel,
  onModifyPositionLevels,
  onQuickClosePosition,
  onModifyPendingTrigger,
  onCreateAlertAtPrice,
  onRemoveAlert,
  onQuickExecute,
  onLotsChange,
  allowIndicators = true,
  allowDrawingTools = true,
  allowChartTrading = true,
  allowOneClick = true,
  allowPriceAlerts = true,
}: {
  quote: MarketQuoteItem;
  side: "BUY" | "SELL";
  lots: string;
  orderKind: "MARKET" | "LIMIT" | "STOP";
  entryOverride?: number;
  stopLoss: number;
  takeProfit: number;
  timeframe: TerminalTimeframe;
  openPositions: OpenPosition[];
  pendingOrders: PendingOrder[];
  priceAlerts: PriceAlertItem[];
  accountDisabled?: boolean;
  showQuickTrade: boolean;
  onToggleQuickTrade: () => void;
  onTimeframeChange: (tf: TerminalTimeframe) => void;
  onDragTicketLevel: (line: "entry" | "sl" | "tp", nextPrice: number) => void;
  onModifyPositionLevels: (positionId: string, sl: number, tp: number) => void;
  onQuickClosePosition: (positionId: string) => void;
  onModifyPendingTrigger: (orderId: string, triggerPrice: number) => void;
  onCreateAlertAtPrice: (symbol: string, condition: "above" | "below", price: number) => void;
  onRemoveAlert: (alertId: string) => void;
  onQuickExecute: (execSide: "BUY" | "SELL") => void;
  onLotsChange: (nextLots: string) => void;
  allowIndicators?: boolean;
  allowDrawingTools?: boolean;
  allowChartTrading?: boolean;
  allowOneClick?: boolean;
  allowPriceAlerts?: boolean;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const symbol = quote.symbol;
  const bid = quote.bid;
  const ask = quote.ask;
  const mid = (bid + ask) / 2;
  const dec = getSymbolDecimals(symbol);
  const pip = getSymbolPipStep(symbol);
  const entry = entryOverride && entryOverride > 0 ? entryOverride : side === "BUY" ? ask : bid;

  // Chart display & indicator toggles
  const [chartStyle, setChartStyle] = useState<ChartDisplayStyle>("candles");
  const [showEma20, setShowEma20] = useState(true);
  const [showEma50, setShowEma50] = useState(true);
  const [showVwap, setShowVwap] = useState(false);
  const [showBb, setShowBb] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showRsi, setShowRsi] = useState(true);
  const [showPdhPdl, setShowPdhPdl] = useState(true);
  const [showTicketLines, setShowTicketLines] = useState(true);

  // Viewport zoom & pan
  const [visibleCount, setVisibleCount] = useState(56);
  const [panOffset, setPanOffset] = useState(0); // 0 = pinned to live right edge

  // Interactive tools & drawings
  const [tool, setTool] = useState<DrawingTool>("crosshair");
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [draftAnchor, setDraftAnchor] = useState<{ index: number; price: number } | null>(null);

  // Pointer crosshair & drag state
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [barCountdownSec, setBarCountdownSec] = useState<number>(42);

  // Maintain live accumulating bars per symbol:timeframe (adjust state during render on symbol/tf/tick change)
  const seriesKey = `${symbol}:${timeframe}`;
  const [seriesState, setSeriesState] = useState<{
    key: string;
    bars: OhlcBar[];
    lastTickPrice: number;
  }>(() => ({
    key: seriesKey,
    bars: generateHistoricalBars(symbol, timeframe, mid, 110),
    lastTickPrice: mid,
  }));

  if (seriesState.key !== seriesKey) {
    setSeriesState({
      key: seriesKey,
      bars: generateHistoricalBars(symbol, timeframe, mid, 110),
      lastTickPrice: mid,
    });
  } else if (seriesState.lastTickPrice !== mid && seriesState.bars.length > 0) {
    const last = seriesState.bars[seriesState.bars.length - 1];
    const nextLast: OhlcBar = {
      ...last,
      c: mid,
      h: Math.max(last.h, ask),
      l: Math.min(last.l, bid),
      v:
        last.v +
        14 +
        Math.round((Math.abs(mid - seriesState.lastTickPrice) / Math.max(pip, 0.0001)) * 4),
    };
    setSeriesState({
      key: seriesKey,
      bars: [...seriesState.bars.slice(0, -1), nextLast],
      lastTickPrice: mid,
    });
  }

  const liveBars = seriesState.bars;

  // Candle countdown timer (ticks every 1s)
  useEffect(() => {
    const tfSec = TIMEFRAME_SECONDS[timeframe];
    const updateClock = () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const rem = tfSec - (nowSec % tfSec);
      setBarCountdownSec(rem);
    };
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, [timeframe]);

  // Keyboard Escape cancels drawing tool
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTool("crosshair");
        setDraftAnchor(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Effective governance-gated chart display flags
  const effectiveChartStyle: ChartDisplayStyle = allowIndicators ? chartStyle : "candles";
  const effectiveShowEma20 = allowIndicators && showEma20;
  const effectiveShowEma50 = allowIndicators && showEma50;
  const effectiveShowVwap = allowIndicators && showVwap;
  const effectiveShowBb = allowIndicators && showBb;
  const effectiveShowVolume = allowIndicators && showVolume;
  const effectiveShowRsi = allowIndicators && showRsi;
  const effectiveShowPdhPdl = allowIndicators && showPdhPdl;
  const effectiveShowQuickTrade = allowOneClick && showQuickTrade;
  const effectiveTool: DrawingTool =
    tool === "crosshair"
      ? "crosshair"
      : tool === "alert"
        ? allowPriceAlerts
          ? "alert"
          : "crosshair"
        : allowDrawingTools
          ? tool
          : "crosshair";

  const displayBars = useMemo(
    () => (effectiveChartStyle === "heikin-ashi" ? computeHeikinAshi(liveBars) : liveBars),
    [effectiveChartStyle, liveBars],
  );

  const closes = useMemo(() => displayBars.map((b) => b.c), [displayBars]);
  const ema20All = useMemo(() => computeEma(closes, 20), [closes]);
  const ema50All = useMemo(() => computeEma(closes, 50), [closes]);
  const bbAll = useMemo(() => computeBollinger(closes, 20, 2), [closes]);
  const rsiAll = useMemo(() => computeRsi(closes, 14), [closes]);
  const vwapAll = useMemo(() => computeVwap(displayBars), [displayBars]);

  // Slice visible window with pan offset
  const totalBars = displayBars.length;
  const clampedCount = Math.max(20, Math.min(totalBars, visibleCount));
  const maxPan = Math.max(0, totalBars - clampedCount);
  const clampedPan = Math.max(0, Math.min(maxPan, panOffset));
  const endIdx = totalBars - clampedPan;
  const startIdx = Math.max(0, endIdx - clampedCount);

  const visibleBars = displayBars.slice(startIdx, endIdx);
  const visibleEma20 = ema20All.slice(startIdx, endIdx);
  const visibleEma50 = ema50All.slice(startIdx, endIdx);
  const visibleVwap = vwapAll.slice(startIdx, endIdx);
  const visibleBbUpper = bbAll.upper.slice(startIdx, endIdx);
  const visibleBbLower = bbAll.lower.slice(startIdx, endIdx);
  const visibleRsi = rsiAll.slice(startIdx, endIdx);

  const symbolPositions = useMemo(
    () => openPositions.filter((p) => p.symbol === symbol),
    [openPositions, symbol],
  );
  const symbolPending = useMemo(
    () => pendingOrders.filter((o) => o.symbol === symbol),
    [pendingOrders, symbol],
  );
  const symbolAlerts = useMemo(
    () => priceAlerts.filter((a) => a.symbol === symbol && a.active),
    [priceAlerts, symbol],
  );
  const symbolDrawings = useMemo(
    () => drawings.filter((d) => d.symbol === symbol),
    [drawings, symbol],
  );

  // Previous Day High / Low (computed from earlier half of historical bars)
  const pdh = useMemo(() => {
    const slice = liveBars.slice(0, Math.max(10, Math.floor(liveBars.length * 0.6)));
    return slice.reduce((m, b) => Math.max(m, b.h), slice[0]?.h ?? ask);
  }, [ask, liveBars]);
  const pdl = useMemo(() => {
    const slice = liveBars.slice(0, Math.max(10, Math.floor(liveBars.length * 0.6)));
    return slice.reduce((m, b) => Math.min(m, b.l), slice[0]?.l ?? bid);
  }, [bid, liveBars]);

  // SVG Layout geometry
  const W = 960;
  const H = effectiveShowRsi ? 510 : 420;
  const plotLeft = 10;
  const plotRight = 872; // right axis occupies 872..960
  const plotWidth = plotRight - plotLeft;
  const priceTop = 18;
  const priceBottom = effectiveShowRsi ? 364 : 386;
  const priceHeight = priceBottom - priceTop;
  const rsiTop = 382;
  const rsiBottom = 478;
  const rsiHeight = rsiBottom - rsiTop;
  const xAxisY = H - 22;

  // Price range calculation
  const levelPrices: number[] = [
    ...visibleBars.flatMap((b) => [b.h, b.l]),
    bid,
    ask,
    ...(showTicketLines
      ? [
          entry,
          ...(stopLoss > 0 ? [stopLoss] : []),
          ...(takeProfit > 0 ? [takeProfit] : []),
        ]
      : []),
    ...symbolPositions.flatMap((p) => [
      p.openPrice,
      ...(p.stopLoss > 0 ? [p.stopLoss] : []),
      ...(p.takeProfit > 0 ? [p.takeProfit] : []),
    ]),
    ...symbolPending.map((o) => o.triggerPrice),
    ...symbolAlerts.map((a) => a.targetPrice),
  ];
  const rawMin = Math.min(...levelPrices);
  const rawMax = Math.max(...levelPrices);
  const pad = Math.max(pip * 4, (rawMax - rawMin) * 0.09);
  const minP = rawMin - pad;
  const maxP = rawMax + pad;
  const span = Math.max(pip * 8, maxP - minP);

  const yOfPrice = (p: number) => priceBottom - ((p - minP) / span) * priceHeight;
  const priceFromY = (y: number) => {
    const clamped = Math.max(priceTop, Math.min(priceBottom, y));
    const ratio = (priceBottom - clamped) / priceHeight;
    return Number((minP + ratio * span).toFixed(dec));
  };

  // Reserve 4 empty future bar slots on right when pinned to live edge
  const rightPaddingSlots = clampedPan === 0 ? 4 : 1;
  const slotCount = Math.max(10, visibleBars.length + rightPaddingSlots);
  const slotWidth = plotWidth / slotCount;
  const xOfLocalIdx = (localIdx: number) => plotLeft + (localIdx + 0.5) * slotWidth;
  const xOfGlobalIdx = (globalIdx: number) => xOfLocalIdx(globalIdx - startIdx);
  const globalIdxFromX = (x: number) => {
    const local = Math.round((x - plotLeft) / slotWidth - 0.5);
    return Math.max(0, Math.min(totalBars + 4, startIdx + local));
  };

  const candleWidth = Math.max(2.5, Math.min(14, slotWidth * 0.64));
  const maxVol = Math.max(1, ...visibleBars.map((b) => b.v));

  const yOfRsi = (r: number) => rsiBottom - (Math.max(0, Math.min(100, r)) / 100) * rsiHeight;

  const toPolyline = (vals: number[], yFn: (v: number) => number) =>
    vals.map((v, idx) => `${xOfLocalIdx(idx).toFixed(1)},${yFn(v).toFixed(1)}`).join(" ");

  // Ticket preview metrics for chart line badges
  const numericLots = Math.max(0.01, Number(lots) || 0.1);
  const ticketMetrics = useMemo(
    () =>
      computePositionMetrics({
        symbol,
        side,
        lots: numericLots,
        entryPrice: entry,
        currentPrice: entry,
        stopLoss,
        takeProfit,
        pipValuePerLot: quote.pipValuePerLot,
        contractSizeUsd: quote.contractSizeUsd,
      }),
    [entry, numericLots, quote.contractSizeUsd, quote.pipValuePerLot, side, stopLoss, symbol, takeProfit],
  );

  // Horizontal price grid ticks (6 nice steps)
  const priceTicks = useMemo(() => {
    const count = 6;
    const out: number[] = [];
    for (let i = 0; i <= count; i += 1) {
      out.push(minP + (span * i) / count);
    }
    return out;
  }, [minP, span]);

  // X-axis time ticks (~7 labels)
  const xTickStep = Math.max(1, Math.floor(visibleBars.length / 7));
  const xTicks: Array<{ idx: number; label: string }> = [];
  for (let i = 0; i < visibleBars.length; i += xTickStep) {
    xTicks.push({ idx: i, label: formatBarTimeLabel(visibleBars[i].ts, timeframe) });
  }

  // Convert client pointer -> SVG coords
  const clientToSvg = (e: React.PointerEvent<SVGSVGElement> | React.WheelEvent<SVGSVGElement>) => {
    if (!svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToSvg(e);
    if (!pt || pt.x < plotLeft || pt.x > plotRight || pt.y < priceTop || pt.y > priceBottom) {
      return;
    }
    const clickedPrice = priceFromY(pt.y);
    const clickedIdx = globalIdxFromX(pt.x);

    if (effectiveTool === "alert" && allowPriceAlerts) {
      const cond: "above" | "below" = clickedPrice >= mid ? "above" : "below";
      onCreateAlertAtPrice(symbol, cond, clickedPrice);
      setTool("crosshair");
      return;
    }
    if (effectiveTool === "hline" && allowDrawingTools) {
      setDrawings((prev) => [
        ...prev,
        {
          id: `DRW-${Date.now().toString(36)}`,
          symbol,
          kind: "hline",
          p1: { index: clickedIdx, price: clickedPrice },
          label: `S/R ${clickedPrice.toFixed(dec)}`,
        },
      ]);
      setTool("crosshair");
      return;
    }
    if (
      (effectiveTool === "trendline" || effectiveTool === "fib" || effectiveTool === "ruler") &&
      allowDrawingTools
    ) {
      if (!draftAnchor) {
        setDraftAnchor({ index: clickedIdx, price: clickedPrice });
      } else {
        setDrawings((prev) => [
          ...prev,
          {
            id: `DRW-${Date.now().toString(36)}`,
            symbol,
            kind: effectiveTool,
            p1: draftAnchor,
            p2: { index: clickedIdx, price: clickedPrice },
          },
        ]);
        setDraftAnchor(null);
        setTool("crosshair");
      }
      return;
    }

    // Default crosshair mode -> start panning on empty canvas drag
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragTarget({ kind: "pan", startX: pt.x, startOffset: clampedPan });
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToSvg(e);
    if (!pt) return;
    setHoverPos(pt);

    if (!dragTarget) return;

    if (dragTarget.kind === "pan") {
      const dx = pt.x - dragTarget.startX;
      const barShift = Math.round(dx / Math.max(4, slotWidth));
      setPanOffset(Math.max(0, Math.min(maxPan, dragTarget.startOffset + barShift)));
      return;
    }

    if (!allowChartTrading) return;

    const nextPrice = priceFromY(pt.y);
    if (dragTarget.kind === "ticket") {
      onDragTicketLevel(dragTarget.line, nextPrice);
    } else if (dragTarget.kind === "position") {
      const pos = symbolPositions.find((p) => p.id === dragTarget.positionId);
      if (pos) {
        onModifyPositionLevels(
          pos.id,
          dragTarget.line === "sl" ? nextPrice : pos.stopLoss,
          dragTarget.line === "tp" ? nextPrice : pos.takeProfit,
        );
      }
    } else if (dragTarget.kind === "pending") {
      onModifyPendingTrigger(dragTarget.orderId, nextPrice);
    }
  };

  const handleSvgPointerUp = () => {
    if (dragTarget) setDragTarget(null);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (Math.abs(e.deltaY) < 2) return;
    setVisibleCount((curr) => {
      const delta = e.deltaY > 0 ? 6 : -6;
      return Math.max(20, Math.min(totalBars, curr + delta));
    });
  };

  // Determine hovered bar for OHLCV legend strip
  const hoveredLocalIdx =
    !hoverPos || hoverPos.x < plotLeft || hoverPos.x > plotRight
      ? Math.max(0, visibleBars.length - 1)
      : Math.max(
          0,
          Math.min(visibleBars.length - 1, Math.round((hoverPos.x - plotLeft) / slotWidth - 0.5)),
        );

  const activeBar = visibleBars[hoveredLocalIdx] ?? visibleBars[visibleBars.length - 1];
  const activeBarDelta = activeBar ? activeBar.c - activeBar.o : 0;
  const activeBarPct = activeBar && activeBar.o > 0 ? (activeBarDelta / activeBar.o) * 100 : 0;
  const activeRsi = visibleRsi[hoveredLocalIdx] ?? 50;
  const activeEma20Val = visibleEma20[hoveredLocalIdx] ?? mid;
  const activeEma50Val = visibleEma50[hoveredLocalIdx] ?? mid;

  const bidParts = splitDealerQuote(bid, symbol);
  const askParts = splitDealerQuote(ask, symbol);

  const areaPath =
    visibleBars.length === 0
      ? ""
      : `M ${xOfLocalIdx(0).toFixed(1)},${priceBottom} L ${visibleBars
          .map((b, i) => `${xOfLocalIdx(i).toFixed(1)},${yOfPrice(b.c).toFixed(1)}`)
          .join(" L ")} L ${xOfLocalIdx(visibleBars.length - 1).toFixed(1)},${priceBottom} Z`;

  return (
    <div className="flex h-full min-h-[430px] flex-col overflow-hidden rounded-xl border border-border/90 bg-card shadow-xs">
      {/* Top Chart Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-muted/30 px-2.5 py-1.5">
        {/* Left: Symbol + Timeframes + Style */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1.5 pr-1">
            <span className="font-mono text-xs font-bold tracking-tight text-foreground">
              {symbol}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                quote.changePct >= 0
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-destructive/15 text-destructive"
              }`}
            >
              {quote.changePct >= 0 ? "+" : ""}
              {quote.changePct.toFixed(2)}%
            </span>
          </div>

          <span className="hidden h-4 w-px bg-border sm:inline-block" />

          {/* Timeframe Bar */}
          <div className="inline-flex items-center gap-0.5 rounded-md border border-border/80 bg-background/80 p-0.5">
            {ALL_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                data-readonly-allow="true"
                onClick={() => {
                  onTimeframeChange(tf);
                  setPanOffset(0);
                }}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                  timeframe === tf
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Chart Style */}
          {allowIndicators ? (
            <div className="hidden items-center gap-0.5 rounded-md border border-border/80 bg-background/80 p-0.5 xl:inline-flex">
              {(
                [
                  { id: "candles", label: "Candles" },
                  { id: "hollow", label: "Hollow" },
                  { id: "heikin-ashi", label: "HA" },
                  { id: "area", label: "Area" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  data-readonly-allow="true"
                  onClick={() => setChartStyle(st.id)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                    chartStyle === st.id
                      ? "bg-muted font-semibold text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Right: Indicators Dropdown + Quick-Trade Toggle + Zoom Controls */}
        <div className="flex flex-wrap items-center gap-1">
          {allowIndicators ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  data-readonly-allow="true"
                  className="h-6 gap-1 px-2 text-[11px]"
                >
                  <Layers className="h-3 w-3" />
                  Indicators
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="text-xs">Overlays &amp; Studies</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={showEma20} onCheckedChange={(v) => setShowEma20(Boolean(v))}>
                  <span className="mr-2 inline-block h-2 w-2 rounded-full bg-sky-500" />
                  EMA 20
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked={showEma50} onCheckedChange={(v) => setShowEma50(Boolean(v))}>
                  <span className="mr-2 inline-block h-2 w-2 rounded-full bg-amber-500" />
                  EMA 50
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked={showVwap} onCheckedChange={(v) => setShowVwap(Boolean(v))}>
                  <span className="mr-2 inline-block h-2 w-2 rounded-full bg-violet-500" />
                  Session VWAP
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked={showBb} onCheckedChange={(v) => setShowBb(Boolean(v))}>
                  <span className="mr-2 inline-block h-2 w-2 rounded-full bg-cyan-500" />
                  Bollinger Bands (20, 2)
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked={showPdhPdl} onCheckedChange={(v) => setShowPdhPdl(Boolean(v))}>
                  <span className="mr-2 inline-block h-2 w-2 rounded-full bg-slate-400" />
                  Prev Day High / Low
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={showVolume} onCheckedChange={(v) => setShowVolume(Boolean(v))}>
                  Volume Histogram
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked={showRsi} onCheckedChange={(v) => setShowRsi(Boolean(v))}>
                  RSI (14) Oscillator
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={showTicketLines} onCheckedChange={(v) => setShowTicketLines(Boolean(v))}>
                  Order Preview Lines
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}

          {allowOneClick ? (
            <Button
              variant={effectiveShowQuickTrade ? "secondary" : "outline"}
              size="sm"
              data-readonly-allow="true"
              onClick={onToggleQuickTrade}
              className="h-6 gap-1 px-2 text-[11px]"
              title="Toggle On-Chart Quick-Trade Buttons"
            >
              <Zap className="h-3 w-3" />
              <span className="hidden sm:inline">Quick Trade</span>
            </Button>
          ) : null}

          <div className="inline-flex items-center rounded-md border border-border/80 bg-background/70">
            <button
              type="button"
              data-readonly-allow="true"
              onClick={() => setVisibleCount((c) => Math.min(totalBars, c + 12))}
              className="px-1.5 py-1 text-muted-foreground hover:text-foreground"
              title="Zoom Out"
              aria-label="Zoom out chart"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              data-readonly-allow="true"
              onClick={() => setVisibleCount((c) => Math.max(20, c - 12))}
              className="border-x border-border/70 px-1.5 py-1 text-muted-foreground hover:text-foreground"
              title="Zoom In"
              aria-label="Zoom in chart"
            >
              <Plus className="h-3 w-3" />
            </button>
            <button
              type="button"
              data-readonly-allow="true"
              onClick={() => {
                setVisibleCount(56);
                setPanOffset(0);
              }}
              className="px-1.5 py-1 text-muted-foreground hover:text-foreground"
              title="Reset View / Pin Live Edge"
              aria-label="Reset chart zoom and pan"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Chart Body: Left Drawing Rail + Canvas Viewport */}
      <div className="relative flex flex-1 min-h-0">
        {/* Left Vertical Drawing Tools Rail (TradingView-style) */}
        {allowDrawingTools || allowPriceAlerts ? (
          <div className="flex w-9 shrink-0 flex-col items-center gap-1 border-r border-border/80 bg-muted/20 py-2">
            {(
              [
                { id: "crosshair", icon: Crosshair, label: "Crosshair / Pan", enabled: true },
                {
                  id: "hline",
                  icon: GitCommitHorizontal,
                  label: "Horizontal S/R Line (1 click)",
                  enabled: allowDrawingTools,
                },
                {
                  id: "trendline",
                  icon: TrendingUp,
                  label: "Trendline (2 clicks)",
                  enabled: allowDrawingTools,
                },
                {
                  id: "fib",
                  icon: SlidersHorizontal,
                  label: "Fibonacci Retracement (2 clicks)",
                  enabled: allowDrawingTools,
                },
                {
                  id: "ruler",
                  icon: Ruler,
                  label: "Risk/Reward Ruler (2 clicks)",
                  enabled: allowDrawingTools,
                },
                {
                  id: "alert",
                  icon: BellPlus,
                  label: "Place Price Alert on Chart (1 click)",
                  enabled: allowPriceAlerts,
                },
              ] as const
            )
              .filter((item) => item.enabled)
              .map((item) => {
                const Icon = item.icon;
                const active = effectiveTool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-readonly-allow="true"
                    onClick={() => {
                      setTool(item.id);
                      setDraftAnchor(null);
                    }}
                    title={item.label}
                    aria-label={item.label}
                    className={`flex h-7 w-7 items-center justify-center rounded-md transition ${
                      active
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}

            {allowDrawingTools ? (
              <>
                <div className="my-1 h-px w-5 bg-border" />
                <button
                  type="button"
                  data-readonly-allow="true"
                  disabled={symbolDrawings.length === 0}
                  onClick={() => {
                    setDrawings((prev) => prev.filter((d) => d.symbol !== symbol));
                    setDraftAnchor(null);
                  }}
                  title={`Clear ${symbolDrawings.length} ${symbolDrawings.length === 1 ? "drawing" : "drawings"}`}
                  aria-label="Clear drawings on symbol"
                  className="relative flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-35"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {symbolDrawings.length > 0 ? (
                    <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-0.5 font-mono text-[8px] font-bold text-primary-foreground">
                      {symbolDrawings.length}
                    </span>
                  ) : null}
                </button>
              </>
            ) : null}
          </div>
        ) : null}

        {/* Chart Canvas Viewport */}
        <div className="relative flex-1 min-w-0 bg-background/60">
          {/* Top-Left Live OHLCV + Indicator Legend Strip */}
          <div className="pointer-events-none absolute left-2.5 top-1.5 z-10 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded bg-background/75 px-2 py-0.5 font-mono text-[10px] backdrop-blur-[2px] tabular-nums">
            {activeBar ? (
              <>
                <span className="text-muted-foreground">
                  O <strong className="text-foreground">{activeBar.o.toFixed(dec)}</strong>
                </span>
                <span className="text-muted-foreground">
                  H <strong className="text-foreground">{activeBar.h.toFixed(dec)}</strong>
                </span>
                <span className="text-muted-foreground">
                  L <strong className="text-foreground">{activeBar.l.toFixed(dec)}</strong>
                </span>
                <span className="text-muted-foreground">
                  C{" "}
                  <strong
                    className={
                      activeBarDelta >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-destructive"
                    }
                  >
                    {activeBar.c.toFixed(dec)} ({activeBarDelta >= 0 ? "+" : ""}
                    {activeBarPct.toFixed(2)}%)
                  </strong>
                </span>
                <span className="hidden text-muted-foreground sm:inline">
                  Vol <strong className="text-foreground">{activeBar.v}</strong>
                </span>
              </>
            ) : null}
            {effectiveShowEma20 ? (
              <span className="hidden text-sky-600 dark:text-sky-400 md:inline">
                EMA20 {activeEma20Val.toFixed(dec)}
              </span>
            ) : null}
            {effectiveShowEma50 ? (
              <span className="hidden text-amber-600 dark:text-amber-400 lg:inline">
                EMA50 {activeEma50Val.toFixed(dec)}
              </span>
            ) : null}
            {effectiveShowRsi ? (
              <span className="hidden text-violet-600 dark:text-violet-400 md:inline">
                RSI(14) {activeRsi.toFixed(1)}
              </span>
            ) : null}
          </div>

          {/* Active Drawing Instruction Pill */}
          {effectiveTool !== "crosshair" ? (
            <div className="pointer-events-none absolute right-24 top-1.5 z-10 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[10px] font-medium text-primary backdrop-blur-xs">
              {effectiveTool === "alert"
                ? "Click chart price to arm alert · Esc to cancel"
                : effectiveTool === "hline"
                  ? "Click chart price to drop S/R line · Esc to cancel"
                  : draftAnchor
                    ? `Click 2nd anchor point for ${effectiveTool.toUpperCase()} · Esc to cancel`
                    : `Click 1st anchor point for ${effectiveTool.toUpperCase()} · Esc to cancel`}
            </div>
          ) : null}

          {/* Floating On-Chart Quick-Trade Dealer Overlay (TradingView / TradeLocker Style) */}
          {effectiveShowQuickTrade ? (
            <div className="absolute left-2.5 top-8 z-10 hidden items-stretch overflow-hidden rounded-lg border border-border/90 bg-card/95 shadow-md backdrop-blur-sm sm:inline-flex">
              <button
                type="button"
                disabled={accountDisabled}
                onClick={() => onQuickExecute("SELL")}
                className="flex flex-col items-start justify-center bg-rose-600/90 px-2.5 py-1 text-left text-white transition hover:bg-rose-600 disabled:opacity-40"
              >
                <span className="text-[9px] font-semibold uppercase tracking-wider opacity-85">
                  Sell
                </span>
                <span className="font-mono text-[11px] leading-tight tabular-nums">
                  {bidParts.prefix}
                  <strong className="text-sm font-bold">{bidParts.big}</strong>
                  <sup className="text-[9px]">{bidParts.tail}</sup>
                </span>
              </button>
              <div className="flex flex-col items-center justify-center border-x border-border/80 bg-muted/60 px-1.5 py-0.5">
                <span className="font-mono text-[9px] font-medium text-muted-foreground">
                  {quote.spreadPips}p
                </span>
                <input
                  aria-label="Quick trade lots"
                  type="number"
                  step="0.05"
                  min="0.01"
                  value={lots}
                  onChange={(e) => onLotsChange(e.target.value)}
                  className="w-12 rounded border border-border/70 bg-background px-1 py-0.5 text-center font-mono text-[10px] font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <button
                type="button"
                disabled={accountDisabled}
                onClick={() => onQuickExecute("BUY")}
                className="flex flex-col items-end justify-center bg-emerald-600/90 px-2.5 py-1 text-right text-white transition hover:bg-emerald-600 disabled:opacity-40"
              >
                <span className="text-[9px] font-semibold uppercase tracking-wider opacity-85">
                  Buy
                </span>
                <span className="font-mono text-[11px] leading-tight tabular-nums">
                  {askParts.prefix}
                  <strong className="text-sm font-bold">{askParts.big}</strong>
                  <sup className="text-[9px]">{askParts.tail}</sup>
                </span>
              </button>
            </div>
          ) : null}

          {/* Main High-DPI Interactive SVG Chart */}
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className={`h-full min-h-[385px] w-full touch-none select-none ${
              dragTarget?.kind === "pan"
                ? "cursor-grabbing"
                : dragTarget
                  ? "cursor-ns-resize"
                  : effectiveTool !== "crosshair"
                    ? "cursor-crosshair"
                    : "cursor-grab"
            }`}
            onPointerDown={handleSvgPointerDown}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerLeave={() => {
              setHoverPos(null);
              if (dragTarget) setDragTarget(null);
            }}
            onWheel={handleWheel}
            role="img"
            aria-label={`${symbol} ${timeframe} interactive pro trading chart`}
          >
            <defs>
              <linearGradient id="areaGradPro" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.01" />
              </linearGradient>
              <clipPath id="priceClip">
                <rect x={plotLeft} y={priceTop} width={plotWidth} height={priceHeight} />
              </clipPath>
              <clipPath id="rsiClip">
                <rect x={plotLeft} y={rsiTop} width={plotWidth} height={rsiHeight} />
              </clipPath>
            </defs>

            {/* Horizontal Price Grid + Right Y-Axis */}
            {priceTicks.map((lvl, i) => (
              <g key={`grid-y-${i}`}>
                <line
                  x1={plotLeft}
                  x2={plotRight}
                  y1={yOfPrice(lvl)}
                  y2={yOfPrice(lvl)}
                  stroke="currentColor"
                  strokeOpacity="0.07"
                  strokeWidth="1"
                />
                <text
                  x={plotRight + 6}
                  y={yOfPrice(lvl) + 3}
                  fill="currentColor"
                  fillOpacity="0.58"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {lvl.toFixed(dec)}
                </text>
              </g>
            ))}

            {/* Vertical Time Grid + Bottom X-Axis Labels */}
            {xTicks.map((tk) => (
              <g key={`grid-x-${tk.idx}`}>
                <line
                  x1={xOfLocalIdx(tk.idx)}
                  x2={xOfLocalIdx(tk.idx)}
                  y1={priceTop}
                  y2={effectiveShowRsi ? rsiBottom : priceBottom}
                  stroke="currentColor"
                  strokeOpacity="0.06"
                  strokeWidth="1"
                />
                <text
                  suppressHydrationWarning
                  x={xOfLocalIdx(tk.idx)}
                  y={xAxisY + 12}
                  textAnchor="middle"
                  fill="currentColor"
                  fillOpacity="0.58"
                  fontSize="9.5"
                  fontFamily="monospace"
                >
                  {tk.label}
                </text>
              </g>
            ))}

            {/* Right Y-Axis Separator */}
            <line
              x1={plotRight}
              x2={plotRight}
              y1={0}
              y2={H}
              stroke="currentColor"
              strokeOpacity="0.14"
              strokeWidth="1"
            />
            <line
              x1={plotLeft}
              x2={W}
              y1={priceBottom}
              y2={priceBottom}
              stroke="currentColor"
              strokeOpacity="0.14"
              strokeWidth="1"
            />

            {/* Clipped Price Plot Area */}
            <g clipPath="url(#priceClip)">
              {/* Previous Day High / Low */}
              {effectiveShowPdhPdl ? (
                <g opacity="0.55">
                  <line
                    x1={plotLeft}
                    x2={plotRight}
                    y1={yOfPrice(pdh)}
                    y2={yOfPrice(pdh)}
                    stroke="#64748b"
                    strokeWidth="1"
                    strokeDasharray="2 4"
                  />
                  <text
                    x={plotRight - 58}
                    y={yOfPrice(pdh) - 3}
                    fill="#64748b"
                    fontSize="8.5"
                    fontFamily="monospace"
                  >
                    PDH {pdh.toFixed(dec)}
                  </text>
                  <line
                    x1={plotLeft}
                    x2={plotRight}
                    y1={yOfPrice(pdl)}
                    y2={yOfPrice(pdl)}
                    stroke="#64748b"
                    strokeWidth="1"
                    strokeDasharray="2 4"
                  />
                  <text
                    x={plotRight - 58}
                    y={yOfPrice(pdl) + 10}
                    fill="#64748b"
                    fontSize="8.5"
                    fontFamily="monospace"
                  >
                    PDL {pdl.toFixed(dec)}
                  </text>
                </g>
              ) : null}

              {/* Volume Histogram at Bottom of Price Pane */}
              {effectiveShowVolume
                ? visibleBars.map((b, idx) => {
                    const x = xOfLocalIdx(idx);
                    const vh = (b.v / maxVol) * (priceHeight * 0.16);
                    const up = b.c >= b.o;
                    return (
                      <rect
                        key={`vol-${b.ts}-${idx}`}
                        x={x - candleWidth * 0.45}
                        y={priceBottom - vh}
                        width={Math.max(1.5, candleWidth * 0.9)}
                        height={vh}
                        fill={up ? "#10b981" : "#ef4444"}
                        fillOpacity="0.18"
                      />
                    );
                  })
                : null}

              {/* Bollinger Bands */}
              {effectiveShowBb && visibleBars.length > 1 ? (
                <g opacity="0.75">
                  <polyline
                    fill="none"
                    stroke="#06b6d4"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    points={toPolyline(visibleBbUpper, yOfPrice)}
                  />
                  <polyline
                    fill="none"
                    stroke="#06b6d4"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    points={toPolyline(visibleBbLower, yOfPrice)}
                  />
                </g>
              ) : null}

              {/* Price Series: Candles / Hollow / Heikin-Ashi / Area */}
              {effectiveChartStyle === "area" ? (
                <g>
                  <path d={areaPath} fill="url(#areaGradPro)" />
                  <polyline
                    fill="none"
                    stroke="#0ea5e9"
                    strokeWidth="2"
                    points={toPolyline(
                      visibleBars.map((b) => b.c),
                      yOfPrice,
                    )}
                  />
                </g>
              ) : (
                visibleBars.map((b, idx) => {
                  const x = xOfLocalIdx(idx);
                  const up = b.c >= b.o;
                  const top = Math.min(yOfPrice(b.o), yOfPrice(b.c));
                  const bodyH = Math.max(1.5, Math.abs(yOfPrice(b.c) - yOfPrice(b.o)));
                  const color = up ? "#10b981" : "#ef4444";
                  const hollowFill = effectiveChartStyle === "hollow" && up ? "transparent" : color;
                  return (
                    <g key={`c-${b.ts}-${idx}`}>
                      <line
                        x1={x}
                        x2={x}
                        y1={yOfPrice(b.h)}
                        y2={yOfPrice(b.l)}
                        stroke={color}
                        strokeWidth="1.2"
                      />
                      <rect
                        x={x - candleWidth / 2}
                        y={top}
                        width={candleWidth}
                        height={bodyH}
                        rx="1"
                        fill={hollowFill}
                        stroke={color}
                        strokeWidth={effectiveChartStyle === "hollow" && up ? "1.2" : "0"}
                      />
                    </g>
                  );
                })
              )}

              {/* Technical Indicators: EMA20, EMA50, VWAP */}
              {effectiveShowEma20 ? (
                <polyline
                  fill="none"
                  stroke="#0ea5e9"
                  strokeWidth="1.4"
                  strokeOpacity="0.92"
                  points={toPolyline(visibleEma20, yOfPrice)}
                />
              ) : null}
              {effectiveShowEma50 ? (
                <polyline
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="1.4"
                  strokeOpacity="0.88"
                  strokeDasharray="4 2"
                  points={toPolyline(visibleEma50, yOfPrice)}
                />
              ) : null}
              {effectiveShowVwap ? (
                <polyline
                  fill="none"
                  stroke="#8b5cf6"
                  strokeWidth="1.5"
                  strokeOpacity="0.88"
                  points={toPolyline(visibleVwap, yOfPrice)}
                />
              ) : null}

              {/* User Technical Drawings */}
              {allowDrawingTools ? symbolDrawings.map((d) => {
                if (d.kind === "hline") {
                  const y = yOfPrice(d.p1.price);
                  return (
                    <g key={d.id}>
                      <line
                        x1={plotLeft}
                        x2={plotRight}
                        y1={y}
                        y2={y}
                        stroke="#38bdf8"
                        strokeWidth="1.4"
                        strokeDasharray="6 3"
                      />
                      <text x={plotLeft + 8} y={y - 4} fill="#38bdf8" fontSize="9.5" fontFamily="monospace">
                        S/R {d.p1.price.toFixed(dec)}
                      </text>
                    </g>
                  );
                }
                if (d.kind === "trendline" && d.p2) {
                  return (
                    <g key={d.id}>
                      <line
                        x1={xOfGlobalIdx(d.p1.index)}
                        y1={yOfPrice(d.p1.price)}
                        x2={xOfGlobalIdx(d.p2.index)}
                        y2={yOfPrice(d.p2.price)}
                        stroke="#f59e0b"
                        strokeWidth="1.8"
                      />
                      <circle cx={xOfGlobalIdx(d.p1.index)} cy={yOfPrice(d.p1.price)} r="3" fill="#f59e0b" />
                      <circle cx={xOfGlobalIdx(d.p2.index)} cy={yOfPrice(d.p2.price)} r="3" fill="#f59e0b" />
                    </g>
                  );
                }
                if (d.kind === "fib" && d.p2) {
                  const x1 = Math.min(xOfGlobalIdx(d.p1.index), xOfGlobalIdx(d.p2.index));
                  const x2 = Math.max(xOfGlobalIdx(d.p1.index), xOfGlobalIdx(d.p2.index), x1 + 120);
                  const diff = d.p2.price - d.p1.price;
                  return (
                    <g key={d.id} opacity="0.88">
                      {FIB_RATIOS.map((r) => {
                        const lvl = d.p1.price + diff * r;
                        const y = yOfPrice(lvl);
                        return (
                          <g key={`${d.id}-${r}`}>
                            <line
                              x1={x1}
                              x2={x2}
                              y1={y}
                              y2={y}
                              stroke={r === 0.618 || r === 0.5 ? "#a855f7" : "#64748b"}
                              strokeWidth={r === 0.618 || r === 0.5 ? "1.3" : "0.9"}
                              strokeDasharray="3 2"
                            />
                            <text
                              x={x1 + 4}
                              y={y - 2}
                              fill={r === 0.618 || r === 0.5 ? "#a855f7" : "#94a3b8"}
                              fontSize="8.5"
                              fontFamily="monospace"
                            >
                              {(r * 100).toFixed(1)}% ({lvl.toFixed(dec)})
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                }
                if (d.kind === "ruler" && d.p2) {
                  const x1 = Math.min(xOfGlobalIdx(d.p1.index), xOfGlobalIdx(d.p2.index));
                  const wBox = Math.max(90, Math.abs(xOfGlobalIdx(d.p2.index) - xOfGlobalIdx(d.p1.index)));
                  const entryY = yOfPrice(d.p1.price);
                  const targetY = yOfPrice(d.p2.price);
                  const rewardDist = Math.abs(d.p2.price - d.p1.price);
                  const stopPrice =
                    d.p2.price >= d.p1.price
                      ? d.p1.price - rewardDist * 0.5
                      : d.p1.price + rewardDist * 0.5;
                  const stopY = yOfPrice(stopPrice);
                  const pipsMove = Number((rewardDist / pip).toFixed(1));
                  return (
                    <g key={d.id}>
                      <rect
                        x={x1}
                        y={Math.min(entryY, targetY)}
                        width={wBox}
                        height={Math.max(4, Math.abs(targetY - entryY))}
                        fill="#10b981"
                        fillOpacity="0.16"
                        stroke="#10b981"
                        strokeWidth="1"
                      />
                      <rect
                        x={x1}
                        y={Math.min(entryY, stopY)}
                        width={wBox}
                        height={Math.max(4, Math.abs(stopY - entryY))}
                        fill="#ef4444"
                        fillOpacity="0.16"
                        stroke="#ef4444"
                        strokeWidth="1"
                      />
                      <text x={x1 + 5} y={Math.min(entryY, targetY) + 12} fill="#10b981" fontSize="9" fontWeight="700" fontFamily="monospace">
                        R:R 1:2.0 · {pipsMove}p
                      </text>
                    </g>
                  );
                }
                return null;
              }) : null}

              {/* Draft 2-click drawing preview */}
              {draftAnchor && hoverPos ? (
                <line
                  x1={xOfGlobalIdx(draftAnchor.index)}
                  y1={yOfPrice(draftAnchor.price)}
                  x2={hoverPos.x}
                  y2={hoverPos.y}
                  stroke="#38bdf8"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
              ) : null}

              {/* Active Price Alerts on Chart */}
              {allowPriceAlerts ? symbolAlerts.map((alr) => {
                const y = yOfPrice(alr.targetPrice);
                return (
                  <g key={`alr-${alr.id}`}>
                    <line
                      x1={plotLeft}
                      x2={plotRight}
                      y1={y}
                      y2={y}
                      stroke="#f59e0b"
                      strokeWidth="1.2"
                      strokeDasharray="2 3"
                    />
                    <g
                      className="cursor-pointer"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onRemoveAlert(alr.id);
                      }}
                    >
                      <rect x={plotLeft + 4} y={y - 9} width="124" height="17" rx="3" fill="#f59e0b" />
                      <text x={plotLeft + 10} y={y + 3} fill="#111827" fontSize="8.5" fontWeight="700" fontFamily="monospace">
                        ALERT {alr.targetPrice.toFixed(dec)} ×
                      </text>
                    </g>
                  </g>
                );
              }) : null}

              {/* Live Bid / Ask Price Lines */}
              <line
                x1={plotLeft}
                x2={plotRight}
                y1={yOfPrice(ask)}
                y2={yOfPrice(ask)}
                stroke="#10b981"
                strokeWidth="1"
                strokeDasharray="2 2"
                strokeOpacity="0.85"
              />
              <line
                x1={plotLeft}
                x2={plotRight}
                y1={yOfPrice(bid)}
                y2={yOfPrice(bid)}
                stroke="#ef4444"
                strokeWidth="1"
                strokeDasharray="2 2"
                strokeOpacity="0.85"
              />

              {/* Open Positions on Chart (Entry Tag + Quick Close + Directly Draggable SL/TP) */}
              {symbolPositions.map((pos) => {
                const entryY = yOfPrice(pos.openPrice);
                const posColor = pos.side === "BUY" ? "#0284c7" : "#db2777";
                return (
                  <g key={`chart-pos-${pos.id}`}>
                    <line
                      x1={plotLeft}
                      x2={plotRight}
                      y1={entryY}
                      y2={entryY}
                      stroke={posColor}
                      strokeWidth="1.4"
                    />
                    {/* Position Entry Pill + Floating P&L + Close button */}
                    <g>
                      <rect
                        x={plotRight - 210}
                        y={entryY - 9}
                        width="186"
                        height="18"
                        rx="3"
                        fill={posColor}
                      />
                      <text
                        x={plotRight - 204}
                        y={entryY + 3}
                        fill="#ffffff"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        {pos.side} {pos.lots.toFixed(2)}L · {formatUsd(pos.unrealizedPnl, true)}
                      </text>
                      {allowChartTrading ? (
                        <g
                          className="cursor-pointer"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            onQuickClosePosition(pos.id);
                          }}
                        >
                          <rect
                            x={plotRight - 22}
                            y={entryY - 9}
                            width="18"
                            height="18"
                            rx="3"
                            fill="#1e293b"
                          />
                          <text
                            x={plotRight - 13}
                            y={entryY + 3}
                            textAnchor="middle"
                            fill="#ffffff"
                            fontSize="10"
                            fontWeight="700"
                          >
                            ×
                          </text>
                        </g>
                      ) : null}
                    </g>

                    {/* Draggable Open Position SL */}
                    {pos.stopLoss > 0 ? (
                      <g
                        className={allowChartTrading ? "cursor-ns-resize" : undefined}
                        onPointerDown={(e) => {
                          if (!allowChartTrading) return;
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDragTarget({ kind: "position", positionId: pos.id, line: "sl" });
                        }}
                      >
                        <line
                          x1={plotLeft}
                          x2={plotRight}
                          y1={yOfPrice(pos.stopLoss)}
                          y2={yOfPrice(pos.stopLoss)}
                          stroke="transparent"
                          strokeWidth="12"
                        />
                        <line
                          x1={plotLeft}
                          x2={plotRight}
                          y1={yOfPrice(pos.stopLoss)}
                          y2={yOfPrice(pos.stopLoss)}
                          stroke="#e11d48"
                          strokeWidth="1.25"
                          strokeDasharray="4 3"
                        />
                        <rect
                          x={plotRight - 136}
                          y={yOfPrice(pos.stopLoss) - 8}
                          width="132"
                          height="16"
                          rx="3"
                          fill="#e11d48"
                        />
                        <text
                          x={plotRight - 130}
                          y={yOfPrice(pos.stopLoss) + 3}
                          fill="#ffffff"
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          {pos.id} SL ⇅ {pos.stopLoss.toFixed(dec)}
                        </text>
                      </g>
                    ) : null}

                    {/* Draggable Open Position TP */}
                    {pos.takeProfit > 0 ? (
                      <g
                        className={allowChartTrading ? "cursor-ns-resize" : undefined}
                        onPointerDown={(e) => {
                          if (!allowChartTrading) return;
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDragTarget({ kind: "position", positionId: pos.id, line: "tp" });
                        }}
                      >
                        <line
                          x1={plotLeft}
                          x2={plotRight}
                          y1={yOfPrice(pos.takeProfit)}
                          y2={yOfPrice(pos.takeProfit)}
                          stroke="transparent"
                          strokeWidth="12"
                        />
                        <line
                          x1={plotLeft}
                          x2={plotRight}
                          y1={yOfPrice(pos.takeProfit)}
                          y2={yOfPrice(pos.takeProfit)}
                          stroke="#16a34a"
                          strokeWidth="1.25"
                          strokeDasharray="4 3"
                        />
                        <rect
                          x={plotRight - 136}
                          y={yOfPrice(pos.takeProfit) - 8}
                          width="132"
                          height="16"
                          rx="3"
                          fill="#16a34a"
                        />
                        <text
                          x={plotRight - 130}
                          y={yOfPrice(pos.takeProfit) + 3}
                          fill="#ffffff"
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          {pos.id} TP ⇅ {pos.takeProfit.toFixed(dec)}
                        </text>
                      </g>
                    ) : null}
                  </g>
                );
              })}

              {/* Pending Working Orders (Draggable Trigger Line) */}
              {symbolPending.map((ord) => {
                const y = yOfPrice(ord.triggerPrice);
                return (
                  <g
                    key={`chart-ord-${ord.id}`}
                    className={allowChartTrading ? "cursor-ns-resize" : undefined}
                    onPointerDown={(e) => {
                      if (!allowChartTrading) return;
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: "pending", orderId: ord.id });
                    }}
                  >
                    <line x1={plotLeft} x2={plotRight} y1={y} y2={y} stroke="transparent" strokeWidth="12" />
                    <line
                      x1={plotLeft}
                      x2={plotRight}
                      y1={y}
                      y2={y}
                      stroke="#6366f1"
                      strokeWidth="1.35"
                      strokeDasharray="6 3"
                    />
                    <rect x={plotLeft + 4} y={y - 8} width="164" height="16" rx="3" fill="#6366f1" />
                    <text
                      x={plotLeft + 10}
                      y={y + 3}
                      fill="#ffffff"
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      {ord.orderType} {ord.lots}L ⇅ {ord.triggerPrice.toFixed(dec)}
                    </text>
                  </g>
                );
              })}

              {/* Draggable Order Ticket Preview Lines (TP / ENTRY / SL) */}
              {showTicketLines ? (
                <>
                  {takeProfit > 0 ? (
                    <g
                      className={allowChartTrading ? "cursor-ns-resize" : undefined}
                      onPointerDown={(e) => {
                        if (!allowChartTrading) return;
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragTarget({ kind: "ticket", line: "tp" });
                      }}
                    >
                      <line
                        x1={plotLeft}
                        x2={plotRight}
                        y1={yOfPrice(takeProfit)}
                        y2={yOfPrice(takeProfit)}
                        stroke="transparent"
                        strokeWidth="14"
                      />
                      <line
                        x1={plotLeft}
                        x2={plotRight}
                        y1={yOfPrice(takeProfit)}
                        y2={yOfPrice(takeProfit)}
                        stroke="#10b981"
                        strokeWidth={
                          dragTarget?.kind === "ticket" && dragTarget.line === "tp" ? "2.2" : "1.4"
                        }
                        strokeDasharray="5 4"
                      />
                      <rect
                        x={plotLeft + 4}
                        y={yOfPrice(takeProfit) - 9}
                        width="158"
                        height="18"
                        rx="3"
                        fill="#059669"
                      />
                      <text
                        x={plotLeft + 10}
                        y={yOfPrice(takeProfit) + 3}
                        fill="#ffffff"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        TP {allowChartTrading ? "⇅ " : ""}+{formatUsd(ticketMetrics.rewardUsd)} · {ticketMetrics.tpPips}p
                      </text>
                    </g>
                  ) : null}

                  <g
                    className={allowChartTrading ? "cursor-ns-resize" : undefined}
                    onPointerDown={(e) => {
                      if (!allowChartTrading) return;
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: "ticket", line: "entry" });
                    }}
                  >
                    <line
                      x1={plotLeft}
                      x2={plotRight}
                      y1={yOfPrice(entry)}
                      y2={yOfPrice(entry)}
                      stroke="transparent"
                      strokeWidth="14"
                    />
                    <line
                      x1={plotLeft}
                      x2={plotRight}
                      y1={yOfPrice(entry)}
                      y2={yOfPrice(entry)}
                      stroke="#a16207"
                      strokeWidth={
                        dragTarget?.kind === "ticket" && dragTarget.line === "entry" ? "2.2" : "1.25"
                      }
                      strokeDasharray="3 3"
                    />
                    <rect
                      x={plotLeft + 4}
                      y={yOfPrice(entry) - 9}
                      width="142"
                      height="18"
                      rx="3"
                      fill="#854d0e"
                    />
                    <text
                      x={plotLeft + 10}
                      y={yOfPrice(entry) + 3}
                      fill="#ffffff"
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      {orderKind} {side} {allowChartTrading ? "⇅ " : ""}{entry.toFixed(dec)}
                    </text>
                  </g>

                  {stopLoss > 0 ? (
                    <g
                      className={allowChartTrading ? "cursor-ns-resize" : undefined}
                      onPointerDown={(e) => {
                        if (!allowChartTrading) return;
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragTarget({ kind: "ticket", line: "sl" });
                      }}
                    >
                      <line
                        x1={plotLeft}
                        x2={plotRight}
                        y1={yOfPrice(stopLoss)}
                        y2={yOfPrice(stopLoss)}
                        stroke="transparent"
                        strokeWidth="14"
                      />
                      <line
                        x1={plotLeft}
                        x2={plotRight}
                        y1={yOfPrice(stopLoss)}
                        y2={yOfPrice(stopLoss)}
                        stroke="#ef4444"
                        strokeWidth={
                          dragTarget?.kind === "ticket" && dragTarget.line === "sl" ? "2.2" : "1.4"
                        }
                        strokeDasharray="5 4"
                      />
                      <rect
                        x={plotLeft + 4}
                        y={yOfPrice(stopLoss) - 9}
                        width="158"
                        height="18"
                        rx="3"
                        fill="#dc2626"
                      />
                      <text
                        x={plotLeft + 10}
                        y={yOfPrice(stopLoss) + 3}
                        fill="#ffffff"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        SL ⇅ -{formatUsd(ticketMetrics.riskUsd)} · {ticketMetrics.slPips}p
                      </text>
                    </g>
                  ) : null}
                </>
              ) : null}

              {/* Crosshair Lines */}
              {hoverPos &&
              hoverPos.x >= plotLeft &&
              hoverPos.x <= plotRight &&
              hoverPos.y >= priceTop &&
              hoverPos.y <= priceBottom ? (
                <g pointerEvents="none">
                  <line
                    x1={hoverPos.x}
                    x2={hoverPos.x}
                    y1={priceTop}
                    y2={priceBottom}
                    stroke="currentColor"
                    strokeOpacity="0.3"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={plotLeft}
                    x2={plotRight}
                    y1={hoverPos.y}
                    y2={hoverPos.y}
                    stroke="currentColor"
                    strokeOpacity="0.3"
                    strokeDasharray="3 3"
                  />
                </g>
              ) : null}
            </g>

            {/* Right-Axis Live Price Pill + Candle Countdown Timer */}
            <g>
              <rect
                x={plotRight + 2}
                y={Math.max(priceTop, Math.min(priceBottom - 26, yOfPrice(mid) - 12))}
                width="84"
                height="26"
                rx="3"
                fill={activeBarDelta >= 0 ? "#059669" : "#dc2626"}
              />
              <text
                x={plotRight + 44}
                y={Math.max(priceTop + 10, Math.min(priceBottom - 16, yOfPrice(mid) - 2))}
                textAnchor="middle"
                fill="#ffffff"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="monospace"
              >
                {mid.toFixed(dec)}
              </text>
              <text
                x={plotRight + 44}
                y={Math.max(priceTop + 21, Math.min(priceBottom - 5, yOfPrice(mid) + 9))}
                textAnchor="middle"
                fill="#ffffff"
                fillOpacity="0.88"
                fontSize="8"
                fontFamily="monospace"
              >
                {formatUtcCountdown(barCountdownSec)}
              </text>
            </g>

            {/* Hover Right-Axis Price Tag */}
            {hoverPos &&
            hoverPos.x >= plotLeft &&
            hoverPos.x <= plotRight &&
            hoverPos.y >= priceTop &&
            hoverPos.y <= priceBottom ? (
              <g pointerEvents="none">
                <rect
                  x={plotRight + 2}
                  y={hoverPos.y - 9}
                  width="84"
                  height="18"
                  rx="3"
                  fill="#0f172a"
                />
                <text
                  x={plotRight + 44}
                  y={hoverPos.y + 3}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize="9.5"
                  fontFamily="monospace"
                >
                  {priceFromY(hoverPos.y).toFixed(dec)}
                </text>
              </g>
            ) : null}

            {/* RSI (14) Oscillator Sub-Pane */}
            {effectiveShowRsi ? (
              <g>
                <rect
                  x={plotLeft}
                  y={yOfRsi(70)}
                  width={plotWidth}
                  height={yOfRsi(30) - yOfRsi(70)}
                  fill="#8b5cf6"
                  fillOpacity="0.06"
                />
                <line
                  x1={plotLeft}
                  x2={plotRight}
                  y1={yOfRsi(70)}
                  y2={yOfRsi(70)}
                  stroke="#8b5cf6"
                  strokeOpacity="0.35"
                  strokeDasharray="3 3"
                />
                <line
                  x1={plotLeft}
                  x2={plotRight}
                  y1={yOfRsi(30)}
                  y2={yOfRsi(30)}
                  stroke="#8b5cf6"
                  strokeOpacity="0.35"
                  strokeDasharray="3 3"
                />
                <text x={plotLeft + 6} y={rsiTop + 11} fill="#8b5cf6" fontSize="9" fontWeight="700" fontFamily="monospace">
                  RSI (14) · {activeRsi.toFixed(1)}
                </text>
                <text x={plotRight + 6} y={yOfRsi(70) + 3} fill="currentColor" fillOpacity="0.5" fontSize="9" fontFamily="monospace">
                  70
                </text>
                <text x={plotRight + 6} y={yOfRsi(30) + 3} fill="currentColor" fillOpacity="0.5" fontSize="9" fontFamily="monospace">
                  30
                </text>
                <g clipPath="url(#rsiClip)">
                  <polyline
                    fill="none"
                    stroke="#8b5cf6"
                    strokeWidth="1.5"
                    points={toPolyline(visibleRsi, yOfRsi)}
                  />
                </g>
              </g>
            ) : null}
          </svg>
        </div>
      </div>

      {/* Bottom Chart Status Hint Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-muted/20 px-3 py-1 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Activity className="h-3 w-3 text-primary" />
          {allowChartTrading ? (
            <>
              Scroll to zoom · Drag canvas to pan · Drag <strong className="text-foreground">TP / SL / ENTRY</strong> or active position stops directly on chart
            </>
          ) : (
            <>Scroll to zoom · Drag canvas to pan · Chart order dragging is disabled by firm policy</>
          )}
        </span>
        <span className="font-mono tabular-nums">
          {visibleBars.length} bars · Bar close {formatUtcCountdown(barCountdownSec)} · Spread {quote.spreadPips}p
        </span>
      </div>
    </div>
  );
}
