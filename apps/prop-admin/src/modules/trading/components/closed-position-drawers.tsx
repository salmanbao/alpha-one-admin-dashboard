"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileWarning,
  Scale,
  ShieldCheck,
  Tag,
  X,
} from "lucide-react";
import {
  formatCurrencyValue,
  formatSignedCurrencyValue,
} from "@pfaas/platform-core";
import { StitchButton, StitchSheet } from "@/components/stitch/stitch";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { priceDecimalsForSymbol } from "@/modules/trading/position-desk-logic";
import {
  COMPLIANCE_RULE_CLAUSES,
  formatHoldDurationPrecise,
  validateComplianceAuditReason,
  validateExecutionDisputeInput,
  validateProfitDeductionInput,
  type ClosedTradeDispute,
  type ComplianceStatus,
  type EnrichedClosedPosition,
} from "@/modules/trading/closed-positions-logic";
import {
  applyProfitDeduction,
  bulkUpdateClosedCompliance,
  logExecutionDispute,
  resolveExecutionDispute,
  setClosedTradeComplianceStatus,
  updateClosedTradeTags,
} from "@/modules/trading/closed-positions-store";

function formatPrice(val: number, symbol: string): string {
  return val.toFixed(priceDecimalsForSymbol(symbol));
}

function formatUtcTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function statusLabel(status: ComplianceStatus): string {
  switch (status) {
    case "approved":
      return "Approved for Payout";
    case "deducted":
      return "Profit Deducted";
    case "voided":
      return "Voided / Excluded";
    case "under-review":
      return "Held for Review";
    case "pending":
    default:
      return "Pending Audit";
  }
}

function statusToneClass(status: ComplianceStatus): string {
  switch (status) {
    case "approved":
      return "text-emerald-600 dark:text-emerald-400";
    case "deducted":
      return "text-amber-600 dark:text-amber-400";
    case "voided":
      return "text-destructive";
    case "under-review":
      return "text-destructive";
    case "pending":
    default:
      return "text-amber-600 dark:text-amber-400";
  }
}

export function downloadClosedTradeTicket(
  trade: EnrichedClosedPosition,
  currency: string,
): void {
  const lines = [
    `POST-TRADE COMPLIANCE & EXECUTION TICKET — ${trade.id}`,
    `Account: ${trade.login} (${trade.traderName}) · ${trade.platform} · ${trade.accountPhase}`,
    `Instrument: ${trade.symbol} (${trade.side.toUpperCase()} ${trade.volume.toFixed(2)} lots · ${trade.executionBook})`,
    `Open: ${formatPrice(trade.entryPrice, trade.symbol)} @ ${formatUtcTimestamp(trade.openedAt)} (Order ${trade.openOrderId})`,
    `Close: ${formatPrice(trade.closePrice, trade.symbol)} (Req: ${formatPrice(trade.requestedClosePrice, trade.symbol)}) @ ${formatUtcTimestamp(trade.closedAt)} (Order ${trade.closeOrderId})`,
    `Hold Duration: ${formatHoldDurationPrecise(trade.holdSeconds)} · Close Reason: ${trade.closeReason}`,
    `Execution Forensics: Slippage ${trade.slippagePips >= 0 ? "+" : ""}${trade.slippagePips.toFixed(1)} pips (${formatSignedCurrencyValue(trade.slippageUsd, currency)}) · Latency ${trade.latencyMs}ms`,
    `Economics: Gross ${formatSignedCurrencyValue(trade.grossPnl, currency)} · Commission ${formatSignedCurrencyValue(trade.commission, currency)} · Swap ${formatSignedCurrencyValue(trade.swap, currency)} · Net ${formatSignedCurrencyValue(trade.netPnl, currency)}`,
    `Compliance Status: ${statusLabel(trade.complianceStatus)} · Deducted: ${formatCurrencyValue(trade.deductedUsd, currency)} · Slippage Credit: ${formatCurrencyValue(trade.slippageCreditUsd, currency)} · Payout Eligible: ${formatSignedCurrencyValue(trade.eligiblePnl, currency)}`,
    `Detected Signals: ${trade.signals.length > 0 ? trade.signals.map((s) => `${s.label} (${s.detail})`).join(" | ") : "None"}`,
  ];
  const blob = new Blob([lines.join("\n") + "\n"], {
    type: "text/plain;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${trade.id}-audit-ticket.txt`;
  a.click();
  URL.revokeObjectURL(url);
  toast({
    title: "Trade audit ticket downloaded",
    description: `${trade.id}-audit-ticket.txt`,
  });
}

/* ═══════════════════════════════════════════════════════════════════════ */
/* 1. Closed Position Post-Trade Audit Drawer                              */
/* ═══════════════════════════════════════════════════════════════════════ */

export function ClosedPositionAuditDrawer({
  trade,
  open,
  onOpenChange,
  currency,
  operatorName,
  canIntervene,
  onNavigate,
}: {
  trade: EnrichedClosedPosition | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currency: string;
  operatorName: string;
  canIntervene: boolean;
  onNavigate: (viewId: string) => void;
}) {
  // Deduction form state
  const [deductAmount, setDeductAmount] = React.useState("");
  const [ruleClause, setRuleClause] = React.useState<string>(COMPLIANCE_RULE_CLAUSES[0]);
  const [deductReason, setDeductReason] = React.useState("");
  const [deductError, setDeductError] = React.useState<string | null>(null);

  // Compliance status form state
  const [targetStatus, setTargetStatus] = React.useState<ComplianceStatus>("approved");
  const [statusReason, setStatusReason] = React.useState("");
  const [clearDeductionOnApprove, setClearDeductionOnApprove] = React.useState(false);
  const [statusError, setStatusError] = React.useState<string | null>(null);

  // Dispute form state
  const [disputeCategory, setDisputeCategory] =
    React.useState<ClosedTradeDispute["category"]>("slippage");
  const [disputeClaimed, setDisputeClaimed] = React.useState("");
  const [disputeSummary, setDisputeSummary] = React.useState("");
  const [disputeCredit, setDisputeCredit] = React.useState("0");
  const [disputeResolutionNote, setDisputeResolutionNote] = React.useState("");
  const [disputeError, setDisputeError] = React.useState<string | null>(null);

  // Tags input
  const [tagInput, setTagInput] = React.useState("");

  React.useEffect(() => {
    if (!trade || !open) return;
    const defaultDeduct =
      trade.netPnl > 0
        ? (trade.deduction?.amountUsd ?? Math.round(trade.netPnl * 100) / 100).toFixed(2)
        : "";
    setDeductAmount(defaultDeduct);
    setRuleClause(trade.deduction?.ruleClause ?? COMPLIANCE_RULE_CLAUSES[0]);
    setDeductReason("");
    setDeductError(null);

    setTargetStatus(
      trade.complianceStatus === "approved" ? "under-review" : "approved",
    );
    setStatusReason("");
    setClearDeductionOnApprove(false);
    setStatusError(null);

    setDisputeCategory("slippage");
    setDisputeClaimed(
      trade.slippageUsd < 0 ? Math.abs(trade.slippageUsd).toFixed(2) : "25.00",
    );
    setDisputeSummary("");
    setDisputeCredit(
      trade.dispute ? trade.dispute.claimedUsd.toFixed(2) : "0",
    );
    setDisputeResolutionNote("");
    setDisputeError(null);
    setTagInput("");
  }, [trade, open]);

  if (!trade) {
    return (
      <StitchSheet open={false} onOpenChange={onOpenChange} title="Trade Audit">
        <div />
      </StitchSheet>
    );
  }

  const handleApplyDeduction = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateProfitDeductionInput({
      amountStr: deductAmount,
      maxDeductible: trade.netPnl,
      ruleClause,
      reason: deductReason,
    });
    if (!res.ok) {
      setDeductError(res.error);
      return;
    }
    setDeductError(null);
    applyProfitDeduction({
      tradeId: trade.id,
      accountId: trade.accountId,
      login: trade.login,
      symbol: trade.symbol,
      amountUsd: res.amountUsd,
      ruleClause,
      reason: deductReason,
      actor: operatorName,
    });
    setDeductReason("");
    toast({
      title: "Profit deduction recorded",
      description: `Deducted ${formatCurrencyValue(res.amountUsd, currency)} from ${trade.symbol} (${trade.login}).`,
    });
  };

  const handleStatusUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateComplianceAuditReason(statusReason);
    if (!res.ok) {
      setStatusError(res.error);
      return;
    }
    setStatusError(null);
    setClosedTradeComplianceStatus({
      tradeId: trade.id,
      accountId: trade.accountId,
      login: trade.login,
      symbol: trade.symbol,
      status: targetStatus,
      reason: res.reason,
      actor: operatorName,
      clearDeductionIfApproved: clearDeductionOnApprove,
    });
    setStatusReason("");
    toast({
      title: "Compliance verdict updated",
      description: `${trade.id} marked as ${statusLabel(targetStatus)}.`,
    });
  };

  const handleOpenDispute = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateExecutionDisputeInput({
      claimedStr: disputeClaimed,
      summary: disputeSummary,
    });
    if (!res.ok) {
      setDisputeError(res.error);
      return;
    }
    setDisputeError(null);
    logExecutionDispute({
      tradeId: trade.id,
      login: trade.login,
      symbol: trade.symbol,
      category: disputeCategory,
      claimedUsd: res.claimedUsd,
      summary: disputeSummary,
      actor: operatorName,
    });
    setDisputeSummary("");
    toast({
      title: "Execution dispute opened",
      description: `Logged ${disputeCategory} claim (${formatCurrencyValue(res.claimedUsd, currency)}) on ${trade.symbol}.`,
    });
  };

  const handleResolveDispute = (outcome: "resolved" | "rejected") => {
    if (!trade.dispute) return;
    const res = validateExecutionDisputeInput({
      claimedStr: String(trade.dispute.claimedUsd),
      creditStr: outcome === "resolved" ? disputeCredit : "0",
      summary: disputeResolutionNote,
    });
    if (!res.ok) {
      setDisputeError(res.error);
      return;
    }
    setDisputeError(null);
    resolveExecutionDispute({
      tradeId: trade.id,
      login: trade.login,
      symbol: trade.symbol,
      outcome,
      creditedUsd: outcome === "resolved" ? res.creditedUsd : 0,
      resolutionNote: disputeResolutionNote,
      actor: operatorName,
    });
    setDisputeResolutionNote("");
    toast({
      title: outcome === "resolved" ? "Dispute resolved" : "Dispute rejected",
      description:
        outcome === "resolved"
          ? `Applied ${formatCurrencyValue(res.creditedUsd, currency)} slippage credit.`
          : `Closed dispute on ${trade.symbol} without adjustment.`,
    });
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tagInput.trim().toLowerCase();
    if (!clean) return;
    updateClosedTradeTags({
      tradeId: trade.id,
      symbol: trade.symbol,
      tags: [...trade.tags, clean],
      actor: operatorName,
    });
    setTagInput("");
  };

  const handleRemoveTag = (tag: string) => {
    updateClosedTradeTags({
      tradeId: trade.id,
      symbol: trade.symbol,
      tags: trade.tags.filter((t) => t !== tag),
      actor: operatorName,
    });
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={`${trade.symbol} · ${trade.side.toUpperCase()} ${trade.volume.toFixed(2)}L`}
      description={`${trade.id} · ${trade.login} (${trade.traderName}) · ${trade.executionBook} · ${statusLabel(trade.complianceStatus)}`}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StitchButton
              variant="surface"
              onClick={() => downloadClosedTradeTicket(trade, currency)}
            >
              <Download className="h-3.5 w-3.5" />
              Export Ticket
            </StitchButton>
            <StitchButton
              variant="surface"
              onClick={() => {
                onOpenChange(false);
                onNavigate(`closed-position-detail?id=${encodeURIComponent(trade.id)}`);
              }}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Full Record
            </StitchButton>
            <StitchButton
              variant="ghost"
              onClick={() => {
                onOpenChange(false);
                onNavigate(`account-workspace?id=${encodeURIComponent(trade.accountId)}`);
              }}
            >
              Account
            </StitchButton>
            <StitchButton
              variant="ghost"
              onClick={() => {
                onOpenChange(false);
                onNavigate(`trader-detail?id=${encodeURIComponent(trade.traderId)}`);
              }}
            >
              Trader
            </StitchButton>
          </div>
          <StitchButton variant="primary" onClick={() => onOpenChange(false)}>
            Done
          </StitchButton>
        </div>
      }
    >
      <div className="space-y-6">
        {/* 4-column hairline telemetry strip (single elevation, no nested cards) */}
        <div className="grid grid-cols-2 divide-y divide-border/70 border-y border-border/70 py-3 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="py-1 sm:pr-4">
            <div className="text-[11px] font-medium text-muted-foreground">
              Realized Net P&L
            </div>
            <div
              className={cn(
                "mt-0.5 font-mono text-base font-semibold tabular-nums",
                trade.netPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
              )}
            >
              {formatSignedCurrencyValue(trade.netPnl, currency)}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              Gross {trade.grossPnl >= 0 ? "+" : "-"}${Math.abs(Math.round(trade.grossPnl)).toLocaleString()} · -${Math.abs(Math.round(trade.commission + trade.swap)).toLocaleString()}
            </div>
          </div>

          <div className="py-1 sm:px-4">
            <div className="text-[11px] font-medium text-muted-foreground">
              Payout-Eligible P&L
            </div>
            <div
              className={cn(
                "mt-0.5 font-mono text-base font-semibold tabular-nums",
                trade.eligiblePnl > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : trade.eligiblePnl < 0
                    ? "text-destructive"
                    : "text-foreground",
              )}
            >
              {formatSignedCurrencyValue(trade.eligiblePnl, currency)}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              {trade.deductedUsd > 0
                ? `Deducted ${formatCurrencyValue(trade.deductedUsd, currency)}`
                : "No deduction"}
              {trade.slippageCreditUsd > 0
                ? ` · +${formatCurrencyValue(trade.slippageCreditUsd, currency)} credit`
                : ""}
            </div>
          </div>

          <div className="py-1 sm:px-4">
            <div className="text-[11px] font-medium text-muted-foreground">
              Execution Slippage
            </div>
            <div
              className={cn(
                "mt-0.5 font-mono text-base font-semibold tabular-nums",
                trade.slippagePips <= -1.5
                  ? "text-destructive"
                  : trade.slippagePips < 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
              )}
            >
              {trade.slippagePips >= 0 ? "+" : ""}
              {trade.slippagePips.toFixed(1)} pips
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              {formatSignedCurrencyValue(trade.slippageUsd, currency)} · {trade.latencyMs}ms
            </div>
          </div>

          <div className="py-1 sm:pl-4">
            <div className="text-[11px] font-medium text-muted-foreground">
              Hold & Exit
            </div>
            <div className="mt-0.5 font-mono text-base font-semibold text-foreground tabular-nums">
              {formatHoldDurationPrecise(trade.holdSeconds)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {trade.closeReason}
              {trade.rMultiple !== null ? ` · ${trade.rMultiple >= 0 ? "+" : ""}${trade.rMultiple}R` : ""}
            </div>
          </div>
        </div>

        {/* Compliance Surveillance Findings */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-foreground">
              Post-Trade Compliance Findings
            </h3>
            <span className={cn("text-xs font-semibold", statusToneClass(trade.complianceStatus))}>
              {statusLabel(trade.complianceStatus)}
            </span>
          </div>

          {trade.signals.length === 0 ? (
            <div className="flex items-center gap-2 border-y border-border/60 py-2.5 text-xs text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                No rule breaches detected across hold-time, macro news, consistency,
                martingale, hedging, or execution telemetry checks.
              </span>
            </div>
          ) : (
            <ul className="divide-y divide-border/60 border-y border-border/60">
              {trade.signals.map((sig) => (
                <li
                  key={sig.code}
                  className="flex items-start justify-between gap-4 py-2.5 text-xs"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className={cn(
                        "mt-0.5 h-3.5 w-3.5 shrink-0",
                        sig.severity === "critical"
                          ? "text-destructive"
                          : "text-amber-600 dark:text-amber-400",
                      )}
                    />
                    <div>
                      <span className="font-semibold text-foreground">
                        {sig.label}
                      </span>
                      <span className="mx-1.5 text-muted-foreground">·</span>
                      <span className="text-muted-foreground">{sig.detail}</span>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 font-mono text-[11px] font-semibold uppercase",
                      sig.severity === "critical"
                        ? "text-destructive"
                        : "text-amber-600 dark:text-amber-400",
                    )}
                  >
                    {sig.severity}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Execution Forensics Grid */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-foreground">
            Execution Forensics & Order Linkage
          </h3>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 border-y border-border/60 py-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-[11px] text-muted-foreground">Entry Price</dt>
              <dd className="font-mono font-medium text-foreground tabular-nums">
                {formatPrice(trade.entryPrice, trade.symbol)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Requested Exit</dt>
              <dd className="font-mono font-medium text-foreground tabular-nums">
                {formatPrice(trade.requestedClosePrice, trade.symbol)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Executed Fill</dt>
              <dd className="font-mono font-medium text-foreground tabular-nums">
                {formatPrice(trade.closePrice, trade.symbol)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Stop Loss / Take Profit</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {trade.stopLoss !== undefined
                  ? formatPrice(trade.stopLoss, trade.symbol)
                  : "—"}{" "}
                /{" "}
                {trade.takeProfit !== undefined
                  ? formatPrice(trade.takeProfit, trade.symbol)
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Order IDs (Open → Close)</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {trade.openOrderId} → {trade.closeOrderId}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Platform / Book</dt>
              <dd className="font-medium text-foreground">
                {trade.platform} · {trade.executionBook}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Opened At</dt>
              <dd className="font-mono text-[11px] text-foreground tabular-nums">
                {formatUtcTimestamp(trade.openedAt)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Closed At</dt>
              <dd className="font-mono text-[11px] text-foreground tabular-nums">
                {formatUtcTimestamp(trade.closedAt)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Account Phase / Size</dt>
              <dd className="text-foreground">
                {trade.accountPhase.replace("_", " ")} ·{" "}
                <span className="font-mono tabular-nums">
                  {formatCurrencyValue(trade.accountSize, currency)}
                </span>
              </dd>
            </div>
          </dl>
        </section>

        {/* Admin Actions: Profit Deduction, Compliance Verdict, Slippage Dispute */}
        {canIntervene ? (
          <div className="space-y-6">
            {/* Profit Deduction / Soft-Breach Adjustment */}
            <form
              onSubmit={handleApplyDeduction}
              className="space-y-3 border-t border-border/70 pt-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Scale className="h-3.5 w-3.5 text-muted-foreground" />
                  Profit Deduction / Soft-Breach Adjustment
                </div>
                {trade.netPnl > 0 ? (
                  <div className="flex items-center gap-1">
                    {[25, 50, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() =>
                          setDeductAmount(
                            ((trade.netPnl * pct) / 100).toFixed(2),
                          )
                        }
                        className="rounded border border-border/80 bg-muted/40 px-2 py-0.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap"
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {trade.netPnl <= 0 ? (
                <p className="text-xs text-muted-foreground">
                  This trade closed at a net loss (
                  {formatSignedCurrencyValue(trade.netPnl, currency)}). Profit
                  deductions apply only to net-profitable trades; use Compliance
                  Verdict below to void or clear.
                </p>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-muted-foreground">
                        Deduction Amount (USD, max {trade.netPnl.toFixed(2)})
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={trade.netPnl}
                        value={deductAmount}
                        onChange={(e) => setDeductAmount(e.target.value)}
                        aria-label="Deduction amount USD"
                        className="h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-primary"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-muted-foreground">
                        Rule Clause
                      </span>
                      <select
                        value={ruleClause}
                        onChange={(e) => setRuleClause(e.target.value)}
                        aria-label="Governing rule clause"
                        className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
                      >
                        {COMPLIANCE_RULE_CLAUSES.map((clause) => (
                          <option key={clause} value={clause}>
                            {clause}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-muted-foreground">
                      Deduction Audit Rationale (required)
                    </span>
                    <input
                      type="text"
                      value={deductReason}
                      onChange={(e) => setDeductReason(e.target.value)}
                      placeholder="e.g. Soft-breach deduction under tick-scalping rule; keep funded account active"
                      aria-label="Deduction audit rationale"
                      className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
                    />
                  </label>

                  {deductError ? (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {deductError}
                    </p>
                  ) : null}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      Recalculates Payout-Eligible P&L and Account Consistency immediately.
                    </span>
                    <StitchButton type="submit" variant="primary">
                      Apply Profit Deduction
                    </StitchButton>
                  </div>
                </>
              )}
            </form>

            {/* Compliance Verdict Switcher */}
            <form
              onSubmit={handleStatusUpdate}
              className="space-y-3 border-t border-border/70 pt-4"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />
                Compliance Verdict
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "approved", label: "Approve for Payout" },
                    { id: "voided", label: "Void / Exclude" },
                    { id: "under-review", label: "Hold for Review" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTargetStatus(opt.id)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap",
                      targetStatus === opt.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {targetStatus === "approved" && trade.deductedUsd > 0 ? (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={clearDeductionOnApprove}
                    onChange={(e) => setClearDeductionOnApprove(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-border"
                  />
                  <span>
                    Reverse active {formatCurrencyValue(trade.deductedUsd, currency)} profit
                    deduction upon approval
                  </span>
                </label>
              ) : null}

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-muted-foreground">
                  Verdict Audit Rationale (required)
                </span>
                <input
                  type="text"
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="e.g. Confirmed manual exit outside macro embargo window"
                  aria-label="Verdict audit rationale"
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
                />
              </label>

              {statusError ? (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {statusError}
                </p>
              ) : null}

              <div className="flex justify-end">
                <StitchButton type="submit" variant="surface">
                  Save Compliance Verdict
                </StitchButton>
              </div>
            </form>

            {/* Execution Slippage / Requote Dispute */}
            <div className="space-y-3 border-t border-border/70 pt-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <FileWarning className="h-3.5 w-3.5 text-muted-foreground" />
                  Execution Slippage & Requote Dispute
                </div>
                {trade.dispute ? (
                  <span className="font-mono text-[11px] font-semibold uppercase text-amber-600 dark:text-amber-400">
                    {trade.dispute.id} · {trade.dispute.status}
                  </span>
                ) : null}
              </div>

              {!trade.dispute ? (
                <form onSubmit={handleOpenDispute} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-muted-foreground">
                        Dispute Category
                      </span>
                      <select
                        value={disputeCategory}
                        onChange={(e) =>
                          setDisputeCategory(
                            e.target.value as ClosedTradeDispute["category"],
                          )
                        }
                        aria-label="Dispute category"
                        className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
                      >
                        <option value="slippage">Adverse Slippage</option>
                        <option value="requote">Bridge Requote / Latency</option>
                        <option value="feed-spike">Liquidity Feed Spike</option>
                        <option value="stop-out">Disputed Stop-Out Fill</option>
                      </select>
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-muted-foreground">
                        Claimed Impact (USD)
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={disputeClaimed}
                        onChange={(e) => setDisputeClaimed(e.target.value)}
                        aria-label="Dispute claimed USD"
                        className="h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-primary"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-muted-foreground">
                      Execution Evidence / Trader Ticket Summary (required)
                    </span>
                    <input
                      type="text"
                      value={disputeSummary}
                      onChange={(e) => setDisputeSummary(e.target.value)}
                      placeholder="e.g. Trader reported 2.4 pip fill variance vs LP midpoint during CPI tick"
                      aria-label="Dispute summary"
                      className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
                    />
                  </label>
                  {disputeError ? (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {disputeError}
                    </p>
                  ) : null}
                  <div className="flex justify-end">
                    <StitchButton type="submit" variant="surface">
                      Open Execution Dispute
                    </StitchButton>
                  </div>
                </form>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                    <span>
                      Category:{" "}
                      <strong className="text-foreground">{trade.dispute.category}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Claimed:{" "}
                      <strong className="font-mono text-foreground tabular-nums">
                        {formatCurrencyValue(trade.dispute.claimedUsd, currency)}
                      </strong>
                    </span>
                    {trade.dispute.status === "resolved" ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Credited:{" "}
                          <strong className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {formatCurrencyValue(trade.dispute.creditedUsd, currency)}
                          </strong>
                        </span>
                      </>
                    ) : null}
                  </div>
                  <p className="text-foreground">{trade.dispute.summary}</p>
                  {trade.dispute.resolutionNote ? (
                    <p className="text-muted-foreground">
                      Resolution: {trade.dispute.resolutionNote}
                    </p>
                  ) : null}

                  {trade.dispute.status === "open" ? (
                    <div className="space-y-2.5 pt-1">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1 text-xs">
                          <span className="font-medium text-muted-foreground">
                            Approved Slippage Credit (USD)
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={trade.dispute.claimedUsd}
                            value={disputeCredit}
                            onChange={(e) => setDisputeCredit(e.target.value)}
                            aria-label="Approved slippage credit USD"
                            className="h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-primary"
                          />
                        </label>
                        <label className="space-y-1 text-xs">
                          <span className="font-medium text-muted-foreground">
                            Resolution Note (required)
                          </span>
                          <input
                            type="text"
                            value={disputeResolutionNote}
                            onChange={(e) => setDisputeResolutionNote(e.target.value)}
                            placeholder="e.g. LP tick dump confirmed 1.8 pip excess slippage"
                            aria-label="Dispute resolution note"
                            className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
                          />
                        </label>
                      </div>
                      {disputeError ? (
                        <p role="alert" className="text-xs font-medium text-destructive">
                          {disputeError}
                        </p>
                      ) : null}
                      <div className="flex justify-end gap-2">
                        <StitchButton
                          variant="surface"
                          onClick={() => handleResolveDispute("rejected")}
                        >
                          Reject Claim
                        </StitchButton>
                        <StitchButton
                          variant="primary"
                          onClick={() => handleResolveDispute("resolved")}
                        >
                          Resolve & Credit
                        </StitchButton>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* Tags */}
            <div className="space-y-2 border-t border-border/70 pt-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                Review Tags
              </div>
              <form onSubmit={handleAddTag} className="flex items-center gap-2">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder="Add audit tag (e.g. payout-q2, cpi-review)…"
                  aria-label="Add audit tag"
                  className="h-8 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
                />
                <StitchButton type="submit" variant="surface">
                  Add Tag
                </StitchButton>
              </form>
              {trade.tags.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  {trade.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 font-mono text-muted-foreground"
                    >
                      <span>#{tag}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="border-t border-border/70 pt-4 text-xs text-muted-foreground">
            Read-only compliance access. Profit deductions, payout exclusions,
            and dispute resolutions require Trading Write or Risk Configure
            permissions.
          </p>
        )}

        {/* Trade Audit Trail */}
        <section className="space-y-2 border-t border-border/70 pt-4">
          <h3 className="text-xs font-semibold text-foreground">
            Post-Trade Audit Trail ({trade.auditTrail.length})
          </h3>
          {trade.auditTrail.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No manual desk interventions recorded on this trade yet.
            </p>
          ) : (
            <ul className="divide-y divide-border/60 border-y border-border/60">
              {trade.auditTrail.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-start justify-between gap-4 py-2 text-xs"
                >
                  <div>
                    <div className="text-foreground">{entry.summary}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {entry.actor}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {formatUtcTimestamp(entry.at).slice(5, 19)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════════════ */
/* 2. Bulk Post-Trade Compliance Action Sheet                              */
/* ═══════════════════════════════════════════════════════════════════════ */

export function BulkComplianceActionSheet({
  open,
  onOpenChange,
  mode,
  targets,
  currency,
  operatorName,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "approve" | "void" | "hold";
  targets: EnrichedClosedPosition[];
  currency: string;
  operatorName: string;
  onComplete: () => void;
}) {
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setReason("");
      setError(null);
    }
  }, [open, mode]);

  const totalNet = targets.reduce((s, t) => s + t.netPnl, 0);
  const titleMap = {
    approve: `Approve ${targets.length} closed trade${targets.length === 1 ? "" : "s"} for payout`,
    void: `Void / exclude ${targets.length} closed trade${targets.length === 1 ? "" : "s"}`,
    hold: `Hold ${targets.length} closed trade${targets.length === 1 ? "" : "s"} for compliance review`,
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateComplianceAuditReason(reason);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    bulkUpdateClosedCompliance({
      trades: targets.map((t) => ({
        tradeId: t.id,
        accountId: t.accountId,
        login: t.login,
        symbol: t.symbol,
        netPnl: t.netPnl,
      })),
      mode,
      reason: res.reason,
      actor: operatorName,
    });
    toast({
      title:
        mode === "approve"
          ? "Trades approved for payout"
          : mode === "void"
            ? "Trades voided from payout"
            : "Trades placed on review hold",
      description: `Updated ${targets.length} closed trade(s) and recorded firm audit log.`,
    });
    onOpenChange(false);
    onComplete();
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      title={titleMap[mode]}
      description={`Aggregate realized net P&L across selection: ${formatSignedCurrencyValue(totalNet, currency)}`}
      footer={
        <>
          <StitchButton variant="surface" onClick={() => onOpenChange(false)}>
            Cancel
          </StitchButton>
          <StitchButton
            variant={mode === "void" ? "destructive" : "primary"}
            onClick={handleSubmit}
          >
            {mode === "approve"
              ? "Confirm Payout Approval"
              : mode === "void"
                ? "Confirm Void / Exclude"
                : "Confirm Hold for Review"}
          </StitchButton>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="divide-y divide-border/60 border-y border-border/60 text-xs">
          {targets.slice(0, 6).map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-3 py-2"
            >
              <div className="min-w-0">
                <span className="font-mono font-semibold text-foreground">
                  {t.symbol}
                </span>
                <span className="mx-1.5 text-muted-foreground">·</span>
                <span className="text-muted-foreground">
                  {t.login} ({t.traderName})
                </span>
              </div>
              <span
                className={cn(
                  "shrink-0 font-mono font-semibold tabular-nums",
                  t.netPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
                )}
              >
                {formatSignedCurrencyValue(t.netPnl, currency)}
              </span>
            </div>
          ))}
          {targets.length > 6 ? (
            <div className="py-2 text-muted-foreground">
              +{targets.length - 6} more closed trades included in this batch
            </div>
          ) : null}
        </div>

        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-foreground">
            Compliance Audit Rationale (required)
          </span>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              mode === "approve"
                ? "e.g. Pre-payout desk check complete; all selected trades comply with hold-time and consistency policy"
                : mode === "void"
                  ? "e.g. Excluded under Section 4.2/4.5 prohibited tick-scalp and macro news window rules"
                  : "e.g. Escalated to senior risk committee pending LP execution review"
            }
            aria-label="Bulk compliance rationale"
            className="w-full rounded-lg border border-border bg-background p-2.5 text-xs text-foreground outline-none focus:border-primary"
          />
        </label>

        {error ? (
          <p role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </form>
    </StitchSheet>
  );
}
