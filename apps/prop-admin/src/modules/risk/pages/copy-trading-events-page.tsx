"use client";

/**
 * Copy Trading Events Page — Cross-Account Surveillance, Confidence Scoring &
 * Persistent Adjudication Desk (`?view=copy-trading-events`).
 *
 * Pairs strictly distinct accounts sharing the same symbol & direction,
 * distinguishes third-party passing rings from same-trader mirrors, scores
 * confidence (0–100) from timing delta, lot parity, shared IP, and collusion
 * clusters, persists manual events & bulk actions, and escalates to Risk Cases.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { useClusterCases } from "@/lib/clusters-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantPositions,
  type Position,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { manualFailAccount } from "@/modules/trading/account-state-store";
import { createRiskCase } from "../risk-case-store";
import {
  DEFAULT_COPY_DETECTION_POLICY,
  buildCopyEventsCsvRows,
  buildCopyTradingEventsReport,
  filterAndSortCopyEvents,
  formatCloseDeltaSec,
  formatOpenDeltaMs,
  validateCopyDispositionReason,
  validateCopyPolicy,
  validateManualCopyEvent,
  type CopyConfidenceTier,
  type CopyDateRange,
  type CopyDetectionPolicy,
  type CopyEventStatus,
  type CopyScope,
  type CopySortKey,
  type CopyTradingEventRecord,
} from "../copy-trading-events-logic";
import {
  addManualCopyEvent,
  attachCopyEventRiskCase,
  bulkSetCopyEventStatus,
  reopenCopyEvent,
  resetCopyDetectionPolicy,
  setCopyEventDisposition,
  toggleCopyEventExpired,
  updateCopyDetectionPolicy,
  useCopyTradingEventsOpsState,
} from "../copy-trading-events-ops-store";

function tierTone(
  tier: CopyConfidenceTier,
): "danger" | "warning" | "info" | "muted" {
  switch (tier) {
    case "critical":
      return "danger";
    case "high":
      return "warning";
    case "medium":
      return "info";
    case "low":
    default:
      return "muted";
  }
}

function statusMeta(status: CopyEventStatus): {
  label: string;
  tone: "warning" | "danger" | "success" | "muted";
} {
  switch (status) {
    case "confirmed_fraud":
      return { label: "Confirmed Fraud", tone: "danger" };
    case "whitelisted":
      return { label: "Whitelisted", tone: "success" };
    case "dismissed":
      return { label: "Dismissed", tone: "muted" };
    case "expired":
      return { label: "Expired", tone: "muted" };
    case "pending":
    default:
      return { label: "Pending", tone: "warning" };
  }
}

export function CopyTradingEventsPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const ops = useCopyTradingEventsOpsState();
  const clusters = useClusterCases(tid);
  const positions = useMemo(() => getTenantPositions(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const accountById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );

  // Filters & selection
  const [search, setSearch] = useState("");
  const [symbolFilter, setSymbolFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | CopyScope>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | CopyEventStatus>("all");
  const [dateRange, setDateRange] = useState<CopyDateRange>("all");
  const [sortKey, setSortKey] = useState<CopySortKey>("confidence");
  const [selected, setSelected] = useState<string[]>([]);

  // Dialogs
  const [inspectId, setInspectId] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [pos1, setPos1] = useState("");
  const [pos2, setPos2] = useState("");
  const [addDeltaMs, setAddDeltaMs] = useState("450");
  const [addCloseSec, setAddCloseSec] = useState("6");
  const [addSharedIp, setAddSharedIp] = useState(true);
  const [addReasons, setAddReasons] = useState("");
  const [addExpired, setAddExpired] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [adjTarget, setAdjTarget] = useState<CopyTradingEventRecord | null>(null);
  const [adjStatus, setAdjStatus] = useState<"confirmed_fraud" | "whitelisted" | "dismissed">("confirmed_fraud");
  const [adjFailSlave, setAdjFailSlave] = useState(false);
  const [adjReason, setAdjReason] = useState("");
  const [adjError, setAdjError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<CopyDetectionPolicy>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const report = useMemo(
    () =>
      buildCopyTradingEventsReport({
        tenantId: tid,
        positions,
        accounts,
        clusters,
        manualEvents: ops.manualEvents,
        dispositionsByEventId: ops.dispositionsByEventId,
        policy: ops.policy,
      }),
    [tid, positions, accounts, clusters, ops.manualEvents, ops.dispositionsByEventId, ops.policy],
  );

  const inspectEvent = useMemo(
    () => report.events.find((e) => e.id === inspectId) ?? null,
    [report.events, inspectId],
  );

  const symbolsAvailable = useMemo(
    () => Array.from(new Set(report.events.map((e) => e.symbol))).sort(),
    [report.events],
  );

  const filteredEvents = useMemo(
    () =>
      filterAndSortCopyEvents(report.events, {
        search,
        symbol: symbolFilter,
        dateRange,
        scope: scopeFilter,
        status: statusFilter,
        tier: "all",
        sortKey,
      }),
    [report.events, search, symbolFilter, dateRange, scopeFilter, statusFilter, sortKey],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    symbolFilter !== "all" ||
    scopeFilter !== "all" ||
    statusFilter !== "all" ||
    dateRange !== "all" ||
    sortKey !== "confidence";

  const positionLabel = (p: Position): string => {
    const acct = accountById.get(p.accountId);
    const login = acct?.login ?? p.accountId;
    return `${p.side === "buy" ? "Long" : "Short"} ${p.symbol} · ${p.volume}L (#${login})`;
  };

  const handleSaveManual = () => {
    const p1 = positions.find((p) => p.id === pos1);
    const p2 = positions.find((p) => p.id === pos2);
    const err = validateManualCopyEvent({
      position1Id: pos1,
      position2Id: pos2,
      accountId1: p1?.accountId,
      accountId2: p2?.accountId,
      reasons: addReasons,
    });
    if (err) {
      setAddError(err);
      return;
    }
    const id = `cte-manual-${Date.now()}`;
    addManualCopyEvent(
      {
        id,
        tenantId: tid,
        position1Id: pos1,
        position2Id: pos2,
        openTimeDeltaMs: Math.max(0, Number(addDeltaMs) || 0),
        closeTimeDeltaSec: Math.max(0, Number(addCloseSec) || 0),
        sharedIpDetected: addSharedIp,
        reasons: addReasons.trim(),
        expired: addExpired,
        createdAt: new Date().toISOString(),
      },
      actor,
    );
    toast({
      title: "Copy event created",
      description: `Added ${id} to the surveillance queue.`,
    });
    setAddOpen(false);
    setPos1("");
    setPos2("");
    setAddReasons("");
    setAddExpired(false);
    setAddError(null);
  };

  const openAdjudicate = (ev: CopyTradingEventRecord) => {
    setAdjTarget(ev);
    setAdjStatus(
      ev.scope === "same_trader" ? "whitelisted" : "confirmed_fraud",
    );
    setAdjFailSlave(false);
    setAdjReason(ev.dispositionNote ?? "");
    setAdjError(null);
  };

  const handleConfirmAdjudication = () => {
    if (!adjTarget) return;
    const err = validateCopyDispositionReason(adjReason);
    if (err) {
      setAdjError(err);
      return;
    }
    const reason = adjReason.trim();
    if (adjStatus === "confirmed_fraud" && adjFailSlave) {
      manualFailAccount(
        adjTarget.accountId2,
        adjTarget.accountLogin2,
        `Confirmed copy trading fraud (${adjTarget.id}): ${reason}`,
      );
    }
    setCopyEventDisposition(
      adjTarget.id,
      `${adjTarget.accountLogin1} ↔ ${adjTarget.accountLogin2}`,
      {
        status: adjStatus,
        reason,
        actor,
        atIso: new Date().toISOString(),
      },
      actor,
    );
    toast({
      title: `Marked ${statusMeta(adjStatus).label}`,
      description: `${adjTarget.accountLogin1} ↔ ${adjTarget.accountLogin2}${adjStatus === "confirmed_fraud" && adjFailSlave ? " (slave account failed)" : ""}.`,
      variant: adjStatus === "confirmed_fraud" ? "destructive" : "default",
    });
    setAdjTarget(null);
    setAdjReason("");
    setAdjError(null);
  };

  const handleEscalate = (ev: CopyTradingEventRecord) => {
    if (!canConfigure) return;
    if (ev.escalatedCaseId) {
      navigate("risk-cases");
      return;
    }
    const created = createRiskCase(tid, {
      severity: ev.confidenceTier === "critical" ? "critical" : "high",
      traderId: ev.traderId2,
      traderName: ev.traderName2,
      signal: `Copy trading pair (${ev.id})`,
      signalDetail: `${ev.symbol} ${ev.side} · ${ev.accountLogin1} ↔ ${ev.accountLogin2} (${ev.scope}) · ${formatOpenDeltaMs(ev.openTimeDeltaMs)} open Δ · confidence ${ev.confidenceScore}/100 · combined P&L ${formatCurrency(ev.combinedPnlUsd, currency)}.`,
    });
    attachCopyEventRiskCase(ev.id, created.id, actor);
    toast({
      title: `Escalated to ${created.id}`,
      description: `Opened risk case for ${ev.accountLogin1} ↔ ${ev.accountLogin2}.`,
    });
  };

  const handleExportCsv = () => {
    const rows = buildCopyEventsCsvRows(filteredEvents);
    exportToCsv(
      rows,
      [
        { key: "id", header: "Event ID", value: (r) => r.id },
        { key: "symbol", header: "Symbol", value: (r) => r.symbol },
        { key: "side", header: "Side", value: (r) => r.side },
        { key: "scope", header: "Scope", value: (r) => r.scope },
        { key: "accountLogin1", header: "Login 1", value: (r) => r.accountLogin1 },
        { key: "traderName1", header: "Trader 1", value: (r) => r.traderName1 },
        { key: "accountLogin2", header: "Login 2", value: (r) => r.accountLogin2 },
        { key: "traderName2", header: "Trader 2", value: (r) => r.traderName2 },
        { key: "openTimeDeltaMs", header: "Open Delta (ms)", value: (r) => r.openTimeDeltaMs },
        { key: "closeTimeDeltaSec", header: "Close Delta (s)", value: (r) => r.closeTimeDeltaSec },
        { key: "lotRatioParityPct", header: "Lot Parity %", value: (r) => r.lotRatioParityPct },
        { key: "sharedIpDetected", header: "Shared IP", value: (r) => r.sharedIpDetected },
        { key: "eaCopierSuspected", header: "EA Copier", value: (r) => r.eaCopierSuspected },
        { key: "clusterOverlapCount", header: "Cluster Hits", value: (r) => r.clusterOverlapCount },
        { key: "confidenceScore", header: "Confidence Score", value: (r) => r.confidenceScore },
        { key: "confidenceTier", header: "Tier", value: (r) => r.confidenceTier },
        { key: "combinedPnlUsd", header: "Combined PnL", value: (r) => r.combinedPnlUsd },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "expired", header: "Expired", value: (r) => r.expired },
        { key: "dispositionActor", header: "Actor", value: (r) => r.dispositionActor },
        { key: "dispositionNote", header: "Rationale", value: (r) => r.dispositionNote },
        { key: "escalatedCaseId", header: "Risk Case ID", value: (r) => r.escalatedCaseId },
        { key: "createdAt", header: "Created At", value: (r) => r.createdAt },
      ],
      `copy-trading-events-${tid}-${Date.now()}.csv`,
    );
    toast({
      title: "Export complete",
      description: `Exported ${rows.length} copy trading event(s) with live statuses.`,
    });
  };

  const handleSavePolicy = () => {
    const err = validateCopyPolicy(draftPolicy);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateCopyDetectionPolicy(draftPolicy, actor);
    toast({
      title: "Detection rules updated",
      description: "Copy confidence scores and EA copier flags recalculated.",
    });
    setPolicyOpen(false);
    setPolicyError(null);
  };

  const columns: Column<CopyTradingEventRecord>[] = [
    {
      key: "pair",
      header: "Copy Pair (Account 1 ↔ Account 2)",
      cell: (e) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <Badge
              variant="outline"
              className={cn(
                "px-1 py-0 text-[9px] font-semibold uppercase",
                e.side === "buy"
                  ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                  : "border-rose-500/40 text-rose-700 dark:text-rose-400",
              )}
            >
              {e.side === "buy" ? "Long" : "Short"}
            </Badge>
            <span className="font-mono text-xs font-semibold">{e.symbol}</span>
            {e.isManual ? (
              <Badge variant="outline" className="px-1 py-0 text-[9px]">
                Manual
              </Badge>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            <button
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                navigate("trader-detail", { id: e.traderId1 });
              }}
              className="font-mono font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              #{e.accountLogin1}
            </button>
            <span className="text-muted-foreground">({e.traderName1})</span>
            <span className="text-muted-foreground">↔</span>
            <button
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                navigate("trader-detail", { id: e.traderId2 });
              }}
              className="font-mono font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              #{e.accountLogin2}
            </button>
            <span className="text-muted-foreground">({e.traderName2})</span>
          </div>
        </div>
      ),
      sortValue: (e) => `${e.symbol}-${e.accountLogin1}`,
    },
    {
      key: "signals",
      header: "Scope & Signals",
      cell: (e) => (
        <div className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={e.scope === "third_party" ? "danger" : "info"}>
            {e.scope === "third_party" ? "Third-Party" : "Same-Trader"}
          </StatusBadge>
          {e.eaCopierSuspected ? (
            <StatusBadge tone="danger">EA Copier</StatusBadge>
          ) : null}
          {e.sharedIpDetected ? (
            <StatusBadge tone="warning">Shared IP</StatusBadge>
          ) : null}
          {e.clusterOverlapCount > 0 ? (
            <StatusBadge tone="warning">Cluster</StatusBadge>
          ) : null}
        </div>
      ),
      sortValue: (e) => (e.scope === "third_party" ? 1 : 0),
    },
    {
      key: "timing",
      header: "Open Δ / Close Δ / Parity",
      cell: (e) => (
        <div className="flex flex-col items-end font-mono text-[11px] tabular-nums">
          <span
            className={cn(
              "font-semibold",
              e.eaCopierSuspected
                ? "text-rose-700 dark:text-rose-400"
                : "text-foreground",
            )}
          >
            {formatOpenDeltaMs(e.openTimeDeltaMs)} /{" "}
            {formatCloseDeltaSec(e.closeTimeDeltaSec)}
          </span>
          <span className="text-[10px] text-muted-foreground">
            Lot parity {e.lotRatioParityPct}%
          </span>
        </div>
      ),
      sortValue: (e) => e.openTimeDeltaMs,
      numeric: true,
    },
    {
      key: "confidence",
      header: "Confidence",
      cell: (e) => (
        <div className="flex flex-col items-end gap-0.5">
          <StatusBadge tone={tierTone(e.confidenceTier)}>
            {e.confidenceScore}/100
          </StatusBadge>
          <span className="text-[10px] capitalize text-muted-foreground">
            {e.confidenceTier}
          </span>
        </div>
      ),
      sortValue: (e) => e.confidenceScore,
      numeric: true,
    },
    {
      key: "pnl",
      header: "Combined P&L",
      cell: (e) => (
        <span
          className={cn(
            "font-mono text-xs font-semibold tabular-nums",
            e.combinedPnlUsd >= 0
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-rose-700 dark:text-rose-400",
          )}
        >
          {e.combinedPnlUsd >= 0 ? "+" : ""}
          {formatCurrency(e.combinedPnlUsd, currency)}
        </span>
      ),
      sortValue: (e) => Math.abs(e.combinedPnlUsd),
      numeric: true,
    },
    {
      key: "status",
      header: "Status / Expired",
      cell: (e) => {
        const sm = statusMeta(e.status);
        return (
          <div className="flex items-center gap-2">
            <StatusBadge tone={sm.tone}>{sm.label}</StatusBadge>
            <Switch
              checked={e.expired}
              disabled={!canConfigure}
              onCheckedChange={(checked) => {
                toggleCopyEventExpired(e.id, checked, actor);
                toast({
                  title: checked ? "Event expired" : "Event reactivated",
                  description: `${e.id} persisted as ${checked ? "expired" : "pending"}.`,
                });
              }}
              onClick={(ev) => ev.stopPropagation()}
              aria-label={`Toggle expired for ${e.id}`}
            />
          </div>
        );
      },
      sortValue: (e) => e.status,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (e) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={(ev) => {
              ev.stopPropagation();
              setInspectId(e.id);
            }}
          >
            <Eye className="h-3 w-3" />
            Inspect
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-[11px]"
            disabled={!canConfigure}
            onClick={(ev) => {
              ev.stopPropagation();
              openAdjudicate(e);
            }}
          >
            <ShieldCheck className="h-3 w-3" />
            Review
          </Button>
          <Button
            size="sm"
            variant={e.escalatedCaseId ? "secondary" : "outline"}
            className="h-7 gap-1 px-2 text-[11px]"
            disabled={!canConfigure && !e.escalatedCaseId}
            onClick={(ev) => {
              ev.stopPropagation();
              handleEscalate(e);
            }}
          >
            <ShieldAlert className="h-3 w-3" />
            {e.escalatedCaseId ? e.escalatedCaseId : "Escalate"}
          </Button>
        </div>
      ),
      width: "235px",
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Copy Trading Events"
        description="Synchronized cross-account same-direction fills with confidence scoring, third-party vs self-copy separation, bulk actions, and Risk Case escalation."
        icon={Copy}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                setDraftPolicy({ ...ops.policy });
                setPolicyError(null);
                setPolicyOpen(true);
              }}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Detection Rules
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              className="h-8 gap-1.5 text-xs"
              disabled={!canConfigure}
              onClick={() => {
                setAddError(null);
                setAddOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Add Copy Event
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 text-xs"
              onClick={() => navigate("risk-hub")}
            >
              Risk Hub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canConfigure ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span>{" "}
              permission is required to create events, adjudicate pairs, expire
              records, or update detection thresholds.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Pending Review"
            value={report.pendingCount}
            deltaLabel={`${report.totalEvents} total · ${report.criticalConfidenceCount} critical`}
            icon={Copy}
            tone={report.pendingCount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Third-Party Rings"
            value={report.thirdPartyCount}
            deltaLabel={`${report.eaCopierCount} sub-sec EA copier hits`}
            icon={AlertTriangle}
            tone={report.eaCopierCount > 0 ? "negative" : "warning"}
          />
          <MetricCard
            label="Confirmed Fraud"
            value={report.confirmedFraudCount}
            deltaLabel={`${report.whitelistedCount} whitelisted · ${report.expiredCount} expired`}
            icon={CheckCircle2}
            tone={report.confirmedFraudCount > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Accounts Flagged"
            value={report.accountsFlagged}
            deltaLabel="Pending or confirmed logins"
            icon={Users}
            tone={report.accountsFlagged > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Combined P&L at Stake"
            value={formatCurrency(report.combinedPnlAtStakeUsd, currency)}
            deltaLabel="Absolute pending exposure"
            icon={Wallet}
            tone="default"
          />
        </div>

        {/* Connected Surveillance Desks */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card px-3 py-2">
          <span className="me-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("copy-trading-analysis")}>
            Copy Analysis <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("correlation-clusters")}>
            Clusters <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("account-linkage-graph")}>
            Linkage Graph <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("account-ip-addresses")}>
            IP Trails <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("vpn-proxy-detection-dashboard")}>
            VPN / Proxy <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("inverse-trading-events")}>
            Inverse Events <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("trading-events")}>
            Event Rules <ArrowUpRight className="h-3 w-3" />
          </Button>
        </div>

        {/* Single Unified Filter & Sort Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-2.5">
          <div className="relative w-full md:w-56">
            <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol, login, trader…"
              className="h-8 ps-8 text-xs"
              aria-label="Search copy events"
            />
          </div>

          <Select value={symbolFilter} onValueChange={setSymbolFilter}>
            <SelectTrigger className="h-8 w-[125px] text-xs">
              <SelectValue placeholder="Symbol" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All symbols</SelectItem>
              {symbolsAvailable.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={scopeFilter}
            onValueChange={(v) => setScopeFilter(v as "all" | CopyScope)}
          >
            <SelectTrigger className="h-8 w-[145px] text-xs">
              <SelectValue placeholder="Scope" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All scopes</SelectItem>
              <SelectItem value="third_party">Third-Party Ring</SelectItem>
              <SelectItem value="same_trader">Same-Trader Mirror</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={statusFilter}
            onValueChange={(v) =>
              setStatusFilter(v as "all" | CopyEventStatus)
            }
          >
            <SelectTrigger className="h-8 w-[145px] text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="confirmed_fraud">Confirmed Fraud</SelectItem>
              <SelectItem value="whitelisted">Whitelisted</SelectItem>
              <SelectItem value="dismissed">Dismissed</SelectItem>
              <SelectItem value="expired">Expired</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={dateRange}
            onValueChange={(v) => setDateRange(v as CopyDateRange)}
          >
            <SelectTrigger className="h-8 w-[120px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All time</SelectItem>
              <SelectItem value="24h">Last 24h</SelectItem>
              <SelectItem value="7d">Last 7d</SelectItem>
              <SelectItem value="30d">Last 30d</SelectItem>
              <SelectItem value="90d">Last 90d</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sortKey}
            onValueChange={(v) => setSortKey(v as CopySortKey)}
          >
            <SelectTrigger className="h-8 w-[155px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="confidence">Sort: Confidence</SelectItem>
              <SelectItem value="open_delta">Sort: Tightest Δ</SelectItem>
              <SelectItem value="combined_pnl">Sort: Combined P&L</SelectItem>
              <SelectItem value="recent">Sort: Most Recent</SelectItem>
            </SelectContent>
          </Select>

          {hasActiveFilters ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 px-2 text-xs"
              onClick={() => {
                setSearch("");
                setSymbolFilter("all");
                setScopeFilter("all");
                setStatusFilter("all");
                setDateRange("all");
                setSortKey("confidence");
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </Button>
          ) : null}

          <span className="ms-auto text-xs text-muted-foreground">
            {filteredEvents.length} of {report.totalEvents} pairs
          </span>
        </div>

        {/* Real Working Bulk Actions Bar */}
        {selected.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-50 px-3 py-2 text-xs dark:bg-emerald-950/30">
            <ShieldAlert className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <span className="font-medium text-emerald-800 dark:text-emerald-300">
              {selected.length} selected
            </span>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              disabled={!canConfigure}
              onClick={() => {
                bulkSetCopyEventStatus(
                  selected,
                  "expired",
                  "Bulk expired from copy-trading events queue",
                  actor,
                );
                toast({
                  title: "Events expired",
                  description: `Marked ${selected.length} pair(s) expired and persisted.`,
                });
                setSelected([]);
              }}
            >
              Expire Selected
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              disabled={!canConfigure}
              onClick={() => {
                bulkSetCopyEventStatus(
                  selected,
                  "dismissed",
                  "Bulk dismissed as false positive",
                  actor,
                );
                toast({
                  title: "Events dismissed",
                  description: `Dismissed ${selected.length} pair(s) and persisted.`,
                });
                setSelected([]);
              }}
            >
              Dismiss Selected
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-[11px]"
              onClick={() => setSelected([])}
            >
              Clear
            </Button>
          </div>
        ) : null}

        {/* Copy Events Table (no duplicate searchableText) */}
        <div className="rounded-lg border bg-card">
          <DataTable
            columns={columns}
            data={filteredEvents}
            rowKey={(e) => e.id}
            selectable
            selectedIds={selected}
            onSelectionChange={setSelected}
            onRowClick={(e) => setInspectId(e.id)}
            pageSize={10}
            emptyTitle="No copy trading pairs match your filters"
            emptyDescription="Adjust filters or add a manual copy trading event pair."
          />
        </div>
      </PageContent>

      {/* Dialog 1: Add Manual Copy Event */}
      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) setAddError(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Copy Trading Event</DialogTitle>
            <DialogDescription>
              Link two positions from distinct accounts to track a synchronized
              copy pair. Persisted across reloads.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs">Position 1 (Master)</Label>
              <Select value={pos1} onValueChange={setPos1}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select master position…" />
                </SelectTrigger>
                <SelectContent>
                  {positions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {positionLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Position 2 (Slave)</Label>
              <Select value={pos2} onValueChange={setPos2}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select slave position…" />
                </SelectTrigger>
                <SelectContent>
                  {positions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {positionLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="add-open-ms" className="text-xs">
                  Open Time Delta (ms)
                </Label>
                <Input
                  id="add-open-ms"
                  type="number"
                  min="0"
                  value={addDeltaMs}
                  onChange={(e) => setAddDeltaMs(e.target.value)}
                  className="h-8 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="add-close-s" className="text-xs">
                  Close Time Delta (sec)
                </Label>
                <Input
                  id="add-close-s"
                  type="number"
                  min="0"
                  value={addCloseSec}
                  onChange={(e) => setAddCloseSec(e.target.value)}
                  className="h-8 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 rounded-md border bg-muted/30 px-3 py-2">
              <div className="flex items-center gap-2">
                <Switch
                  id="add-ip"
                  checked={addSharedIp}
                  onCheckedChange={setAddSharedIp}
                />
                <Label htmlFor="add-ip" className="text-xs">
                  Shared IP / ASN detected
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="add-exp"
                  checked={addExpired}
                  onCheckedChange={setAddExpired}
                />
                <Label htmlFor="add-exp" className="text-xs">
                  Mark expired
                </Label>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="add-reasons" className="text-xs">
                Forensic Rationale (min 8 chars)
              </Label>
              <Textarea
                id="add-reasons"
                rows={3}
                value={addReasons}
                onChange={(e) => {
                  setAddReasons(e.target.value);
                  if (addError) setAddError(null);
                }}
                placeholder="Explain synchronized fills, volume ratios, IP overlap, or EA signal evidence…"
                className="text-xs"
              />
            </div>

            {addError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {addError}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </Button>
            <Button size="sm" disabled={!canConfigure} onClick={handleSaveManual}>
              Save Copy Event
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Copy-Pair Forensic Inspector */}
      <Dialog
        open={!!inspectEvent}
        onOpenChange={(open) => {
          if (!open) setInspectId(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          {inspectEvent ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span className="font-mono">{inspectEvent.id}</span>
                  <StatusBadge tone={tierTone(inspectEvent.confidenceTier)}>
                    Confidence {inspectEvent.confidenceScore}/100
                  </StatusBadge>
                  <StatusBadge tone={statusMeta(inspectEvent.status).tone}>
                    {statusMeta(inspectEvent.status).label}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription>
                  {inspectEvent.symbol} {inspectEvent.side.toUpperCase()} ·{" "}
                  {inspectEvent.scope === "third_party"
                    ? "Third-Party Ring"
                    : "Same-Trader Mirror"}{" "}
                  · Open Δ {formatOpenDeltaMs(inspectEvent.openTimeDeltaMs)} ·
                  Close Δ {formatCloseDeltaSec(inspectEvent.closeTimeDeltaSec)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-md border p-3 text-xs">
                    <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                      Leg 1 (Master)
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        navigate("trader-detail", { id: inspectEvent.traderId1 })
                      }
                      className="mt-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {inspectEvent.traderName1}
                    </button>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      #{inspectEvent.accountLogin1} · {inspectEvent.phase1}
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-1 font-mono text-[11px] tabular-nums">
                      <div>
                        <span className="block text-[9px] text-muted-foreground">Vol</span>
                        {inspectEvent.volume1}L
                      </div>
                      <div>
                        <span className="block text-[9px] text-muted-foreground">Bal</span>
                        {formatCurrency(inspectEvent.balance1, currency)}
                      </div>
                      <div>
                        <span className="block text-[9px] text-muted-foreground">PnL</span>
                        {formatCurrency(inspectEvent.pnl1, currency)}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-md border p-3 text-xs">
                    <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                      Leg 2 (Slave)
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        navigate("trader-detail", { id: inspectEvent.traderId2 })
                      }
                      className="mt-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {inspectEvent.traderName2}
                    </button>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      #{inspectEvent.accountLogin2} · {inspectEvent.phase2}
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-1 font-mono text-[11px] tabular-nums">
                      <div>
                        <span className="block text-[9px] text-muted-foreground">Vol</span>
                        {inspectEvent.volume2}L
                      </div>
                      <div>
                        <span className="block text-[9px] text-muted-foreground">Bal</span>
                        {formatCurrency(inspectEvent.balance2, currency)}
                      </div>
                      <div>
                        <span className="block text-[9px] text-muted-foreground">PnL</span>
                        {formatCurrency(inspectEvent.pnl2, currency)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-md border bg-muted/20 p-3 text-xs">
                  <p className="font-semibold">Forensic Evidence</p>
                  <p className="text-muted-foreground">{inspectEvent.reasons}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      Lot parity {inspectEvent.lotRatioParityPct}%
                    </Badge>
                    {inspectEvent.eaCopierSuspected ? (
                      <StatusBadge tone="danger">Sub-sec EA Copier</StatusBadge>
                    ) : null}
                    {inspectEvent.sharedIpDetected ? (
                      <StatusBadge tone="warning">Shared IP / ASN</StatusBadge>
                    ) : null}
                    {inspectEvent.clusterOverlapCount > 0 ? (
                      <StatusBadge tone="warning">
                        {inspectEvent.clusterOverlapCount} Active Cluster(s)
                      </StatusBadge>
                    ) : null}
                  </div>
                </div>

                {inspectEvent.dispositionNote ? (
                  <div className="rounded-md border bg-background p-2.5 text-xs">
                    <strong>Audit ({inspectEvent.dispositionActor}):</strong>{" "}
                    {inspectEvent.dispositionNote}
                  </div>
                ) : null}
              </div>

              <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("copy-trading-analysis")}
                >
                  Open Copy Analysis
                  <ArrowUpRight className="ms-1 h-3 w-3" />
                </Button>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canConfigure}
                    onClick={() => {
                      const target = inspectEvent;
                      setInspectId(null);
                      openAdjudicate(target);
                    }}
                  >
                    Adjudicate
                  </Button>
                  <Button
                    size="sm"
                    disabled={!canConfigure && !inspectEvent.escalatedCaseId}
                    onClick={() => handleEscalate(inspectEvent)}
                  >
                    {inspectEvent.escalatedCaseId
                      ? `View ${inspectEvent.escalatedCaseId}`
                      : "Escalate Risk Case"}
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Adjudicate Copy Pair */}
      <Dialog
        open={!!adjTarget}
        onOpenChange={(open) => {
          if (!open) {
            setAdjTarget(null);
            setAdjError(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Adjudicate Copy Trading Pair</DialogTitle>
            <DialogDescription>
              {adjTarget
                ? `${adjTarget.accountLogin1} ↔ ${adjTarget.accountLogin2} (${adjTarget.symbol} ${adjTarget.side})`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label className="text-xs">Disposition</Label>
              <Select
                value={adjStatus}
                onValueChange={(v) =>
                  setAdjStatus(
                    v as "confirmed_fraud" | "whitelisted" | "dismissed",
                  )
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="confirmed_fraud">
                    Confirm Copy Trading Fraud
                  </SelectItem>
                  <SelectItem value="whitelisted">
                    Whitelist (Permitted Self-Copy)
                  </SelectItem>
                  <SelectItem value="dismissed">
                    Dismiss (False Positive)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {adjStatus === "confirmed_fraud" && adjTarget ? (
              <div className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs">
                <Checkbox
                  id="adj-fail-slave"
                  checked={adjFailSlave}
                  onCheckedChange={(v) => setAdjFailSlave(v === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="adj-fail-slave" className="leading-snug">
                  Immediately fail slave account{" "}
                  <strong className="font-mono">
                    #{adjTarget.accountLogin2}
                  </strong>{" "}
                  ({adjTarget.traderName2}) for confirmed copy-trading breach.
                </Label>
              </div>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="adj-cp-reason" className="text-xs">
                Mandatory Audit Rationale (min 8 chars)
              </Label>
              <Textarea
                id="adj-cp-reason"
                rows={3}
                value={adjReason}
                onChange={(e) => {
                  setAdjReason(e.target.value);
                  if (adjError) setAdjError(null);
                }}
                placeholder="Document trade log timing proof, IP match, or self-mirror ownership verification…"
                className="text-xs"
              />
              {adjError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {adjError}
                </p>
              ) : null}
            </div>
          </div>

          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div>
              {adjTarget && adjTarget.status !== "pending" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-xs"
                  disabled={!canConfigure}
                  onClick={() => {
                    reopenCopyEvent(adjTarget.id, actor);
                    toast({
                      title: "Event reopened",
                      description: `${adjTarget.id} moved back to pending.`,
                    });
                    setAdjTarget(null);
                  }}
                >
                  Reopen to Pending
                </Button>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAdjTarget(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant={adjStatus === "confirmed_fraud" ? "destructive" : "default"}
                disabled={!canConfigure}
                onClick={handleConfirmAdjudication}
              >
                Save Disposition
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 4: Detection Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Copy Detection Thresholds</DialogTitle>
            <DialogDescription>
              Tune open-delta sensitivity, sub-second EA copier detection, and
              same-trader self-copy scoring.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="cp-max-open" className="text-xs">
                Max Sync Open Delta (sec)
              </Label>
              <Input
                id="cp-max-open"
                type="number"
                min="1"
                max="600"
                disabled={!canConfigure}
                value={draftPolicy.maxOpenDeltaSec}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    maxOpenDeltaSec: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-ea-ms" className="text-xs">
                EA Copier Threshold (ms)
              </Label>
              <Input
                id="cp-ea-ms"
                type="number"
                min="50"
                max="10000"
                disabled={!canConfigure}
                value={draftPolicy.eaCopierMsThreshold}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    eaCopierMsThreshold: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-crit-score" className="text-xs">
                Critical Confidence Threshold (50–98)
              </Label>
              <Input
                id="cp-crit-score"
                type="number"
                min="50"
                max="98"
                disabled={!canConfigure}
                value={draftPolicy.minConfidenceCritical}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    minConfidenceCritical: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
              <Label htmlFor="cp-allow-self" className="text-xs">
                Allow Same-Trader Mirroring
              </Label>
              <Switch
                id="cp-allow-self"
                disabled={!canConfigure}
                checked={draftPolicy.allowSameTraderCopy}
                onCheckedChange={(checked) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    allowSameTraderCopy: checked,
                  }))
                }
              />
            </div>

            <p className="text-[10px] text-muted-foreground">
              Default: {DEFAULT_COPY_DETECTION_POLICY.maxOpenDeltaSec}s max sync,{" "}
              {DEFAULT_COPY_DETECTION_POLICY.eaCopierMsThreshold}ms EA copier,{" "}
              {DEFAULT_COPY_DETECTION_POLICY.minConfidenceCritical} critical.
            </p>

            {policyError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {policyError}
              </p>
            ) : null}
          </div>

          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canConfigure}
              onClick={() => {
                const next = resetCopyDetectionPolicy(actor);
                setDraftPolicy({ ...next });
                setPolicyError(null);
              }}
            >
              Reset Defaults
            </Button>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPolicyOpen(false)}
              >
                Close
              </Button>
              <Button
                size="sm"
                disabled={!canConfigure}
                onClick={handleSavePolicy}
              >
                Save Rules
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
