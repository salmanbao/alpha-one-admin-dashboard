"use client";

/**
 * Trading module — Stitch conversion (Batch 1)
 * Trading Overview · Traders · Accounts · Open Positions
 *
 * Converted from stitch_screens/trading_overview, traders_directory,
 * accounts_dashboard, open_positions + state screens:
 *  - trading_overview_empty_first_time_state / _degraded_high_risk_state
 *  - traders_directory_empty_state / _no_filter_results_state
 *  - accounts_dashboard_kpi_drill_down_sheet_state / _pass_fail_day_inspection_sheet_state
 *  - open_positions_empty_state / _no_filter_results_state
 *  - position_detail_live_* (positions row click sheet)
 */

import * as React from "react";
import {
  formatCurrencyValue,
  formatCompactCurrencyValue,
  formatSignedCurrencyValue,
  useTenantMigrations,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { useManualAccountsVersion } from "@/modules/trading/manual-accounts-store";
import { DemoDataStamp } from "@/components/platform/demo-data";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import {
  getTenantTraders,
  getTenantAccounts,
  getTenantPositions,
  type Trader,
  type TradingAccount,
  type Position,
} from "@/lib/platform/mock-data";
import {
  StitchPageHeader,
  StitchKpi,
  StitchCard,
  StitchCardHeader,
  StitchPill,
  StitchFilterChips,
  StitchSegmented,
  StitchTimeline,
  StitchTable,
  StitchSheet,
  StitchConfirm,
  StitchEmpty,
  StitchButton,
  StitchStateBadge,
  StitchInfoHint,
  StitchMonoChip,
  StitchDetailRow,
  type StitchTone,
} from "@/components/stitch/stitch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { exportToCsv, type ExportColumn } from "@/lib/platform/export-utils";
import { TraderExportDrawer, type ExportScopeId } from "@/components/trading/trader-export-drawer";
import { useSavedViews } from "@/lib/platform/saved-views";
import { useRowSelection, BulkActionsBar } from "@/components/platform/selection";
import { SavedViewsBar } from "@/components/platform/saved-views-bar";
import {
  applyTraderStatus,
  effectiveTraderStatus,
  useTraderStatusVersion,
} from "@/modules/trading/trader-store";
import { recordAudit } from "@/lib/audit";
import { startImpersonation } from "@/lib/platform/impersonation";
import { AccountInterventionDrawer } from "@/modules/trading/components/account-intervention-drawer";

/* ═══════════════════════════════════════════════════════════════ */
/* Trading Overview (view-id: trading)                              */
/* ═══════════════════════════════════════════════════════════════ */

export function TradingOverviewStitchPage() {
  const { runtime, navigate, tenant } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const traders = getTenantTraders(tid);
  const accounts = getTenantAccounts(tid);
  const positions = getTenantPositions(tid);
  const currency = runtime.tenant?.currency ?? "USD";
  const totalEquity = accounts.reduce((s, a) => s + a.equity, 0);
  const openPnl = positions.reduce((s, p) => s + p.pnl, 0);

  const [range, setRange] = React.useState<"7d" | "30d" | "90d">("30d");
  const [platform, setPlatform] = React.useState<string>("all");
  const [detailSheet, setDetailSheet] = React.useState<TradingAccount | null>(null);
  const [inspectSheet, setInspectSheet] = React.useState<null | { day: string; pass: number; fail: number }>(null);

  const platformChips: { value: string; label: string; count?: number; dotClass?: string }[] = [
    { value: "all", label: "All Platforms", count: accounts.length },
    { value: "MT5", label: "MetaTrader 5", count: accounts.filter((a) => a.platform === "MT5").length, dotClass: "bg-primary" },
    { value: "MT4", label: "MetaTrader 4", count: accounts.filter((a) => a.platform === "MT4").length, dotClass: "bg-amber-600" },
    { value: "DXTrade", label: "DXTrade", count: accounts.filter((a) => a.platform === "DXTrade").length, dotClass: "bg-muted-foreground" },
  ];

  const platformAccounts = React.useMemo(
    () => (platform === "all" ? accounts : accounts.filter((a) => a.platform === platform)),
    [accounts, platform],
  );
  const platformEquity = React.useMemo(
    () => platformAccounts.reduce((s, a) => s + a.equity, 0),
    [platformAccounts],
  );

  const rangeMult = range === "7d" ? 0.35 : range === "90d" ? 2.8 : 1;
  const curve = Array.from({ length: 30 }, (_, i) => ({
    date: `Day ${i + 1}`,
    value: Math.round(platformEquity * (0.86 + Math.sin(i / 3.2) * 0.05 + i * 0.005 * rangeMult)),
  }));

  /* KPI drill-down sheet (accounts_dashboard_kpi_drill_down_sheet_state) */
  const [kpiSheet, setKpiSheet] = React.useState<null | { title: string; rows: { login: string; trader: string; status: string; statusTone: StitchTone; passDay: string }[] }>(null);

  const openKpiDrill = (title: string, rows: { login: string; trader: string; status: string; statusTone: StitchTone; passDay: string }[]) =>
    setKpiSheet({ title, rows: rows.slice(0, 12) });

  const caps = getTradingRoleCapabilities(runtime.user);

  const executionShortcuts: Array<{ label: string; icon: string; viewId: string }> = [
    ...(caps.canInspectAccounts
      ? [
          { label: "Orders", icon: "shopping_cart", viewId: "orders" },
          { label: "Evaluation Queue", icon: "fact_check", viewId: "evaluation-queue" },
        ]
      : []),
    ...(caps.canManageInfra
      ? [
          { label: "Server Catalog", icon: "dns", viewId: "server-catalog" },
          { label: "Bridge Sync Log", icon: "sync", viewId: "bridge-sync-log" },
          { label: "Instrument Specs", icon: "tune", viewId: "instrument-specs" },
        ]
      : []),
    ...(caps.canWriteAccounts
      ? [
          { label: "Provisioning", icon: "build", viewId: "account-provisioning" },
          { label: "Bulk Account Ops", icon: "layers", viewId: "bulk-account-operations" },
        ]
      : []),
    ...(caps.canInspectAccounts
      ? [{ label: "Closed Positions", icon: "history", viewId: "closed-positions" }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="query_stats"
        title="Trading Overview"
        subtitle="Aggregate trading activity and capital distribution across all operational accounts"
        chip={
          <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
            Feed connected
          </span>
        }
        actions={
          <StitchButton variant="surface" icon="group" onClick={() => navigate("trading-traders")}>
            View {plural(term("trader")).toLowerCase()}
          </StitchButton>
        }
      />

      {/* KPI strip — drill-down on click (spec Batch 1) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StitchKpi
          label={plural(term("trader"))}
          value={traders.length.toLocaleString()}
          delta="+8 today"
          icon="trending_up"
          hint={`Click to view active ${plural(term("trader")).toLowerCase()}`}
          onClick={() => navigate("trading-traders")}
        />
        <StitchKpi
          label={plural(term("account"))}
          value={accounts.length.toLocaleString()}
          delta="+5 new"
          icon="add"
          hint="Click to drill into accounts"
          onClick={() =>
            openKpiDrill(
              "Account drill-down",
              accounts.slice(0, 40).map((a) => ({
                login: a.login,
                trader: a.traderName,
                status: a.status,
                statusTone: (a.status === "active" ? "positive" : a.status === "breached" ? "negative" : a.status === "passed" ? "info" : "muted") as StitchTone,
                passDay: a.phase === "funded" ? "—" : "3/5",
              })),
            )
          }
        />
        <StitchKpi
          label="Total Equity"
          value={formatMoney(totalEquity, currency)}
          delta="+3.2% (30d)"
          icon="north_east"
          hint="Aggregate client collateral"
          onClick={() => openKpiDrill("Equity drill-down — top accounts", accounts.slice(0, 40).map((a) => ({ login: a.login, trader: a.traderName, status: a.status, statusTone: "muted" as StitchTone, passDay: "—" })))}
        />
        <StitchKpi
          label="Open P&L"
          value={
            <span className={openPnl >= 0 ? "text-primary" : "text-destructive"}>
              {formatSignedMoney(openPnl, currency)}
            </span>
          }
          delta={openPnl >= 0 ? "+5.4%" : "-2.1%"}
          icon="candlestick_chart"
          hint={`Unrealized across ${positions.length} books`}
        />
      </section>

      {executionShortcuts.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-3 shadow-sm"
          role="group"
          aria-label="Trading infrastructure & execution tools"
        >
          <span className="me-1 text-xs font-semibold text-muted-foreground whitespace-nowrap">Execution &amp; bridge:</span>
          {executionShortcuts.map((shortcut) => (
            <StitchButton
              key={shortcut.viewId}
              variant="surface"
              className="h-7 whitespace-nowrap px-2.5 text-xs"
              icon={shortcut.icon}
              onClick={() => navigate(shortcut.viewId)}
            >
              {shortcut.label}
            </StitchButton>
          ))}
        </div>
      ) : null}

      {/* Two-column main grid */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <section className="flex flex-col gap-6 lg:col-span-8">
          <StitchCard className="p-6">
            <div className="flex flex-col justify-between gap-4 pb-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <h2 className="font-serif text-lg font-bold text-foreground">Equity Curve</h2>
                <StitchInfoHint text="Rolling aggregate portfolio equity calculated daily at market close." />
                <span className="ms-1 text-xs font-medium text-muted-foreground">(Past {range})</span>
              </div>
              <StitchSegmented
                options={[
                  { value: "7d", label: "7d" },
                  { value: "30d", label: "30d" },
                  { value: "90d", label: "90d" },
                ]}
                value={range}
                onChange={setRange}
              />
            </div>
            <StitchFilterChips options={platformChips} value={platform} onChange={setPlatform} />
            <div className="relative mt-4 h-64 w-full">
              {/* recharts-based sparkline-free lightweight curve */}
              <EquityCurve data={curve} currency={currency} />
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-muted-foreground">Monthly Low-to-High</span>
                <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
                  <span className="font-serif text-base font-bold tabular-nums text-foreground whitespace-nowrap">
                    {formatCompactCurrencyValue(platformEquity * 0.91, currency)} → {formatCompactCurrencyValue(platformEquity, currency)}
                  </span>
                  <span className="text-xs font-bold text-primary">+9.7%</span>
                </div>
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-medium text-muted-foreground">Max Drawdown (30d)</span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-serif text-base font-bold tabular-nums text-foreground">1.82%</span>
                  <span className="text-xs font-semibold text-primary">Low risk</span>
                </div>
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-medium text-muted-foreground">Average Margin Level</span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-serif text-base font-bold tabular-nums text-foreground">412.6%</span>
                  <span className="text-xs text-muted-foreground">Coverage ratio</span>
                </div>
              </div>
            </div>
          </StitchCard>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StitchCard>
              <StitchCardHeader icon="shield" title="Book Exposure Balance" right={<span className="text-xs font-semibold tabular-nums text-primary">A-Book 78%</span>} />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Institutional STP coverage is routing smoothly with zero backpressures across FX and Commodity liquidity hubs.
              </p>
              <div className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary" style={{ width: "78%" }} />
                <div className="h-full bg-amber-500/15" style={{ width: "22%" }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-medium tabular-nums text-muted-foreground">
                <span>A-Book: Direct STP ({formatMoney(totalEquity * 0.78, currency)})</span>
                <span>B-Book: Internalized ({formatMoney(totalEquity * 0.22, currency)})</span>
              </div>
            </StitchCard>
            <StitchCard>
              <StitchCardHeader icon="speed" title="Execution Latency" right={<span className="text-xs font-bold tabular-nums text-foreground">14.2 ms avg</span>} />
              <p className="text-xs leading-relaxed text-muted-foreground">
                LD4 Equinix and NY4 cross-connects performing within nominal SLA thresholds. Zero slippage incidents reported.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
                {["London: 6ms", "New York: 22ms", "Tokyo: 68ms"].map((l) => (
                  <span key={l} className="text-xs font-semibold tabular-nums text-foreground">
                    {l}
                  </span>
                ))}
              </div>
            </StitchCard>
          </div>
        </section>

        <aside className="flex flex-col gap-6 lg:col-span-4">
          <StitchCard className="p-6">
            <div className="flex items-center justify-between gap-2 pb-5">
              <div className="flex items-baseline gap-2">
                <h2 className="font-serif text-lg font-bold text-foreground">Recent Activity</h2>
                <span className="text-xs font-medium tabular-nums text-muted-foreground">6 events</span>
              </div>
              {caps.canReadAudit ? (
                <button
                  type="button"
                  className="whitespace-nowrap text-xs font-bold text-primary transition-colors hover:text-primary/80"
                  onClick={() => navigate("audit-user-events")}
                >
                  View Audit Log
                </button>
              ) : null}
            </div>
            <StitchTimeline
              items={accounts.slice(0, 6).map((a, idx) => {
                const times = ["2m ago", "14m ago", "38m ago", "1h ago", "2h ago", "3h ago"];
                if (a.status === "breached") {
                  return {
                    dotClass: "bg-amber-600",
                    title: "Risk Limit Breached",
                    time: times[idx] ?? "Today",
                    body: <>Account <strong className="font-mono text-foreground">#{a.login}</strong> ({a.traderName}) hit drawdown guard on {a.platform}.</>,
                    meta: <span className="text-[11px] font-medium text-amber-700">Risk Monitor · {a.phase}</span>,
                  };
                }
                if (a.phase === "funded") {
                  return {
                    dotClass: "bg-primary",
                    title: "Funded Account Synced",
                    time: times[idx] ?? "Today",
                    body: <>{a.traderName} (<strong className="font-mono text-foreground">#{a.login}</strong>) live equity <strong className="tabular-nums text-foreground">{formatMoney(a.equity, currency)}</strong>.</>,
                    meta: <span className="text-[11px] text-muted-foreground">{a.platform} · Funded Tier</span>,
                  };
                }
                return {
                  dotClass: "bg-muted-foreground",
                  title: "Challenge Telemetry Updated",
                  time: times[idx] ?? "Today",
                  body: <>{a.traderName} (<strong className="font-mono text-foreground">#{a.login}</strong>) on {a.platform} ({formatMoney(a.balance, currency)}).</>,
                  meta: <span className="text-[11px] text-muted-foreground">{a.phase.replace("-", " ")} · {a.status}</span>,
                };
              })}
            />
          </StitchCard>
          <StitchCard>
            <h3 className="mb-3 font-serif text-sm font-bold text-foreground">Live Platform Server Status</h3>
            <div className="flex flex-col gap-2.5">
              {[
                { name: "MetaTrader 5 Cluster", up: "99.98% Uptime" },
                { name: "DXTrade Cloud", up: "100% Uptime" },
                { name: "FIX API Liquidity Bridge", up: "0 Dropped Packets" },
              ].map((s) => (
                <div key={s.name} className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">{s.name}</span>
                  <span className="font-semibold tabular-nums text-primary">{s.up}</span>
                </div>
              ))}
            </div>
          </StitchCard>
        </aside>
      </div>

      {/* KPI drill-down sheet (accounts_dashboard_kpi_drill_down_sheet_state) */}
      <StitchSheet
        open={!!kpiSheet}
        onOpenChange={(o) => !o && setKpiSheet(null)}
        title={kpiSheet?.title ?? ""}
        description="Drill into the accounts behind this metric"
        icon="drill_down"
        wide
        footer={<StitchButton variant="surface" onClick={() => setKpiSheet(null)}>Close</StitchButton>}
      >
        {kpiSheet ? (
          <StitchTable
            keyOf={(r) => r.login}
            columns={[
              { header: "Login", cell: (r) => <StitchMonoChip>{r.login}</StitchMonoChip> },
              { header: "Trader", cell: (r) => r.trader },
              { header: "Status", cell: (r) => <StitchPill tone={r.statusTone}>{r.status}</StitchPill> },
              { header: "Pass Day", cell: (r) => r.passDay, numeric: true },
            ]}
            rows={kpiSheet.rows}
          />
        ) : null}
      </StitchSheet>

      {/* Pass/fail day inspection (accounts_dashboard_pass_fail_day_inspection_sheet_state) */}
      <StitchSheet
        open={!!inspectSheet}
        onOpenChange={(o) => !o && setInspectSheet(null)}
        title={`Day inspection — ${inspectSheet?.day ?? ""}`}
        description="Objective pass/fail distribution for the selected day"
        icon="fact_check"
        footer={<StitchButton variant="surface" onClick={() => setInspectSheet(null)}>Close</StitchButton>}
      >
        {inspectSheet ? (
          <div className="space-y-3">
            <StitchDetailRow label="Passed" value={`${inspectSheet.pass} accounts`} />
            <StitchDetailRow label="Failed" value={`${inspectSheet.fail} accounts`} />
            <StitchProgressRow pass={inspectSheet.pass} fail={inspectSheet.fail} />
          </div>
        ) : null}
      </StitchSheet>

      {/* account drill-down via row click */}
      <StitchSheet
        open={!!detailSheet}
        onOpenChange={(o) => !o && setDetailSheet(null)}
        title={`Account ${detailSheet?.login ?? ""}`}
        description={detailSheet ? `${detailSheet.platform} · ${detailSheet.traderName}` : ""}
        icon="account_balance_wallet"
        footer={
          <>
            <StitchButton variant="surface" onClick={() => setDetailSheet(null)}>Close</StitchButton>
            <StitchButton variant="primary" icon="open_in_new" onClick={() => { setDetailSheet(null); navigate("account-workspace"); }}>Open Workspace</StitchButton>
          </>
        }
      >
        {detailSheet ? (
          <div className="space-y-2">
            <StitchDetailRow label="Status" value={<StitchStateBadge state={detailSheet.status} tone={statusTone(detailSheet.status)} />} />
            <StitchDetailRow label="Balance" value={formatMoney(detailSheet.balance, currency)} />
            <StitchDetailRow label="Equity" value={formatMoney(detailSheet.equity, currency)} />
            <StitchDetailRow label="Phase" value={detailSheet.phase} />
            <StitchDetailRow label="Open positions" value={positions.filter((p) => p.accountId === detailSheet.id).length} />
          </div>
        ) : null}
      </StitchSheet>
    </div>
  );
}

function StitchProgressRow({ pass, fail }: { pass: number; fail: number }) {
  const total = Math.max(1, pass + fail);
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className="h-full bg-primary" style={{ width: `${(pass / total) * 100}%` }} />
      <div className="h-full bg-destructive" style={{ width: `${(fail / total) * 100}%` }} />
    </div>
  );
}

/* Lightweight equity curve drawn with SVG (stitch pattern). */
function EquityCurve({ data, currency }: { data: { date: string; value: number }[]; currency: string }) {
  const w = 700;
  const h = 220;
  const min = Math.min(...data.map((d) => d.value));
  const max = Math.max(...data.map((d) => d.value));
  const span = Math.max(1, max - min);
  const pts = data.map((d, i) => ({
    x: 50 + (i / (data.length - 1)) * (w - 60),
    y: 18 + (1 - (d.value - min) / span) * (h - 50),
  }));
  const path = pts
    .map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `C ${pts[i - 1].x + 30} ${pts[i - 1].y}, ${p.x - 30} ${p.y}, ${p.x} ${p.y}`))
    .join(" ");
  const area = `${path} L ${pts[pts.length - 1].x} ${h - 24} L ${pts[0].x} ${h - 24} Z`;
  return (
    <svg className="h-full w-full overflow-visible" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
      <defs>
        <linearGradient id="stitchEquityGrad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#4a7c59" stopOpacity="0.28" />
          <stop offset="60%" stopColor="#4a7c59" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#4a7c59" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1="46" x2={w} y1={18 + f * (h - 50)} y2={18 + f * (h - 50)} stroke="#eae6de" strokeDasharray="3 3" strokeWidth="1" />
      ))}
      <path d={area} fill="url(#stitchEquityGrad)" />
      <path d={path} fill="none" stroke="#4a7c59" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="5.5" fill="#4a7c59" stroke="#fff" strokeWidth="2.5" />
      <text fill="#74796e" fontSize="11" x="8" y={20 + 0.25 * (h - 50)}>{formatMoney(max, currency, true)}</text>
      <text fill="#74796e" fontSize="11" x="8" y={18 + 0.75 * (h - 50)}>{formatMoney(min, currency, true)}</text>
    </svg>
  );
}

/**
 * Money formatting — delegates to the canonical utilities in
 * `@pfaas/platform-core` (finding #2). Non-compact = exact amounts
 * (2 decimals); compact = chart-axis labels only (rule 3 in the
 * financial-format rules doc).
 */
function formatMoney(v: number, currency = "USD", compact = false) {
  return compact ? formatCompactCurrencyValue(v, currency) : formatCurrencyValue(v, currency);
}

/** Signed P&L — canonical "+" / "−" prefix (finding #7). */
function formatSignedMoney(v: number, currency = "USD") {
  return formatSignedCurrencyValue(v, currency);
}

function statusTone(s: string): StitchTone {
  switch (s) {
    case "active": return "positive";
    case "breached": return "negative";
    case "review": return "warning";
    case "pending": return "info";
    default: return "muted";
  }
}

/* ═══════════════════════════════════════════════════════════════ */
/* Traders (view-id: trading-traders)                               */
/* ═══════════════════════════════════════════════════════════════ */

/** CSV columns shared by "Export CSV" and "Export Selected" (R2-W3-05). */
const TRADER_EXPORT_COLUMNS: ExportColumn<Trader>[] = [
  { key: "name", header: "Name", value: (t) => t.name },
  { key: "email", header: "Email", value: (t) => t.email },
  { key: "country", header: "Country", value: (t) => t.country },
  { key: "status", header: "Status", value: (t) => effectiveTraderStatus(t) },
  { key: "challengePhase", header: "Phase", value: (t) => t.challengePhase ?? "none" },
  { key: "trades", header: "Trades", value: (t) => t.trades },
  { key: "winRate", header: "Win %", value: (t) => t.winRate },
  { key: "equity", header: "Equity", value: (t) => t.equity },
  { key: "totalPnl", header: "Total P&L", value: (t) => t.totalPnl },
];

export function TradersStitchPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  useTenantMigrations();
  // Row click → trader profile opens as an overlay sheet over the
  // directory (inspect-and-act without losing scroll/filters).
  const { openPanel } = useDetailOverlay();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const baseTraders = getTenantTraders(tid);
  const [addedTraders, setAddedTraders] = React.useState<Trader[]>([]);
  const traders = React.useMemo(() => [...addedTraders, ...baseTraders], [addedTraders, baseTraders]);
  const currency = runtime.tenant?.currency ?? "USD";
  // Session status overrides (suspend / reactivate) render everywhere.
  useTraderStatusVersion();

  const [statusFilter, setStatusFilter] = React.useState("all");
  const [phaseFilter, setPhaseFilter] = React.useState("all");
  const [countryFilter, setCountryFilter] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [addOpen, setAddOpen] = React.useState(false);
  const [suspendTarget, setSuspendTarget] = React.useState<Trader | null>(null);
  const [reactivateTarget, setReactivateTarget] = React.useState<Trader | null>(null);
  const [resetTarget, setResetTarget] = React.useState<Trader | null>(null);
  const [messageTarget, setMessageTarget] = React.useState<Trader | null>(null);
  const [impersonateTarget, setImpersonateTarget] = React.useState<Trader | null>(null);
  const [bulkSuspendOpen, setBulkSuspendOpen] = React.useState(false);
  const [bulkEmailOpen, setBulkEmailOpen] = React.useState(false);
  const [bulkEmailSubject, setBulkEmailSubject] = React.useState("");
  const [bulkEmailBody, setBulkEmailBody] = React.useState("");
  const [columnsOpen, setColumnsOpen] = React.useState(false);
  const [exportDrawerOpen, setExportDrawerOpen] = React.useState(false);
  const [exportDefaultScope, setExportDefaultScope] = React.useState<ExportScopeId>("filtered");
  const [visibleCols, setVisibleCols] = React.useState<Set<string>>(
    () => new Set(["country", "status", "phase", "trades", "winRate", "equity", "totalPnl"]),
  );
  const toggleCol = (col: string) =>
    setVisibleCols((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col);
      else next.add(col);
      return next;
    });

  const countries = React.useMemo(() => Array.from(new Set(traders.map((t) => t.country))).sort(), [traders]);
  // Status list derives from effective statuses so a session suspend shows
  // up as a filter option immediately.
  const statuses = React.useMemo(
    () => Array.from(new Set(traders.map((t) => effectiveTraderStatus(t)))).sort(),
    [traders],
  );

  const filtered = React.useMemo(
    () =>
      traders.filter((t) => {
        if (statusFilter !== "all" && effectiveTraderStatus(t) !== statusFilter) return false;
        if (phaseFilter !== "all" && (t.challengePhase ?? "none") !== phaseFilter) return false;
        if (countryFilter !== "all" && t.country !== countryFilter) return false;
        if (query && !(`${t.name} ${t.email}`.toLowerCase().includes(query.toLowerCase()))) return false;
        return true;
      }),
    [traders, statusFilter, phaseFilter, countryFilter, query],
  );

  const handleExportAll = () => {
    setExportDefaultScope("filtered");
    setExportDrawerOpen(true);
  };

  /* ── Selection + saved views (R2-W3-05) ─────────────────────────────
   * Selection is shared state (useRowSelection): persisted under
   * `pfaas:selection:trading-traders`, pruned to the filtered rows, no
   * per-page toggle code. Saved views persist the four filter controls. */
  const filteredIds = filtered.map((t) => t.id);
  const selection = useRowSelection("trading-traders", filteredIds);
  const { views, saveView, deleteView } = useSavedViews("trading-traders", user?.id ?? "anon");
  const traderFilters = { status: statusFilter, phase: phaseFilter, country: countryFilter, q: query };
  const applyTraderFilters = (f: Record<string, string>) => {
    setStatusFilter(f.status ?? "all");
    setPhaseFilter(f.phase ?? "all");
    setCountryFilter(f.country ?? "all");
    setQuery(f.q ?? "");
  };

  const selectedTraders = React.useMemo(
    () => filtered.filter((t) => selection.isSelected(t.id)),
    [filtered, selection],
  );

  const exportSelected = () => {
    setExportDefaultScope("selected");
    setExportDrawerOpen(true);
  };

  const activeFilterSummary = React.useMemo(() => {
    const parts: string[] = [];
    if (statusFilter !== "all") parts.push(`status=${statusFilter}`);
    if (phaseFilter !== "all") parts.push(`phase=${phaseFilter}`);
    if (countryFilter !== "all") parts.push(`country=${countryFilter}`);
    if (query.trim()) parts.push(`q="${query.trim()}"`);
    return parts.length > 0 ? parts.join(", ") : "All rows";
  }, [statusFilter, phaseFilter, countryFilter, query]);

  const savedExportSegments = React.useMemo(
    () =>
      views.map((v) => {
        const matched = traders.filter((t) => {
          if (v.filters.status && v.filters.status !== "all" && effectiveTraderStatus(t) !== v.filters.status) return false;
          if (v.filters.phase && v.filters.phase !== "all" && (t.challengePhase ?? "none") !== v.filters.phase) return false;
          if (v.filters.country && v.filters.country !== "all" && t.country !== v.filters.country) return false;
          if (v.filters.q && !`${t.name} ${t.email}`.toLowerCase().includes(v.filters.q.toLowerCase())) return false;
          return true;
        });
        return { id: `saved-${v.id}`, name: `Saved View: ${v.name}`, count: matched.length, traders: matched };
      }),
    [views, traders],
  );

  const activeCount =
    (statusFilter !== "all" ? 1 : 0) + (phaseFilter !== "all" ? 1 : 0) + (countryFilter !== "all" ? 1 : 0);

  const caps = getTradingRoleCapabilities(runtime.user);
  const canBulkAct = caps.canMessageTraders || caps.canExportTraders || caps.canManageTraders;

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="badge"
        title={plural(term("trader"))}
        subtitle={`${traders.length.toLocaleString()} ${plural(term("trader")).toLowerCase()} at ${tenant.branding.name}.`}
        actions={
          <>
            {caps.canImportTraders ? (
              <StitchButton
                variant="surface"
                icon="upload_file"
                className="whitespace-nowrap"
                onClick={() => navigate("tenant-migration-center")}
              >
                Import {plural(term("trader"))}
              </StitchButton>
            ) : null}
            {caps.canExportTraders ? (
              <StitchButton variant="surface" icon="download" className="whitespace-nowrap" onClick={handleExportAll}>
                Export
              </StitchButton>
            ) : null}
            <div className="relative">
              <StitchButton variant="surface" icon="view_column" className="whitespace-nowrap" onClick={() => setColumnsOpen((o) => !o)}>
                Columns
              </StitchButton>
              {columnsOpen ? (
                <div className="absolute end-0 top-10 z-40 w-44 rounded-xl bg-card p-2 shadow-xl ring-1 ring-border">
                  <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">Visible Columns</p>
                  {[
                    ["country", "Country"],
                    ["status", "Status"],
                    ["phase", "Phase"],
                    ["trades", "Trades"],
                    ["winRate", "Win %"],
                    ["equity", "Equity"],
                    ["totalPnl", "Total P&L"],
                  ].map(([id, label]) => (
                    <label key={id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-muted/60">
                      <Checkbox checked={visibleCols.has(id)} onCheckedChange={() => toggleCol(id)} className="border-border/40" />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
            {caps.canManageTraders ? (
              <StitchButton variant="primary" icon="person_add" className="whitespace-nowrap" onClick={() => setAddOpen(true)}>
                Add {term("trader")}
              </StitchButton>
            ) : null}
          </>
        }
      />

      {/* Saved views (R2-W3-05) */}
      <SavedViewsBar
        views={views}
        currentFilters={traderFilters}
        onApply={(v) => applyTraderFilters(v.filters)}
        onSave={(name, filters) => {
          saveView(name, filters);
          toast({
            title: "View saved",
            description: `“${name}” has been saved to your view presets.`,
          });
        }}
        onDelete={deleteView}
      />

      {/* Filter bar */}
      <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <StitchNativeSelect
            value={statusFilter}
            onChange={setStatusFilter}
            options={[{ value: "all", label: "All statuses" }, ...statuses.map((s) => ({ value: s, label: s }))]}
          />
          <StitchNativeSelect
            value={phaseFilter}
            onChange={setPhaseFilter}
            options={[{ value: "all", label: "All phases" }, ...Array.from(new Set(traders.map((t) => t.challengePhase ?? "none"))).map((s) => ({ value: s, label: s }))]}
          />
          <StitchNativeSelect
            value={countryFilter}
            onChange={setCountryFilter}
            options={[{ value: "all", label: "All countries" }, ...countries.map((c) => ({ value: c, label: c }))]}
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or email…"
            className="h-8 w-44 rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-primary"
          />
          {activeCount > 0 || query ? (
            <StitchButton
              variant="ghost"
              icon="restart_alt"
              onClick={() => { setStatusFilter("all"); setPhaseFilter("all"); setCountryFilter("all"); setQuery(""); }}
            >
              Clear all
            </StitchButton>
          ) : null}
        </div>
        <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
          {filtered.length} of {traders.length} shown
        </span>
      </div>

      {/* Bulk actions — strictly scoped to operator permissions */}
      {canBulkAct ? (
        <BulkActionsBar count={selection.count} total={filtered.length} onClear={selection.clear}>
          {caps.canMessageTraders ? (
            <StitchButton variant="surface" icon="mail" className="whitespace-nowrap" onClick={() => setBulkEmailOpen(true)}>
              Email Selected
            </StitchButton>
          ) : null}
          {caps.canExportTraders ? (
            <StitchButton variant="surface" icon="download" className="whitespace-nowrap" onClick={exportSelected}>
              Export Selected
            </StitchButton>
          ) : null}
          {caps.canManageTraders ? (
            <StitchButton variant="destructive" icon="pause_circle" className="whitespace-nowrap" onClick={() => setBulkSuspendOpen(true)}>
              Suspend Selected
            </StitchButton>
          ) : null}
        </BulkActionsBar>
      ) : null}

      {/* Table */}
      <StitchCard className="p-0">
        {filtered.length === 0 ? (
          <StitchEmpty
            icon={traders.length === 0 ? "group_off" : "filter_alt_off"}
            title={traders.length === 0 ? `No ${plural(term("trader")).toLowerCase()} yet` : "No results match your filters"}
            body={
              traders.length === 0
                ? `When ${plural(term("trader")).toLowerCase()} join ${tenant.branding.name}, they will appear here with status, phase and performance.`
                : "Try clearing a filter or adjusting your search to see more results."
            }
            action={
              caps.canImportTraders || caps.canManageTraders ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {caps.canImportTraders ? (
                    <StitchButton variant="surface" icon="upload_file" onClick={() => navigate("tenant-migration-center")}>
                      Import {plural(term("trader"))}
                    </StitchButton>
                  ) : null}
                  {caps.canManageTraders ? (
                    <StitchButton variant="primary" onClick={() => setAddOpen(true)}>
                      Add {term("trader")}
                    </StitchButton>
                  ) : null}
                </div>
              ) : undefined
            }
          />
        ) : (
          <StitchTable
            keyOf={(t) => t.id}
            onRowClick={(t) => openPanel("trader-detail", { id: t.id })}
            rows={filtered}
            pageSize={10}
            columns={[
              ...(canBulkAct
                ? [
                    {
                      header: (
                        <Checkbox
                          aria-label="Select all traders"
                          checked={selection.isAllSelected(filteredIds)}
                          onCheckedChange={() => selection.toggleAll(filteredIds)}
                          className="border-border/40"
                          onClick={(e: React.MouseEvent) => e.stopPropagation()}
                        />
                      ),
                      cell: (t: Trader) => (
                        <Checkbox
                          aria-label={`Select ${t.name}`}
                          checked={selection.isSelected(t.id)}
                          onCheckedChange={() => selection.toggle(t.id)}
                          className="border-border/40"
                          onClick={(e: React.MouseEvent) => e.stopPropagation()}
                        />
                      ),
                      className: "w-10",
                    },
                  ]
                : []),
              {
                header: term("trader"),
                cell: (t) => (
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
                      {t.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{t.name}</p>
                      <p className="truncate text-[10px] text-muted-foreground">{t.email}</p>
                    </div>
                  </div>
                ),
              },
              ...(visibleCols.has("country") ? [{ header: "Country", cell: (t: Trader) => <span className="text-xs font-medium text-muted-foreground">{t.country}</span> }] : []),
              ...(visibleCols.has("status") ? [{ header: "Status", cell: (t: Trader) => <StitchStateBadge state={effectiveTraderStatus(t)} tone={statusTone(effectiveTraderStatus(t))} meaning={`${effectiveTraderStatus(t)} trader`} /> }] : []),
              ...(visibleCols.has("phase") ? [{ header: "Phase", cell: (t: Trader) => <span className="text-xs font-medium capitalize text-muted-foreground">{(t.challengePhase ?? "none").replace("-", " ")}</span> }] : []),
              ...(visibleCols.has("trades") ? [{ header: "Trades", cell: (t: Trader) => <span className="tabular-nums">{t.trades}</span>, numeric: true }] : []),
              ...(visibleCols.has("winRate") ? [{ header: "Win %", cell: (t: Trader) => <span className="tabular-nums">{t.winRate}%</span>, numeric: true }] : []),
              ...(visibleCols.has("equity") ? [{ header: "Equity", cell: (t: Trader) => <span className="tabular-nums">{formatMoney(t.equity, currency)}</span>, numeric: true }] : []),
              ...(visibleCols.has("totalPnl") ? [{
                header: "Total P&L",
                cell: (t: Trader) => (
                  <span className={cn("font-semibold tabular-nums", t.totalPnl >= 0 ? "text-primary" : "text-destructive")}>
                    {t.totalPnl >= 0 ? "+" : ""}
                    {formatMoney(t.totalPnl, currency)}
                  </span>
                ),
                numeric: true,
              }] : []),
              {
                header: "",
                cell: (t) => (
                  <TraderRowMenu
                    trader={t}
                    canManage={caps.canManageTraders}
                    canMessage={caps.canMessageTraders}
                    canImpersonate={caps.canImpersonateTrader}
                    onSuspend={() => setSuspendTarget(t)}
                    onReactivate={() => setReactivateTarget(t)}
                    onReset={() => setResetTarget(t)}
                    onMessage={() => setMessageTarget(t)}
                    onImpersonate={() => setImpersonateTarget(t)}
                  />
                ),
                className: "w-10",
              },
            ]}
          />
        )}
      </StitchCard>

      {/* ── Sheets & dialogs (wired state screens) ── */}
      <TraderExportDrawer
        open={exportDrawerOpen}
        onOpenChange={setExportDrawerOpen}
        allTraders={traders}
        filteredTraders={filtered}
        selectedTraders={selectedTraders}
        visibleDirectoryCols={visibleCols}
        defaultScope={exportDefaultScope}
        activeFilterSummary={activeFilterSummary}
        savedSegments={savedExportSegments}
        sourceLabel="Traders Directory"
      />
      <AddTraderSheet
        open={addOpen}
        onOpenChange={setAddOpen}
        termLabel={term("trader")}
        onCreate={(newTrader) => {
          setAddedTraders((prev) => [{ ...newTrader, tenantId: tid }, ...prev]);
          recordAudit({ action: "trader.create", entity: "trader", entityId: newTrader.id, summary: `Created ${newTrader.name} (${newTrader.email})`, module: "trading" });
        }}
      />
      <StitchConfirm
        open={!!suspendTarget}
        onOpenChange={(o) => !o && setSuspendTarget(null)}
        icon="pause_circle"
        title={`Suspend ${suspendTarget?.name ?? "trader"}?`}
        body="All trading will halt immediately. Open positions will remain open. This is reversible from the trader profile."
        confirmLabel="Suspend Trader"
        onConfirm={() => {
          if (suspendTarget) applyTraderStatus(suspendTarget.id, "suspended");
          toast({ title: "Trader suspended", description: `${suspendTarget?.name} can no longer trade.` });
        }}
      />
      {/* PRD POST /traders/:id/reactivate — restore a suspended/breached trader. */}
      <StitchConfirm
        open={!!reactivateTarget}
        onOpenChange={(o) => !o && setReactivateTarget(null)}
        icon="play_circle"
        title={`Reactivate ${reactivateTarget?.name ?? "trader"}?`}
        body="Trading access will be restored immediately. Any previously breached accounts remain in their current state. This action is logged."
        confirmLabel="Reactivate Trader"
        destructive={false}
        onConfirm={() => {
          if (reactivateTarget) applyTraderStatus(reactivateTarget.id, "active");
          toast({ title: "Trader reactivated", description: `${reactivateTarget?.name} can trade again.` });
        }}
      />
      <StitchConfirm
        open={!!resetTarget}
        onOpenChange={(o) => !o && setResetTarget(null)}
        icon="lock_reset"
        title="Reset password?"
        body={`A new temporary password will be emailed to ${resetTarget?.email ?? "the trader"}. The previous password stops working immediately.`}
        confirmLabel="Send Reset Email"
        destructive={false}
        onConfirm={() => toast({ title: "Reset email sent", description: resetTarget?.email })}
      />
      <MessageTraderSheet target={messageTarget} onClose={() => setMessageTarget(null)} />
      <ImpersonateDialog target={impersonateTarget} onClose={() => setImpersonateTarget(null)} />
      <StitchConfirm
        open={bulkSuspendOpen}
        onOpenChange={setBulkSuspendOpen}
        icon="pause_circle"
        title={`Suspend ${selection.count} traders?`}
        body="All selected traders will be suspended immediately. Open positions remain. Each action is logged in the audit trail."
        confirmLabel="Suspend Traders"
        onConfirm={() => {
          selection.selectedIds.forEach((id) => applyTraderStatus(id, "suspended"));
          toast({
            title: "Traders suspended",
            description: `${selection.count} trader accounts suspended and logged in the audit trail.`,
          });
          selection.clear();
        }}
      />
      <StitchSheet
        open={bulkEmailOpen}
        onOpenChange={setBulkEmailOpen}
        icon="mail"
        title={`Email ${selection.count} selected traders`}
        description="Delivered to selected traders' registered email addresses and portal inbox."
        footer={
          <>
            <StitchButton variant="surface" onClick={() => setBulkEmailOpen(false)}>Cancel</StitchButton>
            <StitchButton
              variant="primary"
              icon="send"
              disabled={!bulkEmailSubject.trim() || !bulkEmailBody.trim()}
              onClick={() => {
                recordAudit({
                  action: "trader.bulk_email",
                  entity: "trader",
                  entityId: `bulk-${selection.count}`,
                  summary: `Sent bulk email "${bulkEmailSubject.trim()}" to ${selection.count} traders.`,
                  module: "trading",
                });
                toast({ title: "Bulk email sent", description: `Delivered to ${selection.count} selected traders.` });
                setBulkEmailSubject("");
                setBulkEmailBody("");
                setBulkEmailOpen(false);
                selection.clear();
              }}
            >
              Send to {selection.count}
            </StitchButton>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Subject"><Input className="stitch-input" value={bulkEmailSubject} onChange={(e) => setBulkEmailSubject(e.target.value)} placeholder="Important account update…" /></Field>
          <Field label="Message"><Textarea className="stitch-input min-h-28" value={bulkEmailBody} onChange={(e) => setBulkEmailBody(e.target.value)} placeholder="Write your message to selected traders…" /></Field>
        </div>
      </StitchSheet>
    </div>
  );
}

/* Per-row kebab menu (traders_directory) */
function TraderRowMenu({
  trader,
  canManage,
  canMessage,
  canImpersonate,
  onSuspend,
  onReactivate,
  onReset,
  onMessage,
  onImpersonate,
}: {
  trader: Trader;
  canManage: boolean;
  canMessage: boolean;
  canImpersonate: boolean;
  onSuspend: () => void;
  onReactivate: () => void;
  onReset: () => void;
  onMessage: () => void;
  onImpersonate: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const { openPanel } = useDetailOverlay();
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const status = effectiveTraderStatus(trader);
  const suspended = status === "suspended" || status === "breached";
  const items: { label: string; icon: string; action: () => void; danger?: boolean }[] = [
    { label: "View Profile", icon: "person", action: () => openPanel("trader-detail", { id: trader.id }) },
    { label: "Open in New Tab", icon: "open_in_new", action: () => openViewInNewTab("trader-detail", { id: trader.id }) },
    ...(canManage
      ? [
          { label: "Edit Trader", icon: "edit", action: () => openPanel("trader-detail", { id: trader.id }) },
          { label: "Reset Password", icon: "lock_reset", action: onReset },
        ]
      : []),
    ...(canMessage ? [{ label: "Message Trader", icon: "mail", action: onMessage }] : []),
    ...(canImpersonate ? [{ label: "View as Trader", icon: "swap_horiz", action: onImpersonate, danger: true }] : []),
    ...(canManage
      ? [
          suspended
            ? { label: "Reactivate", icon: "play_circle", action: onReactivate }
            : { label: "Suspend", icon: "pause_circle", action: onSuspend, danger: true },
        ]
      : []),
  ];
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={`Actions for ${trader.name}`}
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
      >
        <PortalIconSafe />
      </button>
      {open ? (
        <div className="absolute end-0 top-9 z-40 w-48 overflow-hidden rounded-xl bg-card py-1 shadow-xl ring-1 ring-border">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              onClick={() => { setOpen(false); it.action(); }}
              className={cn(
                "flex w-full items-center gap-2.5 px-3 py-2 text-start text-xs font-medium transition-colors hover:bg-muted/60",
                it.danger ? "text-destructive" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <PortalIconSafe name={it.icon} />
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* Local icon helpers (avoid circular import weight in menus) */
function PortalIconSafe({ name = "more_vert" }: { name?: string }) {
  return <span aria-hidden className="ms-icon text-[18px] leading-none">{name}</span>;
}

function StitchNativeSelect({ value, onChange, options, width }: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  width?: string;
}) {
  const EMPTY_SENTINEL = "__empty__";
  const normalizedValue = value === "" ? EMPTY_SENTINEL : value;
  return (
    <Select
      value={normalizedValue}
      onValueChange={(next) => onChange(next === EMPTY_SENTINEL ? "" : next)}
    >
      <SelectTrigger
        className={cn(
          "h-8 rounded-lg bg-card px-2.5 text-xs font-medium text-foreground shadow-sm",
          width ?? "w-36",
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => {
          const itemVal = o.value === "" ? EMPTY_SENTINEL : o.value;
          return (
            <SelectItem key={itemVal} value={itemVal}>
              {o.label}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

/* Add Trader sheet (traders_directory add flow) */
function AddTraderSheet({ open, onOpenChange, termLabel, onCreate }: { open: boolean; onOpenChange: (o: boolean) => void; termLabel: string; onCreate: (t: Trader) => void }) {
  const [welcome, setWelcome] = React.useState(true);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [country, setCountry] = React.useState("US");
  const [phase, setPhase] = React.useState<"phase-1" | "phase-2" | "funded">("phase-1");
  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      icon="person_add"
      title={`Add ${termLabel}`}
      description="Creates the trader and optionally sends a welcome email"
      footer={
        <>
          <StitchButton variant="surface" onClick={() => onOpenChange(false)}>Cancel</StitchButton>
          <StitchButton
            variant="primary"
            disabled={!name.trim() || !email.trim()}
            onClick={() => {
              onCreate({
                id: `tr-${Date.now().toString(36)}`,
                tenantId: "platform",
                name: name.trim(),
                email: email.trim(),
                country,
                status: "active",
                challengePhase: phase,
                accountBalance: 100000,
                equity: 100000,
                totalPnl: 0,
                trades: 0,
                winRate: 0,
                joinedAt: new Date().toISOString().slice(0, 10),
              });
              onOpenChange(false);
              setName("");
              setEmail("");
              toast({ title: "Trader created", description: welcome ? "Added to directory and welcome email sent." : "Added to directory." });
            }}
          >
            Create Trader
          </StitchButton>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Full Name"><Input className="stitch-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Elena Althaus" /></Field>
        <Field label="Email"><Input className="stitch-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="elena@example.com" /></Field>
        <Field label="Country"><StitchNativeSelect value={country} onChange={setCountry} options={[{ value: "US", label: "United States" }, { value: "DE", label: "Germany" }, { value: "GB", label: "United Kingdom" }, { value: "IN", label: "India" }]} width="w-full" /></Field>
        <Field label="Initial Phase"><StitchNativeSelect value={phase} onChange={(v) => setPhase(v as "phase-1" | "phase-2" | "funded")} options={[{ value: "phase-1", label: "Phase 1 — Evaluation" }, { value: "phase-2", label: "Phase 2 — Verification" }, { value: "funded", label: "Funded" }]} width="w-full" /></Field>
        <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
          Send welcome email
          <Switch checked={welcome} onCheckedChange={setWelcome} />
        </label>
      </div>
    </StitchSheet>
  );
}

/* Message Trader sheet */
function MessageTraderSheet({ target, onClose }: { target: Trader | null; onClose: () => void }) {
  const [compliance, setCompliance] = React.useState(false);
  const [subject, setSubject] = React.useState("");
  const [body, setBody] = React.useState("");
  return (
    <StitchSheet
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      icon="mail"
      title={`Message ${target?.name ?? ""}`}
      description="The message is delivered to the trader's portal inbox and email"
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>Cancel</StitchButton>
          <StitchButton
            variant="primary"
            icon="send"
            disabled={!subject.trim() || !body.trim()}
            onClick={() => {
              if (target) {
                recordAudit({
                  action: "trader.message.send",
                  entity: "trader",
                  entityId: target.id,
                  summary: `Sent "${subject.trim()}" to ${target.email}${compliance ? " (+compliance CC)" : ""}.`,
                  module: "trading",
                });
              }
              setSubject("");
              setBody("");
              onClose();
              toast({ title: "Message sent", description: compliance ? "Delivered and copied to compliance." : "Delivered to trader inbox." });
            }}
          >
            Send
          </StitchButton>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Subject"><Input className="stitch-input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Regarding your recent payout request…" /></Field>
        <Field label="Body"><Textarea className="stitch-input min-h-28" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
        <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
          Send copy to compliance
          <Switch checked={compliance} onCheckedChange={setCompliance} />
        </label>
      </div>
    </StitchSheet>
  );
}

/* Impersonate alert dialog */
function ImpersonateDialog({ target, onClose }: { target: Trader | null; onClose: () => void }) {
  const { user, navigate } = usePlatform();
  const [ack, setAck] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const allowed = hasPermission(user, "impersonation.start");
  const canBegin = Boolean(allowed && target && ack && reason.trim());

  const openTraderPortal = () => {
    if (!target || !canBegin) return;
    const trimmed = reason.trim();
    startImpersonation(target.name, user?.name ?? "Firm Admin", {
      reason: trimmed,
      durationMinutes: 30,
      traderId: target.id,
      traderEmail: target.email,
    });
    setAck(false);
    setReason("");
    onClose();
    navigate("trader-shadow-view", { id: target.id });
    toast({
      title: "Read-only Trader View opened",
      description: `Inspecting ${target.name} in audited support mode.`,
    });
  };

  return (
    <StitchSheet
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      icon="swap_horiz"
      title={`View-As ${target?.name ?? ""}?`}
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>Cancel</StitchButton>
          <StitchButton
            variant="outline"
            icon="visibility"
            disabled={!canBegin}
            title={
              !allowed
                ? "Requires View-As Trader access"
                : !canBegin
                  ? "Acknowledge audit logging and provide a reason"
                  : "Opens audited read-only Trader View inside the workspace"
            }
            onClick={openTraderPortal}
          >
            Open Read-Only View
          </StitchButton>
          <StitchButton
            variant="primary"
            disabled={!canBegin}
            title={
              !allowed
                ? "Requires View-As Trader access"
                : !canBegin
                  ? "Acknowledge audit logging and provide a reason"
                  : undefined
            }
            onClick={() => {
              if (target && allowed) {
                startImpersonation(target.name, user?.name ?? "Firm Admin", {
                  reason: reason.trim(),
                  durationMinutes: 30,
                  traderId: target.id,
                  traderEmail: target.email,
                });
              }
              setAck(false);
              setReason("");
              onClose();
            }}
          >
            Begin Session
          </StitchButton>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-muted-foreground">
          You will be signed in as <strong className="text-foreground">{target?.name}</strong> for 30 minutes. Every action is recorded under your admin ID.
        </p>
        <Field label="Business Reason (required)"><Input className="stitch-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Inspect trader challenge telemetry" /></Field>
        <label className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
          <Checkbox checked={ack} onCheckedChange={(v) => setAck(v === true)} className="border-border/40" />
          I understand audit logging is enabled
        </label>
      </div>
    </StitchSheet>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold text-foreground">{label}</Label>
      {children}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* Accounts (view-id: trading-accounts)                             */
/* ═══════════════════════════════════════════════════════════════ */

export function AccountsStitchPage() {
  const { runtime, navigate, tenant } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const tid = runtime.tenant?.id ?? "platform";
  const manualAccountsVersion = useManualAccountsVersion();
  const accounts = React.useMemo(() => {
    void manualAccountsVersion;
    return getTenantAccounts(tid);
  }, [tid, manualAccountsVersion]);
  const currency = runtime.tenant?.currency ?? "USD";

  const [statusFilter, setStatusFilter] = React.useState("all");
  const [platformFilter, setPlatformFilter] = React.useState("all");
  const [phaseFilter, setPhaseFilter] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [blockTarget, setBlockTarget] = React.useState<TradingAccount | null>(null);
  const [bulkBlockOpen, setBulkBlockOpen] = React.useState(false);
  const [resetTarget, setResetTarget] = React.useState<TradingAccount | null>(null);
  const [rotateTarget, setRotateTarget] = React.useState<TradingAccount | null>(null);
  const [interveneTarget, setInterveneTarget] = React.useState<TradingAccount | null>(null);

  const filtered = React.useMemo(
    () =>
      accounts.filter((a) => {
        if (statusFilter !== "all" && a.status !== statusFilter) return false;
        if (platformFilter !== "all" && a.platform !== platformFilter) return false;
        if (phaseFilter !== "all" && a.phase !== phaseFilter) return false;
        if (query && !`${a.login} ${a.traderName}`.toLowerCase().includes(query.toLowerCase())) return false;
        return true;
      }),
    [accounts, statusFilter, platformFilter, phaseFilter, query],
  );

  const activeCount = (statusFilter !== "all" ? 1 : 0) + (platformFilter !== "all" ? 1 : 0) + (phaseFilter !== "all" ? 1 : 0);

  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const caps = getTradingRoleCapabilities(runtime.user);
  const canBulkAct = caps.canWriteAccounts || caps.canExportAccounts;

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="account_balance_wallet"
        title="Trader Accounts"
        subtitle={`MT5 / MT4 / DXTrade accounts at ${tenant.branding.name}.`}
        actions={
          <>
            {caps.canExportAccounts ? (
              <StitchButton
                variant="surface"
                icon="download"
                className="whitespace-nowrap"
                onClick={() => exportToCsv(
                  filtered,
                  [
                    { key: "login", header: "Login", value: (a) => a.login },
                    { key: "traderName", header: "Trader", value: (a) => a.traderName },
                    { key: "platform", header: "Platform", value: (a) => a.platform },
                    { key: "type", header: "Type", value: (a) => a.type },
                    { key: "phase", header: "Phase", value: (a) => a.phase },
                    { key: "balance", header: "Balance", value: (a) => a.balance },
                    { key: "equity", header: "Equity", value: (a) => a.equity },
                    { key: "status", header: "Status", value: (a) => a.status },
                  ],
                  `accounts-${Date.now()}.csv`,
                )}
              >
                Export
              </StitchButton>
            ) : null}
            {caps.canWriteAccounts ? (
              <StitchButton variant="primary" icon="add" className="whitespace-nowrap" onClick={() => navigate("trading-add-account")}>
                Add Account
              </StitchButton>
            ) : null}
          </>
        }
      />

      {/* Summary KPI strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StitchKpi label="Total Accounts" value={accounts.length.toLocaleString()} hint={`${accounts.filter((a) => a.platform === "MT5").length} MT5 · ${accounts.filter((a) => a.platform !== "MT5").length} other`} icon="account_balance_wallet" />
        <StitchKpi label="Funded Accounts" value={accounts.filter((a) => a.phase === "funded").length.toLocaleString()} hint="Live profit-split tier" icon="verified" />
        <StitchKpi label="Breached" value={accounts.filter((a) => a.status === "breached").length.toLocaleString()} hint="Locked by risk guardrails" icon="warning" />
        <StitchKpi label="Aggregate Equity" value={formatCompactCurrencyValue(accounts.reduce((s, a) => s + a.equity, 0), currency)} hint="Live broker mark-to-market" icon="trending_up" />
      </section>

      <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <StitchNativeSelect value={statusFilter} onChange={setStatusFilter} options={[{ value: "all", label: "All statuses" }, ...Array.from(new Set(accounts.map((a) => a.status))).map((s) => ({ value: s, label: s }))]} />
          <StitchNativeSelect value={platformFilter} onChange={setPlatformFilter} options={[{ value: "all", label: "All platforms" }, ...Array.from(new Set(accounts.map((a) => a.platform))).map((s) => ({ value: s, label: s }))]} />
          <StitchNativeSelect value={phaseFilter} onChange={setPhaseFilter} options={[{ value: "all", label: "All phases" }, ...Array.from(new Set(accounts.map((a) => a.phase))).map((s) => ({ value: s, label: s }))]} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search login or trader…" className="h-8 w-44 rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-primary" />
          {activeCount > 0 || query ? (
            <StitchButton variant="ghost" icon="restart_alt" onClick={() => { setStatusFilter("all"); setPlatformFilter("all"); setPhaseFilter("all"); setQuery(""); }}>Clear all</StitchButton>
          ) : null}
        </div>
        <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">{filtered.length} of {accounts.length} shown</span>
      </div>

      {canBulkAct && selected.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary/60 px-4 py-2.5 text-xs font-semibold text-primary shadow-sm">
          <span className="tabular-nums">{selected.size} selected</span>
          <div className="flex flex-wrap gap-2">
            {caps.canWriteAccounts ? (
              <StitchButton
                variant="surface"
                icon="sync"
                className="whitespace-nowrap"
                onClick={() => {
                  recordAudit({
                    action: "accounts.bulk_sync",
                    entity: "trading-account",
                    entityId: `${selected.size}-accounts`,
                    summary: `Queued bridge equity & position sync for ${selected.size} account(s).`,
                    module: "trading",
                  });
                  toast({ title: "Bridge sync queued", description: `${selected.size} accounts synced.` });
                  setSelected(new Set());
                }}
              >
                Sync Selected
              </StitchButton>
            ) : null}
            {caps.canExportAccounts ? (
              <StitchButton
                variant="surface"
                icon="download"
                className="whitespace-nowrap"
                onClick={() => exportToCsv(
                  filtered.filter((a) => selected.has(a.id)),
                  [
                    { key: "login", header: "Login", value: (a) => a.login },
                    { key: "traderName", header: "Trader", value: (a) => a.traderName },
                    { key: "platform", header: "Platform", value: (a) => a.platform },
                    { key: "balance", header: "Balance", value: (a) => a.balance },
                    { key: "equity", header: "Equity", value: (a) => a.equity },
                    { key: "status", header: "Status", value: (a) => a.status },
                  ],
                  `accounts-selected-${Date.now()}.csv`,
                )}
              >
                Export Selected
              </StitchButton>
            ) : null}
            {caps.canWriteAccounts ? (
              <StitchButton variant="destructive" icon="block" className="whitespace-nowrap" onClick={() => setBulkBlockOpen(true)}>
                Block Selected
              </StitchButton>
            ) : null}
          </div>
        </div>
      ) : null}

      <StitchCard className="p-0">
        {filtered.length === 0 ? (
          <StitchEmpty
            icon={accounts.length === 0 ? "wallet" : "filter_alt_off"}
            title={accounts.length === 0 ? "No accounts yet" : "No results match your filters"}
            body={accounts.length === 0 ? "Provisioned trading accounts appear here with live balance, equity and bridge state." : "Try clearing a filter or adjusting your search."}
            action={
              caps.canWriteAccounts ? (
                <StitchButton variant="primary" onClick={() => navigate("trading-add-account")}>Add Account</StitchButton>
              ) : undefined
            }
          />
        ) : (
          <StitchTable
            keyOf={(a) => a.id}
            onRowClick={(a) => navigate("account-workspace", { id: a.id })}
            rows={filtered}
            columns={[
              { header: "Login", cell: (a) => <StitchMonoChip>{a.login}</StitchMonoChip> },
              {
                header: "Trader",
                cell: (a) => (
                  <button
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    onClick={(e) => { e.stopPropagation(); openPanel("trader-detail", { id: a.traderId }); }}
                  >
                    {a.traderName}
                    <PortalIconSafe name="arrow_outward" />
                  </button>
                ),
              },
              { header: "Platform", cell: (a) => <span className="text-xs font-medium text-foreground">{a.platform}</span> },
              { header: "Type", cell: (a) => <span className="text-xs capitalize text-muted-foreground">{a.type}</span> },
              { header: "Phase", cell: (a) => <span className="text-xs capitalize text-muted-foreground">{a.phase.replace("-", " ")}</span> },
              { header: "Balance", cell: (a) => <span className="tabular-nums">{formatMoney(a.balance, currency)}</span>, numeric: true },
              { header: "Equity", cell: (a) => <span className="tabular-nums">{formatMoney(a.equity, currency)}</span>, numeric: true },
              { header: "Status", cell: (a) => <StitchStateBadge state={a.status} tone={statusTone(a.status)} /> },
              {
                header: "",
                cell: (a) => (
                  <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                    {caps.canWriteAccounts ? (
                      <StitchButton
                        variant="outline"
                        icon="tune"
                        className="h-7 whitespace-nowrap px-2 text-[11px]"
                        onClick={() => setInterveneTarget(a)}
                      >
                        Intervene
                      </StitchButton>
                    ) : null}
                    <AccountRowMenu
                      account={a}
                      canWriteAccounts={caps.canWriteAccounts}
                      onIntervene={() => setInterveneTarget(a)}
                      onBlock={() => setBlockTarget(a)}
                      onReset={() => setResetTarget(a)}
                      onRotate={() => setRotateTarget(a)}
                    />
                  </div>
                ),
                className: caps.canWriteAccounts ? "w-32" : "w-12",
              },
            ]}
          />
        )}
      </StitchCard>

      {/* ── Wired state screens ── */}
      <BlockAccountDialog target={blockTarget} onClose={() => setBlockTarget(null)} />
      <StitchConfirm
        open={bulkBlockOpen}
        onOpenChange={(o) => !o && setBulkBlockOpen(false)}
        icon="block"
        title={`Block ${selected.size} account${selected.size === 1 ? "" : "s"}?`}
        body={`${selected.size} selected account${selected.size === 1 ? "" : "s"} will lose all trading access immediately. Open positions are handled by your block settings. Every account is written to the audit trail with the reason below.`}
        confirmLabel={`Block ${selected.size} account${selected.size === 1 ? "" : "s"}`}
        requireReason
        onConfirm={(reason) => {
          toast({ title: "Accounts blocked", description: `${selected.size} accounts blocked — ${reason}` });
          setSelected(new Set());
        }}
      />
      <ResetAccountDialog target={resetTarget} onClose={() => setResetTarget(null)} />
      <RotatePasswordSheet
        open={!!rotateTarget}
        onOpenChange={(o) => !o && setRotateTarget(null)}
        title={`Rotate password — ${rotateTarget?.login ?? ""}`}
      />
      <AccountInterventionDrawer
        account={interveneTarget}
        open={!!interveneTarget}
        onOpenChange={(o) => !o && setInterveneTarget(null)}
      />
    </div>
  );
}

function AccountRowMenu({ account, canWriteAccounts, onIntervene, onBlock, onReset, onRotate }: {
  account: TradingAccount;
  canWriteAccounts: boolean;
  onIntervene: () => void;
  onBlock: () => void;
  onReset: () => void;
  onRotate: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const { navigate } = usePlatform();
  const items: { label: string; icon: string; action: () => void; danger?: boolean }[] = [
    ...(canWriteAccounts ? [{ label: "Intervene (Drawer)", icon: "tune", action: onIntervene }] : []),
    { label: "Open Workspace", icon: "open_in_new", action: () => navigate("account-workspace", { id: account.id }) },
    { label: "Account Config", icon: "settings", action: () => navigate("account-configuration", { id: account.id }) },
    ...(canWriteAccounts
      ? [{ label: "Sync Account", icon: "sync", action: () => toast({ title: "Syncing account", description: `Bridge sync for ${account.login} in progress…` }) }]
      : []),
    { label: "View Events", icon: "history", action: () => navigate("account-events") },
    ...(canWriteAccounts
      ? [
          { label: "Rotate Password", icon: "key", action: onRotate },
          { label: "Reset Account", icon: "restart_alt", action: onReset, danger: true },
          { label: "Block Account", icon: "block", action: onBlock, danger: true },
        ]
      : []),
  ];
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label={`Actions for ${account.login}`} onClick={() => setOpen((o) => !o)} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
        <PortalIconSafe />
      </button>
      {open ? (
        <div className="absolute end-0 top-9 z-40 w-48 overflow-hidden rounded-xl bg-card py-1 shadow-xl ring-1 ring-border">
          {items.map((it) => (
            <button key={it.label} type="button" onClick={() => { setOpen(false); it.action(); }} className={cn("flex w-full items-center gap-2.5 px-3 py-2 text-start text-xs font-medium transition-colors hover:bg-muted/60", it.danger ? "text-destructive" : "text-muted-foreground hover:text-foreground")}>
              <PortalIconSafe name={it.icon} />
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* Shared destructive dialogs (used by accounts + workspace + configuration) */

export function BlockAccountDialog({ target, onClose }: { target: { login?: string } | null; onClose: () => void }) {
  const [closePositions, setClosePositions] = React.useState(false);
  return (
    <StitchConfirm
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      icon="block"
      title={`Block ${target?.login ?? "account"}?`}
      body="The account will be immediately blocked and the trader will lose all trading access. This action is logged in the audit trail."
      confirmLabel="Block Account"
      onConfirm={() => toast({ title: "Account blocked", description: target?.login })}
    >
      <label className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
        <Checkbox checked={closePositions} onCheckedChange={(v) => setClosePositions(v === true)} className="border-border/40" />
        Close all open positions at market
      </label>
    </StitchConfirm>
  );
}

export function ResetAccountDialog({ target, onClose }: { target: { login?: string } | null; onClose: () => void }) {
  const [reason, setReason] = React.useState("");
  const [ack, setAck] = React.useState(false);
  return (
    <StitchConfirm
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      icon="restart_alt"
      title={`Reset ${target?.login ?? "account"}?`}
      body="Resetting restores the initial balance and discards all progress (balance, equity, P&L, drawdown). This cannot be undone."
      confirmLabel="Reset Account"
      onConfirm={() => toast({ title: "Account reset", description: target?.login })}
    >
      <div className="space-y-2.5">
        <Field label="Reason (required)"><Textarea className="stitch-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this account being reset?" /></Field>
        <label className="flex items-center gap-2.5 rounded-lg bg-destructive/40 px-3 py-2.5 text-xs font-semibold text-destructive">
          <Checkbox checked={ack} onCheckedChange={(v) => setAck(v === true)} className="border-destructive/40" />
          I acknowledge all progress will be lost
        </label>
      </div>
    </StitchConfirm>
  );
}

export function RotatePasswordSheet({ open, onOpenChange, title }: { open: boolean; onOpenChange: (o: boolean) => void; title: string }) {
  const [sendToTrader, setSendToTrader] = React.useState(true);
  const [pw, setPw] = React.useState("Xk9#mQ2$vL7p");
  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      icon="key"
      title={title}
      description="Generates a new master password and emails it to the trader"
      footer={
        <>
          <StitchButton variant="surface" onClick={() => onOpenChange(false)}>Cancel</StitchButton>
          <StitchButton variant="primary" icon="key" onClick={() => { onOpenChange(false); toast({ title: "Password rotated", description: sendToTrader ? "New credentials emailed to trader." : undefined }); }}>Rotate</StitchButton>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="New Password">
          <div className="flex gap-2">
            <Input className="stitch-input font-mono" value={pw} onChange={(e) => setPw(e.target.value)} />
            <StitchButton variant="surface" icon="casino" onClick={() => setPw(`Xk${Math.random().toString(36).slice(2, 8)}#vL${Math.random().toString(36).slice(2, 5)}`)}>Regen</StitchButton>
          </div>
        </Field>
        <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
          Send to trader
          <Switch checked={sendToTrader} onCheckedChange={setSendToTrader} />
        </label>
        <Field label="Audit Reason (required)"><Textarea className="stitch-input" placeholder="Why are you rotating this password?" /></Field>
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* Open Positions (view-id: trading-positions)                      */
/* ═══════════════════════════════════════════════════════════════ */

function formatPosTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function PositionsStitchPage() {
  const { runtime, navigate, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const basePositions = React.useMemo(() => getTenantPositions(tid), [tid]);
  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);
  const accountById = React.useMemo(() => {
    const map = new Map<string, TradingAccount>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);
  const currency = runtime.tenant?.currency ?? "USD";

  const [sideFilter, setSideFilter] = React.useState("all");
  const [symbolFilter, setSymbolFilter] = React.useState("all");
  const [pnlFilter, setPnlFilter] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [closedIds, setClosedIds] = React.useState<Set<string>>(new Set());
  const [sltpOverrides, setSltpOverrides] = React.useState<Record<string, { sl?: string; tp?: string }>>({});
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [detail, setDetail] = React.useState<Position | null>(null);
  const [closeTarget, setCloseTarget] = React.useState<Position | null>(null);
  const [sltpTarget, setSltpTarget] = React.useState<Position | null>(null);
  const [slInput, setSlInput] = React.useState("");
  const [tpInput, setTpInput] = React.useState("");
  const [sltpReason, setSltpReason] = React.useState("");
  const [bulkCloseOpen, setBulkCloseOpen] = React.useState(false);

  const positions = React.useMemo(
    () => basePositions.filter((p) => !closedIds.has(p.id)),
    [basePositions, closedIds],
  );

  const filtered = React.useMemo(
    () =>
      positions.filter((p) => {
        if (sideFilter !== "all" && p.side !== sideFilter) return false;
        if (symbolFilter !== "all" && p.symbol !== symbolFilter) return false;
        if (pnlFilter === "winning" && p.pnl <= 0) return false;
        if (pnlFilter === "losing" && p.pnl >= 0) return false;
        if (query.trim()) {
          const q = query.toLowerCase();
          const acct = accountById.get(p.accountId);
          const hay = `${p.id} ${p.symbol} ${acct?.login ?? ""} ${acct?.traderName ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }),
    [positions, sideFilter, symbolFilter, pnlFilter, query, accountById],
  );

  const PAGE_SIZE = 20;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = React.useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  const netFloatingPnl = React.useMemo(() => positions.reduce((s, p) => s + p.pnl, 0), [positions]);
  const totalVolume = React.useMemo(() => positions.reduce((s, p) => s + p.volume, 0), [positions]);
  const winningCount = React.useMemo(() => positions.filter((p) => p.pnl > 0).length, [positions]);
  const losingCount = positions.length - winningCount;

  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const caps = getTradingRoleCapabilities(runtime.user);

  const closeSinglePosition = (pos: Position) => {
    setClosedIds((prev) => new Set(prev).add(pos.id));
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(pos.id);
      return next;
    });
    recordAudit({
      action: "position.close_market",
      entity: "position",
      entityId: pos.id,
      summary: `Force-closed ${pos.side.toUpperCase()} ${pos.volume} ${pos.symbol} at ${pos.currentPrice} (P&L ${formatSignedMoney(pos.pnl, currency)}).`,
      module: "trading",
      severity: "warning",
    });
    toast({ title: "Position closed", description: `${pos.symbol} (${pos.volume} lots) closed at market.` });
  };

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="candlestick_chart"
        title="Open Positions"
        subtitle={`${positions.length} positions currently open across ${tenant.branding.name}.`}
        actions={
          <>
            <DemoDataStamp label="Simulated positions" />
            {caps.canExportAccounts ? (
              <StitchButton
                variant="surface"
                icon="download"
                className="whitespace-nowrap"
                onClick={() => {
                  exportToCsv(
                    filtered,
                    [
                      { key: "id", header: "Position ID", value: (p) => p.id },
                      { key: "login", header: "Account Login", value: (p) => accountById.get(p.accountId)?.login ?? p.accountId },
                      { key: "trader", header: "Trader", value: (p) => accountById.get(p.accountId)?.traderName ?? "—" },
                      { key: "symbol", header: "Symbol", value: (p) => p.symbol },
                      { key: "side", header: "Side", value: (p) => p.side },
                      { key: "volume", header: "Volume", value: (p) => p.volume },
                      { key: "entry", header: "Entry", value: (p) => p.entryPrice },
                      { key: "current", header: "Current", value: (p) => p.currentPrice },
                      { key: "pnl", header: "P&L", value: (p) => p.pnl },
                      { key: "openedAt", header: "Opened", value: (p) => formatPosTimestamp(p.openedAt) },
                    ],
                    `open-positions-${Date.now()}.csv`,
                  );
                  recordAudit({
                    action: "positions.export_csv",
                    entity: "position",
                    module: "trading",
                    summary: `Exported ${filtered.length} open position(s) to CSV.`,
                    severity: "info",
                  });
                }}
              >
                Export CSV
              </StitchButton>
            ) : null}
            {caps.canIntervenePositions ? (
              <StitchButton variant="destructive" icon="dangerous" className="whitespace-nowrap" disabled={selected.size === 0} onClick={() => setBulkCloseOpen(true)}>
                Bulk Close Selected{selected.size > 0 ? ` (${selected.size})` : ""}
              </StitchButton>
            ) : null}
          </>
        }
      />

      {/* Summary KPI strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StitchKpi label="Open Positions" value={positions.length.toLocaleString()} hint={`${winningCount} winning · ${losingCount} losing`} icon="candlestick_chart" />
        <StitchKpi label="Total Exposure" value={`${totalVolume.toFixed(2)} lots`} hint={`Across ${new Set(positions.map((p) => p.symbol)).size} active symbols`} icon="layers" />
        <StitchKpi
          label="Net Floating P&L"
          value={
            <span className={cn("tabular-nums", netFloatingPnl >= 0 ? "text-primary" : "text-destructive")}>
              {formatSignedMoney(netFloatingPnl, currency)}
            </span>
          }
          hint="Live unrealized exposure"
          icon="trending_up"
        />
        <StitchKpi
          label="Selected for Action"
          value={selected.size.toLocaleString()}
          hint={selected.size > 0 ? "Ready for bulk market close" : "Select rows to bulk close"}
          icon="checklist"
        />
      </section>

      <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            placeholder="Search login, trader, symbol…"
            className="h-8 w-52 rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-primary"
          />
          <StitchNativeSelect value={sideFilter} onChange={(v) => { setSideFilter(v); setPage(1); }} options={[{ value: "all", label: "All sides" }, { value: "buy", label: "Buy" }, { value: "sell", label: "Sell" }]} />
          <StitchNativeSelect value={symbolFilter} onChange={(v) => { setSymbolFilter(v); setPage(1); }} options={[{ value: "all", label: "All symbols" }, ...Array.from(new Set(positions.map((p) => p.symbol))).map((s) => ({ value: s, label: s }))]} />
          <StitchNativeSelect value={pnlFilter} onChange={(v) => { setPnlFilter(v); setPage(1); }} options={[{ value: "all", label: "Any P&L" }, { value: "winning", label: "Winning" }, { value: "losing", label: "Losing" }]} />
          {sideFilter !== "all" || symbolFilter !== "all" || pnlFilter !== "all" || query ? (
            <StitchButton variant="ghost" icon="restart_alt" onClick={() => { setSideFilter("all"); setSymbolFilter("all"); setPnlFilter("all"); setQuery(""); setPage(1); }}>Clear all</StitchButton>
          ) : null}
        </div>
        <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
          Showing {(safePage - 1) * PAGE_SIZE + (pageRows.length ? 1 : 0)}–{(safePage - 1) * PAGE_SIZE + pageRows.length} of {filtered.length}
        </span>
      </div>

      {caps.canIntervenePositions && selected.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-2.5 text-xs font-semibold text-destructive shadow-sm">
          <span className="tabular-nums">{selected.size} position{selected.size === 1 ? "" : "s"} selected</span>
          <div className="flex items-center gap-2">
            <StitchButton variant="ghost" className="h-7 px-2 text-xs" onClick={() => setSelected(new Set())}>Clear Selection</StitchButton>
            <StitchButton variant="destructive" icon="dangerous" className="h-7 whitespace-nowrap px-2.5" onClick={() => setBulkCloseOpen(true)}>Close Selected</StitchButton>
          </div>
        </div>
      ) : null}

      <StitchCard className="p-0">
        {filtered.length === 0 ? (
          <StitchEmpty
            icon={positions.length === 0 ? "monitoring" : "filter_alt_off"}
            title={positions.length === 0 ? "No open positions" : "No results match your filters"}
            body={positions.length === 0 ? "Live positions across every trader account stream here in real time." : "Try clearing a filter or widening your search."}
          />
        ) : (
          <>
            <StitchTable
              keyOf={(p) => p.id}
              onRowClick={(p) => setDetail(p)}
              rows={pageRows}
              columns={[
                ...(caps.canIntervenePositions
                  ? [
                      {
                        header: (
                          <Checkbox
                            aria-label="Select visible positions"
                            checked={pageRows.length > 0 && pageRows.every((p) => selected.has(p.id))}
                            onCheckedChange={() =>
                              setSelected((prev) => {
                                const allVisibleSelected = pageRows.every((p) => prev.has(p.id));
                                const next = new Set(prev);
                                for (const r of pageRows) {
                                  if (allVisibleSelected) next.delete(r.id);
                                  else next.add(r.id);
                                }
                                return next;
                              })
                            }
                            className="border-muted-foreground/50"
                            onClick={(e: React.MouseEvent) => e.stopPropagation()}
                          />
                        ),
                        cell: (p: Position) => (
                          <Checkbox
                            aria-label={`Select ${p.symbol} position`}
                            checked={selected.has(p.id)}
                            onCheckedChange={() => toggleOne(p.id)}
                            className="border-muted-foreground/50"
                            onClick={(e: React.MouseEvent) => e.stopPropagation()}
                          />
                        ),
                        className: "w-10",
                      },
                    ]
                  : []),
                {
                  header: "Account / Trader",
                  cell: (p) => {
                    const acct = accountById.get(p.accountId);
                    return (
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-foreground">{acct?.login ?? p.accountId}</div>
                        <div className="truncate text-[11px] text-muted-foreground">{acct?.traderName ?? "Assigned account"}</div>
                      </div>
                    );
                  },
                },
                { header: "Symbol", cell: (p) => <StitchMonoChip>{p.symbol}</StitchMonoChip> },
                {
                  header: "Side",
                  cell: (p) => (
                    <span role="img" aria-label={`Position side: ${p.side}`} className={cn("inline-flex items-center gap-1 font-bold", p.side === "buy" ? "text-primary" : "text-destructive")}>
                      <PortalIconSafe name={p.side === "buy" ? "north_east" : "south_west"} />
                      {p.side === "buy" ? "Buy" : "Sell"}
                    </span>
                  ),
                },
                { header: "Volume", cell: (p) => <span className="tabular-nums">{p.volume}</span>, numeric: true },
                { header: "Entry", cell: (p) => <span className="tabular-nums">{p.entryPrice}</span>, numeric: true },
                { header: "Current", cell: (p) => <span className="tabular-nums">{p.currentPrice}</span>, numeric: true },
                {
                  header: "P&L",
                  cell: (p) => (
                    <span role="img" aria-label={`Profit and loss: ${p.pnl >= 0 ? "profit" : "loss"} of ${formatMoney(Math.abs(p.pnl), currency)}`} className={cn("font-bold tabular-nums", p.pnl >= 0 ? "text-primary" : "text-destructive")}>
                      {p.pnl >= 0 ? "+" : ""}
                      {formatMoney(p.pnl, currency)}
                    </span>
                  ),
                  numeric: true,
                },
                { header: "Opened", cell: (p) => <span className="whitespace-nowrap text-xs tabular-nums">{formatPosTimestamp(p.openedAt)}</span>, className: "text-muted-foreground" },
                {
                  header: "",
                  cell: (p) => (
                    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                      {caps.canIntervenePositions ? (
                        <StitchButton variant="outline" className="h-7 whitespace-nowrap border-destructive/30 px-2.5 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setCloseTarget(p)}>
                          Close
                        </StitchButton>
                      ) : null}
                      <RowIconMenu
                        items={[
                          { label: "Inspect Live", icon: "monitoring", action: () => navigate("position-detail-live", { id: p.id }) },
                          ...(caps.canIntervenePositions
                            ? [{ label: "Modify SL/TP", icon: "tune", action: () => { setSltpTarget(p); setSlInput(sltpOverrides[p.id]?.sl ?? ""); setTpInput(sltpOverrides[p.id]?.tp ?? ""); setSltpReason(""); } }]
                            : []),
                          { label: "View Account", icon: "open_in_new", action: () => navigate("account-workspace", { id: p.accountId }) },
                        ]}
                      />
                    </div>
                  ),
                  className: caps.canIntervenePositions ? "w-36" : "w-12",
                },
              ]}
            />
            {totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
                <span className="tabular-nums">Page {safePage} of {totalPages}</span>
                <div className="flex items-center gap-2">
                  <StitchButton variant="surface" className="h-7 px-2.5 text-xs" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</StitchButton>
                  <StitchButton variant="surface" className="h-7 px-2.5 text-xs" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</StitchButton>
                </div>
              </div>
            ) : null}
          </>
        )}
      </StitchCard>

      {/* ── Wired state screens ── */}
      <StitchSheet
        open={!!detail}
        onOpenChange={(o) => !o && setDetail(null)}
        title={`Position ${detail?.symbol ?? ""}`}
        description={detail ? `${detail.side.toUpperCase()} · ${detail.volume} lots · opened ${formatPosTimestamp(detail.openedAt)}` : ""}
        icon="monitoring"
        wide
        footer={
          <>
            {caps.canNotifyTraderFromPosition ? (
              <StitchButton variant="surface" icon="mail" onClick={() => { if (detail) { recordAudit({ action: "position.notify_trader", entity: "position", entityId: detail.id, summary: `Notified trader on ${detail.symbol} (${detail.volume} lots).`, module: "trading" }); toast({ title: "Trader notified", description: `Margin & position alert sent for ${detail.symbol}.` }); } }}>Notify Trader</StitchButton>
            ) : null}
            <StitchButton variant="surface" icon="open_in_new" onClick={() => { const aid = detail?.accountId; setDetail(null); navigate("account-workspace", aid ? { id: aid } : undefined); }}>Open Account</StitchButton>
            {caps.canIntervenePositions ? (
              <StitchButton variant="destructive" icon="dangerous" onClick={() => { setCloseTarget(detail); setDetail(null); }}>Close at Market</StitchButton>
            ) : null}
          </>
        }
      >
        {detail ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <StitchDetailRow label="UID" value={detail.id} />
            <StitchDetailRow label="Account" value={accountById.get(detail.accountId)?.login ?? detail.accountId} />
            <StitchDetailRow label="Trader" value={accountById.get(detail.accountId)?.traderName ?? "—"} />
            <StitchDetailRow label="Side" value={<span className={detail.side === "buy" ? "text-primary" : "text-destructive"}>{detail.side}</span>} />
            <StitchDetailRow label="Volume" value={`${detail.volume} lots`} />
            <StitchDetailRow label="Entry" value={detail.entryPrice} />
            <StitchDetailRow label="Current" value={detail.currentPrice} />
            <StitchDetailRow label="P&L" value={<span className={cn("tabular-nums", detail.pnl >= 0 ? "text-primary" : "text-destructive")}>{formatMoney(detail.pnl, currency)}</span>} />
            <StitchDetailRow label="Stop Loss" value={sltpOverrides[detail.id]?.sl || "—"} />
            <StitchDetailRow label="Take Profit" value={sltpOverrides[detail.id]?.tp || "—"} />
          </div>
        ) : null}
      </StitchSheet>

      <StitchConfirm
        open={!!closeTarget}
        onOpenChange={(o) => !o && setCloseTarget(null)}
        icon="dangerous"
        title={`Close ${closeTarget?.side.toUpperCase()} ${closeTarget?.volume} ${closeTarget?.symbol}?`}
        body={`Estimated fill at current market (${closeTarget?.currentPrice ?? "—"}). Slippage may apply. The position cannot be restored after closing.`}
        confirmLabel="Close at Market"
        onConfirm={() => { if (closeTarget) closeSinglePosition(closeTarget); }}
      />

      <StitchConfirm
        open={bulkCloseOpen}
        onOpenChange={setBulkCloseOpen}
        icon="dangerous"
        title={`Close ${selected.size} selected position${selected.size === 1 ? "" : "s"}?`}
        body="Each selected position will be closed at current market. Slippage may apply. Action is irreversible."
        confirmLabel="Close Positions"
        onConfirm={() => {
          const count = selected.size;
          setClosedIds((prev) => {
            const next = new Set(prev);
            for (const id of selected) next.add(id);
            return next;
          });
          recordAudit({
            action: "positions.bulk_close",
            entity: "position",
            module: "trading",
            summary: `Bulk market-closed ${count} open position(s).`,
            severity: "warning",
          });
          toast({ title: "Positions closed", description: `${count} position(s) closed at market.` });
          setSelected(new Set());
        }}
      >
        <label className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
          <Checkbox defaultChecked className="border-muted-foreground/50" />
          Notify each trader by email
        </label>
      </StitchConfirm>

      <StitchSheet
        open={!!sltpTarget}
        onOpenChange={(o) => !o && setSltpTarget(null)}
        icon="tune"
        title={`Modify SL/TP — ${sltpTarget?.symbol ?? ""}`}
        footer={
          <>
            <StitchButton variant="surface" onClick={() => setSltpTarget(null)}>Cancel</StitchButton>
            <StitchButton variant="primary" onClick={() => {
              if (!sltpTarget) return;
              setSltpOverrides((prev) => ({
                ...prev,
                [sltpTarget.id]: { sl: slInput.trim() || undefined, tp: tpInput.trim() || undefined },
              }));
              const parts = [slInput.trim() && `SL ${slInput.trim()}`, tpInput.trim() && `TP ${tpInput.trim()}`].filter(Boolean).join(", ");
              recordAudit({
                action: "position.modify_sltp",
                entity: "position",
                entityId: sltpTarget.id,
                module: "trading",
                summary: `Updated ${sltpTarget.symbol} brackets (${parts || "cleared"})${sltpReason.trim() ? ` — ${sltpReason.trim()}` : ""}.`,
                severity: "info",
              });
              setSltpTarget(null);
              toast({ title: "SL/TP updated", description: parts ? `${sltpTarget.symbol}: ${parts}` : "Brackets cleared." });
            }}>Save</StitchButton>
          </>
        }
      >
        {sltpTarget ? (
          <div className="space-y-3">
            <Field label="Stop Loss"><div className="flex gap-2"><Input className="stitch-input" value={slInput} onChange={(e) => setSlInput(e.target.value)} placeholder="e.g. 1.0840" /><StitchButton variant="surface" onClick={() => setSlInput(String(sltpTarget.currentPrice))}>Use current</StitchButton></div></Field>
            <Field label="Take Profit"><div className="flex gap-2"><Input className="stitch-input" value={tpInput} onChange={(e) => setTpInput(e.target.value)} placeholder="e.g. 1.0920" /><StitchButton variant="surface" onClick={() => setTpInput(String(sltpTarget.currentPrice))}>Use current</StitchButton></div></Field>
            <Field label="Audit Reason"><Textarea className="stitch-input" value={sltpReason} onChange={(e) => setSltpReason(e.target.value)} placeholder="Optional note for the audit trail" /></Field>
          </div>
        ) : null}
      </StitchSheet>
    </div>
  );
}

function RowIconMenu({ items }: { items: { label: string; icon: string; action: () => void }[] }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label="Row actions" onClick={() => setOpen((o) => !o)} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
        <PortalIconSafe />
      </button>
      {open ? (
        <div className="absolute end-0 top-9 z-40 w-44 overflow-hidden rounded-xl bg-card py-1 shadow-xl ring-1 ring-border">
          {items.map((it) => (
            <button key={it.label} type="button" onClick={() => { setOpen(false); it.action(); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-start text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
              <PortalIconSafe name={it.icon} />
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
