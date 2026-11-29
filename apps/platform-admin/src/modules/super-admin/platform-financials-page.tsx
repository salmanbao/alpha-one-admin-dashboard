"use client";

import { useMemo } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency, StatusBadge } from "@/components/platform/status";
import { useInvoices } from "@/lib/platform/invoice-store";
import { computeInvoiceFinancialBreakdown } from "@/lib/platform/fleet-governance";
import { usePlatform } from "@/lib/platform/platform-context";
import { exportToCsv } from "@/lib/platform/export-utils";
import { DollarSign, TrendingUp, TrendingDown, Receipt, CheckCircle2, Clock, FileText, Download } from "lucide-react";

interface PlatformInvoiceRow {
  id: string;
  invoiceNumber: string;
  tenant: string;
  amount: number;
  status: string;
  due: string;
  method: string;
}

export function PlatformFinancialsPage() {
  const { navigate } = usePlatform();
  const invoices = useInvoices();

  const invoiceRows = useMemo<PlatformInvoiceRow[]>(
    () =>
      invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        tenant: inv.tenantName || inv.tenantId,
        amount: inv.total,
        status: inv.status ?? "draft",
        due: inv.dueDate,
        method: inv.status === "paid" ? "ACH / Card" : "Invoice Net-15",
      })),
    [invoices],
  );

  const breakdown = useMemo(
    () => computeInvoiceFinancialBreakdown(invoices),
    [invoices],
  );

  const columns: Column<PlatformInvoiceRow>[] = [
    { key: "invoiceNumber", header: "Invoice", cell: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span>, sortValue: (r) => r.invoiceNumber },
    { key: "tenant", header: "Tenant", cell: (r) => <span className="font-medium">{r.tenant}</span>, sortValue: (r) => r.tenant },
    { key: "amount", header: "Amount", cell: (r) => <span className="tabular-nums text-xs">{formatCurrency(r.amount, "USD")}</span>, sortValue: (r) => r.amount, numeric: true },
    { key: "due", header: "Due", cell: (r) => <span className="text-xs tabular-nums">{new Date(r.due).toLocaleDateString()}</span>, sortValue: (r) => r.due },
    { key: "method", header: "Method", cell: (r) => <span className="text-xs text-muted-foreground">{r.method}</span>, sortValue: (r) => r.method },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <StatusBadge
          tone={
            r.status === "paid"
              ? "success"
              : r.status === "draft" || r.status === "sent"
                ? "warning"
                : r.status === "disputed"
                  ? "info"
                  : r.status === "cancelled"
                    ? "muted"
                    : "danger"
          }
        >
          {r.status}
        </StatusBadge>
      ),
      sortValue: (r) => r.status,
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          onClick={(e) => {
            e.stopPropagation();
            navigate("invoice-detail", { id: r.id });
          }}
        >
          <FileText className="mr-1 h-3 w-3" /> View
        </Button>
      ),
    },
  ];

  const handleExport = () => {
    exportToCsv(
      invoiceRows,
      [
        { key: "invoiceNumber", header: "Invoice", value: (r) => r.invoiceNumber },
        { key: "tenant", header: "Tenant", value: (r) => r.tenant },
        { key: "amount", header: "Amount", value: (r) => r.amount },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "due", header: "Due Date", value: (r) => r.due },
      ],
      `platform-financials-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <Page>
      <PageHeader
        title="Platform Financials"
        description="Live revenue breakdown, plan vs usage metering, and invoice status across all tenants."
        icon={DollarSign}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExport} disabled={invoiceRows.length === 0}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("platform-billing")}>
              Open Billing &amp; Dunning
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Monthly Invoiced" value={formatCurrency(breakdown.mrr)} icon={TrendingUp} tone="positive" />
          <MetricCard label="ARR Run-Rate" value={formatCurrency(breakdown.arr)} icon={DollarSign} tone="positive" />
          <MetricCard label="Plan Subscriptions" value={formatCurrency(breakdown.planRevenue)} icon={Receipt} />
          <MetricCard label="Usage & Overages" value={formatCurrency(breakdown.usageRevenue)} icon={TrendingDown} />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-2"><span className="text-sm font-medium">Revenue composition</span></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">Plan subscriptions</span>
                <span className="text-muted-foreground tabular-nums">{formatCurrency(breakdown.planRevenue)} · {breakdown.planPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${breakdown.planPct}%` }} />
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">Usage &amp; overages</span>
                <span className="text-muted-foreground tabular-nums">{formatCurrency(breakdown.usageRevenue)} · {breakdown.usagePct}%</span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div className="h-full rounded-full bg-amber-600" style={{ width: `${breakdown.usagePct}%` }} />
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">Tax &amp; pass-through fees</span>
                <span className="text-muted-foreground tabular-nums">{formatCurrency(breakdown.taxAndFeesRevenue)} · {breakdown.taxAndFeesPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div className="h-full rounded-full bg-sky-600" style={{ width: `${breakdown.taxAndFeesPct}%` }} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><span className="text-sm font-medium">Invoice status</span></CardHeader>
            <CardContent className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Paid</span>
                <span className="font-medium tabular-nums">{breakdown.paidCount} invoice{breakdown.paidCount === 1 ? "" : "s"}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-amber-500" /> Draft / Sent</span>
                <span className="font-medium tabular-nums">{breakdown.pendingCount} invoice{breakdown.pendingCount === 1 ? "" : "s"}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5"><TrendingDown className="h-3.5 w-3.5 text-rose-500" /> Past due</span>
                <span className="font-medium tabular-nums">{breakdown.pastDueCount} invoice{breakdown.pastDueCount === 1 ? "" : "s"}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5 text-sky-500" /> Disputed</span>
                <span className="font-medium tabular-nums">{breakdown.disputedCount} invoice{breakdown.disputedCount === 1 ? "" : "s"}</span>
              </div>
              <div className="pt-2 border-t flex items-center justify-between text-xs">
                <span className="font-medium">Total outstanding</span>
                <span className="font-bold tabular-nums">{formatCurrency(breakdown.outstandingTotal)}</span>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <span className="text-sm font-medium">Per-tenant invoices</span>
            <Badge variant="outline" className="text-[10px] tabular-nums">{invoiceRows.length} total</Badge>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={invoiceRows}
              rowKey={(r) => r.id}
              onRowClick={(r) => navigate("invoice-detail", { id: r.id })}
              searchableText={(r) => `${r.invoiceNumber} ${r.tenant} ${r.status}`}
              searchPlaceholder="Search invoices…"
              pageSize={10}
              emptyTitle="No invoices yet"
              emptyDescription="Invoices appear here after the first billing cycle."
            />
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}