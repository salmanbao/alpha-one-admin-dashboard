"use client";

import * as React from "react";
import {
  Activity,
  ArrowDownWideNarrow,
  Ban,
  ChevronDown,
  ChevronUp,
  Download,
  Flag,
  Layers,
  MoreHorizontal,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import {
  formatCompactCurrencyValue,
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
import { cn } from "@/lib/utils";
import {
  buildEnrichedPositions,
  computeAccountExposureSummaries,
  computePositionDeskMetrics,
  computeSymbolExposureMatrix,
  filterAndSortPositions,
  priceDecimalsForSymbol,
  simulateBookShock,
  type EnrichedPosition,
  type PositionCohortTab,
  type PositionSortKey,
  type SymbolExposureRow,
} from "@/modules/trading/position-desk-logic";
import {
  getPositionOpsSnapshot,
  usePositionOpsVersion,
} from "@/modules/trading/position-ops-store";
import {
  AuditedClosePositionsSheet,
  BulkProtectSlSheet,
  FlattenAccountSheet,
  PositionRiskDrawer,
  RerouteBookSheet,
} from "@/modules/trading/components/position-intervention-drawers";

function formatCompactMoney(amount: number, currency: string): string {
  return formatCompactCurrencyValue(amount, currency);
}

function formatSignedMoney(amount: number, currency: string): string {
  return formatSignedCurrencyValue(amount, currency);
}

function StitchNativeSelect({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <select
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

function formatHoldDuration(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 24) return `${hours.toFixed(1)}h`;
  const days = Math.floor(hours / 24);
  const rem = Math.round(hours % 24);
  return rem > 0 ? `${days}d ${rem}h` : `${days}d`;
}

export function LivePositionsPage() {
  const { runtime, navigate, tenant, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "Risk Desk";
  const caps = getTradingRoleCapabilities(runtime.user);

  const opsVersion = usePositionOpsVersion();
  const basePositions = React.useMemo(() => getTenantPositions(tid), [tid]);
  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);

  const enriched = React.useMemo(() => {
    void opsVersion;
    return buildEnrichedPositions(basePositions, accounts, getPositionOpsSnapshot());
  }, [basePositions, accounts, opsVersion]);

  const metrics = React.useMemo(
    () => computePositionDeskMetrics(enriched),
    [enriched],
  );
  const exposureMatrix = React.useMemo(
    () => computeSymbolExposureMatrix(enriched),
    [enriched],
  );
  const accountSummaries = React.useMemo(
    () => computeAccountExposureSummaries(enriched),
    [enriched],
  );

  // Filters, sorting, view mode, shock simulator & pagination
  const [viewMode, setViewMode] = React.useState<"positions" | "accounts">("positions");
  const [cohortTab, setCohortTab] = React.useState<PositionCohortTab>("all");
  const [sideFilter, setSideFilter] = React.useState("all");
  const [symbolFilter, setSymbolFilter] = React.useState("all");
  const [phaseFilter, setPhaseFilter] = React.useState("all");
  const [bookFilter, setBookFilter] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [sortBy, setSortBy] = React.useState<PositionSortKey>("risk-desc");
  const [isolatedAccountIds, setIsolatedAccountIds] = React.useState<string[] | null>(null);
  const [isolatedLabel, setIsolatedLabel] = React.useState<string | null>(null);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(15);
  const [matrixOpen, setMatrixOpen] = React.useState(true);
  const [stressOpen, setStressOpen] = React.useState(false);
  const [shockPct, setShockPct] = React.useState(-2);
  const [shockSymbol, setShockSymbol] = React.useState("ALL");

  // Interactive drawers / sheets
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [closeSheet, setCloseSheet] = React.useState<{
    title: string;
    description: string;
    targets: EnrichedPosition[];
  } | null>(null);
  const [rerouteTargets, setRerouteTargets] = React.useState<EnrichedPosition[] | null>(null);
  const [protectSlTargets, setProtectSlTargets] = React.useState<EnrichedPosition[] | null>(null);
  const [flattenAccountTarget, setFlattenAccountTarget] = React.useState<EnrichedPosition | null>(null);

  const shockResult = React.useMemo(
    () => simulateBookShock(enriched, shockPct, shockSymbol),
    [enriched, shockPct, shockSymbol],
  );

  const detailRow = React.useMemo(
    () => (detailId ? enriched.find((r) => r.position.id === detailId) ?? null : null),
    [detailId, enriched],
  );

  const filtered = React.useMemo(
    () =>
      filterAndSortPositions(enriched, {
        tab: cohortTab,
        side: sideFilter,
        symbol: symbolFilter,
        phase: phaseFilter,
        book: bookFilter,
        query,
        sort: sortBy,
        accountIds: isolatedAccountIds ?? undefined,
      }),
    [
      enriched,
      cohortTab,
      sideFilter,
      symbolFilter,
      phaseFilter,
      bookFilter,
      query,
      sortBy,
      isolatedAccountIds,
    ],
  );

  const filteredIds = React.useMemo(
    () => filtered.map((r) => r.position.id),
    [filtered],
  );
  const selection = useRowSelection("trading-positions", filteredIds);
  const selectedRows = React.useMemo(
    () => filtered.filter((r) => selection.isSelected(r.position.id)),
    [filtered, selection],
  );

  const { views, saveView, deleteView } = useSavedViews(
    "trading-positions",
    user?.id ?? "anon",
  );
  const currentFilterMap: Record<string, string> = {
    tab: cohortTab,
    side: sideFilter,
    symbol: symbolFilter,
    phase: phaseFilter,
    book: bookFilter,
    q: query,
    sort: sortBy,
  };
  const applyFilterMap = (f: Record<string, string>) => {
    setCohortTab((f.tab as PositionCohortTab) || "all");
    setSideFilter(f.side ?? "all");
    setSymbolFilter(f.symbol ?? "all");
    setPhaseFilter(f.phase ?? "all");
    setBookFilter(f.book ?? "all");
    setQuery(f.q ?? "");
    setSortBy((f.sort as PositionSortKey) || "risk-desc");
    setIsolatedAccountIds(null);
    setIsolatedLabel(null);
    setViewMode("positions");
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = React.useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );

  const symbols = React.useMemo(
    () => Array.from(new Set(enriched.map((r) => r.position.symbol))).sort(),
    [enriched],
  );

  const unprotectedPositions = React.useMemo(
    () => enriched.filter((r) => !r.hasStopLoss),
    [enriched],
  );

  const hasActiveFilters =
    cohortTab !== "all" ||
    sideFilter !== "all" ||
    symbolFilter !== "all" ||
    phaseFilter !== "all" ||
    bookFilter !== "all" ||
    query.trim() !== "" ||
    isolatedAccountIds !== null;

  const clearFilters = () => {
    setCohortTab("all");
    setSideFilter("all");
    setSymbolFilter("all");
    setPhaseFilter("all");
    setBookFilter("all");
    setQuery("");
    setIsolatedAccountIds(null);
    setIsolatedLabel(null);
    setPage(1);
  };

  const handleExport = (rows: EnrichedPosition[], scopeLabel: string) => {
    exportToCsv(
      rows,
      [
        { key: "id", header: "Position ID", value: (r) => r.position.id },
        { key: "login", header: "Account Login", value: (r) => r.login },
        { key: "trader", header: "Trader", value: (r) => r.traderName },
        { key: "platform", header: "Platform", value: (r) => r.platform },
        { key: "phase", header: "Phase", value: (r) => r.accountPhase },
        { key: "symbol", header: "Symbol", value: (r) => r.position.symbol },
        { key: "book", header: "Book", value: (r) => r.book },
        { key: "side", header: "Side", value: (r) => r.position.side.toUpperCase() },
        { key: "lots", header: "Remaining Lots", value: (r) => r.remainingVolume },
        { key: "entry", header: "Entry", value: (r) => r.position.entryPrice },
        { key: "mark", header: "Mark", value: (r) => r.position.currentPrice },
        { key: "sl", header: "Stop Loss", value: (r) => r.slPrice ?? "NONE" },
        { key: "tp", header: "Take Profit", value: (r) => r.tpPrice ?? "NONE" },
        { key: "notional", header: "Notional USD", value: (r) => Math.round(r.notionalUsd) },
        { key: "ddPct", header: "Daily DD Usage %", value: (r) => r.dailyDdUsagePct },
        { key: "pnl", header: "Floating P&L", value: (r) => r.effectivePnl },
        { key: "swap", header: "Swap", value: (r) => r.effectiveSwap },
        { key: "riskTier", header: "Risk Tier", value: (r) => r.riskTier },
        { key: "signals", header: "Surveillance Signals", value: (r) => r.signalLabels.join("; ") },
      ],
      `live-positions-${scopeLabel}-${Date.now()}.csv`,
    );
    recordAudit({
      action: "positions.export_csv",
      entity: "position",
      module: "trading",
      severity: "info",
      summary: `Exported ${rows.length} live position(s) (${scopeLabel}) to CSV.`,
    });
  };

  const openFlattenSymbol = (symRow: SymbolExposureRow) => {
    const targets = enriched.filter((r) => r.position.symbol === symRow.symbol);
    if (targets.length === 0) return;
    setCloseSheet({
      title: `Flatten all ${symRow.symbol} positions`,
      description: `Liquidates ${targets.length} open position(s) across ${symRow.accountCount} account(s) at market.`,
      targets,
    });
  };

  const cohortTabs: Array<{ id: PositionCohortTab; label: string; count: number }> = [
    { id: "all", label: "All Live", count: metrics.openCount },
    { id: "high-risk", label: "High Risk", count: metrics.criticalCount + metrics.elevatedCount },
    { id: "no-sl", label: "No Stop-Loss", count: metrics.noSlCount },
    { id: "hedge-copy", label: "Cross-Hedge / Copy", count: metrics.hedgeOrCopyCount },
    { id: "funded", label: "Funded Book", count: metrics.fundedCount },
    { id: "losing", label: "Losing", count: metrics.losingCount },
    { id: "flagged", label: "Flagged", count: metrics.flaggedCount },
  ];

  const accountPositionsForDetail = React.useMemo(() => {
    const accountId = detailRow?.position.accountId ?? flattenAccountTarget?.position.accountId;
    if (!accountId) return [];
    return enriched.filter((r) => r.position.accountId === accountId);
  }, [detailRow, flattenAccountTarget, enriched]);

  return (
    <div className="flex flex-col gap-5">
      <StitchPageHeader
        icon="candlestick_chart"
        title="Open Positions"
        subtitle={`${metrics.openCount} live positions across ${metrics.activeAccounts} accounts at ${tenant.branding.name}.`}
        actions={
          <>
            <StitchButton
              variant={stressOpen ? "primary" : "surface"}
              className="whitespace-nowrap"
              onClick={() => setStressOpen((o) => !o)}
            >
              <Activity className="h-3.5 w-3.5" />
              Stress Test
            </StitchButton>
            <StitchButton
              variant="surface"
              className="whitespace-nowrap"
              onClick={() => setMatrixOpen((o) => !o)}
            >
              {matrixOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              Exposure Book
            </StitchButton>
            {caps.canExportAccounts ? (
              <StitchButton
                variant="surface"
                className="whitespace-nowrap"
                onClick={() => handleExport(filtered, "filtered")}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </StitchButton>
            ) : null}
            {caps.canIntervenePositions ? (
              <StitchButton
                variant="destructive"
                className="whitespace-nowrap"
                disabled={selectedRows.length === 0}
                onClick={() =>
                  setCloseSheet({
                    title: `Liquidate ${selectedRows.length} selected position${selectedRows.length === 1 ? "" : "s"}`,
                    description: "Closes all selected legs at current market price with mandatory audit rationale.",
                    targets: selectedRows,
                  })
                }
              >
                <Ban className="h-3.5 w-3.5" />
                Close Selected{selectedRows.length > 0 ? ` (${selectedRows.length})` : ""}
              </StitchButton>
            ) : null}
          </>
        }
      />

      {/* Executive Risk Desk KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StitchKpi
          label="Gross Exposure"
          value={formatCompactMoney(metrics.grossNotionalUsd, currency)}
          hint={`${metrics.openCount} open · ${metrics.activeSymbols} symbols · Net ${metrics.netDirectionalNotionalUsd >= 0 ? "Long" : "Short"} ${formatCompactMoney(Math.abs(metrics.netDirectionalNotionalUsd), currency)}`}
          icon="layers"
        />
        <StitchKpi
          label="Net Floating P&L"
          value={
            <span
              className={cn(
                "tabular-nums",
                metrics.netFloatingPnlUsd >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
              )}
            >
              {formatSignedMoney(metrics.netFloatingPnlUsd, currency)}
            </span>
          }
          hint={`${metrics.winningCount} winning · ${metrics.losingCount} losing · Swap ${formatSignedMoney(metrics.totalSwapUsd, currency)}`}
          icon="trending_up"
        />
        <StitchKpi
          label="Risk Surveillance"
          value={`${metrics.criticalCount} critical`}
          hint={`${metrics.accountsNearBreachCount} accts near DLL · ${metrics.noSlCount} no SL · ${metrics.martingaleCount} grid`}
          icon="shield"
        />
        <StitchKpi
          label="Book & Hedging"
          value={`${metrics.bBookSharePct}% B-Book`}
          hint={`${100 - metrics.bBookSharePct}% A-Book · ${metrics.hedgeOrCopyCount} hedge/copy`}
          icon="swap_horiz"
        />
      </section>

      {/* Collapsible Market Price-Shock Stress Simulator */}
      {stressOpen ? (
        <StitchCard className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-xs font-semibold text-foreground">
                Market Price-Shock Stress Simulator
              </h2>
              <span className="text-[11px] text-muted-foreground">
                Simulate instant market moves to project B-Book P&amp;L impact and Daily Loss Limit breaches.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StitchNativeSelect
                value={shockSymbol}
                onChange={setShockSymbol}
                options={[
                  { value: "ALL", label: "All symbols" },
                  ...symbols.map((s) => ({ value: s, label: s })),
                ]}
              />
              {[-2, -1, -0.5, 0.5, 1, 2].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setShockPct(pct)}
                  className={cn(
                    "h-7 rounded-md border px-2 font-mono text-[11px] font-medium tabular-nums transition-colors whitespace-nowrap",
                    shockPct === pct
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted/60",
                  )}
                >
                  {pct > 0 ? `+${pct}%` : `${pct}%`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 divide-y divide-border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <div className="text-[11px] text-muted-foreground">
                Traders P&amp;L Delta ({shockSymbol === "ALL" ? "Book" : shockSymbol})
              </div>
              <div
                className={cn(
                  "mt-0.5 font-mono text-sm font-bold tabular-nums",
                  shockResult.pnlDeltaUsd >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-destructive",
                )}
              >
                {formatSignedMoney(shockResult.pnlDeltaUsd, currency)}
              </div>
              <div className="text-[11px] tabular-nums text-muted-foreground">
                Projected book {formatSignedMoney(shockResult.projectedNetPnlUsd, currency)}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-muted-foreground">
                Firm B-Book Desk Impact
              </div>
              <div
                className={cn(
                  "mt-0.5 font-mono text-sm font-bold tabular-nums",
                  shockResult.firmBBookImpactUsd >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-destructive",
                )}
              >
                {formatSignedMoney(shockResult.firmBBookImpactUsd, currency)}
              </div>
              <div className="text-[11px] tabular-nums text-muted-foreground">
                {shockResult.affectedPositions} legs · {shockResult.affectedAccounts} accounts impacted
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-muted-foreground">
                Projected Daily DD Breaches
              </div>
              <div
                className={cn(
                  "mt-0.5 font-mono text-sm font-bold tabular-nums",
                  shockResult.projectedDdBreachAccountIds.length > 0
                    ? "text-destructive"
                    : "text-foreground",
                )}
              >
                {shockResult.projectedDdBreachAccountIds.length} account
                {shockResult.projectedDdBreachAccountIds.length === 1 ? "" : "s"}
              </div>
              <div className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                {shockResult.projectedMarginStressAccountIds.length} margin stress ·{" "}
                {shockResult.projectedAutoPassAccountIds.length} auto-pass watch
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
              <StitchButton
                variant="surface"
                className="h-8 text-xs whitespace-nowrap"
                disabled={shockResult.projectedDdBreachAccountIds.length === 0}
                onClick={() => {
                  setIsolatedAccountIds(shockResult.projectedDdBreachAccountIds);
                  setIsolatedLabel(
                    `${shockResult.projectedDdBreachAccountIds.length} projected breach account${shockResult.projectedDdBreachAccountIds.length === 1 ? "" : "s"} (${shockPct > 0 ? "+" : ""}${shockPct}% ${shockSymbol})`,
                  );
                  setViewMode("positions");
                  setCohortTab("all");
                  setPage(1);
                }}
              >
                Isolate At-Risk ({shockResult.projectedDdBreachAccountIds.length})
              </StitchButton>
              {caps.canIntervenePositions && shockResult.projectedDdBreachAccountIds.length > 0 ? (
                <StitchButton
                  variant="destructive"
                  className="h-8 text-xs whitespace-nowrap"
                  onClick={() => {
                    const idSet = new Set(shockResult.projectedDdBreachAccountIds);
                    const targets = enriched.filter((r) => idSet.has(r.position.accountId));
                    setCloseSheet({
                      title: `Pre-emptively flatten ${targets.length} projected breach leg${targets.length === 1 ? "" : "s"}`,
                      description: `Liquidates positions on ${shockResult.projectedDdBreachAccountIds.length} account(s) projected to breach 5% Daily Loss Limit under a ${shockPct > 0 ? "+" : ""}${shockPct}% ${shockSymbol} shock.`,
                      targets,
                    });
                  }}
                >
                  Flatten Breaches
                </StitchButton>
              ) : null}
            </div>
          </div>
        </StitchCard>
      ) : null}

      {/* Collapsible Per-Symbol Net Exposure & Hedging Table (single-elevation, ultra-compact) */}
      {matrixOpen && exposureMatrix.length > 0 ? (
        <StitchCard className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-xs font-semibold text-foreground">
                Symbol Net Exposure &amp; Hedging Book
              </h2>
              <span className="text-[11px] text-muted-foreground">
                Click any symbol to isolate its legs in the blotter below.
              </span>
            </div>
            {symbolFilter !== "all" ? (
              <StitchButton
                variant="ghost"
                className="h-6 px-2 text-xs whitespace-nowrap"
                onClick={() => {
                  setSymbolFilter("all");
                  setPage(1);
                }}
              >
                Show all symbols
              </StitchButton>
            ) : null}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/70 bg-muted/25 text-[11px] font-semibold text-muted-foreground">
                  <th className="px-4 py-2 text-start">Symbol</th>
                  <th className="px-3 py-2 text-start">Coverage</th>
                  <th className="px-3 py-2 text-start">Long / Short Balance</th>
                  <th className="px-3 py-2 text-end">Gross Notional</th>
                  <th className="px-3 py-2 text-end">Net Delta</th>
                  <th className="px-3 py-2 text-end">Net Floating P&amp;L</th>
                  {caps.canIntervenePositions ? (
                    <th className="px-4 py-2 text-end">Desk Action</th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {exposureMatrix.slice(0, 8).map((sym) => {
                  const longPct =
                    sym.grossNotionalUsd > 0
                      ? Math.round((sym.longNotionalUsd / sym.grossNotionalUsd) * 100)
                      : 50;
                  const isSelected = symbolFilter === sym.symbol;
                  return (
                    <tr
                      key={sym.symbol}
                      className={cn(
                        "transition-colors",
                        isSelected ? "bg-primary/5" : "hover:bg-muted/30",
                      )}
                    >
                      <td className="px-4 py-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSymbolFilter(isSelected ? "all" : sym.symbol);
                            setPage(1);
                          }}
                          className="inline-flex items-center gap-1.5 text-start focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded"
                        >
                          <span className="font-mono font-bold text-foreground">
                            {sym.symbol}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            · {sym.assetClass}
                          </span>
                        </button>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap tabular-nums text-muted-foreground">
                        {sym.positionCount} {sym.positionCount === 1 ? "leg" : "legs"} ·{" "}
                        {sym.accountCount} {sym.accountCount === 1 ? "acct" : "accts"}
                        {sym.hasCrossHedge ? (
                          <span className="ms-1.5 font-semibold text-amber-600 dark:text-amber-400">
                            · Hedge alert
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="w-16 text-end font-mono text-[11px] tabular-nums text-muted-foreground whitespace-nowrap">
                            L {sym.longLots.toFixed(2)}
                          </span>
                          <div className="flex h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted">
                            <div
                              className="bg-emerald-600/80 dark:bg-emerald-500/80"
                              style={{ width: `${longPct}%` }}
                            />
                            <div
                              className="bg-destructive/80"
                              style={{ width: `${100 - longPct}%` }}
                            />
                          </div>
                          <span className="w-16 font-mono text-[11px] tabular-nums text-muted-foreground whitespace-nowrap">
                            S {sym.shortLots.toFixed(2)}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-end font-mono tabular-nums text-foreground whitespace-nowrap">
                        {formatCompactMoney(sym.grossNotionalUsd, currency)}
                      </td>
                      <td className="px-3 py-2 text-end font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={cn(
                            sym.directionalBias === "Long"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : sym.directionalBias === "Short"
                                ? "text-destructive"
                                : "text-muted-foreground",
                          )}
                        >
                          {sym.directionalBias} {formatCompactMoney(Math.abs(sym.netNotionalUsd), currency)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-end font-mono font-semibold tabular-nums whitespace-nowrap">
                        <span
                          className={cn(
                            sym.netPnlUsd >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive",
                          )}
                        >
                          {formatSignedMoney(sym.netPnlUsd, currency)}
                        </span>
                      </td>
                      {caps.canIntervenePositions ? (
                        <td className="px-4 py-2 text-end whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openFlattenSymbol(sym)}
                            className="font-medium text-destructive hover:underline whitespace-nowrap"
                          >
                            Flatten {sym.symbol}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </StitchCard>
      ) : null}

      {/* Instant Risk-Desk Triage Tabs + View Mode Switcher + Quick SL Enforcement */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Position triage views"
          className="flex flex-wrap items-center gap-1 rounded-xl bg-muted/40 p-1"
        >
          {cohortTabs.map((tab) => {
            const active = viewMode === "positions" && cohortTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => {
                  setViewMode("positions");
                  setCohortTab(tab.id);
                  setPage(1);
                }}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap",
                  active
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-75">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {caps.canIntervenePositions && unprotectedPositions.length > 0 ? (
            <StitchButton
              variant="surface"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => setProtectSlTargets(unprotectedPositions)}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              Enforce SL ({unprotectedPositions.length})
            </StitchButton>
          ) : null}
          <div className="flex items-center gap-1 rounded-xl bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => setViewMode("positions")}
              className={cn(
                "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap",
                viewMode === "positions"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Positions
            </button>
            <button
              type="button"
              onClick={() => setViewMode("accounts")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap",
                viewMode === "accounts"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Users className="h-3 w-3" />
              Accounts at Risk
              <span className="font-mono text-[11px] tabular-nums opacity-75">
                {accountSummaries.length}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Saved Views Preset Bar */}
      {viewMode === "positions" ? (
        <SavedViewsBar
          views={views}
          currentFilters={currentFilterMap}
          onApply={(v) => applyFilterMap(v.filters)}
          onSave={(name, filters) => saveView(name, filters)}
          onDelete={deleteView}
        />
      ) : null}

      {/* Active Account Isolation Notice */}
      {viewMode === "positions" && isolatedAccountIds ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3.5 py-2 text-xs">
          <span className="font-medium text-foreground">
            Isolated scope: {isolatedLabel ?? `${isolatedAccountIds.length} account(s)`}
          </span>
          <StitchButton
            variant="ghost"
            className="h-6 px-2 text-xs whitespace-nowrap"
            onClick={() => {
              setIsolatedAccountIds(null);
              setIsolatedLabel(null);
              setPage(1);
            }}
          >
            Clear scope
          </StitchButton>
        </div>
      ) : null}

      {/* Filter & Sort Toolbar (Positions mode) */}
      {viewMode === "positions" ? (
        <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search login, trader, symbol, signal…"
              aria-label="Search open positions"
              className="h-8 w-56 rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-primary"
            />
            <StitchNativeSelect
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
            <StitchNativeSelect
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
            <StitchNativeSelect
              value={phaseFilter}
              onChange={(v) => {
                setPhaseFilter(v);
                setPage(1);
              }}
              options={[
                { value: "all", label: "All phases" },
                { value: "funded", label: "Funded" },
                { value: "phase-2", label: "Phase 2" },
                { value: "phase-1", label: "Phase 1" },
              ]}
            />
            <StitchNativeSelect
              value={bookFilter}
              onChange={(v) => {
                setBookFilter(v);
                setPage(1);
              }}
              options={[
                { value: "all", label: "All books" },
                { value: "B-Book", label: "B-Book" },
                { value: "Hybrid", label: "Hybrid" },
                { value: "A-Book", label: "A-Book" },
              ]}
            />
            <div className="flex items-center gap-1.5">
              <ArrowDownWideNarrow className="h-3.5 w-3.5 text-muted-foreground" />
              <StitchNativeSelect
                value={sortBy}
                onChange={(v) => setSortBy(v as PositionSortKey)}
                options={[
                  { value: "risk-desc", label: "Sort: Risk Priority" },
                  { value: "pnl-asc", label: "Sort: Largest Loss" },
                  { value: "pnl-desc", label: "Sort: Largest Profit" },
                  { value: "notional-desc", label: "Sort: Notional USD" },
                  { value: "volume-desc", label: "Sort: Volume (Lots)" },
                  { value: "opened-asc", label: "Sort: Oldest Held" },
                  { value: "opened-desc", label: "Sort: Newest Opened" },
                ]}
              />
            </div>
            {hasActiveFilters ? (
              <StitchButton
                variant="ghost"
                className="h-8 px-2.5 text-xs whitespace-nowrap"
                onClick={clearFilters}
              >
                Clear all
              </StitchButton>
            ) : null}
          </div>
          <span className="text-xs tabular-nums text-muted-foreground whitespace-nowrap" aria-live="polite">
            Showing {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
            {(safePage - 1) * pageSize + pageRows.length} of {filtered.length}
          </span>
        </div>
      ) : null}

      {/* Bulk Governance Bar */}
      {viewMode === "positions" && caps.canIntervenePositions ? (
        <BulkActionsBar
          count={selection.count}
          total={filtered.length}
          onClear={selection.clear}
        >
          <StitchButton
            variant="surface"
            className="whitespace-nowrap"
            onClick={() => setProtectSlTargets(selectedRows)}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Attach Protective SL
          </StitchButton>
          <StitchButton
            variant="surface"
            className="whitespace-nowrap"
            onClick={() => setRerouteTargets(selectedRows)}
          >
            <Layers className="h-3.5 w-3.5" />
            Reroute Book
          </StitchButton>
          {caps.canExportAccounts ? (
            <StitchButton
              variant="surface"
              className="whitespace-nowrap"
              onClick={() => handleExport(selectedRows, "selected")}
            >
              <Download className="h-3.5 w-3.5" />
              Export Selected
            </StitchButton>
          ) : null}
          <StitchButton
            variant="destructive"
            className="whitespace-nowrap"
            onClick={() =>
              setCloseSheet({
                title: `Liquidate ${selectedRows.length} selected position${selectedRows.length === 1 ? "" : "s"}`,
                description: "Closes all selected legs at market price with mandatory audit rationale.",
                targets: selectedRows,
              })
            }
          >
            <Ban className="h-3.5 w-3.5" />
            Close Selected
          </StitchButton>
        </BulkActionsBar>
      ) : null}

      {/* Main Table: Accounts at Risk View OR High-Density Live Positions Blotter */}
      {viewMode === "accounts" ? (
        <StitchCard className="p-0">
          {accountSummaries.length === 0 ? (
            <StitchEmpty
              icon="monitoring"
              title="No active accounts with open exposure"
              body="All trading accounts are currently flat across this tenant."
            />
          ) : (
            <StitchTable
              keyOf={(a) => a.accountId}
              onRowClick={(a) => {
                setIsolatedAccountIds([a.accountId]);
                setIsolatedLabel(`${a.login} (${a.traderName})`);
                setViewMode("positions");
                setCohortTab("all");
                setPage(1);
              }}
              rows={accountSummaries}
              columns={[
                {
                  header: "Account",
                  cell: (a) => (
                    <div className="min-w-0 max-w-[160px]">
                      <div className="truncate font-mono text-xs font-semibold text-foreground">
                        {a.login}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {a.traderName} · {a.accountPhase === "funded" ? "Funded" : a.accountPhase.replace("phase-", "P")} · {a.platform}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Open Legs",
                  cell: (a) => (
                    <div className="min-w-0 max-w-[155px]">
                      <div className="font-mono text-xs font-medium tabular-nums text-foreground">
                        {a.openLegsCount} {a.openLegsCount === 1 ? "leg" : "legs"} · {a.totalLots.toFixed(2)}L
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {a.symbols.slice(0, 3).join(", ")}
                        {a.unprotectedLegsCount > 0 ? ` · ${a.unprotectedLegsCount} no SL` : ""}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Live Equity",
                  numeric: true,
                  cell: (a) => (
                    <div className="whitespace-nowrap font-mono tabular-nums">
                      <div className="text-xs font-semibold text-foreground">
                        {formatCompactMoney(a.accountLiveEquity, currency)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Bal {formatCompactMoney(a.accountBalance, currency)}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Combined P&L",
                  numeric: true,
                  cell: (a) => (
                    <div className="whitespace-nowrap font-mono tabular-nums">
                      <div
                        className={cn(
                          "text-xs font-bold",
                          a.floatingPnlUsd >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive",
                        )}
                      >
                        {formatSignedMoney(a.floatingPnlUsd, currency)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Notional {formatCompactMoney(a.grossNotionalUsd, currency)}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Daily DD / Buffer",
                  numeric: true,
                  cell: (a) => (
                    <div className="whitespace-nowrap tabular-nums">
                      <div
                        className={cn(
                          "font-mono text-xs font-semibold",
                          a.dailyDdUsagePct >= 75
                            ? "text-destructive"
                            : a.dailyDdUsagePct >= 45
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-foreground",
                        )}
                      >
                        {a.dailyDdUsagePct}% DLL
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatCompactMoney(a.ddHeadroomUsd, currency)} left
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Margin Level",
                  numeric: true,
                  cell: (a) => (
                    <div className="whitespace-nowrap font-mono tabular-nums">
                      <div
                        className={cn(
                          "text-xs font-semibold",
                          a.marginLevelPct < 150
                            ? "text-destructive"
                            : a.marginLevelPct < 250
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-foreground",
                        )}
                      >
                        {a.marginLevelPct >= 9999 ? "∞" : `${a.marginLevelPct}%`}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {a.dominantBook}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Risk",
                  cell: (a) => (
                    <div className="min-w-0 max-w-[115px]">
                      <div
                        className={cn(
                          "text-xs font-semibold capitalize",
                          a.riskTier === "critical"
                            ? "text-destructive"
                            : a.riskTier === "elevated"
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-muted-foreground",
                        )}
                      >
                        {a.riskTier}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {a.topSignal}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "",
                  cell: (a) => (
                    <div
                      className="flex items-center justify-end gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <StitchButton
                        variant="surface"
                        className="h-7 px-2 text-xs whitespace-nowrap"
                        onClick={() => {
                          setIsolatedAccountIds([a.accountId]);
                          setIsolatedLabel(`${a.login} (${a.traderName})`);
                          setViewMode("positions");
                          setCohortTab("all");
                          setPage(1);
                        }}
                      >
                        Legs
                      </StitchButton>
                      {caps.canIntervenePositions && a.positions[0] ? (
                        <StitchButton
                          variant="outline"
                          className="h-7 whitespace-nowrap border-destructive/30 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => setFlattenAccountTarget(a.positions[0])}
                        >
                          Flatten
                        </StitchButton>
                      ) : null}
                    </div>
                  ),
                  className: "w-32",
                },
              ]}
            />
          )}
        </StitchCard>
      ) : (
        <StitchCard className="p-0">
          {filtered.length === 0 ? (
            <StitchEmpty
              icon={enriched.length === 0 ? "monitoring" : "filter_alt_off"}
              title={enriched.length === 0 ? "No live positions open" : "No positions match your filters"}
              body={
                enriched.length === 0
                  ? "All open trades have been flattened or closed across this tenant."
                  : "Adjust your triage tab, symbol filter, or search term to inspect live risk."
              }
              action={
                hasActiveFilters ? (
                  <StitchButton variant="surface" onClick={clearFilters}>
                    Reset Filters
                  </StitchButton>
                ) : undefined
              }
            />
          ) : (
          <>
            <StitchTable
              keyOf={(r) => r.position.id}
              onRowClick={(r) => setDetailId(r.position.id)}
              rows={pageRows}
              columns={[
                ...(caps.canIntervenePositions
                  ? [
                      {
                        header: (
                          <Checkbox
                            aria-label="Select all filtered positions"
                            checked={selection.isAllSelected(filteredIds)}
                            onCheckedChange={() => selection.toggleAll(filteredIds)}
                            className="border-muted-foreground/50"
                            onClick={(e: React.MouseEvent) => e.stopPropagation()}
                          />
                        ),
                        cell: (r: EnrichedPosition) => (
                          <Checkbox
                            aria-label={`Select ${r.position.symbol} on ${r.login}`}
                            checked={selection.isSelected(r.position.id)}
                            onCheckedChange={() => selection.toggle(r.position.id)}
                            className="border-muted-foreground/50"
                            onClick={(e: React.MouseEvent) => e.stopPropagation()}
                          />
                        ),
                        className: "w-9",
                      },
                    ]
                  : []),
                {
                  header: "Account",
                  cell: (r) => (
                    <div className="min-w-0 max-w-[138px]">
                      <div className="truncate font-mono text-xs font-semibold text-foreground">
                        {r.login}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {r.traderName} · {r.accountPhase === "funded" ? "Funded" : r.accountPhase.replace("phase-", "P")}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Symbol",
                  cell: (r) => (
                    <div className="whitespace-nowrap">
                      <div className="font-mono text-xs font-bold text-foreground">
                        {r.position.symbol}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {r.book} · {r.platform}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Side / Lots",
                  cell: (r) => (
                    <div className="whitespace-nowrap">
                      <div
                        className={cn(
                          "text-xs font-bold uppercase",
                          r.position.side === "buy"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive",
                        )}
                      >
                        {r.position.side}
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-muted-foreground">
                        {r.remainingVolume.toFixed(2)}L{r.partialClosedLots > 0 ? " (part)" : ""}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Mark / Entry",
                  numeric: true,
                  cell: (r) => (
                    <div className="whitespace-nowrap font-mono tabular-nums">
                      <div className="text-xs font-medium text-foreground">
                        {formatPrice(r.position.currentPrice, r.position.symbol)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatPrice(r.position.entryPrice, r.position.symbol)}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "SL / TP",
                  numeric: true,
                  cell: (r) => (
                    <div className="whitespace-nowrap font-mono text-[11px] tabular-nums">
                      <div
                        className={cn(
                          r.hasStopLoss
                            ? "text-foreground"
                            : "font-sans font-semibold text-amber-600 dark:text-amber-400",
                        )}
                      >
                        {r.slPrice !== null
                          ? `SL ${formatPrice(r.slPrice, r.position.symbol)}`
                          : "No SL"}
                      </div>
                      <div className="text-muted-foreground">
                        {r.tpPrice !== null
                          ? `TP ${formatPrice(r.tpPrice, r.position.symbol)}`
                          : "TP —"}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Notional / DD",
                  numeric: true,
                  cell: (r) => (
                    <div className="whitespace-nowrap tabular-nums">
                      <div className="font-mono text-xs font-medium text-foreground">
                        {formatCompactMoney(r.notionalUsd, currency)}
                      </div>
                      <div
                        className={cn(
                          "text-[11px]",
                          r.dailyDdUsagePct >= 75
                            ? "font-semibold text-destructive"
                            : r.dailyDdUsagePct >= 45
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-muted-foreground",
                        )}
                      >
                        DD {r.dailyDdUsagePct}%
                      </div>
                    </div>
                  ),
                },
                {
                  header: "P&L",
                  numeric: true,
                  cell: (r) => (
                    <div className="whitespace-nowrap tabular-nums">
                      <div
                        className={cn(
                          "font-mono text-xs font-bold",
                          r.effectivePnl >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive",
                        )}
                      >
                        {formatSignedMoney(r.effectivePnl, currency)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {r.position.pnlPct >= 0 ? "+" : ""}
                        {r.position.pnlPct.toFixed(2)}% · {formatHoldDuration(r.holdHours)}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "Risk",
                  cell: (r) => (
                    <div className="min-w-0 max-w-[115px]">
                      <div
                        className={cn(
                          "text-xs font-semibold capitalize",
                          r.riskTier === "critical"
                            ? "text-destructive"
                            : r.riskTier === "elevated"
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-muted-foreground",
                        )}
                      >
                        {r.flagged ? "Flagged" : r.riskTier}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {r.signalLabels.length > 0
                          ? r.signalLabels[0]
                          : "Nominal"}
                      </div>
                    </div>
                  ),
                },
                {
                  header: "",
                  cell: (r) => (
                    <div
                      className="flex items-center justify-end gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {caps.canIntervenePositions ? (
                        <StitchButton
                          variant="outline"
                          className="h-7 whitespace-nowrap border-destructive/30 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() =>
                            setCloseSheet({
                              title: `Close ${r.position.side.toUpperCase()} ${r.remainingVolume.toFixed(2)} ${r.position.symbol}`,
                              description: `Market liquidation on ${r.login} (${r.traderName}) at current mark ${formatPrice(r.position.currentPrice, r.position.symbol)}.`,
                              targets: [r],
                            })
                          }
                        >
                          Close
                        </StitchButton>
                      ) : null}
                      <PositionRowActionMenu
                        row={r}
                        canIntervene={caps.canIntervenePositions}
                        onInspectDrawer={() => setDetailId(r.position.id)}
                        onReroute={() => setRerouteTargets([r])}
                        onFlattenAccount={() => setFlattenAccountTarget(r)}
                        onOpenFullView={() => navigate("position-detail-live", { id: r.position.id })}
                        onOpenAccount={() => navigate("account-workspace", { id: r.position.accountId })}
                      />
                    </div>
                  ),
                  className: caps.canIntervenePositions ? "w-24" : "w-10",
                },
              ]}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span className="tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <StitchNativeSelect
                  value={String(pageSize)}
                  onChange={(v) => {
                    setPageSize(Number(v));
                    setPage(1);
                  }}
                  options={[
                    { value: "15", label: "15 / page" },
                    { value: "25", label: "25 / page" },
                    { value: "50", label: "50 / page" },
                  ]}
                />
              </div>
              <div className="flex items-center gap-2">
                <StitchButton
                  variant="surface"
                  className="h-7 px-2.5 text-xs"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </StitchButton>
                <StitchButton
                  variant="surface"
                  className="h-7 px-2.5 text-xs"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </StitchButton>
              </div>
            </div>
          </>
        )}
      </StitchCard>
      )}

      {/* Wired Intervention Drawers & Sheets */}
      <PositionRiskDrawer
        row={detailRow}
        accountOpenPositions={accountPositionsForDetail}
        currency={currency}
        operatorName={operatorName}
        canIntervene={caps.canIntervenePositions}
        canNotify={caps.canNotifyTraderFromPosition}
        onClose={() => setDetailId(null)}
        onSelectPosition={(pid) => setDetailId(pid)}
        onRequestForceClose={(target) => {
          setDetailId(null);
          setCloseSheet({
            title: `Close ${target.position.side.toUpperCase()} ${target.remainingVolume.toFixed(2)} ${target.position.symbol}`,
            description: `Market liquidation on ${target.login} (${target.traderName}) at current mark ${formatPrice(target.position.currentPrice, target.position.symbol)}.`,
            targets: [target],
          });
        }}
        onRequestFlattenAccount={(target) => {
          setDetailId(null);
          setFlattenAccountTarget(target);
        }}
        onOpenFullView={(pid) => navigate("position-detail-live", { id: pid })}
        onOpenAccount={(aid) => navigate("account-workspace", { id: aid })}
      />

      <AuditedClosePositionsSheet
        open={!!closeSheet}
        title={closeSheet?.title ?? "Close Positions"}
        description={closeSheet?.description ?? ""}
        targets={closeSheet?.targets ?? []}
        currency={currency}
        operatorName={operatorName}
        onOpenChange={(open) => !open && setCloseSheet(null)}
        onCompleted={() => selection.clear()}
      />

      <RerouteBookSheet
        open={!!rerouteTargets}
        targets={rerouteTargets ?? []}
        operatorName={operatorName}
        onOpenChange={(open) => !open && setRerouteTargets(null)}
        onCompleted={() => selection.clear()}
      />

      <BulkProtectSlSheet
        open={!!protectSlTargets}
        targets={protectSlTargets ?? []}
        currency={currency}
        operatorName={operatorName}
        onOpenChange={(open) => !open && setProtectSlTargets(null)}
        onCompleted={() => selection.clear()}
      />

      <FlattenAccountSheet
        target={flattenAccountTarget}
        accountOpenPositions={accountPositionsForDetail}
        currency={currency}
        operatorName={operatorName}
        onClose={() => setFlattenAccountTarget(null)}
        onCompleted={() => selection.clear()}
      />
    </div>
  );
}

function PositionRowActionMenu({
  row,
  canIntervene,
  onInspectDrawer,
  onReroute,
  onFlattenAccount,
  onOpenFullView,
  onOpenAccount,
}: {
  row: EnrichedPosition;
  canIntervene: boolean;
  onInspectDrawer: () => void;
  onReroute: () => void;
  onFlattenAccount: () => void;
  onOpenFullView: () => void;
  onOpenAccount: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const items: Array<{
    label: string;
    icon: React.ReactNode;
    action: () => void;
    danger?: boolean;
  }> = [
    {
      label: "SL/TP & Partial Close",
      icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
      action: onInspectDrawer,
    },
    ...(canIntervene
      ? [
          {
            label: "Reroute A/B Book",
            icon: <Layers className="h-3.5 w-3.5" />,
            action: onReroute,
          },
          {
            label: row.flagged ? "Review Risk Flag" : "Flag for Risk Desk",
            icon: <Flag className="h-3.5 w-3.5" />,
            action: onInspectDrawer,
          },
        ]
      : []),
    {
      label: "Full Live Telemetry",
      icon: <ShieldAlert className="h-3.5 w-3.5" />,
      action: onOpenFullView,
    },
    {
      label: "Open Account",
      icon: <Layers className="h-3.5 w-3.5" />,
      action: onOpenAccount,
    },
    ...(canIntervene
      ? [
          {
            label: "Flatten & Lock Account",
            icon: <Ban className="h-3.5 w-3.5" />,
            action: onFlattenAccount,
            danger: true,
          },
        ]
      : []),
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`More actions for ${row.position.symbol} on ${row.login}`}
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open ? (
        <div className="absolute end-0 top-9 z-40 w-52 overflow-hidden rounded-xl bg-card py-1 shadow-xl ring-1 ring-border">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              onClick={() => {
                setOpen(false);
                it.action();
              }}
              className={cn(
                "flex w-full items-center gap-2.5 px-3 py-2 text-start text-xs font-medium transition-colors hover:bg-muted/60",
                it.danger
                  ? "text-destructive"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {it.icon}
              <span>{it.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
