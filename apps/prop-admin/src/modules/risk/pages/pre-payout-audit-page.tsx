"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Download,
  FileCheck2,
  Lock,
  RotateCcw,
  Scale,
  Scissors,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { usePlatform, useRouter } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getTenantBreaches } from "@/lib/platform/mock-data";
import { computeDeductedPayoutSplit } from "@/lib/platform/trader-desk-logic";
import {
  decidePrePayoutAudit,
  reopenPrePayoutAudit,
  setPrePayoutDeductedTickets,
  togglePrePayoutTicketDeduction,
  useTraderDeskStore,
  type PrePayoutAuditCase,
} from "@/lib/platform/trader-desk-store";
import { listAmlAlerts, useAmlVersion } from "../aml-store";
import { effectiveBreachStatus, useBreachVersion } from "../breach-store";
import { getRiskCases, useRiskCaseVersion } from "../risk-case-store";
import { useRiskHubOpsState } from "../risk-hub-ops-store";
import {
  DEFAULT_AUDIT_POLICY,
  buildPrePayoutAuditCsvRows,
  buildTraderDeductionStatementText,
  evaluatePrePayoutForensics,
  validateAuditDecision,
  type AuditPolicyConfig,
  type PrePayoutForensicReport,
} from "../pre-payout-audit-logic";
import {
  appendAuditDecisionHistory,
  clearSupervisorSignoff,
  recordSupervisorSignoff,
  resetAuditPolicy,
  updateAuditPolicy,
  usePrePayoutAuditOpsState,
} from "../pre-payout-audit-ops-store";

const OUTCOME_BADGE: Record<
  PrePayoutAuditCase["status"],
  { label: string; tone: "success" | "danger" | "warning" | "info" | "muted" }
> = {
  pending_audit: { label: "Pending Risk Audit", tone: "warning" },
  clean_pass: { label: "Clean Pass -> Finance", tone: "success" },
  partial_deduction: { label: "Partial Profit Deducted", tone: "info" },
  soft_warning: { label: "Soft Warning + 1% Cap", tone: "warning" },
  hard_breach: { label: "Hard Breach & Forfeit", tone: "danger" },
};

const ACTIVE_RISK_CASE_STATUSES = new Set([
  "open",
  "investigating",
  "escalated",
  "action-required",
]);

type QueueFilter = "all" | "pending" | "decided";
type QueueSort = "risk" | "payout" | "sla";

function formatHoldDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h}h ${m}m`;
}

function formatShortUtc(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(11, 19) + "Z";
}

function riskTierTone(
  tier: PrePayoutForensicReport["riskTier"],
): "success" | "warning" | "danger" | "info" {
  if (tier === "critical") return "danger";
  if (tier === "high") return "warning";
  if (tier === "medium") return "info";
  return "success";
}

function slaBadgeTone(
  slaState: PrePayoutForensicReport["slaState"],
): "success" | "warning" | "danger" {
  if (slaState === "breached") return "danger";
  if (slaState === "at_risk") return "warning";
  return "success";
}

function gateTone(
  status: "pass" | "warning" | "block",
): "success" | "warning" | "danger" {
  if (status === "block") return "danger";
  if (status === "warning") return "warning";
  return "success";
}

export function PrePayoutAuditPage() {
  const { user, tenant } = usePlatform();
  const { navigate } = useRouter();
  const store = useTraderDeskStore();
  const ops = usePrePayoutAuditOpsState();
  const riskHubOps = useRiskHubOpsState();

  const amlVersion = useAmlVersion();
  const breachVersion = useBreachVersion();
  const riskCaseVersion = useRiskCaseVersion();

  const canConfigure = hasPermission(user, ["risk.configure", "payout.approve"]);
  const actorLabel = user.name || user.email || "operator";

  const [selectedId, setSelectedId] = useState<string>(
    store.prePayoutCases[0]?.id ?? "",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
  const [queueSort, setQueueSort] = useState<QueueSort>("risk");
  const [showFlaggedOnly, setShowFlaggedOnly] = useState(false);

  const [decisionNote, setDecisionNote] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [supervisorNote, setSupervisorNote] = useState("");
  const [hardBreachConfirmOpen, setHardBreachConfirmOpen] = useState(false);
  const [reopenDialogOpen, setReopenDialogOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<AuditPolicyConfig>(ops.policy);
  const [showStatementPreview, setShowStatementPreview] = useState(false);

  const payoutAutoHoldActive = riskHubOps.emergency.payoutAutoHold;

  const amlAlerts = useMemo(() => {
    void amlVersion;
    return listAmlAlerts();
  }, [amlVersion]);

  const openBreaches = useMemo(() => {
    void breachVersion;
    return getTenantBreaches(tenant.id).filter(
      (b) => effectiveBreachStatus(b) === "open",
    );
  }, [tenant.id, breachVersion]);

  const activeRiskCases = useMemo(() => {
    void riskCaseVersion;
    return getRiskCases(tenant.id).filter((rc) =>
      ACTIVE_RISK_CASE_STATUSES.has(rc.status),
    );
  }, [tenant.id, riskCaseVersion]);

  // Pre-compute split + forensic report for every case in the queue
  const evaluatedCases = useMemo(() => {
    return store.prePayoutCases.map((c) => {
      const nameLower = c.traderName.toLowerCase();
      const amlHold = amlAlerts.find(
        (a) =>
          a.payoutHold &&
          (a.status === "open" ||
            a.status === "investigating" ||
            a.status === "escalated") &&
          (a.traderId === c.traderId || a.traderName.toLowerCase() === nameLower),
      );
      const caseBreachCount = openBreaches.filter(
        (b) =>
          b.traderId === c.traderId ||
          b.traderName.toLowerCase() === nameLower ||
          b.accountId === c.accountId,
      ).length;
      const caseRiskCount = activeRiskCases.filter(
        (rc) =>
          rc.traderId === c.traderId ||
          rc.traderName.toLowerCase() === nameLower ||
          rc.accountIds.includes(c.accountId),
      ).length;

      const splitCalc = computeDeductedPayoutSplit({
        startingBalanceUsd: c.startingBalanceUsd,
        trades: c.trades,
        deductedTicketIds: c.deductedTicketIds,
        profitSplitPct: c.profitSplitPct,
      });

      const report = evaluatePrePayoutForensics(c, ops.policy, {
        amlHoldActive: Boolean(amlHold),
        amlHoldReason: amlHold
          ? `${amlHold.typology} (${amlHold.id}) · hold active`
          : undefined,
        openBreachCount: caseBreachCount,
        openRiskCaseCount: caseRiskCount,
        payoutAutoHoldActive,
        adjustedTraderShareUsd: splitCalc.traderShareUsd,
      });

      return {
        auditCase: c,
        splitCalc,
        report,
        amlHoldActive: Boolean(amlHold),
      };
    });
  }, [
    store.prePayoutCases,
    amlAlerts,
    openBreaches,
    activeRiskCases,
    ops.policy,
    payoutAutoHoldActive,
  ]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = evaluatedCases.filter(({ auditCase }) => {
      if (queueFilter === "pending" && auditCase.status !== "pending_audit") {
        return false;
      }
      if (queueFilter === "decided" && auditCase.status === "pending_audit") {
        return false;
      }
      if (!q) return true;
      return (
        auditCase.traderName.toLowerCase().includes(q) ||
        auditCase.payoutRef.toLowerCase().includes(q) ||
        auditCase.accountId.toLowerCase().includes(q) ||
        auditCase.programName.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (queueSort === "payout") {
        return b.splitCalc.traderShareUsd - a.splitCalc.traderShareUsd;
      }
      if (queueSort === "sla") {
        return a.report.slaRemainingHours - b.report.slaRemainingHours;
      }
      return b.report.compositeRiskScore - a.report.compositeRiskScore;
    });
  }, [evaluatedCases, searchQuery, queueFilter, queueSort]);

  const activeEntry = useMemo(
    () =>
      evaluatedCases.find((e) => e.auditCase.id === selectedId) ??
      filteredQueue[0] ??
      evaluatedCases[0] ??
      null,
    [evaluatedCases, filteredQueue, selectedId],
  );

  const activeCase = activeEntry?.auditCase ?? null;
  const splitCalc = activeEntry?.splitCalc ?? null;
  const report = activeEntry?.report ?? null;
  const activeAmlHold = activeEntry?.amlHoldActive ?? false;

  const activeSignoff = activeCase
    ? ops.supervisorSignoffsByCaseId[activeCase.id] ?? null
    : null;
  const activeHistory = activeCase
    ? ops.decisionHistoryByCaseId[activeCase.id] ?? []
    : [];

  const pendingCount = evaluatedCases.filter(
    (e) => e.auditCase.status === "pending_audit",
  ).length;
  const slaWarningCount = evaluatedCases.filter(
    (e) =>
      e.auditCase.status === "pending_audit" &&
      (e.report.slaState === "at_risk" || e.report.slaState === "breached"),
  ).length;
  const totalDeductedQueue = evaluatedCases.reduce(
    (sum, e) => sum + e.splitCalc.deductedPnlUsd,
    0,
  );

  const evalByTicket = useMemo(() => {
    return new Map((report?.tradeEvals ?? []).map((ev) => [ev.ticketId, ev]));
  }, [report]);

  const visibleTrades = useMemo(() => {
    if (!activeCase) return [];
    if (!showFlaggedOnly) return activeCase.trades;
    return activeCase.trades.filter((t) => {
      const ev = evalByTicket.get(t.ticketId);
      return Boolean(ev && ev.flags.length > 0);
    });
  }, [activeCase, showFlaggedOnly, evalByTicket]);

  const statementText = useMemo(() => {
    if (!activeCase || !splitCalc || !report) return "";
    return buildTraderDeductionStatementText(
      activeCase,
      splitCalc,
      report,
      tenant.currency,
    );
  }, [activeCase, splitCalc, report, tenant.currency]);

  const selectCase = (id: string) => {
    setSelectedId(id);
    setDecisionError(null);
    setSupervisorNote("");
  };

  const handleBatchSelect = (mode: "all_flagged" | "hard_only" | "clear") => {
    if (!canConfigure || !activeCase || !report) return;
    if (mode === "clear") {
      setPrePayoutDeductedTickets(activeCase.id, []);
      return;
    }
    const ids = report.tradeEvals
      .filter((ev) =>
        mode === "hard_only" ? ev.severity === "hard" : ev.flags.length > 0,
      )
      .map((ev) => ev.ticketId);
    setPrePayoutDeductedTickets(activeCase.id, ids);
    toast({
      title: mode === "hard_only" ? "Selected hard-flagged tickets" : "Selected all flagged tickets",
      description: `${ids.length} ticket(s) marked for deduction on ${activeCase.payoutRef}.`,
    });
  };

  const executeDecision = (outcome: PrePayoutAuditCase["status"]) => {
    if (!activeCase || !splitCalc || !report) return;
    const validationError = validateAuditDecision({
      outcome,
      deductedTicketIds: activeCase.deductedTicketIds,
      rationale: decisionNote,
      requiresFourEyes: report.requiresFourEyes,
      hasSupervisorSignoff: Boolean(activeSignoff),
      amlHoldActive: activeAmlHold,
      payoutAutoHoldActive,
    });
    if (validationError) {
      setDecisionError(validationError);
      toast({
        title: "Decision blocked by audit control",
        description: validationError,
        variant: "destructive",
      });
      return;
    }

    const note =
      decisionNote.trim() ||
      (outcome === "clean_pass"
        ? "All trades and compliance gates verified clear; routed to Finance disbursement queue."
        : "");

    decidePrePayoutAudit(activeCase.id, outcome, note, actorLabel);
    appendAuditDecisionHistory(activeCase.id, {
      outcome,
      actor: actorLabel,
      note,
      deductedCount: activeCase.deductedTicketIds.length,
      adjustedPayoutUsd: splitCalc.traderShareUsd,
    });
    setDecisionNote("");
    setDecisionError(null);
    setHardBreachConfirmOpen(false);
    toast({
      title: `Audit Decision Saved · ${activeCase.payoutRef}`,
      description: `${OUTCOME_BADGE[outcome].label} — ${note}`,
    });
  };

  const handleDecisionClick = (outcome: PrePayoutAuditCase["status"]) => {
    if (!canConfigure || !activeCase || !report) return;
    if (outcome === "hard_breach") {
      const err = validateAuditDecision({
        outcome: "hard_breach",
        deductedTicketIds: activeCase.deductedTicketIds,
        rationale: decisionNote,
        requiresFourEyes: report.requiresFourEyes,
        hasSupervisorSignoff: Boolean(activeSignoff),
        amlHoldActive: activeAmlHold,
        payoutAutoHoldActive,
      });
      if (err) {
        setDecisionError(err);
        toast({
          title: "Rationale required before forfeiture",
          description: err,
          variant: "destructive",
        });
        return;
      }
      setDecisionError(null);
      setHardBreachConfirmOpen(true);
      return;
    }
    executeDecision(outcome);
  };

  const handleReopenCase = () => {
    if (!canConfigure || !activeCase) return;
    const reason = reopenReason.trim();
    if (reason.length < 8) {
      toast({
        title: "Reason required",
        description: "Provide at least 8 characters explaining why this audit is reopened.",
        variant: "destructive",
      });
      return;
    }
    reopenPrePayoutAudit(activeCase.id, reason, actorLabel);
    clearSupervisorSignoff(activeCase.id);
    appendAuditDecisionHistory(activeCase.id, {
      outcome: "reopened",
      actor: actorLabel,
      note: reason,
      deductedCount: activeCase.deductedTicketIds.length,
      adjustedPayoutUsd: splitCalc?.traderShareUsd ?? 0,
    });
    setReopenReason("");
    setReopenDialogOpen(false);
    toast({
      title: `Audit Reopened · ${activeCase.payoutRef}`,
      description: reason,
    });
  };

  const handleSupervisorSignoff = () => {
    if (!canConfigure || !activeCase) return;
    const signoff = recordSupervisorSignoff(
      activeCase.id,
      supervisorNote,
      actorLabel,
    );
    setSupervisorNote("");
    setDecisionError(null);
    toast({
      title: "Four-Eyes Sign-Off Recorded",
      description: `Countersigned by ${signoff.signedBy} for ${activeCase.payoutRef}.`,
    });
  };

  const handleCopyStatement = async () => {
    if (!statementText || !activeCase) return;
    try {
      await navigator.clipboard.writeText(statementText);
      toast({
        title: "Statement copied",
        description: `Itemized deduction statement for ${activeCase.payoutRef} copied to clipboard.`,
      });
    } catch {
      setShowStatementPreview(true);
      toast({
        title: "Statement ready below",
        description: "Clipboard access unavailable; preview expanded for manual copy.",
      });
    }
  };

  const handleExportReceipt = () => {
    if (!activeCase || !splitCalc || !report) return;
    const rows = buildPrePayoutAuditCsvRows(activeCase, splitCalc, report);
    exportToCsv(`${activeCase.payoutRef}-forensic-audit.csv`, rows);
    toast({
      title: "Forensic receipt exported",
      description: `Exported ${rows.length} trade rows for ${activeCase.payoutRef}.`,
    });
  };

  const openPolicyDialog = () => {
    setDraftPolicy({ ...ops.policy });
    setPolicyOpen(true);
  };

  const handleSavePolicy = () => {
    if (!canConfigure) return;
    updateAuditPolicy(
      {
        consistencyCapPct: Math.max(5, Math.min(100, Number(draftPolicy.consistencyCapPct) || 30)),
        newsWindowSec: Math.max(0, Math.min(900, Number(draftPolicy.newsWindowSec) || 120)),
        minHoldSeconds: Math.max(0, Math.min(600, Number(draftPolicy.minHoldSeconds) || 30)),
        maxMarginPct: Math.max(10, Math.min(100, Number(draftPolicy.maxMarginPct) || 75)),
        martingaleRatio: Math.max(1.2, Math.min(10, Number(draftPolicy.martingaleRatio) || 2)),
        minTradingDays: Math.max(1, Math.min(30, Number(draftPolicy.minTradingDays) || 3)),
        fourEyesThresholdUsd: Math.max(0, Number(draftPolicy.fourEyesThresholdUsd) || 5000),
        slaTargetHours: Math.max(1, Math.min(168, Number(draftPolicy.slaTargetHours) || 24)),
        safetyBufferPct: Math.max(0, Math.min(20, Number(draftPolicy.safetyBufferPct) || 2)),
      },
      actorLabel,
    );
    setPolicyOpen(false);
    toast({
      title: "Audit policy updated",
      description: "All queue cases recalculated against the new thresholds.",
    });
  };

  const handleResetPolicy = () => {
    if (!canConfigure) return;
    resetAuditPolicy(actorLabel);
    setDraftPolicy({ ...DEFAULT_AUDIT_POLICY });
    toast({
      title: "Policy reset to defaults",
      description: "Standard institutional thresholds restored.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Pre-Payout Trading Behavior Audit & Profit-Deduction Desk"
        description={`Institutional compliance & dealing-desk payout review for ${tenant.branding.name} — configurable rule scoring, 6-gate clearance, consistency cure math, Four-Eyes sign-off, and itemized deductions.`}
        icon={Scale}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={openPolicyDialog}
              className="h-8 gap-1.5 text-xs"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Audit Policy
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleCopyStatement}
              disabled={!activeCase}
              className="h-8 gap-1.5 text-xs"
            >
              <ClipboardCopy className="h-3.5 w-3.5" />
              Copy Statement
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportReceipt}
              disabled={!activeCase}
              className="h-8 gap-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export Receipt (CSV)
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => navigate("risk-hub")}
              className="h-8 gap-1.5 text-xs"
            >
              Risk Hub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canConfigure ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span> or{" "}
              <span className="font-mono">payout.approve</span> permission is required to
              modify deductions, policy thresholds, Four-Eyes sign-offs, or audit outcomes.
            </span>
          </div>
        ) : null}

        {payoutAutoHoldActive ? (
          <div className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-foreground">
                  Global Payout Auto-Hold Active (Risk Hub Override)
                </p>
                <p className="text-xs text-muted-foreground">
                  Clean Pass releases require a supervisor override rationale (&gt;= 12 chars).
                  Override set by{" "}
                  <span className="font-medium text-foreground">
                    {riskHubOps.emergency.updatedBy}
                  </span>
                  {riskHubOps.emergency.lastReason
                    ? ` — ${riskHubOps.emergency.lastReason}`
                    : ""}
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("risk-hub")}
              className="shrink-0"
            >
              Manage in Risk Hub
            </Button>
          </div>
        ) : null}

        {/* 4-Card Live KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Pending Risk Audits"
            value={pendingCount}
            deltaLabel={`${evaluatedCases.length} total reviews · ${slaWarningCount} SLA watch`}
            tone={slaWarningCount > 0 ? "negative" : pendingCount > 0 ? "warning" : "positive"}
            icon={FileCheck2}
          />
          <MetricCard
            label="Active Cycle Profit"
            value={
              splitCalc
                ? formatCurrency(splitCalc.grossCycleProfitUsd, tenant.currency)
                : "$0"
            }
            deltaLabel={
              report
                ? report.consistencyBreached
                  ? `Max day ${report.maxSingleDaySharePct}% (> ${ops.policy.consistencyCapPct}%) · Cure +${formatCurrency(report.additionalProfitNeededToCureUsd, tenant.currency)}`
                  : `Max day ${report.maxSingleDaySharePct}% (cap ${ops.policy.consistencyCapPct}%)`
                : undefined
            }
            tone={report?.consistencyBreached ? "warning" : "positive"}
            icon={Scale}
          />
          <MetricCard
            label="Active Case Deductions"
            value={
              splitCalc
                ? formatCurrency(splitCalc.deductedPnlUsd, tenant.currency)
                : "$0"
            }
            deltaLabel={
              activeCase
                ? `${activeCase.deductedTicketIds.length} ticket(s) marked · Queue total ${formatCurrency(totalDeductedQueue, tenant.currency)}`
                : undefined
            }
            tone={splitCalc && splitCalc.deductedPnlUsd > 0 ? "warning" : "default"}
            icon={Scissors}
          />
          <MetricCard
            label="Adjusted Trader Payout"
            value={
              splitCalc
                ? formatCurrency(splitCalc.traderShareUsd, tenant.currency)
                : "$0"
            }
            deltaLabel={
              splitCalc
                ? `${splitCalc.profitSplitPct}% split · Bal ${formatCurrency(splitCalc.adjustedFundedBalanceUsd, tenant.currency)}`
                : undefined
            }
            tone="positive"
            icon={ShieldCheck}
            action={
              report?.requiresFourEyes ? (
                <StatusBadge tone={activeSignoff ? "success" : "warning"}>
                  {activeSignoff ? "4-Eyes Signed" : "4-Eyes Req."}
                </StatusBadge>
              ) : undefined
            }
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-[330px_1fr]">
          {/* Left Queue Rail */}
          <Card className="h-fit">
            <CardHeader className="space-y-3 pb-3">
              <div>
                <CardTitle className="text-sm">Payout Audit Queue</CardTitle>
                <CardDescription className="text-xs">
                  Search, filter, and prioritize payout cycles by risk score, size, or SLA.
                </CardDescription>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search trader, ref, account…"
                  className="h-8 ps-8 text-xs"
                  aria-label="Search payout audit queue"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(["all", "pending", "decided"] as QueueFilter[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setQueueFilter(f)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize transition-colors ${
                        queueFilter === f
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <select
                  value={queueSort}
                  onChange={(e) => setQueueSort(e.target.value as QueueSort)}
                  aria-label="Sort audit queue"
                  className="h-7 rounded-md border bg-background px-2 text-[11px] text-foreground"
                >
                  <option value="risk">Sort: Risk Score</option>
                  <option value="payout">Sort: Payout Size</option>
                  <option value="sla">Sort: Oldest SLA</option>
                </select>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {filteredQueue.length === 0 ? (
                <div className="rounded-md border border-dashed p-5 text-center text-xs text-muted-foreground">
                  No payout cases match the active filter.
                </div>
              ) : (
                filteredQueue.map(({ auditCase: item, report: itemReport, splitCalc: itemSplit }) => {
                  const badge = OUTCOME_BADGE[item.status];
                  const isSelected = activeCase?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectCase(item.id)}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        isSelected
                          ? "border-primary bg-primary/5"
                          : "border-border bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {item.traderName}
                        </span>
                        <span className="font-mono text-[11px] font-semibold tabular-nums">
                          {formatCurrency(itemSplit.traderShareUsd, tenant.currency)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between font-mono text-[10.5px] text-muted-foreground">
                        <span>
                          {item.payoutRef} · {item.accountId}
                        </span>
                        <span>Score {itemReport.compositeRiskScore}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge tone={slaBadgeTone(itemReport.slaState)}>
                            {itemReport.slaRemainingHours <= 0
                              ? "SLA Overdue"
                              : `${itemReport.slaRemainingHours.toFixed(0)}h left`}
                          </StatusBadge>
                          <span
                            className={`font-mono text-[10px] font-semibold ${
                              itemReport.flaggedCount > 0
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600"
                            }`}
                          >
                            {itemReport.flaggedCount} flag{itemReport.flaggedCount === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Right Forensic Workspace */}
          {activeCase && splitCalc && report ? (
            <div className="space-y-4">
              {/* Case Header Card */}
              <Card>
                <CardHeader className="space-y-3 pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base">
                          {activeCase.traderName} · {activeCase.programName}
                        </CardTitle>
                        <StatusBadge tone={riskTierTone(report.riskTier)}>
                          Risk {report.compositeRiskScore}/100 ({report.riskTier})
                        </StatusBadge>
                        <StatusBadge tone={slaBadgeTone(report.slaState)}>
                          <Clock className="me-1 inline h-3 w-3" />
                          {report.slaRemainingHours <= 0
                            ? `${Math.abs(report.slaRemainingHours).toFixed(1)}h past SLA`
                            : `${report.slaRemainingHours.toFixed(1)}h to SLA`}
                        </StatusBadge>
                      </div>
                      <CardDescription className="font-mono text-xs">
                        {activeCase.payoutRef} · Account {activeCase.accountId} · Starting Balance{" "}
                        {formatCurrency(activeCase.startingBalanceUsd, tenant.currency)} · Split{" "}
                        {activeCase.profitSplitPct}% · Requested{" "}
                        {new Date(activeCase.requestedAt).toLocaleString()}
                      </CardDescription>
                    </div>
                    <StatusBadge tone={OUTCOME_BADGE[activeCase.status].tone}>
                      {OUTCOME_BADGE[activeCase.status].label}
                    </StatusBadge>
                  </div>

                  {/* Quick Cross-Desk Jump Links */}
                  <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5">
                    <span className="me-1 text-[11px] font-medium text-muted-foreground">
                      Deep-dive desks:
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={() => navigate("execution-forensics")}
                    >
                      Execution Forensics
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={() => navigate("copy-trading-events")}
                    >
                      Copy Trading
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={() => navigate("news-embargo-control")}
                    >
                      News Embargo
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={() => navigate("payouts")}
                    >
                      Payouts Queue
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                  </div>
                </CardHeader>

                {/* 6-Gate Compliance Eligibility Strip */}
                <CardContent className="pt-0">
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {report.complianceGates.map((gate) => (
                      <div
                        key={gate.id}
                        className="flex items-start justify-between gap-2 rounded-lg border bg-muted/20 p-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-foreground">
                              {gate.label}
                            </span>
                            <StatusBadge tone={gateTone(gate.status)}>
                              {gate.status}
                            </StatusBadge>
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {gate.detail}
                          </p>
                        </div>
                        {gate.targetViewId && gate.status !== "pass" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 shrink-0 px-1.5 text-[10px]"
                            onClick={() => navigate(gate.targetViewId!)}
                          >
                            Open
                            <ArrowUpRight className="ms-0.5 h-3 w-3" />
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Daily P&L Consistency Breakdown + Behavioral Telemetry */}
              <div className="grid gap-4 xl:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm">Daily P&amp;L &amp; Consistency Breakdown</CardTitle>
                      <StatusBadge
                        tone={report.consistencyBreached ? "warning" : "success"}
                      >
                        Cap {ops.policy.consistencyCapPct}%
                      </StatusBadge>
                    </div>
                    <CardDescription className="text-xs">
                      Share of positive cycle profit per trading day vs firm consistency limit.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {report.dailyBuckets.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No trades recorded in cycle.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {report.dailyBuckets.map((bucket) => (
                          <div key={bucket.tradingDay} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <div className="flex items-center gap-1.5 font-mono">
                                <span className="font-semibold text-foreground">
                                  {bucket.tradingDay}
                                </span>
                                <span className="text-[10.5px] text-muted-foreground">
                                  ({bucket.tradeCount} trade{bucket.tradeCount === 1 ? "" : "s"})
                                </span>
                                {bucket.exceedsCap ? (
                                  <Badge variant="outline" className="border-amber-500/40 px-1 py-0 text-[10px] text-amber-700 dark:text-amber-400">
                                    Over Cap
                                  </Badge>
                                ) : null}
                              </div>
                              <span className="font-mono text-[11px] font-semibold tabular-nums">
                                {bucket.pnlUsd >= 0 ? "+" : ""}
                                {formatCurrency(bucket.pnlUsd, tenant.currency)} ({bucket.sharePct}%)
                              </span>
                            </div>
                            <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={`h-full transition-all ${
                                  bucket.exceedsCap
                                    ? "bg-amber-500"
                                    : bucket.pnlUsd < 0
                                      ? "bg-rose-500"
                                      : "bg-emerald-500"
                                }`}
                                style={{
                                  width: `${Math.min(100, Math.max(2, Math.abs(bucket.sharePct)))}%`,
                                }}
                              />
                              <div
                                className="absolute top-0 h-full w-0.5 bg-foreground/70"
                                style={{
                                  left: `${Math.min(99, ops.policy.consistencyCapPct)}%`,
                                }}
                                title={`${ops.policy.consistencyCapPct}% cap threshold`}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {report.consistencyBreached ? (
                      <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                        <span className="font-semibold">Consistency Cure Target:</span>{" "}
                        Trader needs{" "}
                        <span className="font-mono font-semibold tabular-nums">
                          +{formatCurrency(report.additionalProfitNeededToCureUsd, tenant.currency)}
                        </span>{" "}
                        in additional compliant profit across future days to bring max day share below{" "}
                        {ops.policy.consistencyCapPct}%.
                      </div>
                    ) : (
                      <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                        Consistency compliant — max single day is {report.maxSingleDaySharePct}% (cap{" "}
                        {ops.policy.consistencyCapPct}%).
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm">Behavioral Telemetry</CardTitle>
                      <StatusBadge tone={riskTierTone(report.riskTier)}>
                        {report.riskTier}
                      </StatusBadge>
                    </div>
                    <CardDescription className="text-xs">
                      Cycle-level sizing outliers, hold durations, and performance distribution.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      <div className="rounded-md border bg-muted/20 p-2.5">
                        <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                          Win Rate
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                          {report.winRatePct}%
                        </p>
                        <p className="text-[10.5px] text-muted-foreground">
                          {report.winCount}W / {report.lossCount}L
                        </p>
                      </div>
                      <div className="rounded-md border bg-muted/20 p-2.5">
                        <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                          Profit Factor
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                          {report.profitFactor === null ? "∞" : report.profitFactor.toFixed(2)}
                        </p>
                        <p className="text-[10.5px] text-muted-foreground">
                          {activeCase.trades.length} total fills
                        </p>
                      </div>
                      <div className="rounded-md border bg-muted/20 p-2.5">
                        <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                          Trading Days
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                          {report.tradingDaysCount} / {ops.policy.minTradingDays}
                        </p>
                        <p className="text-[10.5px] text-muted-foreground">
                          min required
                        </p>
                      </div>
                      <div className="rounded-md border bg-muted/20 p-2.5">
                        <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                          Median / Max Lots
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                          {report.medianLots.toFixed(2)} / {report.maxLots.toFixed(2)}
                        </p>
                        <p className="text-[10.5px] text-muted-foreground">
                          Outlier {report.lotOutlierRatio.toFixed(1)}x
                        </p>
                      </div>
                      <div className="rounded-md border bg-muted/20 p-2.5">
                        <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                          Avg / Min Hold
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                          {formatHoldDuration(report.avgHoldSeconds)}
                        </p>
                        <p className="text-[10.5px] text-muted-foreground">
                          min {formatHoldDuration(report.shortestHoldSeconds)}
                        </p>
                      </div>
                      <div className="rounded-md border bg-muted/20 p-2.5">
                        <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                          Flag Breakdown
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                          {report.hardFlagCount}H / {report.softFlagCount}S
                        </p>
                        <p className="text-[10.5px] text-muted-foreground">
                          {report.flaggedCount} flagged ticket(s)
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Forensic Trade Table */}
              <Card>
                <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-sm">Forensic Trade Audit Ledger</CardTitle>
                    <CardDescription className="text-xs">
                      Toggle individual or batch tickets to deduct violating profits before split calculation.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant={showFlaggedOnly ? "default" : "outline"}
                      className="h-7 px-2 text-[11px]"
                      onClick={() => setShowFlaggedOnly((v) => !v)}
                    >
                      {showFlaggedOnly
                        ? `Flagged Only (${report.flaggedCount})`
                        : `All Trades (${activeCase.trades.length})`}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      disabled={!canConfigure || report.flaggedCount === 0}
                      onClick={() => handleBatchSelect("all_flagged")}
                    >
                      Select All Flagged
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      disabled={!canConfigure || report.hardFlagCount === 0}
                      onClick={() => handleBatchSelect("hard_only")}
                    >
                      Select Hard Flags
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px]"
                      disabled={!canConfigure || activeCase.deductedTicketIds.length === 0}
                      onClick={() => handleBatchSelect("clear")}
                    >
                      Clear
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2.5">Deduct</th>
                          <th className="px-4 py-2.5">Ticket &amp; Window (UTC)</th>
                          <th className="px-4 py-2.5 text-end">Lots / Margin</th>
                          <th className="px-4 py-2.5 text-end">Hold</th>
                          <th className="px-4 py-2.5 text-end">Trade P&amp;L</th>
                          <th className="px-4 py-2.5">Automated Risk Flags</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {visibleTrades.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-6 text-center text-xs text-muted-foreground">
                              No flagged trades in this cycle. Toggle &ldquo;Flagged Only&rdquo; to inspect all fills.
                            </td>
                          </tr>
                        ) : (
                          visibleTrades.map((trade) => {
                            const evalInfo = evalByTicket.get(trade.ticketId);
                            const isDeducted = activeCase.deductedTicketIds.includes(
                              trade.ticketId,
                            );
                            const lotRatio =
                              trade.prevLots && trade.prevLots > 0
                                ? trade.lots / trade.prevLots
                                : null;
                            return (
                              <tr
                                key={trade.ticketId}
                                className={
                                  isDeducted ? "bg-rose-500/5" : "hover:bg-muted/20"
                                }
                              >
                                <td className="px-4 py-3">
                                  <Button
                                    size="sm"
                                    variant={isDeducted ? "destructive" : "outline"}
                                    className="h-7 px-2 text-[11px]"
                                    disabled={!canConfigure}
                                    onClick={() =>
                                      togglePrePayoutTicketDeduction(
                                        activeCase.id,
                                        trade.ticketId,
                                      )
                                    }
                                  >
                                    <Scissors className="me-1 h-3 w-3" />
                                    {isDeducted ? "Deducted" : "Deduct"}
                                  </Button>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-mono font-semibold text-foreground">
                                    {trade.ticketId} · {trade.symbol} ({trade.side})
                                  </div>
                                  <div className="font-mono text-[10.5px] text-muted-foreground">
                                    {trade.tradingDay} · {formatShortUtc(trade.openTimeUtc)} –{" "}
                                    {formatShortUtc(trade.closeTimeUtc)}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-end font-mono tabular-nums">
                                  <div className="flex items-center justify-end gap-1">
                                    <span>{trade.lots.toFixed(2)}L</span>
                                    {lotRatio && lotRatio >= ops.policy.martingaleRatio ? (
                                      <Badge
                                        variant="outline"
                                        className="border-rose-500/40 px-1 py-0 text-[10px] text-rose-700 dark:text-rose-400"
                                      >
                                        {lotRatio.toFixed(1)}x
                                      </Badge>
                                    ) : null}
                                  </div>
                                  <div className="text-[10.5px] text-muted-foreground">
                                    Margin {trade.marginUsedPct}%
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-end font-mono tabular-nums">
                                  <span
                                    className={
                                      trade.durationSeconds < ops.policy.minHoldSeconds &&
                                      trade.pnlUsd > 0
                                        ? "font-semibold text-amber-700 dark:text-amber-400"
                                        : "text-foreground"
                                    }
                                  >
                                    {formatHoldDuration(trade.durationSeconds)}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-end font-mono font-semibold tabular-nums">
                                  <span
                                    className={
                                      isDeducted
                                        ? "text-rose-600 line-through"
                                        : trade.pnlUsd < 0
                                          ? "text-rose-600 dark:text-rose-400"
                                          : "text-emerald-600 dark:text-emerald-400"
                                    }
                                  >
                                    {trade.pnlUsd >= 0 ? "+" : ""}
                                    {formatCurrency(trade.pnlUsd, tenant.currency)}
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
                                                ? "border-rose-500/40 text-[10px] text-rose-700 dark:text-rose-400"
                                                : "border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400"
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
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Live Deduction Waterfall, Four-Eyes & Decision Desk */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-sm">
                        Live Deduction Recalculation &amp; Risk Decision
                      </CardTitle>
                      <CardDescription className="text-xs">
                        All decisions enforce audit controls and append to the firm audit trail.
                      </CardDescription>
                    </div>
                    {activeCase.status !== "pending_audit" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canConfigure}
                        onClick={() => {
                          setReopenReason("");
                          setReopenDialogOpen(true);
                        }}
                        className="h-7 gap-1.5 text-xs"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reopen Audit
                      </Button>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Recommended Outcome Callout */}
                  <div className="flex flex-col gap-1.5 rounded-lg border border-primary/30 bg-primary/5 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-foreground">
                        Recommended Action:{" "}
                        <span className="uppercase">
                          {OUTCOME_BADGE[report.recommendedAction].label}
                        </span>
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {report.recommendationReason}
                      </p>
                    </div>
                    <StatusBadge tone={OUTCOME_BADGE[report.recommendedAction].tone}>
                      {report.recommendedAction.replace(/_/g, " ")}
                    </StatusBadge>
                  </div>

                  {/* 4-Cell Financial Waterfall */}
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="rounded-md border bg-muted/30 p-3">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                        Gross Cycle Profit
                      </p>
                      <p className="mt-1 font-mono text-base font-bold tabular-nums">
                        {formatCurrency(splitCalc.grossCycleProfitUsd, tenant.currency)}
                      </p>
                    </div>
                    <div className="rounded-md border bg-rose-500/5 p-3">
                      <p className="text-[10.5px] uppercase tracking-wide text-rose-600 dark:text-rose-400">
                        Deducted Violations
                      </p>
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
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                        Adjusted Funded Bal
                      </p>
                      <p className="mt-1 font-mono text-base font-bold tabular-nums">
                        {formatCurrency(splitCalc.adjustedFundedBalanceUsd, tenant.currency)}
                      </p>
                      <p className="text-[10.5px] text-muted-foreground">
                        Firm share {formatCurrency(splitCalc.firmShareUsd, tenant.currency)}
                      </p>
                    </div>
                  </div>

                  {/* Four-Eyes Supervisor Sign-Off Box */}
                  {report.requiresFourEyes || activeSignoff ? (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/5 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <UserCheck className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                          <p className="text-xs font-semibold text-foreground">
                            Four-Eyes Supervisor Sign-Off
                          </p>
                          <StatusBadge tone={activeSignoff ? "success" : "warning"}>
                            {activeSignoff ? "Signed" : `Required (>= ${formatCurrency(ops.policy.fourEyesThresholdUsd, tenant.currency)})`}
                          </StatusBadge>
                        </div>
                        {activeSignoff ? (
                          <span className="text-[11px] text-muted-foreground">
                            By {activeSignoff.signedBy} ·{" "}
                            {new Date(activeSignoff.signedAtIso).toLocaleString()}
                          </span>
                        ) : null}
                      </div>
                      {activeSignoff ? (
                        <p className="text-xs text-muted-foreground">{activeSignoff.note}</p>
                      ) : (
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Input
                            value={supervisorNote}
                            onChange={(e) => setSupervisorNote(e.target.value)}
                            placeholder="Supervisor countersignature note…"
                            className="h-8 text-xs"
                            disabled={!canConfigure}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handleSupervisorSignoff}
                            disabled={!canConfigure}
                            className="h-8 shrink-0 gap-1.5 text-xs"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Record Supervisor Sign-Off
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* Audit Rationale */}
                  <div className="space-y-1.5">
                    <Label htmlFor="audit-note" className="text-xs font-semibold">
                      Itemized Rationale / Trader Receipt Note
                    </Label>
                    <Textarea
                      id="audit-note"
                      placeholder="e.g., Deducted TK-90411 (red-folder news fill within ±2m window); remaining compliant profit approved at 80% split."
                      value={decisionNote}
                      onChange={(e) => {
                        setDecisionNote(e.target.value);
                        if (decisionError) setDecisionError(null);
                      }}
                      rows={2}
                      className="text-xs"
                      disabled={!canConfigure}
                    />
                    {decisionError ? (
                      <p className="text-xs text-destructive">{decisionError}</p>
                    ) : null}
                  </div>

                  {/* 4 Outcome Buttons */}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={!canConfigure}
                      onClick={() => handleDecisionClick("clean_pass")}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      1. Clean Pass -&gt; Finance
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!canConfigure}
                      onClick={() => handleDecisionClick("partial_deduction")}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      2. Partial Profit Deduction
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canConfigure}
                      onClick={() => handleDecisionClick("soft_warning")}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      3. Soft Warning + 1% Cap
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={!canConfigure}
                      onClick={() => handleDecisionClick("hard_breach")}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      4. Hard Breach &amp; Forfeit
                    </Button>
                  </div>

                  {activeCase.decisionNote ? (
                    <div className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        Latest recorded decision:
                      </span>{" "}
                      {activeCase.decisionNote}
                      {activeCase.decidedBy ? ` (${activeCase.decidedBy})` : ""}
                    </div>
                  ) : null}

                  {/* Itemized Trader Statement Preview */}
                  <div className="space-y-2 border-t pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowStatementPreview((v) => !v)}
                        className="text-xs font-semibold text-foreground underline-offset-4 hover:underline"
                      >
                        {showStatementPreview ? "Hide" : "Show"} Itemized Trader Statement Preview
                      </button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={handleCopyStatement}
                        className="h-7 gap-1 px-2 text-[11px]"
                      >
                        <ClipboardCopy className="h-3 w-3" />
                        Copy Text
                      </Button>
                    </div>
                    {showStatementPreview ? (
                      <pre className="max-h-64 overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                        {statementText}
                      </pre>
                    ) : null}
                  </div>

                  {/* Per-Case Decision History */}
                  {activeHistory.length > 0 ? (
                    <div className="space-y-2 border-t pt-3">
                      <p className="text-xs font-semibold text-foreground">
                        Audit Decision History
                      </p>
                      <div className="divide-y rounded-lg border bg-muted/15 text-[11px]">
                        {activeHistory.map((h) => (
                          <div key={h.id} className="space-y-0.5 p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold capitalize text-foreground">
                                {h.outcome.replace(/_/g, " ")} · {h.actor}
                              </span>
                              <span className="font-mono text-muted-foreground">
                                {new Date(h.atIso).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-muted-foreground">{h.note}</p>
                            <p className="font-mono text-[10px] text-muted-foreground">
                              Deducted {h.deductedCount} ticket(s) · Adjusted payout{" "}
                              {formatCurrency(h.adjustedPayoutUsd, tenant.currency)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </div>
          ) : null}
        </div>
      </PageContent>

      {/* Audit Policy Configuration Dialog */}
      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Pre-Payout Audit Policy Thresholds</DialogTitle>
            <DialogDescription>
              Configure risk scoring rules, Four-Eyes release threshold, and SLA targets. Changes
              persist for this session and immediately re-score the queue.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="pol-consistency" className="text-xs">Consistency Cap (%)</Label>
              <Input
                id="pol-consistency"
                type="number"
                value={draftPolicy.consistencyCapPct}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, consistencyCapPct: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-news" className="text-xs">News Window (± sec)</Label>
              <Input
                id="pol-news"
                type="number"
                value={draftPolicy.newsWindowSec}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, newsWindowSec: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-hold" className="text-xs">Min Hold Duration (sec)</Label>
              <Input
                id="pol-hold"
                type="number"
                value={draftPolicy.minHoldSeconds}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, minHoldSeconds: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-margin" className="text-xs">Max Margin Used (%)</Label>
              <Input
                id="pol-margin"
                type="number"
                value={draftPolicy.maxMarginPct}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, maxMarginPct: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-martingale" className="text-xs">Martingale Ratio (x)</Label>
              <Input
                id="pol-martingale"
                type="number"
                step="0.1"
                value={draftPolicy.martingaleRatio}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, martingaleRatio: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-days" className="text-xs">Min Trading Days</Label>
              <Input
                id="pol-days"
                type="number"
                value={draftPolicy.minTradingDays}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, minTradingDays: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-four-eyes" className="text-xs">Four-Eyes Threshold ($)</Label>
              <Input
                id="pol-four-eyes"
                type="number"
                value={draftPolicy.fourEyesThresholdUsd}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, fourEyesThresholdUsd: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-sla" className="text-xs">SLA Target (hours)</Label>
              <Input
                id="pol-sla"
                type="number"
                value={draftPolicy.slaTargetHours}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, slaTargetHours: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="col-span-2 space-y-1">
              <Label htmlFor="pol-buffer" className="text-xs">Safety Buffer (%)</Label>
              <Input
                id="pol-buffer"
                type="number"
                step="0.5"
                value={draftPolicy.safetyBufferPct}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, safetyBufferPct: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
          </div>
          <DialogFooter className="flex flex-wrap justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleResetPolicy}
              disabled={!canConfigure}
            >
              Reset to Defaults
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setPolicyOpen(false)}>
                Close
              </Button>
              <Button onClick={handleSavePolicy} disabled={!canConfigure}>
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Hard Breach Forfeiture Confirmation Dialog */}
      <Dialog open={hardBreachConfirmOpen} onOpenChange={setHardBreachConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Hard Breach &amp; Profit Forfeiture</DialogTitle>
            <DialogDescription>
              You are about to forfeit cycle profits on{" "}
              <span className="font-mono font-semibold text-foreground">
                {activeCase?.payoutRef}
              </span>{" "}
              ({activeCase?.traderName}) and record a permanent hard-breach decision.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs">
            <p className="font-semibold text-foreground">Recorded rationale:</p>
            <p className="mt-1 text-muted-foreground">{decisionNote.trim()}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setHardBreachConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => executeDecision("hard_breach")}
            >
              Confirm Hard Breach &amp; Forfeit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reopen Audit Dialog */}
      <Dialog open={reopenDialogOpen} onOpenChange={setReopenDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reopen Pre-Payout Audit</DialogTitle>
            <DialogDescription>
              Move{" "}
              <span className="font-mono font-semibold text-foreground">
                {activeCase?.payoutRef}
              </span>{" "}
              back to Pending Risk Audit and clear any existing Four-Eyes sign-off.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-1">
            <Label htmlFor="reopen-reason" className="text-xs font-semibold">
              Reason for Reopening (min 8 chars)
            </Label>
            <Textarea
              id="reopen-reason"
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="e.g., Additional tick-replay evidence received from liquidity provider."
              rows={3}
              className="text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopenDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleReopenCase}>Reopen Audit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
