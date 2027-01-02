"use client";

/**
 * Risk — Highest Earners, Whale Concentration & A-Book Graduation Desk.
 *
 * Ranks funded traders by actual cumulative disbursed payouts (excluding
 * rejected/failed requests), tracks extraction multiples against estimated
 * challenge fee revenue, monitors Top-3 / Top-10 concentration risk, overlays
 * live breach/AML/cluster flags, and supports audited whale governance actions
 * plus Risk Case escalation.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Crown,
  Download,
  Eye,
  Flag,
  Globe,
  Lock,
  Medal,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  TrendingUp,
  Trophy,
  Wallet,
} from "lucide-react";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import {
  StatusBadge,
  formatCompact,
  formatCurrency,
} from "@/components/platform/status";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { useClusterCases } from "@/lib/clusters-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantChallenges,
  getTenantPayouts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver } from "@/lib/platform/terminology";
import { cn } from "@/lib/utils";
import { listAmlAlerts, useAmlVersion } from "../aml-store";
import { effectiveBreachStatus, useBreachVersion } from "../breach-store";
import { createRiskCase } from "../risk-case-store";
import {
  DEFAULT_WHALE_POLICY,
  WHALE_ACTION_META,
  WHALE_ACTION_ORDER,
  buildHighestEarnersCsvRows,
  computeHighestEarnersReport,
  filterAndSortEarnerRows,
  validateWhaleActionRationale,
  validateWhalePolicy,
  type EarnerAnalyticsRow,
  type EarnerDateRange,
  type EarnerSegmentFilter,
  type EarnerSortKey,
  type WhaleActionTag,
  type WhalePolicyConfig,
  type WhaleRecommendation,
} from "../risk-highest-earners-logic";
import {
  clearWhaleAction,
  recordWhaleEscalatedCase,
  resetWhalePolicy,
  setWhaleAction,
  updateWhalePolicy,
  useRiskHighestEarnersOpsState,
} from "../risk-highest-earners-ops-store";

const RANGE_LABELS: Record<EarnerDateRange, string> = {
  all: "All time",
  "30d": "Last 30d",
  "90d": "Last 90d",
  "1y": "Last 1y",
};

function recommendationMeta(rec: WhaleRecommendation): {
  label: string;
  tone: "success" | "warning" | "danger" | "muted";
} {
  switch (rec) {
    case "graduate_a_book":
      return { label: "Graduate A-Book", tone: "success" };
    case "cap_allocation":
      return { label: "Cap Allocation", tone: "warning" };
    case "audit_review":
      return { label: "Pre-Payout Audit", tone: "danger" };
    case "monitor":
    default:
      return { label: "Monitor", tone: "muted" };
  }
}

function payoutStatusTone(
  status: string,
): "success" | "warning" | "danger" | "info" | "muted" {
  switch (status) {
    case "paid":
      return "success";
    case "approved":
    case "processing":
      return "info";
    case "pending":
      return "warning";
    case "rejected":
    case "failed":
      return "danger";
    default:
      return "muted";
  }
}

function renderRankBadge(rank: number) {
  if (rank === 1) {
    return (
      <Badge className="gap-1 border border-amber-500/40 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
        <Crown className="h-3 w-3" /> 1
      </Badge>
    );
  }
  if (rank === 2) {
    return (
      <Badge className="gap-1 border border-stone-500/40 bg-stone-100 text-stone-700 dark:bg-stone-900 dark:text-stone-300">
        <Medal className="h-3 w-3" /> 2
      </Badge>
    );
  }
  if (rank === 3) {
    return (
      <Badge className="gap-1 border border-orange-500/40 bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300">
        <Award className="h-3 w-3" /> 3
      </Badge>
    );
  }
  return (
    <span className="font-mono text-xs tabular-nums text-muted-foreground">
      {rank}
    </span>
  );
}

export function RiskHighestEarnersPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const breachVersion = useBreachVersion();
  const amlVersion = useAmlVersion();
  const clusters = useClusterCases(tid);
  const ops = useRiskHighestEarnersOpsState();

  // Filter / sort state
  const [range, setRange] = useState<EarnerDateRange>("all");
  const [search, setSearch] = useState("");
  const [countryFilter, setCountryFilter] = useState("all");
  const [segmentFilter, setSegmentFilter] = useState<EarnerSegmentFilter>("all");
  const [sortKey, setSortKey] = useState<EarnerSortKey>("disbursed");

  // Dialog state
  const [inspectRow, setInspectRow] = useState<EarnerAnalyticsRow | null>(null);

  const [actionTarget, setActionTarget] = useState<EarnerAnalyticsRow | null>(
    null,
  );
  const [actionTag, setActionTag] = useState<WhaleActionTag>("graduate_a_book");
  const [actionReason, setActionReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<WhalePolicyConfig>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const challenges = useMemo(() => getTenantChallenges(tid), [tid]);
  const payouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const breaches = useMemo(() => {
    void breachVersion;
    return getTenantBreaches(tid).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
  }, [tid, breachVersion]);
  const amlAlerts = useMemo(() => {
    void amlVersion;
    return listAmlAlerts();
  }, [amlVersion]);

  const report = useMemo(
    () =>
      computeHighestEarnersReport({
        traders,
        accounts,
        challenges,
        payouts,
        breaches,
        amlAlerts,
        clusters,
        range,
        policy: ops.policy,
        actionsByTraderId: ops.actionsByTraderId,
        escalatedCaseIdsByTraderId: ops.escalatedCaseIdsByTraderId,
      }),
    [
      traders,
      accounts,
      challenges,
      payouts,
      breaches,
      amlAlerts,
      clusters,
      range,
      ops.policy,
      ops.actionsByTraderId,
      ops.escalatedCaseIdsByTraderId,
    ],
  );

  // Sync inspector row against live report updates
  const activeInspectRow = useMemo(() => {
    if (!inspectRow) return null;
    return report.rows.find((r) => r.trader.id === inspectRow.trader.id) ?? null;
  }, [inspectRow, report.rows]);

  const countries = useMemo(() => {
    const set = new Set<string>();
    for (const r of report.rows) set.add(r.country);
    return Array.from(set).sort();
  }, [report.rows]);

  const filteredRows = useMemo(
    () =>
      filterAndSortEarnerRows(report.rows, {
        search,
        country: countryFilter,
        segment: segmentFilter,
        sortKey,
        extractionCap: ops.policy.whaleExtractionMultipleCap,
      }),
    [
      report.rows,
      search,
      countryFilter,
      segmentFilter,
      sortKey,
      ops.policy.whaleExtractionMultipleCap,
    ],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    countryFilter !== "all" ||
    segmentFilter !== "all" ||
    sortKey !== "disbursed";

  const chartData = useMemo(
    () =>
      report.rows.slice(0, 8).map((r) => ({
        trader: r.trader.name.split(" ")[0] || r.trader.name,
        payouts: r.disbursedPayoutsUsd,
      })),
    [report.rows],
  );

  const topEarner = report.rows[0] ?? null;

  const openActionDialog = (row: EarnerAnalyticsRow) => {
    const defaultTag: WhaleActionTag =
      row.appliedAction?.tag ??
      (row.recommendedAction === "monitor"
        ? "graduate_a_book"
        : row.recommendedAction);
    setActionTarget(row);
    setActionTag(defaultTag);
    setActionReason(row.appliedAction?.reason ?? "");
    setActionError(null);
  };

  const handleSaveAction = () => {
    if (!actionTarget) return;
    const err = validateWhaleActionRationale(actionReason);
    if (err) {
      setActionError(err);
      return;
    }
    setWhaleAction(
      actionTarget.trader.id,
      actionTarget.trader.name,
      actionTag,
      actionReason,
      actorLabel,
    );
    toast({
      title: "Whale action recorded",
      description: `${WHALE_ACTION_META[actionTag].label} applied to ${actionTarget.trader.name}.`,
    });
    setActionTarget(null);
    setActionReason("");
    setActionError(null);
  };

  const handleClearAction = () => {
    if (!actionTarget) return;
    clearWhaleAction(
      actionTarget.trader.id,
      actionTarget.trader.name,
      actorLabel,
    );
    toast({
      title: "Governance action cleared",
      description: `${actionTarget.trader.name} reverted to automated recommendation.`,
    });
    setActionTarget(null);
    setActionReason("");
    setActionError(null);
  };

  const handleEscalateToCase = (row: EarnerAnalyticsRow) => {
    if (!canConfigure) {
      toast({
        title: "Permission required",
        description: "risk.configure permission is required to escalate cases.",
        variant: "destructive",
      });
      return;
    }
    if (row.escalatedCaseId) {
      navigate("risk-cases");
      return;
    }
    const signalParts: string[] = [];
    if (row.amlHoldActive) signalParts.push("active AML hold");
    if (row.openBreachesCount > 0)
      signalParts.push(`${row.openBreachesCount} open breach(es)`);
    if (row.clusterHitCount > 0)
      signalParts.push(`${row.clusterHitCount} collusion cluster hit(s)`);
    if (row.extractionMultiple >= ops.policy.whaleExtractionMultipleCap) {
      signalParts.push(`${row.extractionMultiple}x extraction multiple`);
    }
    const detail = `Whale earner rank #${row.rank}: ${formatCurrency(row.disbursedPayoutsUsd, currency)} disbursed (${row.payoutSharePct}% of firm payouts) vs ${formatCurrency(row.estimatedFeeRevenueUsd, currency)} est. fees. Signals: ${signalParts.length > 0 ? signalParts.join(", ") : "high payout concentration review"}.`;
    const severity =
      row.amlHoldActive || row.criticalBreachesCount > 0
        ? "critical"
        : row.isFlagged ||
            row.extractionMultiple >= ops.policy.whaleExtractionMultipleCap
          ? "high"
          : "medium";
    const created = createRiskCase(tid, {
      severity,
      traderId: row.trader.id,
      traderName: row.trader.name,
      signal: "Whale payout concentration",
      signalDetail: detail,
    });
    recordWhaleEscalatedCase(
      row.trader.id,
      row.trader.name,
      created.id,
      actorLabel,
    );
    toast({
      title: `Escalated to ${created.id}`,
      description: `Opened ${severity} risk case for ${row.trader.name}.`,
    });
  };

  const openPolicyDialog = () => {
    setDraftPolicy({ ...ops.policy });
    setPolicyError(null);
    setPolicyOpen(true);
  };

  const handleSavePolicy = () => {
    const err = validateWhalePolicy(draftPolicy);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateWhalePolicy(draftPolicy, actorLabel);
    toast({
      title: "Whale thresholds updated",
      description: "Concentration, fee rate, and A-Book rules recalculated live.",
    });
    setPolicyOpen(false);
    setPolicyError(null);
  };

  const handleResetPolicy = () => {
    const reset = resetWhalePolicy(actorLabel);
    setDraftPolicy({ ...reset });
    setPolicyError(null);
    toast({
      title: "Thresholds reset",
      description: "Restored default whale risk policy parameters.",
    });
  };

  const handleExportCsv = () => {
    const csvRows = buildHighestEarnersCsvRows(filteredRows);
    exportToCsv(
      csvRows,
      [
        { key: "rank", header: "Rank", value: (r) => r.rank },
        { key: "traderId", header: `${term("trader")} ID`, value: (r) => r.traderId },
        { key: "traderName", header: term("trader"), value: (r) => r.traderName },
        { key: "email", header: "Email", value: (r) => r.email },
        { key: "country", header: "Country", value: (r) => r.country },
        { key: "disbursedPayoutsUsd", header: "Disbursed Payouts", value: (r) => r.disbursedPayoutsUsd },
        { key: "pendingPayoutsUsd", header: "Pending Payouts", value: (r) => r.pendingPayoutsUsd },
        { key: "payoutSharePct", header: "Payout Share %", value: (r) => r.payoutSharePct },
        { key: "estimatedFeeRevenueUsd", header: "Est Fee Revenue", value: (r) => r.estimatedFeeRevenueUsd },
        { key: "extractionMultiple", header: "Extraction Multiple (x)", value: (r) => r.extractionMultiple },
        { key: "netFirmPnlUsd", header: "Net Firm P&L", value: (r) => r.netFirmPnlUsd },
        { key: "payoutCount", header: "Disbursed Count", value: (r) => r.payoutCount },
        { key: "avgPayoutUsd", header: "Avg Payout", value: (r) => r.avgPayoutUsd },
        { key: "excludedPayoutsCount", header: "Excluded (Rejected/Failed)", value: (r) => r.excludedPayoutsCount },
        { key: "fundedAccounts", header: "Funded Accounts", value: (r) => r.fundedAccounts },
        { key: "fundedCapitalUsd", header: "Funded Capital", value: (r) => r.fundedCapitalUsd },
        { key: "openBreachesCount", header: "Open Breaches", value: (r) => r.openBreachesCount },
        { key: "amlHoldActive", header: "AML Hold", value: (r) => r.amlHoldActive },
        { key: "clusterHitCount", header: "Cluster Hits", value: (r) => r.clusterHitCount },
        { key: "recommendedAction", header: "Recommended Action", value: (r) => r.recommendedAction },
        { key: "appliedAction", header: "Applied Action", value: (r) => r.appliedAction },
        { key: "appliedActionReason", header: "Action Rationale", value: (r) => r.appliedActionReason },
        { key: "escalatedCaseId", header: "Escalated Case ID", value: (r) => r.escalatedCaseId },
      ],
      `risk-highest-earners-${range}-${Date.now()}.csv`,
    );
    toast({
      title: "Export complete",
      description: `Exported ${filteredRows.length} earner rows (${RANGE_LABELS[range]}) to CSV.`,
    });
  };

  const columns: Column<EarnerAnalyticsRow>[] = [
    {
      key: "rank",
      header: "Rank",
      cell: (r) => renderRankBadge(r.rank),
      sortValue: (r) => r.rank,
      numeric: true,
      width: "72px",
    },
    {
      key: "trader",
      header: term("trader"),
      cell: (r) => (
        <div className="flex flex-col items-start gap-0.5">
          <button
            type="button"
            onClick={() => navigate("trader-detail", { id: r.trader.id })}
            className="text-start text-xs font-semibold text-foreground hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
          >
            {r.trader.name}
          </button>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="truncate max-w-[165px]">{r.email}</span>
            <Badge variant="outline" className="px-1 py-0 font-mono text-[9px]">
              {r.country}
            </Badge>
          </div>
        </div>
      ),
      sortValue: (r) => r.trader.name,
    },
    {
      key: "disbursed",
      header: "Disbursed Payouts",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5">
          <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(r.disbursedPayoutsUsd, currency)}
          </span>
          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground tabular-nums">
            <span>{r.payoutSharePct}% share</span>
            {r.pendingPayoutsUsd > 0 ? (
              <Badge
                variant="outline"
                className="border-amber-500/40 px-1 py-0 text-[9px] text-amber-700 dark:text-amber-400"
              >
                +{formatCompact(r.pendingPayoutsUsd)} pend
              </Badge>
            ) : null}
          </div>
        </div>
      ),
      sortValue: (r) => r.disbursedPayoutsUsd,
      numeric: true,
    },
    {
      key: "extraction",
      header: "Fees & Extraction",
      cell: (r) => {
        const isHigh = r.extractionMultiple >= ops.policy.whaleExtractionMultipleCap;
        const isMid = r.extractionMultiple >= 1.5;
        return (
          <div className="flex flex-col items-end gap-0.5">
            <Badge
              variant="outline"
              className={cn(
                "font-mono text-[10px] tabular-nums",
                isHigh
                  ? "border-rose-500/50 text-rose-700 dark:text-rose-400"
                  : isMid
                    ? "border-amber-500/40 text-amber-700 dark:text-amber-400"
                    : "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
              )}
            >
              {r.extractionMultiple.toFixed(2)}x
            </Badge>
            <span className="text-[10px] tabular-nums text-muted-foreground">
              Fees {formatCurrency(r.estimatedFeeRevenueUsd, currency)}
            </span>
          </div>
        );
      },
      sortValue: (r) => r.extractionMultiple,
      numeric: true,
    },
    {
      key: "netFirmPnl",
      header: "Net Firm P&L",
      cell: (r) => (
        <span
          className={cn(
            "font-mono text-xs font-semibold tabular-nums",
            r.netFirmPnlUsd >= 0
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-rose-700 dark:text-rose-400",
          )}
        >
          {r.netFirmPnlUsd >= 0 ? "+" : ""}
          {formatCurrency(r.netFirmPnlUsd, currency)}
        </span>
      ),
      sortValue: (r) => r.netFirmPnlUsd,
      numeric: true,
    },
    {
      key: "capital",
      header: "Accounts / Payouts",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5 text-[11px] tabular-nums">
          <span className="font-medium text-foreground">
            {r.fundedAccounts} funded · {formatCompact(r.fundedCapitalUsd)}
          </span>
          <span className="text-[10px] text-muted-foreground">
            {r.payoutCount} paid
            {r.payoutCount > 0
              ? ` · avg ${formatCompact(r.avgPayoutUsd)}`
              : ""}
            {r.excludedPayoutsCount > 0
              ? ` · ${r.excludedPayoutsCount} excl`
              : ""}
          </span>
        </div>
      ),
      sortValue: (r) => r.fundedCapitalUsd,
      numeric: true,
    },
    {
      key: "signals",
      header: "Risk Signals",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          {r.amlHoldActive ? (
            <StatusBadge tone="danger">AML Hold</StatusBadge>
          ) : null}
          {r.openBreachesCount > 0 ? (
            <StatusBadge
              tone={r.criticalBreachesCount > 0 ? "danger" : "warning"}
            >
              Breach ({r.openBreachesCount})
            </StatusBadge>
          ) : null}
          {r.clusterHitCount > 0 ? (
            <StatusBadge tone="warning">
              Cluster ({r.clusterHitCount})
            </StatusBadge>
          ) : null}
          {!r.isFlagged ? <StatusBadge tone="success">Clean</StatusBadge> : null}
        </div>
      ),
      sortValue: (r) =>
        (r.amlHoldActive ? 100 : 0) +
        r.openBreachesCount * 10 +
        r.clusterHitCount,
    },
    {
      key: "routing",
      header: "Routing / Action",
      cell: (r) => {
        if (r.appliedAction) {
          const meta = WHALE_ACTION_META[r.appliedAction.tag];
          return (
            <div className="flex flex-col items-start gap-0.5">
              <StatusBadge tone={meta.tone}>{meta.shortLabel}</StatusBadge>
              <span className="text-[10px] text-muted-foreground">
                Set by {r.appliedAction.actor}
              </span>
            </div>
          );
        }
        const rec = recommendationMeta(r.recommendedAction);
        return (
          <div className="flex flex-col items-start gap-0.5">
            <StatusBadge tone={rec.tone}>{rec.label}</StatusBadge>
            <span className="text-[10px] text-muted-foreground">Auto rule</span>
          </div>
        );
      },
      sortValue: (r) => r.appliedAction?.tag ?? r.recommendedAction,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={() => setInspectRow(r)}
          >
            <Eye className="h-3 w-3" />
            Inspect
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-[11px]"
            disabled={!canConfigure}
            onClick={() => openActionDialog(r)}
          >
            <Flag className="h-3 w-3" />
            Action
          </Button>
          <Button
            size="sm"
            variant={r.escalatedCaseId ? "secondary" : "outline"}
            className="h-7 gap-1 px-2 text-[11px]"
            disabled={!canConfigure && !r.escalatedCaseId}
            onClick={() => handleEscalateToCase(r)}
          >
            <ShieldAlert className="h-3 w-3" />
            {r.escalatedCaseId ? r.escalatedCaseId : "Escalate"}
          </Button>
        </div>
      ),
      width: "240px",
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Highest Earners & Whale Risk"
        description={`Top funded ${term("trader").toLowerCase()}s ranked by actual disbursed ${term("payout").toLowerCase()}s, extraction multiple, concentration share, and A-Book STP graduation readiness.`}
        icon={Trophy}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={range}
              onValueChange={(v) => setRange(v as EarnerDateRange)}
            >
              <SelectTrigger
                className="h-8 w-[120px] text-xs"
                aria-label="Date range"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All time</SelectItem>
                <SelectItem value="30d">Last 30d</SelectItem>
                <SelectItem value="90d">Last 90d</SelectItem>
                <SelectItem value="1y">Last 1y</SelectItem>
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={openPolicyDialog}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Whale Thresholds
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
              permission is required to apply whale governance actions, escalate
              cases, or edit thresholds.
            </span>
          </div>
        ) : null}

        {report.concentrationAlert ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>
                <strong>Whale Concentration Alert:</strong> Top 3 earners
                account for{" "}
                <span className="font-mono font-bold tabular-nums">
                  {report.top3SharePct}%
                </span>{" "}
                of total disbursed payouts (threshold{" "}
                <span className="font-mono tabular-nums">
                  {ops.policy.top3ConcentrationWarnPct}%
                </span>
                ). Review A-Book STP graduation candidates to reduce B-Book
                tail exposure.
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-rose-500/40 text-xs"
              onClick={() => navigate("sim-to-live-desk")}
            >
              Sim-to-Live Desk
              <ArrowUpRight className="h-3 w-3" />
            </Button>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Total Disbursed Payouts"
            value={formatCurrency(report.totalDisbursedUsd, currency)}
            deltaLabel={`${report.totalEarners} earners · ${formatCompact(report.totalPendingUsd)} pending`}
            icon={Wallet}
            tone="default"
          />
          <MetricCard
            label="Top Earner"
            value={formatCurrency(topEarner?.disbursedPayoutsUsd ?? 0, currency)}
            deltaLabel={
              topEarner
                ? `${topEarner.trader.name} · ${topEarner.extractionMultiple.toFixed(2)}x`
                : "No payouts in range"
            }
            icon={Trophy}
            tone="positive"
          />
          <MetricCard
            label="Top-3 Concentration"
            value={`${report.top3SharePct}%`}
            deltaLabel={`Top-10: ${report.top10SharePct}% · Warn ≥ ${ops.policy.top3ConcentrationWarnPct}%`}
            icon={AlertTriangle}
            tone={report.concentrationAlert ? "negative" : "default"}
          />
          <MetricCard
            label="Net Firm P&L"
            value={`${report.netFirmExposureUsd >= 0 ? "+" : ""}${formatCurrency(report.netFirmExposureUsd, currency)}`}
            deltaLabel={`Est fees ${formatCompact(report.totalFeeRevenueUsd)} · ${report.firmExtractionMultiple.toFixed(2)}x`}
            icon={TrendingUp}
            tone={report.netFirmExposureUsd >= 0 ? "positive" : "negative"}
          />
          <MetricCard
            label="A-Book Ready / Flagged"
            value={`${report.aBookCandidatesCount} / ${report.flaggedWhalesCount}`}
            deltaLabel={`Top geo: ${report.topCountry}${report.topCountryDisbursedUsd > 0 ? ` (${formatCompact(report.topCountryDisbursedUsd)})` : ""}`}
            icon={Globe}
            tone={report.flaggedWhalesCount > 0 ? "warning" : "default"}
          />
        </div>

        {/* Chart + Concentration & Cross-Desk Routing Panel */}
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="rounded-lg border bg-card p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Top 8 Earners — Disbursed Payouts ({RANGE_LABELS[range]})
                </p>
                <p className="text-xs text-muted-foreground">
                  Includes paid, approved, and processing requests; excludes
                  rejected and failed payouts.
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                Fee model: {ops.policy.baseFeeRatePct}% of size
              </Badge>
            </div>
            <BarSeries
              data={chartData}
              xKey="trader"
              yKey="payouts"
              color="var(--brand-primary)"
              height={200}
              formatValue={(v) => formatCurrency(v, currency)}
              label={`Disbursed payouts for the top ${chartData.length} earners`}
            />
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-4">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Concentration & Routing Desk
                </p>
                <p className="text-xs text-muted-foreground">
                  Pareto payout share and A-Book graduation triage.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Top 3 Share</span>
                    <span
                      className={cn(
                        "font-mono font-semibold tabular-nums",
                        report.concentrationAlert
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-foreground",
                      )}
                    >
                      {report.top3SharePct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        report.concentrationAlert
                          ? "bg-rose-500"
                          : "bg-emerald-600",
                      )}
                      style={{ width: `${Math.min(100, report.top3SharePct)}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Top 10 Share</span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {report.top10SharePct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-amber-500 transition-all"
                      style={{ width: `${Math.min(100, report.top10SharePct)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="rounded-md border bg-muted/30 p-2">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    High Extraction
                  </p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {report.highExtractionCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    ≥ {ops.policy.whaleExtractionMultipleCap.toFixed(1)}x fees
                  </p>
                </div>
                <div className="rounded-md border bg-muted/30 p-2">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Flagged Whales
                  </p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                    {report.flaggedWhalesCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    AML / breach / cluster
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-1.5 border-t pt-3">
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Connected Desks
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("sim-to-live-desk")}
                >
                  Sim-to-Live <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("pre-payout-audit")}
                >
                  Pre-Payout Audit <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-label-vs-payouts")}
                >
                  Label vs Payouts <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-statistics")}
                >
                  Risk Statistics <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-cases")}
                >
                  Risk Cases <ArrowUpRight className="h-3 w-3" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Filter & Sort Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-2.5">
          <div className="relative w-full md:w-64">
            <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${term("trader").toLowerCase()}, email, ID…`}
              className="h-8 ps-8 text-xs"
              aria-label="Search earners"
            />
          </div>

          <Select value={countryFilter} onValueChange={setCountryFilter}>
            <SelectTrigger
              className="h-8 w-[140px] text-xs"
              aria-label="Filter by country"
            >
              <SelectValue placeholder="Country" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All countries</SelectItem>
              {countries.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={segmentFilter}
            onValueChange={(v) => setSegmentFilter(v as EarnerSegmentFilter)}
          >
            <SelectTrigger
              className="h-8 w-[180px] text-xs"
              aria-label="Filter by segment"
            >
              <SelectValue placeholder="Segment" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All earners</SelectItem>
              <SelectItem value="a_book_candidate">A-Book candidates</SelectItem>
              <SelectItem value="high_extraction">
                High extraction (≥ {ops.policy.whaleExtractionMultipleCap}x)
              </SelectItem>
              <SelectItem value="flagged">
                Flagged (AML / Breach / Cluster)
              </SelectItem>
              <SelectItem value="negative_firm_net">Negative firm net</SelectItem>
              <SelectItem value="actioned">Actioned by desk</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sortKey}
            onValueChange={(v) => setSortKey(v as EarnerSortKey)}
          >
            <SelectTrigger
              className="h-8 w-[170px] text-xs"
              aria-label="Sort earners"
            >
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="disbursed">Sort: Disbursed payouts</SelectItem>
              <SelectItem value="extraction">Sort: Extraction multiple</SelectItem>
              <SelectItem value="net_loss">Sort: Net firm loss</SelectItem>
              <SelectItem value="payout_count">Sort: Payout count</SelectItem>
              <SelectItem value="funded_capital">Sort: Funded capital</SelectItem>
            </SelectContent>
          </Select>

          {hasActiveFilters ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 px-2 text-xs"
              onClick={() => {
                setSearch("");
                setCountryFilter("all");
                setSegmentFilter("all");
                setSortKey("disbursed");
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Reset filters
            </Button>
          ) : null}

          <span className="ms-auto text-xs text-muted-foreground">
            {filteredRows.length} of {report.totalEarners} earners
          </span>
        </div>

        {/* Earners Leaderboard Table */}
        <div className="rounded-lg border bg-card">
          <DataTable
            columns={columns}
            data={filteredRows}
            rowKey={(r) => r.trader.id}
            pageSize={10}
            emptyTitle="No earners match your filters"
            emptyDescription="Adjust the date range, segment, or country filter to inspect funded earners."
          />
        </div>

        <p className="text-xs text-muted-foreground">
          Estimated fee revenue models each {term("challenge").toLowerCase()} at{" "}
          {ops.policy.baseFeeRatePct}% of account size (fallback to funded/active
          account balance when no {term("challenge").toLowerCase()} record is
          linked). Rejected and failed payout requests are excluded from
          disbursed totals and extraction multiples. Total{" "}
          {term("challenge").toLowerCase()} records evaluated:{" "}
          {formatCompact(challenges.length)}.
        </p>
      </PageContent>

      {/* Dialog 1: Earner Forensic Inspector */}
      <Dialog
        open={!!activeInspectRow}
        onOpenChange={(open) => {
          if (!open) setInspectRow(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          {activeInspectRow ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span>{activeInspectRow.trader.name}</span>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    Rank #{activeInspectRow.rank}
                  </Badge>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {activeInspectRow.country}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  {activeInspectRow.email} · ID: {activeInspectRow.trader.id}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-md border p-2.5">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Disbursed
                    </p>
                    <p className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(activeInspectRow.disbursedPayoutsUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {activeInspectRow.payoutSharePct}% of firm payouts
                    </p>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Pending
                    </p>
                    <p className="font-mono text-sm font-semibold text-amber-700 dark:text-amber-400">
                      {formatCurrency(activeInspectRow.pendingPayoutsUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {activeInspectRow.excludedPayoutsCount} rejected/failed excl.
                    </p>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Est. Fee Revenue
                    </p>
                    <p className="font-mono text-sm font-semibold text-foreground">
                      {formatCurrency(activeInspectRow.estimatedFeeRevenueUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {activeInspectRow.extractionMultiple.toFixed(2)}x extraction
                    </p>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Net Firm P&L
                    </p>
                    <p
                      className={cn(
                        "font-mono text-sm font-semibold",
                        activeInspectRow.netFirmPnlUsd >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400",
                      )}
                    >
                      {activeInspectRow.netFirmPnlUsd >= 0 ? "+" : ""}
                      {formatCurrency(activeInspectRow.netFirmPnlUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Fees minus disbursed
                    </p>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Funded Capital
                    </p>
                    <p className="font-mono text-sm font-semibold text-foreground">
                      {formatCurrency(activeInspectRow.fundedCapitalUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {activeInspectRow.fundedAccounts} funded ·{" "}
                      {activeInspectRow.activeAccounts} active
                    </p>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Avg Split / Payout
                    </p>
                    <p className="font-mono text-sm font-semibold text-foreground">
                      {activeInspectRow.avgProfitSplitPct}%
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Avg {formatCurrency(activeInspectRow.avgPayoutUsd, currency)}
                    </p>
                  </div>
                </div>

                {/* Live Compliance Signals */}
                <div className="space-y-1.5 rounded-md border bg-muted/20 p-3">
                  <p className="text-xs font-semibold text-foreground">
                    Live Compliance & Routing Signals
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeInspectRow.amlHoldActive ? (
                      <StatusBadge tone="danger">AML Payout Hold</StatusBadge>
                    ) : null}
                    {activeInspectRow.openBreachesCount > 0 ? (
                      <StatusBadge
                        tone={
                          activeInspectRow.criticalBreachesCount > 0
                            ? "danger"
                            : "warning"
                        }
                      >
                        {activeInspectRow.openBreachesCount} Open Breach(es)
                      </StatusBadge>
                    ) : null}
                    {activeInspectRow.clusterHitCount > 0 ? (
                      <StatusBadge tone="warning">
                        {activeInspectRow.clusterHitCount} Collusion Cluster Hit(s)
                      </StatusBadge>
                    ) : null}
                    {!activeInspectRow.isFlagged ? (
                      <StatusBadge tone="success">
                        No Active Risk Flags
                      </StatusBadge>
                    ) : null}
                    <StatusBadge
                      tone={
                        recommendationMeta(activeInspectRow.recommendedAction)
                          .tone
                      }
                    >
                      Rec:{" "}
                      {
                        recommendationMeta(activeInspectRow.recommendedAction)
                          .label
                      }
                    </StatusBadge>
                  </div>
                  {activeInspectRow.appliedAction ? (
                    <div className="mt-2 rounded border bg-background p-2 text-xs">
                      <span className="font-medium">
                        Applied:{" "}
                        {
                          WHALE_ACTION_META[activeInspectRow.appliedAction.tag]
                            .label
                        }
                      </span>{" "}
                      by {activeInspectRow.appliedAction.actor} —{" "}
                      <span className="text-muted-foreground">
                        {activeInspectRow.appliedAction.reason}
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Recent Payout History */}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-foreground">
                    Payout History ({RANGE_LABELS[range]})
                  </p>
                  {activeInspectRow.recentPayouts.length === 0 ? (
                    <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                      No payouts recorded in the selected time range.
                    </p>
                  ) : (
                    <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
                      {activeInspectRow.recentPayouts.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-xs odd:bg-muted/30"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-medium">
                              {p.reference}
                            </span>
                            <StatusBadge tone={payoutStatusTone(p.status)}>
                              {p.status}
                            </StatusBadge>
                            <span className="text-[11px] text-muted-foreground">
                              {p.method} · {p.profitSplit}% split
                            </span>
                          </div>
                          <div className="flex items-center gap-3 tabular-nums">
                            <span className="font-semibold">
                              {formatCurrency(p.amount, p.currency || currency)}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {new Date(
                                p.processedAt ?? p.createdAt,
                              ).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      navigate("trader-detail", {
                        id: activeInspectRow.trader.id,
                      })
                    }
                  >
                    Open {term("trader")} Profile
                    <ArrowUpRight className="ms-1 h-3 w-3" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate("pre-payout-audit")}
                  >
                    Pre-Payout Audit
                    <ArrowUpRight className="ms-1 h-3 w-3" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canConfigure}
                    onClick={() => {
                      const target = activeInspectRow;
                      setInspectRow(null);
                      openActionDialog(target);
                    }}
                  >
                    Apply Action
                  </Button>
                  <Button
                    size="sm"
                    disabled={!canConfigure && !activeInspectRow.escalatedCaseId}
                    onClick={() => handleEscalateToCase(activeInspectRow)}
                  >
                    {activeInspectRow.escalatedCaseId
                      ? `View ${activeInspectRow.escalatedCaseId}`
                      : "Escalate Risk Case"}
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Apply Whale Governance Action */}
      <Dialog
        open={!!actionTarget}
        onOpenChange={(open) => {
          if (!open) {
            setActionTarget(null);
            setActionError(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Whale Governance Action</DialogTitle>
            <DialogDescription>
              {actionTarget
                ? `Record an audited routing or risk action for ${actionTarget.trader.name} (${formatCurrency(actionTarget.disbursedPayoutsUsd, currency)} disbursed).`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="whale-action-select" className="text-xs">
                Governance Action
              </Label>
              <Select
                value={actionTag}
                onValueChange={(v) => setActionTag(v as WhaleActionTag)}
              >
                <SelectTrigger id="whale-action-select" className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WHALE_ACTION_ORDER.map((tag) => (
                    <SelectItem key={tag} value={tag}>
                      {WHALE_ACTION_META[tag].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {WHALE_ACTION_META[actionTag].description}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="whale-action-reason" className="text-xs">
                Mandatory Audit Rationale (min 8 chars)
              </Label>
              <Textarea
                id="whale-action-reason"
                value={actionReason}
                onChange={(e) => {
                  setActionReason(e.target.value);
                  if (actionError) setActionError(null);
                }}
                placeholder="Document extraction findings, execution quality, or compliance sign-off…"
                className="min-h-[88px] text-xs"
              />
              {actionError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {actionError}
                </p>
              ) : null}
            </div>
          </div>

          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div>
              {actionTarget?.appliedAction ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-xs text-rose-600 hover:text-rose-700"
                  disabled={!canConfigure}
                  onClick={handleClearAction}
                >
                  Clear Action
                </Button>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setActionTarget(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!canConfigure}
                onClick={handleSaveAction}
              >
                Save Action
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Whale Thresholds Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Whale Risk & A-Book Thresholds</DialogTitle>
            <DialogDescription>
              Adjust fee modeling, extraction caps, A-Book graduation criteria,
              and Pareto concentration warning limits.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="policy-fee-rate" className="text-xs">
                Base Fee Rate (% of account size)
              </Label>
              <Input
                id="policy-fee-rate"
                type="number"
                step="0.05"
                min="0.1"
                max="5"
                disabled={!canConfigure}
                value={draftPolicy.baseFeeRatePct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    baseFeeRatePct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
              <p className="text-[10px] text-muted-foreground">
                Default {DEFAULT_WHALE_POLICY.baseFeeRatePct}% ($600 per $100k
                evaluation).
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="policy-extraction-cap" className="text-xs">
                Extraction Multiple Cap (x)
              </Label>
              <Input
                id="policy-extraction-cap"
                type="number"
                step="0.5"
                min="1"
                max="50"
                disabled={!canConfigure}
                value={draftPolicy.whaleExtractionMultipleCap}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    whaleExtractionMultipleCap: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
              <p className="text-[10px] text-muted-foreground">
                Highlights earners whose payouts / fees reach or exceed this
                multiple.
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="policy-abook-min" className="text-xs">
                A-Book Graduation Min Disbursed ({currency})
              </Label>
              <Input
                id="policy-abook-min"
                type="number"
                step="500"
                min="500"
                disabled={!canConfigure}
                value={draftPolicy.aBookGraduationMinPayoutUsd}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    aBookGraduationMinPayoutUsd: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="policy-top3-warn" className="text-xs">
                Top-3 Concentration Warning (%)
              </Label>
              <Input
                id="policy-top3-warn"
                type="number"
                step="1"
                min="10"
                max="95"
                disabled={!canConfigure}
                value={draftPolicy.top3ConcentrationWarnPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    top3ConcentrationWarnPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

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
              onClick={handleResetPolicy}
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
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
