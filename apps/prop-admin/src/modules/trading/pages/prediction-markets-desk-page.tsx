"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  formatDisplayCurrency,
  getPredictionMarketsVersion,
  getUiPreferencesVersion,
  readPredictionMarketsState,
  readUiPreferences,
  resetPredictionMarkets,
  subscribePredictionMarkets,
  subscribeUiPreferences,
  updatePredictionEventStatus,
  type PredictionEventContract,
  type PredictionEventStatus,
} from "@pfaas/platform-core";
import {
  Activity,
  Download,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Settings2,
  ShieldAlert,
  TrendingUp,
  Zap,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  computePredictionDeskSummary,
  validatePredictionCapAndPrice,
} from "@/modules/trading/trading-ops-helpers";

export function PredictionMarketsDeskPage() {
  const version = useSyncExternalStore(
    subscribePredictionMarkets,
    getPredictionMarketsVersion,
    () => 0,
  );
  const uiVersion = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => 0,
  );

  const state = useMemo(() => {
    void version;
    return readPredictionMarketsState();
  }, [version]);

  const currency = useMemo(() => {
    void uiVersion;
    return readUiPreferences().currency;
  }, [uiVersion]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | PredictionEventStatus>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const [editingEvent, setEditingEvent] = useState<PredictionEventContract | null>(null);
  const [editCapUsd, setEditCapUsd] = useState(100_000);
  const [editYesCents, setEditYesCents] = useState(50);

  const [settleTarget, setSettleTarget] = useState<PredictionEventContract | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const summary = useMemo(
    () => computePredictionDeskSummary(state.events, state.positions),
    [state.events, state.positions],
  );

  const categories = useMemo(
    () => Array.from(new Set(state.events.map((e) => e.category))),
    [state.events],
  );

  const filteredEvents = useMemo(() => {
    return state.events.filter((ev) => {
      if (statusFilter !== "all" && ev.status !== statusFilter) return false;
      if (categoryFilter !== "all" && ev.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          ev.ticker.toLowerCase().includes(q) ||
          ev.question.toLowerCase().includes(q) ||
          ev.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [state.events, statusFilter, categoryFilter, search]);

  const setStatus = (eventId: string, ticker: string, status: PredictionEventStatus) => {
    updatePredictionEventStatus(eventId, { status });
    recordAudit({
      action:
        status === "paused"
          ? "Halted prediction event contract"
          : status === "settled"
            ? "Settled prediction event contract"
            : "Resumed prediction event contract",
      entity: "prediction-market",
      entityId: eventId,
      module: "trading",
      summary: `${ticker} market status changed to ${status.toUpperCase()}`,
      severity: status === "settled" ? "warning" : "info",
    });
    toast({
      title: `${ticker} set to ${status.toUpperCase()}`,
      description:
        status === "paused"
          ? "Trader order tickets are immediately halted for this event contract."
          : status === "settled"
            ? "Contract marked settled and closed for new positions."
            : "Live YES/NO order entry resumed in Trader Portal.",
    });
  };

  const openRiskEditor = (ev: PredictionEventContract) => {
    setEditingEvent(ev);
    setEditCapUsd(ev.maxExposureUsd);
    setEditYesCents(ev.yesPriceCents);
  };

  const handleSaveRiskLimits = () => {
    if (!editingEvent) return;
    const check = validatePredictionCapAndPrice(editCapUsd, editYesCents);
    if (!check.valid) {
      toast({
        title: "Invalid risk limit parameters",
        description: check.errors[0],
        variant: "destructive",
      });
      return;
    }
    updatePredictionEventStatus(editingEvent.id, {
      maxExposureUsd: Math.round(editCapUsd),
      yesPriceCents: Math.round(editYesCents),
    });
    recordAudit({
      action: "Updated prediction market risk cap & reference odds",
      entity: "prediction-market",
      entityId: editingEvent.id,
      module: "trading",
      summary: `${editingEvent.ticker} max exposure cap set to $${Math.round(editCapUsd).toLocaleString()} and YES odds to ${Math.round(editYesCents)}¢`,
      severity: "warning",
    });
    toast({
      title: `Updated ${editingEvent.ticker} risk limits`,
      description: `Cap $${Math.round(editCapUsd).toLocaleString()} · YES ${Math.round(editYesCents)}¢ synced to Trader Portal.`,
    });
    setEditingEvent(null);
  };

  const handleConfirmReset = () => {
    resetPredictionMarkets();
    recordAudit({
      action: "Reset prediction markets book to defaults",
      entity: "prediction-market",
      module: "trading",
      summary: "Restored default event contract odds, statuses, and exposure caps",
      severity: "warning",
    });
    toast({
      title: "Prediction markets reset",
      description: "Restored default event contract odds and firm exposure caps.",
    });
    setResetConfirmOpen(false);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredEvents,
      [
        { key: "ticker", header: "Ticker", value: (e) => e.ticker },
        { key: "category", header: "Category", value: (e) => e.category },
        { key: "question", header: "Contract Question", value: (e) => e.question },
        { key: "status", header: "Status", value: (e) => e.status },
        { key: "yes", header: "YES Price (c)", value: (e) => e.yesPriceCents },
        { key: "exposure", header: "Firm Exposure ($)", value: (e) => e.firmExposureUsd },
        { key: "cap", header: "Max Cap ($)", value: (e) => e.maxExposureUsd },
        { key: "volume", header: "24h Volume ($)", value: (e) => e.volumeUsd },
        { key: "source", header: "Oracle Source", value: (e) => e.resolutionSource },
      ],
      `prediction-markets-desk-${Date.now()}.csv`,
    );
    recordAudit({
      action: "Exported prediction markets exposure CSV",
      entity: "prediction-market",
      module: "trading",
      summary: `Exported ${filteredEvents.length} event contract(s)`,
      severity: "info",
    });
    toast({ title: "Event book exported", description: `${filteredEvents.length} contracts exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Prediction Markets Risk Desk"
        description="Manage live event-contract exposure limits, adjust YES/NO reference pricing, audit active trader tickets, and halt volatile macro markets."
        icon={Zap}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv} className="gap-1.5">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setResetConfirmOpen(true)}
              className="gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Markets
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Open Event Contracts"
            value={`${summary.openCount} / ${state.events.length}`}
            deltaLabel={`${summary.pausedCount} halted · ${summary.settledCount} settled`}
            icon={Zap}
            tone="positive"
          />
          <MetricCard
            label="24h Contract Volume"
            value={formatDisplayCurrency(summary.totalVolumeUsd, currency, { compact: true })}
            deltaLabel="Across macro, FX & crypto"
            icon={TrendingUp}
          />
          <MetricCard
            label="Net Firm Exposure"
            value={formatDisplayCurrency(summary.totalExposureUsd, currency, { compact: true })}
            deltaLabel={`${summary.utilizationPct}% of global cap`}
            icon={ShieldAlert}
            tone={summary.utilizationPct > 75 ? "negative" : "warning"}
          />
          <MetricCard
            label="Active Trader Tickets"
            value={String(state.positions.length)}
            deltaLabel={`Max payout ${formatDisplayCurrency(summary.totalTicketMaxPayoutUsd, currency, { decimals: 0 })}`}
            icon={Activity}
          />
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Event Contract Exposure &amp; Circuit Breakers</CardTitle>
                <CardDescription className="text-xs">
                  Status and risk cap edits propagate directly to the Trader Portal Prediction Markets venue.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ticker or contract…"
                  className="h-8 w-44 text-xs"
                />
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue placeholder="Category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
                >
                  <SelectTrigger className="h-8 w-28 text-xs">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="open">Open</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="settled">Settled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {filteredEvents.map((ev) => {
              const pct = ev.maxExposureUsd > 0 ? Math.min(100, Math.round((ev.firmExposureUsd / ev.maxExposureUsd) * 100)) : 0;
              return (
                <div
                  key={ev.id}
                  data-testid={`admin-prediction-event-${ev.id}`}
                  className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold">
                        {ev.ticker}
                      </span>
                      <span className="text-xs text-muted-foreground">{ev.category}</span>
                      <span
                        className={cn(
                          "rounded px-2 py-0.5 text-[10px] font-semibold uppercase",
                          ev.status === "open"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : ev.status === "paused"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {ev.status}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-foreground">{ev.question}</p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      <span>
                        YES <strong className="text-emerald-600 dark:text-emerald-400">{ev.yesPriceCents}¢</strong> / NO{" "}
                        <strong className="text-rose-600 dark:text-rose-400">{100 - ev.yesPriceCents}¢</strong>
                      </span>
                      <span>
                        Firm Exposure{" "}
                        <strong className="text-foreground">
                          {formatDisplayCurrency(ev.firmExposureUsd, currency, { decimals: 0 })}
                        </strong>{" "}
                        / {formatDisplayCurrency(ev.maxExposureUsd, currency, { decimals: 0 })} ({pct}%)
                      </span>
                      <span>Oracle: {ev.resolutionSource}</span>
                    </div>
                    <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full transition-all",
                          pct >= 80 ? "bg-rose-500" : pct >= 50 ? "bg-amber-500" : "bg-emerald-500",
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openRiskEditor(ev)}
                      className="gap-1.5"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      Risk Limits
                    </Button>
                    {ev.status === "open" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setStatus(ev.id, ev.ticker, "paused")}
                        className="gap-1.5 border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        Halt Trading
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setStatus(ev.id, ev.ticker, "open")}
                        className="gap-1.5 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        Resume Market
                      </Button>
                    )}
                    {ev.status !== "settled" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setSettleTarget(ev)}
                      >
                        Mark Settled
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Active Trader Tickets Book */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Open Trader Prediction Tickets ({state.positions.length})</CardTitle>
            <CardDescription className="text-xs">
              Live YES/NO binary tickets placed by funded and evaluation traders across active event contracts.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-start">Ticket ID</th>
                    <th className="px-4 py-2.5 text-start">Contract</th>
                    <th className="px-4 py-2.5 text-start">Side</th>
                    <th className="px-4 py-2.5 text-end">Entry Price</th>
                    <th className="px-4 py-2.5 text-end">Stake</th>
                    <th className="px-4 py-2.5 text-end">Max Payout Liability</th>
                    <th className="px-4 py-2.5 text-end">Placed</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {state.positions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                        No open prediction tickets recorded.
                      </td>
                    </tr>
                  ) : (
                    state.positions.map((pos) => (
                      <tr key={pos.id} className="hover:bg-muted/20">
                        <td className="px-4 py-2.5 font-mono font-medium">{pos.id}</td>
                        <td className="px-4 py-2.5">
                          <span className="font-mono font-semibold">{pos.ticker}</span>
                          <span className="ms-2 text-muted-foreground">{pos.question}</span>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge
                            variant={pos.side === "YES" ? "default" : "destructive"}
                            className="text-[10px]"
                          >
                            {pos.side}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-end font-mono tabular-nums">{pos.entryPriceCents}¢</td>
                        <td className="px-4 py-2.5 text-end font-mono tabular-nums">
                          {formatDisplayCurrency(pos.stakeUsd, currency, { decimals: 0 })}
                        </td>
                        <td className="px-4 py-2.5 text-end font-mono font-semibold tabular-nums">
                          {formatDisplayCurrency(pos.maxPayoutUsd, currency, { decimals: 2 })}
                        </td>
                        <td className="px-4 py-2.5 text-end text-muted-foreground tabular-nums">
                          {new Date(pos.placedAtIso).toLocaleDateString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>

      {/* Edit Risk Cap & Odds Dialog */}
      <Dialog open={Boolean(editingEvent)} onOpenChange={(o) => !o && setEditingEvent(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Risk Limits · {editingEvent?.ticker}</DialogTitle>
            <DialogDescription>
              Tune the firm exposure ceiling and YES reference odds for this contract.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label htmlFor="pm-max-cap" className="text-xs">Max Firm Exposure Cap (USD)</Label>
              <Input
                id="pm-max-cap"
                type="number"
                step="10000"
                min="10000"
                value={editCapUsd}
                onChange={(e) => setEditCapUsd(Number(e.target.value))}
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pm-yes-price" className="text-xs">YES Reference Price (1–99¢)</Label>
              <Input
                id="pm-yes-price"
                type="number"
                min="1"
                max="99"
                value={editYesCents}
                onChange={(e) => setEditYesCents(Number(e.target.value))}
                className="font-mono"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingEvent(null)}>Cancel</Button>
            <Button onClick={handleSaveRiskLimits}>Save Risk Limits</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Settle Dialog */}
      <AlertDialog open={Boolean(settleTarget)} onOpenChange={(o) => !o && setSettleTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark {settleTarget?.ticker} as settled?</AlertDialogTitle>
            <AlertDialogDescription>
              Settling closes this event contract permanently for new YES/NO tickets and locks final oracle settlement.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!settleTarget) return;
                setStatus(settleTarget.id, settleTarget.ticker, "settled");
                setSettleTarget(null);
              }}
            >
              Confirm Settlement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm Reset Dialog */}
      <AlertDialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset all prediction markets to defaults?</AlertDialogTitle>
            <AlertDialogDescription>
              This restores default contract statuses, firm exposure caps, and initial tickets across the desk.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmReset}>Reset Markets</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
