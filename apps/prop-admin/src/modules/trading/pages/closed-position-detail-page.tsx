"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  Scale,
  ShieldCheck,
} from "lucide-react";
import {
  formatCurrencyValue,
  formatSignedCurrencyValue,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantAccounts,
  getTenantPositions,
} from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import {
  StitchButton,
  StitchCard,
  StitchEmpty,
  StitchPageHeader,
} from "@/components/stitch/stitch";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { priceDecimalsForSymbol } from "@/modules/trading/position-desk-logic";
import {
  getPositionOpsSnapshot,
  usePositionOpsVersion,
} from "@/modules/trading/position-ops-store";
import {
  buildBaseClosedTrades,
  buildEnrichedClosedPositions,
  COMPLIANCE_RULE_CLAUSES,
  formatHoldDurationPrecise,
  validateComplianceAuditReason,
  validateProfitDeductionInput,
  type ComplianceStatus,
} from "@/modules/trading/closed-positions-logic";
import {
  applyProfitDeduction,
  getClosedPositionOpsSnapshot,
  setClosedTradeComplianceStatus,
  useClosedPositionOpsVersion,
} from "@/modules/trading/closed-positions-store";
import { downloadClosedTradeTicket } from "@/modules/trading/components/closed-position-drawers";

function formatPrice(val: number, symbol: string): string {
  return val.toFixed(priceDecimalsForSymbol(symbol));
}

function formatUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function statusDisplay(status: ComplianceStatus): string {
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

export function ClosedPositionDetailPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "Compliance Desk";
  const caps = getTradingRoleCapabilities(runtime.user);
  const canIntervene = caps.canIntervenePositions;

  const openOpsVersion = usePositionOpsVersion();
  const closedOpsVersion = useClosedPositionOpsVersion();

  const [requestedId, setRequestedId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    setRequestedId(params.get("id"));
  }, []);

  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);
  const openPositions = React.useMemo(() => getTenantPositions(tid), [tid]);

  const trades = React.useMemo(() => {
    void openOpsVersion;
    void closedOpsVersion;
    const base = buildBaseClosedTrades(
      tid,
      accounts,
      openPositions,
      getPositionOpsSnapshot(),
    );
    return buildEnrichedClosedPositions(base, getClosedPositionOpsSnapshot());
  }, [tid, accounts, openPositions, openOpsVersion, closedOpsVersion]);

  const trade = React.useMemo(() => {
    if (requestedId) {
      const exact = trades.find((t) => t.id === requestedId);
      if (exact) return exact;
    }
    return trades[0] ?? null;
  }, [trades, requestedId]);

  const [deductAmount, setDeductAmount] = React.useState("");
  const [ruleClause, setRuleClause] = React.useState<string>(COMPLIANCE_RULE_CLAUSES[0]);
  const [deductReason, setDeductReason] = React.useState("");
  const [deductError, setDeductError] = React.useState<string | null>(null);

  const [verdictStatus, setVerdictStatus] = React.useState<ComplianceStatus>("approved");
  const [verdictReason, setVerdictReason] = React.useState("");
  const [verdictError, setVerdictError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!trade) return;
    setDeductAmount(
      trade.netPnl > 0
        ? (trade.deduction?.amountUsd ?? trade.netPnl).toFixed(2)
        : "",
    );
    setRuleClause(trade.deduction?.ruleClause ?? COMPLIANCE_RULE_CLAUSES[0]);
    setVerdictStatus(trade.complianceStatus === "approved" ? "under-review" : "approved");
  }, [trade]);

  if (!trade) {
    return (
      <StitchEmpty
        title="Closed position record not found"
        body="Return to Closed Positions to select a trade record."
        action={
          <StitchButton variant="primary" onClick={() => navigate("closed-positions")}>
            Back to Closed Positions
          </StitchButton>
        }
      />
    );
  }

  const handleDeduction = (e: React.FormEvent) => {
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
      title: "Profit deduction saved",
      description: `Deducted ${formatCurrencyValue(res.amountUsd, currency)} from ${trade.id}.`,
    });
  };

  const handleVerdict = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateComplianceAuditReason(verdictReason);
    if (!res.ok) {
      setVerdictError(res.error);
      return;
    }
    setVerdictError(null);
    setClosedTradeComplianceStatus({
      tradeId: trade.id,
      accountId: trade.accountId,
      login: trade.login,
      symbol: trade.symbol,
      status: verdictStatus,
      reason: res.reason,
      actor: operatorName,
      clearDeductionIfApproved: verdictStatus === "approved",
    });
    setVerdictReason("");
    toast({
      title: "Compliance verdict saved",
      description: `${trade.id} marked as ${statusDisplay(verdictStatus)}.`,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <button
          type="button"
          onClick={() => navigate("closed-positions")}
          className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Closed Positions
        </button>
        <span aria-hidden="true">/</span>
        <span className="font-mono">{trade.id}</span>
      </div>

      <StitchPageHeader
        icon="receipt_long"
        title={`${trade.id} · ${trade.symbol}`}
        subtitle={`${trade.side.toUpperCase()} ${trade.volume.toFixed(2)} lots · ${trade.login} (${trade.traderName}) · ${statusDisplay(trade.complianceStatus)}`}
        actions={
          <>
            <StitchButton
              variant="surface"
              onClick={() => downloadClosedTradeTicket(trade, currency)}
              className="whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download Ticket
            </StitchButton>
            <StitchButton
              variant="surface"
              onClick={() =>
                navigate(`account-workspace?id=${encodeURIComponent(trade.accountId)}`)
              }
              className="whitespace-nowrap shrink-0"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Account Workspace
            </StitchButton>
            <StitchButton
              variant="ghost"
              onClick={() =>
                navigate(`trader-detail?id=${encodeURIComponent(trade.traderId)}`)
              }
              className="whitespace-nowrap shrink-0"
            >
              Trader Profile
            </StitchButton>
          </>
        }
      />

      {/* Hairline Economics & Forensics Summary */}
      <StitchCard>
        <div className="grid grid-cols-2 divide-y divide-border/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="py-1 sm:pr-4">
            <div className="text-[11px] text-muted-foreground">Realized Net P&L</div>
            <div
              className={cn(
                "mt-0.5 font-mono text-lg font-semibold tabular-nums",
                trade.netPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
              )}
            >
              {formatSignedCurrencyValue(trade.netPnl, currency)}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              Gross {formatSignedCurrencyValue(trade.grossPnl, currency)} · Fees{" "}
              {formatSignedCurrencyValue(trade.commission + trade.swap, currency)}
            </div>
          </div>

          <div className="py-1 sm:px-4">
            <div className="text-[11px] text-muted-foreground">Payout-Eligible P&L</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-foreground tabular-nums">
              {formatSignedCurrencyValue(trade.eligiblePnl, currency)}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              Deducted {formatCurrencyValue(trade.deductedUsd, currency)}
              {trade.slippageCreditUsd > 0
                ? ` · +${formatCurrencyValue(trade.slippageCreditUsd, currency)} credit`
                : ""}
            </div>
          </div>

          <div className="py-1 sm:px-4">
            <div className="text-[11px] text-muted-foreground">Execution Slippage</div>
            <div
              className={cn(
                "mt-0.5 font-mono text-lg font-semibold tabular-nums",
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
            <div className="text-[11px] text-muted-foreground">Hold & Exit</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-foreground tabular-nums">
              {formatHoldDurationPrecise(trade.holdSeconds)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {trade.closeReason}
              {trade.rMultiple !== null ? ` · ${trade.rMultiple}R` : ""}
            </div>
          </div>
        </div>
      </StitchCard>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Execution Forensics & Compliance Findings */}
        <StitchCard className="space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Execution Forensics & Order Linkage
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2.5 border-t border-border/70 pt-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Entry Price</dt>
                <dd className="font-mono font-medium text-foreground tabular-nums">
                  {formatPrice(trade.entryPrice, trade.symbol)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Requested → Filled Exit</dt>
                <dd className="font-mono font-medium text-foreground tabular-nums">
                  {formatPrice(trade.requestedClosePrice, trade.symbol)} →{" "}
                  {formatPrice(trade.closePrice, trade.symbol)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Stop Loss / Take Profit</dt>
                <dd className="font-mono text-foreground tabular-nums">
                  {trade.stopLoss !== undefined ? formatPrice(trade.stopLoss, trade.symbol) : "—"} /{" "}
                  {trade.takeProfit !== undefined
                    ? formatPrice(trade.takeProfit, trade.symbol)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Book / Platform</dt>
                <dd className="text-foreground">
                  {trade.executionBook} · {trade.platform}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Open / Close Orders</dt>
                <dd className="font-mono text-foreground tabular-nums">
                  {trade.openOrderId} → {trade.closeOrderId}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Opened / Closed (UTC)</dt>
                <dd className="font-mono text-[11px] text-foreground tabular-nums">
                  {formatUtc(trade.openedAt).slice(5, 19)} → {formatUtc(trade.closedAt).slice(5, 19)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="border-t border-border/70 pt-4">
            <h2 className="text-sm font-semibold text-foreground">
              Compliance Signals ({trade.signals.length})
            </h2>
            {trade.signals.length === 0 ? (
              <div className="mt-2.5 flex items-center gap-2 text-xs text-muted-foreground">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>No automated rule violations detected on this closed trade.</span>
              </div>
            ) : (
              <ul className="mt-2.5 divide-y divide-border/60">
                {trade.signals.map((sig) => (
                  <li key={sig.code} className="flex items-start gap-2 py-2 text-xs">
                    <AlertTriangle
                      className={cn(
                        "mt-0.5 h-3.5 w-3.5 shrink-0",
                        sig.severity === "critical"
                          ? "text-destructive"
                          : "text-amber-600 dark:text-amber-400",
                      )}
                    />
                    <div>
                      <span className="font-semibold text-foreground">{sig.label}</span>
                      <span className="mx-1.5 text-muted-foreground">·</span>
                      <span className="text-muted-foreground">{sig.detail}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </StitchCard>

        {/* Compliance Controls & Immutable Audit Trail */}
        <StitchCard className="space-y-5">
          {canIntervene ? (
            <>
              <form onSubmit={handleVerdict} className="space-y-3">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                  Compliance Verdict
                </div>
                <div className="flex flex-wrap gap-1.5">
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
                      onClick={() => setVerdictStatus(opt.id)}
                      className={cn(
                        "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap",
                        verdictStatus === opt.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={verdictReason}
                  onChange={(e) => setVerdictReason(e.target.value)}
                  placeholder="Required audit rationale…"
                  aria-label="Compliance verdict rationale"
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
                />
                {verdictError ? (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {verdictError}
                  </p>
                ) : null}
                <div className="flex justify-end">
                  <StitchButton type="submit" variant="primary">
                    Save Verdict
                  </StitchButton>
                </div>
              </form>

              {trade.netPnl > 0 ? (
                <form
                  onSubmit={handleDeduction}
                  className="space-y-3 border-t border-border/70 pt-4"
                >
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Scale className="h-4 w-4 text-muted-foreground" />
                    Profit Deduction
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={trade.netPnl}
                      value={deductAmount}
                      onChange={(e) => setDeductAmount(e.target.value)}
                      aria-label="Profit deduction amount"
                      className="h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-primary"
                    />
                    <select
                      value={ruleClause}
                      onChange={(e) => setRuleClause(e.target.value)}
                      aria-label="Profit deduction rule clause"
                      className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
                    >
                      {COMPLIANCE_RULE_CLAUSES.map((clause) => (
                        <option key={clause} value={clause}>
                          {clause}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={deductReason}
                    onChange={(e) => setDeductReason(e.target.value)}
                    placeholder="Required deduction rationale…"
                    aria-label="Profit deduction rationale"
                    className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-primary"
                  />
                  {deductError ? (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {deductError}
                    </p>
                  ) : null}
                  <div className="flex justify-end">
                    <StitchButton type="submit" variant="surface">
                      Apply Deduction
                    </StitchButton>
                  </div>
                </form>
              ) : null}
            </>
          ) : null}

          <div className="border-t border-border/70 pt-4">
            <h2 className="text-sm font-semibold text-foreground">
              Immutable Trade Audit Trail ({trade.auditTrail.length})
            </h2>
            {trade.auditTrail.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                No post-trade interventions recorded on this trade yet. Ledger
                records are immutable and cannot be deleted.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-border/60">
                {trade.auditTrail.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-start justify-between gap-3 py-2 text-xs"
                  >
                    <div>
                      <div className="text-foreground">{entry.summary}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {entry.actor}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {formatUtc(entry.at).slice(5, 19)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </StitchCard>
      </div>
    </div>
  );
}
