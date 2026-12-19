"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import { getTenantTransactions, type Transaction } from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { BarSeries, AreaSeries } from "@/components/platform/charts";
import {
  Calculator,
  Receipt,
  ArrowLeftRight,
  ArrowUpCircle,
  ArrowDownCircle,
  Percent,
  Wallet,
  CheckCircle2,
  Download,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  effectiveTransactionStatus,
  getReconciliationRecord,
  reconcileTransactions,
  unreconcileTransaction,
  useReconciliationVersion,
} from "@/modules/accounting/reconciliation-store";
import { DailyCashflowLedgerPanel } from "@/modules/accounting/daily-cashflow-ledger";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

function transactionStatusTone(status: string) {
  if (status === "reconciled") return "success" as const;
  if (status === "posted") return "info" as const;
  return "warning" as const;
}

function transactionFlowSeries(txns: { date: string; amount: number }[]) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const buckets = new Array(12).fill(0);
  for (const t of txns) {
    const m = new Date(t.date).getMonth();
    if (!Number.isNaN(m)) buckets[m] += Math.abs(t.amount);
  }
  return months.map((date, i) => ({ date, value: Math.round(buckets[i]) }));
}

/* ---------------------------------------------------------------- */
/* Overview page                                                   */
/* ---------------------------------------------------------------- */

export function AccountingOverviewPage() {
  const { runtime, tenant, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  useReconciliationVersion();
  const txns = getTenantTransactions(tid).map((t) => ({
    ...t,
    status: effectiveTransactionStatus(t),
  }));
  const revenue = txns
    .filter((t) => t.type === "challenge-fee" || t.type === "subscription")
    .reduce((s, t) => s + t.amount, 0);
  const payouts = txns.filter((t) => t.type === "payout").reduce((s, t) => s + t.amount, 0);
  const fees = txns.filter((t) => t.type === "commission").reduce((s, t) => s + t.amount, 0);
  const refunds = txns.filter((t) => t.type === "refund").reduce((s, t) => s + t.amount, 0);
  const net = revenue - payouts - fees - refunds;
  const unreconciledCount = txns.filter((t) => t.status !== "reconciled").length;
  const canReadAccounting = hasPermission(runtime.user, "accounting.read");

  return (
    <Page>
      <PageHeader
        title="Accounting"
        description={`Financial ledger, daily cash-flow, and bank reconciliation for ${tenant.branding.name}.`}
        icon={Calculator}
        actions={
          canReadAccounting ? (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="whitespace-nowrap tabular-nums"
                onClick={() => navigate("accounting-reconciliation")}
              >
                Reconciliation Queue{unreconciledCount > 0 ? ` (${unreconciledCount})` : ""}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="whitespace-nowrap"
                onClick={() => navigate("reconciled-transactions")}
              >
                Cleared Register
              </Button>
            </div>
          ) : undefined
        }
      />
      <PageContent>
        <Tabs defaultValue="summary" className="space-y-4">
          <TabsList className="bg-muted/60 p-1">
            <TabsTrigger value="summary" className="text-xs">Ledger Summary</TabsTrigger>
            <TabsTrigger value="daily-cashflow" className="text-xs">Daily Net Cash-Flow</TabsTrigger>
          </TabsList>

          <TabsContent value="summary" className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <MetricCard label="Total Revenue" value={formatCurrency(revenue, currency)} icon={ArrowUpCircle} tone="positive" />
              <MetricCard label={plural(term("payout"))} value={formatCurrency(payouts, currency)} icon={ArrowDownCircle} tone="negative" />
              <MetricCard label="Refunds" value={formatCurrency(refunds, currency)} icon={Undo2} tone="negative" />
              <MetricCard label="Fees & Comm." value={formatCurrency(fees, currency)} icon={Percent} tone="warning" />
              <MetricCard
                label="Net Cash Position"
                value={formatCurrency(net, currency)}
                deltaLabel="Rev − Payouts − Fees − Refunds"
                icon={Wallet}
                tone={net >= 0 ? "positive" : "negative"}
              />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-lg border bg-card p-4 space-y-3">
                <div>
                  <p className="text-sm font-medium">Revenue by type (Inflows only)</p>
                  <p className="text-xs text-muted-foreground">
                    Gross revenue streams — payouts, refunds, and commissions are tracked separately as outflows below.
                  </p>
                </div>
                <BarSeries
                  data={(["challenge-fee", "subscription"] as const).map((t) => ({
                    date: t === "challenge-fee" ? "Challenge Fees" : "Subscriptions",
                    value: txns.filter((x) => x.type === t).reduce((s, x) => s + x.amount, 0),
                  }))}
                  xKey="date"
                  yKey="value"
                  color="#059669"
                  formatValue={(v) => formatCurrency(v, currency)}
                />
                <div className="grid grid-cols-3 gap-2 border-t pt-2.5 text-xs">
                  <div className="rounded bg-rose-500/5 px-2.5 py-1.5">
                    <span className="block text-[11px] font-medium text-muted-foreground">Payouts (outflow)</span>
                    <span className="font-mono font-semibold tabular-nums text-rose-600">-{formatCurrency(payouts, currency)}</span>
                  </div>
                  <div className="rounded bg-rose-500/5 px-2.5 py-1.5">
                    <span className="block text-[11px] font-medium text-muted-foreground">Refunds (outflow)</span>
                    <span className="font-mono font-semibold tabular-nums text-rose-600">-{formatCurrency(refunds, currency)}</span>
                  </div>
                  <div className="rounded bg-amber-500/5 px-2.5 py-1.5">
                    <span className="block text-[11px] font-medium text-muted-foreground">Fees (outflow)</span>
                    <span className="font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">-{formatCurrency(fees, currency)}</span>
                  </div>
                </div>
              </div>
              <div className="rounded-lg border bg-card p-4">
                <p className="mb-2 text-sm font-medium">Transaction flow</p>
                <AreaSeries
                  data={transactionFlowSeries(txns.map((t) => ({ date: t.date, amount: t.amount })))}
                  xKey="date"
                  yKey="value"
                  color="#b45309"
                  formatValue={(v) => formatCurrency(v, currency)}
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="daily-cashflow">
            <DailyCashflowLedgerPanel showOpenFullLink />
          </TabsContent>
        </Tabs>
      </PageContent>
    </Page>
  );
}

/* ---------------------------------------------------------------- */
/* Transactions page                                               */
/* ---------------------------------------------------------------- */

export function TransactionsPage() {
  const { runtime, tenant, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const reconVersion = useReconciliationVersion();
  const txns = useMemo(() => {
    void reconVersion;
    return getTenantTransactions(tid).map((t) => ({
      ...t,
      status: effectiveTransactionStatus(t),
    }));
  }, [tid, reconVersion]);

  const columns: Column<Transaction>[] = [
    { key: "reference", header: "Reference", cell: (t) => <span className="font-mono text-xs">{t.reference}</span>, sortValue: (t) => t.reference },
    { key: "type", header: "Type", cell: (t) => <span className="capitalize">{t.type}</span>, sortValue: (t) => t.type },
    { key: "description", header: "Description", cell: (t) => <span className="text-muted-foreground">{t.description}</span>, sortValue: (t) => t.description },
    {
      key: "amount",
      header: "Amount",
      cell: (t) => {
        const isOutflow = t.type === "payout" || t.type === "refund" || t.type === "commission";
        return (
          <span className={isOutflow ? "font-medium tabular-nums text-rose-600" : "font-medium tabular-nums text-emerald-600"}>
            {isOutflow ? "-" : "+"}{formatCurrency(t.amount, t.currency)}
          </span>
        );
      },
      sortValue: (t) => t.amount,
      numeric: true,
    },
    { key: "category", header: "Category", cell: (t) => <span className="capitalize">{t.category}</span>, sortValue: (t) => t.category },
    {
      key: "status",
      header: "Status",
      cell: (t) => <StatusBadge tone={transactionStatusTone(t.status)} className="capitalize">{t.status}</StatusBadge>,
      sortValue: (t) => t.status,
    },
    { key: "date", header: "Date", cell: (t) => <span className="text-xs tabular-nums text-muted-foreground">{new Date(t.date).toLocaleDateString()}</span>, sortValue: (t) => t.date },
    { key: "account", header: "Account", cell: (t) => <span className="text-xs">{t.account}</span>, sortValue: (t) => t.account },
  ];

  return (
    <Page>
      <PageHeader
        title="Transactions"
        description={`All financial transactions for ${tenant.branding.name}.`}
        icon={Receipt}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => navigate("accounting-reconciliation")}>
              Reconcile Queue
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="whitespace-nowrap"
              onClick={() =>
                exportToCsv(
                  txns,
                  [
                    { key: "reference", header: "Reference", value: (t) => t.reference },
                    { key: "type", header: "Type", value: (t) => t.type },
                    { key: "description", header: "Description", value: (t) => t.description },
                    { key: "amount", header: "Amount", value: (t) => t.amount },
                    { key: "currency", header: "Currency", value: (t) => t.currency },
                    { key: "category", header: "Category", value: (t) => t.category },
                    { key: "status", header: "Status", value: (t) => t.status },
                    { key: "date", header: "Date", value: (t) => t.date },
                    { key: "account", header: "Account", value: (t) => t.account },
                  ],
                  `transactions-${new Date().toISOString().slice(0, 10)}.csv`,
                )
              }
            >
              <Download className="mr-1 h-4 w-4" /> Export CSV
            </Button>
          </div>
        }
      />
      <PageContent>
        <DataTable
          columns={columns}
          data={txns}
          rowKey={(t) => t.id}
          searchableText={(t) => `${t.reference} ${t.type} ${t.description} ${t.category} ${t.status}`}
          searchPlaceholder="Search transactions…"
          emptyTitle="No transactions"
          emptyDescription={`${tenant.branding.name} has no financial transactions yet.`}
        />
      </PageContent>
    </Page>
  );
}

/* ---------------------------------------------------------------- */
/* Reconciliation page                                             */
/* ---------------------------------------------------------------- */

export function ReconciliationPage() {
  const { runtime, tenant, navigate, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "finance-operator";
  const canConfigure = hasPermission(user, "accounting.configure");
  const configureTitle = canConfigure ? undefined : "Requires Accounting Configuration access";
  const reconVersion = useReconciliationVersion();
  const [agingBucket, setAgingBucket] = useState<"all" | "gt3" | "gt7" | "gt30">("all");

  const txns = useMemo(() => {
    void reconVersion;
    return getTenantTransactions(tid).map((t) => ({
      ...t,
      status: effectiveTransactionStatus(t),
    }));
  }, [tid, reconVersion]);
  const unreconciledAll = useMemo(() => txns.filter((t) => t.status !== "reconciled"), [txns]);
  const agingStats = useMemo(() => {
    const nowMs = Date.now();
    const dayMs = 86_400_000;
    const gt3 = unreconciledAll.filter((t) => (nowMs - new Date(t.date).getTime()) / dayMs > 3);
    const gt7 = unreconciledAll.filter((t) => (nowMs - new Date(t.date).getTime()) / dayMs > 7);
    const gt30 = unreconciledAll.filter((t) => (nowMs - new Date(t.date).getTime()) / dayMs > 30);
    return {
      gt3: { count: gt3.length, amount: gt3.reduce((s, t) => s + t.amount, 0) },
      gt7: { count: gt7.length, amount: gt7.reduce((s, t) => s + t.amount, 0) },
      gt30: { count: gt30.length, amount: gt30.reduce((s, t) => s + t.amount, 0) },
    };
  }, [unreconciledAll]);

  const unreconciled = useMemo(() => {
    if (agingBucket === "all") return unreconciledAll;
    const nowMs = Date.now();
    const minDays = agingBucket === "gt30" ? 30 : agingBucket === "gt7" ? 7 : 3;
    return unreconciledAll.filter((t) => (nowMs - new Date(t.date).getTime()) / 86_400_000 > minDays);
  }, [unreconciledAll, agingBucket]);
  const total = txns.reduce((s, t) => s + t.amount, 0);
  const reconciled = txns.filter((t) => t.status === "reconciled");
  const reconciledTotal = reconciled.reduce((s, t) => s + t.amount, 0);
  const pending = txns.filter((t) => t.status === "pending");
  const pendingTotal = pending.reduce((s, t) => s + t.amount, 0);
  const reconciliationRate = txns.length ? Math.round((reconciled.length / txns.length) * 100) : 0;

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [matchModalTargets, setMatchModalTargets] = useState<Transaction[]>([]);
  const [bankRefInput, setBankRefInput] = useState("");

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openMatchModal = (targets: Transaction[]) => {
    if (!canConfigure) return;
    setMatchModalTargets(targets);
    setBankRefInput(
      targets.length === 1
        ? `STMT-${new Date().toISOString().slice(0, 10)}-${targets[0].reference}`
        : `BATCH-${new Date().toISOString().slice(0, 10)}`,
    );
  };

  const handleConfirmMatch = () => {
    if (!canConfigure || matchModalTargets.length === 0) return;
    const count = reconcileTransactions(matchModalTargets, bankRefInput, operatorName);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      matchModalTargets.forEach((t) => next.delete(t.id));
      return next;
    });
    setMatchModalTargets([]);
    toast({
      title: count === 1 ? "Transaction reconciled" : `${count} transactions reconciled`,
      description: `Matched against bank reference ${bankRefInput || "auto-statement"}.`,
    });
  };

  const columns: Column<Transaction>[] = [
    {
      key: "select",
      header: (
        <Checkbox
          aria-label="Select all unreconciled entries"
          checked={unreconciled.length > 0 && selectedIds.size === unreconciled.length}
          onCheckedChange={() =>
            setSelectedIds((prev) =>
              prev.size === unreconciled.length ? new Set() : new Set(unreconciled.map((t) => t.id)),
            )
          }
        />
      ),
      cell: (t) => (
        <Checkbox
          aria-label={`Select ${t.reference}`}
          checked={selectedIds.has(t.id)}
          onCheckedChange={() => toggleSelected(t.id)}
        />
      ),
    },
    { key: "reference", header: "Reference", cell: (t) => <span className="font-mono text-xs">{t.reference}</span>, sortValue: (t) => t.reference },
    { key: "type", header: "Type", cell: (t) => <span className="capitalize">{t.type}</span>, sortValue: (t) => t.type },
    { key: "description", header: "Description", cell: (t) => <span className="text-muted-foreground">{t.description}</span>, sortValue: (t) => t.description },
    {
      key: "amount",
      header: "Amount",
      cell: (t) => <span className="font-medium tabular-nums">{formatCurrency(t.amount, t.currency)}</span>,
      sortValue: (t) => t.amount,
      numeric: true,
    },
    { key: "account", header: "Account", cell: (t) => <span className="text-xs">{t.account}</span>, sortValue: (t) => t.account },
    {
      key: "status",
      header: "Status",
      cell: (t) => <StatusBadge tone={transactionStatusTone(t.status)} className="capitalize">{t.status}</StatusBadge>,
      sortValue: (t) => t.status,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (t) => (
        <Button
          size="sm"
          variant="outline"
          className="whitespace-nowrap"
          disabled={!canConfigure}
          title={configureTitle}
          onClick={() => openMatchModal([t])}
        >
          <CheckCircle2 className="mr-1 h-4 w-4" /> Match &amp; Reconcile
        </Button>
      ),
    },
  ];

  const selectedTargets = unreconciled.filter((t) => selectedIds.has(t.id));

  return (
    <Page>
      <PageHeader
        title="Reconciliation"
        description={`Match ${tenant.branding.name} ledger entries against bank statements.`}
        icon={ArrowLeftRight}
        actions={
          <div className="flex items-center gap-2">
            {selectedTargets.length > 0 && (
              <Button
                size="sm"
                className="whitespace-nowrap tabular-nums"
                disabled={!canConfigure}
                title={configureTitle}
                onClick={() => openMatchModal(selectedTargets)}
              >
                <CheckCircle2 className="mr-1 h-4 w-4" /> Reconcile Selected ({selectedTargets.length})
              </Button>
            )}
            <Button size="sm" variant="outline" className="whitespace-nowrap tabular-nums" onClick={() => navigate("reconciled-transactions")}>
              View Cleared ({reconciled.length})
            </Button>
          </div>
        }
      />
      <PageContent>
        <Tabs defaultValue="bank-match" className="space-y-4">
          <TabsList className="bg-muted/60 p-1">
            <TabsTrigger value="bank-match" className="text-xs">
              Bank Statement Matching ({unreconciled.length})
            </TabsTrigger>
            <TabsTrigger value="daily-cashflow" className="text-xs">
              Daily Net Cash-Flow Ledger
            </TabsTrigger>
          </TabsList>

          <TabsContent value="bank-match" className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard label="Total Volume" value={formatCurrency(total, currency)} icon={Wallet} />
              <MetricCard label="Reconciled" value={formatCurrency(reconciledTotal, currency)} icon={CheckCircle2} tone="positive" />
              <MetricCard label="Pending" value={formatCurrency(pendingTotal, currency)} icon={Percent} tone="warning" />
              <MetricCard label="Reconciliation Rate" value={`${reconciliationRate}%`} icon={ArrowLeftRight} tone={reconciliationRate >= 80 ? "positive" : "warning"} />
            </div>

            {/* Unreconciled Aging Buckets (>3d / >7d / >30d) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-xs">
              <span className="font-semibold text-foreground">Unreconciled Aging Buckets:</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all", label: `All Open (${unreconciledAll.length})`, amt: null },
                    { id: "gt3", label: `> 3 days (${agingStats.gt3.count})`, amt: agingStats.gt3.amount },
                    { id: "gt7", label: `> 7 days (${agingStats.gt7.count})`, amt: agingStats.gt7.amount },
                    { id: "gt30", label: `> 30 days (${agingStats.gt30.count})`, amt: agingStats.gt30.amount },
                  ] as const
                ).map((b) => (
                  <Button
                    key={b.id}
                    size="sm"
                    variant={agingBucket === b.id ? "default" : "outline"}
                    className={`h-7 px-2.5 text-xs ${
                      b.id === "gt30" && agingBucket !== "gt30" && agingStats.gt30.count > 0
                        ? "border-rose-500/40 text-rose-700 dark:text-rose-400"
                        : ""
                    }`}
                    onClick={() => setAgingBucket(b.id)}
                  >
                    {b.label}
                    {b.amt !== null ? ` · ${formatCurrency(b.amt, currency)}` : ""}
                  </Button>
                ))}
              </div>
            </div>
            <DataTable
              columns={columns}
              data={unreconciled}
              rowKey={(t) => t.id}
              searchableText={(t) => `${t.reference} ${t.type} ${t.description} ${t.status}`}
              searchPlaceholder="Search pending entries…"
              emptyTitle="Nothing to reconcile"
              emptyDescription="All transactions are reconciled against bank statements."
            />
          </TabsContent>

          <TabsContent value="daily-cashflow">
            <DailyCashflowLedgerPanel showOpenFullLink />
          </TabsContent>
        </Tabs>

        <Dialog open={matchModalTargets.length > 0} onOpenChange={(o) => !o && setMatchModalTargets([])}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Match Bank Statement Reference
              </DialogTitle>
              <DialogDescription>
                {matchModalTargets.length === 1
                  ? `Confirm bank clearing reference for ${matchModalTargets[0]?.reference} (${formatCurrency(matchModalTargets[0]?.amount ?? 0, currency)}).`
                  : `Batch reconcile ${matchModalTargets.length} selected entries totaling ${formatCurrency(matchModalTargets.reduce((s, t) => s + t.amount, 0), currency)}.`}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <Label htmlFor="bank-stmt-ref" className="text-xs">Bank Statement / Clearing Reference</Label>
              <Input
                id="bank-stmt-ref"
                value={bankRefInput}
                onChange={(e) => setBankRefInput(e.target.value)}
                placeholder="e.g. CHASE-WIRE-2026-8841"
                className="font-mono text-xs h-8"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setMatchModalTargets([])}>Cancel</Button>
              <Button size="sm" onClick={handleConfirmMatch}>Confirm Reconciliation</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}

/* ---------------------------------------------------------------- */
/* Reconciled Transactions page (view-id: reconciled-transactions)   */
/* ---------------------------------------------------------------- */

export function ReconciledTransactionsPage() {
  const { runtime, navigate, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "finance-operator";
  const canConfigure = hasPermission(user, "accounting.configure");
  const configureTitle = canConfigure ? undefined : "Requires Accounting Configuration access";
  const reconVersion = useReconciliationVersion();

  const reconciled = useMemo(() => {
    void reconVersion;
    return getTenantTransactions(tid)
      .map((t) => ({
        ...t,
        status: effectiveTransactionStatus(t),
        meta: getReconciliationRecord(t.id),
      }))
      .filter((t) => t.status === "reconciled");
  }, [tid, reconVersion]);

  const columns: Column<(typeof reconciled)[number]>[] = [
    { key: "reference", header: "Ledger Ref", cell: (t) => <span className="font-mono text-xs">{t.reference}</span>, sortValue: (t) => t.reference },
    {
      key: "bankRef",
      header: "Bank Statement Ref",
      cell: (t) => (
        <span className="font-mono text-xs text-muted-foreground">
          {t.meta?.bankStatementRef ?? `SEED-STMT-${t.reference}`}
        </span>
      ),
    },
    { key: "type", header: "Type", cell: (t) => <span className="capitalize text-xs">{t.type}</span>, sortValue: (t) => t.type },
    { key: "amount", header: "Amount", cell: (t) => <span className="font-medium tabular-nums">{formatCurrency(t.amount, t.currency)}</span>, sortValue: (t) => t.amount, numeric: true },
    {
      key: "clearedBy",
      header: "Cleared By",
      cell: (t) => <span className="text-xs text-muted-foreground">{t.meta?.reconciledBy ?? "Auto-Feed"}</span>,
    },
    {
      key: "actions",
      header: "",
      cell: (t) =>
        t.meta ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 whitespace-nowrap text-xs"
            disabled={!canConfigure}
            title={configureTitle}
            onClick={() => {
              if (!canConfigure) return;
              unreconcileTransaction(t.id, t.reference, operatorName);
              toast({ title: "Reopened", description: `${t.reference} moved back to pending reconciliation.` });
            }}
          >
            <Undo2 className="mr-1 h-3 w-3" /> Unmatch
          </Button>
        ) : (
          <StatusBadge tone="success">Cleared</StatusBadge>
        ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Reconciled Transactions"
        description="Bank-matched ledger entries cleared against statement feeds."
        icon={CheckCircle2}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => navigate("accounting-reconciliation")}>
              Reconciliation Queue
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="whitespace-nowrap"
              onClick={() =>
                exportToCsv(
                  reconciled,
                  [
                    { key: "reference", header: "Reference", value: (t) => t.reference },
                    { key: "bankRef", header: "Bank Ref", value: (t) => t.meta?.bankStatementRef ?? `SEED-STMT-${t.reference}` },
                    { key: "amount", header: "Amount", value: (t) => t.amount },
                    { key: "currency", header: "Currency", value: (t) => t.currency },
                  ],
                  `reconciled-${new Date().toISOString().slice(0, 10)}.csv`,
                )
              }
            >
              <Download className="mr-1 h-4 w-4" /> Export CSV
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <MetricCard label="Cleared Entries" value={reconciled.length} icon={CheckCircle2} tone="positive" />
          <MetricCard
            label="Cleared Volume"
            value={formatCurrency(reconciled.reduce((s, t) => s + t.amount, 0), currency)}
            icon={Wallet}
            tone="positive"
          />
          <MetricCard label="Statement Feeds" value="Chase / Wise / Stripe" icon={ArrowLeftRight} />
        </div>
        <DataTable
          columns={columns}
          data={reconciled}
          rowKey={(t) => t.id}
          searchableText={(t) => `${t.reference} ${t.description} ${t.meta?.bankStatementRef ?? ""}`}
          searchPlaceholder="Search cleared entries…"
          emptyTitle="No cleared transactions"
          emptyDescription="Reconcile pending entries to populate the cleared register."
        />
      </PageContent>
    </Page>
  );
}

