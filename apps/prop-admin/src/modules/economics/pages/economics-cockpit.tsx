"use client";

import { useMemo, useState } from "react";
import { Calculator, SlidersHorizontal, ArrowUpRight, RotateCcw } from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency } from "@/components/platform/status";
import { BarSeries } from "@/components/platform/charts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  calculateCacLtv,
  calculateCohortMetrics,
  mockCohortData,
  type CohortEconomicsRow,
} from "@/lib/economics-store";
import { simulateCohortScenario } from "@/modules/economics/economics-math";

function formatChannel(ch: string): string {
  return ch.charAt(0).toUpperCase() + ch.slice(1);
}

export function EconomicsCockpit() {
  const { runtime, navigate } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";
  const cohorts = mockCohortData;

  const [scopeCohortId, setScopeCohortId] = useState<string>("all");
  const [passRateDeltaPp, setPassRateDeltaPp] = useState<number>(0);
  const [payoutSplitDeltaPp, setPayoutSplitDeltaPp] = useState<number>(0);
  const [inspectedCohort, setInspectedCohort] = useState<CohortEconomicsRow | null>(null);

  const scopedCohorts = useMemo(
    () =>
      scopeCohortId === "all"
        ? cohorts
        : cohorts.filter((c) => c.cohortId === scopeCohortId),
    [cohorts, scopeCohortId],
  );

  const totals = useMemo(() => {
    const sold = cohorts.reduce((s, c) => s + c.sold, 0);
    const passed = cohorts.reduce((s, c) => s + c.passed, 0);
    const funded = cohorts.reduce((s, c) => s + c.funded, 0);
    const paidOut = cohorts.reduce((s, c) => s + c.paidOut, 0);
    const feeRevenue = cohorts.reduce((s, c) => s + c.feeRevenue, 0);
    return {
      sold,
      passed,
      funded,
      paidOut,
      feeRevenue,
      passRate: (passed / Math.max(1, sold)) * 100,
    };
  }, [cohorts]);

  const baselineAll = useMemo(() => simulateCohortScenario(cohorts, 0, 0), [cohorts]);
  const simulation = useMemo(
    () => simulateCohortScenario(scopedCohorts, passRateDeltaPp, payoutSplitDeltaPp),
    [scopedCohorts, passRateDeltaPp, payoutSplitDeltaPp],
  );

  const chartData = useMemo(
    () =>
      cohorts.map((c) => {
        const m = calculateCohortMetrics(c);
        return {
          name: c.cohortId.toUpperCase(),
          passRate: Math.round(m.passRate * 10) / 10,
          payoutRatio: Math.round(c.payoutRatio * 10) / 10,
        };
      }),
    [cohorts],
  );

  const columns: Column<CohortEconomicsRow>[] = [
    {
      key: "cohortId",
      header: "Cohort",
      cell: (row) => (
        <button
          type="button"
          onClick={() => setInspectedCohort(row)}
          className="font-mono text-xs font-semibold text-primary underline-offset-4 hover:underline"
        >
          {row.cohortId}
        </button>
      ),
    },
    {
      key: "program",
      header: "Program",
      cell: (row) => <span className="font-medium text-foreground">{row.program}</span>,
    },
    {
      key: "channel",
      header: "Channel",
      cell: (row) => <Badge variant="secondary">{formatChannel(row.channel)}</Badge>,
    },
    {
      key: "sold",
      header: "Sold",
      numeric: true,
      cell: (row) => <span className="tabular-nums">{row.sold}</span>,
    },
    {
      key: "passed",
      header: "Passed",
      numeric: true,
      cell: (row) => <span className="tabular-nums">{row.passed}</span>,
    },
    {
      key: "passRate",
      header: "Pass Rate",
      numeric: true,
      cell: (row) => (
        <span className="tabular-nums font-medium">
          {calculateCohortMetrics(row).passRate.toFixed(1)}%
        </span>
      ),
    },
    {
      key: "payoutRatio",
      header: "Payout Ratio",
      numeric: true,
      cell: (row) => <span className="tabular-nums">{row.payoutRatio.toFixed(1)}%</span>,
    },
    {
      key: "feeRevenue",
      header: "Fee Revenue",
      numeric: true,
      cell: (row) => (
        <span className="tabular-nums font-medium">{formatCurrency(row.feeRevenue, currency)}</span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <Button
          variant="outline"
          size="sm"
          className="h-7 whitespace-nowrap px-2 text-xs"
          onClick={() => setInspectedCohort(row)}
        >
          Inspect
        </Button>
      ),
    },
  ];

  const hasScenarioEdits = passRateDeltaPp !== 0 || payoutSplitDeltaPp !== 0 || scopeCohortId !== "all";
  const inspectedMetrics = inspectedCohort ? calculateCohortMetrics(inspectedCohort) : null;
  const inspectedCac = inspectedCohort
    ? calculateCacLtv(inspectedCohort.program, inspectedCohort.channel)
    : 0;

  return (
    <Page>
      <PageHeader
        icon={Calculator}
        title="Cohort Economics Cockpit"
        description="Unit economics across evaluation sales, pass funnel, payout splits, and channel acquisition."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("firm-exposure")}
          >
            Firm Exposure
            <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        }
      />

      <PageContent>
        {/* Top KPI strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Portfolio Pass Rate"
            value={`${totals.passRate.toFixed(1)}%`}
            deltaLabel={`${totals.passed} / ${totals.sold} passed`}
            tone="positive"
          />
          <MetricCard
            label="Modeled Payout Ratio"
            value={`${baselineAll.baselinePayoutRatioPct.toFixed(1)}%`}
            deltaLabel="Outflow vs fee revenue"
            tone="info"
          />
          <MetricCard
            label="Cohort Fee Revenue"
            value={formatCurrency(totals.feeRevenue, currency)}
            deltaLabel={`${cohorts.length} active cohorts`}
          />
          <MetricCard
            label="Baseline Net Margin"
            value={formatCurrency(baselineAll.baselineMargin, currency)}
            deltaLabel={`${totals.paidOut} accounts paid out`}
            tone={baselineAll.baselineMargin >= 0 ? "positive" : "negative"}
          />
        </div>

        {/* Interactive scenario simulator + visual comparison */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          <div className="rounded-lg border bg-card p-4 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Unit Economics Scenario Simulator
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Stress-test evaluation pass rate and trader profit-split shifts before changing rules.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Select value={scopeCohortId} onValueChange={setScopeCohortId}>
                  <SelectTrigger className="h-8 w-44 text-xs" aria-label="Scenario cohort scope">
                    <SelectValue placeholder="Cohort scope" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All cohorts ({cohorts.length})</SelectItem>
                    {cohorts.map((c) => (
                      <SelectItem key={c.cohortId} value={c.cohortId}>
                        {c.cohortId.toUpperCase()} — {c.program}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {hasScenarioEdits ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 text-xs"
                    onClick={() => {
                      setScopeCohortId("all");
                      setPassRateDeltaPp(0);
                      setPayoutSplitDeltaPp(0);
                    }}
                  >
                    <RotateCcw className="mr-1 h-3.5 w-3.5" />
                    Reset
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-md border bg-muted/30 p-3">
                <div className="flex items-center justify-between text-xs font-medium">
                  <label htmlFor="pass-rate-slider">Pass Rate Shift</label>
                  <span className="font-mono font-semibold text-foreground">
                    {passRateDeltaPp > 0 ? `+${passRateDeltaPp}` : passRateDeltaPp} pp
                  </span>
                </div>
                <input
                  id="pass-rate-slider"
                  type="range"
                  min={-5}
                  max={10}
                  step={0.5}
                  value={passRateDeltaPp}
                  onChange={(e) => setPassRateDeltaPp(Number(e.target.value))}
                  className="mt-2.5 w-full accent-primary cursor-pointer"
                />
                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>-5.0 pp</span>
                  <span>
                    Target: {simulation.projectedPassRatePct.toFixed(1)}% ({simulation.projectedPassedCount} passed)
                  </span>
                  <span>+10.0 pp</span>
                </div>
              </div>

              <div className="rounded-md border bg-muted/30 p-3">
                <div className="flex items-center justify-between text-xs font-medium">
                  <label htmlFor="payout-split-slider">Trader Split Shift</label>
                  <span className="font-mono font-semibold text-foreground">
                    {payoutSplitDeltaPp > 0 ? `+${payoutSplitDeltaPp}` : payoutSplitDeltaPp} pp
                  </span>
                </div>
                <input
                  id="payout-split-slider"
                  type="range"
                  min={-10}
                  max={10}
                  step={1}
                  value={payoutSplitDeltaPp}
                  onChange={(e) => setPayoutSplitDeltaPp(Number(e.target.value))}
                  className="mt-2.5 w-full accent-primary cursor-pointer"
                />
                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>70% split</span>
                  <span>Effective split: {80 + payoutSplitDeltaPp}%</span>
                  <span>90% split</span>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border p-2.5">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Fee Revenue
                </p>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {formatCurrency(simulation.baselineRevenue, currency)}
                </p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Proj. Payouts
                </p>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {formatCurrency(simulation.projectedPayoutOutflow, currency)}
                </p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Proj. Margin
                </p>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {formatCurrency(simulation.projectedMargin, currency)}
                </p>
                {simulation.marginDelta !== 0 ? (
                  <p
                    className={`text-[11px] font-medium tabular-nums ${
                      simulation.marginDelta >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {simulation.marginDelta >= 0 ? "+" : ""}
                    {formatCurrency(simulation.marginDelta, currency)} vs base
                  </p>
                ) : null}
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Proj. Ratio
                </p>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {simulation.projectedPayoutRatioPct.toFixed(1)}%
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-lg border bg-card p-4 lg:col-span-2">
            <div className="pb-3">
              <h2 className="text-sm font-semibold text-foreground">Pass Rate by Cohort (%)</h2>
              <p className="text-xs text-muted-foreground">
                Evaluations converted to funded status per release cohort
              </p>
            </div>
            <BarSeries
              data={chartData}
              xKey="name"
              yKey="passRate"
              formatValue={(v) => `${v}%`}
              height={210}
              label="Pass rate percentage across active cohorts"
            />
          </div>
        </div>

        {/* Cohort economics table */}
        <DataTable
          columns={columns}
          data={cohorts}
          searchableText={(row) => `${row.cohortId} ${row.program} ${row.channel}`}
          pageSize={10}
          rowKey={(row) => row.cohortId}
        />
      </PageContent>

      {/* Cohort detail drawer */}
      <Sheet open={!!inspectedCohort} onOpenChange={(o) => !o && setInspectedCohort(null)}>
        <SheetContent className="overflow-y-auto p-6 sm:max-w-lg">
          {inspectedCohort && inspectedMetrics ? (
            <div className="space-y-5">
              <SheetHeader className="p-0">
                <SheetTitle className="flex items-center gap-2">
                  <span className="font-mono text-sm uppercase">{inspectedCohort.cohortId}</span>
                  <span>— {inspectedCohort.program}</span>
                </SheetTitle>
                <SheetDescription>
                  Acquisition channel: {formatChannel(inspectedCohort.channel)} · Demo cohort funnel breakdown
                </SheetDescription>
              </SheetHeader>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border p-3">
                  <p className="text-[11px] uppercase text-muted-foreground">Fee Revenue</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {formatCurrency(inspectedCohort.feeRevenue, currency)}
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-[11px] uppercase text-muted-foreground">Channel CAC Baseline</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {formatCurrency(inspectedCac, currency)}
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-[11px] uppercase text-muted-foreground">Pass Rate</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {inspectedMetrics.passRate.toFixed(1)}%
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-[11px] uppercase text-muted-foreground">Payout Ratio</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {inspectedCohort.payoutRatio.toFixed(1)}%
                  </p>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Conversion Funnel
                </p>
                {[
                  { label: "Challenges Sold", count: inspectedCohort.sold, base: inspectedCohort.sold },
                  { label: "Evaluations Passed", count: inspectedCohort.passed, base: inspectedCohort.sold },
                  { label: "Funded Traders", count: inspectedCohort.funded, base: inspectedCohort.sold },
                  { label: "Paid Out", count: inspectedCohort.paidOut, base: inspectedCohort.sold },
                ].map((stage) => {
                  const pct = Math.min(100, Math.round((stage.count / Math.max(1, stage.base)) * 100));
                  return (
                    <div key={stage.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span>{stage.label}</span>
                        <span className="font-mono font-medium tabular-nums">
                          {stage.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
                  <span>Refunded orders</span>
                  <span className="font-mono font-medium text-foreground">{inspectedCohort.refunds}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setScopeCohortId(inspectedCohort.cohortId);
                    setInspectedCohort(null);
                  }}
                >
                  Simulate This Cohort
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setInspectedCohort(null);
                    navigate("firm-exposure");
                  }}
                >
                  Inspect Firm Exposure
                </Button>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}