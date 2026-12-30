"use client";

import * as React from "react";
import {
  Ban,
  BarChart3,
  Copy,
  Download,
  ExternalLink,
  Gavel,
  Lock,
  Mail,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Tag,
  TrendingDown,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantChallenges,
} from "@/lib/platform/mock-data";
import { exportToCsv } from "@/lib/platform/export-utils";
import { openViewInNewTab } from "@/lib/platform/view-links";
import {
  effectiveChallenge,
  useChallengeOverrideVersion,
} from "@/modules/challenges/challenge-override-store";
import {
  buildFailedChallengeRecords,
  buildFailedChallengesCsvRows,
  computeBulkWinBackEligibility,
  computeFailedChallengesMetrics,
  computeFailureCauseBreakdown,
  FAILURE_CAUSE_LABELS,
  filterAndSortFailedChallenges,
  generateSingleUseCoupon,
  validateAppealNote,
  validateSuppressionReason,
  validateWinBackOffer,
  type FailedCauseFilter,
  type FailedChallengeRecord,
  type FailedOutreachFilter,
  type FailedSortKey,
  type OutreachStatus,
} from "@/modules/challenges/failed-challenges-logic";
import {
  getFailedChallengesOpsState,
  openBreachAppeal,
  recordBulkWinBackOffers,
  recordWinBackOffer,
  suppressFailedTrader,
  unsuppressFailedTrader,
  useFailedChallengesOpsVersion,
} from "@/modules/challenges/failed-challenges-ops-store";

const OFFER_PRESETS = [
  { label: "Win-back 20% off", discountPct: 20 },
  { label: "Reset 25% off", discountPct: 25 },
  { label: "VIP Comeback 30% off", discountPct: 30 },
  { label: "Upgrade 15% off", discountPct: 15 },
  { label: "Free Retry (100% off)", discountPct: 100 },
];

function outreachTone(
  status: OutreachStatus,
): "success" | "warning" | "danger" | "info" | "muted" {
  switch (status) {
    case "free_retry_issued":
    case "coupon_sent":
      return "success";
    case "campaign_enrolled":
      return "info";
    case "appeal_open":
      return "warning";
    case "suppressed":
      return "danger";
    default:
      return "muted";
  }
}

export function FailedChallengesPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const tid = runtime.tenant?.id ?? tenant?.id ?? "tenant-alpha";
  const currency = runtime.tenant?.currency ?? tenant?.currency ?? "USD";
  const actor = user?.name ?? "Prop firm admin";

  const canReengage = hasPermission(user, ["challenge.update", "marketing.configure"]);
  const canUpdate = hasPermission(user, "challenge.update");
  const canExport = hasPermission(user, "trader.export") || canReengage;

  const overrideVersion = useChallengeOverrideVersion();
  const opsVersion = useFailedChallengesOpsVersion();
  const opsState = React.useMemo(() => getFailedChallengesOpsState(), [opsVersion]);

  const rawChallenges = React.useMemo(
    () => getTenantChallenges(tid).map(effectiveChallenge),
    [tid, overrideVersion],
  );
  const breaches = React.useMemo(() => getTenantBreaches(tid), [tid]);
  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);

  const records = React.useMemo(
    () =>
      buildFailedChallengeRecords({
        challenges: rawChallenges,
        breaches,
        accounts,
        opsMetaById: opsState.metaById,
      }),
    [rawChallenges, breaches, accounts, opsState.metaById],
  );

  const metrics = React.useMemo(() => computeFailedChallengesMetrics(records), [records]);
  const causeBreakdown = React.useMemo(() => computeFailureCauseBreakdown(records), [records]);

  const [outreachFilter, setOutreachFilter] = React.useState<FailedOutreachFilter>("all");
  const [causeFilter, setCauseFilter] = React.useState<FailedCauseFilter>("all");
  const [sortKey, setSortKey] = React.useState<FailedSortKey>("newest");
  const [search, setSearch] = React.useState("");

  const visibleRecords = React.useMemo(
    () =>
      filterAndSortFailedChallenges(records, {
        cause: causeFilter,
        outreach: outreachFilter,
        query: search,
        sort: sortKey,
      }),
    [records, causeFilter, outreachFilter, search, sortKey],
  );

  const visibleIds = React.useMemo(() => visibleRecords.map((r) => r.id), [visibleRecords]);
  const selection = useRowSelection("challenges-failed", visibleIds);

  // Single win-back offer dialog
  const [offerTarget, setOfferTarget] = React.useState<FailedChallengeRecord | null>(null);
  const [offerPreset, setOfferPreset] = React.useState(OFFER_PRESETS[0].label);
  const [offerNote, setOfferNote] = React.useState("");

  // Bulk win-back dialog
  const [bulkTargets, setBulkTargets] = React.useState<FailedChallengeRecord[] | null>(null);
  const [bulkPreset, setBulkPreset] = React.useState(OFFER_PRESETS[0].label);

  // Appeal dialog
  const [appealTarget, setAppealTarget] = React.useState<FailedChallengeRecord | null>(null);
  const [appealNote, setAppealNote] = React.useState("");

  // Suppress dialog
  const [suppressTarget, setSuppressTarget] = React.useState<FailedChallengeRecord | null>(null);
  const [suppressReason, setSuppressReason] = React.useState("");

  const selectedOfferPreset =
    OFFER_PRESETS.find((p) => p.label === offerPreset) ?? OFFER_PRESETS[0];
  const selectedBulkPreset =
    OFFER_PRESETS.find((p) => p.label === bulkPreset) ?? OFFER_PRESETS[0];

  const bulkEligibility = React.useMemo(
    () => computeBulkWinBackEligibility(bulkTargets ?? []),
    [bulkTargets],
  );

  const handleCopyCoupon = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast({ title: `Copied coupon ${code}` });
    } catch {
      toast({ title: "Coupon code", description: code });
    }
  };

  const handleConfirmSingleOffer = () => {
    if (!offerTarget || !canReengage) return;
    const err = validateWinBackOffer({
      record: offerTarget,
      discountPct: selectedOfferPreset.discountPct,
      campaignName: selectedOfferPreset.label,
    });
    if (err) {
      toast({ title: "Offer blocked", description: err, variant: "destructive" });
      return;
    }
    const code = recordWinBackOffer(
      offerTarget.id,
      {
        traderName: offerTarget.traderName,
        campaignName: selectedOfferPreset.label,
        discountPct: selectedOfferPreset.discountPct,
        note: offerNote.trim() || undefined,
      },
      actor,
    );
    toast({
      title: `Offer sent (${offerTarget.traderName})`,
      description: `Single-use code ${code} issued under "${selectedOfferPreset.label}".`,
    });
    setOfferTarget(null);
    setOfferNote("");
  };

  const handleConfirmBulkOffers = () => {
    if (!canReengage || bulkEligibility.eligible.length === 0) return;
    const count = recordBulkWinBackOffers(
      bulkEligibility.eligible,
      {
        campaignName: selectedBulkPreset.label,
        discountPct: selectedBulkPreset.discountPct,
      },
      actor,
    );
    toast({
      title: `Sent ${count} retry offer(s)`,
      description: `Skipped ${bulkEligibility.skippedSuppressed} suppressed and ${bulkEligibility.skippedAlreadyContacted} already contacted.`,
    });
    setBulkTargets(null);
    selection.clear();
  };

  const handleConfirmAppeal = () => {
    if (!appealTarget || !canUpdate) return;
    const err = validateAppealNote(appealNote);
    if (err) {
      toast({ title: "Appeal summary required", description: err, variant: "destructive" });
      return;
    }
    const ref = openBreachAppeal(appealTarget.id, appealTarget.traderName, appealNote.trim(), actor);
    toast({
      title: `Appeal opened (${ref})`,
      description: `${appealTarget.traderName} queued for risk/breach review.`,
    });
    setAppealTarget(null);
    setAppealNote("");
  };

  const handleConfirmSuppress = () => {
    if (!suppressTarget || !canReengage) return;
    const err = validateSuppressionReason(suppressReason);
    if (err) {
      toast({ title: "Suppression reason required", description: err, variant: "destructive" });
      return;
    }
    suppressFailedTrader(suppressTarget.id, suppressTarget.traderName, suppressReason.trim(), actor);
    toast({
      title: `Trader suppressed (${suppressTarget.traderName})`,
      description: "Excluded from all future retry and win-back campaigns.",
    });
    setSuppressTarget(null);
    setSuppressReason("");
  };

  const handleExportCsv = (onlySelected = false) => {
    if (!canExport) return;
    const rows = onlySelected
      ? visibleRecords.filter((r) => selection.isSelected(r.id))
      : visibleRecords;
    exportToCsv(`failed-challenges-${Date.now()}`, buildFailedChallengesCsvRows(rows));
    recordAudit({
      action: "Exported failed challenges CSV",
      entity: "challenge",
      module: "challenges",
      summary: `Exported ${rows.length} failed evaluation(s) with root causes & coupon codes`,
      severity: "info",
    });
    toast({ title: "Failed challenges exported", description: `${rows.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Failed Challenges & Win-Back Recovery Desk"
        description="Root-cause breach diagnostics, single-use reset/retry coupon issuance, free-retry eligibility, breach appeal tracking, and toxic-trader win-back suppression."
        icon={TrendingDown}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("challenges")} className="gap-1">
              All Challenges <ExternalLink className="h-3 w-3" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("breaches")} className="gap-1">
              Breaches <ExternalLink className="h-3 w-3" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("challenge-commercial-policy")} className="gap-1">
              Commercial Policy <ExternalLink className="h-3 w-3" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("marketing-campaigns")} className="gap-1">
              Campaigns <ExternalLink className="h-3 w-3" />
            </Button>
            {canExport && (
              <Button size="sm" variant="outline" onClick={() => handleExportCsv(false)} className="gap-1.5">
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
            )}
            {canReengage && (
              <Button
                size="sm"
                disabled={metrics.uncontactedEligibleCount === 0}
                onClick={() => setBulkTargets(records)}
                className="gap-1.5"
              >
                <Send className="h-3.5 w-3.5" />
                Bulk Offer Retry ({metrics.uncontactedEligibleCount})
              </Button>
            )}
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canReengage && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/70 p-3.5 text-sm dark:bg-amber-950/20">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Read-only failed evaluations access
              </p>
              <p className="text-xs text-muted-foreground">
                Your role lacks <code className="font-mono">challenge.update</code> / <code className="font-mono">marketing.configure</code> permissions.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Total Failed"
            value={metrics.totalFailed}
            deltaLabel={`${metrics.dailyDdCount + metrics.maxDdCount} DD · ${metrics.timeOrTargetCount} time/target`}
            tone={metrics.totalFailed > 0 ? "negative" : "default"}
            icon={TrendingDown}
          />
          <MetricCard
            label="Free-Retry Eligible"
            value={metrics.freeRetryEligibleCount}
            deltaLabel="Time/target miss & ≥$0 P&L"
            tone="positive"
            icon={Sparkles}
          />
          <MetricCard
            label="Uncontacted Pool"
            value={metrics.uncontactedEligibleCount}
            deltaLabel={`Est. ${formatCurrency(metrics.estWinBackRevenueUsd, currency)} recovery`}
            tone="info"
            icon={Mail}
          />
          <MetricCard
            label="Offers Sent"
            value={metrics.offersSentCount}
            deltaLabel="Single-use coupons issued"
            tone="positive"
            icon={Tag}
          />
          <MetricCard
            label="Appeals / Suppressed"
            value={metrics.appealOpenCount + metrics.suppressedCount}
            deltaLabel={`${metrics.appealOpenCount} appeals · ${metrics.suppressedCount} suppressed`}
            tone={metrics.appealOpenCount + metrics.suppressedCount > 0 ? "warning" : "default"}
            icon={ShieldAlert}
          />
        </div>

        <Tabs defaultValue="queue" className="space-y-4">
          <TabsList>
            <TabsTrigger value="queue">Failed Evaluations Queue ({records.length})</TabsTrigger>
            <TabsTrigger value="analytics">
              <BarChart3 className="me-1.5 h-3.5 w-3.5" /> Root-Cause Analytics
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: FAILED QUEUE */}
          <TabsContent value="queue" className="space-y-3">
            {selection.count > 0 && (
              <BulkActionsBar
                count={selection.count}
                total={visibleRecords.length}
                onClear={selection.clear}
              >
                {canReengage && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setBulkTargets(visibleRecords.filter((r) => selection.isSelected(r.id)))
                    }
                  >
                    <Send className="me-1.5 h-3.5 w-3.5" /> Bulk Send Offer
                  </Button>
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
                        ["all", `All (${metrics.totalFailed})`],
                        ["uncontacted", `Uncontacted (${metrics.uncontactedEligibleCount})`],
                        ["free_retry_eligible", `Free Retry (${metrics.freeRetryEligibleCount})`],
                        ["offer_sent", `Offer Sent (${metrics.offersSentCount})`],
                        ["appeal_open", `Appeals (${metrics.appealOpenCount})`],
                        ["suppressed", `Suppressed (${metrics.suppressedCount})`],
                      ] as const
                    ).map(([id, label]) => (
                      <Button
                        key={id}
                        size="sm"
                        variant={outreachFilter === id ? "default" : "outline"}
                        className="h-7 text-xs"
                        onClick={() => setOutreachFilter(id)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                  <div className="relative w-56">
                    <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search trader, login, code…"
                      className="h-8 ps-8 text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={causeFilter} onValueChange={(v) => setCauseFilter(v as FailedCauseFilter)}>
                    <SelectTrigger className="h-8 w-44 text-xs">
                      <SelectValue placeholder="Failure Cause" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Failure Causes</SelectItem>
                      <SelectItem value="daily-drawdown">Daily Drawdown</SelectItem>
                      <SelectItem value="max-drawdown">Max Drawdown</SelectItem>
                      <SelectItem value="profit-target-miss">Profit Target Miss</SelectItem>
                      <SelectItem value="time-limit">Time Limit Expired</SelectItem>
                      <SelectItem value="manual-override">EVL-20 Override</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={sortKey} onValueChange={(v) => setSortKey(v as FailedSortKey)}>
                    <SelectTrigger className="h-8 w-40 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="newest">Most Recent</SelectItem>
                      <SelectItem value="capital_desc">Largest Capital</SelectItem>
                      <SelectItem value="progress_desc">Highest Progress</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[960px] text-start text-xs">
                    <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="w-10 px-3 py-2.5">
                          <Checkbox
                            aria-label="Select all failed challenges"
                            checked={selection.isAllSelected(visibleIds)}
                            onCheckedChange={() => selection.toggleAll(visibleIds)}
                          />
                        </th>
                        <th className="px-3 py-2.5 text-start">Trader &amp; Account</th>
                        <th className="px-3 py-2.5 text-start">Program &amp; Size</th>
                        <th className="px-3 py-2.5 text-start">Root Cause &amp; Rule</th>
                        <th className="px-3 py-2.5 text-start">Failed At</th>
                        <th className="px-3 py-2.5 text-start">Outreach / Coupon</th>
                        <th className="px-4 py-2.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {visibleRecords.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                            No failed evaluations match the current filters.
                          </td>
                        </tr>
                      ) : (
                        visibleRecords.map((r) => (
                          <tr key={r.id} className="hover:bg-muted/20">
                            <td className="px-3 py-3">
                              <Checkbox
                                aria-label={`Select ${r.traderName}`}
                                checked={selection.isSelected(r.id)}
                                onCheckedChange={() => selection.toggle(r.id)}
                              />
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-semibold text-foreground">{r.traderName}</div>
                              <div className="font-mono text-[10.5px] text-muted-foreground">
                                {r.accountId} · {r.progressPct}% prog
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-medium">{r.programName}</div>
                              <div className="font-mono text-[10.5px] text-muted-foreground">
                                {formatCurrency(r.accountSizeUsd, currency)} · Reset est. {formatCurrency(r.estimatedResetFeeUsd, currency)}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge variant={r.severity === "critical" ? "destructive" : "secondary"} className="text-[10px]">
                                  {FAILURE_CAUSE_LABELS[r.failureCause]}
                                </Badge>
                                {r.freeRetryEligible && (
                                  <Badge variant="outline" className="border-emerald-500/40 text-[10px] text-emerald-700">
                                    Free Retry Eligible
                                  </Badge>
                                )}
                              </div>
                              <div className="mt-0.5 text-[11px] text-muted-foreground">{r.failureRule}</div>
                            </td>
                            <td className="px-3 py-3 font-mono text-[11px] text-muted-foreground">
                              {new Date(r.failedAt).toLocaleDateString()}
                            </td>
                            <td className="px-3 py-3">
                              <StatusBadge tone={outreachTone(r.outreachStatus)}>
                                {r.outreachStatus.replace(/_/g, " ")}
                              </StatusBadge>
                              {r.couponCode && (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyCoupon(r.couponCode!)}
                                  className="mt-1 flex items-center gap-1 font-mono text-[10.5px] text-primary hover:underline"
                                >
                                  {r.couponCode} <Copy className="h-2.5 w-2.5" />
                                </button>
                              )}
                              {r.appealRef && (
                                <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                                  {r.appealRef}
                                </div>
                              )}
                              {r.suppressionReason && (
                                <div className="mt-0.5 max-w-[180px] truncate text-[10px] text-destructive">
                                  {r.suppressionReason}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-end">
                              <div className="flex flex-wrap justify-end gap-1">
                                {canReengage && r.outreachStatus !== "suppressed" && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-[11px]"
                                    onClick={() => {
                                      setOfferPreset(
                                        r.freeRetryEligible
                                          ? "Free Retry (100% off)"
                                          : OFFER_PRESETS[0].label,
                                      );
                                      setOfferNote("");
                                      setOfferTarget(r);
                                    }}
                                  >
                                    <Send className="me-1 h-3 w-3" /> Offer
                                  </Button>
                                )}
                                {canUpdate && r.outreachStatus !== "appeal_open" && r.outreachStatus !== "suppressed" && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-[11px]"
                                    title="Open Breach Appeal"
                                    onClick={() => {
                                      setAppealNote("");
                                      setAppealTarget(r);
                                    }}
                                  >
                                    <Gavel className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                                {canReengage && r.outreachStatus === "suppressed" ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-[11px]"
                                    onClick={() => {
                                      unsuppressFailedTrader(r.id, r.traderName, actor);
                                      toast({ title: `Restored ${r.traderName}` });
                                    }}
                                  >
                                    <RotateCcw className="me-1 h-3 w-3" /> Restore
                                  </Button>
                                ) : canReengage ? (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-[11px] text-destructive"
                                    title="Suppress from Win-Back"
                                    onClick={() => {
                                      setSuppressReason("");
                                      setSuppressTarget(r);
                                    }}
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                  </Button>
                                ) : null}
                                {r.challengeId && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-[11px]"
                                    onClick={() => openViewInNewTab("challenge-edit", { id: r.challengeId! })}
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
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

          {/* TAB 2: ROOT-CAUSE ANALYTICS */}
          <TabsContent value="analytics" className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Failure Root-Cause Distribution</CardTitle>
                <CardDescription>
                  Identify rule bottlenecks driving evaluation churn across programs.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {causeBreakdown.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">No failure data available.</p>
                ) : (
                  causeBreakdown.map((row) => (
                    <div key={row.cause} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{row.label}</span>
                        <span className="font-mono text-muted-foreground tabular-nums">
                          <strong className="text-foreground">{row.count}</strong> ({row.pct}%) · {formatCurrency(row.totalCapitalUsd, currency)}
                        </span>
                      </div>
                      <Progress value={row.pct} className="h-2" />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Recovery Economics Summary</CardTitle>
                <CardDescription>
                  Estimated reset &amp; win-back revenue potential from non-suppressed evaluations.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border p-3.5">
                  <p className="text-xs text-muted-foreground">Uncontacted Pool</p>
                  <p className="mt-1 font-mono text-xl font-semibold">{metrics.uncontactedEligibleCount}</p>
                </div>
                <div className="rounded-lg border p-3.5">
                  <p className="text-xs text-muted-foreground">Est. Recovery (25% conv.)</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-emerald-700">
                    {formatCurrency(metrics.estWinBackRevenueUsd, currency)}
                  </p>
                </div>
                <div className="rounded-lg border p-3.5">
                  <p className="text-xs text-muted-foreground">Offers Already Issued</p>
                  <p className="mt-1 font-mono text-xl font-semibold">{metrics.offersSentCount}</p>
                </div>
                <div className="rounded-lg border p-3.5">
                  <p className="text-xs text-muted-foreground">Suppressed (Excluded)</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-destructive">{metrics.suppressedCount}</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* SINGLE WIN-BACK OFFER DIALOG */}
      <Dialog open={Boolean(offerTarget)} onOpenChange={(o) => !o && setOfferTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send Win-Back Offer · {offerTarget?.traderName}</DialogTitle>
            <DialogDescription>
              Generates a single-use discount coupon and logs attribution in the audit trail.
            </DialogDescription>
          </DialogHeader>
          {offerTarget && (
            <div className="space-y-3 text-xs">
              <div className="space-y-1.5">
                <Label>Campaign / Offer Preset</Label>
                <Select value={offerPreset} onValueChange={setOfferPreset}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {OFFER_PRESETS.map((p) => (
                      <SelectItem key={p.label} value={p.label}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="rounded-md border bg-muted/30 p-2.5 font-mono">
                Preview coupon:{" "}
                <strong>{generateSingleUseCoupon(selectedOfferPreset.discountPct, offerTarget.id)}</strong>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wb-note">Personal Note (optional)</Label>
                <Textarea id="wb-note" rows={2} value={offerNote} onChange={(e) => setOfferNote(e.target.value)} className="text-xs" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOfferTarget(null)}>Cancel</Button>
            <Button disabled={!canReengage} onClick={handleConfirmSingleOffer}>
              <Send className="me-1.5 h-3.5 w-3.5" /> Issue Coupon &amp; Enroll
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* GUARDED BULK WIN-BACK DIALOG */}
      <Dialog open={Boolean(bulkTargets)} onOpenChange={(o) => !o && setBulkTargets(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bulk Win-Back Retry Campaign</DialogTitle>
            <DialogDescription>
              Suppressed and already-contacted traders are automatically excluded.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/20 p-3 text-center">
              <div>
                <p className="text-muted-foreground">Eligible</p>
                <p className="font-mono text-lg font-bold text-emerald-700">{bulkEligibility.eligible.length}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Suppressed</p>
                <p className="font-mono text-lg font-bold text-destructive">{bulkEligibility.skippedSuppressed}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Contacted</p>
                <p className="font-mono text-lg font-bold">{bulkEligibility.skippedAlreadyContacted}</p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Offer Preset</Label>
              <Select value={bulkPreset} onValueChange={setBulkPreset}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OFFER_PRESETS.map((p) => (
                    <SelectItem key={p.label} value={p.label}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkTargets(null)}>Cancel</Button>
            <Button
              disabled={!canReengage || bulkEligibility.eligible.length === 0}
              onClick={handleConfirmBulkOffers}
            >
              Send {bulkEligibility.eligible.length} Offer(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* OPEN BREACH APPEAL DIALOG */}
      <Dialog open={Boolean(appealTarget)} onOpenChange={(o) => !o && setAppealTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Open Breach Appeal · {appealTarget?.traderName}</DialogTitle>
            <DialogDescription>
              Flags {appealTarget?.accountId} ({appealTarget?.failureRule}) for formal Risk review.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 text-xs">
            <Label htmlFor="apl-note">Appeal Summary (min 10 chars) *</Label>
            <Textarea
              id="apl-note"
              rows={3}
              value={appealNote}
              onChange={(e) => setAppealNote(e.target.value)}
              placeholder="Describe the slippage/outage/rule dispute submitted by the trader…"
              className="text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAppealTarget(null)}>Cancel</Button>
            <Button disabled={!canUpdate} onClick={handleConfirmAppeal}>
              Open Appeal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SUPPRESS TRADER DIALOG */}
      <Dialog open={Boolean(suppressTarget)} onOpenChange={(o) => !o && setSuppressTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suppress from Win-Back · {suppressTarget?.traderName}</DialogTitle>
            <DialogDescription>
              Prevents discounted retry or free-retry coupons from being sent to this trader.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 text-xs">
            <Label htmlFor="sup-reason">Suppression Reason (min 10 chars) *</Label>
            <Textarea
              id="sup-reason"
              rows={3}
              value={suppressReason}
              onChange={(e) => setSuppressReason(e.target.value)}
              placeholder="e.g. Suspected latency arbitrage / copy-trading cluster violation"
              className="text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuppressTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={!canReengage} onClick={handleConfirmSuppress}>
              Confirm Suppression
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
