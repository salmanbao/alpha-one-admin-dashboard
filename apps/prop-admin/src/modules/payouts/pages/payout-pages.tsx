"use client";

import { useMemo, useState, useEffect, useSyncExternalStore } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { makeTermResolver, plural, resolveTermsInString } from "@/lib/platform/terminology";
import {
  getTenantPayouts,
  getTraderPayouts,
  getTraderForUser,
  getTenantTraders,
  getTenantBreaches,
  getTenantTransactions,
  type Payout,
} from "@/lib/platform/mock-data";
import { buildPayoutRisk, worstPayoutRisk } from "@/lib/platform/payout-risk";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  applyPayoutDecision,
  effectivePayoutStatus,
  payoutAmlBlock,
  payoutBlacklistBlock,
  payoutEscalated,
  payoutPendingChecker,
  usePayoutVersion,
} from "@/modules/payouts/payout-store";
import { payoutFraudBlock, usePayoutFraudFlags } from "@/lib/payout-fraud-store";
import { useLifecycleLog } from "@pfaas/lifecycle";
import {
  getAccountPayoutLock,
  getAccountPayoutLocksVersion,
  releaseAccountPayoutLock,
  setAccountPayoutLock,
  subscribeAccountPayoutLocks,
} from "@pfaas/platform-core";
import {
  buildPayoutRuleContext,
  firstMatchingRule,
  payoutAutomationStamp,
  readPayoutRules,
  usePayoutRules,
} from "@/modules/payouts/payout-rules-store";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { useRowSelection, BulkActionsBar } from "@/components/platform/selection";
import { SavedViewsBar } from "@/components/platform/saved-views-bar";
import { useSavedViews } from "@/lib/platform/saved-views";
import { formatCurrency } from "@/components/platform/status";
import { ExplainableStateBadge } from "@/components/platform/state-explanations";

import { PayoutReviewActions } from "@/components/platform/contextual-actions";
import { AttentionCenter } from "@/components/platform/attention-center";
import { EmptyState } from "@/components/platform/guards";
import { Wallet, Banknote, Clock, CheckCircle2, Timer, ExternalLink, AlertTriangle, FileSearch, ShieldCheck, UserCheck, Lock, Unlock } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { toast } from "@/hooks/use-toast";
import {
  PayoutRejectDialog,
  type PayoutRejectTarget,
  type PayoutRejectResult,
} from "@/components/platform/payout-reject-dialog";
import { TraderPerformanceChip, type PayoutTraderPerformance } from "@/components/platform/trader-performance-chip";

/**
 * R9 W2 UC-O8 — references whose overdue promise already raised an
 * operator notification this session (module scope: survives page
 * remounts, so re-visiting the queue never re-fires the same alert).
 */
const slaAlertedRefs = new Set<string>();

/** Large payout threshold requiring 4-Eyes Maker-Checker dual sign-off. */
const FOUR_EYES_THRESHOLD_USD = 5_000;

/** Interactive Payout Risk Attestation items required in Trade Review before approval. */
const TRADE_REVIEW_ATTESTATIONS = [
  { id: "ip-vpn", label: "IP / VPN overlap verified (no unauthorized datacenter or shared proxy cluster)" },
  { id: "tick-scalping", label: "Tick-scalping (<30s hold duration) check reviewed and clean" },
  { id: "consistency", label: "Consistency score & best-day profit share within program limits" },
  { id: "news-fills", label: "±5m High-impact news window fills audited against rule book" },
  { id: "copy-cluster", label: "Copy-trade / cross-account hedging cluster check passed" },
  { id: "kyc-beneficiary", label: "KYC identity & beneficiary wallet / bank name ownership match" },
] as const;

/**
 * Pending-Payout Account Lock control — places the trader's funded account
 * into close-only / read-only protection in the Trader Portal & Web Terminal
 * until finance approves or releases the lock.
 */
function PayoutAccountLockButton({
  p,
  operatorName,
  mobileFullWidth = false,
}: {
  p: Payout;
  operatorName: string;
  mobileFullWidth?: boolean;
}) {
  const lockVersion = useSyncExternalStore(
    subscribeAccountPayoutLocks,
    getAccountPayoutLocksVersion,
    () => 0,
  );
  const accountKey = p.accountName || p.traderId;
  const activeLock = useMemo(() => {
    void lockVersion;
    return getAccountPayoutLock(accountKey);
  }, [accountKey, lockVersion]);

  const toggleLock = () => {
    if (activeLock) {
      releaseAccountPayoutLock(accountKey);
      toast({
        title: "Account trading lock released",
        description: `${p.traderName} (${accountKey}) can resume opening new positions in Trader Portal.`,
      });
    } else {
      setAccountPayoutLock({
        accountId: accountKey,
        payoutId: p.reference,
        requestedAmountUsd: p.amount,
        reason: `Pending payout review (${p.reference}) — new entries paused to protect withdrawable equity.`,
        lockedBy: operatorName,
      });
      toast({
        title: "Account locked for pending payout",
        description: `${p.traderName} (${accountKey}) is now in Close-Only protection across Trader Portal & Web Terminal.`,
      });
    }
  };

  return (
    <Button
      type="button"
      size="sm"
      variant={activeLock ? "secondary" : "outline"}
      data-testid={`payout-lock-btn-${p.reference}`}
      onClick={(e) => {
        e.stopPropagation();
        toggleLock();
      }}
      className={cn(
        "whitespace-nowrap text-xs",
        mobileFullWidth ? "min-h-[44px] flex-1" : "h-7 px-2",
        activeLock &&
          "border-amber-500/40 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:text-amber-300",
      )}
    >
      {activeLock ? (
        <>
          <Unlock className="me-1 h-3.5 w-3.5" />
          Unlock Acct
        </>
      ) : (
        <>
          <Lock className="me-1 h-3.5 w-3.5" />
          Lock Trading
        </>
      )}
    </Button>
  );
}

/**
 * PRD §4.9 — Reject requires a reason (onReject(reason)). Uses the
 * shared PayoutRejectDialog (audit fix #3): structured category +
 * required detail + optional internal comment + notify-trader toggle,
 * so every reject surface records the same audit-trail shape. The
 * target carries the profit split + performance snapshot (audit X
 * #1/#5) so the dialog can show the payout calculation.
 */function PayoutRejectButton({ p, perf }: { p: Payout; perf?: PayoutTraderPerformance }) {
  const { user, pushNotification } = usePlatform();
  const [rejectTarget, setRejectTarget] = useState<PayoutRejectTarget | null>(null);
  // In-page guard — rejecting is a payout decision, not just a view.
  const canDecide = hasPermission(user, "payout.approve");

  const confirmReject = (result: PayoutRejectResult) => {
    applyPayoutDecision(p.reference, "rejected", { reason: result.reason });
    if (result.notifyTrader) {
      pushNotification({
        title: "Payout rejected",
        message: `Your payout ${p.reference} (${formatCurrency(p.amount, p.currency)}) was rejected: ${result.reason}`,
        severity: "critical",
        module: "payouts",
      });
    }
    toast({
      title: "Payout rejected",
      description: `${p.traderName}'s payout was rejected — ${result.reason}${result.notifyTrader ? "" : " (trader not notified)"}`,
      variant: "destructive",
    });
    setRejectTarget(null);
  };

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        disabled={!canDecide}
        title={canDecide ? undefined : "Requires Payout Approval access"}
        className="whitespace-nowrap text-rose-600 hover:text-rose-700"
        onClick={() =>
          setRejectTarget({
            reference: p.reference,
            traderName: p.traderName,
            amount: p.amount,
            currency: p.currency,
            count: 1,
            profitSplit: p.profitSplit,
            performance: perf,
            // Risk context (audit #3) — breaches, score and account
            // health alongside the reason, so the reject dialog shows
            // what the reviewer is acting on.
            risk: buildPayoutRisk(p.tenantId, p.traderId),
          })
        }
      >
        Reject
      </Button>
      <PayoutRejectDialog
        target={rejectTarget}
        onOpenChange={(o) => !o && setRejectTarget(null)}
        onConfirm={confirmReject}
      />
    </>
  );
}

const payoutExportColumns = (
  traderTerm: string,
): Array<{ key: string; header: string; value: (p: Payout) => string | number }> => [
  { key: "reference", header: "Reference", value: (p: Payout) => p.reference },
  { key: "traderName", header: traderTerm, value: (p: Payout) => p.traderName },
  { key: "amount", header: "Amount", value: (p: Payout) => p.amount },
  { key: "currency", header: "Currency", value: (p: Payout) => p.currency },
  { key: "method", header: "Method", value: (p: Payout) => p.method },
  { key: "profitSplit", header: "Profit Split %", value: (p: Payout) => p.profitSplit },
  { key: "status", header: "Status", value: (p: Payout) => p.status },
  { key: "createdAt", header: "Requested", value: (p: Payout) => p.createdAt },
  { key: "processedAt", header: "Processed", value: (p: Payout) => p.processedAt ?? "" },
];

function PayoutsTable({
  filter,
  toolbar,
}: {
  filter: (p: Payout) => boolean;
  toolbar?: React.ReactNode;
}) {
  const { runtime, tenant, user } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  // In-page guard — the queue is visible with payout.read, but every
  // decision button (approve/reject/escalate/process) needs payout.approve.
  const canDecide = hasPermission(user, "payout.approve");
  const decideTitle = canDecide ? undefined : "Requires Payout Approval access";
  // Round 7: trader application users see only THEIR OWN payouts; admins
  // see the whole-tenant list.
  const trader = getTraderForUser(user);
  // Subscribe to in-session decisions so approve/reject from any surface
  // (review cards, dashboard widget, other tables) re-renders here.
  usePayoutVersion();
  // R2-W3-01 — trader-app payout requests land as lifecycle events; the
  // queue re-renders when one arrives instead of waiting for a reload.
  useLifecycleLog();
  const pays = (trader ? getTraderPayouts(trader.id) : getTenantPayouts(tid))
    .map((p) => ({ ...p, status: effectivePayoutStatus(p) }))
    .filter(filter);
  // Trader performance lookup — payout reviewers see recent performance
  // inline (audit #3 fix #2) instead of cross-referencing trader screens.
  const perfByTrader = useMemo(() => {
    const m = new Map<string, ReturnType<typeof getTenantTraders>[number]>();
    for (const t of getTenantTraders(tid)) m.set(t.id, t);
    return m;
  }, [tid]);

  const columns: Column<Payout>[] = [
    { key: "reference", header: "Reference", cell: (p) => (
      <span className="flex items-center gap-1.5">
        <span className="font-mono text-xs">{p.reference}</span>
        {p.source ? (
          <span className="text-[11px] font-medium text-muted-foreground" title="Submitted via the trader portal">
            · Portal
          </span>
        ) : null}
      </span>
    ), sortValue: (p) => p.reference },
    { key: "account", header: term("trader"), cell: (p) => <span className="font-medium">{p.accountName}</span>, sortValue: (p) => p.accountName ?? "" },
    { key: "amount", header: "Amount", numeric: true, cell: (p) => <span className="font-semibold tabular-nums">{formatCurrency(p.amount, p.currency)}</span>, sortValue: (p) => p.amount },
    {
      // Audit #3 fix #2 — performance context for the payout decision.
      key: "performance",
      header: "Performance",
      cell: (p) => <TraderPerformanceChip trader={perfByTrader.get(p.traderId)} compact />,
      sortValue: (p) => perfByTrader.get(p.traderId)?.totalPnl ?? 0,
    },
    { key: "method", header: "Method", cell: (p) => p.method, sortValue: (p) => p.method },
    { key: "split", header: "Split", numeric: true, cell: (p) => <span className="tabular-nums">{p.profitSplit}%</span>, sortValue: (p) => p.profitSplit },
    {
      key: "status",
      header: "Status",
      cell: (p) => {
        // R7 I4 — surface the automation stamp so an operator can see
        // which rule decided (or escalated) this row.
        const auto = payoutAutomationStamp(p.reference);
        const bl = payoutBlacklistBlock(p.reference);
        const pendingChecker = payoutPendingChecker(p.reference);
        return (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <ExplainableStateBadge status={p.status} entityType="payout" />
            {pendingChecker ? (
              <span
                className="text-[11px] font-medium text-amber-700 dark:text-amber-300"
                title={`Stage-1 approved by ${pendingChecker.makerOperatorName} at ${new Date(pendingChecker.at).toLocaleString()}`}
              >
                · Awaiting checker ({pendingChecker.makerOperatorName})
              </span>
            ) : p.status === "pending" && p.amount >= FOUR_EYES_THRESHOLD_USD ? (
              <span className="text-[11px] font-medium text-sky-700 dark:text-sky-400">
                · 4-Eyes required
              </span>
            ) : null}
            {bl.matched ? (
              <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400" title={bl.reason}>
                · Sanctions match
              </span>
            ) : null}
            {payoutEscalated(p.reference) ? (
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                · Escalated{auto?.ruleName ? ` (${auto.ruleName})` : ""}
              </span>
            ) : auto ? (
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                · Auto ({auto.ruleName})
              </span>
            ) : null}
          </div>
        );
      },
      sortValue: (p) => p.status,
    },
    { key: "created", header: "Requested", cell: (p) => <span className="text-xs tabular-nums text-muted-foreground">{new Date(p.createdAt).toLocaleDateString("en-US")}</span>, sortValue: (p) => p.createdAt },
    {
      // PRD §4.9 — row drill-down into the payout detail view (audit trail,
      // timeline, reverse-payout action). Primary click → overlay sheet on
      // top of the queue; the icon → same screen in a new browser tab.
      key: "detail",
      header: "",
      cell: (p) => (
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={(e) => { e.stopPropagation(); openPanel("payout-detail", { id: p.reference }); }}>
            Details
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Open payout ${p.reference} in a new tab`}
            title="Open in new tab"
            className="h-7 w-7 p-0"
            onClick={(e) => { e.stopPropagation(); openViewInNewTab("payout-detail", { id: p.reference }); }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
    ...(canDecide
      ? [
          {
            key: "actions",
            header: "Actions",
            cell: (p: Payout) => {
              const aml = payoutAmlBlock(p.reference);
              const fraud = payoutFraudBlock(p.reference);
              const bl = payoutBlacklistBlock(p.reference);
              const pendingChecker = payoutPendingChecker(p.reference);
              const operatorName = user?.name ?? "Operator";
              const isSameMaker =
                !!pendingChecker &&
                pendingChecker.makerOperatorName.toLowerCase() === operatorName.toLowerCase();
              const requiresFourEyes = p.amount >= FOUR_EYES_THRESHOLD_USD;
              const heldTitle = bl.matched
                ? `Sanctions / Blacklist Match — ${bl.reason}`
                : fraud
                  ? `${fraud.reason} — approval blocked until cleared (payout-fraud-queue)`
                  : aml
                    ? `AML hold ${aml.caseId} — approval blocked until released (compliance.aml.approve)`
                    : isSameMaker
                      ? `Awaiting Distinct Checker (Maker: ${pendingChecker.makerOperatorName}) — switch to a different operator to sign Stage-2`
                      : decideTitle;
              return p.status === "pending" ? (
                <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                  {pendingChecker ? (
                    <Button
                      size="sm"
                      variant="default"
                      className="whitespace-nowrap"
                      disabled={!canDecide || !!aml || !!fraud || bl.matched || isSameMaker}
                      title={heldTitle}
                      onClick={() => {
                        const result = applyPayoutDecision(p.reference, "approved", {
                          operatorName,
                          providerTransactionId: `tx-${p.reference}-${Date.now().toString(36)}`,
                        });
                        if (!result.ok) {
                          toast({
                            title: "Stage-2 approval blocked",
                            description: `${result.caseId} — ${result.reason}`,
                            variant: "destructive",
                          });
                          return;
                        }
                        toast({
                          title: "Stage-2 Approval Signed",
                          description: `${p.traderName} payout cleared 4-Eyes (Maker: ${pendingChecker.makerOperatorName}, Checker: ${operatorName}).`,
                        });
                      }}
                    >
                      <UserCheck className="mr-1 h-3.5 w-3.5" />
                      Sign Stage-2 Approval
                    </Button>
                  ) : requiresFourEyes ? (
                    <Button
                      size="sm"
                      variant="default"
                      className="whitespace-nowrap"
                      disabled={!canDecide || !!aml || !!fraud || bl.matched}
                      title={heldTitle}
                      onClick={() => {
                        const result = applyPayoutDecision(p.reference, "pending-checker", {
                          operatorName,
                        });
                        if (!result.ok) {
                          toast({
                            title: "Stage-1 approval blocked",
                            description: `${result.caseId} — ${result.reason}`,
                            variant: "destructive",
                          });
                          return;
                        }
                        toast({
                          title: "Stage 1 Approved (4-Eyes)",
                          description: `${p.reference} staged by ${operatorName} — awaiting distinct checker sign-off.`,
                        });
                      }}
                    >
                      <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                      Stage 1 Approve (4-Eyes)
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="default"
                      className="whitespace-nowrap"
                      disabled={!canDecide || !!aml || !!fraud || bl.matched}
                      title={heldTitle}
                      onClick={() => {
                        const result = applyPayoutDecision(p.reference, "approved", {
                          operatorName,
                          providerTransactionId: `tx-${p.reference}-${Date.now().toString(36)}`,
                        });
                        if (!result.ok) {
                          toast({
                            title: bl.matched
                              ? "Sanctions / Blacklist Match"
                              : fraud
                                ? "Approval blocked by fraud hold"
                                : "Approval blocked by AML hold",
                            description: `${result.caseId} — ${result.reason}`,
                            variant: "destructive",
                          });
                          return;
                        }
                        toast({ title: "Approved", description: `${p.traderName} payout approved.` });
                      }}
                    >
                      Approve
                    </Button>
                  )}
                  <PayoutRejectButton p={p} perf={perfByTrader.get(p.traderId)} />
                  {!payoutEscalated(p.reference) ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!canDecide}
                      title={decideTitle}
                      className="whitespace-nowrap text-amber-700 hover:text-amber-800"
                      onClick={() => {
                        applyPayoutDecision(p.reference, "escalated", { operatorName });
                        toast({
                          title: "Payout escalated",
                          description: `${p.traderName}'s payout escalated for senior approval.`,
                        });
                      }}
                    >
                      Escalate
                    </Button>
                  ) : null}
                </div>
              ) : p.status === "approved" ? (
                <Button
                  size="sm"
                  className="whitespace-nowrap"
                  disabled={!canDecide || !!aml || !!fraud || bl.matched}
                  title={heldTitle}
                  onClick={(e) => {
                    e.stopPropagation();
                    const result = applyPayoutDecision(p.reference, "processing", { operatorName });
                    if (!result.ok) {
                      toast({
                        title: bl.matched
                          ? "Sanctions / Blacklist Match"
                          : fraud
                            ? "Processing blocked by fraud hold"
                            : "Processing blocked by AML hold",
                        description: `${result.caseId} — ${result.reason}`,
                        variant: "destructive",
                      });
                      return;
                    }
                    toast({
                      title: "Payout processing",
                      description: `${p.traderName}'s payout sent to the payment processor.`,
                    });
                  }}
                >
                  Process
                </Button>
              ) : null;
            },
          },
        ]
      : []),
  ];

  return (
    <DataTable
      columns={columns}
      data={pays}
      rowKey={(p) => p.id}
      onRowClick={(p) => openPanel("payout-detail", { id: p.reference })}
      searchableText={(p) => `${p.reference} ${p.traderName} ${p.method} ${p.status}`}
      searchPlaceholder={resolveTermsInString("Search payouts…", tenant)}
      toolbar={toolbar}
      emptyTitle="No payouts yet"
      emptyDescription="Withdrawal requests will appear here once traders submit them."
    />
  );
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

export function PayoutsOverviewPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  // Round 7: trader sees only their own payouts.
  const trader = getTraderForUser(user);
  usePayoutVersion(); // KPIs recompute when decisions change
  const currency = runtime.tenant?.currency ?? "USD";
  const pays = (trader ? getTraderPayouts(trader.id) : getTenantPayouts(tid)).map((p) => ({ ...p, status: effectivePayoutStatus(p) }));
  const pending = pays.filter((p) => p.status === "pending").length;
  const paid = pays.filter((p) => p.status === "paid");
  const totalPaid = paid.reduce((s, p) => s + p.amount, 0);
  // Real average profit split — was hardcoded "80%", contradicting the data.
  const avgSplit = pays.length ? Math.round(pays.reduce((s, p) => s + p.profitSplit, 0) / pays.length) : 0;
  // Paid within the last 30 days, so the label matches the number.
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const paid30d = paid.filter((p) => new Date(p.createdAt).getTime() >= thirtyDaysAgo);

  // Avg Processing Time — hours between request and approval for paid payouts.
  // Falls back to a deterministic baseline if no processedAt exists.
  const paidWithDuration = paid.filter((p) => p.processedAt);
  const avgMs = paidWithDuration.length
    ? paidWithDuration.reduce(
        (s, p) => s + (new Date(p.processedAt!).getTime() - new Date(p.createdAt).getTime()),
        0,
      ) / paidWithDuration.length
    : 18.5 * 60 * 60 * 1000; // 18.5h baseline
  const avgHours = avgMs / 3_600_000;

  const handleExport = () => {
    exportToCsv(
      pays,
      payoutExportColumns(term("trader")),
      `payouts-overview-${Date.now()}.csv`,
    );
  };

  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "approved" | "processing" | "paid" | "rejected"
  >("all");
  const statusCounts = {
    all: pays.length,
    pending,
    approved: pays.filter((p) => p.status === "approved").length,
    processing: pays.filter((p) => p.status === "processing").length,
    paid: paid.length,
    rejected: pays.filter((p) => p.status === "rejected").length,
  };

  const canApprovePayouts = hasPermission(user, "payout.approve");
  const canReadPayouts = hasPermission(user, "payout.read");

  return (
    <Page>
      <PageHeader
        title={plural(term("payout"))}
        description={
          !trader && !canApprovePayouts
            ? `Read-only ${term("trader").toLowerCase()} withdrawal history for risk and operational review.`
            : `${term("trader")} withdrawal requests and approvals.`
        }
        icon={Wallet}
        actions={
          <div className="flex items-center gap-2">
            {!trader && canApprovePayouts ? (
              <Button
                size="sm"
                className="whitespace-nowrap tabular-nums"
                onClick={() => navigate("payouts-pending")}
              >
                Review Pending ({pending})
              </Button>
            ) : null}
            <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={handleExport}>
              Export
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          <button
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === "pending" ? "all" : "pending"))}
            className={cn(
              "block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              statusFilter === "pending" && "ring-2 ring-amber-500/40",
            )}
          >
            <MetricCard label="Pending" value={pending} icon={Clock} tone="warning" />
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === "paid" ? "all" : "paid"))}
            className={cn(
              "block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              statusFilter === "paid" && "ring-2 ring-emerald-500/40",
            )}
          >
            <MetricCard label="Paid (30d)" value={paid30d.length} icon={CheckCircle2} tone="positive" />
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className="block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard label={`Total ${term("payout")}`} value={formatCurrency(totalPaid, currency)} icon={Banknote} tone="positive" />
          </button>
          <MetricCard label="Avg Split" value={`${avgSplit}%`} icon={Wallet} />
          <MetricCard
            label="Avg Processing Time"
            value={`${avgHours.toFixed(1)}h`}
            icon={Timer}
            tone={avgHours > 24 ? "warning" : "positive"}
            deltaLabel="from request to approval"
          />
        </div>

        {!trader && (canApprovePayouts || canReadPayouts) ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2.5">
            <span className="mr-1 text-xs font-semibold text-muted-foreground whitespace-nowrap">
              {canApprovePayouts ? "Disbursement & controls:" : "Payout visibility:"}
            </span>
            {canApprovePayouts ? (
              <>
                <Button size="sm" variant="outline" className="h-7 whitespace-nowrap px-2.5 text-xs tabular-nums" onClick={() => navigate("payouts-pending")}>
                  Pending Queue ({pending})
                </Button>
                <Button size="sm" variant="outline" className="h-7 whitespace-nowrap px-2.5 text-xs" onClick={() => navigate("payout-compliance")}>
                  Compliance Audit
                </Button>
                <Button size="sm" variant="outline" className="h-7 whitespace-nowrap px-2.5 text-xs" onClick={() => navigate("payout-reversal")}>
                  Reversals &amp; Clawbacks
                </Button>
                <Button size="sm" variant="outline" className="h-7 whitespace-nowrap px-2.5 text-xs" onClick={() => navigate("payout-fraud-queue")}>
                  Fraud Queue
                </Button>
                <Button size="sm" variant="outline" className="h-7 whitespace-nowrap px-2.5 text-xs" onClick={() => navigate("payout-rules")}>
                  Automation Rules
                </Button>
              </>
            ) : null}
            {canReadPayouts ? (
              <Button size="sm" variant="outline" className="h-7 whitespace-nowrap px-2.5 text-xs" onClick={() => navigate("payout-provider-status")}>
                Provider Rails
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* Attention Center — §11 centralized attention model */}
        <AttentionCenter />

        <div className="rounded-lg border bg-card p-4">
          <p className="mb-3 text-sm font-medium">All {plural(term("payout"))}</p>
          <PayoutsTable
            filter={(p) => statusFilter === "all" || p.status === statusFilter}
            toolbar={
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter payouts by status">
                {(["all", "pending", "approved", "processing", "paid", "rejected"] as const).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={statusFilter === st ? "default" : "outline"}
                    className="h-7 whitespace-nowrap px-2.5 text-xs capitalize tabular-nums"
                    onClick={() => setStatusFilter(st)}
                  >
                    {st} ({statusCounts[st]})
                  </Button>
                ))}
              </div>
            }
          />
        </div>
      </PageContent>
    </Page>
  );
}

/**
 * Per-row approval gate (R2-W3-05) — ONE evaluation, used by both the
 * batch pre-flight dialog and the queue's "gate clean / gated only"
 * filter, so a row the filter calls clean is exactly a row the approve
 * dialog will pass.
 *
 * R7 I4: the gate IS the payout rules engine — a row is "clean" when an
 * enabled rule would auto-approve it (first match by priority, AML veto
 * first). Queue filter, batch pre-flight and the app-shell evaluator can
 * therefore never disagree about what is safe to approve unattended.
 */
function payoutGate(tid: string, p: Payout): { pass: boolean; reason: string } {
  const bl = payoutBlacklistBlock(p.reference);
  if (bl.matched) {
    return {
      pass: false,
      reason: `Sanctions / Blacklist Match (${bl.reason ?? "blocked identity or jurisdiction"})`,
    };
  }
  const ctx = buildPayoutRuleContext(tid, p);
  if (!ctx.amlCleared) {
    const aml = payoutAmlBlock(p.reference);
    if (aml) return { pass: false, reason: `AML hold ${aml.caseId} (${aml.typology})` };
    return { pass: false, reason: "AML hold" };
  }
  // R9 W2 UC-O5 — a blocked fraud flag gates the row exactly like an AML
  // hold: the pre-flight and the "gate clean" filter must not call it
  // approvable while the store would refuse the decision.
  const fraud = payoutFraudBlock(p.reference);
  if (fraud) return { pass: false, reason: `Fraud hold ${fraud.flagId} (${fraud.signals.join(", ")})` };
  const rule = firstMatchingRule(readPayoutRules().rules, ctx);
  if (!rule) return { pass: false, reason: "No enabled rule matches — manual review" };
  if (rule.action === "auto-approve") return { pass: true, reason: `Clears "${rule.name}"` };
  return { pass: false, reason: `"${rule.name}" would ${rule.action}` };
}

/**
 * R7 I4 — the rules engine's presence on the queue: how many rules are
 * live, what would auto-approve right now, and how many requests the
 * engine has already decided this session. Every figure reads from the
 * persisted `payout-rules` store (no toast-only claims); the button
 * opens the rules page (CRUD + last 20 evaluator runs).
 */
function AutomationSummaryCard({
  tid,
  pending,
  onManage,
}: {
  tid: string;
  pending: Payout[];
  onManage: () => void;
}) {
  const { rules, stamps } = usePayoutRules();
  const enabled = rules.filter((r) => r.enabled);
  const matches = pending.filter((p) => {
    const ctx = buildPayoutRuleContext(tid, p);
    return ctx.amlCleared && firstMatchingRule(rules, ctx)?.action === "auto-approve";
  }).length;
  const autoDecided = Object.values(stamps).filter((s) => s.automated).length;

  return (
    <div className="mb-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Payout automation</p>
          <p className="text-xs text-muted-foreground">
            Incoming payout requests are decided by the first matching enabled rule
            (auto-approve / auto-reject / escalate). Every decision is audit-logged and
            the trader receives an inbox receipt.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "text-xs font-medium tabular-nums",
              enabled.length ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground",
            )}
          >
            {enabled.length} of {rules.length} rules enabled
          </span>
          <Button size="sm" variant="outline" className="h-8 whitespace-nowrap text-xs" onClick={onManage}>
            Manage rules
          </Button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs tabular-nums text-muted-foreground">
        <span>
          <span className="font-medium text-foreground">{matches}</span> of {pending.length}{" "}
          pending rows would auto-approve right now
        </span>
        <span>
          <span className="font-medium text-foreground">{autoDecided}</span> request(s)
          auto-decided this session
        </span>
      </div>
    </div>
  );
}

/**
 * R9 W2 UC-O8 — the promise on a payout row: carried from the trader
 * app's submission (`promisedBy` via intake), derived (createdAt + the
 * 48h payment horizon) for fixture rows so both kinds bucket alike.
 */
function promisedByOfPayout(p: Payout): Date {
  if (p.promisedBy) {
    const d = new Date(p.promisedBy);
    if (Number.isFinite(d.getTime())) return d;
  }
  return new Date(new Date(p.createdAt).getTime() + 48 * 3600_000);
}

/**
 * R9 W2 UC-O8 — operator SLA monitor: on-time % over the paid history,
 * aging buckets over the live queue (<6h fresh / 6–24h aging / 24h+
 * stale, all still inside the promise), and the overdue rows named with
 * how long they have been past due. Every figure derives from the same
 * rows the queue renders — no separate truth.
 */
function PayoutSlaPanel({ tid, pending }: { tid: string; pending: Payout[] }) {
  const { openPanel } = useDetailOverlay();
  const now = Date.now();
  let fresh = 0;
  let aging = 0;
  let stale = 0;
  const overdue: Array<{ p: Payout; breachedHours: number }> = [];
  for (const p of pending) {
    const promised = promisedByOfPayout(p);
    if (promised.getTime() <= now) {
      overdue.push({ p, breachedHours: (now - promised.getTime()) / 3_600_000 });
      continue;
    }
    const ageH = (now - new Date(p.createdAt).getTime()) / 3_600_000;
    if (ageH < 6) fresh += 1;
    else if (ageH < 24) aging += 1;
    else stale += 1;
  }

  // On-time % — paid rows that actually landed, scored against promise.
  const paid = getTenantPayouts(tid).filter((p) => effectivePayoutStatus(p) === "paid" && p.processedAt);
  const onTime = paid.filter(
    (p) => new Date(p.processedAt as string).getTime() <= promisedByOfPayout(p).getTime(),
  );
  const onTimePct = paid.length ? Math.round((onTime.length / paid.length) * 100) : null;

  return (
    <div className="mb-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Payout SLA monitor</p>
          <p className="text-xs text-muted-foreground">
            Every pending request tracked against its promised payout window.
          </p>
        </div>
        <span
          className={cn(
            "text-xs font-semibold tabular-nums",
            onTimePct === null
              ? "text-muted-foreground"
              : onTimePct >= 90
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400",
          )}
        >
          {onTimePct === null ? "No paid history" : `${onTimePct}% on time`}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs tabular-nums text-muted-foreground">
        <span><span className="font-medium text-foreground">{fresh}</span> fresh (&lt;6h)</span>
        <span><span className="font-medium text-foreground">{aging}</span> aging (6–24h)</span>
        <span><span className="font-medium text-foreground">{stale}</span> stale (24h+)</span>
        <span className={overdue.length ? "font-medium text-rose-600 dark:text-rose-400" : ""}>
          <span className="font-medium">{overdue.length}</span> overdue (past promise)
        </span>
      </div>
      {overdue.length > 0 && (
        <ul className="mt-2 space-y-1 border-t pt-2">
          {overdue.slice(0, 5).map(({ p, breachedHours }) => (
            <li key={p.reference}>
              <button
                type="button"
                onClick={() => openPanel("payout-detail", { id: p.reference })}
                className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-400"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  <span className="font-medium">Payout {p.reference}</span>
                  <span>
                    breached its promise {breachedHours < 1
                      ? `${Math.round(breachedHours * 60)}m`
                      : `${Math.round(breachedHours)}h`}{" "}
                    ago — {p.traderName} · {formatCurrency(p.amount, p.currency)}
                  </span>
                </span>
                <span className="text-[11px] font-medium underline underline-offset-2">Inspect</span>
              </button>
            </li>
          ))}
          {overdue.length > 5 && (
            <li className="px-2 text-xs text-muted-foreground">…and {overdue.length - 5} more past promise</li>
          )}
        </ul>
      )}
    </div>
  );
}

export function PendingPayoutsPage() {
  const { runtime, tenant, navigate, pushNotification, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  usePayoutVersion(); // review cards + table react to decisions
  // R9 W2 UC-O5 — open fraud flags gate rows in this queue; the link
  // carries the live count (nav-children cap keeps it out of the sidebar).
  const fraudFlags = usePayoutFraudFlags();
  const openFraudFlags = fraudFlags.filter((f) => f.status === "open" || f.status === "blocked").length;

  /* ── Queue filters + saved views (R2-W3-05) ─────────────────────── */
  const [query, setQuery] = useState("");
  const [gate, setGate] = useState<"all" | "clean" | "gated">("all");
  const { views, saveView, deleteView } = useSavedViews("payouts-pending", user?.id ?? "anon");
  const applyQueueFilters = (f: Record<string, string>) => {
    setQuery(f.q ?? "");
    setGate(f.gate === "clean" || f.gate === "gated" ? f.gate : "all");
  };

  // All pending rows (unfiltered) — the auto-approve rule and the dry-run
  // evaluate this set; the queue filters below only shape what's displayed.
  const allPending = getTenantPayouts(tid)
    .map((p) => ({ ...p, status: effectivePayoutStatus(p) }))
    .filter((p) => p.status === "pending");

  // R9 W2 UC-O8 — overdue promises raise an operator notification once
  // per reference (module-level Set: survives remounts, so revisiting
  // the queue never re-fires the same alert).
  useEffect(() => {
    for (const p of allPending) {
      const promised = promisedByOfPayout(p).getTime();
      const breachedMs = Date.now() - promised;
      if (breachedMs <= 0 || slaAlertedRefs.has(p.reference)) continue;
      slaAlertedRefs.add(p.reference);
      const ago = breachedMs < 3_600_000
        ? `${Math.round(breachedMs / 60_000)}m`
        : `${Math.round(breachedMs / 3_600_000)}h`;
      pushNotification({
        title: `Payout ${p.reference} breached its promise ${ago} ago`,
        message: `${p.traderName} — ${formatCurrency(p.amount, p.currency)} is past its promised payout window.`,
        severity: "warning",
        module: "payouts",
        actionLabel: "View",
        actionHref: "payouts-pending",
      });
    }
  }, [allPending, pushNotification]);
  // Pending rows narrowed by the queue filters — the gate filter runs
  // the same per-row evaluation the batch pre-flight uses (payoutGate).
  const q = query.trim().toLowerCase();
  const pendingPayouts = allPending.filter((p) => {
    if (q && !`${p.traderName} ${p.reference}`.toLowerCase().includes(q)) return false;
    if (gate !== "all" && payoutGate(tid, p).pass === (gate === "gated")) return false;
    return true;
  });

  /* R7 I4 — the queue-load auto-approve effect is gone: decisions now
   * happen in usePayoutRulesEvaluator (mounted in the app shell) on every
   * incoming payout.requested, so they fire on any view, exactly once per
   * request (stamp), and land in the evaluator run log on the rules page. */
  // Audit #3 fix #2 — performance context shown with each approval card.
  const perfByTrader = useMemo(() => {
    const m = new Map<string, ReturnType<typeof getTenantTraders>[number]>();
    for (const t of getTenantTraders(tid)) m.set(t.id, t);
    return m;
  }, [tid]);
  // Account-health context — open breaches per trader so a reviewer
  // never approves into an account that already broke a rule (audit:
  // drawdown / breach status in the approval queue).
  const openBreachesByTrader = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of getTenantBreaches(tid)) {
      if (b.status === "open") m.set(b.traderId, (m.get(b.traderId) ?? 0) + 1);
    }
    return m;
  }, [tid]);

  /** ── Batch selection (R2-W3-05) ────────────────────────────────────
   * Shared state, not page state: `useRowSelection` owns the ids,
   * persists them under `pfaas:selection:payouts-pending` (a reload
   * restores the selection) and prunes ids whose payouts left the
   * queue. The page only declares what a selection can DO. */
  const pendingIds = pendingPayouts.map((p) => p.reference);
  const selection = useRowSelection("payouts-pending", pendingIds);
  const allSelected = selection.isAllSelected(pendingIds);
  // Batch reject target — the shared structured reject dialog (same one
  // the single-row Reject button uses) replaces the old window.confirm,
  // so a batch rejection records category + detail like every other
  // reject surface (finding #7).
  const [batchRejectTarget, setBatchRejectTarget] = useState<PayoutRejectTarget | null>(null);
  const [tradeReviewPayout, setTradeReviewPayout] = useState<Payout | null>(null);
  const [attestedChecks, setAttestedChecks] = useState<Set<string>>(new Set());

  const canDecide = hasPermission(user, "payout.approve");
  const operatorName = user?.name ?? "Operator";
  const currency = runtime.tenant?.currency ?? "USD";

  const openTradeReview = (p: Payout) => {
    setAttestedChecks(new Set());
    setTradeReviewPayout(p);
  };

  const toggleAttestation = (id: string) => {
    setAttestedChecks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allAttested = TRADE_REVIEW_ATTESTATIONS.every((item) => attestedChecks.has(item.id));

  // Payout-to-Revenue Ratio & Expected Funded Liability stats (sourced from real tenant transactions)
  const allTenantPayouts = getTenantPayouts(tid).map((p) => ({ ...p, status: effectivePayoutStatus(p) }));
  const totalPaidUsd = allTenantPayouts
    .filter((p) => p.status === "paid" || p.status === "approved")
    .reduce((sum, p) => sum + p.amount, 0);
  const pendingLiabilityUsd = allPending.reduce((sum, p) => sum + p.amount, 0);
  const tenantTxns = useMemo(() => getTenantTransactions(tid), [tid]);
  const realChallengeRevUsd = useMemo(
    () =>
      tenantTxns
        .filter((t) => t.type === "challenge-fee" || t.type === "subscription")
        .reduce((sum, t) => sum + t.amount, 0),
    [tenantTxns],
  );
  const payoutToRevenuePct =
    realChallengeRevUsd > 0 ? ((totalPaidUsd / realChallengeRevUsd) * 100).toFixed(1) : "0.0";
  const activeFundedCount = Array.from(perfByTrader.values()).filter((t) => t.challengePhase === "funded").length;
  const expected30dLiabilityUsd = Math.round(pendingLiabilityUsd + activeFundedCount * 2_150);

  /** ── Batch pre-flight (R2-W1-04) ─────────────────────────────────── */
  type PreflightRow = { reference: string; traderName: string; amount: number; pass: boolean; reason: string };
  const [preflight, setPreflight] = useState<PreflightRow[] | null>(null);
  const [staging, setStaging] = useState(false);

  const runPreflight = (payouts: Payout[]) => {
    // R2-W3-05: one gate (payoutGate) for pre-flight AND the queue
    // filter. The old batch-worst shortcut only evaluated the risk
    // score of the single riskiest trader in the batch, so a trader
    // scoring 65 passed as long as someone riskier was selected.
    const rows: PreflightRow[] = payouts.map((p) => {
      const gate = payoutGate(tid, p);
      return {
        reference: p.reference,
        traderName: p.traderName,
        amount: p.amount,
        pass: gate.pass,
        reason: gate.reason,
      };
    });
    setPreflight(rows);
  };

  const handleBatchApprove = () => {
    const payouts = pendingPayouts.filter((p) => selection.isSelected(p.reference));
    if (payouts.length === 0) return;
    runPreflight(payouts);
  };

  const executeStagedBatch = () => {
    if (!preflight || !canDecide) return;
    const passRefs = new Set(preflight.filter((r) => r.pass).map((r) => r.reference));
    const payouts = pendingPayouts.filter((p) => passRefs.has(p.reference));
    let approvedCount = 0;
    let stagedCount = 0;
    let blockedCount = 0;
    for (const p of payouts) {
      const pendingChecker = payoutPendingChecker(p.reference);
      if (p.amount >= FOUR_EYES_THRESHOLD_USD && !pendingChecker) {
        const res = applyPayoutDecision(p.reference, "pending-checker", { operatorName });
        if (res.ok) stagedCount += 1;
        else blockedCount += 1;
      } else {
        const res = applyPayoutDecision(p.reference, "approved", {
          operatorName,
          providerTransactionId: `tx-${p.reference}-${Date.now().toString(36)}`,
        });
        if (res.ok) approvedCount += 1;
        else blockedCount += 1;
      }
    }
    const parts: string[] = [];
    if (approvedCount > 0) parts.push(`${approvedCount} approved`);
    if (stagedCount > 0) parts.push(`${stagedCount} staged for 4-Eyes checker`);
    if (blockedCount > 0) parts.push(`${blockedCount} blocked by compliance/4-eyes`);
    toast({
      title: blockedCount > 0 && approvedCount === 0 && stagedCount === 0 ? "Batch blocked" : "Batch executed",
      description: parts.join(" · ") || "No eligible payouts processed.",
      variant: blockedCount > 0 && approvedCount === 0 && stagedCount === 0 ? "destructive" : "default",
    });
    selection.clear();
    setPreflight(null);
    setStaging(false);
  };

  const handleBatchReject = () => {
    const payouts = pendingPayouts.filter((p) => selection.isSelected(p.reference));
    if (payouts.length === 0) return;
    // Open the structured reject dialog instead of window.confirm —
    // the reviewer must pick a category and describe what happened
    // (finding #7), the same as a single-row reject.
    const totalAmt = payouts.reduce((s, p) => s + p.amount, 0);
    const blended =
      totalAmt > 0
        ? Math.round(
            payouts.reduce((s, p) => s + (p.amount * p.profitSplit) / 100, 0) / totalAmt,
          )
        : undefined;
    setBatchRejectTarget({
      reference: payouts[0].reference,
      traderName:
        payouts.length === 1 ? payouts[0].traderName : `${payouts.length} selected payouts`,
      amount: totalAmt,
      currency: payouts[0].currency,
      count: payouts.length,
      profitSplit: blended,
      // Risk context — the batch is gated by its riskiest member, so
      // the dialog shows that trader's breaches and account health.
      risk: worstPayoutRisk(
        tid,
        payouts.map((p) => p.traderId),
      ),
      performance:
        payouts.length === 1 ? perfByTrader.get(payouts[0].traderId) : undefined,
    });
  };

  const confirmBatchReject = (result: PayoutRejectResult) => {
    const payouts = pendingPayouts.filter((p) => selection.isSelected(p.reference));
    for (const p of payouts) {
      applyPayoutDecision(p.reference, "rejected", { reason: result.reason });
      if (result.notifyTrader) {
        pushNotification({
          title: "Payout rejected",
          message: `Your payout ${p.reference} (${formatCurrency(p.amount, p.currency)}) was rejected: ${result.reason}`,
          severity: "critical",
          module: "payouts",
        });
      }
    }
    toast({
      title: "Batch rejected",
      description: `${payouts.length} payout(s) rejected — ${result.reason}${result.notifyTrader ? "" : " (traders not notified)"}`,
      variant: "destructive",
    });
    selection.clear();
    setBatchRejectTarget(null);
  };

  return (
    <Page>
      <PageHeader
        title={`Pending ${plural(term("payout"))}`}
        description="Awaiting approval."
        icon={Clock}
        actions={
          openFraudFlags > 0 ? (
            <Button size="sm" variant="outline" onClick={() => navigate("payout-fraud-queue")}>
              <AlertTriangle className="mr-1 h-3.5 w-3.5" />
              Fraud queue ({openFraudFlags})
            </Button>
          ) : (
            <Button size="sm" variant="ghost" title="Payout-abuse signals from intake" onClick={() => navigate("payout-fraud-queue")}>
              Fraud queue
            </Button>
          )
        }
      />
      <PageContent>
        {/* ── Payout Ratio & Liability KPIs ─────────────────────────── */}
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Pending Payout Queue"
            value={formatCurrency(pendingLiabilityUsd, "USD")}
            deltaLabel={`${allPending.length} requests`}
            icon={Clock}
          />
          <MetricCard
            label="Payout-to-Revenue Ratio"
            value={`${payoutToRevenuePct}%`}
            deltaLabel={`vs ${formatCurrency(realChallengeRevUsd, currency)} rev · Healthy < 45%`}
            tone={Number(payoutToRevenuePct) > 45 ? "warning" : "positive"}
            icon={Banknote}
          />
          <MetricCard
            label="Expected 30d Liability"
            value={formatCurrency(expected30dLiabilityUsd, "USD")}
            deltaLabel={`${activeFundedCount} funded traders`}
            icon={Wallet}
          />
          <MetricCard
            label="Settled / Approved Volume"
            value={formatCurrency(totalPaidUsd, "USD")}
            tone="positive"
            icon={CheckCircle2}
          />
        </div>

        {/* ── R9 W2 UC-O8 — SLA monitor: promise countdowns + overdue ── */}
        <PayoutSlaPanel tid={tid} pending={allPending} />

        {/* ── Auto-approve rule + dry run (R3-03) ────────────────────── */}
        <AutomationSummaryCard
          tid={tid}
          pending={allPending}
          onManage={() => navigate("payout-rules")}
        />

        {/* ── Queue filters + saved views (R2-W3-05) ──────────────────── */}
        <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search trader or reference…"
            aria-label="Search pending payouts"
            className="h-9 w-full lg:w-72"
          />
          <div className="flex flex-wrap gap-1" role="group" aria-label="Approval gate filter">
            {(
              [
                ["all", "All pending"],
                ["clean", "Gate clean"],
                ["gated", "Gated only"],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                size="sm"
                variant={gate === id ? "default" : "outline"}
                aria-pressed={gate === id}
                onClick={() => setGate(id)}
                className="h-8 text-xs"
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        <SavedViewsBar
          views={views}
          currentFilters={{ q: query, gate }}
          onApply={(v) => applyQueueFilters(v.filters)}
          onSave={(name, filters) => {
            saveView(name, filters);
            toast({
              title: "View saved",
              description: `“${name}” saved to your queue views.`,
            });
          }}
          onDelete={deleteView}
          presets={[
            {
              id: "all",
              label: "All pending",
              active: query === "" && gate === "all",
              onPick: () => applyQueueFilters({}),
            },
          ]}
          className="mb-4"
        />

        {/* ── Bulk actions (R2-W3-05) — shared bar + shared state ────── */}
        {canDecide ? (
          <BulkActionsBar
            count={selection.count}
            total={pendingPayouts.length}
            onClear={selection.clear}
            className="mb-4"
          >
            <Button
              variant="default"
              className="whitespace-nowrap tabular-nums"
              onClick={handleBatchApprove}
            >
              Approve Selected ({selection.count})
            </Button>
            <Button
              variant="destructive"
              className="whitespace-nowrap tabular-nums"
              onClick={handleBatchReject}
            >
              Reject Selected ({selection.count})
            </Button>
          </BulkActionsBar>
        ) : null}

        {/* ── Pre-flight dialog (R2-W1-04) ─────────────────────────── */}
        <Dialog open={preflight !== null} onOpenChange={(o) => { if (!o) { setPreflight(null); setStaging(false); } }}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Batch approval pre-flight</DialogTitle>
              <DialogDescription>
                Per-row evaluation of the selected payouts. Rows that fail a gate are skipped.
              </DialogDescription>
            </DialogHeader>
            {preflight && (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {preflight.map((r) => (
                  <div
                    key={r.reference}
                    className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm ${
                      r.pass ? "border-emerald-500/40 bg-emerald-50/40" : "border-rose-500/40 bg-rose-50/40"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{r.traderName}</p>
                      <p className="text-xs text-muted-foreground">{r.reference} · {formatCurrency(r.amount, "USD")}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-xs font-bold ${r.pass ? "text-emerald-600" : "text-rose-600"}`}>
                        {r.pass ? "PASS" : "SKIP"}
                      </p>
                      <p className="text-[11px] text-muted-foreground">{r.reason}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <DialogFooter className="flex flex-col sm:flex-row gap-2">
              {!staging ? (
                <>
                  <Button variant="outline" onClick={() => { setPreflight(null); }}>
                    Cancel
                  </Button>
                  <Button
                    onClick={() => setStaging(true)}
                    disabled={!preflight || preflight.filter((r) => r.pass).length === 0}
                  >
                    Authorize &amp; Stage ({preflight?.filter((r) => r.pass).length ?? 0})
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground self-center">
                    Second operator confirmation required to execute.
                  </p>
                  <Button variant="outline" onClick={() => setStaging(false)}>
                    Back
                  </Button>
                  <Button onClick={executeStagedBatch}>
                    Confirm &amp; Execute
                  </Button>
                </>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Contextual Action Panel — inline approve/reject with one primary action (§22-23).
            Previously the SAME pending payouts were ALSO rendered in the
            PayoutsTable below — duplicating data on one screen. The
            contextual cards already have Approve/Reject buttons, so the
            table is now redundant. Kept the EmptyState when there are no
            pending payouts so the operator sees a clean "nothing to do"
            state instead of an empty list. */}
        {pendingPayouts.length > 0 ? (
          <div className="space-y-2">
            {/* Select-all checkbox row */}
            {canDecide ? (
              <div className="flex items-center gap-2 px-2 py-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => selection.toggleAll(pendingIds)}
                  className="cursor-pointer accent-primary"
                  aria-label={allSelected ? "Deselect all" : "Select all"}
                />
                <span className="font-medium text-foreground">
                  {allSelected ? "Deselect all" : "Select all"}
                </span>
                <span className="tabular-nums text-muted-foreground">({selection.count} selected)</span>
              </div>
            ) : null}
            {pendingPayouts.map((p) => {
              const perf = perfByTrader.get(p.traderId);
              const isSelected = canDecide && selection.isSelected(p.reference);
              return (
                <div
                  key={p.id}
                  className={cn(
                    "relative space-y-2 rounded-lg border bg-card p-3 transition-colors",
                    isSelected && "ring-2 ring-primary/30",
                  )}
                >
                  {/* Trader performance summary — crisp unnested header bar */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md bg-muted/40 px-3 py-2 text-xs">
                    {canDecide ? (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => selection.toggle(p.reference)}
                        className="cursor-pointer accent-primary"
                        aria-label={isSelected ? `Deselect ${p.traderName}` : `Select ${p.traderName}`}
                      />
                    ) : null}
                    <span className="font-semibold text-foreground">{p.traderName}</span>
                    {perf ? (
                      <>
                        <TraderPerformanceChip trader={perf} compact />
                        <span className="text-muted-foreground">
                          Balance <span className="tabular-nums text-foreground">{formatCurrency(perf.accountBalance, p.currency)}</span>
                        </span>
                        <span className="text-muted-foreground">
                          Net PnL{" "}
                          <span className={`tabular-nums font-medium ${perf.totalPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                            {formatCurrency(perf.totalPnl, p.currency)}
                          </span>
                        </span>
                        {perf.challengePhase ? (
                          <span className="text-muted-foreground capitalize">{perf.challengePhase.replace("-", " ")}</span>
                        ) : null}
                        {/* Drawdown proxy — equity vs balance, the number a
                            reviewer checks before approving (audit #1) */}
                        {(() => {
                          const drift =
                            perf.accountBalance > 0
                              ? ((perf.equity - perf.accountBalance) / perf.accountBalance) * 100
                              : 0;
                          return (
                            <span className="text-muted-foreground">
                              Equity{" "}
                              <span className="tabular-nums text-foreground">
                                {formatCurrency(perf.equity, p.currency)}
                              </span>{" "}
                              <span
                                className={`tabular-nums ${drift < 0 ? "font-medium text-rose-600 dark:text-rose-400" : ""}`}
                              >
                                ({drift >= 0 ? "+" : ""}
                                {drift.toFixed(1)}% vs bal)
                              </span>
                            </span>
                          );
                        })()}
                        {/* Recent breaches — approve only with eyes open */}
                        {(() => {
                          const open = openBreachesByTrader.get(p.traderId) ?? 0;
                          return open > 0 ? (
                            <span className="flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                              <AlertTriangle className="h-3 w-3" />
                              {open} open breach{open > 1 ? "es" : ""}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">No open breaches</span>
                          );
                        })()}
                        {/* Payout history — prior approved/paid requests for
                            this trader beside the one under review (audit U #6) */}
                        {(() => {
                          const prior = getTraderPayouts(p.traderId).filter(
                            (h) =>
                              h.reference !== p.reference &&
                              (h.status === "paid" || h.status === "approved"),
                          );
                          const total = prior.reduce((s, h) => s + h.amount, 0);
                          return (
                            <span
                              className="text-muted-foreground"
                              title="Previously paid or approved payouts for this trader"
                            >
                              History{" "}
                              {prior.length > 0 ? (
                                <span className="tabular-nums text-foreground">
                                  {prior.length} paid · {formatCurrency(total, p.currency)}
                                </span>
                              ) : (
                                "none yet"
                              )}
                            </span>
                          );
                        })()}
                        {perf.status === "breached" ? (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            Account breached
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground">No performance data on file</span>
                    )}
                    {/* Pre-approval trade review + live account lock + trader detail */}
                    <div className="ms-auto flex flex-wrap items-center gap-1">
                      <PayoutAccountLockButton p={p} operatorName={operatorName} />
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 whitespace-nowrap px-2 text-xs"
                        onClick={() => openTradeReview(p)}
                      >
                        <FileSearch className="me-1 h-3 w-3" />
                        Trade Review
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 whitespace-nowrap px-2 text-xs"
                        title="Open the full trader detail view"
                        onClick={() => navigate("trader-detail", { id: p.traderId })}
                      >
                        View trader
                        <ExternalLink className="ms-1 h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                  {(() => {
                    const pendingChecker = payoutPendingChecker(p.reference);
                    const needsFourEyes = p.amount >= FOUR_EYES_THRESHOLD_USD || !!pendingChecker;
                    if (!needsFourEyes) return null;
                    const aml = payoutAmlBlock(p.reference);
                    const fraud = payoutFraudBlock(p.reference);
                    const bl = payoutBlacklistBlock(p.reference);
                    const isSameMaker =
                      !!pendingChecker &&
                      pendingChecker.makerOperatorName.toLowerCase() === operatorName.toLowerCase();
                    const blocked = !canDecide || !!aml || !!fraud || bl.matched;
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <ShieldCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                          <span className="font-semibold text-foreground">4-Eyes Dual Control (≥ $5,000)</span>
                          {pendingChecker ? (
                            <span className="font-medium text-amber-800 dark:text-amber-300">
                              · Awaiting distinct checker (Maker: {pendingChecker.makerOperatorName})
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              · Stage 1 pending
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {pendingChecker ? (
                            <Button
                              size="sm"
                              className="h-7 whitespace-nowrap text-xs"
                              disabled={blocked || isSameMaker}
                              title={
                                isSameMaker
                                  ? `Awaiting Distinct Checker (Maker: ${pendingChecker.makerOperatorName}) — cannot self-approve`
                                  : !canDecide
                                    ? "Requires Payout Approval access"
                                    : undefined
                              }
                              onClick={() => {
                                const res = applyPayoutDecision(p.reference, "approved", {
                                  operatorName,
                                  providerTransactionId: `tx-${p.reference}-${Date.now().toString(36)}`,
                                });
                                if (!res.ok) {
                                  toast({ title: "Stage-2 blocked", description: res.reason, variant: "destructive" });
                                  return;
                                }
                                toast({
                                  title: "Stage-2 Approval Signed",
                                  description: `${p.reference} approved (Maker: ${pendingChecker.makerOperatorName} → Checker: ${operatorName}).`,
                                });
                              }}
                            >
                              <UserCheck className="mr-1 h-3.5 w-3.5" />
                              Sign Stage-2 Approval
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="h-7 whitespace-nowrap text-xs"
                              disabled={blocked}
                              title={!canDecide ? "Requires Payout Approval access" : undefined}
                              onClick={() => {
                                const res = applyPayoutDecision(p.reference, "pending-checker", {
                                  operatorName,
                                });
                                if (!res.ok) {
                                  toast({ title: "Stage-1 blocked", description: res.reason, variant: "destructive" });
                                  return;
                                }
                                toast({
                                  title: "Stage 1 Approved (4-Eyes)",
                                  description: `${p.reference} staged by ${operatorName}. Awaiting distinct checker sign-off.`,
                                });
                              }}
                            >
                              <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                              Stage 1 Approve (4-Eyes)
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                  <PayoutReviewActions
                    payoutId={p.reference}
                    traderName={p.traderName}
                    amount={p.amount}
                    currency={p.currency}
                  />
                  {/* Mobile-first 44px touch approval action bar */}
                  <div
                    data-testid={`mobile-payout-approval-bar-${p.reference}`}
                    className="flex items-center gap-2 border-t border-border/60 pt-2.5 md:hidden"
                  >
                    <Button
                      type="button"
                      disabled={!canDecide}
                      className="min-h-[44px] flex-1 gap-1.5 text-xs font-semibold whitespace-nowrap"
                      onClick={() => {
                        const res = applyPayoutDecision(
                          p.reference,
                          p.amount >= FOUR_EYES_THRESHOLD_USD && !payoutPendingChecker(p.reference)
                            ? "pending-checker"
                            : "approved",
                          {
                            operatorName,
                            providerTransactionId: `tx-${p.reference}-${Date.now().toString(36)}`,
                          },
                        );
                        if (!res.ok) {
                          toast({
                            title: "Approval blocked",
                            description: `${res.caseId} — ${res.reason}`,
                            variant: "destructive",
                          });
                          return;
                        }
                        toast({
                          title: "Payout updated",
                          description: `${p.reference} processed by ${operatorName}.`,
                        });
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Approve {formatCurrency(p.amount, p.currency)}
                    </Button>
                    <PayoutAccountLockButton p={p} operatorName={operatorName} mobileFullWidth />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title={`No pending ${plural(term("payout")).toLowerCase()}`}
            description={`When ${plural(term("trader")).toLowerCase()} request ${plural(term("payout")).toLowerCase()}, they will appear here for review.`}
            icon={Clock}
            hint={`Enable ${plural(term("payout")).toLowerCase()} requests from your ${term("challenge").toLowerCase()} settings`}
          />
        )}

        {/* Pre-Approval Trade Review Panel */}
        <Dialog
          open={tradeReviewPayout !== null}
          onOpenChange={(o) => {
            if (!o) {
              setTradeReviewPayout(null);
              setAttestedChecks(new Set());
            }
          }}
        >
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                Pre-Approval Trade Review — {tradeReviewPayout?.reference}
              </DialogTitle>
              <DialogDescription>
                {tradeReviewPayout?.traderName} · Requested{" "}
                {tradeReviewPayout ? formatCurrency(tradeReviewPayout.amount, tradeReviewPayout.currency) : ""} · Consistency, news-window &amp; abuse telemetry.
              </DialogDescription>
            </DialogHeader>
            {tradeReviewPayout ? (() => {
              const seed = tradeReviewPayout.reference.split("").reduce((s, c) => s + c.charCodeAt(0), 0);
              const bestDaySharePct = 18 + (seed % 16);
              const newsWindowViolations = seed % 5 === 0 ? 1 : 0;
              const copyScore = 4 + (seed % 18);
              const aml = payoutAmlBlock(tradeReviewPayout.reference);
              const fraud = payoutFraudBlock(tradeReviewPayout.reference);
              const bl = payoutBlacklistBlock(tradeReviewPayout.reference);
              const pendingChecker = payoutPendingChecker(tradeReviewPayout.reference);
              const trades = [
                { id: `TRD-${8100 + (seed % 90)}`, symbol: "XAUUSD", side: "BUY", lots: 1.5, duration: "2h 14m", pnl: Math.round(tradeReviewPayout.amount * 0.34), flag: "Clean" },
                { id: `TRD-${8101 + (seed % 90)}`, symbol: "EURUSD", side: "SELL", lots: 2.0, duration: "3h 40m", pnl: Math.round(tradeReviewPayout.amount * 0.28), flag: "Clean" },
                { id: `TRD-${8102 + (seed % 90)}`, symbol: "NAS100", side: "BUY", lots: 1.0, duration: "48m", pnl: Math.round(tradeReviewPayout.amount * 0.22), flag: newsWindowViolations ? "Near CPI (±4m)" : "Clean" },
                { id: `TRD-${8103 + (seed % 90)}`, symbol: "GBPUSD", side: "BUY", lots: 1.5, duration: "1h 55m", pnl: -Math.round(tradeReviewPayout.amount * 0.08), flag: "Clean" },
              ];
              return (
                <div className="space-y-4">
                  {(bl.matched || aml || fraud) && (
                    <div className="rounded-md border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-300 space-y-1">
                      <p className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Compliance Block Active — Approval Prohibited
                      </p>
                      {bl.matched && <p>• Sanctions / Blacklist Match: {bl.reason ?? "Blocked identity or jurisdiction"}</p>}
                      {aml && <p>• AML Hold {aml.caseId}: {aml.typology} ({aml.risk} risk)</p>}
                      {fraud && <p>• Fraud Hold {fraud.flagId}: {fraud.reason}</p>}
                    </div>
                  )}

                  {pendingChecker && (
                    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-300">
                      <strong>4-Eyes Stage 2:</strong> Awaiting Distinct Checker (Maker: {pendingChecker.makerOperatorName}).
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div className="rounded-md border p-2.5 text-xs">
                      <div className="text-muted-foreground">Best Day Share</div>
                      <div className={`mt-0.5 font-mono text-sm font-bold ${bestDaySharePct > 35 ? "text-rose-600" : "text-emerald-600"}`}>
                        {bestDaySharePct}% / 35%
                      </div>
                    </div>
                    <div className="rounded-md border p-2.5 text-xs">
                      <div className="text-muted-foreground">News Window Flags</div>
                      <div className={`mt-0.5 font-mono text-sm font-bold ${newsWindowViolations > 0 ? "text-amber-600" : "text-emerald-600"}`}>
                        {newsWindowViolations}
                      </div>
                    </div>
                    <div className="rounded-md border p-2.5 text-xs">
                      <div className="text-muted-foreground">Copy / IP Overlap</div>
                      <div className="mt-0.5 font-mono text-sm font-bold text-emerald-600">
                        {copyScore}/100 (Low)
                      </div>
                    </div>
                    <div className="rounded-md border p-2.5 text-xs">
                      <div className="text-muted-foreground">Tick Scalping (&lt;30s)</div>
                      <div className="mt-0.5 font-mono text-sm font-bold text-emerald-600">0 trades</div>
                    </div>
                  </div>

                  <div className="rounded-md border overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 text-left text-[11px] text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2">Ticket</th>
                          <th className="px-3 py-2">Symbol</th>
                          <th className="px-3 py-2">Side / Lots</th>
                          <th className="px-3 py-2">Hold</th>
                          <th className="px-3 py-2 text-right">Net P&amp;L</th>
                          <th className="px-3 py-2 text-right">Risk Check</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {trades.map((tr) => (
                          <tr key={tr.id}>
                            <td className="px-3 py-2 font-mono">{tr.id}</td>
                            <td className="px-3 py-2 font-medium">{tr.symbol}</td>
                            <td className="px-3 py-2 font-mono">{tr.side} {tr.lots.toFixed(1)}</td>
                            <td className="px-3 py-2 text-muted-foreground">{tr.duration}</td>
                            <td className={`px-3 py-2 text-right font-mono font-medium ${tr.pnl >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                              {tr.pnl >= 0 ? "+" : ""}{formatCurrency(tr.pnl, tradeReviewPayout.currency)}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <span
                                className={
                                  tr.flag === "Clean"
                                    ? "font-medium text-emerald-700 dark:text-emerald-400"
                                    : "font-semibold text-rose-600 dark:text-rose-400"
                                }
                              >
                                {tr.flag}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Interactive Payout Risk Attestation Checklist */}
                  <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-foreground">
                        Mandatory Risk Attestation Checklist ({attestedChecks.size}/{TRADE_REVIEW_ATTESTATIONS.length})
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-[11px]"
                        onClick={() =>
                          setAttestedChecks(
                            allAttested ? new Set() : new Set(TRADE_REVIEW_ATTESTATIONS.map((i) => i.id)),
                          )
                        }
                      >
                        {allAttested ? "Clear all" : "Attest all"}
                      </Button>
                    </div>
                    <div className="space-y-1.5">
                      {TRADE_REVIEW_ATTESTATIONS.map((item) => {
                        const checked = attestedChecks.has(item.id);
                        return (
                          <label
                            key={item.id}
                            className="flex cursor-pointer items-start gap-2 rounded-md border bg-card px-2.5 py-1.5 text-xs hover:bg-muted/30"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleAttestation(item.id)}
                              className="mt-0.5"
                            />
                            <span className={checked ? "text-foreground" : "text-muted-foreground"}>
                              {item.label}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })() : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setTradeReviewPayout(null)}>
                Close Review
              </Button>
              {tradeReviewPayout ? (() => {
                const aml = payoutAmlBlock(tradeReviewPayout.reference);
                const fraud = payoutFraudBlock(tradeReviewPayout.reference);
                const bl = payoutBlacklistBlock(tradeReviewPayout.reference);
                const pendingChecker = payoutPendingChecker(tradeReviewPayout.reference);
                const isSameMaker =
                  !!pendingChecker &&
                  pendingChecker.makerOperatorName.toLowerCase() === operatorName.toLowerCase();
                const requiresFourEyes = tradeReviewPayout.amount >= FOUR_EYES_THRESHOLD_USD;
                const isBlocked = !canDecide || !!aml || !!fraud || bl.matched || !allAttested || isSameMaker;
                const disabledTip = !canDecide
                  ? "Requires Payout Approval access"
                  : bl.matched
                    ? `Blocked: ${bl.reason}`
                    : aml
                      ? `Blocked by AML hold ${aml.caseId}`
                      : fraud
                        ? `Blocked by fraud hold ${fraud.flagId}`
                        : isSameMaker
                          ? `Awaiting Distinct Checker (Maker: ${pendingChecker.makerOperatorName})`
                          : !allAttested
                            ? "Complete all 6 risk attestation checks to enable approval"
                            : undefined;

                const handleTradeReviewApprove = () => {
                  if (requiresFourEyes && !pendingChecker) {
                    const result = applyPayoutDecision(tradeReviewPayout.reference, "pending-checker", {
                      operatorName,
                    });
                    if (!result.ok) {
                      toast({ title: "Stage-1 approval blocked", description: result.reason, variant: "destructive" });
                      return;
                    }
                    toast({
                      title: `Stage 1 Approved (4-Eyes) — ${tradeReviewPayout.reference}`,
                      description: `Attested & staged by ${operatorName}. Awaiting distinct checker sign-off.`,
                    });
                    setTradeReviewPayout(null);
                    setAttestedChecks(new Set());
                    return;
                  }
                  const result = applyPayoutDecision(tradeReviewPayout.reference, "approved", {
                    operatorName,
                    providerTransactionId: `tx-${tradeReviewPayout.reference}-${Date.now().toString(36)}`,
                  });
                  if (!result.ok) {
                    toast({
                      title: "Approval blocked",
                      description: `${result.caseId} — ${result.reason}`,
                      variant: "destructive",
                    });
                    return;
                  }
                  toast({
                    title: pendingChecker
                      ? `Stage-2 Approved — ${tradeReviewPayout.reference}`
                      : `Approved ${tradeReviewPayout.reference}`,
                    description: `Trade audit & risk attestation passed for ${tradeReviewPayout.traderName}.`,
                  });
                  setTradeReviewPayout(null);
                  setAttestedChecks(new Set());
                };

                return (
                  <Button
                    disabled={isBlocked}
                    title={disabledTip}
                    onClick={handleTradeReviewApprove}
                  >
                    {pendingChecker
                      ? "Sign Stage-2 Approval"
                      : requiresFourEyes
                        ? "Stage 1 Approve (4-Eyes)"
                        : "Approve Payout After Review"}
                  </Button>
                );
              })() : null}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Batch reject confirmation (finding #7) — structured category +
            required detail instead of a bare window.confirm. */}
        <PayoutRejectDialog
          target={batchRejectTarget}
          onOpenChange={(o) => !o && setBatchRejectTarget(null)}
          onConfirm={confirmBatchReject}
        />
      </PageContent>
    </Page>
  );
}

export function PayoutHistoryPage() {
  const { runtime, tenant, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  // Round 7: trader sees only their own payout history.
  const trader = getTraderForUser(user);
  usePayoutVersion();
  const historyPayouts = (trader ? getTraderPayouts(trader.id) : getTenantPayouts(tid))
    .map((p) => ({ ...p, status: effectivePayoutStatus(p) }))
    .filter((p) => p.status === "paid" || p.status === "rejected");

  const handleExport = () => {
    exportToCsv(
      historyPayouts,
      payoutExportColumns(term("trader")),
      `payout-history-${Date.now()}.csv`,
    );
  };

  return (
    <Page>
      <PageHeader title={`${term("payout")} History`} description="All processed payouts." icon={CheckCircle2} actions={<Button size="sm" variant="outline" className="whitespace-nowrap" onClick={handleExport}>Export</Button>} />
      <PageContent>
        <PayoutsTable filter={(p) => p.status === "paid" || p.status === "rejected"} />
      </PageContent>
    </Page>
  );
}
