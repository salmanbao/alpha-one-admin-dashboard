"use client";

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency, StatusBadge } from "@/components/platform/status";
import { useInvoices } from "@/lib/platform/invoice-store";
import { computeInvoiceFinancialBreakdown } from "@/lib/platform/fleet-governance";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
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

type InvoiceStatusFilter = "all" | "paid" | "pending" | "past_due" | "disputed";

export function PlatformFinancialsPage() {
  const { navigate, user } = usePlatform();
  const canManageBilling = can("platform.billing.manage", user);
  const invoices = useInvoices();
  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>("all");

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

  const filteredInvoiceRows = useMemo(() => {
    if (statusFilter === "all") return invoiceRows;
    if (statusFilter === "paid") return invoiceRows.filter((r) => r.status === "paid");
    if (statusFilter === "pending") return invoiceRows.filter((r) => r.status === "draft" || r.status === "sent");
    if (statusFilter === "disputed") return invoiceRows.filter((r) => r.status === "disputed");
    return invoiceRows.filter((r) => r.status === "overdue" || r.status === "past_due");
  }, [invoiceRows, statusFilter]);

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
    ...(canManageBilling
      ? [
          {
            key: "actions",
            header: "",
            cell: (r: PlatformInvoiceRow) => (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("invoice-detail", { id: r.id });
                }}
              >
                <FileText className="me-1 h-3 w-3" /> View
              </Button>
            ),
          },
        ]
      : []),
  ];

  const handleExport = () => {
    exportToCsv(
      filteredInvoiceRows,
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

  const toggleStatusFilter = (next: InvoiceStatusFilter) => {
    setStatusFilter((prev) => (prev === next ? "all" : next));
  };

  return (
    <Page>
      <PageHeader
        title="Platform Financials"
        description="Live revenue breakdown, plan vs usage metering, and invoice status across all tenants."
        icon={DollarSign}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExport} disabled={filteredInvoiceRows.length === 0}>
              <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            {canManageBilling ? (
              <Button size="sm" variant="outline" onClick={() => navigate("platform-billing")}>
                Open Billing &amp; Dunning
              </Button>
            ) : null}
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
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <span className="text-sm font-medium">Invoice status</span>
              {statusFilter !== "all" ? (
                <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setStatusFilter("all")}>
                  Reset filter
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-1.5">
              <button
                type="button"
                onClick={() => toggleStatusFilter("paid")}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors hover:bg-muted/50",
                  statusFilter === "paid" && "bg-muted font-medium",
                )}
              >
                <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Paid</span>
                <span className="font-medium tabular-nums">{breakdown.paidCount} invoice{breakdown.paidCount === 1 ? "" : "s"}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter("pending")}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors hover:bg-muted/50",
                  statusFilter === "pending" && "bg-muted font-medium",
                )}
              >
                <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-amber-500" /> Draft / Sent</span>
                <span className="font-medium tabular-nums">{breakdown.pendingCount} invoice{breakdown.pendingCount === 1 ? "" : "s"}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter("past_due")}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors hover:bg-muted/50",
                  statusFilter === "past_due" && "bg-muted font-medium",
                )}
              >
                <span className="flex items-center gap-1.5"><TrendingDown className="h-3.5 w-3.5 text-rose-500" /> Past due</span>
                <span className="font-medium tabular-nums">{breakdown.pastDueCount} invoice{breakdown.pastDueCount === 1 ? "" : "s"}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter("disputed")}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors hover:bg-muted/50",
                  statusFilter === "disputed" && "bg-muted font-medium",
                )}
              >
                <span className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5 text-sky-500" /> Disputed</span>
                <span className="font-medium tabular-nums">{breakdown.disputedCount} invoice{breakdown.disputedCount === 1 ? "" : "s"}</span>
              </button>
              <div className="pt-2 mt-1 border-t flex items-center justify-between px-2 text-xs">
                <span className="font-medium">Total outstanding</span>
                <span className="font-bold tabular-nums">{formatCurrency(breakdown.outstandingTotal)}</span>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">Per-tenant invoices</span>
                <Badge variant="outline" className="text-[10px] tabular-nums">{filteredInvoiceRows.length} shown</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {([
                  { id: "all", label: "All" },
                  { id: "paid", label: "Paid" },
                  { id: "pending", label: "Draft / Sent" },
                  { id: "past_due", label: "Past Due" },
                  { id: "disputed", label: "Disputed" },
                ] as const).map((tab) => (
                  <Button
                    key={tab.id}
                    size="sm"
                    variant={statusFilter === tab.id ? "default" : "outline"}
                    onClick={() => setStatusFilter(tab.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredInvoiceRows}
              rowKey={(r) => r.id}
              onRowClick={canManageBilling ? (r) => navigate("invoice-detail", { id: r.id }) : undefined}
              searchableText={(r) => `${r.invoiceNumber} ${r.tenant} ${r.status}`}
              searchPlaceholder="Search invoices…"
              pageSize={10}
              emptyTitle="No matching invoices"
              emptyDescription={statusFilter === "all" ? "Invoices appear here after the first billing cycle." : "Try clearing the invoice status filter."}
            />
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}