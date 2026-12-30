"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArchiveX,
  Bell,
  CalendarPlus,
  Clock,
  Download,
  FlaskConical,
  History,
  Lock,
  PauseCircle,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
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
  actOnInactivityAccount,
  grantInactivityGraceDays,
  reinstateArchivedInactivityAccount,
  useTraderDeskStore,
} from "@/lib/platform/trader-desk-store";
import { blockAccount, extendAccount, reenableAccount } from "@/modules/trading/account-state-store";
import {
  buildInactivityAuditCsvRows,
  computeInactivityMetrics,
  evaluateInactivityQueue,
  filterInactivityQueue,
  validateBulkSweepConfirmation,
  validateGraceGrant,
  validateInactivityPolicy,
  validateReinstateInput,
  type EnrichedInactivityItem,
  type InactivityPolicyConfig,
  type InactivityStageFilter,
} from "@/modules/trading/inactivity-sweeper-logic";
import {
  getInactivityOpsState,
  recordGraceCategory,
  recordSweepRun,
  recordWarningDispatch,
  toggleVipDormancyExempt,
  updateInactivityPolicy,
  useInactivityOpsVersion,
} from "@/modules/trading/inactivity-sweeper-ops-store";

const GRACE_CATEGORIES = [
  "Medical Leave",
  "Holiday / Travel",
  "Payout Review Delay",
  "VIP Account Manager Hold",
  "Platform Outage Compensation",
];

function stageBadgeTone(
  stage: EnrichedInactivityItem["stage"],
): "success" | "warning" | "danger" | "info" | "muted" {
  switch (stage) {
    case "breach_ready":
      return "danger";
    case "protected_hold":
    case "final_warning":
    case "warning_zone":
      return "warning";
    case "grace_extended":
      return "success";
    case "archived":
      return "muted";
    default:
      return "info";
  }
}

export function InactivitySweeperPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canWrite = caps.canWriteAccounts;
  const canExport = caps.canExportTraders || caps.canExportAccounts;
  const actor = user?.name ?? "Prop firm admin";

  const store = useTraderDeskStore();
  const opsVersion = useInactivityOpsVersion();
  const opsState = useMemo(() => getInactivityOpsState(), [opsVersion]);
  const policy = opsState.policy;

  const [stageTab, setStageTab] = useState<InactivityStageFilter>("all");
  const [accountTypeFilter, setAccountTypeFilter] = useState<"all" | "evaluation" | "funded">("all");
  const [search, setSearch] = useState("");

  // Grant grace dialog
  const [graceTarget, setGraceTarget] = useState<EnrichedInactivityItem | null>(null);
  const [graceDays, setGraceDays] = useState<"7" | "14" | "30">("7");
  const [graceCategory, setGraceCategory] = useState(GRACE_CATEGORIES[0]);
  const [graceReason, setGraceReason] = useState("Verified medical / holiday travel exemption");

  // Single sweep confirm
  const [sweepTarget, setSweepTarget] = useState<EnrichedInactivityItem | null>(null);

  // Bulk sweep guarded dialog
  const [bulkSweepOpen, setBulkSweepOpen] = useState(false);
  const [bulkPhrase, setBulkPhrase] = useState("");

  // Reinstate dialog
  const [reinstateTarget, setReinstateTarget] = useState<EnrichedInactivityItem | null>(null);
  const [reinstateGraceDays, setReinstateGraceDays] = useState<"0" | "7" | "14">("7");
  const [reinstateReason, setReinstateReason] = useState("");

  // Policy draft
  const [policyDraft, setPolicyDraft] = useState<InactivityPolicyConfig>(policy);
  useEffect(() => {
    setPolicyDraft(policy);
  }, [policy]);

  const enrichedQueue = useMemo(
    () => evaluateInactivityQueue(store.inactivityQueue, opsState.metaByAccountId, policy),
    [store.inactivityQueue, opsState.metaByAccountId, policy],
  );
  const metrics = useMemo(() => computeInactivityMetrics(enrichedQueue), [enrichedQueue]);
  const visibleQueue = useMemo(
    () =>
      filterInactivityQueue(enrichedQueue, {
        stage: stageTab,
        accountType: accountTypeFilter,
        query: search,
      }),
    [enrichedQueue, stageTab, accountTypeFilter, search],
  );

  const safeSweepItems = useMemo(
    () => enrichedQueue.filter((i) => i.safeToSweep),
    [enrichedQueue],
  );
  const protectedHoldItems = useMemo(
    () => enrichedQueue.filter((i) => i.stage === "protected_hold"),
    [enrichedQueue],
  );
  const warningItems = useMemo(
    () => enrichedQueue.filter((i) => i.stage === "warning_zone" || i.stage === "final_warning"),
    [enrichedQueue],
  );

  const bulkCheck = useMemo(
    () =>
      validateBulkSweepConfirmation({
        safeCount: safeSweepItems.length,
        typedPhrase: bulkPhrase,
      }),
    [safeSweepItems.length, bulkPhrase],
  );

  const handleRunDryRun = () => {
    if (!canWrite) return;
    recordSweepRun({
      actor,
      mode: "dry_run",
      accountsAffected: safeSweepItems.length,
      skippedProtected: protectedHoldItems.length,
      summary: `Dry-run simulation: ${safeSweepItems.length} safe to sweep, ${protectedHoldItems.length} protected hold(s) skipped, ${warningItems.length} in warning zone.`,
    });
    toast({
      title: "Dry-run simulation complete",
      description: `${safeSweepItems.length} safe to sweep · ${protectedHoldItems.length} protected hold(s) untouched.`,
    });
  };

  const handleBulkWarn = () => {
    if (!canWrite || warningItems.length === 0) return;
    for (const item of warningItems) {
      actOnInactivityAccount(item.id, "send_warning");
      recordWarningDispatch(item.accountId, "Email + In-App");
    }
    recordSweepRun({
      actor,
      mode: "bulk_warning",
      accountsAffected: warningItems.length,
      skippedProtected: protectedHoldItems.length,
      summary: `Dispatched reminders to ${warningItems.length} Day 21–29 account(s) via Email + In-App.`,
    });
    toast({
      title: `Warnings sent (${warningItems.length})`,
      description: "All warning-zone traders notified via Email + In-App.",
    });
  };

  const handleConfirmSingleSweep = () => {
    if (!sweepTarget || !canWrite || !sweepTarget.safeToSweep) return;
    actOnInactivityAccount(sweepTarget.id, "breach_archive");
    blockAccount(sweepTarget.accountId, sweepTarget.accountId, "30-day inactivity dormancy archive");
    recordSweepRun({
      actor,
      mode: "manual_sweep",
      accountsAffected: 1,
      skippedProtected: 0,
      summary: `Archived ${sweepTarget.accountId} (${sweepTarget.traderName}) after ${sweepTarget.daysSinceLastTrade} idle days.`,
    });
    toast({
      title: `Dormancy breach executed (${sweepTarget.accountId})`,
      description: "Account archived on trading bridge and synced to Accounts ledger.",
    });
    setSweepTarget(null);
  };

  const handleConfirmBulkSweep = () => {
    if (!canWrite || !bulkCheck.valid) return;
    const count = safeSweepItems.length;
    for (const item of safeSweepItems) {
      actOnInactivityAccount(item.id, "breach_archive");
      blockAccount(item.accountId, item.accountId, "Bulk 30-day inactivity dormancy sweep");
    }
    recordSweepRun({
      actor,
      mode: "bulk_sweep",
      accountsAffected: count,
      skippedProtected: protectedHoldItems.length,
      summary: `Bulk swept ${count} safe dormant account(s); skipped ${protectedHoldItems.length} protected hold(s).`,
    });
    recordAudit({
      action: "Executed bulk 30-day inactivity dormancy sweep",
      entity: "account",
      module: "trading",
      summary: `Archived ${count} safe account(s); protected ${protectedHoldItems.length} hold(s)`,
      severity: "warning",
    });
    toast({
      title: `Swept ${count} dormant account(s)`,
      description: `${protectedHoldItems.length} protected hold(s) remained untouched.`,
    });
    setBulkPhrase("");
    setBulkSweepOpen(false);
  };

  const handleConfirmGrace = () => {
    if (!graceTarget || !canWrite) return;
    const daysNum = Number(graceDays);
    const err = validateGraceGrant({
      days: daysNum,
      reason: graceReason,
      remainingAllowance: graceTarget.remainingGraceAllowance,
    });
    if (err) {
      toast({ title: "Grace grant blocked", description: err, variant: "destructive" });
      return;
    }
    grantInactivityGraceDays(graceTarget.id, daysNum, `[${graceCategory}] ${graceReason.trim()}`);
    recordGraceCategory(graceTarget.accountId, graceCategory);
    extendAccount(graceTarget.accountId, graceTarget.accountId);
    toast({
      title: `+${daysNum}-day grace granted`,
      description: `${graceTarget.accountId} extended under "${graceCategory}".`,
    });
    setGraceTarget(null);
  };

  const handleConfirmReinstate = () => {
    if (!reinstateTarget || !canWrite) return;
    const err = validateReinstateInput({ reason: reinstateReason });
    if (err) {
      toast({ title: "Reinstatement reason required", description: err, variant: "destructive" });
      return;
    }
    const extraDays = Number(reinstateGraceDays);
    reinstateArchivedInactivityAccount(reinstateTarget.id, extraDays, reinstateReason.trim());
    reenableAccount(reinstateTarget.accountId, reinstateTarget.accountId);
    recordSweepRun({
      actor,
      mode: "reinstate",
      accountsAffected: 1,
      skippedProtected: 0,
      summary: `Reinstated ${reinstateTarget.accountId} with +${extraDays}d grace — ${reinstateReason.trim()}`,
    });
    toast({
      title: `Reinstated ${reinstateTarget.accountId}`,
      description: `Account re-enabled on bridge with +${extraDays}d grace window.`,
    });
    setReinstateReason("");
    setReinstateTarget(null);
  };

  const handleSavePolicy = () => {
    if (!canWrite) return;
    const err = validateInactivityPolicy(policyDraft);
    if (err) {
      toast({ title: "Invalid dormancy policy", description: err, variant: "destructive" });
      return;
    }
    updateInactivityPolicy(policyDraft, actor);
    toast({
      title: "Dormancy policy saved",
      description: `Eval ${policyDraft.evalThresholdDays}d · Funded ${policyDraft.fundedThresholdDays}d · Mode: ${policyDraft.cronMode}.`,
    });
  };

  const handleExportCsv = () => {
    if (!canExport) return;
    const rows = buildInactivityAuditCsvRows(visibleQueue);
    exportToCsv(`inactivity-sweeper-${Date.now()}`, rows);
    recordAudit({
      action: "Exported inactivity sweeper queue CSV",
      entity: "account",
      module: "trading",
      summary: `Exported ${rows.length} dormancy-tracked account(s) with protection flags`,
      severity: "info",
    });
    toast({ title: "Sweeper queue exported", description: `${rows.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="30-Day Inactivity & Dormancy Sweeper Queue"
        description="Automated warning reminders, safety-guarded dormancy archival (protecting open positions, unsettled profit, paused accounts & VIPs), flexible grace extensions, dry-run cron policy, and appeal reinstatement."
        icon={Clock}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("account-pauses")} className="gap-1.5">
              <PauseCircle className="h-3.5 w-3.5" /> Account Pauses
            </Button>
            {canWrite && (
              <Button size="sm" variant="outline" onClick={handleRunDryRun} className="gap-1.5">
                <FlaskConical className="h-3.5 w-3.5" /> Dry-Run
              </Button>
            )}
            {canWrite && warningItems.length > 0 && (
              <Button size="sm" variant="outline" onClick={handleBulkWarn} className="gap-1.5">
                <Bell className="h-3.5 w-3.5" /> Warn Day 21–29 ({warningItems.length})
              </Button>
            )}
            {canExport && (
              <Button size="sm" variant="outline" onClick={handleExportCsv} className="gap-1.5">
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
            )}
            {canWrite && safeSweepItems.length > 0 && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  setBulkPhrase("");
                  setBulkSweepOpen(true);
                }}
                className="gap-1.5"
              >
                <ArchiveX className="h-3.5 w-3.5" /> Sweep Safe ({safeSweepItems.length})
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
                Read-only dormancy sweeper access
              </p>
              <p className="text-xs text-muted-foreground">
                Your role lacks <code className="font-mono">account.write</code> permission. Warnings, grace extensions, VIP exemptions, sweeps, reinstatements, and policy updates are disabled.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Safe to Sweep"
            value={metrics.safeToSweepCount}
            deltaLabel="Passed all safety guards"
            tone={metrics.safeToSweepCount > 0 ? "negative" : "positive"}
            icon={ShieldAlert}
          />
          <MetricCard
            label="Protected Holds"
            value={metrics.protectedHoldCount}
            deltaLabel="Open pos / profit / paused / VIP"
            tone={metrics.protectedHoldCount > 0 ? "warning" : "default"}
            icon={ShieldCheck}
          />
          <MetricCard
            label="Warning Zone"
            value={metrics.warningZoneCount}
            deltaLabel={`Day ${Math.min(...policy.warningDays)}–29 reminders`}
            tone="warning"
            icon={Bell}
          />
          <MetricCard
            label="Grace Active"
            value={metrics.graceActiveCount}
            deltaLabel={`Max ${policy.maxCumulativeGraceDays}d cap`}
            tone="positive"
            icon={CalendarPlus}
          />
          <MetricCard
            label="Capital / Profit Guarded"
            value={formatCurrency(metrics.capitalAtRiskUsd, tenant.currency)}
            deltaLabel={`${formatCurrency(metrics.unsettledProfitAtRiskUsd, tenant.currency)} unsettled profit`}
            icon={ArchiveX}
          />
        </div>

        <Tabs defaultValue="queue" className="space-y-4">
          <TabsList>
            <TabsTrigger value="queue">Dormancy Queue ({enrichedQueue.length})</TabsTrigger>
            <TabsTrigger value="history">
              <History className="me-1.5 h-3.5 w-3.5" /> Sweep History &amp; Dry-Runs ({opsState.sweepRuns.length})
            </TabsTrigger>
            <TabsTrigger value="policy">Policy &amp; Cron ({policy.cronMode})</TabsTrigger>
          </TabsList>

          {/* TAB 1: DORMANCY QUEUE */}
          <TabsContent value="queue">
            <Card>
              <CardHeader className="space-y-3 pb-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-base">Inactivity &amp; Dormancy Pipeline</CardTitle>
                    <CardDescription className="text-xs">
                      Evaluates idle days against separate Eval ({policy.evalThresholdDays}d) and Funded ({policy.fundedThresholdDays}d) thresholds with automatic safety protections.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={accountTypeFilter}
                      onValueChange={(v) => setAccountTypeFilter(v as typeof accountTypeFilter)}
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Types</SelectItem>
                        <SelectItem value="funded">Funded</SelectItem>
                        <SelectItem value="evaluation">Evaluation</SelectItem>
                      </SelectContent>
                    </Select>
                    <div className="relative w-52">
                      <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search trader, account…"
                        className="h-8 ps-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["all", `All (${enrichedQueue.length})`],
                      ["breach_ready", `Safe to Sweep (${metrics.safeToSweepCount})`],
                      ["protected", `Protected Holds (${metrics.protectedHoldCount})`],
                      ["warning", `Warning Zone (${metrics.warningZoneCount})`],
                      ["grace", `Grace Active (${metrics.graceActiveCount})`],
                      ["archived", `Archived (${metrics.archivedCount})`],
                    ] as const
                  ).map(([id, label]) => (
                    <Button
                      key={id}
                      size="sm"
                      variant={stageTab === id ? "default" : "outline"}
                      className="h-7 text-xs"
                      onClick={() => setStageTab(id)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 text-start">Trader &amp; Account</th>
                        <th className="px-3 py-2.5 text-start">Program / Type</th>
                        <th className="px-3 py-2.5 text-end">Idle / Limit</th>
                        <th className="px-3 py-2.5 text-start">Stage &amp; Guards</th>
                        <th className="px-4 py-2.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {visibleQueue.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                            No accounts match the selected sweeper stage filter.
                          </td>
                        </tr>
                      ) : (
                        visibleQueue.map((item) => {
                          const archived = item.stage === "archived";
                          return (
                            <tr key={item.id} className="hover:bg-muted/20">
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-foreground">{item.traderName}</span>
                                  {item.vipExempt && (
                                    <Badge variant="secondary" className="gap-0.5 text-[10px]">
                                      <Star className="h-2.5 w-2.5" /> VIP
                                    </Badge>
                                  )}
                                </div>
                                <div className="font-mono text-[10.5px] text-muted-foreground">
                                  {item.accountId} · Last {item.lastTradeDate} · {item.warningSentCount} warn(s)
                                  {item.lastWarningChannel ? ` (${item.lastWarningChannel})` : ""}
                                </div>
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-medium">{item.programName}</span>
                                  <Badge variant="outline" className="capitalize text-[10px]">
                                    {item.accountType}
                                  </Badge>
                                </div>
                                <div className="font-mono text-[10.5px] text-muted-foreground">
                                  {formatCurrency(item.accountSizeUsd, tenant.currency)}
                                </div>
                              </td>
                              <td className="px-3 py-3 text-end font-mono tabular-nums">
                                <div className={item.safeToSweep ? "font-bold text-rose-600" : "font-semibold"}>
                                  Day {item.daysSinceLastTrade} / {item.effectiveThresholdDays}
                                </div>
                                <div className="text-[10.5px] text-muted-foreground">
                                  {item.graceExtensionDays > 0
                                    ? `+${item.graceExtensionDays}d grace · ${item.daysRemaining}d left`
                                    : `${item.daysRemaining}d remaining`}
                                </div>
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex flex-wrap items-center gap-1">
                                  <StatusBadge tone={stageBadgeTone(item.stage)}>
                                    {item.stage.replace(/_/g, " ")}
                                  </StatusBadge>
                                  {item.protectionReasons.map((r) => (
                                    <Badge key={r.code} variant="outline" className="text-[10px]">
                                      {r.label}
                                    </Badge>
                                  ))}
                                </div>
                                {item.graceReason && (
                                  <div className="mt-1 text-[10.5px] text-muted-foreground">
                                    {item.graceReason}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-end">
                                {!archived ? (
                                  <div className="flex flex-wrap justify-end gap-1">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={!canWrite}
                                      className="h-7 gap-1 px-2 text-[11px]"
                                      onClick={() => {
                                        actOnInactivityAccount(item.id, "send_warning");
                                        recordWarningDispatch(item.accountId, "Email + Push");
                                        toast({
                                          title: `Warning sent (${item.traderName})`,
                                          description: `Dispatched to ${item.traderEmail}.`,
                                        });
                                      }}
                                    >
                                      <Bell className="h-3 w-3" /> Warn
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      disabled={!canWrite || item.remainingGraceAllowance < 7}
                                      className="h-7 gap-1 px-2 text-[11px]"
                                      onClick={() => {
                                        setGraceDays("7");
                                        setGraceTarget(item);
                                      }}
                                    >
                                      <CalendarPlus className="h-3 w-3" /> Grace
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      disabled={!canWrite}
                                      className="h-7 px-2 text-[11px]"
                                      onClick={() => {
                                        const next = toggleVipDormancyExempt(item.accountId, actor);
                                        toast({
                                          title: next ? "VIP exemption enabled" : "VIP exemption removed",
                                          description: `${item.accountId} updated.`,
                                        });
                                      }}
                                    >
                                      <Star className="h-3 w-3" />
                                    </Button>
                                    {item.rawBreachEligible && (
                                      <Button
                                        size="sm"
                                        variant="destructive"
                                        disabled={!canWrite || !item.safeToSweep}
                                        title={
                                          item.safeToSweep
                                            ? "Archive dormant account"
                                            : item.protectionReasons.map((r) => r.label).join(", ")
                                        }
                                        className="h-7 gap-1 px-2 text-[11px]"
                                        onClick={() => setSweepTarget(item)}
                                      >
                                        <ArchiveX className="h-3 w-3" /> Sweep
                                      </Button>
                                    )}
                                  </div>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={!canWrite}
                                    className="h-7 gap-1 px-2 text-[11px]"
                                    onClick={() => {
                                      setReinstateReason("");
                                      setReinstateGraceDays("7");
                                      setReinstateTarget(item);
                                    }}
                                  >
                                    <RotateCcw className="h-3 w-3" /> Reinstate
                                  </Button>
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
          </TabsContent>

          {/* TAB 2: SWEEP HISTORY & DRY-RUNS */}
          <TabsContent value="history">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Sweep Execution &amp; Dry-Run Log</CardTitle>
                <CardDescription>
                  Audited record of dry-run simulations, bulk warning dispatches, manual/bulk sweeps, and appeal reinstatements.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y rounded-lg border p-0">
                {opsState.sweepRuns.map((run) => (
                  <div key={run.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={run.mode === "bulk_sweep" || run.mode === "manual_sweep" ? "destructive" : run.mode === "dry_run" ? "secondary" : "outline"} className="text-[10px] uppercase">
                          {run.mode.replace("_", " ")}
                        </Badge>
                        <span className="font-semibold">{run.actor}</span>
                        <span className="text-muted-foreground">
                          {run.accountsAffected} affected · {run.skippedProtected} protected skipped
                        </span>
                      </div>
                      <p className="text-muted-foreground">{run.summary}</p>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {new Date(run.at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: POLICY & CRON */}
          <TabsContent value="policy">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Dormancy Policy &amp; Auto-Sweeper Guardrails</CardTitle>
                <CardDescription>
                  Configure separate Eval vs. Funded thresholds, cumulative grace limits, safety locks, and nightly cron mode.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="in-eval" className="text-xs">Eval Threshold (Days)</Label>
                    <Input
                      id="in-eval"
                      type="number"
                      disabled={!canWrite}
                      value={policyDraft.evalThresholdDays}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, evalThresholdDays: Number(e.target.value) }))}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="in-funded" className="text-xs">Funded Threshold (Days)</Label>
                    <Input
                      id="in-funded"
                      type="number"
                      disabled={!canWrite}
                      value={policyDraft.fundedThresholdDays}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, fundedThresholdDays: Number(e.target.value) }))}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="in-grace" className="text-xs">Max Cumulative Grace (Days)</Label>
                    <Input
                      id="in-grace"
                      type="number"
                      disabled={!canWrite}
                      value={policyDraft.maxCumulativeGraceDays}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, maxCumulativeGraceDays: Number(e.target.value) }))}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Nightly Cron Mode</Label>
                    <Select
                      disabled={!canWrite}
                      value={policyDraft.cronMode}
                      onValueChange={(v) => setPolicyDraft((p) => ({ ...p, cronMode: v as "dry_run" | "auto_sweep" }))}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="dry_run">Dry-Run Report Only (Safe)</SelectItem>
                        <SelectItem value="auto_sweep">Auto-Sweep Safe Accounts</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium">Protect Accounts with Open Positions</p>
                      <p className="text-xs text-muted-foreground">Prevents archiving a live swinging position mid-trade.</p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.protectOpenPositions}
                      onCheckedChange={(v) => setPolicyDraft((p) => ({ ...p, protectOpenPositions: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t pt-3">
                    <div>
                      <p className="text-sm font-medium">Protect Funded Accounts with Unsettled Profit</p>
                      <p className="text-xs text-muted-foreground">Blocks archival until earned profit is withdrawn or formally waived.</p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.protectUnsettledProfit}
                      onCheckedChange={(v) => setPolicyDraft((p) => ({ ...p, protectUnsettledProfit: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t pt-3">
                    <div>
                      <p className="text-sm font-medium">Respect Active Account Pauses / Holiday Holds</p>
                      <p className="text-xs text-muted-foreground">Freezes dormancy timer for paused accounts synced from Account Pauses.</p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.protectPausedAccounts}
                      onCheckedChange={(v) => setPolicyDraft((p) => ({ ...p, protectPausedAccounts: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t pt-3">
                    <div>
                      <p className="text-sm font-medium">Require At Least One Prior Warning Before Sweep</p>
                      <p className="text-xs text-muted-foreground">Blocks sweeping any trader who has not received a Day 21/27/29 notification.</p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.requirePriorWarningBeforeSweep}
                      onCheckedChange={(v) => setPolicyDraft((p) => ({ ...p, requirePriorWarningBeforeSweep: v }))}
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button disabled={!canWrite} onClick={handleSavePolicy}>
                    <ShieldCheck className="me-1.5 h-4 w-4" /> Save Dormancy Policy
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* SINGLE SWEEP CONFIRMATION */}
      <AlertDialog open={Boolean(sweepTarget)} onOpenChange={(o) => !o && setSweepTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive dormant account {sweepTarget?.accountId}?</AlertDialogTitle>
            <AlertDialogDescription>
              {sweepTarget?.traderName} ({formatCurrency(sweepTarget?.accountSizeUsd ?? 0, tenant.currency)}) has been idle for {sweepTarget?.daysSinceLastTrade} days and passed all safety guards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={handleConfirmSingleSweep}
            >
              Confirm Dormancy Breach
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* GUARDED BULK SWEEP DIALOG */}
      <Dialog
        open={bulkSweepOpen}
        onOpenChange={(o) => {
          setBulkSweepOpen(o);
          if (!o) setBulkPhrase("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Bulk Dormancy Sweep ({safeSweepItems.length} account(s))</DialogTitle>
            <DialogDescription>
              Only safe-to-sweep accounts will be archived. Protected holds are skipped automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="font-semibold">
                Safe to archive ({safeSweepItems.length}):{" "}
                <span className="font-mono font-normal">
                  {safeSweepItems.map((i) => i.accountId).join(", ")}
                </span>
              </p>
              <p className="mt-1 text-muted-foreground">
                Protected holds skipped ({protectedHoldItems.length}):{" "}
                {protectedHoldItems.length > 0
                  ? protectedHoldItems.map((i) => i.accountId).join(", ")
                  : "None"}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bulk-sweep-phrase">
                Type <code className="font-mono font-bold">{bulkCheck.expectedPhrase}</code> to confirm
              </Label>
              <Input
                id="bulk-sweep-phrase"
                value={bulkPhrase}
                onChange={(e) => setBulkPhrase(e.target.value)}
                placeholder={bulkCheck.expectedPhrase}
                className="font-mono text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkSweepOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!canWrite || !bulkCheck.valid}
              onClick={handleConfirmBulkSweep}
            >
              Execute Bulk Sweep
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* FLEXIBLE GRACE EXTENSION DIALOG */}
      <Dialog open={Boolean(graceTarget)} onOpenChange={(o) => !o && setGraceTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Grant Grace Extension · {graceTarget?.accountId}</DialogTitle>
            <DialogDescription>
              Remaining cumulative grace allowance: {graceTarget?.remainingGraceAllowance ?? 0} day(s).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Duration</Label>
                <Select value={graceDays} onValueChange={(v) => setGraceDays(v as "7" | "14" | "30")}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">+7 days</SelectItem>
                    <SelectItem value="14">+14 days</SelectItem>
                    <SelectItem value="30">+30 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select value={graceCategory} onValueChange={setGraceCategory}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GRACE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grace-reason">Exemption Reason (min 8 chars) *</Label>
              <Textarea
                id="grace-reason"
                rows={2}
                value={graceReason}
                onChange={(e) => setGraceReason(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGraceTarget(null)}>
              Cancel
            </Button>
            <Button disabled={!canWrite} onClick={handleConfirmGrace}>
              Confirm +{graceDays}d Grace
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* REINSTATE ARCHIVED ACCOUNT DIALOG */}
      <Dialog open={Boolean(reinstateTarget)} onOpenChange={(o) => !o && setReinstateTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reinstate Archived Account · {reinstateTarget?.accountId}</DialogTitle>
            <DialogDescription>
              Re-enable {reinstateTarget?.traderName}'s account on the trading bridge with an optional grace window.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label>Attached Grace Window</Label>
              <Select
                value={reinstateGraceDays}
                onValueChange={(v) => setReinstateGraceDays(v as "0" | "7" | "14")}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">None (must trade today)</SelectItem>
                  <SelectItem value="7">+7 days</SelectItem>
                  <SelectItem value="14">+14 days</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reinstate-reason">Appeal / Reinstatement Reason (min 10 chars) *</Label>
              <Textarea
                id="reinstate-reason"
                rows={3}
                value={reinstateReason}
                onChange={(e) => setReinstateReason(e.target.value)}
                placeholder="e.g. Approved medical appeal ticket SUP-2026-412 with hospital documentation"
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReinstateTarget(null)}>
              Cancel
            </Button>
            <Button disabled={!canWrite} onClick={handleConfirmReinstate}>
              <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Confirm Reinstatement
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
