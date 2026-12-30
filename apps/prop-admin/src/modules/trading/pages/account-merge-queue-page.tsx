"use client";

import { useEffect, useMemo, useState } from "react";
import { validateAccountMerge } from "@pfaas/platform-core";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  GitMerge,
  Lock,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import {
  createAccountMergeRequest,
  decideAccountMerge,
  refreshMergeSourceFlatCheck,
  useTraderDeskStore,
  type AccountMergeRequest,
} from "@/lib/platform/trader-desk-store";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  buildMergeSplitAuditCsvRows,
  computeMergeSplitMetrics,
  evaluateAccountSplit,
  evaluateDeepAccountMerge,
  validateMergeOrSplitApproval,
  validateMergeSplitPolicy,
  validateRejectionReason,
  type AccountSplitRequest,
  type MergeSplitPolicyConfig,
  type ProfitSplitMergeRule,
  type TradingPlatformName,
} from "@/modules/trading/account-merge-logic";
import {
  clearPendingOrdersTelemetry,
  createAccountSplitRequest,
  decideAccountSplit,
  getAccountMergeOpsState,
  recordApprovalMeta,
  updateMergeSplitPolicy,
  useAccountMergeOpsVersion,
} from "@/modules/trading/account-merge-ops-store";

const REJECT_TEMPLATES = [
  "Open positions detected — close all positions before requesting merge/split.",
  "Combined capital exceeds the single-trader maximum allocation cap.",
  "Source account equity is underwater below starting funded balance.",
  "Pending payout or unsettled profit must be finalized prior to archival.",
  "Source accounts belong to different challenge program families.",
];

type ApprovalTarget =
  | { kind: "MERGE"; request: AccountMergeRequest; requiresDualControl: boolean; summary: string }
  | { kind: "SPLIT"; request: AccountSplitRequest; requiresDualControl: boolean; summary: string };

type RejectTarget =
  | { kind: "MERGE"; id: string; traderName: string }
  | { kind: "SPLIT"; id: string; traderName: string };

export function AccountMergeQueuePage() {
  const { runtime, tenant, user } = usePlatform();
  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canWrite = caps.canWriteAccounts;
  const canExport = caps.canExportTraders || caps.canExportAccounts;
  const actor = user?.name ?? "Prop firm admin";

  const store = useTraderDeskStore();
  const opsVersion = useAccountMergeOpsVersion();
  const opsState = useMemo(() => getAccountMergeOpsState(), [opsVersion]);
  const policy = opsState.policy;
  const bridgeServers = useMemo(() => getBridgeServers(), []);

  const [mergeStatusTab, setMergeStatusTab] = useState<"all" | "pending" | "merged" | "rejected">("all");
  const [splitStatusTab, setSplitStatusTab] = useState<"all" | "pending" | "split" | "rejected">("all");
  const [search, setSearch] = useState("");

  // Approval dialog state
  const [approvalTarget, setApprovalTarget] = useState<ApprovalTarget | null>(null);
  const [targetBridgeId, setTargetBridgeId] = useState(
    () => bridgeServers.find((b) => b.status === "online")?.id ?? bridgeServers[0]?.id ?? "",
  );
  const [secondApprover, setSecondApprover] = useState("");
  const [typedConfirm, setTypedConfirm] = useState("");

  // Rejection dialog state
  const [rejectTarget, setRejectTarget] = useState<RejectTarget | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // New Request dialog state
  const [newOpen, setNewOpen] = useState(false);
  const [newKind, setNewKind] = useState<"MERGE" | "SPLIT">("MERGE");
  const [newTraderName, setNewTraderName] = useState("");
  const [newTraderEmail, setNewTraderEmail] = useState("");
  const [newProgram, setNewProgram] = useState("2-Step Standard Funded");
  const [newPlatform, setNewPlatform] = useState<TradingPlatformName>("MT5");
  const [newSrc1Id, setNewSrc1Id] = useState("ACC-95101");
  const [newSrc1Bal, setNewSrc1Bal] = useState(100_000);
  const [newSrc2Id, setNewSrc2Id] = useState("ACC-95102");
  const [newSrc2Bal, setNewSrc2Bal] = useState(100_000);
  const [newSplitCount, setNewSplitCount] = useState<"2" | "3">("2");

  // Policy draft
  const [policyDraft, setPolicyDraft] = useState<MergeSplitPolicyConfig>(policy);
  useEffect(() => {
    setPolicyDraft(policy);
  }, [policy]);

  const metrics = useMemo(
    () => computeMergeSplitMetrics(store.mergeRequests, opsState.splitRequests),
    [store.mergeRequests, opsState.splitRequests],
  );

  const visibleMerges = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.mergeRequests.filter((req) => {
      if (mergeStatusTab !== "all" && req.status !== mergeStatusTab) return false;
      if (!q) return true;
      return (
        req.id.toLowerCase().includes(q) ||
        req.traderName.toLowerCase().includes(q) ||
        req.traderEmail.toLowerCase().includes(q) ||
        req.sources.some((s) => s.id.toLowerCase().includes(q))
      );
    });
  }, [store.mergeRequests, mergeStatusTab, search]);

  const visibleSplits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return opsState.splitRequests.filter((req) => {
      if (splitStatusTab !== "all" && req.status !== splitStatusTab) return false;
      if (!q) return true;
      return (
        req.id.toLowerCase().includes(q) ||
        req.traderName.toLowerCase().includes(q) ||
        req.traderEmail.toLowerCase().includes(q) ||
        req.sourceAccountId.toLowerCase().includes(q)
      );
    });
  }, [opsState.splitRequests, splitStatusTab, search]);

  const openApprovalModal = (target: ApprovalTarget) => {
    setSecondApprover("");
    setTypedConfirm("");
    if (!targetBridgeId && bridgeServers.length > 0) {
      setTargetBridgeId(
        bridgeServers.find((b) => b.status === "online")?.id ?? bridgeServers[0].id,
      );
    }
    setApprovalTarget(target);
  };

  const selectedBridge = useMemo(
    () => bridgeServers.find((b) => b.id === targetBridgeId),
    [bridgeServers, targetBridgeId],
  );

  const approvalCheck = useMemo(
    () =>
      approvalTarget
        ? validateMergeOrSplitApproval({
            requestId: approvalTarget.request.id,
            actionType: approvalTarget.kind,
            requiresDualControl: approvalTarget.requiresDualControl,
            currentOperator: actor,
            secondApprover,
            typedPhrase: typedConfirm,
            targetBridgeId,
          })
        : { expectedPhrase: "", valid: false, error: null },
    [approvalTarget, actor, secondApprover, typedConfirm, targetBridgeId],
  );

  const handleConfirmApproval = () => {
    if (!approvalTarget || !canWrite) return;
    if (!approvalCheck.valid) {
      toast({
        title: "Approval blocked",
        description: approvalCheck.error ?? "Complete all governance fields.",
        variant: "destructive",
      });
      return;
    }
    if (selectedBridge?.status === "offline") {
      toast({
        title: "Selected bridge server is offline",
        description: "Choose an online bridge server to provision the account(s).",
        variant: "destructive",
      });
      return;
    }

    const bridgeLabel = selectedBridge?.name ?? targetBridgeId;

    if (approvalTarget.kind === "MERGE") {
      const req = approvalTarget.request;
      const legacyCheck = validateAccountMerge(req.sources, policy.maxAllocationCapUsd);
      const deepCheck = evaluateDeepAccountMerge({
        sources: req.sources,
        telemetryByAccountId: opsState.telemetryByAccountId,
        policy,
        requestCapUsd: req.maxAllocationCapUsd,
        targetBridgeStatus: selectedBridge?.status,
      });
      if (!legacyCheck.eligible || !deepCheck.eligible) {
        toast({
          title: "Merge blocked by policy guard",
          description: deepCheck.blockers[0]?.detail ?? legacyCheck.reasons[0],
          variant: "destructive",
        });
        setApprovalTarget(null);
        return;
      }
      decideAccountMerge(
        req.id,
        "merged",
        `Archived ${req.sources.map((s) => s.id).join(" + ")} and provisioned ${formatCurrency(deepCheck.preview.combinedCapitalUsd, tenant.currency)} combined login on ${bridgeLabel} (${deepCheck.preview.resultingProfitSplitPct}% split · ${deepCheck.preview.payoutClockBehavior}).${secondApprover.trim() ? ` Co-signed: ${secondApprover.trim()}.` : ""}`,
      );
      recordApprovalMeta(req.id, {
        targetBridgeName: bridgeLabel,
        secondApprover: secondApprover.trim() || undefined,
        approvedBy: actor,
        approvedAt: new Date().toISOString(),
      });
      toast({
        title: `Accounts merged (${req.traderName})`,
        description: `Provisioned combined login on ${bridgeLabel}.`,
      });
    } else {
      const req = approvalTarget.request;
      const splitCheck = evaluateAccountSplit(req, policy, selectedBridge?.status);
      if (!splitCheck.eligible) {
        toast({
          title: "Split blocked by policy guard",
          description: splitCheck.blockers[0],
          variant: "destructive",
        });
        setApprovalTarget(null);
        return;
      }
      decideAccountSplit(
        req.id,
        "split",
        `Split ${req.sourceAccountId} on ${bridgeLabel} into ${req.targetTranchesUsd.map((t) => formatCurrency(t, tenant.currency)).join(" + ")}.`,
        actor,
        secondApprover.trim() || undefined,
      );
      recordApprovalMeta(req.id, {
        targetBridgeName: bridgeLabel,
        secondApprover: secondApprover.trim() || undefined,
        approvedBy: actor,
        approvedAt: new Date().toISOString(),
      });
      toast({
        title: `Account split (${req.traderName})`,
        description: `Provisioned ${req.targetTranchesUsd.length} funded logins on ${bridgeLabel}.`,
      });
    }

    setApprovalTarget(null);
  };

  const handleRejectConfirm = () => {
    if (!rejectTarget || !canWrite) return;
    const err = validateRejectionReason(rejectReason);
    if (err) {
      toast({ title: "Rejection reason required", description: err, variant: "destructive" });
      return;
    }
    if (rejectTarget.kind === "MERGE") {
      decideAccountMerge(rejectTarget.id, "rejected", rejectReason.trim());
    } else {
      decideAccountSplit(rejectTarget.id, "rejected", rejectReason.trim(), actor);
    }
    toast({
      title: `${rejectTarget.kind === "MERGE" ? "Merge" : "Split"} rejected (${rejectTarget.id})`,
      description: rejectReason.trim(),
    });
    setRejectReason("");
    setRejectTarget(null);
  };

  const handleCreateRequest = () => {
    if (!canWrite) return;
    if (!newTraderName.trim() || !newTraderEmail.trim()) {
      toast({
        title: "Trader details required",
        description: "Enter both trader name and email.",
        variant: "destructive",
      });
      return;
    }
    if (newKind === "MERGE") {
      createAccountMergeRequest({
        traderId: `TR-${Date.now().toString().slice(-4)}`,
        traderName: newTraderName.trim(),
        traderEmail: newTraderEmail.trim(),
        maxAllocationCapUsd: policy.maxAllocationCapUsd,
        sources: [
          {
            id: newSrc1Id.trim() || "ACC-NEW-1",
            programName: newProgram,
            phase: "funded",
            status: "active",
            startingBalance: Math.max(10_000, newSrc1Bal),
            openPositionCount: 0,
          },
          {
            id: newSrc2Id.trim() || "ACC-NEW-2",
            programName: newProgram,
            phase: "funded",
            status: "active",
            startingBalance: Math.max(10_000, newSrc2Bal),
            openPositionCount: 0,
          },
        ],
      });
      toast({ title: "Merge request created", description: `Queued for ${newTraderName.trim()}.` });
    } else {
      const count = Number(newSplitCount);
      const total = Math.max(50_000, newSrc1Bal);
      const each = Math.floor(total / count);
      const tranches = Array.from({ length: count }, (_, i) =>
        i === count - 1 ? total - each * (count - 1) : each,
      );
      createAccountSplitRequest(
        {
          traderId: `TR-${Date.now().toString().slice(-4)}`,
          traderName: newTraderName.trim(),
          traderEmail: newTraderEmail.trim(),
          sourceAccountId: newSrc1Id.trim() || "ACC-SPL-SRC",
          programName: newProgram,
          platform: newPlatform,
          sourceBalanceUsd: total,
          currentEquityUsd: total,
          openPositionCount: 0,
          pendingOrdersCount: 0,
          targetTranchesUsd: tranches,
        },
        actor,
      );
      toast({ title: "Split request created", description: `Queued ${count}-way split for ${newTraderName.trim()}.` });
    }
    setNewOpen(false);
    setNewTraderName("");
    setNewTraderEmail("");
  };

  const handleSavePolicy = () => {
    if (!canWrite) return;
    const err = validateMergeSplitPolicy(policyDraft);
    if (err) {
      toast({ title: "Invalid policy configuration", description: err, variant: "destructive" });
      return;
    }
    updateMergeSplitPolicy(policyDraft, actor);
    toast({
      title: "Merge & split policy saved",
      description: `Cap ${formatCurrency(policyDraft.maxAllocationCapUsd, tenant.currency)} · Dual-control ≥ ${formatCurrency(policyDraft.dualControlThresholdUsd, tenant.currency)}.`,
    });
  };

  const handleExportCsv = () => {
    if (!canExport) return;
    const rows = buildMergeSplitAuditCsvRows(visibleMerges, visibleSplits);
    exportToCsv(`account-merge-split-queue-${Date.now()}`, rows);
    recordAudit({
      action: "Exported account merge & split queue CSV",
      entity: "account",
      module: "trading",
      summary: `Exported ${rows.length} merge/split record(s)`,
      severity: "info",
    });
    toast({ title: "Queue exported", description: `${rows.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Account Merge & Split Execution Queue"
        description="Operational desk for funded account merges and splits — validates flat positions, pending orders, underwater equity, settled payouts, program match, allocation caps, profit-split rules, and dual-control bridge provisioning."
        icon={GitMerge}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <Button size="sm" onClick={() => setNewOpen(true)} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" /> New Request
              </Button>
            )}
            {canExport && (
              <Button size="sm" variant="outline" onClick={handleExportCsv} className="gap-1.5">
                <Download className="h-3.5 w-3.5" /> Export Audit CSV
              </Button>
            )}
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canWrite && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/70 p-3.5 text-sm dark:bg-amber-950/20">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Read-only merge &amp; split queue access
              </p>
              <p className="text-xs text-muted-foreground">
                Your role lacks <code className="font-mono">account.write</code> permission. Approvals, rejections, bridge re-polls, new requests, and policy edits are disabled.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Pending Merges"
            value={metrics.pendingMerges}
            deltaLabel={`${store.mergeRequests.length} total merge reqs`}
            tone={metrics.pendingMerges > 0 ? "warning" : "positive"}
            icon={GitMerge}
          />
          <MetricCard
            label="Pending Splits"
            value={metrics.pendingSplits}
            deltaLabel={`${opsState.splitRequests.length} total split reqs`}
            tone={metrics.pendingSplits > 0 ? "info" : "default"}
            icon={Scissors}
          />
          <MetricCard
            label="Pending Capital Volume"
            value={formatCurrency(metrics.pendingCapitalUsd, tenant.currency)}
            deltaLabel="Across merges & splits"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Completed Executions"
            value={metrics.totalCompleted}
            deltaLabel={`${metrics.completedMerges} merged · ${metrics.completedSplits} split`}
            tone="positive"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Allocation Cap"
            value={formatCurrency(policy.maxAllocationCapUsd, tenant.currency)}
            deltaLabel={`Dual-control ≥ ${formatCurrency(policy.dualControlThresholdUsd, tenant.currency)}`}
            icon={SlidersHorizontal}
          />
        </div>

        <Tabs defaultValue="merges" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="merges">Merge Queue ({store.mergeRequests.length})</TabsTrigger>
              <TabsTrigger value="splits">Split Queue ({opsState.splitRequests.length})</TabsTrigger>
              <TabsTrigger value="policy">Policy &amp; Guardrails</TabsTrigger>
            </TabsList>
            <div className="relative w-60">
              <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search trader, ID, login…"
                className="h-8 ps-8 text-xs"
              />
            </div>
          </div>

          {/* TAB 1: MERGE QUEUE */}
          <TabsContent value="merges" className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(["all", "pending", "merged", "rejected"] as const).map((tab) => (
                <Button
                  key={tab}
                  size="sm"
                  variant={mergeStatusTab === tab ? "default" : "outline"}
                  className="h-7 text-xs capitalize"
                  onClick={() => setMergeStatusTab(tab)}
                >
                  {tab}
                </Button>
              ))}
            </div>

            {visibleMerges.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="py-10 text-center text-xs text-muted-foreground">
                  No merge requests match your current filter.
                </CardContent>
              </Card>
            ) : (
              visibleMerges.map((req) => {
                const audit = evaluateDeepAccountMerge({
                  sources: req.sources,
                  telemetryByAccountId: opsState.telemetryByAccountId,
                  policy,
                  requestCapUsd: req.maxAllocationCapUsd,
                });
                const approvalMeta = opsState.approvalMetaById[req.id];

                return (
                  <Card key={req.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                            <span>{req.traderName}</span>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {req.id}
                            </Badge>
                            {audit.requiresDualControl && req.status === "pending" && (
                              <Badge variant="secondary" className="gap-1 text-[10px]">
                                <ShieldAlert className="h-3 w-3" /> Dual-Control
                              </Badge>
                            )}
                          </CardTitle>
                          <CardDescription className="text-xs">
                            {req.traderEmail} · Requested {new Date(req.requestedAt).toLocaleString()} · Target Combined{" "}
                            <span className="font-mono font-semibold text-foreground">
                              {formatCurrency(audit.preview.combinedCapitalUsd, tenant.currency)}
                            </span>
                          </CardDescription>
                        </div>
                        <StatusBadge
                          tone={
                            req.status === "merged"
                              ? "success"
                              : req.status === "rejected"
                              ? "danger"
                              : "warning"
                          }
                        >
                          {req.status}
                        </StatusBadge>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-3">
                      {/* Source Accounts with Extended Telemetry */}
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {req.sources.map((src) => {
                          const tel = opsState.telemetryByAccountId[src.id];
                          const equity = tel?.currentEquityUsd ?? src.startingBalance;
                          const underwater = equity < src.startingBalance;
                          const pendingOrders = tel?.pendingOrdersCount ?? 0;
                          return (
                            <div key={src.id} className="space-y-1.5 rounded-md border bg-muted/20 p-3 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono font-semibold text-foreground">{src.id}</span>
                                  <Badge variant="outline" className="text-[10px]">
                                    {tel?.platform ?? "MT5"}
                                  </Badge>
                                  <Badge variant="secondary" className="text-[10px]">
                                    {tel?.profitSplitPct ?? 80}% split
                                  </Badge>
                                </div>
                                <span className="font-mono font-semibold tabular-nums">
                                  {formatCurrency(src.startingBalance, tenant.currency)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                <span>{src.programName}</span>
                                <span className={underwater ? "font-semibold text-rose-600" : "text-emerald-700 dark:text-emerald-400"}>
                                  Equity: {formatCurrency(equity, tenant.currency)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-1.5 text-[11px]">
                                <div className="flex flex-wrap gap-2">
                                  <span className={src.openPositionCount > 0 ? "font-semibold text-rose-600" : "text-emerald-700 dark:text-emerald-400"}>
                                    {src.openPositionCount} open pos
                                  </span>
                                  <span className={pendingOrders > 0 ? "font-semibold text-amber-700" : "text-muted-foreground"}>
                                    {pendingOrders} pending orders
                                  </span>
                                  {(tel?.unsettledProfitUsd ?? 0) > 0 && (
                                    <span className="text-amber-700 dark:text-amber-400">
                                      +{formatCurrency(tel!.unsettledProfitUsd, tenant.currency)} unsettled
                                    </span>
                                  )}
                                </div>
                                {canWrite && req.status === "pending" && (src.openPositionCount > 0 || pendingOrders > 0) && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 px-2 text-[10px]"
                                    onClick={() => {
                                      if (src.openPositionCount > 0) {
                                        refreshMergeSourceFlatCheck(req.id, src.id);
                                      }
                                      if (pendingOrders > 0) {
                                        clearPendingOrdersTelemetry(src.id, actor);
                                      }
                                      toast({
                                        title: `Re-polled ${src.id}`,
                                        description: "Bridge reports 0 open positions and 0 pending orders.",
                                      });
                                    }}
                                  >
                                    <RefreshCw className="me-1 h-3 w-3" /> Re-Poll Flat
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Recalculated Combined Login Preview */}
                      <div className="grid gap-2 rounded-md border bg-sky-50/40 p-3 text-[11px] dark:bg-sky-950/15 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <p className="text-muted-foreground">Recalculated Daily Loss ({policy.dailyLossPct}%)</p>
                          <p className="font-mono font-semibold text-foreground">
                            {formatCurrency(audit.preview.dailyLossLimitUsd, tenant.currency)}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Recalculated Max DD ({policy.maxDrawdownPct}%)</p>
                          <p className="font-mono font-semibold text-foreground">
                            {formatCurrency(audit.preview.maxDrawdownLimitUsd, tenant.currency)}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Resulting Profit Split ({policy.profitSplitRule})</p>
                          <p className="font-mono font-semibold text-foreground">
                            {audit.preview.resultingProfitSplitPct}%
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Payout Clock Policy</p>
                          <p className="font-medium text-foreground">{audit.preview.payoutClockBehavior}</p>
                        </div>
                      </div>

                      {/* Deep Policy Verification Banner */}
                      <div
                        className={`rounded-md border p-3 text-xs ${
                          audit.eligible
                            ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300"
                            : "border-rose-500/30 bg-rose-500/5 text-rose-800 dark:text-rose-300"
                        }`}
                      >
                        <div className="flex items-center gap-2 font-semibold">
                          {audit.eligible ? (
                            <>
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                              All Merge Pre-Checks Passed ({audit.checks.length - audit.warnings.length} verified
                              {audit.warnings.length > 0 ? ` · ${audit.warnings.length} warning(s)` : ""})
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="h-4 w-4 shrink-0" />
                              Policy Guard Blocked Merge ({audit.blockers.length} blocker(s))
                            </>
                          )}
                        </div>
                        {audit.blockers.length > 0 && (
                          <ul className="mt-1.5 list-disc space-y-0.5 ps-5 text-[11px]">
                            {audit.blockers.map((b) => (
                              <li key={b.code}>
                                <strong>{b.label}:</strong> {b.detail}
                              </li>
                            ))}
                          </ul>
                        )}
                        {audit.warnings.length > 0 && (
                          <ul className="mt-1.5 list-disc space-y-0.5 ps-5 text-[11px] text-amber-800 dark:text-amber-300">
                            {audit.warnings.map((w) => (
                              <li key={w.code}>
                                <strong>{w.label}:</strong> {w.detail}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {req.mergedAccountId ? (
                        <div className="rounded-md border bg-muted/40 p-2.5 text-xs">
                          <span className="font-mono font-bold text-primary">
                            Provisioned Combined Login: {req.mergedAccountId}
                          </span>
                          {approvalMeta && (
                            <span className="text-muted-foreground">
                              {" "}· Bridge: <strong>{approvalMeta.targetBridgeName}</strong>
                              {approvalMeta.secondApprover ? ` · Co-signed: ${approvalMeta.secondApprover}` : ""}
                            </span>
                          )}
                          <p className="mt-0.5 text-[11px] text-muted-foreground">{req.decisionNote}</p>
                        </div>
                      ) : req.decisionNote ? (
                        <div className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                          {req.decisionNote}
                        </div>
                      ) : null}

                      {req.status === "pending" && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={!canWrite || !audit.eligible}
                            onClick={() =>
                              openApprovalModal({
                                kind: "MERGE",
                                request: req,
                                requiresDualControl: audit.requiresDualControl,
                                summary: `${req.sources.map((s) => s.id).join(" + ")} → ${formatCurrency(audit.preview.combinedCapitalUsd, tenant.currency)} (${audit.preview.resultingProfitSplitPct}% split)`,
                              })
                            }
                            className="h-8 gap-1.5 text-xs"
                          >
                            <GitMerge className="h-3.5 w-3.5" />
                            Approve Merge &amp; Provision
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canWrite}
                            onClick={() => {
                              setRejectReason("");
                              setRejectTarget({ kind: "MERGE", id: req.id, traderName: req.traderName });
                            }}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject with Reason
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          {/* TAB 2: SPLIT QUEUE */}
          <TabsContent value="splits" className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(["all", "pending", "split", "rejected"] as const).map((tab) => (
                <Button
                  key={tab}
                  size="sm"
                  variant={splitStatusTab === tab ? "default" : "outline"}
                  className="h-7 text-xs capitalize"
                  onClick={() => setSplitStatusTab(tab)}
                >
                  {tab}
                </Button>
              ))}
            </div>

            {visibleSplits.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="py-10 text-center text-xs text-muted-foreground">
                  No split requests match your current filter.
                </CardContent>
              </Card>
            ) : (
              visibleSplits.map((req) => {
                const splitAudit = evaluateAccountSplit(req, policy);
                const approvalMeta = opsState.approvalMetaById[req.id];
                return (
                  <Card key={req.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                            <span>{req.traderName}</span>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {req.id}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px]">
                              {req.platform}
                            </Badge>
                          </CardTitle>
                          <CardDescription className="text-xs">
                            {req.traderEmail} · Source{" "}
                            <span className="font-mono font-semibold text-foreground">{req.sourceAccountId}</span> (
                            {formatCurrency(req.sourceBalanceUsd, tenant.currency)} · Equity{" "}
                            {formatCurrency(req.currentEquityUsd, tenant.currency)})
                          </CardDescription>
                        </div>
                        <StatusBadge
                          tone={
                            req.status === "split"
                              ? "success"
                              : req.status === "rejected"
                              ? "danger"
                              : "info"
                          }
                        >
                          {req.status}
                        </StatusBadge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {req.targetTranchesUsd.map((tranche, i) => (
                          <div key={`${req.id}-t${i}`} className="rounded-md border bg-muted/20 p-3 text-xs">
                            <p className="text-[11px] text-muted-foreground">Target Login #{i + 1}</p>
                            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                              {formatCurrency(tranche, tenant.currency)}
                            </p>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">
                              Daily Loss {formatCurrency(splitAudit.trancheDailyLossUsd[i], tenant.currency)} · Max DD{" "}
                              {formatCurrency(splitAudit.trancheMaxDdUsd[i], tenant.currency)}
                            </p>
                          </div>
                        ))}
                      </div>

                      <div
                        className={`rounded-md border p-3 text-xs ${
                          splitAudit.eligible
                            ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300"
                            : "border-rose-500/30 bg-rose-500/5 text-rose-800 dark:text-rose-300"
                        }`}
                      >
                        <div className="flex items-center gap-2 font-semibold">
                          {splitAudit.eligible ? (
                            <>
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                              Split Pre-Checks Passed (Flat · Equity Clean · Min Tranche Met)
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="h-4 w-4 shrink-0" />
                              Split Blocked ({splitAudit.blockers.length} blocker(s))
                            </>
                          )}
                        </div>
                        {splitAudit.blockers.length > 0 && (
                          <ul className="mt-1.5 list-disc space-y-0.5 ps-5 text-[11px]">
                            {splitAudit.blockers.map((b) => (
                              <li key={b}>{b}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {req.provisionedAccountIds && req.provisionedAccountIds.length > 0 && (
                        <div className="rounded-md border bg-muted/40 p-2.5 text-xs">
                          <span className="font-mono font-bold text-primary">
                            Provisioned Logins: {req.provisionedAccountIds.join(" + ")}
                          </span>
                          {approvalMeta && (
                            <span className="text-muted-foreground">
                              {" "}· Bridge: <strong>{approvalMeta.targetBridgeName}</strong>
                              {approvalMeta.secondApprover ? ` · Co-signed: ${approvalMeta.secondApprover}` : ""}
                            </span>
                          )}
                        </div>
                      )}
                      {req.status === "rejected" && req.decisionNote && (
                        <div className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                          {req.decisionNote}
                        </div>
                      )}

                      {req.status === "pending" && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={!canWrite || !splitAudit.eligible}
                            onClick={() =>
                              openApprovalModal({
                                kind: "SPLIT",
                                request: req,
                                requiresDualControl: splitAudit.requiresDualControl,
                                summary: `${req.sourceAccountId} → ${req.targetTranchesUsd.map((t) => formatCurrency(t, tenant.currency)).join(" + ")}`,
                              })
                            }
                            className="h-8 gap-1.5 text-xs"
                          >
                            <Scissors className="h-3.5 w-3.5" />
                            Approve Split &amp; Provision Logins
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canWrite}
                            onClick={() => {
                              setRejectReason("");
                              setRejectTarget({ kind: "SPLIT", id: req.id, traderName: req.traderName });
                            }}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject Split
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          {/* TAB 3: POLICY & GUARDRAILS */}
          <TabsContent value="policy">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Merge &amp; Split Risk Policy</CardTitle>
                <CardDescription>
                  Tenant-wide capital caps, drawdown recalculation formulas, profit-split reconciliation rules, and dual-control thresholds.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="mp-cap" className="text-xs">Max Allocation Cap (USD)</Label>
                    <Input
                      id="mp-cap"
                      type="number"
                      step={50_000}
                      disabled={!canWrite}
                      value={policyDraft.maxAllocationCapUsd}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, maxAllocationCapUsd: Number(e.target.value) }))}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mp-minsplit" className="text-xs">Min Split Tranche (USD)</Label>
                    <Input
                      id="mp-minsplit"
                      type="number"
                      step={5_000}
                      disabled={!canWrite}
                      value={policyDraft.minSplitTrancheUsd}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, minSplitTrancheUsd: Number(e.target.value) }))}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mp-dual" className="text-xs">Dual-Control Threshold (USD)</Label>
                    <Input
                      id="mp-dual"
                      type="number"
                      step={25_000}
                      disabled={!canWrite}
                      value={policyDraft.dualControlThresholdUsd}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, dualControlThresholdUsd: Number(e.target.value) }))}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mp-daily" className="text-xs">Daily Loss %</Label>
                    <Input
                      id="mp-daily"
                      type="number"
                      step={0.5}
                      disabled={!canWrite}
                      value={policyDraft.dailyLossPct}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, dailyLossPct: Number(e.target.value) }))}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mp-maxdd" className="text-xs">Max Drawdown %</Label>
                    <Input
                      id="mp-maxdd"
                      type="number"
                      step={0.5}
                      disabled={!canWrite}
                      value={policyDraft.maxDrawdownPct}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, maxDrawdownPct: Number(e.target.value) }))}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Profit Split Merge Rule</Label>
                    <Select
                      disabled={!canWrite}
                      value={policyDraft.profitSplitRule}
                      onValueChange={(v) =>
                        setPolicyDraft((p) => ({ ...p, profitSplitRule: v as ProfitSplitMergeRule }))
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="min">Conservative (Lowest source split %)</SelectItem>
                        <SelectItem value="weighted">Balance-Weighted Average %</SelectItem>
                        <SelectItem value="max">Trader-Friendly (Highest source split %)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium">Require Zero Underwater Drawdown</p>
                      <p className="text-xs text-muted-foreground">Blocks merge or split when any source equity is below starting balance.</p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.requireZeroDrawdown}
                      onCheckedChange={(v) => setPolicyDraft((p) => ({ ...p, requireZeroDrawdown: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t pt-3">
                    <div>
                      <p className="text-sm font-medium">Require Zero Pending Limit/Stop Orders</p>
                      <p className="text-xs text-muted-foreground">Prevents orphaned pending orders from executing after login archival.</p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.requireNoPendingOrders}
                      onCheckedChange={(v) => setPolicyDraft((p) => ({ ...p, requireNoPendingOrders: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t pt-3">
                    <div>
                      <p className="text-sm font-medium">Require Settled Payouts Before Merge</p>
                      <p className="text-xs text-muted-foreground">Locks source accounts while a payout request is open or pending checker.</p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.requireSettledPayouts}
                      onCheckedChange={(v) => setPolicyDraft((p) => ({ ...p, requireSettledPayouts: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t pt-3">
                    <div>
                      <p className="text-sm font-medium">Reset Payout Clock on Merge</p>
                      <p className="text-xs text-muted-foreground">Starts a fresh 14-day payout cycle on the combined funded login.</p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.resetPayoutClockOnMerge}
                      onCheckedChange={(v) => setPolicyDraft((p) => ({ ...p, resetPayoutClockOnMerge: v }))}
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button disabled={!canWrite} onClick={handleSavePolicy}>
                    <ShieldCheck className="me-1.5 h-4 w-4" /> Save Merge &amp; Split Policy
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* APPROVE MERGE / SPLIT & BRIDGE PROVISIONING DIALOG */}
      <Dialog open={Boolean(approvalTarget)} onOpenChange={(o) => !o && setApprovalTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Confirm {approvalTarget?.kind === "MERGE" ? "Account Merge" : "Account Split"} · {approvalTarget?.request.id}
            </DialogTitle>
            <DialogDescription>
              {approvalTarget?.summary}
            </DialogDescription>
          </DialogHeader>
          {approvalTarget && (
            <div className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <Label className="text-xs">Target Bridge Server *</Label>
                <Select value={targetBridgeId} onValueChange={setTargetBridgeId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select bridge server" />
                  </SelectTrigger>
                  <SelectContent>
                    {bridgeServers.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        <span className="inline-flex items-center gap-2">
                          <Server className="h-3.5 w-3.5" />
                          {b.name} · {b.platform} ({b.status})
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {approvalTarget.requiresDualControl && (
                <div className="space-y-3 rounded-lg border border-indigo-500/30 bg-indigo-50/40 p-3.5 dark:bg-indigo-950/15">
                  <div className="flex items-center gap-2 font-semibold">
                    <ShieldCheck className="h-4 w-4 text-indigo-700 dark:text-indigo-400" />
                    Dual-Control Maker/Checker Required (≥ {formatCurrency(policy.dualControlThresholdUsd, tenant.currency)})
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ms-second-approver" className="text-xs">
                      Second Approver / Risk Officer Name *
                    </Label>
                    <Input
                      id="ms-second-approver"
                      value={secondApprover}
                      onChange={(e) => setSecondApprover(e.target.value)}
                      placeholder={`Distinct from ${actor}`}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ms-typed-phrase" className="text-xs">
                      Type <code className="font-mono font-bold">{approvalCheck.expectedPhrase}</code> to confirm *
                    </Label>
                    <Input
                      id="ms-typed-phrase"
                      value={typedConfirm}
                      onChange={(e) => setTypedConfirm(e.target.value)}
                      placeholder={approvalCheck.expectedPhrase}
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setApprovalTarget(null)}>
              Cancel
            </Button>
            <Button disabled={!canWrite || !approvalCheck.valid} onClick={handleConfirmApproval}>
              Confirm &amp; Provision on Bridge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* REJECT REQUEST DIALOG */}
      <Dialog open={Boolean(rejectTarget)} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Reject {rejectTarget?.kind === "MERGE" ? "Merge" : "Split"} Request · {rejectTarget?.id}
            </DialogTitle>
            <DialogDescription>
              Provide a clear remediation message sent to {rejectTarget?.traderName}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {REJECT_TEMPLATES.map((tpl) => (
                <Button
                  key={tpl}
                  size="sm"
                  variant="outline"
                  className="h-auto px-2 py-1 text-left text-[11px]"
                  onClick={() => setRejectReason(tpl)}
                >
                  {tpl.split("—")[0].slice(0, 32)}…
                </Button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="merge-reject-reason" className="text-xs">
                Rejection Reason (min 10 chars) *
              </Label>
              <Textarea
                id="merge-reject-reason"
                rows={3}
                placeholder="Explain what the trader must resolve before re-submitting…"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={!canWrite} onClick={handleRejectConfirm}>
              Reject Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* NEW MERGE / SPLIT REQUEST DIALOG */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Merge or Split Request</DialogTitle>
            <DialogDescription>
              Queue an operator-initiated funded account merge or split for policy validation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={newKind === "MERGE" ? "default" : "outline"}
                onClick={() => setNewKind("MERGE")}
              >
                <GitMerge className="me-1.5 h-3.5 w-3.5" /> Merge Request
              </Button>
              <Button
                size="sm"
                variant={newKind === "SPLIT" ? "default" : "outline"}
                onClick={() => setNewKind("SPLIT")}
              >
                <Scissors className="me-1.5 h-3.5 w-3.5" /> Split Request
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="nm-name">Trader Name *</Label>
                <Input id="nm-name" value={newTraderName} onChange={(e) => setNewTraderName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="nm-email">Trader Email *</Label>
                <Input id="nm-email" value={newTraderEmail} onChange={(e) => setNewTraderEmail(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="nm-prog">Program Family</Label>
                <Input id="nm-prog" value={newProgram} onChange={(e) => setNewProgram(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Platform</Label>
                <Select value={newPlatform} onValueChange={(v) => setNewPlatform(v as TradingPlatformName)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MT5">MT5</SelectItem>
                    <SelectItem value="cTrader">cTrader</SelectItem>
                    <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                    <SelectItem value="DXTrade">DXTrade</SelectItem>
                    <SelectItem value="Match-Trader">Match-Trader</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="nm-s1">Source Login 1</Label>
                <Input id="nm-s1" value={newSrc1Id} onChange={(e) => setNewSrc1Id(e.target.value)} className="font-mono" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="nm-s1b">Balance 1 (USD)</Label>
                <Input
                  id="nm-s1b"
                  type="number"
                  value={newSrc1Bal}
                  onChange={(e) => setNewSrc1Bal(Number(e.target.value) || 0)}
                  className="font-mono"
                />
              </div>
            </div>
            {newKind === "MERGE" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="nm-s2">Source Login 2</Label>
                  <Input id="nm-s2" value={newSrc2Id} onChange={(e) => setNewSrc2Id(e.target.value)} className="font-mono" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nm-s2b">Balance 2 (USD)</Label>
                  <Input
                    id="nm-s2b"
                    type="number"
                    value={newSrc2Bal}
                    onChange={(e) => setNewSrc2Bal(Number(e.target.value) || 0)}
                    className="font-mono"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <Label>Split Into Equal Tranches</Label>
                <Select value={newSplitCount} onValueChange={(v) => setNewSplitCount(v as "2" | "3")}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2">2 equal funded accounts</SelectItem>
                    <SelectItem value="3">3 equal funded accounts</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!canWrite} onClick={handleCreateRequest}>
              Queue Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
