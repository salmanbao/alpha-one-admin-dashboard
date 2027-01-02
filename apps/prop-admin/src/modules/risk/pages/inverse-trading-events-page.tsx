"use client";

/**
 * Inverse Trading Events Page — Cross-Account Opposite-Side Hedging &
 * Pass-Guarantee Arbitrage Surveillance Desk (`?view=inverse-trading-events`).
 *
 * Strictly pairs BUY and SELL positions sharing the exact same symbol across
 * distinct accounts, classifies typology (`funded_extraction`,
 * `eval_pass_guarantee`, `cross_phase_arb`), scores abuse (0–100), tracks
 * volume offset % and winning-leg exposure, and provides real persisted
 * adjudication (with optional fail-winning / fail-both enforcement) plus Risk
 * Case escalation.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Eye,
  Lock,
  Plus,
  Repeat,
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
  DEFAULT_INVERSE_DETECTION_POLICY,
  buildInverseEventsCsvRows,
  buildInverseTradingEventsReport,
  filterAndSortInverseEvents,
  formatDeltaSec,
  typologyLabel,
  validateInverseDispositionReason,
  validateInversePolicy,
  validateManualInverseEvent,
  type HedgeConfidenceTier,
  type HedgeEnforcement,
  type HedgeScope,
  type HedgeTypology,
  type InverseDateRange,
  type InverseDetectionPolicy,
  type InverseEventStatus,
  type InverseSortKey,
  type InverseTradingEventRecord,
} from "../inverse-trading-events-logic";
import {
  addManualInverseEvent,
  attachInverseEventRiskCase,
  bulkSetInverseEventStatus,
  reopenInverseEvent,
  resetInverseDetectionPolicy,
  setInverseEventDisposition,
  toggleInverseEventExpired,
  updateInverseDetectionPolicy,
  useInverseTradingEventsOpsState,
} from "../inverse-trading-events-ops-store";

function tierTone(
  tier: HedgeConfidenceTier,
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

function statusMeta(status: InverseEventStatus): {
  label: string;
  tone: "warning" | "danger" | "muted";
} {
  switch (status) {
    case "confirmed_hedge":
      return { label: "Confirmed Hedge", tone: "danger" };
    case "dismissed":
      return { label: "Dismissed", tone: "muted" };
    case "expired":
      return { label: "Expired", tone: "muted" };
    case "pending":
    default:
      return { label: "Pending", tone: "warning" };
  }
}

export function InverseTradingEventsPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const ops = useInverseTradingEventsOpsState();
  const clusters = useClusterCases(tid);
  const positions = useMemo(() => getTenantPositions(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const accountById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );

  const longPositions = useMemo(
    () => positions.filter((p) => p.side === "buy"),
    [positions],
  );
  const shortPositions = useMemo(
    () => positions.filter((p) => p.side === "sell"),
    [positions],
  );

  // Filters & selection
  const [search, setSearch] = useState("");
  const [symbolFilter, setSymbolFilter] = useState("all");
  const [typologyFilter, setTypologyFilter] = useState<"all" | HedgeTypology>("all");
  const [scopeFilter] = useState<"all" | HedgeScope>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | InverseEventStatus>("all");
  const [dateRange, setDateRange] = useState<InverseDateRange>("all");
  const [sortKey, setSortKey] = useState<InverseSortKey>("abuse_score");
  const [selected, setSelected] = useState<string[]>([]);

  // Dialogs
  const [inspectId, setInspectId] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [buyId, setBuyId] = useState("");
  const [sellId, setSellId] = useState("");
  const [addOpenSec, setAddOpenSec] = useState("5");
  const [addCloseSec, setAddCloseSec] = useState("8");
  const [addSharedIp, setAddSharedIp] = useState(true);
  const [addReasons, setAddReasons] = useState("");
  const [addExpired, setAddExpired] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [adjTarget, setAdjTarget] = useState<InverseTradingEventRecord | null>(null);
  const [adjStatus, setAdjStatus] = useState<"confirmed_hedge" | "dismissed">("confirmed_hedge");
  const [adjEnforcement, setAdjEnforcement] = useState<HedgeEnforcement>("fail_both");
  const [adjReason, setAdjReason] = useState("");
  const [adjError, setAdjError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<InverseDetectionPolicy>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const report = useMemo(
    () =>
      buildInverseTradingEventsReport({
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
      filterAndSortInverseEvents(report.events, {
        search,
        symbol: symbolFilter,
        dateRange,
        typology: typologyFilter,
        scope: scopeFilter,
        status: statusFilter,
        sortKey,
      }),
    [report.events, search, symbolFilter, dateRange, typologyFilter, scopeFilter, statusFilter, sortKey],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    symbolFilter !== "all" ||
    typologyFilter !== "all" ||
    statusFilter !== "all" ||
    dateRange !== "all" ||
    sortKey !== "abuse_score";

  const positionLabel = (p: Position): string => {
    const login = accountById.get(p.accountId)?.login ?? p.accountId;
    return `${p.side === "buy" ? "Long" : "Short"} ${p.symbol} · ${p.volume}L (#${login})`;
  };

  const handleSaveManual = () => {
    const bp = positions.find((p) => p.id === buyId);
    const sp = positions.find((p) => p.id === sellId);
    const err = validateManualInverseEvent({
      buyPositionId: buyId,
      sellPositionId: sellId,
      buyAccountId: bp?.accountId,
      sellAccountId: sp?.accountId,
      buySymbol: bp?.symbol,
      sellSymbol: sp?.symbol,
      reasons: addReasons,
    });
    if (err) {
      setAddError(err);
      return;
    }
    const id = `ite-manual-${Date.now()}`;
    addManualInverseEvent(
      {
        id,
        tenantId: tid,
        buyPositionId: buyId,
        sellPositionId: sellId,
        openTimeDeltaSec: Math.max(0, Number(addOpenSec) || 0),
        closeTimeDeltaSec: Math.max(0, Number(addCloseSec) || 0),
        sharedIpDetected: addSharedIp,
        reasons: addReasons.trim(),
        expired: addExpired,
        createdAt: new Date().toISOString(),
      },
      actor,
    );
    toast({
      title: "Inverse event created",
      description: `Added ${id} to the hedge surveillance queue.`,
    });
    setAddOpen(false);
    setBuyId("");
    setSellId("");
    setAddReasons("");
    setAddExpired(false);
    setAddError(null);
  };

  const openAdjudicate = (ev: InverseTradingEventRecord) => {
    setAdjTarget(ev);
    setAdjStatus("confirmed_hedge");
    setAdjEnforcement(
      ev.typology === "funded_extraction" ? "fail_both" : "fail_winning",
    );
    setAdjReason(ev.dispositionNote ?? "");
    setAdjError(null);
  };

  const handleConfirmAdjudication = () => {
    if (!adjTarget) return;
    const err = validateInverseDispositionReason(adjReason);
    if (err) {
      setAdjError(err);
      return;
    }
    const reason = adjReason.trim();
    const enforcement: HedgeEnforcement =
      adjStatus === "confirmed_hedge" ? adjEnforcement : "none";

    if (adjStatus === "confirmed_hedge") {
      if (enforcement === "fail_both") {
        manualFailAccount(
          adjTarget.accountId1,
          adjTarget.accountLogin1,
          `Confirmed inverse hedge (${adjTarget.id}): ${reason}`,
        );
        manualFailAccount(
          adjTarget.accountId2,
          adjTarget.accountLogin2,
          `Confirmed inverse hedge (${adjTarget.id}): ${reason}`,
        );
      } else if (enforcement === "fail_winning") {
        const winId =
          adjTarget.winningSide === "buy"
            ? adjTarget.accountId1
            : adjTarget.accountId2;
        const winLogin =
          adjTarget.winningSide === "buy"
            ? adjTarget.accountLogin1
            : adjTarget.accountLogin2;
        manualFailAccount(
          winId,
          winLogin,
          `Confirmed inverse hedge winning leg (${adjTarget.id}): ${reason}`,
        );
      }
    }

    setInverseEventDisposition(
      adjTarget.id,
      `${adjTarget.accountLogin1} ↔ ${adjTarget.accountLogin2}`,
      {
        status: adjStatus,
        reason,
        actor,
        atIso: new Date().toISOString(),
        enforcement,
      },
      actor,
    );

    toast({
      title: `Marked ${statusMeta(adjStatus).label}`,
      description: `${adjTarget.accountLogin1} ↔ ${adjTarget.accountLogin2}${enforcement !== "none" ? ` (${enforcement.replace("_", " ")})` : ""}.`,
      variant: adjStatus === "confirmed_hedge" ? "destructive" : "default",
    });

    setAdjTarget(null);
    setAdjReason("");
    setAdjError(null);
  };

  const handleEscalate = (ev: InverseTradingEventRecord) => {
    if (!canConfigure) return;
    if (ev.escalatedCaseId) {
      navigate("risk-cases");
      return;
    }
    const winName = ev.winningSide === "buy" ? ev.traderName1 : ev.traderName2;
    const winTraderId = ev.winningSide === "buy" ? ev.traderId1 : ev.traderId2;
    const created = createRiskCase(tid, {
      severity: ev.confidenceTier === "critical" ? "critical" : "high",
      traderId: winTraderId,
      traderName: winName,
      signal: `Inverse hedge arbitrage (${ev.id})`,
      signalDetail: `${ev.symbol} Buy #${ev.accountLogin1} (${ev.buyVolume}L) vs Sell #${ev.accountLogin2} (${ev.sellVolume}L) · ${ev.volumeOffsetPct}% offset · winning leg ${formatCurrency(ev.winningLegPnlUsd, currency)} · score ${ev.abuseScore}/100.`,
    });
    attachInverseEventRiskCase(ev.id, created.id, actor);
    toast({
      title: `Escalated to ${created.id}`,
      description: `Opened risk case for ${ev.accountLogin1} ↔ ${ev.accountLogin2}.`,
    });
  };

  const handleExportCsv = () => {
    const rows = buildInverseEventsCsvRows(filteredEvents);
    exportToCsv(
      rows,
      [
        { key: "id", header: "Event ID", value: (r) => r.id },
        { key: "symbol", header: "Symbol", value: (r) => r.symbol },
        { key: "typology", header: "Typology", value: (r) => r.typology },
        { key: "scope", header: "Scope", value: (r) => r.scope },
        { key: "buyLogin", header: "Buy Login", value: (r) => r.buyLogin },
        { key: "buyTrader", header: "Buy Trader", value: (r) => r.buyTrader },
        { key: "buyVolume", header: "Buy Vol", value: (r) => r.buyVolume },
        { key: "buyPnlUsd", header: "Buy PnL", value: (r) => r.buyPnlUsd },
        { key: "sellLogin", header: "Sell Login", value: (r) => r.sellLogin },
        { key: "sellTrader", header: "Sell Trader", value: (r) => r.sellTrader },
        { key: "sellVolume", header: "Sell Vol", value: (r) => r.sellVolume },
        { key: "sellPnlUsd", header: "Sell PnL", value: (r) => r.sellPnlUsd },
        { key: "volumeOffsetPct", header: "Offset %", value: (r) => r.volumeOffsetPct },
        { key: "openTimeDeltaSec", header: "Open Delta (s)", value: (r) => r.openTimeDeltaSec },
        { key: "closeTimeDeltaSec", header: "Close Delta (s)", value: (r) => r.closeTimeDeltaSec },
        { key: "winningLegPnlUsd", header: "Winning Leg PnL", value: (r) => r.winningLegPnlUsd },
        { key: "netSpreadPnlUsd", header: "Net Spread PnL", value: (r) => r.netSpreadPnlUsd },
        { key: "sharedIpDetected", header: "Shared IP", value: (r) => r.sharedIpDetected },
        { key: "clusterOverlapCount", header: "Cluster Hits", value: (r) => r.clusterOverlapCount },
        { key: "abuseScore", header: "Abuse Score", value: (r) => r.abuseScore },
        { key: "confidenceTier", header: "Tier", value: (r) => r.confidenceTier },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "enforcement", header: "Enforcement", value: (r) => r.enforcement },
        { key: "expired", header: "Expired", value: (r) => r.expired },
        { key: "dispositionActor", header: "Actor", value: (r) => r.dispositionActor },
        { key: "dispositionNote", header: "Rationale", value: (r) => r.dispositionNote },
        { key: "escalatedCaseId", header: "Risk Case ID", value: (r) => r.escalatedCaseId },
        { key: "createdAt", header: "Created At", value: (r) => r.createdAt },
      ],
      `inverse-trading-events-${tid}-${Date.now()}.csv`,
    );
    toast({
      title: "Export complete",
      description: `Exported ${rows.length} inverse hedge event(s) to CSV.`,
    });
  };

  const columns: Column<InverseTradingEventRecord>[] = [
    {
      key: "pair",
      header: "Opposite Pair (Buy ↔ Sell)",
      cell: (e) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-semibold">{e.symbol}</span>
            {e.isManual ? (
              <Badge variant="outline" className="px-1 py-0 text-[9px]">
                Manual
              </Badge>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            <Badge
              variant="outline"
              className="border-emerald-500/40 px-1 py-0 text-[9px] text-emerald-700 dark:text-emerald-400"
            >
              L {e.buyVolume}L
            </Badge>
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
            <span className="text-muted-foreground">↔</span>
            <Badge
              variant="outline"
              className="border-rose-500/40 px-1 py-0 text-[9px] text-rose-700 dark:text-rose-400"
            >
              S {e.sellVolume}L
            </Badge>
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
          </div>
        </div>
      ),
      sortValue: (e) => `${e.symbol}-${e.accountLogin1}`,
    },
    {
      key: "typology",
      header: "Typology & Signals",
      cell: (e) => {
        const tm = typologyLabel(e.typology);
        return (
          <div className="flex flex-wrap items-center gap-1">
            <StatusBadge tone={tm.tone}>{tm.label}</StatusBadge>
            <Badge variant="outline" className="px-1 py-0 text-[9px]">
              {e.scope === "same_trader" ? "Same-Trader" : "Third-Party"}
            </Badge>
            {e.sharedIpDetected ? (
              <StatusBadge tone="warning">Shared IP</StatusBadge>
            ) : null}
            {e.clusterOverlapCount > 0 ? (
              <StatusBadge tone="warning">Cluster</StatusBadge>
            ) : null}
          </div>
        );
      },
      sortValue: (e) => e.typology,
    },
    {
      key: "timing",
      header: "Timing & Offset %",
      cell: (e) => (
        <div className="flex flex-col items-end font-mono text-[11px] tabular-nums">
          <span className="font-semibold">
            {formatDeltaSec(e.openTimeDeltaSec)} /{" "}
            {formatDeltaSec(e.closeTimeDeltaSec)}
          </span>
          <span
            className={cn(
              "text-[10px]",
              e.volumeOffsetPct >= ops.policy.minVolumeOffsetPct
                ? "text-rose-600 dark:text-rose-400"
                : "text-muted-foreground",
            )}
          >
            {e.volumeOffsetPct}% vol offset
          </span>
        </div>
      ),
      sortValue: (e) => e.volumeOffsetPct,
      numeric: true,
    },
    {
      key: "score",
      header: "Abuse Score",
      cell: (e) => (
        <div className="flex flex-col items-end gap-0.5">
          <StatusBadge tone={tierTone(e.confidenceTier)}>
            {e.abuseScore}/100
          </StatusBadge>
          <span className="text-[10px] capitalize text-muted-foreground">
            {e.confidenceTier}
          </span>
        </div>
      ),
      sortValue: (e) => e.abuseScore,
      numeric: true,
    },
    {
      key: "pnl",
      header: "Winning Leg / Net",
      cell: (e) => (
        <div className="flex flex-col items-end font-mono text-[11px] tabular-nums">
          <span className="font-semibold text-rose-700 dark:text-rose-400">
            +{formatCurrency(e.winningLegPnlUsd, currency)}
          </span>
          <span className="text-[10px] text-muted-foreground">
            Net {e.netSpreadPnlUsd >= 0 ? "+" : ""}
            {formatCurrency(e.netSpreadPnlUsd, currency)}
          </span>
        </div>
      ),
      sortValue: (e) => e.winningLegPnlUsd,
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
                toggleInverseEventExpired(e.id, checked, actor);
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
        title="Inverse Trading Events"
        description="Opposite-side hedging & pass-guarantee arbitrage pairs strictly matched by identical symbol and distinct accounts, with volume offset %, winning-leg risk, and enforcement."
        icon={Repeat}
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
              Hedge Rules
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
              Add Inverse Event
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
              permission is required to create events, adjudicate hedges, fail
              accounts, or update detection rules.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Pending Review"
            value={report.pendingCount}
            deltaLabel={`${report.totalEvents} total · ${report.criticalCount} critical`}
            icon={Repeat}
            tone={report.pendingCount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Funded Arbitrage"
            value={report.fundedArbitrageCount}
            deltaLabel="Funded / cross-phase hedges"
            icon={AlertTriangle}
            tone={report.fundedArbitrageCount > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Confirmed Hedges"
            value={report.confirmedHedgeCount}
            deltaLabel={`${report.expiredCount} expired`}
            icon={CheckCircle2}
            tone={report.confirmedHedgeCount > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Accounts Flagged"
            value={report.accountsFlagged}
            deltaLabel="Pending or confirmed logins"
            icon={Users}
            tone={report.accountsFlagged > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Winning-Leg Exposure"
            value={formatCurrency(report.totalWinningLegAtRiskUsd, currency)}
            deltaLabel="Pending arbitrage profit at risk"
            icon={Wallet}
            tone="default"
          />
        </div>

        {/* Connected Surveillance Desks */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card px-3 py-2">
          <span className="me-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("copy-trading-events")}>
            Copy Events <ArrowUpRight className="h-3 w-3" />
          </Button>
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
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("trading-events")}>
            Event Rules <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-cases")}>
            Risk Cases <ArrowUpRight className="h-3 w-3" />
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
              aria-label="Search inverse events"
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
            value={typologyFilter}
            onValueChange={(v) => setTypologyFilter(v as "all" | HedgeTypology)}
          >
            <SelectTrigger className="h-8 w-[155px] text-xs">
              <SelectValue placeholder="Typology" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All typologies</SelectItem>
              <SelectItem value="funded_extraction">Funded Extraction</SelectItem>
              <SelectItem value="cross_phase_arb">Cross-Phase Arb</SelectItem>
              <SelectItem value="eval_pass_guarantee">Pass-Guarantee</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={statusFilter}
            onValueChange={(v) =>
              setStatusFilter(v as "all" | InverseEventStatus)
            }
          >
            <SelectTrigger className="h-8 w-[145px] text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="confirmed_hedge">Confirmed Hedge</SelectItem>
              <SelectItem value="dismissed">Dismissed</SelectItem>
              <SelectItem value="expired">Expired</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={dateRange}
            onValueChange={(v) => setDateRange(v as InverseDateRange)}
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
            onValueChange={(v) => setSortKey(v as InverseSortKey)}
          >
            <SelectTrigger className="h-8 w-[155px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="abuse_score">Sort: Abuse Score</SelectItem>
              <SelectItem value="open_delta">Sort: Tightest Δ</SelectItem>
              <SelectItem value="winning_leg">Sort: Winning Leg</SelectItem>
              <SelectItem value="offset_pct">Sort: Offset %</SelectItem>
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
                setTypologyFilter("all");
                setStatusFilter("all");
                setDateRange("all");
                setSortKey("abuse_score");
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
                bulkSetInverseEventStatus(
                  selected,
                  "expired",
                  "Bulk expired from inverse-trading events queue",
                  actor,
                );
                toast({
                  title: "Events expired",
                  description: `Marked ${selected.length} hedge pair(s) expired and persisted.`,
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
                bulkSetInverseEventStatus(
                  selected,
                  "dismissed",
                  "Bulk dismissed as non-coordinated hedge",
                  actor,
                );
                toast({
                  title: "Events dismissed",
                  description: `Dismissed ${selected.length} hedge pair(s) and persisted.`,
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

        {/* Inverse Events Table (no duplicate searchableText) */}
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
            emptyTitle="No inverse hedge pairs match your filters"
            emptyDescription="Adjust filters or add a manual opposite-side hedge pair."
          />
        </div>
      </PageContent>

      {/* Dialog 1: Add Manual Inverse Event */}
      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) setAddError(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Inverse Trading Event</DialogTitle>
            <DialogDescription>
              Pair a Buy (Long) and Sell (Short) position sharing the same
              symbol on two distinct accounts.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs">Buy Position (Long)</Label>
              <Select value={buyId} onValueChange={setBuyId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select open long position…" />
                </SelectTrigger>
                <SelectContent>
                  {longPositions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {positionLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Sell Position (Short)</Label>
              <Select value={sellId} onValueChange={setSellId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select open short position…" />
                </SelectTrigger>
                <SelectContent>
                  {shortPositions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {positionLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ite-open-s" className="text-xs">
                  Open Time Delta (sec)
                </Label>
                <Input
                  id="ite-open-s"
                  type="number"
                  min="0"
                  value={addOpenSec}
                  onChange={(e) => setAddOpenSec(e.target.value)}
                  className="h-8 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ite-close-s" className="text-xs">
                  Close Time Delta (sec)
                </Label>
                <Input
                  id="ite-close-s"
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
                  id="ite-ip"
                  checked={addSharedIp}
                  onCheckedChange={setAddSharedIp}
                />
                <Label htmlFor="ite-ip" className="text-xs">
                  Shared IP / ASN detected
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="ite-exp"
                  checked={addExpired}
                  onCheckedChange={setAddExpired}
                />
                <Label htmlFor="ite-exp" className="text-xs">
                  Mark expired
                </Label>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ite-reasons" className="text-xs">
                Forensic Rationale (min 8 chars)
              </Label>
              <Textarea
                id="ite-reasons"
                rows={3}
                value={addReasons}
                onChange={(e) => {
                  setAddReasons(e.target.value);
                  if (addError) setAddError(null);
                }}
                placeholder="Document opposite-side timing, matched lot sizes, or suspected group hedging…"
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
              Save Inverse Event
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Forensic Inspector */}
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
                    Score {inspectEvent.abuseScore}/100
                  </StatusBadge>
                  <StatusBadge tone={typologyLabel(inspectEvent.typology).tone}>
                    {typologyLabel(inspectEvent.typology).label}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription>
                  {inspectEvent.symbol} · {inspectEvent.volumeOffsetPct}% volume
                  offset · Open Δ {formatDeltaSec(inspectEvent.openTimeDeltaSec)} ·
                  Close Δ {formatDeltaSec(inspectEvent.closeTimeDeltaSec)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div
                    className={cn(
                      "rounded-md border p-3 text-xs",
                      inspectEvent.winningSide === "buy" &&
                        "border-emerald-500/50 bg-emerald-500/5",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                        Buy Leg (Long)
                      </span>
                      {inspectEvent.winningSide === "buy" ? (
                        <StatusBadge tone="danger">Winning Leg</StatusBadge>
                      ) : null}
                    </div>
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
                    <p className="mt-1 font-mono text-xs font-semibold tabular-nums">
                      {inspectEvent.buyVolume}L ·{" "}
                      {formatCurrency(inspectEvent.buyPnlUsd, currency)}
                    </p>
                  </div>

                  <div
                    className={cn(
                      "rounded-md border p-3 text-xs",
                      inspectEvent.winningSide === "sell" &&
                        "border-rose-500/50 bg-rose-500/5",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase text-rose-700 dark:text-rose-400">
                        Sell Leg (Short)
                      </span>
                      {inspectEvent.winningSide === "sell" ? (
                        <StatusBadge tone="danger">Winning Leg</StatusBadge>
                      ) : null}
                    </div>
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
                    <p className="mt-1 font-mono text-xs font-semibold tabular-nums">
                      {inspectEvent.sellVolume}L ·{" "}
                      {formatCurrency(inspectEvent.sellPnlUsd, currency)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-md border bg-muted/20 p-3 text-xs">
                  <p className="font-semibold">Forensic Evidence</p>
                  <p className="text-muted-foreground">{inspectEvent.reasons}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      Winning leg +{formatCurrency(inspectEvent.winningLegPnlUsd, currency)}
                    </Badge>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      Net spread {formatCurrency(inspectEvent.netSpreadPnlUsd, currency)}
                    </Badge>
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
                    {inspectEvent.enforcement && inspectEvent.enforcement !== "none"
                      ? ` · Enforcement: ${inspectEvent.enforcement.replace("_", " ")}`
                      : ""}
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

      {/* Dialog 3: Adjudicate Inverse Hedge */}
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
            <DialogTitle>Adjudicate Inverse Hedge Pair</DialogTitle>
            <DialogDescription>
              {adjTarget
                ? `Buy #${adjTarget.accountLogin1} ↔ Sell #${adjTarget.accountLogin2} (${adjTarget.symbol})`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label className="text-xs">Disposition</Label>
              <Select
                value={adjStatus}
                onValueChange={(v) =>
                  setAdjStatus(v as "confirmed_hedge" | "dismissed")
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="confirmed_hedge">
                    Confirmed Inverse Hedge Abuse
                  </SelectItem>
                  <SelectItem value="dismissed">
                    Dismiss (False Positive / Independent)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {adjStatus === "confirmed_hedge" ? (
              <div className="space-y-1.5">
                <Label className="text-xs">Account Enforcement</Label>
                <Select
                  value={adjEnforcement}
                  onValueChange={(v) =>
                    setAdjEnforcement(v as HedgeEnforcement)
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fail_both">
                      Fail Both Hedged Accounts
                    </SelectItem>
                    <SelectItem value="fail_winning">
                      Fail Winning Leg Only (#
                      {adjTarget?.winningSide === "buy"
                        ? adjTarget?.accountLogin1
                        : adjTarget?.accountLogin2}
                      )
                    </SelectItem>
                    <SelectItem value="none">
                      Record Violation Only (No Termination)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="adj-inv-reason" className="text-xs">
                Mandatory Audit Rationale (min 8 chars)
              </Label>
              <Textarea
                id="adj-inv-reason"
                rows={3}
                value={adjReason}
                onChange={(e) => {
                  setAdjReason(e.target.value);
                  if (adjError) setAdjError(null);
                }}
                placeholder="Document matched volume proof, opposite timestamps, or network correlation…"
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
                    reopenInverseEvent(adjTarget.id, actor);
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
                variant={adjStatus === "confirmed_hedge" ? "destructive" : "default"}
                disabled={!canConfigure}
                onClick={handleConfirmAdjudication}
              >
                Save Disposition
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 4: Hedge Detection Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Inverse Hedge Detection Policy</DialogTitle>
            <DialogDescription>
              Adjust open-delta sensitivity, minimum volume offset %, and
              funded-leg escalation weighting.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="inv-max-open" className="text-xs">
                Max Hedge Open Delta (sec)
              </Label>
              <Input
                id="inv-max-open"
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
              <Label htmlFor="inv-min-offset" className="text-xs">
                Min Volume Offset Symmetry (%)
              </Label>
              <Input
                id="inv-min-offset"
                type="number"
                min="20"
                max="100"
                disabled={!canConfigure}
                value={draftPolicy.minVolumeOffsetPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    minVolumeOffsetPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="inv-crit-score" className="text-xs">
                Critical Score Threshold (50–98)
              </Label>
              <Input
                id="inv-crit-score"
                type="number"
                min="50"
                max="98"
                disabled={!canConfigure}
                value={draftPolicy.minCriticalScore}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    minCriticalScore: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
              <Label htmlFor="inv-elevate-funded" className="text-xs">
                Elevate Funded-Leg Arbitrage Pairs
              </Label>
              <Switch
                id="inv-elevate-funded"
                disabled={!canConfigure}
                checked={draftPolicy.elevateFundedPairs}
                onCheckedChange={(checked) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    elevateFundedPairs: checked,
                  }))
                }
              />
            </div>

            <p className="text-[10px] text-muted-foreground">
              Defaults: {DEFAULT_INVERSE_DETECTION_POLICY.maxOpenDeltaSec}s max
              delta, {DEFAULT_INVERSE_DETECTION_POLICY.minVolumeOffsetPct}%
              offset, {DEFAULT_INVERSE_DETECTION_POLICY.minCriticalScore}{" "}
              critical.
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
                const next = resetInverseDetectionPolicy(actor);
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
                onClick={() => {
                  const err = validateInversePolicy(draftPolicy);
                  if (err) {
                    setPolicyError(err);
                    return;
                  }
                  updateInverseDetectionPolicy(draftPolicy, actor);
                  setPolicyOpen(false);
                  toast({
                    title: "Hedge rules updated",
                    description: "Inverse abuse scores recalculated live.",
                  });
                }}
              >
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
