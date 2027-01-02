"use client";

import { useEffect, useMemo, useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import { normalizeBrokerFillSymbol, readArchetypeOpsState } from "@pfaas/platform-core";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Download,
  Lock,
  Microscope,
  RotateCcw,
  Scissors,
  Search,
  Settings2,
  ShieldAlert,
  Wallet,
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
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  reopenForensicCase,
  resolveForensicCase,
  useTraderDeskStore,
} from "@/lib/platform/trader-desk-store";
import {
  DEFAULT_FORENSIC_POLICY,
  analyzeExecutionForensics,
  buildForensicEvidencePacketText,
  buildForensicProofCsvRows,
  validateForensicAction,
  type ForensicClassification,
  type ForensicPolicyConfig,
} from "../execution-forensics-logic";
import {
  appendForensicResolutionHistory,
  recordQueuedToxicDeduction,
  resetForensicPolicy,
  updateForensicPolicy,
  useExecutionForensicsOpsState,
} from "../execution-forensics-ops-store";

type StatusFilter = "all" | "open" | "resolved";
type VerdictFilter = "all" | "lp_anomaly" | "fair_fill";

function classificationTone(
  cls: ForensicClassification,
): "success" | "danger" | "warning" | "info" {
  switch (cls) {
    case "off_market_spike":
      return "danger";
    case "toxic_latency_arb":
      return "warning";
    case "news_volatility":
      return "info";
    case "fair_market_fill":
    default:
      return "success";
  }
}

export function ExecutionForensicsPage() {
  const { tenant, user, navigate } = usePlatform();
  const store = useTraderDeskStore();
  const ops = useExecutionForensicsOpsState();
  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const bridgeMappings = useMemo(() => readArchetypeOpsState().bridgeMappings, []);

  const [selectedId, setSelectedId] = useState<string>(store.forensicCases[0]?.id ?? "");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilter>("all");
  const [selectedOffsetMs, setSelectedOffsetMs] = useState<number>(0);

  const [rationale, setRationale] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [adjustmentAmountStr, setAdjustmentAmountStr] = useState("");
  const [showPacketPreview, setShowPacketPreview] = useState(false);

  // Dialogs
  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<ForensicPolicyConfig>(ops.policy);
  const [refundConfirmOpen, setRefundConfirmOpen] = useState(false);
  const [deductionConfirmOpen, setDeductionConfirmOpen] = useState(false);
  const [reopenDialogOpen, setReopenDialogOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");

  const evaluatedCases = useMemo(() => {
    return store.forensicCases.map((forensicCase) => {
      const normalized = normalizeBrokerFillSymbol(
        forensicCase.symbol,
        undefined,
        bridgeMappings,
      );
      const analysis = analyzeExecutionForensics(
        forensicCase,
        ops.policy,
        store.newsEmbargoes,
      );
      return { forensicCase, normalized, analysis };
    });
  }, [store.forensicCases, store.newsEmbargoes, ops.policy, bridgeMappings]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedCases.filter(({ forensicCase, normalized, analysis }) => {
      if (statusFilter === "open" && forensicCase.status !== "open") return false;
      if (statusFilter === "resolved" && forensicCase.status === "open") return false;
      if (verdictFilter === "lp_anomaly" && analysis.lpVerifiedFair && !analysis.spreadSpikeDetected) {
        return false;
      }
      if (verdictFilter === "fair_fill" && (!analysis.lpVerifiedFair || analysis.spreadSpikeDetected)) {
        return false;
      }
      if (!q) return true;
      return (
        forensicCase.traderName.toLowerCase().includes(q) ||
        forensicCase.disputeRef.toLowerCase().includes(q) ||
        forensicCase.accountId.toLowerCase().includes(q) ||
        forensicCase.symbol.toLowerCase().includes(q) ||
        normalized.canonicalSymbol.toLowerCase().includes(q) ||
        forensicCase.serverCluster.toLowerCase().includes(q)
      );
    });
  }, [evaluatedCases, searchQuery, statusFilter, verdictFilter]);

  const activeEntry = useMemo(
    () =>
      evaluatedCases.find((e) => e.forensicCase.id === selectedId) ??
      filteredQueue[0] ??
      evaluatedCases[0] ??
      null,
    [evaluatedCases, filteredQueue, selectedId],
  );

  const active = activeEntry?.forensicCase ?? null;
  const normalizedFill = activeEntry?.normalized ?? null;
  const analysis = activeEntry?.analysis ?? null;

  const activeHistory = active
    ? ops.resolutionHistoryByCaseId[active.id] ?? []
    : [];
  const activeQueuedDeduction = active
    ? ops.queuedDeductionsByCaseId[active.id] ?? null
    : null;

  // Auto-seed adjustment amount and reset scrubber to T=0ms when case changes
  useEffect(() => {
    if (!active || !analysis) return;
    const seedAmount =
      analysis.recommendedRefundUsd > 0
        ? analysis.recommendedRefundUsd
        : analysis.adverseUsd > 0
          ? analysis.adverseUsd
          : 420;
    setAdjustmentAmountStr(seedAmount.toFixed(2));
    const hasZero = active.ticks.some((t) => t.offsetMs === 0);
    setSelectedOffsetMs(hasZero ? 0 : active.ticks[0]?.offsetMs ?? 0);
    setActionError(null);
  }, [active?.id, analysis?.recommendedRefundUsd, analysis?.adverseUsd]);

  const openDisputesCount = evaluatedCases.filter(
    (e) => e.forensicCase.status === "open",
  ).length;
  const lpAnomalyCount = evaluatedCases.filter(
    (e) => !e.analysis.lpVerifiedFair || e.analysis.spreadSpikeDetected,
  ).length;

  const scrubbedRow = useMemo(() => {
    if (!analysis || analysis.tickRows.length === 0) return null;
    return (
      analysis.tickRows.find((r) => r.offsetMs === selectedOffsetMs) ??
      analysis.tickRows.find((r) => r.isExecutionTick) ??
      analysis.tickRows[0]
    );
  }, [analysis, selectedOffsetMs]);

  const chartBounds = useMemo(() => {
    if (!active) return null;
    const allPrices = active.ticks.flatMap((t) => [t.bid, t.ask, t.lpMid]);
    allPrices.push(active.requestedPrice, active.executedPrice, active.lpReferencePrice);
    const minP = Math.min(...allPrices);
    const maxP = Math.max(...allPrices);
    const pad = (maxP - minP || active.pipSize * 4) * 0.16;
    return { min: minP - pad, max: maxP + pad };
  }, [active]);

  const toY = (price: number) => {
    if (!chartBounds) return 100;
    const ratio = (price - chartBounds.min) / (chartBounds.max - chartBounds.min || 1);
    return 180 - ratio * 150;
  };

  const evidencePacketText = useMemo(() => {
    if (!active || !analysis) return "";
    return buildForensicEvidencePacketText(
      active,
      analysis,
      normalizedFill?.canonicalSymbol ?? active.symbol,
      tenant.currency,
    );
  }, [active, analysis, normalizedFill, tenant.currency]);

  const parsedAmount = Number(adjustmentAmountStr);

  const handleCopyPacket = async () => {
    if (!evidencePacketText || !active) return;
    try {
      await navigator.clipboard.writeText(evidencePacketText);
      toast({
        title: "Forensic proof copied",
        description: `Evidence packet for ${active.disputeRef} copied to clipboard.`,
      });
    } catch {
      setShowPacketPreview(true);
      toast({
        title: "Packet preview expanded",
        description: "Clipboard unavailable; copy directly from the preview below.",
      });
    }
  };

  const handleExportProof = () => {
    if (!active || !analysis) return;
    const rows = buildForensicProofCsvRows(
      active,
      analysis,
      normalizedFill?.canonicalSymbol ?? active.symbol,
    );
    exportToCsv(`${active.disputeRef}-tick-forensics.csv`, rows);
    toast({
      title: "Forensic proof exported",
      description: `Downloaded ${rows.length} tick rows for ${active.disputeRef}.`,
    });
  };

  const commitRefund = () => {
    if (!active || !analysis) return;
    const amount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
    const note = rationale.trim();
    resolveForensicCase(
      active.id,
      "refund_approved",
      `Approved slippage credit of ${formatCurrency(amount, tenant.currency)} (${analysis.lpDeviationPips.toFixed(1)}p LP dev). ${note}`,
    );
    appendForensicResolutionHistory(active.id, {
      action: "refund_approved",
      actor: actorLabel,
      amountUsd: amount,
      note,
    });
    setRationale("");
    setActionError(null);
    setRefundConfirmOpen(false);
    toast({
      title: "Slippage Refund Approved",
      description: `Credited ${formatCurrency(amount, tenant.currency)} to ${active.accountId}.`,
    });
  };

  const handleRefundClick = () => {
    if (!canConfigure || !active || !analysis) return;
    const err = validateForensicAction({
      action: "refund_approved",
      rationale,
      amountUsd: parsedAmount,
    });
    if (err) {
      setActionError(err);
      return;
    }
    setActionError(null);
    if (parsedAmount >= ops.policy.autoRefundCapUsd) {
      setRefundConfirmOpen(true);
      return;
    }
    commitRefund();
  };

  const handleRestoreClick = () => {
    if (!canConfigure || !active) return;
    const err = validateForensicAction({
      action: "position_restored",
      rationale,
    });
    if (err) {
      setActionError(err);
      return;
    }
    const note = rationale.trim();
    resolveForensicCase(
      active.id,
      "position_restored",
      `Restored stopped-out ${active.symbol} position at requested price ${active.requestedPrice}. ${note}`,
    );
    appendForensicResolutionHistory(active.id, {
      action: "position_restored",
      actor: actorLabel,
      note,
    });
    setRationale("");
    setActionError(null);
    toast({
      title: "Stopped-Out Position Restored",
      description: `Re-opened ${active.symbol} on ${active.accountId} at ${active.requestedPrice}.`,
    });
  };

  const handleFairFillClose = () => {
    if (!canConfigure || !active) return;
    const err = validateForensicAction({
      action: "rejected_fair_fill",
      rationale,
    });
    if (err) {
      setActionError(err);
      return;
    }
    const note = rationale.trim();
    resolveForensicCase(
      active.id,
      "rejected_fair_fill",
      `Verified fill matches reference LP top-of-book quote. ${note}`,
    );
    appendForensicResolutionHistory(active.id, {
      action: "rejected_fair_fill",
      actor: actorLabel,
      note,
    });
    setRationale("");
    setActionError(null);
    toast({
      title: "Dispute Closed — Fair Fill Verified",
      description: `LP quote proof recorded for ${active.disputeRef}.`,
    });
  };

  const handleDeductionClick = () => {
    if (!canConfigure || !active) return;
    const err = validateForensicAction({
      action: "toxic_deduction",
      rationale,
      amountUsd: parsedAmount,
    });
    if (err) {
      setActionError(err);
      return;
    }
    setActionError(null);
    setDeductionConfirmOpen(true);
  };

  const commitToxicDeduction = () => {
    if (!active) return;
    const amount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
    const note = rationale.trim();
    resolveForensicCase(
      active.id,
      "rejected_fair_fill",
      `Queued ${formatCurrency(amount, tenant.currency)} toxic flow deduction to Pre-Payout Audit. ${note}`,
    );
    recordQueuedToxicDeduction(active.id, amount, note, actorLabel);
    appendForensicResolutionHistory(active.id, {
      action: "toxic_deduction_queued",
      actor: actorLabel,
      amountUsd: amount,
      note,
    });
    emitLifecycle({
      entity: { kind: "payout", id: active.accountId },
      name: "trade.modified",
      actor: "prop-admin",
      payload: {
        disputeRef: active.disputeRef,
        deductionUsd: amount,
        reason: "lt_30s_latency_scalping",
      },
      key: `deduct:${active.id}:${Date.now()}`,
    });
    setRationale("");
    setActionError(null);
    setDeductionConfirmOpen(false);
    toast({
      title: "Profit Deduction Queued to Payouts",
      description: `Staged ${formatCurrency(amount, tenant.currency)} deduction for ${active.traderName}.`,
    });
  };

  const handleReopenCase = () => {
    if (!canConfigure || !active) return;
    const trimmed = reopenReason.trim();
    if (trimmed.length < 8) {
      toast({
        title: "Reason required",
        description: "Provide at least 8 characters before reopening a forensic dispute.",
        variant: "destructive",
      });
      return;
    }
    reopenForensicCase(active.id, trimmed, actorLabel);
    appendForensicResolutionHistory(active.id, {
      action: "reopened",
      actor: actorLabel,
      note: trimmed,
    });
    setReopenReason("");
    setReopenDialogOpen(false);
    toast({
      title: `Dispute Reopened · ${active.disputeRef}`,
      description: trimmed,
    });
  };

  const openPolicyDialog = () => {
    setDraftPolicy({ ...ops.policy });
    setPolicyOpen(true);
  };

  const handleSavePolicy = () => {
    if (!canConfigure) return;
    updateForensicPolicy(
      {
        maxFairLpDeviationPips: Math.max(0.1, Number(draftPolicy.maxFairLpDeviationPips) || 1.5),
        spreadSpikeMultiplier: Math.max(1.2, Number(draftPolicy.spreadSpikeMultiplier) || 2.5),
        latencyArbMarkoutPips: Math.max(0.2, Number(draftPolicy.latencyArbMarkoutPips) || 1.2),
        minRefundExcessPips: Math.max(0, Number(draftPolicy.minRefundExcessPips) || 0.5),
        autoRefundCapUsd: Math.max(0, Number(draftPolicy.autoRefundCapUsd) || 2500),
        newsWindowMinutes: Math.max(1, Number(draftPolicy.newsWindowMinutes) || 2),
      },
      actorLabel,
    );
    setPolicyOpen(false);
    toast({
      title: "Forensic policy updated",
      description: "All tick replays and classifications refreshed.",
    });
  };

  const handleResetPolicy = () => {
    if (!canConfigure) return;
    resetForensicPolicy(actorLabel);
    setDraftPolicy({ ...DEFAULT_FORENSIC_POLICY });
    toast({
      title: "Forensic policy reset",
      description: "Restored institutional default thresholds.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Admin Tick-Level Trade Replay & Slippage Forensics"
        description={`Institutional dealing-desk forensics for ${tenant.branding.name} — millisecond spread expansion, broker-vs-LP basis divergence, post-fill markout, news proximity, and audited dispute resolution.`}
        icon={Microscope}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={openPolicyDialog}
              className="h-8 gap-1.5 text-xs"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Forensic Policy
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleCopyPacket}
              disabled={!active}
              className="h-8 gap-1.5 text-xs"
            >
              <ClipboardCopy className="h-3.5 w-3.5" />
              Copy Proof Packet
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportProof}
              disabled={!active}
              className="h-8 gap-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export Proof CSV
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => navigate("pre-payout-audit")}
              className="h-8 gap-1 text-xs"
            >
              Pre-Payout Audit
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
              Read-only mode: <span className="font-mono">risk.configure</span> permission is
              required to update forensic policy thresholds or execute dispute resolutions.
            </span>
          </div>
        ) : null}

        {/* 4-Card Live KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Open Execution Disputes"
            value={openDisputesCount}
            deltaLabel={`${evaluatedCases.length} total · ${lpAnomalyCount} LP anomaly`}
            tone={openDisputesCount > 0 ? "warning" : "positive"}
            icon={Microscope}
          />
          <MetricCard
            label="Observed Slippage & Basis"
            value={analysis ? `${analysis.slippagePips.toFixed(1)} pips` : "0.0 pips"}
            deltaLabel={
              analysis
                ? `LP dev ${analysis.lpDeviationPips.toFixed(1)}p · ${analysis.spreadExpansionRatio.toFixed(2)}x spread`
                : undefined
            }
            tone={
              analysis && (!analysis.lpVerifiedFair || analysis.spreadSpikeDetected)
                ? "negative"
                : "positive"
            }
            icon={ShieldAlert}
          />
          <MetricCard
            label="Forensic Verdict"
            value={analysis ? analysis.classificationLabel : "—"}
            deltaLabel={
              active && normalizedFill
                ? `${normalizedFill.canonicalSymbol} · ${active.serverCluster}`
                : undefined
            }
            tone={
              analysis?.classification === "off_market_spike"
                ? "negative"
                : analysis?.classification === "toxic_latency_arb"
                  ? "warning"
                  : analysis?.classification === "news_volatility"
                    ? "info"
                    : "positive"
            }
            icon={CheckCircle2}
          />
          <MetricCard
            label="<30s Hold-Time & Markout"
            value={analysis ? `${analysis.lt30sRatioPct}%` : "0%"}
            deltaLabel={
              analysis
                ? `${analysis.lt30sFillCount} fills <30s · markout ${analysis.postFillMarkoutPips >= 0 ? "+" : ""}${analysis.postFillMarkoutPips.toFixed(1)}p`
                : undefined
            }
            tone={
              analysis && (analysis.latencyArbSuspected || analysis.lt30sRatioPct >= 35)
                ? "warning"
                : "default"
            }
            icon={Clock}
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
          {/* Left Queue Rail */}
          <Card className="h-fit">
            <CardHeader className="space-y-3 pb-3">
              <div>
                <CardTitle className="text-sm">Disputed Executions</CardTitle>
                <CardDescription className="text-xs">
                  Search, filter, and triage tick-level execution disputes.
                </CardDescription>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search trader, ref, symbol, cluster…"
                  className="h-8 ps-8 text-xs"
                  aria-label="Search forensic disputes"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(["all", "open", "resolved"] as StatusFilter[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setStatusFilter(f)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize transition-colors ${
                        statusFilter === f
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <select
                  value={verdictFilter}
                  onChange={(e) => setVerdictFilter(e.target.value as VerdictFilter)}
                  aria-label="Filter by forensic verdict"
                  className="h-7 rounded-md border bg-background px-2 text-[11px] text-foreground"
                >
                  <option value="all">All Verdicts</option>
                  <option value="lp_anomaly">LP Anomaly</option>
                  <option value="fair_fill">Fair Fill</option>
                </select>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {filteredQueue.length === 0 ? (
                <div className="rounded-md border border-dashed p-5 text-center text-xs text-muted-foreground">
                  No disputes match the active filters.
                </div>
              ) : (
                filteredQueue.map(({ forensicCase: item, normalized, analysis: itemAnalysis }) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      active?.id === item.id
                        ? "border-primary bg-primary/5"
                        : "border-border bg-card hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-foreground">
                        {item.traderName}
                      </span>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {normalized.canonicalSymbol}
                      </Badge>
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                      {item.disputeRef} · {item.orderType} · {item.lots}L
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                      <StatusBadge tone={classificationTone(itemAnalysis.classification)}>
                        {itemAnalysis.classificationLabel}
                      </StatusBadge>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {itemAnalysis.lpDeviationPips >= 0 ? "+" : ""}
                        {itemAnalysis.lpDeviationPips.toFixed(1)}p · {item.serverCluster}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
                      <span className="capitalize">{item.status.replace(/_/g, " ")}</span>
                      <span>{item.accountId}</span>
                    </div>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          {/* Right Forensic Workspace */}
          {active && analysis ? (
            <div className="space-y-4">
              {/* Case Header & Classification Banner */}
              <Card>
                <CardHeader className="space-y-3 pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base">
                          Millisecond Spread Replay · {normalizedFill?.canonicalSymbol ?? active.symbol} (
                          {active.side} {active.lots}L)
                        </CardTitle>
                        <StatusBadge tone={classificationTone(analysis.classification)}>
                          {analysis.classificationLabel}
                        </StatusBadge>
                        {activeQueuedDeduction ? (
                          <StatusBadge tone="danger">
                            Deduction Queued: {formatCurrency(activeQueuedDeduction.amountUsd, tenant.currency)}
                          </StatusBadge>
                        ) : null}
                      </div>
                      <CardDescription className="font-mono text-xs">
                        {active.timestampMsUtc} · {active.serverCluster} · Req {active.requestedPrice} vs
                        Fill {active.executedPrice} vs LP Ref {active.lpReferencePrice}
                      </CardDescription>
                      <p className="text-xs text-muted-foreground">
                        {analysis.classificationSummary}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[11px] capitalize">
                      {active.status.replace(/_/g, " ")}
                    </Badge>
                  </div>

                  {analysis.matchedNews ? (
                    <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                        <div>
                          <span className="font-semibold text-foreground">
                            News Window Proximity Detected:
                          </span>{" "}
                          {analysis.matchedNews.title} ({analysis.matchedNews.currency},{" "}
                          {analysis.matchedNews.impact} impact) — fill occurred{" "}
                          <span className="font-mono font-semibold">
                            {analysis.matchedNews.deltaSeconds}s
                          </span>{" "}
                          from scheduled release.
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 shrink-0 text-[11px]"
                        onClick={() => navigate("news-embargo-control")}
                      >
                        News Embargo
                        <ArrowUpRight className="ms-1 h-3 w-3" />
                      </Button>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5">
                    <span className="me-1 text-[11px] font-medium text-muted-foreground">
                      Linked desks:
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={() => navigate("pre-payout-audit")}
                    >
                      Pre-Payout Audit
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={() => navigate("trading-events")}
                    >
                      Trading Events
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
                      onClick={() => navigate("risk-cases")}
                    >
                      Risk Cases
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={() => navigate("risk-hub")}
                    >
                      Risk Hub
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                  </div>
                </CardHeader>

                {/* Interactive SVG Replay + Tick Scrubber */}
                <CardContent className="space-y-4">
                  <div className="rounded-md border bg-muted/20 p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-rose-500" /> Broker Ask
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-sky-500" /> Broker Bid
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" /> LP Reference Mid
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-0.5 w-3 bg-slate-500" /> Requested Price
                      </span>
                      <span className="ms-auto font-mono text-[10.5px]">Fill at T=0ms</span>
                    </div>

                    <svg
                      viewBox="0 0 640 205"
                      className="h-56 w-full overflow-visible"
                      role="img"
                      aria-label="Millisecond bid ask spread timeline"
                    >
                      {[35, 85, 135, 180].map((y) => (
                        <line
                          key={y}
                          x1="20"
                          y1={y}
                          x2="620"
                          y2={y}
                          stroke="currentColor"
                          className="text-border"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                        />
                      ))}

                      {/* Requested price horizontal reference line */}
                      <line
                        x1="20"
                        y1={toY(active.requestedPrice)}
                        x2="620"
                        y2={toY(active.requestedPrice)}
                        stroke="#64748b"
                        strokeDasharray="4 4"
                        strokeWidth="1.25"
                      />

                      <polyline
                        fill="none"
                        stroke="#f43f5e"
                        strokeWidth="2"
                        points={active.ticks
                          .map((t, i) => {
                            const x = 30 + (i / Math.max(1, active.ticks.length - 1)) * 580;
                            return `${x},${toY(t.ask)}`;
                          })
                          .join(" ")}
                      />
                      <polyline
                        fill="none"
                        stroke="#0ea5e9"
                        strokeWidth="2"
                        points={active.ticks
                          .map((t, i) => {
                            const x = 30 + (i / Math.max(1, active.ticks.length - 1)) * 580;
                            return `${x},${toY(t.bid)}`;
                          })
                          .join(" ")}
                      />
                      <polyline
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2"
                        strokeDasharray="5 3"
                        points={active.ticks
                          .map((t, i) => {
                            const x = 30 + (i / Math.max(1, active.ticks.length - 1)) * 580;
                            return `${x},${toY(t.lpMid)}`;
                          })
                          .join(" ")}
                      />

                      {active.ticks.map((t, i) => {
                        const x = 30 + (i / Math.max(1, active.ticks.length - 1)) * 580;
                        const isScrubbed = t.offsetMs === selectedOffsetMs;
                        return (
                          <g key={t.offsetMs}>
                            <text
                              x={x}
                              y={198}
                              textAnchor="middle"
                              className={`font-mono text-[10px] ${
                                isScrubbed ? "fill-foreground font-bold" : "fill-muted-foreground"
                              }`}
                            >
                              {t.offsetMs >= 0 ? `+${t.offsetMs}ms` : `${t.offsetMs}ms`}
                            </text>
                            {isScrubbed ? (
                              <line
                                x1={x}
                                y1={18}
                                x2={x}
                                y2={182}
                                stroke="#6366f1"
                                strokeWidth="1.5"
                                strokeDasharray="2 2"
                              />
                            ) : null}
                            {t.offsetMs === 0 ? (
                              <>
                                <line
                                  x1={x}
                                  y1={20}
                                  x2={x}
                                  y2={182}
                                  stroke="#f59e0b"
                                  strokeWidth="1.5"
                                  strokeDasharray="3 2"
                                />
                                <circle cx={x} cy={toY(active.executedPrice)} r="5" fill="#f59e0b" />
                              </>
                            ) : null}
                          </g>
                        );
                      })}
                    </svg>

                    {/* Clickable Tick Scrubber */}
                    <div className="mt-3 space-y-2 border-t pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="me-1 text-[11px] font-medium text-muted-foreground">
                          Inspect tick:
                        </span>
                        {analysis.tickRows.map((row) => (
                          <button
                            key={row.offsetMs}
                            type="button"
                            onClick={() => setSelectedOffsetMs(row.offsetMs)}
                            className={`rounded-md border px-2 py-1 font-mono text-[10.5px] transition-colors ${
                              row.offsetMs === selectedOffsetMs
                                ? "border-primary bg-primary text-primary-foreground"
                                : row.isExecutionTick
                                  ? "border-amber-500/50 bg-amber-500/10 text-foreground"
                                  : "bg-background text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {row.offsetMs === 0
                              ? "0ms (FILL)"
                              : `${row.offsetMs > 0 ? "+" : ""}${row.offsetMs}ms`}
                          </button>
                        ))}
                      </div>
                      {scrubbedRow ? (
                        <div className="grid grid-cols-2 gap-2 rounded-md border bg-background p-2.5 font-mono text-[11px] sm:grid-cols-6">
                          <div>
                            <span className="block text-[10px] text-muted-foreground">Offset</span>
                            <span className="font-semibold">
                              {scrubbedRow.offsetMs > 0
                                ? `+${scrubbedRow.offsetMs}ms`
                                : `${scrubbedRow.offsetMs}ms`}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-muted-foreground">Bid</span>
                            <span>{scrubbedRow.bid}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-muted-foreground">Ask</span>
                            <span>{scrubbedRow.ask}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-muted-foreground">Spread</span>
                            <span className={scrubbedRow.isSpreadSpike ? "font-bold text-rose-600" : ""}>
                              {scrubbedRow.spreadPips.toFixed(1)}p
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-muted-foreground">LP Mid</span>
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {scrubbedRow.lpMid}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-muted-foreground">LP Basis</span>
                            <span>{scrubbedRow.lpBasisPips.toFixed(2)}p</span>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* 2-Column Telemetry Strip */}
              <div className="grid gap-4 xl:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Spread Expansion &amp; Post-Fill Markout</CardTitle>
                    <CardDescription className="text-xs">
                      Separates off-market bridge glitches from news slippage or latency arbitrage.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <div className="rounded-md border bg-muted/20 p-2.5">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                        Baseline Spread
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                        {analysis.baselineSpreadPips.toFixed(1)}p
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/20 p-2.5">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                        T=0ms Spread
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                        {analysis.executionSpreadPips.toFixed(1)}p
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/20 p-2.5">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                        Expansion Ratio
                      </p>
                      <p
                        className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                          analysis.spreadSpikeDetected ? "text-rose-600 dark:text-rose-400" : ""
                        }`}
                      >
                        {analysis.spreadExpansionRatio.toFixed(2)}x
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/20 p-2.5">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                        Max LP Basis
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                        {analysis.maxLpBasisPips.toFixed(2)}p
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/20 p-2.5">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                        Post-Fill Markout
                      </p>
                      <p
                        className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                          analysis.latencyArbSuspected ? "text-amber-700 dark:text-amber-400" : ""
                        }`}
                      >
                        {analysis.postFillMarkoutPips >= 0 ? "+" : ""}
                        {analysis.postFillMarkoutPips.toFixed(1)}p
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatCurrency(analysis.postFillMarkoutUsd, tenant.currency)}
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/20 p-2.5">
                      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                        Rec. Refund
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                        {formatCurrency(analysis.recommendedRefundUsd, tenant.currency)}
                      </p>
                      {analysis.requiresSupervisorApproval ? (
                        <p className="text-[10px] text-amber-700 dark:text-amber-400">
                          Above cap
                        </p>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm">
                        Hold-Time Distribution ({active.accountId})
                      </CardTitle>
                      <StatusBadge tone={analysis.lt30sRatioPct >= 35 ? "warning" : "info"}>
                        {analysis.lt30sFillCount} fills &lt; 30s
                      </StatusBadge>
                    </div>
                    <CardDescription className="text-xs">
                      Account-specific deterministic hold-time and ultra-scalping ratio.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-2 sm:grid-cols-2">
                    {analysis.holdTimeBuckets.map((b) => (
                      <div
                        key={b.label}
                        className={`rounded-md border p-2.5 text-[11px] ${
                          b.toxic
                            ? "border-amber-500/40 bg-amber-500/[0.06]"
                            : "bg-muted/20"
                        }`}
                      >
                        <div className="font-medium text-foreground">{b.label}</div>
                        <div className="mt-1 flex items-center justify-between font-mono tabular-nums">
                          <span className="font-semibold">{b.pct}%</span>
                          <span className="text-muted-foreground">{b.trades} fills</span>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>

              {/* Enriched Tick-by-Tick Forensic Table */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Tick-by-Tick Forensic Tape</CardTitle>
                  <CardDescription className="text-xs">
                    Click any row to focus that millisecond on the spread replay timeline above.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2">Offset</th>
                          <th className="px-3 py-2 text-end">Bid</th>
                          <th className="px-3 py-2 text-end">Ask</th>
                          <th className="px-3 py-2 text-end">Spread</th>
                          <th className="px-3 py-2 text-end">Broker Mid</th>
                          <th className="px-3 py-2 text-end">LP Ref Mid</th>
                          <th className="px-3 py-2 text-end">LP Basis</th>
                          <th className="px-3 py-2">Signal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60 font-mono tabular-nums">
                        {analysis.tickRows.map((row) => {
                          const selected = row.offsetMs === selectedOffsetMs;
                          return (
                            <tr
                              key={row.offsetMs}
                              onClick={() => setSelectedOffsetMs(row.offsetMs)}
                              className={`cursor-pointer transition-colors ${
                                row.isExecutionTick
                                  ? "bg-amber-500/10 font-semibold"
                                  : selected
                                    ? "bg-primary/10"
                                    : "hover:bg-muted/30"
                              }`}
                            >
                              <td className="px-3 py-1.5">
                                {row.isExecutionTick
                                  ? "0ms (EXEC)"
                                  : `${row.offsetMs > 0 ? "+" : ""}${row.offsetMs}ms`}
                              </td>
                              <td className="px-3 py-1.5 text-end">{row.bid}</td>
                              <td className="px-3 py-1.5 text-end">{row.ask}</td>
                              <td className="px-3 py-1.5 text-end">{row.spreadPips.toFixed(1)}p</td>
                              <td className="px-3 py-1.5 text-end">{row.brokerMid}</td>
                              <td className="px-3 py-1.5 text-end text-emerald-600 dark:text-emerald-400">
                                {row.lpMid}
                              </td>
                              <td className="px-3 py-1.5 text-end">{row.lpBasisPips.toFixed(2)}p</td>
                              <td className="px-3 py-1.5 font-sans">
                                {row.isExecutionTick ? (
                                  <StatusBadge tone="warning">Execution</StatusBadge>
                                ) : row.isSpreadSpike ? (
                                  <StatusBadge tone="danger">Spread Spike</StatusBadge>
                                ) : (
                                  <StatusBadge tone="muted">Normal</StatusBadge>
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

              {/* Audited Resolution Desk */}
              <Card>
                <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2 pb-3">
                  <div>
                    <CardTitle className="text-sm">Audited Forensic Resolution Desk</CardTitle>
                    <CardDescription className="text-xs">
                      Every resolution requires a documented audit rationale (&gt;= 8 characters).
                    </CardDescription>
                  </div>
                  {active.status !== "open" ? (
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
                      Reopen Dispute
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
                    <div className="space-y-1.5">
                      <Label htmlFor="forensic-amount" className="text-xs font-semibold">
                        Adjustment Amount ({tenant.currency})
                      </Label>
                      <Input
                        id="forensic-amount"
                        type="number"
                        step="0.01"
                        min="0"
                        value={adjustmentAmountStr}
                        onChange={(e) => {
                          setAdjustmentAmountStr(e.target.value);
                          if (actionError) setActionError(null);
                        }}
                        disabled={!canConfigure}
                        className="h-9 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="forensic-rationale" className="text-xs font-semibold">
                        Mandatory Operator Rationale
                      </Label>
                      <Textarea
                        id="forensic-rationale"
                        value={rationale}
                        onChange={(e) => {
                          setRationale(e.target.value);
                          if (actionError) setActionError(null);
                        }}
                        placeholder="Document LP quote comparison, bridge log verification, or toxic-flow evidence…"
                        rows={2}
                        disabled={!canConfigure}
                        className="text-xs"
                      />
                    </div>
                  </div>

                  {actionError ? (
                    <p className="text-xs text-destructive">{actionError}</p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      disabled={!canConfigure}
                      onClick={handleRefundClick}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Approve Slippage Refund (
                      {formatCurrency(
                        Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0,
                        tenant.currency,
                      )}
                      )
                    </Button>
                    {active.stoppedOut ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!canConfigure}
                        onClick={handleRestoreClick}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore Stopped-Out Position
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canConfigure}
                      onClick={handleFairFillClose}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verify Fair Fill &amp; Close
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={!canConfigure}
                      onClick={handleDeductionClick}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      Queue Toxic Deduction to Payouts
                    </Button>
                  </div>

                  {active.resolutionNote ? (
                    <div className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">Latest resolution:</span>{" "}
                      {active.resolutionNote}
                    </div>
                  ) : null}

                  {/* Evidence Packet Preview */}
                  <div className="space-y-2 border-t pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowPacketPreview((v) => !v)}
                        className="text-xs font-semibold text-foreground underline-offset-4 hover:underline"
                      >
                        {showPacketPreview ? "Hide" : "Show"} Trader Forensic Proof Packet
                      </button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={handleCopyPacket}
                        className="h-7 gap-1 px-2 text-[11px]"
                      >
                        <ClipboardCopy className="h-3 w-3" />
                        Copy Packet
                      </Button>
                    </div>
                    {showPacketPreview ? (
                      <pre className="max-h-64 overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                        {evidencePacketText}
                      </pre>
                    ) : null}
                  </div>

                  {/* Resolution Audit Trail */}
                  {activeHistory.length > 0 ? (
                    <div className="space-y-2 border-t pt-3">
                      <p className="text-xs font-semibold text-foreground">
                        Forensic Resolution History
                      </p>
                      <div className="divide-y rounded-lg border bg-muted/15 text-[11px]">
                        {activeHistory.map((h) => (
                          <div key={h.id} className="space-y-0.5 p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold capitalize text-foreground">
                                {h.action.replace(/_/g, " ")} · {h.actor}
                              </span>
                              <span className="font-mono text-muted-foreground">
                                {new Date(h.atIso).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-muted-foreground">{h.note}</p>
                            {h.amountUsd !== undefined ? (
                              <p className="font-mono text-[10px] text-muted-foreground">
                                Amount: {formatCurrency(h.amountUsd, tenant.currency)}
                              </p>
                            ) : null}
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

      {/* Forensic Policy Dialog */}
      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Execution Forensics Thresholds</DialogTitle>
            <DialogDescription>
              Adjust LP deviation tolerance, spread spike ratio, latency markout, and auto-refund
              cap. All disputes re-classify immediately.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="fp-max-dev" className="text-xs">Max Fair LP Deviation (pips)</Label>
              <Input
                id="fp-max-dev"
                type="number"
                step="0.1"
                value={draftPolicy.maxFairLpDeviationPips}
                onChange={(e) =>
                  setDraftPolicy({ ...draftPolicy, maxFairLpDeviationPips: Number(e.target.value) })
                }
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fp-spike" className="text-xs">Spread Spike Multiplier (x)</Label>
              <Input
                id="fp-spike"
                type="number"
                step="0.1"
                value={draftPolicy.spreadSpikeMultiplier}
                onChange={(e) =>
                  setDraftPolicy({ ...draftPolicy, spreadSpikeMultiplier: Number(e.target.value) })
                }
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fp-markout" className="text-xs">Latency Arb Markout (pips)</Label>
              <Input
                id="fp-markout"
                type="number"
                step="0.1"
                value={draftPolicy.latencyArbMarkoutPips}
                onChange={(e) =>
                  setDraftPolicy({ ...draftPolicy, latencyArbMarkoutPips: Number(e.target.value) })
                }
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fp-excess" className="text-xs">Min Refund Excess (pips)</Label>
              <Input
                id="fp-excess"
                type="number"
                step="0.1"
                value={draftPolicy.minRefundExcessPips}
                onChange={(e) =>
                  setDraftPolicy({ ...draftPolicy, minRefundExcessPips: Number(e.target.value) })
                }
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fp-cap" className="text-xs">Auto-Refund Cap ($)</Label>
              <Input
                id="fp-cap"
                type="number"
                value={draftPolicy.autoRefundCapUsd}
                onChange={(e) =>
                  setDraftPolicy({ ...draftPolicy, autoRefundCapUsd: Number(e.target.value) })
                }
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fp-news" className="text-xs">News Proximity Window (min)</Label>
              <Input
                id="fp-news"
                type="number"
                value={draftPolicy.newsWindowMinutes}
                onChange={(e) =>
                  setDraftPolicy({ ...draftPolicy, newsWindowMinutes: Number(e.target.value) })
                }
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

      {/* Supervisor-Capped Refund Confirmation Dialog */}
      <Dialog open={refundConfirmOpen} onOpenChange={setRefundConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm High-Value Slippage Refund</DialogTitle>
            <DialogDescription>
              This credit of{" "}
              <span className="font-mono font-semibold text-foreground">
                {formatCurrency(Number.isFinite(parsedAmount) ? parsedAmount : 0, tenant.currency)}
              </span>{" "}
              meets or exceeds the auto-refund cap (
              {formatCurrency(ops.policy.autoRefundCapUsd, tenant.currency)}).
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border bg-muted/30 p-3 text-xs">
            <p className="font-semibold text-foreground">Rationale:</p>
            <p className="mt-1 text-muted-foreground">{rationale.trim()}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRefundConfirmOpen(false)}>
              Cancel
            </Button>
            <Button onClick={commitRefund}>Confirm Refund Credit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Toxic Deduction Confirmation Dialog */}
      <Dialog open={deductionConfirmOpen} onOpenChange={setDeductionConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Toxic Profit Deduction</DialogTitle>
            <DialogDescription>
              Queue a{" "}
              <span className="font-mono font-semibold text-foreground">
                {formatCurrency(Number.isFinite(parsedAmount) ? parsedAmount : 0, tenant.currency)}
              </span>{" "}
              deduction against {active?.traderName} ({active?.accountId}) in the Pre-Payout Audit
              queue.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs">
            <p className="font-semibold text-foreground">Recorded evidence:</p>
            <p className="mt-1 text-muted-foreground">{rationale.trim()}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeductionConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={commitToxicDeduction}>
              Queue Deduction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reopen Dispute Dialog */}
      <Dialog open={reopenDialogOpen} onOpenChange={setReopenDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reopen Forensic Dispute</DialogTitle>
            <DialogDescription>
              Return <span className="font-mono font-semibold text-foreground">{active?.disputeRef}</span>{" "}
              to Open status for supplemental review.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-1">
            <Label htmlFor="for-reopen-reason" className="text-xs font-semibold">
              Reason (min 8 characters)
            </Label>
            <Textarea
              id="for-reopen-reason"
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="e.g., Received secondary LMAX FIX log covering T+0ms to T+200ms."
              rows={3}
              className="text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopenDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleReopenCase}>Reopen Dispute</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
