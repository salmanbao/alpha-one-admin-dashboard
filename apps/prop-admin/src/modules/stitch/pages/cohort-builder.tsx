"use client";

/**
 * Cohort Builder — Stitch conversion (view-id: `cohort-builder`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type Interval = "Daily" | "Weekly" | "Monthly" | "Quarterly";
type BenchmarkOverlay = "none" | "prev_period" | "last_year";
type MatrixViewMode = "pct" | "count" | "lots";

interface RetentionWindowOption {
  id: string;
  label: string;
  checked: boolean;
}

interface SavedCohort {
  id: string;
  name: string;
  description: string;
  anchorBadge: string;
  anchorClass: string;
  anchorFull: string;
  interval: Interval;
  windowsCount: number;
  cohortSize: number;
  retention90d: string;
  retentionClass: string;
  lastRun: string;
  owner: string;
  sharing: string;
  category: string;
  visibility: "firm_wide" | "restricted" | "private";
}

interface MatrixCell {
  month: string;
  dayLabel: string;
  pct: number;
  retained: number;
  total: number;
  lots: number;
}

const INITIAL_WINDOWS: RetentionWindowOption[] = [
  { id: "d1", label: "+ Day 1", checked: true },
  { id: "d7", label: "+ Day 7", checked: true },
  { id: "d14", label: "+ Day 14", checked: true },
  { id: "d30", label: "+ Day 30", checked: true },
  { id: "d60", label: "+ Day 60", checked: true },
  { id: "d90", label: "+ Day 90", checked: true },
  { id: "d180", label: "+ Day 180", checked: true },
  { id: "d365", label: "+ Day 365", checked: false },
];

const INITIAL_SAVED_COHORTS: SavedCohort[] = [
  {
    id: "coh-1",
    name: "Q1 2024 Funded Trader Longevity",
    description: "Trailing Phase 2 graduates with funded MT5 accounts",
    anchorBadge: "Challenge Pass",
    anchorClass: "bg-primary-fixed text-primary-foreground-fixed",
    anchorFull: "Challenge Pass (Phase 2 Passed & Verified)",
    interval: "Monthly",
    windowsCount: 7,
    cohortSize: 8520,
    retention90d: "45.4%",
    retentionClass: "bg-primary text-primary-foreground",
    lastRun: "14m ago",
    owner: "Marcus Vance",
    sharing: "Shared (8 desks)",
    category: "funded_longevity",
    visibility: "firm_wide",
  },
  {
    id: "coh-2",
    name: "Direct Evaluation Instant Purchases",
    description: "Traders buying 100k/200k instant capital accounts",
    anchorBadge: "First Purchase",
    anchorClass: "bg-secondary-container text-on-secondary-container",
    anchorFull: "First Purchase (Challenge Order Executed)",
    interval: "Monthly",
    windowsCount: 6,
    cohortSize: 4210,
    retention90d: "38.2%",
    retentionClass: "bg-secondary-container text-on-secondary-container",
    lastRun: "2h ago",
    owner: "Elena Althaus",
    sharing: "Shared (6 desks)",
    category: "challenge_churn",
    visibility: "firm_wide",
  },
  {
    id: "coh-3",
    name: "First Payout Recipient Churn",
    description: "Post-first-withdrawal re-engagement and dropoff curve",
    anchorBadge: "First Payout",
    anchorClass: "bg-tertiary-container text-on-tertiary-container",
    anchorFull: "First Payout Received (Deel / Crypto Settled)",
    interval: "Weekly",
    windowsCount: 5,
    cohortSize: 1480,
    retention90d: "56.8%",
    retentionClass: "bg-primary text-primary-foreground",
    lastRun: "Yesterday",
    owner: "Marcus Vance",
    sharing: "Shared (14 desks)",
    category: "payout_decay",
    visibility: "firm_wide",
  },
  {
    id: "coh-4",
    name: "VIP High-Volume Scalper Cohorts",
    description: "Traders doing >50 lots/month across EURUSD/XAUUSD",
    anchorBadge: "First Funded Account",
    anchorClass: "bg-primary-fixed text-primary-foreground-fixed",
    anchorFull: "First Funded Account Live (MT5 Credentials Issued)",
    interval: "Monthly",
    windowsCount: 8,
    cohortSize: 940,
    retention90d: "68.4%",
    retentionClass: "bg-primary text-primary-foreground",
    lastRun: "3d ago",
    owner: "Sophie D.",
    sharing: "Shared (4 desks)",
    category: "funded_longevity",
    visibility: "restricted",
  },
  {
    id: "coh-5",
    name: "Organic Social & Referral Signups",
    description: "New user onboarding conversion curve and Phase 1 attrition",
    anchorBadge: "Signup / Registration",
    anchorClass: "bg-secondary-container text-on-secondary-container",
    anchorFull: "Signup / Account Creation (Direct Onboarding)",
    interval: "Weekly",
    windowsCount: 4,
    cohortSize: 12450,
    retention90d: "24.1%",
    retentionClass: "bg-surface-container-highest text-on-surface-variant",
    lastRun: "5d ago",
    owner: "David S.",
    sharing: "Private",
    category: "acquisition_roi",
    visibility: "private",
  },
  {
    id: "coh-6",
    name: "LATAM FX Challenge Repeat Buyers",
    description: "Multi-attempt challenge repurchasers across BR/MX/CO",
    anchorBadge: "First Purchase",
    anchorClass: "bg-secondary-container text-on-secondary-container",
    anchorFull: "First Purchase (Challenge Order Executed)",
    interval: "Monthly",
    windowsCount: 6,
    cohortSize: 3180,
    retention90d: "41.7%",
    retentionClass: "bg-secondary-container text-on-secondary-container",
    lastRun: "1w ago",
    owner: "Elena Althaus",
    sharing: "Shared (5 desks)",
    category: "acquisition_roi",
    visibility: "firm_wide",
  },
  {
    id: "coh-7",
    name: "News Event Volatility Survivors",
    description: "Accounts active across CPI/FOMC windows with zero breach",
    anchorBadge: "Challenge Pass",
    anchorClass: "bg-primary-fixed text-primary-foreground-fixed",
    anchorFull: "Challenge Pass (Phase 2 Passed & Verified)",
    interval: "Quarterly",
    windowsCount: 5,
    cohortSize: 1920,
    retention90d: "52.3%",
    retentionClass: "bg-primary text-primary-foreground",
    lastRun: "1w ago",
    owner: "Marcus Vance",
    sharing: "Shared (3 desks)",
    category: "funded_longevity",
    visibility: "restricted",
  },
];

const MATRIX_ROWS: {
  month: string;
  subtitle: string;
  baseSize: number;
  cells: { dayLabel: string; pct: number | null; retained: number; lots: number; note?: string }[];
}[] = [
  {
    month: "Jan 2024",
    subtitle: "Funded Cohort 01",
    baseSize: 2940,
    cells: [
      { dayLabel: "+Day 1", pct: 96, retained: 2822, lots: 41200 },
      { dayLabel: "+Day 7", pct: 88, retained: 2587, lots: 38900 },
      { dayLabel: "+Day 14", pct: 76, retained: 2234, lots: 34210 },
      { dayLabel: "+Day 30", pct: 65, retained: 1911, lots: 29840 },
      { dayLabel: "+Day 60", pct: 52, retained: 1528, lots: 24110 },
      { dayLabel: "+Day 90", pct: 45, retained: 1323, lots: 18790 },
      { dayLabel: "+Day 180", pct: 39, retained: 1146, lots: 16240 },
    ],
  },
  {
    month: "Feb 2024",
    subtitle: "Funded Cohort 02",
    baseSize: 2710,
    cells: [
      { dayLabel: "+Day 1", pct: 97, retained: 2628, lots: 39150 },
      { dayLabel: "+Day 7", pct: 89, retained: 2411, lots: 36480 },
      { dayLabel: "+Day 14", pct: 78, retained: 2113, lots: 31900 },
      { dayLabel: "+Day 30", pct: 66, retained: 1788, lots: 27120 },
      { dayLabel: "+Day 60", pct: 54, retained: 1463, lots: 22450 },
      { dayLabel: "+Day 90", pct: 46, retained: 1246, lots: 17910 },
      { dayLabel: "+Day 180", pct: 38, retained: 1029, lots: 14820 },
    ],
  },
  {
    month: "Mar 2024",
    subtitle: "Funded Cohort 03",
    baseSize: 2870,
    cells: [
      { dayLabel: "+Day 1", pct: 98, retained: 2812, lots: 43080 },
      { dayLabel: "+Day 7", pct: 91, retained: 2611, lots: 39820 },
      { dayLabel: "+Day 14", pct: 80, retained: 2296, lots: 35640 },
      { dayLabel: "+Day 30", pct: 68, retained: 1951, lots: 30410 },
      { dayLabel: "+Day 60", pct: 56, retained: 1607, lots: 25180 },
      { dayLabel: "+Day 90", pct: 48, retained: 1377, lots: 20420 },
      { dayLabel: "+Day 180", pct: null, retained: 0, lots: 0, note: "Matures Oct 24" },
    ],
  },
];

function getHeatmapClass(pct: number): string {
  if (pct >= 75) return "bg-primary text-primary-foreground";
  if (pct >= 60) return "bg-[#679a76] text-white";
  if (pct >= 50) return "bg-[#97b89f] text-on-surface";
  if (pct >= 40) return "bg-[#d8c39e] text-on-surface";
  return "bg-[#e8ded0] text-on-surface";
}

export function CohortBuilderStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);

  const [cohortName, setCohortName] = React.useState("Q1 2024 Challenge Pass to Funded Retention");
  const [anchorEvent, setAnchorEvent] = React.useState("Challenge Pass (Phase 2 Passed & Verified)");
  const [dateFrom, setDateFrom] = React.useState("2024-01-01");
  const [dateTo, setDateTo] = React.useState("2024-03-31");
  const [datePreset, setDatePreset] = React.useState<"90d" | "ytd" | "12m">("ytd");
  const [bucketInterval, setBucketInterval] = React.useState<Interval>("Monthly");
  const [windows, setWindows] = React.useState<RetentionWindowOption[]>(INITIAL_WINDOWS);
  const [retentionTarget, setRetentionTarget] = React.useState("Active Account (Traded ≥1 Lot within Window)");
  const [appliedSegment, setAppliedSegment] = React.useState<string | null>("US & UK Phase 2 Recent Passes");
  const [benchmarkOverlay, setBenchmarkOverlay] = React.useState<BenchmarkOverlay>("prev_period");
  const [computeLatencyMs, setComputeLatencyMs] = React.useState(18);

  const [savedCohorts, setSavedCohorts] = React.useState<SavedCohort[]>(INITIAL_SAVED_COHORTS);
  const [cohortSearch, setCohortSearch] = React.useState("");
  const [registryPage, setRegistryPage] = React.useState(1);
  const [editingCohortId, setEditingCohortId] = React.useState<string | null>(null);

  const [matrixViewMode, setMatrixViewMode] = React.useState<MatrixViewMode>("pct");
  const [selectedCell, setSelectedCell] = React.useState<MatrixCell>({
    month: "Jan 2024",
    dayLabel: "+Day 90",
    pct: 45,
    retained: 1323,
    total: 2940,
    lots: 18790,
  });

  const [cohortCategory, setCohortCategory] = React.useState("funded_longevity");
  const [cohortDesc, setCohortDesc] = React.useState(
    "Evaluates trading activity persistence and lot volume decay across traders who passed Phase 2 in Q1 2024 with US & UK segmentation filter applied. Used for monthly capital retention forecasting."
  );
  const [accessPermission, setAccessPermission] = React.useState<"firm_wide" | "restricted" | "private">("firm_wide");
  const [recurringEnabled, setRecurringEnabled] = React.useState(true);
  const [executionCadence, setExecutionCadence] = React.useState("weekly");
  const [benchmarkModalSelect, setBenchmarkModalSelect] = React.useState("prev_period");
  const [alertOnDrop, setAlertOnDrop] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const activeWindowCount = windows.filter((w) => w.checked).length;
  const matchedPoolSize = React.useMemo(() => {
    const base = appliedSegment ? 8520 : 18490;
    const presetFactor = datePreset === "12m" ? 2.1 : datePreset === "90d" ? 0.92 : 1;
    const anchorFactor = anchorEvent.includes("Signup") ? 1.45 : anchorEvent.includes("Payout") ? 0.42 : 1;
    return Math.round(base * presetFactor * anchorFactor);
  }, [appliedSegment, datePreset, anchorEvent]);

  const filteredCohorts = React.useMemo(() => {
    const q = cohortSearch.trim().toLowerCase();
    if (!q) return savedCohorts;
    return savedCohorts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.owner.toLowerCase().includes(q) ||
        c.anchorBadge.toLowerCase().includes(q)
    );
  }, [savedCohorts, cohortSearch]);

  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(filteredCohorts.length / pageSize));
  const currentPage = Math.min(registryPage, totalPages);
  const pagedCohorts = filteredCohorts.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handleResetSpec = () => {
    setCohortName("Q1 2024 Challenge Pass to Funded Retention");
    setAnchorEvent("Challenge Pass (Phase 2 Passed & Verified)");
    setDateFrom("2024-01-01");
    setDateTo("2024-03-31");
    setDatePreset("ytd");
    setBucketInterval("Monthly");
    setWindows(INITIAL_WINDOWS);
    setRetentionTarget("Active Account (Traded ≥1 Lot within Window)");
    setAppliedSegment("US & UK Phase 2 Recent Passes");
    setBenchmarkOverlay("prev_period");
    setEditingCohortId(null);
    toast({
      title: "Cohort Spec Reset",
      description: "Restored Q1 2024 Challenge Pass baseline retention configuration.",
    });
  };

  const handleRunComputation = () => {
    setComputeLatencyMs(14);
    recordAudit({
      action: "cohort.compute",
      entity: "CohortSpec",
      summary: `Computed retention matrix for "${cohortName}" (${matchedPoolSize.toLocaleString()} traders, ${activeWindowCount} windows).`,
    });
    toast({
      title: "Retention Matrix Recomputed",
      description: `ClickHouse HyperLogLog compiled ${matchedPoolSize.toLocaleString()} traders across ${activeWindowCount} windows in 14ms.`,
    });
  };

  const handleApplyPreset = (preset: "90d" | "ytd" | "12m") => {
    setDatePreset(preset);
    if (preset === "90d") {
      setDateFrom("2025-02-18");
      setDateTo("2025-05-18");
    } else if (preset === "ytd") {
      setDateFrom("2024-01-01");
      setDateTo("2024-03-31");
    } else {
      setDateFrom("2024-05-18");
      setDateTo("2025-05-18");
    }
  };

  const handleSaveCohort = (mode: "draft" | "publish") => {
    const trimmed = cohortName.trim();
    if (!trimmed) {
      toast({
        title: "Cohort Name Required",
        description: "Please provide a cohort definition name.",
        variant: "destructive",
      });
      return;
    }

    const shortAnchor = anchorEvent.split(" (")[0];
    const sharingLabel =
      mode === "draft" || accessPermission === "private"
        ? "Private"
        : accessPermission === "restricted"
        ? "Shared (3 risk desks)"
        : "Shared (8 desks)";

    if (editingCohortId) {
      setSavedCohorts((prev) =>
        prev.map((c) =>
          c.id === editingCohortId
            ? {
                ...c,
                name: trimmed,
                description: cohortDesc.trim() || c.description,
                anchorBadge: shortAnchor,
                anchorFull: anchorEvent,
                interval: bucketInterval,
                windowsCount: activeWindowCount,
                cohortSize: matchedPoolSize,
                lastRun: "Just now",
                sharing: sharingLabel,
                category: cohortCategory,
                visibility: mode === "draft" ? "private" : accessPermission,
              }
            : c
        )
      );
    } else {
      const created: SavedCohort = {
        id: `coh-${Date.now()}`,
        name: trimmed,
        description: cohortDesc.trim() || `${shortAnchor} retention specification`,
        anchorBadge: shortAnchor,
        anchorClass: "bg-primary-fixed text-primary-foreground-fixed",
        anchorFull: anchorEvent,
        interval: bucketInterval,
        windowsCount: activeWindowCount,
        cohortSize: matchedPoolSize,
        retention90d: "46.8%",
        retentionClass: "bg-primary text-primary-foreground",
        lastRun: "Just now",
        owner: "Marcus Vance",
        sharing: sharingLabel,
        category: cohortCategory,
        visibility: mode === "draft" ? "private" : accessPermission,
      };
      setSavedCohorts((prev) => [created, ...prev]);
    }

    recordAudit({
      action: mode === "draft" ? "cohort.save_draft" : "cohort.publish",
      entity: "CohortDefinition",
      entityId: editingCohortId ?? undefined,
      summary: `${mode === "draft" ? "Saved private draft" : "Published"} cohort "${trimmed}" (${matchedPoolSize} traders).`,
    });
    toast({
      title: mode === "draft" ? "Cohort Saved as Private Draft" : "Cohort Published",
      description: `"${trimmed}" registered for recurring ${executionCadence} evaluation.`,
    });
    setEditingCohortId(null);
    setSo1(false);
  };

  const handleExportRegistryCsv = () => {
    exportToCsv(
      filteredCohorts.map((c) => ({
        id: c.id,
        name: c.name,
        anchor: c.anchorBadge,
        interval: c.interval,
        windows: c.windowsCount,
        cohortSize: c.cohortSize,
        retention90d: c.retention90d,
        lastRun: c.lastRun,
        owner: c.owner,
        sharing: c.sharing,
      })),
      [
        { key: "id", label: "ID" },
        { key: "name", label: "Cohort Name" },
        { key: "anchor", label: "Anchor Event" },
        { key: "interval", label: "Interval" },
        { key: "windows", label: "Windows" },
        { key: "cohortSize", label: "Cohort Size" },
        { key: "retention90d", label: "Retention +90d" },
        { key: "lastRun", label: "Last Run" },
        { key: "owner", label: "Owner" },
        { key: "sharing", label: "Sharing" },
      ],
      "saved-cohorts-registry"
    );
    recordAudit({
      action: "cohort.registry.export",
      entity: "CohortDefinition",
      summary: `Exported ${filteredCohorts.length} saved cohort definitions to CSV.`,
    });
    toast({
      title: "Cohorts Registry Exported",
      description: `Downloaded ${filteredCohorts.length} cohort specs to CSV.`,
    });
  };

  const handleExportMatrixCsv = () => {
    exportToCsv(
      MATRIX_ROWS.map((row) => ({
        cohortMonth: row.month,
        baseSize: row.baseSize,
        day1: row.cells[0].pct !== null ? `${row.cells[0].pct}% (${row.cells[0].retained})` : "IN-FLIGHT",
        day7: row.cells[1].pct !== null ? `${row.cells[1].pct}% (${row.cells[1].retained})` : "IN-FLIGHT",
        day14: row.cells[2].pct !== null ? `${row.cells[2].pct}% (${row.cells[2].retained})` : "IN-FLIGHT",
        day30: row.cells[3].pct !== null ? `${row.cells[3].pct}% (${row.cells[3].retained})` : "IN-FLIGHT",
        day60: row.cells[4].pct !== null ? `${row.cells[4].pct}% (${row.cells[4].retained})` : "IN-FLIGHT",
        day90: row.cells[5].pct !== null ? `${row.cells[5].pct}% (${row.cells[5].retained})` : "IN-FLIGHT",
        day180: row.cells[6].pct !== null ? `${row.cells[6].pct}% (${row.cells[6].retained})` : "IN-FLIGHT",
      })),
      [
        { key: "cohortMonth", label: "Cohort Month" },
        { key: "baseSize", label: "Base Size" },
        { key: "day1", label: "+Day 1" },
        { key: "day7", label: "+Day 7" },
        { key: "day14", label: "+Day 14" },
        { key: "day30", label: "+Day 30" },
        { key: "day60", label: "+Day 60" },
        { key: "day90", label: "+Day 90" },
        { key: "day180", label: "+Day 180" },
      ],
      "retention-matrix-dataset"
    );
    recordAudit({
      action: "cohort.matrix.export",
      entity: "RetentionMatrix",
      summary: `Exported multi-period retention matrix dataset for "${cohortName}".`,
    });
    toast({
      title: "Retention Dataset Exported",
      description: "Downloaded full multi-period retention matrix CSV.",
    });
  };

  const sharedFirmCount = savedCohorts.filter((c) => c.visibility !== "private").length;
  const churnedCount = Math.max(0, selectedCell.total - selectedCell.retained);
  const churnedPct = (100 - selectedCell.pct).toFixed(1);

  return (
    <>
      <div className="flex flex-col w-full">
        <section className="w-full bg-surface-container-low px-8 py-2.5 flex flex-wrap items-center justify-between text-[11px] font-mono text-on-surface-variant gap-4 shadow-sm">
          <div className="flex items-center flex-wrap gap-x-4 gap-y-1">
            <div className="flex items-center gap-1.5 text-tertiary font-bold tracking-wider uppercase text-[10px]">
              <button type="button" onClick={() => navigate("overview")} className="hover:underline">
                OPERATIONS CORE
              </button>
              <span>/</span>
              <button type="button" onClick={() => navigate("analytics")} className="hover:underline">
                SURVEILLANCE &amp; INTELLIGENCE
              </button>
              <span>/</span>
              <span className="text-primary font-bold">COHORT BUILDER</span>
            </div>
            <span className="text-muted-foreground/60">•</span>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              <span className="text-on-surface font-semibold">Engine:</span>
              ClickHouse OLAP
            </div>
            <span className="text-muted-foreground/60">•</span>
            <div>
              <span className="text-on-surface font-semibold">Daemon:</span>{" "}
              <span className="text-primary font-bold">ACTIVE (0.3ms)</span>
            </div>
            <span className="text-muted-foreground/60">•</span>
            <div>
              <span className="text-on-surface font-semibold">Calculated Cohorts:</span> 34,120 Traders
            </div>
            <span className="text-muted-foreground/60">•</span>
            <div>
              <span className="text-on-surface font-semibold">Multi-Window Cache:</span>{" "}
              <span className="text-primary font-bold">100% HIT</span>
            </div>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <div className="flex items-center gap-1.5">
              <PortalIcon name="dns" className="text-[14px] text-tertiary" />
              <span>
                Cluster: <strong className="text-on-surface">LDN-01A (Primary)</strong>
              </span>
            </div>
            <span className="text-muted-foreground/60">|</span>
            <div className="flex items-center gap-1.5">
              <PortalIcon name="sync" className="text-[14px] text-primary" />
              <span>
                Recalculate: <strong className="text-on-surface">Hourly Sync (00:00 UTC)</strong>
              </span>
            </div>
          </div>
        </section>

        <header className="px-8 pt-6 pb-6 w-full flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-sm mt-0.5">
              <PortalIcon name="join_inner" className="text-[26px]" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-headline font-bold text-on-surface tracking-tight">Cohort Builder</h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-secondary-container text-on-secondary-container">
                  v2.6 Stable
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-primary-fixed text-primary-foreground-fixed">
                  OLAP HyperLogLog
                </span>
              </div>
              <p className="text-sm text-on-surface-variant font-body mt-1 max-w-2xl leading-relaxed">
                Define cohort anchors, bucketing intervals, and multi-period retention windows for institutional churn, pass-rate degradation, and lifetime value analysis.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 self-start md:self-auto">
            <button
              type="button"
              onClick={handleResetSpec}
              className="px-4 py-2 rounded-lg bg-surface-container text-on-surface-variant hover:text-on-surface text-xs font-bold tracking-wide transition-all shadow-sm flex items-center gap-1.5"
              id="reset-spec-btn"
            >
              <PortalIcon name="restart_alt" className="text-[16px]" />
              Clear / Reset
            </button>
            <button
              type="button"
              onClick={handleRunComputation}
              className="px-4 py-2 rounded-lg bg-secondary-container text-on-secondary-container hover:bg-surface-container-highest text-xs font-bold tracking-wide transition-all shadow-sm flex items-center gap-1.5"
              id="run-analysis-btn"
            >
              <PortalIcon name="bolt" className="text-[16px] text-tertiary" />
              Run Analysis
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingCohortId(null);
                setCohortName("New Retention Cohort Specification");
                setSo1(true);
              }}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-bold tracking-wide transition-all shadow-sm flex items-center gap-1.5"
            >
              <PortalIcon name="add" className="text-[16px]" />
              + New Cohort
            </button>
          </div>
        </header>

        <section className="px-8 pb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Saved Cohorts</span>
              <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface text-[10px] font-mono font-bold">
                Registry OK
              </span>
            </div>
            <div className="my-3">
              <div className="text-3xl font-headline font-bold text-on-surface tracking-tight">
                {savedCohorts.length} <span className="text-base font-body font-normal text-on-surface-variant">Configured</span>
              </div>
              <p className="text-xs text-on-surface-variant mt-1">
                {sharedFirmCount} shared firm-wide · {savedCohorts.length - sharedFirmCount} private desks
              </p>
            </div>
            <div className="w-full bg-surface-container-highest h-1 rounded-full overflow-hidden">
              <div className="bg-primary h-full rounded-full" style={{ width: "78%" }}></div>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Active Cohorts</span>
              <span className="px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed text-[10px] font-mono font-bold">
                +2 this month
              </span>
            </div>
            <div className="my-3">
              <div className="text-3xl font-headline font-bold text-on-surface tracking-tight">
                {Math.max(1, savedCohorts.length - 1)}{" "}
                <span className="text-base font-body font-normal text-on-surface-variant">In Production</span>
              </div>
              <p className="text-xs text-on-surface-variant mt-1">Evaluated across retention dashboards</p>
            </div>
            <div className="w-full bg-surface-container-highest h-1 rounded-full overflow-hidden">
              <div className="bg-primary h-full rounded-full" style={{ width: "88%" }}></div>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Avg Cohort Size</span>
              <span className="px-2 py-0.5 rounded bg-secondary-container text-on-secondary-container text-[10px] font-mono font-bold">
                Volume Nominal
              </span>
            </div>
            <div className="my-3">
              <div className="text-3xl font-headline font-bold text-on-surface tracking-tight">
                {Math.round(
                  savedCohorts.reduce((acc, c) => acc + c.cohortSize, 0) / Math.max(1, savedCohorts.length)
                ).toLocaleString()}{" "}
                <span className="text-base font-body font-normal text-on-surface-variant">Traders</span>
              </div>
              <p className="text-xs text-on-surface-variant mt-1">Per rolling monthly anchor cohort</p>
            </div>
            <div className="w-full bg-surface-container-highest h-1 rounded-full overflow-hidden">
              <div className="bg-tertiary-container h-full rounded-full" style={{ width: "64%" }}></div>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                Avg Retention (+90d)
              </span>
              <span className="px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed text-[10px] font-mono font-bold">
                +8.7% Alpha
              </span>
            </div>
            <div className="my-3">
              <div className="text-3xl font-headline font-bold text-primary tracking-tight">42.8%</div>
              <p className="text-xs text-on-surface-variant mt-1">Benchmark vs Prop Industry (34.1%)</p>
            </div>
            <div className="w-full bg-surface-container-highest h-1 rounded-full overflow-hidden">
              <div className="bg-primary h-full rounded-full" style={{ width: "52%" }}></div>
            </div>
          </div>
        </section>

        <section className="px-8 pb-8 w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 p-6 rounded-xl bg-surface-container-low shadow-sm flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 bg-surface-container-low">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="tune" className="text-[20px]" />
                </div>
                <div>
                  <h2 className="text-base font-headline font-bold text-on-surface">Cohort Definition Spec</h2>
                  <p className="text-xs text-on-surface-variant">
                    Configure event triggers, temporal windows, and segmentation rules
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded bg-secondary-container text-on-secondary-container text-[11px] font-mono font-bold flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
                  STAGED SPECIFICATION
                </span>
                <button
                  type="button"
                  className="px-3.5 py-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high text-xs font-bold transition-colors flex items-center gap-1.5 shadow-sm"
                  onClick={() => setSo1(true)}
                >
                  <span>Save Cohort</span>
                  <PortalIcon name="save" className="text-[15px]" />
                </button>
              </div>
            </div>

            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
                <label className="text-xs font-bold text-on-surface tracking-wide uppercase">Cohort Name</label>
                <div className="md:col-span-3 flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <input
                      value={cohortName}
                      onChange={(e) => setCohortName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                      id="cohort-name-input"
                      type="text"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const shortAnchor = anchorEvent.split(" (")[0];
                      setCohortName(`${dateFrom.slice(0, 4)} ${shortAnchor} · ${bucketInterval} Retention`);
                      toast({
                        title: "Auto-Name Applied",
                        description: "Synthesized cohort name from anchor event and bucketing interval.",
                      });
                    }}
                    className="px-3 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-[11px] text-tertiary font-bold tracking-wide whitespace-nowrap transition-colors"
                  >
                    + Auto-Naming Pattern
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
                <div>
                  <label className="text-xs font-bold text-on-surface tracking-wide uppercase">Anchor Event</label>
                  <p className="text-[10px] text-on-surface-variant font-mono">T₀ Base Trigger</p>
                </div>
                <div className="md:col-span-3">
                  <div className="relative">
                    <select
                      value={anchorEvent}
                      onChange={(e) => setAnchorEvent(e.target.value)}
                      className="w-full appearance-none px-3.5 py-2.5 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm pe-10"
                    >
                      <option>Challenge Pass (Phase 2 Passed &amp; Verified)</option>
                      <option>Signup / Account Creation (Direct Onboarding)</option>
                      <option>First Purchase (Challenge Order Executed)</option>
                      <option>First Funded Account Live (MT5 Credentials Issued)</option>
                      <option>First Payout Received (Deel / Crypto Settled)</option>
                    </select>
                    <PortalIcon name="expand_more" className="absolute end-3 top-2.5 text-[18px] text-on-surface-variant pointer-events-none" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
                <div>
                  <label className="text-xs font-bold text-on-surface tracking-wide uppercase">Cohort Date Range</label>
                  <p className="text-[10px] text-on-surface-variant font-mono">Base Population Window</p>
                </div>
                <div className="md:col-span-3 flex flex-col sm:flex-row items-center gap-3">
                  <div className="flex items-center gap-2 w-full sm:w-auto flex-1">
                    <div className="relative flex-1">
                      <input
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-surface-container text-xs font-mono font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                        type="date"
                      />
                    </div>
                    <span className="text-xs text-on-surface-variant font-bold">to</span>
                    <div className="relative flex-1">
                      <input
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-surface-container text-xs font-mono font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                        type="date"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 self-start sm:self-center">
                    {(
                      [
                        { id: "90d", label: "Last 90d" },
                        { id: "ytd", label: "YTD" },
                        { id: "12m", label: "Trailing 12M" },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleApplyPreset(p.id)}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                          datePreset === p.id
                            ? "bg-primary-fixed text-primary-foreground-fixed"
                            : "bg-surface-container hover:bg-surface-container-high text-on-surface"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
                <div>
                  <label className="text-xs font-bold text-on-surface tracking-wide uppercase">Bucketing Interval</label>
                  <p className="text-[10px] text-on-surface-variant font-mono">Aggregation Periodicity</p>
                </div>
                <div className="md:col-span-3">
                  <div className="inline-flex p-1 rounded-xl bg-surface-container gap-1 shadow-sm">
                    {(["Daily", "Weekly", "Monthly", "Quarterly"] as const).map((iv) => (
                      <button
                        key={iv}
                        type="button"
                        onClick={() => setBucketInterval(iv)}
                        className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                          bucketInterval === iv
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        {iv === "Monthly" && bucketInterval === "Monthly" ? "Monthly (Active)" : iv}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-start">
                <div className="pt-1.5">
                  <label className="text-xs font-bold text-on-surface tracking-wide uppercase">Retention Windows</label>
                  <p className="text-[10px] text-on-surface-variant font-mono">T+N Evaluation Delays</p>
                </div>
                <div className="md:col-span-3">
                  <div className="flex flex-wrap gap-2">
                    {windows.map((win) => (
                      <label
                        key={win.id}
                        className={`cursor-pointer select-none px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-bold flex items-center gap-1.5 shadow-sm ${
                          win.checked ? "text-primary" : "text-on-surface-variant opacity-60"
                        }`}
                      >
                        <input
                          checked={win.checked}
                          onChange={() =>
                            setWindows((prev) =>
                              prev.map((w) => (w.id === win.id ? { ...w, checked: !w.checked } : w))
                            )
                          }
                          className="accent-primary rounded w-3.5 h-3.5"
                          type="checkbox"
                        />
                        <span>{win.label}</span>
                      </label>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        if (windows.some((w) => w.id === "d270")) {
                          toast({ title: "+ Day 270 Already Added", description: "Toggle the window chip to enable/disable." });
                          return;
                        }
                        setWindows((prev) => [...prev, { id: "d270", label: "+ Day 270", checked: true }]);
                        toast({ title: "Custom Window Added", description: "Added + Day 270 evaluation milestone." });
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-tertiary hover:underline flex items-center gap-1"
                    >
                      <PortalIcon name="add" className="text-[14px]" />
                      Custom Window
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
                <div>
                  <label className="text-xs font-bold text-on-surface tracking-wide uppercase">Retention Target</label>
                  <p className="text-[10px] text-on-surface-variant font-mono">Success Condition</p>
                </div>
                <div className="md:col-span-3">
                  <div className="relative">
                    <select
                      value={retentionTarget}
                      onChange={(e) => setRetentionTarget(e.target.value)}
                      className="w-full appearance-none px-3.5 py-2.5 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm pe-10"
                    >
                      <option>Active Account (Traded ≥1 Lot within Window)</option>
                      <option>Placed at least 1 Order (No Volume Minimum)</option>
                      <option>Funded Account Maintained (Drawdown within 8% Limit)</option>
                      <option>Made an Approved Payout Request</option>
                      <option>Any Trader Activity (Web Portal Session or API Heartbeat)</option>
                    </select>
                    <PortalIcon name="expand_more" className="absolute end-3 top-2.5 text-[18px] text-on-surface-variant pointer-events-none" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
                <div>
                  <label className="text-xs font-bold text-on-surface tracking-wide uppercase">Applied Segment</label>
                  <p className="text-[10px] text-on-surface-variant font-mono">Cohort Subpopulation</p>
                </div>
                <div className="md:col-span-3 flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    {appliedSegment ? (
                      <div className="px-3 py-1.5 rounded-lg bg-secondary-container text-on-secondary-container text-xs font-bold flex items-center gap-2 shadow-sm">
                        <PortalIcon name="filter_alt" className="text-[15px] text-tertiary" />
                        <span>{appliedSegment}</span>
                        <button
                          type="button"
                          onClick={() => setAppliedSegment(null)}
                          className="text-on-secondary-container hover:text-error ms-1"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAppliedSegment("US & UK Phase 2 Recent Passes")}
                        className="px-3 py-1.5 rounded-lg bg-surface-container text-xs font-bold text-primary hover:bg-surface-container-high"
                      >
                        + Attach Saved Segment
                      </button>
                    )}
                    <span className="text-[11px] font-mono text-on-surface-variant">
                      (Filtered: {matchedPoolSize.toLocaleString()} accounts)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("custom-segmentation")}
                    className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
                  >
                    Edit Segment Rule
                    <PortalIcon name="open_in_new" className="text-[14px]" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
                <div>
                  <label className="text-xs font-bold text-on-surface tracking-wide uppercase">Benchmark Overlay</label>
                  <p className="text-[10px] text-on-surface-variant font-mono">Comparative Baseline</p>
                </div>
                <div className="md:col-span-3">
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: "none", label: "None / Standalone" },
                        { id: "prev_period", label: "Previous Period (Q4 2023)" },
                        { id: "last_year", label: "Same Cohort Last Year (Q1 2023)" },
                      ] as const
                    ).map((bm) => (
                      <button
                        key={bm.id}
                        type="button"
                        onClick={() => setBenchmarkOverlay(bm.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors ${
                          benchmarkOverlay === bm.id
                            ? "bg-primary-fixed text-primary-foreground-fixed"
                            : "bg-surface-container text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        {benchmarkOverlay === bm.id && <PortalIcon name="check" className="text-[15px]" />}
                        {bm.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4 bg-surface-container rounded-xl p-4 mt-2 shadow-sm">
              <div className="flex items-center gap-2 text-[11px] text-on-surface-variant font-mono">
                <PortalIcon name="speed" className="text-[16px] text-primary" />
                <span>
                  ClickHouse OLAP execution estimated query time:{" "}
                  <strong className="text-on-surface">~{computeLatencyMs}ms</strong> (HyperLogLog Cached)
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    recordAudit({
                      action: "cohort.dry_run",
                      entity: "CohortSpec",
                      summary: `Dry-run validated cohort query plan (${matchedPoolSize} traders, ${activeWindowCount} windows).`,
                    });
                    toast({
                      title: "Dry Run Query Verified",
                      description: `Estimated ${matchedPoolSize.toLocaleString()} matching accounts across ${activeWindowCount} retention windows.`,
                    });
                  }}
                  className="px-3.5 py-2 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-xs font-bold text-on-surface transition-colors shadow-sm"
                >
                  Dry Run Test
                </button>
                <button
                  type="button"
                  onClick={handleRunComputation}
                  className="px-4 py-2 rounded-lg bg-primary hover:bg-on-primary-fixed-variant text-xs font-bold text-primary-foreground transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <span>Compute &amp; Update Live Matrix</span>
                  <PortalIcon name="bolt" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 p-6 rounded-xl bg-surface-container-low shadow-sm flex flex-col gap-5">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <PortalIcon name="analytics" className="text-[20px] text-tertiary" />
                <h3 className="text-sm font-headline font-bold text-on-surface">Retention Preview</h3>
              </div>
              <span className="px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed text-[10px] font-mono font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                COMPILED ({computeLatencyMs}ms)
              </span>
            </div>

            <div className="p-4 rounded-xl bg-surface-container flex flex-col gap-2 shadow-sm">
              <div className="text-[11px] font-mono font-semibold uppercase text-on-surface-variant tracking-wider">
                Matched Cohort Size
              </div>
              <div className="flex items-baseline gap-2">
                <div className="text-4xl font-headline font-bold text-on-surface tracking-tight">
                  {matchedPoolSize.toLocaleString()}
                </div>
                <span className="text-xs font-mono font-bold text-primary">Unique Traders</span>
              </div>
              <p className="text-xs text-on-surface-variant font-body">
                {dateFrom} – {dateTo}
              </p>
              <div className="pt-2 flex items-center justify-between text-[10px] font-mono text-tertiary">
                <span>3 {bucketInterval} Buckets</span>
                <span>•</span>
                <span>{activeWindowCount} Active Windows</span>
                <span>•</span>
                <span className="font-bold text-primary">91.4% Completeness</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface">Retention Matrix Curve</span>
                <span className="text-[10px] font-mono text-on-surface-variant">
                  T₀ Anchor: {anchorEvent.split(" (")[0]}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="text-[10px] font-mono text-on-surface-variant uppercase">
                      <th className="pb-2 font-bold">Cohort</th>
                      <th className="pb-2 font-bold">N</th>
                      <th className="pb-2 font-bold text-center">+7d</th>
                      <th className="pb-2 font-bold text-center">+14d</th>
                      <th className="pb-2 font-bold text-center">+30d</th>
                      <th className="pb-2 font-bold text-center">+60d</th>
                      <th className="pb-2 font-bold text-center">+90d</th>
                      <th className="pb-2 font-bold text-center">+180d</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono text-[11px] space-y-1.5">
                    {MATRIX_ROWS.map((r) => (
                      <tr key={r.month} className="bg-surface-container-low">
                        <td className="py-1.5 font-bold text-on-surface">{r.month.replace("2024", "24")}</td>
                        <td className="py-1.5 text-on-surface-variant">{r.baseSize.toLocaleString()}</td>
                        {r.cells.slice(1).map((c) => (
                          <td key={c.dayLabel} className="py-1.5 text-center">
                            {c.pct === null ? (
                              <span className="px-1.5 py-0.5 rounded font-bold text-on-surface-variant">--</span>
                            ) : (
                              <span className={`px-1.5 py-0.5 rounded font-bold ${getHeatmapClass(c.pct)}`}>
                                {c.pct}%
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pt-2 flex items-center justify-between text-[10px] font-mono text-on-surface-variant bg-surface-container px-3 py-2 rounded-lg">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-primary"></span>
                  <span>&gt;75%</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-primary-container"></span>
                  <span>60–75%</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-primary-fixed"></span>
                  <span>50–60%</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-secondary-container"></span>
                  <span>40–50%</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-surface-container-highest"></span>
                  <span>&lt;40%</span>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-container flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-on-surface">
                <span>Decay Velocity (Retention Drop-off)</span>
                <span className="text-primary font-mono">
                  {benchmarkOverlay === "none" ? "Standalone" : "+4.2% vs Benchmark"}
                </span>
              </div>
              <div className="w-full h-16 pt-1">
                <svg className="w-full h-full text-primary" fill="none" preserveAspectRatio="none" viewBox="0 0 300 60">
                  <line stroke="currentColor" strokeDasharray="2 2" strokeOpacity="0.08" x1={0} x2={300} y1={15} y2={15}></line>
                  <line stroke="currentColor" strokeDasharray="2 2" strokeOpacity="0.08" x1={0} x2={300} y1={35} y2={35}></line>
                  {benchmarkOverlay !== "none" && (
                    <path d="M 0 10 Q 50 30, 100 40 T 200 48 T 300 54" fill="none" opacity={0.4} stroke="#6b6358" strokeDasharray="3 3" strokeWidth={2}></path>
                  )}
                  <path d="M 0 5 Q 50 18, 100 28 T 200 40 T 300 45" fill="none" stroke="currentColor" strokeWidth={2.5}></path>
                  <path d="M 0 5 Q 50 18, 100 28 T 200 40 T 300 45 L 300 60 L 0 60 Z" fill="currentColor" fillOpacity="0.08"></path>
                  <circle cx={0} cy={5} fill="currentColor" r={3}></circle>
                  <circle cx={50} cy={18} fill="currentColor" r={3}></circle>
                  <circle cx={100} cy={28} fill="currentColor" r={3}></circle>
                  <circle cx={200} cy={40} fill="currentColor" r={3}></circle>
                  <circle cx={300} cy={45} fill="currentColor" r={3}></circle>
                </svg>
              </div>
              <div className="flex justify-between text-[9px] font-mono text-on-surface-variant px-1">
                <span>T₀ (100%)</span>
                <span>+14d (77%)</span>
                <span>+30d (66%)</span>
                <span>+60d (54%)</span>
                <span>+90d (46%)</span>
              </div>
            </div>

            <button
              type="button"
              className="w-full py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-highest text-on-surface text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-2"
              onClick={() => setSo0(true)}
            >
              <span>View Full Retention Matrix (Interactive)</span>
              <PortalIcon name="open_in_new" className="text-[16px]" />
            </button>
          </div>
        </section>

        <section className="px-8 pb-12 w-full">
          <div className="rounded-xl bg-surface-container-low shadow-sm p-6 flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="folder_special" className="text-[20px]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-headline font-bold text-on-surface">Saved Cohorts Registry</h2>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-secondary-container text-on-secondary-container">
                      {savedCohorts.length} Definitions
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant font-body">
                    Institutional cohort specifications evaluated on schedule
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <PortalIcon name="search" className="absolute start-3 top-2.5 text-[16px] text-on-surface-variant" />
                  <input
                    value={cohortSearch}
                    onChange={(e) => {
                      setCohortSearch(e.target.value);
                      setRegistryPage(1);
                    }}
                    className="w-full ps-9 pe-3 py-2 rounded-lg bg-surface-container text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                    placeholder="Filter cohorts by name, owner..."
                    type="text"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleExportRegistryCsv}
                  className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface flex items-center gap-1.5 transition-colors shadow-sm whitespace-nowrap"
                >
                  <PortalIcon name="download" className="text-[16px]" />
                  Export CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs font-body">
                <thead>
                  <tr className="text-[10px] font-mono uppercase text-on-surface-variant border-b border-surface-container">
                    <th className="py-3 px-4 font-bold">Name &amp; Description</th>
                    <th className="py-3 px-3 font-bold">Anchor Event</th>
                    <th className="py-3 px-3 font-bold">Interval</th>
                    <th className="py-3 px-3 font-bold">Windows</th>
                    <th className="py-3 px-3 font-bold">Cohort Size</th>
                    <th className="py-3 px-3 font-bold">Avg Retention (+90d)</th>
                    <th className="py-3 px-3 font-bold">Last Run</th>
                    <th className="py-3 px-3 font-bold">Owner &amp; Sharing</th>
                    <th className="py-3 px-4 font-bold text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {pagedCohorts.map((coh) => (
                    <tr key={coh.id} className="hover:bg-surface-container/60 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-on-surface">{coh.name}</div>
                        <div className="text-[11px] text-on-surface-variant line-clamp-1">{coh.description}</div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${coh.anchorClass}`}>
                          {coh.anchorBadge}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-[11px] text-on-surface">{coh.interval}</td>
                      <td className="py-3.5 px-3 font-mono text-[11px] text-on-surface">{coh.windowsCount} Windows</td>
                      <td className="py-3.5 px-3 font-mono text-[11px] font-bold text-on-surface">
                        {coh.cohortSize.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold ${coh.retentionClass}`}>
                          {coh.retention90d}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-[11px] text-on-surface-variant">{coh.lastRun}</td>
                      <td className="py-3.5 px-3">
                        <div className="text-[11px] font-bold text-on-surface">{coh.owner}</div>
                        <div className="text-[10px] text-tertiary">{coh.sharing}</div>
                      </td>
                      <td className="py-3.5 px-4 text-end">
                        <div className="flex items-center justify-end gap-1 text-on-surface-variant">
                          <button
                            type="button"
                            onClick={() => {
                              setSavedCohorts((prev) =>
                                prev.map((c) => (c.id === coh.id ? { ...c, lastRun: "Just now" } : c))
                              );
                              recordAudit({
                                action: "cohort.run",
                                entity: "CohortDefinition",
                                entityId: coh.id,
                                summary: `Executed scheduled retention run for "${coh.name}".`,
                              });
                              toast({
                                title: "Cohort Computation Complete",
                                description: `Refreshed "${coh.name}" (${coh.cohortSize.toLocaleString()} traders).`,
                              });
                            }}
                            className="p-1 hover:text-primary"
                            title="Run Computation"
                          >
                            <PortalIcon name="bolt" className="text-[16px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCohortId(coh.id);
                              setCohortName(coh.name);
                              setAnchorEvent(coh.anchorFull);
                              setBucketInterval(coh.interval);
                              setCohortDesc(coh.description);
                              setCohortCategory(coh.category);
                              setAccessPermission(coh.visibility);
                              setSo1(true);
                            }}
                            className="p-1 hover:text-on-surface"
                            title="Edit Spec"
                          >
                            <PortalIcon name="edit" className="text-[16px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const copy: SavedCohort = {
                                ...coh,
                                id: `coh-${Date.now()}`,
                                name: `${coh.name} (Copy)`,
                                lastRun: "Just now",
                              };
                              setSavedCohorts((prev) => [copy, ...prev]);
                              recordAudit({
                                action: "cohort.duplicate",
                                entity: "CohortDefinition",
                                entityId: coh.id,
                                summary: `Duplicated cohort definition "${coh.name}".`,
                              });
                              toast({ title: "Cohort Duplicated", description: `Created "${copy.name}".` });
                            }}
                            className="p-1 hover:text-on-surface"
                            title="Duplicate"
                          >
                            <PortalIcon name="content_copy" className="text-[16px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSavedCohorts((prev) => prev.filter((c) => c.id !== coh.id));
                              recordAudit({
                                action: "cohort.delete",
                                entity: "CohortDefinition",
                                entityId: coh.id,
                                severity: "warning",
                                summary: `Deleted cohort definition "${coh.name}".`,
                              });
                              toast({ title: "Cohort Deleted", description: `Removed "${coh.name}" from registry.` });
                            }}
                            className="p-1 hover:text-error"
                            title="Delete"
                          >
                            <PortalIcon name="delete" className="text-[16px]" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between text-xs text-on-surface-variant font-mono gap-4">
              <div>
                Showing{" "}
                <strong>
                  {filteredCohorts.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} to{" "}
                  {Math.min(currentPage * pageSize, filteredCohorts.length)}
                </strong>{" "}
                of {filteredCohorts.length} cohorts
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setRegistryPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded bg-surface-container hover:bg-surface-container-high text-on-surface disabled:opacity-40"
                >
                  Previous
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setRegistryPage(p)}
                    className={`px-2.5 py-1 rounded ${
                      p === currentPage
                        ? "bg-primary text-primary-foreground font-bold"
                        : "bg-surface-container hover:bg-surface-container-high text-on-surface"
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setRegistryPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded bg-surface-container hover:bg-surface-container-high text-on-surface disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </section>

        <footer className="w-full bg-surface-container-low px-8 py-3.5 flex flex-wrap items-center justify-between text-[11px] font-mono text-on-surface-variant gap-4 shadow-inner">
          <div className="flex items-center gap-2">
            <PortalIcon name="shield" className="text-[16px] text-tertiary" />
            <span>SEC Rule 17a-4 / MiFID II RTS 25 Cohort Telemetry Engine</span>
          </div>
          <div className="flex items-center flex-wrap gap-4 text-[10px]">
            <span>
              Retention Aggregation Latency: <strong className="text-on-surface">0.8ms</strong>
            </span>
            <span>•</span>
            <span>
              SHA-256 Checksum: <strong className="text-on-surface">0x9f3b7c21</strong>
            </span>
            <span>•</span>
            <span>
              Cluster: <strong className="text-primary font-bold">LDN-01A (Primary)</strong>
            </span>
          </div>
        </footer>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 bg-stone-900/40 backdrop-blur-[2px] z-50 transition-opacity duration-300"
          id="matrix-scrim"
          onClick={() => setSo0(false)}
        >
          <div
            className="fixed top-0 end-0 h-full w-full max-w-[960px] bg-surface-container-lowest z-50 shadow-2xl flex flex-col overflow-hidden transition-transform duration-300 ease-out"
            id="retention-sheet"
            style={{ backgroundColor: "#ffffff" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-8 pt-6 pb-5 bg-surface-container-lowest flex flex-col gap-3 relative">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-bold tracking-widest uppercase font-mono px-2 py-0.5 rounded bg-surface-container text-on-surface-variant">
                    COHORT ANALYTICS // CLICKHOUSE OLAP FULL MATRIX
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[11px] font-semibold tracking-tight">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                    <span>COMPILED ({computeLatencyMs}ms) // 100% CACHE HIT</span>
                  </span>
                </div>
                <button
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-colors"
                  title="Dismiss View"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="pe-8">
                <h2 className="text-2xl font-headline font-bold text-on-surface tracking-tight">
                  Full Retention Matrix — {cohortName}
                </h2>
                <p className="text-xs text-on-surface-variant font-body mt-1 leading-relaxed">
                  Detailed multi-period retention breakdown across all monthly cohorts and temporal evaluation windows. Click any cell to inspect individual trader accounts or trigger outreach.
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-5 space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">Base Population</span>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className="text-lg font-headline font-bold text-on-surface">
                      {matchedPoolSize.toLocaleString()}
                    </span>
                    <span className="text-[11px] text-on-surface-variant font-medium">Traders</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">
                    {dateFrom} – {dateTo}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">Mean +30D Retention</span>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className="text-lg font-headline font-bold text-primary">68.2%</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-primary-fixed text-primary-foreground-fixed">
                      +6.4% alpha
                    </span>
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">vs prop industry baseline</span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                    Long-Term +180D Retention
                  </span>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className="text-lg font-headline font-bold text-on-surface">38.6%</span>
                    <span className="text-[10px] text-muted-foreground font-medium font-mono">Mature pools</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">Steady active account state</span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                    Capital Under Retention
                  </span>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className="text-lg font-headline font-bold text-on-surface">$92.4M</span>
                    <span className="text-[11px] text-tertiary font-bold">Equity</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">Allocated prop buying power</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-container-low flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-container-lowest text-xs font-semibold text-on-surface shadow-sm">
                    <span className="w-2 h-2 rounded-full bg-primary"></span>
                    <span>{retentionTarget}</span>
                  </div>
                  <div className="inline-flex p-1 bg-surface-container rounded-lg text-xs font-semibold">
                    {(
                      [
                        { id: "pct", label: "Retention Rate %" },
                        { id: "count", label: "Trader Count" },
                        { id: "lots", label: "Volume (Lots)" },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMatrixViewMode(m.id)}
                        className={`px-2.5 py-1 rounded transition-colors ${
                          matrixViewMode === m.id
                            ? "bg-surface-container-lowest text-primary shadow-sm"
                            : "text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-on-surface-variant">
                    <span className="text-muted-foreground me-1">Scale:</span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded bg-primary"></span>
                      <span>&gt;75%</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded bg-[#679a76]"></span>
                      <span>60–75%</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded bg-[#97b89f]"></span>
                      <span>50–60%</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded bg-[#d8c39e]"></span>
                      <span>40–50%</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded bg-[#e8ded0]"></span>
                      <span>&lt;40%</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportMatrixCsv}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors"
                  >
                    <PortalIcon name="download" className="text-[16px]" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              <div className="rounded-xl overflow-hidden bg-surface-container-lowest shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs font-body border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-surface-container-low text-muted-foreground text-[11px] font-bold uppercase tracking-wider">
                        <th className="py-3 px-4 w-44">Cohort Month</th>
                        <th className="py-3 px-3 text-end">Base Size</th>
                        <th className="py-3 px-3 text-center">+Day 1</th>
                        <th className="py-3 px-3 text-center">+Day 7</th>
                        <th className="py-3 px-3 text-center">+Day 14</th>
                        <th className="py-3 px-3 text-center">+Day 30</th>
                        <th className="py-3 px-3 text-center">+Day 60</th>
                        <th className="py-3 px-3 text-center">+Day 90</th>
                        <th className="py-3 px-3 text-center">+Day 180</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container">
                      {MATRIX_ROWS.map((row) => (
                        <tr key={row.month} className="hover:bg-surface-container-low/40 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-headline font-bold text-sm text-on-surface">{row.month}</div>
                            <div className="text-[10px] text-muted-foreground">{row.subtitle}</div>
                          </td>
                          <td className="py-3 px-3 text-end font-semibold text-on-surface">
                            {row.baseSize.toLocaleString()}
                          </td>
                          {row.cells.map((cell) => {
                            if (cell.pct === null) {
                              return (
                                <td key={cell.dayLabel} className="py-2.5 px-2">
                                  <div
                                    className="p-2 rounded-lg bg-surface-container border border-dashed border-border/60 text-center select-none"
                                    style={{
                                      backgroundImage:
                                        "repeating-linear-gradient(45deg, transparent, transparent 4px, rgba(116, 121, 110, 0.06) 4px, rgba(116, 121, 110, 0.06) 8px)",
                                    }}
                                  >
                                    <span className="text-[11px] font-bold text-muted-foreground block font-mono">IN-FLIGHT</span>
                                    <span className="text-[9px] text-muted-foreground block tracking-tight">{cell.note}</span>
                                  </div>
                                </td>
                              );
                            }

                            const isSelected =
                              selectedCell.month === row.month && selectedCell.dayLabel === cell.dayLabel;
                            const primaryValue =
                              matrixViewMode === "pct"
                                ? `${cell.pct}%`
                                : matrixViewMode === "count"
                                ? cell.retained.toLocaleString()
                                : `${(cell.lots / 1000).toFixed(1)}k`;
                            const subValue =
                              matrixViewMode === "lots"
                                ? `${cell.pct}% ret.`
                                : `${cell.retained.toLocaleString()} traders`;

                            return (
                              <td key={cell.dayLabel} className="py-2.5 px-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedCell({
                                      month: row.month,
                                      dayLabel: cell.dayLabel,
                                      pct: cell.pct!,
                                      retained: cell.retained,
                                      total: row.baseSize,
                                      lots: cell.lots,
                                    })
                                  }
                                  className={`w-full relative cursor-pointer p-2 rounded-lg text-center transition-transform hover:scale-105 shadow-sm ${getHeatmapClass(
                                    cell.pct
                                  )} ${isSelected ? "ring-2 ring-primary ring-offset-2 ring-offset-surface-container-lowest scale-105" : ""}`}
                                >
                                  <span className="font-bold text-xs block">{primaryValue}</span>
                                  <span className="text-[9px] opacity-85 block whitespace-nowrap">{subValue}</span>
                                  {isSelected && (
                                    <span className="absolute -top-1.5 -end-1.5 w-3.5 h-3.5 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-[9px] font-bold">
                                      ✓
                                    </span>
                                  )}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      <tr className="bg-surface-container font-semibold">
                        <td className="py-3 px-4">
                          <div className="font-headline font-bold text-sm text-on-surface">Weighted Average</div>
                          <div className="text-[10px] text-muted-foreground">Aggregate Q1 Baseline</div>
                        </td>
                        <td className="py-3 px-3 text-end text-on-surface">8,520</td>
                        <td className="py-3 px-2 text-center text-xs text-primary font-bold">97.0%</td>
                        <td className="py-3 px-2 text-center text-xs text-primary font-bold">89.3%</td>
                        <td className="py-3 px-2 text-center text-xs text-primary font-bold">78.0%</td>
                        <td className="py-3 px-2 text-center text-xs text-[#446d51] font-bold">66.3%</td>
                        <td className="py-3 px-2 text-center text-xs text-on-surface font-bold">54.0%</td>
                        <td className="py-3 px-2 text-center text-xs text-on-surface font-bold">46.3%</td>
                        <td className="py-3 px-2 text-center text-xs text-muted-foreground font-bold">38.5%</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-surface-container-low shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-tertiary"></span>
                    <span className="text-xs font-bold uppercase tracking-wider text-on-surface font-headline">
                      Selected Cell Drilldown:
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-surface-container text-on-surface">
                      {selectedCell.month} Cohort • {selectedCell.dayLabel} Evaluation
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground font-mono">
                    Filter Ref: COH-{selectedCell.month.replace(/\s+/g, "").toUpperCase()}-{selectedCell.dayLabel.replace(/\D/g, "")}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                          <PortalIcon name="verified" className="text-[16px]" />
                          {selectedCell.retained.toLocaleString()} Retained / Active Traders
                        </span>
                        <span className="text-xs font-bold font-mono text-primary">{selectedCell.pct.toFixed(1)}%</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant">
                        Met or exceeded minimum volume threshold (≥1 Lot within evaluation window).
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-surface-container grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-muted-foreground block uppercase tracking-wider">Window Volume</span>
                        <span className="font-bold text-on-surface">{selectedCell.lots.toLocaleString()} lots</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block uppercase tracking-wider">Avg Equity Tier</span>
                        <span className="font-bold text-on-surface">$112,400</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-muted-foreground flex items-center gap-1.5">
                          <PortalIcon name="person_off" className="text-[16px]" />
                          {churnedCount.toLocaleString()} Churned / Dormant
                        </span>
                        <span className="text-xs font-bold font-mono text-muted-foreground">{churnedPct}%</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant">
                        Zero trades executed or drawdown breach sustained prior to {selectedCell.dayLabel} timestamp.
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-surface-container grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-muted-foreground block uppercase tracking-wider">Trading Velocity</span>
                        <span className="font-bold text-on-surface">0.1 lots / mo</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block uppercase tracking-wider">Primary Off-ramp</span>
                        <span className="font-bold text-error">Max Daily Trailing DD (71%)</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between pt-1 gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        recordAudit({
                          action: "cohort.inspect_cell_traders",
                          entity: "RetentionMatrixCell",
                          summary: `Inspected ${selectedCell.retained} retained traders in ${selectedCell.month} (${selectedCell.dayLabel}).`,
                        });
                        setSo0(false);
                        navigate("custom-segmentation");
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors"
                    >
                      <PortalIcon name="filter_alt" className="text-[16px] text-primary" />
                      <span>Inspect {selectedCell.retained.toLocaleString()} Matching Traders in Segment Drawer</span>
                      <PortalIcon name="north_east" className="text-[14px]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        recordAudit({
                          action: "cohort.trigger_reengagement",
                          entity: "MarketingCampaign",
                          summary: `Queued win-back re-engagement campaign for ${churnedCount} dormant traders from ${selectedCell.month} (${selectedCell.dayLabel}).`,
                        });
                        toast({
                          title: "Re-engagement Campaign Queued",
                          description: `Enrolled ${churnedCount.toLocaleString()} dormant traders into win-back voucher flow.`,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-secondary-container hover:bg-surface-container-high text-xs font-semibold text-on-secondary-container transition-colors"
                    >
                      <span>Trigger Re-engagement Campaign</span>
                      <span>🚀</span>
                    </button>
                  </div>
                  <span className="text-[10px] text-muted-foreground italic">Clicking any table cell dynamically refreshes this split.</span>
                </div>
              </div>
            </div>

            <div className="px-8 py-4 bg-surface-container-low shadow-[0_-4px_16px_rgba(46,50,48,0.04)] flex items-center justify-between">
              <button
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors"
                type="button"
                onClick={() => setSo0(false)}
              >
                Close Matrix View
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleExportMatrixCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold text-on-surface shadow-sm transition-colors"
                >
                  <PortalIcon name="file_download" className="text-[16px]" />
                  <span>Export Full Retention Dataset (CSV/XLSX)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    recordAudit({
                      action: "cohort.apply_to_bi",
                      entity: "CohortDefinition",
                      summary: `Bound "${cohortName}" to Retention Analytics BI Dashboard.`,
                    });
                    setSo0(false);
                    toast({
                      title: "Cohort Applied to BI Dashboard",
                      description: `Synced "${cohortName}" to Retention Analytics.`,
                    });
                    navigate("analytics-retention");
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-primary hover:bg-[#3d6749] text-xs font-bold text-primary-foreground shadow-sm transition-all transform active:scale-95"
                >
                  <span>Apply Cohort to BI Dashboard</span>
                  <PortalIcon name="north_east" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 bg-stone-900/40 backdrop-blur-[2px] z-50 transition-opacity duration-300 flex justify-end"
          id="drawer-scrim"
          onClick={() => setSo1(false)}
        >
          <div
            className="relative w-full max-w-[760px] h-full bg-surface-container-lowest text-on-surface shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-300"
            id="cohort-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-primary via-primary-container to-tertiary"></div>
            <div className="px-8 pt-6 pb-5 bg-surface-bright/70">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] font-bold tracking-widest text-primary uppercase font-mono">
                    RETENTION ENGINE // COHORT SPECIFICATION PERSISTENCE
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[10px] font-bold tracking-wider inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                    STAGED SPECIFICATION // {matchedPoolSize.toLocaleString()} TRADERS
                  </span>
                </div>
                <button
                  aria-label="Dismiss sheet"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-all"
                  id="dismiss-drawer"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[19px]" />
                </button>
              </div>
              <div className="space-y-1">
                <h2 className="text-2xl font-headline font-bold text-on-surface tracking-tight">
                  {editingCohortId ? "Update Retention Cohort" : "Save Retention Cohort"}
                </h2>
                <p className="text-xs text-on-surface-variant font-body leading-relaxed max-w-2xl">
                  Persist this multi-window cohort retention definition into the institutional registry for recurring evaluation, automated alerting, and cross-dashboard benchmarking.
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
              <div className="p-4 rounded-xl bg-surface-container-low shadow-sm">
                <div className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase mb-3 flex items-center gap-1.5">
                  <PortalIcon name="sensors" className="text-[14px] text-primary" />
                  <span>Active Spec Configuration Telemetry</span>
                </div>
                <div className="grid grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-surface-container-lowest">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground block">Anchor Trigger</span>
                    <span className="text-xs font-headline font-bold text-on-surface mt-1 block">
                      {anchorEvent.split(" (")[0]}
                    </span>
                    <span className="text-[10px] text-primary font-semibold mt-0.5 block font-mono">
                      Interval: {bucketInterval}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground block">
                      Population Window
                    </span>
                    <span className="text-xs font-headline font-bold text-on-surface mt-1 block">
                      {dateFrom} – {dateTo}
                    </span>
                    <span className="text-[10px] text-muted-foreground font-semibold mt-0.5 block font-mono">Base Period</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground block">Matched Pool</span>
                    <span className="text-xs font-headline font-bold text-on-surface mt-1 block">
                      {matchedPoolSize.toLocaleString()} Traders
                    </span>
                    <span className="text-[10px] text-primary font-semibold mt-0.5 block font-mono">91.4% completeness</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground block">Windows</span>
                    <span className="text-xs font-headline font-bold text-on-surface mt-1 block">
                      {activeWindowCount} Active Windows
                    </span>
                    <span className="text-[10px] text-tertiary font-semibold mt-0.5 block font-mono">T+1d to +365d</span>
                  </div>
                </div>
              </div>

              <div className="space-y-6" id="cohort-spec-form">
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-on-surface flex items-center gap-1.5" htmlFor="cohort-name">
                        <span>Cohort Definition Name</span>
                        <span className="text-error font-normal text-xs">*</span>
                      </label>
                      <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-mono text-[10px] font-semibold">
                        ID: {editingCohortId ?? "cohort_q1_p2_funded"}
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        value={cohortName}
                        onChange={(e) => setCohortName(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-lg bg-surface-container-low text-xs font-medium text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow"
                        id="cohort-name"
                        name="cohort-name"
                        required
                        type="text"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-on-surface block mb-1.5" htmlFor="cohort-category">
                      Category / Strategic Domain
                    </label>
                    <div className="relative">
                      <select
                        value={cohortCategory}
                        onChange={(e) => setCohortCategory(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-lg bg-surface-container-low text-xs font-medium text-on-surface appearance-none focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow"
                        id="cohort-category"
                        name="cohort-category"
                      >
                        <option value="funded_longevity">Funded Trader Longevity</option>
                        <option value="challenge_churn">Challenge Pass Rate &amp; Churn</option>
                        <option value="payout_decay">Payout Recipient Decay</option>
                        <option value="acquisition_roi">Acquisition Channel ROI</option>
                      </select>
                      <PortalIcon name="expand_more" className="absolute end-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none text-[18px]" />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-on-surface" htmlFor="cohort-description">
                        Operational Description &amp; Rationale
                      </label>
                      <span className="text-[10px] text-muted-foreground font-mono">{cohortDesc.length} / 350 chars</span>
                    </div>
                    <textarea
                      value={cohortDesc}
                      maxLength={350}
                      onChange={(e) => setCohortDesc(e.target.value)}
                      className="w-full p-3.5 rounded-lg bg-surface-container-low text-xs font-medium text-on-surface leading-relaxed placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow resize-none"
                      id="cohort-description"
                      rows={3}
                    />
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <div>
                    <span className="text-xs font-bold text-on-surface block">Shared Access &amp; Permissions</span>
                    <span className="text-[11px] text-on-surface-variant block">
                      Configure exposure boundary across institutional analytics roles
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5">
                    <label
                      className={`cursor-pointer relative flex items-start gap-3 p-3.5 rounded-xl transition-all ${
                        accessPermission === "firm_wide"
                          ? "bg-primary-fixed/20 shadow-sm hover:bg-primary-fixed/30"
                          : "bg-surface-container-low hover:bg-surface-container"
                      }`}
                    >
                      <input
                        checked={accessPermission === "firm_wide"}
                        onChange={() => setAccessPermission("firm_wide")}
                        className="mt-0.5 text-primary focus:ring-primary h-4 w-4 accent-primary"
                        name="access-permission"
                        type="radio"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-on-surface">Firm-Wide Shared (All Desks)</span>
                          <span className="px-2 py-0.2 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                            Standard
                          </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-0.5 leading-snug">
                          Available across all prop analytics, risk, and executive dashboards for multi-asset cross-referencing.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`cursor-pointer relative flex items-start gap-3 p-3.5 rounded-xl transition-all ${
                        accessPermission === "restricted"
                          ? "bg-primary-fixed/20 shadow-sm hover:bg-primary-fixed/30"
                          : "bg-surface-container-low hover:bg-surface-container"
                      }`}
                    >
                      <input
                        checked={accessPermission === "restricted"}
                        onChange={() => setAccessPermission("restricted")}
                        className="mt-0.5 text-primary focus:ring-primary h-4 w-4 accent-primary"
                        name="access-permission"
                        type="radio"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-on-surface">
                            Restricted Desk (London Risk &amp; NY Matching)
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground">Desk-Gated</span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-0.5 leading-snug">
                          Restricted visibility to designated surveillance desks and capital risk underwriters only.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`cursor-pointer relative flex items-start gap-3 p-3.5 rounded-xl transition-all ${
                        accessPermission === "private"
                          ? "bg-primary-fixed/20 shadow-sm hover:bg-primary-fixed/30"
                          : "bg-surface-container-low hover:bg-surface-container"
                      }`}
                    >
                      <input
                        checked={accessPermission === "private"}
                        onChange={() => setAccessPermission("private")}
                        className="mt-0.5 text-primary focus:ring-primary h-4 w-4 accent-primary"
                        name="access-permission"
                        type="radio"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-on-surface">Private (Marcus Vance only)</span>
                          <span className="text-[10px] font-mono text-muted-foreground">Restricted Author</span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-0.5 leading-snug">
                          Only visible within your personal workspace and private automated report triggers.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-surface-container-low space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <span className="text-xs font-bold text-on-surface block">Automated Engine Recalculation</span>
                      <span className="text-[11px] text-muted-foreground block">
                        Execute cohort re-sync on incoming blotter ticks and equity snapshots
                      </span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        checked={recurringEnabled}
                        onChange={(e) => setRecurringEnabled(e.target.checked)}
                        className="sr-only peer"
                        id="toggle-recurring"
                        type="checkbox"
                      />
                      <div className="w-10 h-6 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[11px] font-bold text-on-surface block mb-1" htmlFor="execution-cadence">
                        Execution Cadence
                      </label>
                      <div className="relative">
                        <select
                          value={executionCadence}
                          onChange={(e) => setExecutionCadence(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg bg-surface-container-lowest text-xs font-semibold text-on-surface appearance-none focus:outline-none focus:ring-2 focus:ring-primary/20"
                          id="execution-cadence"
                        >
                          <option value="weekly">Weekly on Monday at 00:00 UTC</option>
                          <option value="daily">Daily at Market Close (21:00 UTC)</option>
                          <option value="biweekly">Bi-Weekly (Alternate Mondays)</option>
                          <option value="monthly">Monthly on 1st Calendar Day</option>
                        </select>
                        <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none text-[16px]" />
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-on-surface block mb-1" htmlFor="benchmark-mode">
                        Benchmark Comparison Mode
                      </label>
                      <div className="relative">
                        <select
                          value={benchmarkModalSelect}
                          onChange={(e) => setBenchmarkModalSelect(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg bg-surface-container-lowest text-xs font-semibold text-on-surface appearance-none focus:outline-none focus:ring-2 focus:ring-primary/20"
                          id="benchmark-mode"
                        >
                          <option value="prev_period">Previous Period (Q4 2023 Cohort)</option>
                          <option value="trailing_avg">Trailing 12-Month Median</option>
                          <option value="top_decile">Top Decile Accounts Benchmark</option>
                          <option value="none">No Automated Baseline</option>
                        </select>
                        <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none text-[16px]" />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <div className="flex items-center gap-2.5">
                      <PortalIcon name="crisis_alert" className="text-tertiary text-[18px]" />
                      <div>
                        <span className="text-xs font-semibold text-on-surface block">Alert on Sudden Retention Drop</span>
                        <span className="text-[10px] text-muted-foreground font-medium block">
                          Notifies CRO Desk when actual decay exceeds &gt;5% delta vs benchmark
                        </span>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        checked={alertOnDrop}
                        onChange={(e) => setAlertOnDrop(e.target.checked)}
                        className="sr-only peer"
                        id="toggle-alert"
                        type="checkbox"
                      />
                      <div className="w-8 h-5 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-tertiary"></div>
                    </label>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed">
                      <PortalIcon name="verified" className="text-[18px]" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-on-surface block">Validation Check: Passed</span>
                      <span className="text-[10px] text-muted-foreground block font-mono">
                        Zero circular dependencies across {activeWindowCount} sub-windows
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-primary">
                    <span>EST. RUNTIME: ~1.4s</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-8 py-4 bg-surface-bright/95 flex items-center justify-between gap-4 shrink-0">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                id="btn-cancel"
                type="button"
                onClick={() => setSo1(false)}
              >
                Cancel
              </button>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-primary bg-primary/10 hover:bg-primary/15 transition-colors"
                  id="btn-draft"
                  type="button"
                  onClick={() => handleSaveCohort("draft")}
                >
                  Save as Private Draft
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary-container shadow-sm hover:shadow transition-all flex items-center gap-1.5"
                  id="btn-publish"
                  type="button"
                  onClick={() => handleSaveCohort("publish")}
                >
                  <span>Save &amp; Publish Cohort</span>
                  <PortalIcon name="check" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
