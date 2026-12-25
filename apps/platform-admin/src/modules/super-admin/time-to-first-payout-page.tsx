"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Sparkles,
  Timer,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePayouts } from "@/lib/platform/payout-store";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import { cn } from "@/lib/utils";

type SlaFilter = "all" | "fast" | "watch" | "slow" | "none";

interface TenantVelocityRow {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  currency: string;
  hasMixedCurrencies: boolean;
  launchIso: string;
  firstPaidIso: string | null;
  launchToFirstDays: number | null;
  avgSettlementLagDays: number | null;
  paidCount: number;
  totalPayoutCount: number;
  paidVolume: number;
  slaBand: "fast" | "watch" | "slow" | "none";
}

function diffDays(startIso: string, endIso: string): number {
  return Math.max(0, (new Date(endIso).getTime() - new Date(startIso).getTime()) / 86_400_000);
}

function bandLabel(band: TenantVelocityRow["slaBand"]): string {
  switch (band) {
    case "fast":
      return "Fast (<=14d)";
    case "watch":
      return "Watch (15–30d)";
    case "slow":
      return "Slow (>30d)";
    case "none":
      return "No Paid Payout";
  }
}

function bandTone(band: TenantVelocityRow["slaBand"]): "success" | "warning" | "danger" | "muted" {
  switch (band) {
    case "fast":
      return "success";
    case "watch":
      return "warning";
    case "slow":
      return "danger";
    case "none":
      return "muted";
  }
}

export function TimeToFirstPayoutPage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const payouts = usePayouts();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canAdjudicate = !isReadOnly && can(["*", "payout.approve", "payout.*"], user);

  const [slaFilter, setSlaFilter] = useState<SlaFilter>("all");

  const tenantRows = useMemo<TenantVelocityRow[]>(() => {
    const payoutsByTenant = new Map<string, typeof payouts>();
    for (const p of payouts) {
      const list = payoutsByTenant.get(p.tenantId) ?? [];
      list.push(p);
      payoutsByTenant.set(p.tenantId, list);
    }

    return tenants
      .filter((t) => t.id !== "platform")
      .map((tenant) => {
        const tenantPayouts = payoutsByTenant.get(tenant.id) ?? [];
        const paidPayouts = tenantPayouts
          .filter((p) => p.status === "paid")
          .sort(
            (a, b) =>
              new Date(a.processedAt ?? a.createdAt).getTime() -
              new Date(b.processedAt ?? b.createdAt).getTime(),
          );

        const launchIso = tenant.liveAt ?? tenant.createdAt;
        const firstPaid = paidPayouts[0] ?? null;
        const firstPaidIso = firstPaid ? (firstPaid.processedAt ?? firstPaid.createdAt) : null;
        const launchToFirstDays = firstPaidIso
          ? Math.round(diffDays(launchIso, firstPaidIso) * 10) / 10
          : null;

        const lags = paidPayouts
          .filter((p) => Boolean(p.processedAt))
          .map((p) => diffDays(p.createdAt, p.processedAt as string));
        const avgSettlementLagDays =
          lags.length > 0
            ? Math.round((lags.reduce((s, d) => s + d, 0) / lags.length) * 10) / 10
            : null;

        const paidVolume = paidPayouts.reduce((s, p) => s + p.amount, 0);
        const currencies = new Set(paidPayouts.map((p) => p.currency));
        const currency =
          paidPayouts[0]?.currency ?? tenant.currency ?? "USD";

        const slaBand: TenantVelocityRow["slaBand"] =
          launchToFirstDays === null
            ? "none"
            : launchToFirstDays <= 14
              ? "fast"
              : launchToFirstDays <= 30
                ? "watch"
                : "slow";

        return {
          tenantId: tenant.id,
          tenantName: tenant.name,
          tenantSlug: tenant.slug,
          currency,
          hasMixedCurrencies: currencies.size > 1,
          launchIso,
          firstPaidIso,
          launchToFirstDays,
          avgSettlementLagDays,
          paidCount: paidPayouts.length,
          totalPayoutCount: tenantPayouts.length,
          paidVolume,
          slaBand,
        };
      })
      .sort((a, b) => {
        if (a.launchToFirstDays === null && b.launchToFirstDays === null) return 0;
        if (a.launchToFirstDays === null) return 1;
        if (b.launchToFirstDays === null) return -1;
        return a.launchToFirstDays - b.launchToFirstDays;
      });
  }, [tenants, payouts]);

  const filteredRows = useMemo(() => {
    if (slaFilter === "all") return tenantRows;
    return tenantRows.filter((r) => r.slaBand === slaFilter);
  }, [tenantRows, slaFilter]);

  const metrics = useMemo(() => {
    const withFirst = tenantRows.filter((r) => r.launchToFirstDays !== null);
    const withLag = tenantRows.filter((r) => r.avgSettlementLagDays !== null);
    const avgLaunchToFirst =
      withFirst.length > 0
        ? withFirst.reduce((s, r) => s + (r.launchToFirstDays ?? 0), 0) / withFirst.length
        : null;
    const avgSettlementLag =
      withLag.length > 0
        ? withLag.reduce((s, r) => s + (r.avgSettlementLagDays ?? 0), 0) / withLag.length
        : null;
    const withoutPaid = tenantRows.filter((r) => r.launchToFirstDays === null).length;
    const fastCount = tenantRows.filter((r) => r.slaBand === "fast").length;
    const watchCount = tenantRows.filter((r) => r.slaBand === "watch").length;
    const slowCount = tenantRows.filter((r) => r.slaBand === "slow").length;
    return {
      avgLaunchToFirst,
      avgSettlementLag,
      withFirstCount: withFirst.length,
      withoutPaid,
      fastCount,
      watchCount,
      slowCount,
    };
  }, [tenantRows]);

  const chartData = useMemo(
    () =>
      tenantRows
        .filter((r) => r.launchToFirstDays !== null)
        .slice(0, 12)
        .map((r) => ({
          tenant: r.tenantSlug,
          days: r.launchToFirstDays ?? 0,
        })),
    [tenantRows],
  );

  const lagChartData = useMemo(
    () =>
      tenantRows
        .filter((r) => r.avgSettlementLagDays !== null)
        .slice(0, 12)
        .map((r) => ({
          tenant: r.tenantSlug,
          lagDays: r.avgSettlementLagDays ?? 0,
        })),
    [tenantRows],
  );

  const handleExport = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenantName", header: "Tenant", value: (t) => t.tenantName },
        { key: "launchIso", header: "Tenant Launch Date", value: (t) => t.launchIso },
        { key: "firstPaidIso", header: "First Paid Date", value: (t) => t.firstPaidIso ?? "—" },
        {
          key: "launchToFirstDays",
          header: "Launch-to-First-Payout (Days)",
          value: (t) => t.launchToFirstDays ?? "—",
        },
        {
          key: "avgSettlementLagDays",
          header: "Avg Settlement Lag (Days)",
          value: (t) => t.avgSettlementLagDays ?? "—",
        },
        { key: "paidCount", header: "Paid Payouts", value: (t) => t.paidCount },
        { key: "currency", header: "Currency", value: (t) => t.currency },
        { key: "paidVolume", header: "Paid Volume", value: (t) => t.paidVolume },
        { key: "slaBand", header: "SLA Band", value: (t) => bandLabel(t.slaBand) },
      ],
      `time-to-first-payout-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredRows.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "payout.time_to_first.exported",
      target: "time-to-first-payout",
      severity: "info",
      detail: `Exported time-to-first-payout report (${filteredRows.length} tenants).`,
    });
  };

  const columns: Column<TenantVelocityRow>[] = useMemo(
    () => [
      {
        key: "tenantName",
        header: "Tenant",
        sortValue: (t) => t.tenantName,
        cell: (t) => (
          <div className="min-w-0">
            <div className="text-sm font-medium text-foreground">{t.tenantName}</div>
            <div className="text-[11px] text-muted-foreground">
              Launched {new Date(t.launchIso).toLocaleDateString()}
            </div>
          </div>
        ),
      },
      {
        key: "firstPaidIso",
        header: "First Paid Date",
        sortValue: (t) => (t.firstPaidIso ? new Date(t.firstPaidIso).getTime() : Number.MAX_SAFE_INTEGER),
        cell: (t) => (
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              t.firstPaidIso ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {t.firstPaidIso ? new Date(t.firstPaidIso).toLocaleDateString() : "—"}
          </span>
        ),
      },
      {
        key: "launchToFirstDays",
        header: "Launch to First",
        numeric: true,
        sortValue: (t) => t.launchToFirstDays ?? Number.MAX_SAFE_INTEGER,
        cell: (t) => (
          <span
            className={cn(
              "font-mono text-sm tabular-nums",
              t.launchToFirstDays === null
                ? "text-muted-foreground"
                : t.launchToFirstDays > 30
                  ? "font-semibold text-rose-600 dark:text-rose-400"
                  : t.launchToFirstDays > 14
                    ? "font-medium text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
            )}
          >
            {t.launchToFirstDays === null ? "—" : `${t.launchToFirstDays.toFixed(1)}d`}
          </span>
        ),
      },
      {
        key: "avgSettlementLagDays",
        header: "Settlement Lag",
        numeric: true,
        sortValue: (t) => t.avgSettlementLagDays ?? Number.MAX_SAFE_INTEGER,
        cell: (t) => (
          <span
            className={cn(
              "font-mono text-sm tabular-nums",
              t.avgSettlementLagDays === null
                ? "text-muted-foreground"
                : t.avgSettlementLagDays > 3
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-foreground",
            )}
          >
            {t.avgSettlementLagDays === null ? "—" : `${t.avgSettlementLagDays.toFixed(1)}d`}
          </span>
        ),
      },
      {
        key: "paidCount",
        header: "Paid Payouts",
        numeric: true,
        sortValue: (t) => t.paidCount,
        cell: (t) => (
          <span className="font-mono text-sm tabular-nums text-foreground">
            {t.paidCount}
            <span className="text-[11px] text-muted-foreground"> / {t.totalPayoutCount}</span>
          </span>
        ),
      },
      {
        key: "paidVolume",
        header: "Paid Volume",
        numeric: true,
        sortValue: (t) => t.paidVolume,
        cell: (t) => (
          <div className="text-end">
            <span
              className={cn(
                "font-mono text-sm tabular-nums",
                t.paidVolume > 0 ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {t.paidVolume > 0 ? formatCurrency(t.paidVolume, t.currency) : "—"}
            </span>
            {t.hasMixedCurrencies ? (
              <span className="block text-[10px] text-muted-foreground">mixed currencies</span>
            ) : null}
          </div>
        ),
      },
      {
        key: "slaBand",
        header: "SLA Band",
        sortValue: (t) => t.slaBand,
        cell: (t) => <StatusBadge tone={bandTone(t.slaBand)}>{bandLabel(t.slaBand)}</StatusBadge>,
      },
    ],
    [],
  );

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  metrics.withoutPaid > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    metrics.withoutPaid > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {metrics.withoutPaid > 0
                  ? `${metrics.withoutPaid} tenant(s) awaiting first paid payout`
                  : "All tracked tenants have settled payouts"}
              </span>
              {!canAdjudicate ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Time-to-First-Payout &amp; Velocity
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Joined tenant launch cohorts and settled payout telemetry. Averages exclude tenants without paid payouts, and volume reflects settled payouts only in native currency.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={filteredRows.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("payout-operations")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Wallet className="h-3.5 w-3.5" />
              Payout Ops
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* 4-Column Executive KPI Strip */}
        <section
          aria-label="Payout velocity metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Avg Launch-to-First</span>
              <Clock className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.avgLaunchToFirst !== null ? `${metrics.avgLaunchToFirst.toFixed(1)}d` : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Across {metrics.withFirstCount} tenant(s) with paid payouts
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Avg Settlement Lag</span>
              <Timer className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.avgSettlementLag !== null ? `${metrics.avgSettlementLag.toFixed(1)}d` : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              processedAt minus createdAt
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSlaFilter(slaFilter === "fast" ? "all" : "fast")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              slaFilter === "fast" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Paid Tenants Tracked</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.withFirstCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {metrics.fastCount} within 14d target SLA
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSlaFilter(slaFilter === "none" ? "all" : "none")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              slaFilter === "none" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Without Paid Payout</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  metrics.withoutPaid > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.withoutPaid}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Excluded from average denominator
            </p>
          </button>
        </section>

        {/* Velocity Charts */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Launch-to-First-Payout Velocity</CardTitle>
              <CardDescription>Days elapsed from tenant launch to first settled payout</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={chartData}
                xKey="tenant"
                yKey="days"
                color="var(--brand-primary)"
                height={210}
                formatValue={(v) => `${v.toFixed(1)}d`}
              />
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Average Settlement Lag</CardTitle>
              <CardDescription>Mean processing duration from creation to settlement (days)</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={lagChartData}
                xKey="tenant"
                yKey="lagDays"
                color="var(--chart-2)"
                height={210}
                formatValue={(v) => `${v.toFixed(1)}d`}
              />
            </CardContent>
          </Card>
        </div>

        {/* Table */}
        <Card className="border-border/80">
          <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-base">Tenant Payout Velocity Cohort</CardTitle>
              <CardDescription>
                Click any row to open the tenant profile and payout timeline.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: `All (${tenantRows.length})` },
                  { key: "fast", label: `Fast (${metrics.fastCount})` },
                  { key: "watch", label: `Watch (${metrics.watchCount})` },
                  { key: "slow", label: `Slow (${metrics.slowCount})` },
                  { key: "none", label: `No Paid (${metrics.withoutPaid})` },
                ] as const
              ).map((pill) => (
                <Button
                  key={pill.key}
                  size="sm"
                  variant={slaFilter === pill.key ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs whitespace-nowrap"
                  onClick={() => setSlaFilter(pill.key)}
                >
                  {pill.label}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(t) => t.tenantId}
              onRowClick={(t) => navigate("tenant-detail", { id: t.tenantId })}
              pageSize={20}
              searchableText={(t) =>
                `${t.tenantName} ${t.tenantSlug} ${t.currency} ${bandLabel(t.slaBand)}`
              }
              emptyTitle="No tenant velocity rows"
              emptyDescription="No tenants match the selected SLA band."
            />
          </CardContent>
        </Card>

        {/* Methodology Card */}
        <Card className="border-border/80 bg-muted/30">
          <CardContent className="p-4 text-xs text-muted-foreground space-y-1.5">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <TrendingUp className="h-3.5 w-3.5 text-primary" />
              Methodology &amp; Cohort Accuracy
            </p>
            <ul className="list-disc list-inside space-y-1">
              <li>
                <strong className="text-foreground">Launch-to-First-Payout</strong> measures days from tenant <code className="font-mono">liveAt</code> (falling back to <code className="font-mono">createdAt</code>) to the earliest settled (<code className="font-mono">paid</code>) payout.
              </li>
              <li>
                <strong className="text-foreground">Settlement Lag</strong> averages <code className="font-mono">processedAt − createdAt</code> across paid payouts with settlement timestamps.
              </li>
              <li>
                Tenants without a paid payout display <code className="font-mono">—</code> and are excluded from all average denominators.
              </li>
              <li>
                <strong className="text-foreground">Paid Volume</strong> sums settled payouts only and displays each tenant&apos;s native currency rather than hardcoding USD.
              </li>
            </ul>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
