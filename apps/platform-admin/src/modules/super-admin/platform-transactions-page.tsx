"use client";

/**
 * Platform Transactions Page — Cross-tenant transaction oversight.
 *
 * Stitch screen: platform_transactions
 * Tier 1 — Monitor and manage platform-level transactions across all tenants.
 * P0-3: rebuilt on real persisted transaction store (transaction-store.ts).
 */

import { useState, useMemo } from "react";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { DestructiveActionDialog } from "@/components/platform/destructive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { readTenants } from "@/lib/platform/tenant-store";
import { readTransactions, useTransactions, retryTransaction, refundTransaction, type Transaction } from "@/lib/platform/transaction-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import {
  DollarSign,
  Search,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  Download,
  CreditCard,
  Banknote,
  Eye,
  Clock,
  Building2,
} from "lucide-react";

const typeColors: Record<string, string> = {
  payout: "#4a7c59",
  refund: "#6b6358",
  revenue: "#705c30",
  chargeback: "#b83230",
};

const statusTones: Record<string, "success" | "info" | "warning" | "danger"> = {
  completed: "success",
  processing: "info",
  pending: "warning",
  failed: "danger",
  refunded: "success",
};

function formatCurrencyTotals(totals: Record<string, number>): string {
  return Object.entries(totals)
    .sort(([currencyA], [currencyB]) => currencyA.localeCompare(currencyB))
    .map(([currency, amount]) => formatCurrency(amount, currency))
    .join(" · ") || "—";
}

export function PlatformTransactionsPage() {
  const { navigate, user } = usePlatform();
  const platformTransactions = useTransactions();

  // Demo refunds require an operator reason and create a linked ledger entry.
  const [refundTarget, setRefundTarget] = useState<Transaction | null>(null);
  const [inspectedTx, setInspectedTx] = useState<Transaction | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const filtered = useMemo(() => {
    return platformTransactions.filter((tx) => {
      const matchesSearch =
        search === "" ||
        tx.id.toLowerCase().includes(search.toLowerCase()) ||
        tx.tenant.toLowerCase().includes(search.toLowerCase());
      const matchesType = typeFilter === "all" || tx.type === typeFilter;
      const matchesStatus = statusFilter === "all" || tx.status === statusFilter;
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [platformTransactions, search, typeFilter, statusFilter]);

  const stats = useMemo(() => ({
    totalVolumeByCurrency: platformTransactions.reduce<Record<string, number>>((totals, tx) => {
      totals[tx.currency] = (totals[tx.currency] ?? 0) + tx.amount;
      return totals;
    }, {}),
    totalFeesByCurrency: platformTransactions.reduce<Record<string, number>>((totals, tx) => {
      totals[tx.currency] = (totals[tx.currency] ?? 0) + tx.fee;
      return totals;
    }, {}),
    completed: platformTransactions.filter((tx) => tx.status === "completed").length,
    processing: platformTransactions.filter((tx) => tx.status === "processing").length,
    pending: platformTransactions.filter((tx) => tx.status === "pending").length,
    byType: platformTransactions.reduce((acc, tx) => {
      const byCurrency = acc[tx.type] ?? (acc[tx.type] = {});
      byCurrency[tx.currency] = (byCurrency[tx.currency] ?? 0) + tx.amount;
      return acc;
    }, {} as Record<string, Record<string, number>>),
  }), [platformTransactions]);

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (tx) => tx.id },
        { key: "tenant", header: "Tenant", value: (tx) => tx.tenant },
        { key: "type", header: "Type", value: (tx) => tx.type },
        { key: "amount", header: "Amount", value: (tx) => tx.amount },
        { key: "currency", header: "Currency", value: (tx) => tx.currency },
        { key: "fee", header: "Fee", value: (tx) => tx.fee },
        { key: "method", header: "Method", value: (tx) => tx.method },
        { key: "date", header: "Date", value: (tx) => tx.date },
        { key: "status", header: "Status", value: (tx) => tx.status },
        {
          key: "relatedTransactionId",
          header: "Related transaction",
          value: (tx) => tx.relatedTransactionId ?? tx.refundTransactionId ?? "",
        },
      ],
      `platform-transactions-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleRefresh = () => {
    setRefreshing(true);
    const latest = readTransactions();
    setTimeout(() => {
      setRefreshing(false);
      toast({ title: "Ledger snapshot refreshed", description: `${latest.length} demo ledger records loaded.` });
    }, 200);
  };

  const handleRetry = (tx: Transaction) => {
    const result = retryTransaction(tx.id, user.name);
    toast({
      title: result.title,
      description: result.description,
      ...(!result.ok ? { variant: "destructive" as const } : {}),
    });
  };

  const handleRefundConfirm = (reason: string) => {
    if (!refundTarget) return;
    const result = refundTransaction(refundTarget.id, user.name, reason);
    toast({
      title: result.title,
      description: result.description,
      ...(!result.ok ? { variant: "destructive" as const } : {}),
    });
    if (result.ok) setRefundTarget(null);
  };

  const openTenantForTx = (tenantName: string) => {
    const match = readTenants().find((t) => t.name.toLowerCase() === tenantName.toLowerCase());
    if (match) {
      navigate("tenant-detail", { id: match.id });
    } else {
      navigate("tenants");
    }
  };

  return (
    <Page>
      <PageHeader
        title="Platform Transactions"
        description="Cross-tenant ledger oversight with currency-separated totals and linked refund entries."
        icon={DollarSign}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="me-1 h-4 w-4" /> Export
            </Button>
            <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
              <RefreshCw className={cn("me-1 h-4 w-4", refreshing && "animate-spin")} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </Button>
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={false}
          error={undefined}
          onRetry={handleRefresh}
          hasData={platformTransactions.length > 0}
          loadingLabel="Loading transactions…"
        >
        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Recorded Volume (all-time)" value={formatCurrencyTotals(stats.totalVolumeByCurrency)} icon={TrendingUp} />
          <MetricCard label="Recorded Fees (all-time)" value={formatCurrencyTotals(stats.totalFeesByCurrency)} icon={CreditCard} />
          <MetricCard label="Completed" value={stats.completed} icon={ArrowUpRight} tone="positive" />
          <MetricCard label="Pending" value={stats.pending + stats.processing} icon={Clock} tone="warning" />
        </div>

        {/* Volume by type */}
        <Card>
          <CardHeader className="pb-2">
            <h2 className="text-base font-semibold">Signed ledger volume by type</h2>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Object.entries(stats.byType).map(([type, totals]) => (
                <div
                  key={type}
                  className="flex items-center justify-between rounded-lg bg-muted/50 p-4"
                >
                  <div className="flex items-center gap-2">
                    <div
                      className="h-8 w-8 shrink-0 rounded-md flex items-center justify-center"
                      style={{ background: `${typeColors[type]}20`, color: typeColors[type] }}
                    >
                      {type === "payout" ? <Banknote className="h-4 w-4" /> : type === "revenue" ? <TrendingUp className="h-4 w-4" /> : type === "refund" ? <ArrowDownRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                    </div>
                    <span className="text-sm capitalize">{type}</span>
                  </div>
                  <span className="text-end text-sm font-bold">{formatCurrencyTotals(totals)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Search + filters */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by transaction ID or tenant..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={typeFilter === "all" ? "default" : "outline"}
              onClick={() => setTypeFilter("all")}
            >
              All Types
            </Button>
            {Object.keys(typeColors).map((type) => (
              <Button
                key={type}
                size="sm"
                variant={typeFilter === type ? "default" : "outline"}
                onClick={() => setTypeFilter(type)}
                className="text-[10px] capitalize"
              >
                {type}
              </Button>
            ))}
            <Separator orientation="vertical" className="h-4" />
            <Button
              size="sm"
              variant={statusFilter === "all" ? "default" : "outline"}
              onClick={() => setStatusFilter("all")}
            >
              All Statuses
            </Button>
            {Object.keys(statusTones).map((status) => (
              <Button
                key={status}
                size="sm"
                variant={statusFilter === status ? "default" : "outline"}
                onClick={() => setStatusFilter(status)}
                className="text-[10px] capitalize"
              >
                {status}
              </Button>
            ))}
          </div>
        </div>

        {/* Transactions table */}
        <Card>
          <CardContent className="p-0">
            <div className="overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">ID</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tenant</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Type</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Amount</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Fee</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Method</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Date</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map((tx) => (
                    <tr key={tx.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs">{tx.id}</td>
                      <td className="px-4 py-3 text-sm font-medium">{tx.tenant}</td>
                      <td className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className="text-[10px] capitalize"
                          style={{ borderColor: typeColors[tx.type], color: typeColors[tx.type] }}
                        >
                          {tx.type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold tabular-nums">
                        {tx.type === "revenue" ? (
                          <span className="text-emerald-700 dark:text-emerald-400">+{formatCurrency(tx.amount, tx.currency)}</span>
                        ) : (
                          formatCurrency(tx.amount, tx.currency)
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground tabular-nums">
                        {tx.fee > 0 ? formatCurrency(tx.fee, tx.currency) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="secondary" className="text-[10px]">
                          {tx.method}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                        {new Date(tx.date).toLocaleDateString()} {new Date(tx.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={statusTones[tx.status]}>{tx.status}</StatusBadge>
                      </td>
                      <td className="px-4 py-3 flex items-center gap-2">
                        {/* Detail (Eye) */}
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-[11px]" aria-label={`Inspect transaction ${tx.id}`} onClick={() => setInspectedTx(tx)}>
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        {/* Refunds are supported only for completed revenue entries. */}
                        {tx.type === "revenue" && tx.status === "completed" && (
                          <Button size="sm" variant="destructive" className="h-7 px-2 text-[10px] gap-1" onClick={() => setRefundTarget(tx)}>
                            Refund
                          </Button>
                        )}
                        {/* Retry (for pending/failed) */}
                        {(tx.status === "pending" || tx.status === "failed") && (
                          <Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={() => handleRetry(tx)}>
                            <RefreshCw className="h-3 w-3" /> Retry
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length === 0 && (
                <div className="flex items-center justify-center p-8 text-center">
                  <DollarSign className="h-8 w-8 text-muted-foreground mx-auto" />
                  <p className="mt-2 font-medium">No transactions found</p>
                  <p className="text-sm text-muted-foreground">Try adjusting your search or filter.</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
        </PageAsyncBoundary>

        {/* Refund confirmation — only completed revenue entries can be refunded. */}
        <DestructiveActionDialog
          dialogId="tx-refund-reason"
          open={refundTarget !== null}
          onOpenChange={(o) => { if (!o) setRefundTarget(null); }}
          variant="refund"
          title={`Refund ${refundTarget ? formatCurrency(refundTarget.amount, refundTarget.currency) : ""}?`}
          consequence={
            refundTarget
              ? `Demo mode: record a completed ${formatCurrency(refundTarget.amount, refundTarget.currency)} refund entry linked to ${refundTarget.id}. No payment provider is contacted; the ledger entry cannot be removed.`
              : ""
          }
          context={
            refundTarget ? (
              <span className="block text-xs">
                Tenant: <strong>{refundTarget.tenant}</strong> · Method: {refundTarget.method} ·
                Original status: {refundTarget.status}
              </span>
            ) : null
          }
          onConfirm={handleRefundConfirm}
        />

        {/* Transaction Inspector Sheet */}
        <Sheet open={inspectedTx !== null} onOpenChange={(o) => { if (!o) setInspectedTx(null); }}>
          <SheetContent className="sm:max-w-md overflow-y-auto">
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                <span>Transaction</span>
                {inspectedTx ? <Badge variant="outline" className="font-mono text-xs">{inspectedTx.id}</Badge> : null}
              </SheetTitle>
              <SheetDescription>Ledger entry, payment-rail metadata, and tenant link.</SheetDescription>
            </SheetHeader>
            {inspectedTx ? (
              <div className="mt-5 space-y-4">
                <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Tenant</p>
                    <p className="text-sm font-semibold">{inspectedTx.tenant}</p>
                  </div>
                  <StatusBadge tone={statusTones[inspectedTx.status]}>{inspectedTx.status}</StatusBadge>
                </div>

                <div className="rounded-lg border bg-card p-3 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Ledger Amount</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(inspectedTx.amount, inspectedTx.currency)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Processing Fee</span>
                    <span className="tabular-nums text-muted-foreground">-{formatCurrency(inspectedTx.fee, inspectedTx.currency)}</span>
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between font-semibold">
                    <span>Net Settlement</span>
                    <span className="tabular-nums">{formatCurrency(inspectedTx.amount - inspectedTx.fee, inspectedTx.currency)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3 text-xs">
                  <div>
                    <p className="text-muted-foreground">Type</p>
                    <p className="mt-0.5 capitalize font-medium">{inspectedTx.type}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Payment Rail</p>
                    <p className="mt-0.5 font-medium">{inspectedTx.method}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Currency</p>
                    <p className="mt-0.5 font-mono">{inspectedTx.currency}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Timestamp</p>
                    <p className="mt-0.5 font-mono tabular-nums">{new Date(inspectedTx.date).toLocaleString()}</p>
                  </div>
                  {(inspectedTx.relatedTransactionId || inspectedTx.refundTransactionId) && (
                    <div className="col-span-2">
                      <p className="text-muted-foreground">
                        {inspectedTx.relatedTransactionId ? "Reverses transaction" : "Refund transaction"}
                      </p>
                      <p className="mt-0.5 font-mono">{inspectedTx.relatedTransactionId ?? inspectedTx.refundTransactionId}</p>
                    </div>
                  )}
                </div>

                <SheetFooter className="flex-col sm:flex-row gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={() => openTenantForTx(inspectedTx.tenant)}>
                    <Building2 className="me-1 h-3.5 w-3.5" /> Open Tenant
                  </Button>
                  {(inspectedTx.status === "pending" || inspectedTx.status === "failed") && (
                    <Button
                      size="sm"
                      onClick={() => {
                        handleRetry(inspectedTx);
                        setInspectedTx(null);
                      }}
                    >
                      <RefreshCw className="me-1 h-3.5 w-3.5" /> Retry Settlement
                    </Button>
                  )}
                  {inspectedTx.type === "revenue" && inspectedTx.status === "completed" && (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        const target = inspectedTx;
                        setInspectedTx(null);
                        setRefundTarget(target);
                      }}
                    >
                      Issue Refund
                    </Button>
                  )}
                </SheetFooter>
              </div>
            ) : null}
          </SheetContent>
        </Sheet>
      </PageContent>
    </Page>
  );
}
