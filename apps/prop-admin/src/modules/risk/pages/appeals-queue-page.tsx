"use client";

/**
 * Breach Appeals Queue & Forensic Split-View Adjudication (`?view=appeals-queue`).
 *
 * Upgraded prop-firm appeals desk:
 * - Persisted Under-Review transitions & officer ownership (`appeals-queue-ops`)
 * - SLA turnaround countdown & overdue escalation alerts
 * - Automated forensic attribution (Bridge/LP Fault vs. Micro-Breach vs. Trader Fault)
 * - Repeat-appellant & prior courtesy-reset abuse history flags
 * - Internal risk-desk compliance notes & Request Evidence workflow
 * - One-click Verdict Reason templates & normalized `applyAccountIntervention` phase
 * - Real Risk Case escalation, Connected Desks, unified filters/sorts, & CSV export
 */

import { useMemo, useState } from "react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Filter,
  Gauge,
  Lock,
  MessageSquarePlus,
  Paperclip,
  RotateCcw,
  Scale,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { applyAccountIntervention } from "@/lib/account-interventions-store";
import {
  breachToReverse,
  decideAppeal,
  useAppeals,
  type Appeal,
  type AppealVerdict,
  type BreachTelemetrySnapshot,
} from "@/lib/appeals-store";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getTenantAccounts } from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform, useRouter } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { createRiskCase } from "../risk-case-store";
import {
  DEFAULT_APPEAL_SLA_POLICY,
  VERDICT_TEMPLATES,
  attributionLabel,
  buildAppealsCsvRows,
  enrichAppealsQueue,
  filterAndSortAppeals,
  mapAccountPhaseForIntervention,
  slaLabel,
  validateInternalNote,
  validateVerdictReason,
  type AppealSlaPolicy,
  type AppealSlaStatus,
  type AppealSortKey,
  type EnrichedAppealRecord,
  type ForensicAttribution,
} from "../appeals-queue-logic";
import {
  addAppealInternalNote,
  assignAppealOwner,
  attachAppealRiskCase,
  markAppealUnderReview,
  requestAppealEvidence,
  updateAppealSlaPolicy,
  useAppealsQueueOpsState,
} from "../appeals-queue-ops-store";

const STATUS_META: Record<
  Appeal["status"],
  { label: string; tone: "success" | "danger" | "warning" | "info" | "muted" }
> = {
  open: { label: "Open", tone: "danger" },
  "under-review": { label: "Under Review", tone: "warning" },
  accepted: { label: "Reversed", tone: "success" },
  rejected: { label: "Upheld", tone: "muted" },
};

const SLA_TONE: Record<
  AppealSlaStatus,
  "success" | "danger" | "warning" | "info" | "muted"
> = {
  overdue: "danger",
  due_soon: "warning",
  on_track: "info",
  closed: "muted",
};

const ATTR_TONE: Record<
  ForensicAttribution,
  "success" | "danger" | "warning" | "info" | "muted"
> = {
  likely_bridge_fault: "danger",
  borderline_micro_breach: "warning",
  clear_trader_breach: "info",
  insufficient_telemetry: "muted",
};

const KIND_LABEL: Record<Appeal["kind"], string> = {
  "outage-claim": "Outage Claim",
  "breach-dispute": "Breach Dispute",
};

function fmt(v: string): string {
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : new Date(t).toLocaleString();
}

export function AppealsQueuePage() {
  const { runtime, user } = usePlatform();
  const { navigate } = useRouter();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canAdjudicate = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const appeals = useAppeals();
  const ops = useAppealsQueueOpsState();
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);

  const report = useMemo(
    () =>
      enrichAppealsQueue({
        appeals,
        accounts,
        overridesByAppealId: ops.overridesByAppealId,
        policy: ops.policy,
      }),
    [appeals, accounts, ops.overridesByAppealId, ops.policy],
  );

  // Unified filters & sort
  const [statusTab, setStatusTab] = useState<"all" | "open" | "decided">("all");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | Appeal["kind"]>("all");
  const [attrFilter, setAttrFilter] = useState<"all" | ForensicAttribution>("all");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortKey, setSortKey] = useState<AppealSortKey>("sla_oldest");

  const filtered = useMemo(
    () =>
      filterAndSortAppeals(report.records, {
        statusTab,
        search,
        kind: kindFilter,
        attribution: attrFilter,
        slaOnlyOverdue: overdueOnly,
        sortKey,
      }),
    [report.records, statusTab, search, kindFilter, attrFilter, overdueOnly, sortKey],
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected: EnrichedAppealRecord | null =
    (selectedId ? filtered.find((r) => r.appeal.id === selectedId) : undefined) ??
    filtered[0] ??
    null;

  // Internal desk note input
  const [internalNoteDraft, setInternalNoteDraft] = useState("");

  // Dialog states
  const [deciding, setDeciding] = useState<{
    record: EnrichedAppealRecord;
    verdict: AppealVerdict;
    remedy: "reverse" | "courtesy-reset";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [verdictError, setVerdictError] = useState<string | null>(null);

  const [infoTarget, setInfoTarget] = useState<EnrichedAppealRecord | null>(null);
  const [infoPrompt, setInfoPrompt] = useState("");

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState<AppealSlaPolicy>(ops.policy);

  const isActionable = (s: Appeal["status"]) =>
    s === "open" || s === "under-review";

  function handleMarkUnderReview(rec: EnrichedAppealRecord) {
    if (!canAdjudicate) return;
    markAppealUnderReview(rec.appeal.id, actor);
    toast({
      title: "Moved to Under Review",
      description: `${rec.appeal.id} persisted and assigned to ${rec.assignee ?? actor}.`,
    });
  }

  function handleAssignToMe(rec: EnrichedAppealRecord) {
    if (!canAdjudicate) return;
    assignAppealOwner(rec.appeal.id, actor, actor);
    toast({
      title: "Assigned to you",
      description: `${rec.appeal.id} is now owned by ${actor}.`,
    });
  }

  function handleAddInternalNote() {
    if (!canAdjudicate || !selected) return;
    const err = validateInternalNote(internalNoteDraft);
    if (err) {
      toast({ title: "Note too short", description: err, variant: "destructive" });
      return;
    }
    addAppealInternalNote(selected.appeal.id, internalNoteDraft, actor);
    setInternalNoteDraft("");
    toast({
      title: "Internal note saved",
      description: `Private risk-desk note attached to ${selected.appeal.id}.`,
    });
  }

  function handleSubmitEvidenceRequest() {
    if (!canAdjudicate || !infoTarget) return;
    if (infoPrompt.trim().length < 8) {
      toast({
        title: "Details required",
        description: "Describe the requested evidence (min 8 chars).",
        variant: "destructive",
      });
      return;
    }
    requestAppealEvidence(infoTarget.appeal.id, infoPrompt, actor);
    toast({
      title: "Evidence request logged",
      description: `${infoTarget.appeal.id} moved to Under Review with request saved.`,
    });
    setInfoTarget(null);
    setInfoPrompt("");
  }

  function handleEscalateToCase(rec: EnrichedAppealRecord) {
    if (!canAdjudicate) return;
    if (rec.escalatedCaseId) {
      navigate("risk-cases");
      return;
    }
    const created = createRiskCase(tid, {
      severity:
        rec.attribution === "likely_bridge_fault" || rec.slaStatus === "overdue"
          ? "critical"
          : "high",
      traderId: rec.appeal.traderId,
      traderName: rec.appeal.traderId,
      signal: `Disputed Breach Appeal (${rec.appeal.id})`,
      signalDetail: `${rec.attributionReason} Account ${rec.accountLogin}.`,
    });
    attachAppealRiskCase(rec.appeal.id, created.id, actor);
    toast({
      title: "Escalated to Risk Case",
      description: `Created ${created.id} for appeal ${rec.appeal.id}.`,
    });
  }

  function openVerdict(
    record: EnrichedAppealRecord,
    verdict: AppealVerdict,
    remedy: "reverse" | "courtesy-reset" = "reverse",
  ) {
    setReason("");
    setVerdictError(null);
    setDeciding({ record, verdict, remedy });
  }

  function confirmVerdict() {
    if (!deciding || !canAdjudicate) return;
    const err = validateVerdictReason(reason);
    if (err) {
      setVerdictError(err);
      return;
    }
    const isCourtesyReset =
      deciding.verdict === "accepted" && deciding.remedy === "courtesy-reset";
    const verdictText = isCourtesyReset
      ? `[Courtesy Reset Granted] ${reason.trim()}`
      : reason.trim();

    const done = decideAppeal(
      tid,
      deciding.record.appeal.id,
      deciding.verdict,
      verdictText,
    );
    if (done) {
      if (isCourtesyReset) {
        const matchedAccount = accounts.find(
          (acc) =>
            acc.id === deciding.record.appeal.accountId ||
            acc.login === deciding.record.appeal.accountId,
        );
        try {
          applyAccountIntervention({
            accountId: matchedAccount?.id ?? deciding.record.appeal.accountId,
            login: matchedAccount?.login ?? deciding.record.accountLogin,
            currentPhase: mapAccountPhaseForIntervention(matchedAccount?.phase),
            type: "reset",
            reason: `Appeal ${done.id} courtesy reset: ${reason.trim()}`,
            actor,
            resetBalanceToUsd: matchedAccount?.balance,
          });
        } catch {
          // Synthetic fallback
        }
        recordAudit({
          action: "Granted courtesy reset on appeal",
          entity: "appeal",
          entityId: done.id,
          summary: `${done.id} (${done.traderId} · ${done.accountId}) approved with Courtesy Reset.`,
          severity: "info",
          module: "risk",
          actor,
        });
      }
      const reversed =
        deciding.verdict === "accepted" ? breachToReverse(done) : undefined;
      toast({
        title: isCourtesyReset
          ? "Appeal approved — courtesy reset issued"
          : deciding.verdict === "accepted"
            ? "Appeal approved — breach reversed"
            : "Breach upheld — appeal rejected",
        description: reversed
          ? `${done.id} decided — breach ${reversed.id} reversed; trader notified.`
          : `${done.id} decided — trader notified with verdict reason.`,
      });
    }
    setDeciding(null);
    setReason("");
    setVerdictError(null);
  }

  function handleSavePolicy() {
    if (!canAdjudicate) return;
    updateAppealSlaPolicy(
      {
        targetHours: Math.max(1, Math.min(168, Number(policyDraft.targetHours) || 24)),
        highLatencyMs: Math.max(50, Number(policyDraft.highLatencyMs) || 200),
        highSlippagePips: Math.max(1, Number(policyDraft.highSlippagePips) || 5),
        microBreachUsd: Math.max(10, Number(policyDraft.microBreachUsd) || 100),
      },
      actor,
    );
    setPolicyOpen(false);
    toast({
      title: "SLA & forensic policy saved",
      description: `SLA ${policyDraft.targetHours}h · Latency ≥${policyDraft.highLatencyMs}ms.`,
    });
  }

  function handleExportCsv() {
    const rows = buildAppealsCsvRows(filtered);
    exportToCsv(`appeals-queue-${tid}.csv`, rows);
    toast({
      title: "Exported CSV",
      description: `${rows.length} appeal record(s) exported.`,
    });
  }

  const pendingBreach =
    deciding?.verdict === "accepted"
      ? breachToReverse(deciding.record.appeal)
      : undefined;
  const selectedBreach = selected?.appeal.evidence.breachAlertId
    ? breachToReverse(selected.appeal)
    : undefined;
  const snapshot = selected?.appeal.evidence.breachSnapshot;

  return (
    <Page>
      <PageHeader
        title="Breach Appeals Queue"
        description="Side-by-side adjudication desk with SLA tracking, automated bridge/LP fault attribution, repeat-appellant flags, and persisted desk notes."
        icon={Scale}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                setPolicyDraft(ops.policy);
                setPolicyOpen(true);
              }}
            >
              <Settings2 className="h-3.5 w-3.5" />
              SLA Policy
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={() => navigate("risk-hub")}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Risk Hub
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canAdjudicate ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Read-only view — <strong>risk.configure</strong> permission is required to
              assign appeals, request evidence, add notes, or issue breach verdicts.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Open Appeals"
            value={report.openCount}
            icon={AlertTriangle}
            tone={report.openCount > 0 ? "warning" : "positive"}
            deltaLabel={`${report.underReviewCount} under review · ${report.totalAppeals} total`}
          />
          <MetricCard
            label="SLA Overdue"
            value={report.overdueSlaCount}
            icon={Clock}
            tone={report.overdueSlaCount > 0 ? "negative" : "positive"}
            deltaLabel={`Target ≤ ${ops.policy.targetHours}h turnaround`}
          />
          <MetricCard
            label="Likely Bridge Faults"
            value={report.likelyBridgeFaultCount}
            icon={Gauge}
            tone={report.likelyBridgeFaultCount > 0 ? "negative" : "default"}
            deltaLabel={`Latency ≥ ${ops.policy.highLatencyMs}ms or slip ≥ ${ops.policy.highSlippagePips}p`}
          />
          <MetricCard
            label="Breaches Reversed"
            value={report.reversedCount}
            icon={CheckCircle2}
            tone="positive"
            deltaLabel={`${report.reversalRatePct}% reversal rate of decided`}
          />
          <MetricCard
            label="Breaches Upheld"
            value={report.upheldCount}
            icon={XCircle}
            deltaLabel="Original enforcement affirmed"
          />
        </div>

        {/* Connected Desks Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Separator orientation="vertical" className="h-4" />
          {[
            { id: "breaches", label: "Breaches" },
            { id: "execution-forensics", label: "Execution Forensics" },
            { id: "risk-rule-engine", label: "Risk Rule Engine" },
            { id: "drawdown-model", label: "Drawdown Model" },
            { id: "near-breach-radar", label: "Near-Breach Radar" },
            { id: "risk-cases", label: "Risk Cases" },
          ].map((desk) => (
            <Button
              key={desk.id}
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate(desk.id)}
            >
              {desk.label}
              <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
            </Button>
          ))}
        </div>

        {/* Unified Filter & Sort Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2.5">
          <div className="flex items-center gap-1 rounded-md border bg-muted/30 p-0.5">
            {(["all", "open", "decided"] as const).map((tab) => (
              <Button
                key={tab}
                size="sm"
                variant={statusTab === tab ? "secondary" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setStatusTab(tab)}
              >
                {tab === "all"
                  ? `All (${report.totalAppeals})`
                  : tab === "open"
                    ? `Open (${report.openCount})`
                    : "Decided"}
              </Button>
            ))}
          </div>

          <Filter className="h-3.5 w-3.5 text-muted-foreground" />
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search appeal ID, trader, account, symbol…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as "all" | Appeal["kind"])}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="all">All Kinds</option>
            <option value="breach-dispute">Breach Dispute</option>
            <option value="outage-claim">Outage Claim</option>
          </select>
          <select
            value={attrFilter}
            onChange={(e) =>
              setAttrFilter(e.target.value as "all" | ForensicAttribution)
            }
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="all">All Attribution</option>
            <option value="likely_bridge_fault">Bridge / LP Fault</option>
            <option value="borderline_micro_breach">Micro-Breach</option>
            <option value="clear_trader_breach">Trader Fault</option>
            <option value="insufficient_telemetry">No Telemetry</option>
          </select>
          <Button
            size="sm"
            variant={overdueOnly ? "destructive" : "outline"}
            className="h-8 gap-1 px-2 text-xs"
            onClick={() => setOverdueOnly((v) => !v)}
          >
            <Clock className="h-3.5 w-3.5" />
            Overdue Only
          </Button>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as AppealSortKey)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="sla_oldest">Oldest / SLA First</option>
            <option value="newest">Newest First</option>
            <option value="breach_delta_asc">Smallest Breach Margin</option>
            <option value="latency_desc">Highest Bridge Latency</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            No appeals match your current filters.
          </div>
        ) : (
          <>
            {/* Queue Selector Strip */}
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
              {filtered.map((rec) => {
                const isSelected = selected?.appeal.id === rec.appeal.id;
                const actionable = canAdjudicate && isActionable(rec.effectiveStatus);
                return (
                  <div
                    key={rec.appeal.id}
                    className={cn(
                      "rounded-xl border p-3 transition-all",
                      isSelected
                        ? "border-primary bg-primary/5 ring-2 ring-primary/30"
                        : "bg-card hover:bg-muted/40",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(rec.appeal.id)}
                      className="block w-full text-start focus-visible:outline-none"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-foreground">
                          {rec.appeal.id}
                        </span>
                        <StatusBadge tone={STATUS_META[rec.effectiveStatus].tone}>
                          {STATUS_META[rec.effectiveStatus].label}
                        </StatusBadge>
                      </div>
                      <p className="mt-1 truncate text-xs font-semibold text-foreground">
                        {rec.appeal.traderId}{" "}
                        <span className="font-mono font-normal text-muted-foreground">
                          ({rec.accountLogin})
                        </span>
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        <StatusBadge tone={ATTR_TONE[rec.attribution]}>
                          {attributionLabel(rec.attribution)}
                        </StatusBadge>
                        {rec.slaStatus !== "closed" ? (
                          <StatusBadge tone={SLA_TONE[rec.slaStatus]}>
                            {rec.ageHours}h · {slaLabel(rec.slaStatus)}
                          </StatusBadge>
                        ) : null}
                      </div>
                    </button>
                    {actionable ? (
                      <div className="mt-2.5 flex gap-1.5 border-t pt-2 md:hidden">
                        <Button
                          size="sm"
                          className="min-h-[40px] flex-1 text-xs"
                          onClick={() => openVerdict(rec, "accepted", "reverse")}
                        >
                          Reverse
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-[40px] flex-1 text-xs"
                          onClick={() => openVerdict(rec, "rejected")}
                        >
                          Uphold
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Side-by-Side Split-View Adjudication */}
            {selected ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {/* LEFT PANE */}
                <section className="flex flex-col justify-between space-y-4 rounded-xl border bg-card p-5 shadow-xs">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-foreground">
                            {selected.appeal.id}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {KIND_LABEL[selected.appeal.kind]}
                          </Badge>
                          <StatusBadge tone={STATUS_META[selected.effectiveStatus].tone}>
                            {STATUS_META[selected.effectiveStatus].label}
                          </StatusBadge>
                          {selected.slaStatus !== "closed" ? (
                            <StatusBadge tone={SLA_TONE[selected.slaStatus]}>
                              {selected.ageHours}h · {slaLabel(selected.slaStatus)}
                            </StatusBadge>
                          ) : null}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Trader{" "}
                          <button
                            type="button"
                            className="font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline"
                            onClick={() =>
                              navigate("trader-detail", { id: selected.appeal.traderId })
                            }
                          >
                            {selected.appeal.traderId}
                          </button>{" "}
                          · Account{" "}
                          <button
                            type="button"
                            className="font-mono font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline"
                            onClick={() =>
                              navigate("account-workspace", { id: selected.appeal.accountId })
                            }
                          >
                            {selected.accountLogin}
                          </button>{" "}
                          · {fmt(selected.appeal.openedAt)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {selected.assignee ? (
                          <Badge variant="secondary" className="gap-1 text-[10px]">
                            <UserCheck className="h-3 w-3" /> {selected.assignee}
                          </Badge>
                        ) : canAdjudicate && isActionable(selected.effectiveStatus) ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            onClick={() => handleAssignToMe(selected)}
                          >
                            <UserCheck className="h-3 w-3" /> Assign to Me
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {/* Repeat Appellant / Courtesy History Warning */}
                    {selected.traderTotalAppealsCount > 1 ||
                    selected.traderPriorCourtesyResetsCount > 0 ? (
                      <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Repeat appellant: <strong>{selected.traderTotalAppealsCount}</strong>{" "}
                          total appeals ·{" "}
                          <strong>{selected.traderPriorCourtesyResetsCount}</strong> prior
                          courtesy reset(s). Verify abuse pattern before granting grace.
                        </span>
                      </div>
                    ) : null}

                    {/* Rule & Claim Summary */}
                    <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-xs">
                      <p className="font-semibold text-foreground">Rule &amp; Claim Summary</p>
                      {selected.appeal.evidence.ruleId ? (
                        <p className="tabular-nums">
                          Rule{" "}
                          <code className="rounded bg-muted px-1 font-mono">
                            {selected.appeal.evidence.ruleId}
                          </code>
                          {typeof selected.appeal.evidence.threshold === "number" &&
                          typeof selected.appeal.evidence.observed === "number" ? (
                            <span>
                              {" "}— Limit{" "}
                              <strong>{selected.appeal.evidence.threshold}%</strong> vs.
                              Observed{" "}
                              <strong className="text-rose-600 dark:text-rose-400">
                                {selected.appeal.evidence.observed}%
                              </strong>
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                      <p className="text-muted-foreground">
                        {selected.appeal.notes ?? "No summary supplied."}
                      </p>
                      {selectedBreach ? (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          Linked Risk Alert: {selectedBreach.id} ({selectedBreach.ruleName})
                        </p>
                      ) : null}
                    </div>

                    {/* Trader Statement */}
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold">
                        <FileText className="h-3.5 w-3.5 text-primary" />
                        Trader Dispute Statement
                      </p>
                      <div className="rounded-lg border bg-background p-3 text-xs leading-relaxed">
                        {snapshot?.traderClaimNotes ?? selected.appeal.notes ?? "—"}
                      </div>
                    </div>

                    {/* Evidence Request Banner */}
                    {selected.infoRequestNote ? (
                      <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-xs">
                        <p className="font-semibold text-sky-900 dark:text-sky-200">
                          Evidence Requested ({selected.infoRequestedAt ? fmt(selected.infoRequestedAt) : "Pending"})
                        </p>
                        <p className="mt-0.5 text-muted-foreground">{selected.infoRequestNote}</p>
                      </div>
                    ) : null}

                    {/* Attachments */}
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold">
                        <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
                        Submitted Evidence ({snapshot?.traderAttachments.length ?? 0})
                      </p>
                      {snapshot?.traderAttachments.length ? (
                        <div className="space-y-1.5">
                          {snapshot.traderAttachments.map((att) => (
                            <div
                              key={att.id}
                              className="flex items-center justify-between rounded-lg border bg-muted/20 px-3 py-1.5 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="shrink-0 text-[10px] uppercase text-muted-foreground">
                                  {att.kind}
                                </span>
                                <span className="truncate font-mono">{att.name}</span>
                              </div>
                              <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                                {att.size}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">No files attached.</p>
                      )}
                    </div>

                    {/* Internal Compliance Notes (Private to Risk Desk) */}
                    <div className="space-y-2 border-t pt-3">
                      <p className="flex items-center gap-1.5 text-xs font-semibold">
                        <MessageSquarePlus className="h-3.5 w-3.5 text-muted-foreground" />
                        Internal Risk-Desk Notes ({selected.internalNotes.length})
                      </p>
                      {canAdjudicate ? (
                        <div className="flex gap-2">
                          <Input
                            value={internalNoteDraft}
                            onChange={(e) => setInternalNoteDraft(e.target.value)}
                            placeholder="Add private investigation note (not shown to trader)…"
                            className="h-8 text-xs"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 px-2.5"
                            onClick={handleAddInternalNote}
                          >
                            <Send className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : null}
                      {selected.internalNotes.length > 0 ? (
                        <div className="max-h-28 space-y-1.5 overflow-y-auto">
                          {selected.internalNotes.map((n) => (
                            <div
                              key={n.id}
                              className="rounded-md border bg-muted/30 px-2.5 py-1.5 text-[11px]"
                            >
                              <div className="flex justify-between font-medium text-muted-foreground">
                                <span>{n.actor}</span>
                                <span>{fmt(n.atIso)}</span>
                              </div>
                              <p className="mt-0.5 text-foreground">{n.text}</p>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {/* Existing Verdict */}
                    {selected.appeal.verdictReason ? (
                      <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
                        <p className="font-semibold text-primary">
                          Recorded Verdict · {STATUS_META[selected.effectiveStatus].label}
                        </p>
                        <p className="mt-1">{selected.appeal.verdictReason}</p>
                        {selected.appeal.decidedAt ? (
                          <p className="mt-1 text-[10px] text-muted-foreground">
                            Decided {fmt(selected.appeal.decidedAt)}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {/* Verdict Action Bar */}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
                    <Button
                      size="sm"
                      variant={selected.escalatedCaseId ? "secondary" : "ghost"}
                      className="gap-1.5 text-xs"
                      disabled={!canAdjudicate && !selected.escalatedCaseId}
                      onClick={() => handleEscalateToCase(selected)}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {selected.escalatedCaseId ?? "Escalate Case"}
                    </Button>
                    {canAdjudicate && isActionable(selected.effectiveStatus) ? (
                      <>
                        {selected.effectiveStatus === "open" ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="gap-1 text-xs"
                            onClick={() => handleMarkUnderReview(selected)}
                          >
                            <Clock className="h-3.5 w-3.5" /> Under Review
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-xs"
                          onClick={() => {
                            setInfoTarget(selected);
                            setInfoPrompt("");
                          }}
                        >
                          <Paperclip className="h-3.5 w-3.5" /> Request Info
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-xs text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
                          onClick={() => openVerdict(selected, "rejected")}
                        >
                          <XCircle className="h-3.5 w-3.5" /> Uphold
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-xs text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
                          onClick={() =>
                            openVerdict(selected, "accepted", "courtesy-reset")
                          }
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Courtesy Reset
                        </Button>
                        <Button
                          size="sm"
                          className="gap-1 text-xs"
                          onClick={() => openVerdict(selected, "accepted", "reverse")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Reverse Breach
                        </Button>
                      </>
                    ) : null}
                  </div>
                </section>

                {/* RIGHT PANE: Automated Forensic Attribution & Telemetry */}
                <section className="space-y-4 rounded-xl border bg-card p-5 shadow-xs">
                  <div className="flex items-center justify-between gap-2 border-b pb-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-bold">
                        <Activity className="h-4 w-4 text-rose-600" />
                        Tick / Trade Breach Telemetry
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Server-side LD4 bridge snapshot captured at breach.
                      </p>
                    </div>
                    {snapshot ? (
                      <span className="font-mono text-xs font-semibold tabular-nums">
                        {snapshot.symbol} @ {snapshot.triggerTickPrice}
                      </span>
                    ) : null}
                  </div>

                  {/* Automated Attribution Banner */}
                  <div
                    className={cn(
                      "rounded-lg border p-3 text-xs",
                      selected.attribution === "likely_bridge_fault"
                        ? "border-rose-500/40 bg-rose-500/10"
                        : selected.attribution === "borderline_micro_breach"
                          ? "border-amber-500/40 bg-amber-500/10"
                          : "border-border bg-muted/30",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge tone={ATTR_TONE[selected.attribution]}>
                        Forensic Attribution: {attributionLabel(selected.attribution)}
                      </StatusBadge>
                      <span className="text-[11px] font-medium text-muted-foreground">
                        Suggested:{" "}
                        <strong className="capitalize text-foreground">
                          {selected.recommendedVerdict.replace("-", " ")}
                        </strong>
                      </span>
                    </div>
                    <p className="mt-1.5 text-muted-foreground">
                      {selected.attributionReason}
                    </p>
                  </div>

                  {snapshot ? (
                    <>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                        <div className="rounded-lg border bg-muted/25 p-2.5">
                          <span className="text-[10px] text-muted-foreground">Equity</span>
                          <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-rose-600 dark:text-rose-400">
                            {formatCurrencyValue(snapshot.equityAtBreach, currency)}
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/25 p-2.5">
                          <span className="text-[10px] text-muted-foreground">Floor</span>
                          <p className="mt-0.5 font-mono text-xs font-bold tabular-nums">
                            {formatCurrencyValue(snapshot.drawdownFloor, currency)}
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/25 p-2.5">
                          <span className="text-[10px] text-muted-foreground">Breach Delta</span>
                          <p className="mt-0.5 font-mono text-xs font-bold tabular-nums">
                            {selected.breachDeltaUsd !== null
                              ? formatCurrencyValue(selected.breachDeltaUsd, currency)
                              : "—"}
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/25 p-2.5">
                          <span className="text-[10px] text-muted-foreground">Latency</span>
                          <p
                            className={cn(
                              "mt-0.5 font-mono text-xs font-bold tabular-nums",
                              snapshot.bridgeLatencyMs >= ops.policy.highLatencyMs
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600 dark:text-emerald-400",
                            )}
                          >
                            {snapshot.bridgeLatencyMs} ms
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/25 p-2.5">
                          <span className="text-[10px] text-muted-foreground">Slippage</span>
                          <p
                            className={cn(
                              "mt-0.5 font-mono text-xs font-bold tabular-nums",
                              snapshot.slippagePips >= ops.policy.highSlippagePips
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600 dark:text-emerald-400",
                            )}
                          >
                            {snapshot.slippagePips} pips
                          </p>
                        </div>
                      </div>

                      <div className="rounded-lg border bg-background p-3">
                        <div className="mb-1.5 flex items-center justify-between text-[11px]">
                          <span className="font-semibold">
                            Equity vs. Breach Floor Trajectory
                          </span>
                          <span className="font-mono text-[10px] text-rose-600 dark:text-rose-400">
                            ● Triggering tick ({snapshot.triggerTickPrice})
                          </span>
                        </div>
                        <BreachSnapshotChart snapshot={snapshot} />
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold">
                          Positions Liquidated ({snapshot.openPositionsAtLiquidation.length})
                        </p>
                        <div className="overflow-x-auto rounded-lg border">
                          <table className="w-full text-start text-xs">
                            <thead className="bg-muted/50 text-[11px] font-medium text-muted-foreground">
                              <tr>
                                <th className="px-2.5 py-2">Ticket</th>
                                <th className="px-2.5 py-2">Symbol</th>
                                <th className="px-2.5 py-2">Side</th>
                                <th className="px-2.5 py-2 text-end">Lots</th>
                                <th className="px-2.5 py-2 text-end">Entry → Liq.</th>
                                <th className="px-2.5 py-2 text-end">P&amp;L</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {snapshot.openPositionsAtLiquidation.map((pos) => (
                                <tr key={pos.ticket}>
                                  <td className="px-2.5 py-2 font-mono">{pos.ticket}</td>
                                  <td className="px-2.5 py-2 font-mono">{pos.symbol}</td>
                                  <td className="px-2.5 py-2 font-semibold uppercase">
                                    <span
                                      className={
                                        pos.side === "buy"
                                          ? "text-emerald-600"
                                          : "text-rose-600"
                                      }
                                    >
                                      {pos.side}
                                    </span>
                                  </td>
                                  <td className="px-2.5 py-2 text-end font-mono tabular-nums">
                                    {pos.lots}
                                  </td>
                                  <td className="px-2.5 py-2 text-end font-mono text-[11px] tabular-nums">
                                    {pos.entryPrice} → {pos.liquidationPrice}
                                  </td>
                                  <td className="px-2.5 py-2 text-end font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                                    {formatCurrencyValue(pos.pnlUsd, currency)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
                      No automated tick snapshot attached. Trade refs:{" "}
                      {selected.appeal.evidence.tradeRefs.join(", ") || "none"}.
                    </div>
                  )}
                </section>
              </div>
            ) : null}
          </>
        )}
      </PageContent>

      {/* Dialog 1: Verdict Confirmation with One-Click Templates */}
      <Dialog
        open={Boolean(deciding)}
        onOpenChange={(o) => {
          if (!o) {
            setDeciding(null);
            setVerdictError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {deciding ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {deciding.verdict === "accepted"
                    ? deciding.remedy === "courtesy-reset"
                      ? "Approve & Grant Courtesy Reset"
                      : "Approve & Reverse Breach"
                    : "Uphold Breach & Reject Appeal"}{" "}
                  — {deciding.record.appeal.id}
                </DialogTitle>
                <DialogDescription>
                  Verdict reason is persisted to the audit trail and delivered to the
                  trader&apos;s inbox.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                {deciding.verdict === "accepted" && pendingBreach ? (
                  <div className="rounded-md border bg-muted/30 p-2.5 text-xs">
                    Will reverse breach <strong>{pendingBreach.id}</strong> (
                    {pendingBreach.ruleName} —{" "}
                    {pendingBreach.accountLogin ?? pendingBreach.accountId})
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    Quick Compliance Templates
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {VERDICT_TEMPLATES[
                      deciding.verdict === "rejected"
                        ? "uphold"
                        : deciding.remedy
                    ].map((tpl) => (
                      <Button
                        key={tpl.label}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => {
                          setReason(tpl.text);
                          if (verdictError) setVerdictError(null);
                        }}
                      >
                        {tpl.label}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="verdict-reason" className="text-xs font-semibold">
                    Verdict Reason (min 8 characters — shown to trader)
                  </Label>
                  <Textarea
                    id="verdict-reason"
                    rows={3}
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      if (verdictError) setVerdictError(null);
                    }}
                    placeholder="Document bridge audit finding or rule citation…"
                  />
                  {verdictError ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {verdictError}
                    </p>
                  ) : null}
                </div>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDeciding(null)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant={deciding.verdict === "rejected" ? "destructive" : "default"}
                  onClick={confirmVerdict}
                >
                  Confirm Verdict
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Request Additional Evidence */}
      <Dialog open={Boolean(infoTarget)} onOpenChange={(o) => !o && setInfoTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request Evidence — {infoTarget?.appeal.id}</DialogTitle>
            <DialogDescription>
              Ask the trader for MT5 terminal journal logs, screen recordings, or broker
              order confirmations.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={infoPrompt}
            onChange={(e) => setInfoPrompt(e.target.value)}
            placeholder="Please upload your MT5 journal tab screenshot covering 14:25–14:35 UTC…"
          />
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setInfoTarget(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmitEvidenceRequest}>
              Send Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: SLA & Forensic Threshold Policy */}
      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>SLA &amp; Forensic Thresholds</DialogTitle>
            <DialogDescription>
              Tune turnaround SLA targets and automated LP/bridge fault cutoffs.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">SLA Target (hours)</Label>
              <Input
                type="number"
                disabled={!canAdjudicate}
                value={policyDraft.targetHours}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    targetHours: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">High Latency (ms)</Label>
              <Input
                type="number"
                disabled={!canAdjudicate}
                value={policyDraft.highLatencyMs}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    highLatencyMs: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">High Slippage (pips)</Label>
              <Input
                type="number"
                disabled={!canAdjudicate}
                value={policyDraft.highSlippagePips}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    highSlippagePips: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Micro-Breach (USD)</Label>
              <Input
                type="number"
                disabled={!canAdjudicate}
                value={policyDraft.microBreachUsd}
                onChange={(e) =>
                  setPolicyDraft((p) => ({
                    ...p,
                    microBreachUsd: Number(e.target.value),
                  }))
                }
              />
            </div>
          </div>
          <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canAdjudicate}
              onClick={() => setPolicyDraft(DEFAULT_APPEAL_SLA_POLICY)}
            >
              Defaults
            </Button>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setPolicyOpen(false)}>
                Close
              </Button>
              <Button size="sm" disabled={!canAdjudicate} onClick={handleSavePolicy}>
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

function BreachSnapshotChart({
  snapshot,
}: {
  snapshot: BreachTelemetrySnapshot;
}) {
  const pts = snapshot.tickSeries;
  if (!pts || pts.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-muted-foreground">
        No tick series telemetry captured for this breach.
      </p>
    );
  }
  const w = 520;
  const h = 165;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 26;

  const vals = pts.flatMap((p) => [p.equity, p.floor]);
  const minV = Math.min(...vals) * 0.996;
  const maxV = Math.max(...vals) * 1.004;
  const span = Math.max(1, maxV - minV);
  const count = Math.max(2, pts.length);

  const xOf = (i: number) => padL + (i / (count - 1)) * (w - padL - padR);
  const yOf = (v: number) => padT + (1 - (v - minV) / span) * (h - padT - padB);

  const eqPath = pts
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yOf(p.equity).toFixed(1)}`,
    )
    .join(" ");
  const floorPath = pts
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yOf(p.floor).toFixed(1)}`,
    )
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-40 w-full overflow-visible"
      role="img"
      aria-label={`Breach tick trajectory for ${snapshot.symbol}`}
    >
      {[maxV, (maxV + minV) / 2, minV].map((v, i) => (
        <g key={i}>
          <line
            x1={padL}
            x2={w - padR}
            y1={yOf(v)}
            y2={yOf(v)}
            stroke="currentColor"
            strokeOpacity={0.12}
            strokeDasharray="3 3"
          />
          <text
            x={padL - 8}
            y={yOf(v) + 3}
            textAnchor="end"
            fontSize="10"
            fill="currentColor"
            opacity={0.6}
          >
            ${(v / 1000).toFixed(1)}k
          </text>
        </g>
      ))}
      <path
        d={floorPath}
        fill="none"
        stroke="#e11d48"
        strokeWidth="1.75"
        strokeDasharray="5 3"
      />
      <path
        d={eqPath}
        fill="none"
        stroke="#0f766e"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {pts.map((p, i) => (
        <g key={p.ts}>
          <circle
            cx={xOf(i)}
            cy={yOf(p.equity)}
            r={p.isTrigger ? 5.5 : 3}
            fill={p.isTrigger ? "#e11d48" : "#0f766e"}
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          <text
            x={xOf(i)}
            y={h - 6}
            textAnchor="middle"
            fontSize="9.5"
            fill="currentColor"
            opacity={p.isTrigger ? 1 : 0.6}
            fontWeight={p.isTrigger ? "700" : "400"}
          >
            {p.ts}
          </text>
        </g>
      ))}
    </svg>
  );
}
