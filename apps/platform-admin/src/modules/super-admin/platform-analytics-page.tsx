"use client";

/**
 * Platform Analytics Page — Terra Operations Control Plane.
 *
 * Also serves the `export-platform-report` alias route, providing both
 * CSV (via exportToCsv) and JSON report downloads from the live cross-tenant
 * metrics and onboarding time-to-value history.
 */

import { useMemo } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BarSeries, AreaSeries } from "@/components/platform/charts";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency, formatCompact } from "@/components/platform/status";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import {
  getTenantTraders,
  getTenantAccounts,
} from "@/lib/platform/mock-data";
import type { TenantContext } from "@/lib/platform/types";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { usePayouts } from "@/lib/platform/payout-store";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { useRuns, FLOW_STAGES, type OnboardingFlow } from "@/lib/platform/onboarding-runs-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { cn } from "@/lib/utils";
import {
  Users,
  Wallet,
  TrendingUp,
  Activity,
  Download,
  FileJson,
  Lock,
  Sparkles,
} from "lucide-react";

interface TenantMetric {
  tenant: TenantContext;
  traders: number;
  accounts: number;
  fundedAccounts: number;
  payoutVolumeByCurrency: Record<string, number>;
  paidPayoutTotal: number;
  conversionPct: number;
}

function formatCurrencyTotals(totals: Record<string, number>): string {
  return (
    Object.entries(totals)
      .sort(([currencyA], [currencyB]) => currencyA.localeCompare(currencyB))
      .map(([currency, amount]) => formatCurrency(amount, currency))
      .join(" · ") || "—"
  );
}

export function PlatformAnalyticsPage() {
  const { navigate, user, router } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const isExportAlias = router.view === "export-platform-report";

  const tenants = useTenants();
  const payouts = usePayouts();
  const runs = useRuns();

  const payoutRevision = payouts
    .map((payout) =>
      [payout.id, payout.tenantId, payout.status, payout.amount, payout.currency].join(":"),
    )
    .join("|");

  const {
    data: rows = [],
    loading,
    error,
    retry,
  } = useAsyncMock(
    () =>
      mockAsync(
        () =>
          tenants
            .filter((t) => t.id !== "platform")
            .map((t): TenantMetric => {
              const traders = getTenantTraders(t.id).length;
              const accts = getTenantAccounts(t.id);
              const accounts = accts.length;
              const fundedAccounts = accts.filter((a) => a.phase === "funded").length;
              const payoutVolumeByCurrency = payouts
                .filter((p) => p.tenantId === t.id && p.status === "paid")
                .reduce<Record<string, number>>((totals, payout) => {
                  totals[payout.currency] =
                    (totals[payout.currency] ?? 0) + payout.amount;
                  return totals;
                }, {});
              const paidPayoutTotal = Object.values(payoutVolumeByCurrency).reduce(
                (s, v) => s + v,
                0,
              );
              const conversionPct =
                accounts > 0 ? Math.round((fundedAccounts / accounts) * 100) : 0;
              return {
                tenant: t,
                traders,
                accounts,
                fundedAccounts,
                payoutVolumeByCurrency,
                paidPayoutTotal,
                conversionPct,
              };
            }),
        { delayMs: 360 },
      ),
    [tenants, payoutRevision],
  );

  const totalTraders = rows.reduce((s, r) => s + r.traders, 0);
  const totalAccounts = rows.reduce((s, r) => s + r.accounts, 0);
  const totalFunded = rows.reduce((s, r) => s + r.fundedAccounts, 0);
  const overallConversionPct =
    totalAccounts > 0 ? Math.round((totalFunded / totalAccounts) * 100) : 0;
  const totalPayoutsByCurrency = rows.reduce<Record<string, number>>(
    (totals, row) => {
      for (const [currency, amount] of Object.entries(row.payoutVolumeByCurrency)) {
        totals[currency] = (totals[currency] ?? 0) + amount;
      }
      return totals;
    },
    {},
  );

  // Deterministic 12-month revenue series (illustrative baseline)
  const monthlyRevenue = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const n = 11 - i;
        const rev = Math.max(20000, Math.round(84000 + Math.sin(n / 2) * 22000 + n * 1400));
        return { date: `M-${n}`, value: rev };
      }),
    [],
  );

  // Tenant comparison bar chart
  const traderComparison = useMemo(
    () =>
      rows.map((r) => ({
        name: r.tenant.branding.initials,
        value: r.traders,
      })),
    [rows],
  );

  const handleExportCsv = () => {
    const filename = `platform-analytics-report-${new Date().toISOString().slice(0, 10)}.csv`;
    exportToCsv(
      rows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenant.id },
        { key: "tenant", header: "Tenant", value: (r) => r.tenant.name },
        { key: "plan", header: "Plan", value: (r) => r.tenant.plan },
        { key: "traders", header: "Traders", value: (r) => r.traders },
        { key: "accounts", header: "Accounts", value: (r) => r.accounts },
        { key: "fundedAccounts", header: "Funded Accounts", value: (r) => r.fundedAccounts },
        { key: "conversionPct", header: "Funded %", value: (r) => r.conversionPct },
        {
          key: "paidPayouts",
          header: "Paid Payouts (all-time)",
          value: (r) => formatCurrencyTotals(r.payoutVolumeByCurrency),
        },
      ],
      filename,
    );
    recordAudit({
      actor: user?.name ?? "Console operator",
      action: "platform_report.exported_csv",
      target: "platform-analytics",
      severity: "info",
      detail: `Exported platform report CSV (${rows.length} tenants).`,
    });
  };

  const handleExportJson = () => {
    const filename = `platform-analytics-report-${new Date().toISOString().slice(0, 10)}.json`;
    const payload = {
      reportType: "platform-analytics",
      generatedAt: new Date().toISOString(),
      generatedBy: user?.name ?? "Console operator",
      summary: {
        tenantCount: rows.length,
        totalTraders,
        totalAccounts,
        totalFunded,
        overallConversionPct,
        paidPayoutsByCurrency: totalPayoutsByCurrency,
        onboardingRunsCount: runs.length,
      },
      tenants: rows.map((r) => ({
        id: r.tenant.id,
        name: r.tenant.name,
        plan: r.tenant.plan,
        traders: r.traders,
        accounts: r.accounts,
        fundedAccounts: r.fundedAccounts,
        fundedConversionPct: r.conversionPct,
        payoutVolumeByCurrency: r.payoutVolumeByCurrency,
        createdAt: r.tenant.createdAt,
        liveAt: r.tenant.liveAt ?? null,
      })),
      monthlyRevenueSeries: monthlyRevenue,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAudit({
      actor: user?.name ?? "Console operator",
      action: "platform_report.exported_json",
      target: "platform-analytics",
      severity: "info",
      detail: `Exported platform report JSON (${rows.length} tenants).`,
    });
    toast({
      title: "JSON report ready",
      description: `Downloaded ${filename} (${rows.length} tenants).`,
    });
  };

  const columns: Column<TenantMetric>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => <span className="font-medium text-foreground">{r.tenant.name}</span>,
      sortValue: (r) => r.tenant.name,
    },
    {
      key: "traders",
      header: "Traders",
      cell: (r) => <span className="tabular-nums">{r.traders}</span>,
      sortValue: (r) => r.traders,
      numeric: true,
    },
    {
      key: "accounts",
      header: "Accounts",
      cell: (r) => <span className="tabular-nums">{r.accounts}</span>,
      sortValue: (r) => r.accounts,
      numeric: true,
    },
    {
      key: "funded",
      header: "Funded",
      cell: (r) => <span className="tabular-nums">{r.fundedAccounts}</span>,
      sortValue: (r) => r.fundedAccounts,
      numeric: true,
    },
    {
      key: "payoutVolume",
      header: "Paid Payouts (all-time)",
      cell: (r) => (
        <span className="tabular-nums text-xs">
          {formatCurrencyTotals(r.payoutVolumeByCurrency)}
        </span>
      ),
      sortValue: (r) => r.paidPayoutTotal,
      numeric: true,
    },
    {
      key: "conversion",
      header: "Funded %",
      cell: (r) => <span className="tabular-nums text-xs">{r.conversionPct}%</span>,
      sortValue: (r) => r.conversionPct,
      numeric: true,
    },
  ];

  return (
    <Page>
      <PageContent>
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                {isExportAlias
                  ? `Export report ready · ${rows.length} tenant${rows.length === 1 ? "" : "s"}`
                  : `${rows.length} active tenant${rows.length === 1 ? "" : "s"} · ${overallConversionPct}% funded conversion`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                {isExportAlias ? "Export Platform Report" : "Platform Analytics"}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Cross-tenant comparisons, funded conversion, payout totals, and downloadable CSV or JSON platform reports.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={rows.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportJson}
              disabled={rows.length === 0}
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" /> Export JSON
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("tenant-benchmarking")}
            >
              Benchmarking
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-usage-quota")}
            >
              AI Quotas
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={rows.length > 0}
          loadingLabel="Loading analytics…"
        >
          {/* 4-Column Executive KPI Strip */}
          <section
            aria-label="Platform analytics metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Traders</span>
                <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatCompact(totalTraders)}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                Across {rows.length} tenant{rows.length === 1 ? "" : "s"}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Accounts</span>
                <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatCompact(totalAccounts)}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                Active evaluation and funded accounts
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Funded Accounts</span>
                <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatCompact(totalFunded)}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400">
                {overallConversionPct}% overall conversion
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Paid Payouts (all-time)</span>
                <Wallet className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatCurrencyTotals(totalPayoutsByCurrency)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Grouped by settlement currency
              </p>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-border/80">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <span className="text-sm font-medium">Illustrative monthly revenue</span>
                <Badge variant="outline" className="text-[10px]">Illustrative</Badge>
              </CardHeader>
              <CardContent>
                <AreaSeries
                  data={monthlyRevenue}
                  xKey="date"
                  yKey="value"
                  color="var(--brand-primary)"
                  height={220}
                  formatValue={(v) =>
                    v >= 1000 ? `$${Math.round(v / 1000)}k` : formatCurrency(v)
                  }
                />
              </CardContent>
            </Card>

            <Card className="border-border/80">
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Trader count by tenant</span>
              </CardHeader>
              <CardContent>
                <BarSeries
                  data={traderComparison}
                  xKey="name"
                  yKey="value"
                  color="var(--chart-2)"
                  height={220}
                />
              </CardContent>
            </Card>
          </div>

          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Cross-tenant comparison</span>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={columns}
                data={rows}
                rowKey={(r) => r.tenant.id}
                onRowClick={(r) => navigate("tenant-detail", { id: r.tenant.id })}
                searchableText={(r) => r.tenant.name}
                searchPlaceholder="Search tenants…"
                pageSize={20}
                emptyTitle="No data"
                emptyDescription="Tenant metrics will appear here."
              />
            </CardContent>
          </Card>

          <TimeToValueCard />

          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Key questions this view answers</span>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-1.5 text-xs text-muted-foreground sm:grid-cols-2">
                <li>· Which tenants are approaching their account limit?</li>
                <li>· Which tenants generate the most API traffic?</li>
                <li>· Which provider costs are increasing?</li>
                <li>· What is the funded-account conversion rate per tenant?</li>
                <li>· How does payout volume compare across tenants?</li>
                <li>· How long does onboarding take before the first firm goes live?</li>
              </ul>
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Onboarding time to value                                            */
/* ------------------------------------------------------------------ */

const median = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
};

const fmtDur = (ms: number): string => {
  const h = ms / 3_600_000;
  if (h < 48) return `${Math.round(h)}h`;
  const d = h / 24;
  return d < 10 ? `${d.toFixed(1)}d` : `${Math.round(d)}d`;
};

const FLOW_LABEL: Record<OnboardingFlow, string> = {
  "create-tenant": "Create tenant",
  "go-live": "Go-live",
};

const Th = ({ children }: { children: string }) => (
  <th className="px-4 py-2 text-start text-xs font-medium text-muted-foreground">{children}</th>
);

function TtvStat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-md border bg-muted/30 px-3 py-2">
      <p className="text-[10px] font-medium uppercase text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground">{sub}</p>
    </div>
  );
}

function TimeToValueCard() {
  const runs = useRuns();
  const tenants = useTenants();

  const stageRows: { flow: OnboardingFlow; label: string; medianMs: number; n: number }[] = [];
  for (const flow of Object.keys(FLOW_STAGES) as OnboardingFlow[]) {
    const stages = FLOW_STAGES[flow];
    for (let i = 0; i < stages.length - 1; i++) {
      const durs: number[] = [];
      for (const run of runs) {
        if (run.flow !== flow) continue;
        const start = i === 0 ? run.startedAt : run.stamps[stages[i].id];
        const end = run.stamps[stages[i + 1].id];
        if (!start || !end) continue;
        const ms = Date.parse(end) - Date.parse(start);
        if (Number.isFinite(ms) && ms >= 0) durs.push(ms);
      }
      if (durs.length > 0) {
        stageRows.push({ flow, label: stages[i].label, medianMs: median(durs), n: durs.length });
      }
    }
  }

  const dropRows = runs
    .filter((r) => !r.finishedAt && Object.keys(r.stamps).length > 0)
    .map((r) => {
      const stages = FLOW_STAGES[r.flow];
      const entered = stages.filter((s, i) => i === 0 || Boolean(r.stamps[s.id]));
      const times = [r.startedAt, ...Object.values(r.stamps)];
      const lastAt = times.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
      return {
        run: r,
        stopped: entered[entered.length - 1],
        lastAt,
        idleDays: Math.floor((Date.now() - Date.parse(lastAt)) / 86_400_000),
      };
    })
    .sort((a, b) => Date.parse(a.lastAt) - Date.parse(b.lastAt));

  const liveRows = tenants
    .filter((t) => t.id !== "platform")
    .map((t) => ({
      tenant: t,
      days: t.liveAt
        ? Math.max(0, Math.round((Date.parse(t.liveAt) - Date.parse(t.createdAt)) / 86_400_000))
        : null,
    }))
    .sort((a, b) => Date.parse(a.tenant.createdAt) - Date.parse(b.tenant.createdAt));

  const firstLive = liveRows
    .filter((r) => r.days !== null)
    .sort((a, b) => Date.parse(String(a.tenant.liveAt)) - Date.parse(String(b.tenant.liveAt)))[0];

  const finishedGoLive = runs
    .filter((r) => r.flow === "go-live" && r.finishedAt)
    .map((r) => Date.parse(String(r.finishedAt)) - Date.parse(r.startedAt))
    .filter((ms) => Number.isFinite(ms) && ms >= 0);
  const medianGoLive = finishedGoLive.length > 0 ? median(finishedGoLive) : null;

  return (
    <Card className="border-border/80">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <span className="text-sm font-medium">Onboarding time to value</span>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Stage timestamps are recorded live by the Create tenant and Go-live wizards as operators
          advance; historical onboarding runs are included alongside active runs.
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <TtvStat
            label="Days to first live firm"
            value={firstLive ? `${firstLive.days}d` : "—"}
            sub={firstLive ? firstLive.tenant.name : "No firm has gone live yet"}
          />
          <TtvStat
            label="Median time to live"
            value={medianGoLive === null ? "—" : fmtDur(medianGoLive)}
            sub={`${finishedGoLive.length} completed go-live run${finishedGoLive.length === 1 ? "" : "s"}`}
          />
          <TtvStat
            label="Open drop-offs"
            value={String(dropRows.length)}
            sub="runs stalled before going live"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium">Median time per stage</p>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <Th>Flow</Th>
                    <Th>Stage</Th>
                    <Th>Median time</Th>
                    <Th>Runs</Th>
                  </tr>
                </thead>
                <tbody>
                  {stageRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-3 text-sm text-muted-foreground">
                        No stage stamps yet — advance either wizard to record one.
                      </td>
                    </tr>
                  ) : (
                    stageRows.map((r) => (
                      <tr key={`${r.flow}-${r.label}`} className="border-b last:border-0">
                        <td className="px-4 py-2 text-sm">{FLOW_LABEL[r.flow]}</td>
                        <td className="px-4 py-2 text-sm">{r.label}</td>
                        <td className="px-4 py-2 text-sm font-semibold tabular-nums">{fmtDur(r.medianMs)}</td>
                        <td className="px-4 py-2 text-sm tabular-nums text-muted-foreground">{r.n}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium">Drop-off list</p>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <Th>Firm</Th>
                    <Th>Stopped at</Th>
                    <Th>Last activity</Th>
                  </tr>
                </thead>
                <tbody>
                  {dropRows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-3 text-sm text-muted-foreground">
                        No stalled onboarding runs.
                      </td>
                    </tr>
                  ) : (
                    dropRows.map((d) => (
                      <tr key={d.run.id} className="border-b last:border-0">
                        <td className="px-4 py-2 text-sm">
                          <span className="flex items-center gap-1.5">
                            {d.run.tenantName || "Untitled draft"}
                            {d.run.seeded ? (
                              <Badge variant="outline" className="text-[10px]">Baseline</Badge>
                            ) : null}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-sm">
                          {d.stopped.label}
                          <span className="text-muted-foreground"> · {FLOW_LABEL[d.run.flow]}</span>
                        </td>
                        <td className="px-4 py-2 text-sm tabular-nums">
                          {new Date(d.lastAt).toLocaleDateString()}
                          <span className="text-muted-foreground">
                            {" · "}
                            {d.idleDays <= 0 ? "today" : `${d.idleDays}d idle`}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium">Days to first live firm (per tenant)</p>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <Th>Tenant</Th>
                  <Th>Plan</Th>
                  <Th>Created</Th>
                  <Th>Live</Th>
                  <Th>Days to live</Th>
                </tr>
              </thead>
              <tbody>
                {liveRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-3 text-sm text-muted-foreground">
                      No tenants yet.
                    </td>
                  </tr>
                ) : (
                  liveRows.map(({ tenant: t, days }) => (
                    <tr key={t.id} className="border-b last:border-0">
                      <td className="px-4 py-2 text-sm font-medium">{t.name}</td>
                      <td className="px-4 py-2 text-sm capitalize">{t.plan}</td>
                      <td className="px-4 py-2 text-sm tabular-nums">{new Date(t.createdAt).toLocaleDateString()}</td>
                      <td className="px-4 py-2 text-sm tabular-nums">
                        {t.liveAt ? (
                          new Date(t.liveAt).toLocaleDateString()
                        ) : (
                          <span className="text-muted-foreground">Not live yet</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-sm font-semibold tabular-nums">
                        {days === null ? <span className="text-muted-foreground">—</span> : `${days}d`}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Methodology — a stage stamp is written the moment an operator enters that stage (the
          first stage is the wizard opening), so each median spans entry to next entry across
          every recorded run; the terminal stage (&quot;Tenant created&quot; / &quot;Firm live&quot;) is a
          completion event and gets no duration row. Seeded history is baseline data laid out to
          end on each tenant&apos;s createdAt and liveAt, so days-to-live reconciles cleanly.
          Days to live = createdAt to liveAt, stamped once on first activation by the go-live wizard.
        </p>
      </CardContent>
    </Card>
  );
}
