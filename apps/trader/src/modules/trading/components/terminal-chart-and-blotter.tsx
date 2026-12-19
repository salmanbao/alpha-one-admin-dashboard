"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { GripHorizontal, Pencil, Scissors } from "lucide-react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import type { OpenPosition, PendingOrder } from "@/lib/trader-store";

export type TerminalTimeframe = "1m" | "5m" | "15m" | "1H" | "4H" | "1D";

const TIMEFRAME_MULT: Record<TerminalTimeframe, number> = {
  "1m": 0.45,
  "5m": 0.75,
  "15m": 1.0,
  "1H": 1.65,
  "4H": 2.4,
  "1D": 3.5,
};

const TIMEFRAMES: TerminalTimeframe[] = ["1m", "5m", "15m", "1H", "4H", "1D"];

function computeEma(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0] ?? 0;
  for (let i = 0; i < values.length; i += 1) {
    const val = i === 0 ? values[i] : values[i] * k + prev * (1 - k);
    out.push(val);
    prev = val;
  }
  return out;
}

function computeSma(values: number[], window: number): number[] {
  return values.map((_, idx) => {
    const start = Math.max(0, idx - window + 1);
    const slice = values.slice(start, idx + 1);
    return slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
  });
}

export function InteractiveTerminalChart({
  symbol,
  bid,
  ask,
  side,
  entryOverride,
  stopLoss,
  takeProfit,
  timeframe,
  openPositions = [],
  onTimeframeChange,
  onDragLevel,
}: {
  symbol: string;
  bid: number;
  ask: number;
  side: "BUY" | "SELL";
  entryOverride?: number;
  stopLoss: number;
  takeProfit: number;
  timeframe: TerminalTimeframe;
  openPositions?: OpenPosition[];
  onTimeframeChange: (tf: TerminalTimeframe) => void;
  onDragLevel: (line: "entry" | "sl" | "tp", nextPrice: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [showEma20, setShowEma20] = useState(true);
  const [showSma50, setShowSma50] = useState(false);
  const [showVwap, setShowVwap] = useState(true);
  const [dragging, setDragging] = useState<"entry" | "sl" | "tp" | null>(null);

  const pip = getSymbolPipStep(symbol);
  const dec = getSymbolDecimals(symbol);
  const livePrice = side === "BUY" ? ask : bid;
  const entry = entryOverride && entryOverride > 0 ? entryOverride : livePrice;
  const tfMult = TIMEFRAME_MULT[timeframe];

  // Lock historical anchor per symbol+timeframe so ticking quotes only animate the final live candle
  const seriesKey = `${symbol}:${timeframe}`;
  const [anchor, setAnchor] = useState<{ key: string; price: number }>({
    key: seriesKey,
    price: livePrice,
  });
  if (anchor.key !== seriesKey) {
    setAnchor({ key: seriesKey, price: livePrice });
  }
  const anchorPrice = anchor.key === seriesKey ? anchor.price : livePrice;

  const baseCandles = useMemo(() => {
    const seedOffset =
      symbol.split("").reduce((s, ch) => s + ch.charCodeAt(0), 0) +
      timeframe.split("").reduce((s, ch) => s + ch.charCodeAt(0) * 3, 0);
    const count = 24;
    const pts: Array<{ o: number; h: number; l: number; c: number; v: number }> = [];
    // Compute deterministic offsets backwards from anchorPrice so bar 23 opens near anchorPrice
    const rawWaves: number[] = [];
    for (let i = 0; i < count - 1; i += 1) {
      rawWaves.push(
        (Math.sin((i + seedOffset) * 0.68) * 11 + Math.cos((i + seedOffset) * 0.27) * 5 + 0.9) *
          pip *
          tfMult,
      );
    }
    const totalDrift = rawWaves.reduce((sum, w) => sum + w, 0);
    let prev = anchorPrice - totalDrift;
    for (let i = 0; i < count - 1; i += 1) {
      const o = prev;
      const c = o + rawWaves[i];
      const wickHi = (Math.abs(Math.cos(i * 1.3 + seedOffset)) * 6 + 2.5) * pip * tfMult;
      const wickLo = (Math.abs(Math.sin(i * 1.1 + seedOffset)) * 6 + 2.5) * pip * tfMult;
      const h = Math.max(o, c) + wickHi;
      const l = Math.min(o, c) - wickLo;
      const v = 100 + Math.round(Math.abs(Math.sin(i + seedOffset)) * 220);
      pts.push({ o, h, l, c, v });
      prev = c;
    }
    return { pts, lastOpen: prev };
  }, [anchorPrice, pip, symbol, tfMult, timeframe]);

  const candles = useMemo(() => {
    const lastOpen = baseCandles.lastOpen;
    const liveWick = 2.5 * pip * tfMult;
    const liveCandle = {
      o: lastOpen,
      c: livePrice,
      h: Math.max(lastOpen, livePrice) + liveWick,
      l: Math.min(lastOpen, livePrice) - liveWick,
      v: 195,
    };
    return [...baseCandles.pts, liveCandle];
  }, [baseCandles, livePrice, pip, tfMult]);

  const symbolOpenPositions = useMemo(
    () => openPositions.filter((p) => p.symbol === symbol),
    [openPositions, symbol],
  );

  const closes = useMemo(() => candles.map((c) => c.c), [candles]);
  const ema20 = useMemo(() => computeEma(closes, 7), [closes]);
  const sma50 = useMemo(() => computeSma(closes, 12), [closes]);
  const vwap = useMemo(() => {
    let cumPv = 0;
    let cumV = 0;
    return candles.map((c) => {
      const typical = (c.h + c.l + c.c) / 3;
      cumPv += typical * c.v;
      cumV += c.v;
      return cumPv / Math.max(1, cumV);
    });
  }, [candles]);

  const prices = [
    ...candles.flatMap((c) => [c.h, c.l]),
    entry,
    ...(stopLoss > 0 ? [stopLoss] : []),
    ...(takeProfit > 0 ? [takeProfit] : []),
    ...symbolOpenPositions.flatMap((p) => [
      p.openPrice,
      ...(p.stopLoss > 0 ? [p.stopLoss] : []),
      ...(p.takeProfit > 0 ? [p.takeProfit] : []),
    ]),
  ];
  const minP = Math.min(...prices) - pip * 3 * tfMult;
  const maxP = Math.max(...prices) + pip * 3 * tfMult;
  const span = Math.max(pip * 6, maxP - minP);

  const plotTop = 16;
  const plotBottom = 204;
  const plotHeight = plotBottom - plotTop;
  const yOf = (val: number) => plotBottom - ((val - minP) / span) * plotHeight;
  const priceFromSvgY = (svgY: number) => {
    const clampedY = Math.max(plotTop, Math.min(plotBottom, svgY));
    const ratio = (plotBottom - clampedY) / plotHeight;
    return Number((minP + ratio * span).toFixed(dec));
  };
  const midP = (minP + maxP) / 2;

  const xOfIndex = (idx: number) => 70 + idx * 20;

  const toPolyline = (series: number[]) =>
    series.map((v, idx) => `${xOfIndex(idx)},${yOf(v).toFixed(1)}`).join(" ");

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.height <= 0) return;
    const svgY = ((e.clientY - rect.top) / rect.height) * 224;
    const nextPrice = priceFromSvgY(svgY);
    onDragLevel(dragging, nextPrice);
  };

  const handlePointerUp = () => {
    if (dragging) setDragging(null);
  };

  return (
    <div className="rounded-xl border border-border/80 bg-muted/25 p-3.5">
      <div className="mb-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold text-foreground">
            {symbol} · {timeframe}
          </span>
          <div className="inline-flex items-center gap-0.5 rounded-md border border-border bg-background/80 p-0.5">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                data-readonly-allow="true"
                onClick={() => onTimeframeChange(tf)}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition ${
                  timeframe === tf
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "ema", label: "EMA 20", active: showEma20, toggle: () => setShowEma20((v) => !v), dot: "bg-sky-500" },
            { id: "sma", label: "SMA 50", active: showSma50, toggle: () => setShowSma50((v) => !v), dot: "bg-amber-500" },
            { id: "vwap", label: "VWAP", active: showVwap, toggle: () => setShowVwap((v) => !v), dot: "bg-violet-500" },
          ].map((ind) => (
            <button
              key={ind.id}
              type="button"
              data-readonly-allow="true"
              onClick={ind.toggle}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                ind.active
                  ? "border-primary/40 bg-background font-semibold text-foreground"
                  : "border-border/70 bg-transparent text-muted-foreground opacity-65 hover:opacity-100"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${ind.dot}`} />
              {ind.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <GripHorizontal className="h-3.5 w-3.5 text-primary" />
          Drag <strong className="text-foreground">ENTRY / SL / TP</strong> lines vertically to adjust ticket levels
        </span>
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
          <span>Entry: {entry.toFixed(dec)}</span>
          {stopLoss > 0 ? <span className="text-destructive">SL: {stopLoss.toFixed(dec)}</span> : null}
          {takeProfit > 0 ? (
            <span className="text-emerald-700 dark:text-emerald-400">TP: {takeProfit.toFixed(dec)}</span>
          ) : null}
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 640 224"
        className={`h-56 w-full touch-none select-none overflow-visible ${dragging ? "cursor-ns-resize" : ""}`}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        role="img"
        aria-label={`${symbol} interactive ${timeframe} candlestick chart with draggable Entry, SL, and TP lines`}
      >
        {[maxP, midP, minP].map((lvl, idx) => (
          <g key={idx}>
            <line
              x1="58"
              x2="560"
              y1={yOf(lvl)}
              y2={yOf(lvl)}
              stroke="currentColor"
              strokeOpacity="0.08"
              strokeWidth="1"
            />
            <text
              x="566"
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

        {/* Candles */}
        {candles.map((c, idx) => {
          const x = xOfIndex(idx);
          const up = c.c >= c.o;
          const top = Math.min(yOf(c.o), yOf(c.c));
          const bodyH = Math.max(2.5, Math.abs(yOf(c.c) - yOf(c.o)));
          const color = up ? "#4a7c59" : "#b54848";
          return (
            <g key={idx}>
              <line x1={x} x2={x} y1={yOf(c.h)} y2={yOf(c.l)} stroke={color} strokeWidth="1.25" />
              <rect x={x - 5} y={top} width="10" height={bodyH} rx="1.5" fill={color} />
            </g>
          );
        })}

        {/* Technical Indicator Overlays */}
        {showEma20 ? (
          <polyline
            fill="none"
            stroke="#0ea5e9"
            strokeWidth="1.5"
            strokeOpacity="0.9"
            points={toPolyline(ema20)}
          />
        ) : null}
        {showSma50 ? (
          <polyline
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.5"
            strokeOpacity="0.85"
            strokeDasharray="4 2"
            points={toPolyline(sma50)}
          />
        ) : null}
        {showVwap ? (
          <polyline
            fill="none"
            stroke="#8b5cf6"
            strokeWidth="1.5"
            strokeOpacity="0.85"
            points={toPolyline(vwap)}
          />
        ) : null}

        {/* Open Position Entry / SL / TP Overlay Lines */}
        {symbolOpenPositions.map((pos) => (
          <g key={`pos-overlay-${pos.id}`} opacity="0.85">
            <line
              x1="58"
              x2="560"
              y1={yOf(pos.openPrice)}
              y2={yOf(pos.openPrice)}
              stroke="#0284c7"
              strokeWidth="1.25"
              strokeDasharray="6 3"
            />
            <text
              x="442"
              y={yOf(pos.openPrice) - 3}
              fill="#0284c7"
              fontSize="8"
              fontWeight="700"
              fontFamily="monospace"
            >
              POS {pos.side} {pos.lots}L @ {pos.openPrice.toFixed(dec)}
            </text>
            {pos.stopLoss > 0 ? (
              <line
                x1="58"
                x2="560"
                y1={yOf(pos.stopLoss)}
                y2={yOf(pos.stopLoss)}
                stroke="#e11d48"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
            ) : null}
            {pos.takeProfit > 0 ? (
              <line
                x1="58"
                x2="560"
                y1={yOf(pos.takeProfit)}
                y2={yOf(pos.takeProfit)}
                stroke="#16a34a"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
            ) : null}
          </g>
        ))}

        {/* Draggable TP Line */}
        {takeProfit > 0 ? (
          <g
            className="cursor-ns-resize"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging("tp");
            }}
          >
            <line
              x1="58"
              x2="560"
              y1={yOf(takeProfit)}
              y2={yOf(takeProfit)}
              stroke="transparent"
              strokeWidth="14"
            />
            <line
              x1="58"
              x2="560"
              y1={yOf(takeProfit)}
              y2={yOf(takeProfit)}
              stroke="#4a7c59"
              strokeWidth={dragging === "tp" ? "2.4" : "1.5"}
              strokeDasharray="5 4"
            />
            <rect
              x="2"
              y={yOf(takeProfit) - 8}
              width="52"
              height="16"
              rx="3"
              fill="#4a7c59"
            />
            <text
              x="28"
              y={yOf(takeProfit) + 3}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.5"
              fontWeight="700"
              fontFamily="monospace"
            >
              TP ⇅
            </text>
          </g>
        ) : null}

        {/* Draggable ENTRY Line */}
        <g
          className="cursor-ns-resize"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging("entry");
          }}
        >
          <line
            x1="58"
            x2="560"
            y1={yOf(entry)}
            y2={yOf(entry)}
            stroke="transparent"
            strokeWidth="14"
          />
          <line
            x1="58"
            x2="560"
            y1={yOf(entry)}
            y2={yOf(entry)}
            stroke="#705c30"
            strokeWidth={dragging === "entry" ? "2.4" : "1.4"}
            strokeDasharray="3 3"
          />
          <rect
            x="2"
            y={yOf(entry) - 8}
            width="52"
            height="16"
            rx="3"
            fill="#705c30"
          />
          <text
            x="28"
            y={yOf(entry) + 3}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="monospace"
          >
            ENT ⇅
          </text>
        </g>

        {/* Draggable SL Line */}
        {stopLoss > 0 ? (
          <g
            className="cursor-ns-resize"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging("sl");
            }}
          >
            <line
              x1="58"
              x2="560"
              y1={yOf(stopLoss)}
              y2={yOf(stopLoss)}
              stroke="transparent"
              strokeWidth="14"
            />
            <line
              x1="58"
              x2="560"
              y1={yOf(stopLoss)}
              y2={yOf(stopLoss)}
              stroke="#b54848"
              strokeWidth={dragging === "sl" ? "2.4" : "1.5"}
              strokeDasharray="5 4"
            />
            <rect
              x="2"
              y={yOf(stopLoss) - 8}
              width="52"
              height="16"
              rx="3"
              fill="#b54848"
            />
            <text
              x="28"
              y={yOf(stopLoss) + 3}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.5"
              fontWeight="700"
              fontFamily="monospace"
            >
              SL ⇅
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}

function InlineSlTpPopover({
  pos,
  onSave,
}: {
  pos: OpenPosition;
  onSave: (positionId: string, sl: number, tp: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [sl, setSl] = useState(String(pos.stopLoss));
  const [tp, setTp] = useState(String(pos.takeProfit));

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setSl(String(pos.stopLoss));
          setTp(String(pos.takeProfit));
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
          <Pencil className="mr-1 h-3 w-3" />
          SL/TP
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold">Edit Protective Levels</div>
          <div className="font-mono text-[11px] text-muted-foreground">
            {pos.symbol} {pos.side} · Entry {pos.openPrice}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor={`sl-${pos.id}`} className="text-[11px]">
              Stop Loss
            </Label>
            <Input
              id={`sl-${pos.id}`}
              type="number"
              step="any"
              value={sl}
              onChange={(e) => setSl(e.target.value)}
              className="h-8 font-mono text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`tp-${pos.id}`} className="text-[11px]">
              Take Profit
            </Label>
            <Input
              id={`tp-${pos.id}`}
              type="number"
              step="any"
              value={tp}
              onChange={(e) => setTp(e.target.value)}
              className="h-8 font-mono text-xs"
            />
          </div>
        </div>
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-7 text-xs"
            onClick={() => {
              onSave(pos.id, Number(sl), Number(tp));
              setOpen(false);
            }}
          >
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function PartialClosePopover({
  pos,
  onPartialClose,
}: {
  pos: OpenPosition;
  onPartialClose: (positionId: string, percent: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pct, setPct] = useState(50);

  const closingLots = Math.max(0.01, Number(((pos.lots * pct) / 100).toFixed(2)));
  const estRealized = Number(((pos.unrealizedPnl * pct) / 100).toFixed(2));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-7 px-2 text-xs">
          <Scissors className="mr-1 h-3 w-3" />
          Partial
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold">Scale Out {pos.symbol}</span>
          <span className="font-mono font-semibold text-primary">{pct}%</span>
        </div>
        <Slider
          min={10}
          max={90}
          step={10}
          value={[pct]}
          onValueChange={(vals) => setPct(vals[0] ?? 50)}
        />
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Closing {closingLots.toFixed(2)}L</span>
          <span
            className={`font-mono font-semibold ${
              estRealized >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
            }`}
          >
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

export function TerminalBlotterCard({
  accountId,
  openPositions,
  pendingOrders,
  onMoveBreakeven,
  onSaveLevels,
  onPartialClosePercent,
  onFullClose,
  onFlattenAll,
  onFillPending,
  onCancelPending,
}: {
  accountId: string;
  openPositions: OpenPosition[];
  pendingOrders: PendingOrder[];
  onMoveBreakeven: (positionId: string) => void;
  onSaveLevels: (positionId: string, sl: number, tp: number) => void;
  onPartialClosePercent: (positionId: string, pct: number) => void;
  onFullClose: (positionId: string) => void;
  onFlattenAll: () => void;
  onFillPending: (orderId: string) => void;
  onCancelPending: (orderId: string) => void;
}) {
  const totalFloating = openPositions.reduce((sum, p) => sum + p.unrealizedPnl, 0);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">
            Positions &amp; Orders · {accountId}
          </CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Floating P&amp;L:{" "}
            <strong
              className={`font-mono tabular-nums ${
                totalFloating >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
              }`}
            >
              {formatUsd(totalFloating, true)}
            </strong>
          </p>
        </div>
        {openPositions.length > 0 ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" size="sm" className="whitespace-nowrap">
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
                  Closes every open position on {accountId} immediately at current market prices
                  (est. {formatUsd(totalFloating, true)}). This action cannot be undone.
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
        ) : null}
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="positions" className="space-y-4">
          <TabsList>
            <TabsTrigger value="positions">
              Open Positions ({openPositions.length})
            </TabsTrigger>
            <TabsTrigger value="pending">
              Pending Orders ({pendingOrders.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="positions">
            {openPositions.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No open positions on {accountId}. Use 1-Click Buy/Sell or submit a ticket above.
              </p>
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Symbol</TableHead>
                        <TableHead>Side / Lots</TableHead>
                        <TableHead>Entry → Mark</TableHead>
                        <TableHead>SL / TP</TableHead>
                        <TableHead className="text-right">Floating P&amp;L</TableHead>
                        <TableHead className="text-right">Manage</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {openPositions.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="font-mono text-xs font-semibold">
                            <div>{p.symbol}</div>
                            <div className="text-[10px] font-normal text-muted-foreground">{p.id}</div>
                          </TableCell>
                          <TableCell className="text-xs font-semibold">
                            <span
                              className={
                                p.side === "BUY"
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-destructive"
                              }
                            >
                              {p.side}
                            </span>{" "}
                            <span className="font-mono tabular-nums">{p.lots.toFixed(2)}L</span>
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {p.openPrice} → {p.currentPrice}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                            {p.stopLoss} / {p.takeProfit}
                          </TableCell>
                          <TableCell
                            className={`text-right font-mono text-sm font-semibold tabular-nums ${
                              p.unrealizedPnl >= 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {formatUsd(p.unrealizedPnl, true)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-wrap justify-end gap-1">
                              <InlineSlTpPopover pos={p} onSave={onSaveLevels} />
                              {p.stopLoss !== p.openPrice ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => onMoveBreakeven(p.id)}
                                >
                                  BE
                                </Button>
                              ) : null}
                              {p.lots >= 0.04 ? (
                                <PartialClosePopover
                                  pos={p}
                                  onPartialClose={onPartialClosePercent}
                                />
                              ) : null}
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => onFullClose(p.id)}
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

                {/* Mobile <768px Stacked Cards */}
                <div className="space-y-3 md:hidden">
                  {openPositions.map((p) => (
                    <div
                      key={p.id}
                      className="space-y-2.5 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold">{p.symbol}</span>
                          <span
                            className={`font-semibold ${
                              p.side === "BUY"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {p.side} {p.lots.toFixed(2)}L
                          </span>
                        </div>
                        <span
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            p.unrealizedPnl >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {formatUsd(p.unrealizedPnl, true)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                        <div>
                          Entry → Mark: <span className="text-foreground">{p.openPrice} → {p.currentPrice}</span>
                        </div>
                        <div>
                          SL / TP: <span className="text-foreground">{p.stopLoss} / {p.takeProfit}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                        <InlineSlTpPopover pos={p} onSave={onSaveLevels} />
                        {p.stopLoss !== p.openPrice ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => onMoveBreakeven(p.id)}
                          >
                            BE
                          </Button>
                        ) : null}
                        {p.lots >= 0.04 ? (
                          <PartialClosePopover pos={p} onPartialClose={onPartialClosePercent} />
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => onFullClose(p.id)}
                        >
                          Close
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </TabsContent>

          <TabsContent value="pending">
            {pendingOrders.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No pending LIMIT or STOP orders working on {accountId}.
              </p>
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Order</TableHead>
                        <TableHead>Symbol</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Lots</TableHead>
                        <TableHead>Trigger</TableHead>
                        <TableHead>SL / TP</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pendingOrders.map((ord) => (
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
                          <TableCell className="space-x-1.5 text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() => onFillPending(ord.id)}
                            >
                              Simulate Fill
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs text-destructive hover:text-destructive"
                              onClick={() => onCancelPending(ord.id)}
                            >
                              Cancel
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile <768px Stacked Cards */}
                <div className="space-y-3 md:hidden">
                  {pendingOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold">{ord.symbol}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {ord.orderType}
                          </Badge>
                        </div>
                        <span className="font-mono text-muted-foreground">{ord.lots.toFixed(2)}L</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                        <div>
                          Trigger: <span className="text-foreground">{ord.triggerPrice}</span>
                        </div>
                        <div>
                          SL / TP: <span className="text-foreground">{ord.stopLoss} / {ord.takeProfit}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => onFillPending(ord.id)}
                        >
                          Simulate Fill
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 text-xs" asChild>
                          <Link href={`/order-detail?id=${ord.id}`}>Inspect</Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-destructive"
                          onClick={() => onCancelPending(ord.id)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
