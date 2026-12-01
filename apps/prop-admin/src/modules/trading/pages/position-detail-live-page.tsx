"use client";

import { useMemo, useState } from "react";
import { z } from "zod";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantAccounts,
  getTenantPositions,
  type Position,
} from "@/lib/platform/mock-data";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { emitLifecycle } from "@pfaas/lifecycle";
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

const posOpsSchema = z.object({
  closed: z.record(
    z.string(),
    z.object({
      closedAt: z.string(),
      closePrice: z.number(),
      reason: z.string(),
      actor: z.string(),
    }),
  ),
  brackets: z.record(
    z.string(),
    z.object({
      sl: z.string(),
      tp: z.string(),
      updatedAt: z.string(),
    }),
  ),
});

type PosOpsStore = z.infer<typeof posOpsSchema>;
const SLOT = "trading-positions-ops";

export function PositionDetailLivePage({ id }: { id?: string }) {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "dealing-desk";

  const [ops, setOps] = useState<PosOpsStore>(() =>
    loadDemoState(SLOT, posOpsSchema, { closed: {}, brackets: {} }),
  );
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
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);

  const effectiveSl = savedBracket?.sl ?? (activePos ? (activePos.side === "buy" ? (activePos.entryPrice * 0.992).toFixed(4) : (activePos.entryPrice * 1.008).toFixed(4)) : "—");
  const effectiveTp = savedBracket?.tp ?? (activePos ? (activePos.side === "buy" ? (activePos.entryPrice * 1.015).toFixed(4) : (activePos.entryPrice * 0.985).toFixed(4)) : "—");

  const handleSaveBrackets = () => {
    if (!activePos) return;
    const nextSl = slInput.trim() || effectiveSl;
    const nextTp = tpInput.trim() || effectiveTp;
    const nextOps: PosOpsStore = {
      ...ops,
      brackets: {
        ...ops.brackets,
        [activePos.id]: {
          sl: nextSl,
          tp: nextTp,
          updatedAt: new Date().toISOString(),
        },
      },
    };
    setOps(nextOps);
    saveDemoState(SLOT, nextOps);
    recordAudit({
      action: "Modified position SL/TP brackets",
      entity: "position",
      entityId: activePos.id,
      summary: `${activePos.symbol} (${activePos.id}) SL=${nextSl}, TP=${nextTp} by ${operatorName}${reasonInput ? ` — ${reasonInput}` : ""}`,
      severity: "info",
    });
    setSlInput("");
    setTpInput("");
    setReasonInput("");
    toast({
      title: "SL/TP Brackets Updated",
      description: `${activePos.symbol} synced to bridge (SL: ${nextSl}, TP: ${nextTp}).`,
    });
  };

  const handleForceClose = () => {
    if (!activePos) return;
    const now = new Date().toISOString();
    const nextOps: PosOpsStore = {
      ...ops,
      closed: {
        ...ops.closed,
        [activePos.id]: {
          closedAt: now,
          closePrice: activePos.currentPrice,
          reason: reasonInput.trim() || "Dealing desk manual market close",
          actor: operatorName,
        },
      },
    };
    setOps(nextOps);
    saveDemoState(SLOT, nextOps);
    recordAudit({
      action: "Closed live position at market",
      entity: "position",
      entityId: activePos.id,
      summary: `${activePos.side.toUpperCase()} ${activePos.volume} ${activePos.symbol} closed @ ${activePos.currentPrice} (PnL ${formatCurrency(activePos.pnl, currency)}) by ${operatorName}`,
      severity: "warning",
    });
    emitLifecycle({
      entity: { kind: "account", id: activePos.accountId },
      name: "trade.closed",
      actor: "prop-admin",
      key: `close:${activePos.id}`,
      payload: {
        positionId: activePos.id,
        accountId: activePos.accountId,
        accountName: linkedAccount?.traderName ?? null,
        accountSize: linkedAccount?.balance ?? 50000,
        pnl: activePos.pnl,
        closedAt: now,
      },
    });
    setCloseDialogOpen(false);
    setReasonInput("");
    toast({
      title: "Position Closed at Market",
      description: `${activePos.symbol} (${activePos.volume} lots) settled at ${activePos.currentPrice}.`,
    });
  };

  if (!activePos) {
    return (
      <Page>
        <PageHeader title="Live Position Inspector" description="No active positions found for this tenant." icon={CandlestickChart} />
        <PageContent>
          <Button variant="outline" size="sm" onClick={() => navigate("trading-positions")}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Back to Open Positions
          </Button>
        </PageContent>
      </Page>
    );
  }

  const notionalUsd = Math.round(activePos.volume * activePos.currentPrice * (activePos.symbol.endsWith("USD") && activePos.currentPrice < 10 ? 100000 : activePos.symbol === "XAUUSD" ? 100 : 1));
  const usedMargin = Math.max(120, Math.round(notionalUsd / 100));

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
              <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Open Book
            </Button>
            {!isClosed && (
              <Button size="sm" variant="destructive" onClick={() => setCloseDialogOpen(true)}>
                <Ban className="mr-1 h-3.5 w-3.5" /> Close at Market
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
          <MetricCard label="Margin Utilized (1:100)" value={formatCurrency(usedMargin, currency)} icon={ShieldAlert} />
          <MetricCard label="Status" value={isClosed ? "Closed (Desk)" : "Live Open"} icon={CandlestickChart} tone={isClosed ? "default" : "info"} />
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-lg border bg-card p-4 space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between border-b pb-2.5">
              <h2 className="text-sm font-semibold">Execution & Exposure Breakdown</h2>
              <div className="flex items-center gap-2">
                <StatusBadge tone={activePos.side === "buy" ? "success" : "danger"} className="uppercase">
                  {activePos.side} {activePos.volume} Lots
                </StatusBadge>
                <StatusBadge tone={isClosed ? "muted" : "info"}>
                  {isClosed ? "Settled" : linkedAccount?.platform ?? "MT5"}
                </StatusBadge>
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
          </div>
        </div>

        <AlertDialog open={closeDialogOpen} onOpenChange={setCloseDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Close {activePos.symbol} ({activePos.volume} lots) at Market?</AlertDialogTitle>
              <AlertDialogDescription>
                Executes immediate market liquidation at {activePos.currentPrice} with estimated P&L {formatCurrency(activePos.pnl, currency)} and emits a trade.closed lifecycle event.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleForceClose} className="bg-rose-600 hover:bg-rose-700 text-white">
                Execute Market Close
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
