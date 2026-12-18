"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  Scale,
  Scissors,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  computeDeductedPayoutSplit,
  scorePrePayoutCycleTrades,
} from "@/lib/platform/trader-desk-logic";
import {
  decidePrePayoutAudit,
  togglePrePayoutTicketDeduction,
  useTraderDeskStore,
  type PrePayoutAuditCase,
} from "@/lib/platform/trader-desk-store";

const OUTCOME_BADGE: Record<PrePayoutAuditCase["status"], { label: string; cls: string }> = {
  pending_audit: { label: "Pending Risk Audit", cls: "border-amber-500/40 text-amber-700 dark:text-amber-400" },
  clean_pass: { label: "Clean Pass -> Finance", cls: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" },
  partial_deduction: { label: "Partial Profit Deducted", cls: "border-sky-500/40 text-sky-700 dark:text-sky-400" },
  soft_warning: { label: "Soft Warning + 1% Risk Cap", cls: "border-amber-500/40 text-amber-700 dark:text-amber-400" },
  hard_breach: { label: "Hard Breach & Forfeit", cls: "border-rose-500/40 text-rose-700 dark:text-rose-400" },
};

export function PrePayoutAuditPage() {
  const { user, tenant } = usePlatform();
  const store = useTraderDeskStore();
  const [selectedId, setSelectedId] = useState<string>(store.prePayoutCases[0]?.id ?? "");
  const [decisionNote, setDecisionNote] = useState("");

  const activeCase = useMemo(
    () => store.prePayoutCases.find((c) => c.id === selectedId) ?? store.prePayoutCases[0],
    [store.prePayoutCases, selectedId],
  );

  const cycleSummary = useMemo(
    () => (activeCase ? scorePrePayoutCycleTrades(activeCase.trades, 30) : null),
    [activeCase],
  );

  const splitCalc = useMemo(
    () =>
      activeCase
        ? computeDeductedPayoutSplit({
            startingBalanceUsd: activeCase.startingBalanceUsd,
            trades: activeCase.trades,
            deductedTicketIds: activeCase.deductedTicketIds,
            profitSplitPct: activeCase.profitSplitPct,
          })
        : null,
    [activeCase],
  );

  const pendingCount = store.prePayoutCases.filter((c) => c.status === "pending_audit").length;
  const totalDeductedAll = store.prePayoutCases.reduce((sum, c) => {
    const calc = computeDeductedPayoutSplit({
      startingBalanceUsd: c.startingBalanceUsd,
      trades: c.trades,
      deductedTicketIds: c.deductedTicketIds,
      profitSplitPct: c.profitSplitPct,
    });
    return sum + calc.deductedPnlUsd;
  }, 0);

  const handleDecision = (outcome: PrePayoutAuditCase["status"]) => {
    if (!activeCase || !splitCalc) return;
    if (outcome === "partial_deduction" && activeCase.deductedTicketIds.length === 0) {
      toast({
        title: "Select violating tickets first",
        description: "Mark at least one flagged ticket to deduct before issuing a Partial Profit Deduction.",
        variant: "destructive",
      });
      return;
    }
    const note =
      decisionNote.trim() ||
      (outcome === "clean_pass"
        ? "All trades verified compliant; routed to Finance disbursement queue."
        : outcome === "partial_deduction"
          ? `Deducted ${activeCase.deductedTicketIds.length} ticket(s) (${formatCurrency(splitCalc.deductedPnlUsd, tenant.currency)}). Adjusted trader share: ${formatCurrency(splitCalc.traderShareUsd, tenant.currency)}.`
          : outcome === "soft_warning"
            ? "Issued formal compliance warning + 1% per-trade risk cap for next payout cycle."
            : "Hard rule breach confirmed; cycle profit forfeited and account closed.");
    decidePrePayoutAudit(activeCase.id, outcome, note, user.name);
    setDecisionNote("");
    toast({
      title: `Audit Decision Saved · ${activeCase.payoutRef}`,
      description: note,
    });
  };

  const handleExportReceipt = () => {
    if (!activeCase || !splitCalc || !cycleSummary) return;
    const flagMap = new Map(cycleSummary.flaggedTrades.map((f) => [f.ticketId, f]));
    exportToCsv(
      `${activeCase.payoutRef}-deduction-receipt.csv`,
      activeCase.trades.map((t) => {
        const evalRow = flagMap.get(t.ticketId);
        const deducted = activeCase.deductedTicketIds.includes(t.ticketId);
        return {
          payoutRef: activeCase.payoutRef,
          trader: activeCase.traderName,
          accountId: activeCase.accountId,
          ticketId: t.ticketId,
          symbol: t.symbol,
          side: t.side,
          lots: t.lots,
          durationSec: t.durationSeconds,
          pnlUsd: t.pnlUsd,
          flags: evalRow?.flags.join(" | ") || "CLEAN",
          deducted: deducted ? "YES" : "NO",
          adjustedTraderPayoutUsd: splitCalc.traderShareUsd,
          adjustedFundedBalanceUsd: splitCalc.adjustedFundedBalanceUsd,
        };
      }),
    );
  };

  return (
    <Page>
      <PageHeader
        title="Pre-Payout Trading Behavior Audit & Profit-Deduction Desk"
        description="Automated risk scoring of every payout-cycle trade for consistency (>30% single-day), ±2m news fills, martingale doubling, <30s tick scalping, and gambling — with itemized partial profit deductions."
        icon={Scale}
        actions={
          <Button size="sm" variant="outline" onClick={handleExportReceipt} className="h-8 gap-1.5 text-xs">
            <Download className="h-3.5 w-3.5" />
            Export Deduction Receipt (CSV)
          </Button>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Pending Risk Audits"
            value={pendingCount}
            deltaLabel={`${store.prePayoutCases.length} total cycle reviews`}
            tone={pendingCount > 0 ? "warning" : "positive"}
            icon={FileCheck2}
          />
          <MetricCard
            label="Active Cycle Profit"
            value={splitCalc ? formatCurrency(splitCalc.grossCycleProfitUsd, tenant.currency) : "$0"}
            deltaLabel={cycleSummary ? `Max day ${cycleSummary.maxSingleDaySharePct}% (cap 30%)` : undefined}
            tone={cycleSummary?.consistencyBreached ? "warning" : "positive"}
            icon={Scale}
          />
          <MetricCard
            label="Selected Ticket Deductions"
            value={formatCurrency(totalDeductedAll, tenant.currency)}
            deltaLabel={activeCase ? `${activeCase.deductedTicketIds.length} ticket(s) marked on active case` : undefined}
            tone="default"
            icon={Scissors}
          />
          <MetricCard
            label="Adjusted Trader Payout"
            value={splitCalc ? formatCurrency(splitCalc.traderShareUsd, tenant.currency) : "$0"}
            deltaLabel={splitCalc ? `${splitCalc.profitSplitPct}% split · Bal ${formatCurrency(splitCalc.adjustedFundedBalanceUsd, tenant.currency)}` : undefined}
            tone="positive"
            icon={ShieldCheck}
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-[310px_1fr]">
          {/* Queue Rail */}
          <Card className="h-fit">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Payout Audit Queue</CardTitle>
              <CardDescription className="text-xs">
                Select a payout cycle to inspect flagged fills and calculate partial deductions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {store.prePayoutCases.map((item) => {
                const summary = scorePrePayoutCycleTrades(item.trades, 30);
                const badge = OUTCOME_BADGE[item.status];
                const isSelected = activeCase?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full rounded-md border p-3 text-left transition-colors ${
                      isSelected ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">{item.traderName}</span>
                      <span className="font-mono text-[11px] font-semibold tabular-nums">
                        {formatCurrency(summary.totalCycleProfitUsd, tenant.currency)}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                      {item.payoutRef} · {item.accountId}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                      <Badge variant="outline" className={`text-[10px] ${badge.cls}`}>
                        {badge.label}
                      </Badge>
                      <span
                        className={`font-mono text-[10px] font-semibold ${
                          summary.flaggedCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600"
                        }`}
                      >
                        {summary.flaggedCount} flagged
                      </span>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {/* Main Forensic Trade Table + 4-Outcome Decision Bar */}
          {activeCase && cycleSummary && splitCalc ? (
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        {activeCase.traderName} · {activeCase.programName}
                      </CardTitle>
                      <CardDescription className="font-mono text-xs">
                        {activeCase.payoutRef} · Account {activeCase.accountId} · Starting Balance{" "}
                        {formatCurrency(activeCase.startingBalanceUsd, tenant.currency)} · Split {activeCase.profitSplitPct}%
                      </CardDescription>
                    </div>
                    <Badge variant="outline" className={OUTCOME_BADGE[activeCase.status].cls}>
                      {OUTCOME_BADGE[activeCase.status].label}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2.5">Deduct</th>
                          <th className="px-4 py-2.5">Ticket &amp; Symbol</th>
                          <th className="px-4 py-2.5 text-right">Lots / Hold</th>
                          <th className="px-4 py-2.5 text-right">Trade P&amp;L</th>
                          <th className="px-4 py-2.5">Automated Risk Flags</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {activeCase.trades.map((trade) => {
                          const evalInfo = cycleSummary.flaggedTrades.find((f) => f.ticketId === trade.ticketId);
                          const isDeducted = activeCase.deductedTicketIds.includes(trade.ticketId);
                          return (
                            <tr
                              key={trade.ticketId}
                              className={isDeducted ? "bg-rose-500/5" : "hover:bg-muted/20"}
                            >
                              <td className="px-4 py-3">
                                <Button
                                  size="sm"
                                  variant={isDeducted ? "destructive" : "outline"}
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() => togglePrePayoutTicketDeduction(activeCase.id, trade.ticketId)}
                                >
                                  <Scissors className="mr-1 h-3 w-3" />
                                  {isDeducted ? "Deducted" : "Deduct"}
                                </Button>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-mono font-semibold text-foreground">
                                  {trade.ticketId} · {trade.symbol} ({trade.side})
                                </div>
                                <div className="font-mono text-[10.5px] text-muted-foreground">
                                  {trade.tradingDay} · Margin {trade.marginUsedPct}%
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums">
                                <div>{trade.lots.toFixed(2)}L</div>
                                <div className="text-[10.5px] text-muted-foreground">
                                  {trade.durationSeconds}s
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                                <span className={isDeducted ? "line-through text-rose-600" : "text-emerald-600 dark:text-emerald-400"}>
                                  +{formatCurrency(trade.pnlUsd, tenant.currency)}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                {evalInfo && evalInfo.flags.length > 0 ? (
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap gap-1">
                                      {evalInfo.flags.map((f) => (
                                        <Badge
                                          key={f}
                                          variant="outline"
                                          className={
                                            evalInfo.severity === "hard"
                                              ? "border-rose-500/40 text-rose-700 dark:text-rose-400 text-[10px]"
                                              : "border-amber-500/40 text-amber-700 dark:text-amber-400 text-[10px]"
                                          }
                                        >
                                          {f.replace(/_/g, " ")}
                                        </Badge>
                                      ))}
                                    </div>
                                    <p className="text-[11px] text-muted-foreground">
                                      {evalInfo.flagReasons.join(" ")}
                                    </p>
                                  </div>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Clean fill
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Live Recalculation Strip & 4 Decision Outcomes */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Live Deduction Recalculation &amp; Risk Decision</CardTitle>
                  <CardDescription className="text-xs">
                    Choose one of the four standardized dealing-desk payout outcomes. All decisions append to the firm audit trail.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="rounded-md border bg-muted/30 p-3">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">Gross Cycle Profit</p>
                      <p className="mt-1 font-mono text-base font-bold tabular-nums">
                        {formatCurrency(splitCalc.grossCycleProfitUsd, tenant.currency)}
                      </p>
                    </div>
                    <div className="rounded-md border bg-rose-500/5 p-3">
                      <p className="text-[10.5px] uppercase tracking-wide text-rose-600 dark:text-rose-400">Deducted Violations</p>
                      <p className="mt-1 font-mono text-base font-bold tabular-nums text-rose-600 dark:text-rose-400">
                        -{formatCurrency(splitCalc.deductedPnlUsd, tenant.currency)}
                      </p>
                    </div>
                    <div className="rounded-md border bg-emerald-500/5 p-3">
                      <p className="text-[10.5px] uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                        Trader Payout ({splitCalc.profitSplitPct}%)
                      </p>
                      <p className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(splitCalc.traderShareUsd, tenant.currency)}
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/30 p-3">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">Adjusted Funded Balance</p>
                      <p className="mt-1 font-mono text-base font-bold tabular-nums">
                        {formatCurrency(splitCalc.adjustedFundedBalanceUsd, tenant.currency)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="audit-note" className="text-xs">Itemized Trader Receipt Note (optional)</Label>
                    <Input
                      id="audit-note"
                      placeholder="e.g., Deducted TK-90411 (CPI ±2m fill); remainder approved at 80% split."
                      value={decisionNote}
                      onChange={(e) => setDecisionNote(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => handleDecision("clean_pass")} className="h-8 gap-1.5 text-xs">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      1. Clean Pass -&gt; Finance
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleDecision("partial_deduction")}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      2. Partial Profit Deduction
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDecision("soft_warning")}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      3. Soft Warning + 1% Cap
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => handleDecision("hard_breach")}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      4. Hard Breach &amp; Forfeit
                    </Button>
                  </div>
                  {activeCase.decisionNote ? (
                    <div className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">Latest recorded decision:</span>{" "}
                      {activeCase.decisionNote}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </div>
          ) : null}
        </div>
      </PageContent>
    </Page>
  );
}
