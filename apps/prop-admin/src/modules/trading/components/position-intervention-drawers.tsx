"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  CheckCircle2,
  Clock,
  Flag,
  Layers,
  Mail,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import {
  formatCompactCurrencyValue,
  formatSignedCurrencyValue,
} from "@pfaas/platform-core";
import { StitchButton, StitchSheet } from "@/components/stitch/stitch";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import {
  computeProtectiveBrackets,
  priceDecimalsForSymbol,
  validatePartialClose,
  validatePositionAuditReason,
  validateSlTpModification,
  type EnrichedPosition,
  type ExecutionBook,
} from "@/modules/trading/position-desk-logic";
import {
  bulkUpdatePositionBrackets,
  closePositionsAtMarket,
  flattenAndLockAccount,
  logPositionNotification,
  partialClosePosition,
  reroutePositionsBook,
  setPositionRiskFlag,
  updatePositionBrackets,
} from "@/modules/trading/position-ops-store";

function formatCompactMoney(amount: number, currency: string): string {
  return formatCompactCurrencyValue(amount, currency);
}

function formatSignedMoney(amount: number, currency: string): string {
  return formatSignedCurrencyValue(amount, currency);
}

function formatPrice(value: number, symbol: string): string {
  const decimals = priceDecimalsForSymbol(symbol);
  return value.toFixed(decimals);
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/* ═══════════════════════════════════════════════════════════════ */
/* 1. Wide Position Risk & Execution Drawer                        */
/* ═══════════════════════════════════════════════════════════════ */

export function PositionRiskDrawer({
  row,
  accountOpenPositions,
  currency,
  operatorName,
  canIntervene,
  canNotify,
  onClose,
  onSelectPosition,
  onRequestForceClose,
  onRequestFlattenAccount,
  onOpenFullView,
  onOpenAccount,
}: {
  row: EnrichedPosition | null;
  accountOpenPositions: EnrichedPosition[];
  currency: string;
  operatorName: string;
  canIntervene: boolean;
  canNotify: boolean;
  onClose: () => void;
  onSelectPosition?: (positionId: string) => void;
  onRequestForceClose: (target: EnrichedPosition) => void;
  onRequestFlattenAccount: (target: EnrichedPosition) => void;
  onOpenFullView: (positionId: string) => void;
  onOpenAccount: (accountId: string) => void;
}) {
  const [slInput, setSlInput] = React.useState("");
  const [tpInput, setTpInput] = React.useState("");
  const [bracketReason, setBracketReason] = React.useState("");
  const [bracketError, setBracketError] = React.useState<string | null>(null);

  const [partialLotsInput, setPartialLotsInput] = React.useState("");
  const [partialReason, setPartialReason] = React.useState("");
  const [partialError, setPartialError] = React.useState<string | null>(null);

  const [flagReason, setFlagReason] = React.useState("");
  const [flagError, setFlagError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!row) return;
    setSlInput(row.slPrice !== null ? String(row.slPrice) : "");
    setTpInput(row.tpPrice !== null ? String(row.tpPrice) : "");
    setBracketReason("");
    setBracketError(null);

    const halfLots = Math.max(0.01, Math.round((row.remainingVolume * 0.5) * 100) / 100);
    setPartialLotsInput(row.remainingVolume > 0.02 ? String(halfLots) : "");
    setPartialReason("");
    setPartialError(null);

    setFlagReason(row.flagReason ?? "");
    setFlagError(null);
  }, [row?.position.id, row?.remainingVolume, row?.slPrice, row?.tpPrice, row?.flagReason]);

  const applyBracketPreset = (slPct: number, tpPct: number) => {
    if (!row) return;
    const mark = row.position.currentPrice;
    const decimals = priceDecimalsForSymbol(row.position.symbol);
    const sl =
      row.position.side === "buy"
        ? mark * (1 - slPct)
        : mark * (1 + slPct);
    const tp =
      row.position.side === "buy"
        ? mark * (1 + tpPct)
        : mark * (1 - tpPct);
    setSlInput(sl.toFixed(decimals));
    setTpInput(tp.toFixed(decimals));
    setBracketError(null);
  };

  const applyBreakevenSl = () => {
    if (!row) return;
    const entry = row.position.entryPrice;
    const mark = row.position.currentPrice;
    const valid =
      row.position.side === "buy" ? entry < mark : entry > mark;
    if (!valid) {
      setBracketError("Breakeven SL is only available while the position is in floating profit.");
      return;
    }
    setSlInput(formatPrice(entry, row.position.symbol));
    setBracketError(null);
  };

  const handleSaveBrackets = () => {
    if (!row) return;
    const check = validateSlTpModification({
      side: row.position.side,
      currentPrice: row.position.currentPrice,
      slRaw: slInput,
      tpRaw: tpInput,
      reason: bracketReason,
    });
    if (!check.valid) {
      setBracketError(check.error ?? "Invalid SL/TP input.");
      return;
    }
    updatePositionBrackets({
      id: row.position.id,
      symbol: row.position.symbol,
      login: row.login,
      sl: check.sl !== undefined ? String(check.sl) : "",
      tp: check.tp !== undefined ? String(check.tp) : "",
      reason: bracketReason,
      actor: operatorName,
    });
    setBracketError(null);
    setBracketReason("");
    toast({
      title: "SL/TP brackets updated",
      description: `${row.position.symbol} (${row.login}) protection saved and audited.`,
    });
  };

  const handleExecutePartialClose = () => {
    if (!row) return;
    const check = validatePartialClose({
      remainingVolume: row.remainingVolume,
      closeLots: Number(partialLotsInput),
      reason: partialReason,
    });
    if (!check.valid) {
      setPartialError(check.error ?? "Invalid partial close input.");
      return;
    }
    partialClosePosition({
      id: row.position.id,
      symbol: row.position.symbol,
      side: row.position.side,
      login: row.login,
      accountId: row.position.accountId,
      closeLots: check.closeLots,
      newRemaining: check.newRemaining,
      currentPrice: row.position.currentPrice,
      reason: partialReason,
      actor: operatorName,
    });
    setPartialError(null);
    setPartialReason("");
    toast({
      title: "Partial close executed",
      description: `Closed ${check.closeLots.toFixed(2)} lots of ${row.position.symbol}; ${check.newRemaining.toFixed(2)} lots remain.`,
    });
  };

  const handleQuickBookSwitch = (nextBook: ExecutionBook) => {
    if (!row || row.book === nextBook) return;
    reroutePositionsBook({
      positions: [{ id: row.position.id, symbol: row.position.symbol, login: row.login }],
      targetBook: nextBook,
      reason: `Risk drawer routing switch to ${nextBook}`,
      actor: operatorName,
    });
    toast({
      title: `Routed to ${nextBook}`,
      description: `${row.position.symbol} (${row.login}) execution book updated.`,
    });
  };

  const handleToggleFlag = () => {
    if (!row) return;
    const nextFlagged = !row.flagged;
    const check = validatePositionAuditReason(
      flagReason,
      nextFlagged ? "flag this position" : "clear the risk flag",
    );
    if (!check.valid) {
      setFlagError(check.error ?? "Reason required.");
      return;
    }
    setPositionRiskFlag({
      id: row.position.id,
      symbol: row.position.symbol,
      login: row.login,
      flagged: nextFlagged,
      reason: flagReason,
      actor: operatorName,
    });
    setFlagError(null);
    toast({
      title: nextFlagged ? "Position flagged for risk review" : "Risk flag cleared",
      description: `${row.position.symbol} (${row.login}) status logged.`,
    });
  };

  const estimatedPartialPnl =
    row && Number.isFinite(Number(partialLotsInput)) && row.remainingVolume > 0
      ? Math.round(row.effectivePnl * Math.min(1, Math.max(0, Number(partialLotsInput) / row.remainingVolume)))
      : 0;

  return (
    <StitchSheet
      open={!!row}
      onOpenChange={(open) => !open && onClose()}
      title={row ? `${row.position.symbol} · ${row.login}` : "Position"}
      description={
        row
          ? `${row.position.side.toUpperCase()} ${row.remainingVolume.toFixed(2)} lots · ${row.traderName} · ${row.platform} ${row.accountPhase.replace("-", " ")} · Held ${row.holdHours.toFixed(1)}h`
          : ""
      }
      icon="monitoring"
      wide
      footer={
        row ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {canNotify ? (
                <StitchButton
                  variant="surface"
                  className="whitespace-nowrap"
                  onClick={() => {
                    logPositionNotification({
                      id: row.position.id,
                      symbol: row.position.symbol,
                      login: row.login,
                      traderName: row.traderName,
                      actor: operatorName,
                    });
                    toast({
                      title: "Trader notified",
                      description: `Margin & position alert sent to ${row.traderName}.`,
                    });
                  }}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Notify Trader
                </StitchButton>
              ) : null}
              <StitchButton
                variant="surface"
                className="whitespace-nowrap"
                onClick={() => {
                  const pid = row.position.id;
                  onClose();
                  onOpenFullView(pid);
                }}
              >
                Full Telemetry
              </StitchButton>
              <StitchButton
                variant="surface"
                className="whitespace-nowrap"
                onClick={() => {
                  const aid = row.position.accountId;
                  onClose();
                  onOpenAccount(aid);
                }}
              >
                Account
              </StitchButton>
            </div>
            {canIntervene ? (
              <StitchButton
                variant="destructive"
                className="whitespace-nowrap"
                onClick={() => onRequestForceClose(row)}
              >
                <Ban className="h-3.5 w-3.5" />
                Force Close
              </StitchButton>
            ) : null}
          </div>
        ) : null
      }
    >
      {row ? (
        <div className="flex min-w-0 flex-col gap-5">
          {/* Top live telemetry strip — single-elevation hairline-divided bar */}
          <div className="grid grid-cols-2 divide-y divide-border rounded-lg border border-border bg-muted/20 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="min-w-0 px-3 py-2.5">
              <div className="text-[11px] text-muted-foreground">Floating P&amp;L</div>
              <div
                className={cn(
                  "mt-0.5 font-mono text-sm font-bold tabular-nums whitespace-nowrap",
                  row.effectivePnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
                )}
              >
                {formatSignedMoney(row.effectivePnl, currency)}
              </div>
              <div className="truncate text-[11px] tabular-nums text-muted-foreground">
                {row.position.pnlPct >= 0 ? "+" : ""}
                {row.position.pnlPct.toFixed(2)}% · Swap {formatSignedMoney(row.effectiveSwap, currency)}
              </div>
            </div>
            <div className="min-w-0 px-3 py-2.5">
              <div className="text-[11px] text-muted-foreground">Notional / Margin</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-foreground whitespace-nowrap">
                {formatCompactMoney(row.notionalUsd, currency)}
              </div>
              <div className="truncate text-[11px] tabular-nums text-muted-foreground">
                Margin {formatCompactMoney(Math.round(row.marginUsedUsd), currency)} ({row.marginImpactPct}%)
              </div>
            </div>
            <div className="min-w-0 px-3 py-2.5">
              <div className="text-[11px] text-muted-foreground">Mark / Entry</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-foreground whitespace-nowrap">
                {formatPrice(row.position.currentPrice, row.position.symbol)}
              </div>
              <div className="truncate text-[11px] tabular-nums text-muted-foreground">
                Entry {formatPrice(row.position.entryPrice, row.position.symbol)} · {row.remainingVolume.toFixed(2)}L
              </div>
            </div>
            <div className="min-w-0 px-3 py-2.5">
              <div className="text-[11px] text-muted-foreground">Daily DD Impact</div>
              <div
                className={cn(
                  "mt-0.5 font-mono text-sm font-bold tabular-nums whitespace-nowrap",
                  row.dailyDdUsagePct >= 75
                    ? "text-destructive"
                    : row.dailyDdUsagePct >= 45
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-foreground",
                )}
              >
                {row.dailyDdUsagePct}% of 5% DLL
              </div>
              <div className="truncate text-[11px] tabular-nums text-muted-foreground">
                Bal {formatCompactMoney(row.accountBalance, currency)} · 1:{row.leverageDenom}
              </div>
            </div>
          </div>

          {/* Account-level combined equity, daily drawdown headroom & margin health */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">
                Account Floating Risk ({row.login} · {accountOpenPositions.length} leg{accountOpenPositions.length === 1 ? "" : "s"})
              </span>
              <span className="font-mono tabular-nums text-muted-foreground">
                Equity {formatCompactMoney(row.accountLiveEquity, currency)} · Margin{" "}
                <strong
                  className={cn(
                    row.accountMarginLevelPct < 150
                      ? "text-destructive"
                      : row.accountMarginLevelPct < 250
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-foreground",
                  )}
                >
                  {row.accountMarginLevelPct >= 9999 ? "∞" : `${row.accountMarginLevelPct}%`}
                </strong>{" "}
                · DLL Buffer {formatCompactMoney(row.accountDdHeadroomUsd, currency)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full transition-all",
                  row.dailyDdUsagePct >= 75
                    ? "bg-destructive"
                    : row.dailyDdUsagePct >= 45
                      ? "bg-amber-500"
                      : "bg-primary",
                )}
                style={{ width: `${Math.min(100, Math.max(2, row.dailyDdUsagePct))}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted-foreground">
              <span>
                Account Daily DD: {row.accountDailyDdUsagePct}% (Leg {row.legDailyDdUsagePct}%) · Max DD: {row.accountMaxDdUsagePct}%
              </span>
              {row.accountPhase !== "funded" ? (
                <span>
                  Eval Target Progress: {row.accountTargetProgressPct}% (Leg share {row.consistencySharePct}%)
                </span>
              ) : (
                <span>Funded live allocation</span>
              )}
            </div>
          </div>

          {/* Sibling open legs on the same account (quick switch) */}
          {accountOpenPositions.length > 1 && onSelectPosition ? (
            <div className="space-y-1.5 border-t border-border pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">
                  Other Open Legs on {row.login} ({accountOpenPositions.length - 1})
                </span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  Combined P&amp;L{" "}
                  <strong
                    className={
                      row.accountFloatingPnl >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-destructive"
                    }
                  >
                    {formatSignedMoney(row.accountFloatingPnl, currency)}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {accountOpenPositions
                  .filter((p) => p.position.id !== row.position.id)
                  .slice(0, 6)
                  .map((sib) => (
                    <button
                      key={sib.position.id}
                      type="button"
                      onClick={() => onSelectPosition(sib.position.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/30 px-2.5 py-1 text-[11px] font-mono tabular-nums text-foreground transition-colors hover:bg-muted whitespace-nowrap"
                    >
                      <span className="font-semibold">{sib.position.symbol}</span>
                      <span
                        className={
                          sib.position.side === "buy"
                            ? "text-emerald-600 dark:text-emerald-400 uppercase"
                            : "text-destructive uppercase"
                        }
                      >
                        {sib.position.side} {sib.remainingVolume.toFixed(2)}L
                      </span>
                      <span
                        className={
                          sib.effectivePnl >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive"
                        }
                      >
                        {formatSignedMoney(sib.effectivePnl, currency)}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          ) : null}

          {/* Active surveillance signals */}
          <div className="space-y-2 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <ShieldAlert className="h-3.5 w-3.5 text-muted-foreground" />
                Surveillance &amp; Policy Signals
              </h4>
              <span
                className={cn(
                  "text-xs font-semibold capitalize",
                  row.riskTier === "critical"
                    ? "text-destructive"
                    : row.riskTier === "elevated"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400",
                )}
              >
                {row.riskTier} priority · Score {row.riskScore}/100
              </span>
            </div>
            {row.signals.length === 0 && !row.flagged ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                No active policy breaches, stop-loss omissions, or correlated hedging signals detected.
              </p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {row.signalLabels.map((label) => (
                  <div
                    key={label}
                    className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/20 px-3 py-1.5"
                  >
                    <span className="font-medium text-foreground whitespace-nowrap">{label}</span>
                    <span className="truncate text-muted-foreground">
                      {label === "Cross-Hedge" && row.hedgeCounterparts.length > 0
                        ? `Opposing side on ${row.hedgeCounterparts.slice(0, 3).join(", ")}`
                        : label === "Copy Cluster"
                          ? `${row.copyClusterSize} synchronized accounts on ${row.position.symbol}`
                          : label === "Grid / Martingale"
                            ? `${row.sameSymbolStackCount} stacked same-side legs on ${row.position.symbol}`
                            : label === "Margin Stress"
                              ? `Account margin level at ${row.accountMarginLevelPct}%`
                              : label === "Consistency Watch"
                                ? `Leg is ${row.consistencySharePct}% of target · Account at ${row.accountTargetProgressPct}%`
                                : label === "No Stop-Loss"
                                  ? "Mandatory SL rule unfulfilled"
                                  : label === "Near Daily DD"
                                    ? `${row.dailyDdUsagePct}% of daily limit consumed (${formatCompactMoney(row.accountDdHeadroomUsd, currency)} left)`
                                    : label === "News Window"
                                      ? "Opened inside high-impact macro window"
                                      : label === "Oversized Lot"
                                        ? `${formatCompactMoney(row.notionalUsd, currency)} notional concentration`
                                        : `Held ${row.holdHours.toFixed(1)}h across rollover`}
                    </span>
                  </div>
                ))}
                {row.flagged && row.flagReason ? (
                  <div className="flex items-center justify-between rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-amber-900 dark:text-amber-200">
                    <span className="font-semibold">Flagged by Risk Desk</span>
                    <span className="truncate ps-3">{row.flagReason}</span>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Execution Book Routing */}
          {canIntervene ? (
            <div className="space-y-2 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-muted-foreground" />
                  Liquidity &amp; Execution Book Routing
                </h4>
                <span className="text-xs text-muted-foreground">
                  Current: <strong className="text-foreground">{row.book}</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(["B-Book", "Hybrid", "A-Book"] as ExecutionBook[]).map((book) => (
                  <button
                    key={book}
                    type="button"
                    onClick={() => handleQuickBookSwitch(book)}
                    className={cn(
                      "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap",
                      row.book === book
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted/60",
                    )}
                  >
                    {book}
                  </button>
                ))}
                <span className="text-[11px] text-muted-foreground">
                  Switches liquidity bridge routing immediately with audit log.
                </span>
              </div>
            </div>
          ) : null}

          {/* Inline Validated SL / TP Bracket Intervention */}
          {canIntervene ? (
            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
                  Modify Stop Loss &amp; Take Profit
                </h4>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={applyBreakevenSl}
                    className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted whitespace-nowrap"
                  >
                    Breakeven SL
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBracketPreset(0.005, 0.01)}
                    className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted whitespace-nowrap"
                  >
                    0.5% / 1.0%
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBracketPreset(0.01, 0.02)}
                    className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted whitespace-nowrap"
                  >
                    1.0% / 2.0%
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <label htmlFor="drawer-sl-input" className="text-xs font-medium text-foreground">
                    Stop Loss ({row.position.side === "buy" ? `< ${row.position.currentPrice}` : `> ${row.position.currentPrice}`})
                  </label>
                  <Input
                    id="drawer-sl-input"
                    value={slInput}
                    onChange={(e) => {
                      setSlInput(e.target.value);
                      setBracketError(null);
                    }}
                    placeholder={row.position.side === "buy" ? "Below mark price" : "Above mark price"}
                    className="h-9 font-mono text-xs tabular-nums"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <label htmlFor="drawer-tp-input" className="text-xs font-medium text-foreground">
                    Take Profit ({row.position.side === "buy" ? `> ${row.position.currentPrice}` : `< ${row.position.currentPrice}`})
                  </label>
                  <Input
                    id="drawer-tp-input"
                    value={tpInput}
                    onChange={(e) => {
                      setTpInput(e.target.value);
                      setBracketError(null);
                    }}
                    placeholder={row.position.side === "buy" ? "Above mark price" : "Below mark price"}
                    className="h-9 font-mono text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1 space-y-1">
                  <label htmlFor="drawer-sltp-reason" className="text-xs font-medium text-foreground">
                    Audit Reason (required)
                  </label>
                  <Input
                    id="drawer-sltp-reason"
                    value={bracketReason}
                    onChange={(e) => {
                      setBracketReason(e.target.value);
                      setBracketError(null);
                    }}
                    placeholder="e.g. Enforcing mandatory stop-loss policy"
                    className="h-9 text-xs"
                  />
                </div>
                <StitchButton
                  variant="primary"
                  className="h-9 whitespace-nowrap"
                  onClick={handleSaveBrackets}
                >
                  Save Brackets
                </StitchButton>
              </div>
              {bracketError ? (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {bracketError}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Inline Partial Close Control */}
          {canIntervene ? (
            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Scissors className="h-3.5 w-3.5 text-muted-foreground" />
                  Partial Close (Scale Down Exposure)
                </h4>
                <div className="flex items-center gap-1.5">
                  {[25, 50, 75].map((pct) => {
                    const lots = Math.round(row.remainingVolume * (pct / 100) * 100) / 100;
                    const disabled = lots <= 0 || lots >= row.remainingVolume;
                    return (
                      <button
                        key={pct}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setPartialLotsInput(String(lots));
                          setPartialError(null);
                        }}
                        className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium tabular-nums text-foreground hover:bg-muted disabled:opacity-40 whitespace-nowrap"
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="min-w-0 space-y-1">
                  <label htmlFor="drawer-partial-lots" className="text-xs font-medium text-foreground">
                    Lots to Close (max {(row.remainingVolume - 0.01).toFixed(2)})
                  </label>
                  <Input
                    id="drawer-partial-lots"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={partialLotsInput}
                    onChange={(e) => {
                      setPartialLotsInput(e.target.value);
                      setPartialError(null);
                    }}
                    className="h-9 font-mono text-xs tabular-nums"
                  />
                </div>
                <div className="min-w-0 space-y-1 sm:col-span-2">
                  <label htmlFor="drawer-partial-reason" className="text-xs font-medium text-foreground">
                    Audit Reason (required)
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="drawer-partial-reason"
                      value={partialReason}
                      onChange={(e) => {
                        setPartialReason(e.target.value);
                        setPartialError(null);
                      }}
                      placeholder="e.g. Scaling down 50% ahead of CPI volatility"
                      className="h-9 flex-1 text-xs"
                    />
                    <StitchButton
                      variant="surface"
                      className="h-9 whitespace-nowrap"
                      disabled={row.remainingVolume <= 0.02}
                      onClick={handleExecutePartialClose}
                    >
                      Partial Close
                    </StitchButton>
                  </div>
                </div>
              </div>
              <p className="text-[11px] tabular-nums text-muted-foreground">
                Estimated realized P&amp;L on partial leg:{" "}
                <span className={cn("font-semibold", estimatedPartialPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
                  {formatSignedMoney(estimatedPartialPnl, currency)}
                </span>{" "}
                at mark {formatPrice(row.position.currentPrice, row.position.symbol)}.
              </p>
              {partialError ? (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {partialError}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Risk Escalation & Account Emergency Flatten */}
          {canIntervene ? (
            <div className="space-y-3 border-t border-border pt-4">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Flag className="h-3.5 w-3.5 text-muted-foreground" />
                Risk Escalation &amp; Account Kill-Switch
              </h4>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1 space-y-1">
                  <label htmlFor="drawer-flag-reason" className="text-xs font-medium text-foreground">
                    Risk Desk Note / Flag Reason
                  </label>
                  <Input
                    id="drawer-flag-reason"
                    value={flagReason}
                    onChange={(e) => {
                      setFlagReason(e.target.value);
                      setFlagError(null);
                    }}
                    placeholder="e.g. Suspected cross-account opposite hedge on XAUUSD"
                    className="h-9 text-xs"
                  />
                </div>
                <StitchButton
                  variant="surface"
                  className="h-9 whitespace-nowrap"
                  onClick={handleToggleFlag}
                >
                  {row.flagged ? "Clear Flag" : "Flag Risk"}
                </StitchButton>
              </div>
              {flagError ? (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {flagError}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2.5">
                <div className="min-w-0 text-xs">
                  <div className="font-semibold text-foreground">
                    Emergency Flatten &amp; Lock Account ({row.login})
                  </div>
                  <div className="text-muted-foreground">
                    Closes all {accountOpenPositions.length} open position{accountOpenPositions.length === 1 ? "" : "s"} on this login and disables further trading.
                  </div>
                </div>
                <StitchButton
                  variant="destructive"
                  className="h-8 whitespace-nowrap text-xs"
                  onClick={() => onRequestFlattenAccount(row)}
                >
                  Flatten &amp; Lock
                </StitchButton>
              </div>
            </div>
          ) : null}

          {/* Persistent Position Intervention Audit Trail */}
          <div className="space-y-2 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                Position Intervention Audit Trail
              </h4>
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {row.auditEntries.length} recorded
              </span>
            </div>
            {row.auditEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No manual desk interventions recorded on this ticket yet.
              </p>
            ) : (
              <div className="divide-y divide-border/70 rounded-lg border border-border bg-muted/15 text-xs">
                {row.auditEntries.slice(0, 6).map((entry) => (
                  <div key={entry.id} className="flex items-start justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-foreground">{entry.summary}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {entry.actor}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                      {formatShortTime(entry.at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 2. Audited Force Close / Bulk Close / Flatten Symbol Sheet      */
/* ═══════════════════════════════════════════════════════════════ */

export function AuditedClosePositionsSheet({
  open,
  title,
  description,
  targets,
  currency,
  operatorName,
  onOpenChange,
  onCompleted,
}: {
  open: boolean;
  title: string;
  description: string;
  targets: EnrichedPosition[];
  currency: string;
  operatorName: string;
  onOpenChange: (open: boolean) => void;
  onCompleted: () => void;
}) {
  const [reason, setReason] = React.useState("");
  const [notifyTraders, setNotifyTraders] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setReason("");
      setNotifyTraders(true);
      setError(null);
    }
  }, [open]);

  const totalLots = targets.reduce((s, r) => s + r.remainingVolume, 0);
  const totalNotional = targets.reduce((s, r) => s + r.notionalUsd, 0);
  const totalPnl = targets.reduce((s, r) => s + r.effectivePnl, 0);

  const handleConfirm = () => {
    const check = validatePositionAuditReason(reason, "execute market liquidation");
    if (!check.valid) {
      setError(check.error ?? "Audit reason required.");
      return;
    }
    closePositionsAtMarket({
      positions: targets.map((r) => ({
        id: r.position.id,
        symbol: r.position.symbol,
        side: r.position.side,
        remainingVolume: r.remainingVolume,
        currentPrice: r.position.currentPrice,
        effectivePnl: r.effectivePnl,
        accountId: r.position.accountId,
        login: r.login,
      })),
      reason,
      actor: operatorName,
      notifyTraders,
    });
    toast({
      title: targets.length === 1 ? "Position force-closed" : `${targets.length} positions liquidated`,
      description: `Closed ${totalLots.toFixed(2)} lots at market. Audit entry recorded.`,
    });
    onOpenChange(false);
    onCompleted();
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      icon="dangerous"
      title={title}
      description={description}
      footer={
        <>
          <StitchButton variant="surface" onClick={() => onOpenChange(false)}>
            Cancel
          </StitchButton>
          <StitchButton variant="destructive" onClick={handleConfirm}>
            Confirm Market Close ({targets.length})
          </StitchButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/25 p-3 text-xs">
          <div>
            <div className="text-muted-foreground">Positions</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
              {targets.length} ({totalLots.toFixed(2)} lots)
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">Notional</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
              {formatCompactMoney(totalNotional, currency)}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">Est. Realized P&amp;L</div>
            <div
              className={cn(
                "mt-0.5 font-mono font-semibold tabular-nums",
                totalPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
              )}
            >
              {formatSignedMoney(totalPnl, currency)}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="close-audit-reason" className="text-xs font-medium text-foreground">
            Mandatory Audit Reason
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[
              "Hard daily drawdown breach liquidation",
              "Mandatory stop-loss policy violation",
              "Cross-account hedging enforcement",
              "High-impact macro news flatten",
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setReason(preset);
                  setError(null);
                }}
                className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] text-foreground hover:bg-muted"
              >
                {preset}
              </button>
            ))}
          </div>
          <Textarea
            id="close-audit-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            placeholder="Describe the risk or compliance reason for liquidating at market…"
            className="min-h-20 text-xs"
          />
          {error ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/20 px-3 py-2.5 text-xs font-medium text-foreground">
          <Checkbox
            checked={notifyTraders}
            onCheckedChange={(v) => setNotifyTraders(v === true)}
            className="border-muted-foreground/50"
          />
          Email affected traders with timestamped liquidation price &amp; reason
        </label>
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 3. A-Book / B-Book Liquidity Reroute Sheet                      */
/* ═══════════════════════════════════════════════════════════════ */

export function RerouteBookSheet({
  open,
  targets,
  operatorName,
  onOpenChange,
  onCompleted,
}: {
  open: boolean;
  targets: EnrichedPosition[];
  operatorName: string;
  onOpenChange: (open: boolean) => void;
  onCompleted: () => void;
}) {
  const [targetBook, setTargetBook] = React.useState<ExecutionBook>("A-Book");
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setTargetBook("A-Book");
      setReason("");
      setError(null);
    }
  }, [open]);

  const handleConfirm = () => {
    const check = validatePositionAuditReason(reason, "reroute execution book");
    if (!check.valid) {
      setError(check.error ?? "Reason required.");
      return;
    }
    reroutePositionsBook({
      positions: targets.map((r) => ({
        id: r.position.id,
        symbol: r.position.symbol,
        login: r.login,
      })),
      targetBook,
      reason,
      actor: operatorName,
    });
    toast({
      title: `Rerouted ${targets.length} position${targets.length === 1 ? "" : "s"} to ${targetBook}`,
      description: "Liquidity bridge routing updated and logged.",
    });
    onOpenChange(false);
    onCompleted();
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      icon="swap_horiz"
      title={`Reroute Liquidity Book (${targets.length})`}
      description="Shift open position flow between internal B-Book dealing desk, A-Book STP, or 50/50 Hybrid hedging."
      footer={
        <>
          <StitchButton variant="surface" onClick={() => onOpenChange(false)}>
            Cancel
          </StitchButton>
          <StitchButton variant="primary" onClick={handleConfirm}>
            <Layers className="h-3.5 w-3.5" />
            Apply {targetBook}
          </StitchButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["B-Book", "Internal dealing desk"],
              ["Hybrid", "50% LP external hedge"],
              ["A-Book", "100% external LP STP"],
            ] as const
          ).map(([book, desc]) => (
            <button
              key={book}
              type="button"
              onClick={() => setTargetBook(book)}
              className={cn(
                "rounded-lg border px-3 py-2.5 text-start transition-colors",
                targetBook === book
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted/50",
              )}
            >
              <div className="text-xs font-semibold text-foreground">{book}</div>
              <div className="mt-0.5 text-[11px]">{desc}</div>
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reroute-reason" className="text-xs font-medium text-foreground">
            Routing Rationale (required)
          </label>
          <Textarea
            id="reroute-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            placeholder="e.g. Hedging net long XAUUSD delta prior to FOMC announcement"
            className="min-h-20 text-xs"
          />
          {error ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 4. Emergency Flatten & Lock Account Sheet                       */
/* ═══════════════════════════════════════════════════════════════ */

export function FlattenAccountSheet({
  target,
  accountOpenPositions,
  currency,
  operatorName,
  onClose,
  onCompleted,
}: {
  target: EnrichedPosition | null;
  accountOpenPositions: EnrichedPosition[];
  currency: string;
  operatorName: string;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (target) {
      setReason("");
      setError(null);
    }
  }, [target]);

  const totalPnl = accountOpenPositions.reduce((s, r) => s + r.effectivePnl, 0);

  const handleConfirm = () => {
    if (!target) return;
    const check = validatePositionAuditReason(reason, "flatten and lock this account");
    if (!check.valid) {
      setError(check.error ?? "Audit reason required.");
      return;
    }
    flattenAndLockAccount({
      accountId: target.position.accountId,
      login: target.login,
      openAccountPositions: accountOpenPositions.map((r) => ({
        id: r.position.id,
        symbol: r.position.symbol,
        side: r.position.side,
        remainingVolume: r.remainingVolume,
        currentPrice: r.position.currentPrice,
        effectivePnl: r.effectivePnl,
        accountId: r.position.accountId,
        login: r.login,
      })),
      reason,
      actor: operatorName,
    });
    toast({
      title: `Account ${target.login} flattened & locked`,
      description: `Closed ${accountOpenPositions.length} open leg(s) and revoked trading permissions.`,
    });
    onClose();
    onCompleted();
  };

  return (
    <StitchSheet
      open={!!target}
      onOpenChange={(open) => !open && onClose()}
      icon="block"
      title={target ? `Flatten & Lock ${target.login}` : "Flatten Account"}
      description="Cancels all open risk on this account at market and switches the login to blocked / read-only."
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>
            Cancel
          </StitchButton>
          <StitchButton variant="destructive" onClick={handleConfirm}>
            <AlertTriangle className="h-3.5 w-3.5" />
            Flatten All &amp; Block Account
          </StitchButton>
        </>
      }
    >
      {target ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-xs">
            <div className="font-semibold text-foreground">
              {target.traderName} · {target.login} ({target.platform})
            </div>
            <div className="mt-1 tabular-nums text-muted-foreground">
              {accountOpenPositions.length} open position{accountOpenPositions.length === 1 ? "" : "s"} · Combined floating P&amp;L{" "}
              <strong className={totalPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}>
                {formatSignedMoney(totalPnl, currency)}
              </strong>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="flatten-account-reason" className="text-xs font-medium text-foreground">
              Mandatory Enforcement Reason
            </label>
            <Textarea
              id="flatten-account-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              placeholder="e.g. Hard daily drawdown breach — flattening book and moving login to read-only"
              className="min-h-20 text-xs"
            />
            {error ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 5. Bulk Protective Stop-Loss Enforcement Sheet                  */
/* ═══════════════════════════════════════════════════════════════ */

export function BulkProtectSlSheet({
  open,
  targets,
  currency,
  operatorName,
  onOpenChange,
  onCompleted,
}: {
  open: boolean;
  targets: EnrichedPosition[];
  currency: string;
  operatorName: string;
  onOpenChange: (open: boolean) => void;
  onCompleted: () => void;
}) {
  const [slPct, setSlPct] = React.useState(0.01);
  const [attachTp, setAttachTp] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setSlPct(0.01);
      setAttachTp(false);
      setReason("");
      setError(null);
    }
  }, [open]);

  const totalNotional = targets.reduce((s, r) => s + r.notionalUsd, 0);
  const unprotectedCount = targets.filter((r) => !r.hasStopLoss).length;

  const handleConfirm = () => {
    const check = validatePositionAuditReason(
      reason,
      "enforce protective stop-loss brackets",
    );
    if (!check.valid) {
      setError(check.error ?? "Audit reason required.");
      return;
    }

    const updates = targets.map((r) => {
      const brackets = computeProtectiveBrackets(
        {
          side: r.position.side,
          currentPrice: r.position.currentPrice,
          symbol: r.position.symbol,
        },
        slPct,
        attachTp ? slPct * 2 : undefined,
      );
      return {
        id: r.position.id,
        symbol: r.position.symbol,
        login: r.login,
        sl: brackets.sl,
        tp: brackets.tp || (r.tpPrice !== null ? String(r.tpPrice) : ""),
      };
    });

    bulkUpdatePositionBrackets({
      updates,
      reason,
      actor: operatorName,
    });

    toast({
      title: `Protective SL attached to ${updates.length} position${updates.length === 1 ? "" : "s"}`,
      description: `Applied ${(slPct * 100).toFixed(1)}% protective stop-loss from current mark and logged audit trail.`,
    });
    onOpenChange(false);
    onCompleted();
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      icon="shield"
      title={`Attach Protective Stop-Loss (${targets.length})`}
      description="Applies directional protective stop-loss brackets relative to current mark price across all targeted open positions."
      footer={
        <>
          <StitchButton variant="surface" onClick={() => onOpenChange(false)}>
            Cancel
          </StitchButton>
          <StitchButton variant="primary" onClick={handleConfirm}>
            <ShieldCheck className="h-3.5 w-3.5" />
            Enforce {(slPct * 100).toFixed(1)}% SL ({targets.length})
          </StitchButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/25 p-3 text-xs">
          <div>
            <div className="text-muted-foreground">Targeted Legs</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
              {targets.length} ({unprotectedCount} no SL)
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">Covered Notional</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
              {formatCompactMoney(totalNotional, currency)}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">SL Distance</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
              ±{(slPct * 100).toFixed(1)}% mark
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-medium text-foreground">
            Protective Stop-Loss Offset from Current Mark
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: "0.5%", value: 0.005, hint: "Tight scalp" },
              { label: "1.0%", value: 0.01, hint: "Standard desk" },
              { label: "1.5%", value: 0.015, hint: "Swing buffer" },
              { label: "2.0%", value: 0.02, hint: "Wide volatility" },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setSlPct(opt.value)}
                className={cn(
                  "rounded-lg border px-2.5 py-2 text-start transition-colors",
                  slPct === opt.value
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/50",
                )}
              >
                <div className="font-mono text-xs font-semibold tabular-nums text-foreground">
                  {opt.label}
                </div>
                <div className="text-[11px]">{opt.hint}</div>
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs font-medium text-foreground">
          <Checkbox
            checked={attachTp}
            onCheckedChange={(v) => setAttachTp(v === true)}
            className="border-muted-foreground/50"
          />
          Also set symmetric 2:1 Take Profit (±{(slPct * 200).toFixed(1)}% from mark)
        </label>

        <div className="space-y-1.5">
          <label htmlFor="bulk-sl-reason" className="text-xs font-medium text-foreground">
            Mandatory Audit Reason
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[
              "Mandatory stop-loss compliance sweep",
              "Pre-CPI / NFP volatility risk protection",
              "Weekend rollover gap protection",
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setReason(preset);
                  setError(null);
                }}
                className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] text-foreground hover:bg-muted"
              >
                {preset}
              </button>
            ))}
          </div>
          <Textarea
            id="bulk-sl-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            placeholder="Describe the risk compliance rationale for attaching protective stop-losses…"
            className="min-h-20 text-xs"
          />
          {error ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </StitchSheet>
  );
}

