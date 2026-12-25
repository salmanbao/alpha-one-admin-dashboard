"use client";

/**
 * Payout Statistics — Terra Operations Control Plane.
 * Verifiable cross-tenant payout aggregates derived live from the payout
 * and tenant stores, with dynamic per-currency tie-out, audited CSV export,
 * and cleaned print handling.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency } from "@/components/platform/status";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { usePayouts, type PlatformPayout } from "@/lib/platform/payout-store";
import { useTenants } from "@/lib/platform/tenant-store";
import type { TenantContext } from "@/lib/platform/types";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  Download,
  Lock,
  Printer,
  Sparkles,
  Timer,
} from "lucide-react";

const ON_TIME_DAYS = 7;
const DAY_MS = 86_400_000;

const processingDays = (p: PlatformPayout): number | null =>
  p.processedAt
    ? (Date.parse(p.processedAt) - Date.parse(p.createdAt)) / DAY_MS
    : null;

const isOnTime = (p: PlatformPayout): boolean => {
  const d = processingDays(p);
  return p.status === "paid" && d !== null && d <= ON_TIME_DAYS;
};

function formatCurrencyTotals(totals: Record<string, number>): string {
  const entries = Object.entries(totals).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return "—";
  return entries.map(([cur, amt]) => formatCurrency(amt, cur)).join(" · ");
}

interface TenantStat {
  tenantId: string;
  name: string;
  plan: string;
  paid: number;
  paidByCurrency: Record<string, number>;
  primaryPaidSort: number;
  onTime: number;
  onTimePct: number | null;
  avgDays: number | null;
  inFlight: number;
  rejected: number;
  failed: number;
  cancelled: number;
}

function buildStats(
  activePayouts: PlatformPayout[],
  activeTenants: TenantContext[],
): TenantStat[] {
  return activeTenants
    .filter((t) => t.id !== "platform")
    .map((t) => {
      const rows = activePayouts.filter((p) => p.tenantId === t.id);
      const paid = rows.filter((p) => p.status === "paid");
      const onTime = paid.filter(isOnTime);
      const days = paid.map(processingDays).filter((d): d is number => d !== null);
      const paidByCurrency: Record<string, number> = {};
      for (const p of paid) {
        paidByCurrency[p.currency] = (paidByCurrency[p.currency] ?? 0) + p.amount;
      }
      const primaryPaidSort = paidByCurrency.USD ?? Object.values(paidByCurrency)[0] ?? 0;

      return {
        tenantId: t.id,
        name: t.name,
        plan: t.plan,
        paid: paid.length,
        paidByCurrency,
        primaryPaidSort,
        onTime: onTime.length,
        onTimePct: paid.length > 0 ? Math.round((onTime.length / paid.length) * 100) : null,
        avgDays:
          days.length > 0
            ? Math.round((days.reduce((s, d) => s + d, 0) / days.length) * 10) / 10
            : null,
        inFlight: rows.filter(
          (p) =>
            p.status === "pending" ||
            p.status === "approved" ||
            p.status === "processing" ||
            p.status === "on-hold",
        ).length,
        rejected: rows.filter((p) => p.status === "rejected").length,
        failed: rows.filter((p) => p.status === "failed").length,
        cancelled: rows.filter((p) => p.status === "cancelled").length,
      };
    });
}

export function PayoutStatisticsPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canApprove = !isReadOnly && can(["*", "payout.approve", "payout.*"], user);
  const canReadTenants = can(["*", "platform.tenants.read", "platform.tenants.manage"], user);

  const [printing, setPrinting] = useState(false);
  const printTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
      }
    };
  }, []);

  const payouts = usePayouts();
  const tenants = useTenants();

  const stats = useMemo(() => buildStats(payouts, tenants), [payouts, tenants]);

  const totals = useMemo(() => {
    const paidRows = payouts.filter((p) => p.status === "paid");
    const onTime = paidRows.filter(isOnTime);

    const statusCounts = {
      paid: paidRows.length,
      approved: payouts.filter((p) => p.status === "approved").length,
      processing: payouts.filter((p) => p.status === "processing").length,
      pending: payouts.filter((p) => p.status === "pending").length,
      onHold: payouts.filter((p) => p.status === "on-hold").length,
      rejected: payouts.filter((p) => p.status === "rejected").length,
      failed: payouts.filter((p) => p.status === "failed").length,
      cancelled: payouts.filter((p) => p.status === "cancelled").length,
    };

    const rowWiseByCurrency: Record<string, number> = {};
    for (const p of paidRows) {
      rowWiseByCurrency[p.currency] = (rowWiseByCurrency[p.currency] ?? 0) + p.amount;
    }

    const tenantWiseByCurrency: Record<string, number> = {};
    for (const s of stats) {
      for (const [cur, amt] of Object.entries(s.paidByCurrency)) {
        tenantWiseByCurrency[cur] = (tenantWiseByCurrency[cur] ?? 0) + amt;
      }
    }

    const currencies = [
      ...new Set([...Object.keys(rowWiseByCurrency), ...Object.keys(tenantWiseByCurrency)]),
    ].sort((a, b) => a.localeCompare(b));

    const totalsMatch = currencies.every(
      (cur) => Math.abs((rowWiseByCurrency[cur] ?? 0) - (tenantWiseByCurrency[cur] ?? 0)) < 0.01,
    );

    const sumStatusCounts =
      statusCounts.paid +
      statusCounts.approved +
      statusCounts.processing +
      statusCounts.pending +
      statusCounts.onHold +
      statusCounts.rejected +
      statusCounts.failed +
      statusCounts.cancelled;

    const rowsMatch =
      stats.reduce((s, x) => s + x.paid, 0) === statusCounts.paid &&
      sumStatusCounts === payouts.length;

    const inFlightTotal =
      statusCounts.pending + statusCounts.approved + statusCounts.processing + statusCounts.onHold;

    return {
      statusCounts,
      currencies,
      rowWiseByCurrency,
      onTimePct:
        paidRows.length > 0 ? Math.round((onTime.length / paidRows.length) * 100) : null,
      paidCount: paidRows.length,
      inFlightTotal,
      exceptionsTotal: statusCounts.failed + statusCounts.onHold,
      intakeRows: payouts.length,
      totalsMatch,
      rowsMatch,
      reconciled: totalsMatch && rowsMatch,
    };
  }, [stats, payouts]);

  const handleExport = () => {
    exportToCsv(
      stats,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenantId },
        { key: "tenant", header: "Tenant", value: (r) => r.name },
        { key: "plan", header: "Plan", value: (r) => r.plan },
        { key: "paid", header: "Paid Count", value: (r) => r.paid },
        ...totals.currencies.map((cur) => ({
          key: `paid_${cur}`,
          header: `Total Paid (${cur})`,
          value: (r: TenantStat) => r.paidByCurrency[cur] ?? 0,
        })),
        { key: "onTimePct", header: `On-Time % (<= ${ON_TIME_DAYS}d)`, value: (r) => r.onTimePct ?? "n/a" },
        { key: "avgDays", header: "Avg Days to Pay", value: (r) => r.avgDays ?? "n/a" },
        { key: "inFlight", header: "In Flight (incl. on-hold)", value: (r) => r.inFlight },
        { key: "rejected", header: "Rejected", value: (r) => r.rejected },
        { key: "failed", header: "Failed", value: (r) => r.failed },
        { key: "cancelled", header: "Cancelled", value: (r) => r.cancelled },
      ],
      `payout-statistics-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (stats.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "payout-stats.csv_exported",
      target: "payout-statistics",
      severity: "info",
      detail: `Exported payout statistics for ${stats.length} tenant(s) across ${totals.currencies.join(", ") || "no currencies"}.`,
    });
  };

  const printReport = () => {
    if (printTimerRef.current !== null) {
      window.clearTimeout(printTimerRef.current);
    }
    setPrinting(true);
    recordAudit({
      actor: user.name,
      action: "payout-stats.printed",
      target: "payout-statistics",
      severity: "info",
      detail:
        `Printed cross-tenant payout statistics — ${stats.length} tenants, ` +
        `${totals.intakeRows} intake rows (${totals.statusCounts.paid} paid / ${totals.inFlightTotal} in-flight / ` +
        `${totals.statusCounts.rejected} rejected / ${totals.statusCounts.failed} failed / ` +
        `${totals.statusCounts.cancelled} cancelled), on-time ${totals.onTimePct ?? "n/a"}%.`,
    });
    toast({
      title: "Print view ready",
      description: "Opening your browser print dialog — choose Save as PDF to keep a copy.",
    });
    printTimerRef.current = window.setTimeout(() => {
      printTimerRef.current = null;
      window.print();
      setPrinting(false);
    }, 250);
  };

  const columns: Column<TenantStat>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => (
        <div>
          <p className="text-sm font-medium">{r.name}</p>
          <p className="font-mono text-[11px] text-muted-foreground">{r.tenantId}</p>
        </div>
      ),
      sortValue: (r) => r.name,
    },
    {
      key: "plan",
      header: "Plan",
      cell: (r) => <Badge variant="outline" className="text-[10px] capitalize">{r.plan}</Badge>,
      sortValue: (r) => r.plan,
    },
    {
      key: "paid",
      header: "Paid",
      numeric: true,
      cell: (r) => <span className="font-mono tabular-nums">{r.paid}</span>,
      sortValue: (r) => r.paid,
    },
    {
      key: "total",
      header: "Total Paid",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-xs font-medium tabular-nums">
          {formatCurrencyTotals(r.paidByCurrency)}
        </span>
      ),
      sortValue: (r) => r.primaryPaidSort,
    },
    {
      key: "ontime",
      header: `On-time (<= ${ON_TIME_DAYS}d)`,
      numeric: true,
      cell: (r) =>
        r.onTimePct === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <Badge
            variant="outline"
            className={cn(
              "font-mono text-[10px] tabular-nums",
              r.onTimePct >= 90
                ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300"
                : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
            )}
          >
            {r.onTimePct}%
          </Badge>
        ),
      sortValue: (r) => r.onTimePct ?? -1,
    },
    {
      key: "avg",
      header: "Avg Days",
      numeric: true,
      cell: (r) =>
        r.avgDays === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className="font-mono text-xs tabular-nums">{r.avgDays} d</span>
        ),
      sortValue: (r) => r.avgDays ?? -1,
    },
    {
      key: "inflight",
      header: "In Flight",
      numeric: true,
      cell: (r) => <span className="font-mono tabular-nums">{r.inFlight}</span>,
      sortValue: (r) => r.inFlight,
    },
    {
      key: "exceptions",
      header: "Rej / Fail / Cxl",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {r.rejected} /{" "}
          <span className={r.failed > 0 ? "font-semibold text-rose-700 dark:text-rose-400" : ""}>
            {r.failed}
          </span>{" "}
          / {r.cancelled}
        </span>
      ),
      sortValue: (r) => r.rejected + r.failed + r.cancelled,
    },
  ];

  const sc = totals.statusCounts;

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  totals.reconciled
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    totals.reconciled
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-rose-600 dark:bg-rose-400",
                  )}
                />
                {totals.reconciled
                  ? `Reconciled across ${totals.intakeRows} rows`
                  : "Reconciliation mismatch detected"}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Statistics
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live cross-tenant payout aggregates with dynamic native-currency tie-out, on-time SLA rates, and published methodology.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExport}
              disabled={stats.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={printReport}
              disabled={printing}
              aria-label="Print payout statistics"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              {printing ? "Preparing…" : "Print report"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Payout statistics summary"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Paid (By Currency)</span>
              <DollarSign className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrencyTotals(totals.rowWiseByCurrency)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {totals.currencies.length} active currenc{totals.currencies.length === 1 ? "y" : "ies"} (no FX sum)
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">On-Time ({ON_TIME_DAYS}d SLA)</span>
              <Timer
                className={cn(
                  "h-4 w-4 shrink-0",
                  totals.onTimePct === null
                    ? "text-muted-foreground"
                    : totals.onTimePct >= 90
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totals.onTimePct === null ? "n/a" : `${totals.onTimePct}%`}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Denominator: {totals.paidCount} settled payout{totals.paidCount === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Paid / Total Intake</span>
              <ClipboardList className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totals.paidCount} / {totals.intakeRows}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Across {stats.length} active tenant{stats.length === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">In-Flight &amp; Failed</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  totals.exceptionsTotal > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totals.inFlightTotal} · {sc.failed}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {sc.onHold} on hold · {sc.rejected} rejected · {sc.cancelled} cancelled
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Reconciliation Tie-Out Banner ══ */}
        <Card className="border-border/80">
          <CardContent className="p-4">
            <div className="flex flex-wrap items-start gap-3">
              <CheckCircle2
                className={cn(
                  "mt-0.5 h-4 w-4 shrink-0",
                  totals.reconciled
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400",
                )}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-semibold text-foreground">
                  {totals.reconciled
                    ? "Reconciles with live intake rows"
                    : "Reconciliation mismatch — review intake data"}
                </p>
                <p className="mt-1 font-mono tabular-nums text-muted-foreground">
                  {totals.intakeRows} = {sc.paid} paid + {sc.approved} approved + {sc.processing}{" "}
                  processing + {sc.pending} pending + {sc.onHold} on-hold + {sc.rejected} rejected
                  + {sc.failed} failed + {sc.cancelled} cancelled.
                </p>
                <p className="mt-1 text-muted-foreground">
                  Dynamic currency tie-out ({totals.currencies.join(", ") || "none"}):{" "}
                  <span className="font-mono tabular-nums">
                    {formatCurrencyTotals(totals.rowWiseByCurrency)}
                  </span>{" "}
                  row-wise vs per-tenant {totals.totalsMatch ? "(matched)" : "(mismatch)"};{" "}
                  {totals.paidCount} paid rows across {stats.filter((s) => s.paid > 0).length}{" "}
                  tenant(s) {totals.rowsMatch ? "(matched)" : "(mismatch)"}.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Per-Tenant Breakdown Table ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Per-tenant payout performance</CardTitle>
            <CardDescription className="text-xs">
              {canReadTenants
                ? "Select a tenant row to inspect tenant billing and payout details."
                : "Read-only aggregate table (tenant drill-through requires tenant read permission)."}
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable<TenantStat>
              columns={columns}
              data={stats}
              rowKey={(r) => r.tenantId}
              onRowClick={
                canReadTenants ? (r) => navigate("tenant-detail", { id: r.tenantId }) : undefined
              }
              searchableText={(r) => `${r.name} ${r.tenantId} ${r.plan}`}
              searchPlaceholder="Search tenants…"
              pageSize={10}
              emptyTitle="No payout rows"
              emptyDescription="No intake rows match the current dataset."
            />
          </CardContent>
        </Card>

        {/* ══ ZONE 5: Published Methodology ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Methodology (published)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">Counted:</span> every payout intake row
              on this platform ({totals.intakeRows} rows across {stats.length} tenants). Total paid
              sums rows with status <code>paid</code> only. On-time counts paid rows whose payment
              landed within <code>{ON_TIME_DAYS} days</code> (
              <span className="inline-flex items-center gap-1 font-mono">
                createdAt
                <ArrowRight className="inline h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                processedAt
              </span>
              ); the denominator is paid rows only.
            </p>
            <p>
              <span className="font-medium text-foreground">In-flight &amp; exceptions:</span>{" "}
              pending, approved, processing, and on-hold rows are counted under In Flight. Rejected
              (operator decision), failed (rail outcome), and cancelled (operator cancellation) are
              tracked separately so denominators stay accurate.
            </p>
            <p>
              <span className="font-medium text-foreground">Currency integrity:</span> amounts are
              grouped per native payout currency across both row-wise and per-tenant calculations —
              no synthetic FX conversion is applied.
            </p>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
