"use client";

/**
 * Orders Directory — research item #24.
 *
 * Lists challenge purchase orders with trader, challenge, amount, payment
 * method, status, and payment provider. Row click navigates to the
 * existing order-detail page.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { getTenantTraders, hashStr } from "@/lib/platform/mock-data";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { toast } from "@/hooks/use-toast";
import {
  ShoppingCart,
  CheckCircle2,
  Clock,
  XCircle,
  DollarSign,
  ExternalLink,
  Download,
  RefreshCw,
  RotateCcw,
  Server,
} from "lucide-react";

interface Order {
  id: string;
  traderId: string;
  traderName: string;
  challenge: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  status: "pending" | "paid" | "failed" | "refunded" | "cancelled";
  paymentProvider: string;
  createdAt: string;
  txid?: string;
  provisioned?: boolean;
}

const challenges = ["2-Step Standard", "1-Step Turbo", "2-Step Gen Z", "Instant Funded"];
const methods = ["Visa", "Mastercard", "Crypto (USDT)", "PayPal", "Match2Pay"];

/** Build the tenant's challenge purchase orders (shared with trader-360 Payments). */
export function buildOrders(tid: string, currency = "USD"): Order[] {
  const traders = getTenantTraders(tid);
  return traders.slice(0, 20).map((t, i) => {
    const seed = hashStr(tid + t.id + i);
    const statuses: Order["status"][] = ["paid", "paid", "paid", "pending", "failed", "refunded"];
    return {
      id: `ORD-${String(10000 + (seed % 90000))}`,
      traderId: t.id,
      traderName: t.name,
      challenge: challenges[seed % challenges.length],
      amount: [490, 990, 1990, 4990][seed % 4],
      currency,
      paymentMethod: methods[seed % methods.length],
      status: statuses[i % statuses.length],
      paymentProvider: seed % 2 === 0 ? "NOWPayments" : "Match2Pay",
      createdAt: new Date(Date.now() - (seed % 30) * 86400000).toISOString(),
    };
  });
}

const statusTone = (s: Order["status"]) =>
  s === "paid" ? "success" : s === "pending" ? "info" : s === "failed" ? "danger" : s === "refunded" ? "warning" : "muted";

type OrderFilterTab = "all" | "paid" | "pending" | "failed" | "refunded";

export function OrdersPage() {
  const { runtime, navigate, user } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Finance Ops";

  const baseOrders = useMemo(() => buildOrders(tid, currency), [tid, currency]);
  const [overrides, setOverrides] = useState<
    Record<string, Partial<Pick<Order, "status" | "txid" | "provisioned">>>
  >({});
  const [statusTab, setStatusTab] = useState<OrderFilterTab>("all");
  const [markPaidTarget, setMarkPaidTarget] = useState<Order | null>(null);
  const [txidInput, setTxidInput] = useState("");
  const [refundTarget, setRefundTarget] = useState<Order | null>(null);
  const [refundReason, setRefundReason] = useState("");

  const orders = useMemo(
    () => baseOrders.map((o) => ({ ...o, ...overrides[o.id] })),
    [baseOrders, overrides],
  );

  const filteredOrders = useMemo(
    () => (statusTab === "all" ? orders : orders.filter((o) => o.status === statusTab)),
    [orders, statusTab],
  );

  const paid = orders.filter((o) => o.status === "paid").length;
  const pending = orders.filter((o) => o.status === "pending").length;
  const failed = orders.filter((o) => o.status === "failed").length;
  const refunded = orders.filter((o) => o.status === "refunded").length;
  const totalRevenue = orders.filter((o) => o.status === "paid").reduce((s, o) => s + o.amount, 0);

  const handleReconcilePsp = (o: Order) => {
    const resolvedStatus: Order["status"] = o.status === "pending" ? "paid" : o.status;
    setOverrides((prev) => ({
      ...prev,
      [o.id]: { ...prev[o.id], status: resolvedStatus, txid: `PSP-${Date.now().toString(36).toUpperCase()}` },
    }));
    recordAudit({
      action: "Reconciled order with PSP",
      entity: "order",
      entityId: o.id,
      summary: `${actor} reconciled ${o.id} via ${o.paymentProvider} → ${resolvedStatus}`,
      severity: "info",
    });
    toast({
      title: "PSP reconciliation complete",
      description: `${o.id} (${o.paymentProvider}) verified as ${resolvedStatus}.`,
    });
  };

  const handleConfirmMarkPaid = () => {
    if (!markPaidTarget || txidInput.trim().length < 4) return;
    const txid = txidInput.trim();
    setOverrides((prev) => ({
      ...prev,
      [markPaidTarget.id]: { ...prev[markPaidTarget.id], status: "paid", txid },
    }));
    recordAudit({
      action: "Marked order paid manually",
      entity: "order",
      entityId: markPaidTarget.id,
      summary: `${actor} marked ${markPaidTarget.id} paid (TXID: ${txid})`,
      severity: "warning",
    });
    toast({
      title: "Order marked paid",
      description: `${markPaidTarget.id} settled with TXID ${txid}.`,
    });
    setMarkPaidTarget(null);
    setTxidInput("");
  };

  const handleConfirmRefund = () => {
    if (!refundTarget || refundReason.trim().length < 5) return;
    setOverrides((prev) => ({
      ...prev,
      [refundTarget.id]: { ...prev[refundTarget.id], status: "refunded" },
    }));
    recordAudit({
      action: "Issued order refund",
      entity: "order",
      entityId: refundTarget.id,
      summary: `${actor} refunded ${formatCurrency(refundTarget.amount, refundTarget.currency)} on ${refundTarget.id} — ${refundReason.trim()}`,
      severity: "warning",
    });
    toast({
      title: "Refund issued",
      description: `${refundTarget.id} marked refunded via ${refundTarget.paymentProvider}.`,
    });
    setRefundTarget(null);
    setRefundReason("");
  };

  const handleTriggerProvisioning = (o: Order) => {
    setOverrides((prev) => ({
      ...prev,
      [o.id]: { ...prev[o.id], provisioned: true },
    }));
    recordAudit({
      action: "Triggered account provisioning from order",
      entity: "order",
      entityId: o.id,
      summary: `${actor} queued broker provisioning for ${o.traderName} (${o.challenge})`,
      severity: "info",
    });
    toast({
      title: "Provisioning triggered",
      description: `${o.traderName}'s ${o.challenge} dispatched to provisioning queue.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredOrders,
      [
        { key: "id", header: "Order ID", value: (o) => o.id },
        { key: "traderName", header: "Trader", value: (o) => o.traderName },
        { key: "challenge", header: "Challenge", value: (o) => o.challenge },
        { key: "amount", header: "Amount", value: (o) => o.amount },
        { key: "currency", header: "Currency", value: (o) => o.currency },
        { key: "method", header: "Method", value: (o) => o.paymentMethod },
        { key: "provider", header: "Provider", value: (o) => o.paymentProvider },
        { key: "status", header: "Status", value: (o) => o.status },
        { key: "txid", header: "TXID", value: (o) => o.txid ?? "" },
        { key: "createdAt", header: "Created", value: (o) => o.createdAt },
      ],
      `orders-${statusTab}-${Date.now()}.csv`,
    );
    toast({ title: "Orders CSV exported", description: `${filteredOrders.length} row(s) exported.` });
  };

  const columns: Column<Order>[] = [
    {
      key: "id",
      header: "Order",
      cell: (o) => (
        <div>
          <span className="font-mono text-xs font-medium">{o.id}</span>
          {o.txid ? <p className="font-mono text-[10px] text-muted-foreground">{o.txid}</p> : null}
        </div>
      ),
      sortValue: (o) => o.id,
    },
    { key: "traderName", header: "Trader", cell: (o) => <button type="button" onClick={(e) => { e.stopPropagation(); openPanel("trader-detail", { id: o.traderId }); }} className="text-xs font-medium text-primary hover:underline">{o.traderName}</button>, sortValue: (o) => o.traderName },
    { key: "challenge", header: "Challenge", cell: (o) => <span className="text-xs">{o.challenge}</span>, sortValue: (o) => o.challenge },
    { key: "amount", header: "Amount", cell: (o) => <span className="text-xs tabular-nums">{formatCurrency(o.amount, o.currency)}</span>, sortValue: (o) => o.amount, numeric: true },
    { key: "paymentMethod", header: "Method", cell: (o) => <Badge variant="outline" className="text-[10px]">{o.paymentMethod}</Badge>, sortValue: (o) => o.paymentMethod },
    {
      key: "status",
      header: "Status",
      cell: (o) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge tone={statusTone(o.status)}>{o.status}</StatusBadge>
          {o.provisioned ? <Badge variant="secondary" className="text-[9px]">Provisioned</Badge> : null}
        </div>
      ),
      sortValue: (o) => o.status,
    },
    { key: "provider", header: "Provider", cell: (o) => <span className="text-xs text-muted-foreground">{o.paymentProvider}</span>, sortValue: (o) => o.paymentProvider },
    { key: "createdAt", header: "Created", cell: (o) => <span className="text-xs text-muted-foreground">{new Date(o.createdAt).toLocaleDateString()}</span>, sortValue: (o) => o.createdAt },
    {
      key: "actions", header: "Ops Actions",
      cell: (o) => (
        <div className="flex flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {(o.status === "pending" || o.status === "failed") ? (
            <>
              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => handleReconcilePsp(o)}>
                <RefreshCw className="me-1 h-3 w-3" /> Reconcile PSP
              </Button>
              <Button size="sm" variant="secondary" className="h-7 px-2 text-[11px]" onClick={() => setMarkPaidTarget(o)}>
                Mark Paid
              </Button>
            </>
          ) : null}
          {o.status === "paid" ? (
            <>
              {!o.provisioned ? (
                <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => handleTriggerProvisioning(o)}>
                  <Server className="me-1 h-3 w-3" /> Provision
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px] text-rose-600 hover:text-rose-700" onClick={() => setRefundTarget(o)}>
                <RotateCcw className="me-1 h-3 w-3" /> Refund
              </Button>
            </>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => openPanel("order-detail", { id: o.id })} className="h-7 px-2 text-[11px]">View →</Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Open order ${o.id} in a new tab`}
            title="Open in new tab"
            className="h-7 w-7 p-0"
            onClick={() => openViewInNewTab("order-detail", { id: o.id })}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Orders"
        description="Challenge purchase orders, PSP reconciliation, refunds, and provisioning."
        icon={ShoppingCart}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("abandoned-checkouts")}>
              <Clock className="me-1.5 h-3.5 w-3.5 text-amber-600" />
              Abandoned Checkouts &amp; Pending Invoices
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Total Orders" value={orders.length} icon={ShoppingCart} />
          <MetricCard label="Paid" value={paid} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Pending" value={pending} icon={Clock} tone={pending > 0 ? "warning" : "positive"} />
          <MetricCard label="Revenue" value={formatCurrency(totalRevenue, currency)} icon={DollarSign} tone="positive" />
        </div>
        {failed > 0 && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-50/50 p-3 dark:bg-rose-950/20">
            <p className="flex items-center gap-2 text-sm font-medium text-rose-700 dark:text-rose-400">
              <XCircle className="h-4 w-4" />{failed} failed order{failed === 1 ? "" : "s"} — reconcile with PSP or mark paid with verified TXID.
            </p>
          </div>
        )}
        <DataTable
          columns={columns}
          data={filteredOrders}
          rowKey={(o) => o.id}
          onRowClick={(o) => openPanel("order-detail", { id: o.id })}
          searchableText={(o) => `${o.id} ${o.traderName} ${o.challenge} ${o.status} ${o.paymentProvider} ${o.txid ?? ""}`}
          searchPlaceholder="Search orders, traders, or TXID…"
          pageSize={15}
          emptyTitle="No orders"
          emptyDescription="No orders match the selected status filter."
          toolbar={
            <Tabs value={statusTab} onValueChange={(v) => setStatusTab(v as OrderFilterTab)}>
              <TabsList>
                <TabsTrigger value="all">All ({orders.length})</TabsTrigger>
                <TabsTrigger value="paid">Paid ({paid})</TabsTrigger>
                <TabsTrigger value="pending">Pending ({pending})</TabsTrigger>
                <TabsTrigger value="failed">Failed ({failed})</TabsTrigger>
                <TabsTrigger value="refunded">Refunded ({refunded})</TabsTrigger>
              </TabsList>
            </Tabs>
          }
        />

        {/* Mark Paid w/ TXID Dialog */}
        <AlertDialog open={!!markPaidTarget} onOpenChange={(o) => { if (!o) { setMarkPaidTarget(null); setTxidInput(""); } }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Mark {markPaidTarget?.id} as Paid?</AlertDialogTitle>
              <AlertDialogDescription>
                Enter the verified PSP settlement reference or on-chain transaction hash (TXID) for {markPaidTarget?.traderName} ({markPaidTarget ? formatCurrency(markPaidTarget.amount, markPaidTarget.currency) : ""}).
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="order-txid" className="text-xs">PSP Reference / TXID (required, min 4 chars)</Label>
              <Input
                id="order-txid"
                value={txidInput}
                onChange={(e) => setTxidInput(e.target.value)}
                placeholder="e.g. 0x9f2a… or pi_3Qx89…"
                className="font-mono text-xs"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction disabled={txidInput.trim().length < 4} onClick={handleConfirmMarkPaid}>
                Confirm Paid
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Issue Refund Dialog */}
        <AlertDialog open={!!refundTarget} onOpenChange={(o) => { if (!o) { setRefundTarget(null); setRefundReason(""); } }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Issue refund for {refundTarget?.id}?</AlertDialogTitle>
              <AlertDialogDescription>
                Refunds {refundTarget ? formatCurrency(refundTarget.amount, refundTarget.currency) : ""} to {refundTarget?.traderName} via {refundTarget?.paymentProvider}. Logged to financial audit trail.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="order-refund-reason" className="text-xs">Refund Reason (required, min 5 chars)</Label>
              <Input
                id="order-refund-reason"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="e.g. Duplicate charge / zero-trade cancellation within 14d"
                className="text-xs"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={refundReason.trim().length < 5}
                className="bg-rose-600 text-white hover:bg-rose-700"
                onClick={handleConfirmRefund}
              >
                Issue Refund
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
