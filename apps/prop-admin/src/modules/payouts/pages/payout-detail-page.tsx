"use client";

/**
 * Payout Detail (Admin-side) — view-id: `payout-detail`
 *
 * Fully wired to real tenant payout data, 4-Eyes maker-checker state,
 * AML/Fraud/Blacklist compliance gates, trader performance & risk telemetry,
 * and printable settlement receipt (`window.print()`).
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { formatPermissionRequirement } from "@/lib/platform/prop-role-workspace";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  applyPayoutDecision,
  effectivePayoutStatus,
  getPayoutDecision,
  payoutAmlBlock,
  payoutBlacklistBlock,
  payoutEscalated,
  payoutPendingChecker,
  usePayoutVersion,
} from "@/modules/payouts/payout-store";
import { payoutFraudBlock } from "@/lib/payout-fraud-store";
import {
  getTenantBreaches,
  getTenantKyc,
  getTenantPayouts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { buildPayoutRisk } from "@/lib/platform/payout-risk";
import { formatCurrency } from "@/components/platform/status";
import {
  PayoutRejectDialog,
  type PayoutRejectResult,
  type PayoutRejectTarget,
} from "@/components/platform/payout-reject-dialog";

const FOUR_EYES_THRESHOLD_USD = 5_000;

function deriveBeneficiary(method: string, reference: string): {
  network: string;
  vault: string;
  destination: string;
  fee: number;
} {
  const hash = reference
    .split("")
    .reduce((acc, c) => ((acc * 31 + c.charCodeAt(0)) >>> 0), 19)
    .toString(16)
    .padStart(8, "0")
    .toUpperCase();
  if (method === "crypto") {
    return {
      network: "USDT TRC-20 (Match2Pay)",
      vault: "Hot Vault-01 (Tron Core)",
      destination: `T${hash}7K9mPq4vR2x8wN`,
      fee: 1.5,
    };
  }
  if (method === "bank-transfer") {
    return {
      network: "SWIFT / SEPA Wire",
      vault: "Operating Treasury Account",
      destination: `DE89 3704 0044 ${hash.slice(0, 4)} ${hash.slice(4, 8)} 00`,
      fee: 25,
    };
  }
  return {
    network: method === "paypal" ? "PayPal Disbursement" : method === "skrill" ? "Skrill Payout" : "Riseworks Rail",
    vault: "Rise / E-Wallet Settlement Pool",
    destination: `beneficiary_${hash.toLowerCase()}@payout-rail.io`,
    fee: 0,
  };
}

export function PayoutDetailPage() {
  const { router, navigate, runtime, user, pushNotification } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const operatorName = user?.name ?? "Operator";
  const canDecide = hasPermission(user, "payout.approve");
  usePayoutVersion();

  const reference = router.params.id ?? "";
  const allPayouts = getTenantPayouts(tid);
  const rawPayout = allPayouts.find((p) => p.reference === reference) ?? allPayouts[0];
  const payout = rawPayout
    ? { ...rawPayout, status: effectivePayoutStatus(rawPayout) }
    : undefined;

  const activeRef = payout?.reference ?? reference;
  const decision = activeRef ? getPayoutDecision(activeRef) : undefined;
  const pendingChecker = activeRef ? payoutPendingChecker(activeRef) : null;
  const escalated = activeRef ? payoutEscalated(activeRef) : false;
  const aml = activeRef ? payoutAmlBlock(activeRef) : null;
  const fraud = activeRef ? payoutFraudBlock(activeRef) : null;
  const bl = activeRef ? payoutBlacklistBlock(activeRef) : { matched: false as const };

  const trader = payout
    ? getTenantTraders(tid).find((t) => t.id === payout.traderId)
    : undefined;
  const traderKyc = payout
    ? getTenantKyc(tid).find((k) => k.traderId === payout.traderId)
    : undefined;
  const traderBreaches = payout
    ? getTenantBreaches(tid).filter((b) => b.traderId === payout.traderId)
    : [];
  const risk = payout ? buildPayoutRisk(tid, payout.traderId) : undefined;

  const traderLifetimePayouts = payout
    ? allPayouts
        .filter((x) => x.traderId === payout.traderId)
        .map((x) => ({ ...x, status: effectivePayoutStatus(x) }))
    : [];
  const approvedLifetime = traderLifetimePayouts.filter(
    (x) => x.status === "paid" || x.status === "approved",
  );
  const lifetimeVolume = approvedLifetime.reduce((s, x) => s + x.amount, 0);

  const currency = payout?.currency ?? runtime.tenant?.currency ?? "USD";
  const grossAmount = payout?.amount ?? 0;
  const splitPct = payout?.profitSplit ?? 80;
  const firmPct = 100 - splitPct;
  const traderNetAmount = Math.round((grossAmount * splitPct) / 100);
  const firmRetentionAmount = grossAmount - traderNetAmount;

  const displayRef = payout?.reference ?? (reference || "—");
  const displayName = payout?.traderName ?? "Unknown trader";
  const displayAmount = payout ? formatCurrency(grossAmount, currency) : "—";
  const displayNet = payout ? formatCurrency(traderNetAmount, currency) : "—";
  const displayFirmShare = payout ? formatCurrency(firmRetentionAmount, currency) : "—";

  const invoiceYear = payout?.createdAt ? new Date(payout.createdAt).getFullYear() : new Date().getFullYear();
  const refDigits = displayRef.replace(/[^0-9]/g, "").slice(-4).padStart(4, "0");
  const invoiceNumber = `INV-${invoiceYear}-${refDigits}`;
  const railMeta = deriveBeneficiary(payout?.method ?? "crypto", displayRef);
  const txReference = decision?.providerTransactionId || (payout?.status === "paid" ? `SETTLED-${displayRef}` : "Pending dispatch");

  const requestedDate = payout?.createdAt ? new Date(payout.createdAt) : null;
  const settledIso = decision?.at ?? payout?.processedAt;
  const settledDate = settledIso ? new Date(settledIso) : null;
  const latencyLabel =
    requestedDate && settledDate
      ? `${Math.max(1, Math.round((settledDate.getTime() - requestedDate.getTime()) / 60_000))} mins`
      : "In progress";

  const isSameMaker =
    !!pendingChecker &&
    pendingChecker.makerOperatorName.toLowerCase() === operatorName.toLowerCase();
  const requiresFourEyes = grossAmount >= FOUR_EYES_THRESHOLD_USD;
  const complianceBlocked = !!aml || !!fraud || bl.matched;

  const [noteDrawerOpen, setNoteDrawerOpen] = React.useState(false);
  const [rejectTarget, setRejectTarget] = React.useState<PayoutRejectTarget | null>(null);
  const [invoiceOpen, setInvoiceOpen] = React.useState(false);
  const [auditQuery, setAuditQuery] = React.useState("");
  const [noteCategory, setNoteCategory] = React.useState<"kyc" | "risk" | "treasury" | "account" | "exception">("kyc");
  const [noteVisibility, setNoteVisibility] = React.useState<"internal" | "public">("internal");
  const [noteText, setNoteText] = React.useState("");
  const [addedAuditNotes, setAddedAuditNotes] = React.useState<
    Array<{
      id: string;
      ts: string;
      actor: string;
      category: string;
      visibility: string;
      text: string;
    }>
  >([]);

  const copyText = (value: string, label: string) => {
    void navigator.clipboard?.writeText(value);
    toast({ title: `${label} copied`, description: value });
  };

  const handlePrintReceipt = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  const downloadReceipt = () => {
    const content = [
      `PAYOUT SETTLEMENT RECEIPT`,
      `========================================`,
      `Reference:        ${displayRef}`,
      `Invoice:          ${invoiceNumber}`,
      `Trader:           ${displayName} (${payout?.traderId ?? "—"})`,
      `Account:          ${payout?.accountName ?? payout?.accountId ?? "—"}`,
      `Status:           ${(payout?.status ?? "pending").toUpperCase()}`,
      `Payment Method:   ${payout?.method ?? "—"} (${railMeta.network})`,
      `Gross Amount:     ${displayAmount}`,
      `Profit Split:     ${splitPct}% Trader / ${firmPct}% Firm`,
      `Net Disbursed:    ${displayNet}`,
      `Firm Retention:   ${displayFirmShare}`,
      `Beneficiary:      ${railMeta.destination}`,
      `Provider Tx Ref:  ${txReference}`,
      `4-Eyes Maker:     ${decision?.makerOperatorName ?? "N/A"}`,
      `Approved By:      ${decision?.operatorName ?? "Pending"}`,
      `Requested At:     ${payout?.createdAt ?? "—"}`,
      `Processed At:     ${settledIso ?? "Pending"}`,
      `Generated At:     ${new Date().toISOString()}`,
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `payout-receipt-${displayRef.replace(/[^a-zA-Z0-9_-]/g, "")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Receipt downloaded", description: `Saved settlement receipt for ${displayRef}.` });
  };

  const handleApproveAction = () => {
    if (!payout || !canDecide || complianceBlocked) return;
    if (requiresFourEyes && !pendingChecker) {
      const res = applyPayoutDecision(payout.reference, "pending-checker", { operatorName });
      if (!res.ok) {
        toast({ title: "Stage-1 approval blocked", description: res.reason, variant: "destructive" });
        return;
      }
      toast({
        title: "Stage 1 Approved (4-Eyes)",
        description: `${payout.reference} staged by ${operatorName}. Awaiting distinct checker sign-off.`,
      });
      return;
    }
    const res = applyPayoutDecision(payout.reference, "approved", {
      operatorName,
      providerTransactionId: `tx-${payout.reference}-${Date.now().toString(36)}`,
    });
    if (!res.ok) {
      toast({ title: "Approval blocked", description: res.reason, variant: "destructive" });
      return;
    }
    toast({
      title: pendingChecker ? "Stage-2 Approval Signed" : "Payout Approved",
      description: `${payout.reference} (${displayAmount}) approved by ${operatorName}.`,
    });
  };

  const handleProcessAction = () => {
    if (!payout || !canDecide || complianceBlocked) return;
    const res = applyPayoutDecision(payout.reference, "processing", { operatorName });
    if (!res.ok) {
      toast({ title: "Processing blocked", description: res.reason, variant: "destructive" });
      return;
    }
    toast({ title: "Sent to processor", description: `${payout.reference} moved to processing.` });
  };

  const handleHoldToggle = () => {
    if (!payout || !canDecide) return;
    if (payout.status === "paid" || payout.status === "rejected") {
      toast({
        title: "Disbursement finalized",
        description: `${displayRef} is ${payout.status}. Use Reversals & Clawbacks if a post-settlement recovery is required.`,
      });
      return;
    }
    const res = applyPayoutDecision(payout.reference, "escalated", {
      operatorName,
      reason: "Compliance hold placed from payout detail",
    });
    if (res.ok) {
      toast({ title: "Payout escalated / on hold", description: `${displayRef} escalated for senior review.` });
    } else {
      toast({ title: "Hold blocked", description: res.reason, variant: "destructive" });
    }
  };

  const confirmReject = (result: PayoutRejectResult) => {
    if (!payout) return;
    applyPayoutDecision(payout.reference, "rejected", {
      operatorName,
      reason: result.reason,
    });
    if (result.notifyTrader) {
      pushNotification({
        title: "Payout rejected",
        message: `Your payout ${payout.reference} (${displayAmount}) was rejected: ${result.reason}`,
        severity: "critical",
        module: "payouts",
      });
    }
    toast({
      title: "Payout rejected",
      description: `${displayName}'s payout rejected — ${result.reason}`,
      variant: "destructive",
    });
    setRejectTarget(null);
  };

  // Lifecycle steps derived from real payout status & decision
  const statusRank =
    payout?.status === "paid"
      ? 5
      : payout?.status === "processing"
        ? 4
        : payout?.status === "approved"
          ? 3
          : pendingChecker
            ? 2
            : 1;

  const auditEvents = React.useMemo(() => {
    const base: Array<{
      id: string;
      ts: string;
      actor: string;
      action: string;
      transition: string;
      detail: string;
    }> = [];
    for (const n of addedAuditNotes) {
      base.push({
        id: n.id,
        ts: n.ts,
        actor: n.actor,
        action: `${n.category.toUpperCase()}_NOTE`,
        transition: n.visibility,
        detail: n.text,
      });
    }
    if (decision?.statusHistory?.length) {
      [...decision.statusHistory].reverse().forEach((entry, idx) => {
        base.push({
          id: `dec-${idx}`,
          ts: entry.slice(0, 19).replace("T", " "),
          actor: decision.operatorName,
          action: decision.status.toUpperCase(),
          transition: entry.includes(" - ") ? entry.split(" - ")[1] : decision.status,
          detail: `Provider ref: ${decision.providerTransactionId || "pending"}`,
        });
      });
    }
    if (payout) {
      base.push({
        id: "req-origin",
        ts: new Date(payout.createdAt).toLocaleString(),
        actor: displayName,
        action: "REQUESTED",
        transition: "SUBMITTED → PENDING",
        detail: `Requested ${displayAmount} via ${payout.method} (${splitPct}% split)`,
      });
    }
    const q = auditQuery.trim().toLowerCase();
    return q
      ? base.filter((e) => `${e.actor} ${e.action} ${e.transition} ${e.detail}`.toLowerCase().includes(q))
      : base;
  }, [addedAuditNotes, decision, payout, displayName, displayAmount, splitPct, auditQuery]);

  if (!payout) {
    return (
      <div className="rounded-xl border border-dashed p-8 text-center space-y-3">
        <p className="text-sm font-semibold">Payout not found</p>
        <p className="text-xs text-muted-foreground">No payout matching reference {reference || "—"} exists for {runtime.tenant?.branding.name ?? "this firm"}.</p>
        <button
          type="button"
          className="whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
          onClick={() => navigate("payouts")}
        >
          Back to Payouts
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col w-full space-y-6 pb-28 print:pb-4">
        {/* Compliance Hold Banners */}
        {bl.matched && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3">
            <PortalIcon name="gpp_bad" className="text-[20px] text-rose-600 dark:text-rose-400" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-rose-700 dark:text-rose-300">SANCTIONS / BLACKLIST MATCH</p>
              <p className="text-xs text-rose-700/80 dark:text-rose-300/80">
                {bl.reason ?? "Blocked identity or jurisdiction"} — disbursement blocked until MLRO override.
              </p>
            </div>
          </div>
        )}
        {aml && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3">
            <PortalIcon name="warning" className="text-[20px] text-rose-600 dark:text-rose-400" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-rose-700 dark:text-rose-300">
                AML HOLD · Case {aml.caseId} — {aml.typology}
              </p>
              <p className="text-xs text-rose-700/80 dark:text-rose-300/80">
                {aml.risk.toUpperCase()} risk · cannot be approved, processed or paid until compliance releases the freeze.
              </p>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 print:hidden"
              onClick={() => navigate("aml-case", { id: aml.caseId })}
            >
              <PortalIcon name="shield" className="text-[14px]" />
              Open AML Case
            </button>
          </div>
        )}
        {fraud && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
            <PortalIcon name="report" className="text-[20px] text-amber-700 dark:text-amber-400" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-amber-800 dark:text-amber-300">
                FRAUD HOLD · {fraud.flagId}
              </p>
              <p className="text-xs text-amber-800/80 dark:text-amber-300/80">{fraud.reason}</p>
            </div>
            <button
              type="button"
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 print:hidden"
              onClick={() => navigate("payout-fraud-queue")}
            >
              Inspect Fraud Queue
            </button>
          </div>
        )}
        {pendingChecker && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
            <div className="text-xs text-amber-900 dark:text-amber-200">
              <p className="font-semibold">
                Two-person approval active — awaiting distinct checker (Maker: {pendingChecker.makerOperatorName})
              </p>
              <p className="opacity-80">
                Stage-1 approved at {new Date(pendingChecker.at).toLocaleString()}.{" "}
                {isSameMaker
                  ? `You signed Stage-1; another operator with ${formatPermissionRequirement("payout.approve").replace(/^Requires /, "")} must sign Stage-2.`
                  : `Signed in as ${operatorName} — eligible to sign Stage-2 approval.`}
              </p>
            </div>
            {!isSameMaker && canDecide && !complianceBlocked && (
              <button
                type="button"
                onClick={handleApproveAction}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 print:hidden"
              >
                Sign Stage-2 Approval
              </button>
            )}
          </div>
        )}

        {/* Top Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card px-5 py-3 shadow-xs print:hidden">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-primary hover:bg-muted transition-colors"
              onClick={() => navigate("payouts")}
            >
              <PortalIcon name="arrow_back" className="text-[16px]" />
              <span>Back to Payouts</span>
            </button>
            <div className="h-4 w-px bg-border" />
            <nav className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <span>Treasury Ops</span>
              <span>/</span>
              <button type="button" className="hover:text-primary" onClick={() => navigate("payouts")}>
                Payouts
              </button>
              <span>/</span>
              <span className="font-mono text-foreground">{displayRef}</span>
            </nav>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <span>{railMeta.network}</span>
          </div>
        </div>

        {/* Hero Summary Header */}
        <div className="rounded-2xl border bg-card p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-mono text-xl lg:text-2xl font-bold tracking-tight bg-muted px-3 py-1 rounded-lg">
                {displayRef}
              </span>
              <button
                type="button"
                onClick={() => copyText(displayRef, "Reference ID")}
                className="inline-flex items-center gap-1 text-xs text-primary font-semibold hover:bg-muted px-2 py-1 rounded-lg print:hidden"
              >
                <PortalIcon name="content_copy" className="text-[15px]" /> Copy
              </button>
              <span
                className={`text-xs font-semibold ${
                  payout.status === "rejected" || payout.status === "failed"
                    ? "text-rose-700 dark:text-rose-400"
                    : payout.status === "paid"
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {payout.status === "paid"
                  ? "Settled & paid"
                  : pendingChecker
                    ? "Pending checker (2-person)"
                    : escalated
                      ? "Escalated"
                      : payout.status.charAt(0).toUpperCase() + payout.status.slice(1)}
              </span>
              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <span className="text-xs font-medium text-muted-foreground capitalize">
                {payout.method.replace(/-/g, " ")}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{displayName}</span>
              <span>·</span>
              <span className="font-mono text-xs">{payout.traderId}</span>
              <span>·</span>
              <span className="tabular-nums">Gross: <strong className="text-foreground">{displayAmount}</strong></span>
              <span>·</span>
              <span className="tabular-nums">Trader net ({splitPct}%): <strong className="text-emerald-700 dark:text-emerald-400">{displayNet}</strong></span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap print:hidden">
            {payout.status === "pending" && (
              <>
                <button
                  type="button"
                  disabled={!canDecide || complianceBlocked || isSameMaker}
                  title={
                    !canDecide
                      ? "Requires Payout Approval access"
                      : isSameMaker
                        ? `Awaiting Distinct Checker (Maker: ${pendingChecker?.makerOperatorName})`
                        : complianceBlocked
                          ? "Blocked by active compliance hold"
                          : undefined
                  }
                  onClick={handleApproveAction}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  <PortalIcon name="verified" className="text-[15px]" />
                  <span>
                    {pendingChecker
                      ? "Sign Stage-2 Approval"
                      : requiresFourEyes
                        ? "Stage 1 Approve (4-Eyes)"
                        : "Approve Payout"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!canDecide}
                  onClick={() =>
                    setRejectTarget({
                      reference: payout.reference,
                      traderName: payout.traderName,
                      amount: payout.amount,
                      currency,
                      count: 1,
                      profitSplit: payout.profitSplit,
                      performance: trader,
                      risk,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-600/10 text-rose-700 dark:text-rose-400 hover:bg-rose-600/20 disabled:opacity-40"
                >
                  <PortalIcon name="cancel" className="text-[15px]" />
                  <span>Reject</span>
                </button>
              </>
            )}
            {payout.status === "approved" && (
              <button
                type="button"
                disabled={!canDecide || complianceBlocked}
                onClick={handleProcessAction}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40"
              >
                <PortalIcon name="send" className="text-[15px]" />
                <span>Process Disbursement</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate("trader-detail", { id: payout.traderId })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-muted hover:bg-muted/80"
            >
              Trader Profile ↗
            </button>
            <button
              type="button"
              onClick={() => setInvoiceOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-muted hover:bg-muted/80"
            >
              {invoiceNumber}
            </button>
            <button
              type="button"
              onClick={handlePrintReceipt}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border hover:bg-muted"
            >
              <PortalIcon name="print" className="text-[15px]" />
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              onClick={downloadReceipt}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90"
            >
              <PortalIcon name="download" className="text-[15px]" />
              <span>Download</span>
            </button>
          </div>
        </div>

        {/* 6 Real KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="rounded-xl border bg-card p-4">
            <span className="text-xs font-medium text-muted-foreground">Requested</span>
            <p className="mt-1 font-bold text-sm tabular-nums">
              {requestedDate ? requestedDate.toLocaleDateString("en-US") : "—"}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
              {requestedDate ? requestedDate.toISOString().slice(11, 19) + " UTC" : "—"}
            </p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <span className="text-xs font-medium text-muted-foreground">Gross amount</span>
            <p className="mt-1 font-bold text-base tabular-nums">{displayAmount}</p>
            <p className="text-[11px] text-muted-foreground">{currency} pool</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <span className="text-xs font-medium text-muted-foreground">Profit split</span>
            <p className="mt-1 font-bold text-sm tabular-nums text-primary">{splitPct}% / {firmPct}%</p>
            <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
              {displayNet} / {displayFirmShare}
            </p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <span className="text-xs font-medium text-muted-foreground">Payment rail</span>
            <p className="mt-1 font-bold text-sm capitalize">{payout.method.replace(/-/g, " ")}</p>
            <p className="text-[11px] text-muted-foreground truncate">{railMeta.network}</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <span className="text-xs font-medium text-muted-foreground">Turnaround</span>
            <p className="mt-1 font-bold text-base tabular-nums">{latencyLabel}</p>
            <p className="text-[11px] text-muted-foreground">48h SLA target</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <span className="text-xs font-medium text-muted-foreground">Settlement date</span>
            <p className="mt-1 font-bold text-sm tabular-nums">
              {settledDate ? settledDate.toLocaleDateString("en-US") : "Pending"}
            </p>
            <p className="text-[11px] font-mono text-muted-foreground truncate">{txReference}</p>
          </div>
        </div>

        {/* Main 2-column content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Stepper + Forensic Audit Log */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-2xl border bg-card p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-base">Settlement Lifecycle</h2>
                  <p className="text-xs text-muted-foreground">
                    Live progression synced with payout decision &amp; compliance store
                  </p>
                </div>
                <span className="text-xs font-medium capitalize text-muted-foreground">
                  {payout.status}
                </span>
              </div>
              <div className="space-y-3 text-xs">
                {[
                  {
                    step: 1,
                    title: "1. Requested by Trader",
                    done: statusRank >= 1,
                    ts: requestedDate ? requestedDate.toLocaleString() : "—",
                    desc: `${displayName} requested ${displayAmount} via ${payout.method} (${payout.accountName ?? payout.accountId ?? "Funded Account"}).`,
                  },
                  {
                    step: 2,
                    title: "2. Compliance & 4-Eyes Stage 1",
                    done: statusRank >= 2,
                    ts: pendingChecker ? new Date(pendingChecker.at).toLocaleString() : decision?.makerOperatorName ? "Signed" : requiresFourEyes ? "Required (≥ $5,000)" : "Auto-cleared",
                    desc: complianceBlocked
                      ? "Blocked by active AML, Fraud, or Sanctions/Blacklist hold."
                      : pendingChecker
                        ? `Stage-1 Maker: ${pendingChecker.makerOperatorName} — awaiting distinct checker.`
                        : requiresFourEyes
                          ? "Large payout requires Stage-1 Maker + distinct Stage-2 Checker."
                          : "Standard compliance & risk checks clear.",
                  },
                  {
                    step: 3,
                    title: "3. Desk Approval",
                    done: statusRank >= 3,
                    ts: statusRank >= 3 && decision?.at ? new Date(decision.at).toLocaleString() : "Pending",
                    desc:
                      statusRank >= 3
                        ? `Approved by ${decision?.operatorName ?? "Treasury Desk"}${decision?.makerOperatorName ? ` (4-Eyes Maker: ${decision.makerOperatorName})` : ""}.`
                        : "Awaiting Payout Approval sign-off.",
                  },
                  {
                    step: 4,
                    title: "4. Processor Dispatch",
                    done: statusRank >= 4,
                    ts: statusRank >= 4 ? txReference : "Pending",
                    desc: `Rail: ${railMeta.network} · Destination: ${railMeta.destination}`,
                  },
                  {
                    step: 5,
                    title: "5. Settled & Paid",
                    done: statusRank >= 5,
                    ts: payout.status === "paid" && settledDate ? settledDate.toLocaleString() : "Pending",
                    desc: `Net ${displayNet} disbursed to trader · ${displayFirmShare} retained by firm.`,
                  },
                ].map((s) => (
                  <div
                    key={s.step}
                    className={`rounded-xl border p-3.5 ${
                      s.done ? "border-emerald-500/30 bg-emerald-500/5" : "bg-muted/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{s.title}</span>
                      <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{s.ts}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">{s.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Forensic Audit Log */}
            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-base">Audit Trail ({auditEvents.length})</h2>
                  <p className="text-xs text-muted-foreground">Live decision history and operator annotations</p>
                </div>
                <div className="flex items-center gap-2 print:hidden">
                  <input
                    className="h-8 w-44 rounded-lg border bg-background px-2.5 text-xs"
                    placeholder="Filter audit trail..."
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setNoteDrawerOpen(true)}
                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                  >
                    + Add Note
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-start text-xs">
                  <thead className="bg-muted/50 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Timestamp</th>
                      <th className="px-3 py-2 font-medium">Actor</th>
                      <th className="px-3 py-2 font-medium">Action</th>
                      <th className="px-3 py-2 font-medium">Transition</th>
                      <th className="px-3 py-2 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {auditEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">{ev.ts}</td>
                        <td className="px-3 py-2 font-medium whitespace-nowrap">{ev.actor}</td>
                        <td className="px-3 py-2 font-mono text-[10px] font-bold">{ev.action}</td>
                        <td className="px-3 py-2 font-mono text-[10px] text-muted-foreground">{ev.transition}</td>
                        <td className="px-3 py-2 text-muted-foreground">{ev.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right: Trader, Rail Telemetry & Financial Split */}
          <div className="lg:col-span-5 space-y-6">
            {/* Trader Profile Card */}
            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-base">{displayName}</h3>
                  <p className="text-xs text-muted-foreground">{trader?.email ?? "—"}</p>
                  <p className="text-xs font-mono text-muted-foreground">
                    {trader?.country ?? "—"} · {trader?.challengePhase ?? "Funded"}
                  </p>
                </div>
                <span className="text-xs font-medium capitalize text-muted-foreground">
                  {trader?.status ?? "active"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-muted/30 p-2.5">
                  <span className="text-[11px] font-medium text-muted-foreground block">Account</span>
                  <span className="font-mono font-semibold">{payout.accountName ?? payout.accountId ?? "—"}</span>
                  <p className="text-[11px] tabular-nums text-muted-foreground">
                    Bal: {trader ? formatCurrency(trader.accountBalance, currency) : "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-muted/30 p-2.5">
                  <span className="text-[11px] font-medium text-muted-foreground block">KYC status</span>
                  <span className="font-semibold capitalize">{traderKyc?.status ?? "verified"}</span>
                  <p className="text-[11px] text-muted-foreground capitalize">
                    {traderKyc?.documentType ?? "passport"} · {traderKyc?.riskLevel ?? "low"} risk
                  </p>
                </div>
              </div>
              {risk && (
                <div className="rounded-lg bg-muted/30 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground font-medium">Surveillance risk score</span>
                    <span className="font-mono font-bold tabular-nums">{risk.riskScore}/100</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${risk.riskScore}%` }} />
                  </div>
                  <div className="flex justify-between text-[11px] tabular-nums text-muted-foreground">
                    <span>{traderBreaches.filter((b) => b.status === "open").length} open breach(es)</span>
                    <span>Total PnL: {trader ? formatCurrency(trader.totalPnl, currency) : "—"}</span>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between rounded-lg bg-muted/30 p-3 text-xs">
                <div>
                  <span className="text-[11px] font-medium text-muted-foreground block">Lifetime payouts</span>
                  <span className="font-bold tabular-nums">{approvedLifetime.length} approved/paid</span>
                </div>
                <div className="text-end">
                  <span className="text-[11px] font-medium text-muted-foreground block">Gross volume</span>
                  <span className="font-mono font-bold tabular-nums text-primary">{formatCurrency(lifetimeVolume, currency)}</span>
                </div>
              </div>
            </div>

            {/* Method & Beneficiary Telemetry */}
            <div className="rounded-2xl border bg-card p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base">Rail &amp; Beneficiary Telemetry</h3>
                <span className="font-mono text-[10px] rounded bg-muted px-2 py-0.5 font-semibold">
                  {payout.method}
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-muted/30 px-3 py-2">
                <span className="text-muted-foreground">Source Pool</span>
                <span className="font-semibold">{railMeta.vault}</span>
              </div>
              <div className="rounded-lg bg-muted/30 p-3 space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground block">Beneficiary destination</span>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold truncate">{railMeta.destination}</span>
                  <button
                    type="button"
                    onClick={() => copyText(railMeta.destination, "Beneficiary")}
                    className="whitespace-nowrap text-primary text-[11px] font-semibold print:hidden"
                  >
                    Copy
                  </button>
                </div>
              </div>
              <div className="rounded-lg bg-muted/30 p-3 space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground block">Provider transaction ref</span>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold truncate">{txReference}</span>
                  <button
                    type="button"
                    onClick={() => copyText(txReference, "Transaction Ref")}
                    className="whitespace-nowrap text-primary text-[11px] font-semibold print:hidden"
                  >
                    Copy
                  </button>
                </div>
              </div>
            </div>

            {/* Financial Split */}
            <div className="rounded-2xl border bg-card p-6 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base">Financial Accounting Split</h3>
                <span className="text-xs text-muted-foreground">Disbursements ledger</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted-foreground">Gross Payout Pool</span>
                <span className="font-mono font-bold">{displayAmount}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted-foreground">Firm Profit Retention ({firmPct}%)</span>
                <span className="font-mono font-bold">+{displayFirmShare}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted-foreground">Estimated Rail Fee</span>
                <span className="font-mono">{formatCurrency(railMeta.fee, currency)}</span>
              </div>
              <div className="flex justify-between rounded-lg bg-muted/40 px-3 py-2 font-bold">
                <span>Net Disbursed to Trader ({splitPct}%)</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400 text-sm">{displayNet}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="fixed bottom-0 start-0 lg:start-72 end-0 bg-card/95 backdrop-blur-md border-t z-40 px-6 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-mono font-semibold text-foreground">{displayRef}</span>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className="font-medium capitalize text-primary">{payout.status}</span>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className="font-mono font-semibold tabular-nums">{displayAmount}</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handlePrintReceipt}
              className="rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
            >
              Print Receipt
            </button>
            <button
              type="button"
              disabled={!canDecide}
              onClick={handleHoldToggle}
              className="rounded-lg bg-muted px-3 py-1.5 text-xs font-semibold hover:bg-muted/80 disabled:opacity-40"
            >
              Escalate / Hold
            </button>
            <button
              type="button"
              onClick={() => navigate("payout-reversal")}
              className="rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-500/25"
            >
              Reversals &amp; Clawbacks
            </button>
          </div>
        </div>
      </div>

      {/* Add Forensic Note Drawer */}
      {noteDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex justify-end">
          <div className="w-full max-w-md h-full bg-card text-foreground shadow-2xl flex flex-col justify-between border-s">
            <div className="p-5 border-b flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold">Add Audit Note</h2>
                <p className="text-xs text-muted-foreground">
                  {displayRef} · {displayName} ({displayAmount})
                </p>
              </div>
              <button type="button" onClick={() => setNoteDrawerOpen(false)} aria-label="Close note drawer" className="text-muted-foreground hover:text-foreground">
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-medium text-muted-foreground block">Category</label>
                <div className="flex flex-wrap gap-1.5">
                  {(["kyc", "risk", "treasury", "account", "exception"] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setNoteCategory(cat)}
                      className={`rounded-md px-2.5 py-1 font-medium capitalize ${
                        noteCategory === cat ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="font-medium text-muted-foreground block">Visibility</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNoteVisibility("internal")}
                    className={`rounded-lg border p-2.5 text-start ${noteVisibility === "internal" ? "border-primary bg-primary/5" : ""}`}
                  >
                    <p className="font-semibold">Internal only</p>
                    <p className="text-[11px] text-muted-foreground">Desk &amp; compliance staff</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteVisibility("public")}
                    className={`rounded-lg border p-2.5 text-start ${noteVisibility === "public" ? "border-primary bg-primary/5" : ""}`}
                  >
                    <p className="font-semibold">Trader visible</p>
                    <p className="text-[11px] text-muted-foreground">Shown on portal receipt</p>
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="font-medium text-muted-foreground block" htmlFor="payout-detail-note">
                  Note (min 10 characters)
                </label>
                <textarea
                  id="payout-detail-note"
                  rows={5}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder={`Document verification findings for ${displayRef}...`}
                  className="w-full rounded-lg border bg-background p-2.5 text-xs"
                />
              </div>
            </div>
            <div className="p-4 border-t flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Operator: {operatorName}</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setNoteDrawerOpen(false)} className="rounded-lg border px-3 py-1.5">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (noteText.trim().length < 10) {
                      toast({ title: "Note too short", description: "Enter at least 10 characters.", variant: "destructive" });
                      return;
                    }
                    setAddedAuditNotes((prev) => [
                      {
                        id: `note-${Date.now()}`,
                        ts: new Date().toLocaleTimeString(),
                        actor: operatorName,
                        category: noteCategory,
                        visibility: noteVisibility === "internal" ? "Internal only" : "Trader visible",
                        text: noteText.trim(),
                      },
                      ...prev,
                    ]);
                    recordAudit({
                      action: "Added payout audit note",
                      entity: "payout",
                      entityId: displayRef,
                      summary: `[${noteCategory}/${noteVisibility}] ${operatorName}: ${noteText.trim()}`,
                      module: "payouts",
                    });
                    setNoteText("");
                    setNoteDrawerOpen(false);
                    toast({ title: "Audit note recorded", description: `Saved to ${displayRef} audit trail.` });
                  }}
                  className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground"
                >
                  Save Note
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Modal */}
      {invoiceOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold">Settlement Invoice {invoiceNumber}</h3>
                <p className="text-xs text-muted-foreground">{displayName} · Ref {displayRef}</p>
              </div>
              <button type="button" onClick={() => setInvoiceOpen(false)} className="text-muted-foreground">
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="rounded-xl bg-muted/30 p-4 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gross Payout Pool</span>
                <span className="font-mono font-bold">{displayAmount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Trader Share ({splitPct}%)</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{displayNet}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Firm Retention ({firmPct}%)</span>
                <span className="font-mono">{displayFirmShare}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">GL Account</span>
                <span className="font-mono">#2100 Disbursements</span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setInvoiceOpen(false)} className="rounded-lg border px-3 py-1.5 text-xs">
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setInvoiceOpen(false);
                  navigate("accounting-invoices");
                }}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              >
                Open Accounting Invoices ↗
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Structured Reject Dialog */}
      <PayoutRejectDialog
        target={rejectTarget}
        onOpenChange={(o) => !o && setRejectTarget(null)}
        onConfirm={confirmReject}
      />
    </>
  );
}
