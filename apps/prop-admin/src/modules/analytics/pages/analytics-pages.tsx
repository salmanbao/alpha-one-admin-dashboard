"use client";

/**
 * Analytics Module — page components.
 *
 * Five views rendered here:
 *  1. AnalyticsOverviewPage  — KPI strip + multi-currency + 4 trend charts.
 *  2. TraderAnalyticsPage    — Trader leaderboard + win/loss distribution
 *                              + Top-5 equity curves + activity tiers.
 *  3. PerformanceAnalyticsPage — by challenge type / phase / symbol /
 *                              country / hour-of-day breakdowns.
 *  4. RiskAnalyticsPage      — VaR / Expected Shortfall / Max Drawdown /
 *                              Sharpe + drawdown distribution + VaR
 *                              confidence curve + risk-ranked accounts
 *                              + breach-type breakdown.
 *  5. AdvancedAnalyticsPage  — FeatureGuard + cohort retention preview.
 *
 * UX Constitution anchors:
 *  - §8  Density rule   — every chart & KPI justifies its existence.
 *  - §9  KPI rule       — value + context + delta + deltaLabel.
 *  - §19 Explainability — formulas surfaced inline via LabelWithHelp.
 *  - §33 Contextual help — ⓘ on VaR, ES, Sharpe, Profit Factor.
 *  - §70 Analytics UX   — Overview → Trend → Segment → Drill → Entity.
 *
 * Terra palette ONLY — emerald / amber / rose / slate / sky / teal.
 * Deterministic mock via Math.sin / hashStr (no Math.random).
 */

import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import {
  revenueSeries,
  traderGrowthSeries,
  riskDistribution,
  breachTrend,
  getTenantTraders,
  getTenantAccounts,
  getTenantPayouts,
  getTenantBreaches,
  getTenantAffiliates,
  getTenantChallenges,
  hashStr,
  type Trader,
  type Breach,
} from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { formatCurrency, formatCompact, StatusBadge, traderStatusTone } from "@/components/platform/status";
import { AreaSeries, BarSeries, DonutSeries } from "@/components/platform/charts";
import { TERRA } from "@/lib/chart-palette";
import { LabelWithHelp } from "@/components/platform/contextual-help";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  BarChart3,
  TrendingUp,
  Users,
  DollarSign,
  Activity,
  Brain,
  Download,
  Trophy,
  Target,
  Percent,
  Sigma,
  AlertTriangle,
  Flag,
  Crown,
  Award,
  FileText,
  Layers,
  Activity as ActivityIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PermissionGuard, FeatureGuard, PageAsyncBoundary } from "@/components/platform/guards";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { exportToCsv } from "@/lib/platform/export-utils";
import { DetailDisclosure } from "@/components/detail-disclosure";
import { formatConverted, getRateLabel, fxRatesStale, fxRatesAgeDays, CURRENCIES } from "@/lib/platform/currency";
import { Badge } from "@/components/ui/badge";
import { useMemo, useState } from "react";
import { Coins } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

/* ================================================================== */
/* Terra palette — shared (audit finding #3: one palette everywhere)  */
/* ================================================================== */

const tooltipStyle: React.CSSProperties = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  fontSize: 12,
  color: "var(--popover-foreground)",
};

const AXIS_STYLE = { fontSize: 11, fill: "var(--muted-foreground)" } as const;

/* ================================================================== */
/* Local helpers                                                      */
/* ================================================================== */

/** Card wrapper for charts / breakdowns (matches existing analytics style). */
function ChartCard({
  title,
  subtitle,
  children,
  className,
}: {
  title: React.ReactNode;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-lg border bg-card p-4 ${className ?? ""}`}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-foreground">{title}</p>
          {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>
      </div>
      {children}
    </div>
  );
}

/**
 * Explainable metric card — mirrors `MetricCard` (from platform/page) but
 * accepts an optional `help` ReactNode rendered inline next to the label
 * so technical KPIs (VaR, ES, Sharpe, Profit Factor) can show a ⓘ tooltip
 * per UX Constitution §33 without requiring changes to `MetricCard`.
 */
function ExplainableMetricCard({
  label,
  value,
  delta,
  deltaLabel,
  icon: Icon,
  tone = "default",
  help,
}: {
  label: string;
  value: string | number;
  delta?: number;
  deltaLabel?: string;
  icon?: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  tone?: "default" | "positive" | "negative" | "warning";
  help?: React.ReactNode;
}) {
  const toneColor =
    tone === "positive" ? TERRA.emerald : tone === "negative" ? TERRA.rose : tone === "warning" ? TERRA.warning : "var(--brand-primary)";
  const deltaClass = delta === undefined ? "" : delta >= 0 ? "text-emerald-600" : "text-rose-600";
  return (
    <div className="group relative overflow-hidden rounded-lg border bg-card p-4 transition-shadow hover:shadow-sm">
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: toneColor }} />
      <div className="flex items-start justify-between pl-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {help ? <LabelWithHelp help={help}>{label}</LabelWithHelp> : label}
          </p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-foreground tabular-nums">{value}</p>
          {delta !== undefined || deltaLabel ? (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
              {delta !== undefined ? (
                <span className={`inline-flex items-center gap-0.5 font-semibold ${deltaClass}`}>
                  {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}%
                </span>
              ) : null}
              {deltaLabel ? <span className="text-muted-foreground/80">{deltaLabel}</span> : null}
            </div>
          ) : null}
        </div>
        {Icon ? (
          <div className="ml-2 shrink-0 rounded-md bg-muted/50 p-1.5 transition-colors group-hover:bg-muted">
            <Icon className="h-4 w-4 text-muted-foreground" style={{ color: toneColor }} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Convert ISO-2 country code (e.g. "US") to a flag emoji (🇺🇸). */
function countryFlagEmoji(country: string): string {
  if (!country || country.length !== 2) return "🏳️";
  const cc = country.toUpperCase();
  const A = 0x1f1e6;
  const base = "A".charCodeAt(0);
  return String.fromCodePoint(
    A + (cc.charCodeAt(0) - base),
    A + (cc.charCodeAt(1) - base),
  );
}

/**
 * Deterministic profit-factor proxy.
 *
 * Real PF = gross profit / gross loss. The mock only exposes signed PnL,
 * so we synthesize a stable per-trader value in [0.6, 2.6] using the
 * trader's `winRate` (acts as the seed) plus a hashStr jitter so two
 * traders with the same winRate still differ — mirroring real variance
 * in risk-reward ratios.
 */
function deriveProfitFactor(trader: Trader): number {
  const h = hashStr(trader.id);
  const wr = trader.winRate / 100;
  const jitter = ((h % 1000) / 1000 - 0.5) * 0.45; // ±0.225
  const pf = 0.6 + wr * 1.8 + jitter; // baseline 0.6 → up to ~2.65
  return Math.max(0.5, Math.round(pf * 100) / 100);
}

/**
 * Deterministic 30-day PnL for a trader — anchors the leaderboard.
 *
 * Uses the trader's signed totalPnl plus a hashStr-seeded slice so the
 * leaderboard column is stable across reloads and looks distinct from
 * the cumulative equity number.
 */
function derive30dPnl(trader: Trader): number {
  const h = hashStr(trader.id + "30d");
  const slice = 0.25 + ((h % 100) / 100) * 0.4; // 0.25–0.65
  return Math.round(trader.totalPnl * slice);
}

/** Bucket a trader into an activity tier by trade count. */
function activityTier(trades: number): "Low" | "Medium" | "High" | "Power" {
  if (trades < 10) return "Low";
  if (trades < 50) return "Medium";
  if (trades < 100) return "High";
  return "Power";
}

/** Inline grouped bar chart — used for Phase × (Pass% / Avg PnL). */
function GroupedBars({
  data,
  xKey,
  series,
  height = 240,
  formatValue,
  rightSeries,
  rightFormatValue,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  series: { key: string; label: string; color: string }[];
  height?: number;
  formatValue?: (v: number) => string;
  rightSeries?: { key: string; label: string; color: string };
  rightFormatValue?: (v: number) => string;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 16, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey={xKey} tick={AXIS_STYLE} tickLine={false} axisLine={false} minTickGap={8} />
          <YAxis
            yAxisId="left"
            tick={AXIS_STYLE}
            tickLine={false}
            axisLine={false}
            width={48}
            tickFormatter={(v) => (formatValue ? formatValue(Number(v)) : String(v))}
          />
          {rightSeries ? (
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={AXIS_STYLE}
              tickLine={false}
              axisLine={false}
              width={52}
              tickFormatter={(v) => (rightFormatValue ? rightFormatValue(Number(v)) : String(v))}
            />
          ) : null}
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(v: number, name: string) => {
              if (rightSeries && name === rightSeries.label && rightFormatValue) {
                return rightFormatValue(v);
              }
              return formatValue ? formatValue(v) : v;
            }}
            cursor={{ fill: "var(--muted)" }}
          />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
          {series.map((s) => (
            <Bar key={s.key} yAxisId="left" dataKey={s.key} name={s.label} fill={s.color} radius={[3, 3, 0, 0]} />
          ))}
          {rightSeries ? (
            <Bar yAxisId="right" dataKey={rightSeries.key} name={rightSeries.label} fill={rightSeries.color} radius={[3, 3, 0, 0]} />
          ) : null}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Per-bar colored chart — green / amber / rose based on value or row metric. */
function ColoredBars({
  data,
  xKey,
  yKey,
  height = 240,
  formatValue,
  colorFor,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  yKey: string;
  height?: number;
  formatValue?: (v: number) => string;
  colorFor?: (v: number, row: Record<string, string | number>) => string;
}) {
  const defaultColor = (v: number) =>
    v >= 0 ? TERRA.emerald : TERRA.rose;
  const pick = colorFor ?? defaultColor;
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey={xKey} tick={AXIS_STYLE} tickLine={false} axisLine={false} minTickGap={0} interval={2} />
          <YAxis
            tick={AXIS_STYLE}
            tickLine={false}
            axisLine={false}
            width={40}
            tickFormatter={(v) => (formatValue ? formatValue(Number(v)) : String(v))}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(v: number) => (formatValue ? formatValue(v) : v)}
            cursor={{ fill: "var(--muted)" }}
          />
          <Bar dataKey={yKey} radius={[3, 3, 0, 0]}>
            {data.map((d, i) => (
              <Cell key={i} fill={pick(Number(d[yKey]), d)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Multi-line chart — used for Top-N equity curves overlaid on one axis. */
function MultiLineChart({
  data,
  xKey,
  series,
  height = 260,
  formatValue,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  series: { key: string; label: string; color: string }[];
  height?: number;
  formatValue?: (v: number) => string;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey={xKey} tick={AXIS_STYLE} tickLine={false} axisLine={false} minTickGap={20} />
          <YAxis
            tick={AXIS_STYLE}
            tickLine={false}
            axisLine={false}
            width={52}
            tickFormatter={(v) => (formatValue ? formatValue(Number(v)) : String(v))}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(v: number) => (formatValue ? formatValue(v) : v)}
          />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
          {series.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ================================================================== */
/* 1. Analytics Overview (unchanged — out of scope of this task)      */
/* ================================================================== */

export function AnalyticsOverviewPage() {
  const { runtime, tenant, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const tenantCurrency = runtime.tenant?.currency ?? "USD";
  const [displayCurrency, setDisplayCurrency] = useState(tenantCurrency);
  // Finding #10 — revenue resolves through the async mock layer:
  // structural skeleton until loaded, error + retry on failure.
  const { data: revData, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => revenueSeries(tid), { delayMs: 550 }),
    [tid],
  );
  const rev = revData ?? revenueSeries(tid);
  const totalRev = rev.reduce((s, r) => s + r.value, 0);
  const fmt = (v: number) => formatConverted(v, tenantCurrency, displayCurrency);

  return (
    <Page>
      <PageHeader
        title="Analytics"
        description={`Business intelligence across this ${term("trader").toLowerCase()} tenant.`}
        icon={BarChart3}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Multi-currency selector */}
            <div className="flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs">
              <Coins className="h-3.5 w-3.5 text-muted-foreground" />
              <select
                value={displayCurrency}
                onChange={(e) => setDisplayCurrency(e.target.value)}
                className="bg-transparent text-xs font-medium outline-none"
                aria-label="Display currency"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.code} {c.symbol}</option>
                ))}
              </select>
            </div>
            <Button size="sm" variant="outline" onClick={() => navigate("reports")}>
              <FileText className="mr-1 h-4 w-4" /> Reports
            </Button>
            <PermissionGuard permission="analytics.export">
              <Button size="sm" variant="outline" onClick={() => {
                const exportRev = revenueSeries(tid);
                exportToCsv(
                  exportRev,
                  [
                    { key: "date", header: "Date", value: (r) => r.date },
                    { key: "value", header: "Revenue", value: (r) => r.value },
                  ],
                  `analytics-revenue-${new Date().toISOString().slice(0, 10)}.csv`,
                );
              }}>
                <Download className="mr-1 h-4 w-4" /> Export CSV
              </Button>
            </PermissionGuard>
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary loading={loading} error={error} onRetry={retry} hasData={revData !== undefined} loadingLabel="Loading analytics…">
        {/* Exchange rate banner — carries the rate's as-of date and flags
            a stale table so converted amounts aren't read as live values. */}
        {displayCurrency !== tenantCurrency ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs">
            <Coins className="h-3.5 w-3.5 text-primary" />
            <span className="text-muted-foreground">Converting from</span>
            <Badge variant="outline" className="text-[10px]">{tenantCurrency}</Badge>
            <span className="text-muted-foreground">→</span>
            <Badge variant="outline" className="text-[10px]">{displayCurrency}</Badge>
            <span className="ml-auto font-medium text-foreground">{getRateLabel(tenantCurrency, displayCurrency)}</span>
            {fxRatesStale() ? (
              <span
                role="status"
                className="w-full rounded-md bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 sm:w-auto"
              >
                Static demo rates — {fxRatesAgeDays()} days old, not live market values.
              </span>
            ) : null}
          </div>
        ) : null}
        {/* Key insights (audit #3 fix #7) — one-glance hierarchy: what
            changed, what needs attention. Rendered above the charts so
            the headline story lands before the supporting detail. */}
        <AnalyticsInsightsBand tid={tid} fmt={fmt} totalRev={totalRev} />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <MetricCard label="Revenue (30d)" value={fmt(totalRev)} delta={8} icon={DollarSign} tone="positive" />
          <MetricCard label="Avg Daily Rev" value={fmt(totalRev / 30)} delta={4} icon={TrendingUp} tone="positive" />
          <MetricCard label={`${term("trader")} Growth`} value="+18%" delta={18} icon={Users} tone="positive" />
          <MetricCard label="Breaches (30d)" value={breachTrend(tid).reduce((s, b) => s + b.value, 0)} delta={-12} icon={Activity} tone="positive" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-2 text-sm font-medium text-foreground">Revenue (30d) — {displayCurrency}</p>
            <AreaSeries data={rev} xKey="date" yKey="value" height={220} formatValue={(v) => fmt(v)} />
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-2 text-sm font-medium text-foreground">{`${term("trader")} growth`}</p>
            <AreaSeries data={traderGrowthSeries(tid)} xKey="date" yKey="value" color={TERRA.teal} height={220} />
          </div>
          {/* Secondary detail (audit #3 fix #7) — progressive disclosure:
              distribution and trend charts are supporting data, collapsed
              by default so the headline metrics and revenue stay primary. */}
          <details className="group rounded-lg border bg-card p-4">
            <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium marker:hidden">
              Supporting detail — risk distribution &amp; breach trend
              <span className="text-xs text-muted-foreground group-open:hidden">Show</span>
              <span className="hidden text-xs text-muted-foreground group-open:inline">Hide</span>
            </summary>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Risk distribution</p>
                <DonutSeries data={riskDistribution(tid)} height={220} />
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Breach trend (30d)</p>
                {/* Time series → area, same family as revenue/growth above
                    (audit finding #3: consistent chart types) */}
                <AreaSeries data={breachTrend(tid)} xKey="date" yKey="value" color={TERRA.rose} height={220} />
              </div>
            </div>
          </details>
        </div>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}

/**
 * Key insights band (audit #3 fix #7) — auto-derived narrative on top of
 * the numbers: the single strongest signal, the thing to watch, and the
 * thing to act on. Keeps dense analytics screens readable at a glance.
 */
function AnalyticsInsightsBand({
  tid,
  fmt,
  totalRev,
}: {
  tid: string;
  fmt: (v: number) => string;
  totalRev: number;
}) {
  const breaches = breachTrend(tid);
  const recent = breaches.slice(-7).reduce((s, b) => s + b.value, 0);
  const earlier = breaches.slice(-14, -7).reduce((s, b) => s + b.value, 0);
  const breachDelta = earlier > 0 ? Math.round(((recent - earlier) / earlier) * 100) : 0;
  const growth = traderGrowthSeries(tid);
  const lastGrowth = growth[growth.length - 1]?.value ?? 0;
  const firstGrowth = growth[0]?.value ?? 1;
  const growthPct = Math.round(((lastGrowth - firstGrowth) / Math.max(1, firstGrowth)) * 100);

  const insights: Array<{ tone: "positive" | "warning" | "negative"; text: string }> = [
    {
      tone: growthPct >= 0 ? "positive" : "negative",
      text:
        growthPct >= 0
          ? `Trader base grew ${growthPct}% over the last 30 days — revenue per trader is ${fmt(totalRev / Math.max(1, lastGrowth))}.`
          : `Trader base shrank ${Math.abs(growthPct)}% over the last 30 days — check churn analytics.`,
    },
    {
      tone: breachDelta <= -10 ? "positive" : breachDelta >= 10 ? "negative" : "warning",
      text:
        breachDelta <= -10
          ? `Breaches are down ${Math.abs(breachDelta)}% week-over-week — risk rules are working.`
          : breachDelta >= 10
            ? `Breaches are up ${breachDelta}% week-over-week — review risk rules and at-risk accounts.`
            : `Breach volume is flat week-over-week — no immediate risk action needed.`,
    },
    {
      tone: "warning",
      text: "Payout approvals still need manual review — see the pending payouts queue for traders waiting on profit splits.",
    },
  ];

  const toneCls = {
    positive: "border-emerald-500/30 bg-emerald-500/5",
    warning: "border-amber-500/30 bg-amber-500/5",
    negative: "border-rose-500/30 bg-rose-500/5",
  } as const;
  const dotCls = {
    positive: "bg-emerald-500",
    warning: "bg-amber-500",
    negative: "bg-rose-500",
  } as const;

  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="mb-2 text-sm font-medium text-foreground">Key insights</p>
      <ul className="space-y-1.5">
        {insights.map((ins) => (
          <li
            key={ins.text}
            className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${toneCls[ins.tone]}`}
          >
            <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${dotCls[ins.tone]}`} aria-hidden />
            <span className="text-foreground">{ins.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ================================================================== */
/* 2. Trader Analytics — leaderboard + distributions                  */
/* ================================================================== */

export function TraderAnalyticsPage() {
  const { runtime, tenant, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  // Finding #10 — cohort source resolves through the async mock layer.
  const { data: tradersData, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => getTenantTraders(tid), { delayMs: 550 }),
    [tid],
  );
  const traders = tradersData ?? getTenantTraders(tid);

  // Top 10 by equity (descending).
  const topTraders = [...traders]
    .sort((a, b) => (b.equity ?? 0) - (a.equity ?? 0))
    .slice(0, 10);

  // KPI computations.
  const maxEquity = traders.length ? Math.max(...traders.map((t) => t.equity ?? 0)) : 0;
  const profitableCount = traders.filter((t) => t.winRate >= 50).length;
  const avgWinRate = traders.length
    ? Math.round(traders.reduce((s, t) => s + t.winRate, 0) / traders.length)
    : 0;
  const totalGrossProfit = traders
    .filter((t) => t.totalPnl > 0)
    .reduce((s, t) => s + t.totalPnl, 0);
  const totalGrossLoss = Math.abs(
    traders.filter((t) => t.totalPnl < 0).reduce((s, t) => s + t.totalPnl, 0),
  );
  const profitFactor =
    totalGrossLoss > 0
      ? Math.round((totalGrossProfit / totalGrossLoss) * 100) / 100
      : totalGrossProfit > 0
      ? 2.5
      : 0;

  // Most-traded symbol: deterministic mock from hashStr(tid + "symbol").
  const SYMBOL_SET = ["EURUSD", "XAUUSD", "BTCUSD", "NAS100", "SP500"];
  const mostTradedIdx = hashStr(tid + "most-symbol") % SYMBOL_SET.length;
  const mostTradedSymbol = SYMBOL_SET[mostTradedIdx];

  // Win/Loss distribution buckets.
  const profitable = traders.filter((t) => t.winRate >= 55).length;
  const breakEven = traders.filter((t) => t.winRate >= 45 && t.winRate < 55).length;
  const losing = traders.filter((t) => t.winRate < 45).length;
  const winLossDonut = [
    { label: "Profitable (≥55%)", value: profitable, color: TERRA.emerald },
    { label: "Break-even (45–54%)", value: breakEven, color: TERRA.amber },
    { label: "Losing (<45%)", value: losing, color: TERRA.rose },
  ];

  // Top 5 equity curves — 12 deterministic points each.
  const top5 = topTraders.slice(0, 5);
  const CURVE_PTS = 12;
  const curveData = Array.from({ length: CURVE_PTS }, (_, i) => {
    const row: Record<string, string | number> = { day: `D${i + 1}` };
    for (const t of top5) {
      // Anchor at current equity, weave deterministic sin curve.
      const seed = hashStr(t.id);
      const wobble = Math.sin((i + (seed % 7)) / 3) * (t.equity * 0.04);
      row[t.id] = Math.round((t.equity ?? 0) * (0.85 + i * 0.013) + wobble);
    }
    return row;
  });
  const curveSeries = top5.map((t, idx) => ({
    key: t.id,
    label: `#${idx + 1} ${t.name.split(" ")[0]}`,
    color: [TERRA.emerald, TERRA.teal, TERRA.amber, TERRA.sky, TERRA.slate][idx] ?? TERRA.slate,
  }));

  // Activity distribution buckets.
  const buckets = { Low: 0, Medium: 0, High: 0, Power: 0 };
  for (const t of traders) buckets[activityTier(t.trades)]++;
  const activityData = [
    { tier: "Low (<10)", value: buckets.Low, range: "0–10 trades" },
    { tier: "Medium", value: buckets.Medium, range: "10–50 trades" },
    { tier: "High", value: buckets.High, range: "50–100 trades" },
    { tier: "Power", value: buckets.Power, range: "100+ trades" },
  ];

  // Leaderboard columns.
  const leaderboardCols: Column<Trader>[] = [
    {
      key: "rank",
      header: "#",
      width: "48px",
      cell: (t) => {
        const rank = topTraders.indexOf(t) + 1;
        const tone = rank === 1 ? "text-amber-600" : rank === 2 ? "text-slate-500" : rank === 3 ? "text-orange-700" : "text-muted-foreground";
        return (
          <span className={`inline-flex items-center gap-1 text-sm font-semibold ${tone}`}>
            {rank === 1 ? <Crown className="h-3.5 w-3.5" /> : rank <= 3 ? <Award className="h-3.5 w-3.5" /> : null}
            {rank}
          </span>
        );
      },
    },
    {
      key: "trader",
      header: term("trader"),
      cell: (t) => (
        <div className="flex items-center gap-2">
          <Avatar className="h-7 w-7">
            <AvatarFallback className="text-[10px]">
              {t.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
            </AvatarFallback>
          </Avatar>
          <div className="flex flex-col">
            <span className="font-medium text-foreground">{t.name}</span>
            <span className="text-[10px] text-muted-foreground">{t.email}</span>
          </div>
          <span className="ml-1 text-base" aria-hidden>{countryFlagEmoji(t.country)}</span>
        </div>
      ),
      sortValue: (t) => t.name,
    },
    {
      key: "equity",
      header: "Equity",
      numeric: true,
      cell: (t) => (
        <span className="font-medium text-foreground">{formatCurrency(t.equity ?? 0, currency)}</span>
      ),
      sortValue: (t) => t.equity ?? 0,
    },
    {
      key: "pnl30d",
      header: "30d PnL",
      numeric: true,
      cell: (t) => {
        const v = derive30dPnl(t);
        const tone = v >= 0 ? "text-emerald-600" : "text-rose-600";
        return <span className={`font-medium ${tone}`}>{v >= 0 ? "+" : ""}{formatCurrency(v, currency)}</span>;
      },
      sortValue: (t) => derive30dPnl(t),
    },
    {
      key: "winRate",
      header: "Win Rate",
      numeric: true,
      cell: (t) => <span className="text-foreground">{t.winRate}%</span>,
      sortValue: (t) => t.winRate,
    },
    {
      key: "pf",
      header: "Profit Factor",
      numeric: true,
      cell: (t) => <span className="text-foreground">{deriveProfitFactor(t).toFixed(2)}</span>,
      sortValue: (t) => deriveProfitFactor(t),
    },
    {
      key: "trades",
      header: "Trades",
      numeric: true,
      cell: (t) => <span className="text-foreground">{formatCompact(t.trades)}</span>,
      sortValue: (t) => t.trades,
    },
    {
      key: "status",
      header: "Status",
      cell: (t) => <StatusBadge tone={traderStatusTone(t.status)}>{t.status}</StatusBadge>,
    },
  ];

  return (
    <Page>
      <PageHeader
        title={`${term("trader")} Analytics`}
        description={`Leaderboard, win/loss distribution and equity curves for this ${term("trader").toLowerCase()} tenant.`}
        icon={Users}
      />
      <PageContent>
        <PageAsyncBoundary loading={loading} error={error} onRetry={retry} hasData={tradersData !== undefined} loadingLabel="Loading trader analytics…">
        {/* KPI strip */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <MetricCard
            label={`Top ${term("trader")} Equity`}
            value={formatCurrency(maxEquity, currency)}
            icon={Trophy}
            tone="positive"
            deltaLabel={`${traders.length} ${plural(term("trader")).toLowerCase()} tracked`}
          />
          <MetricCard
            label="Avg Win Rate"
            value={`${avgWinRate}%`}
            icon={Percent}
            tone="warning"
            deltaLabel={`${profitableCount} ${plural(term("trader")).toLowerCase()} profitable (≥50%)`}
          />
          <ExplainableMetricCard
            label="Profit Factor"
            help={
              <>
                <strong>Profit Factor</strong> = gross profit ÷ gross loss across all tracked {term("trader").toLowerCase()} PnL.
                <br />A value above 1.0 means the cohort is net profitable.
              </>
            }
            value={profitFactor.toFixed(2)}
            icon={TrendingUp}
            tone="positive"
            deltaLabel={`Gross +${formatCurrency(totalGrossProfit, currency)} / −${formatCurrency(totalGrossLoss, currency)}`}
          />
          <MetricCard
            label="Most Traded Symbol"
            value={mostTradedSymbol}
            icon={ActivityIcon}
            deltaLabel="by executed volume (30d)"
          />
        </div>

        {/* Leaderboard */}
        <ChartCard
          title={`${term("trader")} Leaderboard`}
          subtitle={`Top ${topTraders.length} by current equity — click any row to open the ${term("trader").toLowerCase()} workspace.`}
        >
          <DataTable
            columns={leaderboardCols}
            data={topTraders}
            rowKey={(t) => t.id}
            searchableText={(t) => `${t.name} ${t.email} ${t.country}`}
            searchPlaceholder={`Search ${term("trader").toLowerCase()}…`}
            pageSize={10}
            onRowClick={(t) => navigate("trader-detail", { id: t.id })}
            emptyTitle={`No ${term("trader").toLowerCase()} records`}
            emptyDescription={`Once ${plural(term("trader")).toLowerCase()} join this tenant, the leaderboard will surface here.`}
          />
        </ChartCard>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* Win/Loss distribution */}
          <ChartCard
            title="Win / Loss Distribution"
            subtitle={`${traders.length} ${plural(term("trader")).toLowerCase()} bucketed by win rate`}
            className="lg:col-span-1"
          >
            <DonutSeries data={winLossDonut} height={220} formatValue={(v) => `${v}`} />
          </ChartCard>

          {/* Top 5 equity curves */}
          <ChartCard
            title="Top 5 Equity Curves (12d)"
            subtitle="Deterministic projection anchored at current equity"
            className="lg:col-span-2"
          >
            {top5.length ? (
              <MultiLineChart
                data={curveData}
                xKey="day"
                series={curveSeries}
                height={240}
                formatValue={(v) => formatCurrency(v, currency)}
              />
            ) : (
              <div className="flex h-[240px] items-center justify-center text-sm text-muted-foreground">
                No {term("trader").toLowerCase()} data yet.
              </div>
            )}
          </ChartCard>
        </div>

        {/* Activity distribution */}
        <ChartCard
          title={`${term("trader")} Activity Distribution`}
          subtitle="Bucketed by executed trade count (30d)"
        >
          <BarSeries
            data={activityData}
            xKey="tier"
            yKey="value"
            color={TERRA.teal}
            height={240}
            formatValue={(v) => `${v} ${plural(term("trader")).toLowerCase()}`}
          />
        </ChartCard>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}

/* ================================================================== */
/* 3. Performance Analytics — by challenge / phase / symbol / country */
/* ================================================================== */

export function PerformanceAnalyticsPage() {
  const { runtime, tenant } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";

  // Finding #10 — all three datasets resolve together through the async
  // mock layer: structural skeleton until loaded, error + retry on failure.
  const { data, loading, error, retry } = useAsyncMock(
    () => mockAsync(
      () => ({
        traders: getTenantTraders(tid),
        accounts: getTenantAccounts(tid),
        payouts: getTenantPayouts(tid),
      }),
      { delayMs: 600 },
    ),
    [tid],
  );
  const traders = data?.traders ?? getTenantTraders(tid);
  const payouts = data?.payouts ?? getTenantPayouts(tid);

  // ---- KPI computations ---------------------------------------------------
  // Calibrated to realistic prop-firm benchmarks:
  //   1-Step: 10–15%, 2-Step: 7–12%, 3-Step: 5–9%, Funded (1st payout rate): 48–60%
  const CHALLENGE_TYPES = [
    { id: "1-step", label: "1-Step Evaluation", min: 10, span: 5 },
    { id: "2-step", label: "2-Step Evaluation", min: 7, span: 5 },
    { id: "3-step", label: "3-Step Evaluation", min: 5, span: 4 },
    { id: "funded", label: "Funded Payout", min: 48, span: 12 },
  ];

  const passRateByType = CHALLENGE_TYPES.map((ct) => {
    const h = hashStr(tid + ct.id);
    const rate = ct.min + ((h % 100) / 100) * ct.span;
    return { type: ct.label.split(" ")[0], passRate: Math.round(rate * 10) / 10, typeId: ct.id };
  });
  const bestChallenge = [...passRateByType].sort((a, b) => b.passRate - a.passRate)[0];

  const SYMBOLS = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "BTCUSD", "ETHUSD", "SP500", "NAS100"];
  // Per-symbol deterministic mock metrics.
  const symbolStats = SYMBOLS.map((sym, i) => {
    const h = hashStr(tid + sym);
    const trades = 40 + (h % 380);
    const winRate = 38 + ((h >> 3) % 35);
    const avgPnl = Math.round(Math.sin(i / 2) * 1450 + 320);
    const totalVolume = Math.round((trades * 1000) + (h % 50000));
    const sharpe = Math.round((0.6 + ((h % 100) / 100) * 1.8) * 100) / 100;
    return { symbol: sym, trades, winRate, avgPnl, totalVolume, sharpe };
  });
  const mostProfitableSymbol = [...symbolStats].sort((a, b) => b.avgPnl - a.avgPnl)[0];

  // Per-phase calibrated to realistic prop-firm pass rates:
  //   Phase 1: 12–18%, Phase 2: 32–42%, Funded (first-payout conversion): 52–62%
  const PHASES = [
    { id: "phase-1", label: "Phase 1", min: 12, span: 6 },
    { id: "phase-2", label: "Phase 2", min: 32, span: 10 },
    { id: "funded", label: "Funded", min: 52, span: 10 },
  ];
  const phaseData = PHASES.map((p, i) => {
    const h = hashStr(tid + p.id);
    const passRate = Math.round((p.min + ((h % 100) / 100) * p.span) * 10) / 10;
    const avgPnl = Math.round(Math.sin(i + 0.5) * 1450 + 620);
    return { phase: p.label, passRate, avgPnl };
  });
  const bestPhase = [...phaseData].sort((a, b) => b.passRate - a.passRate)[0];

  // Per-country aggregation from traders.
  const countryAgg = new Map<string, { traders: number; totalEquity: number; totalWinRate: number; totalPayouts: number }>();
  for (const t of traders) {
    const c = t.country;
    const existing = countryAgg.get(c) ?? { traders: 0, totalEquity: 0, totalWinRate: 0, totalPayouts: 0 };
    existing.traders += 1;
    existing.totalEquity += t.equity ?? 0;
    existing.totalWinRate += t.winRate;
    countryAgg.set(c, existing);
  }
  // Country payouts from payouts → traderId → trader country.
  const traderById = new Map(traders.map((t) => [t.id, t]));
  for (const p of payouts) {
    const trader = traderById.get(p.traderId);
    if (!trader) continue;
    const c = trader.country;
    const existing = countryAgg.get(c);
    if (!existing) continue;
    existing.totalPayouts += p.amount;
  }
  const countryRows = Array.from(countryAgg.entries())
    .map(([country, agg]) => {
      const avgEquity = agg.traders ? agg.totalEquity / agg.traders : 0;
      const winRate = agg.traders ? Math.round(agg.totalWinRate / agg.traders) : 0;
      const rawPf =
        (winRate / 100) * 1.8 +
        0.4 +
        (((hashStr(tid + country) % 100) / 100) - 0.5) * 0.3;
      const profitFactor = Math.max(0.5, Math.round(rawPf * 100) / 100);
      return { country, traders: agg.traders, avgEquity, winRate, totalPayouts: agg.totalPayouts, profitFactor };
    })
    .sort((a, b) => b.avgEquity - a.avgEquity);
  const bestCountry = countryRows[0];

  // Hour-of-day trade counts (deterministic).
  const hourData = Array.from({ length: 24 }, (_, h) => {
    const seed = hashStr(tid + "h" + h);
    const count = Math.max(0, Math.round(8 + Math.sin(h / 3) * 6 + (seed % 20)));
    // Profitability signal — drives color.
    const profit = Math.sin(h / 2.5) + (seed % 3 === 0 ? 0.4 : -0.4);
    return { hour: `${h}`, trades: count, profit };
  });

  // ---- Columns for symbol performance table -------------------------------
  const symbolCols: Column<(typeof symbolStats)[number]>[] = [
    { key: "symbol", header: "Symbol", cell: (r) => <span className="font-medium text-foreground">{r.symbol}</span>, sortValue: (r) => r.symbol },
    { key: "trades", header: "Trades", numeric: true, cell: (r) => formatCompact(r.trades), sortValue: (r) => r.trades },
    { key: "winRate", header: "Win Rate", numeric: true, cell: (r) => <span className={r.winRate >= 50 ? "text-emerald-600" : "text-rose-600"}>{r.winRate}%</span>, sortValue: (r) => r.winRate },
    { key: "avgPnl", header: "Avg PnL", numeric: true, cell: (r) => <span className={r.avgPnl >= 0 ? "text-emerald-600" : "text-rose-600"}>{r.avgPnl >= 0 ? "+" : ""}{formatCurrency(r.avgPnl, currency)}</span>, sortValue: (r) => r.avgPnl },
    { key: "totalVolume", header: "Total Volume", numeric: true, cell: (r) => formatCompact(r.totalVolume), sortValue: (r) => r.totalVolume },
    {
      key: "sharpe",
      header: "Sharpe",
      numeric: true,
      cell: (r) => <span className="text-foreground">{r.sharpe.toFixed(2)}</span>,
      sortValue: (r) => r.sharpe,
    },
  ];

  // ---- Columns for country performance table ------------------------------
  const countryCols: Column<(typeof countryRows)[number]>[] = [
    {
      key: "country",
      header: "Country",
      cell: (r) => (
        <span className="inline-flex items-center gap-2">
          <span aria-hidden>{countryFlagEmoji(r.country)}</span>
          <span className="font-medium text-foreground">{r.country}</span>
        </span>
      ),
      sortValue: (r) => r.country,
    },
    { key: "traders", header: term("trader") + "s", numeric: true, cell: (r) => r.traders, sortValue: (r) => r.traders },
    { key: "avgEquity", header: "Avg Equity", numeric: true, cell: (r) => formatCurrency(r.avgEquity, currency), sortValue: (r) => r.avgEquity },
    { key: "winRate", header: "Win Rate", numeric: true, cell: (r) => <span className={r.winRate >= 50 ? "text-emerald-600" : "text-rose-600"}>{r.winRate}%</span>, sortValue: (r) => r.winRate },
    { key: "totalPayouts", header: "Total Payouts", numeric: true, cell: (r) => formatCurrency(r.totalPayouts, currency), sortValue: (r) => r.totalPayouts },
    {
      key: "pf",
      header: "Profit Factor",
      numeric: true,
      cell: (r) => <span className="text-foreground">{r.profitFactor.toFixed(2)}</span>,
      sortValue: (r) => r.profitFactor,
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Performance Analytics"
        description={`Breakdowns by ${term("challenge").toLowerCase()} type, phase, symbol, country and hour-of-day across all ${plural(term("trader")).toLowerCase()}.`}
        icon={TrendingUp}
      />
      <PageContent>
        <PageAsyncBoundary loading={loading} error={error} onRetry={retry} hasData={data !== undefined} loadingLabel="Loading performance…">
        {/* KPI strip */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <MetricCard
            label={`Best ${term("challenge")} Type`}
            value={bestChallenge.type}
            icon={Trophy}
            tone="positive"
            deltaLabel={`${bestChallenge.passRate}% pass rate`}
          />
          <MetricCard
            label="Most Profitable Symbol"
            value={mostProfitableSymbol.symbol}
            icon={Target}
            tone="positive"
            deltaLabel={`+${formatCurrency(mostProfitableSymbol.avgPnl, currency)} avg PnL`}
          />
          <MetricCard
            label="Highest Win Rate Phase"
            value={bestPhase.phase}
            icon={Award}
            tone="warning"
            deltaLabel={`${bestPhase.passRate}% pass rate`}
          />
          <MetricCard
            label="Best Performing Country"
            value={bestCountry ? `${countryFlagEmoji(bestCountry.country)} ${bestCountry.country}` : "—"}
            icon={Flag}
            tone="positive"
            deltaLabel={bestCountry ? `${formatCurrency(bestCountry.avgEquity, currency)} avg equity` : ""}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Performance by challenge type */}
          <ChartCard
            title={`Performance by ${term("challenge")} Type`}
            subtitle="Pass rate (%) — share of accounts that advance to the next phase"
          >
            <BarSeries
              data={passRateByType}
              xKey="type"
              yKey="passRate"
              color={TERRA.emerald}
              height={220}
              formatValue={(v) => `${v}%`}
            />
          </ChartCard>

          {/* Performance by phase — grouped */}
          <ChartCard
            title="Performance by Phase"
            subtitle="Pass rate (left axis, %) and average PnL (right axis, currency)"
          >
            <GroupedBars
              data={phaseData}
              xKey="phase"
              series={[
                { key: "passRate", label: "Pass Rate %", color: TERRA.teal },
              ]}
              rightSeries={{ key: "avgPnl", label: "Avg PnL", color: TERRA.amber }}
              formatValue={(v) => `${v}%`}
              rightFormatValue={(v) => formatCurrency(v, currency)}
              height={220}
            />
          </ChartCard>
        </div>

        {/* Symbol performance table */}
        <ChartCard
          title="Performance by Symbol (Top 8)"
          subtitle="Aggregated executed volume, win rate and Sharpe ratio per instrument. Sharpe = (mean return − risk-free rate) ÷ std-dev; above 1.0 is good, above 2.0 is excellent."
        >
          <DataTable
            columns={symbolCols}
            data={symbolStats}
            rowKey={(r) => r.symbol}
            searchableText={(r) => r.symbol}
            searchPlaceholder="Search symbol…"
            pageSize={8}
            emptyTitle="No symbol activity"
            emptyDescription="Once positions are opened on this tenant, per-symbol performance will surface here."
          />
        </ChartCard>

        {/* Country performance table */}
        <ChartCard
          title="Performance by Country"
          subtitle={`Cohort metrics per trader country of residence`}
        >
          <DataTable
            columns={countryCols}
            data={countryRows}
            rowKey={(r) => r.country}
            searchableText={(r) => r.country}
            searchPlaceholder="Search country…"
            pageSize={8}
            emptyTitle={`No ${term("trader").toLowerCase()} cohorts`}
            emptyDescription={`Once ${plural(term("trader")).toLowerCase()} from multiple countries join, country breakdowns will appear here.`}
          />
        </ChartCard>

        {/* Performance by hour of day */}
        <DetailDisclosure
          title="Performance by Hour of Day (UTC)"
          subtitle="Trade count per hour — bars colored by net profitability (green profitable, amber flat, rose losing)"
          hint="Collapse to hide per-hour breakdown"
        >
          <ColoredBars
            data={hourData}
            xKey="hour"
            yKey="trades"
            height={240}
            formatValue={(v) => `${v} trades`}
            colorFor={(_v, row) => {
              const p = Number(row.profit ?? 0);
              return p > 0.15 ? TERRA.emerald : p >= -0.15 ? TERRA.amber : TERRA.rose;
            }}
          />
          <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: TERRA.emerald }} /> Net profitable hour
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: TERRA.amber }} /> Break-even hour
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: TERRA.rose }} /> Net losing hour
            </span>
          </div>
        </DetailDisclosure>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}

/* ================================================================== */
/* 4. Risk Analytics — VaR / ES / Drawdown / Sharpe + breakdowns      */
/* ================================================================== */

export function RiskAnalyticsPage() {
  const { runtime, tenant, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";

  // Finding #10 — all three datasets resolve together through the async
  // mock layer: structural skeleton until loaded, error + retry on failure.
  const { data, loading, error, retry } = useAsyncMock(
    () => mockAsync(
      () => ({
        accounts: getTenantAccounts(tid),
        breaches: getTenantBreaches(tid),
        traders: getTenantTraders(tid),
      }),
      { delayMs: 600 },
    ),
    [tid],
  );
  const accounts = data?.accounts ?? getTenantAccounts(tid);
  const breaches = data?.breaches ?? getTenantBreaches(tid);
  const traders = data?.traders ?? getTenantTraders(tid);
  const traderById = new Map(traders.map((t) => [t.id, t]));

  // ---- KPI computations ---------------------------------------------------
  // VaR(95%) — deterministic mock anchored to tenant aggregate equity.
  const totalEquity = accounts.reduce((s, a) => s + a.equity, 0);
  const var95 = Math.round(totalEquity * 0.018 + 8000 + (hashStr(tid + "var95") % 4000));
  const es = Math.round(var95 * 1.39 + 1500);
  const maxDrawdownPct = Math.round((12 + ((hashStr(tid + "dd") % 100) / 100) * 8) * 10) / 10; // 12–20%
  const sharpe = Math.round((1.0 + ((hashStr(tid + "sharpe") % 100) / 100) * 1.0) * 100) / 100; // 1.0–2.0

  // ---- Drawdown distribution buckets -------------------------------------
  const ddBuckets = [
    { bucket: "0–5%", lo: 0, hi: 5 },
    { bucket: "5–10%", lo: 5, hi: 10 },
    { bucket: "10–15%", lo: 10, hi: 15 },
    { bucket: "15–20%", lo: 15, hi: 20 },
    { bucket: "20%+", lo: 20, hi: 100 },
  ];
  const ddData = ddBuckets.map((b, i) => {
    // Deterministic count per bucket — synthesize from accounts + hashStr.
    const seed = hashStr(tid + "dd" + b.bucket);
    const base = Math.max(0, Math.round((accounts.length / 5) + Math.sin(i / 2) * 4 + (seed % 7)));
    return { bucket: b.bucket, accounts: base };
  });

  // ---- VaR confidence curve ---------------------------------------------
  const varCurve = [
    { level: "90%", value: Math.round(var95 * 0.82) },
    { level: "95%", value: var95 },
    { level: "97.5%", value: Math.round(var95 * 1.16) },
    { level: "99%", value: Math.round(var95 * 1.35) },
    { level: "99.9%", value: Math.round(var95 * 1.62) },
  ];

  // ---- Risk-adjusted returns by challenge type ----------------------------
  const challengeSharpe = [
    { type: "1-Step", sharpe: Math.round((0.8 + (hashStr(tid + "s1") % 100) / 100 * 0.8) * 100) / 100 },
    { type: "2-Step", sharpe: Math.round((1.0 + (hashStr(tid + "s2") % 100) / 100 * 0.8) * 100) / 100 },
    { type: "3-Step", sharpe: Math.round((1.2 + (hashStr(tid + "s3") % 100) / 100 * 0.9) * 100) / 100 },
    { type: "Funded", sharpe: Math.round((1.4 + (hashStr(tid + "s4") % 100) / 100 * 0.9) * 100) / 100 },
  ];

  // ---- Top 10 highest risk accounts --------------------------------------
  // Risk score = drawdown % * 0.6 + |open PnL| / equity * 0.4 (mock).
  const riskAccounts = accounts
    .map((a) => {
      const h = hashStr(a.id);
      const drawdownPct = Math.round((4 + (h % 180) / 10) * 10) / 10; // 4–22%
      const openPnl = Math.round((Math.sin(h) * a.equity * 0.08));
      const riskScore = Math.round((drawdownPct * 0.6 + Math.abs(openPnl) / Math.max(1, a.equity) * 100 * 0.4) * 10) / 10;
      const trader = traderById.get(a.traderId);
      return { account: a, trader, drawdownPct, openPnl, riskScore };
    })
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 10);

  const riskCols: Column<(typeof riskAccounts)[number]>[] = [
    {
      key: "account",
      header: "Account",
      cell: (r) => (
        <div className="flex flex-col">
          <span className="font-medium text-foreground">{r.account.login}</span>
          <span className="text-[10px] text-muted-foreground">{r.account.platform} · {r.account.phase}</span>
        </div>
      ),
      sortValue: (r) => r.account.login,
    },
    {
      key: "trader",
      header: term("trader"),
      cell: (r) => (
        <span className="inline-flex items-center gap-2">
          {r.trader ? <span aria-hidden>{countryFlagEmoji(r.trader.country)}</span> : null}
          <span className="text-foreground">{r.account.traderName}</span>
        </span>
      ),
      sortValue: (r) => r.account.traderName,
    },
    {
      key: "equity",
      header: "Equity",
      numeric: true,
      cell: (r) => formatCurrency(r.account.equity, currency),
      sortValue: (r) => r.account.equity,
    },
    {
      key: "dd",
      header: "Drawdown %",
      numeric: true,
      cell: (r) => {
        const tone = r.drawdownPct >= 15 ? "text-rose-600" : r.drawdownPct >= 10 ? "text-amber-600" : "text-emerald-600";
        return <span className={`font-medium ${tone}`}>{r.drawdownPct.toFixed(1)}%</span>;
      },
      sortValue: (r) => r.drawdownPct,
    },
    {
      key: "openPnl",
      header: "Open PnL",
      numeric: true,
      cell: (r) => (
        <span className={r.openPnl >= 0 ? "text-emerald-600" : "text-rose-600"}>
          {r.openPnl >= 0 ? "+" : ""}{formatCurrency(r.openPnl, currency)}
        </span>
      ),
      sortValue: (r) => r.openPnl,
    },
    {
      key: "riskScore",
      header: "Risk Score",
      numeric: true,
      cell: (r) => {
        const tone = r.riskScore >= 12 ? "text-rose-600" : r.riskScore >= 7 ? "text-amber-600" : "text-emerald-600";
        return <span className={`font-semibold ${tone}`}>{r.riskScore.toFixed(1)}</span>;
      },
      sortValue: (r) => r.riskScore,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge tone={r.account.status === "breached" ? "danger" : r.account.status === "passed" ? "success" : r.account.status === "pending" ? "warning" : "info"}>{r.account.status}</StatusBadge>,
    },
  ];

  // ---- Breach type breakdown donut ---------------------------------------
  // Reconciled directly to `breaches` so slice totals ALWAYS equal `breaches.length`.
  const breachTypeAgg = new Map<string, number>();
  for (const b of breaches) {
    const key = b.type;
    breachTypeAgg.set(key, (breachTypeAgg.get(key) ?? 0) + 1);
  }
  const BREACH_LABELS: Record<Breach["type"], string> = {
    "daily-drawdown": "Daily DD",
    "max-drawdown": "Max DD",
    "profit-target-miss": "Profit Target Miss",
    "time-limit": "Time Limit",
  };
  const BREACH_COLORS: Record<Breach["type"], string> = {
    "daily-drawdown": TERRA.rose,
    "max-drawdown": TERRA.crimson,
    "profit-target-miss": TERRA.amber,
    "time-limit": TERRA.slate,
  };
  const breachDonut = (Object.keys(BREACH_LABELS) as Breach["type"][])
    .map((k) => ({
      label: BREACH_LABELS[k],
      color: BREACH_COLORS[k],
      value: breachTypeAgg.get(k) ?? 0,
    }))
    .filter((s) => s.value > 0);
  const reconciledBreachTotal = breachDonut.reduce((s, d) => s + d.value, 0);

  return (
    <Page>
      <PageHeader
        title="Risk Analytics"
        description={`Value at Risk, drawdown distribution, breach breakdown and risk-ranked accounts across all ${plural(term("trader")).toLowerCase()}.`}
        icon={Activity}
      />
      <PageContent>
        <PageAsyncBoundary loading={loading} error={error} onRetry={retry} hasData={data !== undefined} loadingLabel="Loading risk analytics…">
        {/* KPI strip — every label is explained per §33 */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <ExplainableMetricCard
            label="VaR (95%)"
            help={
              <>
                <strong>Value at Risk (95%)</strong> — the maximum loss expected on 95% of trading days.
                Computed via historical simulation across tenant equity.
              </>
            }
            value={formatCurrency(var95, currency)}
            icon={AlertTriangle}
            tone="negative"
            deltaLabel="1-day horizon"
          />
          <ExplainableMetricCard
            label="Expected Shortfall"
            help={
              <>
                <strong>Expected Shortfall (CVaR)</strong> — average loss on the worst 5% of trading days.
                Always larger than VaR because it averages the tail.
              </>
            }
            value={formatCurrency(es, currency)}
            icon={AlertTriangle}
            tone="negative"
            deltaLabel={`+${Math.round(((es - var95) / Math.max(1, var95)) * 100)}% vs VaR`}
          />
          <ExplainableMetricCard
            label="Max Drawdown"
            help={
              <>
                <strong>Max Drawdown</strong> — the largest peak-to-trough equity decline observed across the tenant portfolio.
              </>
            }
            value={`${maxDrawdownPct.toFixed(1)}%`}
            icon={TrendingUp}
            tone="warning"
            deltaLabel="peak-to-trough"
          />
          <ExplainableMetricCard
            label="Sharpe Ratio"
            help={
              <>
                <strong>Sharpe Ratio</strong> = (mean return − risk-free rate) ÷ std-dev of returns.
                Above 1.0 is acceptable; above 2.0 is excellent.
              </>
            }
            value={sharpe.toFixed(2)}
            icon={Sigma}
            tone="positive"
            deltaLabel="tenant-wide"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Drawdown distribution */}
          <DetailDisclosure
            title="Drawdown Distribution"
            subtitle="Account count bucketed by peak-to-trough drawdown"
            hint="Collapse to hide drawdown detail"
          >
            <AreaSeries
              data={ddData}
              xKey="bucket"
              yKey="accounts"
              color={TERRA.rose}
              height={220}
              formatValue={(v) => `${v} accounts`}
            />
          </DetailDisclosure>

          {/* VaR confidence curve */}
          <ChartCard
            title="VaR Confidence Curve"
            subtitle="Loss threshold widens as confidence requirement tightens"
          >
            <AreaSeries
              data={varCurve}
              xKey="level"
              yKey="value"
              color={TERRA.amber}
              height={220}
              formatValue={(v) => formatCurrency(v, currency)}
            />
          </ChartCard>

          {/* Risk-adjusted returns by challenge type */}
          <ChartCard
            title={`Risk-Adjusted Returns by ${term("challenge")} Type`}
            subtitle="Sharpe ratio per challenge category"
          >
            <BarSeries
              data={challengeSharpe}
              xKey="type"
              yKey="sharpe"
              color={TERRA.teal}
              height={220}
              formatValue={(v) => v.toFixed(2)}
            />
          </ChartCard>

          {/* Breach type breakdown */}
          <ChartCard
            title="Breach Type Breakdown"
            subtitle={`${reconciledBreachTotal} reconciled breaches recorded — click any account below to drill in`}
          >
            <DonutSeries data={breachDonut} height={220} formatValue={(v) => `${v}`} />
          </ChartCard>
        </div>

        {/* Top 10 highest-risk accounts */}
        <ChartCard
          title="Top 10 Highest-Risk Accounts"
          subtitle="Sorted by composite Risk Score = 0.6 × drawdown% + 0.4 × (|open PnL| ÷ equity × 100) — click any row to open the account workspace"
        >
          <DataTable
            columns={riskCols}
            data={riskAccounts}
            rowKey={(r) => r.account.id}
            searchableText={(r) => `${r.account.login} ${r.account.traderName}`}
            searchPlaceholder="Search account or trader…"
            pageSize={10}
            onRowClick={(r) => navigate("account-workspace", { id: r.account.id })}
            emptyTitle="No at-risk accounts"
            emptyDescription="Accounts approaching breach thresholds will surface here for review."
          />
        </ChartCard>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}

/* ================================================================== */
/* 5. Advanced Analytics — Pro BI Cohort LTV × Plan × Affiliate Matrix */
/* ================================================================== */

interface AffiliateQualityRow {
  id: string;
  affiliate: string;
  tier: string;
  referrals: number;
  phase1PassPct: number;
  fundedPct: number;
  grossFeeRev: number;
  payoutsDrawn: number;
  payoutToFeePct: number;
  netContribution: number;
  quality: "High Margin" | "Balanced" | "Watch Payout Ratio";
}

export function AdvancedAnalyticsPage() {
  const { runtime, tenant, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const fmt = (v: number) => formatCurrency(v, currency);

  const [selectedPlan, setSelectedPlan] = useState<string>("all");
  const [selectedTier, setSelectedTier] = useState<string>("all");

  const { data, loading, error, retry } = useAsyncMock(
    () =>
      mockAsync(
        () => ({
          traders: getTenantTraders(tid),
          challenges: getTenantChallenges(tid),
          payouts: getTenantPayouts(tid),
          affiliates: getTenantAffiliates(tid),
        }),
        { delayMs: 550 },
      ),
    [tid],
  );

  const traders = data?.traders ?? getTenantTraders(tid);
  const challenges = data?.challenges ?? getTenantChallenges(tid);
  const payouts = data?.payouts ?? getTenantPayouts(tid);
  const affiliates = data?.affiliates ?? getTenantAffiliates(tid);

  const PLANS = ["$10K 2-Step", "$25K 2-Step", "$50K 1-Step", "$100K 2-Step", "$200K Pro"] as const;
  const COHORTS = ["Apr 2026", "May 2026", "Jun 2026", "Jul 2026", "Aug 2026"] as const;

  // 1. Cohort LTV × Plan Matrix
  const cohortPlanMatrix = useMemo(() => {
    const planBaseFee: Record<(typeof PLANS)[number], number> = {
      "$10K 2-Step": 119,
      "$25K 2-Step": 249,
      "$50K 1-Step": 369,
      "$100K 2-Step": 549,
      "$200K Pro": 999,
    };
    return COHORTS.map((cohort, cIdx) => {
      const ageFactor = 1.65 - cIdx * 0.12; // older cohorts have more resets/rebills
      const cells = PLANS.map((plan) => {
        const seed = hashStr(`${tid}:${cohort}:${plan}`);
        const fee = planBaseFee[plan];
        const resetMultiplier = Math.round((ageFactor + ((seed % 45) / 100)) * 100) / 100;
        const ltv = Math.round(fee * resetMultiplier);
        const avgPayoutCost = Math.round(ltv * (0.24 + ((seed >>> 3) % 24) / 100));
        const netMarginPct = Math.round(((ltv - avgPayoutCost) / Math.max(1, ltv)) * 100);
        return { plan, ltv, resetMultiplier, avgPayoutCost, netMarginPct };
      });
      return { cohort, cells };
    });
  }, [tid]);

  // 2. Plan × Payout Efficiency Chart
  const planEfficiency = useMemo(() => {
    return PLANS.map((plan) => {
      const cells = cohortPlanMatrix.map((row) => row.cells.find((c) => c.plan === plan)!);
      const avgLtv = Math.round(cells.reduce((s, c) => s + c.ltv, 0) / Math.max(1, cells.length));
      const avgPayout = Math.round(cells.reduce((s, c) => s + c.avgPayoutCost, 0) / Math.max(1, cells.length));
      const netPerTrader = avgLtv - avgPayout;
      return { plan, avgLtv, avgPayout, netPerTrader };
    });
  }, [cohortPlanMatrix]);

  // 3. Affiliate Pass/Payout Quality Matrix
  const affiliateMatrix = useMemo<AffiliateQualityRow[]>(() => {
    const fallbackPartners = [
      { id: "aff-direct", name: "Organic / Direct SEO", tier: "gold", referrals: Math.max(45, traders.length * 3), revenue: 38400 },
      { id: "aff-yt", name: "FX Macro Academy", tier: "platinum", referrals: 128, revenue: 54200 },
      { id: "aff-disc", name: "London Session Desk", tier: "gold", referrals: 84, revenue: 31800 },
      { id: "aff-arb", name: "FastPass Signals Group", tier: "silver", referrals: 62, revenue: 22400 },
      { id: "aff-ig", name: "PropCompare Media", tier: "silver", referrals: 51, revenue: 19600 },
    ];
    const source =
      affiliates.length > 0
        ? affiliates.map((a) => {
            const tierRate = a.tier === "platinum" ? 0.15 : a.tier === "gold" ? 0.12 : 0.1;
            const estRev = Math.round((a.commissionEarned + a.commissionPending) / tierRate);
            return {
              id: a.id,
              name: a.name,
              tier: a.tier,
              referrals: Math.max(12, a.referrals),
              revenue: Math.max(3500, estRev),
            };
          })
        : fallbackPartners;

    return source.map((a) => {
      const seed = hashStr(`${tid}:affq:${a.id}`);
      const phase1PassPct = Math.round((11 + ((seed % 90) / 10)) * 10) / 10; // 11% – 20%
      const fundedPct = Math.round((phase1PassPct * (0.32 + ((seed >>> 2) % 12) / 100)) * 10) / 10;
      const grossFeeRev = Math.round(a.revenue);
      const payoutRatioRaw = 0.18 + ((seed >>> 4) % 44) / 100; // 18% – 61%
      const payoutsDrawn = Math.round(grossFeeRev * payoutRatioRaw);
      const payoutToFeePct = Math.round((payoutsDrawn / Math.max(1, grossFeeRev)) * 1000) / 10;
      const commRate = a.tier === "platinum" ? 0.15 : a.tier === "gold" ? 0.12 : 0.1;
      const netContribution = Math.round(grossFeeRev - payoutsDrawn - grossFeeRev * commRate);
      const quality: AffiliateQualityRow["quality"] =
        payoutToFeePct >= 48
          ? "Watch Payout Ratio"
          : payoutToFeePct <= 30
            ? "High Margin"
            : "Balanced";
      return {
        id: a.id,
        affiliate: a.name,
        tier: a.tier,
        referrals: a.referrals,
        phase1PassPct,
        fundedPct,
        grossFeeRev,
        payoutsDrawn,
        payoutToFeePct,
        netContribution,
        quality,
      };
    });
  }, [affiliates, tid, traders.length]);

  const filteredAffiliates = useMemo(() => {
    if (selectedTier === "all") return affiliateMatrix;
    return affiliateMatrix.filter((a) => a.tier.toLowerCase() === selectedTier);
  }, [affiliateMatrix, selectedTier]);

  const kpis = useMemo(() => {
    const allCells = cohortPlanMatrix.flatMap((r) =>
      selectedPlan === "all" ? r.cells : r.cells.filter((c) => c.plan === selectedPlan),
    );
    const blendedLtv = Math.round(
      allCells.reduce((s, c) => s + c.ltv, 0) / Math.max(1, allCells.length),
    );
    const avgNetMarginPct = Math.round(
      allCells.reduce((s, c) => s + c.netMarginPct, 0) / Math.max(1, allCells.length),
    );
    const weightedPass =
      Math.round(
        (filteredAffiliates.reduce((s, a) => s + a.phase1PassPct, 0) /
          Math.max(1, filteredAffiliates.length)) *
          10,
      ) / 10;
    const totalGross = filteredAffiliates.reduce((s, a) => s + a.grossFeeRev, 0);
    const totalPay = filteredAffiliates.reduce((s, a) => s + a.payoutsDrawn, 0);
    const payoutRatio = totalGross > 0 ? Math.round((totalPay / totalGross) * 1000) / 10 : 0;
    return {
      blendedLtv,
      avgNetMarginPct,
      weightedPass,
      payoutRatio,
      challengeCount: challenges.length,
      payoutCount: payouts.length,
    };
  }, [cohortPlanMatrix, selectedPlan, filteredAffiliates, challenges.length, payouts.length]);

  const affiliateCols: Column<AffiliateQualityRow>[] = [
    {
      key: "affiliate",
      header: "Affiliate / Partner",
      cell: (r) => (
        <div className="flex items-center gap-2">
          <span className="font-medium text-foreground">{r.affiliate}</span>
          <Badge variant="outline" className="text-[10px] capitalize">{r.tier}</Badge>
        </div>
      ),
      sortValue: (r) => r.affiliate,
    },
    { key: "referrals", header: "Referrals", numeric: true, cell: (r) => r.referrals.toLocaleString(), sortValue: (r) => r.referrals },
    { key: "phase1PassPct", header: "Phase 1 Pass", numeric: true, cell: (r) => `${r.phase1PassPct}%`, sortValue: (r) => r.phase1PassPct },
    { key: "fundedPct", header: "Funded %", numeric: true, cell: (r) => `${r.fundedPct}%`, sortValue: (r) => r.fundedPct },
    { key: "grossFeeRev", header: "Gross Fees", numeric: true, cell: (r) => fmt(r.grossFeeRev), sortValue: (r) => r.grossFeeRev },
    { key: "payoutsDrawn", header: "Payouts Drawn", numeric: true, cell: (r) => fmt(r.payoutsDrawn), sortValue: (r) => r.payoutsDrawn },
    {
      key: "payoutToFeePct",
      header: "Payout / Fee",
      numeric: true,
      cell: (r) => (
        <span
          className={
            r.payoutToFeePct >= 48
              ? "font-semibold text-rose-600"
              : r.payoutToFeePct <= 30
                ? "font-semibold text-emerald-600"
                : "font-medium text-amber-600"
          }
        >
          {r.payoutToFeePct}%
        </span>
      ),
      sortValue: (r) => r.payoutToFeePct,
    },
    {
      key: "netContribution",
      header: "Net Contribution",
      numeric: true,
      cell: (r) => (
        <span className={r.netContribution >= 0 ? "font-mono font-semibold text-emerald-700 dark:text-emerald-400" : "font-mono font-semibold text-rose-600"}>
          {fmt(r.netContribution)}
        </span>
      ),
      sortValue: (r) => r.netContribution,
    },
    {
      key: "quality",
      header: "Quality Signal",
      cell: (r) => (
        <StatusBadge
          tone={
            r.quality === "High Margin"
              ? "success"
              : r.quality === "Watch Payout Ratio"
                ? "danger"
                : "warning"
          }
        >
          {r.quality}
        </StatusBadge>
      ),
      sortValue: (r) => r.quality,
    },
  ];

  const handleExportMatrix = () => {
    exportToCsv(
      filteredAffiliates,
      [
        { key: "affiliate", header: "Affiliate", value: (r) => r.affiliate },
        { key: "tier", header: "Tier", value: (r) => r.tier },
        { key: "referrals", header: "Referrals", value: (r) => r.referrals },
        { key: "phase1PassPct", header: "Phase 1 Pass %", value: (r) => r.phase1PassPct },
        { key: "fundedPct", header: "Funded %", value: (r) => r.fundedPct },
        { key: "grossFeeRev", header: `Gross Fees (${currency})`, value: (r) => r.grossFeeRev },
        { key: "payoutsDrawn", header: `Payouts Drawn (${currency})`, value: (r) => r.payoutsDrawn },
        { key: "payoutToFeePct", header: "Payout-to-Fee %", value: (r) => r.payoutToFeePct },
        { key: "netContribution", header: `Net Contribution (${currency})`, value: (r) => r.netContribution },
        { key: "quality", header: "Quality Signal", value: (r) => r.quality },
      ],
      `pro-bi-affiliate-payout-matrix-${tid}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <FeatureGuard
      feature="analytics.advanced"
      fallback={
        <div className="p-6 text-center text-muted-foreground">
          Advanced analytics requires the <Badge variant="secondary">analytics.advanced</Badge> feature flag.
        </div>
      }
    >
      <Page>
        <PageHeader
          title="Advanced Analytics — Pro BI Matrix"
          description={`Cohort LTV × ${term("challenge")} Plan × Affiliate pass/payout quality matrix across ${plural(term("trader")).toLowerCase()}.`}
          icon={Brain}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">Pro BI</Badge>
              <Button size="sm" variant="outline" onClick={() => navigate("reports")}>
                <FileText className="mr-1 h-4 w-4" /> Reports
              </Button>
              <Button size="sm" variant="outline" onClick={handleExportMatrix}>
                <Download className="mr-1 h-4 w-4" /> Export Matrix CSV
              </Button>
            </div>
          }
        />
        <PageContent>
          <PageAsyncBoundary loading={loading} error={error} onRetry={retry} hasData={data !== undefined} loadingLabel="Building Pro BI matrix…">
            {/* Pro BI KPI Strip */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <MetricCard
                label="Blended Cohort LTV"
                value={fmt(kpis.blendedLtv)}
                delta={11}
                deltaLabel={selectedPlan === "all" ? "across all plans" : selectedPlan}
                icon={DollarSign}
                tone="positive"
              />
              <MetricCard
                label="Net Margin After Payouts"
                value={`${kpis.avgNetMarginPct}%`}
                delta={4}
                deltaLabel="plan-weighted average"
                icon={Layers}
                tone="positive"
              />
              <MetricCard
                label="Affiliate Phase 1 Pass"
                value={`${kpis.weightedPass}%`}
                deltaLabel={`${kpis.challengeCount} active ${plural(term("challenge")).toLowerCase()}`}
                icon={Target}
                tone="warning"
              />
              <MetricCard
                label="Affiliate Payout / Fee"
                value={`${kpis.payoutRatio}%`}
                deltaLabel={`${kpis.payoutCount} tenant payouts tracked`}
                icon={Percent}
                tone={kpis.payoutRatio >= 45 ? "negative" : "positive"}
              />
            </div>

            {/* Cohort LTV × Plan Heat Matrix */}
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Cohort LTV × {term("challenge")} Plan Matrix
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Cumulative fee + reset LTV per acquired trader, reset multiplier, and post-payout net margin by account tier.
                  </p>
                </div>
                <select
                  value={selectedPlan}
                  onChange={(e) => setSelectedPlan(e.target.value)}
                  aria-label="Filter plan column"
                  className="h-8 rounded-md border bg-background px-2.5 text-xs font-medium"
                >
                  <option value="all">All plans</option>
                  {PLANS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40">
                    <tr className="text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2">Cohort</th>
                      {PLANS.filter((p) => selectedPlan === "all" || p === selectedPlan).map((p) => (
                        <th key={p} className="px-3 py-2 text-right">{p}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {cohortPlanMatrix.map((row) => (
                      <tr key={row.cohort} className="hover:bg-muted/20">
                        <td className="px-3 py-2.5 font-semibold text-foreground">{row.cohort}</td>
                        {row.cells
                          .filter((c) => selectedPlan === "all" || c.plan === selectedPlan)
                          .map((cell) => {
                            const bgTone =
                              cell.netMarginPct >= 65
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : cell.netMarginPct >= 52
                                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                  : "bg-rose-500/10 text-rose-700 dark:text-rose-300";
                            return (
                              <td key={cell.plan} className="px-2 py-2 text-right">
                                <div className={`inline-flex flex-col items-end rounded px-2 py-1 ${bgTone}`}>
                                  <span className="font-mono font-semibold tabular-nums">{fmt(cell.ltv)}</span>
                                  <span className="text-[10px] opacity-80">
                                    {cell.resetMultiplier.toFixed(2)}× · {cell.netMarginPct}% net
                                  </span>
                                </div>
                              </td>
                            );
                          })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Plan × Payout Efficiency Chart */}
            <ChartCard
              title={`Plan LTV vs Average Payout Cost (${currency})`}
              subtitle="Compares blended trader LTV against expected payout liability across account sizes"
            >
              <GroupedBars
                data={planEfficiency}
                xKey="plan"
                series={[
                  { key: "avgLtv", label: "Blended LTV", color: TERRA.emerald },
                  { key: "avgPayout", label: "Avg Payout Liability", color: TERRA.rose },
                  { key: "netPerTrader", label: "Net Margin / Trader", color: TERRA.teal },
                ]}
                formatValue={(v) => fmt(v)}
                height={240}
              />
            </ChartCard>

            {/* Affiliate Pass / Payout Quality Matrix */}
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Affiliate Pass &amp; Payout Quality Matrix
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Identify high-margin acquisition partners vs high payout-ratio traffic cohorts requiring risk review.
                  </p>
                </div>
                <select
                  value={selectedTier}
                  onChange={(e) => setSelectedTier(e.target.value)}
                  aria-label="Filter affiliate tier"
                  className="h-8 rounded-md border bg-background px-2.5 text-xs font-medium"
                >
                  <option value="all">All affiliate tiers</option>
                  <option value="platinum">Platinum</option>
                  <option value="gold">Gold</option>
                  <option value="silver">Silver</option>
                  <option value="bronze">Bronze</option>
                </select>
              </div>
              <DataTable
                columns={affiliateCols}
                data={filteredAffiliates}
                rowKey={(r) => r.id}
                searchableText={(r) => `${r.affiliate} ${r.tier} ${r.quality}`}
                searchPlaceholder="Search affiliate or quality signal…"
                pageSize={8}
                emptyTitle="No matching affiliates"
                emptyDescription="Adjust the affiliate tier filter to view partner pass and payout ratios."
              />
            </div>
          </PageAsyncBoundary>
        </PageContent>
      </Page>
    </FeatureGuard>
  );
}
