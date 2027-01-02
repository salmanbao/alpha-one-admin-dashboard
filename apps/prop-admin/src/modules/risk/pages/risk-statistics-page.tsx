"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  DollarSign,
  Download,
  Globe,
  Lock,
  Ruler,
  Settings2,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency, formatCompact } from "@/components/platform/status";
import { BarSeries, LineSeries, AreaSeries } from "@/components/platform/charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantChallenges,
  getTenantPayouts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver, plural, resolveTermsInString } from "@/lib/platform/terminology";
import { effectiveBreachStatus, useBreachVersion } from "../breach-store";
import {
  DEFAULT_RISK_STATS_BENCHMARKS,
  buildRiskStatisticsCsvRows,
  computeRiskStatisticsReport,
  simulateActuarialStress,
  type ChallengeStatRow,
  type CountryStatRow,
  type RiskStatsBenchmarkConfig,
  type RiskStatsDateRange,
  type SizeBandStatRow,
} from "../risk-statistics-logic";
import {
  resetRiskStatsBenchmarks,
  updateRiskStatsBenchmarks,
  useRiskStatisticsOpsState,
} from "../risk-statistics-ops-store";

export function RiskStatisticsPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const breachVersion = useBreachVersion();
  const ops = useRiskStatisticsOpsState();

  const [tab, setTab] = useState<"challenge" | "country" | "size" | "funnel">("challenge");
  const [range, setRange] = useState<RiskStatsDateRange>("all");

  // 2-Lever Actuarial Stress Simulator
  const [salesDropPct, setSalesDropPct] = useState(0);
  const [payoutSurgePct, setPayoutSurgePct] = useState(0);

  // Benchmarks Dialog
  const [benchmarksOpen, setBenchmarksOpen] = useState(false);
  const [draftBenchmarks, setDraftBenchmarks] =
    useState<RiskStatsBenchmarkConfig>(ops.benchmarks);

  const challenges = useMemo(() => getTenantChallenges(tid), [tid]);
  const payouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const breaches = useMemo(() => {
    void breachVersion;
    return getTenantBreaches(tid).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
  }, [tid, breachVersion]);

  const report = useMemo(
    () =>
      computeRiskStatisticsReport({
        challenges,
        payouts,
        traders,
        accounts,
        breaches,
        range,
        benchmarks: ops.benchmarks,
      }),
    [challenges, payouts, traders, accounts, breaches, range, ops.benchmarks],
  );

  const stress = useMemo(
    () =>
      simulateActuarialStress(
        report.totalRevenueUsd,
        report.totalDisbursedPayoutsUsd,
        salesDropPct,
        payoutSurgePct,
      ),
    [report.totalRevenueUsd, report.totalDisbursedPayoutsUsd, salesDropPct, payoutSurgePct],
  );

  const countryBarData = useMemo(
    () =>
      [...report.countryRows]
        .sort((a, b) => b.revenueUsd - a.revenueUsd)
        .slice(0, 8)
        .map((r) => ({ country: r.country, revenue: r.revenueUsd })),
    [report.countryRows],
  );

  const sizeAreaData = useMemo(
    () =>
      report.sizeRows.map((r) => ({
        range: r.range,
        funded: r.funded,
        revenue: r.revenueUsd,
      })),
    [report.sizeRows],
  );

  const openBenchmarks = () => {
    setDraftBenchmarks({ ...ops.benchmarks });
    setBenchmarksOpen(true);
  };

  const handleSaveBenchmarks = () => {
    if (!canConfigure) return;
    updateRiskStatsBenchmarks(
      {
        challengeFeeRatePct: Math.max(0.05, Math.min(20, Number(draftBenchmarks.challengeFeeRatePct) || 0.6)),
        targetMinMarginPct: Math.max(0, Math.min(95, Number(draftBenchmarks.targetMinMarginPct) || 45)),
        maxHealthyPayoutRatioPct: Math.max(5, Math.min(150, Number(draftBenchmarks.maxHealthyPayoutRatioPct) || 55)),
        geoBreachAnomalyMultiplier: Math.max(1.1, Math.min(10, Number(draftBenchmarks.geoBreachAnomalyMultiplier) || 2)),
      },
      actorLabel,
    );
    setBenchmarksOpen(false);
    toast({
      title: "Actuarial benchmarks saved",
      description: "Cohort health, payout ratios, and anomaly flags refreshed.",
    });
  };

  const handleResetBenchmarks = () => {
    if (!canConfigure) return;
    resetRiskStatsBenchmarks(actorLabel);
    setDraftBenchmarks({ ...DEFAULT_RISK_STATS_BENCHMARKS });
    toast({
      title: "Benchmarks reset",
      description: "Restored default actuarial thresholds.",
    });
  };

  const exportTabCsv = () => {
    const rows = buildRiskStatisticsCsvRows(report, tab);
    exportToCsv(`risk-stats-${tab}-${tenant.slug}-${new Date().toISOString().slice(0, 10)}.csv`, rows);
    toast({
      title: "Tab CSV exported",
      description: `Downloaded ${rows.length} rows for ${tab}.`,
    });
  };

  const exportFullBriefCsv = () => {
    const rows = buildRiskStatisticsCsvRows(report, "all");
    exportToCsv(`risk-stats-full-brief-${tenant.slug}-${new Date().toISOString().slice(0, 10)}.csv`, rows);
    toast({
      title: "Full brief exported",
      description: `Downloaded ${rows.length} actuarial rows across all cohorts.`,
    });
  };

  const challengeColumns: Column<ChallengeStatRow>[] = [
    {
      key: "challengeType",
      header: `${term("challenge")} Type`,
      cell: (r) => <span className="font-medium">{r.challengeType}</span>,
      sortValue: (r) => r.challengeType,
    },
    { key: "totalStarts", header: "Starts", cell: (r) => r.totalStarts, sortValue: (r) => r.totalStarts, numeric: true },
    { key: "fundedRate", header: "Funded %", cell: (r) => `${r.fundedRatePct}% (${r.fundedAccounts})`, sortValue: (r) => r.fundedRatePct, numeric: true },
    { key: "breachRate", header: "Breached %", cell: (r) => `${r.breachRatePct}%`, sortValue: (r) => r.breachRatePct, numeric: true },
    { key: "revenue", header: "Fee Revenue", cell: (r) => formatCurrency(r.revenueUsd, currency), sortValue: (r) => r.revenueUsd, numeric: true },
    { key: "disbursed", header: `Disbursed ${plural(term("payout"))}`, cell: (r) => formatCurrency(r.disbursedPayoutsUsd, currency), sortValue: (r) => r.disbursedPayoutsUsd, numeric: true },
    { key: "payoutRatio", header: "Payout Ratio", cell: (r) => `${r.payoutRatioPct}%`, sortValue: (r) => r.payoutRatioPct, numeric: true },
    {
      key: "profitMargin",
      header: "Net Margin",
      cell: (r) => (
        <StatusBadge
          tone={r.health === "healthy" ? "success" : r.health === "watch" ? "warning" : "danger"}
        >
          {r.netMarginPct}%
        </StatusBadge>
      ),
      sortValue: (r) => r.netMarginPct,
      numeric: true,
    },
    { key: "avgPayout", header: "Avg Payout", cell: (r) => formatCurrency(r.avgPayoutUsd, currency), sortValue: (r) => r.avgPayoutUsd, numeric: true },
  ];

  const countryColumns: Column<CountryStatRow>[] = [
    { key: "country", header: "Country", cell: (r) => <span className="font-medium">{r.country}</span>, sortValue: (r) => r.country },
    { key: "traders", header: plural(term("trader")), cell: (r) => r.traders, sortValue: (r) => r.traders, numeric: true },
    { key: "funded", header: "Funded %", cell: (r) => `${r.fundedRatePct}% (${r.funded})`, sortValue: (r) => r.fundedRatePct, numeric: true },
    { key: "breached", header: "Breached %", cell: (r) => <span className={r.breached > 0 ? "text-rose-600 dark:text-rose-400" : ""}>{r.breachRatePct}% ({r.breached})</span>, sortValue: (r) => r.breachRatePct, numeric: true },
    { key: "revenue", header: "Fee Revenue", cell: (r) => formatCurrency(r.revenueUsd, currency), sortValue: (r) => r.revenueUsd, numeric: true },
    { key: "disbursed", header: "Disbursed", cell: (r) => formatCurrency(r.disbursedPayoutsUsd, currency), sortValue: (r) => r.disbursedPayoutsUsd, numeric: true },
    { key: "payoutRatio", header: "Payout Ratio", cell: (r) => `${r.payoutRatioPct}%`, sortValue: (r) => r.payoutRatioPct, numeric: true },
    { key: "net", header: "Net Contrib.", cell: (r) => <span className={r.netContributionUsd < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}>{formatCurrency(r.netContributionUsd, currency)}</span>, sortValue: (r) => r.netContributionUsd, numeric: true },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <StatusBadge tone={r.isAnomaly ? "danger" : "success"}>
          {r.isAnomaly ? "Watch / Anomaly" : "Healthy"}
        </StatusBadge>
      ),
      sortValue: (r) => (r.isAnomaly ? 0 : 1),
    },
  ];

  const sizeColumns: Column<SizeBandStatRow>[] = [
    { key: "range", header: "Size Range", cell: (r) => <span className="font-medium">{r.range}</span>, sortValue: (r) => r.range },
    { key: "accounts", header: "Accounts", cell: (r) => r.accounts, sortValue: (r) => r.accounts, numeric: true },
    { key: "funded", header: "Funded %", cell: (r) => `${r.fundedRatePct}% (${r.funded})`, sortValue: (r) => r.fundedRatePct, numeric: true },
    { key: "breached", header: "Breached %", cell: (r) => <span className={r.breached > 0 ? "text-rose-600 dark:text-rose-400" : ""}>{r.breachRatePct}% ({r.breached})</span>, sortValue: (r) => r.breachRatePct, numeric: true },
    { key: "revenue", header: "Fee Revenue", cell: (r) => formatCurrency(r.revenueUsd, currency), sortValue: (r) => r.revenueUsd, numeric: true },
    { key: "disbursed", header: "Disbursed", cell: (r) => formatCurrency(r.disbursedPayoutsUsd, currency), sortValue: (r) => r.disbursedPayoutsUsd, numeric: true },
    { key: "payoutRatio", header: "Payout Ratio", cell: (r) => `${r.payoutRatioPct}%`, sortValue: (r) => r.payoutRatioPct, numeric: true },
    {
      key: "margin",
      header: "Net Margin",
      cell: (r) => (
        <StatusBadge
          tone={
            r.netMarginPct < 0
              ? "danger"
              : r.netMarginPct < ops.benchmarks.targetMinMarginPct
                ? "warning"
                : "success"
          }
        >
          {r.netMarginPct}%
        </StatusBadge>
      ),
      sortValue: (r) => r.netMarginPct,
      numeric: true,
    },
  ];

  const feePerThousand = (ops.benchmarks.challengeFeeRatePct * 10).toFixed(2);

  return (
    <Page>
      <PageHeader
        title="Risk Analysis"
        description={resolveTermsInString("Actuarial payout ratios, cohort margins, evaluation-to-payout funnel, and breach cause diagnostics.", tenant)}
        icon={ShieldCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={range}
              onChange={(e) => setRange(e.target.value as RiskStatsDateRange)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              aria-label="Date range"
            >
              <option value="all">All time</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="1y">Last year</option>
            </select>
            <Button size="sm" variant="outline" onClick={openBenchmarks} className="h-8 gap-1.5 text-xs">
              <Settings2 className="h-3.5 w-3.5" />
              Benchmarks
            </Button>
            <Button size="sm" variant="outline" onClick={exportTabCsv} className="h-8 gap-1.5 text-xs">
              <Download className="h-3.5 w-3.5" />
              Export Tab CSV
            </Button>
            <Button size="sm" variant="outline" onClick={exportFullBriefCsv} className="h-8 gap-1.5 text-xs">
              <Download className="h-3.5 w-3.5" />
              Full Brief CSV
            </Button>
            <Button size="sm" variant="ghost" onClick={() => navigate("risk-hub")} className="h-8 gap-1 text-xs">
              Risk Hub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {/* 4-Card Live KPI Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Gross Fee Revenue"
            value={formatCurrency(report.totalRevenueUsd, currency)}
            deltaLabel={`${ops.benchmarks.challengeFeeRatePct}% rate across ${challenges.length} starts`}
            icon={DollarSign}
            tone="positive"
          />
          <MetricCard
            label={`Disbursed ${plural(term("payout"))}`}
            value={formatCurrency(report.totalDisbursedPayoutsUsd, currency)}
            deltaLabel={`Ratio ${report.overallPayoutRatioPct}% · Pending ${formatCurrency(report.totalPendingPayoutsUsd, currency)}`}
            icon={Wallet}
            tone={
              report.overallPayoutRatioPct > ops.benchmarks.maxHealthyPayoutRatioPct
                ? "negative"
                : "warning"
            }
          />
          <MetricCard
            label="Net Program Margin"
            value={`${report.overallMarginPct}%`}
            deltaLabel={`Target >= ${ops.benchmarks.targetMinMarginPct}% (excludes rejected/failed)`}
            icon={TrendingUp}
            tone={
              report.overallMarginPct >= ops.benchmarks.targetMinMarginPct
                ? "positive"
                : report.overallMarginPct >= 0
                  ? "warning"
                  : "negative"
            }
          />
          <MetricCard
            label="Funded Traders"
            value={report.totalFundedTraders}
            deltaLabel={`Pass ${report.overallPassRatePct}% · Breached ${report.overallBreachRatePct}%`}
            icon={Users}
            tone="info"
          />
        </div>

        {/* Cross-Desk Analytics Strip */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card px-3.5 py-2.5 text-xs">
          <span className="me-1 font-semibold text-muted-foreground">Deep-dive analytics:</span>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-revenue-loss")}>
            Revenue Loss <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-unprofitable-countries")}>
            Unprofitable Countries <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-highest-earners")}>
            Highest Earners <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("breaches")}>
            Breaches Register <ArrowUpRight className="h-3 w-3" />
          </Button>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList className="flex-wrap">
            <TabsTrigger value="challenge">{term("challenge")} Stats</TabsTrigger>
            <TabsTrigger value="country">Country-Wise</TabsTrigger>
            <TabsTrigger value="size">Account Size</TabsTrigger>
            <TabsTrigger value="funnel">Breach Causes &amp; Funnel</TabsTrigger>
          </TabsList>

          <TabsContent value="challenge">
            <div className="space-y-4 rounded-lg border bg-card p-3">
              <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {resolveTermsInString(`Grouped by challenge type — ${report.challengeRows.length} types`, tenant)}
                </span>
                <span>{report.rangedPayoutCount} payout record(s) in range</span>
              </div>
              <div className="rounded-lg bg-muted/30 p-4">
                <p className="mb-2 text-sm font-medium text-foreground">Weekly Disbursed Payout Trend</p>
                {report.weeklyTrend.length > 0 ? (
                  <LineSeries
                    data={report.weeklyTrend.map((p) => ({
                      label: p.label,
                      payout: p.payout,
                    }))}
                    xKey="label"
                    yKey="payout"
                    color="var(--brand-primary)"
                    height={220}
                    formatValue={(v) => formatCurrency(v, currency)}
                    label={`Disbursed payout trend across ${report.weeklyTrend.length} weekly buckets`}
                  />
                ) : (
                  <p className="py-10 text-center text-xs text-muted-foreground">
                    No disbursed payouts in the selected date range.
                  </p>
                )}
              </div>
              <DataTable
                columns={challengeColumns}
                data={report.challengeRows}
                rowKey={(r) => r.challengeType}
                emptyTitle="No challenge data yet"
                emptyDescription="Aggregated challenge stats appear after evaluations are created."
                pageSize={10}
              />
            </div>
          </TabsContent>

          <TabsContent value="country">
            <div className="space-y-4 rounded-lg border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5" />
                  {resolveTermsInString(`${report.countryRows.length} countries — consistent fee revenue basis`, tenant)}
                </span>
                <Button size="sm" variant="ghost" className="h-7 gap-1 text-[11px]" onClick={() => navigate("risk-unprofitable-countries")}>
                  Review Unprofitable Geos <ArrowUpRight className="h-3 w-3" />
                </Button>
              </div>
              <div className="rounded-lg bg-muted/30 p-4">
                <p className="mb-2 text-sm font-medium text-foreground">Top 8 Countries by Fee Revenue</p>
                <BarSeries
                  data={countryBarData}
                  xKey="country"
                  yKey="revenue"
                  color="var(--brand-primary)"
                  height={220}
                  formatValue={(v) => formatCurrency(v, currency)}
                  label={`Top 8 countries by fee revenue`}
                />
              </div>
              <DataTable
                columns={countryColumns}
                data={report.countryRows}
                rowKey={(r) => r.country}
                emptyTitle="No country data yet"
                emptyDescription="Country statistics populate once traders are onboarded."
                pageSize={10}
              />
            </div>
          </TabsContent>

          <TabsContent value="size">
            <div className="space-y-4 rounded-lg border bg-card p-3">
              <div className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                <Ruler className="h-3.5 w-3.5" />
                <span>Account balance ranges (5 institutional bands)</span>
              </div>
              <div className="rounded-lg bg-muted/30 p-4">
                <p className="mb-2 text-sm font-medium text-foreground">Fee Revenue by Account Size Band</p>
                <AreaSeries
                  data={sizeAreaData}
                  xKey="range"
                  yKey="revenue"
                  color="var(--brand-primary)"
                  height={220}
                  formatValue={(v) => formatCurrency(v, currency)}
                  label={`Account size bands fee revenue distribution`}
                />
              </div>
              <DataTable
                columns={sizeColumns}
                data={report.sizeRows}
                rowKey={(r) => r.range}
                emptyTitle="No account size data yet"
                emptyDescription="Balance bands populate as trading accounts are provisioned."
                pageSize={10}
              />
            </div>
          </TabsContent>

          <TabsContent value="funnel">
            <div className="space-y-4">
              {/* 5-Stage Evaluation-to-Payout Funnel */}
              <div className="rounded-lg border bg-card p-4">
                <p className="mb-1 text-sm font-semibold text-foreground">
                  Evaluation-to-Payout Conversion Funnel
                </p>
                <p className="mb-3 text-xs text-muted-foreground">
                  End-to-end progression from evaluation purchase to repeat disbursed withdrawals.
                </p>
                <div className="space-y-2.5">
                  {report.funnel.map((stage, idx) => (
                    <div key={stage.id} className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between text-xs">
                        <span className="font-medium text-foreground">
                          {idx + 1}. {stage.label}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                          <span className="font-semibold text-foreground">{stage.count}</span>{" "}
                          ({stage.conversionFromStartPct}% of start · {stage.stepConversionPct}% step)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-primary transition-all"
                          style={{
                            width: `${Math.min(100, Math.max(stage.count > 0 ? 3 : 0, stage.conversionFromStartPct))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2-Column Breach Causes + Drawdown Buckets */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-lg border bg-card p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold text-foreground">Breach Cause Distribution</p>
                    <Button size="sm" variant="ghost" className="h-7 gap-1 text-[11px]" onClick={() => navigate("breaches")}>
                      Open Register <ArrowUpRight className="h-3 w-3" />
                    </Button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-b bg-muted/40 text-[10.5px] uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-2.5 py-2">Cause</th>
                          <th className="px-2.5 py-2 text-end">Total</th>
                          <th className="px-2.5 py-2 text-end">Open</th>
                          <th className="px-2.5 py-2 text-end">Critical</th>
                          <th className="px-2.5 py-2 text-end">Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y font-mono tabular-nums">
                        {report.breachCauses.map((row) => (
                          <tr key={row.type}>
                            <td className="px-2.5 py-2 font-sans font-medium text-foreground">
                              {row.label}
                            </td>
                            <td className="px-2.5 py-2 text-end">{row.total}</td>
                            <td className="px-2.5 py-2 text-end text-amber-700 dark:text-amber-400">
                              {row.open}
                            </td>
                            <td className="px-2.5 py-2 text-end text-rose-600 dark:text-rose-400">
                              {row.critical}
                            </td>
                            <td className="px-2.5 py-2 text-end">{row.sharePct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-lg border bg-card p-4">
                  <p className="mb-1 text-sm font-semibold text-foreground">
                    Live Account Drawdown Distribution
                  </p>
                  <p className="mb-3 text-xs text-muted-foreground">
                    Distribution across {accounts.length} active and breached accounts.
                  </p>
                  <div className="space-y-2.5">
                    {report.drawdownBuckets.map((bucket) => (
                      <div key={bucket.id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-foreground">{bucket.label}</span>
                            <StatusBadge tone={bucket.tone}>{bucket.sharePct}%</StatusBadge>
                          </div>
                          <span className="font-mono text-[11px] font-semibold tabular-nums">
                            {bucket.count} acct{bucket.count === 1 ? "" : "s"}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full transition-all ${
                              bucket.tone === "danger"
                                ? "bg-rose-500"
                                : bucket.tone === "warning"
                                  ? "bg-amber-500"
                                  : bucket.tone === "info"
                                    ? "bg-sky-500"
                                    : "bg-emerald-500"
                            }`}
                            style={{
                              width: `${Math.min(100, Math.max(bucket.count > 0 ? 3 : 0, bucket.sharePct))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>

        {/* Predictive Insights & 2-Lever Stress Simulator */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              <p className="text-sm font-medium">Payout Liability Forecast</p>
            </div>
            {report.forecast ? (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-muted-foreground">
                  Trend across {report.weeklyTrend.length} weekly buckets:{" "}
                  <span className="font-semibold text-foreground">
                    {report.forecast.direction === "rising"
                      ? "↑ rising"
                      : report.forecast.direction === "falling"
                        ? "↓ falling"
                        : "→ flat"}
                  </span>{" "}
                  ({report.forecast.slopePerWeekUsd >= 0 ? "+" : ""}
                  {report.forecast.slopePerWeekUsd} {currency}/wk)
                </p>
                <p className="font-mono text-xl font-bold tabular-nums">
                  {formatCurrency(report.forecast.next30Usd, currency)}
                </p>
                <p className="text-xs text-muted-foreground">
                  projected 30d · ~{formatCurrency(report.forecast.next90Usd, currency)} over 90d
                </p>
              </div>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">
                At least 2 weekly payout buckets are required to project a trend.
              </p>
            )}
          </div>

          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-muted-foreground" />
              <p className="text-sm font-medium">Statistical Anomaly Detection</p>
            </div>
            {report.anomalies.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {report.anomalies.map((a) => (
                  <li key={a} className="flex gap-2 text-xs text-muted-foreground">
                    <span className="text-amber-600 dark:text-amber-400" aria-hidden>⚠</span>
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">
                All cohorts and countries are within configured actuarial guardrails.
              </p>
            )}
          </div>

          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-muted-foreground" />
              <p className="text-sm font-medium">2-Lever Stress Simulator</p>
            </div>
            <div className="mt-3 space-y-2.5 text-xs">
              <div>
                <label htmlFor="rs-drop" className="block text-muted-foreground">
                  Sales drop: <span className="font-mono font-semibold text-foreground">-{salesDropPct}%</span>
                </label>
                <input
                  id="rs-drop"
                  type="range"
                  min={0}
                  max={50}
                  step={5}
                  value={salesDropPct}
                  onChange={(e) => setSalesDropPct(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="rs-surge" className="block text-muted-foreground">
                  Payout surge: <span className="font-mono font-semibold text-foreground">+{payoutSurgePct}%</span>
                </label>
                <input
                  id="rs-surge"
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={payoutSurgePct}
                  onChange={(e) => setPayoutSurgePct(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md bg-muted/40 p-2">
                  <p className="text-[10.5px] text-muted-foreground">Stressed Payout Ratio</p>
                  <p
                    className={`font-mono text-sm font-bold tabular-nums ${
                      stress.stressedPayoutRatioPct > ops.benchmarks.maxHealthyPayoutRatioPct
                        ? "text-rose-600 dark:text-rose-400"
                        : ""
                    }`}
                  >
                    {stress.stressedPayoutRatioPct}%
                  </p>
                </div>
                <div className="rounded-md bg-muted/40 p-2">
                  <p className="text-[10.5px] text-muted-foreground">Stressed Margin</p>
                  <p
                    className={`font-mono text-sm font-bold tabular-nums ${
                      stress.stressedMarginPct < 0 ? "text-rose-600 dark:text-rose-400" : ""
                    }`}
                  >
                    {stress.stressedMarginPct}%
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Corrected Footnote */}
        <p className="text-xs text-muted-foreground">
          {resolveTermsInString(
            `Showing ${formatCompact(report.challengeRows.length + report.countryRows.length + report.sizeRows.length)} cohort rows · Fee revenue modeled at ${ops.benchmarks.challengeFeeRatePct}% of account size (${formatCurrency(Number(feePerThousand), currency)} per $1,000). Disbursed payouts include paid, approved, and processing requests only; rejected and failed payouts are excluded.`,
            tenant,
          )}
        </p>
      </PageContent>

      {/* Actuarial Benchmarks Dialog */}
      <Dialog open={benchmarksOpen} onOpenChange={setBenchmarksOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Actuarial Benchmarks &amp; Fee Assumptions</DialogTitle>
            <DialogDescription>
              Configure target margin, healthy payout ratio cap, challenge fee rate, and geo
              anomaly multiplier.
            </DialogDescription>
          </DialogHeader>
          {!canConfigure ? (
            <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5" />
              <span>Read-only: <span className="font-mono">risk.configure</span> required to edit benchmarks.</span>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="rs-fee" className="text-xs">Challenge Fee Rate (%)</Label>
              <Input
                id="rs-fee"
                type="number"
                step="0.05"
                value={draftBenchmarks.challengeFeeRatePct}
                disabled={!canConfigure}
                onChange={(e) =>
                  setDraftBenchmarks({ ...draftBenchmarks, challengeFeeRatePct: Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rs-margin" className="text-xs">Target Min Margin (%)</Label>
              <Input
                id="rs-margin"
                type="number"
                value={draftBenchmarks.targetMinMarginPct}
                disabled={!canConfigure}
                onChange={(e) =>
                  setDraftBenchmarks({ ...draftBenchmarks, targetMinMarginPct: Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rs-pr" className="text-xs">Max Healthy Payout Ratio (%)</Label>
              <Input
                id="rs-pr"
                type="number"
                value={draftBenchmarks.maxHealthyPayoutRatioPct}
                disabled={!canConfigure}
                onChange={(e) =>
                  setDraftBenchmarks({ ...draftBenchmarks, maxHealthyPayoutRatioPct: Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rs-geo" className="text-xs">Geo Breach Multiplier (x)</Label>
              <Input
                id="rs-geo"
                type="number"
                step="0.1"
                value={draftBenchmarks.geoBreachAnomalyMultiplier}
                disabled={!canConfigure}
                onChange={(e) =>
                  setDraftBenchmarks({ ...draftBenchmarks, geoBreachAnomalyMultiplier: Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
          </div>
          <DialogFooter className="flex flex-wrap justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={handleResetBenchmarks} disabled={!canConfigure}>
              Reset to Defaults
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setBenchmarksOpen(false)}>
                Close
              </Button>
              <Button onClick={handleSaveBenchmarks} disabled={!canConfigure}>
                Save Benchmarks
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
