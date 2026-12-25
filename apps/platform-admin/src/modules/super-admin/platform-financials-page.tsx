"use client";

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency, StatusBadge } from "@/components/platform/status";
import { useInvoices, type Invoice } from "@/lib/platform/invoice-store";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  Download,
  FileText,
  Lock,
  Receipt,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

interface PlatformInvoiceRow {
  id: string;
  invoiceNumber: string;
  tenant: string;
  currency: string;
  amount: number;
  status: string;
  due: string;
  method: string;
}

type InvoiceStatusFilter = "all" | "paid" | "pending" | "past_due" | "disputed" | "cancelled";

function isPastDueStatus(status: string): boolean {
  return status === "past due" || status === "past_due" || status === "overdue";
}

function formatDueDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (match) {
    const localDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return localDate.toLocaleDateString();
  }
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : parsed.toLocaleDateString();
}

function formatCurrencyMap(totals: Record<string, number>, signedPrefix = ""): string {
  const entries = Object.entries(totals).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return formatCurrency(0, "USD");
  return entries
    .map(([currency, amount]) => {
      if (amount === 0) return formatCurrency(0, currency);
      if (signedPrefix && amount > 0) return `${signedPrefix}${formatCurrency(amount, currency)}`;
      if (amount < 0) return `-${formatCurrency(Math.abs(amount), currency)}`;
      return formatCurrency(amount, currency);
    })
    .join(" · ");
}

interface CurrencyFinancialBreakdown {
  mrrByCurrency: Record<string, number>;
  arrByCurrency: Record<string, number>;
  planByCurrency: Record<string, number>;
  usageByCurrency: Record<string, number>;
  slaCreditsByCurrency: Record<string, number>;
  taxAndFeesByCurrency: Record<string, number>;
  outstandingByCurrency: Record<string, number>;
  currencies: string[];
  paidCount: number;
  pendingCount: number;
  pastDueCount: number;
  disputedCount: number;
  cancelledCount: number;
  activeCount: number;
}

function addCurrency(map: Record<string, number>, currency: string, delta: number): void {
  map[currency] = (map[currency] ?? 0) + delta;
}

function computePerCurrencyBreakdown(invoices: ReadonlyArray<Invoice>): CurrencyFinancialBreakdown {
  const mrrByCurrency: Record<string, number> = {};
  const arrByCurrency: Record<string, number> = {};
  const planByCurrency: Record<string, number> = {};
  const usageByCurrency: Record<string, number> = {};
  const slaCreditsByCurrency: Record<string, number> = {};
  const taxAndFeesByCurrency: Record<string, number> = {};
  const outstandingByCurrency: Record<string, number> = {};
  const currencySet = new Set<string>();

  let paidCount = 0;
  let pendingCount = 0;
  let pastDueCount = 0;
  let disputedCount = 0;
  let cancelledCount = 0;

  for (const inv of invoices) {
    const currency = inv.currency || "USD";
    currencySet.add(currency);

    if (inv.status === "cancelled") {
      cancelledCount += 1;
      continue;
    }

    if (inv.status === "paid") paidCount += 1;
    else if (inv.status === "draft" || inv.status === "sent") pendingCount += 1;
    else if (isPastDueStatus(inv.status)) pastDueCount += 1;
    else if (inv.status === "disputed") disputedCount += 1;

    addCurrency(mrrByCurrency, currency, inv.total);
    addCurrency(arrByCurrency, currency, inv.total * 12);

    if (inv.status !== "paid") {
      addCurrency(outstandingByCurrency, currency, inv.total);
    }

    let lineTotal = 0;
    for (const line of inv.lines) {
      lineTotal += line.amount;
      if (line.amount < 0 && /sla|credit|discount/i.test(line.description)) {
        addCurrency(slaCreditsByCurrency, currency, Math.abs(line.amount));
      } else if (/overage|usage|storage|api|sms|email/i.test(line.description)) {
        addCurrency(usageByCurrency, currency, line.amount);
      } else {
        addCurrency(planByCurrency, currency, line.amount);
      }
    }

    const taxAndFees = Math.max(0, inv.total - lineTotal);
    addCurrency(taxAndFeesByCurrency, currency, Math.round(taxAndFees));
  }

  for (const currency of currencySet) {
    if (planByCurrency[currency] !== undefined) planByCurrency[currency] = Math.round(planByCurrency[currency]);
    if (usageByCurrency[currency] !== undefined) usageByCurrency[currency] = Math.round(usageByCurrency[currency]);
    if (slaCreditsByCurrency[currency] !== undefined) slaCreditsByCurrency[currency] = Math.round(slaCreditsByCurrency[currency]);
    if (taxAndFeesByCurrency[currency] !== undefined) taxAndFeesByCurrency[currency] = Math.round(taxAndFeesByCurrency[currency]);
  }

  return {
    mrrByCurrency,
    arrByCurrency,
    planByCurrency,
    usageByCurrency,
    slaCreditsByCurrency,
    taxAndFeesByCurrency,
    outstandingByCurrency,
    currencies: [...currencySet].sort((a, b) => a.localeCompare(b)),
    paidCount,
    pendingCount,
    pastDueCount,
    disputedCount,
    cancelledCount,
    activeCount: invoices.length - cancelledCount,
  };
}

function compositionShares(
  breakdown: CurrencyFinancialBreakdown,
  currency: string,
): { planPct: number; usagePct: number; taxAndFeesPct: number; creditPct: number } {
  const plan = Math.max(0, breakdown.planByCurrency[currency] ?? 0);
  const usage = Math.max(0, breakdown.usageByCurrency[currency] ?? 0);
  const tax = Math.max(0, breakdown.taxAndFeesByCurrency[currency] ?? 0);
  const credits = Math.max(0, breakdown.slaCreditsByCurrency[currency] ?? 0);
  const gross = plan + usage + tax;
  if (gross <= 0) return { planPct: 0, usagePct: 0, taxAndFeesPct: 0, creditPct: 0 };
  const planPct = Math.round((plan / gross) * 100);
  const usagePct = Math.round((usage / gross) * 100);
  const taxAndFeesPct = Math.max(0, 100 - planPct - usagePct);
  const creditPct = Math.min(100, Math.round((credits / gross) * 100));
  return { planPct, usagePct, taxAndFeesPct, creditPct };
}

export function PlatformFinancialsPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const invoices = useInvoices();
  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>("all");

  const invoiceRows = useMemo<PlatformInvoiceRow[]>(
    () =>
      invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        tenant: inv.tenantName || inv.tenantId,
        currency: inv.currency || "USD",
        amount: inv.total,
        status: inv.status ?? "draft",
        due: inv.dueDate,
        method:
          inv.status === "paid"
            ? "ACH / Card"
            : inv.status === "cancelled"
              ? "Voided"
              : "Invoice Net-15",
      })),
    [invoices],
  );

  const filteredInvoiceRows = useMemo(() => {
    if (statusFilter === "all") return invoiceRows;
    if (statusFilter === "paid") return invoiceRows.filter((r) => r.status === "paid");
    if (statusFilter === "pending") {
      return invoiceRows.filter((r) => r.status === "draft" || r.status === "sent");
    }
    if (statusFilter === "disputed") return invoiceRows.filter((r) => r.status === "disputed");
    if (statusFilter === "cancelled") return invoiceRows.filter((r) => r.status === "cancelled");
    return invoiceRows.filter((r) => isPastDueStatus(r.status));
  }, [invoiceRows, statusFilter]);

  const breakdown = useMemo(() => computePerCurrencyBreakdown(invoices), [invoices]);

  const activeCurrencies = useMemo(() => {
    const set = new Set<string>(Object.keys(breakdown.mrrByCurrency));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [breakdown.mrrByCurrency]);

  const columns: Column<PlatformInvoiceRow>[] = [
    {
      key: "invoiceNumber",
      header: "Invoice",
      cell: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span>,
      sortValue: (r) => r.invoiceNumber,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => <span className="text-sm font-medium">{r.tenant}</span>,
      sortValue: (r) => r.tenant,
    },
    {
      key: "amount",
      header: "Amount",
      cell: (r) => (
        <span className="font-mono text-xs font-medium tabular-nums">
          {formatCurrency(r.amount, r.currency)}
        </span>
      ),
      sortValue: (r) => r.amount,
      numeric: true,
    },
    {
      key: "currency",
      header: "Currency",
      cell: (r) => (
        <Badge variant="outline" className="font-mono text-[10px]">
          {r.currency}
        </Badge>
      ),
      sortValue: (r) => r.currency,
    },
    {
      key: "due",
      header: "Due",
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {formatDueDate(r.due)}
        </span>
      ),
      sortValue: (r) => r.due,
    },
    {
      key: "method",
      header: "Method",
      cell: (r) => <span className="text-xs text-muted-foreground">{r.method}</span>,
      sortValue: (r) => r.method,
    },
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
          {isPastDueStatus(r.status) ? "past due" : r.status}
        </StatusBadge>
      ),
      sortValue: (r) => r.status,
    },
    ...(canManage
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
        { key: "currency", header: "Currency", value: (r) => r.currency },
        { key: "amount", header: "Amount", value: (r) => r.amount },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "due", header: "Due Date", value: (r) => r.due },
        { key: "method", header: "Method", value: (r) => r.method },
      ],
      `platform-financials-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredInvoiceRows.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "financials.csv_exported",
      target: "platform-financials",
      severity: "info",
      detail: `Exported ${filteredInvoiceRows.length} invoice row(s) (filter: ${statusFilter}).`,
    });
  };

  const toggleStatusFilter = (next: InvoiceStatusFilter) => {
    setStatusFilter((prev) => (prev === next ? "all" : next));
  };

  const hasMultiCurrency = breakdown.currencies.length > 1;
  const statusTotal =
    breakdown.paidCount +
    breakdown.pendingCount +
    breakdown.pastDueCount +
    breakdown.disputedCount +
    breakdown.cancelledCount;

  const statusTabs: ReadonlyArray<{ id: InvoiceStatusFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: statusTotal },
    { id: "paid", label: "Paid", count: breakdown.paidCount },
    { id: "pending", label: "Draft / Sent", count: breakdown.pendingCount },
    { id: "past_due", label: "Past Due", count: breakdown.pastDueCount },
    { id: "disputed", label: "Disputed", count: breakdown.disputedCount },
    { id: "cancelled", label: "Cancelled", count: breakdown.cancelledCount },
  ];

  const primaryCurrency = activeCurrencies[0] ?? "USD";
  const hasAnyCredits = Object.values(breakdown.slaCreditsByCurrency).some((v) => v > 0);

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
                  breakdown.pastDueCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : breakdown.disputedCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    breakdown.pastDueCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : breakdown.disputedCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {breakdown.pastDueCount > 0
                  ? `${breakdown.pastDueCount} past due invoice${breakdown.pastDueCount === 1 ? "" : "s"}`
                  : breakdown.disputedCount > 0
                    ? `${breakdown.disputedCount} disputed invoice${breakdown.disputedCount === 1 ? "" : "s"}`
                    : `${breakdown.activeCount} active invoice${breakdown.activeCount === 1 ? "" : "s"}`}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Platform Financials
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Native-currency revenue breakdown, plan vs usage metering, SLA credit tracking, and invoice status across all tenants.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExport}
              disabled={filteredInvoiceRows.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            {canManage ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("platform-billing")}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <CreditCard className="h-3.5 w-3.5" /> Billing &amp; Invoices
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("dunning-collections")}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> Dunning &amp; Soft-Locks
                </Button>
              </>
            ) : null}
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
          aria-label="Platform financial metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Monthly Invoiced</span>
              <TrendingUp className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrencyMap(breakdown.mrrByCurrency)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {breakdown.activeCount} active invoice{breakdown.activeCount === 1 ? "" : "s"} (excl. cancelled)
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">ARR Run-Rate</span>
              <DollarSign className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrencyMap(breakdown.arrByCurrency)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Annualized per native currency (12x monthly)
            </p>
          </div>

          <button
            type="button"
            onClick={() => toggleStatusFilter("past_due")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "past_due" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Outstanding AR</span>
              <Receipt
                className={cn(
                  "h-4 w-4 shrink-0",
                  breakdown.pastDueCount > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-amber-600 dark:text-amber-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrencyMap(breakdown.outstandingByCurrency)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {breakdown.pendingCount} pending · {breakdown.pastDueCount} past due · {breakdown.disputedCount} disputed
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">SLA Credits &amp; Discounts</span>
              <TrendingDown className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {hasAnyCredits
                ? formatCurrencyMap(
                    Object.fromEntries(
                      Object.entries(breakdown.slaCreditsByCurrency).map(([c, v]) => [c, -Math.abs(v)]),
                    ),
                  )
                : formatCurrency(0, primaryCurrency)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tracked separately from gross plan &amp; usage billing
            </p>
          </div>
        </section>

        {hasMultiCurrency ? (
          <p className="text-xs text-muted-foreground">
            Multi-currency ledger active ({breakdown.currencies.join(", ")}). All totals are reported per native currency without synthetic FX conversion.
          </p>
        ) : null}

        {/* ══ ZONE 3: Revenue Composition & Invoice Status ══ */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Revenue composition</CardTitle>
              <CardDescription className="text-xs">
                Gross line-item mix per currency with SLA credits separated below.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {activeCurrencies.length === 0 ? (
                <p className="text-xs text-muted-foreground">No active invoices recorded yet.</p>
              ) : (
                activeCurrencies.map((currency) => {
                  const shares = compositionShares(breakdown, currency);
                  const planAmt = breakdown.planByCurrency[currency] ?? 0;
                  const usageAmt = breakdown.usageByCurrency[currency] ?? 0;
                  const taxAmt = breakdown.taxAndFeesByCurrency[currency] ?? 0;
                  const creditAmt = breakdown.slaCreditsByCurrency[currency] ?? 0;
                  return (
                    <div key={currency} className="space-y-3 rounded-lg border border-border/60 bg-muted/20 p-3">
                      <div className="flex items-center justify-between">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {currency}
                        </Badge>
                        <span className="font-mono text-xs font-medium tabular-nums text-foreground">
                          {formatCurrency(breakdown.mrrByCurrency[currency] ?? 0, currency)} net invoiced
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">Plan subscriptions</span>
                          <span className="font-mono text-muted-foreground tabular-nums">
                            {formatCurrency(planAmt, currency)} · {shares.planPct}%
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
                            style={{ width: `${shares.planPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">Usage &amp; overages</span>
                          <span className="font-mono text-muted-foreground tabular-nums">
                            {formatCurrency(usageAmt, currency)} · {shares.usagePct}%
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-amber-600 dark:bg-amber-400"
                            style={{ width: `${shares.usagePct}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">Tax &amp; pass-through fees</span>
                          <span className="font-mono text-muted-foreground tabular-nums">
                            {formatCurrency(taxAmt, currency)} · {shares.taxAndFeesPct}%
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-sky-600 dark:bg-sky-400"
                            style={{ width: `${shares.taxAndFeesPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1 border-t border-border/60 pt-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-muted-foreground">SLA credits &amp; discounts</span>
                          <span className="font-mono text-rose-700 dark:text-rose-400 tabular-nums">
                            {creditAmt > 0 ? `-${formatCurrency(creditAmt, currency)}` : formatCurrency(0, currency)} · {shares.creditPct}%
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-rose-600 dark:bg-rose-400"
                            style={{ width: `${shares.creditPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
              <div>
                <CardTitle className="text-sm font-semibold">Invoice status</CardTitle>
                <CardDescription className="text-xs">
                  Select a status row to filter the invoice ledger below.
                </CardDescription>
              </div>
              {statusFilter !== "all" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => setStatusFilter("all")}
                >
                  Reset filter
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-1.5">
              <button
                type="button"
                onClick={() => toggleStatusFilter("paid")}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors hover:bg-muted/50",
                  statusFilter === "paid" && "bg-muted font-medium",
                )}
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Paid
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {breakdown.paidCount} invoice{breakdown.paidCount === 1 ? "" : "s"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter("pending")}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors hover:bg-muted/50",
                  statusFilter === "pending" && "bg-muted font-medium",
                )}
              >
                <span className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" /> Draft / Sent
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {breakdown.pendingCount} invoice{breakdown.pendingCount === 1 ? "" : "s"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter("past_due")}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors hover:bg-muted/50",
                  statusFilter === "past_due" && "bg-muted font-medium",
                )}
              >
                <span className="flex items-center gap-2">
                  <TrendingDown className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" /> Past due
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {breakdown.pastDueCount} invoice{breakdown.pastDueCount === 1 ? "" : "s"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter("disputed")}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors hover:bg-muted/50",
                  statusFilter === "disputed" && "bg-muted font-medium",
                )}
              >
                <span className="flex items-center gap-2">
                  <FileText className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Disputed
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {breakdown.disputedCount} invoice{breakdown.disputedCount === 1 ? "" : "s"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleStatusFilter("cancelled")}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors hover:bg-muted/50",
                  statusFilter === "cancelled" && "bg-muted font-medium",
                )}
              >
                <span className="flex items-center gap-2">
                  <Ban className="h-3.5 w-3.5 text-muted-foreground" /> Cancelled
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {breakdown.cancelledCount} invoice{breakdown.cancelledCount === 1 ? "" : "s"}
                </span>
              </button>

              <div className="mt-2 flex items-center justify-between border-t border-border/70 px-2.5 pt-2.5 text-xs">
                <span className="font-medium">Total outstanding</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatCurrencyMap(breakdown.outstandingByCurrency)}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ══ ZONE 4: Per-Tenant Invoices Table ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CardTitle className="text-sm font-semibold">Per-tenant invoices</CardTitle>
                <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                  {filteredInvoiceRows.length} shown
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {statusTabs.map((tab) => (
                  <Button
                    key={tab.id}
                    size="sm"
                    variant={statusFilter === tab.id ? "default" : "outline"}
                    onClick={() => setStatusFilter(tab.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {tab.label} ({tab.count})
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={columns}
              data={filteredInvoiceRows}
              rowKey={(r) => r.id}
              onRowClick={canManage ? (r) => navigate("invoice-detail", { id: r.id }) : undefined}
              searchableText={(r) => `${r.invoiceNumber} ${r.tenant} ${r.currency} ${r.status}`}
              searchPlaceholder="Search invoices…"
              pageSize={10}
              emptyTitle="No matching invoices"
              emptyDescription={
                statusFilter === "all"
                  ? "Invoices appear here after the first billing cycle."
                  : "Try clearing the invoice status filter."
              }
            />
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
