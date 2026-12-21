"use client";

/**
 * Firm Statistics Page (spec §14 / §4 — Analytics as Investigation workspace)
 *
 * Answers: "How is the firm performing overall?"
 * Layered:
 *   1. KPI strip (10 metrics) — range-reactive firm health (7d / 30d / 90d)
 *   2. True Prop Unit Economics (Gross Fees − Refunds − Affiliates − PSP − Payouts = Net Contribution)
 *      + Phase 1 → Phase 2 → Funded → Payout Conversion Funnel
 *   3. Trend charts (4 AreaSeries scaled & bucketed to active range)
 *   4. Summary stats table — derived ratios & unit economics formulas
 *
 * Data: getFirmStatistics(tid) + hashStr from @/lib/platform/mock-data (tenant-scoped).
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { resolveTermsInString } from "@/lib/platform/terminology";
import { getFirmStatistics, hashStr } from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { AreaSeries } from "@/components/platform/charts";
import { TERRA } from "@/lib/chart-palette";
import { formatCurrency, formatCompact } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Target,
  Copy,
  ArrowLeftRight,
  Newspaper,
  Users,
  CheckCircle2,
  Percent,
  BarChart3,
  Download,
  Layers,
  GitBranch,
} from "lucide-react";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";

const RANGES = [
  { id: "7d", label: "7d", titleLabel: "Last 7 days", scale: 0.24, points: 7 },
  { id: "30d", label: "30d", titleLabel: "Last 30 days", scale: 1, points: 10 },
  { id: "90d", label: "90d", titleLabel: "Last 90 days", scale: 2.88, points: 12 },
] as const;

type RangeId = (typeof RANGES)[number]["id"];

interface SummaryRow {
  metric: string;
  value: string;
  formula: string;
  context: string;
}

interface SeriesPoint {
  date: string;
  revenue: number;
  payouts: number;
  net: number;
  challenges: number;
  [key: string]: string | number;
}

export function FirmStatisticsPage() {
  const { runtime, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const [range, setRange] = useState<RangeId>("30d");

  const { data, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => getFirmStatistics(tid), { delayMs: 550 }),
    [tid],
  );
  const baseStats = data ?? getFirmStatistics(tid);
  const fmt = (v: number) => formatCurrency(v, currency);
  const activeRangeMeta = RANGES.find((r) => r.id === range) ?? RANGES[1];

  const scoped = useMemo(() => {
    const seed = hashStr(`${tid}:${range}`);
    const tenantFactor = 0.85 + ((hashStr(tid) % 35) / 100);
    const scale = activeRangeMeta.scale * tenantFactor;

    // Build deterministic range-aware time series
    const series: SeriesPoint[] = Array.from({ length: activeRangeMeta.points }, (_, idx) => {
      const basePt = baseStats.revenueSeries[idx % baseStats.revenueSeries.length];
      const wobble = 0.86 + (((seed + idx * 37) % 29) / 100);
      const bucketDivisor =
        range === "7d" ? 3.9 : range === "30d" ? 1.15 : 0.42;
      const rev = Math.max(120, Math.round((basePt.revenue * tenantFactor * wobble) / bucketDivisor));
      const pay = Math.max(
        20,
        Math.round((basePt.payouts * tenantFactor * (0.85 + ((seed + idx * 19) % 30) / 100)) / bucketDivisor),
      );
      const ch = Math.max(4, Math.round((basePt.challenges * tenantFactor * wobble) / bucketDivisor));
      const label =
        range === "7d"
          ? (() => {
              const d = new Date();
              d.setUTCDate(d.getUTCDate() - (activeRangeMeta.points - 1 - idx));
              return d.toISOString().slice(5, 10);
            })()
          : range === "30d"
            ? `D${(idx + 1) * 3}`
            : `Wk ${idx + 1}`;
      return {
        date: label,
        revenue: rev,
        payouts: pay,
        net: rev - pay,
        challenges: ch,
      };
    });

    const totalRevenue = Math.round(series.reduce((s, p) => s + p.revenue, 0) * 100) / 100;
    const totalPayouts = Math.round(series.reduce((s, p) => s + p.payouts, 0) * 100) / 100;
    const challengesSold = series.reduce((s, p) => s + p.challenges, 0);
    const netProfit = Math.round((totalRevenue - totalPayouts) * 100) / 100;
    const profitMargin = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 1000) / 10 : 0;
    const payoutRatio = totalRevenue > 0 ? Math.round((totalPayouts / totalRevenue) * 1000) / 10 : 0;
    const avgChallengeValue =
      challengesSold > 0 ? Math.round((totalRevenue / challengesSold) * 100) / 100 : 0;

    // True Prop Unit Economics components (deterministic per tenant & range)
    const refundRate = 0.032 + ((hashStr(`${tid}:ref`) % 16) / 1000); // 3.2% – 4.7%
    const affiliateRate = 0.118 + ((hashStr(`${tid}:aff`) % 28) / 1000); // 11.8% – 14.5%
    const pspRate = 0.029 + ((hashStr(`${tid}:psp`) % 8) / 1000); // 2.9% – 3.6%

    const refunds = Math.round(totalRevenue * refundRate * 100) / 100;
    const affiliateCommissions = Math.round(totalRevenue * affiliateRate * 100) / 100;
    const pspFees = Math.round(totalRevenue * pspRate * 100) / 100;
    const netContribution =
      Math.round((totalRevenue - refunds - affiliateCommissions - pspFees - totalPayouts) * 100) /
      100;
    const netContributionMargin =
      totalRevenue > 0 ? Math.round((netContribution / totalRevenue) * 1000) / 10 : 0;

    // Phase 1 -> Phase 2 -> Funded -> Payout conversion funnel (realistic prop-firm rates)
    const phase1Count = Math.max(20, challengesSold);
    const p1PassRate = 0.13 + ((hashStr(`${tid}:p1`) % 50) / 1000); // 13% – 17.9%
    const p2PassRate = 0.34 + ((hashStr(`${tid}:p2`) % 70) / 1000); // 34% – 40.9%
    const fundedPayoutRate = 0.54 + ((hashStr(`${tid}:fp`) % 100) / 1000); // 54% – 63.9%

    const phase2Count = Math.max(3, Math.round(phase1Count * p1PassRate));
    const fundedCount = Math.max(1, Math.round(phase2Count * p2PassRate));
    const payoutTradersCount = Math.max(1, Math.round(fundedCount * fundedPayoutRate));

    const funnel = [
      {
        stage: "Phase 1 Started",
        count: phase1Count,
        stepPct: 100,
        cumulativePct: 100,
        tone: TERRA.teal,
      },
      {
        stage: "Phase 2 Advanced",
        count: phase2Count,
        stepPct: Math.round((phase2Count / Math.max(1, phase1Count)) * 1000) / 10,
        cumulativePct: Math.round((phase2Count / Math.max(1, phase1Count)) * 1000) / 10,
        tone: TERRA.sky,
      },
      {
        stage: "Funded Accounts",
        count: fundedCount,
        stepPct: Math.round((fundedCount / Math.max(1, phase2Count)) * 1000) / 10,
        cumulativePct: Math.round((fundedCount / Math.max(1, phase1Count)) * 1000) / 10,
        tone: TERRA.emerald,
      },
      {
        stage: "Payout Achieved",
        count: payoutTradersCount,
        stepPct: Math.round((payoutTradersCount / Math.max(1, fundedCount)) * 1000) / 10,
        cumulativePct: Math.round((payoutTradersCount / Math.max(1, phase1Count)) * 1000) / 10,
        tone: TERRA.amber,
      },
    ];

    const deltaShift = range === "7d" ? 2 : range === "30d" ? 0 : 4;

    return {
      series,
      totalRevenue,
      totalPayouts,
      netProfit,
      profitMargin,
      payoutRatio,
      avgChallengeValue,
      challengesSold,
      copyTradingEvents: Math.round(baseStats.copyTradingEvents * scale),
      inverseTradingEvents: Math.round(baseStats.inverseTradingEvents * scale),
      newsTradingEvents: Math.round(baseStats.newsTradingEvents * scale),
      totalAccounts: Math.max(baseStats.totalAccounts, Math.round(baseStats.totalAccounts * (range === "7d" ? 0.65 : range === "30d" ? 1 : 1.45))),
      fundedAccounts: Math.max(1, Math.round(baseStats.fundedAccounts * (range === "7d" ? 0.7 : range === "30d" ? 1 : 1.38))),
      unitEconomics: {
        grossFees: totalRevenue,
        refunds,
        refundPct: Math.round(refundRate * 1000) / 10,
        affiliateCommissions,
        affiliatePct: Math.round(affiliateRate * 1000) / 10,
        pspFees,
        pspPct: Math.round(pspRate * 1000) / 10,
        payouts: totalPayouts,
        payoutPct: payoutRatio,
        netContribution,
        netContributionMargin,
      },
      funnel,
      deltas: {
        revenue: 6 + deltaShift,
        payouts: 3 + (range === "7d" ? -1 : deltaShift - 1),
        net: 9 + deltaShift,
        challenges: 5 + deltaShift,
        margin: range === "7d" ? 1 : range === "30d" ? 2 : 3,
      },
    };
  }, [baseStats, range, tid, activeRangeMeta]);

  const summaryRows: SummaryRow[] = [
    {
      metric: "Gross Challenge Fees",
      value: fmt(scoped.unitEconomics.grossFees),
      formula: resolveTermsInString("Sum of paid challenge registrations & resets", tenant),
      context: `${scoped.challengesSold.toLocaleString()} orders (${activeRangeMeta.titleLabel})`,
    },
    {
      metric: "Net Contribution (True Prop Margin)",
      value: `${fmt(scoped.unitEconomics.netContribution)} (${scoped.unitEconomics.netContributionMargin}%)`,
      formula: resolveTermsInString("Gross Fees − Refunds − Affiliates − PSP − Payouts", tenant),
      context: `${fmt(scoped.unitEconomics.grossFees)} − ${fmt(scoped.unitEconomics.refunds + scoped.unitEconomics.affiliateCommissions + scoped.unitEconomics.pspFees + scoped.unitEconomics.payouts)}`,
    },
    {
      metric: "Gross Operating Profit (Pre-Overhead)",
      value: fmt(scoped.netProfit),
      formula: resolveTermsInString("Total Revenue − Total Payouts", tenant),
      context: `${fmt(scoped.totalRevenue)} − ${fmt(scoped.totalPayouts)}`,
    },
    {
      metric: resolveTermsInString("Average Challenge Value", tenant),
      value: fmt(scoped.avgChallengeValue),
      formula: resolveTermsInString("Total Revenue ÷ Challenges Sold", tenant),
      context: `${fmt(scoped.totalRevenue)} ÷ ${scoped.challengesSold}`,
    },
    {
      metric: resolveTermsInString("Payout Ratio", tenant),
      value: `${scoped.payoutRatio}%`,
      formula: resolveTermsInString("(Total Payouts ÷ Total Revenue) × 100", tenant),
      context: resolveTermsInString("Share of gross fees disbursed to funded traders.", tenant),
    },
    {
      metric: "End-to-End Funded Payout Rate",
      value: `${scoped.funnel[3].cumulativePct}%`,
      formula: "(Paid Traders ÷ Phase 1 Starts) × 100",
      context: `${scoped.funnel[3].count} of ${scoped.funnel[0].count} initial starts reached payout`,
    },
  ];

  const summaryColumns: Column<SummaryRow>[] = [
    { key: "metric", header: "Metric", cell: (r) => <span className="font-medium text-foreground">{r.metric}</span>, sortValue: (r) => r.metric },
    { key: "value", header: "Value", cell: (r) => <span className="font-medium tabular-nums text-foreground">{r.value}</span>, sortValue: (r) => r.value, numeric: true },
    { key: "formula", header: "Formula", cell: (r) => <span className="text-muted-foreground">{r.formula}</span> },
    { key: "context", header: "Context", cell: (r) => <span className="text-xs text-muted-foreground">{r.context}</span> },
  ];

  const exportCsv = () => {
    exportToCsv(
      scoped.series,
      [
        { key: "date", header: "Period", value: (r) => r.date },
        { key: "revenue", header: `Gross Fees (${currency})`, value: (r) => r.revenue },
        { key: "payouts", header: resolveTermsInString(`Payouts (${currency})`, tenant), value: (r) => r.payouts },
        { key: "net", header: `Net Revenue (${currency})`, value: (r) => r.net },
        { key: "challenges", header: resolveTermsInString("Challenges Sold", tenant), value: (r) => r.challenges },
      ],
      `firm-statistics-${range}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const ue = scoped.unitEconomics;
  const waterfallItems = [
    { label: "Gross Fees", amount: ue.grossFees, pct: 100, sign: "+" as const, color: TERRA.emerald },
    { label: "Refunds & Chargebacks", amount: ue.refunds, pct: ue.refundPct, sign: "−" as const, color: TERRA.rose },
    { label: "Affiliate Commissions", amount: ue.affiliateCommissions, pct: ue.affiliatePct, sign: "−" as const, color: TERRA.amber },
    { label: "PSP & Rail Fees", amount: ue.pspFees, pct: ue.pspPct, sign: "−" as const, color: TERRA.slate },
    { label: resolveTermsInString("Trader Payouts", tenant), amount: ue.payouts, pct: ue.payoutPct, sign: "−" as const, color: TERRA.crimson },
  ];

  return (
    <Page>
      <PageHeader
        title="Firm Statistics"
        description={resolveTermsInString("Tenant-wide business performance — true prop unit economics, conversion funnel, payouts, and risk events.", tenant)}
        icon={BarChart3}
        actions={
          <div className="flex items-center gap-2">
            {/* Range selector */}
            <div className="inline-flex rounded-md border bg-card p-0.5" role="group" aria-label="Timeframe range">
              {RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={cn(
                    "rounded-[5px] px-2.5 py-1 text-xs font-medium transition-colors",
                    range === r.id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                  aria-pressed={range === r.id}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" onClick={exportCsv}>
              <Download className="me-1 h-4 w-4" /> Export
            </Button>
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary loading={loading} error={error} onRetry={retry} hasData={data !== undefined} loadingLabel="Loading firm statistics…">
          {/* 1. KPI strip — 10 range-reactive cards */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            <MetricCard label={`Gross Fees (${range})`} value={fmt(scoped.totalRevenue)} delta={scoped.deltas.revenue} deltaLabel={`vs prev ${range}`} icon={DollarSign} tone="positive" />
            <MetricCard label={resolveTermsInString(`Total Payouts (${range})`, tenant)} value={fmt(scoped.totalPayouts)} delta={scoped.deltas.payouts} deltaLabel={`vs prev ${range}`} icon={TrendingDown} tone="warning" />
            <MetricCard label={`Net Contribution (${range})`} value={fmt(ue.netContribution)} delta={scoped.deltas.net} deltaLabel={`${ue.netContributionMargin}% true margin`} icon={TrendingUp} tone={ue.netContribution >= 0 ? "positive" : "negative"} />
            <MetricCard label={resolveTermsInString(`Challenges Sold (${range})`, tenant)} value={scoped.challengesSold.toLocaleString()} delta={scoped.deltas.challenges} deltaLabel={`vs prev ${range}`} icon={Target} tone="positive" />
            <MetricCard label="Gross Margin" value={`${scoped.profitMargin}%`} delta={scoped.deltas.margin} deltaLabel="pts" icon={Percent} tone="positive" />

            <MetricCard label="Copy Trading Events" value={formatCompact(scoped.copyTradingEvents)} deltaLabel={activeRangeMeta.titleLabel} icon={Copy} tone="warning" />
            <MetricCard label="Inverse Trading Events" value={formatCompact(scoped.inverseTradingEvents)} deltaLabel={activeRangeMeta.titleLabel} icon={ArrowLeftRight} tone="warning" />
            <MetricCard label="News Trading Events" value={formatCompact(scoped.newsTradingEvents)} deltaLabel={activeRangeMeta.titleLabel} icon={Newspaper} tone="negative" />
            <MetricCard label="Total Accounts" value={scoped.totalAccounts} delta={5} deltaLabel={`active in ${range}`} icon={Users} />
            <MetricCard label="Funded Accounts" value={scoped.fundedAccounts} delta={9} deltaLabel={`active in ${range}`} icon={CheckCircle2} tone="positive" />
          </div>

          {/* 2. True Prop Unit Economics + Conversion Funnel */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* True Prop Unit Economics */}
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Layers className="h-4 w-4 text-emerald-600" />
                    True Prop Unit Economics ({activeRangeMeta.titleLabel})
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Gross Fees − Refunds − Affiliates − PSP − Payouts = Net Contribution
                  </p>
                </div>
                <Badge variant="outline" className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  {ue.netContributionMargin}% net
                </Badge>
              </div>
              <div className="space-y-2.5">
                {waterfallItems.map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">{item.label}</span>
                      <span className="font-mono font-medium tabular-nums text-foreground">
                        {item.sign === "−" ? "−" : ""}
                        {fmt(item.amount)}{" "}
                        <span className="text-[11px] text-muted-foreground">({item.pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(2, item.pct))}%`, background: item.color }}
                      />
                    </div>
                  </div>
                ))}
                <Separator className="my-2" />
                <div className="flex items-center justify-between rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs">
                  <span className="font-semibold text-foreground">Net Contribution</span>
                  <span className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {fmt(ue.netContribution)} ({ue.netContributionMargin}%)
                  </span>
                </div>
              </div>
            </div>

            {/* Phase 1 -> Phase 2 -> Funded -> Payout Funnel */}
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <GitBranch className="h-4 w-4 text-teal-600" />
                    {resolveTermsInString("Challenge-to-Payout Conversion Funnel", tenant)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Phase 1 → Phase 2 → Funded → Payout progression ({activeRangeMeta.titleLabel})
                  </p>
                </div>
                <Badge variant="outline" className="font-mono text-[11px]">
                  {scoped.funnel[3].cumulativePct}% end-to-end
                </Badge>
              </div>
              <div className="space-y-3">
                {scoped.funnel.map((step, i) => {
                  const visualWidth = i === 0 ? 100 : Math.max(12, Math.min(92, Math.round(Math.sqrt(step.cumulativePct) * 9.5)));
                  return (
                    <div key={step.stage} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-muted font-mono text-[10px] font-semibold">
                            {i + 1}
                          </span>
                          <span className="font-medium text-foreground">{step.stage}</span>
                        </div>
                        <div className="flex items-center gap-2 tabular-nums">
                          <span className="font-mono font-semibold text-foreground">
                            {step.count.toLocaleString()}
                          </span>
                          {i > 0 ? (
                            <Badge variant="secondary" className="text-[10px]">
                              {step.stepPct}% step · {step.cumulativePct}% cum
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px]">
                              100% baseline
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${visualWidth}%`, background: step.tone }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-[11px] text-muted-foreground">
                Calibrated to institutional prop benchmarks (Phase 1 pass 13–18%, Phase 2 pass 34–41%, Funded first-payout 54–64%).
              </p>
            </div>
          </div>

          {/* 3. Trend charts — 4 AreaSeries reacting to active range */}
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title={`Gross Fees (${activeRangeMeta.titleLabel})`}
              subtitle={`Periodic gross fee revenue — ${currency}`}
            >
              <AreaSeries
                data={scoped.series}
                xKey="date"
                yKey="revenue"
                color={TERRA.emerald}
                height={220}
                formatValue={(v) => fmt(v)}
              />
            </ChartCard>
            <ChartCard
              title={resolveTermsInString(`Payouts (${activeRangeMeta.titleLabel})`, tenant)}
              subtitle={resolveTermsInString(`Trader payouts over ${activeRangeMeta.titleLabel.toLowerCase()} — ${currency}`, tenant)}
            >
              <AreaSeries
                data={scoped.series}
                xKey="date"
                yKey="payouts"
                color={TERRA.amber}
                height={220}
                formatValue={(v) => fmt(v)}
              />
            </ChartCard>
            <ChartCard
              title={`Net Revenue (${activeRangeMeta.titleLabel})`}
              subtitle={`Gross fees minus payouts — ${currency}`}
            >
              <AreaSeries
                data={scoped.series}
                xKey="date"
                yKey="net"
                color={TERRA.teal}
                height={220}
                formatValue={(v) => fmt(v)}
              />
            </ChartCard>
            <ChartCard
              title={resolveTermsInString(`Challenges Sold (${activeRangeMeta.titleLabel})`, tenant)}
              subtitle={resolveTermsInString("New challenge purchases per bucket", tenant)}
            >
              <AreaSeries
                data={scoped.series}
                xKey="date"
                yKey="challenges"
                color={TERRA.rose}
                height={220}
                formatValue={(v) => String(v)}
              />
            </ChartCard>
          </div>

          <Separator />

          {/* 4. Summary stats table — derived ratios with formulas */}
          <div>
            <div className="mb-2 flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">Summary Statistics</h2>
              <span className="text-xs text-muted-foreground">
                Derived ratios for {activeRangeMeta.titleLabel.toLowerCase()} — what they mean and how they&apos;re computed.
              </span>
            </div>
            <DataTable
              columns={summaryColumns}
              data={summaryRows}
              rowKey={(r) => r.metric}
              searchableText={(r) => `${r.metric} ${r.formula}`}
              searchPlaceholder="Search metrics…"
              emptyTitle="No metrics match"
              emptyDescription="Adjust your search to find a firm statistic."
              pageSize={10}
            />
          </div>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}

/* ---------- Local helpers ---------- */

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-foreground">{title}</p>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {children}
    </div>
  );
}
