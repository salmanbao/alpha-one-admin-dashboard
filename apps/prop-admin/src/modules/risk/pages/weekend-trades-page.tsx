"use client";

/**
 * Weekend Trades Page — Prop-Firm Weekend Rollover & Closed-Session
 * Surveillance Desk (`?view=weekend-trades`).
 *
 * Separates closed-market FX/metals/indices risk from 24/7 crypto activity,
 * checks live Weekend Trading Pass add-on entitlements, distinguishes active
 * Friday-close rollover holds (Sunday gap risk) from anomalous weekend fills,
 * and supports persisted policy configuration, close-reason editing,
 * adjudication (waive, deduct profit, confirm hard breach), force-flatten,
 * bulk actions, soft-delete, and Risk Case escalation.
 */

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  Gavel,
  Lock,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { applyAccountIntervention } from "@/lib/account-interventions-store";
import {
  hasEntitlement,
  useAddOnVersion,
} from "@/lib/add-on-entitlements-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantPositions,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { manualFailAccount } from "@/modules/trading/account-state-store";
import { createRiskCase } from "../risk-case-store";
import {
  DEFAULT_WEEKEND_POLICY,
  buildWeekendTradesCsvRows,
  buildWeekendTradesReport,
  filterAndSortWeekendTrades,
  statusLabel,
  validateWeekendDispositionReason,
  validateWeekendPolicy,
  violationTypeLabel,
  type WeekendCloseReason,
  type WeekendDateRange,
  type WeekendPolicyConfig,
  type WeekendSortKey,
  type WeekendTradeRecord,
  type WeekendTradeState,
  type WeekendTradeStatus,
  type WeekendViolationType,
} from "../weekend-trades-logic";
import {
  attachWeekendTradeRiskCase,
  bulkDeleteWeekendTrades,
  bulkSetWeekendTradeStatus,
  deleteWeekendTrade,
  reopenWeekendTrade,
  resetWeekendPolicy,
  saveWeekendTradeCloseReason,
  setWeekendTradeDisposition,
  updateWeekendPolicy,
  useWeekendTradesOpsState,
} from "../weekend-trades-ops-store";

const CLOSE_REASONS: WeekendCloseReason[] = ["TP", "SL", "Manual", "System"];

function mapInterventionPhase(phase: string): "Phase 1" | "Phase 2" | "Funded" {
  if (phase === "funded") return "Funded";
  if (phase === "phase-2") return "Phase 2";
  return "Phase 1";
}

function formatUtcTimestamp(iso: string | null): string {
  if (!iso) return "Active (Open)";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }) + " UTC";
}

function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function statusBadgeTone(
  status: WeekendTradeStatus,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (status) {
    case "exempt_pass":
      return "success";
    case "waived":
      return "muted";
    case "profit_deducted":
      return "info";
    case "hard_breach":
      return "danger";
    case "pending":
    default:
      return "warning";
  }
}

function violationBadgeTone(
  violation: WeekendViolationType,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (violation) {
    case "closed_session_fill":
      return "danger";
    case "friday_rollover_hold":
      return "warning";
    case "crypto_24x7_exempt":
    default:
      return "success";
  }
}

function shortPhaseLabel(phase: string): string {
  if (phase === "funded") return "Funded";
  if (phase === "phase-2") return "Phase 2";
  if (phase === "phase-1") return "Phase 1";
  return phase;
}

export function WeekendTradesPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const addOnVersion = useAddOnVersion();
  const ops = useWeekendTradesOpsState();

  const positions = useMemo(() => getTenantPositions(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);

  const traderEmailsById = useMemo(
    () => new Map(traders.map((t) => [t.id, t.email])),
    [traders],
  );

  // Dynamically read live Weekend Trading Pass add-on entitlements.
  const entitledAccountIds = useMemo(() => {
    const ids = new Set<string>();
    for (const acc of accounts) {
      if (hasEntitlement(acc.traderId, acc.id, "weekend-trading")) {
        ids.add(acc.id);
      }
    }
    return ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, addOnVersion]);

  const report = useMemo(
    () =>
      buildWeekendTradesReport({
        tenantId: tid,
        positions,
        accounts,
        traderEmailsById,
        entitledAccountIds,
        overridesByTradeId: ops.overridesByTradeId,
        policy: ops.policy,
      }),
    [tid, positions, accounts, traderEmailsById, entitledAccountIds, ops.overridesByTradeId, ops.policy],
  );

  const uniqueSymbols = useMemo(() => {
    const set = new Set<string>();
    for (const t of report.trades) set.add(t.symbol);
    return Array.from(set).sort();
  }, [report.trades]);

  // Unified filters & sort
  const [search, setSearch] = useState("");
  const [violationFilter, setViolationFilter] = useState<"all" | WeekendViolationType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | WeekendTradeStatus>("all");
  const [stateFilter, setStateFilter] = useState<"all" | WeekendTradeState>("all");
  const [directionFilter, setDirectionFilter] = useState<"all" | "BUY" | "SELL">("all");
  const [symbolFilter, setSymbolFilter] = useState("all");
  const [dateRange, setDateRange] = useState<WeekendDateRange>("all");
  const [sortKey, setSortKey] = useState<WeekendSortKey>("gap_risk");

  const filtered = useMemo(
    () =>
      filterAndSortWeekendTrades(report.trades, {
        search,
        symbol: symbolFilter,
        direction: directionFilter,
        state: stateFilter,
        violationType: violationFilter,
        status: statusFilter,
        dateRange,
        sortKey,
      }),
    [
      report.trades,
      search,
      symbolFilter,
      directionFilter,
      stateFilter,
      violationFilter,
      statusFilter,
      dateRange,
      sortKey,
    ],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    violationFilter !== "all" ||
    statusFilter !== "all" ||
    stateFilter !== "all" ||
    directionFilter !== "all" ||
    symbolFilter !== "all" ||
    dateRange !== "all" ||
    sortKey !== "gap_risk";

  function clearFilters() {
    setSearch("");
    setViolationFilter("all");
    setStatusFilter("all");
    setStateFilter("all");
    setDirectionFilter("all");
    setSymbolFilter("all");
    setDateRange("all");
    setSortKey("gap_risk");
  }

  // Row selection for bulk actions
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedTrades = useMemo(
    () => filtered.filter((t) => selectedIdSet.has(t.id)),
    [filtered, selectedIdSet],
  );

  // Dialog states
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [draftCloseReason, setDraftCloseReason] = useState<WeekendCloseReason>("Manual");

  const [adjudicateId, setAdjudicateId] = useState<string | null>(null);
  const [adjudicateAction, setAdjudicateAction] = useState<
    "waived" | "profit_deducted" | "hard_breach"
  >("waived");
  const [adjudicateNote, setAdjudicateNote] = useState("");
  const [adjudicateError, setAdjudicateError] = useState<string | null>(null);

  const [bulkWaiveOpen, setBulkWaiveOpen] = useState(false);
  const [bulkWaiveNote, setBulkWaiveNote] = useState("");
  const [bulkWaiveError, setBulkWaiveError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState<WeekendPolicyConfig>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const inspectedTrade = useMemo(
    () => report.trades.find((t) => t.id === inspectId) ?? null,
    [report.trades, inspectId],
  );

  const adjudicatedTrade = useMemo(
    () => report.trades.find((t) => t.id === adjudicateId) ?? null,
    [report.trades, adjudicateId],
  );

  function openInspector(trade: WeekendTradeRecord) {
    setInspectId(trade.id);
    setDraftCloseReason(trade.closeReason);
  }

  function openAdjudicate(
    trade: WeekendTradeRecord,
    defaultAction: "waived" | "profit_deducted" | "hard_breach" = "waived",
  ) {
    setAdjudicateId(trade.id);
    setAdjudicateAction(defaultAction);
    setAdjudicateNote(trade.dispositionNote ?? "");
    setAdjudicateError(null);
  }

  function handleSaveCloseReason() {
    if (!inspectedTrade || !canConfigure) return;
    saveWeekendTradeCloseReason(inspectedTrade.id, draftCloseReason, actor);
    toast({
      title: "Close reason saved",
      description: `${inspectedTrade.symbol} (${inspectedTrade.id}) updated to ${draftCloseReason} and persisted.`,
    });
  }

  function handleForceFlatten(trade: WeekendTradeRecord) {
    if (!canConfigure) return;
    const reason = `Emergency weekend rollover flatten on ${trade.symbol} (${trade.accountNumber})`;
    try {
      applyAccountIntervention({
        accountId: trade.accountId,
        login: trade.accountNumber,
        currentPhase: mapInterventionPhase(trade.accountPhase),
        type: "flatten_all",
        reason,
        actor,
      });
    } catch {
      // Account may be synthetic in mock mode — still persist desk disposition.
    }
    setWeekendTradeDisposition({
      tradeId: trade.id,
      status: trade.isExemptByPolicy ? "exempt_pass" : "waived",
      note: `${reason} — position marked CLOSED (System).`,
      actor,
      forceFlattened: true,
    });
    toast({
      title: "Rollover position flattened",
      description: `${trade.symbol} on ${trade.accountNumber} flattened and logged to account interventions.`,
    });
  }

  function handleDeleteTrade(trade: WeekendTradeRecord) {
    if (!canConfigure) return;
    deleteWeekendTrade(trade.id, actor);
    setSelectedIds((prev) => prev.filter((id) => id !== trade.id));
    if (inspectId === trade.id) setInspectId(null);
    toast({
      title: "Monitoring record deleted",
      description: `${trade.id} soft-deleted from weekend monitoring with audit log.`,
    });
  }

  function handleEscalateToCase(trade: WeekendTradeRecord) {
    if (!canConfigure) return;
    if (trade.escalatedCaseId) {
      navigate("risk-cases");
      return;
    }
    const created = createRiskCase(tid, {
      severity:
        trade.violationType === "closed_session_fill" || trade.profit >= 1500
          ? "critical"
          : "high",
      traderId: trade.traderId,
      traderName: trade.traderName,
      signal:
        trade.violationType === "closed_session_fill"
          ? "Closed-session weekend fill"
          : "Weekend rollover hold violation",
      signalDetail: `${trade.symbol} ${trade.direction} ${trade.volume} lots on ${trade.accountNumber} (${shortPhaseLabel(trade.accountPhase)}). PnL ${formatCurrency(trade.profit, currency)}, Est. gap risk ${formatCurrency(trade.estimatedGapSlippageUsd, currency)}.`,
    });
    attachWeekendTradeRiskCase(trade.id, created.id, actor);
    toast({
      title: "Escalated to Risk Case",
      description: `Created ${created.id} for ${trade.traderName} (${trade.accountNumber}).`,
    });
  }

  function handleSubmitAdjudication() {
    if (!adjudicatedTrade || !canConfigure) return;
    const err = validateWeekendDispositionReason(adjudicateNote);
    if (err) {
      setAdjudicateError(err);
      return;
    }
    const trimmed = adjudicateNote.trim();

    if (adjudicateAction === "profit_deducted") {
      const deductionAmount = Math.max(0, adjudicatedTrade.profit);
      if (deductionAmount > 0) {
        try {
          applyAccountIntervention({
            accountId: adjudicatedTrade.accountId,
            login: adjudicatedTrade.accountNumber,
            currentPhase: mapInterventionPhase(adjudicatedTrade.accountPhase),
            type: "balance_adjust",
            deltaUsd: -deductionAmount,
            reason: `Weekend trade profit deduction (${adjudicatedTrade.symbol}): ${trimmed}`,
            actor,
          });
        } catch {
          // Proceed with persisted risk adjudication if account state is synthetic.
        }
      }
    } else if (adjudicateAction === "hard_breach") {
      try {
        manualFailAccount(
          adjudicatedTrade.accountId,
          adjudicatedTrade.accountNumber,
          `Weekend trading hard breach (${adjudicatedTrade.symbol}): ${trimmed}`,
        );
      } catch {
        // Proceed with persisted risk adjudication.
      }
    }

    setWeekendTradeDisposition({
      tradeId: adjudicatedTrade.id,
      status: adjudicateAction,
      note: trimmed,
      actor,
    });
    setAdjudicateId(null);
    setAdjudicateNote("");
    setAdjudicateError(null);
    toast({
      title: `Marked ${statusLabel(adjudicateAction)}`,
      description: `${adjudicatedTrade.symbol} (${adjudicatedTrade.accountNumber}) adjudicated and audited.`,
    });
  }

  function handleReopen(trade: WeekendTradeRecord) {
    if (!canConfigure) return;
    reopenWeekendTrade(trade.id, actor);
    if (adjudicateId === trade.id) {
      setAdjudicateId(null);
      setAdjudicateNote("");
    }
    toast({
      title: "Reopened to pending",
      description: `${trade.id} returned to pending review queue.`,
    });
  }

  function handleBulkWaive() {
    if (!canConfigure || selectedTrades.length === 0) return;
    const err = validateWeekendDispositionReason(bulkWaiveNote);
    if (err) {
      setBulkWaiveError(err);
      return;
    }
    const count = bulkSetWeekendTradeStatus({
      tradeIds: selectedTrades.map((t) => t.id),
      status: "waived",
      note: bulkWaiveNote.trim(),
      actor,
    });
    setBulkWaiveOpen(false);
    setBulkWaiveNote("");
    setBulkWaiveError(null);
    setSelectedIds([]);
    toast({
      title: `Waived ${count} trade(s)`,
      description: "Bulk waiver persisted and written to audit log.",
    });
  }

  function handleBulkDelete() {
    if (!canConfigure || selectedTrades.length === 0) return;
    const count = bulkDeleteWeekendTrades(
      selectedTrades.map((t) => t.id),
      actor,
    );
    setSelectedIds([]);
    toast({
      title: `Removed ${count} monitoring record(s)`,
      description: "Bulk soft-deletion persisted and written to audit log.",
    });
  }

  function openPolicyDialog() {
    setPolicyDraft(ops.policy);
    setPolicyError(null);
    setPolicyOpen(true);
  }

  function handleSavePolicy() {
    if (!canConfigure) return;
    const err = validateWeekendPolicy(policyDraft);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateWeekendPolicy(policyDraft, actor);
    setPolicyOpen(false);
    setPolicyError(null);
    toast({
      title: "Weekend policy updated",
      description: `Cutoff Fri ${policyDraft.fridayCutoffUtcHour}:00 UTC · Reopen Sun ${policyDraft.sundayReopenUtcHour}:00 UTC.`,
    });
  }

  function handleResetPolicy() {
    if (!canConfigure) return;
    resetWeekendPolicy(actor);
    setPolicyDraft(DEFAULT_WEEKEND_POLICY);
    setPolicyError(null);
    toast({
      title: "Weekend policy reset",
      description: "Restored default weekend cutoff and exemption settings.",
    });
  }

  function handleExportCsv() {
    const rows = buildWeekendTradesCsvRows(filtered);
    exportToCsv(`weekend-trades-${tid}.csv`, rows);
    toast({
      title: "Exported CSV",
      description: `${rows.length} weekend trade record(s) exported.`,
    });
  }

  function selectAdjacentInInspector(delta: -1 | 1) {
    if (!inspectedTrade || filtered.length === 0) return;
    const idx = filtered.findIndex((t) => t.id === inspectedTrade.id);
    if (idx === -1) return;
    const nextIdx = (idx + delta + filtered.length) % filtered.length;
    openInspector(filtered[nextIdx]);
  }

  const columns: Column<WeekendTradeRecord>[] = [
    {
      key: "trader",
      header: "Trader & Account",
      cell: (t) => (
        <div className="space-y-0.5">
          <button
            type="button"
            className="block text-left text-xs font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
            onClick={(e) => {
              e.stopPropagation();
              navigate("trader-detail", { id: t.traderId });
            }}
          >
            {t.traderName}
          </button>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="font-mono">{t.accountNumber}</span>
            <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
              {shortPhaseLabel(t.accountPhase)}
            </Badge>
          </div>
        </div>
      ),
    },
    {
      key: "instrument",
      header: "Instrument",
      cell: (t) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-semibold">{t.symbol}</span>
            <Badge
              variant="outline"
              className={cn(
                "px-1.5 py-0 text-[10px] font-medium",
                t.direction === "BUY"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-400",
              )}
            >
              {t.direction}
            </Badge>
          </div>
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {t.assetClass} · {t.volume.toFixed(2)} lots
          </div>
        </div>
      ),
    },
    {
      key: "violation",
      header: "Violation & Exemption",
      cell: (t) => (
        <div className="space-y-1">
          <StatusBadge tone={violationBadgeTone(t.violationType)}>
            {violationTypeLabel(t.violationType)}
          </StatusBadge>
          {t.isExemptByPolicy && t.exemptionReason ? (
            <div className="flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400">
              <Sparkles className="h-3 w-3 shrink-0" />
              <span className="truncate max-w-[180px]">{t.exemptionReason}</span>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "state",
      header: "State & Window",
      cell: (t) => (
        <div className="space-y-0.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            <StatusBadge tone={t.state === "OPEN" ? "warning" : "muted"}>
              {t.state}
            </StatusBadge>
            <span className="tabular-nums text-muted-foreground">
              {formatDuration(t.holdMs)}
            </span>
          </div>
          <div className="text-[10px] text-muted-foreground">
            {formatUtcTimestamp(t.openTime)}
          </div>
        </div>
      ),
    },
    {
      key: "pnl",
      header: "PnL / Gap Risk",
      numeric: true,
      cell: (t) => (
        <div className="space-y-0.5 text-right tabular-nums">
          <div
            className={cn(
              "text-xs font-semibold",
              t.profit > 0
                ? "text-emerald-700 dark:text-emerald-400"
                : t.profit < 0
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-foreground",
            )}
          >
            {t.profit > 0 ? "+" : ""}
            {formatCurrency(t.profit, currency)}
          </div>
          <div className="text-[10px] text-muted-foreground">
            Gap: {formatCurrency(t.estimatedGapSlippageUsd, currency)}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (t) => (
        <div className="space-y-1">
          <StatusBadge tone={statusBadgeTone(t.status)}>
            {statusLabel(t.status)}
          </StatusBadge>
          {t.escalatedCaseId ? (
            <div>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-700 underline-offset-2 hover:underline dark:text-amber-400"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("risk-cases");
                }}
              >
                <ShieldAlert className="h-3 w-3" />
                {t.escalatedCaseId}
              </button>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      numeric: true,
      cell: (t) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              openInspector(t);
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            Inspect
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            disabled={!canConfigure}
            onClick={(e) => {
              e.stopPropagation();
              openAdjudicate(t, t.profit > 0 ? "profit_deducted" : "waived");
            }}
          >
            <Gavel className="h-3.5 w-3.5" />
            Adjudicate
          </Button>
          <Button
            size="sm"
            variant={t.escalatedCaseId ? "secondary" : "ghost"}
            className="h-7 gap-1 px-2 text-xs"
            disabled={!canConfigure && !t.escalatedCaseId}
            onClick={(e) => {
              e.stopPropagation();
              handleEscalateToCase(t);
            }}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {t.escalatedCaseId ? "Case" : "Escalate"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Weekend Trades"
        description={`Surveillance for Friday ${ops.policy.fridayCutoffUtcHour}:00 UTC rollover holds, closed-session fills, Weekend Trading Pass exemptions, and 24/7 crypto classification.`}
        icon={CalendarClock}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={openPolicyDialog}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Weekend Policy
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
        {!canConfigure ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Read-only access — <strong>risk.configure</strong> permission is required to
              edit weekend policy, adjudicate violations, force-flatten rollovers, or delete
              monitoring entries.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Actionable Violations"
            value={report.actionableViolationsCount}
            icon={AlertTriangle}
            tone={report.actionableViolationsCount > 0 ? "warning" : "positive"}
            deltaLabel={`${report.totalTrades} monitored · ${formatCurrency(report.profitAtRiskUsd, currency)} profit at risk`}
          />
          <MetricCard
            label="Open Rollover Risk"
            value={report.openRolloverCount}
            icon={Activity}
            tone={report.openRolloverCount > 0 ? "negative" : "positive"}
            deltaLabel={`Active across Fri ${ops.policy.fridayCutoffUtcHour}:00 UTC cutoff`}
          />
          <MetricCard
            label="Policy / Pass Exempt"
            value={report.exemptCount}
            icon={Sparkles}
            tone="positive"
            deltaLabel={`Crypto 24/7 (${ops.policy.exemptCrypto24x7 ? "ON" : "OFF"}) · Pass (${ops.policy.exemptWeekendAddonHolders ? "ON" : "OFF"})`}
          />
          <MetricCard
            label="Deducted / Breaches"
            value={formatCurrency(report.deductedProfitUsd, currency)}
            icon={Wallet}
            tone={report.hardBreachCount > 0 ? "negative" : "default"}
            deltaLabel={`${report.hardBreachCount} hard breach${report.hardBreachCount === 1 ? "" : "es"} confirmed`}
          />
          <MetricCard
            label="Est. Weekend Gap Risk"
            value={formatCurrency(report.totalGapExposureUsd, currency)}
            icon={Zap}
            tone={report.totalGapExposureUsd > 5000 ? "warning" : "default"}
            deltaLabel={`Un-stopped Sun ${ops.policy.sundayReopenUtcHour}:00 UTC reopen exposure`}
          />
        </div>

        {/* Connected Desks Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Separator orientation="vertical" className="h-4" />
          {[
            { id: "trading-events", label: "Trading Events" },
            { id: "add-on-entitlements", label: "Weekend Pass Entitlements" },
            { id: "risk-addon-revenue", label: "Add-on Revenue" },
            { id: "execution-forensics", label: "Execution Forensics" },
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

        {/* Single Unified Filter & Sort Bar */}
        <div className="rounded-lg border bg-card p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Filter className="h-3.5 w-3.5" />
              <span>
                Showing <strong className="text-foreground">{filtered.length}</strong> of{" "}
                <strong className="text-foreground">{report.totalTrades}</strong> monitored
                trades
              </span>
              {entitledAccountIds.size > 0 ? (
                <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
                  {entitledAccountIds.size} Weekend Pass account{entitledAccountIds.size === 1 ? "" : "s"} active
                </Badge>
              ) : null}
            </div>
            {hasActiveFilters ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 gap-1 px-2 text-xs"
                onClick={clearFilters}
              >
                <X className="h-3.5 w-3.5" />
                Clear Filters
              </Button>
            ) : null}
          </div>

          <div className="grid gap-2 md:grid-cols-4 lg:grid-cols-8">
            <div className="relative md:col-span-2 lg:col-span-2">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search trader, account, symbol, order ID…"
                className="h-8 pl-8 text-xs"
              />
            </div>

            <Select
              value={violationFilter}
              onValueChange={(v) => setViolationFilter(v as "all" | WeekendViolationType)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Violation" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Violations</SelectItem>
                <SelectItem value="friday_rollover_hold">Friday Rollover</SelectItem>
                <SelectItem value="closed_session_fill">Closed-Session Fill</SelectItem>
                <SelectItem value="crypto_24x7_exempt">24/7 Crypto</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "all" | WeekendTradeStatus)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="pending">Pending Review</SelectItem>
                <SelectItem value="exempt_pass">Exempt (Policy/Pass)</SelectItem>
                <SelectItem value="waived">Waived</SelectItem>
                <SelectItem value="profit_deducted">Profit Deducted</SelectItem>
                <SelectItem value="hard_breach">Hard Breach</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={stateFilter}
              onValueChange={(v) => setStateFilter(v as "all" | WeekendTradeState)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="State" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All States</SelectItem>
                <SelectItem value="OPEN">OPEN (Live Risk)</SelectItem>
                <SelectItem value="CLOSED">CLOSED</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={directionFilter}
              onValueChange={(v) => setDirectionFilter(v as "all" | "BUY" | "SELL")}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Direction" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sides</SelectItem>
                <SelectItem value="BUY">BUY</SelectItem>
                <SelectItem value="SELL">SELL</SelectItem>
              </SelectContent>
            </Select>

            <Select value={symbolFilter} onValueChange={setSymbolFilter}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Symbol" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Symbols</SelectItem>
                {uniqueSymbols.map((sym) => (
                  <SelectItem key={sym} value={sym}>
                    {sym}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={dateRange}
              onValueChange={(v) => setDateRange(v as WeekendDateRange)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Range" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Time</SelectItem>
                <SelectItem value="7d">Last 7d</SelectItem>
                <SelectItem value="30d">Last 30d</SelectItem>
                <SelectItem value="90d">Last 90d</SelectItem>
                <SelectItem value="1y">Last 1y</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Sort by:</span>
              <Select
                value={sortKey}
                onValueChange={(v) => setSortKey(v as WeekendSortKey)}
              >
                <SelectTrigger className="h-7 w-[170px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="gap_risk">Est. Gap Risk (High → Low)</SelectItem>
                  <SelectItem value="profit">Profit (High → Low)</SelectItem>
                  <SelectItem value="recent">Most Recent Open</SelectItem>
                  <SelectItem value="hold_time">Longest Hold Time</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {selectedTrades.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="text-xs">
                  {selectedTrades.length} selected
                </Badge>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-xs"
                  disabled={!canConfigure}
                  onClick={() => {
                    setBulkWaiveNote("");
                    setBulkWaiveError(null);
                    setBulkWaiveOpen(true);
                  }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Waive Selected
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-7 gap-1 px-2 text-xs"
                      disabled={!canConfigure}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove Selected
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        Remove {selectedTrades.length} monitoring record(s)?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Selected entries will be soft-deleted from the weekend surveillance
                        table and logged to the audit trail. Underlying broker trades are
                        never affected.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={handleBulkDelete}
                        className="bg-rose-600 text-white hover:bg-rose-700"
                      >
                        Remove Selected
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => setSelectedIds([])}
                >
                  Clear
                </Button>
              </div>
            ) : null}
          </div>
        </div>

        {/* DataTable — single unified search bar above (NO searchableText prop) */}
        <div className="rounded-lg border bg-card">
          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(t) => t.id}
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onRowClick={(t) => openInspector(t)}
            pageSize={12}
            emptyTitle="No weekend trades match your filters"
            emptyDescription="Adjust filters or verify the active weekend window policy."
          />
        </div>
      </PageContent>

      {/* Dialog 1: Weekend Trade Forensic Inspector */}
      <Dialog
        open={inspectedTrade !== null}
        onOpenChange={(open) => {
          if (!open) setInspectId(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          {inspectedTrade ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>
                    {inspectedTrade.symbol} · {inspectedTrade.direction}
                  </span>
                  <StatusBadge tone={violationBadgeTone(inspectedTrade.violationType)}>
                    {violationTypeLabel(inspectedTrade.violationType)}
                  </StatusBadge>
                  <StatusBadge tone={statusBadgeTone(inspectedTrade.status)}>
                    {statusLabel(inspectedTrade.status)}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription>
                  {inspectedTrade.traderName} ({inspectedTrade.accountNumber} ·{" "}
                  {shortPhaseLabel(inspectedTrade.accountPhase)}) — {inspectedTrade.programName}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {inspectedTrade.isExemptByPolicy && inspectedTrade.exemptionReason ? (
                  <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      <strong>Policy Exempt:</strong> {inspectedTrade.exemptionReason}.
                      Weekend Trading Pass: {inspectedTrade.hasWeekendAddon ? "Active" : "Not purchased"}.
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      No active Weekend Trading Pass or policy exemption. Estimated Sunday
                      open gap risk:{" "}
                      <strong>
                        {formatCurrency(inspectedTrade.estimatedGapSlippageUsd, currency)}
                      </strong>
                      .
                    </span>
                  </div>
                )}

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      State / Asset Class
                    </dt>
                    <dd className="font-medium">
                      {inspectedTrade.state} · {inspectedTrade.assetClass.toUpperCase()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Volume
                    </dt>
                    <dd className="tabular-nums font-medium">
                      {inspectedTrade.volume.toFixed(2)} lots
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Hold Time
                    </dt>
                    <dd className="tabular-nums">{formatDuration(inspectedTrade.holdMs)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Open Time
                    </dt>
                    <dd className="text-muted-foreground">
                      {formatUtcTimestamp(inspectedTrade.openTime)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Open Price
                    </dt>
                    <dd className="tabular-nums">{inspectedTrade.openPrice}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Open Order ID
                    </dt>
                    <dd className="font-mono">{inspectedTrade.openOrderId}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Close Time
                    </dt>
                    <dd className="text-muted-foreground">
                      {formatUtcTimestamp(inspectedTrade.closeTime)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Close Price
                    </dt>
                    <dd className="tabular-nums">
                      {inspectedTrade.closePrice ?? "— (Open)"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Close Order ID
                    </dt>
                    <dd className="font-mono">{inspectedTrade.closeOrderId ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Stop Loss / Take Profit
                    </dt>
                    <dd className="tabular-nums">
                      {inspectedTrade.sl} / {inspectedTrade.tp}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Commission / Swap
                    </dt>
                    <dd className="tabular-nums">
                      {formatCurrency(inspectedTrade.commission, currency)} /{" "}
                      {formatCurrency(inspectedTrade.swap, currency)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      RR Ratio / PnL
                    </dt>
                    <dd
                      className={cn(
                        "tabular-nums font-semibold",
                        inspectedTrade.profit >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400",
                      )}
                    >
                      1:{inspectedTrade.rrRatio} ·{" "}
                      {inspectedTrade.profit >= 0 ? "+" : ""}
                      {formatCurrency(inspectedTrade.profit, currency)}
                    </dd>
                  </div>
                </dl>

                {inspectedTrade.dispositionNote ? (
                  <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
                    <div className="font-medium">
                      Latest Disposition ({inspectedTrade.dispositionActor ?? "Operator"})
                    </div>
                    <p className="mt-0.5 text-muted-foreground">
                      {inspectedTrade.dispositionNote}
                    </p>
                  </div>
                ) : null}

                <Separator />

                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[200px] flex-1 space-y-1.5">
                    <Label htmlFor="wt-close-reason">Close Reason (Persisted)</Label>
                    <Select
                      value={draftCloseReason}
                      onValueChange={(v) => setDraftCloseReason(v as WeekendCloseReason)}
                      disabled={!canConfigure}
                    >
                      <SelectTrigger id="wt-close-reason" className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CLOSE_REASONS.map((r) => (
                          <SelectItem key={r} value={r}>
                            {r === "TP"
                              ? "Take Profit (TP)"
                              : r === "SL"
                                ? "Stop Loss (SL)"
                                : r}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={!canConfigure}
                    onClick={handleSaveCloseReason}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Close Reason
                  </Button>
                  {inspectedTrade.state === "OPEN" ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      className="gap-1.5"
                      disabled={!canConfigure}
                      onClick={() => handleForceFlatten(inspectedTrade)}
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Force-Flatten Open Rollover
                    </Button>
                  ) : null}
                </div>
              </div>

              <DialogFooter className="flex-wrap items-center justify-between gap-2 sm:justify-between">
                <div className="flex items-center gap-2">
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="gap-1.5"
                        disabled={!canConfigure}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete weekend monitoring entry?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This record will be soft-deleted from the weekend surveillance
                          queue and logged to the audit trail. The underlying broker trade
                          remains untouched.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => handleDeleteTrade(inspectedTrade)}
                          className="bg-rose-600 text-white hover:bg-rose-700"
                        >
                          Delete Record
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>

                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    onClick={() => selectAdjacentInInspector(-1)}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Prev
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    onClick={() => selectAdjacentInInspector(1)}
                  >
                    Next
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={!canConfigure && !inspectedTrade.escalatedCaseId}
                    onClick={() => handleEscalateToCase(inspectedTrade)}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {inspectedTrade.escalatedCaseId ? "Open Case" : "Escalate"}
                  </Button>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    disabled={!canConfigure}
                    onClick={() => {
                      const target = inspectedTrade;
                      setInspectId(null);
                      openAdjudicate(
                        target,
                        target.profit > 0 ? "profit_deducted" : "waived",
                      );
                    }}
                  >
                    <Gavel className="h-3.5 w-3.5" />
                    Adjudicate
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Adjudicate Weekend Trade */}
      <Dialog
        open={adjudicatedTrade !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAdjudicateId(null);
            setAdjudicateError(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          {adjudicatedTrade ? (
            <>
              <DialogHeader>
                <DialogTitle>Adjudicate Weekend Trade</DialogTitle>
                <DialogDescription>
                  {adjudicatedTrade.traderName} · {adjudicatedTrade.accountNumber} ·{" "}
                  {adjudicatedTrade.symbol} {adjudicatedTrade.direction} (
                  {formatCurrency(adjudicatedTrade.profit, currency)})
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="wt-disposition-select">Enforcement Action</Label>
                  <Select
                    value={adjudicateAction}
                    onValueChange={(v) =>
                      setAdjudicateAction(
                        v as "waived" | "profit_deducted" | "hard_breach",
                      )
                    }
                  >
                    <SelectTrigger id="wt-disposition-select" className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="waived">
                        Waive / Excuse (No Penalty)
                      </SelectItem>
                      <SelectItem value="profit_deducted">
                        Deduct Restricted Weekend Profit (
                        {formatCurrency(Math.max(0, adjudicatedTrade.profit), currency)})
                      </SelectItem>
                      <SelectItem value="hard_breach">
                        Confirm Hard Breach (Fail Account)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    {adjudicateAction === "profit_deducted"
                      ? "Logs a negative balance adjustment via account interventions and preserves account status."
                      : adjudicateAction === "hard_breach"
                        ? "Triggers manual account failure via account-state-store and emits lifecycle breach events."
                        : "Marks this weekend trade waived with mandatory compliance rationale."}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wt-disposition-note">
                    Audit Rationale (min 8 characters)
                  </Label>
                  <Textarea
                    id="wt-disposition-note"
                    value={adjudicateNote}
                    onChange={(e) => {
                      setAdjudicateNote(e.target.value);
                      if (adjudicateError) setAdjudicateError(null);
                    }}
                    placeholder="Document rule citation, LP gap verification, or add-on entitlement review…"
                    rows={3}
                  />
                  {adjudicateError ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {adjudicateError}
                    </p>
                  ) : null}
                </div>
              </div>

              <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
                <div>
                  {adjudicatedTrade.status !== "pending" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="gap-1.5"
                      onClick={() => handleReopen(adjudicatedTrade)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reopen to Pending
                    </Button>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setAdjudicateId(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant={
                      adjudicateAction === "hard_breach" ? "destructive" : "default"
                    }
                    onClick={handleSubmitAdjudication}
                  >
                    Confirm Adjudication
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Bulk Waive Rationale */}
      <Dialog
        open={bulkWaiveOpen}
        onOpenChange={(open) => {
          setBulkWaiveOpen(open);
          if (!open) setBulkWaiveError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Waive {selectedTrades.length} Selected Trade(s)</DialogTitle>
            <DialogDescription>
              Provide a shared audit rationale persisted across all selected entries.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="wt-bulk-note">Audit Rationale (min 8 characters)</Label>
            <Textarea
              id="wt-bulk-note"
              value={bulkWaiveNote}
              onChange={(e) => {
                setBulkWaiveNote(e.target.value);
                if (bulkWaiveError) setBulkWaiveError(null);
              }}
              placeholder="e.g. Verified bridge timestamp drift during Sunday LP rollover maintenance…"
              rows={3}
            />
            {bulkWaiveError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {bulkWaiveError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setBulkWaiveOpen(false)}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleBulkWaive}>
              Waive Selected
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 4: Weekend Window & Exemption Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Weekend Window & Exemption Policy</DialogTitle>
            <DialogDescription>
              Define the UTC market-closed window and automatic prop-firm exemptions.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="wt-fri-cutoff">Friday Cutoff (UTC Hour)</Label>
                <Input
                  id="wt-fri-cutoff"
                  type="number"
                  min={12}
                  max={23}
                  step={1}
                  disabled={!canConfigure}
                  value={policyDraft.fridayCutoffUtcHour}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      fridayCutoffUtcHour: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wt-sun-reopen">Sunday Reopen (UTC Hour)</Label>
                <Input
                  id="wt-sun-reopen"
                  type="number"
                  min={18}
                  max={23}
                  step={1}
                  disabled={!canConfigure}
                  value={policyDraft.sundayReopenUtcHour}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      sundayReopenUtcHour: Number(e.target.value),
                    }))
                  }
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label className="text-xs font-medium">Exempt 24/7 Crypto Assets</Label>
                  <p className="text-[11px] text-muted-foreground">
                    Auto-exempt BTC, ETH, SOL, and other continuous crypto pairs.
                  </p>
                </div>
                <Switch
                  disabled={!canConfigure}
                  checked={policyDraft.exemptCrypto24x7}
                  onCheckedChange={(checked) =>
                    setPolicyDraft((prev) => ({ ...prev, exemptCrypto24x7: checked }))
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label className="text-xs font-medium">
                    Exempt Weekend Trading Pass Holders
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Honor active &quot;weekend-trading&quot; add-on entitlements live.
                  </p>
                </div>
                <Switch
                  disabled={!canConfigure}
                  checked={policyDraft.exemptWeekendAddonHolders}
                  onCheckedChange={(checked) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      exemptWeekendAddonHolders: checked,
                    }))
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label className="text-xs font-medium">
                    Exempt Evaluation Phases (P1 / P2)
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Restrict weekend holding enforcement to funded accounts only.
                  </p>
                </div>
                <Switch
                  disabled={!canConfigure}
                  checked={policyDraft.exemptEvaluationPhases}
                  onCheckedChange={(checked) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      exemptEvaluationPhases: checked,
                    }))
                  }
                />
              </div>
            </div>

            {policyError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{policyError}</p>
            ) : null}
          </div>

          <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canConfigure}
              onClick={handleResetPolicy}
            >
              Reset Defaults
            </Button>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setPolicyOpen(false)}>
                Close
              </Button>
              <Button size="sm" disabled={!canConfigure} onClick={handleSavePolicy}>
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
