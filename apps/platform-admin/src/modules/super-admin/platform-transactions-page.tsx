"use client";

/**
 * Platform Transactions Page — Cross-tenant transaction oversight.
 * Terra Operations Control Plane standard: DataTable, Shadcn Select filters,
 * signed cashflow math, native-currency totals, RBAC + 2FA SensitiveActionDialog.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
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
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { readTenants } from "@/lib/platform/tenant-store";
import {
  readTransactions,
  useTransactions,
  retryTransaction,
  refundTransaction,
  type Transaction,
  type TransactionStatus,
  type TransactionType,
} from "@/lib/platform/transaction-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Building2,
  Clock,
  CreditCard,
  DollarSign,
  Download,
  Eye,
  Lock,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";

const TYPE_STYLES: Record<
  TransactionType,
  { badge: string; iconWrap: string; label: string }
> = {
  revenue: {
    badge:
      "border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300",
    iconWrap:
      "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
    label: "Revenue",
  },
  payout: {
    badge:
      "border-sky-600/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300",
    iconWrap: "bg-sky-500/10 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300",
    label: "Payout",
  },
  refund: {
    badge:
      "border-amber-600/30 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
    iconWrap: "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
    label: "Refund",
  },
  chargeback: {
    badge:
      "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
    iconWrap: "bg-rose-500/10 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
    label: "Chargeback",
  },
};

const STATUS_TONES: Record<TransactionStatus, "success" | "info" | "warning" | "danger" | "muted"> = {
  completed: "success",
  processing: "info",
  pending: "warning",
  failed: "danger",
  refunded: "muted",
};

function signedAmount(tx: Pick<Transaction, "type" | "amount">): number {
  const abs = Math.abs(tx.amount);
  return tx.type === "revenue" ? abs : -abs;
}

function signedNetSettlement(tx: Pick<Transaction, "type" | "amount" | "fee">): number {
  const abs = Math.abs(tx.amount);
  const fee = Math.abs(tx.fee);
  return tx.type === "revenue" ? abs - fee : -(abs + fee);
}

function formatSignedCurrency(amount: number, currency: string): string {
  if (amount === 0) return formatCurrency(0, currency);
  return amount > 0
    ? `+${formatCurrency(amount, currency)}`
    : `-${formatCurrency(Math.abs(amount), currency)}`;
}

function formatCurrencyTotals(totals: Record<string, number>, signed = false): string {
  const entries = Object.entries(totals).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return "—";
  return entries
    .map(([currency, amount]) =>
      signed ? formatSignedCurrency(amount, currency) : formatCurrency(amount, currency),
    )
    .join(" · ");
}

export function PlatformTransactionsPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const platformTransactions = useTransactions();

  const [refundTarget, setRefundTarget] = useState<Transaction | null>(null);
  const [retryTarget, setRetryTarget] = useState<Transaction | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [currencyFilter, setCurrencyFilter] = useState<string>("all");

  const refreshTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const inspectedTx = useMemo(
    () => (inspectedId ? platformTransactions.find((tx) => tx.id === inspectedId) ?? null : null),
    [platformTransactions, inspectedId],
  );

  const currencies = useMemo(() => {
    const set = new Set<string>();
    for (const tx of platformTransactions) set.add(tx.currency || "USD");
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [platformTransactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return platformTransactions.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      if (currencyFilter !== "all" && (tx.currency || "USD") !== currencyFilter) return false;
      if (!q) return true;
      return (
        tx.id.toLowerCase().includes(q) ||
        tx.tenant.toLowerCase().includes(q) ||
        tx.method.toLowerCase().includes(q)
      );
    });
  }, [platformTransactions, search, typeFilter, statusFilter, currencyFilter]);

  const stats = useMemo(() => {
    const netByCurrency: Record<string, number> = {};
    const feesByCurrency: Record<string, number> = {};
    const byType: Record<TransactionType, Record<string, number>> = {
      revenue: {},
      payout: {},
      refund: {},
      chargeback: {},
    };
    let completed = 0;
    let inFlight = 0;
    let failed = 0;

    for (const tx of platformTransactions) {
      const currency = tx.currency || "USD";
      const sAmt = signedAmount(tx);
      netByCurrency[currency] = (netByCurrency[currency] ?? 0) + sAmt;
      feesByCurrency[currency] = (feesByCurrency[currency] ?? 0) + Math.abs(tx.fee);
      byType[tx.type][currency] = (byType[tx.type][currency] ?? 0) + sAmt;
      if (tx.status === "completed") completed += 1;
      else if (tx.status === "pending" || tx.status === "processing") inFlight += 1;
      else if (tx.status === "failed") failed += 1;
    }

    return { netByCurrency, feesByCurrency, byType, completed, inFlight, failed };
  }, [platformTransactions]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    typeFilter !== "all" ||
    statusFilter !== "all" ||
    currencyFilter !== "all";

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (tx) => tx.id },
        { key: "tenant", header: "Tenant", value: (tx) => tx.tenant },
        { key: "type", header: "Type", value: (tx) => tx.type },
        { key: "signedAmount", header: "Signed Amount", value: (tx) => signedAmount(tx) },
        { key: "currency", header: "Currency", value: (tx) => tx.currency },
        { key: "fee", header: "Fee", value: (tx) => Math.abs(tx.fee) },
        { key: "netSettlement", header: "Net Settlement", value: (tx) => signedNetSettlement(tx) },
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
    if (filtered.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "transactions.csv_exported",
      target: "platform-transactions",
      severity: "info",
      detail: `Exported ${filtered.length} transaction record(s) to CSV.`,
    });
  };

  const handleRefresh = () => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
    }
    setRefreshing(true);
    const latest = readTransactions();
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      setRefreshing(false);
      toast({
        title: "Ledger snapshot refreshed",
        description: `${latest.length} ledger records loaded.`,
      });
    }, 200);
  };

  const openTenantForTx = (tx: Transaction) => {
    const roster = readTenants();
    const match =
      (tx.tenantId ? roster.find((t) => t.id === tx.tenantId) : undefined) ??
      roster.find((t) => t.name.toLowerCase() === tx.tenant.toLowerCase());
    if (match) {
      navigate("tenant-detail", { id: match.id });
    } else {
      navigate("tenants");
    }
  };

  const columns: Column<Transaction>[] = [
    {
      key: "id",
      header: "ID",
      cell: (tx) => <span className="font-mono text-xs">{tx.id}</span>,
      sortValue: (tx) => tx.id,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (tx) => <span className="text-sm font-medium">{tx.tenant}</span>,
      sortValue: (tx) => tx.tenant,
    },
    {
      key: "type",
      header: "Type",
      cell: (tx) => (
        <Badge variant="outline" className={cn("text-[10px] capitalize", TYPE_STYLES[tx.type].badge)}>
          {tx.type}
        </Badge>
      ),
      sortValue: (tx) => tx.type,
    },
    {
      key: "amount",
      header: "Signed Amount",
      numeric: true,
      cell: (tx) => {
        const val = signedAmount(tx);
        return (
          <span
            className={cn(
              "font-mono text-xs font-semibold tabular-nums",
              val > 0
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-rose-700 dark:text-rose-400",
            )}
          >
            {formatSignedCurrency(val, tx.currency)}
          </span>
        );
      },
      sortValue: (tx) => signedAmount(tx),
    },
    {
      key: "fee",
      header: "Fee",
      numeric: true,
      cell: (tx) => (
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {Math.abs(tx.fee) > 0 ? formatCurrency(Math.abs(tx.fee), tx.currency) : "—"}
        </span>
      ),
      sortValue: (tx) => Math.abs(tx.fee),
    },
    {
      key: "method",
      header: "Method",
      cell: (tx) => (
        <Badge variant="secondary" className="text-[10px] capitalize">
          {tx.method}
        </Badge>
      ),
      sortValue: (tx) => tx.method,
    },
    {
      key: "date",
      header: "Date",
      cell: (tx) => (
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {new Date(tx.date).toLocaleDateString()}{" "}
          {new Date(tx.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </span>
      ),
      sortValue: (tx) => tx.date,
    },
    {
      key: "status",
      header: "Status",
      cell: (tx) => <StatusBadge tone={STATUS_TONES[tx.status]}>{tx.status}</StatusBadge>,
      sortValue: (tx) => tx.status,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (tx) => (
        <div
          className="flex flex-wrap items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Inspect transaction ${tx.id}`}
            onClick={() => setInspectedId(tx.id)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {canManage && tx.type === "revenue" && tx.status === "completed" ? (
            <Button
              size="sm"
              variant="destructive"
              className="h-7 px-2 text-[10px]"
              onClick={() => setRefundTarget(tx)}
            >
              Refund
            </Button>
          ) : null}
          {canManage && (tx.status === "pending" || tx.status === "failed") ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-[10px]"
              onClick={() => setRetryTarget(tx)}
            >
              <RefreshCw className="h-3 w-3" /> Retry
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
                  stats.failed > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : stats.inFlight > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.failed > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : stats.inFlight > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {stats.failed > 0
                  ? `${stats.failed} failed settlement${stats.failed === 1 ? "" : "s"}`
                  : stats.inFlight > 0
                    ? `${stats.inFlight} pending / processing`
                    : `${platformTransactions.length} ledger records settled`}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Platform Transactions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Cross-tenant signed ledger oversight with currency-separated totals, linked refund entries, and 2FA-protected settlement interventions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={filtered.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("platform-financials")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <DollarSign className="h-3.5 w-3.5" /> Financials
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Platform transaction metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Signed Net Cashflow</span>
              <TrendingUp className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrencyTotals(stats.netByCurrency, true)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Revenue inflows minus payouts, refunds &amp; chargebacks
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Processing Fees</span>
              <CreditCard className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrencyTotals(stats.feesByCurrency)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Cumulative rail &amp; gateway fees by currency
            </p>
          </div>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "completed" ? "all" : "completed")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "completed" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Completed</span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.completed}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Settled ledger entries (all-time)
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "pending" ? "all" : "pending")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "pending" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pending / Processing</span>
              <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.inFlight}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {stats.failed} failed settlement{stats.failed === 1 ? "" : "s"}
            </p>
          </button>
        </section>

        {/* ══ ZONE 3: Signed Volume by Type ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Signed ledger volume by type</CardTitle>
            <CardDescription className="text-xs">
              Inflows carry a positive sign; payouts, refunds, and chargebacks carry a negative sign.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {(["revenue", "payout", "refund", "chargeback"] as TransactionType[]).map((type) => {
                const style = TYPE_STYLES[type];
                const totals = stats.byType[type];
                const isSelected = typeFilter === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setTypeFilter(isSelected ? "all" : type)}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3.5 text-start transition-colors hover:border-primary/40 hover:bg-muted/50",
                      isSelected ? "border-primary ring-1 ring-primary/30" : "border-border/60",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
                          style.iconWrap,
                        )}
                      >
                        {type === "payout" ? (
                          <Banknote className="h-4 w-4" />
                        ) : type === "revenue" ? (
                          <TrendingUp className="h-4 w-4" />
                        ) : (
                          <ArrowDownRight className="h-4 w-4" />
                        )}
                      </div>
                      <span className="text-sm font-medium capitalize">{style.label}</span>
                    </div>
                    <span className="min-w-0 truncate text-end font-mono text-xs font-semibold tabular-nums">
                      {formatCurrencyTotals(totals, true)}
                    </span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Filter Toolbar + DataTable ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-xs">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search ID, tenant, or rail…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 ps-8 pe-8 text-xs"
                />
                {search ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                    className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="h-8 w-[140px] text-xs" aria-label="Filter by type">
                    <SelectValue placeholder="All types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All types</SelectItem>
                    <SelectItem value="revenue">Revenue</SelectItem>
                    <SelectItem value="payout">Payout</SelectItem>
                    <SelectItem value="refund">Refund</SelectItem>
                    <SelectItem value="chargeback">Chargeback</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-8 w-[145px] text-xs" aria-label="Filter by status">
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="processing">Processing</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="failed">Failed</SelectItem>
                    <SelectItem value="refunded">Refunded</SelectItem>
                  </SelectContent>
                </Select>

                {currencies.length > 1 ? (
                  <Select value={currencyFilter} onValueChange={setCurrencyFilter}>
                    <SelectTrigger className="h-8 w-[125px] text-xs" aria-label="Filter by currency">
                      <SelectValue placeholder="All currencies" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All currencies</SelectItem>
                      {currencies.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}

                {hasActiveFilters ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setSearch("");
                      setTypeFilter("all");
                      setStatusFilter("all");
                      setCurrencyFilter("all");
                    }}
                  >
                    Reset filters
                  </Button>
                ) : null}
              </div>
            </div>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(tx) => tx.id}
              onRowClick={(tx) => setInspectedId(tx.id)}
              pageSize={10}
              emptyTitle="No transactions found"
              emptyDescription="Try adjusting your search or filter selections."
            />
          </CardContent>
        </Card>

        {/* 2FA-Protected Refund Dialog */}
        <SensitiveActionDialog
          open={refundTarget !== null}
          onOpenChange={(o) => {
            if (!o) setRefundTarget(null);
          }}
          actionKey="transactions.refund"
          title={
            refundTarget
              ? `Refund ${formatCurrency(Math.abs(refundTarget.amount), refundTarget.currency)} (${refundTarget.id})?`
              : "Refund transaction"
          }
          consequence={
            refundTarget
              ? `Records a permanent, signed refund entry linked to ${refundTarget.id} for ${refundTarget.tenant}. Original entry transitions to refunded.`
              : ""
          }
          blastRadius={
            refundTarget
              ? [
                  `Tenant: ${refundTarget.tenant} (${refundTarget.method})`,
                  `Signed ledger reversal: -${formatCurrency(Math.abs(refundTarget.amount), refundTarget.currency)}`,
                  "Append-only ledger record cannot be deleted after execution.",
                ]
              : undefined
          }
          tenantId={refundTarget?.tenantId}
          requireReason
          onExecute={(reason) => {
            if (!refundTarget) return;
            const result = refundTransaction(refundTarget.id, user.name, reason);
            if (!result.ok) {
              throw new Error(result.description);
            }
            toast({
              title: result.title,
              description: result.description,
            });
            setRefundTarget(null);
          }}
        />

        {/* 2FA-Protected Retry Dialog */}
        <SensitiveActionDialog
          open={retryTarget !== null}
          onOpenChange={(o) => {
            if (!o) setRetryTarget(null);
          }}
          actionKey="transactions.retry"
          title={retryTarget ? `Retry settlement ${retryTarget.id}?` : "Retry transaction"}
          consequence={
            retryTarget
              ? `Queues ${formatSignedCurrency(signedAmount(retryTarget), retryTarget.currency)} for ${retryTarget.tenant} back into processing.`
              : ""
          }
          blastRadius={
            retryTarget
              ? [
                  `Current status: ${retryTarget.status} · Rail: ${retryTarget.method}`,
                  "Writes an audited status transition to processing.",
                ]
              : undefined
          }
          tenantId={retryTarget?.tenantId}
          requireReason
          onExecute={(reason) => {
            if (!retryTarget) return;
            const result = retryTransaction(retryTarget.id, user.name);
            if (!result.ok) {
              throw new Error(result.description);
            }
            recordAudit({
              actor: user.name,
              action: "transactions.retry_reason",
              target: retryTarget.id,
              tenantId: retryTarget.tenantId,
              severity: "info",
              detail: `Retry reason for ${retryTarget.id}: ${reason}`,
            });
            toast({
              title: result.title,
              description: result.description,
            });
            setRetryTarget(null);
          }}
        />

        {/* Transaction Inspector Sheet */}
        <Sheet
          open={inspectedTx !== null}
          onOpenChange={(o) => {
            if (!o) setInspectedId(null);
          }}
        >
          <SheetContent size="lg">
          <SheetHeader>
            <SheetTitle className="flex flex-wrap items-center gap-2">
              <span>Transaction</span>
              {inspectedTx ? (
                <Badge variant="outline" className="font-mono text-xs">
                  {inspectedTx.id}
                </Badge>
              ) : null}
              {inspectedTx ? (
                <DrawerCopyButton
                  value={inspectedTx.id}
                  label="Copy ID"
                  toastTitle="Transaction ID copied"
                  variant="ghost"
                  className="h-6 px-1.5 text-[10px]"
                />
              ) : null}
            </SheetTitle>
            <SheetDescription>
              Signed ledger entry, payment-rail metadata, and tenant link.
            </SheetDescription>
          </SheetHeader>
          {inspectedTx ? (
            <>
              <SheetBody className="space-y-4">
                <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Tenant</p>
                    <p className="text-sm font-semibold">{inspectedTx.tenant}</p>
                  </div>
                  <StatusBadge tone={STATUS_TONES[inspectedTx.status]}>
                    {inspectedTx.status}
                  </StatusBadge>
                </div>

                <div className="space-y-2 rounded-lg border bg-card p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Signed Ledger Amount</span>
                    <span
                      className={cn(
                        "font-mono font-semibold tabular-nums",
                        signedAmount(inspectedTx) > 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400",
                      )}
                    >
                      {formatSignedCurrency(signedAmount(inspectedTx), inspectedTx.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Processing Fee</span>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {Math.abs(inspectedTx.fee) > 0
                        ? `-${formatCurrency(Math.abs(inspectedTx.fee), inspectedTx.currency)}`
                        : formatCurrency(0, inspectedTx.currency)}
                    </span>
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between font-semibold">
                    <span>Net Settlement Impact</span>
                    <span
                      className={cn(
                        "font-mono tabular-nums",
                        signedNetSettlement(inspectedTx) > 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400",
                      )}
                    >
                      {formatSignedCurrency(
                        signedNetSettlement(inspectedTx),
                        inspectedTx.currency,
                      )}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3 text-xs">
                  <div>
                    <p className="text-muted-foreground">Type</p>
                    <p className="mt-0.5 font-medium capitalize">{inspectedTx.type}</p>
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
                    <p className="mt-0.5 font-mono tabular-nums">
                      {new Date(inspectedTx.date).toLocaleString()}
                    </p>
                  </div>
                  {(inspectedTx.relatedTransactionId || inspectedTx.refundTransactionId) && (
                    <div className="col-span-2">
                      <p className="text-muted-foreground">
                        {inspectedTx.relatedTransactionId
                          ? "Reverses transaction"
                          : "Refund transaction"}
                      </p>
                      <p className="mt-0.5 font-mono">
                        {inspectedTx.relatedTransactionId ?? inspectedTx.refundTransactionId}
                      </p>
                    </div>
                  )}
                </div>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setInspectedId(null)}>
                    Close
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openTenantForTx(inspectedTx)}
                  >
                    <Building2 className="me-1 h-3.5 w-3.5" /> Open Tenant
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canManage &&
                  (inspectedTx.status === "pending" || inspectedTx.status === "failed") ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        const target = inspectedTx;
                        setInspectedId(null);
                        setRetryTarget(target);
                      }}
                    >
                      <RefreshCw className="me-1 h-3.5 w-3.5" /> Retry Settlement
                    </Button>
                  ) : null}
                  {canManage &&
                  inspectedTx.type === "revenue" &&
                  inspectedTx.status === "completed" ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        const target = inspectedTx;
                        setInspectedId(null);
                        setRefundTarget(target);
                      }}
                    >
                      Issue Refund
                    </Button>
                  ) : null}
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
        </Sheet>
      </PageContent>
    </Page>
  );
}
