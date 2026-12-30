"use client";

/**
 * Order Detail (`?view=order-detail`) — 100% synchronized with `orders-desk-logic`
 * and `orders-ops-store`.
 *
 * Fixes the prior disconnected random-data generator, removes the destructive
 * fake "Delete" button on financial orders, corrects the breadcrumb back-route
 * to `"orders"`, and exposes live financial waterfall, broker provisioning,
 * refund eligibility guardrails, chargeback representment evidence export,
 * and immutable order audit trail.
 */

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Wrench,
} from "lucide-react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import {
  StitchButton,
  StitchCard,
  StitchEmpty,
  StitchKpi,
  StitchPageHeader,
} from "@/components/stitch/stitch";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { buildEnrichedOrders } from "@/modules/trading/orders-desk-logic";
import {
  getOrdersOpsSnapshot,
  provisionOrderAccount,
  releaseOrderComplianceHold,
  resendOrderCredentials,
  sendPaymentRecoveryLink,
  submitChargebackRepresentment,
  useOrdersOpsVersion,
} from "@/modules/trading/orders-ops-store";
import {
  OrderCommandDrawer,
  downloadChargebackEvidence,
  downloadOrderReceipt,
  downloadOrderTaxInvoice,
  orderStatusLabel,
  orderStatusToneClass,
} from "@/modules/trading/components/order-ops-drawers";

function formatUtc(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

export function OrderDetailPage({ id }: { id?: string } = {}) {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "Billing Desk";
  const caps = getTradingRoleCapabilities(runtime.user);
  const canManageOrders = caps.canWriteAccounts;
  const canNotifyTrader = caps.canNotifyTraderFromPosition;
  const canExport = caps.canExportAccounts;

  const opsVersion = useOrdersOpsVersion();

  const [queryId, setQueryId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    setQueryId(params.get("id"));
  }, []);

  const traders = React.useMemo(() => getTenantTraders(tid), [tid]);
  const orders = React.useMemo(() => {
    void opsVersion;
    return buildEnrichedOrders(tid, traders, getOrdersOpsSnapshot());
  }, [tid, traders, opsVersion]);

  const requestedId = id ?? queryId;
  const order = React.useMemo(() => {
    if (requestedId) {
      const exact = orders.find((o) => o.id === requestedId);
      if (exact) return exact;
    }
    return orders[0] ?? null;
  }, [orders, requestedId]);

  const [commandOpen, setCommandOpen] = React.useState(false);

  if (!order) {
    return (
      <div className="space-y-4 pb-8">
        <StitchPageHeader
          icon="receipt_long"
          title="Order Record"
          subtitle="Challenge purchase settlement & fulfillment audit."
          actions={
            <StitchButton variant="surface" onClick={() => navigate("orders")}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Orders
            </StitchButton>
          }
        />
        <StitchCard className="p-8">
          <StitchEmpty
            title="Order not found"
            body="Return to the Orders ledger to select a challenge purchase."
            action={
              <StitchButton variant="primary" onClick={() => navigate("orders")}>
                Open Orders Ledger
              </StitchButton>
            }
          />
        </StitchCard>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      <StitchPageHeader
        icon="receipt_long"
        title={`${order.id} · ${order.product}`}
        subtitle={`${order.traderName} (${order.traderEmail}) · ${order.orderType} · ${orderStatusLabel(order.status)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StitchButton
              variant="surface"
              className="whitespace-nowrap shrink-0"
              onClick={() => navigate("orders")}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Orders
            </StitchButton>
            {canExport ? (
              <>
                <StitchButton
                  variant="surface"
                  className="whitespace-nowrap shrink-0"
                  onClick={() => downloadOrderTaxInvoice(order)}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Tax Invoice (HTML)
                </StitchButton>
                <StitchButton
                  variant="surface"
                  className="whitespace-nowrap shrink-0"
                  onClick={() => downloadOrderReceipt(order, currency)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Receipt
                </StitchButton>
              </>
            ) : null}
            {canExport && order.status === "disputed" ? (
              <StitchButton
                variant="surface"
                className="whitespace-nowrap shrink-0"
                onClick={() => downloadChargebackEvidence(order)}
              >
                <FileText className="h-3.5 w-3.5" />
                Evidence Bundle
              </StitchButton>
            ) : null}
            <StitchButton
              variant="primary"
              className="whitespace-nowrap shrink-0"
              onClick={() => setCommandOpen(true)}
            >
              <Wrench className="h-3.5 w-3.5" />
              Order Actions
            </StitchButton>
          </div>
        }
      />

      {/* 4-Card Commercial & Fulfillment Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StitchKpi
          label="Net Paid"
          value={formatCurrencyValue(order.amount, currency)}
          delta={orderStatusLabel(order.status)}
          tone={
            order.status === "paid"
              ? "positive"
              : order.status === "disputed" || order.status === "failed"
                ? "negative"
                : "warning"
          }
          hint={`Gross ${formatCurrencyValue(order.grossAmount, currency)}${order.discountAmount > 0 ? ` · Discount -${formatCurrencyValue(order.discountAmount, currency)}` : ""}`}
        />
        <StitchKpi
          label="Net Margin"
          value={formatCurrencyValue(order.netMarginUsd, currency)}
          delta={order.method}
          tone="positive"
          hint={`PSP fee -${formatCurrencyValue(order.pspFeeUsd, currency)} · Affiliate ${order.affiliatePartner ? `${order.affiliateCommissionStatus}` : "none"}`}
        />
        <StitchKpi
          label="Broker Fulfillment"
          value={order.provisionedLogin ?? "Unprovisioned"}
          delta={order.platform}
          tone={order.provisioned ? "positive" : order.status === "paid" ? "warning" : "default"}
          hint={`${order.tradesExecuted} trade(s) executed · Creds ${order.credentialsSentAt ? "dispatched" : "pending"}`}
        />
        <StitchKpi
          label="Risk & Compliance"
          value={order.signals.length === 0 ? "Clean" : `${order.signals.length} Flag(s)`}
          delta={`3DS ${order.threeDsStatus}`}
          tone={
            order.signals.some((s) => s.severity === "high")
              ? "negative"
              : order.signals.length > 0
                ? "warning"
                : "positive"
          }
          hint={`IP ${order.ipCountry} / Billing ${order.billingCountry} · ${order.kycVerified ? "KYC Verified" : "KYC Pending"}`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Column: Financial Waterfall, Checkout Proof & Audit Trail */}
        <div className="space-y-4 lg:col-span-8">
          {/* Commercial Waterfall */}
          <StitchCard className="p-4">
            <h2 className="text-xs font-semibold text-foreground">
              Commercial Waterfall & Unit Economics
            </h2>
            <div className="mt-3 divide-y divide-border/60 text-xs">
              <div className="flex items-center justify-between py-2">
                <span className="text-muted-foreground">
                  {order.product} ({order.orderType})
                  {order.addons.length > 0 ? ` + ${order.addons.join(", ")}` : ""}
                </span>
                <span className="font-mono font-medium tabular-nums text-foreground">
                  {formatCurrencyValue(order.grossAmount, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-muted-foreground">
                  Promotional Discount {order.couponCode ? `(${order.couponCode})` : ""}
                </span>
                <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  -{formatCurrencyValue(order.discountAmount, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 font-semibold">
                <span className="text-foreground">Net Paid by Trader</span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatCurrencyValue(order.amount, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-muted-foreground">
                  Native Settlement FX
                </span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {order.settlementCurrency !== "USD"
                    ? `${order.settlementAmount.toFixed(2)} ${order.settlementCurrency} @ ${order.fxRateToUsd.toFixed(2)} USD`
                    : `${order.settlementAmount.toFixed(2)} ${order.settlementCurrency} (1.00)`}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-muted-foreground">
                  Invoice / Indirect Tax ({order.invoiceNumber} · {order.billingCountry} {order.taxRatePct}%)
                </span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {order.taxRatePct > 0
                    ? `${formatCurrencyValue(order.subtotalUsd, currency)} + ${formatCurrencyValue(order.taxAmountUsd, currency)} VAT`
                    : "Tax-Exempt (0%)"}
                </span>
              </div>
              {order.feeRefundStatus !== "not-applicable" ? (
                <div className="flex items-center justify-between py-2">
                  <span className="text-muted-foreground">
                    Challenge Fee Refund Status
                  </span>
                  <span className="font-mono tabular-nums text-foreground">
                    {order.feeRefundStatus === "credited"
                      ? `Credited ${formatCurrencyValue(order.feeCreditedAmountUsd, currency)}`
                      : "Eligible on 1st Payout"}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between py-2">
                <span className="text-muted-foreground">
                  PSP Processing Fee ({order.paymentProvider})
                </span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  -{formatCurrencyValue(order.pspFeeUsd, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-muted-foreground">
                  Affiliate Commission{" "}
                  {order.affiliatePartner
                    ? `(${order.affiliatePartner} · ${order.affiliateCommissionStatus})`
                    : "(Direct)"}
                </span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {order.affiliateCommissionStatus === "clawed-back"
                    ? "$0.00 (Clawed Back)"
                    : `-${formatCurrencyValue(order.affiliateCommissionUsd, currency)}`}
                </span>
              </div>
              {order.refund ? (
                <div className="flex items-center justify-between py-2 text-destructive">
                  <span>
                    Refund Issued ({order.refund.partial ? "Partial" : "Full"}
                    {order.refund.method === "store-credit" && order.refund.voucherCode
                      ? ` · Store Credit ${order.refund.voucherCode}`
                      : ""}
                    )
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    -{formatCurrencyValue(order.refund.amountUsd, currency)}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between pt-2.5 text-sm font-semibold">
                <span className="text-foreground">Realized Net Margin</span>
                <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatCurrencyValue(order.netMarginUsd, currency)}
                </span>
              </div>
            </div>
          </StitchCard>

          {/* Checkout, Authentication & Delivery Forensics */}
          <StitchCard className="p-4">
            <h2 className="text-xs font-semibold text-foreground">
              Settlement, Device & Representment Forensics
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-muted-foreground">Transaction ID</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-foreground break-all">
                  {order.txid}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Payment Provider</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {order.paymentProvider} ({order.method})
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Created At</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-foreground">
                  {formatUtc(order.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Checkout IP / Geo</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-foreground">
                  {order.checkoutIp} ({order.ipCountry} vs {order.billingCountry})
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Device Fingerprint</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-foreground">
                  {order.deviceFingerprint}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">3D Secure Status</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {order.threeDsStatus}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">ToS Version Hash</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-foreground">
                  {order.tosVersionHash}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">ToS Accepted At</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-foreground">
                  {formatUtc(order.tosAcceptedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">First Trade Activity</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-foreground">
                  {order.tradesExecuted > 0
                    ? `${order.tradesExecuted} trades (${formatUtc(order.firstTradeAt)})`
                    : "0 trades (Refund Eligible)"}
                </dd>
              </div>
            </dl>
          </StitchCard>

          {/* Size / Platform Change History */}
          {order.sizeChangeHistory.length > 0 ? (
            <StitchCard className="p-4">
              <h2 className="text-xs font-semibold text-foreground">
                Size Upgrade & Platform Swap History ({order.sizeChangeHistory.length})
              </h2>
              <div className="mt-2.5 divide-y divide-border/60 text-xs">
                {order.sizeChangeHistory.map((chg, idx) => (
                  <div key={`${chg.changedAt}-${idx}`} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground">
                        {chg.fromProduct} ({chg.fromPlatform}) → {chg.toProduct} ({chg.toPlatform})
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {chg.priceDeltaUsd > 0 ? `+$${chg.priceDeltaUsd.toFixed(2)}` : "$0 swap"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {chg.reason} · {chg.actor} · {formatUtc(chg.changedAt)}
                    </p>
                  </div>
                ))}
              </div>
            </StitchCard>
          ) : null}

          {/* Immutable Audit Trail */}
          <StitchCard className="p-4">
            <h2 className="text-xs font-semibold text-foreground">
              Immutable Order Audit Trail ({order.auditTrail.length})
            </h2>
            <ol className="mt-3 divide-y divide-border/60">
              {order.auditTrail.map((entry) => (
                <li key={entry.id} className="py-2.5 text-xs first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">
                      {entry.actor}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {formatUtc(entry.at)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {entry.summary}
                  </p>
                </li>
              ))}
            </ol>
          </StitchCard>
        </div>

        {/* Right Column: Trader Context, Active Signals & Direct Actions */}
        <div className="space-y-4 lg:col-span-4">
          <StitchCard className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-foreground">
                Participant & Account
              </h2>
              <span className={cn("text-xs font-semibold", orderStatusToneClass(order.status))}>
                {orderStatusLabel(order.status)}
              </span>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <div>
                <div className="font-semibold text-foreground">{order.traderName}</div>
                <div className="text-muted-foreground">{order.traderEmail}</div>
              </div>
              <div className="flex items-center justify-between border-t border-border/60 pt-2">
                <span className="text-muted-foreground">KYC Status</span>
                <span className="font-medium text-foreground">
                  {order.kycVerified ? "Verified" : "Pending"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Broker Login</span>
                <span className="font-mono font-medium text-foreground">
                  {order.provisionedLogin ?? "Unprovisioned"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Account Size</span>
                <span className="font-mono font-medium tabular-nums text-foreground">
                  {formatCurrencyValue(order.accountSizeUsd, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Active Capital Cap</span>
                <span
                  className={cn(
                    "font-mono font-medium tabular-nums",
                    order.traderActiveAllocationUsd > order.maxAllocationCapUsd
                      ? "text-destructive"
                      : "text-foreground",
                  )}
                >
                  ${order.traderActiveAllocationUsd.toLocaleString()} / $
                  {order.maxAllocationCapUsd.toLocaleString()}
                </span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 border-t border-border/60 pt-3">
              <StitchButton
                variant="surface"
                onClick={() =>
                  navigate(`trader-detail?id=${encodeURIComponent(order.traderId)}`)
                }
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Trader Profile
              </StitchButton>
              {order.accountId ? (
                <StitchButton
                  variant="surface"
                  onClick={() =>
                    navigate(`account-workspace?id=${encodeURIComponent(order.accountId!)}`)
                  }
                >
                  Account Workspace
                </StitchButton>
              ) : null}
              <StitchButton
                variant="ghost"
                onClick={() => navigate("account-provisioning")}
              >
                Provisioning Console
              </StitchButton>
            </div>
          </StitchCard>

          {/* Direct Quick Operations */}
          <StitchCard className="p-4 space-y-2.5">
            <h2 className="text-xs font-semibold text-foreground">
              Quick Operations
            </h2>
            {canManageOrders && order.complianceHold?.active ? (
              <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <div className="text-xs font-semibold text-destructive">
                  Compliance Hold Active
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {order.complianceHold.reason}
                </p>
                <StitchButton
                  variant="primary"
                  className="w-full justify-center"
                  onClick={() => {
                    releaseOrderComplianceHold({
                      order,
                      note: "Cleared from Order Detail page.",
                      actor: operatorName,
                    });
                    toast({
                      title: "Compliance hold released",
                      description: `${order.id} is cleared for provisioning.`,
                    });
                  }}
                >
                  Release Compliance Hold
                </StitchButton>
              </div>
            ) : null}

            {canManageOrders &&
            order.status === "paid" &&
            !order.provisioned &&
            !order.complianceHold?.active ? (
              <StitchButton
                variant="primary"
                className="w-full justify-center"
                onClick={() => {
                  const login = provisionOrderAccount({
                    order,
                    actor: operatorName,
                  });
                  toast({
                    title: "Account provisioned",
                    description: `Assigned ${login} and dispatched credentials.`,
                  });
                }}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Provision Broker Account
              </StitchButton>
            ) : null}

            {canNotifyTrader && order.status === "paid" && order.provisioned ? (
              <StitchButton
                variant="surface"
                className="w-full justify-center"
                onClick={() => {
                  resendOrderCredentials({ order, actor: operatorName });
                  toast({
                    title: "Credentials resent",
                    description: `Sent credentials to ${order.traderEmail}.`,
                  });
                }}
              >
                <Mail className="h-3.5 w-3.5" />
                Resend Broker Credentials
              </StitchButton>
            ) : null}

            {canNotifyTrader &&
            (order.status === "failed" || order.status === "pending") ? (
              <StitchButton
                variant="primary"
                className="w-full justify-center"
                onClick={() => {
                  sendPaymentRecoveryLink({ order, actor: operatorName });
                  toast({
                    title: "Recovery link sent",
                    description: `Dispatched recovery link to ${order.traderEmail}.`,
                  });
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Send Checkout Recovery Link
              </StitchButton>
            ) : null}

            {canManageOrders &&
            order.status === "disputed" &&
            order.dispute?.stage === "open" ? (
              <StitchButton
                variant="primary"
                className="w-full justify-center"
                onClick={() => {
                  submitChargebackRepresentment({
                    order,
                    notes: order.dispute?.notes ?? "Acquirer evidence submitted.",
                    actor: operatorName,
                  });
                  toast({
                    title: "Representment filed",
                    description: `Evidence submitted for ${order.dispute?.id}.`,
                  });
                }}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Submit Chargeback Representment
              </StitchButton>
            ) : null}

            <StitchButton
              variant="surface"
              className="w-full justify-center"
              onClick={() => setCommandOpen(true)}
            >
              <Wrench className="h-3.5 w-3.5" />
              Open Full Order Command Drawer
            </StitchButton>
          </StitchCard>

          {/* Active Risk Signals */}
          <StitchCard className="p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              {order.signals.length > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              )}
              Risk & Policy Flags ({order.signals.length})
            </div>
            {order.signals.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                No checkout fraud, coupon abuse, provisioning SLA, or chargeback
                alerts detected on this order.
              </p>
            ) : (
              <div className="mt-2.5 divide-y divide-border/60">
                {order.signals.map((sig) => (
                  <div key={sig.code} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <ShieldAlert className="h-3 w-3 text-amber-500 shrink-0" />
                      {sig.label}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {sig.detail}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </StitchCard>
        </div>
      </div>

      <OrderCommandDrawer
        order={order}
        open={commandOpen}
        onOpenChange={setCommandOpen}
        tenantId={tid}
        currency={currency}
        operatorName={operatorName}
        canManageOrders={canManageOrders}
        canNotifyTrader={canNotifyTrader}
        canExport={canExport}
        onNavigate={(target) => navigate(target)}
      />
    </div>
  );
}
