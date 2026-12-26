"use client";

/**
 * API Analytics Page — Terra Operations Control Plane.
 *
 * Calls, error rates, latency telemetry, top consumers, and error breakdown.
 * Range filter (7d/30d/90d) slices `.slice(-rangeDays)` consistently across
 * KPIs, charts, table, and CSV export. All division math guards `totalCalls === 0`.
 */

import { useState, useMemo } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { AreaSeries, LineSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import {
  readApiAnalytics,
  refreshApiAnalytics,
  exportApiAnalytics,
  useApiAnalyticsVersion,
  type ApiUsageDay,
} from "@/lib/platform/api-analytics-store";
import { cn } from "@/lib/utils";
import {
  Activity,
  TrendingUp,
  AlertTriangle,
  Clock,
  Key,
  Download,
  RefreshCw,
  Lock,
  Sparkles,
} from "lucide-react";

const RANGE_DAYS: Record<"7d" | "30d" | "90d", number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

function safePct(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return (part / total) * 100;
}

export function ApiAnalyticsPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actorName = user?.name ?? "Console operator";

  const version = useApiAnalyticsVersion();
  const analytics = useMemo(() => {
    void version;
    return readApiAnalytics();
  }, [version]);

  const [timeRange, setTimeRange] = useState<"7d" | "30d" | "90d">("7d");
  const rangeDays = RANGE_DAYS[timeRange];

  // Consistent newest-first slice across KPIs, charts, table, and export
  const filteredUsage = useMemo(() => {
    if (analytics.usage.length === 0) return [];
    return analytics.usage.slice(-rangeDays);
  }, [analytics.usage, rangeDays]);

  const stats = useMemo(() => {
    const totalCalls = filteredUsage.reduce((s, d) => s + d.totalCalls, 0);
    const totalErrors = filteredUsage.reduce((s, d) => s + d.errorCalls, 0);
    const errorRate = safePct(totalErrors, totalCalls);
    const avgP95 = filteredUsage.length > 0
      ? Math.round(filteredUsage.reduce((s, d) => s + d.p95Latency, 0) / filteredUsage.length)
      : 0;
    const peakP99 = filteredUsage.length > 0
      ? Math.max(...filteredUsage.map((d) => d.p99Latency))
      : 0;
    const latest = filteredUsage[filteredUsage.length - 1];
    const prev = filteredUsage.length > 1 ? filteredUsage[filteredUsage.length - 2] : latest;
    const callsDelta = latest && prev && prev.totalCalls > 0
      ? ((latest.totalCalls - prev.totalCalls) / prev.totalCalls) * 100
      : 0;

    return {
      totalCalls,
      totalErrors,
      errorRate: errorRate.toFixed(2),
      errorRateNum: errorRate,
      avgP95,
      peakP99,
      uniqueKeys: latest?.uniqueKeys ?? 0,
      uniqueTenants: latest?.uniqueTenants ?? 0,
      callsDelta: callsDelta.toFixed(1),
      callsDeltaNum: callsDelta,
    };
  }, [filteredUsage]);

  const chartData = useMemo(
    () =>
      filteredUsage.map((d) => ({
        date: d.date.slice(5),
        calls: d.totalCalls,
        p95: d.p95Latency,
        errors: d.errorCalls,
      })),
    [filteredUsage],
  );

  const handleExport = () => {
    const { csv, filename } = exportApiAnalytics(timeRange, actorName);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({
      title: "Export ready",
      description: `Downloaded ${filename} (${filteredUsage.length} days).`,
    });
  };

  const handleRefresh = () => {
    if (isReadOnly) return;
    refreshApiAnalytics(actorName);
    toast({
      title: "Analytics refreshed",
      description: "API telemetry regenerated from persisted 90-day history.",
    });
  };

  const usageColumns: Column<ApiUsageDay>[] = [
    {
      key: "date",
      header: "Date",
      sortValue: (d) => d.date,
      cell: (d) => (
        <span className="whitespace-nowrap text-xs tabular-nums">
          {new Date(d.date).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "totalCalls",
      header: "Total Calls",
      numeric: true,
      sortValue: (d) => d.totalCalls,
      cell: (d) => <span className="font-mono text-xs font-semibold tabular-nums">{d.totalCalls.toLocaleString()}</span>,
    },
    {
      key: "successfulCalls",
      header: "Successful",
      numeric: true,
      sortValue: (d) => d.successfulCalls,
      cell: (d) => <span className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">{d.successfulCalls.toLocaleString()}</span>,
    },
    {
      key: "errorCalls",
      header: "Errors",
      numeric: true,
      sortValue: (d) => d.errorCalls,
      cell: (d) => <span className="font-mono text-xs tabular-nums text-rose-700 dark:text-rose-400">{d.errorCalls.toLocaleString()}</span>,
    },
    {
      key: "errorRate",
      header: "Error Rate",
      numeric: true,
      sortValue: (d) => safePct(d.errorCalls, d.totalCalls),
      cell: (d) => {
        const rate = safePct(d.errorCalls, d.totalCalls);
        return (
          <Badge
            variant="outline"
            className={cn(
              "font-mono text-[10px] tabular-nums",
              rate > 1
                ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
            )}
          >
            {rate.toFixed(2)}%
          </Badge>
        );
      },
    },
    {
      key: "p95Latency",
      header: "P95",
      numeric: true,
      sortValue: (d) => d.p95Latency,
      cell: (d) => <span className="font-mono text-xs tabular-nums">{d.p95Latency}ms</span>,
    },
    {
      key: "p99Latency",
      header: "P99",
      numeric: true,
      sortValue: (d) => d.p99Latency,
      cell: (d) => <span className="font-mono text-xs tabular-nums">{d.p99Latency}ms</span>,
    },
  ];

  const isHealthy = stats.errorRateNum <= 1 && stats.avgP95 <= 160;

  return (
    <Page>
      <PageContent>
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  isHealthy
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isHealthy ? "bg-emerald-600 dark:bg-emerald-400" : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {isHealthy
                  ? `Gateway SLA nominal · ${stats.errorRate}% error rate (${timeRange})`
                  : `Elevated latency / errors · ${stats.errorRate}% (${timeRange})`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                API Analytics &amp; Gateway Telemetry
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Request volume, error budgets, P95/P99 latency curves, and top tenant API consumers across {timeRange}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
              disabled={filteredUsage.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV ({timeRange})
            </Button>
            {!isReadOnly ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={handleRefresh}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("api-keys")}
            >
              <Key className="h-3.5 w-3.5" aria-hidden="true" /> API Keys
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* Time range pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Time Range:</span>
            {(["7d", "30d", "90d"] as const).map((r) => (
              <Button
                key={r}
                size="sm"
                variant={timeRange === r ? "default" : "outline"}
                onClick={() => setTimeRange(r)}
                className="h-7 px-3 text-xs"
              >
                {r === "7d" ? "7 days" : r === "30d" ? "30 days" : "90 days"}
              </Button>
            ))}
          </div>
          <span className="text-[11px] tabular-nums text-muted-foreground">
            Showing {filteredUsage.length} day{filteredUsage.length === 1 ? "" : "s"} · Last refreshed{" "}
            {new Date(analytics.lastRefreshed).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="API analytics metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Calls ({timeRange})</span>
              <TrendingUp className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.totalCalls.toLocaleString()}
            </p>
            <p
              className={cn(
                "mt-1 text-[11px] tabular-nums",
                stats.callsDeltaNum >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400",
              )}
            >
              {stats.callsDeltaNum >= 0 ? "+" : ""}
              {stats.callsDelta}% day-over-day
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Error Rate ({timeRange})</span>
              <AlertTriangle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                stats.errorRateNum > 1
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {stats.errorRate}%
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {stats.totalErrors.toLocaleString()} failed requests
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Avg P95 Latency</span>
              <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                stats.avgP95 > 150
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {stats.avgP95}ms
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              Peak P99: {stats.peakP99}ms
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Consumers</span>
              <Key className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.uniqueKeys}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              keys across {stats.uniqueTenants} tenants
            </p>
          </div>
        </section>

        {/* Charts — CSS token colors only (no hardcoded hex) */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Request Volume ({timeRange})</CardTitle>
              <CardDescription className="text-xs">Total daily API gateway calls over selected window.</CardDescription>
            </CardHeader>
            <CardContent>
              <AreaSeries
                data={chartData}
                xKey="date"
                yKey="calls"
                color="var(--brand-primary)"
                height={200}
                formatValue={(v) => `${(v / 1_000_000).toFixed(2)}M`}
                label={`Daily API calls over the last ${timeRange}`}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">P95 Latency ({timeRange})</CardTitle>
              <CardDescription className="text-xs">Daily 95th-percentile gateway response time in ms.</CardDescription>
            </CardHeader>
            <CardContent>
              <LineSeries
                data={chartData}
                xKey="date"
                yKey="p95"
                color="var(--chart-1)"
                height={200}
                formatValue={(v) => `${v}ms`}
                label={`Daily P95 latency over the last ${timeRange}`}
              />
            </CardContent>
          </Card>
        </div>

        {/* Daily usage table */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Daily Usage Breakdown ({timeRange})</CardTitle>
            <CardDescription className="text-xs">Sortable gateway telemetry synced with the active time range and CSV export.</CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={usageColumns}
              data={[...filteredUsage].reverse()}
              rowKey={(d) => d.date}
              pageSize={10}
              searchableText={(d) => d.date}
              emptyTitle="No API analytics available for this range."
            />
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Top consumers */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Top Consumers</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tenant</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Key</th>
                      <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wider text-muted-foreground">Calls</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Share</th>
                      <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wider text-muted-foreground">Avg Latency</th>
                      <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wider text-muted-foreground">Error Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {analytics.consumers.map((c, idx) => (
                      <tr key={`${c.tenant}-${c.keyName}-${idx}`} className="transition-colors hover:bg-muted/30">
                        <td className="px-4 py-3 text-sm font-medium">{c.tenant}</td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">{c.keyName}</td>
                        <td className="px-4 py-3 text-end font-mono text-xs font-semibold tabular-nums">{c.calls.toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                              <div className="h-full" style={{ width: `${c.share}%`, backgroundColor: "var(--chart-2)" }} />
                            </div>
                            <span className="font-mono text-xs tabular-nums text-muted-foreground">{c.share}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-end font-mono text-xs tabular-nums">{c.avgLatency}ms</td>
                        <td className="px-4 py-3 text-end">
                          <Badge
                            variant="outline"
                            className={cn(
                              "font-mono text-[10px] tabular-nums",
                              c.errorRate > 1
                                ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                : c.errorRate > 0.5
                                  ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                            )}
                          >
                            {c.errorRate}%
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Error breakdown */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Error Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Code</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Error</th>
                      <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wider text-muted-foreground">Count</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Percentage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {analytics.errors.map((err) => {
                      const barColor =
                        err.code === "429" || err.code === "500"
                          ? "var(--brand-danger)"
                          : err.code === "401"
                            ? "var(--chart-2)"
                            : err.code === "400"
                              ? "var(--chart-1)"
                              : "var(--brand-primary)";
                      return (
                        <tr key={err.code} className="transition-colors hover:bg-muted/30">
                          <td className="px-4 py-3">
                            <Badge variant="outline" className="font-mono text-[10px]" style={{ borderColor: barColor, color: barColor }}>
                              {err.code}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-sm">{err.name}</td>
                          <td className="px-4 py-3 text-end font-mono text-xs font-semibold tabular-nums">{err.count.toLocaleString()}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                                <div className="h-full" style={{ width: `${err.percentage}%`, backgroundColor: barColor }} />
                              </div>
                              <span className="font-mono text-xs tabular-nums text-muted-foreground">{err.percentage}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      </PageContent>
    </Page>
  );
}
