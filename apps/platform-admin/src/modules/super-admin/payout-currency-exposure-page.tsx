"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Download,
  ExternalLink,
  Globe,
  Layers,
  Lock,
  Search,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePayouts } from "@/lib/platform/payout-store";
import { cn } from "@/lib/utils";

interface CurrencyExposureRow {
  currency: string;
  paidCount: number;
  paidAmount: number;
  pendingCount: number;
  pendingAmount: number;
  approvedCount: number;
  approvedAmount: number;
  processingCount: number;
  processingAmount: number;
  onHoldCount: number;
  onHoldAmount: number;
  rejectedCount: number;
  rejectedAmount: number;
  failedCount: number;
  failedAmount: number;
  cancelledCount: number;
  cancelledAmount: number;
  totalCount: number;
  totalAmount: number;
  inFlightCount: number;
  inFlightAmount: number;
  exceptionCount: number;
  exceptionAmount: number;
  tenants: Set<string>;
}

interface TenantCurrencyRow {
  tenantId: string;
  tenantName: string;
  currency: string;
  count: number;
  amount: number;
}

export function PayoutCurrencyExposurePage() {
  const { user, navigate } = usePlatform();
  const payouts = usePayouts();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canApprove =
    !isReadOnly && can(["*", "payout.approve", "payout.*", "platform.billing.*"], user);

  const tenantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) map.set(t.id, t.name);
    return map;
  }, [tenants]);

  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [currencyFilter, setCurrencyFilter] = useState("all");

  // Reconcile all 8 PlatformPayoutStatus values strictly in native currency
  const byCurrency = useMemo((): CurrencyExposureRow[] => {
    const map = new Map<string, CurrencyExposureRow>();
    for (const p of payouts) {
      const entry =
        map.get(p.currency) ??
        {
          currency: p.currency,
          paidCount: 0,
          paidAmount: 0,
          pendingCount: 0,
          pendingAmount: 0,
          approvedCount: 0,
          approvedAmount: 0,
          processingCount: 0,
          processingAmount: 0,
          onHoldCount: 0,
          onHoldAmount: 0,
          rejectedCount: 0,
          rejectedAmount: 0,
          failedCount: 0,
          failedAmount: 0,
          cancelledCount: 0,
          cancelledAmount: 0,
          totalCount: 0,
          totalAmount: 0,
          inFlightCount: 0,
          inFlightAmount: 0,
          exceptionCount: 0,
          exceptionAmount: 0,
          tenants: new Set<string>(),
        };

      entry.totalCount += 1;
      entry.totalAmount += p.amount;
      entry.tenants.add(p.tenantId);

      switch (p.status) {
        case "paid":
          entry.paidCount += 1;
          entry.paidAmount += p.amount;
          break;
        case "pending":
          entry.pendingCount += 1;
          entry.pendingAmount += p.amount;
          entry.inFlightCount += 1;
          entry.inFlightAmount += p.amount;
          break;
        case "approved":
          entry.approvedCount += 1;
          entry.approvedAmount += p.amount;
          entry.inFlightCount += 1;
          entry.inFlightAmount += p.amount;
          break;
        case "processing":
          entry.processingCount += 1;
          entry.processingAmount += p.amount;
          entry.inFlightCount += 1;
          entry.inFlightAmount += p.amount;
          break;
        case "on-hold":
          entry.onHoldCount += 1;
          entry.onHoldAmount += p.amount;
          entry.inFlightCount += 1;
          entry.inFlightAmount += p.amount;
          entry.exceptionCount += 1;
          entry.exceptionAmount += p.amount;
          break;
        case "rejected":
          entry.rejectedCount += 1;
          entry.rejectedAmount += p.amount;
          entry.exceptionCount += 1;
          entry.exceptionAmount += p.amount;
          break;
        case "failed":
          entry.failedCount += 1;
          entry.failedAmount += p.amount;
          entry.exceptionCount += 1;
          entry.exceptionAmount += p.amount;
          break;
        case "cancelled":
          entry.cancelledCount += 1;
          entry.cancelledAmount += p.amount;
          break;
      }

      map.set(p.currency, entry);
    }
    return [...map.values()].sort((a, b) => b.totalCount - a.totalCount || b.totalAmount - a.totalAmount);
  }, [payouts]);

  const byTenantCurrency = useMemo((): TenantCurrencyRow[] => {
    const map = new Map<string, TenantCurrencyRow>();
    for (const p of payouts) {
      const key = `${p.tenantId}:${p.currency}`;
      const entry =
        map.get(key) ??
        {
          tenantId: p.tenantId,
          tenantName: p.tenantName ?? tenantNameMap.get(p.tenantId) ?? p.tenantId,
          currency: p.currency,
          count: 0,
          amount: 0,
        };
      entry.count += 1;
      entry.amount += p.amount;
      map.set(key, entry);
    }
    return [...map.values()].sort((a, b) => b.count - a.count || b.amount - a.amount);
  }, [payouts, tenantNameMap]);

  const currencyCodes = useMemo(() => byCurrency.map((c) => c.currency), [byCurrency]);

  const filteredCurrencies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return byCurrency.filter((c) => {
      if (currencyFilter !== "all" && c.currency !== currencyFilter) return false;
      if (q && !c.currency.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [byCurrency, currencyFilter, search]);

  const filteredTenantCurrency = useMemo(() => {
    const q = search.trim().toLowerCase();
    return byTenantCurrency.filter((r) => {
      if (currencyFilter !== "all" && r.currency !== currencyFilter) return false;
      if (q && !`${r.tenantName} ${r.currency}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [byTenantCurrency, currencyFilter, search]);

  const totalPayoutCount = byCurrency.reduce((s, c) => s + c.totalCount, 0);
  const totalInFlightCount = byCurrency.reduce((s, c) => s + c.inFlightCount, 0);
  const totalExceptionsCount = byCurrency.reduce((s, c) => s + c.exceptionCount, 0);

  const selectedEntry = useMemo(
    () => (selectedCurrency ? byCurrency.find((c) => c.currency === selectedCurrency) ?? null : null),
    [byCurrency, selectedCurrency],
  );

  const handleExport = () => {
    if (filteredCurrencies.length === 0) return;
    exportToCsv(
      filteredCurrencies,
      [
        { key: "currency", header: "Currency", value: (c) => c.currency },
        { key: "tenants", header: "Tenants", value: (c) => c.tenants.size },
        { key: "totalCount", header: "Total Count", value: (c) => c.totalCount },
        { key: "totalAmount", header: "Total Native Amount", value: (c) => c.totalAmount },
        { key: "paidAmount", header: "Paid Amount", value: (c) => c.paidAmount },
        { key: "pendingAmount", header: "Pending Amount", value: (c) => c.pendingAmount },
        { key: "approvedAmount", header: "Approved Amount", value: (c) => c.approvedAmount },
        { key: "processingAmount", header: "Processing Amount", value: (c) => c.processingAmount },
        { key: "onHoldAmount", header: "On-Hold Amount", value: (c) => c.onHoldAmount },
        { key: "rejectedAmount", header: "Rejected Amount", value: (c) => c.rejectedAmount },
        { key: "failedAmount", header: "Failed Amount", value: (c) => c.failedAmount },
        { key: "cancelledAmount", header: "Cancelled Amount", value: (c) => c.cancelledAmount },
      ],
      `payout-currency-exposure-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.currency_exposure.exported",
      target: "currency-exposure",
      severity: "info",
      detail: `Exported currency exposure report (${filteredCurrencies.length} currenc${filteredCurrencies.length === 1 ? "y" : "ies"}, filter: ${currencyFilter}).`,
    });
  };

  // 7 clean, sortable columns covering all 8 statuses
  const exposureColumns: Column<CurrencyExposureRow>[] = useMemo(
    () => [
      {
        key: "currency",
        header: "Currency",
        cell: (c) => (
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-semibold">{c.currency}</span>
            <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
              {c.totalCount}
            </Badge>
          </div>
        ),
        sortValue: (c) => c.currency,
      },
      {
        key: "tenants",
        header: "Tenants",
        numeric: true,
        cell: (c) => <span className="font-mono text-sm tabular-nums">{c.tenants.size}</span>,
        sortValue: (c) => c.tenants.size,
      },
      {
        key: "totalAmount",
        header: "Total Native",
        numeric: true,
        cell: (c) => (
          <span className="font-mono text-sm font-semibold tabular-nums">
            {formatCurrency(c.totalAmount, c.currency)}
          </span>
        ),
        sortValue: (c) => c.totalAmount,
      },
      {
        key: "paid",
        header: "Paid",
        numeric: true,
        cell: (c) => (
          <span className="font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(c.paidAmount, c.currency)} ({c.paidCount})
          </span>
        ),
        sortValue: (c) => c.paidAmount,
      },
      {
        key: "inFlight",
        header: "In-Flight",
        numeric: true,
        cell: (c) => (
          <span className="font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400">
            {formatCurrency(c.inFlightAmount, c.currency)} ({c.inFlightCount})
          </span>
        ),
        sortValue: (c) => c.inFlightAmount,
      },
      {
        key: "onHold",
        header: "On Hold",
        numeric: true,
        cell: (c) => (
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              c.onHoldCount > 0
                ? "font-semibold text-amber-700 dark:text-amber-400"
                : "text-muted-foreground",
            )}
          >
            {formatCurrency(c.onHoldAmount, c.currency)} ({c.onHoldCount})
          </span>
        ),
        sortValue: (c) => c.onHoldAmount,
      },
      {
        key: "exceptions",
        header: "Failed / Void",
        numeric: true,
        cell: (c) => {
          const count = c.failedCount + c.rejectedCount + c.cancelledCount;
          const amount = c.failedAmount + c.rejectedAmount + c.cancelledAmount;
          return (
            <span
              className={cn(
                "font-mono text-xs tabular-nums",
                count > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-muted-foreground",
              )}
            >
              {formatCurrency(amount, c.currency)} ({count})
            </span>
          );
        },
        sortValue: (c) => c.failedAmount + c.rejectedAmount + c.cancelledAmount,
      },
    ],
    [],
  );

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
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                {byCurrency.length} native settlement currenc{byCurrency.length === 1 ? "y" : "ies"}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Currency Exposure
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Reconcile all eight payout lifecycle statuses per native currency across every tenant — zero synthetic FX conversion or cross-currency summing.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={filteredCurrencies.length === 0}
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
              <ExternalLink className="h-3.5 w-3.5" />
              Payout Operations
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

        {/* ══ 4-Column Native-Safe Executive KPI Strip ══ */}
        <section
          aria-label="Currency exposure metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Active Currencies
              </span>
              <Globe className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {byCurrency.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Distinct native settlement rails
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Total Payout Records
              </span>
              <Layers className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalPayoutCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Across all 8 lifecycle statuses
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                In-Flight Queue
              </span>
              <Clock
                className={cn(
                  "h-4 w-4 shrink-0",
                  totalInFlightCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalInFlightCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pending, approved, processing, on-hold
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Hold &amp; Failure Items
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  totalExceptionsCount > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalExceptionsCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              On-hold, failed, and rejected records
            </p>
          </div>
        </section>

        {/* ══ Filter Bar ══ */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search currency code or tenant…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9"
            />
          </div>
          <Select value={currencyFilter} onValueChange={setCurrencyFilter}>
            <SelectTrigger className="w-full sm:w-[170px]" aria-label="Filter by currency">
              <SelectValue placeholder="All currencies" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All currencies</SelectItem>
              {currencyCodes.map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* ══ Payout Count Chart (FX-Safe) ══ */}
        {filteredCurrencies.length > 0 ? (
          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <h2 className="text-sm font-semibold">Payout Volume by Currency (Record Count)</h2>
              <p className="text-xs text-muted-foreground">
                FX-safe comparison using payout counts per native currency. Inspect rows below for exact native amounts across all 8 statuses.
              </p>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={filteredCurrencies.map((c) => ({
                  currency: c.currency,
                  totalCount: c.totalCount,
                }))}
                xKey="currency"
                yKey="totalCount"
                color="#16a34a"
                height={200}
                formatValue={(v) => `${v} payouts`}
              />
            </CardContent>
          </Card>
        ) : null}

        {/* ══ Currency Breakdown Table ══ */}
        <Card className="overflow-hidden border-border/80">
          <CardHeader className="border-b border-border/60 pb-3">
            <h2 className="text-sm font-semibold">Native Currency Exposure</h2>
            <p className="text-xs text-muted-foreground">
              Click any row to inspect the complete 8-status breakdown and participating tenants.
            </p>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <DataTable
              columns={exposureColumns}
              data={filteredCurrencies}
              rowKey={(c) => c.currency}
              onRowClick={(c) => setSelectedCurrency(c.currency)}
              pageSize={20}
              emptyTitle="No currencies match"
              emptyDescription="No payout currency exposure records match the active filter."
            />
          </CardContent>
        </Card>

        {/* ══ Per-Tenant Currency Breakdown ══ */}
        <Card className="overflow-hidden border-border/80">
          <CardHeader className="border-b border-border/60 pb-3">
            <h2 className="text-sm font-semibold">Per-Tenant Currency Breakdown</h2>
            <p className="text-xs text-muted-foreground">
              Native-currency obligations attributed to each prop firm tenant.
            </p>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <DataTable
              columns={[
                {
                  key: "tenant",
                  header: "Tenant",
                  cell: (c: TenantCurrencyRow) => (
                    <span className="text-sm font-medium">{c.tenantName}</span>
                  ),
                  sortValue: (c: TenantCurrencyRow) => c.tenantName,
                },
                {
                  key: "currency",
                  header: "Currency",
                  cell: (c: TenantCurrencyRow) => (
                    <span className="font-mono text-sm font-medium">{c.currency}</span>
                  ),
                  sortValue: (c: TenantCurrencyRow) => c.currency,
                },
                {
                  key: "count",
                  header: "Payouts",
                  numeric: true,
                  cell: (c: TenantCurrencyRow) => (
                    <span className="font-mono text-sm tabular-nums">{c.count}</span>
                  ),
                  sortValue: (c: TenantCurrencyRow) => c.count,
                },
                {
                  key: "amount",
                  header: "Native Total",
                  numeric: true,
                  cell: (c: TenantCurrencyRow) => (
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(c.amount, c.currency)}
                    </span>
                  ),
                  sortValue: (c: TenantCurrencyRow) => c.amount,
                },
              ]}
              data={filteredTenantCurrency}
              rowKey={(c) => `${c.tenantId}:${c.currency}`}
              onRowClick={(c) => navigate("tenant-detail", { id: c.tenantId })}
              pageSize={20}
              emptyTitle="No tenant-currency data"
              emptyDescription="No tenant exposure records match the active filter."
            />
          </CardContent>
        </Card>

        <div className="rounded-lg border border-border/70 bg-muted/40 p-4 text-xs text-muted-foreground">
          <p className="mb-1.5 flex items-center gap-1.5 font-medium text-foreground">
            <AlertTriangle className="h-4 w-4" /> Methodology
          </p>
          <ul className="list-disc list-inside space-y-1">
            <li>Every figure is calculated in the payout&apos;s native settlement currency — no invented FX conversion rates are applied.</li>
            <li>All 8 statuses (<code>pending</code>, <code>approved</code>, <code>processing</code>, <code>on-hold</code>, <code>paid</code>, <code>rejected</code>, <code>failed</code>, <code>cancelled</code>) reconcile exactly to total payouts.</li>
            <li>In-flight sums <code>pending</code>, <code>approved</code>, <code>processing</code>, and <code>on-hold</code>.</li>
          </ul>
        </div>
      </PageContent>

      {/* Currency Detail Sheet (All 8 Statuses) */}
      <Sheet
        open={selectedEntry !== null}
        onOpenChange={(open) => !open && setSelectedCurrency(null)}
      >
        <SheetContent size="lg">
          {selectedEntry && (() => {
            const tenantRows = byTenantCurrency.filter(
              (t) => t.currency === selectedEntry.currency,
            );
            const statusCards: Array<{
              label: string;
              count: number;
              amount: number;
              cls: string;
            }> = [
              { label: "Paid", count: selectedEntry.paidCount, amount: selectedEntry.paidAmount, cls: "text-emerald-600 dark:text-emerald-400" },
              { label: "Pending", count: selectedEntry.pendingCount, amount: selectedEntry.pendingAmount, cls: "text-amber-600 dark:text-amber-400" },
              { label: "Approved", count: selectedEntry.approvedCount, amount: selectedEntry.approvedAmount, cls: "text-teal-600 dark:text-teal-400" },
              { label: "Processing", count: selectedEntry.processingCount, amount: selectedEntry.processingAmount, cls: "text-blue-600 dark:text-blue-400" },
              { label: "On Hold", count: selectedEntry.onHoldCount, amount: selectedEntry.onHoldAmount, cls: "text-amber-700 dark:text-amber-300" },
              { label: "Rejected", count: selectedEntry.rejectedCount, amount: selectedEntry.rejectedAmount, cls: "text-rose-600 dark:text-rose-400" },
              { label: "Failed", count: selectedEntry.failedCount, amount: selectedEntry.failedAmount, cls: "text-rose-700 dark:text-rose-400" },
              { label: "Cancelled", count: selectedEntry.cancelledCount, amount: selectedEntry.cancelledAmount, cls: "text-muted-foreground" },
            ];
            return (
              <>
                <SheetHeader>
                  <SheetTitle>{selectedEntry.currency} Exposure Breakdown</SheetTitle>
                  <SheetDescription>
                    {selectedEntry.tenants.size} tenants · {selectedEntry.totalCount} payouts · Total{" "}
                    {formatCurrency(selectedEntry.totalAmount, selectedEntry.currency)}
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {statusCards.map((sc) => (
                      <div key={sc.label} className="rounded-md border border-border/80 p-2.5">
                        <p className="text-muted-foreground">
                          {sc.label} ({sc.count})
                        </p>
                        <p className={cn("mt-0.5 font-mono font-semibold tabular-nums", sc.cls)}>
                          {formatCurrency(sc.amount, selectedEntry.currency)}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Tenants in {selectedEntry.currency}
                    </h4>
                    <div className="space-y-1.5">
                      {tenantRows.map((tr) => (
                        <div
                          key={tr.tenantId}
                          className="flex items-center justify-between gap-2 rounded-md border border-border/80 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{tr.tenantName}</p>
                            <p className="text-muted-foreground">{tr.count} payouts</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-mono font-medium tabular-nums">
                              {formatCurrency(tr.amount, tr.currency)}
                            </span>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-[10px]"
                              onClick={() => {
                                setSelectedCurrency(null);
                                navigate("tenant-detail", { id: tr.tenantId });
                              }}
                            >
                              Tenant
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </SheetBody>

                <SheetFooter className="sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setSelectedCurrency(null)}>
                    Close
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      const cur = selectedEntry.currency;
                      setSelectedCurrency(null);
                      navigate("payout-operations", { currency: cur });
                    }}
                  >
                    <ExternalLink className="me-1.5 h-3.5 w-3.5" />
                    Open Payout Operations ({selectedEntry.currency})
                  </Button>
                </SheetFooter>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
