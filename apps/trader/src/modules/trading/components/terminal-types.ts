"use client";

import { getSymbolDecimals, getSymbolPipStep } from "@pfaas/platform-core";

export type TerminalTimeframe = "1m" | "5m" | "15m" | "30m" | "1H" | "4H" | "1D";

export type ChartDisplayStyle = "candles" | "hollow" | "heikin-ashi" | "area";

export type DrawingTool = "crosshair" | "hline" | "trendline" | "fib" | "ruler" | "alert";

export type FeedSpeedMs = 0 | 500 | 1000 | 2000;

export interface OhlcBar {
  ts: number; // epoch seconds
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface ChartDrawing {
  id: string;
  symbol: string;
  kind: "hline" | "trendline" | "fib" | "ruler";
  p1: { index: number; price: number };
  p2?: { index: number; price: number };
  label?: string;
}

export interface TerminalWorkspacePrefs {
  favorites: string[];
  showWatchlist: boolean;
  showOrderDesk: boolean;
  showBlotter: boolean;
  oneClickEnabled: boolean;
  soundEnabled: boolean;
  showChartQuickTrade: boolean;
  feedSpeedMs: FeedSpeedMs;
}

export const TERMINAL_PREFS_KEY = "pfaas:trader:terminal-prefs:v1";

export const DEFAULT_TERMINAL_PREFS: TerminalWorkspacePrefs = {
  favorites: ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"],
  showWatchlist: true,
  showOrderDesk: true,
  showBlotter: true,
  oneClickEnabled: true,
  soundEnabled: false,
  showChartQuickTrade: true,
  feedSpeedMs: 1000,
};

export function loadTerminalPrefs(): TerminalWorkspacePrefs {
  if (typeof window === "undefined") return DEFAULT_TERMINAL_PREFS;
  try {
    const raw = window.localStorage.getItem(TERMINAL_PREFS_KEY);
    if (!raw) return DEFAULT_TERMINAL_PREFS;
    const parsed = JSON.parse(raw) as Partial<TerminalWorkspacePrefs>;
    return {
      ...DEFAULT_TERMINAL_PREFS,
      ...parsed,
      favorites: Array.isArray(parsed.favorites)
        ? parsed.favorites
        : DEFAULT_TERMINAL_PREFS.favorites,
    };
  } catch {
    return DEFAULT_TERMINAL_PREFS;
  }
}

export function saveTerminalPrefs(prefs: TerminalWorkspacePrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TERMINAL_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore quota errors */
  }
}

export const TIMEFRAME_SECONDS: Record<TerminalTimeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1H": 3600,
  "4H": 14400,
  "1D": 86400,
};

export const TIMEFRAME_MULT: Record<TerminalTimeframe, number> = {
  "1m": 0.42,
  "5m": 0.72,
  "15m": 1.0,
  "30m": 1.3,
  "1H": 1.65,
  "4H": 2.45,
  "1D": 3.6,
};

export const ALL_TIMEFRAMES: TerminalTimeframe[] = [
  "1m",
  "5m",
  "15m",
  "30m",
  "1H",
  "4H",
  "1D",
];

/**
 * Splits a price string into institutional dealer segments:
 * prefix (normal), bigDigits (the primary 2 pip digits), pipette (trailing fractional digit if any).
 * Example: EURUSD 1.08412 -> { prefix: "1.08", big: "41", tail: "2" }
 */
export function splitDealerQuote(
  price: number,
  symbol: string,
): { prefix: string; big: string; tail: string } {
  const dec = getSymbolDecimals(symbol);
  const formatted = price.toFixed(dec);
  if (dec >= 5) {
    return {
      prefix: formatted.slice(0, formatted.length - 3),
      big: formatted.slice(formatted.length - 3, formatted.length - 1),
      tail: formatted.slice(formatted.length - 1),
    };
  }
  if (dec === 3) {
    return {
      prefix: formatted.slice(0, formatted.length - 3),
      big: formatted.slice(formatted.length - 3, formatted.length - 1),
      tail: formatted.slice(formatted.length - 1),
    };
  }
  if (dec === 2) {
    const dotIdx = formatted.indexOf(".");
    return {
      prefix: formatted.slice(0, Math.max(0, dotIdx + 1)),
      big: formatted.slice(dotIdx + 1),
      tail: "",
    };
  }
  if (dec === 1) {
    return {
      prefix: formatted.slice(0, Math.max(0, formatted.length - 4)),
      big: formatted.slice(Math.max(0, formatted.length - 4)),
      tail: "",
    };
  }
  return { prefix: "", big: formatted, tail: "" };
}

export function computeEma(values: number[], period: number): number[] {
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

export function computeBollinger(
  values: number[],
  period = 20,
  mult = 2,
): { upper: number[]; mid: number[]; lower: number[] } {
  const upper: number[] = [];
  const mid: number[] = [];
  const lower: number[] = [];
  for (let i = 0; i < values.length; i += 1) {
    const start = Math.max(0, i - period + 1);
    const slice = values.slice(start, i + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
    const variance =
      slice.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) /
      Math.max(1, slice.length);
    const std = Math.sqrt(variance);
    mid.push(mean);
    upper.push(mean + mult * std);
    lower.push(mean - mult * std);
  }
  return { upper, mid, lower };
}

export function computeRsi(values: number[], period = 14): number[] {
  if (values.length === 0) return [];
  const out: number[] = [50];
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    const gain = Math.max(0, diff);
    const loss = Math.max(0, -diff);
    if (i <= period) {
      avgGain += gain / period;
      avgLoss += loss / period;
    } else {
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
    }
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    out.push(Number((100 - 100 / (1 + rs)).toFixed(1)));
  }
  return out;
}

export function computeHeikinAshi(bars: OhlcBar[]): OhlcBar[] {
  const result: OhlcBar[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const haClose = (b.o + b.h + b.l + b.c) / 4;
    const prev = result[i - 1];
    const haOpen = prev ? (prev.o + prev.c) / 2 : (b.o + b.c) / 2;
    const haHigh = Math.max(b.h, haOpen, haClose);
    const haLow = Math.min(b.l, haOpen, haClose);
    result.push({ ts: b.ts, o: haOpen, h: haHigh, l: haLow, c: haClose, v: b.v });
  }
  return result;
}

export function computeVwap(bars: OhlcBar[]): number[] {
  let cumPv = 0;
  let cumV = 0;
  const out: number[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const typical = (b.h + b.l + b.c) / 3;
    cumPv += typical * b.v;
    cumV += b.v;
    out.push(cumPv / Math.max(1, cumV));
  }
  return out;
}

export interface DepthLevel {
  price: number;
  lots: number;
  cumLots: number;
  ratio: number;
}

/**
 * Generates deterministic, live-fluctuating L2 Order Book levels around current Bid/Ask.
 */
export function buildDepthOfMarket(
  symbol: string,
  bid: number,
  ask: number,
  levels = 6,
): { asks: DepthLevel[]; bids: DepthLevel[] } {
  const dec = getSymbolDecimals(symbol);
  const pip = getSymbolPipStep(symbol);
  const step = pip * (symbol === "BTCUSD" ? 4 : symbol === "XAUUSD" ? 1.5 : 0.6);
  const seed = Math.round((bid + ask) * 1000) % 997;

  const rawAsks: Array<{ price: number; lots: number }> = [];
  const rawBids: Array<{ price: number; lots: number }> = [];

  for (let i = 0; i < levels; i += 1) {
    const askPrice = Number((ask + i * step).toFixed(dec));
    const bidPrice = Number((bid - i * step).toFixed(dec));
    const askLots = Number(
      (2.5 + ((Math.abs(Math.sin(seed + i * 2.1)) * 18 + i * 3.4) % 24)).toFixed(2),
    );
    const bidLots = Number(
      (2.5 + ((Math.abs(Math.cos(seed + i * 1.7)) * 18 + i * 3.2) % 24)).toFixed(2),
    );
    rawAsks.push({ price: askPrice, lots: askLots });
    rawBids.push({ price: bidPrice, lots: bidLots });
  }

  let cumAsk = 0;
  const asksWithCum = rawAsks.map((lvl) => {
    cumAsk = Number((cumAsk + lvl.lots).toFixed(2));
    return { ...lvl, cumLots: cumAsk };
  });
  let cumBid = 0;
  const bidsWithCum = rawBids.map((lvl) => {
    cumBid = Number((cumBid + lvl.lots).toFixed(2));
    return { ...lvl, cumLots: cumBid };
  });

  const maxCum = Math.max(cumAsk, cumBid, 1);
  return {
    asks: asksWithCum
      .map((l) => ({ ...l, ratio: l.cumLots / maxCum }))
      .reverse(), // highest ask on top, best ask right above spread
    bids: bidsWithCum.map((l) => ({ ...l, ratio: l.cumLots / maxCum })),
  };
}

/**
 * Generates deterministic 100-bar OHLCV series ending near `anchorPrice`.
 */
export function generateHistoricalBars(
  symbol: string,
  timeframe: TerminalTimeframe,
  anchorPrice: number,
  count = 100,
): OhlcBar[] {
  const pip = getSymbolPipStep(symbol);
  const dec = getSymbolDecimals(symbol);
  const tfMult = TIMEFRAME_MULT[timeframe];
  const tfSec = TIMEFRAME_SECONDS[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const alignedNow = nowSec - (nowSec % tfSec);

  const seed =
    symbol.split("").reduce((s, ch) => s + ch.charCodeAt(0) * 7, 0) +
    timeframe.split("").reduce((s, ch) => s + ch.charCodeAt(0) * 13, 0);

  const deltas: number[] = [];
  for (let i = 0; i < count - 1; i += 1) {
    const macro = Math.sin((i + seed) * 0.14) * 9;
    const micro = Math.cos((i + seed) * 0.58) * 5.5;
    const impulse = Math.sin((i + seed) * 1.43) * 3.2;
    deltas.push((macro + micro + impulse + 0.35) * pip * tfMult);
  }
  const totalDrift = deltas.reduce((s, d) => s + d, 0);
  let prev = anchorPrice - totalDrift;

  const bars: OhlcBar[] = [];
  for (let i = 0; i < count - 1; i += 1) {
    const o = Number(prev.toFixed(dec));
    const c = Number((o + deltas[i]).toFixed(dec));
    const body = Math.abs(c - o);
    const wickHi =
      (Math.abs(Math.cos(i * 1.17 + seed)) * 5.5 + 1.8) * pip * tfMult + body * 0.18;
    const wickLo =
      (Math.abs(Math.sin(i * 1.31 + seed)) * 5.5 + 1.8) * pip * tfMult + body * 0.18;
    const h = Number((Math.max(o, c) + wickHi).toFixed(dec));
    const l = Number((Math.min(o, c) - wickLo).toFixed(dec));
    const v = Math.round(
      140 + Math.abs(Math.sin(i * 0.63 + seed)) * 420 + (body / Math.max(pip, 0.0001)) * 14,
    );
    bars.push({
      ts: alignedNow - (count - 1 - i) * tfSec,
      o,
      h,
      l,
      c,
      v,
    });
    prev = c;
  }

  // Final active bar starts at prev
  const openFinal = Number(prev.toFixed(dec));
  bars.push({
    ts: alignedNow,
    o: openFinal,
    h: Number(Math.max(openFinal, anchorPrice).toFixed(dec)),
    l: Number(Math.min(openFinal, anchorPrice).toFixed(dec)),
    c: Number(anchorPrice.toFixed(dec)),
    v: 210,
  });

  return bars;
}

export function formatBarTimeLabel(tsSec: number, timeframe: TerminalTimeframe): string {
  const d = new Date(tsSec * 1000);
  if (timeframe === "1D") {
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  }
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  if (timeframe === "4H") {
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${day}d ${hh}:00`;
  }
  return `${hh}:${mm}`;
}

export function formatUtcCountdown(secondsLeft: number): string {
  const clamped = Math.max(0, Math.floor(secondsLeft));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Lightweight, zero-asset Web Audio API execution chimes (fill / alert / error).
 */
export function playTerminalSound(kind: "fill" | "alert" | "error", enabled: boolean): void {
  if (!enabled || typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === "fill") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(990, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (kind === "alert") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1174, now + 0.09);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.linearRampToValueAtTime(150, now + 0.14);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
    }
    window.setTimeout(() => {
      void ctx.close();
    }, 350);
  } catch {
    /* ignore blocked audio context */
  }
}
