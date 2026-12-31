"use client";

/**
 * Leaderboard Management — Institutional Prop-Firm Governance, Integrity & Prizes Console.
 *
 * Replaces the static 5-row mock board with live tenant-joined standings,
 * deterministic ranking across 5 metrics & 3 tie-breakers, anti-gaming anomaly
 * detection, formal disqualification/hide moderation with mandatory audit
 * reasons, bulk remediation, prize tier management, live trader portal preview,
 * immutable period winner snapshots, CSV exports, and session persistence.
 */

import * as React from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Lock,
  Medal,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Undo2,
  Users,
} from "lucide-react";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantChallenges,
  getTenantKyc,
  getTenantPayouts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  ACCOUNT_TIER_LABELS,
  ANOMALY_META,
  CADENCE_LABELS,
  DISQUALIFICATION_PRESETS,
  METRIC_LABELS,
  SEGMENT_LABELS,
  TIE_BREAKER_LABELS,
  VISIBILITY_LABELS,
  WINDOW_LABELS,
  buildLeaderboardCsvRows,
  buildLeaderboardEntries,
  computeLeaderboardKpis,
  computePrizePoolSummary,
  formatPublicTraderName,
  rankAndFilterLeaderboard,
  validateLeaderboardConfig,
  validateModerationReason,
  type LeaderboardAccountTier,
  type LeaderboardAuditItem,
  type LeaderboardCadence,
  type LeaderboardConfig,
  type LeaderboardFrozenSnapshot,
  type LeaderboardMetricKey,
  type LeaderboardPrizeTier,
  type LeaderboardSegment,
  type LeaderboardTieBreaker,
  type LeaderboardTraderEntry,
  type LeaderboardVisibility,
  type LeaderboardWindow,
} from "@/modules/challenges/leaderboard-management-logic";
import {
  bulkModerateLeaderboardEntries,
  clearLeaderboardEntryRankOverride,
  disqualifyLeaderboardEntry,
  freezeLeaderboardPeriodSnapshot,
  nudgeLeaderboardEntryRank,
  publishLeaderboardConfig,
  reinstateLeaderboardEntry,
  resetAllLeaderboardOverrides,
  setLeaderboardEntryHidden,
  useLeaderboardManagementState,
} from "@/modules/challenges/leaderboard-management-store";

type StandingsFilter =
  | "all"
  | "ranked"
  | "excluded"
  | "flagged"
  | "disqualified";

function cloneConfig(cfg: LeaderboardConfig): LeaderboardConfig {
  return {
    ...cfg,
    prizeTiers: cfg.prizeTiers.map((t) => ({ ...t })),
  };
}

function configsEqual(a: LeaderboardConfig, b: LeaderboardConfig): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function formatPrimaryMetricValue(
  entry: LeaderboardTraderEntry,
  metric: LeaderboardMetricKey,
): string {
  switch (metric) {
    case "profit-pct":
      return `${entry.gainPct >= 0 ? "+" : ""}${entry.gainPct.toFixed(2)}%`;
    case "profit-usd":
      return `${entry.profitUsd >= 0 ? "+" : ""}${formatCurrency(entry.profitUsd)}`;
    case "consistency":
      return `${entry.consistencyScore}/100`;
    case "risk-adjusted":
      return `${entry.riskAdjustedScore.toFixed(2)}x`;
    case "payouts-usd":
      return formatCurrency(entry.totalPayoutsUsd);
  }
}

function rankMedalClass(rank: number): string {
  if (rank === 1) return "text-amber-500";
  if (rank === 2) return "text-slate-400";
  if (rank === 3) return "text-amber-700";
  return "text-muted-foreground";
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return "Not yet published";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LeaderboardManagementPage() {
  const { user, tenant, navigate } = usePlatform();
  const canManage = hasPermission(user, "challenge.update");
  const actorName = user?.name ?? user?.email ?? "Admin Operator";
  const tenantId = tenant?.id ?? "tenant-alpha";

  const store = useLeaderboardManagementState();
  const [draftConfig, setDraftConfig] = React.useState<LeaderboardConfig>(() =>
    cloneConfig(store.config),
  );
  const [activeTab, setActiveTab] = React.useState("standings");

  // Keep draft synced when store config changes (e.g., after reset or publish)
  const lastSyncedRef = React.useRef(JSON.stringify(store.config));
  React.useEffect(() => {
    const serialized = JSON.stringify(store.config);
    if (serialized !== lastSyncedRef.current) {
      lastSyncedRef.current = serialized;
      setDraftConfig(cloneConfig(store.config));
    }
  }, [store.config]);

  const isDirty = React.useMemo(
    () => !configsEqual(draftConfig, store.config),
    [draftConfig, store.config],
  );
  const configErrors = React.useMemo(
    () => validateLeaderboardConfig(draftConfig),
    [draftConfig],
  );

  // Standings filtering & search
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<StandingsFilter>("all");

  // Dialog states
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [freezeOpen, setFreezeOpen] = React.useState(false);
  const [snapshotLabel, setSnapshotLabel] = React.useState(
    `${WINDOW_LABELS[draftConfig.window]} Standings`,
  );
  const [inspectEntry, setInspectEntry] =
    React.useState<LeaderboardTraderEntry | null>(null);
  const [dqDialog, setDqDialog] = React.useState<{
    open: boolean;
    targets: Array<{ accountId: string; traderName: string }>;
    reason: string;
    error: string | null;
  }>({ open: false, targets: [], reason: "", error: null });

  // Tenant live data
  const tenantData = React.useMemo(() => {
    return {
      accounts: getTenantAccounts(tenantId),
      traders: getTenantTraders(tenantId),
      challenges: getTenantChallenges(tenantId),
      breaches: getTenantBreaches(tenantId),
      payouts: getTenantPayouts(tenantId),
      kyc: getTenantKyc(tenantId),
    };
  }, [tenantId]);

  const allEntries = React.useMemo(
    () =>
      buildLeaderboardEntries({
        ...tenantData,
        overrides: store.overridesByAccountId,
      }),
    [tenantData, store.overridesByAccountId],
  );

  const { ranked, excluded } = React.useMemo(
    () => rankAndFilterLeaderboard(allEntries, draftConfig),
    [allEntries, draftConfig],
  );

  const prizeSummary = React.useMemo(
    () => computePrizePoolSummary(ranked, draftConfig.prizeTiers),
    [ranked, draftConfig.prizeTiers],
  );

  const kpis = React.useMemo(
    () =>
      computeLeaderboardKpis(
        allEntries,
        ranked,
        excluded,
        draftConfig,
        store.frozenSnapshots,
      ),
    [allEntries, ranked, excluded, draftConfig, store.frozenSnapshots],
  );

  const overrideCount = Object.keys(store.overridesByAccountId).length;

  const combinedRows = React.useMemo(() => {
    let list: LeaderboardTraderEntry[] = [];
    if (statusFilter === "ranked") {
      list = ranked;
    } else if (statusFilter === "excluded") {
      list = excluded;
    } else if (statusFilter === "flagged") {
      list = [...ranked, ...excluded].filter((e) => e.anomalies.length > 0);
    } else if (statusFilter === "disqualified") {
      list = excluded.filter((e) => e.disqualified);
    } else {
      list = [...ranked, ...excluded];
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.traderName.toLowerCase().includes(q) ||
        e.login.toLowerCase().includes(q) ||
        e.country.toLowerCase().includes(q) ||
        e.platform.toLowerCase().includes(q),
    );
  }, [ranked, excluded, statusFilter, searchQuery]);

  const visibleIds = React.useMemo(
    () => combinedRows.map((r) => r.accountId),
    [combinedRows],
  );
  const selection = useRowSelection("leaderboard-standings", visibleIds);

  /* ---------------------------------------------------------------- */
  /* Handlers                                                          */
  /* ---------------------------------------------------------------- */

  const handlePublish = () => {
    if (!canManage) return;
    if (configErrors.length > 0) {
      toast({
        title: "Cannot publish invalid configuration",
        description: configErrors[0],
        variant: "destructive",
      });
      return;
    }
    publishLeaderboardConfig(draftConfig, actorName);
    lastSyncedRef.current = JSON.stringify(draftConfig);
    toast({
      title: "Leaderboard settings published",
      description: `${METRIC_LABELS[draftConfig.metric]} · ${SEGMENT_LABELS[draftConfig.segment]} · ${VISIBILITY_LABELS[draftConfig.visibility]} · Top ${draftConfig.topNLimit}`,
    });
  };

  const handleDiscardDraft = () => {
    setDraftConfig(cloneConfig(store.config));
    toast({ title: "Reverted draft changes" });
  };

  const handleExportCsv = () => {
    const rows = buildLeaderboardCsvRows(ranked, draftConfig);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`leaderboard-${tenant?.slug ?? tenantId}-${stamp}.csv`, rows);
  };

  const handleExportSnapshotCsv = (snap: LeaderboardFrozenSnapshot) => {
    const rows = snap.topWinners.map((w) => ({
      Rank: w.rank,
      "Public Name": w.publicName,
      "Trader Name": w.traderName,
      Login: w.login,
      Country: w.country,
      "Gain (%)": w.gainPct,
      "Profit ($)": w.profitUsd,
      Reward: w.rewardLabel,
      "Cash Prize ($)": w.cashValueUsd,
    }));
    exportToCsv(`leaderboard-snapshot-${snap.id}.csv`, rows);
  };

  const openSingleDq = (entry: LeaderboardTraderEntry) => {
    setDqDialog({
      open: true,
      targets: [{ accountId: entry.accountId, traderName: entry.traderName }],
      reason: entry.moderationReason ?? "",
      error: null,
    });
  };

  const openBulkDq = () => {
    const targets = combinedRows
      .filter((r) => selection.selectedIds.has(r.accountId))
      .map((r) => ({ accountId: r.accountId, traderName: r.traderName }));
    if (targets.length === 0) return;
    setDqDialog({
      open: true,
      targets,
      reason: "",
      error: null,
    });
  };

  const submitDisqualification = () => {
    const err = validateModerationReason(dqDialog.reason);
    if (err) {
      setDqDialog((prev) => ({ ...prev, error: err }));
      return;
    }
    if (dqDialog.targets.length === 1) {
      const t = dqDialog.targets[0];
      disqualifyLeaderboardEntry(t.accountId, t.traderName, dqDialog.reason, actorName);
      toast({
        title: `Disqualified ${t.traderName}`,
        description: dqDialog.reason.trim(),
      });
    } else {
      bulkModerateLeaderboardEntries(
        dqDialog.targets,
        "disqualify",
        dqDialog.reason,
        actorName,
      );
      toast({
        title: `Disqualified ${dqDialog.targets.length} entries`,
        description: dqDialog.reason.trim(),
      });
    }
    selection.clear();
    setDqDialog({ open: false, targets: [], reason: "", error: null });
  };

  const handleBulkHide = () => {
    const targets = combinedRows
      .filter((r) => selection.selectedIds.has(r.accountId))
      .map((r) => ({ accountId: r.accountId, traderName: r.traderName }));
    if (targets.length === 0) return;
    bulkModerateLeaderboardEntries(
      targets,
      "hide",
      "Bulk hidden during integrity review",
      actorName,
    );
    selection.clear();
    toast({ title: `Hid ${targets.length} entries from leaderboard` });
  };

  const handleBulkRestore = () => {
    const targets = combinedRows
      .filter((r) => selection.selectedIds.has(r.accountId))
      .map((r) => ({ accountId: r.accountId, traderName: r.traderName }));
    if (targets.length === 0) return;
    bulkModerateLeaderboardEntries(targets, "restore", undefined, actorName);
    selection.clear();
    toast({ title: `Restored ${targets.length} entries` });
  };

  const handleFreezeSnapshot = () => {
    const snap = freezeLeaderboardPeriodSnapshot(
      snapshotLabel.trim() || `${WINDOW_LABELS[draftConfig.window]} Snapshot`,
      ranked,
      draftConfig,
      actorName,
    );
    setFreezeOpen(false);
    toast({
      title: `Snapshot frozen: ${snap.label}`,
      description: `${snap.topWinners.length} winners locked · ${formatCurrency(snap.totalPrizeLiabilityUsd)} cash liability`,
    });
  };

  /* Prize tier helpers */
  const updatePrizeTier = (
    id: string,
    patch: Partial<LeaderboardPrizeTier>,
  ) => {
    setDraftConfig((prev) => ({
      ...prev,
      prizeTiers: prev.prizeTiers.map((t) =>
        t.id === id ? { ...t, ...patch } : t,
      ),
    }));
  };

  const addPrizeTier = () => {
    const maxTo = draftConfig.prizeTiers.reduce(
      (max, t) => Math.max(max, t.rankTo),
      0,
    );
    const nextFrom = maxTo + 1;
    const nextTier: LeaderboardPrizeTier = {
      id: `tier-${Date.now().toString(36)}`,
      rankFrom: nextFrom,
      rankTo: nextFrom + 4,
      rewardLabel: "$100 Cash Bonus",
      cashValueUsd: 100,
      challengeGrantSizeUsd: 0,
    };
    setDraftConfig((prev) => ({
      ...prev,
      prizeTiers: [...prev.prizeTiers, nextTier],
    }));
  };

  const removePrizeTier = (id: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      prizeTiers: prev.prizeTiers.filter((t) => t.id !== id),
    }));
  };

  /* ---------------------------------------------------------------- */
  /* Table Columns                                                     */
  /* ---------------------------------------------------------------- */

  const columns: Column<LeaderboardTraderEntry>[] = [
    {
      key: "select",
      header: (
        <Checkbox
          checked={selection.isAllSelected(visibleIds) && visibleIds.length > 0}
          onCheckedChange={() => selection.toggleAll(visibleIds)}
          aria-label="Select all visible rows"
        />
      ),
      className: "w-10",
      cell: (row) => (
        <Checkbox
          checked={selection.isSelected(row.accountId)}
          onCheckedChange={() => selection.toggle(row.accountId)}
          aria-label={`Select ${row.traderName}`}
        />
      ),
    },
    {
      key: "rank",
      header: "Rank",
      className: "w-28",
      cell: (row) => {
        if (row.displayRank !== undefined) {
          return (
            <div className="flex flex-col gap-0.5">
              <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums">
                {row.displayRank <= 3 && (
                  <Medal className={`h-4 w-4 ${rankMedalClass(row.displayRank)}`} />
                )}
                #{row.displayRank}
              </span>
              {row.manualRankOffset !== 0 && (
                <Badge variant="outline" className="w-fit px-1.5 py-0 text-[10px]">
                  pin {row.manualRankOffset > 0 ? `+${row.manualRankOffset}` : row.manualRankOffset}
                </Badge>
              )}
            </div>
          );
        }
        return (
          <StatusBadge tone={row.disqualified ? "danger" : row.hidden ? "warning" : "muted"}>
            {row.disqualified ? "DQ" : row.hidden ? "Hidden" : "Excluded"}
          </StatusBadge>
        );
      },
    },
    {
      key: "trader",
      header: "Trader & Account",
      cell: (row) => {
        const publicHandle = formatPublicTraderName(
          row.traderName,
          draftConfig.anonymize,
        );
        return (
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setInspectEntry(row)}
                className="font-medium text-foreground hover:underline"
              >
                {row.traderName}
              </button>
              <Badge variant="secondary" className="text-[10px] font-normal">
                {row.phase}
              </Badge>
              {draftConfig.showCountry && (
                <span className="text-[11px] text-muted-foreground">{row.country}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span className="font-mono">{row.login}</span>
              <span>· {formatCurrency(row.accountSize)}</span>
              {draftConfig.anonymize && (
                <span>· Public: “{publicHandle}”</span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: "performance",
      header: `Primary (${METRIC_LABELS[draftConfig.metric]})`,
      className: "text-right",
      cell: (row) => (
        <div className="space-y-0.5 text-right tabular-nums">
          <div className="font-semibold text-foreground">
            {formatPrimaryMetricValue(row, draftConfig.metric)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {row.gainPct >= 0 ? "+" : ""}
            {row.gainPct.toFixed(1)}% · DD {row.maxDrawdownPct.toFixed(1)}% · Cons {row.consistencyScore}
          </div>
        </div>
      ),
    },
    {
      key: "activity",
      header: "Activity & Integrity",
      cell: (row) => (
        <div className="space-y-1">
          <div className="text-xs text-muted-foreground tabular-nums">
            {row.trades} trades · {row.activeDays}d active ·{" "}
            {formatCurrency(row.totalPayoutsUsd)} paid
          </div>
          <div className="flex flex-wrap gap-1">
            {row.anomalies.length === 0 ? (
              <StatusBadge tone="success">Clean</StatusBadge>
            ) : (
              row.anomalies.map((code) => (
                <StatusBadge key={code} tone={ANOMALY_META[code].severity}>
                  {ANOMALY_META[code].label}
                </StatusBadge>
              ))
            )}
          </div>
          {row.exclusionReasons.length > 0 && row.displayRank === undefined && (
            <p className="max-w-[260px] truncate text-[11px] text-muted-foreground">
              {row.exclusionReasons[0]}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "prize",
      header: "Prize Tier",
      cell: (row) =>
        row.assignedPrize ? (
          <div className="space-y-0.5">
            <Badge variant="outline" className="gap-1 border-amber-500/40 text-amber-700 dark:text-amber-400">
              <Award className="h-3 w-3" />
              {formatCurrency(row.assignedPrize.cashValueUsd)}
            </Badge>
            <p className="max-w-[160px] truncate text-[11px] text-muted-foreground">
              {row.assignedPrize.rewardLabel}
            </p>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "actions",
      header: "Controls",
      className: "text-right",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1">
          {row.displayRank !== undefined && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={!canManage}
                title="Move up 1 slot"
                onClick={() =>
                  nudgeLeaderboardEntryRank(row.accountId, row.traderName, -1, actorName)
                }
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={!canManage}
                title="Move down 1 slot"
                onClick={() =>
                  nudgeLeaderboardEntryRank(row.accountId, row.traderName, 1, actorName)
                }
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
              {row.manualRankOffset !== 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  disabled={!canManage}
                  title="Clear manual pin"
                  onClick={() =>
                    clearLeaderboardEntryRankOverride(row.accountId, row.traderName, actorName)
                  }
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Inspect integrity telemetry"
            onClick={() => setInspectEntry(row)}
          >
            <Search className="h-3.5 w-3.5" />
          </Button>
          {row.disqualified ? (
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={!canManage}
              onClick={() => {
                reinstateLeaderboardEntry(row.accountId, row.traderName, actorName);
                toast({ title: `Reinstated ${row.traderName}` });
              }}
            >
              Reinstate
            </Button>
          ) : (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={!canManage}
                title={row.hidden ? "Restore visibility" : "Temporarily hide"}
                onClick={() => {
                  setLeaderboardEntryHidden(
                    row.accountId,
                    row.traderName,
                    !row.hidden,
                    actorName,
                  );
                  toast({
                    title: row.hidden
                      ? `Restored ${row.traderName}`
                      : `Hid ${row.traderName}`,
                  });
                }}
              >
                {row.hidden ? (
                  <Eye className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                disabled={!canManage}
                onClick={() => openSingleDq(row)}
              >
                DQ
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  const auditColumns: Column<LeaderboardAuditItem>[] = [
    {
      key: "time",
      header: "Timestamp",
      className: "w-40",
      cell: (a) => (
        <span className="font-mono text-xs text-muted-foreground">
          {formatTimestamp(a.at)}
        </span>
      ),
    },
    {
      key: "severity",
      header: "Severity",
      className: "w-24",
      cell: (a) => (
        <StatusBadge
          tone={
            a.severity === "critical"
              ? "danger"
              : a.severity === "warning"
                ? "warning"
                : "info"
          }
        >
          {a.severity}
        </StatusBadge>
      ),
    },
    {
      key: "action",
      header: "Action",
      className: "w-52",
      cell: (a) => <span className="font-mono text-xs">{a.action}</span>,
    },
    {
      key: "summary",
      header: "Summary",
      cell: (a) => <span className="text-sm">{a.summary}</span>,
    },
    {
      key: "actor",
      header: "Operator",
      className: "w-36",
      cell: (a) => (
        <span className="text-xs text-muted-foreground">{a.actor}</span>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Leaderboard Management"
        description="Govern public & funded rankings, enforce anti-gaming integrity filters, moderate disqualifications with audit trail, manage prize pools, and freeze period winner snapshots."
        icon={Trophy}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              tone={
                draftConfig.visibility === "hidden"
                  ? "muted"
                  : isDirty
                    ? "warning"
                    : "success"
              }
            >
              {isDirty
                ? "Draft changes"
                : VISIBILITY_LABELS[draftConfig.visibility]}
            </StatusBadge>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setPreviewOpen(true)}
            >
              <Eye className="h-3.5 w-3.5" />
              Live Preview
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={!canManage || ranked.length === 0}
              onClick={() => {
                setSnapshotLabel(
                  `${WINDOW_LABELS[draftConfig.window]} · ${SEGMENT_LABELS[draftConfig.segment]}`,
                );
                setFreezeOpen(true);
              }}
            >
              <Camera className="h-3.5 w-3.5" />
              Freeze Snapshot
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={handleExportCsv}
              disabled={ranked.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={!canManage || configErrors.length > 0}
              onClick={handlePublish}
            >
              <Save className="h-3.5 w-3.5" />
              Publish Settings
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-6">
        {!canManage && (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="flex items-center gap-2.5 py-3 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0 text-amber-600" />
              Read-only access: modifying leaderboard criteria, hiding/disqualifying traders, or freezing prize snapshots requires the{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-foreground">
                challenge.update
              </code>{" "}
              permission.
            </CardContent>
          </Card>
        )}

        {configErrors.length > 0 && (
          <Card className="border-destructive/50 bg-destructive/5">
            <CardContent className="space-y-1 py-3 text-xs text-destructive">
              <p className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="h-4 w-4" />
                Configuration validation errors must be resolved before publishing:
              </p>
              <ul className="list-disc pl-5">
                {configErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {/* 4-Card Dynamic KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Ranked on Board"
            value={`${kpis.rankedCount}`}
            deltaLabel={`of ${kpis.totalPoolCount} accounts · Top ${draftConfig.topNLimit} cap`}
            icon={Trophy}
            tone="positive"
          />
          <MetricCard
            label="Integrity Alerts / DQ"
            value={`${kpis.flaggedCount} flagged`}
            deltaLabel={`${kpis.disqualifiedCount} DQ · ${kpis.hiddenCount} hidden`}
            icon={ShieldAlert}
            tone={kpis.flaggedCount > 0 || kpis.disqualifiedCount > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Awarded Prize Pool"
            value={formatCurrency(prizeSummary.awardedCashUsd)}
            deltaLabel={`+ ${formatCurrency(prizeSummary.awardedChallengeValueUsd)} challenge grants`}
            icon={Award}
            tone="info"
          />
          <MetricCard
            label="Frozen Snapshots"
            value={`${kpis.snapshotCount}`}
            deltaLabel={`Cadence: ${CADENCE_LABELS[draftConfig.cadence]} · ${store.publishedAt ? `Pub ${formatTimestamp(store.publishedAt)}` : "Seed defaults"}`}
            icon={History}
            tone="default"
          />
        </div>

        {/* Unsaved Draft Bar */}
        {isDirty && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-medium text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              Live standings below reflect your unpublished draft rules. Publish to push changes to the trader portal.
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleDiscardDraft}>
                Discard Draft
              </Button>
              <Button
                size="sm"
                disabled={!canManage || configErrors.length > 0}
                onClick={handlePublish}
              >
                Publish Now
              </Button>
            </div>
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="grid w-full grid-cols-2 lg:grid-cols-4">
            <TabsTrigger value="standings" className="gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Standings & Moderation
            </TabsTrigger>
            <TabsTrigger value="ranking" className="gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Ranking & Eligibility
            </TabsTrigger>
            <TabsTrigger value="visibility" className="gap-1.5">
              <Award className="h-3.5 w-3.5" />
              Period, Visibility & Prizes
            </TabsTrigger>
            <TabsTrigger value="governance" className="gap-1.5">
              <History className="h-3.5 w-3.5" />
              Snapshots & Audit Trail
            </TabsTrigger>
          </TabsList>

          {/* ---------------------------------------------------------- */}
          {/* TAB 1: Live Standings & Integrity Moderation                */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="standings" className="space-y-4">
            <Card>
              <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">
                    Live Standings & Anomaly Remediation
                  </CardTitle>
                  <CardDescription>
                    Ranked by <strong>{METRIC_LABELS[draftConfig.metric]}</strong> (tie-break:{" "}
                    <strong>{TIE_BREAKER_LABELS[draftConfig.tieBreaker]}</strong>) across{" "}
                    <strong>{SEGMENT_LABELS[draftConfig.segment]}</strong>.
                  </CardDescription>
                </div>
                {overrideCount > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={!canManage}
                    onClick={() => {
                      resetAllLeaderboardOverrides(actorName);
                      toast({ title: "Reset all manual leaderboard overrides" });
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Overrides ({overrideCount})
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Filter Toolbar */}
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="relative w-full md:max-w-xs">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search trader, login, country…"
                      className="pl-8"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "all", label: `All (${allEntries.length})` },
                        { id: "ranked", label: `Ranked (${ranked.length})` },
                        { id: "excluded", label: `Excluded (${excluded.length})` },
                        { id: "flagged", label: `Flagged (${kpis.flaggedCount})` },
                        { id: "disqualified", label: `DQ (${kpis.disqualifiedCount})` },
                      ] as const
                    ).map((pill) => (
                      <Button
                        key={pill.id}
                        size="sm"
                        variant={statusFilter === pill.id ? "default" : "outline"}
                        className="h-8 text-xs"
                        onClick={() => setStatusFilter(pill.id)}
                      >
                        {pill.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Bulk Selection Toolbar */}
                {selection.count > 0 && (
                  <BulkActionsBar
                    count={selection.count}
                    total={visibleIds.length}
                    onClear={selection.clear}
                  >
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-xs"
                      disabled={!canManage}
                      onClick={handleBulkHide}
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      Bulk Hide
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-7 gap-1 text-xs"
                      disabled={!canManage}
                      onClick={openBulkDq}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Bulk Disqualify
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-7 gap-1 text-xs"
                      disabled={!canManage}
                      onClick={handleBulkRestore}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Bulk Restore
                    </Button>
                  </BulkActionsBar>
                )}

                <DataTable
                  columns={columns}
                  data={combinedRows}
                  rowKey={(r) => r.accountId}
                  emptyTitle="No matching accounts"
                  emptyDescription="Relax your search query or eligibility filters to include more accounts."
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 2: Ranking & Eligibility Engine                         */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="ranking" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Scoring & Segmentation</CardTitle>
                  <CardDescription>
                    Changes immediately recompute the Standings tab so you can preview impacts before publishing.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Primary Ranking Metric</Label>
                    <Select
                      disabled={!canManage}
                      value={draftConfig.metric}
                      onValueChange={(v) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          metric: v as LeaderboardMetricKey,
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(
                          Object.entries(METRIC_LABELS) as [
                            LeaderboardMetricKey,
                            string,
                          ][]
                        ).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Tie-Breaker Rule</Label>
                    <Select
                      disabled={!canManage}
                      value={draftConfig.tieBreaker}
                      onValueChange={(v) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          tieBreaker: v as LeaderboardTieBreaker,
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(
                          Object.entries(TIE_BREAKER_LABELS) as [
                            LeaderboardTieBreaker,
                            string,
                          ][]
                        ).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Program Segment</Label>
                      <Select
                        disabled={!canManage}
                        value={draftConfig.segment}
                        onValueChange={(v) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            segment: v as LeaderboardSegment,
                          }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(
                            Object.entries(SEGMENT_LABELS) as [
                              LeaderboardSegment,
                              string,
                            ][]
                          ).map(([k, label]) => (
                            <SelectItem key={k} value={k}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Account Size Tier</Label>
                      <Select
                        disabled={!canManage}
                        value={draftConfig.accountTier}
                        onValueChange={(v) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            accountTier: v as LeaderboardAccountTier,
                          }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(
                            Object.entries(ACCOUNT_TIER_LABELS) as [
                              LeaderboardAccountTier,
                              string,
                            ][]
                          ).map(([k, label]) => (
                            <SelectItem key={k} value={k}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Qualification Floors & Hygiene
                  </CardTitle>
                  <CardDescription>
                    Keep lucky single-trade prints, breached accounts, and unverified profiles off the public Hall of Fame.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="lb-min-trades">Min Closed Trades</Label>
                      <Input
                        id="lb-min-trades"
                        type="number"
                        min={0}
                        disabled={!canManage}
                        value={draftConfig.minTrades}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            minTrades: Number(e.target.value),
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="lb-min-days">Min Active Days</Label>
                      <Input
                        id="lb-min-days"
                        type="number"
                        min={0}
                        disabled={!canManage}
                        value={draftConfig.minActiveDays}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            minActiveDays: Number(e.target.value),
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="lb-min-profit">Min Profit %</Label>
                      <Input
                        id="lb-min-profit"
                        type="number"
                        step="0.5"
                        disabled={!canManage}
                        value={draftConfig.minProfitPct}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            minProfitPct: Number(e.target.value),
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Top-N Board Cap</Label>
                      <Select
                        disabled={!canManage}
                        value={String(draftConfig.topNLimit)}
                        onValueChange={(v) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            topNLimit: Number(v),
                          }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[10, 25, 50, 100].map((cap) => (
                            <SelectItem key={cap} value={String(cap)}>
                              Top {cap}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-3 border-t pt-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">
                          Exclude breached accounts
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Drops accounts with status breached or open risk violations.
                        </p>
                      </div>
                      <Switch
                        disabled={!canManage}
                        checked={draftConfig.excludeBreached}
                        onCheckedChange={(v) =>
                          setDraftConfig((prev) => ({ ...prev, excludeBreached: v }))
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">
                          Require active accounts only
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Excludes paused, blocked, passed, or pending accounts.
                        </p>
                      </div>
                      <Switch
                        disabled={!canManage}
                        checked={draftConfig.requireActive}
                        onCheckedChange={(v) =>
                          setDraftConfig((prev) => ({ ...prev, requireActive: v }))
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">
                          Require approved KYC
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Only identity-verified traders can appear publicly or win prizes.
                        </p>
                      </div>
                      <Switch
                        disabled={!canManage}
                        checked={draftConfig.requireKyc}
                        onCheckedChange={(v) =>
                          setDraftConfig((prev) => ({ ...prev, requireKyc: v }))
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 3: Period, Visibility & Prize Pool                      */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="visibility" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Period & Display Controls
                  </CardTitle>
                  <CardDescription>
                    Control rolling measurement window, refresh frequency, and trader privacy.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Rolling Window</Label>
                    <Select
                      disabled={!canManage}
                      value={draftConfig.window}
                      onValueChange={(v) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          window: v as LeaderboardWindow,
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(
                          Object.entries(WINDOW_LABELS) as [
                            LeaderboardWindow,
                            string,
                          ][]
                        ).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Refresh Cadence</Label>
                    <Select
                      disabled={!canManage}
                      value={draftConfig.cadence}
                      onValueChange={(v) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          cadence: v as LeaderboardCadence,
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(
                          Object.entries(CADENCE_LABELS) as [
                            LeaderboardCadence,
                            string,
                          ][]
                        ).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Audience Visibility</Label>
                    <Select
                      disabled={!canManage}
                      value={draftConfig.visibility}
                      onValueChange={(v) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          visibility: v as LeaderboardVisibility,
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(
                          Object.entries(VISIBILITY_LABELS) as [
                            LeaderboardVisibility,
                            string,
                          ][]
                        ).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-3 border-t pt-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">Show country codes</p>
                        <p className="text-xs text-muted-foreground">
                          Display trader nationality on public cards.
                        </p>
                      </div>
                      <Switch
                        disabled={!canManage}
                        checked={draftConfig.showCountry}
                        onCheckedChange={(v) =>
                          setDraftConfig((prev) => ({ ...prev, showCountry: v }))
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">
                          Anonymize trader names
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Show “First L.” (e.g., “Liam S.”) publicly.
                        </p>
                      </div>
                      <Switch
                        disabled={!canManage}
                        checked={draftConfig.anonymize}
                        onCheckedChange={(v) =>
                          setDraftConfig((prev) => ({ ...prev, anonymize: v }))
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-2">
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      Prize Pool & Reward Tier Schedule
                    </CardTitle>
                    <CardDescription>
                      Budgeted cash pool:{" "}
                      <strong>
                        {formatCurrency(prizeSummary.configuredCashBudgetUsd)}
                      </strong>{" "}
                      · Currently awarded:{" "}
                      <strong>
                        {formatCurrency(prizeSummary.awardedCashUsd)}
                      </strong>{" "}
                      across {prizeSummary.prizeWinnersCount} ranked winners.
                    </CardDescription>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={!canManage}
                    onClick={addPrizeTier}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Tier
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  {draftConfig.prizeTiers.length === 0 ? (
                    <p className="rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground">
                      No prize tiers configured. Click “Add Tier” to define cash or evaluation-grant rewards.
                    </p>
                  ) : (
                    draftConfig.prizeTiers.map((tier) => (
                      <div
                        key={tier.id}
                        className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-12 sm:items-end"
                      >
                        <div className="sm:col-span-2">
                          <Label className="text-[11px]">From Rank</Label>
                          <Input
                            type="number"
                            min={1}
                            disabled={!canManage}
                            value={tier.rankFrom}
                            onChange={(e) =>
                              updatePrizeTier(tier.id, {
                                rankFrom: Number(e.target.value),
                              })
                            }
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-[11px]">To Rank</Label>
                          <Input
                            type="number"
                            min={1}
                            disabled={!canManage}
                            value={tier.rankTo}
                            onChange={(e) =>
                              updatePrizeTier(tier.id, {
                                rankTo: Number(e.target.value),
                              })
                            }
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <Label className="text-[11px]">Reward Label</Label>
                          <Input
                            disabled={!canManage}
                            value={tier.rewardLabel}
                            onChange={(e) =>
                              updatePrizeTier(tier.id, {
                                rewardLabel: e.target.value,
                              })
                            }
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-[11px]">Cash ($)</Label>
                          <Input
                            type="number"
                            min={0}
                            disabled={!canManage}
                            value={tier.cashValueUsd}
                            onChange={(e) =>
                              updatePrizeTier(tier.id, {
                                cashValueUsd: Number(e.target.value),
                              })
                            }
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-[11px]">Grant Size ($)</Label>
                          <Input
                            type="number"
                            min={0}
                            step="5000"
                            disabled={!canManage}
                            value={tier.challengeGrantSizeUsd}
                            onChange={(e) =>
                              updatePrizeTier(tier.id, {
                                challengeGrantSizeUsd: Number(e.target.value),
                              })
                            }
                          />
                        </div>
                        <div className="flex justify-end sm:col-span-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 text-destructive hover:text-destructive"
                            disabled={!canManage}
                            onClick={() => removePrizeTier(tier.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 4: Frozen Snapshots & Audit Trail                       */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="governance" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Frozen Period Winner Snapshots
                  </CardTitle>
                  <CardDescription>
                    Immutable end-of-period standings locked for prize fulfillment and marketing verification.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  className="gap-1.5"
                  disabled={!canManage || ranked.length === 0}
                  onClick={() => setFreezeOpen(true)}
                >
                  <Camera className="h-3.5 w-3.5" />
                  Freeze Current Board
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {store.frozenSnapshots.length === 0 ? (
                  <p className="rounded-md border border-dashed py-8 text-center text-xs text-muted-foreground">
                    No period snapshots frozen yet. Click “Freeze Current Board” at month-end to lock final winners and prize liabilities.
                  </p>
                ) : (
                  store.frozenSnapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="space-y-3 rounded-lg border bg-card p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{snap.label}</p>
                          <p className="text-xs text-muted-foreground">
                            {WINDOW_LABELS[snap.window]} · {SEGMENT_LABELS[snap.segment]} ·{" "}
                            {METRIC_LABELS[snap.metric]} · Frozen{" "}
                            {formatTimestamp(snap.frozenAt)} by {snap.frozenBy}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge tone="info">
                            {formatCurrency(snap.totalPrizeLiabilityUsd)} cash liability
                          </StatusBadge>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 text-xs"
                            onClick={() => handleExportSnapshotCsv(snap)}
                          >
                            <Download className="h-3 w-3" />
                            CSV
                          </Button>
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {snap.topWinners.slice(0, 3).map((w) => (
                          <div
                            key={w.accountId}
                            className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-xs"
                          >
                            <span className="inline-flex items-center gap-1.5 font-medium">
                              <Medal className={`h-3.5 w-3.5 ${rankMedalClass(w.rank)}`} />
                              #{w.rank} {w.publicName}
                            </span>
                            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {w.gainPct >= 0 ? "+" : ""}
                              {w.gainPct.toFixed(1)}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Leaderboard Configuration & Moderation Audit Log
                </CardTitle>
                <CardDescription>
                  Every published rule change, manual rank nudge, hide/restore, disqualification, and snapshot freeze is persisted here and dispatched to the global audit log.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={auditColumns}
                  data={store.auditHistory}
                  rowKey={(a) => a.id}
                  emptyTitle="No recorded leaderboard actions yet"
                  emptyDescription="Publish settings, adjust a rank, or disqualify an entry to record an audit entry."
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* ------------------------------------------------------------ */}
      {/* Live Trader Portal Preview Dialog                             */}
      {/* ------------------------------------------------------------ */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" />
              Live Trader Portal Preview
            </DialogTitle>
            <DialogDescription>
              Exact view traders see under your current rules ({METRIC_LABELS[draftConfig.metric]} ·{" "}
              {WINDOW_LABELS[draftConfig.window]} · {VISIBILITY_LABELS[draftConfig.visibility]}). Hidden and disqualified entries are stripped.
            </DialogDescription>
          </DialogHeader>

          {draftConfig.visibility === "hidden" ? (
            <div className="rounded-lg border border-dashed py-12 text-center">
              <EyeOff className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
              <p className="font-medium">Leaderboard Hidden from Portal</p>
              <p className="text-xs text-muted-foreground">
                Switch Audience Visibility to “Public” or “Authenticated traders only” to display standings.
              </p>
            </div>
          ) : ranked.length === 0 ? (
            <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
              No eligible traders qualify under current filters.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top 3 Podium */}
              <div className="grid gap-3 sm:grid-cols-3">
                {ranked.slice(0, 3).map((entry, i) => (
                  <Card key={entry.accountId} className={i === 0 ? "border-amber-500/50 bg-amber-500/5" : ""}>
                    <CardContent className="space-y-1.5 p-4 text-center">
                      <Medal className={`mx-auto h-6 w-6 ${rankMedalClass(i + 1)}`} />
                      <p className="text-xs text-muted-foreground">#{i + 1}</p>
                      <p className="font-semibold">
                        {formatPublicTraderName(entry.traderName, draftConfig.anonymize)}
                      </p>
                      {draftConfig.showCountry && (
                        <p className="text-[11px] text-muted-foreground">{entry.country}</p>
                      )}
                      <p className="font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatPrimaryMetricValue(entry, draftConfig.metric)}
                      </p>
                      {entry.assignedPrize && (
                        <Badge variant="outline" className="text-[10px]">
                          {entry.assignedPrize.rewardLabel}
                        </Badge>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Public Table Rows */}
              <div className="overflow-hidden rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left">Rank</th>
                      <th className="px-3 py-2 text-left">Trader</th>
                      {draftConfig.showCountry && (
                        <th className="px-3 py-2 text-left">Country</th>
                      )}
                      <th className="px-3 py-2 text-right">
                        {METRIC_LABELS[draftConfig.metric]}
                      </th>
                      <th className="px-3 py-2 text-right">Prize</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {ranked.slice(0, 15).map((entry) => (
                      <tr key={entry.accountId}>
                        <td className="px-3 py-2 font-mono font-medium">
                          #{entry.displayRank}
                        </td>
                        <td className="px-3 py-2">
                          {formatPublicTraderName(
                            entry.traderName,
                            draftConfig.anonymize,
                          )}
                        </td>
                        {draftConfig.showCountry && (
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            {entry.country}
                          </td>
                        )}
                        <td className="px-3 py-2 text-right font-mono font-medium tabular-nums">
                          {formatPrimaryMetricValue(entry, draftConfig.metric)}
                        </td>
                        <td className="px-3 py-2 text-right text-xs text-muted-foreground">
                          {entry.assignedPrize
                            ? formatCurrency(entry.assignedPrize.cashValueUsd)
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>
              Close Preview
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------ */}
      {/* Disqualification Reason Dialog (Single or Bulk)               */}
      {/* ------------------------------------------------------------ */}
      <Dialog
        open={dqDialog.open}
        onOpenChange={(open) =>
          setDqDialog((prev) => ({ ...prev, open, error: null }))
        }
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" />
              Disqualify{" "}
              {dqDialog.targets.length === 1
                ? dqDialog.targets[0].traderName
                : `${dqDialog.targets.length} Leaderboard Entries`}
            </DialogTitle>
            <DialogDescription>
              A mandatory audit reason (at least 8 characters) is recorded permanently in the moderation log and global audit trail.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {DISQUALIFICATION_PRESETS.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() =>
                    setDqDialog((prev) => ({
                      ...prev,
                      reason: preset,
                      error: null,
                    }))
                  }
                >
                  {preset}
                </Button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dq-reason">Audit Reason</Label>
              <Textarea
                id="dq-reason"
                rows={3}
                placeholder="Describe evidence or risk rule violated…"
                value={dqDialog.reason}
                onChange={(e) =>
                  setDqDialog((prev) => ({
                    ...prev,
                    reason: e.target.value,
                    error: null,
                  }))
                }
              />
              {dqDialog.error && (
                <p className="text-xs text-destructive">{dqDialog.error}</p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setDqDialog({ open: false, targets: [], reason: "", error: null })
              }
            >
              Cancel
            </Button>
            <Button variant="destructive" onClick={submitDisqualification}>
              Confirm Disqualification
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------ */}
      {/* Freeze Period Snapshot Dialog                                 */}
      {/* ------------------------------------------------------------ */}
      <Dialog open={freezeOpen} onOpenChange={setFreezeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-primary" />
              Freeze Period Winner Snapshot
            </DialogTitle>
            <DialogDescription>
              Locks the top {Math.min(25, ranked.length)} currently ranked traders and{" "}
              <strong>{formatCurrency(prizeSummary.awardedCashUsd)}</strong> in cash prize allocations for payout operations.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="snap-label">Snapshot Label</Label>
            <Input
              id="snap-label"
              value={snapshotLabel}
              onChange={(e) => setSnapshotLabel(e.target.value)}
              placeholder="e.g., December 2026 Funded Cup Final"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFreezeOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleFreezeSnapshot}>Lock & Save Snapshot</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------ */}
      {/* Inspect Trader Integrity Dialog                               */}
      {/* ------------------------------------------------------------ */}
      <Dialog
        open={Boolean(inspectEntry)}
        onOpenChange={(open) => !open && setInspectEntry(null)}
      >
        <DialogContent className="max-w-lg">
          {inspectEntry && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between gap-2">
                  <span>{inspectEntry.traderName}</span>
                  <Badge variant="secondary">{inspectEntry.phase}</Badge>
                </DialogTitle>
                <DialogDescription>
                  Account {inspectEntry.login} · {inspectEntry.platform} ·{" "}
                  {inspectEntry.country} · Public handle “
                  {formatPublicTraderName(
                    inspectEntry.traderName,
                    draftConfig.anonymize,
                  )}
                  ”
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-md border p-2.5">
                  <p className="text-[11px] text-muted-foreground">Account Size</p>
                  <p className="font-mono font-semibold">
                    {formatCurrency(inspectEntry.accountSize)}
                  </p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-[11px] text-muted-foreground">Gain % / Profit</p>
                  <p className="font-mono font-semibold">
                    {inspectEntry.gainPct >= 0 ? "+" : ""}
                    {inspectEntry.gainPct.toFixed(2)}% ({formatCurrency(inspectEntry.profitUsd)})
                  </p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-[11px] text-muted-foreground">Consistency / Max DD</p>
                  <p className="font-mono font-semibold">
                    {inspectEntry.consistencyScore}/100 · {inspectEntry.maxDrawdownPct.toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-[11px] text-muted-foreground">Best Single-Day Share</p>
                  <p className="font-mono font-semibold">
                    {inspectEntry.bestSingleDaySharePct}%
                  </p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-[11px] text-muted-foreground">KYC / Breach State</p>
                  <p className="font-medium">
                    {inspectEntry.kycVerified ? "KYC Approved" : "KYC Pending"} ·{" "}
                    {inspectEntry.hasBreach ? "Breached" : "Clean"}
                  </p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-[11px] text-muted-foreground">Total Payouts</p>
                  <p className="font-mono font-semibold">
                    {formatCurrency(inspectEntry.totalPayoutsUsd)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Integrity Anomaly Checks
                </p>
                {inspectEntry.anomalies.length === 0 ? (
                  <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    No anti-gaming anomalies detected.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {inspectEntry.anomalies.map((code) => (
                      <li
                        key={code}
                        className="flex items-start gap-2 rounded-md border bg-muted/30 p-2 text-xs"
                      >
                        <StatusBadge tone={ANOMALY_META[code].severity}>
                          {ANOMALY_META[code].label}
                        </StatusBadge>
                        <span className="text-muted-foreground">
                          {ANOMALY_META[code].detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <DialogFooter className="flex-wrap justify-between gap-2">
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1"
                    onClick={() => {
                      setInspectEntry(null);
                      navigate("trading-traders");
                    }}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Traders Desk
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1"
                    onClick={() => {
                      setInspectEntry(null);
                      navigate("risk-cases");
                    }}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Risk Cases
                  </Button>
                </div>
                <Button variant="secondary" onClick={() => setInspectEntry(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
