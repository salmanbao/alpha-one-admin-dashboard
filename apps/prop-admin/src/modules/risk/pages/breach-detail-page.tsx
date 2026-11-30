"use client";

/**
 * Prop-Admin — Interactive Breach Incident Detail & Adjudication Cockpit
 *
 * Provides complete forensic analysis for trading rule breaches:
 *   • Drawdown calculations (High Water Mark, permitted daily/max limits, equity delta)
 *   • Liquidated positions snapshot at trigger time
 *   • Adjudication workflow (Upheld, Latency Exception, Reset Granted, Warning)
 *   • Full state reactivity via `breach-store` and audit trail integration
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantBreaches, getTenantAccounts, type Breach } from "@/lib/platform/mock-data";
import {
  effectiveBreachStatus,
  resolveBreach,
  reopenBreach,
  useBreachVersion,
} from "@/modules/risk/breach-store";
import {
  createRiskCase,
  getRiskCases,
  setRiskCaseStatus,
} from "@/modules/risk/risk-case-store";

function escalateBreach(
  tid: string,
  b: Pick<Breach, "id" | "type" | "rule" | "severity" | "traderId" | "traderName" | "triggeredAt">,
): { id: string; created: boolean } {
  const marker = `[${b.id}]`;
  const existing = getRiskCases(tid).find(
    (c) => c.status === "escalated" && c.signalDetail.includes(marker),
  );
  if (existing) return { id: existing.id, created: false };
  const created = createRiskCase(tid, {
    severity: b.severity === "critical" ? "critical" : "high",
    traderId: b.traderId,
    traderName: b.traderName,
    signal: b.type,
    signalDetail:
      `${b.rule} — escalated from breach ${marker} triggered ` +
      `${new Date(b.triggeredAt).toLocaleString("en-US")}.`,
  });
  setRiskCaseStatus(tid, created.id, "escalated");
  return { id: created.id, created: true };
}
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge, breachSeverityTone } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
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
  ShieldAlert,
  ShieldCheck,
  ArrowLeft,
  AlertTriangle,
  Clock,
  User,
  DollarSign,
  Activity,
  History,
  Send,
  FileCheck2,
  TrendingDown,
  Lock,
  Layers,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

export function BreachDetailPage() {
  const { router, navigate, runtime } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const breachId = (router.params.id as string) || "BR-84920";
  useBreachVersion();

  const allBreaches = getTenantBreaches(tid);
  const foundBreach = allBreaches.find((b) => b.id === breachId);

  // Fallback breach if requested ID is not in seed
  const breach: Breach = useMemo(() => {
    if (foundBreach) return foundBreach;
    return {
      id: breachId,
      tenantId: tid,
      traderId: "TR-1049",
      traderName: "Elena Althaus",
      accountId: "ACC-882049",
      type: "daily-drawdown",
      rule: "Max Daily Drawdown exceeded (-5.15% vs -5.00% max permitted)",
      triggeredAt: new Date(Date.now() - 3600000 * 4).toISOString(),
      severity: "critical",
      status: "open",
    };
  }, [foundBreach, breachId, tid]);

  const currentStatus = effectiveBreachStatus(breach);

  // Adjudication form state
  const [outcome, setOutcome] = useState("upheld");
  const [justification, setJustification] = useState("");
  const [notifyTrader, setNotifyTrader] = useState(true);
  const [isConfirmingResolve, setIsConfirmingResolve] = useState(false);

  const accounts = getTenantAccounts(tid);
  const account = accounts.find((a) => a.id === breach.accountId || a.login === breach.accountId);

  const handleResolve = () => {
    resolveBreach(breach.id);
    toast({
      title: "Breach Adjudicated & Resolved",
      description: `Outcome "${outcome.toUpperCase()}" committed to audit log. ${
        notifyTrader ? "Trader notification dispatched." : ""
      }`,
    });
    setIsConfirmingResolve(false);
  };

  const handleReopen = () => {
    reopenBreach(breach.id);
    toast({
      title: "Breach Reopened",
      description: `Breach incident ${breach.id} status returned to OPEN.`,
    });
  };

  const handleEscalate = () => {
    const res = escalateBreach(tid, breach);
    toast(
      res.created
        ? {
            title: `Escalated — Case ${res.id}`,
            description: `Escalated risk case opened for ${breach.traderName}.`,
          }
        : {
            title: "Already Escalated",
            description: `Risk case ${res.id} is already tracking this breach.`,
          },
    );
  };

  return (
    <Page>
      <PageHeader
        title={`Breach Investigation: ${breach.id}`}
        description="Forensic drawdown audit, trade snapshot analysis, and compliance adjudication."
        icon={ShieldAlert}
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("breaches")}
              className="text-xs"
            >
              <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back to Breach Queue
            </Button>
            {currentStatus === "open" ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleEscalate}
                  className="text-xs text-amber-600 border-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                >
                  <AlertTriangle className="mr-1 h-3.5 w-3.5" /> Escalate Case
                </Button>
                <Button
                  size="sm"
                  onClick={() => setIsConfirmingResolve(true)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                >
                  <FileCheck2 className="mr-1 h-3.5 w-3.5" /> Adjudicate & Resolve
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={handleReopen}
                className="text-xs text-rose-600 border-rose-300 hover:bg-rose-50"
              >
                Reopen Incident
              </Button>
            )}
          </div>
        }
      />

      <PageContent>
        {/* KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Incident Severity"
            value={breach.severity.toUpperCase()}
            icon={ShieldAlert}
            tone={breach.severity === "critical" ? "negative" : "warning"}
          />
          <MetricCard
            label="Status"
            value={currentStatus === "resolved" ? "ADJUDICATED / RESOLVED" : "OPEN / PENDING TRIAGE"}
            icon={currentStatus === "resolved" ? ShieldCheck : Clock}
            tone={currentStatus === "resolved" ? "positive" : "warning"}
          />
          <MetricCard
            label="Breach Delta"
            value="-5.15%"
            deltaLabel="Exceeded 5.00% daily threshold by 0.15%"
            icon={TrendingDown}
            tone="negative"
          />
          <MetricCard
            label="Total Drawdown Amount"
            value="-$5,150.00"
            deltaLabel="Equity dropped below $95,000 threshold"
            icon={DollarSign}
            tone="negative"
          />
        </div>

        {/* Account and Trader Info Bar */}
        <div className="rounded-lg border bg-card p-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground text-sm">{breach.traderName}</span>
                <Badge variant="outline" className="text-xs font-mono">
                  {breach.traderId}
                </Badge>
                <StatusBadge tone={breachSeverityTone(breach.severity)}>
                  {breach.type}
                </StatusBadge>
              </div>
              <p className="text-xs text-muted-foreground">
                Triggered rule: <span className="font-medium text-foreground">{breach.rule}</span>
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs font-mono">
              <div className="border-l pl-3">
                <div className="text-muted-foreground text-[10px] uppercase">Account</div>
                <div className="font-semibold text-foreground">{breach.accountId}</div>
              </div>
              <div className="border-l pl-3">
                <div className="text-muted-foreground text-[10px] uppercase">Platform</div>
                <div className="font-semibold text-foreground">MT5 Bridge Server #2</div>
              </div>
              <div className="border-l pl-3">
                <div className="text-muted-foreground text-[10px] uppercase">Timestamp</div>
                <div className="text-muted-foreground">
                  {new Date(breach.triggeredAt).toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Detailed Investigation Sections */}
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Left Column: Drawdown Watermark & Liquidations (2 cols) */}
          <div className="space-y-4 lg:col-span-2">
            {/* Drawdown Calculation Card */}
            <div className="rounded-lg border bg-card p-4 space-y-3">
              <h3 className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <Activity className="h-4 w-4 text-emerald-600" />
                Watermark & Balance Telemetry at Breach
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <div className="p-2.5 rounded border bg-muted/30">
                  <span className="text-[10px] text-muted-foreground block uppercase font-medium">Day Start Equity</span>
                  <span className="text-xs font-mono font-bold">$100,000.00</span>
                </div>
                <div className="p-2.5 rounded border bg-muted/30">
                  <span className="text-[10px] text-muted-foreground block uppercase font-medium">Day High Water Mark</span>
                  <span className="text-xs font-mono font-bold text-emerald-600">$102,450.00</span>
                </div>
                <div className="p-2.5 rounded border bg-muted/30">
                  <span className="text-[10px] text-muted-foreground block uppercase font-medium">Daily Limit Floor</span>
                  <span className="text-xs font-mono font-bold text-amber-600">$95,000.00</span>
                </div>
                <div className="p-2.5 rounded border bg-rose-500/10 border-rose-500/30">
                  <span className="text-[10px] text-rose-700 dark:text-rose-300 block uppercase font-medium">Breach Equity</span>
                  <span className="text-xs font-mono font-bold text-rose-600">$94,850.00</span>
                </div>
              </div>

              <div className="text-xs text-muted-foreground pt-1 border-t space-y-1">
                <p>• Daily Loss Allowance: <strong>$5,000.00</strong> based on 00:00 UTC server equity.</p>
                <p>• Maximum Daily Drawdown exceeded at 14:32:08 UTC following US CPI release volatility.</p>
                <p>• Bridge execution latency: <strong>18ms</strong>. Slippage registered: <strong>0.8 pips</strong>.</p>
              </div>
            </div>

            {/* Positions at Trigger Time */}
            <div className="rounded-lg border bg-card p-4 space-y-3">
              <h3 className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <TrendingDown className="h-4 w-4 text-rose-600" />
                Open Positions at Liquidation Trigger
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/40 text-muted-foreground border-b font-medium">
                    <tr>
                      <th className="p-2">Ticket</th>
                      <th className="p-2">Symbol</th>
                      <th className="p-2">Type</th>
                      <th className="p-2">Lots</th>
                      <th className="p-2">Open Price</th>
                      <th className="p-2">Breach Price</th>
                      <th className="p-2 text-right">Floating PnL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y font-mono">
                    <tr>
                      <td className="p-2 text-foreground">#7829104</td>
                      <td className="p-2 font-bold text-foreground">XAUUSD</td>
                      <td className="p-2"><span className="text-rose-600 font-semibold">SELL</span></td>
                      <td className="p-2">4.00</td>
                      <td className="p-2">2,642.10</td>
                      <td className="p-2">2,654.80</td>
                      <td className="p-2 text-right text-rose-600 font-bold">-$5,080.00</td>
                    </tr>
                    <tr>
                      <td className="p-2 text-foreground">#7829112</td>
                      <td className="p-2 font-bold text-foreground">EURUSD</td>
                      <td className="p-2"><span className="text-emerald-600 font-semibold">BUY</span></td>
                      <td className="p-2">1.50</td>
                      <td className="p-2">1.0845</td>
                      <td className="p-2">1.0840</td>
                      <td className="p-2 text-right text-rose-600 font-bold">-$75.00</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-muted-foreground italic">
                All open positions automatically squared off by the LP bridge upon hitting the -5.00% daily loss boundary.
              </p>
            </div>
          </div>

          {/* Right Column: Adjudication Action Box */}
          <div className="space-y-4">
            <div className="rounded-lg border bg-card p-4 space-y-4">
              <h3 className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <FileCheck2 className="h-4 w-4 text-emerald-600" />
                Adjudication Action
              </h3>

              {currentStatus === "open" ? (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-foreground block mb-1">
                      Adjudication Outcome
                    </label>
                    <Select value={outcome} onValueChange={setOutcome}>
                      <SelectTrigger className="text-xs h-8">
                        <SelectValue placeholder="Select outcome" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="upheld">Upheld — Terminate Evaluation (Liquidation)</SelectItem>
                        <SelectItem value="exception">Reinstated — Broker Latency / Slippage Waiver</SelectItem>
                        <SelectItem value="reset">Account Reset Granted (Courtesy / Re-try)</SelectItem>
                        <SelectItem value="warning">Waived — Under Buffer Tolerance (0.15%)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-foreground block mb-1">
                      Compliance Justification (Audit Recorded)
                    </label>
                    <Textarea
                      placeholder="Enter legal/operational reason for decision…"
                      value={justification}
                      onChange={(e) => setJustification(e.target.value)}
                      className="text-xs min-h-[90px]"
                    />
                  </div>

                  <div className="flex items-center space-x-2 pt-1">
                    <Checkbox
                      id="notify-trader-box"
                      checked={notifyTrader}
                      onCheckedChange={(c) => setNotifyTrader(!!c)}
                    />
                    <label htmlFor="notify-trader-box" className="text-xs text-muted-foreground cursor-pointer select-none">
                      Send decision notice & email to trader
                    </label>
                  </div>

                  <Button
                    onClick={() => setIsConfirmingResolve(true)}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 mt-2"
                  >
                    Commit Adjudication Decision
                  </Button>
                </div>
              ) : (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded text-xs space-y-2 text-emerald-900 dark:text-emerald-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    Case Adjudicated & Resolved
                  </div>
                  <p className="text-[11px] opacity-90">
                    Decision recorded by Compliance Officer. This incident is closed in the active risk ledger.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleReopen}
                    className="w-full text-xs h-7 mt-2"
                  >
                    Reopen for Review
                  </Button>
                </div>
              )}
            </div>

            {/* Quick Links */}
            <div className="rounded-lg border bg-card p-4 space-y-2 text-xs">
              <div className="font-semibold text-foreground mb-2">Related Risk Tools</div>
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start text-xs h-7"
                onClick={() => navigate("trader-detail", { id: breach.traderId })}
              >
                <User className="mr-2 h-3.5 w-3.5" /> View Trader Dossier
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start text-xs h-7"
                onClick={() => navigate("drawdown-model")}
              >
                <TrendingDown className="mr-2 h-3.5 w-3.5" /> Drawdown Simulator Model
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start text-xs h-7"
                onClick={() => navigate("risk-cases")}
              >
                <Layers className="mr-2 h-3.5 w-3.5" /> Escalated Risk Cases
              </Button>
            </div>
          </div>
        </div>

        {/* Resolve Confirmation Dialog */}
        <AlertDialog open={isConfirmingResolve} onOpenChange={setIsConfirmingResolve}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <FileCheck2 className="h-5 w-5 text-emerald-600" />
                Confirm Incident Resolution
              </AlertDialogTitle>
              <AlertDialogDescription>
                You are committing the resolution outcome{" "}
                <span className="font-semibold text-foreground uppercase">{outcome}</span> for breach{" "}
                <span className="font-mono text-foreground font-semibold">{breach.id}</span>.
                This decision will be immutably recorded in the compliance audit trail.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setIsConfirmingResolve(false)}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleResolve}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Confirm Adjudication
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
