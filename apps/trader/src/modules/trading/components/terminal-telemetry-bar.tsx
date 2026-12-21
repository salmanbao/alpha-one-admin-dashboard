"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  Keyboard,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import type { DrawdownHeadroomOutput } from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatUsd } from "@/components/trader/shared";
import type { TraderAccount } from "@/lib/trader-store";
import { formatUtcCountdown, type FeedSpeedMs } from "./terminal-types";

export function TerminalTelemetryBar({
  account,
  dd,
  floatingPnl,
  usedMargin,
  freeMargin,
  marginLevelPct,
  feedSpeedMs,
  soundEnabled,
  focusMode,
  showWatchlist,
  showOrderDesk,
  showBlotter,
  onChangeFeedSpeed,
  onStepTick,
  onToggleSound,
  onToggleFocusMode,
  onTogglePanel,
  allowHotkeysAndSound = true,
  closeOnlyMode = false,
  closeOnlySource = null,
}: {
  account: TraderAccount;
  dd: DrawdownHeadroomOutput;
  floatingPnl: number;
  usedMargin: number;
  freeMargin: number;
  marginLevelPct: number | null;
  feedSpeedMs: FeedSpeedMs;
  soundEnabled: boolean;
  focusMode: boolean;
  showWatchlist: boolean;
  showOrderDesk: boolean;
  showBlotter: boolean;
  onChangeFeedSpeed: (ms: FeedSpeedMs) => void;
  onStepTick: (bias: "favorable" | "adverse" | "random") => void;
  onToggleSound: () => void;
  onToggleFocusMode: () => void;
  onTogglePanel: (panel: "watchlist" | "orderDesk" | "blotter") => void;
  allowHotkeysAndSound?: boolean;
  closeOnlyMode?: boolean;
  closeOnlySource?: "platform" | "firm" | null;
}) {
  const [hotkeysOpen, setHotkeysOpen] = useState(false);
  const [utcResetSec, setUtcResetSec] = useState(14_200);

  useEffect(() => {
    const computeReset = () => {
      const now = new Date();
      const secsToday =
        now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();
      setUtcResetSec(86_400 - secsToday);
    };
    computeReset();
    const id = window.setInterval(computeReset, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!allowHotkeysAndSound) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setHotkeysOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [allowHotkeysAndSound]);

  const dailyPctUsed = Math.min(100, Math.max(0, dd.dailyUsedPct));
  const maxPctUsed = Math.min(100, Math.max(0, dd.maxUsedPct));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/90 bg-card px-2.5 py-1.5 shadow-xs">
        {/* Left: Live Account & Prop-Firm Risk Strip */}
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs">
          {/* Connection & Account Status */}
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
              <Wifi className="h-2.5 w-2.5" />
              NY4 · 12ms
            </span>
            <Badge
              variant={
                account.status === "breached" || account.status === "locked"
                  ? "destructive"
                  : "secondary"
              }
              className="h-5 font-mono text-[10px]"
            >
              {account.id} · {account.phase.replace("_", " ").toUpperCase()}
            </Badge>
            {closeOnlyMode ? (
              <span
                title={
                  closeOnlySource === "platform"
                    ? "Emergency Close-Only mode enforced by Platform Super Admin"
                    : "Close-Only mode enforced by your Prop Firm"
                }
                className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300"
              >
                <ShieldAlert className="h-2.5 w-2.5" />
                Close-Only
              </span>
            ) : null}
          </div>

          <span className="hidden h-5 w-px bg-border sm:inline-block" />

          {/* Core Equity / Margin Telemetry */}
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-[11px] tabular-nums">
            <div>
              <span className="me-1 text-[10px] text-muted-foreground">Bal</span>
              <strong className="text-foreground">{formatUsd(account.balance)}</strong>
            </div>
            <div>
              <span className="me-1 text-[10px] text-muted-foreground">Eq</span>
              <strong className="text-foreground">{formatUsd(account.equity)}</strong>
            </div>
            <div>
              <span className="me-1 text-[10px] text-muted-foreground">P&amp;L</span>
              <strong
                className={
                  floatingPnl >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-destructive"
                }
              >
                {formatUsd(floatingPnl, true)}
              </strong>
            </div>
            <div className="hidden md:block">
              <span className="me-1 text-[10px] text-muted-foreground">Free Mgn</span>
              <strong className="text-foreground">{formatUsd(freeMargin)}</strong>
            </div>
            <div className="hidden xl:block">
              <span className="me-1 text-[10px] text-muted-foreground">Mgn Lvl</span>
              <strong
                className={
                  marginLevelPct !== null && marginLevelPct < 150
                    ? "text-destructive"
                    : "text-foreground"
                }
              >
                {marginLevelPct === null ? "∞" : `${marginLevelPct.toFixed(0)}%`}
              </strong>
              <span className="ms-1 text-[9.5px] text-muted-foreground">
                ({formatUsd(usedMargin)})
              </span>
            </div>
          </div>

          <span className="hidden h-5 w-px bg-border lg:inline-block" />

          {/* Prop-Firm Breach Proximity Mini-Meters */}
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <div className="flex items-center gap-1.5" title={`Daily Loss Floor: ${formatUsd(dd.dailyFloorEquity)} · Resets in ${formatUtcCountdown(utcResetSec)}`}>
              <span className="text-muted-foreground">Daily Loss</span>
              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full transition-all ${
                    dailyPctUsed >= 75
                      ? "bg-destructive"
                      : dailyPctUsed >= 45
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                  }`}
                  style={{ width: `${dailyPctUsed}%` }}
                />
              </div>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {formatUsd(dd.dailyBufferUsd)}
              </span>
              <span className="hidden font-mono text-[10px] text-muted-foreground 2xl:inline">
                ({formatUtcCountdown(utcResetSec)})
              </span>
            </div>

            <div className="flex items-center gap-1.5" title={`Max ${account.trailingDrawdown ? "Trailing" : "Static"} Loss Floor: ${formatUsd(dd.maxFloorEquity)}`}>
              <span className="text-muted-foreground">
                Max Loss{account.trailingDrawdown ? " (Trailing)" : ""}
              </span>
              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full transition-all ${
                    maxPctUsed >= 75
                      ? "bg-destructive"
                      : maxPctUsed >= 45
                        ? "bg-amber-500"
                        : "bg-sky-500"
                  }`}
                  style={{ width: `${maxPctUsed}%` }}
                />
              </div>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {formatUsd(dd.maxBufferUsd)}
              </span>
            </div>

            {account.profitTargetPct > 0 ? (
              <div className="hidden items-center gap-1.5 xl:flex">
                <span className="text-muted-foreground">Target</span>
                <div className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, dd.profitProgressPct))}%` }}
                  />
                </div>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {dd.profitProgressPct.toFixed(0)}%
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {/* Right: Feed Speed + Simulator Controls + Panel Toggles + Focus Mode */}
        <div className="flex flex-wrap items-center gap-1">
          {/* Feed Speed Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant={feedSpeedMs > 0 ? "secondary" : "outline"}
                size="sm"
                data-readonly-allow="true"
                className="h-7 gap-1 px-2 font-mono text-[10.5px]"
              >
                {feedSpeedMs > 0 ? (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {feedSpeedMs < 1000 ? `${feedSpeedMs}ms` : `${feedSpeedMs / 1000}s`}
                  </>
                ) : (
                  <>
                    <Pause className="h-3 w-3" />
                    Paused
                  </>
                )}
                <ChevronDown className="h-3 w-3 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel className="text-xs">Live Quote Stream</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {(
                [
                  { ms: 500 as FeedSpeedMs, label: "Fast Stream (500ms)" },
                  { ms: 1000 as FeedSpeedMs, label: "Standard (1.0s)" },
                  { ms: 2000 as FeedSpeedMs, label: "Calm (2.0s)" },
                  { ms: 0 as FeedSpeedMs, label: "Paused (Manual)" },
                ] as const
              ).map((opt) => (
                <DropdownMenuItem
                  key={opt.ms}
                  onClick={() => onChangeFeedSpeed(opt.ms)}
                  className={feedSpeedMs === opt.ms ? "bg-muted font-semibold" : ""}
                >
                  {opt.ms > 0 ? (
                    <Play className="me-2 h-3 w-3 text-emerald-600" />
                  ) : (
                    <Pause className="me-2 h-3 w-3 text-muted-foreground" />
                  )}
                  {opt.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                Simulate Price Ticks
              </DropdownMenuLabel>
              <DropdownMenuItem onClick={() => onStepTick("favorable")}>
                <TrendingUp className="me-2 h-3 w-3 text-emerald-600" />
                Simulate up tick
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onStepTick("adverse")}>
                <TrendingDown className="me-2 h-3 w-3 text-destructive" />
                Simulate down tick
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onStepTick("random")}>
                <RefreshCw className="me-2 h-3 w-3" />
                Simulate random tick
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Layout Dock Toggles (Desktop) */}
          <div className="hidden items-center rounded-md border border-border/80 bg-muted/30 p-0.5 lg:inline-flex">
            <button
              type="button"
              data-readonly-allow="true"
              onClick={() => onTogglePanel("watchlist")}
              title="Toggle Watchlist Dock"
              aria-label="Toggle Watchlist Dock"
              className={`rounded p-1 transition ${
                showWatchlist ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-readonly-allow="true"
              onClick={() => onTogglePanel("blotter")}
              title="Toggle Positions & Orders Panel"
              aria-label="Toggle Positions & Orders Panel"
              className={`rounded p-1 transition ${
                showBlotter ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              <PanelBottom className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-readonly-allow="true"
              onClick={() => onTogglePanel("orderDesk")}
              title="Toggle Order Ticket & DOM Dock"
              aria-label="Toggle Order Ticket Dock"
              className={`rounded p-1 transition ${
                showOrderDesk ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              <PanelRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {allowHotkeysAndSound ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                data-readonly-allow="true"
                onClick={onToggleSound}
                title={soundEnabled ? "Mute Execution Chimes" : "Enable Execution Chimes"}
                aria-label="Toggle execution sounds"
                className="h-7 w-7"
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-primary" /> : <VolumeX className="h-3.5 w-3.5 text-muted-foreground" />}
              </Button>

              <Button
                variant="ghost"
                size="icon"
                data-readonly-allow="true"
                onClick={() => setHotkeysOpen(true)}
                title="Keyboard Hotkeys (?)"
                aria-label="Terminal keyboard shortcuts"
                className="h-7 w-7"
              >
                <Keyboard className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            </>
          ) : null}

          <Button
            variant={focusMode ? "default" : "outline"}
            size="sm"
            data-readonly-allow="true"
            onClick={onToggleFocusMode}
            title="Toggle Focus Fullscreen Terminal"
            className="h-7 gap-1 px-2 text-[11px]"
          >
            {focusMode ? (
              <>
                <Minimize2 className="h-3 w-3" />
                <span className="hidden sm:inline">Exit Focus</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3 w-3" />
                <span className="hidden sm:inline">Focus</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Hotkeys Legend Dialog */}
      <Dialog open={allowHotkeysAndSound && hotkeysOpen} onOpenChange={setHotkeysOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Keyboard className="h-4 w-4 text-primary" />
              Web Terminal Keyboard Shortcuts
            </DialogTitle>
            <DialogDescription>
              Pro execution hotkeys active whenever cursor is outside text inputs.
            </DialogDescription>
          </DialogHeader>
          <div className="divide-y divide-border/70 rounded-lg border border-border/80 text-xs">
            {[
              { key: "Shift + B", action: "1-Click Market BUY active symbol" },
              { key: "Shift + S", action: "1-Click Market SELL active symbol" },
              { key: "Space", action: "Pause / Resume live quote stream" },
              { key: "Esc", action: "Cancel active chart drawing tool" },
              { key: "?", action: "Open / close this shortcuts reference" },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between px-3 py-2">
                <span className="text-muted-foreground">{item.action}</span>
                <kbd className="rounded border border-border bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                  {item.key}
                </kbd>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
