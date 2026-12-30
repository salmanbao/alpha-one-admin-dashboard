"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarPlus,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  Flame,
  Gavel,
  Lock,
  MessageSquarePlus,
  MoreHorizontal,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  Wallet,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { emitLifecycle } from "@pfaas/lifecycle";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  getTenantBreaches,
  getTenantChallenges,
  getTenantKyc,
} from "@/lib/platform/mock-data";
import { exportToCsv } from "@/lib/platform/export-utils";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { markFunded, useChallengeFundingMap } from "@/modules/challenges/challenge-funding-store";
import {
  addChallengeNote,
  bulkExtendChallenges,
  effectiveChallenge,
  extendChallengeDays,
  forceFailChallenge,
  useChallengeOverrideVersion,
} from "@/modules/challenges/challenge-override-store";
import { usePublishedChallengeTemplates } from "@/modules/challenges/challenge-templates-store";
import {
  buildChallengesOverviewCsvRows,
  buildEnrichedChallenges,
  computeChallengeOverviewMetrics,
  computeProgramBreakdown,
  filterAndSortChallenges,
  validateChallengePayoutInput,
  validateExtendChallengeInput,
  validateForceFailInput,
  validateMarkFundedInput,
  type ChallengeEffectiveStatus,
  type ChallengeOverviewStatusFilter,
  type ChallengePhaseFilter,
  type ChallengeSortKey,
  type ChallengeWatchlistFilter,
  type EnrichedChallenge,
} from "@/modules/challenges/challenges-overview-logic";

function statusTone(
  s: ChallengeEffectiveStatus,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (s) {
    case "funded":
      return "success";
    case "passed":
      return "warning";
    case "failed":
      return "danger";
    case "in-progress":
      return "info";
    default:
      return "muted";
  }
}

function statusLabel(s: ChallengeEffectiveStatus): string {
  switch (s) {
    case "in-progress":
      return "In Progress";
    case "passed":
      return "Awaiting Funding";
    case "funded":
      return "Funded";
    case "failed":
      return "Failed";
  }
}

function formatPhase(phase: string): string {
  return phase.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ChallengesOverviewPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const tid = runtime.tenant?.id ?? tenant?.id ?? "tenant-alpha";
  const currency = runtime.tenant?.currency ?? tenant?.currency ?? "USD";
  const actor = user?.name ?? "Prop firm admin";

  const canCreate = hasPermission(user, "challenge.create");
  const canUpdate = hasPermission(user, "challenge.update");
  const canIssuePayout = hasPermission(user, "payout.approve");
  const canExport = hasPermission(user, "trader.export") || canUpdate;
  const canManageCheckout = hasPermission(user, "settings.manage") || canUpdate;

  const overrideVersion = useChallengeOverrideVersion();
  const fundingMap = useChallengeFundingMap();
  const publishedTemplates = usePublishedChallengeTemplates();

  const rawChallenges = React.useMemo(
    () => getTenantChallenges(tid).map(effectiveChallenge),
    [tid, overrideVersion],
  );
  const breaches = React.useMemo(() => getTenantBreaches(tid), [tid]);
  const kycRecords = React.useMemo(() => getTenantKyc(tid), [tid]);

  const enrichedChallenges = React.useMemo(
    () =>
      buildEnrichedChallenges({
        challenges: rawChallenges,
        fundingMap,
        breaches,
        kycRecords,
      }),
    [rawChallenges, fundingMap, breaches, kycRecords],
  );

  const metrics = React.useMemo(
    () => computeChallengeOverviewMetrics(enrichedChallenges),
    [enrichedChallenges],
  );
  const programBreakdown = React.useMemo(
    () => computeProgramBreakdown(enrichedChallenges),
    [enrichedChallenges],
  );

  // Filters & Sorting
  const [statusFilter, setStatusFilter] = React.useState<ChallengeOverviewStatusFilter>("all");
  const [phaseFilter, setPhaseFilter] = React.useState<ChallengePhaseFilter>("all");
  const [watchlistFilter, setWatchlistFilter] = React.useState<ChallengeWatchlistFilter>("all");
  const [sortKey, setSortKey] = React.useState<ChallengeSortKey>("progress_desc");
  const [searchQuery, setSearchQuery] = React.useState("");

  const visibleChallenges = React.useMemo(
    () =>
      filterAndSortChallenges(enrichedChallenges, {
        status: statusFilter,
        phase: phaseFilter,
        watchlist: watchlistFilter,
        query: searchQuery,
        sort: sortKey,
      }),
    [enrichedChallenges, statusFilter, phaseFilter, watchlistFilter, searchQuery, sortKey],
  );

  const visibleIds = React.useMemo(
    () => visibleChallenges.map((c) => c.id),
    [visibleChallenges],
  );
  const selection = useRowSelection("challenges-overview", visibleIds);

  // Dialog states
  const [extendTarget, setExtendTarget] = React.useState<EnrichedChallenge | null>(null);
  const [extendDays, setExtendDays] = React.useState<"7" | "14" | "30">("7");
  const [extendReason, setExtendReason] = React.useState("Holiday / platform buffer extension");

  const [fundTarget, setFundTarget] = React.useState<EnrichedChallenge | null>(null);
  const [fundPayoutRef, setFundPayoutRef] = React.useState("");
  const [fundOverrideKyc, setFundOverrideKyc] = React.useState(false);

  const [noteTarget, setNoteTarget] = React.useState<EnrichedChallenge | null>(null);
  const [noteBody, setNoteBody] = React.useState("");
  const [notePinned, setNotePinned] = React.useState(false);

  const [payoutTarget, setPayoutTarget] = React.useState<EnrichedChallenge | null>(null);
  const [payoutAmount, setPayoutAmount] = React.useState("1000");
  const [payoutSplitPct, setPayoutSplitPct] = React.useState("80");
  const [payoutMethod, setPayoutMethod] = React.useState("Bank Transfer");
  const [payoutNote, setPayoutNote] = React.useState("");

  const [failTarget, setFailTarget] = React.useState<EnrichedChallenge | null>(null);
  const [failReason, setFailReason] = React.useState("");
  const [failCode, setFailCode] = React.useState("");
  const [failError, setFailError] = React.useState<string | null>(null);

  const awaitingFundingQueue = React.useMemo(
    () => enrichedChallenges.filter((c) => c.awaitingFunding),
    [enrichedChallenges],
  );
  const riskWatchlistQueue = React.useMemo(
    () => enrichedChallenges.filter((c) => c.expiringSoon || c.openBreachCount > 0),
    [enrichedChallenges],
  );

  const closeFail = () => {
    setFailTarget(null);
    setFailReason("");
    setFailCode("");
    setFailError(null);
  };

  const handleConfirmExtend = () => {
    if (!extendTarget || !canUpdate) return;
    const daysNum = Number(extendDays);
    const err = validateExtendChallengeInput({ days: daysNum, reason: extendReason });
    if (err) {
      toast({ title: "Extension blocked", description: err, variant: "destructive" });
      return;
    }
    extendChallengeDays(extendTarget, daysNum, actor);
    addChallengeNote(extendTarget, `Extended +${daysNum}d: ${extendReason.trim()}`, false, actor);
    toast({
      title: `Extended ${extendTarget.traderName} (+${daysNum}d)`,
      description: `New deadline: ${extendTarget.daysLeft + daysNum} days remaining.`,
    });
    setExtendTarget(null);
  };

  const handleOpenFundDialog = (ch: EnrichedChallenge) => {
    setFundTarget(ch);
    setFundPayoutRef(`FND-${Date.now().toString().slice(-5)}`);
    setFundOverrideKyc(false);
  };

  const handleConfirmFund = () => {
    if (!fundTarget || !canUpdate) return;
    const err = validateMarkFundedInput({
      challenge: fundTarget,
      payoutRef: fundPayoutRef,
      overrideKyc: fundOverrideKyc,
    });
    if (err) {
      toast({ title: "Funding blocked by guard", description: err, variant: "destructive" });
      return;
    }
    markFunded(fundTarget.id, {
      payoutRef: fundPayoutRef.trim(),
      traderName: fundTarget.traderName,
      accountSize: fundTarget.accountSize,
    });
    toast({
      title: `Funded account initiated (${fundTarget.traderName})`,
      description: `${fundPayoutRef.trim()} dispatched to provisioning queue.`,
    });
    setFundTarget(null);
  };

  const handleConfirmNote = () => {
    if (!noteTarget || !canUpdate || !noteBody.trim()) return;
    addChallengeNote(noteTarget, noteBody, notePinned, actor);
    toast({
      title: "Operator note added",
      description: `Saved note on ${noteTarget.traderName}${notePinned ? " (pinned)" : ""}.`,
    });
    setNoteBody("");
    setNotePinned(false);
    setNoteTarget(null);
  };

  const handleOpenPayout = (ch: EnrichedChallenge) => {
    setPayoutTarget(ch);
    setPayoutAmount(String(Math.max(100, ch.currentProfit || 1000)));
    setPayoutSplitPct("80");
    setPayoutNote("");
  };

  const payoutPreview = React.useMemo(
    () =>
      payoutTarget
        ? validateChallengePayoutInput({
            challenge: payoutTarget,
            amountUsd: Number(payoutAmount) || 0,
            profitSplitPct: Number(payoutSplitPct) || 80,
          })
        : { traderShareUsd: 0, firmShareUsd: 0, error: null },
    [payoutTarget, payoutAmount, payoutSplitPct],
  );

  const handleConfirmPayout = () => {
    if (!payoutTarget || !canIssuePayout) return;
    if (payoutPreview.error) {
      toast({ title: "Payout blocked", description: payoutPreview.error, variant: "destructive" });
      return;
    }
    const amt = Number(payoutAmount) || 0;
    const ref = `WD-${Date.now().toString().slice(-5)}`;
    emitLifecycle({
      entity: { kind: "payout", id: ref },
      name: "payout.requested",
      actor: "prop-admin",
      key: `${payoutTarget.id}:payout:${ref}`,
      payload: {
        reference: ref,
        traderId: payoutTarget.traderId,
        traderName: payoutTarget.traderName,
        amount: payoutPreview.traderShareUsd,
        grossProfit: amt,
        currency,
        method: payoutMethod.toLowerCase().replace(/\s+/g, "-"),
        note: payoutNote.trim() || undefined,
      },
    });
    recordAudit({
      action: "Issued challenge payout",
      entity: "payout",
      entityId: ref,
      module: "challenges",
      summary: `${payoutTarget.traderName} — gross ${formatCurrency(amt, currency)}, trader ${formatCurrency(payoutPreview.traderShareUsd, currency)} (${payoutSplitPct}%) via ${payoutMethod}`,
      severity: "info",
    });
    toast({
      title: "Payout queued",
      description: `${ref} for ${payoutTarget.traderName} (${formatCurrency(payoutPreview.traderShareUsd, currency)}) added to intake queue.`,
    });
    setPayoutTarget(null);
  };

  const handleConfirmForceFail = () => {
    if (!failTarget || !canUpdate) return;
    const err = validateForceFailInput({ reason: failReason, mfaCode: failCode });
    if (err) {
      setFailError(err);
      return;
    }
    setFailError(null);
    const overrideId = `ovr-${Date.now().toString(36).slice(-6)}`;
    forceFailChallenge(failTarget, failReason, overrideId, actor);
    toast({
      title: "EVL-20 override recorded",
      description: `Force-fail applied to ${failTarget.traderName} (audit ${overrideId}).`,
    });
    closeFail();
  };

  const handleBulkExtend = (days: number) => {
    if (!canUpdate) return;
    const targets = visibleChallenges.filter(
      (c) => selection.isSelected(c.id) && c.effectiveStatus === "in-progress",
    );
    if (targets.length === 0) {
      toast({
        title: "No active challenges selected",
        description: "Bulk extensions apply only to In Progress evaluations.",
        variant: "destructive",
      });
      return;
    }
    const count = bulkExtendChallenges(targets, days, actor);
    selection.clear();
    toast({
      title: `Extended ${count} evaluation(s) by +${days}d`,
      description: "Audit log entry recorded.",
    });
  };

  const handleExportCsv = (onlySelected = false) => {
    if (!canExport) return;
    const targetRows = onlySelected
      ? visibleChallenges.filter((c) => selection.isSelected(c.id))
      : visibleChallenges;
    const csvRows = buildChallengesOverviewCsvRows(targetRows);
    exportToCsv(`challenges-overview-${Date.now()}`, csvRows);
    recordAudit({
      action: "Exported challenges overview CSV",
      entity: "challenge",
      module: "challenges",
      summary: `Exported ${csvRows.length} challenge record(s)`,
      severity: "info",
    });
    toast({
      title: "Challenges exported",
      description: `${csvRows.length} row(s) exported.`,
    });
  };

  const quickNavLinks = [
    { id: "scaling-plan", label: "Scaling Plan" },
    { id: "profit-split-tiers", label: "Profit-Split Tiers" },
    { id: "challenge-commercial-policy", label: "Commercial Policy" },
    { id: "program-models-builder", label: "Program Models" },
    { id: "provisioning-queue", label: "Provisioning Queue" },
    { id: "commercial-fulfillment", label: "Reset Fulfillment" },
    { id: "purchase-history", label: "Purchase History" },
    { id: "competitions", label: "Competitions" },
    { id: "competitive-analysis", label: "Competitive Analysis" },
    ...(canManageCheckout
      ? [
          { id: "checkout-providers", label: "Payment Methods" },
          { id: "checkout", label: "Checkout Preview" },
        ]
      : []),
  ];

  const funnelStages = [
    { label: "Total Started", count: metrics.totalCount, capital: metrics.activeCapitalUsd + metrics.awaitingFundingCapitalUsd + metrics.fundedCapitalUsd, pct: 100 },
    { label: "Active In-Progress", count: metrics.activeCount, capital: metrics.activeCapitalUsd, pct: metrics.totalCount ? Math.round((metrics.activeCount / metrics.totalCount) * 100) : 0 },
    { label: "Awaiting Funding (Passed)", count: metrics.passedAwaitingFundingCount, capital: metrics.awaitingFundingCapitalUsd, pct: metrics.totalCount ? Math.round((metrics.passedAwaitingFundingCount / metrics.totalCount) * 100) : 0 },
    { label: "Funded Live", count: metrics.fundedCount, capital: metrics.fundedCapitalUsd, pct: metrics.totalCount ? Math.round((metrics.fundedCount / metrics.totalCount) * 100) : 0 },
    { label: "Failed / Breached", count: metrics.failedCount, capital: 0, pct: metrics.totalCount ? Math.round((metrics.failedCount / metrics.totalCount) * 100) : 0 },
  ];

  return (
    <Page>
      <PageHeader
        title="Challenges Overview & Evaluation Command Center"
        description="End-to-end evaluation funnel, pass-rate & program economics, KYC/breach-guarded funding promotions, near-pass watchlists, EVL-20 overrides, and bulk operations."
        icon={Target}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <Button size="sm" variant="outline" onClick={() => handleExportCsv(false)} className="gap-1.5">
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
            )}
            {canCreate && (
              <Button size="sm" onClick={() => navigate("challenge-wizard")} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" /> New Challenge
              </Button>
            )}
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canCreate && !canUpdate && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/70 p-3.5 text-sm dark:bg-amber-950/20">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Read-only challenges access
              </p>
              <p className="text-xs text-muted-foreground">
                Your role lacks <code className="font-mono">challenge.create</code> / <code className="font-mono">challenge.update</code> permissions. Promotions, deadline extensions, notes, and overrides are disabled.
              </p>
            </div>
          </div>
        )}

        {/* 6-Card Executive KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <MetricCard
            label="Active Evaluations"
            value={metrics.activeCount}
            deltaLabel={`${formatCurrency(metrics.activeCapitalUsd, currency)} AUM`}
            tone="info"
            icon={TrendingUp}
            onClick={() => navigate("challenges-active")}
          />
          <MetricCard
            label="Awaiting Funding"
            value={metrics.passedAwaitingFundingCount}
            deltaLabel={`${formatCurrency(metrics.awaitingFundingCapitalUsd, currency)} ready`}
            tone={metrics.passedAwaitingFundingCount > 0 ? "warning" : "default"}
            icon={Trophy}
            onClick={() => navigate("challenges-passed")}
          />
          <MetricCard
            label="Funded Traders"
            value={metrics.fundedCount}
            deltaLabel={`${formatCurrency(metrics.fundedCapitalUsd, currency)} live`}
            tone="positive"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Failed Evaluations"
            value={metrics.failedCount}
            deltaLabel={`Pass rate: ${metrics.passRatePct}%`}
            tone={metrics.failedCount > 0 ? "negative" : "default"}
            icon={TrendingDown}
            onClick={() => navigate("challenges-failed")}
          />
          <MetricCard
            label="Near-Pass (≥80%)"
            value={metrics.nearPassCount}
            deltaLabel={`Avg progress: ${metrics.avgProgressPct}%`}
            tone="info"
            icon={Flame}
          />
          <MetricCard
            label="Expiring / Breaches"
            value={metrics.expiringSoonCount + metrics.openBreachChallengeCount}
            deltaLabel={`${metrics.expiringSoonCount} ≤3d · ${metrics.openBreachChallengeCount} breached`}
            tone={
              metrics.expiringSoonCount + metrics.openBreachChallengeCount > 0
                ? "negative"
                : "positive"
            }
            icon={AlertTriangle}
          />
        </div>

        {/* Programs & Operations Quick-Nav Strip */}
        <div
          className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/30 px-3 py-2"
          role="group"
          aria-label="Challenge programs and operations"
        >
          <span className="me-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Programs &amp; Policy:
          </span>
          {quickNavLinks.map((link) => (
            <Button
              key={link.id}
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-xs whitespace-nowrap"
              onClick={() => navigate(link.id)}
            >
              {link.label}
              <ExternalLink className="h-2.5 w-2.5 text-muted-foreground" />
            </Button>
          ))}
        </div>

        <Tabs defaultValue="ledger" className="space-y-4">
          <TabsList>
            <TabsTrigger value="ledger">Evaluations Ledger ({enrichedChallenges.length})</TabsTrigger>
            <TabsTrigger value="funnel">Funnel &amp; Program Economics</TabsTrigger>
            <TabsTrigger value="watchlist">
              Funding &amp; Risk Watchlist ({awaitingFundingQueue.length + riskWatchlistQueue.length})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: EVALUATIONS LEDGER */}
          <TabsContent value="ledger" className="space-y-3">
            {selection.count > 0 && (
              <BulkActionsBar
                count={selection.count}
                total={visibleChallenges.length}
                onClear={selection.clear}
              >
                {canUpdate && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => handleBulkExtend(7)}>
                      <CalendarPlus className="me-1.5 h-3.5 w-3.5" /> Extend +7d
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handleBulkExtend(14)}>
                      <CalendarPlus className="me-1.5 h-3.5 w-3.5" /> Extend +14d
                    </Button>
                  </>
                )}
                {canExport && (
                  <Button size="sm" variant="outline" onClick={() => handleExportCsv(true)}>
                    <Download className="me-1.5 h-3.5 w-3.5" /> Export Selected
                  </Button>
                )}
              </BulkActionsBar>
            )}

            <Card>
              <CardHeader className="space-y-3 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["all", `All (${metrics.totalCount})`],
                        ["in-progress", `In Progress (${metrics.activeCount})`],
                        ["passed", `Awaiting Funding (${metrics.passedAwaitingFundingCount})`],
                        ["funded", `Funded (${metrics.fundedCount})`],
                        ["failed", `Failed (${metrics.failedCount})`],
                      ] as const
                    ).map(([id, label]) => (
                      <Button
                        key={id}
                        size="sm"
                        variant={statusFilter === id ? "default" : "outline"}
                        className="h-7 text-xs"
                        onClick={() => setStatusFilter(id)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                  <div className="relative w-56">
                    <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search trader, ID, plan…"
                      aria-label="Search challenges"
                      className="h-8 ps-8 text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={phaseFilter}
                    onValueChange={(v) => setPhaseFilter(v as ChallengePhaseFilter)}
                  >
                    <SelectTrigger className="h-8 w-36 text-xs">
                      <SelectValue placeholder="Phase" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Phases</SelectItem>
                      <SelectItem value="phase-1">Phase 1</SelectItem>
                      <SelectItem value="phase-2">Phase 2</SelectItem>
                      <SelectItem value="funded">Funded</SelectItem>
                      <SelectItem value="failed">Failed</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={watchlistFilter}
                    onValueChange={(v) => setWatchlistFilter(v as ChallengeWatchlistFilter)}
                  >
                    <SelectTrigger className="h-8 w-44 text-xs">
                      <SelectValue placeholder="Watchlist" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Evaluations</SelectItem>
                      <SelectItem value="near_pass">Near-Pass (≥80%)</SelectItem>
                      <SelectItem value="expiring">Expiring Soon (≤3d)</SelectItem>
                      <SelectItem value="awaiting_funding">Awaiting Funding</SelectItem>
                      <SelectItem value="open_breach">Has Open Breach</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={sortKey}
                    onValueChange={(v) => setSortKey(v as ChallengeSortKey)}
                  >
                    <SelectTrigger className="h-8 w-44 text-xs">
                      <SelectValue placeholder="Sort" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="progress_desc">Highest Progress</SelectItem>
                      <SelectItem value="days_asc">Fewest Days Left</SelectItem>
                      <SelectItem value="capital_desc">Largest Account Size</SelectItem>
                      <SelectItem value="profit_desc">Highest Current P&amp;L</SelectItem>
                      <SelectItem value="newest">Newest First</SelectItem>
                    </SelectContent>
                  </Select>
                  <span className="ms-auto text-[11px] text-muted-foreground tabular-nums">
                    {visibleChallenges.length} shown
                  </span>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] text-start text-xs">
                    <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="w-10 px-3 py-2.5">
                          <Checkbox
                            aria-label="Select all visible challenges"
                            checked={selection.isAllSelected(visibleIds)}
                            onCheckedChange={() => selection.toggleAll(visibleIds)}
                          />
                        </th>
                        <th className="px-3 py-2.5 text-start">Trader &amp; Signals</th>
                        <th className="px-3 py-2.5 text-start">Program &amp; Phase</th>
                        <th className="px-3 py-2.5 text-end">Account Size</th>
                        <th className="px-3 py-2.5 text-start">Profit / Target</th>
                        <th className="px-3 py-2.5 text-end">DD Limits</th>
                        <th className="px-3 py-2.5 text-end">Days</th>
                        <th className="px-3 py-2.5 text-start">Status</th>
                        <th className="w-12 px-3 py-2.5 text-end" />
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {visibleChallenges.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                            No challenges match the current filters.
                          </td>
                        </tr>
                      ) : (
                        visibleChallenges.map((c) => (
                          <tr
                            key={c.id}
                            onClick={() => openPanel("challenge-edit", { id: c.id })}
                            className="cursor-pointer hover:bg-muted/20"
                          >
                            <td
                              className="px-3 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Checkbox
                                aria-label={`Select ${c.traderName}`}
                                checked={selection.isSelected(c.id)}
                                onCheckedChange={() => selection.toggle(c.id)}
                              />
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-semibold text-foreground">{c.traderName}</div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                <Badge
                                  variant={c.kycApproved ? "outline" : "secondary"}
                                  className="text-[10px]"
                                >
                                  KYC: {c.kycApproved ? "Verified" : c.kycStatus}
                                </Badge>
                                {c.openBreachCount > 0 && (
                                  <Badge variant="destructive" className="text-[10px]">
                                    {c.openBreachCount} open breach
                                  </Badge>
                                )}
                                {c.nearPass && (
                                  <Badge variant="secondary" className="text-[10px] text-emerald-700">
                                    Near Pass
                                  </Badge>
                                )}
                                {c.operatorNotes.length > 0 && (
                                  <Badge variant="outline" className="text-[10px]">
                                    {c.operatorNotes.length} note(s)
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-medium">{c.name}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {formatPhase(c.phase)} · <span className="font-mono">{c.id}</span>
                              </div>
                            </td>
                            <td className="px-3 py-3 text-end font-mono font-semibold tabular-nums">
                              {formatCurrency(c.accountSize, currency)}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex items-center gap-2">
                                <Progress value={Math.min(100, c.progressPct)} className="h-1.5 w-20" />
                                <span className="font-mono text-[11px] font-semibold tabular-nums">
                                  {c.progressPct}%
                                </span>
                              </div>
                              <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                                {formatCurrency(c.currentProfit, currency)} / {formatCurrency(c.profitTarget, currency)}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-end font-mono text-[10.5px] text-muted-foreground tabular-nums">
                              <div>D: {formatCurrency(c.dailyDrawdown, currency)}</div>
                              <div>M: {formatCurrency(c.maxDrawdown, currency)}</div>
                            </td>
                            <td className="px-3 py-3 text-end font-mono tabular-nums">
                              <span
                                className={
                                  c.expiringSoon
                                    ? "font-bold text-destructive"
                                    : "text-foreground"
                                }
                              >
                                {c.daysLeft}d
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              <StatusBadge tone={statusTone(c.effectiveStatus)}>
                                {statusLabel(c.effectiveStatus)}
                              </StatusBadge>
                              {c.payoutRef && (
                                <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                                  {c.payoutRef}
                                </div>
                              )}
                            </td>
                            <td
                              className="px-3 py-3 text-end"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Row actions">
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48 text-xs">
                                  <DropdownMenuItem onClick={() => openPanel("challenge-edit", { id: c.id })}>
                                    <Target className="me-2 h-3.5 w-3.5" /> {canUpdate ? "Edit Challenge" : "Inspect Challenge"}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => openViewInNewTab("challenge-edit", { id: c.id })}>
                                    <ArrowUpRight className="me-2 h-3.5 w-3.5" /> Open in New Tab
                                  </DropdownMenuItem>
                                  {canUpdate && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() => {
                                          setExtendDays("7");
                                          setExtendReason("Holiday / platform buffer extension");
                                          setExtendTarget(c);
                                        }}
                                      >
                                        <CalendarPlus className="me-2 h-3.5 w-3.5" /> Extend Time
                                      </DropdownMenuItem>
                                      <DropdownMenuItem onClick={() => { setNoteBody(""); setNotePinned(false); setNoteTarget(c); }}>
                                        <MessageSquarePlus className="me-2 h-3.5 w-3.5" /> Add Note
                                      </DropdownMenuItem>
                                      {c.awaitingFunding && (
                                        <DropdownMenuItem onClick={() => handleOpenFundDialog(c)}>
                                          <ShieldCheck className="me-2 h-3.5 w-3.5" /> Mark as Funded
                                        </DropdownMenuItem>
                                      )}
                                    </>
                                  )}
                                  {canIssuePayout && (c.effectiveStatus === "passed" || c.effectiveStatus === "funded") && (
                                    <DropdownMenuItem onClick={() => handleOpenPayout(c)}>
                                      <CreditCard className="me-2 h-3.5 w-3.5" /> Issue Payout
                                    </DropdownMenuItem>
                                  )}
                                  {canUpdate && c.effectiveStatus !== "failed" && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        className="text-destructive focus:text-destructive"
                                        onClick={() => setFailTarget(c)}
                                      >
                                        <Gavel className="me-2 h-3.5 w-3.5" /> Force Fail (EVL-20)
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: FUNNEL & PROGRAM ECONOMICS */}
          <TabsContent value="funnel" className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Evaluation Conversion Funnel</CardTitle>
                <CardDescription>
                  Cohort flow from initial evaluation start through funded promotion or breach ({metrics.passRatePct}% decided pass rate).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {funnelStages.map((stage) => (
                  <div key={stage.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{stage.label}</span>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        <strong className="text-foreground">{stage.count}</strong> ({stage.pct}%)
                        {stage.capital > 0 ? ` · ${formatCurrency(stage.capital, currency)}` : ""}
                      </span>
                    </div>
                    <Progress value={stage.pct} className="h-2" />
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Program Performance Breakdown</CardTitle>
                <CardDescription>
                  Capital exposure, pass rates, average progress, and near-pass pipeline by challenge program.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 text-start">Program</th>
                        <th className="px-3 py-2.5 text-end">Total</th>
                        <th className="px-3 py-2.5 text-end">Active</th>
                        <th className="px-3 py-2.5 text-end">Passed / Funded</th>
                        <th className="px-3 py-2.5 text-end">Failed</th>
                        <th className="px-3 py-2.5 text-end">Pass Rate</th>
                        <th className="px-3 py-2.5 text-end">Avg Prog</th>
                        <th className="px-3 py-2.5 text-end">Near Pass</th>
                        <th className="px-4 py-2.5 text-end">Total Capital</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {programBreakdown.map((p) => (
                        <tr key={p.programName}>
                          <td className="px-4 py-3 font-semibold">{p.programName}</td>
                          <td className="px-3 py-3 text-end font-mono">{p.total}</td>
                          <td className="px-3 py-3 text-end font-mono">{p.active}</td>
                          <td className="px-3 py-3 text-end font-mono text-emerald-700">{p.passedOrFunded}</td>
                          <td className="px-3 py-3 text-end font-mono text-destructive">{p.failed}</td>
                          <td className="px-3 py-3 text-end font-mono font-semibold">{p.passRatePct}%</td>
                          <td className="px-3 py-3 text-end font-mono">{p.avgProgressPct}%</td>
                          <td className="px-3 py-3 text-end font-mono">{p.nearPassCount}</td>
                          <td className="px-4 py-3 text-end font-mono font-semibold">
                            {formatCurrency(p.totalCapitalUsd, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Published Challenge Templates ({publishedTemplates.length})</CardTitle>
                  <CardDescription>
                    Live product blueprints synced with the Trader Portal catalog.
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => navigate("challenge-types")}>
                    Manage Types
                  </Button>
                  {canCreate && (
                    <Button size="sm" onClick={() => navigate("challenge-wizard")}>
                      Launch Wizard
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {publishedTemplates.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No custom templates published yet. Create one in the Challenge Wizard to push directly to the Trader Portal catalog.
                  </p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {publishedTemplates.map((tpl) => (
                      <div key={tpl.id} className="rounded-lg border p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm">{tpl.name}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {tpl.type}
                          </Badge>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {tpl.drawdownModel} · {tpl.fundedStage.profitSplitPct}% split · {tpl.sizes.length} size tier(s)
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: FUNDING & RISK WATCHLIST */}
          <TabsContent value="watchlist" className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Trophy className="h-4 w-4 text-emerald-600" /> Ready to Fund Queue ({awaitingFundingQueue.length})
                </CardTitle>
                <CardDescription>
                  Passed evaluations awaiting KYC/breach verification and funded account provisioning.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {awaitingFundingQueue.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    All passed evaluations have been promoted.
                  </p>
                ) : (
                  awaitingFundingQueue.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs">
                      <div className="space-y-1">
                        <div className="font-semibold text-sm">{c.traderName}</div>
                        <div className="text-muted-foreground">
                          {c.name} · {formatCurrency(c.accountSize, currency)} · Profit {formatCurrency(c.currentProfit, currency)}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Badge variant={c.kycApproved ? "outline" : "secondary"} className="text-[10px]">
                            KYC: {c.kycApproved ? "Verified" : c.kycStatus}
                          </Badge>
                          {c.openBreachCount > 0 ? (
                            <Badge variant="destructive" className="text-[10px]">
                              {c.openBreachCount} open breach(es)
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-emerald-500/40 text-[10px] text-emerald-700">
                              Risk Clean
                            </Badge>
                          )}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        disabled={!canUpdate}
                        onClick={() => handleOpenFundDialog(c)}
                      >
                        <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Fund
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="h-4 w-4 text-amber-600" /> Expiring &amp; Breach Watchlist ({riskWatchlistQueue.length})
                </CardTitle>
                <CardDescription>
                  Active evaluations with ≤3 days left or traders carrying unresolved risk breaches.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {riskWatchlistQueue.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No expiring evaluations or open breach flags.
                  </p>
                ) : (
                  riskWatchlistQueue.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs">
                      <div className="space-y-1">
                        <div className="font-semibold text-sm">{c.traderName}</div>
                        <div className="text-muted-foreground">
                          {c.name} · {c.progressPct}% progress ·{" "}
                          <span className={c.expiringSoon ? "font-bold text-destructive" : ""}>
                            {c.daysLeft}d left
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {c.expiringSoon && (
                            <Badge variant="secondary" className="text-[10px]">
                              <Clock className="me-1 h-2.5 w-2.5" /> Expiring Soon
                            </Badge>
                          )}
                          {c.openBreachCount > 0 && (
                            <Badge variant="destructive" className="text-[10px]">
                              {c.openBreachRules[0]}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!canUpdate}
                          onClick={() => {
                            setExtendDays("7");
                            setExtendReason("Expiring evaluation buffer");
                            setExtendTarget(c);
                          }}
                        >
                          <CalendarPlus className="me-1 h-3.5 w-3.5" /> Extend
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!canUpdate}
                          onClick={() => {
                            setNoteBody("");
                            setNotePinned(true);
                            setNoteTarget(c);
                          }}
                        >
                          <MessageSquarePlus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* EXTEND TIME DIALOG */}
      <Dialog open={Boolean(extendTarget)} onOpenChange={(o) => !o && setExtendTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Extend Challenge Deadline · {extendTarget?.traderName}</DialogTitle>
            <DialogDescription>
              Adds calendar days to {extendTarget?.name} ({extendTarget?.daysLeft}d currently remaining).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label>Extension Duration</Label>
              <Select value={extendDays} onValueChange={(v) => setExtendDays(v as "7" | "14" | "30")}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">+7 calendar days</SelectItem>
                  <SelectItem value="14">+14 calendar days</SelectItem>
                  <SelectItem value="30">+30 calendar days</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ext-reason">Audit Reason *</Label>
              <Textarea
                id="ext-reason"
                rows={2}
                value={extendReason}
                onChange={(e) => setExtendReason(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExtendTarget(null)}>Cancel</Button>
            <Button disabled={!canUpdate} onClick={handleConfirmExtend}>Extend +{extendDays}d</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MARK AS FUNDED DIALOG */}
      <Dialog open={Boolean(fundTarget)} onOpenChange={(o) => !o && setFundTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Promote to Funded · {fundTarget?.traderName}</DialogTitle>
            <DialogDescription>
              Publishes <code className="font-mono">challenge.funded</code> and starts live account provisioning on the Trader Portal.
            </DialogDescription>
          </DialogHeader>
          {fundTarget && (
            <div className="space-y-3 text-xs">
              <div className="grid gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2">
                <div>
                  <p className="text-muted-foreground">Account Size</p>
                  <p className="font-mono font-semibold">{formatCurrency(fundTarget.accountSize, currency)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">KYC Status</p>
                  <Badge variant={fundTarget.kycApproved ? "outline" : "destructive"} className="text-[10px]">
                    {fundTarget.kycApproved ? "Verified" : fundTarget.kycStatus}
                  </Badge>
                </div>
                <div>
                  <p className="text-muted-foreground">Open Risk Breaches</p>
                  <p className={`font-mono font-semibold ${fundTarget.openBreachCount > 0 ? "text-destructive" : "text-emerald-700"}`}>
                    {fundTarget.openBreachCount}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Evaluation Profit</p>
                  <p className="font-mono font-semibold">{formatCurrency(fundTarget.currentProfit, currency)}</p>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fund-ref">Funding Reference ID *</Label>
                <Input
                  id="fund-ref"
                  value={fundPayoutRef}
                  onChange={(e) => setFundPayoutRef(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
              {!fundTarget.kycApproved && (
                <label className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-50/50 p-2.5 text-xs dark:bg-amber-950/20">
                  <Checkbox
                    checked={fundOverrideKyc}
                    onCheckedChange={(c) => setFundOverrideKyc(c === true)}
                  />
                  <span>Compliance override: promote to funded while KYC is pending (payouts remain blocked until approved).</span>
                </label>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFundTarget(null)}>Cancel</Button>
            <Button disabled={!canUpdate} onClick={handleConfirmFund}>
              <CheckCircle2 className="me-1.5 h-4 w-4" /> Confirm &amp; Provision Funded
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ADD OPERATOR NOTE DIALOG */}
      <Dialog open={Boolean(noteTarget)} onOpenChange={(o) => !o && setNoteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Operator Notes · {noteTarget?.traderName}</DialogTitle>
            <DialogDescription>
              Persistent internal notes for Risk, Support, and Funding reviews.
            </DialogDescription>
          </DialogHeader>
          {noteTarget && (
            <div className="space-y-3 text-xs">
              {noteTarget.operatorNotes.length > 0 && (
                <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-md border bg-muted/20 p-2.5">
                  {noteTarget.operatorNotes.map((n) => (
                    <div key={n.id} className="rounded border bg-card p-2">
                      <div className="flex justify-between text-[10px] text-muted-foreground">
                        <span>{n.author}{n.pinned ? " · Pinned" : ""}</span>
                        <span>{new Date(n.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="mt-0.5 text-foreground">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="op-note-body">New Note *</Label>
                <Textarea
                  id="op-note-body"
                  rows={3}
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Record review context, risk check outcome, or trader outreach…"
                  className="text-xs"
                />
              </div>
              <label className="flex items-center gap-2">
                <Checkbox checked={notePinned} onCheckedChange={(c) => setNotePinned(c === true)} />
                <span>Pin note to top</span>
              </label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setNoteTarget(null)}>Cancel</Button>
            <Button disabled={!canUpdate || !noteBody.trim()} onClick={handleConfirmNote}>
              Save Note
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ISSUE PAYOUT DIALOG */}
      <Dialog open={Boolean(payoutTarget)} onOpenChange={(o) => !o && setPayoutTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Issue Challenge Payout · {payoutTarget?.traderName}</DialogTitle>
            <DialogDescription>
              Calculates trader vs. firm profit split and queues the payout request.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="po-amt">Gross Profit (USD)</Label>
                <Input
                  id="po-amt"
                  type="number"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label>Profit Split %</Label>
                <Select value={payoutSplitPct} onValueChange={setPayoutSplitPct}>
                  <SelectTrigger className="h-9 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="75">75% Trader / 25% Firm</SelectItem>
                    <SelectItem value="80">80% Trader / 20% Firm</SelectItem>
                    <SelectItem value="85">85% Trader / 15% Firm</SelectItem>
                    <SelectItem value="90">90% Trader / 10% Firm</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/30 p-3">
              <div>
                <p className="text-muted-foreground">Trader Payout</p>
                <p className="font-mono text-sm font-semibold text-emerald-700">
                  {formatCurrency(payoutPreview.traderShareUsd, currency)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Firm Retained</p>
                <p className="font-mono text-sm font-semibold">
                  {formatCurrency(payoutPreview.firmShareUsd, currency)}
                </p>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Method</Label>
              <Select value={payoutMethod} onValueChange={setPayoutMethod}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                  <SelectItem value="USDT TRC-20">USDT TRC-20</SelectItem>
                  <SelectItem value="PayPal">PayPal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="po-note">Note</Label>
              <Textarea id="po-note" rows={2} value={payoutNote} onChange={(e) => setPayoutNote(e.target.value)} className="text-xs" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayoutTarget(null)}>Cancel</Button>
            <Button disabled={!canIssuePayout} onClick={handleConfirmPayout}>
              <Wallet className="me-1.5 h-4 w-4" /> Queue Payout
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* EVL-20 FORCE FAIL DIALOG */}
      <Dialog open={Boolean(failTarget)} onOpenChange={(o) => !o && closeFail()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" /> Force Fail (EVL-20) · {failTarget?.traderName}
            </DialogTitle>
            <DialogDescription>
              Ends the challenge immediately as failed and closes open positions. Recorded reason and 6-digit MFA step-up are mandatory.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="ff-reason">Recorded Reason (min 10 chars) *</Label>
              <Textarea
                id="ff-reason"
                rows={3}
                value={failReason}
                onChange={(e) => {
                  setFailReason(e.target.value);
                  if (failError) setFailError(null);
                }}
                placeholder="Explain why this manual override is being applied…"
                className="text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ff-code">2FA Step-Up Code (6 digits) *</Label>
              <Input
                id="ff-code"
                inputMode="numeric"
                maxLength={6}
                value={failCode}
                onChange={(e) => {
                  setFailCode(e.target.value.replace(/\D/g, ""));
                  if (failError) setFailError(null);
                }}
                placeholder="123456"
                className="font-mono text-xs"
              />
            </div>
            {failError && (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 font-semibold text-destructive">
                {failError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeFail}>Cancel</Button>
            <Button variant="destructive" disabled={!canUpdate} onClick={handleConfirmForceFail}>
              Confirm Force Fail
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
