"use client";

import * as React from "react";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Layers,
  MoreHorizontal,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  formatCompactCurrencyValue,
  formatCurrencyValue,
  formatSignedCurrencyValue,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantAccounts,
  getTenantPositions,
} from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import { useSavedViews } from "@/lib/platform/saved-views";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { SavedViewsBar } from "@/components/platform/saved-views-bar";
import {
  StitchButton,
  StitchCard,
  StitchEmpty,
  StitchKpi,
  StitchPageHeader,
  StitchTable,
} from "@/components/stitch/stitch";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { priceDecimalsForSymbol } from "@/modules/trading/position-desk-logic";
import {
  getPositionOpsSnapshot,
  usePositionOpsVersion,
} from "@/modules/trading/position-ops-store";
import {
  buildBaseClosedTrades,
  buildEnrichedClosedPositions,
  computeAccountPayoutAudits,
  computeClosedDeskMetrics,
  computeSymbolClosedPerformance,
  filterAndSortClosedPositions,
  formatHoldDurationPrecise,
  type AccountPayoutAuditRow,
  type ClosedCohortTab,
  type ClosedSortKey,
  type ComplianceStatus,
  type EnrichedClosedPosition,
  type PayoutReadinessStatus,
} from "@/modules/trading/closed-positions-logic";
import {
  getClosedPositionOpsSnapshot,
  useClosedPositionOpsVersion,
} from "@/modules/trading/closed-positions-store";
import {
  BulkComplianceActionSheet,
  ClosedPositionAuditDrawer,
  downloadClosedTradeTicket,
} from "@/modules/trading/components/closed-position-drawers";

function NativeSelect({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  ariaLabel: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 rounded-lg bg-card px-2.5 text-xs text-foreground shadow-sm outline-none ring-1 ring-border/70 focus:ring-primary"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

function formatPrice(value: number, symbol: string): string {
  return value.toFixed(priceDecimalsForSymbol(symbol));
}

function compactAuditLabel(status: ComplianceStatus): string {
  switch (status) {
    case "approved":
      return "Approved";
    case "deducted":
      return "Deducted";
    case "voided":
      return "Voided";
    case "under-review":
      return "Review";
    case "pending":
    default:
      return "Pending";
  }
}

function compactAuditTone(status: ComplianceStatus): string {
  switch (status) {
    case "approved":
      return "text-emerald-600 dark:text-emerald-400";
    case "deducted":
      return "text-amber-600 dark:text-amber-400";
    case "voided":
    case "under-review":
      return "text-destructive";
    case "pending":
    default:
      return "text-amber-600 dark:text-amber-400";
  }
}

function readinessTone(status: PayoutReadinessStatus): string {
  switch (status) {
    case "Ready":
      return "text-emerald-600 dark:text-emerald-400";
    case "Deduction Needed":
      return "text-amber-600 dark:text-amber-400";
    case "Hold / Review":
      return "text-destructive";
  }
}

function RowActionsMenu({
  items,
}: {
  items: Array<{ label: string; onSelect: () => void }>;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="More trade actions"
        onClick={() => setOpen((o) => !o)}
        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open ? (
        <div className="absolute end-0 top-8 z-40 w-44 overflow-hidden rounded-lg border border-border bg-card py-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className="block w-full px-3 py-1.5 text-start text-xs font-medium text-foreground transition-colors hover:bg-muted/60"
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ClosedPositionsPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "Compliance Desk";
  const caps = getTradingRoleCapabilities(runtime.user);
  const canIntervene = caps.canIntervenePositions;

  const openOpsVersion = usePositionOpsVersion();
  const closedOpsVersion = useClosedPositionOpsVersion();

  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);
  const openPositions = React.useMemo(() => getTenantPositions(tid), [tid]);

  const enriched = React.useMemo(() => {
    void openOpsVersion;
    void closedOpsVersion;
    const base = buildBaseClosedTrades(
      tid,
      accounts,
      openPositions,
      getPositionOpsSnapshot(),
    );
    return buildEnrichedClosedPositions(base, getClosedPositionOpsSnapshot());
  }, [tid, accounts, openPositions, openOpsVersion, closedOpsVersion]);

  const metrics = React.useMemo(
    () => computeClosedDeskMetrics(enriched),
    [enriched],
  );
  const symbolMatrix = React.useMemo(
    () => computeSymbolClosedPerformance(enriched),
    [enriched],
  );
  const accountAudits = React.useMemo(
    () => computeAccountPayoutAudits(enriched),
    [enriched],
  );

  // View state, filters & pagination
  const [viewMode, setViewMode] = React.useState<"trades" | "accounts">("trades");
  const [cohortTab, setCohortTab] = React.useState<ClosedCohortTab>("all");
  const [query, setQuery] = React.useState("");
  const [symbolFilter, setSymbolFilter] = React.useState("all");
  const [sideFilter, setSideFilter] = React.useState("all");
  const [reasonFilter, setReasonFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [bookFilter, setBookFilter] = React.useState("all");
  const [sortBy, setSortBy] = React.useState<ClosedSortKey>("closed-desc");
  const [isolatedAccountIds, setIsolatedAccountIds] = React.useState<string[] | null>(
    null,
  );
  const [isolatedLabel, setIsolatedLabel] = React.useState<string | null>(null);
  const [matrixOpen, setMatrixOpen] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const pageSize = 15;

  // Drawers & bulk actions
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [bulkSheet, setBulkSheet] = React.useState<{
    mode: "approve" | "void" | "hold";
    targets: EnrichedClosedPosition[];
  } | null>(null);

  const detailRow = React.useMemo(
    () => (detailId ? enriched.find((r) => r.id === detailId) ?? null : null),
    [detailId, enriched],
  );

  const filtered = React.useMemo(
    () =>
      filterAndSortClosedPositions(enriched, {
        cohortTab,
        query,
        symbol: symbolFilter,
        side: sideFilter,
        closeReason: reasonFilter,
        complianceStatus: statusFilter,
        book: bookFilter,
        isolatedAccountIds,
        sortBy,
      }),
    [
      enriched,
      cohortTab,
      query,
      symbolFilter,
      sideFilter,
      reasonFilter,
      statusFilter,
      bookFilter,
      isolatedAccountIds,
      sortBy,
    ],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = React.useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage],
  );

  const filteredIds = React.useMemo(() => filtered.map((r) => r.id), [filtered]);
  const selection = useRowSelection("trading-closed-positions", filteredIds);
  const selectedRows = React.useMemo(
    () => filtered.filter((r) => selection.isSelected(r.id)),
    [filtered, selection],
  );

  const { views, saveView, deleteView } = useSavedViews(
    "trading-closed-positions",
    runtime.user?.id ?? "anon",
  );

  const currentFilterMap: Record<string, string> = {
    cohortTab,
    symbol: symbolFilter,
    side: sideFilter,
    reason: reasonFilter,
    status: statusFilter,
    book: bookFilter,
    sortBy,
    query,
  };

  const applySavedView = (params: Record<string, string>) => {
    setCohortTab((params.cohortTab as ClosedCohortTab) || "all");
    setSymbolFilter(params.symbol || "all");
    setSideFilter(params.side || "all");
    setReasonFilter(params.reason || "all");
    setStatusFilter(params.status || "all");
    setBookFilter(params.book || "all");
    setSortBy((params.sortBy as ClosedSortKey) || "closed-desc");
    setQuery(params.query || "");
    setIsolatedAccountIds(null);
    setIsolatedLabel(null);
    setViewMode("trades");
    setPage(1);
  };

  const resetAllFilters = () => {
    setCohortTab("all");
    setQuery("");
    setSymbolFilter("all");
    setSideFilter("all");
    setReasonFilter("all");
    setStatusFilter("all");
    setBookFilter("all");
    setSortBy("closed-desc");
    setIsolatedAccountIds(null);
    setIsolatedLabel(null);
    setPage(1);
  };

  const hasActiveFilters =
    cohortTab !== "all" ||
    query.trim() !== "" ||
    symbolFilter !== "all" ||
    sideFilter !== "all" ||
    reasonFilter !== "all" ||
    statusFilter !== "all" ||
    bookFilter !== "all" ||
    isolatedAccountIds !== null;

  const symbols = React.useMemo(
    () => Array.from(new Set(enriched.map((r) => r.symbol))).sort(),
    [enriched],
  );

  const exportClosedLedger = (rowsToExport: EnrichedClosedPosition[], filename: string) => {
    exportToCsv(
      rowsToExport,
      [
        { key: "id", header: "Trade ID", value: (r) => r.id },
        { key: "login", header: "Account Login", value: (r) => r.login },
        { key: "traderName", header: "Trader", value: (r) => r.traderName },
        { key: "phase", header: "Phase", value: (r) => r.accountPhase },
        { key: "symbol", header: "Symbol", value: (r) => r.symbol },
        { key: "side", header: "Side", value: (r) => r.side },
        { key: "volume", header: "Lots", value: (r) => r.volume },
        { key: "entryPrice", header: "Entry", value: (r) => r.entryPrice },
        { key: "requestedClosePrice", header: "Requested Exit", value: (r) => r.requestedClosePrice },
        { key: "closePrice", header: "Executed Exit", value: (r) => r.closePrice },
        { key: "holdSeconds", header: "Hold (s)", value: (r) => r.holdSeconds },
        { key: "closeReason", header: "Close Reason", value: (r) => r.closeReason },
        { key: "slippagePips", header: "Slippage (pips)", value: (r) => r.slippagePips },
        { key: "latencyMs", header: "Latency (ms)", value: (r) => r.latencyMs },
        { key: "grossPnl", header: "Gross P&L", value: (r) => r.grossPnl },
        { key: "commission", header: "Commission", value: (r) => r.commission },
        { key: "swap", header: "Swap", value: (r) => r.swap },
        { key: "netPnl", header: "Net P&L", value: (r) => r.netPnl },
        { key: "deductedUsd", header: "Deducted USD", value: (r) => r.deductedUsd },
        { key: "eligiblePnl", header: "Payout Eligible P&L", value: (r) => r.eligiblePnl },
        { key: "complianceStatus", header: "Compliance Status", value: (r) => r.complianceStatus },
        {
          key: "signals",
          header: "Rule Signals",
          value: (r) => r.signals.map((s) => s.label).join("; "),
        },
        { key: "closedAt", header: "Closed At (UTC)", value: (r) => r.closedAt },
      ],
      filename,
    );
    recordAudit({
      action: "closed_positions.export_csv",
      entity: "position",
      entityId: filename,
      module: "trading",
      summary: `Exported ${rowsToExport.length} closed position audit rows to ${filename}.`,
    });
    toast({
      title: "Closed positions ledger exported",
      description: `${rowsToExport.length} row(s) written to ${filename}.`,
    });
  };

  const cohortTabs: Array<{ id: ClosedCohortTab; label: string; count: number }> = [
    { id: "all", label: "All Closed", count: metrics.totalClosed },
    { id: "violations", label: "Violations", count: metrics.violationCount },
    { id: "tick-scalp", label: "Tick Scalps", count: metrics.tickScalpCount },
    { id: "news", label: "News Window", count: metrics.newsViolationCount },
    { id: "desk-stopout", label: "Desk / Stop-Outs", count: metrics.deskOrStopOutCount },
    { id: "deducted-void", label: "Deducted / Void", count: metrics.deductedOrVoidCount },
    { id: "disputed", label: "Disputed", count: metrics.disputedCount },
  ];

  return (
    <div className="flex flex-col gap-5">
      <StitchPageHeader
        icon="history"
        title="Closed Positions"
        subtitle="Post-trade compliance audit, execution forensics, and payout eligibility ledger."
        actions={
          <>
            <StitchButton
              variant="ghost"
              onClick={() => navigate("trading-positions")}
              className="whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Open Positions
            </StitchButton>
            <StitchButton
              variant="surface"
              onClick={() => setMatrixOpen((v) => !v)}
              className="whitespace-nowrap shrink-0"
            >
              {matrixOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              Symbol Stats
            </StitchButton>
            <StitchButton
              variant="primary"
              onClick={() => exportClosedLedger(filtered, "closed-positions-audit.csv")}
              className="whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Export Ledger CSV
            </StitchButton>
          </>
        }
      />

      {/* 4-card Institutional Post-Trade KPI Strip */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StitchKpi
          label="Realized Net P&L"
          value={formatSignedCurrencyValue(metrics.realizedNetPnl, currency)}
          tone={metrics.realizedNetPnl >= 0 ? "positive" : "negative"}
          delta={`${metrics.totalClosed} trades`}
          hint={`Eligible ${formatSignedCurrencyValue(metrics.eligibleNetPnl, currency)} · Deducted ${formatCompactCurrencyValue(metrics.totalDeductedUsd, currency)}`}
        />
        <StitchKpi
          label="Profit Factor"
          value={metrics.profitFactor !== null ? `${metrics.profitFactor.toFixed(2)}×` : "—"}
          tone={
            metrics.profitFactor !== null && metrics.profitFactor >= 1.2
              ? "positive"
              : "default"
          }
          delta={`${metrics.winRatePct}% win`}
          hint={`Expectancy ${formatSignedCurrencyValue(metrics.expectancyUsd, currency)} · Avg hold ${formatHoldDurationPrecise(metrics.avgHoldSeconds)}`}
        />
        <StitchKpi
          label="Compliance Audit"
          value={`${metrics.violationCount} Flagged`}
          tone={metrics.criticalViolationCount > 0 ? "negative" : "default"}
          delta={`${metrics.criticalViolationCount} critical`}
          hint={`${metrics.deductedOrVoidCount} adjusted · ${metrics.openDisputeCount} open disputes`}
        />
        <StitchKpi
          label="Execution Quality"
          value={`${metrics.avgSlippagePips >= 0 ? "+" : ""}${metrics.avgSlippagePips.toFixed(2)} pips`}
          tone={metrics.avgSlippagePips <= -1.0 ? "warning" : "default"}
          delta={`${metrics.avgLatencyMs}ms avg`}
          hint={`Fees ${formatCompactCurrencyValue(metrics.totalFeesUsd, currency)}${metrics.liveForceClosedCount > 0 ? ` · ${metrics.liveForceClosedCount} live force-closed` : ""}`}
        />
      </section>

      {/* Collapsible Symbol Realized Performance & Slippage Matrix */}
      {matrixOpen ? (
        <StitchCard className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-foreground">
                Symbol Realized P&L & Execution Quality
              </span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground">
                Click any symbol to scope the closed blotter
              </span>
            </div>
            {symbolFilter !== "all" ? (
              <button
                type="button"
                onClick={() => {
                  setSymbolFilter("all");
                  setPage(1);
                }}
                className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
              >
                Show all symbols
              </button>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/60 text-left text-[11px] font-medium text-muted-foreground">
                  <th className="px-4 py-2">Symbol</th>
                  <th className="px-3 py-2 text-right">Trades</th>
                  <th className="px-3 py-2 text-right">Win Rate</th>
                  <th className="px-3 py-2 text-right">Lots</th>
                  <th className="px-3 py-2 text-right">Realized Net</th>
                  <th className="px-3 py-2 text-right">Payout Eligible</th>
                  <th className="px-3 py-2 text-right">Avg Slippage</th>
                  <th className="px-3 py-2 text-right">Avg Latency</th>
                  <th className="px-4 py-2 text-right">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {symbolMatrix.map((row) => {
                  const active = symbolFilter === row.symbol;
                  return (
                    <tr
                      key={row.symbol}
                      onClick={() => {
                        setSymbolFilter(active ? "all" : row.symbol);
                        setViewMode("trades");
                        setPage(1);
                      }}
                      className={cn(
                        "cursor-pointer transition-colors hover:bg-muted/40",
                        active && "bg-primary/5",
                      )}
                    >
                      <td className="px-4 py-2 font-mono font-semibold text-foreground">
                        {row.symbol}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                        {row.trades}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-muted-foreground">
                        {row.winRatePct}%
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                        {row.totalLots.toFixed(1)}
                      </td>
                      <td
                        className={cn(
                          "px-3 py-2 text-right font-mono font-medium tabular-nums",
                          row.netPnl >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive",
                        )}
                      >
                        {formatSignedCurrencyValue(row.netPnl, currency)}
                      </td>
                      <td
                        className={cn(
                          "px-3 py-2 text-right font-mono tabular-nums",
                          row.eligiblePnl >= 0 ? "text-foreground" : "text-destructive",
                        )}
                      >
                        {formatSignedCurrencyValue(row.eligiblePnl, currency)}
                      </td>
                      <td
                        className={cn(
                          "px-3 py-2 text-right font-mono tabular-nums",
                          row.avgSlippagePips <= -1.5
                            ? "text-destructive"
                            : row.avgSlippagePips < 0
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-emerald-600 dark:text-emerald-400",
                        )}
                      >
                        {row.avgSlippagePips >= 0 ? "+" : ""}
                        {row.avgSlippagePips.toFixed(1)}p
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-muted-foreground">
                        {row.avgLatencyMs}ms
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums">
                        {row.violationCount > 0 ? (
                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                            {row.violationCount}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </StitchCard>
      ) : null}

      {/* Triage Cohort Tabs + Trades / Account Payout Audit Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-2.5">
        <div
          role="tablist"
          aria-label="Closed positions triage filters"
          className="flex flex-wrap items-center gap-1"
        >
          {cohortTabs.map((tab) => {
            const active = viewMode === "trades" && cohortTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => {
                  setViewMode("trades");
                  setCohortTab(tab.id);
                  setPage(1);
                }}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                {tab.label}{" "}
                <span
                  className={cn(
                    "ml-1 font-mono text-[11px] tabular-nums",
                    active ? "opacity-90" : "text-muted-foreground",
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-muted/50 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("trades")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0",
              viewMode === "trades"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Layers className="h-3.5 w-3.5" />
            Trades ({filtered.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("accounts")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0",
              viewMode === "accounts"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Users className="h-3.5 w-3.5" />
            Account Payout Audit ({accountAudits.length})
          </button>
        </div>
      </div>

      {/* Saved Views + Filter Toolbar (Trades Mode) */}
      {viewMode === "trades" ? (
        <div className="space-y-2.5">
          <SavedViewsBar
            views={views}
            currentFilters={currentFilterMap}
            onApply={(v) => applySavedView(v.filters)}
            onSave={(name, filters) => saveView(name, filters)}
            onDelete={deleteView}
          />

          {isolatedLabel ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
              <span className="font-medium text-foreground">
                Scoped to account: <span className="font-mono">{isolatedLabel}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsolatedAccountIds(null);
                  setIsolatedLabel(null);
                  setPage(1);
                }}
                className="font-medium text-primary hover:underline whitespace-nowrap"
              >
                Clear account scope
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/25 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, login, trader, symbol, order…"
                aria-label="Search closed positions"
                className="h-8 w-56 rounded-lg bg-card px-2.5 text-xs text-foreground shadow-sm outline-none ring-1 ring-border/70 placeholder:text-muted-foreground focus:ring-primary"
              />
              <NativeSelect
                ariaLabel="Filter by symbol"
                value={symbolFilter}
                onChange={(v) => {
                  setSymbolFilter(v);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "All symbols" },
                  ...symbols.map((s) => ({ value: s, label: s })),
                ]}
              />
              <NativeSelect
                ariaLabel="Filter by side"
                value={sideFilter}
                onChange={(v) => {
                  setSideFilter(v);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "All sides" },
                  { value: "buy", label: "Buy" },
                  { value: "sell", label: "Sell" },
                ]}
              />
              <NativeSelect
                ariaLabel="Filter by close reason"
                value={reasonFilter}
                onChange={(v) => {
                  setReasonFilter(v);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "All exit reasons" },
                  { value: "Take Profit", label: "Take Profit" },
                  { value: "Stop Loss", label: "Stop Loss" },
                  { value: "Manual", label: "Manual" },
                  { value: "Daily DD Stop-Out", label: "Daily DD Stop-Out" },
                  { value: "Margin Stop-Out", label: "Margin Stop-Out" },
                  { value: "Desk Force-Close", label: "Desk Force-Close" },
                  { value: "Weekend Auto-Flatten", label: "Weekend Auto-Flatten" },
                ]}
              />
              <NativeSelect
                ariaLabel="Filter by compliance status"
                value={statusFilter}
                onChange={(v) => {
                  setStatusFilter(v);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "All audit states" },
                  { value: "approved", label: "Approved" },
                  { value: "pending", label: "Pending" },
                  { value: "under-review", label: "Held for Review" },
                  { value: "deducted", label: "Deducted" },
                  { value: "voided", label: "Voided" },
                ]}
              />
              <NativeSelect
                ariaLabel="Sort closed positions"
                value={sortBy}
                onChange={(v) => setSortBy(v as ClosedSortKey)}
                options={[
                  { value: "closed-desc", label: "Newest closed" },
                  { value: "closed-asc", label: "Oldest closed" },
                  { value: "violations-desc", label: "Most violations" },
                  { value: "pnl-desc", label: "Highest Net P&L" },
                  { value: "pnl-asc", label: "Largest Loss" },
                  { value: "duration-asc", label: "Shortest hold" },
                  { value: "slippage-desc", label: "Worst slippage" },
                ]}
              />
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="px-2 py-1 text-xs font-medium text-primary hover:underline whitespace-nowrap"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {filtered.length} of {enriched.length} trades
            </span>
          </div>

          {canIntervene && selectedRows.length > 0 ? (
            <BulkActionsBar
              count={selection.count}
              total={filtered.length}
              onClear={selection.clear}
            >
              <StitchButton
                variant="primary"
                className="whitespace-nowrap"
                onClick={() =>
                  setBulkSheet({ mode: "approve", targets: selectedRows })
                }
              >
                Approve for Payout
              </StitchButton>
              <StitchButton
                variant="destructive"
                className="whitespace-nowrap"
                onClick={() =>
                  setBulkSheet({ mode: "void", targets: selectedRows })
                }
              >
                Void / Exclude
              </StitchButton>
              <StitchButton
                variant="surface"
                className="whitespace-nowrap"
                onClick={() =>
                  setBulkSheet({ mode: "hold", targets: selectedRows })
                }
              >
                Hold for Review
              </StitchButton>
              <StitchButton
                variant="surface"
                className="whitespace-nowrap"
                onClick={() =>
                  exportClosedLedger(
                    selectedRows,
                    `closed-positions-selected-${selectedRows.length}.csv`,
                  )
                }
              >
                Export Selected
              </StitchButton>
            </BulkActionsBar>
          ) : null}
        </div>
      ) : null}

      {/* Main Data Surface: Closed Trades Blotter OR Account Payout Audit */}
      {viewMode === "trades" ? (
        <StitchCard className="p-0">
          {pagedRows.length === 0 ? (
            <StitchEmpty
              title="No closed positions match the active filters"
              body="Clear a filter, switch triage tabs, or broaden your search query to inspect closed trades."
              action={
                <StitchButton variant="surface" onClick={resetAllFilters}>
                  Reset filters
                </StitchButton>
              }
            />
          ) : (
            <>
              <StitchTable
                keyOf={(r) => r.id}
                rows={pagedRows}
                onRowClick={(r) => setDetailId(r.id)}
                columns={[
                  ...(canIntervene
                    ? [
                        {
                          header: (
                            <Checkbox
                              checked={selection.isAllSelected(pagedRows.map((r) => r.id))}
                              onCheckedChange={() => selection.toggleAll(pagedRows.map((r) => r.id))}
                              aria-label="Select all visible closed trades"
                            />
                          ),
                          cell: (r: EnrichedClosedPosition) => (
                            <div onClick={(e) => e.stopPropagation()}>
                              <Checkbox
                                checked={selection.isSelected(r.id)}
                                onCheckedChange={() => selection.toggle(r.id)}
                                aria-label={`Select trade ${r.id}`}
                              />
                            </div>
                          ),
                          className: "w-9",
                        },
                      ]
                    : []),
                  {
                    header: "Account",
                    cell: (r) => (
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-foreground">
                          {r.login}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {r.traderName} · {r.accountPhase.replace("_", " ")}
                        </div>
                      </div>
                    ),
                  },
                  {
                    header: "Symbol",
                    cell: (r) => (
                      <div>
                        <div className="font-mono text-xs font-semibold text-foreground">
                          {r.symbol}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {r.executionBook}
                        </div>
                      </div>
                    ),
                  },
                  {
                    header: "Side / Lots",
                    cell: (r) => (
                      <div className="font-mono text-xs tabular-nums">
                        <span
                          className={cn(
                            "font-semibold uppercase",
                            r.side === "buy"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive",
                          )}
                        >
                          {r.side}
                        </span>{" "}
                        <span className="text-foreground">{r.volume.toFixed(2)}L</span>
                      </div>
                    ),
                  },
                  {
                    header: "Entry → Exit",
                    cell: (r) => (
                      <div className="font-mono text-xs tabular-nums">
                        <div className="text-foreground">
                          {formatPrice(r.entryPrice, r.symbol)} →{" "}
                          {formatPrice(r.closePrice, r.symbol)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {r.rMultiple !== null
                            ? `${r.rMultiple >= 0 ? "+" : ""}${r.rMultiple}R`
                            : "No SL"}
                          {" · "}
                          {r.closedAt.slice(5, 16).replace("T", " ")}
                        </div>
                      </div>
                    ),
                  },
                  {
                    header: "Hold / Reason",
                    cell: (r) => (
                      <div>
                        <div
                          className={cn(
                            "font-mono text-xs font-medium tabular-nums",
                            r.holdSeconds < 120
                              ? "font-semibold text-destructive"
                              : "text-foreground",
                          )}
                        >
                          {formatHoldDurationPrecise(r.holdSeconds)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {r.closeReason}
                        </div>
                      </div>
                    ),
                  },
                  {
                    header: "Slippage",
                    numeric: true,
                    cell: (r) => (
                      <div className="font-mono text-xs tabular-nums">
                        <div
                          className={cn(
                            "font-medium",
                            r.slippagePips <= -1.5
                              ? "text-destructive"
                              : r.slippagePips < 0
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-emerald-600 dark:text-emerald-400",
                          )}
                        >
                          {r.slippagePips >= 0 ? "+" : ""}
                          {r.slippagePips.toFixed(1)}p
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {r.latencyMs}ms
                        </div>
                      </div>
                    ),
                  },
                  {
                    header: "Net / Eligible",
                    numeric: true,
                    cell: (r) => (
                      <div className="font-mono text-xs tabular-nums">
                        <div
                          className={cn(
                            "font-semibold",
                            r.netPnl >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive",
                          )}
                        >
                          {formatSignedCurrencyValue(r.netPnl, currency)}
                        </div>
                        {r.eligiblePnl !== r.netPnl ? (
                          <div className="text-[11px] text-amber-600 dark:text-amber-400">
                            Elig {formatSignedCurrencyValue(r.eligiblePnl, currency)}
                          </div>
                        ) : (
                          <div className="text-[11px] text-muted-foreground">
                            100% eligible
                          </div>
                        )}
                      </div>
                    ),
                  },
                  {
                    header: "Audit",
                    cell: (r) => (
                      <div>
                        <div
                          className={cn(
                            "text-xs font-semibold",
                            compactAuditTone(r.complianceStatus),
                          )}
                        >
                          {compactAuditLabel(r.complianceStatus)}
                          {r.dispute ? ` · Dispute (${r.dispute.status})` : ""}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {r.signals.length > 0
                            ? `${r.signals[0].label}${r.signals.length > 1 ? ` +${r.signals.length - 1}` : ""}`
                            : "Clean"}
                        </div>
                      </div>
                    ),
                  },
                  {
                    header: "",
                    className: "w-24",
                    cell: (r) => (
                      <div
                        className="flex items-center justify-end gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setDetailId(r.id)}
                          aria-label={`Inspect ${r.symbol} ${r.id}`}
                          className="rounded-md border border-border/80 bg-background px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 whitespace-nowrap"
                        >
                          Inspect
                        </button>
                        <RowActionsMenu
                          items={[
                            {
                              label: "Inspect & Audit",
                              onSelect: () => setDetailId(r.id),
                            },
                            {
                              label: "Open Full Record",
                              onSelect: () =>
                                navigate(
                                  `closed-position-detail?id=${encodeURIComponent(r.id)}`,
                                ),
                            },
                            {
                              label: "Download Ticket",
                              onSelect: () => downloadClosedTradeTicket(r, currency),
                            },
                            {
                              label: "Account Workspace",
                              onSelect: () =>
                                navigate(
                                  `account-workspace?id=${encodeURIComponent(r.accountId)}`,
                                ),
                            },
                            {
                              label: "Trader Profile",
                              onSelect: () =>
                                navigate(
                                  `trader-detail?id=${encodeURIComponent(r.traderId)}`,
                                ),
                            },
                          ]}
                        />
                      </div>
                    ),
                  },
                ]}
              />

              {/* Pagination Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
                <span className="font-mono tabular-nums">
                  Showing {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filtered.length)} of {filtered.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="font-mono tabular-nums">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </StitchCard>
      ) : (
        /* Account Payout Audit Grouped View */
        <StitchCard className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              <span className="font-semibold text-foreground">
                Pre-Payout Account Consistency & Compliance Rollup
              </span>
            </div>
            <span className="text-muted-foreground">
              Best-Day Cap threshold: 35% of eligible net profit
            </span>
          </div>
          <StitchTable<AccountPayoutAuditRow>
            keyOf={(a) => a.accountId}
            rows={accountAudits}
            columns={[
              {
                header: "Account",
                cell: (a) => (
                  <div>
                    <div className="font-mono text-xs font-semibold text-foreground">
                      {a.login}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {a.traderName} · {a.phase.replace("_", " ")} ·{" "}
                      {formatCompactCurrencyValue(a.accountSize, currency)}
                    </div>
                  </div>
                ),
              },
              {
                header: "Trades / Win",
                numeric: true,
                cell: (a) => (
                  <div className="font-mono text-xs tabular-nums">
                    <span className="font-medium text-foreground">{a.closedCount}</span>
                    <span className="text-muted-foreground"> · {a.winRatePct}%</span>
                  </div>
                ),
              },
              {
                header: "Best-Day Share",
                numeric: true,
                cell: (a) => (
                  <div className="font-mono text-xs tabular-nums">
                    <span
                      className={cn(
                        "font-semibold",
                        a.consistencyBreached
                          ? "text-destructive"
                          : "text-foreground",
                      )}
                    >
                      {a.bestDaySharePct}%
                    </span>
                    <div className="text-[11px] text-muted-foreground">
                      {formatCurrencyValue(a.bestDayPnl, currency)}
                    </div>
                  </div>
                ),
              },
              {
                header: "Realized Net",
                numeric: true,
                cell: (a) => (
                  <span
                    className={cn(
                      "font-mono text-xs font-medium tabular-nums",
                      a.realizedNetPnl >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-destructive",
                    )}
                  >
                    {formatSignedCurrencyValue(a.realizedNetPnl, currency)}
                  </span>
                ),
              },
              {
                header: "Deducted",
                numeric: true,
                cell: (a) => (
                  <span
                    className={cn(
                      "font-mono text-xs tabular-nums",
                      a.deductedUsd > 0
                        ? "font-semibold text-amber-600 dark:text-amber-400"
                        : "text-muted-foreground",
                    )}
                  >
                    {a.deductedUsd > 0
                      ? `-${formatCurrencyValue(a.deductedUsd, currency)}`
                      : "$0.00"}
                  </span>
                ),
              },
              {
                header: "Payout Eligible",
                numeric: true,
                cell: (a) => (
                  <span
                    className={cn(
                      "font-mono text-xs font-semibold tabular-nums",
                      a.eligibleNetPnl > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : a.eligibleNetPnl < 0
                          ? "text-destructive"
                          : "text-foreground",
                    )}
                  >
                    {formatSignedCurrencyValue(a.eligibleNetPnl, currency)}
                  </span>
                ),
              },
              {
                header: "Flags",
                numeric: true,
                cell: (a) => (
                  <div className="font-mono text-xs tabular-nums">
                    <span
                      className={cn(
                        a.unresolvedViolationCount > 0
                          ? "font-semibold text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {a.unresolvedViolationCount} open
                    </span>
                    <span className="text-muted-foreground"> / {a.violationCount}</span>
                  </div>
                ),
              },
              {
                header: "Readiness",
                cell: (a) => (
                  <span className={cn("text-xs font-semibold", readinessTone(a.readiness))}>
                    {a.readiness}
                  </span>
                ),
              },
              {
                header: "",
                className: "w-32",
                cell: (a) => (
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsolatedAccountIds([a.accountId]);
                        setIsolatedLabel(`${a.login} (${a.traderName})`);
                        setCohortTab("all");
                        setViewMode("trades");
                        setPage(1);
                      }}
                      className="rounded-md border border-border/80 bg-background px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 whitespace-nowrap"
                    >
                      Trades
                    </button>
                    <button
                      type="button"
                      aria-label={`Open account workspace for ${a.login}`}
                      onClick={() =>
                        navigate(
                          `account-workspace?id=${encodeURIComponent(a.accountId)}`,
                        )
                      }
                      className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ),
              },
            ]}
          />
        </StitchCard>
      )}

      {/* Wide Post-Trade Audit Drawer */}
      <ClosedPositionAuditDrawer
        trade={detailRow}
        open={Boolean(detailRow)}
        onOpenChange={(o) => {
          if (!o) setDetailId(null);
        }}
        currency={currency}
        operatorName={operatorName}
        canIntervene={canIntervene}
        onNavigate={navigate}
      />

      {/* Bulk Post-Trade Compliance Sheet */}
      <BulkComplianceActionSheet
        open={Boolean(bulkSheet)}
        onOpenChange={(o) => {
          if (!o) setBulkSheet(null);
        }}
        mode={bulkSheet?.mode ?? "approve"}
        targets={bulkSheet?.targets ?? []}
        currency={currency}
        operatorName={operatorName}
        onComplete={selection.clear}
      />
    </div>
  );
}
