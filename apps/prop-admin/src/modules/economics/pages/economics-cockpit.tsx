"use client";

import { useMemo, useState } from "react";
import { Calculator, SlidersHorizontal, ArrowUpRight, RotateCcw, Download, Sparkles } from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantPayouts, getTenantTraders, getTenantTransactions, hashStr } from "@/lib/platform/mock-data";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency } from "@/components/platform/status";
import { BarSeries } from "@/components/platform/charts";
import { Button } from "@/components/ui/button";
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
  const { runtime, tenant, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";

  // Tenant-scoped cohort metrics blending real tenant transactions/payouts/traders
  const tenantTxns = useMemo(() => getTenantTransactions(tid), [tid]);
  const tenantPayouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const tenantTraders = useMemo(() => getTenantTraders(tid), [tid]);

  const cohorts = useMemo<CohortEconomicsRow[]>(() => {
    const seed = hashStr(tid);
    const scale = 0.8 + ((seed % 7) * 0.1);
    const realFeeRev = tenantTxns
      .filter((t) => t.type === "challenge-fee" || t.type === "subscription")
      .reduce((s, t) => s + t.amount, 0);
    const baseRevTotal = mockCohortData.reduce((s, c) => s + c.feeRevenue, 0);
    const revScale = realFeeRev > 0 ? Math.max(0.5, realFeeRev / Math.max(1, baseRevTotal)) : scale;

    return mockCohortData.map((c, idx) => {
      const sold = Math.max(10, Math.round(c.sold * scale));
      const passFactor = Math.min(0.85, Math.max(0.08, (c.passed / Math.max(1, c.sold)) * (0.9 + ((seed + idx) % 3) * 0.05)));
      const passed = Math.max(1, Math.round(sold * passFactor));
      const funded = Math.max(1, Math.round(passed * 0.88));
      const paidOut = Math.max(0, Math.round(funded * 0.84));
      const feeRevenue = Math.round(c.feeRevenue * revScale);
      return {
        ...c,
        sold,
        passed,
        funded,
        paidOut,
        feeRevenue,
        passRate: Math.round((passed / sold) * 1000) / 10,
      };
    });
  }, [tid, tenantTxns]);

  const [scopeCohortId, setScopeCohortId] = useState<string>("all");
  const [passRateDeltaPp, setPassRateDeltaPp] = useState<number>(0);
  const [payoutSplitDeltaPp, setPayoutSplitDeltaPp] = useState<number>(0);
  const [reservePct, setReservePct] = useState<number>(10);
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
    // Initial Evaluation vs Reset/Retry revenue split derived from tenant transactions
    const challengeSales = tenantTxns
      .filter((t) => t.type === "challenge-fee")
      .reduce((s, t) => s + t.amount, 0);
    const subAndReset = tenantTxns
      .filter((t) => t.type === "subscription")
      .reduce((s, t) => s + t.amount, 0);
    const initialRevPct =
      challengeSales + subAndReset > 0
        ? Math.round((challengeSales / (challengeSales + subAndReset)) * 100)
        : 68;
    const initialRev = Math.round((feeRevenue * initialRevPct) / 100);
    const resetRetryRev = Math.max(0, feeRevenue - initialRev);
    return {
      sold,
      passed,
      funded,
      paidOut,
      feeRevenue,
      passRate: (passed / Math.max(1, sold)) * 100,
      initialRev,
      resetRetryRev,
      initialRevPct,
      resetRetryPct: 100 - initialRevPct,
      tenantPayoutCount: tenantPayouts.length,
      tenantTraderCount: tenantTraders.length,
    };
  }, [cohorts, tenantTxns, tenantPayouts.length, tenantTraders.length]);

  const baselineAll = useMemo(() => simulateCohortScenario(cohorts, 0, 0), [cohorts]);
  const simulation = useMemo(() => {
    const raw = simulateCohortScenario(scopedCohorts, passRateDeltaPp, payoutSplitDeltaPp);
    const reserveAmount = Math.round(raw.baselineRevenue * (reservePct / 100));
    const netMarginAfterReserve = raw.projectedMargin - reserveAmount;
    const baseNetAfterReserve = raw.baselineMargin - Math.round(raw.baselineRevenue * 0.1);
    // Break-even pass rate: pass rate % where payout outflow + reserve = baselineRevenue
    const availableForPayouts = Math.max(0, raw.baselineRevenue - reserveAmount);
    const baseOutflowPerPassPct =
      raw.projectedPassRatePct > 0 ? raw.projectedPayoutOutflow / raw.projectedPassRatePct : 1;
    const breakEvenPassRatePct = Math.min(
      99,
      Math.max(1, Math.round((availableForPayouts / Math.max(1, baseOutflowPerPassPct)) * 10) / 10),
    );
    return {
      ...raw,
      reserveAmount,
      netMarginAfterReserve,
      marginDeltaAfterReserve: netMarginAfterReserve - baseNetAfterReserve,
      breakEvenPassRatePct,
    };
  }, [scopedCohorts, passRateDeltaPp, payoutSplitDeltaPp, reservePct]);

  const handleExportCsv = () => {
    exportToCsv(
      cohorts,
      [
        { key: "cohortId", header: "Cohort", value: (r) => r.cohortId },
        { key: "program", header: "Program", value: (r) => r.program },
        { key: "channel", header: "Channel", value: (r) => r.channel },
        { key: "sold", header: "Sold", value: (r) => r.sold },
        { key: "passed", header: "Passed", value: (r) => r.passed },
        { key: "passRate", header: "Pass Rate %", value: (r) => calculateCohortMetrics(r).passRate.toFixed(1) },
        { key: "funded", header: "Funded", value: (r) => r.funded },
        { key: "paidOut", header: "Paid Out", value: (r) => r.paidOut },
        { key: "payoutRatio", header: "Payout Ratio %", value: (r) => r.payoutRatio.toFixed(1) },
        { key: "feeRevenue", header: `Fee Revenue (${currency})`, value: (r) => r.feeRevenue },
      ],
      `cohort-economics-${tid}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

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
      cell: (row) => (
        <span className="text-xs font-medium text-muted-foreground">
          {formatChannel(row.channel)}
        </span>
      ),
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

  const hasScenarioEdits =
    passRateDeltaPp !== 0 || payoutSplitDeltaPp !== 0 || reservePct !== 10 || scopeCohortId !== "all";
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
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="whitespace-nowrap" onClick={handleExportCsv}>
              <Download className="me-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="whitespace-nowrap"
              onClick={() => navigate("add-on-entitlements")}
            >
              <Sparkles className="me-1.5 h-3.5 w-3.5" />
              Add-On Entitlements
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="whitespace-nowrap"
              onClick={() => navigate("firm-exposure")}
            >
              Firm Exposure
              <ArrowUpRight className="ms-1.5 h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent>
        {/* Top KPI strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Portfolio Pass Rate"
            value={`${totals.passRate.toFixed(1)}%`}
            deltaLabel={`${totals.passed} / ${totals.sold} passed`}
            tone="positive"
          />
          <MetricCard
            label="Break-Even Pass Rate"
            value={`${simulation.breakEvenPassRatePct.toFixed(1)}%`}
            deltaLabel={`At ${80 + payoutSplitDeltaPp}% split & ${reservePct}% reserve`}
            tone={totals.passRate > simulation.breakEvenPassRatePct ? "negative" : "positive"}
          />
          <MetricCard
            label="Modeled Payout Ratio"
            value={`${baselineAll.baselinePayoutRatioPct.toFixed(1)}%`}
            deltaLabel={`${totals.tenantPayoutCount} tenant payouts`}
            tone="info"
          />
          <MetricCard
            label="Cohort Fee Revenue"
            value={formatCurrency(totals.feeRevenue, currency)}
            deltaLabel={`${totals.initialRevPct}% Initial · ${totals.resetRetryPct}% Reset/Retry`}
          />
          <MetricCard
            label="Net Margin (After Reserve)"
            value={formatCurrency(simulation.netMarginAfterReserve, currency)}
            deltaLabel={`${totals.paidOut} paid · ${totals.tenantTraderCount} traders`}
            tone={simulation.netMarginAfterReserve >= 0 ? "positive" : "negative"}
          />
        </div>

        {/* Initial vs Reset/Retry Revenue Split strip */}
        <div className="rounded-lg border bg-card p-3.5 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-foreground">
              Initial Evaluation vs Reset / Retry Revenue Split ({tenant.branding.name})
            </span>
            <span className="font-mono text-muted-foreground tabular-nums">
              Initial <strong className="text-emerald-600">{formatCurrency(totals.initialRev, currency)} ({totals.initialRevPct}%)</strong> · Reset/Retry{" "}
              <strong className="text-amber-600">{formatCurrency(totals.resetRetryRev, currency)} ({totals.resetRetryPct}%)</strong>
            </span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-emerald-600" style={{ width: `${totals.initialRevPct}%` }} />
            <div className="h-full bg-amber-500" style={{ width: `${totals.resetRetryPct}%` }} />
          </div>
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
                      setReservePct(10);
                    }}
                  >
                    <RotateCcw className="me-1 h-3.5 w-3.5" />
                    Reset
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-md border bg-muted/30 p-3">
                <div className="flex items-center justify-between text-xs font-medium">
                  <label htmlFor="pass-rate-slider">Pass Rate Shift</label>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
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
                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>-5.0 pp</span>
                  <span>
                    Target: {simulation.projectedPassRatePct.toFixed(1)}%
                  </span>
                  <span>+10.0 pp</span>
                </div>
              </div>

              <div className="rounded-md border bg-muted/30 p-3">
                <div className="flex items-center justify-between text-xs font-medium">
                  <label htmlFor="payout-split-slider">Trader Split Shift</label>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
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
                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>70%</span>
                  <span>Split: {80 + payoutSplitDeltaPp}%</span>
                  <span>90%</span>
                </div>
              </div>

              <div className="rounded-md border bg-muted/30 p-3">
                <div className="flex items-center justify-between text-xs font-medium">
                  <label htmlFor="reserve-pct-slider">Affiliate &amp; CB Reserve</label>
                  <span className="font-mono font-semibold text-foreground tabular-nums">{reservePct}%</span>
                </div>
                <input
                  id="reserve-pct-slider"
                  type="range"
                  min={0}
                  max={25}
                  step={1}
                  value={reservePct}
                  onChange={(e) => setReservePct(Number(e.target.value))}
                  className="mt-2.5 w-full accent-primary cursor-pointer"
                />
                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>0%</span>
                  <span>{formatCurrency(simulation.reserveAmount, currency)}</span>
                  <span>25%</span>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border p-2.5">
                <p className="text-xs font-medium text-muted-foreground">
                  Fee Revenue
                </p>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {formatCurrency(simulation.baselineRevenue, currency)}
                </p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-xs font-medium text-muted-foreground">
                  Projected Payouts
                </p>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {formatCurrency(simulation.projectedPayoutOutflow, currency)}
                </p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-xs font-medium text-muted-foreground">
                  Projected Net Margin
                </p>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {formatCurrency(simulation.netMarginAfterReserve, currency)}
                </p>
                {simulation.marginDeltaAfterReserve !== 0 ? (
                  <p
                    className={`text-[11px] font-medium tabular-nums ${
                      simulation.marginDeltaAfterReserve >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {simulation.marginDeltaAfterReserve >= 0 ? "+" : ""}
                    {formatCurrency(simulation.marginDeltaAfterReserve, currency)} vs base
                  </p>
                ) : null}
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-xs font-medium text-muted-foreground">
                  Break-Even Pass
                </p>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {simulation.breakEvenPassRatePct.toFixed(1)}%
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  Ratio: {simulation.projectedPayoutRatioPct.toFixed(1)}%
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
                  <p className="text-xs font-medium text-muted-foreground">Fee Revenue</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {formatCurrency(inspectedCohort.feeRevenue, currency)}
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-xs font-medium text-muted-foreground">Channel CAC Baseline</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {formatCurrency(inspectedCac, currency)}
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-xs font-medium text-muted-foreground">Pass Rate</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {inspectedMetrics.passRate.toFixed(1)}%
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-xs font-medium text-muted-foreground">Payout Ratio</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {inspectedCohort.payoutRatio.toFixed(1)}%
                  </p>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                <p className="text-xs font-semibold text-foreground">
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
                  <span className="font-mono font-medium text-foreground tabular-nums">{inspectedCohort.refunds}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  className="whitespace-nowrap"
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
                  className="whitespace-nowrap"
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