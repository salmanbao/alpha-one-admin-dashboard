"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Award, Lock, Megaphone, MonitorOff, ShieldAlert } from "lucide-react";
import {
  computeDrawdownHeadroom,
  computePositionMetrics,
  computeProportionalCopyLots,
  detectCrossAccountHedge,
  evaluateNewsBlackout,
  getSymbolDecimals,
  getSymbolPipStep,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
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
import { parseTerminalQueryParams } from "@/lib/trader-flow-helpers";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";
import { useTerminalGovernance } from "@/lib/use-terminal-governance";
import { useAccountPayoutLock } from "@/lib/use-ui-preferences";
import {
  ECONOMIC_CALENDAR_EVENTS,
  addPriceAlert,
  cancelAllPendingOrders,
  cancelPendingOrder,
  closeLosingPositions,
  closeProfitablePositions,
  dismissLifecycleAlert,
  doubleUpPosition,
  fillPendingOrderNow,
  flattenAllPositions,
  getActiveAccount,
  movePositionToBreakeven,
  partialClosePosition,
  partialClosePositionPercent,
  placeSimulatedOrder,
  promoteEvaluationAccount,
  removePriceAlert,
  reversePosition,
  setPositionTrailingStop,
  simulateMarketTick,
  togglePriceAlert,
  updatePendingOrder,
  updatePositionLevels,
  useTraderStore,
} from "@/lib/trader-store";
import { TerminalBlotterDock } from "../components/terminal-blotter-dock";
import { TerminalOrderPanel } from "../components/terminal-order-panel";
import { TerminalProChart } from "../components/terminal-pro-chart";
import { TerminalTelemetryBar } from "../components/terminal-telemetry-bar";
import {
  DEFAULT_TERMINAL_PREFS,
  loadTerminalPrefs,
  playTerminalSound,
  saveTerminalPrefs,
  type FeedSpeedMs,
  type TerminalTimeframe,
  type TerminalWorkspacePrefs,
} from "../components/terminal-types";
import { TerminalWatchlistPanel } from "../components/terminal-watchlist-panel";

function defaultLevelsForSymbol(
  symbol: string,
  side: "BUY" | "SELL",
  bid: number,
  ask: number,
  customRiskPips?: number | null,
) {
  const pip = getSymbolPipStep(symbol);
  const decimals = getSymbolDecimals(symbol);
  const entry = side === "BUY" ? ask : bid;
  const riskPips =
    customRiskPips && customRiskPips >= 1
      ? customRiskPips
      : symbol === "XAUUSD"
        ? 90
        : symbol === "NAS100" || symbol === "US30" || symbol === "SPX500"
          ? 45
          : symbol === "BTCUSD"
            ? 450
            : symbol === "ETHUSD"
              ? 35
              : 28;
  const rewardPips = riskPips * 2;
  const sl = side === "BUY" ? entry - riskPips * pip : entry + riskPips * pip;
  const tp = side === "BUY" ? entry + rewardPips * pip : entry - rewardPips * pip;
  return {
    sl: String(Number(sl.toFixed(decimals))),
    tp: String(Number(tp.toFixed(decimals))),
  };
}

export function WebTerminalPage() {
  const store = useTraderStore();
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();
  const { config: archetypeConfig, ops: archetypeOps } = useTenantArchetype();
  const { policy: terminalPolicy } = useTerminalGovernance();
  const active = getActiveAccount(store);
  const payoutLock = useAccountPayoutLock(active.id);
  const effectiveCloseOnly = terminalPolicy.closeOnlyMode || Boolean(payoutLock);

  const parsedQuery = parseTerminalQueryParams(
    params,
    store.quotes.map((q) => q.symbol),
  );
  const initialQuote =
    store.quotes.find((q) => q.symbol === parsedQuery.symbol) ?? store.quotes[0];
  const initialLevels = defaultLevelsForSymbol(
    initialQuote.symbol,
    parsedQuery.side,
    initialQuote.bid,
    initialQuote.ask,
    parsedQuery.slPips,
  );

  // Persisted workspace preferences
  const [prefs, setPrefs] = useState<TerminalWorkspacePrefs>(() => loadTerminalPrefs());
  const [focusMode, setFocusMode] = useState(false);

  const updatePrefs = useCallback(
    (updater: (prev: TerminalWorkspacePrefs) => TerminalWorkspacePrefs) => {
      setPrefs((prev) => {
        const next = updater(prev);
        saveTerminalPrefs(next);
        return next;
      });
    },
    [],
  );

  // Ticket & Chart State
  const [symbol, setSymbol] = useState(initialQuote.symbol);
  const [side, setSide] = useState<"BUY" | "SELL">(parsedQuery.side);
  const [orderKind, setOrderKind] = useState<"MARKET" | "LIMIT" | "STOP">("MARKET");
  const [timeframe, setTimeframe] = useState<TerminalTimeframe>(() => {
    const map: Record<string, TerminalTimeframe> = {
      "1m": "1m",
      "5m": "5m",
      "15m": "15m",
      "1h": "1H",
      "4h": "4H",
      "1d": "1D",
    };
    return map[terminalPolicy.defaultTimeframe] ?? "15m";
  });
  const [lots, setLots] = useState(parsedQuery.lots ?? "1.00");
  const [limitPrice, setLimitPrice] = useState("");
  const [stopLoss, setStopLoss] = useState(initialLevels.sl);
  const [takeProfit, setTakeProfit] = useState(initialLevels.tp);
  const [trailingStopPips, setTrailingStopPips] = useState("");
  const [timeInForce, setTimeInForce] = useState<"GTC" | "DAY" | "IOC">("GTC");
  const [orderComment, setOrderComment] = useState("");
  const [prefillBannerDismissed, setPrefillBannerDismissed] = useState(false);
  const [pendingWarningOrder, setPendingWarningOrder] = useState<{
    payload: Parameters<typeof placeSimulatedOrder>[0];
    warnings: string[];
    label: string;
  } | null>(null);

  const hasCalcPrefill = Boolean(parsedQuery.lots || parsedQuery.slPips);
  const quote = store.quotes.find((q) => q.symbol === symbol) ?? store.quotes[0];

  const openPositions = useMemo(
    () => store.positions.filter((p) => p.accountId === active.id),
    [active.id, store.positions],
  );
  const pendingOrders = useMemo(
    () => store.pendingOrders.filter((o) => o.accountId === active.id),
    [active.id, store.pendingOrders],
  );
  const closedTrades = useMemo(
    () => store.closedTrades.filter((t) => t.accountId === active.id),
    [active.id, store.closedTrades],
  );
  const accountLogs = useMemo(
    () => store.executionLog.filter((l) => l.accountId === active.id || l.category === "system"),
    [active.id, store.executionLog],
  );

  // Own-Account Proportional Trade Copier & Cross-Account Hedging Guardrail
  const followerAccounts = useMemo(
    () => store.accounts.filter((a) => a.id !== active.id && a.status === "active"),
    [active.id, store.accounts],
  );
  const [copierEnabled, setCopierEnabled] = useState(false);
  const [copierFollowers, setCopierFollowers] = useState<string[]>([]);
  const activeCopierFollowers = useMemo(
    () => copierFollowers.filter((id) => followerAccounts.some((a) => a.id === id)),
    [copierFollowers, followerAccounts],
  );
  const hedgeWarning = useMemo(
    () => detectCrossAccountHedge(active.id, symbol, side, store.positions),
    [active.id, side, store.positions, symbol],
  );

  const effectiveSoundEnabled =
    prefs.soundEnabled && terminalPolicy.features.keyboard_hotkeys;

  // Tick processing helper (used by both auto-stream and manual stress-test controls)
  const runTick = useCallback(
    (bias: "favorable" | "adverse" | "random") => {
      const res = simulateMarketTick(bias);
      if (res.filledOrders.length > 0) {
        playTerminalSound("fill", effectiveSoundEnabled);
        toast({
          title: `Working order filled (${res.filledOrders.join(", ")})`,
          description: "Converted to live open position on execution blotter.",
        });
      }
      if (res.autoClosedTrades.length > 0) {
        playTerminalSound("fill", effectiveSoundEnabled);
        const first = res.autoClosedTrades[0];
        toast({
          title: `${first.setupTag}: ${first.symbol}`,
          description: `Closed at ${first.exitPrice} (${formatUsd(first.netPnl, true)}).`,
        });
      }
      if (res.triggeredAlerts.length > 0) {
        playTerminalSound("alert", effectiveSoundEnabled);
        const firstAlr = res.triggeredAlerts[0];
        toast({
          title: `Price Alert Triggered: ${firstAlr.symbol}`,
          description: `${firstAlr.symbol} crossed ${firstAlr.condition} ${firstAlr.targetPrice}${
            firstAlr.note ? ` · ${firstAlr.note}` : ""
          }`,
        });
      }
    },
    [effectiveSoundEnabled, toast],
  );

  // Live quote stream interval
  useEffect(() => {
    if (prefs.feedSpeedMs <= 0) return;
    const id = window.setInterval(() => {
      runTick("random");
    }, prefs.feedSpeedMs);
    return () => window.clearInterval(id);
  }, [prefs.feedSpeedMs, runTick]);

  // Derived Telemetry: Floating PnL, Used Margin, Free Margin, Margin Level, Drawdown Headroom
  const floatingPnl = useMemo(
    () => openPositions.reduce((sum, p) => sum + p.unrealizedPnl, 0),
    [openPositions],
  );
  const usedMargin = useMemo(
    () =>
      openPositions.reduce((sum, p) => {
        const pq = store.quotes.find((item) => item.symbol === p.symbol) ?? quote;
        const pm = computePositionMetrics({
          symbol: p.symbol,
          side: p.side,
          lots: p.lots,
          entryPrice: p.openPrice,
          currentPrice: p.currentPrice,
          stopLoss: p.stopLoss,
          takeProfit: p.takeProfit,
          pipValuePerLot: pq.pipValuePerLot,
          contractSizeUsd: pq.contractSizeUsd,
          leverage: active.leverage,
        });
        return sum + pm.marginRequiredUsd;
      }, 0),
    [active.leverage, openPositions, quote, store.quotes],
  );
  const freeMargin = Math.max(0, Number((active.equity - usedMargin).toFixed(2)));
  const marginLevelPct = usedMargin > 0 ? Number(((active.equity / usedMargin) * 100).toFixed(1)) : null;

  const entryPrice =
    (orderKind === "LIMIT" || orderKind === "STOP") && Number(limitPrice) > 0
      ? Number(limitPrice)
      : side === "BUY"
        ? quote.ask
        : quote.bid;

  const previewMetrics = computePositionMetrics({
    symbol: quote.symbol,
    side,
    lots: Math.max(0.01, Number(lots) || 0.1),
    entryPrice,
    currentPrice: entryPrice,
    stopLoss: Number(stopLoss) || 0,
    takeProfit: Number(takeProfit) || 0,
    pipValuePerLot: quote.pipValuePerLot,
    contractSizeUsd: quote.contractSizeUsd,
    leverage: active.leverage,
  });

  const dd = computeDrawdownHeadroom({
    startingBalance: active.startingBalance,
    balance: active.balance,
    equity: active.equity,
    dailyStartEquity: active.dailyStartEquity,
    maxDailyLossPct: active.maxDailyLossPct,
    maxDrawdownPct: active.maxDrawdownPct,
    profitTargetPct: active.profitTargetPct,
    trailingDrawdown: active.trailingDrawdown,
    highWaterMarkEquity: active.highWaterMarkEquity,
  });

  const newsGuard = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
  const heldAndFocusedSymbols = useMemo(() => {
    const syms = new Set<string>([symbol.toUpperCase()]);
    openPositions.forEach((p) => syms.add(p.symbol.toUpperCase()));
    return syms;
  }, [openPositions, symbol]);
  const relevantEmbargoEvents = useMemo(
    () =>
      archetypeOps.newsEvents.filter((ev) =>
        ev.affectedSymbols.some((s) => heldAndFocusedSymbols.has(s.toUpperCase())),
      ),
    [archetypeOps.newsEvents, heldAndFocusedSymbols],
  );

  const switchSymbolOrSide = useCallback(
    (nextSymbol: string, nextSide: "BUY" | "SELL") => {
      const q = store.quotes.find((item) => item.symbol === nextSymbol) ?? quote;
      const lv = defaultLevelsForSymbol(nextSymbol, nextSide, q.bid, q.ask);
      setSymbol(nextSymbol);
      setSide(nextSide);
      setStopLoss(lv.sl);
      setTakeProfit(lv.tp);
      if (orderKind !== "MARKET") {
        const dec = getSymbolDecimals(nextSymbol);
        const pip = getSymbolPipStep(nextSymbol);
        const offset =
          nextSide === "BUY"
            ? orderKind === "LIMIT"
              ? -12
              : 12
            : orderKind === "LIMIT"
              ? 12
              : -12;
        setLimitPrice(
          String(Number(((nextSide === "BUY" ? q.ask : q.bid) + offset * pip).toFixed(dec))),
        );
      }
    },
    [orderKind, quote, store.quotes],
  );

  const handleChangeOrderKind = (nextKind: "MARKET" | "LIMIT" | "STOP") => {
    setOrderKind(nextKind);
    if (nextKind !== "MARKET") {
      const dec = getSymbolDecimals(symbol);
      const pip = getSymbolPipStep(symbol);
      const delta =
        side === "BUY"
          ? nextKind === "LIMIT"
            ? -12
            : 12
          : nextKind === "LIMIT"
            ? 12
            : -12;
      setLimitPrice(
        String(Number(((side === "BUY" ? quote.ask : quote.bid) + delta * pip).toFixed(dec))),
      );
    }
  };

  const applyDollarRiskSizing = (usdAmount: number) => {
    if (!Number.isFinite(usdAmount) || usdAmount <= 0) return;
    const slPipsSafe = Math.max(5, previewMetrics.slPips || 25);
    const computed = Math.max(
      0.01,
      Math.min(
        terminalPolicy.maxOrderLots,
        Number((usdAmount / (slPipsSafe * quote.pipValuePerLot)).toFixed(2)),
      ),
    );
    setLots(computed.toFixed(2));
  };

  const handleChartDragLevel = (line: "entry" | "sl" | "tp", nextPrice: number) => {
    if (line === "sl") {
      setStopLoss(String(nextPrice));
    } else if (line === "tp") {
      setTakeProfit(String(nextPrice));
    } else {
      if (orderKind === "MARKET") {
        const refPrice = side === "BUY" ? quote.ask : quote.bid;
        const nextKind: "LIMIT" | "STOP" =
          side === "BUY"
            ? nextPrice < refPrice
              ? "LIMIT"
              : "STOP"
            : nextPrice > refPrice
              ? "LIMIT"
              : "STOP";
        setOrderKind(nextKind);
      }
      setLimitPrice(String(nextPrice));
    }
  };

  const executeOrderPayload = useCallback(
    (payload: Parameters<typeof placeSimulatedOrder>[0], label: string) => {
      if (!terminalPolicy.terminalEnabled) {
        toast({
          title: "Web Terminal disabled",
          description: "Trading via the Web Terminal is currently unavailable for your firm.",
          variant: "destructive",
        });
        return;
      }
      if (payoutLock) {
        playTerminalSound("error", effectiveSoundEnabled);
        toast({
          title: `Account ${active.id} locked during payout review`,
          description: `${payoutLock.reason} (${payoutLock.payoutId})`,
          variant: "destructive",
        });
        return;
      }
      if (terminalPolicy.closeOnlyMode) {
        playTerminalSound("error", effectiveSoundEnabled);
        toast({
          title: "Close-Only mode active",
          description:
            terminalPolicy.closeOnlySource === "platform"
              ? "New entries are temporarily paused by Platform Risk Operations. Existing positions may still be closed."
              : "New entries are temporarily paused by your Prop Firm. Existing positions may still be closed.",
          variant: "destructive",
        });
        return;
      }
      if (payload.orderKind !== "MARKET" && !terminalPolicy.features.pending_orders) {
        playTerminalSound("error", effectiveSoundEnabled);
        toast({
          title: "Pending orders disabled",
          description: "Limit and Stop working orders are currently disabled for your desk.",
          variant: "destructive",
        });
        return;
      }
      if (payload.lots > terminalPolicy.maxOrderLots) {
        playTerminalSound("error", effectiveSoundEnabled);
        toast({
          title: "Order size exceeds desk limit",
          description: `Maximum order size is capped at ${terminalPolicy.maxOrderLots} ${archetypeConfig.terminology.sizeUnit}.`,
          variant: "destructive",
        });
        return;
      }
      if (openPositions.length >= terminalPolicy.maxOpenPositions) {
        playTerminalSound("error", effectiveSoundEnabled);
        toast({
          title: "Open position ceiling reached",
          description: `Desk policy caps concurrent open positions at ${terminalPolicy.maxOpenPositions}.`,
          variant: "destructive",
        });
        return;
      }
      if (terminalPolicy.requireStopLoss && (!payload.stopLoss || payload.stopLoss <= 0)) {
        playTerminalSound("error", effectiveSoundEnabled);
        toast({
          title: "Stop-Loss required",
          description: "Your Prop Firm requires a protective Stop-Loss on every new order.",
          variant: "destructive",
        });
        return;
      }

      const sanitizedPayload: Parameters<typeof placeSimulatedOrder>[0] = {
        ...payload,
        trailingStopPips: terminalPolicy.features.trailing_stops
          ? payload.trailingStopPips
          : undefined,
      };

      const res = placeSimulatedOrder(sanitizedPayload);
      if (!res.ok) {
        if (res.code === "WARNING" && res.warnings && res.warnings.length > 0) {
          playTerminalSound("alert", effectiveSoundEnabled);
          setPendingWarningOrder({ payload: sanitizedPayload, warnings: res.warnings, label });
          return;
        }
        playTerminalSound("error", effectiveSoundEnabled);
        toast({ title: "Order rejected", description: res.message, variant: "destructive" });
        return;
      }
      playTerminalSound("fill", effectiveSoundEnabled);
      let replicatedCount = 0;
      if (
        terminalPolicy.features.own_account_copier &&
        copierEnabled &&
        activeCopierFollowers.length > 0 &&
        sanitizedPayload.accountId === active.id
      ) {
        for (const fid of activeCopierFollowers) {
          const followerAcc = followerAccounts.find((a) => a.id === fid);
          if (!followerAcc) continue;
          const scaledLots = computeProportionalCopyLots(
            sanitizedPayload.lots,
            active.startingBalance,
            followerAcc.startingBalance,
          );
          const copyRes = placeSimulatedOrder({
            ...sanitizedPayload,
            accountId: fid,
            lots: scaledLots,
            comment: `[Own-Account Copier ← ${active.id}] ${sanitizedPayload.comment ?? ""}`.trim(),
            overrideWarnings: true,
          });
          if (copyRes.ok) replicatedCount += 1;
        }
      }
      toast({
        title: `${label} routed`,
        description:
          replicatedCount > 0
            ? `Ticket ${res.id} confirmed on ${active.id} + proportionally copied to ${replicatedCount} follower ${replicatedCount === 1 ? "account" : "accounts"}.`
            : `Ticket ${res.id} confirmed on ${active.id}.`,
      });
    },
    [
      active.id,
      active.startingBalance,
      activeCopierFollowers,
      archetypeConfig.terminology.sizeUnit,
      copierEnabled,
      effectiveSoundEnabled,
      followerAccounts,
      openPositions.length,
      payoutLock,
      terminalPolicy,
      toast,
    ],
  );

  const handleOneClickExecute = useCallback(
    (execSide: "BUY" | "SELL", targetSymbol?: string) => {
      if (!terminalPolicy.features.one_click_trading) {
        toast({
          title: "1-Click trading disabled",
          description: "Use the standard Order Ticket to confirm entries.",
        });
        return;
      }
      const sym = targetSymbol ?? symbol;
      const targetQ = store.quotes.find((item) => item.symbol === sym) ?? quote;
      const lv =
        sym === symbol && execSide === side
          ? { sl: Number(stopLoss) || 0, tp: Number(takeProfit) || 0 }
          : (() => {
              const auto = defaultLevelsForSymbol(sym, execSide, targetQ.bid, targetQ.ask);
              return { sl: Number(auto.sl), tp: Number(auto.tp) };
            })();
      executeOrderPayload(
        {
          accountId: active.id,
          symbol: sym,
          side: execSide,
          lots: Math.max(0.01, Number(lots) || 0.1),
          orderKind: "MARKET",
          stopLoss: lv.sl,
          takeProfit: lv.tp,
          trailingStopPips: Number(trailingStopPips) || undefined,
          timeInForce,
          comment: orderComment || undefined,
        },
        `1-Click ${execSide} ${sym}`,
      );
    },
    [
      active.id,
      executeOrderPayload,
      lots,
      orderComment,
      quote,
      side,
      stopLoss,
      store.quotes,
      symbol,
      takeProfit,
      terminalPolicy.features.one_click_trading,
      timeInForce,
      toast,
      trailingStopPips,
    ],
  );

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedOrderKind = terminalPolicy.features.pending_orders ? orderKind : "MARKET";
    executeOrderPayload(
      {
        accountId: active.id,
        symbol,
        side,
        lots: Math.max(0.01, Number(lots) || 0.1),
        orderKind: resolvedOrderKind,
        limitPrice: limitPrice ? Number(limitPrice) : side === "BUY" ? quote.ask : quote.bid,
        stopLoss: Number(stopLoss) || 0,
        takeProfit: Number(takeProfit) || 0,
        trailingStopPips: Number(trailingStopPips) || undefined,
        timeInForce,
        comment: orderComment || undefined,
      },
      `${resolvedOrderKind} ${side} ${symbol}`,
    );
  };

  const handlePlaceDomOrder = (
    execSide: "BUY" | "SELL",
    kind: "LIMIT" | "STOP",
    price: number,
  ) => {
    if (!terminalPolicy.features.dom_ladder) {
      toast({
        title: "DOM Ladder disabled",
        description: "L2 Depth-of-Market execution is disabled for your desk.",
        variant: "destructive",
      });
      return;
    }
    const pip = getSymbolPipStep(symbol);
    const dec = getSymbolDecimals(symbol);
    const slDist = (previewMetrics.slPips || 25) * pip;
    const tpDist = (previewMetrics.tpPips || 50) * pip;
    const sl = Number((execSide === "BUY" ? price - slDist : price + slDist).toFixed(dec));
    const tp = Number((execSide === "BUY" ? price + tpDist : price - tpDist).toFixed(dec));
    executeOrderPayload(
      {
        accountId: active.id,
        symbol,
        side: execSide,
        lots: Math.max(0.01, Number(lots) || 0.1),
        orderKind: kind,
        limitPrice: price,
        stopLoss: sl,
        takeProfit: tp,
        timeInForce,
        comment: "DOM Ladder",
      },
      `DOM ${execSide} ${kind} ${symbol} @ ${price.toFixed(dec)}`,
    );
  };

  // Pro Keyboard Hotkeys (Shift+B, Shift+S, Space)
  useEffect(() => {
    if (!terminalPolicy.terminalEnabled || !terminalPolicy.features.keyboard_hotkeys) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.shiftKey && (e.key === "B" || e.key === "b")) {
        if (!terminalPolicy.features.one_click_trading || effectiveCloseOnly) return;
        e.preventDefault();
        handleOneClickExecute("BUY");
      } else if (e.shiftKey && (e.key === "S" || e.key === "s")) {
        if (!terminalPolicy.features.one_click_trading || effectiveCloseOnly) return;
        e.preventDefault();
        handleOneClickExecute("SELL");
      } else if (e.code === "Space" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        updatePrefs((prev) => ({
          ...prev,
          feedSpeedMs: prev.feedSpeedMs > 0 ? 0 : DEFAULT_TERMINAL_PREFS.feedSpeedMs,
        }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    effectiveCloseOnly,
    handleOneClickExecute,
    terminalPolicy.features.keyboard_hotkeys,
    terminalPolicy.features.one_click_trading,
    terminalPolicy.terminalEnabled,
    updatePrefs,
  ]);

  if (!terminalPolicy.terminalEnabled) {
    const isPlatformDisabled = terminalPolicy.disabledReason === "disabled_by_platform";
    return (
      <div className="mx-auto flex max-w-2xl flex-col items-center justify-center py-14 text-center">
        <div className="w-full rounded-xl border border-border bg-card p-8 shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-muted/50 text-muted-foreground">
            {isPlatformDisabled ? <Lock className="h-5 w-5" /> : <MonitorOff className="h-5 w-5" />}
          </div>
          <h1 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
            Web Trading Terminal Unavailable
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {isPlatformDisabled
              ? "The embedded Web Trading Terminal is not enabled on your prop firm's current platform tier. Use your desktop or mobile broker credentials to place trades."
              : "Your prop firm has temporarily paused access to the embedded Web Trading Terminal. Please check your broker credentials or contact firm support."}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Button asChild>
              <Link href="/dashboard">Back to Dashboard</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/trading-credentials">View Broker Credentials</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        focusMode
          ? "fixed inset-0 z-50 flex flex-col gap-2 overflow-y-auto bg-background p-2.5"
          : "flex flex-col gap-2.5"
      }
    >
      {/* Top Institutional Telemetry & Prop-Firm Risk Strip */}
      <TerminalTelemetryBar
        account={active}
        dd={dd}
        floatingPnl={floatingPnl}
        usedMargin={usedMargin}
        freeMargin={freeMargin}
        marginLevelPct={marginLevelPct}
        feedSpeedMs={prefs.feedSpeedMs}
        soundEnabled={prefs.soundEnabled}
        focusMode={focusMode}
        showWatchlist={prefs.showWatchlist}
        showOrderDesk={prefs.showOrderDesk}
        showBlotter={prefs.showBlotter}
        onChangeFeedSpeed={(ms: FeedSpeedMs) =>
          updatePrefs((p) => ({ ...p, feedSpeedMs: ms }))
        }
        onStepTick={(bias) => {
          runTick(bias);
          toast({ title: `Applied ${bias} market tick` });
        }}
        onToggleSound={() =>
          updatePrefs((p) => ({ ...p, soundEnabled: !p.soundEnabled }))
        }
        onToggleFocusMode={() => setFocusMode((v) => !v)}
        onTogglePanel={(panel) =>
          updatePrefs((p) => ({
            ...p,
            showWatchlist: panel === "watchlist" ? !p.showWatchlist : p.showWatchlist,
            showOrderDesk: panel === "orderDesk" ? !p.showOrderDesk : p.showOrderDesk,
            showBlotter: panel === "blotter" ? !p.showBlotter : p.showBlotter,
          }))
        }
        allowHotkeysAndSound={terminalPolicy.features.keyboard_hotkeys}
        closeOnlyMode={effectiveCloseOnly}
        closeOnlySource={terminalPolicy.closeOnlySource}
      />

      {/* Active Pending-Payout Account Lock Overlay */}
      {payoutLock ? (
        <div
          data-testid="terminal-payout-lock-overlay"
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3.5 py-2 text-xs text-amber-950 dark:bg-amber-950/60 dark:text-amber-100"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <span>
              <strong>Order Ticket Locked — Payout Audit ({payoutLock.payoutId}):</strong>{" "}
              {payoutLock.reason} New entries are disabled until Finance settles your withdrawal.
            </span>
          </div>
          <Link
            href="/payout-history"
            className="shrink-0 font-semibold text-amber-900 underline-offset-2 hover:underline dark:text-amber-200"
          >
            View Payout Status →
          </Link>
        </div>
      ) : null}

      {/* Active Close-Only Policy Banner */}
      {terminalPolicy.closeOnlyMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/45 bg-amber-500/10 px-3 py-1.5 text-[11px]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Close-Only Mode Active:</strong>{" "}
              {terminalPolicy.closeOnlySource === "platform"
                ? "Platform Risk Operations has paused new entries across this desk. You can still manage and close open positions."
                : "Your Prop Firm has placed the Web Terminal in Close-Only mode. You can still manage and close open positions."}
            </span>
          </div>
        </div>
      ) : null}

      {/* Firm Desk Notice Banner */}
      {terminalPolicy.announcementBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/35 bg-sky-500/[0.08] px-3 py-1.5 text-[11px]">
          <div className="flex items-center gap-2">
            <Megaphone className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
            <span>
              <strong>Desk Notice:</strong> {terminalPolicy.announcementBanner}
            </span>
          </div>
        </div>
      ) : null}

      {/* Live Restricted News Embargo Banner (filtered to held & active chart symbols) */}
      {(active.phase === "funded" && newsGuard.restrictedActive && newsGuard.activeEvent) ||
      relevantEmbargoEvents.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/45 bg-amber-500/10 px-3 py-1.5 text-[11px]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Restricted News Banner:</strong>{" "}
              {relevantEmbargoEvents[0]
                ? `${relevantEmbargoEvents[0].title} (${relevantEmbargoEvents[0].currencyOrAsset}) in ${relevantEmbargoEvents[0].minutesFromNow}m affecting ${relevantEmbargoEvents[0].affectedSymbols.filter((s) => heldAndFocusedSymbols.has(s.toUpperCase())).join(", ") || symbol}.`
                : `${newsGuard.activeEvent?.title} (${newsGuard.activeEvent?.currency}) in ${newsGuard.activeEvent?.minutesUntil}m.`}
            </span>
          </div>
          <Link href="/economic-calendar" className="font-semibold text-primary hover:underline">
            Calendar →
          </Link>
        </div>
      ) : null}

      {/* Cross-Account Hedging Pre-Trade Warning Banner */}
      {hedgeWarning.detected ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-[11px]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Cross-Account Hedging Risk:</strong> {hedgeWarning.message}
            </span>
          </div>
          <Link href="/account-merge" className="font-semibold text-primary hover:underline">
            Consolidate Accounts →
          </Link>
        </div>
      ) : null}

      {/* Risk Calculator Prefill Notice */}
      {hasCalcPrefill && !prefillBannerDismissed ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/[0.07] px-3 py-1.5 text-[11px]">
          <span>
            <strong className="text-foreground">Risk Calculator Ticket Loaded:</strong> {symbol} ·{" "}
            {parsedQuery.lots ?? lots} lots
            {parsedQuery.slPips ? ` · ${parsedQuery.slPips}-pip SL (2R TP preset)` : ""}.
          </span>
          <button
            type="button"
            onClick={() => setPrefillBannerDismissed(true)}
            className="font-medium text-muted-foreground hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Main 3-Column Trading Workstation Cockpit */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
        {/* Left Dock: Watchlist / Contract Specs / News */}
        {prefs.showWatchlist ? (
          <div className="order-3 h-[420px] lg:order-1 lg:col-span-3 lg:h-[540px] xl:col-span-2">
            <TerminalWatchlistPanel
              quotes={store.quotes}
              activeSymbol={symbol}
              leverage={active.leverage}
              openPositions={openPositions}
              favorites={prefs.favorites}
              onToggleFavorite={(sym) =>
                updatePrefs((p) => ({
                  ...p,
                  favorites: p.favorites.includes(sym)
                    ? p.favorites.filter((s) => s !== sym)
                    : [...p.favorites, sym],
                }))
              }
              onSelectSymbol={(sym) => switchSymbolOrSide(sym, side)}
              onQuickTrade={(sym, execSide) => {
                switchSymbolOrSide(sym, execSide);
                if (
                  prefs.oneClickEnabled &&
                  terminalPolicy.features.one_click_trading &&
                  !terminalPolicy.closeOnlyMode
                ) {
                  handleOneClickExecute(execSide, sym);
                }
              }}
            />
          </div>
        ) : null}

        {/* Center Stage: Pro Interactive Candlestick Chart */}
        <div
          className={`order-1 lg:order-2 lg:h-[540px] ${
            prefs.showWatchlist && prefs.showOrderDesk
              ? "lg:col-span-6 xl:col-span-7"
              : prefs.showWatchlist || prefs.showOrderDesk
                ? "lg:col-span-9 xl:col-span-10"
                : "lg:col-span-12"
          }`}
        >
          <TerminalProChart
            quote={quote}
            side={side}
            lots={lots}
            orderKind={orderKind}
            entryOverride={
              orderKind !== "MARKET" && Number(limitPrice) > 0 ? Number(limitPrice) : undefined
            }
            stopLoss={Number(stopLoss) || 0}
            takeProfit={Number(takeProfit) || 0}
            timeframe={timeframe}
            openPositions={openPositions}
            pendingOrders={pendingOrders}
            priceAlerts={store.priceAlerts}
            accountDisabled={
              active.status === "breached" ||
              active.status === "locked" ||
              effectiveCloseOnly
            }
            showQuickTrade={prefs.showChartQuickTrade}
            onToggleQuickTrade={() =>
              updatePrefs((p) => ({ ...p, showChartQuickTrade: !p.showChartQuickTrade }))
            }
            onTimeframeChange={setTimeframe}
            onDragTicketLevel={handleChartDragLevel}
            onModifyPositionLevels={(posId, nextSl, nextTp) => {
              updatePositionLevels(posId, nextSl, nextTp);
            }}
            onQuickClosePosition={(posId) => {
              const closed = partialClosePosition(posId, 1);
              playTerminalSound("fill", effectiveSoundEnabled);
              toast({
                title: `Closed ${closed?.symbol ?? posId}`,
                description: closed ? `Settled for ${formatUsd(closed.netPnl, true)}` : undefined,
              });
            }}
            onModifyPendingTrigger={(orderId, nextTrigger) => {
              updatePendingOrder(orderId, { triggerPrice: nextTrigger });
            }}
            onCreateAlertAtPrice={(sym, condition, price) => {
              addPriceAlert({
                symbol: sym,
                condition,
                targetPrice: price,
                note: "Chart level alert",
              });
              playTerminalSound("alert", effectiveSoundEnabled);
              toast({
                title: `Price Alert Armed · ${sym}`,
                description: `Triggers when ${sym} crosses ${condition} ${price}.`,
              });
            }}
            onRemoveAlert={(alertId) => {
              removePriceAlert(alertId);
              toast({ title: "Price alert removed" });
            }}
            onQuickExecute={(execSide) => handleOneClickExecute(execSide)}
            onLotsChange={setLots}
            allowIndicators={terminalPolicy.features.technical_indicators}
            allowDrawingTools={terminalPolicy.features.drawing_tools}
            allowChartTrading={terminalPolicy.features.chart_trading}
            allowOneClick={terminalPolicy.features.one_click_trading && !effectiveCloseOnly}
            allowPriceAlerts={terminalPolicy.features.price_alerts}
          />
        </div>

        {/* Right Dock: Smart Order Desk & L2 DOM Ladder */}
        {prefs.showOrderDesk ? (
          <div className="order-2 lg:order-3 lg:col-span-3 lg:h-[540px] xl:col-span-3">
            <TerminalOrderPanel
              account={active}
              quote={quote}
              side={side}
              orderKind={orderKind}
              lots={lots}
              limitPrice={limitPrice}
              stopLoss={stopLoss}
              takeProfit={takeProfit}
              trailingStopPips={trailingStopPips}
              timeInForce={timeInForce}
              orderComment={orderComment}
              oneClickEnabled={prefs.oneClickEnabled}
              previewMetrics={previewMetrics}
              dd={dd}
              usedMargin={usedMargin}
              freeMargin={freeMargin}
              onToggleOneClick={() =>
                updatePrefs((p) => ({ ...p, oneClickEnabled: !p.oneClickEnabled }))
              }
              onChangeSide={(nextSide) => switchSymbolOrSide(symbol, nextSide)}
              onChangeOrderKind={handleChangeOrderKind}
              onChangeLots={setLots}
              onChangeLimitPrice={setLimitPrice}
              onChangeStopLoss={setStopLoss}
              onChangeTakeProfit={setTakeProfit}
              onChangeTrailingStopPips={setTrailingStopPips}
              onChangeTimeInForce={setTimeInForce}
              onChangeOrderComment={setOrderComment}
              onApplyDollarRisk={applyDollarRiskSizing}
              onOneClickExecute={(execSide) => handleOneClickExecute(execSide)}
              onSubmitOrder={handleSubmitOrder}
              onPlaceDomOrder={handlePlaceDomOrder}
              hedgeWarning={hedgeWarning}
              sizeUnitLabel={archetypeConfig.terminology.sizeUnit}
              copierEnabled={copierEnabled}
              copierFollowers={activeCopierFollowers}
              followerAccounts={followerAccounts}
              onToggleCopier={() => {
                setCopierEnabled((prev) => {
                  const next = !prev;
                  if (next && activeCopierFollowers.length === 0 && followerAccounts.length > 0) {
                    setCopierFollowers([followerAccounts[0].id]);
                  }
                  return next;
                });
              }}
              onToggleCopierFollower={(fid) =>
                setCopierFollowers((prev) =>
                  prev.includes(fid) ? prev.filter((id) => id !== fid) : [...prev, fid],
                )
              }
              allowOneClick={terminalPolicy.features.one_click_trading}
              allowPendingOrders={terminalPolicy.features.pending_orders}
              allowDomLadder={terminalPolicy.features.dom_ladder}
              allowRiskSizing={terminalPolicy.features.risk_sizing_calculator}
              allowTrailingStops={terminalPolicy.features.trailing_stops}
              allowCopier={terminalPolicy.features.own_account_copier}
              closeOnlyMode={effectiveCloseOnly}
              requireStopLoss={terminalPolicy.requireStopLoss}
              maxOrderLots={terminalPolicy.maxOrderLots}
            />
          </div>
        ) : null}
      </div>

      {/* Bottom Dock: 5-Tab Execution Blotter (Positions / Orders / History / Alerts / Execution Log) */}
      {prefs.showBlotter ? (
        <TerminalBlotterDock
          accountId={active.id}
          accountBalance={active.balance}
          quotes={store.quotes}
          activeSymbol={symbol}
          openPositions={openPositions}
          pendingOrders={pendingOrders}
          closedTrades={closedTrades}
          priceAlerts={store.priceAlerts}
          executionLog={accountLogs}
          onSelectSymbol={(sym) => switchSymbolOrSide(sym, side)}
          onMoveBreakeven={(posId) => {
            const moved = movePositionToBreakeven(posId);
            if (moved) {
              toast({ title: `Moved ${moved.symbol} SL to breakeven (${moved.openPrice})` });
            }
          }}
          onSaveLevels={(posId, sl, tp) => {
            updatePositionLevels(posId, sl, tp);
            toast({ title: `Updated stops on ${posId}`, description: `SL ${sl} · TP ${tp}` });
          }}
          onSetTrailingStop={(posId, pips) => {
            setPositionTrailingStop(posId, pips);
          }}
          onPartialClosePercent={(posId, pct) => {
            const closed = partialClosePositionPercent(posId, pct);
            playTerminalSound("fill", effectiveSoundEnabled);
            toast({
              title: `Scaled out ${pct}% of ${closed?.symbol ?? posId}`,
              description: closed ? `Realized ${formatUsd(closed.netPnl, true)}` : undefined,
            });
          }}
          onReversePosition={(posId) => {
            if (terminalPolicy.closeOnlyMode) {
              toast({
                title: "Close-Only mode active",
                description: "Reversing positions opens a new entry and is currently blocked.",
                variant: "destructive",
              });
              return;
            }
            const res = reversePosition(posId);
            if (res.ok) {
              playTerminalSound("fill", effectiveSoundEnabled);
              toast({ title: "Position reversed", description: `New opposite ticket ${res.id} opened.` });
            } else {
              toast({ title: "Reverse failed", description: res.message, variant: "destructive" });
            }
          }}
          onDoubleUpPosition={(posId) => {
            if (terminalPolicy.closeOnlyMode) {
              toast({
                title: "Close-Only mode active",
                description: "Scaling in opens a new entry and is currently blocked.",
                variant: "destructive",
              });
              return;
            }
            const res = doubleUpPosition(posId);
            if (res.ok) {
              playTerminalSound("fill", effectiveSoundEnabled);
              toast({ title: "Position scaled in (+100%)", description: `Added matching ticket ${res.id}.` });
            } else {
              toast({ title: "Scale-in rejected", description: res.message, variant: "destructive" });
            }
          }}
          onFullClose={(posId) => {
            const closed = partialClosePosition(posId, 1);
            playTerminalSound("fill", effectiveSoundEnabled);
            toast({
              title: `Closed ${closed?.symbol ?? posId}`,
              description: closed ? `Settled for ${formatUsd(closed.netPnl, true)}` : undefined,
            });
          }}
          onFlattenAll={() => {
            const count = flattenAllPositions(active.id);
            playTerminalSound("fill", effectiveSoundEnabled);
            toast({
              title: `Closed ${count} open ${count === 1 ? "position" : "positions"} on ${active.id}`,
            });
          }}
          onCloseProfitable={() => {
            const count = closeProfitablePositions(active.id);
            playTerminalSound("fill", effectiveSoundEnabled);
            toast({
              title: `Closed ${count} profitable ${count === 1 ? "position" : "positions"}`,
            });
          }}
          onCloseLosing={() => {
            const count = closeLosingPositions(active.id);
            playTerminalSound("fill", effectiveSoundEnabled);
            toast({
              title: `Closed ${count} losing ${count === 1 ? "position" : "positions"}`,
            });
          }}
          onModifyPending={(orderId, patch) => {
            updatePendingOrder(orderId, patch);
            toast({ title: `Updated pending order ${orderId}` });
          }}
          onFillPending={(orderId) => {
            const pos = fillPendingOrderNow(orderId);
            playTerminalSound("fill", effectiveSoundEnabled);
            toast({
              title: pos ? `Filled ${pos.symbol} @ ${pos.openPrice}` : "Order not found",
            });
          }}
          onCancelPending={(orderId) => {
            cancelPendingOrder(orderId);
            toast({ title: `Cancelled pending order ${orderId}` });
          }}
          onCancelAllPending={() => {
            const count = cancelAllPendingOrders(active.id);
            toast({
              title: `Cancelled ${count} pending ${count === 1 ? "order" : "orders"}`,
            });
          }}
          onAddAlert={(input) => {
            const created = addPriceAlert(input);
            playTerminalSound("alert", effectiveSoundEnabled);
            toast({
              title: `Alert ${created.id} armed`,
              description: `${created.symbol} ${created.condition} ${created.targetPrice}`,
            });
          }}
          onToggleAlert={(alertId) => togglePriceAlert(alertId)}
          onRemoveAlert={(alertId) => {
            removePriceAlert(alertId);
            toast({ title: "Price alert removed" });
          }}
          allowPendingOrders={terminalPolicy.features.pending_orders}
          allowPartialAndReverse={terminalPolicy.features.partial_close_and_reverse}
          allowBulkFlatten={terminalPolicy.features.bulk_flatten}
          allowTrailingStops={terminalPolicy.features.trailing_stops}
          allowPriceAlerts={terminalPolicy.features.price_alerts}
          allowExecutionLog={terminalPolicy.features.execution_journal_export}
          closeOnlyMode={effectiveCloseOnly}
        />
      ) : null}

      {/* Pre-Trade News Blackout / Daily-Buffer Warning Confirmation Dialog */}
      <Dialog
        open={Boolean(pendingWarningOrder)}
        onOpenChange={(open) => !open && setPendingWarningOrder(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
              Pre-Trade Risk Guardrail Warning
            </DialogTitle>
            <DialogDescription>
              Review the active compliance / drawdown guardrail triggered by{" "}
              {pendingWarningOrder?.label}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2 text-xs">
            {pendingWarningOrder?.warnings.map((w, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-amber-950 dark:text-amber-100"
              >
                {w}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingWarningOrder(null)}>
              Cancel Order
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!pendingWarningOrder) return;
                const res = placeSimulatedOrder({
                  ...pendingWarningOrder.payload,
                  overrideWarnings: true,
                });
                const lbl = pendingWarningOrder.label;
                setPendingWarningOrder(null);
                if (!res.ok) {
                  playTerminalSound("error", effectiveSoundEnabled);
                  toast({
                    title: "Order rejected",
                    description: res.message,
                    variant: "destructive",
                  });
                  return;
                }
                playTerminalSound("fill", effectiveSoundEnabled);
                toast({
                  title: `${lbl} executed (override logged)`,
                  description: `Ticket ${res.id} routed on ${active.id}.`,
                });
              }}
            >
              Acknowledge &amp; Execute Anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Live Breach Triggered Modal */}
      <Dialog
        open={store.lastLifecycleAlert?.type === "breach"}
        onOpenChange={(open) => !open && dismissLifecycleAlert()}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" />
              Drawdown Breach Triggered · {store.lastLifecycleAlert?.accountId}
            </DialogTitle>
            <DialogDescription>{store.lastLifecycleAlert?.reason}</DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-muted-foreground">
            All open positions on{" "}
            <strong className="text-foreground">{store.lastLifecycleAlert?.accountId}</strong> were
            auto-flattened and a full UTC forensic audit report has been logged.
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                dismissLifecycleAlert();
                router.push("/account-breach");
              }}
            >
              Inspect Breach Forensics
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                dismissLifecycleAlert();
                router.push("/outage-claim");
              }}
            >
              File Breach Appeal
            </Button>
            <Button
              onClick={() => {
                const targetId = store.lastLifecycleAlert?.accountId ?? active.id;
                dismissLifecycleAlert();
                router.push(
                  `/checkout?mode=reset&accountId=${encodeURIComponent(targetId)}&promo=RESET20`,
                );
              }}
            >
              Discounted Reset Checkout
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Phase Passed Celebration Modal */}
      <Dialog
        open={store.lastLifecycleAlert?.type === "phase-passed"}
        onOpenChange={(open) => !open && dismissLifecycleAlert()}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <Award className="h-5 w-5" />
              Evaluation Target Passed! · {store.lastLifecycleAlert?.accountId}
            </DialogTitle>
            <DialogDescription>{store.lastLifecycleAlert?.reason}</DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-950 dark:text-emerald-100">
            Congratulations! Your evaluation metrics are verified. Promote your account now to
            unlock <strong>{store.lastLifecycleAlert?.nextStage ?? "the next stage"}</strong> and
            issue your official certificate.
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => dismissLifecycleAlert()}>
              Stay in Terminal
            </Button>
            <Button
              onClick={() => {
                const accId = store.lastLifecycleAlert?.accountId ?? active.id;
                const promoted = promoteEvaluationAccount(accId, { simulatePass: true });
                dismissLifecycleAlert();
                if (promoted.ok) {
                  toast({
                    title: `${accId} Promoted to ${promoted.nextPhase === "funded" ? "Funded Live" : "Phase 2"}!`,
                    description: "Official certificate issued and archived in Documents Vault.",
                  });
                  router.push("/evaluation-passed");
                } else {
                  toast({
                    title: "Promotion check",
                    description: promoted.message,
                    variant: "destructive",
                  });
                }
              }}
            >
              Promote to {store.lastLifecycleAlert?.nextStage ?? "Next Phase"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
