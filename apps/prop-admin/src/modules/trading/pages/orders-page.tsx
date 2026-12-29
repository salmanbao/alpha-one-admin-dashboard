"use client";

/**
 * Orders List — challenge purchases & add-ons with persistent operator
 * reconciliation (Mark Paid, Cancel Pending, Refund, Provision Account),
 * payment-method filtering, and audited CSV export.
 */

import { useMemo, useState } from "react";
import { z } from "zod";
import { usePlatform } from "@/lib/platform/platform-context";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { exportToCsv } from "@/lib/platform/export-utils";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { getTenantTraders, hashStr } from "@/lib/platform/mock-data";
import { computeOrderReconciliationStats } from "@/modules/trading/trading-ops-helpers";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  Ban,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  MoreVertical,
  RotateCcw,
  ShoppingCart,
  UserPlus,
  Wrench,
} from "lucide-react";

export type OrderStatus = "paid" | "pending" | "refunded" | "failed" | "cancelled";

export interface OrderRow {
  id: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  product: string;
  challenge: string;
  amount: number;
  currency: string;
  method: "Card" | "Crypto" | "Bank Wire" | "Apple Pay";
  paymentMethod: "Card" | "Crypto" | "Bank Wire" | "Apple Pay";
  paymentProvider: string;
  status: OrderStatus;
  txid: string;
  createdAt: string;
  provisioned: boolean;
  note?: string;
}

const orderOverrideSchema = z.record(
  z.string(),
  z.object({
    status: z.enum(["paid", "pending", "refunded", "failed", "cancelled"]).optional(),
    txid: z.string().optional(),
    provisioned: z.boolean().optional(),
    note: z.string().optional(),
  }),
);

type OrderOverrideMap = z.infer<typeof orderOverrideSchema>;

const PRODUCTS = [
  { name: "2-Step $100K Challenge", price: 549 },
  { name: "2-Step $50K Challenge", price: 329 },
  { name: "1-Step $25K Fast Track", price: 249 },
  { name: "2-Step $200K Challenge", price: 999 },
  { name: "Instant Funded $10K", price: 420 },
  { name: "Account Reset Add-on", price: 149 },
  { name: "90/10 Profit Split Upgrade", price: 99 },
];

const METHODS: OrderRow["method"][] = ["Card", "Crypto", "Bank Wire", "Apple Pay"];
const PROVIDERS: Record<OrderRow["method"], string> = {
  Card: "Stripe",
  Crypto: "Confirmo",
  "Bank Wire": "Wise Business",
  "Apple Pay": "Apple Pay / Stripe",
};
const STATUSES: OrderStatus[] = [
  "paid", "paid", "paid", "paid", "paid", "paid",
  "pending", "pending",
  "refunded",
  "failed",
];

const TONE: Record<OrderStatus, "success" | "warning" | "danger" | "muted"> = {
  paid: "success",
  pending: "warning",
  refunded: "muted",
  failed: "danger",
  cancelled: "muted",
};

export function buildOrders(tenantId: string): OrderRow[] {
  const traders = getTenantTraders(tenantId);
  const count = Math.min(24, Math.max(12, traders.length));
  const now = Date.now();
  const rows: OrderRow[] = [];
  for (let i = 0; i < count; i++) {
    const trader = traders[i % traders.length];
    const seed = hashStr(`${tenantId}-ord-${i}`);
    const prod = PRODUCTS[seed % PRODUCTS.length];
    const method = METHODS[(seed >> 3) % METHODS.length];
    const status = STATUSES[(seed >> 5) % STATUSES.length];
    const hoursAgo = (i + 1) * 5 + (seed % 7);
    const createdAt = new Date(now - hoursAgo * 3600_000).toISOString();
    rows.push({
      id: `ORD-${10420 - i}`,
      traderId: trader?.id ?? `trader-${i + 1}`,
      traderName: trader?.name ?? `Trader ${i + 1}`,
      traderEmail: trader?.email ?? `trader${i + 1}@example.com`,
      product: prod.name,
      challenge: prod.name,
      amount: prod.price,
      currency: "USD",
      method,
      paymentMethod: method,
      paymentProvider: PROVIDERS[method],
      status,
      txid: status === "pending" ? "—" : `TX-${(seed % 899999 + 100000).toString(16).toUpperCase()}`,
      createdAt,
      provisioned: status === "paid" && i % 4 !== 0,
    });
  }
  return rows;
}

export function OrdersPage() {
  const { runtime, tenant, navigate } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const tid = runtime.tenant?.id ?? "platform";
  const storageSlot = `trading-orders-overrides:${tid}`;

  const [tab, setTab] = useState<"all" | OrderStatus>("all");
  const [methodFilter, setMethodFilter] = useState<"all" | OrderRow["method"]>("all");
  const [unprovisionedOnly, setUnprovisionedOnly] = useState(false);

  const [overrides, setOverrides] = useState<OrderOverrideMap>(() =>
    loadDemoState(storageSlot, orderOverrideSchema, {}),
  );

  const [markPaidTarget, setMarkPaidTarget] = useState<OrderRow | null>(null);
  const [txidInput, setTxidInput] = useState("");
  const [refundTarget, setRefundTarget] = useState<OrderRow | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [cancelTarget, setCancelTarget] = useState<OrderRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const persistOverrides = (updater: (prev: OrderOverrideMap) => OrderOverrideMap) => {
    setOverrides((prev) => {
      const next = updater(prev);
      saveDemoState(storageSlot, next);
      return next;
    });
  };

  const baseOrders = useMemo(() => buildOrders(tid), [tid]);
  const orders = useMemo(
    () =>
      baseOrders.map((o) => {
        const ov = overrides[o.id];
        return ov ? { ...o, ...ov } : o;
      }),
    [baseOrders, overrides],
  );

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (tab !== "all" && o.status !== tab) return false;
      if (methodFilter !== "all" && o.method !== methodFilter) return false;
      if (unprovisionedOnly && !(o.status === "paid" && !o.provisioned)) return false;
      return true;
    });
  }, [orders, tab, methodFilter, unprovisionedOnly]);

  const stats = useMemo(() => computeOrderReconciliationStats(orders), [orders]);

  const handleMarkPaid = () => {
    if (!markPaidTarget || !txidInput.trim()) return;
    const txid = txidInput.trim();
    persistOverrides((prev) => ({
      ...prev,
      [markPaidTarget.id]: { ...prev[markPaidTarget.id], status: "paid", txid },
    }));
    recordAudit({
      action: "Marked order as paid",
      entity: "order",
      entityId: markPaidTarget.id,
      module: "trading",
      summary: `${markPaidTarget.id} (${markPaidTarget.traderName}, ${formatCurrency(markPaidTarget.amount, tenant.currency)}) verified via txid ${txid}`,
      severity: "info",
    });
    toast({
      title: "Order marked paid",
      description: `${markPaidTarget.id} verified with TXID ${txid}. Ready for account provisioning.`,
    });
    setMarkPaidTarget(null);
    setTxidInput("");
  };

  const handleRefund = () => {
    if (!refundTarget || !refundReason.trim()) return;
    const reason = refundReason.trim();
    persistOverrides((prev) => ({
      ...prev,
      [refundTarget.id]: { ...prev[refundTarget.id], status: "refunded", note: reason },
    }));
    recordAudit({
      action: "Refunded order",
      entity: "order",
      entityId: refundTarget.id,
      module: "trading",
      summary: `${refundTarget.id} (${formatCurrency(refundTarget.amount, tenant.currency)}) refunded — ${reason}`,
      severity: "warning",
    });
    toast({
      title: "Refund issued",
      description: `${formatCurrency(refundTarget.amount, tenant.currency)} refunded for ${refundTarget.id}.`,
      variant: "destructive",
    });
    setRefundTarget(null);
    setRefundReason("");
  };

  const handleCancelPending = () => {
    if (!cancelTarget || !cancelReason.trim()) return;
    const reason = cancelReason.trim();
    persistOverrides((prev) => ({
      ...prev,
      [cancelTarget.id]: { ...prev[cancelTarget.id], status: "cancelled", note: reason },
    }));
    recordAudit({
      action: "Cancelled pending order",
      entity: "order",
      entityId: cancelTarget.id,
      module: "trading",
      summary: `${cancelTarget.id} (${cancelTarget.traderName}) cancelled — ${reason}`,
      severity: "warning",
    });
    toast({
      title: "Order cancelled",
      description: `${cancelTarget.id} marked cancelled.`,
    });
    setCancelTarget(null);
    setCancelReason("");
  };

  const handleProvision = (o: OrderRow) => {
    persistOverrides((prev) => ({
      ...prev,
      [o.id]: { ...prev[o.id], provisioned: true },
    }));
    recordAudit({
      action: "Provisioned account from order",
      entity: "order",
      entityId: o.id,
      module: "trading",
      summary: `Dispatched trading account provisioning for ${o.traderName} (${o.product})`,
      severity: "info",
    });
    toast({
      title: "Account provisioned",
      description: `Broker credentials queued for ${o.traderName} (${o.product}).`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Order ID", value: (r) => r.id },
        { key: "trader", header: "Trader", value: (r) => r.traderName },
        { key: "email", header: "Email", value: (r) => r.traderEmail },
        { key: "product", header: "Product", value: (r) => r.product },
        { key: "amount", header: "Amount", value: (r) => r.amount },
        { key: "method", header: "Method", value: (r) => r.method },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "txid", header: "TXID", value: (r) => r.txid },
        { key: "provisioned", header: "Provisioned", value: (r) => (r.provisioned ? "Yes" : "No") },
        { key: "created", header: "Created", value: (r) => r.createdAt },
      ],
      `orders-${tid}-${Date.now()}.csv`,
    );
    recordAudit({
      action: "Exported orders reconciliation CSV",
      entity: "order",
      module: "trading",
      summary: `Exported ${filtered.length} order record(s) (filter=${tab}, method=${methodFilter})`,
      severity: "info",
    });
    toast({ title: "Orders exported", description: `${filtered.length} rows exported to CSV.` });
  };

  const columns: Column<OrderRow>[] = [
    {
      key: "id",
      header: "Order",
      sortable: true,
      sortBy: (r) => r.id,
      render: (r) => (
        <div className="font-mono text-xs font-medium">{r.id}</div>
      ),
    },
    {
      key: "trader",
      header: "Trader",
      sortable: true,
      sortBy: (r) => r.traderName,
      render: (r) => (
        <div>
          <p className="text-xs font-medium">{r.traderName}</p>
          <p className="text-[11px] text-muted-foreground">{r.traderEmail}</p>
        </div>
      ),
    },
    {
      key: "product",
      header: "Product",
      sortable: true,
      sortBy: (r) => r.product,
      render: (r) => <span className="text-xs">{r.product}</span>,
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      sortable: true,
      sortBy: (r) => r.amount,
      render: (r) => (
        <span className="font-mono text-xs font-medium tabular-nums">
          {formatCurrency(r.amount, tenant.currency)}
        </span>
      ),
    },
    {
      key: "method",
      header: "Method",
      render: (r) => <span className="text-xs text-muted-foreground">{r.method}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      sortBy: (r) => r.status,
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tone={TONE[r.status]}>{r.status}</StatusBadge>
          {r.status === "paid" && !r.provisioned && (
            <StatusBadge tone="warning">unprovisioned</StatusBadge>
          )}
        </div>
      ),
    },
    {
      key: "txid",
      header: "TXID",
      render: (r) => <span className="font-mono text-[11px] text-muted-foreground">{r.txid}</span>,
    },
    {
      key: "createdAt",
      header: "Date",
      sortable: true,
      sortBy: (r) => r.createdAt,
      render: (r) => (
        <span className="text-xs text-muted-foreground tabular-nums">
          {new Date(r.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {r.status === "pending" && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={() => {
                setMarkPaidTarget(r);
                setTxidInput("");
              }}
            >
              <CheckCircle2 className="me-1 h-3 w-3" /> Mark Paid
            </Button>
          )}
          {r.status === "paid" && !r.provisioned && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={() => handleProvision(r)}
            >
              <UserPlus className="me-1 h-3 w-3" /> Provision
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost" className="h-7 w-7 p-0" aria-label={`Actions for ${r.id}`}>
                <MoreVertical className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{r.id}</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => openPanel("order-detail", { id: r.id })}>
                <Eye className="h-3.5 w-3.5" /> View details
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openViewInNewTab("order-detail", { id: r.id })}>
                <ExternalLink className="h-3.5 w-3.5" /> Open in new tab
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("account-provisioning")}>
                <Wrench className="h-3.5 w-3.5" /> Open Provisioning Console
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {r.status === "pending" && (
                <>
                  <DropdownMenuItem
                    onClick={() => {
                      setMarkPaidTarget(r);
                      setTxidInput("");
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid (TXID)
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-rose-600 focus:text-rose-600"
                    onClick={() => {
                      setCancelTarget(r);
                      setCancelReason("");
                    }}
                  >
                    <Ban className="h-3.5 w-3.5" /> Cancel Pending Order
                  </DropdownMenuItem>
                </>
              )}
              {r.status === "paid" && !r.provisioned && (
                <DropdownMenuItem onClick={() => handleProvision(r)}>
                  <UserPlus className="h-3.5 w-3.5" /> Provision Account
                </DropdownMenuItem>
              )}
              {r.status === "paid" && (
                <DropdownMenuItem
                  className="text-rose-600 focus:text-rose-600"
                  onClick={() => {
                    setRefundTarget(r);
                    setRefundReason("");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Issue Refund
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Orders"
        description="Challenge purchases, resets, and add-ons — reconcile pending bank/crypto payments, issue refunds, and dispatch broker account provisioning."
        icon={ShoppingCart}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("account-provisioning")}
            >
              <Wrench className="me-1 h-3.5 w-3.5" /> Provisioning Status
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="me-1 h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Net Paid Revenue"
            value={formatCurrency(stats.netPaidRevenue, tenant.currency)}
            deltaLabel={`${stats.paidCount} paid orders`}
            icon={DollarSign}
            tone="positive"
          />
          <MetricCard
            label="Pending Reconciliation"
            value={stats.pendingCount}
            deltaLabel="Awaiting wire / crypto TXID"
            icon={Clock}
            tone={stats.pendingCount > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Unprovisioned Paid"
            value={stats.unprovisionedPaidCount}
            deltaLabel="Paid orders missing login"
            icon={UserPlus}
            tone={stats.unprovisionedPaidCount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Refunded / Cancelled"
            value={stats.refundedCount + stats.cancelledCount}
            deltaLabel={`${stats.refundedCount} refunded · ${stats.cancelledCount} cancelled`}
            icon={RotateCcw}
            tone="default"
          />
        </div>

        <DataTable
          columns={columns}
          data={filtered}
          rowKey={(r) => r.id}
          onRowClick={(r) => openPanel("order-detail", { id: r.id })}
          searchableText={(r) => `${r.id} ${r.traderName} ${r.traderEmail} ${r.product} ${r.txid} ${r.method}`}
          searchPlaceholder="Search order ID, trader, product, TXID…"
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                <TabsList>
                  <TabsTrigger value="all">All ({stats.totalCount})</TabsTrigger>
                  <TabsTrigger value="paid">Paid ({stats.paidCount})</TabsTrigger>
                  <TabsTrigger value="pending">Pending ({stats.pendingCount})</TabsTrigger>
                  <TabsTrigger value="refunded">Refunded ({stats.refundedCount})</TabsTrigger>
                  <TabsTrigger value="failed">Failed ({stats.failedCount})</TabsTrigger>
                  <TabsTrigger value="cancelled">Cancelled ({stats.cancelledCount})</TabsTrigger>
                </TabsList>
              </Tabs>
              <Select
                value={methodFilter}
                onValueChange={(v) => setMethodFilter(v as typeof methodFilter)}
              >
                <SelectTrigger className="h-8 w-[145px] text-xs" aria-label="Filter by payment method">
                  <SelectValue placeholder="All Methods" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Methods</SelectItem>
                  {METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant={unprovisionedOnly ? "default" : "outline"}
                className="h-8 text-xs"
                onClick={() => setUnprovisionedOnly((v) => !v)}
              >
                Unprovisioned Only ({stats.unprovisionedPaidCount})
              </Button>
            </div>
          }
          emptyTitle="No orders match"
          emptyDescription="Try a different status tab, payment method, or search term."
        />
      </PageContent>

      {/* Mark Paid dialog */}
      <AlertDialog open={Boolean(markPaidTarget)} onOpenChange={(o) => !o && setMarkPaidTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark {markPaidTarget?.id} as paid?</AlertDialogTitle>
            <AlertDialogDescription>
              Verify bank wire or crypto settlement for {markPaidTarget?.traderName} (
              {markPaidTarget ? formatCurrency(markPaidTarget.amount, tenant.currency) : ""}).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="order-txid" className="text-xs">Transaction ID / Bank Reference (required)</Label>
            <Input
              id="order-txid"
              value={txidInput}
              onChange={(e) => setTxidInput(e.target.value)}
              placeholder="e.g. TX-9A4F21B8 or WIRE-2026-0881"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={!txidInput.trim()} onClick={handleMarkPaid}>
              Confirm Payment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Cancel Pending Order dialog */}
      <AlertDialog open={Boolean(cancelTarget)} onOpenChange={(o) => !o && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel pending order {cancelTarget?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              Void this unpaid checkout session for {cancelTarget?.traderName}. This action is recorded in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="order-cancel-reason" className="text-xs">Cancellation reason (required)</Label>
            <Textarea
              id="order-cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Expired wire invoice — trader re-checked out via card."
              className="min-h-[72px]"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            <AlertDialogAction
              disabled={!cancelReason.trim()}
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={handleCancelPending}
            >
              Cancel Order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Refund dialog */}
      <AlertDialog open={Boolean(refundTarget)} onOpenChange={(o) => !o && setRefundTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Refund {refundTarget?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              Issue a full refund of{" "}
              {refundTarget ? formatCurrency(refundTarget.amount, tenant.currency) : ""} to{" "}
              {refundTarget?.traderName}. Associated unused trading accounts will be locked.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="order-refund-reason" className="text-xs">Refund reason (required)</Label>
            <Textarea
              id="order-refund-reason"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="e.g. Duplicate purchase — no trades executed on account."
              className="min-h-[72px]"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!refundReason.trim()}
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={handleRefund}
            >
              Issue Refund
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
