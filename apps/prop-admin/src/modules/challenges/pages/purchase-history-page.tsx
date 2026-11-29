"use client";

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { usePlatform } from "@/lib/platform/platform-context";
import { useCrossAppPurchases, type PurchaseRecord } from "@/lib/platform/cross-app-intake";
import { useAllOrderOps } from "@/modules/challenges/purchase-operator-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Download, History, Receipt, RefreshCw } from "lucide-react";

interface PurchaseHistoryRow {
  id: string;
  orderId: string;
  traderName: string;
  challengeType: string;
  amount: number;
  currency: string;
  method: string;
  createdAt: string;
  status: "completed" | "provisioned" | "assigned" | "refunded";
  assignedProduct?: string;
}

const STATUS_TONE: Record<PurchaseHistoryRow["status"], "success" | "info" | "warning" | "danger"> = {
  completed: "info",
  assigned: "warning",
  provisioned: "success",
  refunded: "danger",
};

export function PurchaseHistoryPage() {
  const { runtime, navigate } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "platform";
  const defaultCurrency = runtime.tenant?.currency ?? "USD";
  const purchases = useCrossAppPurchases(tenantId);
  const allOps = useAllOrderOps();
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const rows = useMemo<PurchaseHistoryRow[]>(() => {
    return purchases.map((p: PurchaseRecord) => {
      const ops = allOps[p.orderId];
      const status: PurchaseHistoryRow["status"] = ops?.refund
        ? "refunded"
        : ops?.provisioning
          ? "provisioned"
          : ops?.assignment
            ? "assigned"
            : "completed";
      return {
        id: p.id,
        orderId: p.orderId,
        traderName: p.traderName,
        challengeType: p.challengeType ?? "Evaluation Challenge",
        amount: p.amount,
        currency: p.currency ?? defaultCurrency,
        method: p.method ?? "Card",
        createdAt: p.createdAt,
        status,
        assignedProduct: ops?.assignment?.productName,
      };
    });
  }, [purchases, allOps, defaultCurrency]);

  const filtered = useMemo(
    () => (statusFilter === "all" ? rows : rows.filter((r) => r.status === statusFilter)),
    [rows, statusFilter],
  );

  const grossRevenue = useMemo(
    () => rows.filter((r) => r.status !== "refunded").reduce((sum, r) => sum + r.amount, 0),
    [rows],
  );
  const refundedCount = rows.filter((r) => r.status === "refunded").length;
  const provisionedCount = rows.filter((r) => r.status === "provisioned").length;

  const columns: Column<PurchaseHistoryRow>[] = [
    {
      key: "orderId",
      header: "Order #",
      sortValue: (r) => r.orderId,
      cell: (r) => <span className="font-mono text-xs font-medium">#{r.orderId}</span>,
    },
    {
      key: "trader",
      header: "Trader",
      sortValue: (r) => r.traderName,
      cell: (r) => <span className="text-sm font-medium">{r.traderName}</span>,
    },
    {
      key: "challenge",
      header: "Challenge / Product",
      cell: (r) => (
        <div className="space-y-0.5">
          <p className="text-xs font-medium">{r.assignedProduct ?? r.challengeType}</p>
          {r.assignedProduct && r.assignedProduct !== r.challengeType && (
            <p className="text-[10px] text-muted-foreground">Requested: {r.challengeType}</p>
          )}
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      sortValue: (r) => r.amount,
      cell: (r) => (
        <span className="text-xs font-semibold tabular-nums">
          {formatCurrency(r.amount, r.currency)}
        </span>
      ),
    },
    {
      key: "method",
      header: "Method",
      cell: (r) => <Badge variant="outline" className="text-[10px]">{r.method}</Badge>,
    },
    {
      key: "status",
      header: "Ops Status",
      sortValue: (r) => r.status,
      cell: (r) => <StatusBadge tone={STATUS_TONE[r.status]}>{r.status}</StatusBadge>,
    },
    {
      key: "createdAt",
      header: "Purchased",
      sortValue: (r) => r.createdAt,
      cell: (r) => (
        <span className="text-xs text-muted-foreground tabular-nums">
          {new Date(r.createdAt).toLocaleString()}
        </span>
      ),
    },
  ];

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "orderId", header: "Order ID", value: (r) => r.orderId },
        { key: "traderName", header: "Trader", value: (r) => r.traderName },
        { key: "product", header: "Product", value: (r) => r.assignedProduct ?? r.challengeType },
        { key: "amount", header: "Amount", value: (r) => r.amount },
        { key: "currency", header: "Currency", value: (r) => r.currency },
        { key: "method", header: "Payment Method", value: (r) => r.method },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "createdAt", header: "Purchased At", value: (r) => r.createdAt },
      ],
      "challenge-purchase-history.csv",
    );
  };

  return (
    <Page>
      <PageHeader
        title="Purchase History"
        description="Complete historical ledger of trader challenge orders, product assignments, provisioning, and refunds."
        icon={History}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("purchase-queue")}>
              <ArrowLeft className="mr-1 h-4 w-4" />
              Purchase Queue
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="mr-1 h-4 w-4" />
              Export CSV
            </Button>
            <Button size="sm" onClick={() => navigate("checkout")}>
              <Receipt className="mr-1 h-4 w-4" />
              New Order
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Total Orders" value={rows.length} icon={History} />
          <MetricCard label="Net Order Volume" value={formatCurrency(grossRevenue, defaultCurrency)} tone="positive" />
          <MetricCard label="Provisioned" value={provisionedCount} icon={RefreshCw} tone="positive" />
          <MetricCard label="Refunded" value={refundedCount} tone={refundedCount > 0 ? "warning" : "default"} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter by order status">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="assigned">Assigned</SelectItem>
              <SelectItem value="provisioned">Provisioned</SelectItem>
              <SelectItem value="refunded">Refunded</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <DataTable
          columns={columns}
          data={filtered}
          rowKey={(r) => r.id}
          searchableText={(r) => `${r.orderId} ${r.traderName} ${r.challengeType} ${r.status}`}
          pageSize={10}
          emptyTitle="No purchase history yet"
          emptyDescription="Completed challenge purchases and refunds will appear here."
        />
      </PageContent>
    </Page>
  );
}
