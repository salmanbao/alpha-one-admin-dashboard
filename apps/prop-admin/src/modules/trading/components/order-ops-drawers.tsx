"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Gift,
  Lock,
  Mail,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Unlock,
  UserPlus,
} from "lucide-react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { StitchButton, StitchSheet } from "@/components/stitch/stitch";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  getCommercialPolicies,
  getCoupons,
  useChallengeCommercialVersion,
  validateCoupon as validateFirmCoupon,
} from "@/lib/challenge-commercial-policy-store";
import {
  CHALLENGE_CATALOG,
  MAX_TRADER_ALLOCATION_CAP_USD,
  buildChargebackEvidenceText,
  buildOrderTaxInvoiceHtml,
  validateCancelInput,
  validateComplianceHoldInput,
  validateDisputeInput,
  validateFreeRetryInput,
  validateManualOrderInput,
  validateMarkPaidInput,
  validateRefundInput,
  validateSizeOrPlatformChangeInput,
  type BrokerPlatform,
  type ChargebackReasonCode,
  type OrderRow,
  type OrderStatus,
  type OrderType,
  type PaymentMethod,
  type TraderLike,
} from "@/modules/trading/orders-desk-logic";
import {
  addOrderInternalNote,
  bulkProvisionOrders,
  bulkSendRecoveryLinks,
  cancelPendingOrder,
  createManualOrder,
  creditChallengeFeeOnPayout,
  grantFreeRetryOrder,
  issueLinkedResetOrActivationOrder,
  issueOrderRefund,
  markOrderPaid,
  openOrderDispute,
  placeOrderComplianceHold,
  provisionOrderAccount,
  releaseOrderComplianceHold,
  replayOrderWebhook,
  resendOrderCredentials,
  resolveOrderDispute,
  sendPaymentRecoveryLink,
  submitChargebackRepresentment,
  upgradeOrSwapOrderChallenge,
  voidDuplicateOrder,
} from "@/modules/trading/orders-ops-store";

const DISPUTE_REASON_OPTIONS: ChargebackReasonCode[] = [
  "10.4 Fraud - Card Absent",
  "13.1 Services Not Received",
  "13.3 Not as Described",
  "13.6 Credit Not Processed",
  "4837 No Cardholder Auth",
];

const ADDON_OPTIONS = [
  "90/10 Profit Split",
  "Bi-Weekly Payout",
  "News Trading Pass",
  "No Minimum Days",
];

function formatUtc(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export function formatDisputeStage(
  stage: "open" | "evidence-submitted" | "won" | "lost",
): string {
  switch (stage) {
    case "open":
      return "Open";
    case "evidence-submitted":
      return "Evidence Filed";
    case "won":
      return "Won";
    case "lost":
      return "Lost";
  }
}

export function orderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case "paid":
      return "Paid";
    case "pending":
      return "Pending";
    case "disputed":
      return "Disputed";
    case "refunded":
      return "Refunded";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
  }
}

export function orderStatusToneClass(status: OrderStatus): string {
  switch (status) {
    case "paid":
      return "text-emerald-600 dark:text-emerald-400";
    case "pending":
      return "text-amber-600 dark:text-amber-400";
    case "disputed":
      return "text-destructive";
    case "refunded":
      return "text-amber-600 dark:text-amber-400";
    case "failed":
      return "text-destructive";
    case "cancelled":
      return "text-muted-foreground";
  }
}

export function downloadOrderReceipt(order: OrderRow, currency: string): void {
  const lines = [
    `PROP FIRM CHALLENGE ORDER RECEIPT — ${order.id}`,
    `Date: ${formatUtc(order.createdAt)}`,
    `Status: ${orderStatusLabel(order.status).toUpperCase()}`,
    `Trader: ${order.traderName} (${order.traderEmail})`,
    `Product: ${order.product} · ${order.orderType} (${order.platform})`,
    `Add-ons: ${order.addons.length > 0 ? order.addons.join(", ") : "None"}`,
    `Gross List: ${formatCurrencyValue(order.grossAmount, currency)}`,
    `Discount: -${formatCurrencyValue(order.discountAmount, currency)}${order.couponCode ? ` (${order.couponCode})` : ""}`,
    `Net Paid: ${formatCurrencyValue(order.amount, currency)}`,
    `Payment Rail: ${order.paymentProvider} (${order.method}) · TXID: ${order.txid}`,
    `Provisioned Login: ${order.provisionedLogin ?? "Not yet provisioned"}`,
    `Trades Executed: ${order.tradesExecuted}`,
    `ToS Hash: ${order.tosVersionHash} (Accepted ${formatUtc(order.tosAcceptedAt)})`,
  ];
  const blob = new Blob([lines.join("\n") + "\n"], {
    type: "text/plain;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `order-receipt-${order.id.toLowerCase()}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadOrderTaxInvoice(
  order: OrderRow,
  firmName = "PropFirm Capital Desk",
): void {
  const html = buildOrderTaxInvoiceHtml(order, firmName);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${order.invoiceNumber.toLowerCase()}-${order.id.toLowerCase()}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadChargebackEvidence(order: OrderRow): void {
  const content = buildChargebackEvidenceText(order);
  const blob = new Blob([content + "\n"], {
    type: "text/plain;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `representment-evidence-${order.id.toLowerCase()}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

/* -------------------------------------------------------------------------- */
/* 1. Order Command & Audit Drawer                                            */
/* -------------------------------------------------------------------------- */

export function OrderCommandDrawer({
  order,
  open,
  onOpenChange,
  tenantId,
  currency,
  operatorName,
  canManageOrders,
  canNotifyTrader,
  canExport,
  onNavigate,
}: {
  order: OrderRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId?: string;
  currency: string;
  operatorName: string;
  canManageOrders: boolean;
  canNotifyTrader: boolean;
  canExport: boolean;
  onNavigate: (viewId: string) => void;
}) {
  const [markPaidTxid, setMarkPaidTxid] = React.useState("");
  const [markPaidError, setMarkPaidError] = React.useState<string | null>(null);

  const [cancelReason, setCancelReason] = React.useState("");
  const [cancelError, setCancelError] = React.useState<string | null>(null);

  const [provisionPlatform, setProvisionPlatform] =
    React.useState<BrokerPlatform>("MT5");

  const [refundAmount, setRefundAmount] = React.useState("");
  const [refundReason, setRefundReason] = React.useState("");
  const [refundMethod, setRefundMethod] = React.useState<"cash" | "store-credit">("cash");
  const [revokeLogin, setRevokeLogin] = React.useState(true);
  const [clawBackCommission, setClawBackCommission] = React.useState(true);
  const [overrideTraded, setOverrideTraded] = React.useState(false);
  const [refundError, setRefundError] = React.useState<string | null>(null);

  const [holdReason, setHoldReason] = React.useState("");
  const [holdError, setHoldError] = React.useState<string | null>(null);
  const [releaseNote, setReleaseNote] = React.useState("");

  const [upgradeProduct, setUpgradeProduct] = React.useState("");
  const [upgradePlatform, setUpgradePlatform] = React.useState<BrokerPlatform>("MT5");
  const [upgradeReason, setUpgradeReason] = React.useState("");
  const [upgradeOverrideTraded, setUpgradeOverrideTraded] = React.useState(false);
  const [upgradeError, setUpgradeError] = React.useState<string | null>(null);

  const [retryReason, setRetryReason] = React.useState("");
  const [retryPlatform, setRetryPlatform] = React.useState<BrokerPlatform>("MT5");
  const [retryAutoProvision, setRetryAutoProvision] = React.useState(true);
  const [retryError, setRetryError] = React.useState<string | null>(null);
  const [feeCreditNote, setFeeCreditNote] = React.useState("");
  const [resetKind, setResetKind] = React.useState<"reset" | "activation">("reset");
  const [resetDiscountPct, setResetDiscountPct] = React.useState("20");
  const [resetAutoProvision, setResetAutoProvision] = React.useState(true);

  const [disputeReasonCode, setDisputeReasonCode] =
    React.useState<ChargebackReasonCode>("13.1 Services Not Received");
  const [disputeNotes, setDisputeNotes] = React.useState("");
  const [disputeError, setDisputeError] = React.useState<string | null>(null);
  const [representmentNote, setRepresentmentNote] = React.useState("");

  const [noteInput, setNoteInput] = React.useState("");

  const policyVersion = useChallengeCommercialVersion();
  const policies = React.useMemo(() => {
    void policyVersion;
    return getCommercialPolicies();
  }, [policyVersion]);

  React.useEffect(() => {
    if (!order || !open) return;
    setMarkPaidTxid(order.txid);
    setMarkPaidError(null);
    setCancelReason("");
    setCancelError(null);
    setProvisionPlatform(order.platform);
    setRefundAmount(order.amount.toFixed(2));
    setRefundReason("");
    setRefundMethod("cash");
    setRevokeLogin(true);
    setClawBackCommission(true);
    setOverrideTraded(false);
    setRefundError(null);
    setHoldReason("");
    setHoldError(null);
    setReleaseNote("");
    setUpgradeProduct(order.product);
    setUpgradePlatform(order.platform);
    setUpgradeReason("");
    setUpgradeOverrideTraded(false);
    setUpgradeError(null);
    setRetryReason("");
    setRetryPlatform(order.platform);
    setRetryAutoProvision(true);
    setRetryError(null);
    setFeeCreditNote("");
    setDisputeReasonCode("13.1 Services Not Received");
    setDisputeNotes("");
    setDisputeError(null);
    setRepresentmentNote(
      order.dispute?.notes ??
        "Cardholder authenticated via 3DS, accepted non-refundable terms, received credentials, and executed live broker trades.",
    );
    setNoteInput("");
  }, [order, open]);

  if (!order) {
    return (
      <StitchSheet open={false} onOpenChange={onOpenChange} title="Order Command">
        <div />
      </StitchSheet>
    );
  }

  const handleMarkPaid = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateMarkPaidInput(markPaidTxid);
    if (err) {
      setMarkPaidError(err);
      return;
    }
    setMarkPaidError(null);
    markOrderPaid({ order, txid: markPaidTxid, actor: operatorName });
    toast({
      title: "Settlement verified",
      description: `${order.id} marked Paid (${markPaidTxid.trim()}). Ready for broker provisioning.`,
    });
  };

  const handleCancelOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateCancelInput(cancelReason);
    if (err) {
      setCancelError(err);
      return;
    }
    setCancelError(null);
    cancelPendingOrder({ order, reason: cancelReason, actor: operatorName });
    setCancelReason("");
    toast({
      title: "Order cancelled",
      description: `${order.id} cancelled and logged in audit trail.`,
    });
  };

  const handleProvision = () => {
    const login = provisionOrderAccount({
      order,
      platform: provisionPlatform,
      actor: operatorName,
    });
    toast({
      title: "Broker account provisioned",
      description: `Assigned ${login} and dispatched welcome credentials to ${order.traderEmail}.`,
    });
  };

  const handleResendCredentials = () => {
    resendOrderCredentials({ order, actor: operatorName });
    toast({
      title: "Credentials resent",
      description: `Sent ${order.provisionedLogin ?? order.platform} access email to ${order.traderEmail}.`,
    });
  };

  const handleRefundSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseFloat(refundAmount);
    const err = validateRefundInput({
      order,
      amountUsd: parsed,
      reason: refundReason,
      acknowledgeTradedOverride: overrideTraded,
    });
    if (err) {
      setRefundError(err);
      return;
    }
    setRefundError(null);
    const res = issueOrderRefund({
      order,
      amountUsd: parsed,
      reason: refundReason,
      revokeLogin,
      clawBackCommission: refundMethod === "cash" ? clawBackCommission : false,
      overrideTradedPolicy: order.tradesExecuted > 0 && overrideTraded,
      actor: operatorName,
      method: refundMethod,
    });
    setRefundReason("");
    toast({
      title:
        refundMethod === "store-credit"
          ? "Store credit voucher issued"
          : parsed < order.amount
            ? "Partial refund issued"
            : "Full refund issued",
      description:
        refundMethod === "store-credit"
          ? `Issued ${res.voucherCode} (${formatCurrencyValue(parsed, currency)}, 0% PSP fee loss) for ${order.id}.`
          : `Refunded ${formatCurrencyValue(parsed, currency)} on ${order.id}.`,
    });
  };

  const handlePlaceHold = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateComplianceHoldInput(holdReason);
    if (err) {
      setHoldError(err);
      return;
    }
    setHoldError(null);
    placeOrderComplianceHold({ order, reason: holdReason, actor: operatorName });
    setHoldReason("");
    toast({
      title: "Compliance hold placed",
      description: `${order.id} is paused from broker provisioning pending review.`,
    });
  };

  const handleReleaseHold = () => {
    releaseOrderComplianceHold({
      order,
      note: releaseNote || "KYC & risk review cleared.",
      actor: operatorName,
    });
    setReleaseNote("");
    toast({
      title: "Compliance hold released",
      description: `${order.id} is cleared for provisioning.`,
    });
  };

  const handleVoidDuplicate = () => {
    voidDuplicateOrder({ order, actor: operatorName });
    toast({
      title: "Duplicate charge voided",
      description: `Refunded ${formatCurrencyValue(order.amount, currency)} and revoked duplicate login.`,
    });
  };

  const handleUpgradeOrSwap = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateSizeOrPlatformChangeInput({
      order,
      targetProduct: upgradeProduct,
      targetPlatform: upgradePlatform,
      reason: upgradeReason,
      allowTradedOverride: upgradeOverrideTraded,
    });
    if (err) {
      setUpgradeError(err);
      return;
    }
    const targetSku =
      CHALLENGE_CATALOG.find((c) => c.product === upgradeProduct) ??
      CHALLENGE_CATALOG[0]!;
    setUpgradeError(null);
    const result = upgradeOrSwapOrderChallenge({
      order,
      targetProduct: targetSku.product,
      targetAccountSizeUsd: targetSku.accountSizeUsd,
      targetListPrice: targetSku.listPrice,
      targetPlatform: upgradePlatform,
      reason: upgradeReason,
      actor: operatorName,
    });
    setUpgradeReason("");
    toast({
      title: "Challenge updated",
      description: `${targetSku.product} (${upgradePlatform})${result.priceDeltaUsd > 0 ? ` · +${formatCurrencyValue(result.priceDeltaUsd, currency)} delta` : ""}${result.newLogin ? ` · login ${result.newLogin}` : ""}.`,
    });
  };

  const handleGrantFreeRetry = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateFreeRetryInput({ order, reason: retryReason });
    if (err) {
      setRetryError(err);
      return;
    }
    setRetryError(null);
    const created = grantFreeRetryOrder({
      order,
      tenantId: tenantId ?? "platform",
      platform: retryPlatform,
      autoProvision: retryAutoProvision,
      reason: retryReason,
      actor: operatorName,
    });
    setRetryReason("");
    toast({
      title: "Free retry granted",
      description: `Created linked order ${created.id} ($0.00)${created.provisionedLogin ? ` · ${created.provisionedLogin}` : ""}.`,
    });
  };

  const handleReplayWebhook = () => {
    const res = replayOrderWebhook({ order, actor: operatorName });
    toast({
      title: res.transitionedToPaid ? "Webhook confirmed Paid" : "PSP webhook re-synced",
      description: res.message,
    });
  };

  const handleIssueLinkedReset = () => {
    const created = issueLinkedResetOrActivationOrder({
      order,
      tenantId: tenantId ?? "platform",
      kind: resetKind,
      discountPct: Number.parseFloat(resetDiscountPct) || 0,
      platform: order.platform,
      method: order.method,
      txid: "",
      autoProvision: resetAutoProvision,
      actor: operatorName,
    });
    toast({
      title: resetKind === "reset" ? "Reset order issued" : "Activation fee issued",
      description: `Created ${created.id} ($${(created.grossAmount - created.discountAmount).toFixed(2)}) linked to ${order.id}.`,
    });
  };

  const handleCreditFee = () => {
    const pct = policies.feeCreditPolicy.creditPct / 100;
    const rawCredit = Math.round(order.amount * (pct > 0 ? pct : 1) * 100) / 100;
    const creditAmt = policies.feeCreditPolicy.maxCreditAmount
      ? Math.min(rawCredit, policies.feeCreditPolicy.maxCreditAmount)
      : rawCredit;
    creditChallengeFeeOnPayout({
      order,
      amountUsd: creditAmt,
      note: feeCreditNote || `First-payout challenge fee credit (${policies.feeCreditPolicy.creditPct}%).`,
      actor: operatorName,
    });
    setFeeCreditNote("");
    toast({
      title: "Challenge fee credited",
      description: `Credited ${formatCurrencyValue(creditAmt, currency)} on ${order.id}.`,
    });
  };

  const handleOpenDispute = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateDisputeInput({
      reasonCode: disputeReasonCode,
      notes: disputeNotes,
    });
    if (err) {
      setDisputeError(err);
      return;
    }
    setDisputeError(null);
    openOrderDispute({
      order,
      reasonCode: disputeReasonCode,
      notes: disputeNotes,
      actor: operatorName,
    });
    setDisputeNotes("");
    toast({
      title: "Chargeback logged",
      description: `${order.id} moved to Disputed · login frozen & affiliate payout held.`,
    });
  };

  const handleSubmitRepresentment = () => {
    submitChargebackRepresentment({
      order,
      notes: representmentNote,
      actor: operatorName,
    });
    toast({
      title: "Representment evidence submitted",
      description: `Evidence package filed for ${order.dispute?.id ?? order.id} with acquirer.`,
    });
  };

  const handleResolveDispute = (outcome: "won" | "lost") => {
    resolveOrderDispute({ order, outcome, actor: operatorName });
    toast({
      title: outcome === "won" ? "Chargeback won" : "Chargeback lost",
      description:
        outcome === "won"
          ? `${order.id} restored to Paid and funds retained.`
          : `${order.id} closed as lost; affiliate commission clawed back.`,
    });
  };

  const handleSendRecovery = () => {
    sendPaymentRecoveryLink({ order, actor: operatorName });
    toast({
      title: "Recovery link dispatched",
      description: `Sent 1-click checkout recovery link to ${order.traderEmail}.`,
    });
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    addOrderInternalNote({ order, note: noteInput, actor: operatorName });
    setNoteInput("");
    toast({ title: "Billing note saved" });
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={`${order.id} · ${order.product}`}
      description={`${order.invoiceNumber} · ${order.traderName} (${order.traderEmail}) · ${order.orderType} · ${orderStatusLabel(order.status)}${order.parentOrderId ? ` · Linked to ${order.parentOrderId}` : ""}`}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canExport ? (
              <>
                <StitchButton
                  variant="surface"
                  onClick={() => downloadOrderTaxInvoice(order)}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Tax Invoice (HTML)
                </StitchButton>
                <StitchButton
                  variant="ghost"
                  onClick={() => downloadOrderReceipt(order, currency)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Receipt (.txt)
                </StitchButton>
              </>
            ) : null}
            <StitchButton
              variant="surface"
              onClick={() => {
                onOpenChange(false);
                onNavigate(`order-detail?id=${encodeURIComponent(order.id)}`);
              }}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Full Record
            </StitchButton>
            {order.accountId ? (
              <StitchButton
                variant="ghost"
                onClick={() => {
                  onOpenChange(false);
                  onNavigate(`account-workspace?id=${encodeURIComponent(order.accountId!)}`);
                }}
              >
                Account Workspace
              </StitchButton>
            ) : null}
            <StitchButton
              variant="ghost"
              onClick={() => {
                onOpenChange(false);
                onNavigate(`trader-detail?id=${encodeURIComponent(order.traderId)}`);
              }}
            >
              Trader Profile
            </StitchButton>
          </div>
          <StitchButton variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </StitchButton>
        </div>
      }
    >
      <div className="space-y-5">
        {/* 4-column hairline commercial & fulfillment telemetry strip */}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border/60 sm:grid-cols-4">
          <div className="bg-card p-3">
            <div className="text-[11px] font-medium text-muted-foreground">
              Net Settled
            </div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
              {formatCurrencyValue(order.amount, currency)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              Gross {formatCurrencyValue(order.grossAmount, currency)}
              {order.discountAmount > 0
                ? ` · -${formatCurrencyValue(order.discountAmount, currency)}`
                : ""}
            </div>
          </div>

          <div className="bg-card p-3">
            <div className="text-[11px] font-medium text-muted-foreground">
              Net Margin
            </div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrencyValue(order.netMarginUsd, currency)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              PSP -{formatCurrencyValue(order.pspFeeUsd, currency)}
              {order.affiliateCommissionUsd > 0
                ? ` · Aff ${order.affiliateCommissionStatus === "clawed-back" ? "$0" : `-${formatCurrencyValue(order.affiliateCommissionUsd, currency)}`}`
                : ""}
            </div>
          </div>

          <div className="bg-card p-3">
            <div className="text-[11px] font-medium text-muted-foreground">
              Fulfillment
            </div>
            <div className="mt-1 font-mono text-sm font-semibold text-foreground">
              {order.provisionedLogin ?? (order.status === "paid" ? "Awaiting Bridge" : "Not Provisioned")}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              {order.platform} · {order.tradesExecuted} trade{order.tradesExecuted === 1 ? "" : "s"}
            </div>
          </div>

          <div className="bg-card p-3">
            <div className="text-[11px] font-medium text-muted-foreground">
              Checkout Risk
            </div>
            <div className={cn("mt-1 text-sm font-semibold", orderStatusToneClass(order.status))}>
              {orderStatusLabel(order.status)}
              {order.dispute ? ` · ${formatDisputeStage(order.dispute.stage)}` : ""}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              3DS: {order.threeDsStatus} · {order.ipCountry}/{order.billingCountry}
            </div>
          </div>
        </div>

        {/* Compliance Hold Active Banner */}
        {order.complianceHold?.active ? (
          <div className="rounded-xl border border-destructive/50 bg-destructive/5 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-destructive">
                <Lock className="h-3.5 w-3.5" />
                Active Compliance Hold — Provisioning Blocked
              </div>
              <span className="font-mono text-[10px] text-muted-foreground">
                {order.complianceHold.placedBy} · {formatUtc(order.complianceHold.placedAt)}
              </span>
            </div>
            <p className="mt-1 text-xs text-foreground">{order.complianceHold.reason}</p>
            {canManageOrders ? (
              <div className="mt-2.5 flex gap-2">
                <input
                  aria-label="Compliance release note"
                  value={releaseNote}
                  onChange={(e) => setReleaseNote(e.target.value)}
                  placeholder="Optional clearance note (e.g. KYC & SoF verified)"
                  className="h-8 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
                />
                <StitchButton variant="primary" onClick={handleReleaseHold}>
                  <Unlock className="h-3.5 w-3.5" />
                  Release Hold
                </StitchButton>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Duplicate Charge Alert Banner */}
        {order.duplicateOfOrderId && order.status === "paid" ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3.5">
            <div>
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                Possible Duplicate Charge · Matches {order.duplicateOfOrderId}
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Identical trader, SKU, and billing amount settled within 10 minutes.
              </p>
            </div>
            {canManageOrders ? (
              <StitchButton variant="destructive" onClick={handleVoidDuplicate}>
                <RotateCcw className="h-3.5 w-3.5" />
                Void & Full Refund Duplicate
              </StitchButton>
            ) : null}
          </div>
        ) : null}

        {/* Active Risk & Policy Signals */}
        {order.signals.length > 0 ? (
          <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              Operational & Risk Signals ({order.signals.length})
            </div>
            <div className="mt-2.5 divide-y divide-border/60">
              {order.signals.map((sig) => (
                <div key={sig.code} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full shrink-0",
                          sig.severity === "high"
                            ? "bg-destructive"
                            : sig.severity === "medium"
                              ? "bg-amber-500"
                              : "bg-sky-500",
                        )}
                      />
                      {sig.label}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {sig.detail}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {sig.severity}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Checkout, Attribution & Verification Details */}
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <div className="text-xs font-semibold text-foreground">
            Payment, Attribution & Compliance Proof
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Payment Rail</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {order.paymentProvider} ({order.method})
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Transaction ID</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-foreground break-all">
                {order.txid}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Coupon / Promo</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {order.couponCode
                  ? `${order.couponCode} (-${formatCurrencyValue(order.discountAmount, currency)})`
                  : "None"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Affiliate Partner</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {order.affiliatePartner
                  ? `${order.affiliatePartner} (${order.affiliateCommissionStatus})`
                  : "Direct checkout"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Checkout IP / Geo</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-foreground">
                {order.checkoutIp} ({order.ipCountry} vs {order.billingCountry})
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">KYC & ToS Hash</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-foreground">
                {order.kycVerified ? "KYC Verified" : "KYC Pending"} ·{" "}
                {order.tosVersionHash.slice(0, 18)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Settlement FX</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-foreground tabular-nums">
                {order.settlementCurrency !== "USD"
                  ? `${order.settlementAmount.toFixed(2)} ${order.settlementCurrency} @ ${order.fxRateToUsd.toFixed(2)}`
                  : `${order.settlementAmount.toFixed(2)} ${order.settlementCurrency} (1.00)`}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">PSP Webhook Sync</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-foreground">
                {order.webhookLastSyncedAt ? formatUtc(order.webhookLastSyncedAt) : "Not synced"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Tax / VAT ({order.billingCountry})</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-foreground tabular-nums">
                {order.taxRatePct > 0
                  ? `${formatCurrencyValue(order.subtotalUsd, currency)} + ${formatCurrencyValue(order.taxAmountUsd, currency)} (${order.taxRatePct}%)`
                  : "0% (Export / Tax-Exempt)"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Fee Refund on Payout</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {order.feeRefundStatus === "credited"
                  ? `Credited ${formatCurrencyValue(order.feeCreditedAmountUsd, currency)}`
                  : order.feeRefundStatus === "eligible-on-payout"
                    ? "Eligible on 1st Payout"
                    : "Not applicable"}
              </dd>
            </div>
            {order.refund?.voucherCode ? (
              <div>
                <dt className="text-muted-foreground">Store Credit Voucher</dt>
                <dd className="mt-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {order.refund.voucherCode} (0% PSP fee loss)
                </dd>
              </div>
            ) : null}
          </dl>
          {/* Trader Active Capital Allocation Meter */}
          <div className="mt-3 border-t border-border/60 pt-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">Trader Active Capital Allocation</span>
              <span
                className={cn(
                  "font-mono font-semibold tabular-nums",
                  order.traderActiveAllocationUsd > order.maxAllocationCapUsd
                    ? "text-destructive"
                    : "text-foreground",
                )}
              >
                ${order.traderActiveAllocationUsd.toLocaleString()} / $
                {order.maxAllocationCapUsd.toLocaleString()}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  order.traderActiveAllocationUsd > order.maxAllocationCapUsd
                    ? "bg-destructive"
                    : "bg-primary",
                )}
                style={{
                  width: `${Math.min(100, Math.round((order.traderActiveAllocationUsd / order.maxAllocationCapUsd) * 100))}%`,
                }}
              />
            </div>
          </div>
          {order.addons.length > 0 ? (
            <div className="mt-3 border-t border-border/60 pt-2.5 text-xs">
              <span className="text-muted-foreground">Add-ons: </span>
              <span className="font-medium text-foreground">
                {order.addons.join(" · ")}
              </span>
            </div>
          ) : null}
        </div>

        {/* CONTEXTUAL OPERATIONS */}
        {/* A. Pending Payment Verification & Cancellation */}
        {order.status === "pending" && canManageOrders ? (
          <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              Verify Settlement & Mark Paid
            </div>
            <form onSubmit={handleMarkPaid} className="space-y-2.5">
              <div>
                <label
                  htmlFor="mark-paid-txid"
                  className="block text-[11px] font-medium text-muted-foreground"
                >
                  PSP Transaction ID / Bank Wire Reference / Crypto TXID
                </label>
                <input
                  id="mark-paid-txid"
                  value={markPaidTxid}
                  onChange={(e) => setMarkPaidTxid(e.target.value)}
                  placeholder="e.g. pi_3Q8x... or WIRE-2026-8841"
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-primary"
                />
              </div>
              {markPaidError ? (
                <p className="text-xs text-destructive" role="alert">
                  {markPaidError}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <StitchButton type="submit" variant="primary">
                  Confirm Settlement
                </StitchButton>
                <StitchButton
                  type="button"
                  variant="surface"
                  onClick={handleReplayWebhook}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Replay PSP Webhook
                </StitchButton>
                {canNotifyTrader ? (
                  <StitchButton
                    type="button"
                    variant="surface"
                    onClick={handleSendRecovery}
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send Payment Link
                  </StitchButton>
                ) : null}
              </div>
            </form>

            <form
              onSubmit={handleCancelOrder}
              className="space-y-2 border-t border-border/60 pt-3"
            >
              <label
                htmlFor="cancel-order-reason"
                className="block text-[11px] font-medium text-muted-foreground"
              >
                Or Cancel Pending Order (Audit Rationale Required)
              </label>
              <div className="flex gap-2">
                <input
                  id="cancel-order-reason"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Duplicate checkout or wire expired after 72h"
                  className="h-9 flex-1 rounded-lg border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
                />
                <StitchButton type="submit" variant="destructive">
                  <Ban className="h-3.5 w-3.5" />
                  Cancel Order
                </StitchButton>
              </div>
              {cancelError ? (
                <p className="text-xs text-destructive" role="alert">
                  {cancelError}
                </p>
              ) : null}
            </form>
          </div>
        ) : null}

        {/* B. Paid & Unprovisioned -> Provision Broker Account */}
        {order.status === "paid" && !order.provisioned && canManageOrders ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <UserPlus className="h-4 w-4 text-amber-500" />
                Paid — Broker Account Not Yet Provisioned
              </div>
              {order.unprovisionedAgeMinutes > 15 ? (
                <span className="rounded-full bg-destructive/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-destructive">
                  SLA Breach · {order.unprovisionedAgeMinutes}m waiting
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {order.provisioningFailureReason
                ? `Diagnostics: ${order.provisioningFailureReason}`
                : `Settlement cleared via ${order.paymentProvider}. Assign a broker login now and dispatch welcome credentials automatically.`}
            </p>
            {order.complianceHold?.active ? (
              <p className="mt-2 text-xs font-medium text-destructive">
                Release the active Compliance Hold above before provisioning broker credentials.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select
                  aria-label="Broker platform for provisioning"
                  value={provisionPlatform}
                  onChange={(e) =>
                    setProvisionPlatform(e.target.value as BrokerPlatform)
                  }
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
                >
                  <option value="MT5">MetaTrader 5 (MT5)</option>
                  <option value="DXTrade">DXTrade</option>
                  <option value="cTrader">cTrader</option>
                </select>
                <StitchButton variant="primary" onClick={handleProvision}>
                  <UserPlus className="h-3.5 w-3.5" />
                  Provision Broker Account
                </StitchButton>
                <StitchButton variant="surface" onClick={handleReplayWebhook}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Replay PSP Webhook
                </StitchButton>
              </div>
            )}
          </div>
        ) : null}

        {/* C. Paid & Provisioned -> Resend Credentials */}
        {order.status === "paid" && order.provisioned && canNotifyTrader ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3.5">
            <div>
              <div className="text-xs font-semibold text-foreground">
                Broker Login Active ·{" "}
                <span className="font-mono">{order.provisionedLogin}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                Credentials last dispatched: {formatUtc(order.credentialsSentAt)}
              </div>
            </div>
            <StitchButton variant="surface" onClick={handleResendCredentials}>
              <Mail className="h-3.5 w-3.5" />
              Resend Credentials
            </StitchButton>
          </div>
        ) : null}

        {/* D. Failed Payment Recovery / Dunning */}
        {order.status === "failed" && canNotifyTrader ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-4">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-foreground">
                Declined Payment Recovery (Dunning)
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                Decline reason: {order.declineReason ?? "Issuer decline"}
                {order.recoverySentAt
                  ? ` · Recovery sent ${formatUtc(order.recoverySentAt)}`
                  : ""}
              </div>
            </div>
            <StitchButton variant="primary" onClick={handleSendRecovery}>
              <RefreshCw className="h-3.5 w-3.5" />
              {order.recoverySentAt ? "Resend Recovery Link" : "Send Recovery Link"}
            </StitchButton>
          </div>
        ) : null}

        {/* E. Chargeback Representment Workbench (Disputed Orders) */}
        {order.status === "disputed" && order.dispute ? (
          <div className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-destructive">
                <ShieldAlert className="h-4 w-4" />
                Chargeback Representment · {order.dispute.id} ({order.dispute.reasonCode})
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">
                Due {formatUtc(order.dispute.dueBy)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
              <div className="rounded-lg border border-border/60 bg-card px-2.5 py-2">
                <div className="text-muted-foreground">3DS Auth</div>
                <div className="font-semibold text-foreground">{order.threeDsStatus}</div>
              </div>
              <div className="rounded-lg border border-border/60 bg-card px-2.5 py-2">
                <div className="text-muted-foreground">ToS Hash</div>
                <div className="font-mono font-semibold text-foreground">Signed</div>
              </div>
              <div className="rounded-lg border border-border/60 bg-card px-2.5 py-2">
                <div className="text-muted-foreground">Service Used</div>
                <div className="font-mono font-semibold text-foreground">
                  {order.tradesExecuted} trades
                </div>
              </div>
              <div className="rounded-lg border border-border/60 bg-card px-2.5 py-2">
                <div className="text-muted-foreground">Login Freeze</div>
                <div className="font-semibold text-foreground">
                  {order.dispute.loginFrozen ? "Frozen" : "Active"}
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="representment-note"
                className="block text-[11px] font-medium text-muted-foreground"
              >
                Representment Cover Narrative
              </label>
              <textarea
                id="representment-note"
                rows={2}
                value={representmentNote}
                onChange={(e) => setRepresentmentNote(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-background p-2.5 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canExport ? (
                <StitchButton
                  variant="surface"
                  onClick={() => downloadChargebackEvidence(order)}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Download Evidence Bundle
                </StitchButton>
              ) : null}
              {canManageOrders && order.dispute.stage === "open" ? (
                <StitchButton
                  variant="primary"
                  onClick={handleSubmitRepresentment}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Submit Representment
                </StitchButton>
              ) : null}
              {canManageOrders &&
              (order.dispute.stage === "open" ||
                order.dispute.stage === "evidence-submitted") ? (
                <>
                  <StitchButton
                    variant="surface"
                    onClick={() => handleResolveDispute("won")}
                  >
                    Mark Won
                  </StitchButton>
                  <StitchButton
                    variant="destructive"
                    onClick={() => handleResolveDispute("lost")}
                  >
                    Mark Lost
                  </StitchButton>
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* F. Refund & Chargeback Controls for Paid Orders */}
        {order.status === "paid" && canManageOrders ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Refund Form with Trade-Activity Guardrail */}
            <form
              onSubmit={handleRefundSubmit}
              className="space-y-3 rounded-xl border border-border/70 bg-card p-4"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <RotateCcw className="h-3.5 w-3.5 text-amber-500" />
                Issue Refund (Policy Guardrail)
              </div>

              {order.tradesExecuted > 0 ? (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-foreground">
                  <div className="font-semibold text-amber-600 dark:text-amber-400">
                    Policy Warning: {order.tradesExecuted} Trade(s) Executed
                  </div>
                  <p className="mt-0.5 text-muted-foreground">
                    Standard prop-firm policy allows refunds only when 0 trades have
                    been placed. Override requires explicit confirmation.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                  Eligible for standard refund — 0 trades executed on account.
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted/40 p-1">
                <button
                  type="button"
                  onClick={() => setRefundMethod("cash")}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors",
                    refundMethod === "cash"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Cash Refund (PSP)
                </button>
                <button
                  type="button"
                  onClick={() => setRefundMethod("store-credit")}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors",
                    refundMethod === "store-credit"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Store Credit (0% fee loss)
                </button>
              </div>

              <div>
                <label
                  htmlFor="refund-amount-input"
                  className="block text-[11px] font-medium text-muted-foreground"
                >
                  {refundMethod === "store-credit" ? "Voucher Value" : "Refund Amount"} (USD · max ${order.amount.toFixed(2)})
                </label>
                <input
                  id="refund-amount-input"
                  type="number"
                  step="0.01"
                  min="0"
                  max={order.amount}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-primary"
                />
              </div>

              <div>
                <label
                  htmlFor="refund-reason-input"
                  className="block text-[11px] font-medium text-muted-foreground"
                >
                  Audit Rationale (required)
                </label>
                <textarea
                  id="refund-reason-input"
                  rows={2}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="e.g. Trader requested cancellation within 14d before placing any trades."
                  className="mt-1 w-full rounded-lg border border-border bg-background p-2 text-xs text-foreground outline-none focus:border-primary"
                />
              </div>

              <div className="space-y-1.5 text-[11px]">
                <label className="flex items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={revokeLogin}
                    onChange={(e) => setRevokeLogin(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-border"
                  />
                  Revoke & disable broker login ({order.provisionedLogin ?? "none"})
                </label>
                {order.affiliatePartner && refundMethod === "cash" ? (
                  <label className="flex items-center gap-2 text-foreground">
                    <input
                      type="checkbox"
                      checked={clawBackCommission}
                      onChange={(e) => setClawBackCommission(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-border"
                    />
                    Claw back affiliate commission ({order.affiliatePartner} ·{" "}
                    {formatCurrencyValue(order.affiliateCommissionUsd, currency)})
                  </label>
                ) : null}
                {refundMethod === "store-credit" ? (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Retains 100% revenue in firm credit wallet with zero PSP refund fee.
                  </p>
                ) : null}
                {order.tradesExecuted > 0 ? (
                  <label className="flex items-center gap-2 font-medium text-amber-600 dark:text-amber-400">
                    <input
                      type="checkbox"
                      checked={overrideTraded}
                      onChange={(e) => setOverrideTraded(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-border"
                    />
                    Confirm executive policy override for traded account
                  </label>
                ) : null}
              </div>

              {refundError ? (
                <p className="text-xs text-destructive" role="alert">
                  {refundError}
                </p>
              ) : null}

              <StitchButton
                type="submit"
                variant={refundMethod === "store-credit" ? "primary" : "destructive"}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {refundMethod === "store-credit"
                  ? "Issue Store Credit Voucher"
                  : "Execute Refund"}
              </StitchButton>
            </form>

            {/* Log Chargeback Dispute Form */}
            <form
              onSubmit={handleOpenDispute}
              className="space-y-3 rounded-xl border border-border/70 bg-card p-4"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <ShieldAlert className="h-3.5 w-3.5 text-destructive" />
                Log Acquirer Chargeback
              </div>
              <p className="text-[11px] text-muted-foreground">
                Logs a Visa/Mastercard dispute, freezes the broker login, and holds
                linked affiliate payouts pending representment.
              </p>

              <div>
                <label
                  htmlFor="dispute-reason-code"
                  className="block text-[11px] font-medium text-muted-foreground"
                >
                  Network Reason Code
                </label>
                <select
                  id="dispute-reason-code"
                  value={disputeReasonCode}
                  onChange={(e) =>
                    setDisputeReasonCode(e.target.value as ChargebackReasonCode)
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
                >
                  {DISPUTE_REASON_OPTIONS.map((rc) => (
                    <option key={rc} value={rc}>
                      {rc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="dispute-notes-input"
                  className="block text-[11px] font-medium text-muted-foreground"
                >
                  Acquirer Notice / Case Details (required)
                </label>
                <textarea
                  id="dispute-notes-input"
                  rows={3}
                  value={disputeNotes}
                  onChange={(e) => setDisputeNotes(e.target.value)}
                  placeholder="e.g. Stripe dispute dp_1Q9x received; trader breached Phase 1 yesterday."
                  className="mt-1 w-full rounded-lg border border-border bg-background p-2 text-xs text-foreground outline-none focus:border-primary"
                />
              </div>

              {disputeError ? (
                <p className="text-xs text-destructive" role="alert">
                  {disputeError}
                </p>
              ) : null}

              <StitchButton type="submit" variant="surface">
                <ShieldAlert className="h-3.5 w-3.5" />
                Log Chargeback & Freeze Login
              </StitchButton>
            </form>
          </div>
        ) : null}

        {/* G. Prop-Firm Challenge Commercial Lifecycle Controls */}
        {order.status === "paid" && canManageOrders ? (
          <div className="space-y-3 rounded-xl border border-border/70 bg-muted/15 p-4">
            <div className="text-xs font-semibold text-foreground">
              Challenge Lifecycle Controls (Connected to Firm Commercial Policy)
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              {/* Size Upgrade / Platform Swap */}
              <form
                onSubmit={handleUpgradeOrSwap}
                className="space-y-2.5 rounded-lg border border-border/60 bg-card p-3"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <ArrowUpRight className="h-3.5 w-3.5 text-primary" />
                  Upgrade Size / Swap Platform
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Policy: {policies.sizeChangePolicy.enabled ? `Enabled (upgrade fee ${policies.sizeChangePolicy.feeStructure.upgradeFeePct}%)` : "Disabled by policy"}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Target challenge SKU"
                    value={upgradeProduct}
                    onChange={(e) => setUpgradeProduct(e.target.value)}
                    className="h-8 rounded-md border border-border bg-background px-2 text-[11px] text-foreground outline-none focus:border-primary"
                  >
                    {CHALLENGE_CATALOG.map((c) => (
                      <option key={c.product} value={c.product}>
                        {c.product} (${c.listPrice})
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Target broker platform"
                    value={upgradePlatform}
                    onChange={(e) => setUpgradePlatform(e.target.value as BrokerPlatform)}
                    className="h-8 rounded-md border border-border bg-background px-2 text-[11px] text-foreground outline-none focus:border-primary"
                  >
                    <option value="MT5">MT5</option>
                    <option value="DXTrade">DXTrade</option>
                    <option value="cTrader">cTrader</option>
                  </select>
                </div>
                {order.tradesExecuted > 0 ? (
                  <label className="flex items-center gap-1.5 text-[10px] text-amber-600 dark:text-amber-400">
                    <input
                      type="checkbox"
                      checked={upgradeOverrideTraded}
                      onChange={(e) => setUpgradeOverrideTraded(e.target.checked)}
                      className="h-3 w-3 rounded border-border"
                    />
                    Override {order.tradesExecuted} executed trade(s)
                  </label>
                ) : null}
                <input
                  value={upgradeReason}
                  onChange={(e) => setUpgradeReason(e.target.value)}
                  placeholder="Rationale (e.g. Trader requested cTrader before trading)"
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-[11px] text-foreground outline-none focus:border-primary"
                />
                {upgradeError ? (
                  <p className="text-[11px] text-destructive">{upgradeError}</p>
                ) : null}
                <StitchButton type="submit" variant="surface">
                  Apply Size / Platform Change
                </StitchButton>
              </form>

              {/* Free Retry & Challenge Fee Credit */}
              <div className="space-y-2.5 rounded-lg border border-border/60 bg-card p-3">
                <form onSubmit={handleGrantFreeRetry} className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Gift className="h-3.5 w-3.5 text-emerald-500" />
                    Grant Free Retry ($0.00 Linked Order)
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Policy: {policies.freeRetryPolicy.enabled ? `Max ${policies.freeRetryPolicy.maxFreeRetries} retry(ies), min ${policies.freeRetryPolicy.conditions.minTradingDays} days` : "Disabled by policy"}
                  </p>
                  <div className="flex gap-2">
                    <select
                      aria-label="Free retry platform"
                      value={retryPlatform}
                      onChange={(e) => setRetryPlatform(e.target.value as BrokerPlatform)}
                      className="h-8 rounded-md border border-border bg-background px-2 text-[11px] text-foreground outline-none focus:border-primary"
                    >
                      <option value="MT5">MT5</option>
                      <option value="DXTrade">DXTrade</option>
                      <option value="cTrader">cTrader</option>
                    </select>
                    <input
                      value={retryReason}
                      onChange={(e) => setRetryReason(e.target.value)}
                      placeholder="Policy justification…"
                      className="h-8 flex-1 rounded-md border border-border bg-background px-2 text-[11px] text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <label className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={retryAutoProvision}
                      onChange={(e) => setRetryAutoProvision(e.target.checked)}
                      className="h-3 w-3 rounded border-border"
                    />
                    Auto-provision broker login immediately
                  </label>
                  {retryError ? (
                    <p className="text-[11px] text-destructive">{retryError}</p>
                  ) : null}
                  <StitchButton type="submit" variant="surface">
                    Issue Free Retry Order
                  </StitchButton>
                </form>

                {order.feeRefundStatus === "eligible-on-payout" ? (
                  <div className="border-t border-border/60 pt-2.5 space-y-1.5">
                    <div className="text-[11px] font-semibold text-foreground">
                      Fee Refund on 1st Payout ({policies.feeCreditPolicy.creditPct}%)
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={feeCreditNote}
                        onChange={(e) => setFeeCreditNote(e.target.value)}
                        placeholder="Payout ref / note"
                        className="h-8 flex-1 rounded-md border border-border bg-background px-2 text-[11px] text-foreground outline-none focus:border-primary"
                      />
                      <StitchButton variant="primary" onClick={handleCreditFee}>
                        Credit Fee
                      </StitchButton>
                    </div>
                  </div>
                ) : null}

                {/* Linked Reset / Funded Activation Fee */}
                <div className="border-t border-border/60 pt-2.5 space-y-2">
                  <div className="text-[11px] font-semibold text-foreground">
                    Issue Linked Reset / Activation Fee
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Linked order kind"
                      value={resetKind}
                      onChange={(e) => setResetKind(e.target.value as "reset" | "activation")}
                      className="h-8 rounded-md border border-border bg-background px-2 text-[11px] text-foreground outline-none focus:border-primary"
                    >
                      <option value="reset">Discounted Reset</option>
                      <option value="activation">Funded Activation ($149)</option>
                    </select>
                    {resetKind === "reset" ? (
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={resetDiscountPct}
                        onChange={(e) => setResetDiscountPct(e.target.value)}
                        aria-label="Reset discount percentage"
                        className="h-8 w-20 rounded-md border border-border bg-background px-2 font-mono text-[11px] text-foreground outline-none focus:border-primary"
                      />
                    ) : null}
                    <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={resetAutoProvision}
                        onChange={(e) => setResetAutoProvision(e.target.checked)}
                        className="h-3 w-3 rounded border-border"
                      />
                      Auto-provision
                    </label>
                    <StitchButton variant="surface" onClick={handleIssueLinkedReset}>
                      Issue
                    </StitchButton>
                  </div>
                </div>
              </div>
            </div>

            {/* Place Compliance Hold (if not already held) */}
            {!order.complianceHold?.active ? (
              <form
                onSubmit={handlePlaceHold}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-card p-3"
              >
                <Lock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <input
                  value={holdReason}
                  onChange={(e) => setHoldReason(e.target.value)}
                  placeholder="Place Compliance Hold (e.g. Restricted geo or KYC verification required)…"
                  className="h-8 flex-1 min-w-[200px] rounded-md border border-border bg-background px-2.5 text-[11px] text-foreground outline-none focus:border-primary"
                />
                <StitchButton type="submit" variant="surface">
                  Place Hold
                </StitchButton>
                {holdError ? (
                  <p className="w-full text-[11px] text-destructive">{holdError}</p>
                ) : null}
              </form>
            ) : null}
          </div>
        ) : null}

        {/* Internal Note + Persistent Audit Trail */}
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <div className="text-xs font-semibold text-foreground">
            Order Audit Trail ({order.auditTrail.length})
          </div>
          {canManageOrders ? (
            <form onSubmit={handleAddNote} className="mt-2.5 flex gap-2">
              <input
                aria-label="Add internal billing note"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Log an internal billing, PSP, or compliance note…"
                className="h-8 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
              />
              <StitchButton type="submit" variant="surface">
                Save Note
              </StitchButton>
            </form>
          ) : null}
          <ol className="mt-3 divide-y divide-border/60">
            {order.auditTrail.slice(0, 8).map((entry) => (
              <li key={entry.id} className="py-2 text-xs first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{entry.actor}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {formatUtc(entry.at)}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {entry.summary}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </StitchSheet>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Create Manual / VIP / Comp Challenge Order Sheet                        */
/* -------------------------------------------------------------------------- */

export function CreateManualOrderSheet({
  open,
  onOpenChange,
  tenantId,
  traders,
  orders = [],
  currency,
  operatorName,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string;
  traders: readonly TraderLike[];
  orders?: readonly OrderRow[];
  currency: string;
  operatorName: string;
  onCreated?: (orderId: string) => void;
}) {
  const [traderId, setTraderId] = React.useState("");
  const [productName, setProductName] = React.useState(CHALLENGE_CATALOG[0]!.product);
  const [orderType, setOrderType] = React.useState<OrderType>(CHALLENGE_CATALOG[0]!.orderType);
  const [method, setMethod] = React.useState<PaymentMethod>("Bank Wire");
  const [platform, setPlatform] = React.useState<BrokerPlatform>("MT5");
  const [grossStr, setGrossStr] = React.useState(String(CHALLENGE_CATALOG[0]!.listPrice));
  const [discountStr, setDiscountStr] = React.useState("0");
  const [couponCode, setCouponCode] = React.useState("");
  const [couponFeedback, setCouponFeedback] = React.useState<string | null>(null);
  const [affiliatePartner, setAffiliatePartner] = React.useState("");
  const [txid, setTxid] = React.useState("");
  const [selectedAddons, setSelectedAddons] = React.useState<string[]>([]);
  const [autoProvision, setAutoProvision] = React.useState(true);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const policyVersion = useChallengeCommercialVersion();
  const activeCoupons = React.useMemo(() => {
    void policyVersion;
    return getCoupons().filter((c) => c.enabled);
  }, [policyVersion]);

  React.useEffect(() => {
    if (!open) return;
    setTraderId(traders[0]?.id ?? "");
    const first = CHALLENGE_CATALOG[0]!;
    setProductName(first.product);
    setOrderType(first.orderType);
    setPlatform(first.platform);
    setGrossStr(String(first.listPrice));
    setDiscountStr("0");
    setCouponCode("");
    setCouponFeedback(null);
    setAffiliatePartner("");
    setTxid("");
    setSelectedAddons([]);
    setAutoProvision(true);
    setNote("");
    setError(null);
  }, [open, traders]);

  const handleProductChange = (nextName: string) => {
    setProductName(nextName);
    const found = CHALLENGE_CATALOG.find((c) => c.product === nextName);
    if (found) {
      setOrderType(found.orderType);
      setPlatform(found.platform);
      setGrossStr(String(found.listPrice + selectedAddons.length * 45));
    }
  };

  const handleApplyCoupon = (codeOverride?: string) => {
    const code = (codeOverride ?? couponCode).trim();
    if (!code) {
      setCouponFeedback("Enter a coupon code to validate.");
      return;
    }
    const res = validateFirmCoupon(code);
    if (!res.valid || !res.coupon) {
      setCouponFeedback(res.error ?? "Coupon invalid or expired.");
      return;
    }
    const baseGross = Number.parseFloat(grossStr) || 0;
    const discount =
      res.coupon.discountType === "percentage"
        ? Math.round(baseGross * (res.coupon.discountValue / 100))
        : Math.min(baseGross, res.coupon.discountValue);
    setCouponCode(res.coupon.code);
    setDiscountStr(String(discount));
    setCouponFeedback(
      `Applied ${res.coupon.code}: -${res.coupon.discountType === "percentage" ? `${res.coupon.discountValue}%` : `$${res.coupon.discountValue}`} (-$${discount}).`,
    );
  };

  const toggleAddon = (addon: string) => {
    setSelectedAddons((prev) => {
      const next = prev.includes(addon)
        ? prev.filter((a) => a !== addon)
        : [...prev, addon];
      const base =
        CHALLENGE_CATALOG.find((c) => c.product === productName)?.listPrice ?? 0;
      setGrossStr(String(base + next.length * 45));
      return next;
    });
  };

  const grossNum = Number.parseFloat(grossStr) || 0;
  const discountNum = Number.parseFloat(discountStr) || 0;
  const netPreview = Math.max(0, grossNum - discountNum);
  const selectedCatalog =
    CHALLENGE_CATALOG.find((c) => c.product === productName) ??
    CHALLENGE_CATALOG[0]!;
  const existingAllocation = orders
    .filter(
      (o) =>
        o.traderId === traderId &&
        o.status === "paid" &&
        (o.orderType === "Challenge Purchase" ||
          o.orderType === "Bundle" ||
          o.orderType === "Free Retry"),
    )
    .reduce((acc, o) => acc + o.accountSizeUsd, 0);
  const projectedAllocation = existingAllocation + selectedCatalog.accountSizeUsd;
  const exceedsCap = projectedAllocation > MAX_TRADER_ALLOCATION_CAP_USD;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateManualOrderInput({
      traderId,
      product: productName,
      grossAmount: Number.parseFloat(grossStr),
      discountAmount: Number.parseFloat(discountStr || "0"),
      txid,
      note,
    });
    if (err) {
      setError(err);
      return;
    }
    const trader = traders.find((t) => t.id === traderId);
    const catalog =
      CHALLENGE_CATALOG.find((c) => c.product === productName) ??
      CHALLENGE_CATALOG[0]!;
    if (!trader) {
      setError("Selected trader could not be found.");
      return;
    }

    const created = createManualOrder({
      tenantId,
      traderId: trader.id,
      traderName: trader.name,
      traderEmail: trader.email,
      product: catalog.product,
      orderType,
      accountSizeUsd: catalog.accountSizeUsd,
      platform,
      addons: selectedAddons,
      grossAmount: Number.parseFloat(grossStr),
      discountAmount: Number.parseFloat(discountStr || "0"),
      couponCode: couponCode || null,
      method,
      txid,
      autoProvision,
      note,
      actor: operatorName,
      affiliatePartner: affiliatePartner || null,
    });

    toast({
      title: "Manual order created",
      description: `${created.id} recorded for ${trader.name} (${formatCurrencyValue(netPreview, currency)}).`,
    });
    onOpenChange(false);
    onCreated?.(created.id);
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Create Manual Challenge Order"
      description="Issue a VIP bank-wire, OTC crypto, reset, or promotional comp order with full audit logging."
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="font-mono text-xs text-muted-foreground tabular-nums">
            Net Total:{" "}
            <span className="font-semibold text-foreground">
              {formatCurrencyValue(netPreview, currency)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <StitchButton variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </StitchButton>
            <StitchButton
              variant="primary"
              type="submit"
              form="manual-order-form"
            >
              Create Order
            </StitchButton>
          </div>
        </div>
      }
    >
      <form id="manual-order-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="manual-order-trader"
            className="block text-xs font-medium text-foreground"
          >
            Trader
          </label>
          <select
            id="manual-order-trader"
            value={traderId}
            onChange={(e) => setTraderId(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
          >
            {traders.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.email})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="manual-order-product"
              className="block text-xs font-medium text-foreground"
            >
              Challenge Product / SKU
            </label>
            <select
              id="manual-order-product"
              value={productName}
              onChange={(e) => handleProductChange(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
            >
              {CHALLENGE_CATALOG.map((c) => (
                <option key={c.product} value={c.product}>
                  {c.product} — ${c.listPrice}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-order-type"
              className="block text-xs font-medium text-foreground"
            >
              Order Type
            </label>
            <select
              id="manual-order-type"
              value={orderType}
              onChange={(e) => setOrderType(e.target.value as OrderType)}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
            >
              <option value="Challenge Purchase">Challenge Purchase</option>
              <option value="Account Reset">Account Reset</option>
              <option value="Activation Fee">Activation Fee</option>
              <option value="Add-on">Add-on</option>
              <option value="Bundle">Bundle</option>
              <option value="Free Retry">Free Retry</option>
              <option value="Upgrade Delta">Upgrade Delta</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-order-platform"
              className="block text-xs font-medium text-foreground"
            >
              Broker Platform
            </label>
            <select
              id="manual-order-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as BrokerPlatform)}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
            >
              <option value="MT5">MT5</option>
              <option value="DXTrade">DXTrade</option>
              <option value="cTrader">cTrader</option>
            </select>
          </div>
        </div>

        {/* Trader Allocation Cap Warning */}
        {orders.length > 0 ? (
          <div
            className={cn(
              "rounded-lg border px-3 py-2 text-[11px]",
              exceedsCap
                ? "border-destructive/50 bg-destructive/5 text-destructive"
                : "border-border/60 bg-muted/20 text-muted-foreground",
            )}
          >
            Projected active allocation:{" "}
            <span className="font-mono font-semibold text-foreground">
              ${projectedAllocation.toLocaleString()}
            </span>{" "}
            / ${MAX_TRADER_ALLOCATION_CAP_USD.toLocaleString()}
            {exceedsCap ? " — Exceeds firm max allocation cap!" : ""}
          </div>
        ) : null}

        <div>
          <span className="block text-xs font-medium text-foreground">
            Optional Add-ons (+$45 each)
          </span>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {ADDON_OPTIONS.map((addon) => (
              <label
                key={addon}
                className="flex items-center gap-2 rounded-lg border border-border/70 bg-card px-2.5 py-2 text-xs text-foreground"
              >
                <input
                  type="checkbox"
                  checked={selectedAddons.includes(addon)}
                  onChange={() => toggleAddon(addon)}
                  className="h-3.5 w-3.5 rounded border-border"
                />
                {addon}
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="manual-order-gross"
              className="block text-xs font-medium text-foreground"
            >
              Gross (USD)
            </label>
            <input
              id="manual-order-gross"
              type="number"
              min="0"
              step="1"
              value={grossStr}
              onChange={(e) => setGrossStr(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-primary"
            />
          </div>
          <div>
            <label
              htmlFor="manual-order-discount"
              className="block text-xs font-medium text-foreground"
            >
              Discount (USD)
            </label>
            <input
              id="manual-order-discount"
              type="number"
              min="0"
              step="1"
              value={discountStr}
              onChange={(e) => setDiscountStr(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-primary"
            />
          </div>
          <div>
            <label
              htmlFor="manual-order-coupon"
              className="block text-xs font-medium text-foreground"
            >
              Promo / Comp Code
            </label>
            <div className="mt-1 flex gap-1.5">
              <input
                id="manual-order-coupon"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                placeholder="e.g. VIP25"
                className="h-9 flex-1 min-w-0 rounded-lg border border-border bg-background px-2.5 font-mono text-xs uppercase text-foreground outline-none focus:border-primary"
              />
              <StitchButton
                type="button"
                variant="surface"
                onClick={() => handleApplyCoupon()}
                title="Validate & apply coupon from Commercial Policy store"
              >
                <Tag className="h-3.5 w-3.5" />
              </StitchButton>
            </div>
          </div>
        </div>

        {/* Live Firm Coupons Quick-Pick & Feedback */}
        {activeCoupons.length > 0 || couponFeedback ? (
          <div className="space-y-1.5">
            {activeCoupons.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-medium text-muted-foreground">
                  Active firm coupons:
                </span>
                {activeCoupons.slice(0, 5).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleApplyCoupon(c.code)}
                    className="rounded-md border border-border/70 bg-muted/30 px-2 py-0.5 font-mono text-[10px] font-medium text-foreground hover:bg-muted transition-colors"
                  >
                    {c.code} (
                    {c.discountType === "percentage"
                      ? `${c.discountValue}%`
                      : `$${c.discountValue}`}
                    )
                  </button>
                ))}
              </div>
            ) : null}
            {couponFeedback ? (
              <p className="text-[11px] text-muted-foreground">{couponFeedback}</p>
            ) : null}
          </div>
        ) : null}

        <div>
          <label
            htmlFor="manual-order-affiliate"
            className="block text-xs font-medium text-foreground"
          >
            Affiliate Partner Attribution (optional)
          </label>
          <input
            id="manual-order-affiliate"
            value={affiliatePartner}
            onChange={(e) => setAffiliatePartner(e.target.value)}
            placeholder="e.g. ApexFX Media"
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="manual-order-method"
              className="block text-xs font-medium text-foreground"
            >
              Settlement Rail
            </label>
            <select
              id="manual-order-method"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
            >
              <option value="Bank Wire">Bank Wire (Wise Business)</option>
              <option value="Crypto">Crypto (Confirmo USDC)</option>
              <option value="Card">Card (Stripe)</option>
              <option value="Apple Pay">Apple Pay (Checkout.com)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-order-txid"
              className="block text-xs font-medium text-foreground"
            >
              Payment Reference / TXID (required)
            </label>
            <input
              id="manual-order-txid"
              value={txid}
              onChange={(e) => setTxid(e.target.value)}
              placeholder="e.g. WIRE-2026-4410 or COMP-01"
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-primary"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2.5 text-xs font-medium text-foreground">
          <input
            type="checkbox"
            checked={autoProvision}
            onChange={(e) => setAutoProvision(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-border"
          />
          Auto-provision {platform} login & dispatch broker credentials immediately
        </label>

        <div>
          <label
            htmlFor="manual-order-note"
            className="block text-xs font-medium text-foreground"
          >
            Internal Audit Rationale (required)
          </label>
          <textarea
            id="manual-order-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Confirmed incoming Wise wire for VIP trader 100K evaluation."
            className="mt-1 w-full rounded-lg border border-border bg-background p-2.5 text-xs text-foreground outline-none focus:border-primary"
          />
        </div>

        {error ? (
          <p className="text-xs font-medium text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </StitchSheet>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Bulk Provision & Bulk Recovery Confirmation Sheet                       */
/* -------------------------------------------------------------------------- */

export function BulkOrderActionSheet({
  mode,
  orders,
  open,
  onOpenChange,
  operatorName,
  onCompleted,
}: {
  mode: "provision" | "recovery" | null;
  orders: readonly OrderRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  operatorName: string;
  onCompleted: () => void;
}) {
  if (!mode) {
    return (
      <StitchSheet open={false} onOpenChange={onOpenChange} title="Bulk Action">
        <div />
      </StitchSheet>
    );
  }

  const eligible =
    mode === "provision"
      ? orders.filter(
          (o) => o.status === "paid" && !o.provisioned && !o.complianceHold?.active,
        )
      : orders.filter((o) => o.status === "failed" || o.status === "pending");

  const skippedHeldCount =
    mode === "provision"
      ? orders.filter(
          (o) => o.status === "paid" && !o.provisioned && Boolean(o.complianceHold?.active),
        ).length
      : 0;

  const handleConfirm = () => {
    if (mode === "provision") {
      const count = bulkProvisionOrders({ orders: eligible, actor: operatorName });
      toast({
        title: "Bulk provisioning completed",
        description: `Assigned broker logins and sent credentials for ${count} paid order(s)${skippedHeldCount > 0 ? ` (${skippedHeldCount} skipped due to Compliance Hold)` : ""}.`,
      });
    } else {
      const count = bulkSendRecoveryLinks({ orders: eligible, actor: operatorName });
      toast({
        title: "Recovery links dispatched",
        description: `Sent 1-click checkout recovery links to ${count} failed/pending order(s).`,
      });
    }
    onOpenChange(false);
    onCompleted();
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        mode === "provision"
          ? `Bulk Provision Broker Accounts (${eligible.length})`
          : `Bulk Send Payment Recovery Links (${eligible.length})`
      }
      description={
        mode === "provision"
          ? "Only Paid orders without an assigned broker login will be provisioned."
          : "Only Failed and Pending orders will receive a checkout recovery link."
      }
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <StitchButton variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </StitchButton>
          <StitchButton
            variant="primary"
            disabled={eligible.length === 0}
            onClick={handleConfirm}
          >
            {mode === "provision"
              ? `Provision ${eligible.length} Order(s)`
              : `Send ${eligible.length} Link(s)`}
          </StitchButton>
        </div>
      }
    >
      {eligible.length === 0 ? (
        <div className="rounded-xl border border-border/70 bg-muted/20 p-4 text-xs text-muted-foreground">
          None of the {orders.length} selected order(s) qualify for this action.
        </div>
      ) : (
        <div className="divide-y divide-border/60 rounded-xl border border-border/70 bg-card">
          {eligible.map((o) => (
            <div
              key={o.id}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <div className="font-mono font-semibold text-foreground">
                  {o.id} · {o.traderName}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {o.product} ({o.platform}) · {o.paymentProvider}
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-foreground">
                ${o.amount.toFixed(0)}
              </span>
            </div>
          ))}
        </div>
      )}
    </StitchSheet>
  );
}
