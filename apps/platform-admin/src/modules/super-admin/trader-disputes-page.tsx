"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Gavel,
  History,
  Lock,
  Scale,
  Sparkles,
  Wallet,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { ComplianceHoldCaseDrawer } from "@/components/platform/compliance-hold-case-drawer";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge, formatCurrency, payoutStatusTone } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
} from "@/components/platform/drawer-parts";
import { Textarea } from "@/components/ui/textarea";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  approvePayout,
  holdPayout,
  rejectPayout,
  releaseComplianceHoldWithEvidence,
  usePayouts,
  type PlatformPayout,
} from "@/lib/platform/payout-store";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  recordDisputeResolution,
  useDisputeResolutions,
  type DisputeOutcome,
} from "@/lib/platform/trader-disputes-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type DisputeFilter = "all" | "open" | "adjudicated" | "on-hold" | "in-flight";

function ageDays(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

function outcomeLabel(outcome: DisputeOutcome): string {
  switch (outcome) {
    case "uphold-trader":
      return "Upheld Trader";
    case "affirm-firm":
      return "Affirmed Firm";
    case "split-adjustment":
      return "Split Adjustment";
  }
}

function outcomeTone(outcome: DisputeOutcome): "success" | "warning" | "info" {
  switch (outcome) {
    case "uphold-trader":
      return "success";
    case "affirm-firm":
      return "warning";
    case "split-adjustment":
      return "info";
  }
}

export function TraderDisputesPage() {
  const { user, navigate } = usePlatform();
  const payouts = usePayouts();
  const resolutionsByPayout = useDisputeResolutions();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canAdjudicate = !isReadOnly && can(["*", "payout.approve", "payout.*"], user);

  const [filter, setFilter] = useState<DisputeFilter>("all");
  const [selectedPayoutId, setSelectedPayoutId] = useState<string | null>(null);
  const [casePayoutId, setCasePayoutId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<DisputeOutcome>("uphold-trader");
  const [syncPayoutStore, setSyncPayoutStore] = useState(true);
  const [firmAction, setFirmAction] = useState<"hold" | "reject">("hold");
  const [splitAdjustmentDraft, setSplitAdjustmentDraft] = useState("");
  const [disputeReason, setDisputeReason] = useState("");
  const [sensitiveOpen, setSensitiveOpen] = useState(false);

  const disputeCandidates = useMemo(() => {
    return payouts.filter(
      (p) =>
        (["pending", "approved", "processing", "on-hold"].includes(p.status) &&
          ageDays(p.createdAt) >= 7) ||
        Boolean(resolutionsByPayout[p.id]?.length),
    );
  }, [payouts, resolutionsByPayout]);

  const filteredCandidates = useMemo(() => {
    return disputeCandidates.filter((p) => {
      const hasDecision = Boolean(resolutionsByPayout[p.id]?.length);
      switch (filter) {
        case "open":
          return !hasDecision;
        case "adjudicated":
          return hasDecision;
        case "on-hold":
          return p.status === "on-hold";
        case "in-flight":
          return ["pending", "approved", "processing"].includes(p.status);
        default:
          return true;
      }
    });
  }, [disputeCandidates, filter, resolutionsByPayout]);

  const selectedPayout = useMemo(
    () => (selectedPayoutId ? payouts.find((p) => p.id === selectedPayoutId) ?? null : null),
    [payouts, selectedPayoutId],
  );

  const selectedHistory = selectedPayout ? resolutionsByPayout[selectedPayout.id] ?? [] : [];

  const metrics = useMemo(() => {
    const staleCount = disputeCandidates.filter((p) =>
      ["pending", "approved", "processing", "on-hold"].includes(p.status),
    ).length;
    const openCount = disputeCandidates.filter(
      (p) => !resolutionsByPayout[p.id]?.length,
    ).length;
    const resolvedCount = disputeCandidates.filter(
      (p) => Boolean(resolutionsByPayout[p.id]?.length),
    ).length;
    const openExposure = disputeCandidates
      .filter((p) => !resolutionsByPayout[p.id]?.length)
      .reduce((s, p) => s + p.amount, 0);
    const currencies = new Set(
      disputeCandidates
        .filter((p) => !resolutionsByPayout[p.id]?.length)
        .map((p) => p.currency),
    );
    return { staleCount, openCount, resolvedCount, openExposure, currencyCount: currencies.size };
  }, [disputeCandidates, resolutionsByPayout]);

  const openAdjudication = (p: PlatformPayout) => {
    const latest = resolutionsByPayout[p.id]?.[0];
    setSelectedPayoutId(p.id);
    setOutcome(latest?.outcome ?? "uphold-trader");
    setFirmAction(p.status === "on-hold" ? "hold" : "hold");
    setSplitAdjustmentDraft(latest?.splitAdjustmentUsd ? String(latest.splitAdjustmentUsd) : "");
    setDisputeReason("");
    setSyncPayoutStore(true);
  };

  const executeResolution = (reasonOverride?: string) => {
    if (!selectedPayout) return;
    const note = (disputeReason.trim() || reasonOverride?.trim() || "").trim();
    if (!note) return;

    const adjVal =
      outcome === "split-adjustment" ? Math.max(0, Number(splitAdjustmentDraft) || 0) : undefined;

    let storeOutcomeNote = "";
    if (outcome === "uphold-trader" && syncPayoutStore) {
      if (selectedPayout.status === "on-hold") {
        const res = releaseComplianceHoldWithEvidence(
          selectedPayout.id,
          user.name,
          `Dispute upheld: ${note}`,
        );
        if (res.ok) storeOutcomeNote = "Compliance hold released.";
      } else if (selectedPayout.status === "pending") {
        const res = approvePayout(selectedPayout.id, user.name, `Dispute upheld: ${note}`);
        if (res.ok) storeOutcomeNote = "Payout approved for settlement.";
      }
    } else if (outcome === "affirm-firm" && syncPayoutStore) {
      if (firmAction === "reject" && ["pending", "approved"].includes(selectedPayout.status)) {
        const res = rejectPayout(selectedPayout.id, user.name, `Dispute affirmed firm: ${note}`);
        if (res.ok) storeOutcomeNote = "Payout rejected.";
      } else if (
        firmAction === "hold" &&
        ["pending", "approved", "processing"].includes(selectedPayout.status)
      ) {
        const res = holdPayout(selectedPayout.id, user.name, `Dispute affirmed firm: ${note}`);
        if (res.ok) storeOutcomeNote = "Payout placed on compliance hold.";
      }
    }

    recordDisputeResolution({
      payoutId: selectedPayout.id,
      reference: selectedPayout.reference,
      tenantId: selectedPayout.tenantId,
      outcome,
      note,
      splitAdjustmentUsd: adjVal,
      resolvedBy: user.name,
    });

    toast({
      title: `Dispute adjudicated — ${selectedPayout.reference}`,
      description: storeOutcomeNote
        ? `${outcomeLabel(outcome)}. ${storeOutcomeNote}`
        : `${outcomeLabel(outcome)} recorded in immutable decision history.`,
    });

    setSelectedPayoutId(null);
    setDisputeReason("");
    setSplitAdjustmentDraft("");
  };

  const requiresSensitiveConfirm =
    outcome === "uphold-trader" &&
    syncPayoutStore &&
    (selectedPayout?.status === "on-hold" || selectedPayout?.status === "pending")
      ? true
      : outcome === "affirm-firm" &&
          syncPayoutStore &&
          ((firmAction === "reject" &&
            ["pending", "approved"].includes(selectedPayout?.status ?? "")) ||
            (firmAction === "hold" &&
              ["pending", "approved", "processing"].includes(selectedPayout?.status ?? "")))
        ? true
        : false;

  const handleSubmitDecision = () => {
    if (!canAdjudicate || !selectedPayout || disputeReason.trim().length < 5) return;
    if (outcome === "split-adjustment" && !(Number(splitAdjustmentDraft) > 0)) {
      toast({
        title: "Enter adjustment amount",
        description: "Split / fee recalculation requires a positive adjustment amount.",
        variant: "destructive",
      });
      return;
    }
    if (requiresSensitiveConfirm) {
      setSensitiveOpen(true);
      return;
    }
    executeResolution();
  };

  const handleExport = () => {
    exportToCsv(
      filteredCandidates,
      [
        { key: "reference", header: "Reference", value: (e) => e.reference },
        { key: "tenant", header: "Tenant", value: (e) => e.tenantName ?? e.tenantId },
        { key: "trader", header: "Trader", value: (e) => e.traderName },
        { key: "amount", header: "Amount", value: (e) => e.amount },
        { key: "currency", header: "Currency", value: (e) => e.currency },
        { key: "payoutStatus", header: "Payout Status", value: (e) => e.status },
        { key: "ageDays", header: "Age Days", value: (e) => ageDays(e.createdAt) },
        {
          key: "decision",
          header: "Latest Decision",
          value: (e) => resolutionsByPayout[e.id]?.[0]?.outcome ?? "open",
        },
        {
          key: "resolvedBy",
          header: "Resolved By",
          value: (e) => resolutionsByPayout[e.id]?.[0]?.resolvedBy ?? "—",
        },
      ],
      `trader-disputes-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredCandidates.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "dispute.report_exported",
      target: "trader-disputes",
      severity: "info",
      detail: `Exported ${filteredCandidates.length} cross-tenant trader dispute rows.`,
    });
  };

  const columns: Column<PlatformPayout>[] = useMemo(
    () => [
      {
        key: "reference",
        header: "Reference",
        sortValue: (e) => e.reference,
        cell: (e) => (
          <button
            type="button"
            className="font-mono text-xs text-primary hover:underline"
            onClick={(ev) => {
              ev.stopPropagation();
              navigate("payout-detail", { id: e.id });
            }}
          >
            {e.reference}
          </button>
        ),
      },
      {
        key: "tenant",
        header: "Tenant",
        sortValue: (e) => e.tenantName ?? e.tenantId,
        cell: (e) => (
          <button
            type="button"
            className="text-sm font-medium text-foreground hover:text-primary hover:underline text-start"
            onClick={(ev) => {
              ev.stopPropagation();
              navigate("tenant-detail", { id: e.tenantId });
            }}
          >
            {e.tenantName ?? e.tenantId}
          </button>
        ),
      },
      {
        key: "trader",
        header: "Trader",
        sortValue: (e) => e.traderName,
        cell: (e) => <span className="text-sm text-foreground">{e.traderName}</span>,
      },
      {
        key: "amount",
        header: "Amount",
        numeric: true,
        sortValue: (e) => e.amount,
        cell: (e) => (
          <span className="font-mono text-sm tabular-nums text-foreground">
            {formatCurrency(e.amount, e.currency)}
          </span>
        ),
      },
      {
        key: "status",
        header: "Payout Status",
        sortValue: (e) => e.status,
        cell: (e) => (
          <StatusBadge tone={payoutStatusTone(e.status)}>{e.status}</StatusBadge>
        ),
      },
      {
        key: "ageDays",
        header: "Age",
        numeric: true,
        sortValue: (e) => ageDays(e.createdAt),
        cell: (e) => {
          const days = ageDays(e.createdAt);
          return (
            <span
              className={cn(
                "font-mono text-sm tabular-nums",
                days >= 14 ? "font-semibold text-rose-600 dark:text-rose-400" : "text-foreground",
              )}
            >
              {days}d
            </span>
          );
        },
      },
      {
        key: "adjudication",
        header: "Decision",
        sortValue: (e) => resolutionsByPayout[e.id]?.[0]?.outcome ?? "zzz-open",
        cell: (e) => {
          const list = resolutionsByPayout[e.id] ?? [];
          if (list.length === 0) return <StatusBadge tone="warning">Open</StatusBadge>;
          const latest = list[0];
          return (
            <div className="flex flex-wrap items-center gap-1">
              <StatusBadge tone={outcomeTone(latest.outcome)}>
                {outcomeLabel(latest.outcome)}
              </StatusBadge>
              {list.length > 1 ? (
                <span className="font-mono text-[10px] text-muted-foreground">
                  ({list.length})
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        key: "actions",
        header: "Actions",
        cell: (e) => (
          <div className="flex items-center justify-end gap-1" onClick={(ev) => ev.stopPropagation()}>
            {e.status === "on-hold" ? (
              <Button
                size="sm"
                variant="secondary"
                className="h-7 px-2 text-xs whitespace-nowrap"
                onClick={() => setCasePayoutId(e.id)}
              >
                <Gavel className="me-1 h-3 w-3" /> Hold Case
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs whitespace-nowrap"
              onClick={() => openAdjudication(e)}
            >
              <Scale className="me-1 h-3 w-3" />
              {!canAdjudicate
                ? "Inspect"
                : resolutionsByPayout[e.id]?.length
                  ? "Review"
                  : "Adjudicate"}
            </Button>
          </div>
        ),
      },
    ],
    [resolutionsByPayout, canAdjudicate, navigate],
  );

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  metrics.openCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    metrics.openCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {metrics.openCount > 0
                  ? `${metrics.openCount} open escalated dispute(s)`
                  : "No open trader disputes"}
              </span>
              {!canAdjudicate ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Trader Disputes &amp; Adjudication
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Cross-tenant resolution queue for stale payouts (7d+) escalated past tenant support. Force releases and rejections enforce 2FA verification and sync directly with payout records.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={filteredCandidates.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("payout-operations")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Wallet className="h-3.5 w-3.5" />
              Payout Ops
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* 4-Column Executive KPI Strip */}
        <section
          aria-label="Trader dispute metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Stale In-Flight (7d+)</span>
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.staleCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {disputeCandidates.length} total tracked cases
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter(filter === "open" ? "all" : "open")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              filter === "open" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Open Disputes</span>
              <Scale
                className={cn(
                  "h-4 w-4 shrink-0",
                  metrics.openCount > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.openCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Awaiting platform adjudication
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter(filter === "adjudicated" ? "all" : "adjudicated")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              filter === "adjudicated" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Adjudicated</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.resolvedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Logged with audit rationale
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Open Exposure (Nominal)</span>
              <Wallet className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(metrics.openExposure)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {metrics.currencyCount > 1
                ? `Summed across ${metrics.currencyCount} payout currencies`
                : "Total open disputed payouts"}
            </p>
          </div>
        </section>

        {/* Queue Table */}
        <Card className="border-border/80">
          <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-base">Dispute Adjudication Queue</CardTitle>
              <CardDescription>
                Filter by resolution status or payout lifecycle state.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: `All (${disputeCandidates.length})` },
                  { key: "open", label: `Open (${metrics.openCount})` },
                  { key: "adjudicated", label: `Adjudicated (${metrics.resolvedCount})` },
                  {
                    key: "on-hold",
                    label: `On-Hold (${disputeCandidates.filter((p) => p.status === "on-hold").length})`,
                  },
                  {
                    key: "in-flight",
                    label: `In-Flight (${disputeCandidates.filter((p) => ["pending", "approved", "processing"].includes(p.status)).length})`,
                  },
                ] as const
              ).map((pill) => (
                <Button
                  key={pill.key}
                  size="sm"
                  variant={filter === pill.key ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs whitespace-nowrap"
                  onClick={() => setFilter(pill.key)}
                >
                  {pill.label}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              columns={columns}
              data={filteredCandidates}
              rowKey={(e) => e.id}
              onRowClick={openAdjudication}
              pageSize={20}
              searchableText={(e) =>
                `${e.reference} ${e.traderName} ${e.tenantName ?? e.tenantId} ${e.status} ${resolutionsByPayout[e.id]?.[0]?.outcome ?? "open"}`
              }
              emptyTitle="No dispute candidates"
              emptyDescription="No stale in-flight or previously adjudicated payouts match this filter."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Adjudication Sheet */}
      <Sheet
        open={selectedPayout !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedPayoutId(null);
        }}
      >
        <SheetContent size="xl">
          {selectedPayout ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle>Adjudicate {selectedPayout.reference}</SheetTitle>
                  <DrawerCopyButton
                    value={selectedPayout.reference}
                    label="Copy Ref"
                    toastTitle="Payout reference copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px]"
                  />
                </div>
                <SheetDescription>
                  {selectedPayout.tenantName ?? selectedPayout.tenantId} · {selectedPayout.traderName} ·{" "}
                  {formatCurrency(selectedPayout.amount, selectedPayout.currency)}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4">
                <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Payout status</span>
                    <StatusBadge tone={payoutStatusTone(selectedPayout.status)}>
                      {selectedPayout.status}
                    </StatusBadge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Age</span>
                    <span className="font-mono tabular-nums">
                      {ageDays(selectedPayout.createdAt)} days
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Profit split</span>
                    <span className="font-mono tabular-nums">{selectedPayout.profitSplit}%</span>
                  </div>
                  {selectedPayout.holdReason ? (
                    <div className="border-t pt-1.5">
                      <span className="text-muted-foreground">Hold reason: </span>
                      <span>{selectedPayout.holdReason}</span>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-2 border-t pt-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => {
                        const targetId = selectedPayout.id;
                        setSelectedPayoutId(null);
                        setCasePayoutId(targetId);
                      }}
                    >
                      <Gavel className="me-1 h-3 w-3" /> Evidence Drawer
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => {
                        const id = selectedPayout.id;
                        setSelectedPayoutId(null);
                        navigate("payout-detail", { id });
                      }}
                    >
                      <ExternalLink className="me-1 h-3 w-3" /> Payout Detail
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => {
                        const id = selectedPayout.tenantId;
                        setSelectedPayoutId(null);
                        navigate("tenant-detail", { id });
                      }}
                    >
                      <ExternalLink className="me-1 h-3 w-3" /> Tenant Detail
                    </Button>
                  </div>
                </div>

                {canAdjudicate ? (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="dispute-outcome">Platform adjudication outcome</Label>
                      <Select
                        value={outcome}
                        onValueChange={(v) => setOutcome(v as DisputeOutcome)}
                      >
                        <SelectTrigger id="dispute-outcome">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="uphold-trader">
                            Uphold Trader (Release / Approve)
                          </SelectItem>
                          <SelectItem value="affirm-firm">
                            Affirm Tenant (Hold / Reject)
                          </SelectItem>
                          <SelectItem value="split-adjustment">
                            Split / Fee Recalculation
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {outcome === "uphold-trader" &&
                    (selectedPayout.status === "on-hold" || selectedPayout.status === "pending") ? (
                      <label className="flex items-start gap-2 rounded-md border border-emerald-600/30 bg-emerald-500/10 p-2.5 text-xs text-foreground">
                        <Checkbox
                          checked={syncPayoutStore}
                          onCheckedChange={(v) => setSyncPayoutStore(v === true)}
                          className="mt-0.5"
                        />
                        <span>
                          {selectedPayout.status === "on-hold"
                            ? "Force release the linked compliance hold on "
                            : "Approve pending payout "}
                          <strong className="font-mono">{selectedPayout.reference}</strong>{" "}
                          immediately upon 2FA verification.
                        </span>
                      </label>
                    ) : null}

                    {outcome === "affirm-firm" &&
                    ["pending", "approved", "processing"].includes(selectedPayout.status) ? (
                      <div className="space-y-2 rounded-md border border-amber-600/30 bg-amber-500/10 p-2.5 text-xs">
                        <label className="flex items-start gap-2 text-foreground">
                          <Checkbox
                            checked={syncPayoutStore}
                            onCheckedChange={(v) => setSyncPayoutStore(v === true)}
                            className="mt-0.5"
                          />
                          <span>Update payout status in payout store alongside this decision.</span>
                        </label>
                        {syncPayoutStore ? (
                          <div className="pt-1">
                            <Select
                              value={firmAction}
                              onValueChange={(v) => setFirmAction(v as "hold" | "reject")}
                            >
                              <SelectTrigger className="h-8 bg-background text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="hold">Place on Compliance Hold</SelectItem>
                                {["pending", "approved"].includes(selectedPayout.status) ? (
                                  <SelectItem value="reject">Reject Payout</SelectItem>
                                ) : null}
                              </SelectContent>
                            </Select>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {outcome === "split-adjustment" ? (
                      <div className="space-y-1.5">
                        <Label htmlFor="split-adjustment">
                          Recorded Adjustment Amount ({selectedPayout.currency})
                        </Label>
                        <Input
                          id="split-adjustment"
                          type="number"
                          min={0.01}
                          step={0.01}
                          placeholder="e.g. 425.00"
                          value={splitAdjustmentDraft}
                          onChange={(e) => setSplitAdjustmentDraft(e.target.value)}
                          className="font-mono tabular-nums"
                        />
                      </div>
                    ) : null}

                    <div className="space-y-1.5">
                      <Label htmlFor="dispute-reason">
                        Adjudication rationale (min. 5 chars, audited)
                      </Label>
                      <Textarea
                        id="dispute-reason"
                        rows={3}
                        placeholder="Document trade log verification, KYC match, or split audit finding…"
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                      />
                    </div>
                  </div>
                ) : (
                  <DrawerReadOnlyNotice message="Read-only access: payout approval permission is required to record dispute decisions or mutate payout state." />
                )}

                {/* Decision History */}
                <div className="space-y-2 border-t pt-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <History className="h-3.5 w-3.5" />
                    Decision History ({selectedHistory.length})
                  </div>
                  {selectedHistory.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No adjudication decisions recorded for this payout yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedHistory.map((h) => (
                        <div key={h.id} className="rounded-lg border bg-card p-2.5 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <StatusBadge tone={outcomeTone(h.outcome)}>
                              {outcomeLabel(h.outcome)}
                            </StatusBadge>
                            <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                              {new Date(h.resolvedAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-foreground">{h.note}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                            <span>By {h.resolvedBy}</span>
                            {h.splitAdjustmentUsd ? (
                              <span className="font-mono tabular-nums text-foreground">
                                Adj: {formatCurrency(h.splitAdjustmentUsd, selectedPayout.currency)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedPayoutId(null)}>
                  {canAdjudicate ? "Cancel" : "Close"}
                </Button>
                {canAdjudicate ? (
                  <Button
                    size="sm"
                    disabled={disputeReason.trim().length < 5}
                    onClick={handleSubmitDecision}
                  >
                    {requiresSensitiveConfirm ? "Verify 2FA & Record" : "Record Decision"}
                  </Button>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <SensitiveActionDialog
        open={sensitiveOpen}
        onOpenChange={setSensitiveOpen}
        actionKey={
          outcome === "uphold-trader"
            ? "dispute.force_release"
            : firmAction === "reject"
              ? "dispute.force_reject"
              : "dispute.force_hold"
        }
        title={
          selectedPayout
            ? `${outcomeLabel(outcome)} — ${selectedPayout.reference}`
            : "Confirm Dispute Adjudication"
        }
        consequence={
          outcome === "uphold-trader"
            ? `Releases/approves ${selectedPayout?.reference ?? "payout"} and records the trader-upheld adjudication decision.`
            : firmAction === "reject"
              ? `Rejects ${selectedPayout?.reference ?? "payout"} and records the tenant-affirmed adjudication decision.`
              : `Places ${selectedPayout?.reference ?? "payout"} on compliance hold and records the tenant-affirmed decision.`
        }
        blastRadius={
          selectedPayout
            ? [
                `Target payout: ${selectedPayout.reference} (${formatCurrency(selectedPayout.amount, selectedPayout.currency)})`,
                `Current status: ${selectedPayout.status}`,
                `Rationale: ${disputeReason.trim()}`,
              ]
            : undefined
        }
        tenantId={selectedPayout?.tenantId}
        requireReason
        beforeState={
          selectedPayout ? { status: selectedPayout.status, amount: selectedPayout.amount } : undefined
        }
        afterState={{
          outcome,
          status:
            outcome === "uphold-trader"
              ? selectedPayout?.status === "on-hold"
                ? "pending"
                : "approved"
              : firmAction === "reject"
                ? "rejected"
                : "on-hold",
        }}
        onExecute={(reason) => executeResolution(reason)}
      />

      <ComplianceHoldCaseDrawer
        payoutId={casePayoutId}
        open={casePayoutId !== null}
        onOpenChange={(open) => {
          if (!open) setCasePayoutId(null);
        }}
        actorName={user.name}
        readOnly={!canAdjudicate}
      />
    </Page>
  );
}
