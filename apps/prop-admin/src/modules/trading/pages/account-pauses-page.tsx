"use client";

/**
 * Account Pause & Vacation-Mode Governance Desk (`?view=account-pauses`).
 *
 * Institutional prop-firm pause management:
 * - Tenant-keyed persistence (`account-pauses-store`) synced with real broker
 *   lock/unlock (`account-state-store`) and live cross-app intake (`useCrossAppPauses`)
 * - Configurable firm-wide Pause Policy & Guardrail Engine (max days, annual
 *   quota, flat-position requirement, eval/funded eligibility, broker auto-lock,
 *   auto-extend deadline)
 * - Category-aware cap counter-offers & audited overrides (medical, family
 *   emergency, restricted jurisdiction travel, compliance freeze)
 * - Active pause lifecycle controls (countdown, expiring <24h, expired awaiting
 *   resume, extend active pause, early/bulk resume)
 * - Bulk approve eligible / bulk resume expired, expandable audit trail,
 *   cross-module deep links, and CSV export
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Pause,
  PlayCircle,
  Plus,
  Settings2,
  XCircle,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts, getTenantPositions } from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { useCrossAppPauses } from "@/lib/platform/cross-app-intake";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  PAUSE_CATEGORY_META,
  REJECTION_REASON_PRESETS,
  buildEnrichedPauseRows,
  computePauseDeskMetrics,
  filterAndSortPauseRows,
  validatePauseApprovalInput,
  validatePauseCreationInput,
  validatePauseExtensionInput,
  validatePauseRejectionInput,
  type EnrichedPauseRow,
  type PauseCategory,
  type PauseQueueTab,
  type PauseRecordInput,
  type PauseSortKey,
} from "@/modules/trading/account-pauses-logic";
import {
  approvePauseRequest,
  bulkApproveEligiblePauses,
  bulkResumeExpiredPauses,
  createOperatorPauseRequest,
  extendActivePause,
  getTenantPauseSnapshot,
  rejectPauseRequest,
  resumePausedAccount,
  updatePausePolicy,
  useAccountPausesVersion,
} from "@/modules/trading/account-pauses-store";

function formatRemaining(hours: number): string {
  if (hours <= 0) return `${Math.abs(hours)}h overdue`;
  if (hours < 24) return `${hours}h left`;
  const days = Math.floor(hours / 24);
  const rem = hours % 24;
  return rem > 0 ? `${days}d ${rem}h left` : `${days}d left`;
}

function statusBadgeMeta(status: EnrichedPauseRow["effectiveStatus"]): {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
} {
  switch (status) {
    case "pending":
      return { label: "Pending Review", variant: "secondary" };
    case "active_paused":
      return { label: "Active Paused", variant: "default" };
    case "expiring_soon":
      return { label: "Expiring <24h", variant: "secondary" };
    case "expired_awaiting_resume":
      return { label: "Expired — Resume Ready", variant: "destructive" };
    case "resumed":
      return { label: "Resumed", variant: "outline" };
    case "rejected":
      return { label: "Rejected", variant: "destructive" };
  }
}

export function AccountPausesPage() {
  const { runtime, navigate } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "platform";
  const operatorName = runtime.user?.name ?? "Trading Ops";
  const caps = getTradingRoleCapabilities(runtime.user);
  const canWrite = caps.canWriteAccounts;
  const canExport = caps.canExportAccounts;

  const pausesVersion = useAccountPausesVersion();
  const crossAppRecords = useCrossAppPauses(tenantId);
  const accounts = useMemo(() => getTenantAccounts(tenantId), [tenantId]);
  const positions = useMemo(() => getTenantPositions(tenantId), [tenantId]);

  const snapshot = useMemo(() => {
    void pausesVersion;
    return getTenantPauseSnapshot(tenantId, accounts, positions);
  }, [tenantId, accounts, positions, pausesVersion]);

  const policy = snapshot.policy;

  const mergedRecords = useMemo<PauseRecordInput[]>(() => {
    const seen = new Set(crossAppRecords.map((r) => r.id));
    const list: PauseRecordInput[] = crossAppRecords.map((r) => ({
      id: r.id,
      accountId: r.accountId,
      accountLogin: r.accountLogin,
      accountName: r.accountName,
      traderName: r.traderName,
      days: r.days,
      until: r.until,
      status: r.status,
      reason: r.reason,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
      source: r.source,
      category: "vacation",
    }));
    for (const local of snapshot.localItems) {
      if (!seen.has(local.id)) list.push(local);
    }
    return list;
  }, [crossAppRecords, snapshot.localItems]);

  const rows = useMemo(
    () =>
      buildEnrichedPauseRows(
        mergedRecords,
        accounts,
        positions,
        policy,
        snapshot.overrides,
      ),
    [mergedRecords, accounts, positions, policy, snapshot.overrides],
  );

  const metrics = useMemo(() => computePauseDeskMetrics(rows), [rows]);

  // UI state
  const [showPolicy, setShowPolicy] = useState(false);
  const [tab, setTab] = useState<PauseQueueTab>("all");
  const [phaseFilter, setPhaseFilter] = useState<"all" | "phase-1" | "phase-2" | "funded">("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | PauseCategory>("all");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<PauseSortKey>("urgency");
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  // Dialog states
  const [approveTarget, setApproveTarget] = useState<EnrichedPauseRow | null>(null);
  const [approvedDaysStr, setApprovedDaysStr] = useState("7");
  const [allowCapOverride, setAllowCapOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [approveError, setApproveError] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<EnrichedPauseRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [extendTarget, setExtendTarget] = useState<EnrichedPauseRow | null>(null);
  const [extraDaysStr, setExtraDaysStr] = useState("3");
  const [extendReason, setExtendReason] = useState("");
  const [extendError, setExtendError] = useState<string | null>(null);

  const [resumeTarget, setResumeTarget] = useState<EnrichedPauseRow | null>(null);
  const [resumeNote, setResumeNote] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [newAccountId, setNewAccountId] = useState(() => accounts[0]?.id ?? "");
  const [newCategory, setNewCategory] = useState<PauseCategory>("vacation");
  const [newDays, setNewDays] = useState("7");
  const [newTicketRef, setNewTicketRef] = useState("");
  const [newNote, setNewNote] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  const filteredRows = useMemo(
    () =>
      filterAndSortPauseRows(rows, {
        tab,
        phase: phaseFilter,
        category: categoryFilter,
        query,
        sortBy,
      }),
    [rows, tab, phaseFilter, categoryFilter, query, sortBy],
  );

  const visibleIds = useMemo(() => filteredRows.map((r) => r.id), [filteredRows]);
  const selection = useRowSelection("account-pauses", visibleIds);
  const selectedRows = useMemo(
    () => filteredRows.filter((r) => selection.isSelected(r.id)),
    [filteredRows, selection],
  );

  const resetFilters = () => {
    setTab("all");
    setPhaseFilter("all");
    setCategoryFilter("all");
    setQuery("");
    setSortBy("urgency");
  };

  const openApproveDialog = (row: EnrichedPauseRow) => {
    const clamped =
      row.requestedDays > policy.maxDaysPerPause && !PAUSE_CATEGORY_META[row.category].overrideEligible
        ? policy.maxDaysPerPause
        : row.requestedDays;
    setApproveTarget(row);
    setApprovedDaysStr(String(clamped));
    setAllowCapOverride(false);
    setOverrideReason("");
    setApproveError(null);
  };

  const openRejectDialog = (row: EnrichedPauseRow) => {
    setRejectTarget(row);
    setRejectReason("");
    setRejectError(null);
  };

  const openExtendDialog = (row: EnrichedPauseRow) => {
    setExtendTarget(row);
    setExtraDaysStr("3");
    setExtendReason("");
    setExtendError(null);
  };

  const openResumeDialog = (row: EnrichedPauseRow) => {
    setResumeTarget(row);
    setResumeNote("");
  };

  const handleConfirmApprove = () => {
    if (!approveTarget) return;
    const days = Math.round(Number(approvedDaysStr));
    const err = validatePauseApprovalInput({
      row: approveTarget,
      approvedDays: days,
      policy,
      allowCapOverride,
      overrideReason,
    });
    if (err) {
      setApproveError(err);
      return;
    }
    const usedOverride = days > policy.maxDaysPerPause && allowCapOverride;
    approvePauseRequest({
      tenantId,
      row: approveTarget,
      approvedDays: days,
      overrideCapUsed: usedOverride,
      overrideReason: usedOverride ? overrideReason : undefined,
      policy,
      actor: operatorName,
    });
    toast({
      title: "Pause approved",
      description: `#${approveTarget.accountLogin} frozen for ${days}d${policy.autoLockBrokerOnApproval ? " · broker read-only lock synced" : ""}.`,
    });
    setApproveTarget(null);
  };

  const handleConfirmReject = () => {
    if (!rejectTarget) return;
    const err = validatePauseRejectionInput(rejectReason);
    if (err) {
      setRejectError(err);
      return;
    }
    rejectPauseRequest({
      tenantId,
      row: rejectTarget,
      reason: rejectReason,
      actor: operatorName,
    });
    toast({
      title: "Pause rejected",
      description: `#${rejectTarget.accountLogin}: ${rejectReason.trim()}`,
      variant: "destructive",
    });
    setRejectTarget(null);
  };

  const handleConfirmExtend = () => {
    if (!extendTarget) return;
    const extraDays = Math.round(Number(extraDaysStr));
    const err = validatePauseExtensionInput({ extraDays, reason: extendReason });
    if (err) {
      setExtendError(err);
      return;
    }
    extendActivePause({
      tenantId,
      row: extendTarget,
      extraDays,
      reason: extendReason,
      actor: operatorName,
    });
    toast({
      title: "Pause extended",
      description: `#${extendTarget.accountLogin} extended by +${extraDays} day(s).`,
    });
    setExtendTarget(null);
  };

  const handleConfirmResume = () => {
    if (!resumeTarget) return;
    resumePausedAccount({
      tenantId,
      row: resumeTarget,
      note: resumeNote,
      actor: operatorName,
    });
    toast({
      title: "Account resumed",
      description: `#${resumeTarget.accountLogin} trading access and day counters restored.`,
    });
    setResumeTarget(null);
  };

  const handleCreateSubmit = () => {
    const days = Math.round(Number(newDays));
    const err = validatePauseCreationInput({
      accountId: newAccountId,
      days,
      category: newCategory,
      note: newNote,
    });
    if (err) {
      setCreateError(err);
      return;
    }
    const acct = accounts.find((a) => a.id === newAccountId) ?? accounts[0];
    if (!acct) return;
    createOperatorPauseRequest({
      tenantId,
      account: acct,
      days,
      category: newCategory,
      ticketRef: newTicketRef,
      note: newNote,
      actor: operatorName,
    });
    toast({
      title: "Pause request queued",
      description: `#${acct.login} (${days}d · ${PAUSE_CATEGORY_META[newCategory].label}) added to review queue.`,
    });
    setCreateOpen(false);
    setNewDays("7");
    setNewTicketRef("");
    setNewNote("");
    setCreateError(null);
  };

  const handleBulkApprove = () => {
    const res = bulkApproveEligiblePauses({
      tenantId,
      rows: selectedRows,
      policy,
      actor: operatorName,
    });
    selection.clear();
    toast({
      title: "Bulk approval finished",
      description: `Approved ${res.approvedCount} eligible request(s)${res.skippedCount > 0 ? ` (${res.skippedCount} skipped due to guardrails)` : ""}.`,
    });
  };

  const handleBulkResume = () => {
    let count = 0;
    for (const r of selectedRows) {
      if (
        r.effectiveStatus === "active_paused" ||
        r.effectiveStatus === "expiring_soon" ||
        r.effectiveStatus === "expired_awaiting_resume"
      ) {
        resumePausedAccount({ tenantId, row: r, actor: operatorName });
        count += 1;
      }
    }
    selection.clear();
    toast({
      title: "Accounts resumed",
      description: `Restored trading access on ${count} paused account(s).`,
    });
  };

  const handleResumeAllExpired = () => {
    const count = bulkResumeExpiredPauses({ tenantId, rows, actor: operatorName });
    toast({
      title: "Expired pauses resumed",
      description: `Unlocked ${count} expired vacation-mode account(s).`,
    });
  };

  const handleExportCsv = (list: readonly EnrichedPauseRow[], label: string) => {
    exportToCsv(
      [...list],
      [
        { key: "id", header: "Request ID", value: (r) => r.id },
        { key: "trader", header: "Trader", value: (r) => r.traderName },
        { key: "login", header: "Account Login", value: (r) => r.accountLogin },
        { key: "phase", header: "Phase", value: (r) => r.phase },
        { key: "balance", header: "Balance USD", value: (r) => r.balance },
        { key: "category", header: "Category", value: (r) => PAUSE_CATEGORY_META[r.category].label },
        { key: "requestedDays", header: "Requested Days", value: (r) => r.requestedDays },
        { key: "approvedDays", header: "Approved Days", value: (r) => r.approvedDays ?? "" },
        { key: "status", header: "Effective Status", value: (r) => r.effectiveStatus },
        { key: "until", header: "Paused Until", value: (r) => r.until },
        { key: "override", header: "Cap Override Used", value: (r) => (r.overrideCapUsed ? "YES" : "NO") },
        { key: "ticket", header: "Ticket Ref", value: (r) => r.ticketRef ?? "" },
        { key: "reason", header: "Reason / Notes", value: (r) => r.reason ?? "" },
      ],
      `account-pauses-${label}-${Date.now()}.csv`,
    );
    recordAudit({
      action: "pause.export_csv",
      entity: "account",
      module: "trading",
      summary: `Exported ${list.length} account pause record(s) (${label})`,
      severity: "info",
    });
    toast({ title: "Pause ledger exported", description: `${list.length} rows exported.` });
  };

  const openPosByAccount = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of positions) map.set(p.accountId, (map.get(p.accountId) ?? 0) + 1);
    return map;
  }, [positions]);

  return (
    <Page>
      <PageHeader
        title="Account Pause Requests"
        description="Govern vacation-mode, medical, and restricted-travel account freezes — synchronized with broker read-only locks, inactivity counters, and cross-app Trader Portal intake."
        icon={Pause}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && metrics.expiredAwaitingResume > 0 ? (
              <Button size="sm" variant="destructive" onClick={handleResumeAllExpired} className="gap-1.5">
                <PlayCircle className="h-3.5 w-3.5" /> Resume All Expired ({metrics.expiredAwaitingResume})
              </Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => navigate("inactivity-sweeper")}>
              Inactivity Sweeper
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("trading-positions")}>
              Live Positions
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowPolicy((v) => !v)}
              className="gap-1.5"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Policy
              {showPolicy ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>
            {canExport ? (
              <Button size="sm" variant="outline" onClick={() => handleExportCsv(filteredRows, tab)} className="gap-1.5">
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
            ) : null}
            {canWrite ? (
              <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" /> Log Pause Request
              </Button>
            ) : null}
          </div>
        }
      />

      <PageContent className="space-y-4">
        {/* 5-Card Institutional KPI Strip */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <MetricCard
            label="Pending Review"
            value={metrics.pending}
            deltaLabel={`${metrics.slaOverdue} SLA overdue (>${policy.slaDecisionHours}h)`}
            icon={Clock}
            tone={metrics.slaOverdue > 0 ? "negative" : metrics.pending > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Active Paused"
            value={metrics.activePaused}
            deltaLabel={`$${(metrics.totalActiveFrozenCapitalUsd / 1000).toFixed(0)}K frozen · ${metrics.expiringSoon} <24h`}
            icon={Pause}
            tone="positive"
          />
          <MetricCard
            label="Expired — Resume Ready"
            value={metrics.expiredAwaitingResume}
            deltaLabel="Scheduled end date passed"
            icon={PlayCircle}
            tone={metrics.expiredAwaitingResume > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Guardrail Blocked"
            value={metrics.guardrailBlocked}
            deltaLabel="Open pos / cap / quota"
            icon={AlertTriangle}
            tone={metrics.guardrailBlocked > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Resumed & Rejected"
            value={`${metrics.resumed} / ${metrics.rejected}`}
            deltaLabel="Historical decisions"
            icon={XCircle}
          />
        </div>

        {/* Collapsible Firm-Wide Pause Policy & Guardrail Engine */}
        {showPolicy ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Firm-Wide Pause Policy &amp; Guardrail Engine</CardTitle>
              <CardDescription className="text-xs">
                Changes apply immediately to approval validation, broker locking, and challenge deadline extensions.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Max Days Per Pause</Label>
                <Select
                  value={String(policy.maxDaysPerPause)}
                  disabled={!canWrite}
                  onValueChange={(v) => updatePausePolicy(tenantId, { maxDaysPerPause: Number(v) }, operatorName)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[7, 14, 21, 30].map((d) => (
                      <SelectItem key={d} value={String(d)}>{d} days</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Max Pauses / Year</Label>
                <Select
                  value={String(policy.maxPausesPerYear)}
                  disabled={!canWrite}
                  onValueChange={(v) => updatePausePolicy(tenantId, { maxPausesPerYear: Number(v) }, operatorName)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4].map((n) => (
                      <SelectItem key={n} value={String(n)}>{n} per year</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center justify-between rounded-lg border p-2.5">
                <span>Require flat positions</span>
                <Switch
                  checked={policy.requireFlatPositions}
                  disabled={!canWrite}
                  onCheckedChange={(v) => updatePausePolicy(tenantId, { requireFlatPositions: v }, operatorName)}
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border p-2.5">
                <span>Auto-lock broker read-only</span>
                <Switch
                  checked={policy.autoLockBrokerOnApproval}
                  disabled={!canWrite}
                  onCheckedChange={(v) => updatePausePolicy(tenantId, { autoLockBrokerOnApproval: v }, operatorName)}
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border p-2.5">
                <span>Allow Evaluation pauses</span>
                <Switch
                  checked={policy.allowEvaluationPauses}
                  disabled={!canWrite}
                  onCheckedChange={(v) => updatePausePolicy(tenantId, { allowEvaluationPauses: v }, operatorName)}
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border p-2.5">
                <span>Allow Funded pauses</span>
                <Switch
                  checked={policy.allowFundedPauses}
                  disabled={!canWrite}
                  onCheckedChange={(v) => updatePausePolicy(tenantId, { allowFundedPauses: v }, operatorName)}
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border p-2.5 sm:col-span-2">
                <span>Auto-extend challenge deadline on approval (+7d cycle)</span>
                <Switch
                  checked={policy.autoExtendDeadline}
                  disabled={!canWrite}
                  onCheckedChange={(v) => updatePausePolicy(tenantId, { autoExtendDeadline: v }, operatorName)}
                />
              </label>
            </CardContent>
          </Card>
        ) : null}

        {/* Triage Tabs + Filters Toolbar */}
        <Card className="p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", `All (${metrics.total})`],
                  ["pending", `Pending (${metrics.pending})`],
                  ["active", `Active Paused (${metrics.activePaused + metrics.expiredAwaitingResume})`],
                  ["blocked", `Blocked (${metrics.guardrailBlocked})`],
                  ["resumed", `Resumed (${metrics.resumed})`],
                  ["rejected", `Rejected (${metrics.rejected})`],
                ] as const
              ).map(([id, label]) => (
                <Button
                  key={id}
                  size="sm"
                  variant={tab === id ? "default" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => setTab(id)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={selection.isAllSelected(visibleIds)}
                onCheckedChange={() => selection.toggleAll(visibleIds)}
                aria-label="Select all visible pause requests"
              />
              <span className="text-muted-foreground">Select all</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search trader, login, ticket ref, category…"
              className="h-8 min-w-[200px] flex-1 text-xs"
            />
            <Select value={phaseFilter} onValueChange={(v) => setPhaseFilter(v as typeof phaseFilter)}>
              <SelectTrigger className="h-8 w-[120px] text-xs" aria-label="Filter by phase">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All phases</SelectItem>
                <SelectItem value="phase-1">Phase 1</SelectItem>
                <SelectItem value="phase-2">Phase 2</SelectItem>
                <SelectItem value="funded">Funded</SelectItem>
              </SelectContent>
            </Select>
            <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v as typeof categoryFilter)}>
              <SelectTrigger className="h-8 w-[165px] text-xs" aria-label="Filter by category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {(Object.keys(PAUSE_CATEGORY_META) as PauseCategory[]).map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {PAUSE_CATEGORY_META[cat].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as PauseSortKey)}>
              <SelectTrigger className="h-8 w-[135px] text-xs" aria-label="Sort pauses">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="urgency">Urgency first</SelectItem>
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="remaining-asc">Soonest expiry</SelectItem>
                <SelectItem value="balance-desc">Highest balance</SelectItem>
              </SelectContent>
            </Select>
            {(tab !== "all" || phaseFilter !== "all" || categoryFilter !== "all" || query) ? (
              <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={resetFilters}>
                Clear
              </Button>
            ) : null}
          </div>

          {selection.count > 0 ? (
            <BulkActionsBar count={selection.count} total={filteredRows.length} onClear={selection.clear}>
              {canWrite ? (
                <>
                  <Button size="sm" className="h-7 text-xs" onClick={handleBulkApprove}>
                    <CheckCircle2 className="me-1 h-3 w-3" /> Approve Eligible
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={handleBulkResume}>
                    <PlayCircle className="me-1 h-3 w-3" /> Resume Selected
                  </Button>
                </>
              ) : null}
              {canExport ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => handleExportCsv(selectedRows, "selected")}
                >
                  <Download className="me-1 h-3 w-3" /> Export Selected
                </Button>
              ) : null}
            </BulkActionsBar>
          ) : null}
        </Card>

        {/* Pause Queue Cards */}
        {filteredRows.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
              <Pause className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium text-muted-foreground">
                No pause requests match the active filters
              </p>
              <Button size="sm" variant="outline" onClick={resetFilters}>
                Reset Filters
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredRows.map((row) => {
              const badge = statusBadgeMeta(row.effectiveStatus);
              const showAudit = expandedAuditId === row.id;
              return (
                <Card
                  key={row.id}
                  className={cn(
                    row.effectiveStatus === "expired_awaiting_resume"
                      ? "border-rose-500/40"
                      : row.effectiveStatus === "pending"
                        ? "border-amber-500/30"
                        : "",
                  )}
                >
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <Checkbox
                          className="mt-1"
                          checked={selection.isSelected(row.id)}
                          onCheckedChange={() => selection.toggle(row.id)}
                          aria-label={`Select pause request for ${row.accountLogin}`}
                        />
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-foreground">{row.traderName}</h3>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              #{row.accountLogin}
                            </Badge>
                            <Badge variant="outline" className="text-[10px]">
                              {row.platform} · {row.phase} · ${row.balance.toLocaleString()}
                            </Badge>
                            <Badge variant={badge.variant} className="text-[10px]">
                              {badge.label}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px]">
                              {PAUSE_CATEGORY_META[row.category].label}
                            </Badge>
                            {row.source === "cross-app-intake" ? (
                              <Badge variant="outline" className="text-[10px]">
                                demo transport
                              </Badge>
                            ) : null}
                            {row.overrideCapUsed ? (
                              <Badge variant="destructive" className="text-[10px]">
                                Cap Override
                              </Badge>
                            ) : null}
                          </div>

                          <p className="text-xs text-muted-foreground tabular-nums">
                            {row.approvedDays !== null && row.approvedDays !== row.requestedDays
                              ? `Approved ${row.approvedDays}d (req ${row.requestedDays}d)`
                              : `${row.requestedDays} day(s)`}
                            {row.extendedDays > 0 ? ` (+${row.extendedDays}d ext)` : ""} · Until{" "}
                            {new Date(row.until).toLocaleDateString()} · Quota used:{" "}
                            <span className="font-mono font-medium text-foreground">
                              {row.priorPausesUsed}/{policy.maxPausesPerYear} pauses ({row.priorPausedDaysUsed}d)
                            </span>
                            {row.ticketRef ? ` · Ref ${row.ticketRef}` : ""}
                          </p>

                          {row.reason ? (
                            <p className="text-xs text-muted-foreground">
                              {row.rawStatus === "rejected" ? "Rejection reason: " : "Notes: "}
                              <span className={row.rawStatus === "rejected" ? "text-destructive" : "text-foreground"}>
                                {row.reason}
                              </span>
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="text-end text-xs text-muted-foreground tabular-nums">
                        {(row.effectiveStatus === "active_paused" ||
                          row.effectiveStatus === "expiring_soon" ||
                          row.effectiveStatus === "expired_awaiting_resume") ? (
                          <div
                            className={cn(
                              "font-mono font-semibold",
                              row.effectiveStatus === "expired_awaiting_resume"
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600 dark:text-emerald-400",
                            )}
                          >
                            {formatRemaining(row.remainingHours)}
                          </div>
                        ) : (
                          <div>SLA: {row.slaHoursElapsed}h elapsed</div>
                        )}
                        <div className="text-[11px]">
                          Requested {new Date(row.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                    </div>

                    {/* Guardrail Banners */}
                    {row.guardrails.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {row.guardrails.map((g) => (
                          <div
                            key={g.code}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px]",
                              g.severity === "blocker"
                                ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
                            )}
                          >
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span className="font-semibold">{g.label}</span>
                            {g.code === "open-positions" ? (
                              <button
                                type="button"
                                onClick={() => navigate("trading-positions")}
                                className="ms-1 underline font-medium"
                              >
                                Inspect (${row.floatingPnlUsd.toFixed(0)} PnL)
                              </button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {/* Actions Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {row.effectiveStatus === "pending" && canWrite ? (
                          <>
                            <Button
                              size="sm"
                              disabled={!row.canApproveWithOverride && !row.canApproveDirectly}
                              onClick={() => openApproveDialog(row)}
                            >
                              <CheckCircle2 className="me-1 h-3.5 w-3.5" />
                              Review &amp; Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => openRejectDialog(row)}
                            >
                              <XCircle className="me-1 h-3.5 w-3.5" /> Reject
                            </Button>
                          </>
                        ) : null}

                        {(row.effectiveStatus === "active_paused" ||
                          row.effectiveStatus === "expiring_soon" ||
                          row.effectiveStatus === "expired_awaiting_resume") &&
                        canWrite ? (
                          <>
                            <Button
                              size="sm"
                              variant={row.effectiveStatus === "expired_awaiting_resume" ? "default" : "outline"}
                              onClick={() => openResumeDialog(row)}
                            >
                              <PlayCircle className="me-1 h-3.5 w-3.5" /> Resume Trading
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openExtendDialog(row)}
                            >
                              <CalendarPlus className="me-1 h-3.5 w-3.5" /> Extend Pause
                            </Button>
                          </>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px]"
                          onClick={() => setExpandedAuditId(showAudit ? null : row.id)}
                        >
                          Audit ({row.auditEvents.length})
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px]"
                          onClick={() => navigate("account-workspace", { id: row.accountId })}
                        >
                          <ExternalLink className="me-1 h-3 w-3" /> Workspace
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px]"
                          onClick={() => navigate("trader-detail", { id: row.traderId })}
                        >
                          Trader Profile
                        </Button>
                      </div>
                    </div>

                    {/* Expandable Per-Request Audit Trail */}
                    {showAudit ? (
                      <div className="rounded-lg border bg-muted/20 p-3 space-y-1.5 text-[11px]">
                        {row.auditEvents.map((ev) => (
                          <div key={ev.id} className="flex items-start justify-between gap-2">
                            <div>
                              <span className="font-mono font-semibold text-foreground">{ev.action}</span>{" "}
                              <span className="text-muted-foreground">({ev.actor}): {ev.detail}</span>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                              {new Date(ev.at).toISOString().slice(0, 16).replace("T", " ")}Z
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </PageContent>

      {/* Dialog 1: Approve / Counter-Offer Pause */}
      <Dialog open={Boolean(approveTarget)} onOpenChange={(o) => !o && setApproveTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Review &amp; Approve Pause</DialogTitle>
            <DialogDescription>
              {approveTarget?.traderName} (#{approveTarget?.accountLogin}) requested{" "}
              {approveTarget?.requestedDays}d ({approveTarget ? PAUSE_CATEGORY_META[approveTarget.category].label : ""}).
            </DialogDescription>
          </DialogHeader>
          {approveTarget ? (
            <div className="space-y-3 py-1 text-xs">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Approved Duration (days · policy max {policy.maxDaysPerPause}d — adjust to counter-offer)
                </Label>
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={approvedDaysStr}
                  onChange={(e) => setApprovedDaysStr(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>

              {Number(approvedDaysStr) > policy.maxDaysPerPause &&
              PAUSE_CATEGORY_META[approveTarget.category].overrideEligible ? (
                <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                  <label className="flex items-start gap-2 font-medium text-foreground">
                    <Checkbox
                      checked={allowCapOverride}
                      onCheckedChange={(v) => setAllowCapOverride(v === true)}
                      className="mt-0.5"
                    />
                    <span>
                      Authorize {PAUSE_CATEGORY_META[approveTarget.category].label} override (&gt;{policy.maxDaysPerPause}d)
                    </span>
                  </label>
                  <Textarea
                    rows={2}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Audit rationale (e.g. verified hospital note received on ticket)"
                    className="text-xs"
                  />
                </div>
              ) : null}

              <div className="rounded-lg border bg-muted/30 p-2.5 text-[11px] text-muted-foreground space-y-1">
                <div>• Broker auto-lock read-only: <strong>{policy.autoLockBrokerOnApproval ? "Enabled" : "Disabled"}</strong></div>
                <div>• Challenge deadline auto-extension: <strong>{policy.autoExtendDeadline ? "Enabled (+7d)" : "Disabled"}</strong></div>
              </div>

              {approveError ? <p className="text-xs text-destructive">{approveError}</p> : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveTarget(null)}>Cancel</Button>
            <Button onClick={handleConfirmApprove}>Approve &amp; Freeze Account</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Reject Pause with One-Click Presets */}
      <Dialog open={Boolean(rejectTarget)} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive">Reject Pause Request</DialogTitle>
            <DialogDescription>
              Reject {rejectTarget?.requestedDays}d request for {rejectTarget?.traderName} (#{rejectTarget?.accountLogin}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs">Quick Rejection Presets</Label>
              <div className="flex flex-wrap gap-1.5">
                {REJECTION_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRejectReason(preset)}
                    className="rounded-md border bg-muted/40 px-2 py-1 text-start text-[11px] hover:bg-muted"
                  >
                    {preset.slice(0, 44)}…
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Rejection Reason (required)</Label>
              <Textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why the request was declined so the trader can resubmit…"
                className="text-xs"
              />
            </div>
            {rejectError ? <p className="text-xs text-destructive">{rejectError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleConfirmReject}>Reject Pause</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Extend Active Pause */}
      <Dialog open={Boolean(extendTarget)} onOpenChange={(o) => !o && setExtendTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Extend Active Pause</DialogTitle>
            <DialogDescription>
              Add extra days to #{extendTarget?.accountLogin} (currently paused until{" "}
              {extendTarget ? new Date(extendTarget.until).toLocaleDateString() : ""}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs">Additional Days (1–14)</Label>
              <Input
                type="number"
                min={1}
                max={14}
                value={extraDaysStr}
                onChange={(e) => setExtraDaysStr(e.target.value)}
                className="h-9 font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Extension Rationale (required)</Label>
              <Textarea
                rows={2}
                value={extendReason}
                onChange={(e) => setExtendReason(e.target.value)}
                placeholder="e.g. Extended flight delay / updated medical note."
                className="text-xs"
              />
            </div>
            {extendError ? <p className="text-xs text-destructive">{extendError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExtendTarget(null)}>Cancel</Button>
            <Button onClick={handleConfirmExtend}>Extend Pause</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 4: Resume Paused Account */}
      <Dialog open={Boolean(resumeTarget)} onOpenChange={(o) => !o && setResumeTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Resume Trading Account</DialogTitle>
            <DialogDescription>
              Restore live trading access and unfreeze evaluation/inactivity day counters on #{resumeTarget?.accountLogin}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1 text-xs">
            <Label className="text-xs">Resume Note (optional)</Label>
            <Textarea
              rows={2}
              value={resumeNote}
              onChange={(e) => setResumeNote(e.target.value)}
              placeholder="e.g. Trader returned early and requested terminal unlock."
              className="text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResumeTarget(null)}>Cancel</Button>
            <Button onClick={handleConfirmResume}>Resume Live Trading</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 5: Log New Pause Request */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log Account Pause Request</DialogTitle>
            <DialogDescription>
              Queue a trader vacation, medical, or travel freeze request with category and audit metadata.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs">Trading Account</Label>
              <Select value={newAccountId} onValueChange={setNewAccountId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => {
                    const posCount = openPosByAccount.get(a.id) ?? 0;
                    return (
                      <SelectItem key={a.id} value={a.id}>
                        #{a.login} — {a.traderName} ({a.phase} · {posCount > 0 ? `${posCount} open` : "Flat"})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Category</Label>
                <Select value={newCategory} onValueChange={(v) => setNewCategory(v as PauseCategory)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PAUSE_CATEGORY_META) as PauseCategory[]).map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {PAUSE_CATEGORY_META[cat].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Duration (max {policy.maxDaysPerPause}d std)</Label>
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={newDays}
                  onChange={(e) => setNewDays(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Support Ticket Ref (optional)</Label>
              <Input
                value={newTicketRef}
                onChange={(e) => setNewTicketRef(e.target.value)}
                placeholder="e.g. ZD-51209"
                className="h-9 font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Notes / Documentation (optional)</Label>
              <Textarea
                rows={2}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Context for reviewer…"
                className="text-xs"
              />
            </div>
            {createError ? <p className="text-xs text-destructive">{createError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateSubmit}>Queue Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
