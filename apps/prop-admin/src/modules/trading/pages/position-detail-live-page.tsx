"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantAccounts,
  getTenantPositions,
  type Position,
} from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import {
  CandlestickChart,
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  ArrowLeft,
  SlidersHorizontal,
  Ban,
  ExternalLink,
} from "lucide-react";
import {
  computeEffectiveBook,
  computePositionNotionalUsd,
  parseLeverageDenominator,
} from "@/modules/trading/position-desk-logic";
import {
  closePositionsAtMarket,
  getPositionOpsSnapshot,
  partialClosePosition,
  updatePositionBrackets,
  usePositionOpsVersion,
} from "@/modules/trading/position-ops-store";

export function PositionDetailLivePage({ id }: { id?: string }) {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "dealing-desk";

  const opsVersion = usePositionOpsVersion();
  const ops = useMemo(() => {
    void opsVersion;
    return getPositionOpsSnapshot();
  }, [opsVersion]);
  const allPositions = useMemo(() => getTenantPositions(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const [selectedPosId, setSelectedPosId] = useState<string>(id ?? "");

  const activePos = useMemo<Position | null>(() => {
    if (allPositions.length === 0) return null;
    return (
      allPositions.find((p) => p.id === (selectedPosId || id)) ??
      allPositions.find((p) => !ops.closed[p.id]) ??
      allPositions[0]
    );
  }, [allPositions, selectedPosId, id, ops.closed]);

  const linkedAccount = useMemo(
    () => accounts.find((a) => a.id === activePos?.accountId),
    [accounts, activePos],
  );

  const isClosed = activePos ? Boolean(ops.closed[activePos.id]) : false;
  const savedBracket = activePos ? ops.brackets[activePos.id] : undefined;

  const [slInput, setSlInput] = useState("");
  const [tpInput, setTpInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [closeReasonInput, setCloseReasonInput] = useState("");
  const [partialClosePct, setPartialClosePct] = useState(50);
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);

  const partialClosedLots = activePos ? (ops.partialClosedLots?.[activePos.id] ?? 0) : 0;
  const remainingLots = activePos ? Math.max(0.01, Number((activePos.volume - partialClosedLots).toFixed(2))) : 0;

  const effectiveSl = savedBracket?.sl ?? (activePos ? (activePos.side === "buy" ? (activePos.entryPrice * 0.992).toFixed(4) : (activePos.entryPrice * 1.008).toFixed(4)) : "—");
  const effectiveTp = savedBracket?.tp ?? (activePos ? (activePos.side === "buy" ? (activePos.entryPrice * 1.015).toFixed(4) : (activePos.entryPrice * 0.985).toFixed(4)) : "—");

  const handleSaveBrackets = () => {
    if (!activePos) return;
    const nextSlRaw = slInput.trim() || effectiveSl;
    const nextTpRaw = tpInput.trim() || effectiveTp;
    const slNum = Number(nextSlRaw);
    const tpNum = Number(nextTpRaw);
    if (!Number.isFinite(slNum) || slNum <= 0 || !Number.isFinite(tpNum) || tpNum <= 0) {
      toast({
        title: "Invalid SL / TP price",
        description: "Stop Loss and Take Profit must be valid positive numbers.",
        variant: "destructive",
      });
      return;
    }
    if (activePos.side === "buy") {
      if (slNum >= activePos.currentPrice) {
        toast({
          title: "Inverted Stop Loss for BUY",
          description: `Stop Loss (${slNum}) must be strictly below current mark (${activePos.currentPrice}).`,
          variant: "destructive",
        });
        return;
      }
      if (tpNum <= activePos.currentPrice) {
        toast({
          title: "Inverted Take Profit for BUY",
          description: `Take Profit (${tpNum}) must be strictly above current mark (${activePos.currentPrice}).`,
          variant: "destructive",
        });
        return;
      }
    } else {
      if (slNum <= activePos.currentPrice) {
        toast({
          title: "Inverted Stop Loss for SELL",
          description: `Stop Loss (${slNum}) must be strictly above current mark (${activePos.currentPrice}).`,
          variant: "destructive",
        });
        return;
      }
      if (tpNum >= activePos.currentPrice) {
        toast({
          title: "Inverted Take Profit for SELL",
          description: `Take Profit (${tpNum}) must be strictly below current mark (${activePos.currentPrice}).`,
          variant: "destructive",
        });
        return;
      }
    }

    updatePositionBrackets({
      id: activePos.id,
      symbol: activePos.symbol,
      login: linkedAccount?.login ?? activePos.accountId,
      sl: String(slNum),
      tp: String(tpNum),
      reason: reasonInput.trim() || "Live position detail SL/TP intervention",
      actor: operatorName,
    });
    setSlInput("");
    setTpInput("");
    setReasonInput("");
    toast({
      title: "SL/TP Brackets Updated",
      description: `${activePos.symbol} synced to bridge (SL: ${slNum}, TP: ${tpNum}).`,
    });
  };

  const handlePartialClose = () => {
    if (!activePos || isClosed) return;
    if (partialClosePct >= 100) {
      setCloseDialogOpen(true);
      return;
    }
    const lotsToClose = Math.max(0.01, Number(((remainingLots * partialClosePct) / 100).toFixed(2)));
    if (lotsToClose >= remainingLots) {
      setCloseDialogOpen(true);
      return;
    }
    const newRemaining = Math.max(0.01, Number((remainingLots - lotsToClose).toFixed(2)));
    partialClosePosition({
      id: activePos.id,
      symbol: activePos.symbol,
      side: activePos.side,
      login: linkedAccount?.login ?? activePos.accountId,
      accountId: activePos.accountId,
      closeLots: lotsToClose,
      newRemaining,
      currentPrice: activePos.currentPrice,
      reason: reasonInput.trim() || `Partial close (${partialClosePct}%) from Live Position Inspector`,
      actor: operatorName,
    });
    toast({
      title: "Partial Close Executed",
      description: `Closed ${lotsToClose} lots of ${activePos.symbol} @ ${activePos.currentPrice}. Remaining: ${newRemaining.toFixed(2)} lots.`,
    });
  };

  const handleForceClose = () => {
    if (!activePos) return;
    const trimmedReason = closeReasonInput.trim();
    if (trimmedReason.length < 5) {
      toast({
        title: "Audit reason required",
        description: "Provide a forced liquidation reason (minimum 5 characters).",
        variant: "destructive",
      });
      return;
    }
    closePositionsAtMarket({
      positions: [
        {
          id: activePos.id,
          symbol: activePos.symbol,
          side: activePos.side,
          remainingVolume: remainingLots,
          currentPrice: activePos.currentPrice,
          effectivePnl: activePos.pnl,
          accountId: activePos.accountId,
          login: linkedAccount?.login ?? activePos.accountId,
        },
      ],
      reason: trimmedReason,
      actor: operatorName,
      notifyTraders: true,
    });
    setCloseDialogOpen(false);
    setCloseReasonInput("");
    toast({
      title: "Position Closed at Market",
      description: `${activePos.symbol} (${remainingLots} lots) settled at ${activePos.currentPrice}.`,
    });
  };

  if (!activePos) {
    return (
      <Page>
        <PageHeader title="Live Position Inspector" description="No active positions found for this tenant." icon={CandlestickChart} />
        <PageContent>
          <Button variant="outline" size="sm" onClick={() => navigate("trading-positions")}>
            <ArrowLeft className="me-1 h-4 w-4" /> Back to Open Positions
          </Button>
        </PageContent>
      </Page>
    );
  }

  const leverageDenom = parseLeverageDenominator(linkedAccount?.leverage);
  const notionalUsd = Math.round(computePositionNotionalUsd(activePos.symbol, remainingLots, activePos.currentPrice));
  const usedMargin = Math.max(10, Math.round(notionalUsd / leverageDenom));
  const effectiveBook = computeEffectiveBook(
    activePos,
    linkedAccount,
    notionalUsd,
    ops.bookOverrides?.[activePos.id],
  );
  const routingBook =
    effectiveBook === "A-Book"
      ? "A-Book (STP)"
      : effectiveBook === "Hybrid"
        ? "Hybrid (50/50)"
        : "B-Book (Internalized)";
  const accountBalance = linkedAccount?.balance ?? 50000;
  const dailyDdLimitUsd = accountBalance * 0.05;
  const positionLossUsd = Math.max(0, -activePos.pnl);
  const ddConsumedPct = Math.min(100, (positionLossUsd / Math.max(1, dailyDdLimitUsd)) * 100);
  const ddHeadroomUsd = Math.max(0, dailyDdLimitUsd - positionLossUsd);

  return (
    <Page>
      <PageHeader
        title={`Live Position: ${activePos.symbol} (${activePos.id})`}
        description={`Real-time dealing-desk telemetry for account #${linkedAccount?.login ?? activePos.accountId} (${linkedAccount?.traderName ?? "Trader"}).`}
        icon={CandlestickChart}
        actions={
          <div className="flex items-center gap-2">
            <select
              aria-label="Switch live position"
              value={activePos.id}
              onChange={(e) => setSelectedPosId(e.target.value)}
              className="h-8 rounded-md border bg-background px-2 text-xs"
            >
              {allPositions.slice(0, 20).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} · {p.symbol} ({p.side.toUpperCase()} {p.volume}) {ops.closed[p.id] ? "[Closed]" : ""}
                </option>
              ))}
            </select>
            <Button size="sm" variant="outline" onClick={() => navigate("trading-positions")}>
              <ArrowLeft className="me-1 h-3.5 w-3.5" /> Open Book
            </Button>
            {!isClosed && (
              <Button size="sm" variant="destructive" onClick={() => setCloseDialogOpen(true)}>
                <Ban className="me-1 h-3.5 w-3.5" /> Close at Market
              </Button>
            )}
          </div>
        }
      />

      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Floating P&L"
            value={`${activePos.pnl >= 0 ? "+" : ""}${formatCurrency(activePos.pnl, currency)}`}
            deltaLabel={`${activePos.pnlPct >= 0 ? "+" : ""}${activePos.pnlPct.toFixed(2)}% price move`}
            icon={activePos.pnl >= 0 ? TrendingUp : TrendingDown}
            tone={activePos.pnl >= 0 ? "positive" : "negative"}
          />
          <MetricCard label="Entry vs Mark" value={`${activePos.entryPrice} → ${activePos.currentPrice}`} icon={CandlestickChart} />
          <MetricCard
            label={`Margin Utilized (${linkedAccount?.leverage ?? "1:100"})`}
            value={formatCurrency(usedMargin, currency)}
            deltaLabel={`Notional ${formatCurrency(notionalUsd, currency)}`}
            icon={ShieldAlert}
          />
          <MetricCard
            label="Status & Book"
            value={isClosed ? "Closed (Desk)" : routingBook}
            deltaLabel={`${remainingLots.toFixed(2)} lots active`}
            icon={CandlestickChart}
            tone={isClosed ? "default" : "info"}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-lg border bg-card p-4 space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
              <h2 className="text-sm font-semibold">Execution & Exposure Breakdown</h2>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={activePos.side === "buy" ? "success" : "danger"} className="uppercase">
                  {activePos.side} {remainingLots.toFixed(2)} Lots
                </StatusBadge>
                <StatusBadge tone={linkedAccount?.phase === "funded" ? "info" : "warning"}>
                  {routingBook}
                </StatusBadge>
                <StatusBadge tone={isClosed ? "muted" : "info"}>
                  {isClosed ? "Settled" : linkedAccount?.platform ?? "MT5"}
                </StatusBadge>
              </div>
            </div>

            {/* Distance to Daily-DD Breach Meter */}
            <div className="rounded-md border bg-muted/20 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Distance to Daily-DD Breach (5% = {formatCurrency(dailyDdLimitUsd, currency)})</span>
                <span className={ddConsumedPct >= 80 ? "font-mono font-bold text-rose-600" : ddConsumedPct >= 50 ? "font-mono font-semibold text-amber-600" : "font-mono font-semibold text-emerald-600"}>
                  {formatCurrency(ddHeadroomUsd, currency)} buffer left ({ddConsumedPct.toFixed(1)}% consumed)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={ddConsumedPct >= 80 ? "h-full bg-rose-500" : ddConsumedPct >= 50 ? "h-full bg-amber-500" : "h-full bg-emerald-500"}
                  style={{ width: `${Math.max(4, ddConsumedPct)}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-md bg-muted/30 p-2.5">
                <div className="text-muted-foreground">Account Login</div>
                <div className="font-mono font-semibold mt-0.5">#{linkedAccount?.login ?? activePos.accountId}</div>
              </div>
              <div className="rounded-md bg-muted/30 p-2.5">
                <div className="text-muted-foreground">Trader</div>
                <button
                  type="button"
                  onClick={() => navigate("trader-detail", { id: activePos.traderId })}
                  className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400 mt-0.5 flex items-center gap-1"
                >
                  {linkedAccount?.traderName ?? activePos.traderId}
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
              <div className="rounded-md bg-muted/30 p-2.5">
                <div className="text-muted-foreground">Opened At</div>
                <div className="font-mono mt-0.5">{new Date(activePos.openedAt).toLocaleString()}</div>
              </div>
              <div className="rounded-md bg-muted/30 p-2.5">
                <div className="text-muted-foreground">Active Stop Loss</div>
                <div className="font-mono font-semibold mt-0.5">{effectiveSl}</div>
              </div>
              <div className="rounded-md bg-muted/30 p-2.5">
                <div className="text-muted-foreground">Active Take Profit</div>
                <div className="font-mono font-semibold mt-0.5">{effectiveTp}</div>
              </div>
              <div className="rounded-md bg-muted/30 p-2.5">
                <div className="text-muted-foreground">Accrued Swap</div>
                <div className="font-mono font-semibold mt-0.5">{formatCurrency(activePos.swap, currency)}</div>
              </div>
            </div>

            {isClosed && ops.closed[activePos.id] && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                <div className="font-semibold">Position Closed by {ops.closed[activePos.id].actor}</div>
                <div className="text-muted-foreground mt-0.5">
                  Settled at {ops.closed[activePos.id].closePrice} on {new Date(ops.closed[activePos.id].closedAt).toLocaleString()} · {ops.closed[activePos.id].reason}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-lg border bg-card p-4 space-y-3 lg:col-span-5">
            <div className="flex items-center gap-2 border-b pb-2.5">
              <SlidersHorizontal className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-semibold">Risk Desk SL/TP Intervention</h2>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="pos-sl-input" className="text-xs">New Stop Loss</Label>
                <Input
                  id="pos-sl-input"
                  value={slInput}
                  onChange={(e) => setSlInput(e.target.value)}
                  placeholder={effectiveSl}
                  disabled={isClosed}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pos-tp-input" className="text-xs">New Take Profit</Label>
                <Input
                  id="pos-tp-input"
                  value={tpInput}
                  onChange={(e) => setTpInput(e.target.value)}
                  placeholder={effectiveTp}
                  disabled={isClosed}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="pos-reason-input" className="text-xs">Dealing Desk Audit Note</Label>
              <Textarea
                id="pos-reason-input"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="e.g. Pre-news spread protection or trader risk desk request"
                rows={2}
                disabled={isClosed}
                className="text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button size="sm" variant="outline" disabled={isClosed} onClick={handleSaveBrackets}>
                Apply SL/TP Override
              </Button>
            </div>

            {/* Partial Close Control */}
            <div className="border-t pt-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <Label htmlFor="partial-close-slider" className="font-semibold">
                  Partial Market Close ({partialClosePct}%)
                </Label>
                <span className="font-mono text-muted-foreground">
                  {Math.max(0.01, Number(((remainingLots * partialClosePct) / 100).toFixed(2)))} / {remainingLots.toFixed(2)} lots
                </span>
              </div>
              <input
                id="partial-close-slider"
                type="range"
                min={10}
                max={100}
                step={10}
                disabled={isClosed}
                value={partialClosePct}
                onChange={(e) => setPartialClosePct(Number(e.target.value))}
                className="w-full accent-primary"
              />
              <div className="flex justify-end">
                <Button size="sm" variant="secondary" disabled={isClosed} onClick={handlePartialClose}>
                  Close {partialClosePct}% at Market
                </Button>
              </div>
            </div>
          </div>
        </div>

        <AlertDialog open={closeDialogOpen} onOpenChange={(o) => { setCloseDialogOpen(o); if (!o) setCloseReasonInput(""); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Close {activePos.symbol} ({remainingLots.toFixed(2)} lots) at Market?</AlertDialogTitle>
              <AlertDialogDescription>
                Executes immediate forced liquidation at {activePos.currentPrice} with estimated P&L {formatCurrency(activePos.pnl, currency)} and emits a trade.closed lifecycle event.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="force-close-reason" className="text-xs">Mandatory Liquidation Audit Reason (min 5 chars)</Label>
              <Textarea
                id="force-close-reason"
                value={closeReasonInput}
                onChange={(e) => setCloseReasonInput(e.target.value)}
                placeholder="e.g. Daily drawdown breach containment / weekend hold policy enforcement"
                rows={2}
                className="text-xs"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={closeReasonInput.trim().length < 5}
                onClick={handleForceClose}
                className="bg-rose-600 hover:bg-rose-700 text-white"
              >
                Execute Market Close
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
