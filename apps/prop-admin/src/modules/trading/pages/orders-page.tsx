"use client";

/**
 * Orders — Institutional Challenge Purchases & Billing Reconciliation Desk.
 *
 * Capabilities:
 * - Real-time commercial KPI strip (Net Paid Revenue & Margin %, Fulfillment Queue,
 *   Chargeback Ratio vs 1.0% Acquirer Cap, Refunds & Dunning Recovery).
 * - Collapsible Challenge Product & Payment Rail Breakdown (collapsed by default so
 *   the Orders blotter sits cleanly above the fold).
 * - 7 instant triage tabs (All, Unprovisioned, Pending, Disputed, Failed, Refunded,
 *   Coupon / Risk) + `Orders` | `By Trader` view switcher.
 * - Saved Views, Bulk Provision / Bulk Recovery / CSV export, Create Manual Order,
 *   and wide Order Command Drawer with Refund Policy Guardrail & Acquirer
 *   Representment Evidence Builder.
 */

import * as React from "react";
import {
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Layers,
  MoreHorizontal,
  Plus,
  Send,
  UserPlus,
  Users,
} from "lucide-react";
import {
  formatCompactCurrencyValue,
  formatCurrencyValue,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import { useSavedViews } from "@/lib/platform/saved-views";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { SavedViewsBar } from "@/components/platform/saved-views-bar";
import {
  StitchButton,
  StitchCard,
  StitchEmpty,
  StitchKpi,
  StitchPageHeader,
  StitchTable,
} from "@/components/stitch/stitch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  CHALLENGE_CATALOG,
  buildEnrichedOrders,
  computeAddonPerformance,
  computeAffiliatePerformance,
  computeCouponPerformance,
  computeOrdersDeskMetrics,
  computeProductPerformance,
  computePspPerformance,
  computeTraderPurchaseSummaries,
  filterAndSortOrders,
  type BrokerPlatform,
  type OrderDateRange,
  type OrderRow,
  type OrderSortKey,
  type OrderStatus,
  type OrderTriageTab,
  type OrderType,
  type PaymentMethod,
  type TraderPurchaseSummary,
} from "@/modules/trading/orders-desk-logic";
import {
  getOrdersOpsSnapshot,
  provisionOrderAccount,
  replayOrderWebhook,
  sendPaymentRecoveryLink,
  useOrdersOpsVersion,
} from "@/modules/trading/orders-ops-store";
import {
  BulkOrderActionSheet,
  CreateManualOrderSheet,
  OrderCommandDrawer,
  downloadChargebackEvidence,
  downloadOrderReceipt,
  downloadOrderTaxInvoice,
  orderStatusLabel,
  orderStatusToneClass,
} from "@/modules/trading/components/order-ops-drawers";

// Re-export legacy types & builder for backward compatibility with Trader Profile Payments tab.
export type { OrderStatus, OrderRow };

export function buildOrders(tenantId: string): OrderRow[] {
  const traders = getTenantTraders(tenantId);
  const ops = getOrdersOpsSnapshot();
  return buildEnrichedOrders(tenantId, traders, ops);
}

function NativeSelect({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  ariaLabel: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 rounded-lg bg-card px-2.5 text-xs text-foreground shadow-sm outline-none ring-1 ring-border/70 focus:ring-primary"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(11, 16) + "Z";
}

export function OrdersPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "Billing Desk";
  const caps = getTradingRoleCapabilities(runtime.user);
  const canManageOrders = caps.canWriteAccounts;
  const canNotifyTrader = caps.canNotifyTraderFromPosition;
  const canExport = caps.canExportAccounts;

  const opsVersion = useOrdersOpsVersion();

  const traders = React.useMemo(() => getTenantTraders(tid), [tid]);

  const orders = React.useMemo(() => {
    void opsVersion;
    return buildEnrichedOrders(tid, traders, getOrdersOpsSnapshot());
  }, [tid, traders, opsVersion]);

  const metrics = React.useMemo(() => computeOrdersDeskMetrics(orders), [orders]);
  const productPerf = React.useMemo(
    () => computeProductPerformance(orders),
    [orders],
  );
  const pspPerf = React.useMemo(() => computePspPerformance(orders), [orders]);
  const couponPerf = React.useMemo(() => computeCouponPerformance(orders), [orders]);
  const addonPerf = React.useMemo(() => computeAddonPerformance(orders), [orders]);
  const affiliatePerf = React.useMemo(() => computeAffiliatePerformance(orders), [orders]);
  const traderSummaries = React.useMemo(
    () => computeTraderPurchaseSummaries(orders),
    [orders],
  );

  // Desk UI state
  const [viewMode, setViewMode] = React.useState<"orders" | "traders">("orders");
  const [showBreakdown, setShowBreakdown] = React.useState(false);
  const [breakdownTab, setBreakdownTab] = React.useState<
    "products" | "psp" | "coupons" | "addons" | "affiliates"
  >("products");
  const [tab, setTab] = React.useState<OrderTriageTab>("all");
  const [query, setQuery] = React.useState("");
  const [methodFilter, setMethodFilter] = React.useState<"all" | PaymentMethod>("all");
  const [orderTypeFilter, setOrderTypeFilter] = React.useState<"all" | OrderType>("all");
  const [productFilter, setProductFilter] = React.useState<"all" | string>("all");
  const [platformFilter, setPlatformFilter] = React.useState<"all" | BrokerPlatform>("all");
  const [dateRangeFilter, setDateRangeFilter] = React.useState<OrderDateRange>("all");
  const [traderScopeId, setTraderScopeId] = React.useState<string | null>(null);
  const [sortBy, setSortBy] = React.useState<OrderSortKey>("newest");

  // Drawers
  const [inspectedOrderId, setInspectedOrderId] = React.useState<string | null>(null);
  const [manualOpen, setManualOpen] = React.useState(false);
  const [bulkMode, setBulkMode] = React.useState<"provision" | "recovery" | null>(
    null,
  );

  const inspectedOrder = React.useMemo(
    () => orders.find((o) => o.id === inspectedOrderId) ?? null,
    [orders, inspectedOrderId],
  );

  const filteredOrders = React.useMemo(
    () =>
      filterAndSortOrders(orders, {
        tab,
        query,
        method: methodFilter,
        orderType: orderTypeFilter,
        product: productFilter,
        platform: platformFilter,
        dateRange: dateRangeFilter,
        traderId: traderScopeId,
        sortBy,
      }),
    [
      orders,
      tab,
      query,
      methodFilter,
      orderTypeFilter,
      productFilter,
      platformFilter,
      dateRangeFilter,
      traderScopeId,
      sortBy,
    ],
  );

  const filteredIds = React.useMemo(
    () => filteredOrders.map((o) => o.id),
    [filteredOrders],
  );
  const selection = useRowSelection("trading-orders", filteredIds);
  const selectedOrders = React.useMemo(
    () => filteredOrders.filter((o) => selection.isSelected(o.id)),
    [filteredOrders, selection],
  );

  const { views, saveView, deleteView } = useSavedViews(
    "trading-orders",
    runtime.user?.id ?? "anon",
  );

  const currentFilterMap = React.useMemo<Record<string, string>>(
    () => ({
      tab,
      method: methodFilter,
      orderType: orderTypeFilter,
      product: productFilter,
      platform: platformFilter,
      dateRange: dateRangeFilter,
      sortBy,
      query,
    }),
    [tab, methodFilter, orderTypeFilter, productFilter, platformFilter, dateRangeFilter, sortBy, query],
  );

  const applySavedView = (filters: Record<string, string>) => {
    setTab((filters.tab as OrderTriageTab) || "all");
    setMethodFilter((filters.method as "all" | PaymentMethod) || "all");
    setOrderTypeFilter((filters.orderType as "all" | OrderType) || "all");
    setProductFilter(filters.product || "all");
    setPlatformFilter((filters.platform as "all" | BrokerPlatform) || "all");
    setDateRangeFilter((filters.dateRange as OrderDateRange) || "all");
    setSortBy((filters.sortBy as OrderSortKey) || "newest");
    setQuery(filters.query || "");
    setViewMode("orders");
  };

  const resetFilters = () => {
    setTab("all");
    setQuery("");
    setMethodFilter("all");
    setOrderTypeFilter("all");
    setProductFilter("all");
    setPlatformFilter("all");
    setDateRangeFilter("all");
    setTraderScopeId(null);
    setSortBy("newest");
  };

  const scopedTraderName = React.useMemo(
    () =>
      traderScopeId
        ? orders.find((o) => o.traderId === traderScopeId)?.traderName ?? traderScopeId
        : null,
    [orders, traderScopeId],
  );

  const handleExportCsv = (rowsToExport: readonly OrderRow[], label: string) => {
    exportToCsv(
      [...rowsToExport],
      [
        { key: "id", header: "Order ID", value: (o) => o.id },
        { key: "createdAt", header: "Date (UTC)", value: (o) => o.createdAt },
        { key: "traderName", header: "Trader", value: (o) => o.traderName },
        { key: "traderEmail", header: "Email", value: (o) => o.traderEmail },
        { key: "product", header: "Product", value: (o) => o.product },
        { key: "orderType", header: "Order Type", value: (o) => o.orderType },
        { key: "platform", header: "Platform", value: (o) => o.platform },
        { key: "grossAmount", header: "Gross USD", value: (o) => o.grossAmount },
        { key: "discountAmount", header: "Discount USD", value: (o) => o.discountAmount },
        { key: "couponCode", header: "Coupon", value: (o) => o.couponCode ?? "" },
        { key: "amount", header: "Net Paid USD", value: (o) => o.amount },
        { key: "pspFeeUsd", header: "PSP Fee USD", value: (o) => o.pspFeeUsd },
        { key: "affiliateCommissionUsd", header: "Affiliate USD", value: (o) => o.affiliateCommissionUsd },
        { key: "netMarginUsd", header: "Net Margin USD", value: (o) => o.netMarginUsd },
        { key: "method", header: "Method", value: (o) => o.method },
        { key: "paymentProvider", header: "Provider", value: (o) => o.paymentProvider },
        { key: "status", header: "Status", value: (o) => o.status },
        { key: "provisionedLogin", header: "Broker Login", value: (o) => o.provisionedLogin ?? "" },
        { key: "tradesExecuted", header: "Trades Executed", value: (o) => o.tradesExecuted },
        { key: "txid", header: "TXID", value: (o) => o.txid },
        { key: "invoiceNumber", header: "Invoice #", value: (o) => o.invoiceNumber },
        { key: "taxRatePct", header: "Tax %", value: (o) => o.taxRatePct },
        { key: "taxAmountUsd", header: "Tax USD", value: (o) => o.taxAmountUsd },
        { key: "settlementCurrency", header: "Settlement CCY", value: (o) => o.settlementCurrency },
        { key: "settlementAmount", header: "Settlement Amount", value: (o) => o.settlementAmount },
        { key: "fxRateToUsd", header: "FX Rate to USD", value: (o) => o.fxRateToUsd },
        { key: "feeRefundStatus", header: "Fee Refund Status", value: (o) => o.feeRefundStatus },
        { key: "complianceHold", header: "Compliance Hold", value: (o) => (o.complianceHold?.active ? "ACTIVE" : "") },
        { key: "refundVoucherCode", header: "Store Credit Voucher", value: (o) => o.refund?.voucherCode ?? "" },
      ],
      `orders-${label}-${Date.now()}.csv`,
    );
    recordAudit({
      action: "orders.export_csv",
      entity: "order",
      entityId: `${rowsToExport.length}-rows`,
      module: "trading",
      severity: "info",
      summary: `Exported ${rowsToExport.length} challenge orders (${label}) to CSV.`,
    });
    toast({
      title: "Orders ledger exported",
      description: `Downloaded ${rowsToExport.length} row(s) to CSV.`,
    });
  };

  const triageTabs: Array<{
    id: OrderTriageTab;
    label: string;
    count: number;
    tone?: "warn" | "danger";
  }> = [
    { id: "all", label: "All Orders", count: metrics.totalOrders },
    {
      id: "unprovisioned",
      label: "Unprovisioned",
      count: metrics.unprovisionedPaidCount,
      tone: metrics.unprovisionedPaidCount > 0 ? "warn" : undefined,
    },
    { id: "pending", label: "Pending", count: metrics.pendingCount },
    {
      id: "disputed",
      label: "Disputed",
      count: metrics.disputedCount,
      tone: metrics.disputedCount > 0 ? "danger" : undefined,
    },
    { id: "failed", label: "Failed", count: metrics.failedCount },
    { id: "refunded", label: "Refunded", count: metrics.refundedCount },
    {
      id: "risk",
      label: "Risk / Coupon",
      count: metrics.riskFlaggedCount,
      tone: metrics.riskFlaggedCount > 0 ? "warn" : undefined,
    },
  ];

  const allSelected = selection.isAllSelected(filteredIds);

  return (
    <div className="space-y-4 pb-8">
      <StitchPageHeader
        icon="payments"
        title="Orders"
        subtitle="Challenge purchases, payment settlement, chargeback representment, and broker provisioning."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StitchButton
              variant="outline"
              className="whitespace-nowrap shrink-0 hover:text-foreground"
              onClick={() => setShowBreakdown((v) => !v)}
            >
              {showBreakdown ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              Commercial Insights
            </StitchButton>
            {canExport ? (
              <StitchButton
                variant="outline"
                className="whitespace-nowrap shrink-0 hover:text-foreground"
                onClick={() => handleExportCsv(filteredOrders, tab)}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </StitchButton>
            ) : null}
            {canManageOrders ? (
              <StitchButton
                variant="primary"
                className="whitespace-nowrap shrink-0"
                onClick={() => setManualOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Create Manual Order
              </StitchButton>
            ) : null}
          </div>
        }
      />

      {/* 4-Card Executive Commercial & Risk KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StitchKpi
          label="Net Paid Revenue"
          value={formatCompactCurrencyValue(metrics.netPaidRevenueUsd, currency)}
          delta={`${metrics.netMarginPct}% margin`}
          tone="positive"
          hint={`AOV ${formatCurrencyValue(metrics.avgOrderValueUsd, currency)} · VAT ${formatCompactCurrencyValue(metrics.totalTaxCollectedUsd, currency)} · -${formatCompactCurrencyValue(metrics.discountTotalUsd, currency)} promo`}
        />
        <StitchKpi
          label="Fulfillment Queue"
          value={String(metrics.unprovisionedPaidCount)}
          delta={`${metrics.slaBreachCount} SLA >15m`}
          tone={metrics.unprovisionedPaidCount > 0 ? "warning" : "positive"}
          hint={`${metrics.pendingCount} pending · ${metrics.complianceHoldCount} compliance hold(s) · ${metrics.eligibleFeeCreditsCount} payout fee credits`}
        />
        <StitchKpi
          label="Chargeback Ratio"
          value={`${metrics.chargebackRatioPct.toFixed(2)}%`}
          delta={`${metrics.openDisputesCount} open`}
          tone={metrics.chargebackRatioPct >= 1.0 ? "negative" : "info"}
          hint={`1.00% acquirer cap · ${formatCompactCurrencyValue(metrics.disputedVolumeUsd, currency)} disputed`}
        />
        <StitchKpi
          label="Refunds & Failed"
          value={formatCompactCurrencyValue(metrics.refundedVolumeUsd, currency)}
          delta={`${metrics.failedCount} failed`}
          tone={metrics.failedCount > 0 ? "warning" : "default"}
          hint={`${metrics.refundedCount} ref · ${metrics.duplicateChargeCount} dup · ${formatCompactCurrencyValue(metrics.storeCreditRefundedUsd, currency)} credit retained`}
        />
      </div>

      {/* Collapsible Commercial Insights Panel (Products, PSPs, Coupons, Add-ons + Connected Desks) */}
      {showBreakdown ? (
        <StitchCard className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border/70 bg-muted/30 p-0.5">
              {(
                [
                  { id: "products", label: "Product Margin" },
                  { id: "psp", label: "PSP Approval" },
                  { id: "coupons", label: `Coupons (${couponPerf.length})` },
                  { id: "addons", label: "Add-on Attach Rate" },
                  { id: "affiliates", label: `Affiliates (${affiliatePerf.length})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBreakdownTab(item.id)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap",
                    breakdownTab === item.id
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 text-xs">
              {productFilter !== "all" ? (
                <button
                  type="button"
                  onClick={() => setProductFilter("all")}
                  className="font-medium text-primary hover:underline"
                >
                  Clear product scope
                </button>
              ) : null}
              {methodFilter !== "all" ? (
                <button
                  type="button"
                  onClick={() => setMethodFilter("all")}
                  className="font-medium text-primary hover:underline"
                >
                  Clear rail scope
                </button>
              ) : null}
            </div>
          </div>

          {breakdownTab === "products" ? (
            <div className="divide-y divide-border/60">
              {productPerf.slice(0, 8).map((p) => {
                const active = productFilter === p.product;
                return (
                  <button
                    key={p.product}
                    type="button"
                    onClick={() => {
                      setProductFilter(active ? "all" : p.product);
                      setViewMode("orders");
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 py-2 text-left text-xs transition-colors hover:bg-muted/40 px-2 rounded-md",
                      active && "bg-primary/10",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">
                        {p.product}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {p.orderType} · {p.paidOrders}/{p.totalOrders} paid
                        {p.disputedOrders > 0 ? ` · ${p.disputedOrders} disputed` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="font-semibold text-foreground">
                        {formatCurrencyValue(p.netRevenueUsd, currency)}
                      </div>
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                        Margin {formatCurrencyValue(p.netMarginUsd, currency)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}

          {breakdownTab === "psp" ? (
            <div className="divide-y divide-border/60">
              {pspPerf.map((rail) => {
                const active = methodFilter === rail.method;
                return (
                  <button
                    key={rail.method}
                    type="button"
                    onClick={() => {
                      setMethodFilter(active ? "all" : rail.method);
                      setViewMode("orders");
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 py-2.5 text-left text-xs transition-colors hover:bg-muted/40 px-2 rounded-md",
                      active && "bg-primary/10",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">
                        {rail.method} ·{" "}
                        <span className="text-muted-foreground">{rail.provider}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                        {rail.approvalRatePct}% auth · {rail.paidCount} paid ·{" "}
                        {rail.failedCount} failed
                        {rail.disputedCount > 0 ? ` · ${rail.disputedCount} CB` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="font-semibold text-foreground">
                        {formatCompactCurrencyValue(rail.settledVolumeUsd, currency)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Fees -{formatCurrencyValue(rail.pspFeesUsd, currency)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}

          {breakdownTab === "coupons" ? (
            <div className="divide-y divide-border/60">
              {couponPerf.length === 0 ? (
                <p className="py-3 text-xs text-muted-foreground">
                  No coupon redemptions found in the current order book.
                </p>
              ) : (
                couponPerf.map((c) => (
                  <div
                    key={c.code}
                    className="flex items-center justify-between gap-3 px-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-foreground">
                          {c.code}
                        </span>
                        {c.abuseFlaggedCount > 0 ? (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                            {c.abuseFlaggedCount} abuse flag(s)
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {c.paidOrders}/{c.redemptions} paid · avg {c.avgDiscountPct}% off
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="font-semibold text-foreground">
                        {formatCurrencyValue(c.netRevenueUsd, currency)}
                      </div>
                      <div className="text-[11px] text-amber-600 dark:text-amber-400">
                        Discount -{formatCurrencyValue(c.totalDiscountUsd, currency)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {breakdownTab === "addons" ? (
            <div className="divide-y divide-border/60">
              {addonPerf.map((a) => (
                <div
                  key={a.addon}
                  className="flex items-center justify-between gap-3 px-2 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-foreground">{a.addon}</div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {a.ordersAttached} paid challenge(s) attached · {a.attachRatePct}% attach rate
                    </div>
                  </div>
                  <div className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    +{formatCurrencyValue(a.estimatedAddonRevenueUsd, currency)}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {breakdownTab === "affiliates" ? (
            <div className="divide-y divide-border/60">
              {affiliatePerf.length === 0 ? (
                <p className="py-3 text-xs text-muted-foreground">
                  No affiliate-attributed orders in the current ledger.
                </p>
              ) : (
                affiliatePerf.map((aff) => (
                  <div
                    key={aff.partner}
                    className="flex items-center justify-between gap-3 px-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{aff.partner}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {aff.code}
                        </span>
                        {aff.chargebackRatePct > 2 ? (
                          <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                            {aff.chargebackRatePct}% CB rate
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {aff.paidOrders}/{aff.attributedOrders} paid · {aff.disputedOrders} CB ·{" "}
                        {aff.refundedOrders} ref
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="font-semibold text-foreground">
                        {formatCurrencyValue(aff.grossVolumeUsd, currency)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Comm {formatCurrencyValue(aff.activeCommissionUsd, currency)}
                        {aff.clawedBackOrHeldUsd > 0 ? (
                          <span className="text-amber-600 dark:text-amber-400">
                            {" "}
                            · Held/Claw {formatCurrencyValue(aff.clawedBackOrHeldUsd, currency)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {/* Connected Commerce & Challenge Desks */}
          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Connected Desks:
            </span>
            {[
              { id: "abandoned-checkouts", label: "Abandoned Checkouts" },
              { id: "checkout-webhook-log", label: "Checkout Webhooks" },
              { id: "challenge-commercial-policy", label: "Commercial Policy" },
              { id: "affiliate-coupons", label: "Affiliate Coupons" },
              { id: "accounting-invoices", label: "Tax Invoices" },
              { id: "provisioning-queue", label: "Provisioning Queue" },
            ].map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => navigate(link.id)}
                className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/20 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors whitespace-nowrap"
              >
                {link.label}
                <ExternalLink className="h-2.5 w-2.5 text-muted-foreground" />
              </button>
            ))}
          </div>
        </StitchCard>
      ) : null}

      {/* Main Orders Ledger Card */}
      <StitchCard className="p-0 overflow-hidden">
        {/* Top Triage Tabs + View Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
          <div
            role="tablist"
            aria-label="Order triage queues"
            className="flex flex-wrap items-center gap-1"
          >
            {triageTabs.map((t) => {
              const active = viewMode === "orders" && tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTab(t.id);
                    setViewMode("orders");
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  <span>{t.label}</span>
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      active
                        ? "text-primary-foreground/85"
                        : t.tone === "danger"
                          ? "text-destructive font-semibold"
                          : t.tone === "warn"
                            ? "text-amber-600 dark:text-amber-400 font-semibold"
                            : "text-muted-foreground",
                    )}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Orders vs By Trader toggle */}
          <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("orders")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors",
                viewMode === "orders"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              Orders
            </button>
            <button
              type="button"
              onClick={() => setViewMode("traders")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors",
                viewMode === "traders"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Users className="h-3.5 w-3.5" />
              By Trader
            </button>
          </div>
        </div>

        {/* Search, Filter & Saved Views Toolbar */}
        {viewMode === "orders" ? (
          <div className="space-y-2 border-b border-border/60 bg-muted/15 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                aria-label="Search orders by ID, trader, TXID, coupon, login, or product"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search order ID, trader, TXID, coupon, login…"
                className="h-8 min-w-[220px] flex-1 rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none ring-1 ring-border/70 focus:ring-primary"
              />
              <NativeSelect
                ariaLabel="Filter by payment method"
                value={methodFilter}
                onChange={(v) => setMethodFilter(v as "all" | PaymentMethod)}
                options={[
                  { value: "all", label: "All rails" },
                  { value: "Card", label: "Card (Stripe)" },
                  { value: "Crypto", label: "Crypto (USDC)" },
                  { value: "Bank Wire", label: "Bank Wire" },
                  { value: "Apple Pay", label: "Apple Pay" },
                ]}
              />
              <NativeSelect
                ariaLabel="Filter by order type"
                value={orderTypeFilter}
                onChange={(v) => setOrderTypeFilter(v as "all" | OrderType)}
                options={[
                  { value: "all", label: "All types" },
                  { value: "Challenge Purchase", label: "Challenge" },
                  { value: "Account Reset", label: "Reset" },
                  { value: "Activation Fee", label: "Activation" },
                  { value: "Add-on", label: "Add-on" },
                  { value: "Bundle", label: "Bundle" },
                  { value: "Free Retry", label: "Free Retry" },
                  { value: "Upgrade Delta", label: "Upgrade Delta" },
                ]}
              />
              <NativeSelect
                ariaLabel="Filter by broker platform"
                value={platformFilter}
                onChange={(v) => setPlatformFilter(v as "all" | BrokerPlatform)}
                options={[
                  { value: "all", label: "All platforms" },
                  { value: "MT5", label: "MT5" },
                  { value: "DXTrade", label: "DXTrade" },
                  { value: "cTrader", label: "cTrader" },
                ]}
              />
              <NativeSelect
                ariaLabel="Filter by date range"
                value={dateRangeFilter}
                onChange={(v) => setDateRangeFilter(v as OrderDateRange)}
                options={[
                  { value: "all", label: "All time" },
                  { value: "24h", label: "Last 24h" },
                  { value: "7d", label: "Last 7d" },
                  { value: "30d", label: "Last 30d" },
                ]}
              />
              <NativeSelect
                ariaLabel="Filter by challenge product"
                value={productFilter}
                onChange={setProductFilter}
                options={[
                  { value: "all", label: "All products" },
                  ...CHALLENGE_CATALOG.map((c) => ({
                    value: c.product,
                    label: c.product,
                  })),
                ]}
              />
              <NativeSelect
                ariaLabel="Sort orders"
                value={sortBy}
                onChange={(v) => setSortBy(v as OrderSortKey)}
                options={[
                  { value: "newest", label: "Newest first" },
                  { value: "risk-first", label: "Risk priority" },
                  { value: "amount-desc", label: "Highest amount" },
                  { value: "margin-desc", label: "Highest margin" },
                ]}
              />
              {scopedTraderName ? (
                <button
                  type="button"
                  onClick={() => setTraderScopeId(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary whitespace-nowrap shrink-0"
                >
                  Trader: {scopedTraderName} ×
                </button>
              ) : null}
            </div>

            <SavedViewsBar
              views={views}
              currentFilters={currentFilterMap}
              onApply={(v) => applySavedView(v.filters)}
              onSave={(name, filters) => saveView(name, filters)}
              onDelete={deleteView}
            />
          </div>
        ) : null}

        {/* Bulk Actions Bar */}
        {viewMode === "orders" && selection.count > 0 ? (
          <div className="border-b border-border/60 px-4 py-2">
            <BulkActionsBar
              count={selection.count}
              total={filteredOrders.length}
              onClear={selection.clear}
            >
              {canManageOrders ? (
                <StitchButton
                  variant="primary"
                  className="whitespace-nowrap shrink-0"
                  onClick={() => setBulkMode("provision")}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Provision Selected
                </StitchButton>
              ) : null}
              {canNotifyTrader ? (
                <StitchButton
                  variant="surface"
                  className="whitespace-nowrap shrink-0"
                  onClick={() => setBulkMode("recovery")}
                >
                  <Send className="h-3.5 w-3.5" />
                  Send Recovery Links
                </StitchButton>
              ) : null}
              {canExport ? (
                <StitchButton
                  variant="surface"
                  className="whitespace-nowrap shrink-0"
                  onClick={() => handleExportCsv(selectedOrders, "selected")}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Selected
                </StitchButton>
              ) : null}
            </BulkActionsBar>
          </div>
        ) : null}

        {/* Main Content: Orders Blotter OR By-Trader Rollup */}
        {viewMode === "orders" ? (
          <StitchTable<OrderRow>
            keyOf={(r) => r.id}
            rows={filteredOrders}
            onRowClick={(r) => setInspectedOrderId(r.id)}
            emptyState={
              <StitchEmpty
                title="No orders match the active filters"
                body="Reset filters or switch tabs to view all challenge purchases."
                action={
                  <StitchButton variant="surface" onClick={resetFilters}>
                    Reset Filters
                  </StitchButton>
                }
              />
            }
            columns={[
              {
                header: (
                  <Checkbox
                    aria-label="Select all visible orders"
                    checked={allSelected}
                    onCheckedChange={() => selection.toggleAll(filteredIds)}
                  />
                ),
                className: "w-9",
                cell: (r) => (
                  <div onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select order ${r.id}`}
                      checked={selection.isSelected(r.id)}
                      onCheckedChange={() => selection.toggle(r.id)}
                    />
                  </div>
                ),
              },
              {
                header: "Order",
                cell: (r) => (
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 font-mono text-xs font-semibold text-foreground whitespace-nowrap">
                      {r.id}
                      {r.isManualOrder ? (
                        <span className="text-[10px] font-sans font-semibold uppercase tracking-wide text-primary">
                          Man
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                      {formatShortDate(r.createdAt)} · {formatShortTime(r.createdAt)}
                    </div>
                  </div>
                ),
              },
              {
                header: "Trader",
                cell: (r) => (
                  <div className="min-w-0 max-w-[128px]">
                    <div className="truncate text-xs font-medium text-foreground">
                      {r.traderName}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {r.traderEmail}
                    </div>
                  </div>
                ),
              },
              {
                header: "Challenge",
                cell: (r) => (
                  <div className="min-w-0 max-w-[144px]">
                    <div className="truncate text-xs font-medium text-foreground">
                      {r.product}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {r.platform}
                      {r.couponCode ? ` · ${r.couponCode}` : ` · ${r.orderType.split(" ")[0]}`}
                    </div>
                  </div>
                ),
              },
              {
                header: "Net / Margin",
                numeric: true,
                cell: (r) => (
                  <div className="font-mono text-xs tabular-nums whitespace-nowrap">
                    <div className="font-semibold text-foreground">
                      {formatCurrencyValue(r.amount, currency)}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {r.status === "paid"
                        ? `Net ${formatCurrencyValue(r.netMarginUsd, currency)}`
                        : r.discountAmount > 0
                          ? `-${formatCurrencyValue(r.discountAmount, currency)}`
                          : r.method}
                    </div>
                  </div>
                ),
              },
              {
                header: "Payment",
                cell: (r) => (
                  <div className="min-w-0 max-w-[112px]">
                    <div className="truncate text-xs font-medium text-foreground">
                      {r.method}
                    </div>
                    <div className="truncate font-mono text-[11px] text-muted-foreground">
                      {r.txid}
                    </div>
                  </div>
                ),
              },
              {
                header: "Fulfillment",
                cell: (r) => (
                  <div className="whitespace-nowrap text-xs">
                    {r.complianceHold?.active ? (
                      <>
                        <div className="font-semibold text-destructive">
                          Compliance Hold
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Provisioning paused
                        </div>
                      </>
                    ) : r.provisioned && r.provisionedLogin ? (
                      <>
                        <div className="font-mono font-medium text-foreground">
                          {r.provisionedLogin}
                        </div>
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          {r.tradesExecuted} trade{r.tradesExecuted === 1 ? "" : "s"}
                          {r.feeRefundStatus === "credited" ? " · Fee Cr." : ""}
                        </div>
                      </>
                    ) : r.status === "paid" ? (
                      <>
                        <span className="font-medium text-amber-600 dark:text-amber-400">
                          Needs Login
                        </span>
                        {r.unprovisionedAgeMinutes > 15 ? (
                          <div className="text-[10px] font-semibold text-destructive">
                            SLA &gt;15m ({r.unprovisionedAgeMinutes}m)
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground">
                        {r.refund?.method === "store-credit"
                          ? r.refund.voucherCode ?? "Store Credit"
                          : "—"}
                      </span>
                    )}
                  </div>
                ),
              },
              {
                header: "Status / Risk",
                cell: (r) => {
                  const topSignal = r.signals[0];
                  return (
                    <div className="min-w-0 max-w-[132px]">
                      <div
                        className={cn(
                          "flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap",
                          orderStatusToneClass(r.status),
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full shrink-0",
                            r.status === "paid"
                              ? "bg-emerald-500"
                              : r.status === "disputed" || r.status === "failed"
                                ? "bg-destructive"
                                : r.status === "cancelled"
                                  ? "bg-muted-foreground"
                                  : "bg-amber-500",
                          )}
                        />
                        {orderStatusLabel(r.status)}
                        {r.dispute?.stage === "evidence-submitted" ? (
                          <span className="text-[10px] font-normal text-muted-foreground">
                            (Filed)
                          </span>
                        ) : null}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {topSignal
                          ? topSignal.label
                          : r.dispute
                            ? r.dispute.reasonCode
                            : r.affiliatePartner
                              ? `Aff: ${r.affiliatePartner}`
                              : "Clean checkout"}
                      </div>
                    </div>
                  );
                },
              },
              {
                header: "",
                className: "w-[82px]",
                cell: (r) => (
                  <div
                    className="flex items-center justify-end gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setInspectedOrderId(r.id)}
                      className="rounded-md border border-border/70 bg-card px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted whitespace-nowrap shrink-0"
                    >
                      Inspect
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`More actions for ${r.id}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground shrink-0"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuLabel className="font-mono text-[11px]">
                          {r.id}
                        </DropdownMenuLabel>
                        <DropdownMenuItem
                          onClick={() =>
                            navigate(`order-detail?id=${encodeURIComponent(r.id)}`)
                          }
                        >
                          <ExternalLink className="mr-2 h-3.5 w-3.5" />
                          Open Full Record
                        </DropdownMenuItem>
                        {canManageOrders &&
                        r.status === "paid" &&
                        !r.provisioned &&
                        !r.complianceHold?.active ? (
                          <DropdownMenuItem
                            onClick={() => {
                              const login = provisionOrderAccount({
                                order: r,
                                actor: operatorName,
                              });
                              toast({
                                title: "Account provisioned",
                                description: `Assigned ${login} for ${r.traderName}.`,
                              });
                            }}
                          >
                            <UserPlus className="mr-2 h-3.5 w-3.5" />
                            Quick Provision Login
                          </DropdownMenuItem>
                        ) : null}
                        {canManageOrders && r.complianceHold?.active ? (
                          <DropdownMenuItem
                            onClick={() => setInspectedOrderId(r.id)}
                          >
                            <ExternalLink className="mr-2 h-3.5 w-3.5" />
                            Review Compliance Hold
                          </DropdownMenuItem>
                        ) : null}
                        {canManageOrders &&
                        (r.status === "pending" ||
                          (r.status === "paid" && !r.provisioned && !r.complianceHold?.active)) ? (
                          <DropdownMenuItem
                            onClick={() => {
                              const res = replayOrderWebhook({
                                order: r,
                                actor: operatorName,
                              });
                              toast({
                                title: res.transitionedToPaid
                                  ? "Webhook confirmed Paid"
                                  : "PSP webhook re-synced",
                                description: res.message,
                              });
                            }}
                          >
                            <ExternalLink className="mr-2 h-3.5 w-3.5" />
                            Replay PSP Webhook
                          </DropdownMenuItem>
                        ) : null}
                        {canNotifyTrader &&
                        (r.status === "failed" || r.status === "pending") ? (
                          <DropdownMenuItem
                            onClick={() => {
                              sendPaymentRecoveryLink({
                                order: r,
                                actor: operatorName,
                              });
                              toast({
                                title: "Recovery link sent",
                                description: `Sent checkout link to ${r.traderEmail}.`,
                              });
                            }}
                          >
                            <Send className="mr-2 h-3.5 w-3.5" />
                            Send Recovery Link
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuSeparator />
                        {canExport ? (
                          <>
                            <DropdownMenuItem
                              onClick={() => downloadOrderTaxInvoice(r)}
                            >
                              <Download className="mr-2 h-3.5 w-3.5" />
                              Tax Invoice (HTML)
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => downloadOrderReceipt(r, currency)}
                            >
                              <Download className="mr-2 h-3.5 w-3.5" />
                              Download Receipt
                            </DropdownMenuItem>
                          </>
                        ) : null}
                        {canExport && r.status === "disputed" ? (
                          <DropdownMenuItem
                            onClick={() => downloadChargebackEvidence(r)}
                          >
                            <Download className="mr-2 h-3.5 w-3.5" />
                            Representment Evidence
                          </DropdownMenuItem>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ),
              },
            ]}
          />
        ) : (
          /* By-Trader Purchase Rollup View */
          <StitchTable<TraderPurchaseSummary>
            keyOf={(t) => t.traderId}
            rows={traderSummaries}
            emptyState={
              <StitchEmpty
                title="No trader purchase records"
                body="Challenge orders grouped by participant will appear here."
              />
            }
            columns={[
              {
                header: "Trader",
                cell: (t) => (
                  <div>
                    <div className="text-xs font-medium text-foreground">
                      {t.traderName}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {t.traderEmail}
                    </div>
                  </div>
                ),
              },
              {
                header: "Orders",
                numeric: true,
                cell: (t) => (
                  <div className="font-mono text-xs tabular-nums">
                    <span className="font-semibold text-foreground">{t.paidCount}</span>
                    <span className="text-muted-foreground"> / {t.orderCount}</span>
                  </div>
                ),
              },
              {
                header: "Total Net Spend",
                numeric: true,
                cell: (t) => (
                  <div className="font-mono text-xs font-semibold tabular-nums text-foreground">
                    {formatCurrencyValue(t.totalNetSpendUsd, currency)}
                  </div>
                ),
              },
              {
                header: "Net Margin",
                numeric: true,
                cell: (t) => (
                  <div className="font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatCurrencyValue(t.netMarginUsd, currency)}
                  </div>
                ),
              },
              {
                header: "Active Allocation",
                numeric: true,
                cell: (t) => (
                  <div className="font-mono text-xs tabular-nums whitespace-nowrap">
                    <span
                      className={cn(
                        "font-semibold",
                        t.activeAllocationUsd > t.maxAllocationCapUsd
                          ? "text-destructive"
                          : "text-foreground",
                      )}
                    >
                      ${t.activeAllocationUsd.toLocaleString()}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {" "}
                      / ${t.maxAllocationCapUsd.toLocaleString()}
                    </span>
                  </div>
                ),
              },
              {
                header: "Disputes / Refunds",
                cell: (t) => (
                  <div className="text-xs tabular-nums text-muted-foreground">
                    {t.disputedCount > 0 ? (
                      <span className="font-semibold text-destructive">
                        {t.disputedCount} CB
                      </span>
                    ) : (
                      "0 CB"
                    )}
                    {" · "}
                    {t.refundedCount} ref · {t.couponUses} promo
                  </div>
                ),
              },
              {
                header: "Risk Tier",
                cell: (t) => (
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      t.riskTier === "High"
                        ? "text-destructive"
                        : t.riskTier === "Watch"
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-emerald-600 dark:text-emerald-400",
                    )}
                  >
                    {t.riskTier}
                  </span>
                ),
              },
              {
                header: "",
                className: "w-[120px]",
                cell: (t) => (
                  <div className="flex justify-end">
                    <StitchButton
                      variant="surface"
                      className="whitespace-nowrap shrink-0"
                      onClick={() => {
                        setTraderScopeId(t.traderId);
                        setTab("all");
                        setViewMode("orders");
                      }}
                    >
                      View Orders
                    </StitchButton>
                  </div>
                ),
              },
            ]}
          />
        )}
      </StitchCard>

      {/* Drawers */}
      <OrderCommandDrawer
        order={inspectedOrder}
        open={Boolean(inspectedOrder)}
        onOpenChange={(open) => {
          if (!open) setInspectedOrderId(null);
        }}
        tenantId={tid}
        currency={currency}
        operatorName={operatorName}
        canManageOrders={canManageOrders}
        canNotifyTrader={canNotifyTrader}
        canExport={canExport}
        onNavigate={(target) => navigate(target)}
      />

      <CreateManualOrderSheet
        open={manualOpen}
        onOpenChange={setManualOpen}
        tenantId={tid}
        traders={traders}
        orders={orders}
        currency={currency}
        operatorName={operatorName}
        onCreated={(orderId) => {
          setTab("all");
          setViewMode("orders");
          setInspectedOrderId(orderId);
        }}
      />

      <BulkOrderActionSheet
        mode={bulkMode}
        orders={selectedOrders}
        open={bulkMode !== null}
        onOpenChange={(open) => {
          if (!open) setBulkMode(null);
        }}
        operatorName={operatorName}
        onCompleted={() => selection.clear()}
      />
    </div>
  );
}
