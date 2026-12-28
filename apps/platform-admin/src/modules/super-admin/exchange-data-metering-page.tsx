"use client";

/**
 * Futures Exchange Data Vendor Metering — Terra Operations Control Plane.
 *
 * Wired to live `exchange-metering-store.ts`, `enterprise-fleet-store.ts`
 * (`cmeAudits`), `tenant-store.ts`, and `invoice-store.ts` (`createInvoice`).
 * Explicitly reconciles Non-Pro ($12/seat) and Pro ($135/seat) wholesale rates.
 */

import { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Receipt,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useTenants } from "@/lib/platform/tenant-store";
import { useEnterpriseFleet } from "@/lib/platform/enterprise-fleet-store";
import { createInvoice } from "@/lib/platform/invoice-store";
import {
  EXCHANGE_NON_PRO_RATE_USD,
  EXCHANGE_PRO_RATE_USD,
  computeExchangeRowFinancials,
  markExchangeBatchInvoiced,
  syncExchangeMeteringFromCme,
  useExchangeMetering,
  verifyVendorBatch,
  type ExchangeAttestationStatus,
  type ExchangeVendorSeatRow,
} from "@/lib/platform/exchange-metering-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

function formatUtc(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      year: "numeric",
      month: "short",
      day: "2-digit",
    }).format(d) + " UTC"
  );
}

function attestationTone(status: ExchangeAttestationStatus): "success" | "warning" | "danger" {
  if (status === "verified") return "success";
  if (status === "discrepancy") return "danger";
  return "warning";
}

export function ExchangeDataMeteringPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const rows = useExchangeMetering();
  const tenants = useTenants();
  const { cmeAudits } = useEnterpriseFleet();

  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [invoiceTarget, setInvoiceTarget] = useState<ExchangeVendorSeatRow | null>(null);

  const tenantNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) map.set(t.id, t.name);
    return map;
  }, [tenants]);

  const enrichedRows = useMemo(
    () =>
      rows.map((row) => ({
        row,
        fin: computeExchangeRowFinancials(row),
        tenantDisplayName: tenantNameById.get(row.tenantId) ?? row.tenantName,
        cmeMatch: cmeAudits.find((a) => a.tenantId === row.tenantId),
      })),
    [rows, tenantNameById, cmeAudits],
  );

  const summary = useMemo(() => {
    const nonProSeats = rows.reduce((s, r) => s + r.nonProSeats, 0);
    const proSeats = rows.reduce((s, r) => s + r.proSeats, 0);
    const seats = nonProSeats + proSeats;
    const nonProCogs = enrichedRows.reduce((s, x) => s + x.fin.nonProCogs, 0);
    const proCogs = enrichedRows.reduce((s, x) => s + x.fin.proCogs, 0);
    const wholesaleCogs = nonProCogs + proCogs;
    const billed = rows.reduce((s, r) => s + r.passThroughBilledUsd, 0);
    const netSpread = billed - wholesaleCogs;
    const discrepancyCount = rows.filter((r) => r.attestationStatus === "discrepancy").length;
    const pendingCount = rows.filter((r) => r.attestationStatus === "pending").length;
    return {
      nonProSeats,
      proSeats,
      seats,
      nonProCogs,
      proCogs,
      wholesaleCogs,
      billed,
      netSpread,
      discrepancyCount,
      pendingCount,
    };
  }, [rows, enrichedRows]);

  const selectedEntry = useMemo(
    () => (selectedRowId ? enrichedRows.find((x) => x.row.id === selectedRowId) ?? null : null),
    [enrichedRows, selectedRowId],
  );

  const handleSyncFromCme = () => {
    if (!canManage) return;
    const matched = syncExchangeMeteringFromCme(cmeAudits, user.name);
    toast({
      title: "CME attestations synced",
      description: `Updated ${matched} vendor metering batch${matched === 1 ? "" : "es"} from CME audit ledger.`,
    });
  };

  const handleVerify = (row: ExchangeVendorSeatRow) => {
    if (!canManage) return;
    verifyVendorBatch(row.id, user.name);
    toast({
      title: "Vendor batch verified",
      description: `${row.vendor} seat report (${row.id}) for ${tenantNameById.get(row.tenantId) ?? row.tenantName} marked verified.`,
    });
  };

  const openInvoiceDialog = (row: ExchangeVendorSeatRow) => {
    setSelectedRowId(null);
    setInvoiceTarget(row);
  };

  const handleExport = () => {
    recordAudit({
      actor: user.name,
      action: "exchange_metering.exported",
      target: "exchange-data-metering",
      severity: "info",
      detail: `Exported exchange data vendor ledger (${rows.length} batches, COGS=${formatCurrency(summary.wholesaleCogs)}, billed=${formatCurrency(summary.billed)}).`,
    });
    exportToCsv(
      enrichedRows,
      [
        { key: "id", header: "Batch ID", value: (x) => x.row.id },
        { key: "tenant", header: "Tenant", value: (x) => x.tenantDisplayName },
        { key: "vendor", header: "Data Vendor", value: (x) => x.row.vendor },
        { key: "bundle", header: "Exchange Bundle", value: (x) => x.row.exchangeBundle },
        { key: "billingCycle", header: "Billing Cycle", value: (x) => x.row.billingCycle },
        { key: "nonProSeats", header: "Non-Pro Seats", value: (x) => x.row.nonProSeats },
        { key: "nonProRateUsd", header: "Non-Pro Rate (USD)", value: (x) => x.row.wholesaleRateUsd },
        { key: "nonProCogs", header: "Non-Pro COGS (USD)", value: (x) => x.fin.nonProCogs },
        { key: "proSeats", header: "Pro Seats", value: (x) => x.row.proSeats },
        { key: "proRateUsd", header: "Pro Rate (USD)", value: (x) => x.row.proWholesaleRateUsd },
        { key: "proCogs", header: "Pro COGS (USD)", value: (x) => x.fin.proCogs },
        { key: "wholesaleCogs", header: "Total Wholesale COGS (USD)", value: (x) => x.fin.wholesaleCogs },
        { key: "billed", header: "Pass-Through Billed (USD)", value: (x) => x.row.passThroughBilledUsd },
        { key: "netSpread", header: "Net Spread (USD)", value: (x) => x.fin.netSpread },
        { key: "marginPct", header: "Margin (%)", value: (x) => Number(x.fin.marginPct.toFixed(1)) },
        { key: "status", header: "Attestation Status", value: (x) => x.row.attestationStatus },
        { key: "invoiceId", header: "Invoice ID", value: (x) => x.row.invoiceId ?? "" },
      ],
      "exchange-data-vendor-metering.csv",
    );
  };

  const columns: Column<(typeof enrichedRows)[number]>[] = [
    {
      key: "tenant",
      header: "Tenant & Vendor",
      sortValue: (x) => `${x.tenantDisplayName} ${x.row.vendor}`,
      cell: (x) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-medium">{x.tenantDisplayName}</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {x.row.id}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {x.row.vendor} · {x.row.exchangeBundle}
          </p>
        </div>
      ),
    },
    {
      key: "nonProSeats",
      header: `Non-Pro ($${EXCHANGE_NON_PRO_RATE_USD})`,
      numeric: true,
      sortValue: (x) => x.row.nonProSeats,
      cell: (x) => (
        <div className="flex flex-col items-end">
          <span className="font-mono text-xs tabular-nums">{x.row.nonProSeats.toLocaleString()}</span>
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {formatCurrency(x.fin.nonProCogs)}
          </span>
        </div>
      ),
    },
    {
      key: "proSeats",
      header: `Pro ($${EXCHANGE_PRO_RATE_USD})`,
      numeric: true,
      sortValue: (x) => x.row.proSeats,
      cell: (x) => (
        <div className="flex flex-col items-end">
          <span className="font-mono text-xs tabular-nums">{x.row.proSeats.toLocaleString()}</span>
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {formatCurrency(x.fin.proCogs)}
          </span>
        </div>
      ),
    },
    {
      key: "wholesaleCogs",
      header: "Wholesale COGS",
      numeric: true,
      sortValue: (x) => x.fin.wholesaleCogs,
      cell: (x) => (
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {formatCurrency(x.fin.wholesaleCogs)}
        </span>
      ),
    },
    {
      key: "billed",
      header: "Pass-Through Billed",
      numeric: true,
      sortValue: (x) => x.row.passThroughBilledUsd,
      cell: (x) => (
        <div className="flex flex-col items-end">
          <span className="font-mono text-xs font-medium tabular-nums">
            {formatCurrency(x.row.passThroughBilledUsd)}
          </span>
          <span
            className={cn(
              "text-[10px] tabular-nums",
              x.fin.netSpread < 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-emerald-700 dark:text-emerald-400",
            )}
          >
            {x.fin.netSpread >= 0 ? "+" : ""}
            {formatCurrency(x.fin.netSpread)} ({x.fin.marginPct.toFixed(1)}%)
          </span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (x) => x.row.attestationStatus,
      cell: (x) => (
        <div className="flex flex-col gap-1">
          <StatusBadge tone={attestationTone(x.row.attestationStatus)}>
            {x.row.attestationStatus}
          </StatusBadge>
          {x.row.invoiceId ? (
            <span className="font-mono text-[10px] text-muted-foreground">
              Inv: {x.row.invoiceId}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (x) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedRowId(x.row.id);
            }}
          >
            Reconcile
          </Button>
          {canManage && x.row.attestationStatus !== "verified" ? (
            <Button
              size="sm"
              variant="default"
              className="h-7 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                handleVerify(x.row);
              }}
            >
              Verify Batch
            </Button>
          ) : null}
          {canManage && !x.row.invoiceId ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                openInvoiceDialog(x.row);
              }}
            >
              <Receipt className="me-1 h-3 w-3" aria-hidden="true" />
              Invoice
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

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
                  summary.discrepancyCount > 0 || summary.netSpread < 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : summary.pendingCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.discrepancyCount > 0 || summary.netSpread < 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : summary.pendingCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.discrepancyCount > 0
                  ? `${summary.discrepancyCount} discrepancy batch${summary.discrepancyCount === 1 ? "" : "es"} flagged`
                  : summary.pendingCount > 0
                    ? `${summary.pendingCount} batch${summary.pendingCount === 1 ? "" : "es"} pending verification`
                    : "All vendor batches reconciled"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Futures Exchange Data Vendor Metering
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Reconcile monthly Non-Pro (${EXCHANGE_NON_PRO_RATE_USD}/seat) and Pro (${EXCHANGE_PRO_RATE_USD}/seat) sub-vendor usage across Rithmic, Tradovate, CQG, and dxFeed.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
              disabled={rows.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
            {canManage ? (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={handleSyncFromCme}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Sync from CME Attestations
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("exchange-data-compliance")}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              CME Compliance
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("platform-billing")}
            >
              <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
              Platform Billing
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Exchange metering totals"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Metered Seats</span>
              <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.seats.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {summary.nonProSeats.toLocaleString()} Non-Pro + {summary.proSeats.toLocaleString()} Pro
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Wholesale Exchange COGS</span>
              <Receipt className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.wholesaleCogs)}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              ${EXCHANGE_NON_PRO_RATE_USD}/Non-Pro ({formatCurrency(summary.nonProCogs)}) + ${EXCHANGE_PRO_RATE_USD}/Pro ({formatCurrency(summary.proCogs)})
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pass-Through Billed</span>
              <FileSpreadsheet className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.billed)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Invoiced across {rows.length} sub-vendor batches
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Net Data Handling Margin</span>
              <FileSpreadsheet className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                summary.netSpread < 0
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {formatCurrency(summary.netSpread)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {summary.netSpread < 0 ? "Underbilled vs wholesale COGS" : "Positive sub-vendor spread"}
            </p>
          </div>
        </section>

        {/* Explicit COGS Rate Schedule Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-4 py-2.5 text-xs">
          <span className="text-muted-foreground">
            Reconciliation formula:{" "}
            <span className="font-mono text-foreground">
              Wholesale COGS = (Non-Pro × ${EXCHANGE_NON_PRO_RATE_USD}) + (Pro × ${EXCHANGE_PRO_RATE_USD})
            </span>
          </span>
          <span className="font-mono tabular-nums text-muted-foreground">
            {summary.nonProSeats} × ${EXCHANGE_NON_PRO_RATE_USD} + {summary.proSeats} × ${EXCHANGE_PRO_RATE_USD} ={" "}
            <strong className="text-foreground">{formatCurrency(summary.wholesaleCogs)}</strong>
          </span>
        </div>

        {/* Charts with aligned titles & theme CSS variables */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Total Metered Seats by Vendor</CardTitle>
              <CardDescription>Combined Non-Pro + Pro active monthly subscribers</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={rows.map((r) => ({ vendor: r.vendor, seats: r.nonProSeats + r.proSeats }))}
                xKey="vendor"
                yKey="seats"
                color="var(--chart-1)"
                height={205}
                formatValue={(v) => v.toLocaleString()}
                label="Total metered exchange data seats by vendor"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pass-Through Billed Revenue by Vendor</CardTitle>
              <CardDescription>Monthly sub-vendor exchange billing totals (USD)</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={rows.map((r) => ({ vendor: r.vendor, billed: r.passThroughBilledUsd }))}
                xKey="vendor"
                yKey="billed"
                color="var(--chart-2)"
                height={205}
                formatValue={(v) => `$${(v / 1000).toFixed(v >= 1000 ? 0 : 1)}k`}
                label="Pass-through billed exchange revenue by vendor"
              />
            </CardContent>
          </Card>
        </div>

        {/* Vendor Metering DataTable */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Monthly Vendor Seat Counts &amp; Pass-Through Invoices</CardTitle>
            <CardDescription>
              Click any batch to open the reconciliation drawer, verify attestations, or post a pass-through invoice.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={enrichedRows}
              rowKey={(x) => x.row.id}
              onRowClick={(x) => setSelectedRowId(x.row.id)}
              searchableText={(x) =>
                `${x.row.id} ${x.tenantDisplayName} ${x.row.vendor} ${x.row.exchangeBundle} ${x.row.attestationStatus} ${x.row.invoiceId ?? ""}`
              }
              searchPlaceholder="Search batch ID, tenant, vendor, or bundle…"
              pageSize={10}
              emptyTitle="No vendor batches"
              emptyDescription="Sync from CME Attestations to populate vendor metering batches."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Reactive Vendor Reconciliation Detail Sheet */}
      <Sheet
        open={selectedEntry !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedRowId(null);
        }}
      >
        <SheetContent size="lg">
          {selectedEntry ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2">
                  <span>{selectedEntry.row.vendor} Reconciliation</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {selectedEntry.row.id}
                  </Badge>
                </SheetTitle>
                <SheetDescription>
                  {selectedEntry.tenantDisplayName} · {selectedEntry.row.billingCycle}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                  <div>
                    <p className="text-muted-foreground">Exchange Bundle</p>
                    <p className="mt-0.5 font-medium text-foreground">
                      {selectedEntry.row.exchangeBundle}
                    </p>
                  </div>
                  <StatusBadge tone={attestationTone(selectedEntry.row.attestationStatus)}>
                    {selectedEntry.row.attestationStatus}
                  </StatusBadge>
                </div>

                {/* Line-item COGS Math */}
                <div className="space-y-2 rounded-lg border p-3">
                  <p className="font-medium text-foreground">Wholesale COGS Breakdown</p>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      Non-Pro ({selectedEntry.row.nonProSeats.toLocaleString()} × ${selectedEntry.row.wholesaleRateUsd})
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(selectedEntry.fin.nonProCogs)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      Pro ({selectedEntry.row.proSeats.toLocaleString()} × ${selectedEntry.row.proWholesaleRateUsd})
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(selectedEntry.fin.proCogs)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-2 font-medium">
                    <span>Total Wholesale COGS</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(selectedEntry.fin.wholesaleCogs)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Pass-Through Billed</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(selectedEntry.row.passThroughBilledUsd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-2 font-semibold">
                    <span>Net Spread ({selectedEntry.fin.marginPct.toFixed(1)}%)</span>
                    <span
                      className={cn(
                        "font-mono tabular-nums",
                        selectedEntry.fin.netSpread < 0
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      {formatCurrency(selectedEntry.fin.netSpread)}
                    </span>
                  </div>
                </div>

                {/* Sync & Invoice metadata */}
                <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
                  <div>
                    <p className="text-muted-foreground">Last Synced</p>
                    <p className="mt-0.5 tabular-nums">{formatUtc(selectedEntry.row.lastSyncedAt)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Invoice Ref</p>
                    <p className="mt-0.5 font-mono">{selectedEntry.row.invoiceId ?? "Not invoiced"}</p>
                  </div>
                </div>

                {selectedEntry.cmeMatch ? (
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="font-medium text-foreground">Linked CME Audit Record</p>
                    <p className="mt-1 text-muted-foreground tabular-nums">
                      {selectedEntry.cmeMatch.nonProSeats.toLocaleString()} Non-Pro ·{" "}
                      {selectedEntry.cmeMatch.proSeats} Pro ·{" "}
                      {selectedEntry.cmeMatch.flaggedProDiscrepancies} discrepancy flag(s)
                    </p>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedRowId(null);
                      navigate("exchange-data-compliance");
                    }}
                  >
                    CME Compliance
                    <ArrowUpRight className="ms-1 h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedRowId(null);
                      navigate("platform-billing");
                    }}
                  >
                    Platform Billing
                  </Button>
                </div>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedRowId(null)}>
                  Close
                </Button>
                {canManage ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedEntry.row.attestationStatus !== "verified" ? (
                      <Button
                        size="sm"
                        onClick={() => handleVerify(selectedEntry.row)}
                      >
                        <CheckCircle2 className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Verify Batch
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={Boolean(selectedEntry.row.invoiceId)}
                      onClick={() => openInvoiceDialog(selectedEntry.row)}
                    >
                      <Receipt className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {selectedEntry.row.invoiceId
                        ? `Invoiced (${selectedEntry.row.invoiceId})`
                        : "Post to Invoice"}
                    </Button>
                  </div>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Post Pass-Through to Invoice SensitiveActionDialog */}
      <SensitiveActionDialog
        open={invoiceTarget !== null}
        onOpenChange={(open) => {
          if (!open) setInvoiceTarget(null);
        }}
        actionKey="exchange.post_invoice"
        requireReason
        tenantId={invoiceTarget?.tenantId}
        title={
          invoiceTarget
            ? `Post ${invoiceTarget.vendor} pass-through invoice (${formatCurrency(invoiceTarget.passThroughBilledUsd)})`
            : "Post pass-through invoice"
        }
        consequence="Creates a new sent invoice in Platform Billing with itemized Non-Pro and Pro exchange fee lines and marks this metering batch invoiced."
        beforeState={
          invoiceTarget
            ? {
                batchId: invoiceTarget.id,
                tenant: tenantNameById.get(invoiceTarget.tenantId) ?? invoiceTarget.tenantName,
                invoiceId: invoiceTarget.invoiceId ?? "none",
              }
            : undefined
        }
        afterState={
          invoiceTarget
            ? {
                batchId: invoiceTarget.id,
                subtotal: invoiceTarget.passThroughBilledUsd,
                status: "invoiced",
              }
            : undefined
        }
        onExecute={(reason) => {
          if (!invoiceTarget) return;
          const fin = computeExchangeRowFinancials(invoiceTarget);
          const subtotal = invoiceTarget.passThroughBilledUsd;
          const tax = Math.round(subtotal * 0.18);
          const total = subtotal + tax;
          const result = createInvoice(
            invoiceTarget.tenantId,
            {
              status: "sent",
              lines: [
                {
                  id: `l-exm-np-${Date.now()}`,
                  description: `${invoiceTarget.vendor} Non-Pro Exchange Feed (${invoiceTarget.nonProSeats} seats @ $${invoiceTarget.wholesaleRateUsd} wholesale)`,
                  quantity: invoiceTarget.nonProSeats,
                  unitPrice: invoiceTarget.wholesaleRateUsd,
                  amount: fin.nonProCogs,
                },
                {
                  id: `l-exm-pro-${Date.now() + 1}`,
                  description: `${invoiceTarget.vendor} Pro Exchange Feed (${invoiceTarget.proSeats} seats @ $${invoiceTarget.proWholesaleRateUsd} wholesale)`,
                  quantity: invoiceTarget.proSeats,
                  unitPrice: invoiceTarget.proWholesaleRateUsd,
                  amount: fin.proCogs,
                },
                ...(fin.netSpread !== 0
                  ? [
                      {
                        id: `l-exm-spread-${Date.now() + 2}`,
                        description: `Exchange Data Handling Margin / Reconciliation (${invoiceTarget.billingCycle})`,
                        quantity: 1,
                        unitPrice: fin.netSpread,
                        amount: fin.netSpread,
                      },
                    ]
                  : []),
              ],
              subtotal,
              tax,
              total,
              notes: `Exchange metering batch ${invoiceTarget.id} (${invoiceTarget.vendor}) — ${reason}`,
            },
            user.name,
          );
          if (result.invoice?.id) {
            markExchangeBatchInvoiced(
              invoiceTarget.id,
              result.invoice.invoiceNumber || result.invoice.id,
              user.name,
            );
            toast({
              title: "Pass-through invoice posted",
              description: `Created ${result.invoice.invoiceNumber} (${formatCurrency(total)}) for ${result.invoice.tenantName}.`,
            });
          } else {
            toast({
              title: result.title,
              description: result.description,
              variant: "destructive",
            });
          }
          setInvoiceTarget(null);
        }}
      />
    </Page>
  );
}
