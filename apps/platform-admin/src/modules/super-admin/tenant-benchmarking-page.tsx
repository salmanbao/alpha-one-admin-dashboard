"use client";

/**
 * Tenant Performance Benchmarking — Terra Operations Control Plane.
 *
 * Compares every prop firm tenant (excluding the internal platform record)
 * to industry benchmarks and the bar its plan tier is sold on:
 *   • Trader pass rate
 *   • Avg evaluation duration (lower is better)
 *   • Payout frequency
 *   • Revenue per trader
 *
 * Supports URL-driven filters (?plan=&region=&metric=&tenant=),
 * interactive KPI cards jumping straight to Trend metric tabs,
 * deep-link drawer opening, and RBAC-gated cross-links.
 */

import { useEffect, useMemo, useState } from "react";
import { Page, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/platform/data-table";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { AreaSeries } from "@/components/platform/charts";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import {
  TENANT_REGIONS,
  TENANT_REGION_IDS,
  regionLabel,
} from "@/lib/platform/regions";
import { cn } from "@/lib/utils";
import {
  BENCHMARK_METRICS,
  BENCHMARK_METRIC_KEYS,
  benchmarkTrend,
  cohortMean,
  meetsPlanTarget,
  planTargetGap,
  tenantBenchmarkRow,
  type BenchmarkMetricDef,
  type BenchmarkMetricKey,
  type PlanTier,
  type TenantBenchmarkRow,
} from "@/lib/platform/benchmarking";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DollarSign,
  Timer,
  Users,
  Wallet,
  Building2,
  RotateCcw,
  Sparkles,
} from "lucide-react";

const PLAN_TIERS: PlanTier[] = ["starter", "growth", "scale", "enterprise"];

const METRIC_ICONS: Record<
  BenchmarkMetricKey,
  React.ComponentType<{ className?: string; style?: React.CSSProperties }>
> = {
  passRate: Users,
  evalDays: Timer,
  payoutFreq: Wallet,
  revenuePerTrader: DollarSign,
};

function parseParams(params: Record<string, string>): {
  plan: PlanTier | "all";
  region: string;
  metric: BenchmarkMetricKey | null;
  tenant: string | null;
} {
  const plan = params.plan;
  const region = params.region;
  const metric = params.metric;
  const tenant = params.tenant;
  return {
    plan: plan && (PLAN_TIERS as string[]).includes(plan) ? (plan as PlanTier) : "all",
    region: region && TENANT_REGION_IDS.includes(region) ? region : "all",
    metric:
      metric && (BENCHMARK_METRIC_KEYS as string[]).includes(metric)
        ? (metric as BenchmarkMetricKey)
        : null,
    tenant: tenant || null,
  };
}

function MetricCell({ row, def }: { row: TenantBenchmarkRow; def: BenchmarkMetricDef }) {
  const value = row[def.key];
  if (value === null) {
    return (
      <span className="text-sm text-muted-foreground" title="No data for this cohort">
        —
      </span>
    );
  }
  const gap = planTargetGap(def, value, row.plan);
  const good = meetsPlanTarget(def, value, row.plan);
  return (
    <div className="flex flex-col items-end gap-0.5">
      <span className="font-mono text-sm tabular-nums">{def.format(value)}</span>
      <span
        title={`Plan target: ${def.format(def.planTargets[row.plan])}`}
        className={cn(
          "text-[11px] font-medium",
          good
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-rose-600 dark:text-rose-400",
        )}
      >
        {def.gap(gap)}
      </span>
    </div>
  );
}

export function TenantBenchmarkingPage() {
  const { router, navigate, user } = usePlatform();
  const { data: hydrated, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => true, { delayMs: 320 }),
    [],
  );
  const tenants = useTenants();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const canReadTenants = can(["platform.tenants.read", "platform.tenants.manage"], user);
  const canReadHealth = can(["platform.tenants.read", "platform.health.read"], user);
  const canReadAnalytics = can(["platform.tenants.read", "platform.audit.read"], user);

  const {
    plan: filterPlan,
    region: filterRegion,
    metric,
    tenant: tenantParam,
  } = useMemo(() => parseParams(router.params), [router.params]);

  const rows = useMemo(
    () => tenants.filter((t) => t.id !== "platform").map(tenantBenchmarkRow),
    [tenants],
  );

  // Deep-link ?tenant= opens drawer automatically when matching row exists
  useEffect(() => {
    if (tenantParam && rows.some((r) => r.tenantId === tenantParam)) {
      setSelectedId(tenantParam);
    }
  }, [tenantParam, rows]);

  const activeTab = metric ? "trend" : "comparison";

  const setTab = (tab: string) => {
    const next: Record<string, string> = { ...router.params };
    if (tab === "trend") next.metric = metric ?? BENCHMARK_METRIC_KEYS[0];
    else delete next.metric;
    navigate("tenant-benchmarking", next, { replace: true });
  };

  const setMetric = (key: string) => {
    const next: Record<string, string> = { ...router.params };
    next.metric = key;
    navigate("tenant-benchmarking", next, { replace: true });
  };

  const setFilter = (key: "plan" | "region", value: string) => {
    const next: Record<string, string> = { ...router.params };
    if (value === "all") delete next[key];
    else next[key] = value;
    navigate("tenant-benchmarking", next, { replace: true });
  };

  const clearFilters = () => {
    const next: Record<string, string> = { ...router.params };
    delete next.plan;
    delete next.region;
    delete next.tenant;
    setSelectedId(null);
    navigate("tenant-benchmarking", next, { replace: true });
  };

  const closeDrawer = () => {
    setSelectedId(null);
    if (tenantParam) {
      const next: Record<string, string> = { ...router.params };
      delete next.tenant;
      navigate("tenant-benchmarking", next, { replace: true });
    }
  };

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (filterPlan === "all" || r.plan === filterPlan) &&
          (filterRegion === "all" || r.region === filterRegion),
      ),
    [rows, filterPlan, filterRegion],
  );

  const selected = useMemo(
    () => rows.find((r) => r.tenantId === selectedId) ?? null,
    [rows, selectedId],
  );

  const trendDef = metric ? BENCHMARK_METRICS[metric] : null;
  const trend = useMemo(
    () =>
      metric
        ? benchmarkTrend(
            filtered.map((r) => r.tenantId),
            metric,
          )
        : [],
    [filtered, metric],
  );

  const meetingPassRate = useMemo(() => {
    const def = BENCHMARK_METRICS.passRate;
    return filtered.filter(
      (r) => r.passRate !== null && meetsPlanTarget(def, r.passRate, r.plan),
    ).length;
  }, [filtered]);

  const postureTone: "success" | "warning" =
    filtered.length > 0 && meetingPassRate === filtered.length ? "success" : "warning";
  const postureLabel =
    filtered.length === 0
      ? "No cohort selected"
      : `${meetingPassRate}/${filtered.length} meeting pass-rate target`;

  const columns: Column<TenantBenchmarkRow>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => {
        const isHighlighted = r.tenantId === tenantParam || r.tenantId === selectedId;
        return (
          <div className="flex flex-col">
            <span
              className={cn(
                "text-sm font-medium",
                isHighlighted && "text-primary underline underline-offset-2",
              )}
            >
              {r.name}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">{r.tenantId}</span>
          </div>
        );
      },
      sortValue: (r) => r.name,
    },
    {
      key: "plan",
      header: "Plan",
      cell: (r) => (
        <Badge variant="outline" className="text-[11px] capitalize">
          {r.plan}
        </Badge>
      ),
      sortValue: (r) => PLAN_TIERS.indexOf(r.plan),
    },
    {
      key: "region",
      header: "Region",
      cell: (r) => (
        <span className="text-sm text-muted-foreground">{regionLabel(r.region)}</span>
      ),
      sortValue: (r) => regionLabel(r.region),
    },
    ...BENCHMARK_METRIC_KEYS.map((key) => {
      const def = BENCHMARK_METRICS[key];
      return {
        key,
        header: def.label,
        numeric: true,
        cell: (r: TenantBenchmarkRow) => <MetricCell row={r} def={def} />,
        // Nulls sink properly for both higher-is-better and lower-is-better (evalDays)
        sortValue: (r: TenantBenchmarkRow) =>
          r[key] ?? (def.higherIsBetter ? -Infinity : Infinity),
      } satisfies Column<TenantBenchmarkRow>;
    }),
  ];

  const hasFilter = filterPlan !== "all" || filterRegion !== "all" || Boolean(tenantParam);

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  postureTone === "success"
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    postureTone === "success"
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {postureLabel}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {filtered.length}/{rows.length} tenants
              </span>
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant Performance Benchmarking
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Compares every prop firm tenant to industry benchmarks and the bar its plan tier is sold on.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {canReadTenants ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs whitespace-nowrap"
                onClick={() => navigate("tenant-contracts")}
              >
                Contracts &amp; SLA
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading benchmark data…"
        >
          {/* 4-col Interactive KPI Strip (click jumps to matching Trend metric tab) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {BENCHMARK_METRIC_KEYS.map((key) => {
              const def = BENCHMARK_METRICS[key];
              const mean = cohortMean(filtered, key);
              const beats =
                mean !== null &&
                (def.higherIsBetter ? mean >= def.industry : mean <= def.industry);
              const delta =
                mean === null || def.industry === 0
                  ? undefined
                  : Math.round(
                      ((def.higherIsBetter
                        ? mean - def.industry
                        : def.industry - mean) /
                        def.industry) *
                        100,
                    );
              return (
                <MetricCard
                  key={key}
                  label={`Cohort · ${def.label}`}
                  icon={METRIC_ICONS[key]}
                  value={mean !== null ? def.format(mean) : "—"}
                  delta={delta}
                  deltaLabel={
                    mean !== null
                      ? `industry ${def.format(def.industry)} · view trend`
                      : key === "evalDays"
                        ? "no in-progress evaluations"
                        : "no data for this cohort"
                  }
                  tone={mean === null ? "default" : beats ? "positive" : "negative"}
                  onClick={() => setMetric(key)}
                />
              );
            })}
          </div>

          {/* Drill-down filter bar */}
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filterPlan} onValueChange={(v) => setFilter("plan", v)}>
              <SelectTrigger className="h-9 w-44 text-xs" aria-label="Filter by plan tier">
                <SelectValue placeholder="Plan tier" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All plans</SelectItem>
                {PLAN_TIERS.map((p) => (
                  <SelectItem key={p} value={p}>
                    <span className="capitalize">{p}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterRegion} onValueChange={(v) => setFilter("region", v)}>
              <SelectTrigger className="h-9 w-56 text-xs" aria-label="Filter by region">
                <SelectValue placeholder="Region" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All regions</SelectItem>
                {TENANT_REGIONS.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasFilter ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-9 gap-1 text-xs"
                onClick={clearFilters}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Clear filters
              </Button>
            ) : null}

            <span className="text-xs text-muted-foreground">
              {filtered.length} of {rows.length} tenant{rows.length === 1 ? "" : "s"} in view
            </span>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={hasFilter ? Building2 : Users}
              title={hasFilter ? "No tenants match these filters" : "No tenants yet"}
              description={
                hasFilter
                  ? "The current plan/region combination excludes every tenant in the roster."
                  : "The tenant roster will appear here once tenants are provisioned."
              }
              hint={hasFilter ? undefined : "Provision a tenant to benchmark it."}
              action={
                hasFilter ? (
                  <Button size="sm" variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Tabs value={activeTab} onValueChange={setTab}>
              <TabsList>
                <TabsTrigger value="comparison">Comparison</TabsTrigger>
                <TabsTrigger value="trend">Trend</TabsTrigger>
              </TabsList>

              <TabsContent value="comparison">
                <Card>
                  <CardHeader className="pb-2">
                    <span className="font-serif text-sm font-semibold">Tenant comparison</span>
                    <p className="text-xs text-muted-foreground">
                      Each tenant against its plan-tier target — green meets or beats the bar, red misses it. Sort, search, export CSV, or click a row for the full breakdown.
                    </p>
                  </CardHeader>
                  <CardContent>
                    <DataTable
                      columns={columns}
                      data={filtered}
                      rowKey={(r) => r.tenantId}
                      onRowClick={(r) => setSelectedId(r.tenantId)}
                      searchableText={(r) =>
                        `${r.name} ${r.tenantId} ${r.plan} ${regionLabel(r.region)}`
                      }
                      searchPlaceholder="Search tenants by name, id, plan, or region…"
                      exportCsv={{
                        filename: "tenant-benchmarking",
                        headers: [
                          "Tenant",
                          "Tenant ID",
                          "Plan",
                          "Region",
                          ...BENCHMARK_METRIC_KEYS.map(
                            (key) => BENCHMARK_METRICS[key].label,
                          ),
                        ],
                        toRow: (r) => [
                          r.name,
                          r.tenantId,
                          r.plan,
                          regionLabel(r.region),
                          ...BENCHMARK_METRIC_KEYS.map((key) => {
                            const v = r[key];
                            return v === null ? "" : BENCHMARK_METRICS[key].format(v);
                          }),
                        ],
                      }}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="trend">
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-serif text-sm font-semibold">
                        {trendDef?.label} over time
                      </span>
                      <Select
                        value={metric ?? BENCHMARK_METRIC_KEYS[0]}
                        onValueChange={setMetric}
                      >
                        <SelectTrigger className="h-8 w-56 text-xs" aria-label="Trend metric">
                          <SelectValue placeholder="Metric" />
                        </SelectTrigger>
                        <SelectContent>
                          {BENCHMARK_METRIC_KEYS.map((key) => (
                            <SelectItem key={key} value={key}>
                              {BENCHMARK_METRICS[key].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <p className="text-xs text-muted-foreground">{trendDef?.trendNote}</p>
                  </CardHeader>
                  <CardContent>
                    <AreaSeries
                      data={trend}
                      xKey="period"
                      yKey="value"
                      color="var(--chart-1)"
                      height={240}
                      formatValue={trendDef?.format}
                      label={`Cumulative ${trendDef?.label ?? "metric"} for the current cohort`}
                    />
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          )}
        </PageAsyncBoundary>

        {/* Benchmark Drawer */}
        <Sheet open={!!selected} onOpenChange={(open) => !open && closeDrawer()}>
          <SheetContent size="xl">
            {selected ? (
              <>
                <SheetHeader>
                  <SheetTitle className="font-serif">{selected.name}</SheetTitle>
                  <SheetDescription>
                    {selected.tenantId} · {selected.plan} plan ·{" "}
                    {regionLabel(selected.region)}
                  </SheetDescription>
                </SheetHeader>

                <SheetBody className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Each value against the industry benchmark and this tenant&apos;s plan-tier target:
                  </p>
                  {BENCHMARK_METRIC_KEYS.map((key) => {
                    const def = BENCHMARK_METRICS[key];
                    const value = selected[key];
                    const good =
                      value !== null && meetsPlanTarget(def, value, selected.plan);
                    return (
                      <div key={key} className="rounded-md border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium">{def.label}</span>
                          {value === null ? (
                            <span className="text-sm text-muted-foreground">—</span>
                          ) : (
                            <span className="font-mono text-sm tabular-nums">
                              {def.format(value)}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                          <span>Industry {def.format(def.industry)}</span>
                          <span>
                            Plan target {def.format(def.planTargets[selected.plan])}
                          </span>
                          {value !== null ? (
                            <span
                              className={cn(
                                "font-medium",
                                good
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400",
                              )}
                            >
                              {def.gap(planTargetGap(def, value, selected.plan))} vs target
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1.5 text-[11px] text-muted-foreground">{def.why}</p>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap gap-2 pt-2">
                    {canReadHealth ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const id = selected.tenantId;
                          closeDrawer();
                          navigate("tenant-health", { tenant: id });
                        }}
                      >
                        Tenant health
                      </Button>
                    ) : null}
                    {canReadTenants ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const id = selected.tenantId;
                          closeDrawer();
                          navigate("tenant-risk", { tenant: id });
                        }}
                      >
                        Risk limits
                      </Button>
                    ) : null}
                    {canReadAnalytics ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          closeDrawer();
                          navigate("platform-analytics");
                        }}
                      >
                        Compare in fleet view
                      </Button>
                    ) : null}
                  </div>
                </SheetBody>

                <SheetFooter className="sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => closeDrawer()}>
                    Close
                  </Button>
                  {canReadTenants ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        const id = selected.tenantId;
                        closeDrawer();
                        navigate("tenant-detail", { id });
                      }}
                    >
                      Open tenant detail
                    </Button>
                  ) : null}
                </SheetFooter>
              </>
            ) : null}
          </SheetContent>
        </Sheet>
      </PageContent>
    </Page>
  );
}
