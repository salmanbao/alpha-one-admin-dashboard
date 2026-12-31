"use client";

import * as React from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  Eye,
  Lock,
  Pencil,
  Percent,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantKyc,
  getTenantPositions,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  addMilestone,
  getAllScalingProgress,
  getScalingMilestones,
  removeMilestone,
  updateMilestone,
  useScalingVersion,
  type ScalingMilestone,
  type ScalingProgress,
} from "@/lib/scaling-plan-store";
import { cn } from "@/lib/utils";
import {
  SCALING_POLICY_PRESETS,
  buildScalingQueueCsvRows,
  computeScalingDeskKpis,
  computeScalingProjectionLadder,
  evaluateScalingCandidates,
  filterScalingCandidates,
  validateDecisionReason,
  validateMilestoneInput,
  validateScalingPolicy,
  type CandidateStatus,
  type EvaluatedScalingCandidate,
  type ScalingFirmPolicy,
  type ScalingQueueFilter,
} from "@/modules/challenges/scaling-plan-logic";
import {
  recordBulkScalingApprovals,
  recordScalingDecision,
  saveScalingFirmPolicy,
  useScalingPolicyOpsState,
} from "@/modules/challenges/scaling-policy-store";

function candidateTone(
  status: CandidateStatus,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (status) {
    case "ready":
    case "approved":
      return "success";
    case "blocked":
    case "declined":
      return "danger";
    case "deferred":
      return "warning";
    case "approaching":
    default:
      return "info";
  }
}

export function ScalingPlanPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canUpdate = hasPermission(user, "challenge.update");
  const actor = user?.name ?? "Firm Operator";

  const scalingVersion = useScalingVersion();
  const policyOps = useScalingPolicyOpsState();

  const [policyDraft, setPolicyDraft] = React.useState<ScalingFirmPolicy>(() => ({
    ...policyOps.policy,
  }));
  React.useEffect(() => {
    setPolicyDraft({ ...policyOps.policy });
  }, [policyOps.policy]);

  const [projectionBaseSize, setProjectionBaseSize] = React.useState<number>(100000);
  const [filter, setFilter] = React.useState<ScalingQueueFilter>({
    search: "",
    status: "all",
  });

  const [previewTarget, setPreviewTarget] = React.useState<EvaluatedScalingCandidate | null>(null);
  const [reasonModal, setReasonModal] = React.useState<{
    candidate: EvaluatedScalingCandidate;
    decision: "deferred" | "declined";
  } | null>(null);
  const [decisionReason, setDecisionReason] = React.useState("");

  // Milestone CRUD modal state
  const [milestoneModalOpen, setMilestoneModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [mName, setMName] = React.useState("");
  const [mDesc, setMDesc] = React.useState("");
  const [mProfitPct, setMProfitPct] = React.useState("10");
  const [mMinDays, setMMinDays] = React.useState("10");
  const [mMinProfitDays, setMMinProfitDays] = React.useState("5");
  const [mHoldDays, setMHoldDays] = React.useState("14");
  const [mNewSize, setMNewSize] = React.useState("125000");
  const [mNewSplit, setMNewSplit] = React.useState("85");
  const [mZeroBreach, setMZeroBreach] = React.useState(true);

  const milestones = React.useMemo(() => {
    void scalingVersion;
    return getScalingMilestones();
  }, [scalingVersion]);

  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);
  const positions = React.useMemo(() => getTenantPositions(tid), [tid]);
  const breaches = React.useMemo(() => getTenantBreaches(tid), [tid]);
  const kycRecords = React.useMemo(() => getTenantKyc(tid), [tid]);
  const tradersById = React.useMemo(
    () => new Map(getTenantTraders(tid).map((t) => [t.id, t])),
    [tid],
  );

  const progressRows = React.useMemo<ScalingProgress[]>(() => {
    void scalingVersion;
    const stored = getAllScalingProgress();
    if (stored.length > 0) {
      return [...stored].sort((a, b) => b.currentProfitPct - a.currentProfitPct);
    }
    return accounts.slice(0, 12).map((acc, idx) => {
      const tr = tradersById.get(acc.traderId);
      const baseSize =
        acc.balance >= 150_000 ? 200_000 : acc.balance >= 75_000 ? 100_000 : 50_000;
      const rawProfitPct = Number((((acc.equity - baseSize) / baseSize) * 100).toFixed(2));
      const profitPct = idx % 3 === 0 ? Math.max(10.5, rawProfitPct) : Math.max(0, rawProfitPct);
      return {
        accountId: acc.id,
        traderId: acc.traderId,
        traderName: tr?.name ?? acc.login,
        currentPhase: acc.status === "breached" ? "blocked" : idx % 2 === 0 ? "funded" : "scaling",
        currentMilestoneIndex: profitPct >= 15 ? 2 : profitPct >= 10 ? 1 : 0,
        profitableDays: 6 + (idx % 10),
        tradingDays: 14 + (idx % 18),
        currentProfitPct: profitPct,
        totalBreaches: acc.status === "breached" ? 1 : 0,
        cumulativeProfit: Math.max(0, (baseSize * profitPct) / 100),
        peakEquity: Math.max(acc.balance, acc.equity),
        currentAccountSize: baseSize,
        currentProfitSplitPct: profitPct >= 15 ? 85 : 80,
      };
    });
  }, [scalingVersion, accounts, tradersById]);

  const candidates = React.useMemo(
    () =>
      evaluateScalingCandidates({
        progressRows,
        milestones,
        policy: policyOps.policy,
        accounts,
        positions,
        breaches,
        kycRecords,
        decisionsByAccountId: policyOps.decisionsByAccountId,
      }),
    [progressRows, milestones, policyOps.policy, accounts, positions, breaches, kycRecords, policyOps.decisionsByAccountId],
  );

  const visibleCandidates = React.useMemo(
    () => filterScalingCandidates(candidates, filter),
    [candidates, filter],
  );
  const readyVisibleIds = React.useMemo(
    () => visibleCandidates.filter((c) => c.status === "ready").map((c) => c.accountId),
    [visibleCandidates],
  );
  const selection = useRowSelection("scaling-queue", readyVisibleIds);

  const kpis = React.useMemo(
    () => computeScalingDeskKpis(candidates, progressRows),
    [candidates, progressRows],
  );

  const policyErrors = React.useMemo(() => validateScalingPolicy(policyDraft), [policyDraft]);
  const projectionLadder = React.useMemo(
    () => computeScalingProjectionLadder(projectionBaseSize, 80, policyDraft),
    [projectionBaseSize, policyDraft],
  );

  const approveSingle = (c: EvaluatedScalingCandidate) => {
    if (!canUpdate) return;
    if (c.status !== "ready") {
      toast({
        title: "Guardrail blocked scale-up",
        description: c.blockingReasons[0] ?? "Account does not pass all 6 qualification gates.",
        variant: "destructive",
      });
      return;
    }
    recordScalingDecision({
      accountId: c.accountId,
      login: c.login,
      traderName: c.traderName,
      decision: "approved",
      fromSize: c.currentSize,
      toSize: c.proposedSize,
      fromSplit: c.currentSplit,
      toSplit: c.proposedSplit,
      actor,
    });
    recordAudit({
      action: "Approved scaling-up upgrade",
      entity: "scaling-plan",
      entityId: c.accountId,
      summary: `${c.traderName} (${c.login}): ${formatCurrency(c.currentSize, currency)} → ${formatCurrency(c.proposedSize, currency)} (${c.currentSplit}% → ${c.proposedSplit}%)`,
      severity: "info",
      module: "challenges",
    });
    emitLifecycle({
      entity: { kind: "account", id: c.accountId },
      name: "scaling.milestone-reached",
      actor: "prop-admin",
      key: `scaling-approved:${c.accountId}:${c.proposedSize}`,
      payload: {
        accountId: c.accountId,
        login: c.login,
        traderId: c.traderId,
        traderName: c.traderName,
        previousSize: c.currentSize,
        newAccountSize: c.proposedSize,
        previousSplitPct: c.currentSplit,
        newProfitSplitPct: c.proposedSplit,
        approvedBy: actor,
      },
    });
    toast({
      title: "Scaling Upgrade Approved",
      description: `${c.traderName} scaled to ${formatCurrency(c.proposedSize, currency)} @ ${c.proposedSplit}% split.`,
    });
  };

  const handleBulkApprove = () => {
    if (!canUpdate) return;
    const targets = visibleCandidates.filter(
      (c) => selection.selectedIds.has(c.accountId) && c.status === "ready",
    );
    if (targets.length === 0) return;

    recordBulkScalingApprovals(
      targets.map((c) => ({
        accountId: c.accountId,
        login: c.login,
        traderName: c.traderName,
        decision: "approved",
        fromSize: c.currentSize,
        toSize: c.proposedSize,
        fromSplit: c.currentSplit,
        toSplit: c.proposedSplit,
        actor,
      })),
    );
    for (const c of targets) {
      emitLifecycle({
        entity: { kind: "account", id: c.accountId },
        name: "scaling.milestone-reached",
        actor: "prop-admin",
        key: `scaling-approved:${c.accountId}:${c.proposedSize}`,
        payload: {
          accountId: c.accountId,
          login: c.login,
          traderId: c.traderId,
          traderName: c.traderName,
          previousSize: c.currentSize,
          newAccountSize: c.proposedSize,
          previousSplitPct: c.currentSplit,
          newProfitSplitPct: c.proposedSplit,
          approvedBy: actor,
        },
      });
    }
    recordAudit({
      action: "Bulk approved scaling-up upgrades",
      entity: "scaling-plan",
      entityId: targets.map((t) => t.accountId).join(","),
      summary: `Approved ${targets.length} account(s) for scaling upgrade (+${formatCurrency(targets.reduce((s, t) => s + t.capitalDeltaUsd, 0), currency)})`,
      severity: "info",
      module: "challenges",
    });
    selection.clear();
    toast({
      title: `Approved ${targets.length} scale-up(s)`,
      description: "Emitted scaling.milestone-reached events to Trader Portal.",
    });
  };

  const handleConfirmReasonDecision = () => {
    if (!reasonModal || !canUpdate) return;
    const err = validateDecisionReason(reasonModal.decision, decisionReason);
    if (err) {
      toast({ title: "Reason required", description: err, variant: "destructive" });
      return;
    }
    const c = reasonModal.candidate;
    const trimmed = decisionReason.trim();
    recordScalingDecision({
      accountId: c.accountId,
      login: c.login,
      traderName: c.traderName,
      decision: reasonModal.decision,
      fromSize: c.currentSize,
      toSize: c.proposedSize,
      fromSplit: c.currentSplit,
      toSplit: c.proposedSplit,
      reason: trimmed,
      actor,
    });
    recordAudit({
      action:
        reasonModal.decision === "declined"
          ? "Declined scaling-up upgrade"
          : "Deferred scaling-up review",
      entity: "scaling-plan",
      entityId: c.accountId,
      summary: `${c.traderName} (${c.login}): ${reasonModal.decision} — ${trimmed}`,
      severity: reasonModal.decision === "declined" ? "warning" : "info",
      module: "challenges",
    });
    toast({
      title:
        reasonModal.decision === "declined"
          ? "Scaling Request Declined"
          : "Scaling Review Deferred",
      description: `${c.traderName} (${c.login}) logged with audit reason.`,
      variant: reasonModal.decision === "declined" ? "destructive" : "default",
    });
    setReasonModal(null);
    setDecisionReason("");
  };

  const handleSavePolicy = () => {
    if (!canUpdate) return;
    if (policyErrors.length > 0) {
      toast({ title: "Invalid scaling policy", description: policyErrors[0], variant: "destructive" });
      return;
    }
    saveScalingFirmPolicy(policyDraft, actor);
    toast({
      title: "Firm scaling policy saved",
      description: `+${policyDraft.scaleIncrementPct}% / ${policyDraft.reviewCadenceMonths}mo up to ${formatCurrency(policyDraft.maxAllocationCapUsd, currency)}.`,
    });
  };

  const openNewMilestone = () => {
    setEditingId(null);
    setMName("");
    setMDesc("");
    setMProfitPct("10");
    setMMinDays("10");
    setMMinProfitDays("5");
    setMHoldDays("14");
    setMNewSize("125000");
    setMNewSplit("85");
    setMZeroBreach(true);
    setMilestoneModalOpen(true);
  };

  const openEditMilestone = (m: ScalingMilestone) => {
    setEditingId(m.id);
    setMName(m.name);
    setMDesc(m.description);
    setMProfitPct(String(m.profitTargetPct));
    setMMinDays(String(m.minTradingDays ?? 5));
    setMMinProfitDays(String(m.minProfitableDays ?? 0));
    setMHoldDays(String(m.holdDays ?? 0));
    setMNewSize(String(m.newAccountSize ?? ""));
    setMNewSplit(String(m.newProfitSplitPct ?? ""));
    setMZeroBreach(m.requireZeroBreaches !== false);
    setMilestoneModalOpen(true);
  };

  const handleSaveMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUpdate) return;
    const payload = {
      name: mName.trim(),
      description: mDesc.trim() || `Upgrade at +${mProfitPct}% net profit`,
      profitTargetPct: Number(mProfitPct) || 0,
      minTradingDays: Number(mMinDays) || 0,
      minProfitableDays: Number(mMinProfitDays) || 0,
      holdDays: Number(mHoldDays) || 0,
      newAccountSize: mNewSize.trim() ? Number(mNewSize) : undefined,
      newProfitSplitPct: mNewSplit.trim() ? Number(mNewSplit) : undefined,
      requireZeroBreaches: mZeroBreach,
    };
    const errs = validateMilestoneInput(payload);
    if (errs.length > 0) {
      toast({ title: "Invalid milestone", description: errs[0], variant: "destructive" });
      return;
    }
    if (editingId) {
      updateMilestone(editingId, payload, actor);
      toast({ title: "Milestone updated", description: payload.name });
    } else {
      addMilestone(payload, actor);
      toast({ title: "Milestone created", description: payload.name });
    }
    setMilestoneModalOpen(false);
  };

  const handleExportCsv = () => {
    exportToCsv("scaling-approval-queue.csv", buildScalingQueueCsvRows(visibleCandidates));
    toast({
      title: "Exported scaling queue CSV",
      description: `${visibleCandidates.length} candidate(s) exported.`,
    });
  };

  const milestoneColumns: Column<ScalingMilestone>[] = [
    {
      key: "name",
      header: "Milestone",
      cell: (m) => (
        <div>
          <p className="font-medium text-foreground">{m.name}</p>
          <p className="text-[11px] text-muted-foreground">{m.description}</p>
        </div>
      ),
      sortValue: (m) => m.name,
    },
    {
      key: "target",
      header: "Target %",
      cell: (m) => <span className="font-mono text-xs">{m.profitTargetPct}%</span>,
      sortValue: (m) => m.profitTargetPct,
    },
    {
      key: "days",
      header: "Days / Prof. / Hold",
      cell: (m) => (
        <span className="font-mono text-xs text-muted-foreground">
          {m.minTradingDays ?? 0}d / {m.minProfitableDays ?? 0}d / {m.holdDays ?? 0}d
        </span>
      ),
    },
    {
      key: "size",
      header: "Target Size",
      cell: (m) =>
        m.newAccountSize ? (
          <span className="font-mono text-xs font-medium">
            {formatCurrency(m.newAccountSize, currency)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "split",
      header: "New Split",
      cell: (m) =>
        m.newProfitSplitPct ? (
          <Badge variant="secondary" className="text-xs">{m.newProfitSplitPct}%</Badge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (m) => (
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!canUpdate} onClick={() => openEditMilestone(m)}>
            <Pencil className="mr-1 h-3 w-3" /> Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
            disabled={!canUpdate}
            onClick={() => {
              removeMilestone(m.id, actor);
              toast({ title: "Milestone removed", description: m.name });
            }}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      ),
    },
  ];

  const progressColumns: Column<ScalingProgress>[] = [
    {
      key: "accountId",
      header: "Account / Trader",
      cell: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.accountId}</p>
          <p className="text-[11px] text-muted-foreground">{r.traderName ?? r.traderId ?? "—"}</p>
        </div>
      ),
      sortValue: (r) => r.accountId,
    },
    {
      key: "phase",
      header: "Phase",
      cell: (r) => (
        <StatusBadge
          tone={r.currentPhase === "blocked" ? "danger" : r.currentPhase === "funded" ? "success" : "info"}
        >
          {r.currentPhase}
        </StatusBadge>
      ),
    },
    {
      key: "profitPct",
      header: "Profit %",
      cell: (r) => (
        <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          +{r.currentProfitPct.toFixed(1)}%
        </span>
      ),
      sortValue: (r) => r.currentProfitPct,
    },
    {
      key: "days",
      header: "Days / Prof.",
      cell: (r) => <span className="font-mono text-xs">{r.tradingDays}d / {r.profitableDays}d</span>,
    },
    {
      key: "size",
      header: "Allocation",
      cell: (r) => <span className="font-mono text-xs">{formatCurrency(r.currentAccountSize, currency)}</span>,
    },
    {
      key: "split",
      header: "Split",
      cell: (r) => <span className="font-mono text-xs font-semibold">{r.currentProfitSplitPct}%</span>,
    },
  ];

  const statusTabs: { key: "all" | CandidateStatus; label: string; count: number }[] = [
    { key: "all", label: "All", count: candidates.length },
    { key: "ready", label: "Ready", count: kpis.readyCount },
    { key: "blocked", label: "Blocked", count: kpis.blockedCount },
    { key: "approaching", label: "Approaching", count: kpis.approachingCount },
    { key: "approved", label: "Approved", count: kpis.approvedCount },
    { key: "deferred", label: "Deferred", count: candidates.filter((c) => c.status === "deferred").length },
    { key: "declined", label: "Declined", count: candidates.filter((c) => c.status === "declined").length },
  ];

  return (
    <Page>
      <PageHeader
        title="Scaling Plan Automation"
        description="Enforce 6-gate qualification checks, manage firm capital-allocation policy, configure milestones, and approve scale-ups."
        icon={TrendingUp}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("profit-split-tiers")}>
              <Percent className="mr-1.5 h-3.5 w-3.5" />
              Profit-Split Tiers
            </Button>
            <Button size="sm" disabled={!canUpdate} onClick={openNewMilestone}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              New Milestone
            </Button>
          </>
        }
      />

      <PageContent className="space-y-5">
        {!canUpdate ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              <strong>Read-only view:</strong> Your role lacks <code>challenge.update</code> permission. Approving scale-ups, editing policy, or modifying milestones is disabled.
            </span>
          </div>
        ) : null}

        {/* 4-Card KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Ready to Approve"
            value={kpis.readyCount}
            deltaLabel={`${kpis.blockedCount} blocked · ${kpis.approachingCount} approaching`}
            icon={Clock}
            tone={kpis.readyCount > 0 ? "positive" : "default"}
          />
          <MetricCard
            label="Pending Capital Commitment"
            value={formatCurrency(kpis.pendingCapitalCommitmentUsd, currency)}
            deltaLabel="Incremental capital if all ready approved"
            icon={DollarSign}
            tone="warning"
          />
          <MetricCard
            label="Approved Scale-Ups"
            value={kpis.approvedCount}
            deltaLabel={`${formatCurrency(kpis.totalCurrentCapitalUsd, currency)} tracked capital`}
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Avg Funded Split"
            value={`${kpis.avgSplitPct}%`}
            deltaLabel={`Cap ${formatCurrency(policyOps.policy.maxAllocationCapUsd, currency)} · +${policyOps.policy.scaleIncrementPct}% / cycle`}
            icon={TrendingUp}
            tone="info"
          />
        </div>

        <Tabs defaultValue="queue" className="space-y-4">
          <TabsList className="flex flex-wrap justify-start">
            <TabsTrigger value="queue">Approval Queue ({kpis.readyCount} Ready)</TabsTrigger>
            <TabsTrigger value="policy">Firm Policy &amp; Ladder Simulator</TabsTrigger>
            <TabsTrigger value="milestones">Milestones ({milestones.length})</TabsTrigger>
            <TabsTrigger value="progress">Progress &amp; Audit Log ({policyOps.decisionLog.length})</TabsTrigger>
          </TabsList>

          {/* TAB 1: Scaling-Up Approval Queue */}
          <TabsContent value="queue" className="space-y-4">
            <Card>
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap gap-1.5">
                  {statusTabs.map((t) => {
                    const active = filter.status === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setFilter((f) => ({ ...f, status: t.key }))}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {t.label}
                        <span className="rounded-full bg-background/20 px-1.5 text-[10px] font-semibold">
                          {t.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="relative max-w-md">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-8 text-xs"
                    placeholder="Search trader name, login, account ID, milestone..."
                    value={filter.search}
                    onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))}
                  />
                </div>
              </CardContent>
            </Card>

            {selection.count > 0 ? (
              <BulkActionsBar
                count={selection.count}
                total={readyVisibleIds.length}
                onClear={selection.clear}
              >
                <Button size="sm" disabled={!canUpdate} onClick={handleBulkApprove}>
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                  Bulk Approve Ready ({selection.count})
                </Button>
              </BulkActionsBar>
            ) : null}

            <div className="space-y-3">
              {visibleCandidates.length === 0 ? (
                <Card>
                  <CardContent className="p-8 text-center text-sm text-muted-foreground">
                    No scaling candidates match the active filter.
                  </CardContent>
                </Card>
              ) : (
                visibleCandidates.map((c) => (
                  <Card key={c.accountId}>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex items-start gap-3">
                          {c.status === "ready" ? (
                            <Checkbox
                              className="mt-1"
                              checked={selection.isSelected(c.accountId)}
                              onCheckedChange={() => selection.toggle(c.accountId)}
                              aria-label={`Select ${c.traderName}`}
                            />
                          ) : null}
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm">{c.traderName}</span>
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {c.login}
                              </Badge>
                              <StatusBadge tone={candidateTone(c.status)}>
                                {c.status}
                              </StatusBadge>
                              <Badge variant="secondary" className="text-[10px]">
                                {c.milestoneName}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Capital{" "}
                              <strong className="font-mono text-foreground">
                                {formatCurrency(c.currentSize, currency)} → {formatCurrency(c.proposedSize, currency)}
                              </strong>{" "}
                              (+{formatCurrency(c.capitalDeltaUsd, currency)}) · Split{" "}
                              <strong className="font-mono text-foreground">
                                {c.currentSplit}% → {c.proposedSplit}%
                              </strong>{" "}
                              · Profit{" "}
                              <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                                +{c.profitPct.toFixed(1)}%
                              </strong>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => setPreviewTarget(c)}
                          >
                            <Eye className="mr-1 h-3.5 w-3.5" />
                            Preview
                          </Button>
                          <Button
                            size="sm"
                            className="h-8 text-xs"
                            disabled={!canUpdate || c.status !== "ready"}
                            onClick={() => approveSingle(c)}
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            disabled={!canUpdate || c.status === "approved" || c.status === "declined"}
                            onClick={() => {
                              setDecisionReason("");
                              setReasonModal({ candidate: c, decision: "deferred" });
                            }}
                          >
                            Defer
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs text-rose-600 hover:text-rose-700"
                            disabled={!canUpdate || c.status === "approved" || c.status === "declined"}
                            onClick={() => {
                              setDecisionReason("");
                              setReasonModal({ candidate: c, decision: "declined" });
                            }}
                          >
                            <XCircle className="mr-1 h-3.5 w-3.5" />
                            Decline
                          </Button>
                        </div>
                      </div>

                      {/* 6-Gate Verification Chips */}
                      <div className="flex flex-wrap gap-1.5">
                        {c.gates.map((g) => (
                          <span
                            key={g.key}
                            title={g.detail}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                              g.passed
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                            )}
                          >
                            {g.passed ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <ShieldAlert className="h-3 w-3" />
                            )}
                            {g.label}
                          </span>
                        ))}
                      </div>
                      {c.decisionReason ? (
                        <p className="text-[11px] italic text-muted-foreground">
                          Decision note ({c.decidedBy}): “{c.decisionReason}”
                        </p>
                      ) : null}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </TabsContent>

          {/* TAB 2: Firm Policy & Ladder Simulator */}
          <TabsContent value="policy" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Firm Scaling Policy</CardTitle>
                <CardDescription>
                  Global allocation increments, caps, review cadence, and compliance guardrails.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Presets:
                  </span>
                  {SCALING_POLICY_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!canUpdate}
                      className="h-8 text-xs"
                      onClick={() => {
                        setPolicyDraft({ ...preset.policy });
                        toast({ title: `Loaded "${preset.label}"`, description: preset.tagline });
                      }}
                    >
                      {preset.label}
                      <Badge variant="secondary" className="ml-1.5 text-[10px]">
                        {preset.badge}
                      </Badge>
                    </Button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-xs">Scale Increment (%)</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate}
                      value={policyDraft.scaleIncrementPct}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, scaleIncrementPct: Number(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Max Allocation Cap ($)</Label>
                    <Input
                      type="number"
                      step={50000}
                      disabled={!canUpdate}
                      value={policyDraft.maxAllocationCapUsd}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, maxAllocationCapUsd: Number(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Min Payouts / Cycle</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate}
                      value={policyDraft.minPayoutsPerCycle}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, minPayoutsPerCycle: Number(e.target.value) || 1 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Review Cadence (mo)</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate}
                      value={policyDraft.reviewCadenceMonths}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, reviewCadenceMonths: Number(e.target.value) || 1 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Split Bump / Step (%)</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate}
                      value={policyDraft.splitIncrementPct}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, splitIncrementPct: Number(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Max Profit Split (%)</Label>
                    <Input
                      type="number"
                      disabled={!canUpdate}
                      value={policyDraft.maxProfitSplitPct}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, maxProfitSplitPct: Number(e.target.value) || 80 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Require KYC Above ($)</Label>
                    <Input
                      type="number"
                      step={25000}
                      disabled={!canUpdate}
                      value={policyDraft.requireKycAboveUsd}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, requireKycAboveUsd: Number(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="flex items-end justify-between rounded-lg border px-3 py-2 text-xs">
                    <span>Flat Book Gate</span>
                    <Switch
                      disabled={!canUpdate}
                      checked={policyDraft.requireFlatPositions}
                      onCheckedChange={(c) => setPolicyDraft((p) => ({ ...p, requireFlatPositions: c }))}
                    />
                  </div>
                </div>

                {policyErrors.length > 0 ? (
                  <p className="text-xs font-medium text-destructive">{policyErrors[0]}</p>
                ) : null}

                <div className="flex justify-end">
                  <Button size="sm" disabled={!canUpdate || policyErrors.length > 0} onClick={handleSavePolicy}>
                    Save Firm Scaling Policy
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">Scaling Projection Ladder</CardTitle>
                  <CardDescription>Exact dollar capital and drawdown risk buffers across consecutive scaling cycles.</CardDescription>
                </div>
                <Select
                  value={String(projectionBaseSize)}
                  onValueChange={(v) => setProjectionBaseSize(Number(v))}
                >
                  <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="25000">$25,000 start</SelectItem>
                    <SelectItem value="50000">$50,000 start</SelectItem>
                    <SelectItem value="100000">$100,000 start</SelectItem>
                    <SelectItem value="200000">$200,000 start</SelectItem>
                  </SelectContent>
                </Select>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 uppercase text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left">Cycle</th>
                        <th className="px-3 py-2 text-right">Account Size</th>
                        <th className="px-3 py-2 text-right">Daily DD (5%)</th>
                        <th className="px-3 py-2 text-right">Max DD (10%)</th>
                        <th className="px-3 py-2 text-right">Profit Split</th>
                        <th className="px-3 py-2 text-right">Growth</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y font-mono">
                      {projectionLadder.map((st) => (
                        <tr key={st.step}>
                          <td className="px-3 py-2 font-sans font-medium">{st.cycleLabel}</td>
                          <td className="px-3 py-2 text-right font-bold">{formatCurrency(st.accountSizeUsd, currency)}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(st.dailyLossLimitUsd, currency)}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(st.maxDrawdownLimitUsd, currency)}</td>
                          <td className="px-3 py-2 text-right">{st.profitSplitPct}%</td>
                          <td className="px-3 py-2 text-right text-emerald-600 dark:text-emerald-400">+{st.growthPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: Milestones */}
          <TabsContent value="milestones">
            <Card>
              <CardContent className="p-4">
                <DataTable
                  columns={milestoneColumns}
                  data={milestones}
                  rowKey={(m) => m.id}
                  pageSize={10}
                  searchableText={(m) => `${m.name} ${m.description}`}
                  searchPlaceholder="Search milestones..."
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Progress & Decision Audit Log */}
          <TabsContent value="progress" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Tracked Account Scaling Progress</CardTitle>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={progressColumns}
                  data={progressRows}
                  rowKey={(r) => r.accountId}
                  pageSize={10}
                  searchableText={(r) => `${r.accountId} ${r.traderName ?? ""} ${r.currentPhase}`}
                  searchPlaceholder="Search accounts..."
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Decision Audit Log ({policyOps.decisionLog.length})</CardTitle>
              </CardHeader>
              <CardContent>
                {policyOps.decisionLog.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                    No scaling approvals, deferrals, or declines recorded yet in this session.
                  </p>
                ) : (
                  <div className="divide-y rounded-lg border text-xs">
                    {policyOps.decisionLog.map((d) => (
                      <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                        <div>
                          <p className="font-semibold">
                            {d.traderName} ({d.login}) —{" "}
                            <span className="font-mono">
                              {formatCurrency(d.fromSize, currency)} → {formatCurrency(d.toSize, currency)} ({d.fromSplit}% → {d.toSplit}%)
                            </span>
                          </p>
                          <p className="text-muted-foreground">
                            By {d.actor} · {new Date(d.at).toLocaleString()}
                            {d.reason ? ` · “${d.reason}”` : ""}
                          </p>
                        </div>
                        <StatusBadge tone={candidateTone(d.decision)}>{d.decision}</StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Resize Preview Dialog */}
      <Dialog open={Boolean(previewTarget)} onOpenChange={(o) => !o && setPreviewTarget(null)}>
        <DialogContent className="max-w-lg">
          {previewTarget ? (
            <>
              <DialogHeader>
                <DialogTitle>Scale-Up Preview — {previewTarget.traderName}</DialogTitle>
                <DialogDescription>{previewTarget.login} · {previewTarget.milestoneName}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 font-mono">
                  <div>
                    <p className="font-sans text-muted-foreground">Allocation Change</p>
                    <p className="font-bold">
                      {formatCurrency(previewTarget.currentSize, currency)} → {formatCurrency(previewTarget.proposedSize, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="font-sans text-muted-foreground">Split Change</p>
                    <p className="font-bold">{previewTarget.currentSplit}% → {previewTarget.proposedSplit}%</p>
                  </div>
                  <div>
                    <p className="font-sans text-muted-foreground">New Daily DD (5%)</p>
                    <p className="font-bold">{formatCurrency(previewTarget.proposedSize * 0.05, currency)}</p>
                  </div>
                  <div>
                    <p className="font-sans text-muted-foreground">New Max DD (10%)</p>
                    <p className="font-bold">{formatCurrency(previewTarget.proposedSize * 0.1, currency)}</p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  {previewTarget.gates.map((g) => (
                    <div key={g.key} className="flex items-center justify-between rounded border px-3 py-1.5">
                      <span className="font-medium">{g.label}</span>
                      <span className={cn("font-mono text-[11px]", g.passed ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
                        {g.detail}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPreviewTarget(null)}>Close</Button>
                <Button
                  disabled={!canUpdate || previewTarget.status !== "ready"}
                  onClick={() => {
                    approveSingle(previewTarget);
                    setPreviewTarget(null);
                  }}
                >
                  Approve Scale-Up
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Mandatory Reason Dialog */}
      <Dialog open={Boolean(reasonModal)} onOpenChange={(o) => !o && setReasonModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="capitalize">
              {reasonModal?.decision} Scale-Up — {reasonModal?.candidate.traderName}
            </DialogTitle>
            <DialogDescription>
              Provide a mandatory compliance rationale (min 8 characters) recorded in the audit trail.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={decisionReason}
            onChange={(e) => setDecisionReason(e.target.value)}
            placeholder="e.g., Consistency review pending recent news-spike trading day."
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReasonModal(null)}>Cancel</Button>
            <Button
              variant={reasonModal?.decision === "declined" ? "destructive" : "default"}
              onClick={handleConfirmReasonDecision}
            >
              Confirm {reasonModal?.decision}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Milestone Create / Edit Dialog */}
      <Dialog open={milestoneModalOpen} onOpenChange={setMilestoneModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Scaling Milestone" : "New Scaling Milestone"}</DialogTitle>
            <DialogDescription>Configure qualification criteria and allocation/split upgrades.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveMilestone} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs">Milestone Name</Label>
              <Input value={mName} onChange={(e) => setMName(e.target.value)} placeholder="e.g., Tier 3 ($150K & 90% Split)" required />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Description</Label>
              <Input value={mDesc} onChange={(e) => setMDesc(e.target.value)} placeholder="Qualification summary" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Profit Target (%)</Label>
                <Input type="number" step={0.5} value={mProfitPct} onChange={(e) => setMProfitPct(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min Trading Days</Label>
                <Input type="number" value={mMinDays} onChange={(e) => setMMinDays(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min Profitable Days</Label>
                <Input type="number" value={mMinProfitDays} onChange={(e) => setMMinProfitDays(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Hold Days</Label>
                <Input type="number" value={mHoldDays} onChange={(e) => setMHoldDays(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">New Account Size ($)</Label>
                <Input type="number" step={5000} value={mNewSize} onChange={(e) => setMNewSize(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">New Profit Split (%)</Label>
                <Input type="number" value={mNewSplit} onChange={(e) => setMNewSplit(e.target.value)} />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border px-3 py-2">
              <span>Require Zero Breaches</span>
              <Switch checked={mZeroBreach} onCheckedChange={setMZeroBreach} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMilestoneModalOpen(false)}>Cancel</Button>
              <Button type="submit">{editingId ? "Save Changes" : "Create Milestone"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
