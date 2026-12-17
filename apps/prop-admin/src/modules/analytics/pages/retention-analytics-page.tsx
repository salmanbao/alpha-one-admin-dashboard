"use client";

/**
 * Retention Analytics Page — customer retention, post-breach reset rate & cohort LTV.
 *
 * Surfaces:
 *   1. KPI row (6 retention & LTV metrics — including Post-Breach Reset Rate & Cohort LTV)
 *   2. Cohort retention matrix (Month 0 = 100%, real decaying +30d/+60d/+90d/+180d per tenant,
 *      plus Reset Rate & Cohort LTV per cohort) + New vs Repeating donut
 *   3. Challenges-per-User bar distribution
 *   4. Top Countries table
 *   5. Summary insights card
 */

import { useMemo } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import { getTenantTraders, hashStr } from "@/lib/platform/mock-data";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { BarSeries, DonutSeries } from "@/components/platform/charts";
import { TERRA } from "@/lib/chart-palette";
import { formatCompact, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import {
  Users,
  Repeat,
  TrendingUp,
  Globe,
  Sparkles,
  Download,
  RotateCcw,
  DollarSign,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Cohort retention matrix — Month 0 = 100%, decaying +30d/+60d/+90d/+180d, plus Reset Rate & LTV. */
interface CohortRow {
  cohort: string;
  startCount: number;
  m0: number;
  d30: number | null;
  d60: number | null;
  d90: number | null;
  d180: number | null;
  resetRatePct: number;
  cohortLtv: number;
}

const COHORT_MONTHS = [
  { label: "Mar 2026", ageMonths: 6 },
  { label: "Apr 2026", ageMonths: 5 },
  { label: "May 2026", ageMonths: 4 },
  { label: "Jun 2026", ageMonths: 3 },
  { label: "Jul 2026", ageMonths: 2 },
  { label: "Aug 2026", ageMonths: 1 },
] as const;

/** Tone for retention percentage — green ≥ 60, amber 40-59, rose < 40. */
function retentionTone(pct: number | null): string {
  if (pct === null) return "text-muted-foreground/40";
  if (pct >= 60) return "text-emerald-600 dark:text-emerald-400";
  if (pct >= 40) return "text-amber-600 dark:text-amber-400";
  return "text-rose-600 dark:text-rose-400";
}

interface CountryStat {
  country: string;
  totalUsers: number;
  repeatingUsers: number;
  retentionRate: number;
  avgLtv: number;
}

export function RetentionAnalyticsPage() {
  const { runtime, tenant } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";

  const { data, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => getTenantTraders(tid), { delayMs: 550 }),
    [tid],
  );
  const traders = data ?? getTenantTraders(tid);
  const fmt = (v: number) => formatCurrency(v, currency);

  // Build tenant-scoped cohorts with realistic monotonic decay:
  // M0 = 100%, +30d ~56-72%, +60d ~42-56%, +90d ~32-45%, +180d ~20-31%.
  const cohorts = useMemo<CohortRow[]>(() => {
    return COHORT_MONTHS.map((m, idx) => {
      const seed = hashStr(`${tid}:cohort:${m.label}`);
      const startCount = 180 + (seed % 190) + idx * 14;
      const d30 = Math.min(76, Math.max(52, 58 + (seed % 17)));
      const d60 = m.ageMonths >= 2 ? Math.max(36, d30 - (11 + ((seed >>> 2) % 7))) : null;
      const d90 = m.ageMonths >= 3 && d60 !== null ? Math.max(26, d60 - (8 + ((seed >>> 4) % 6))) : null;
      const d180 = m.ageMonths >= 6 && d90 !== null ? Math.max(16, d90 - (10 + ((seed >>> 6) % 6))) : null;
      const resetRatePct = 28 + ((seed >>> 3) % 14); // 28% – 41% post-breach repurchase/reset rate
      // Older cohorts accumulate higher LTV as repeat challenges & resets compound
      const maturityBonus = m.ageMonths * 38;
      const cohortLtv = Math.round(310 + maturityBonus + (resetRatePct * 4.2) + ((seed >>> 5) % 65));
      return {
        cohort: m.label,
        startCount,
        m0: 100,
        d30,
        d60,
        d90,
        d180,
        resetRatePct,
        cohortLtv,
      };
    });
  }, [tid]);

  // Headline KPIs derived dynamically from tenant cohorts
  const summary = useMemo(() => {
    const d30Vals = cohorts.map((c) => c.d30).filter((v): v is number => v !== null);
    const d90Vals = cohorts.map((c) => c.d90).filter((v): v is number => v !== null);
    const d180Vals = cohorts.map((c) => c.d180).filter((v): v is number => v !== null);
    const avg30d = Math.round(d30Vals.reduce((s, v) => s + v, 0) / Math.max(1, d30Vals.length));
    const avg90d = Math.round(d90Vals.reduce((s, v) => s + v, 0) / Math.max(1, d90Vals.length));
    const avg180d = Math.round(d180Vals.reduce((s, v) => s + v, 0) / Math.max(1, d180Vals.length));
    const avgResetRate = Math.round(
      cohorts.reduce((s, c) => s + c.resetRatePct, 0) / Math.max(1, cohorts.length),
    );
    const avgCohortLtv = Math.round(
      cohorts.reduce((s, c) => s + c.cohortLtv, 0) / Math.max(1, cohorts.length),
    );
    const repeatingPct = Math.min(48, Math.max(18, Math.round(avgResetRate * 0.78)));
    const challengesPerUser = Math.round((1.35 + (avgResetRate / 100) * 1.9) * 10) / 10;
    return {
      avg30d,
      avg90d,
      avg180d,
      avgResetRate,
      avgCohortLtv,
      repeatingPct,
      challengesPerUser,
    };
  }, [cohorts]);

  // Challenges-per-user distribution — derived from trader count & reset propensity.
  const challengesDistribution = useMemo(() => {
    const repeatBoost = (summary.avgResetRate - 30) / 200;
    const w1 = Math.max(0.48, 0.62 - repeatBoost);
    const w2 = 0.22 + repeatBoost * 0.5;
    const w3 = 0.1 + repeatBoost * 0.3;
    const w4 = Math.max(0.04, 1 - w1 - w2 - w3);
    return [
      { label: `1 ${term("challenge").toLowerCase()}`, value: Math.round(traders.length * w1), count: 1 },
      { label: `2 ${plural(term("challenge")).toLowerCase()}`, value: Math.round(traders.length * w2), count: 2 },
      { label: `3 ${plural(term("challenge")).toLowerCase()}`, value: Math.round(traders.length * w3), count: 3 },
      { label: `4+ ${plural(term("challenge")).toLowerCase()}`, value: Math.max(1, Math.round(traders.length * w4)), count: 4 },
    ];
  }, [traders.length, summary.avgResetRate, term]);

  // New vs repeating donut.
  const repeatingCount = Math.round(traders.length * (summary.repeatingPct / 100));
  const newCount = Math.max(0, traders.length - repeatingCount);
  const newVsRepeat = useMemo(
    () => [
      { label: "New customers", value: newCount, color: TERRA.teal },
      { label: "Repeating / Reset customers", value: repeatingCount, color: TERRA.warning },
    ],
    [newCount, repeatingCount],
  );

  // Top countries — derived from trader data with country-level variance.
  const topCountries = useMemo<CountryStat[]>(() => {
    const counts = new Map<string, number>();
    for (const t of traders) {
      counts.set(t.country, (counts.get(t.country) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([country, totalUsers]) => {
        const variance = ((hashStr(`${tid}:ctry:${country}`) % 17) - 8) / 100;
        const rate = Math.min(0.65, Math.max(0.15, summary.repeatingPct / 100 + variance));
        const repeatingUsers = Math.round(totalUsers * rate);
        const retentionRate = Math.round((repeatingUsers / Math.max(1, totalUsers)) * 100);
        const avgLtv = Math.round(summary.avgCohortLtv * (0.85 + rate * 0.65));
        return { country, totalUsers, repeatingUsers, retentionRate, avgLtv };
      })
      .sort((a, b) => b.totalUsers - a.totalUsers)
      .slice(0, 10);
  }, [traders, tid, summary.repeatingPct, summary.avgCohortLtv]);

  const countryColumns: Column<CountryStat>[] = [
    { key: "country", header: "Country", cell: (r) => <span className="font-medium">{r.country}</span>, sortValue: (r) => r.country },
    { key: "totalUsers", header: `Total ${plural(term("trader"))}`, cell: (r) => r.totalUsers, sortValue: (r) => r.totalUsers, numeric: true },
    {
      key: "repeatingUsers",
      header: `Repeating ${plural(term("trader"))}`,
      cell: (r) => <span className="text-emerald-600 dark:text-emerald-400">{r.repeatingUsers}</span>,
      sortValue: (r) => r.repeatingUsers,
      numeric: true,
    },
    {
      key: "avgLtv",
      header: "Avg Cohort LTV",
      cell: (r) => <span className="font-mono text-xs font-medium tabular-nums">{fmt(r.avgLtv)}</span>,
      sortValue: (r) => r.avgLtv,
      numeric: true,
    },
    {
      key: "retentionRate",
      header: "Repeat Rate",
      cell: (r) => (
        <Badge
          variant="outline"
          className={r.retentionRate >= 30 ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" : "border-amber-500/40 text-amber-700 dark:text-amber-400"}
        >
          {r.retentionRate}%
        </Badge>
      ),
      sortValue: (r) => r.retentionRate,
      numeric: true,
    },
  ];

  const handleExport = () => {
    exportToCsv(
      cohorts,
      [
        { key: "cohort", header: "Cohort", value: (r) => r.cohort },
        { key: "startCount", header: "Start Traders", value: (r) => r.startCount },
        { key: "m0", header: "Month 0 %", value: (r) => r.m0 },
        { key: "d30", header: "+30d %", value: (r) => r.d30 ?? "" },
        { key: "d60", header: "+60d %", value: (r) => r.d60 ?? "" },
        { key: "d90", header: "+90d %", value: (r) => r.d90 ?? "" },
        { key: "d180", header: "+180d %", value: (r) => r.d180 ?? "" },
        { key: "resetRatePct", header: "Post-Breach Reset Rate %", value: (r) => r.resetRatePct },
        { key: "cohortLtv", header: `Cohort LTV (${currency})`, value: (r) => r.cohortLtv },
      ],
      `retention-cohorts-${tid}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const strongestD30 = [...cohorts].sort((a, b) => (b.d30 ?? 0) - (a.d30 ?? 0))[0];

  return (
    <Page>
      <PageHeader
        title={`${term("trader")} Retention & Cohort LTV`}
        description={`Real Month-0 to +180d cohort decay, post-breach reset behavior, and LTV across ${plural(term("trader")).toLowerCase()}.`}
        icon={Repeat}
        actions={
          <Button size="sm" variant="outline" onClick={handleExport}>
            <Download className="mr-1 h-4 w-4" /> Export Cohorts CSV
          </Button>
        }
      />
      <PageContent>
        <PageAsyncBoundary loading={loading} error={error} onRetry={retry} hasData={data !== undefined} loadingLabel="Loading retention…">
          {/* KPI row — 6 retention + prop reset + LTV metrics */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <MetricCard label="+30d Retention" value={`${summary.avg30d}%`} deltaLabel="of M0 baseline" icon={TrendingUp} tone="positive" />
            <MetricCard label="+90d Retention" value={`${summary.avg90d}%`} deltaLabel="matured cohorts" icon={TrendingUp} tone={summary.avg90d >= 40 ? "positive" : "warning"} />
            <MetricCard label="+180d Retention" value={`${summary.avg180d}%`} deltaLabel="6-month tail" icon={TrendingUp} tone="warning" />
            <MetricCard label="Post-Breach Reset Rate" value={`${summary.avgResetRate}%`} deltaLabel="re-entry within 14d" icon={RotateCcw} tone="positive" />
            <MetricCard label="Avg Cohort LTV" value={fmt(summary.avgCohortLtv)} deltaLabel={`${summary.challengesPerUser} ${plural(term("challenge")).toLowerCase()}/user`} icon={DollarSign} tone="positive" />
            <MetricCard label={`Repeating ${plural(term("trader"))}`} value={`${summary.repeatingPct}%`} deltaLabel={`${repeatingCount} of ${traders.length}`} icon={Sparkles} tone="default" />
          </div>

          {/* Visualization row — cohort matrix + donut */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Cohort retention matrix */}
            <div className="rounded-lg border bg-card p-4 lg:col-span-2">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-foreground">Retention Cohort Matrix — Month 0 to +180d</p>
                  <p className="text-xs text-muted-foreground">
                    Month 0 = 100% acquisition baseline; subsequent columns track real active/repeat decay, reset rate, and cumulative LTV.
                  </p>
                </div>
                <Badge variant="outline" className="text-[10px]">Tenant-scoped</Badge>
              </div>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40">
                    <tr className="text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2">Cohort</th>
                      <th className="px-2.5 py-2 text-right">Start</th>
                      <th className="px-2.5 py-2 text-right">M0</th>
                      <th className="px-2.5 py-2 text-right">+30d</th>
                      <th className="px-2.5 py-2 text-right">+60d</th>
                      <th className="px-2.5 py-2 text-right">+90d</th>
                      <th className="px-2.5 py-2 text-right">+180d</th>
                      <th className="px-2.5 py-2 text-right">Reset %</th>
                      <th className="px-3 py-2 text-right">Cohort LTV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cohorts.map((row) => (
                      <tr key={row.cohort} className="border-t last:border-0 hover:bg-muted/20">
                        <td className="px-3 py-2 font-medium text-foreground">{row.cohort}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums text-muted-foreground">{row.startCount}</td>
                        <td className="px-2.5 py-2 text-right font-semibold tabular-nums text-foreground bg-muted/25">
                          {row.m0}%
                        </td>
                        <td className={cn("px-2.5 py-2 text-right font-semibold tabular-nums", retentionTone(row.d30))}>
                          {row.d30 === null ? "—" : `${row.d30}%`}
                        </td>
                        <td className={cn("px-2.5 py-2 text-right font-semibold tabular-nums", retentionTone(row.d60))}>
                          {row.d60 === null ? "—" : `${row.d60}%`}
                        </td>
                        <td className={cn("px-2.5 py-2 text-right font-semibold tabular-nums", retentionTone(row.d90))}>
                          {row.d90 === null ? "—" : `${row.d90}%`}
                        </td>
                        <td className={cn("px-2.5 py-2 text-right font-semibold tabular-nums", retentionTone(row.d180))}>
                          {row.d180 === null ? "—" : `${row.d180}%`}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono font-medium tabular-nums text-teal-700 dark:text-teal-400">
                          {row.resetRatePct}%
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-foreground">
                          {fmt(row.cohortLtv)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">
                Immature horizons display &ldquo;—&rdquo; until cohorts complete the elapsed window. Post-breach reset rate tracks 14-day repurchase conversion.
              </p>
            </div>

            {/* New vs Repeating donut */}
            <div className="rounded-lg border bg-card p-4">
              <p className="mb-2 text-sm font-medium text-foreground">New vs repeating customers</p>
              <DonutSeries
                data={newVsRepeat}
                height={220}
                formatValue={(v) => formatCompact(v)}
              />
            </div>
          </div>

          {/* Challenges per user bar */}
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-2 text-sm font-medium text-foreground">{plural(term("challenge"))} per {term("trader").toLowerCase()} — distribution</p>
            <BarSeries
              data={challengesDistribution}
              xKey="label"
              yKey="value"
              color={TERRA.teal}
              height={240}
              formatValue={(v) => formatCompact(Number(v))}
            />
          </div>

          {/* Top countries table */}
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-3 flex items-center gap-1.5 text-sm font-medium">
              <Globe className="h-4 w-4 text-muted-foreground" />
              Top countries by retention &amp; LTV
            </p>
            <DataTable
              columns={countryColumns}
              data={topCountries}
              rowKey={(r) => r.country}
              emptyTitle="No retention data yet"
              emptyDescription="Country retention appears once traders have activity across periods."
              pageSize={10}
            />
          </div>

          {/* Summary insights card */}
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4">
            <div className="mb-2 flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <p className="text-sm font-medium text-primary">Summary insights</p>
            </div>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                <span>
                  <strong className="font-medium text-foreground">Average +30d retention is {summary.avg30d}%</strong> — {strongestD30?.cohort} leads at {strongestD30?.d30}% (+30d) with {fmt(strongestD30?.cohortLtv ?? summary.avgCohortLtv)} cohort LTV.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                <span>
                  <strong className="font-medium text-foreground">Post-breach reset rate sits at {summary.avgResetRate}%</strong> — {summary.repeatingPct}% repeating {plural(term("trader")).toLowerCase()} drive {summary.challengesPerUser} {plural(term("challenge")).toLowerCase()}/user. Automated 15% recovery coupons within 48h of breach can lift LTV further.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                <span>
                  <strong className="font-medium text-foreground">+180d tail retention stabilizes at {summary.avg180d}%</strong> — cohorts that survive past +90d ({summary.avg90d}%) show markedly lower churn once they enter funded scaling tiers.
                </span>
              </li>
            </ul>
          </div>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
