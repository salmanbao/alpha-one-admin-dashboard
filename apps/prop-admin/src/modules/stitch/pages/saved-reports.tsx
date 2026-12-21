"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform, type ViewId } from "@/lib/platform/platform-context";

type ReportCategory = "Executive" | "Compliance" | "Operational" | "Risk" | "Custom";
type AccessPermission = "Can View & Export" | "Can Edit Metrics" | "Revoke Access";

interface DimensionFilter {
  id: string;
  key: string;
  value: string;
}

interface VisualizationItem {
  id: string;
  title: string;
  subtitle: string;
  span: string;
}

interface SavedReport {
  id: string;
  title: string;
  category: ReportCategory;
  sourceView: string;
  synopsis: string;
  scheduleLabel: string;
  scheduleEnabled: boolean;
  cadence: string;
  owner: string;
  ownerInitials: string;
  isMine: boolean;
  sharedWithMe: boolean;
  lastRunLabel: string;
  isRecentRun?: boolean;
  memberCount: number;
  isPrivate?: boolean;
  status: "Active" | "Draft";
  temporalRange: string;
  baseCurrency: string;
  dimensions: DimensionFilter[];
  kpis: string[];
  visualizations: VisualizationItem[];
  formats: string[];
  recipients: string[];
  teamAccess: AccessPermission;
  hashId: string;
}

interface ReportRun {
  id: string;
  timestampRelative: string;
  timestampUtc: string;
  reportName: string;
  sourceView: string;
  runBy: string;
  status: "Running" | "Success" | "Failed";
  duration: string;
  resultSummary: string;
  hash: string;
  logLines: string[];
}

const KPI_GROUPS = [
  {
    group: "Performance",
    icon: "trending_up",
    accent: "text-primary",
    items: [
      { id: "gross_revenue", label: "Gross Desk Revenue", sub: "Total spread + markup pool" },
      { id: "net_pnl", label: "Net Realized P&L", sub: "Post-commission net desk tally" },
      { id: "win_rate", label: "Win Rate %", sub: "Profitable closed order ratio" },
      { id: "avg_rr", label: "Average Risk/Reward", sub: "Per lot expected expectancy" },
    ],
  },
  {
    group: "Exposure & Risk",
    icon: "shield",
    accent: "text-tertiary",
    items: [
      { id: "daily_dd", label: "Daily Peak Drawdown %", sub: "Intraday high-water drift" },
      { id: "var_99", label: "VaR (99% Confidence)", sub: "Parametric Value-at-Risk" },
      { id: "swap_drag", label: "Overnight Swap Drag", sub: "Rollover funding friction" },
    ],
  },
  {
    group: "Activity & Vol",
    icon: "candlestick_chart",
    accent: "text-muted-foreground",
    items: [
      { id: "traded_lots", label: "Total Traded Lots", sub: "Aggregate book volume" },
      { id: "active_accounts", label: "Active Account Count", sub: "Accounts with >1 open position" },
      { id: "slippage_rate", label: "Rejection / Slippage Rate", sub: "LP unfulfilled tolerance" },
    ],
  },
] as const;

const DEFAULT_KPIS = [
  "gross_revenue",
  "net_pnl",
  "win_rate",
  "daily_dd",
  "var_99",
  "traded_lots",
  "active_accounts",
];

const DEFAULT_DIMENSIONS: DimensionFilter[] = [
  { id: "dim-1", key: "Asset Class", value: "FX Majors + Precious Metals" },
  { id: "dim-2", key: "Gateway", value: "MT5 Gateway + DXTrade Bridge" },
  { id: "dim-3", key: "Account Size", value: "≥ $100,000 USD" },
];

const DEFAULT_VIZ: VisualizationItem[] = [
  {
    id: "viz-1",
    title: "Intraday Volume Distribution",
    subtitle: "Hourly Stacked Bars • Grouped by Symbol",
    span: "Full Width (12-Col)",
  },
  {
    id: "viz-2",
    title: "Equity & Margin Drift (VaR Bands)",
    subtitle: "Spline Area Chart • With Confidence Interval Overlays",
    span: "Half Width (6-Col)",
  },
  {
    id: "viz-3",
    title: "Instrument Skew & Asset Exposure",
    subtitle: "Nested Donut Chart • FX vs Indices vs Gold",
    span: "Half Width (6-Col)",
  },
];

const INITIAL_REPORTS: SavedReport[] = [
  {
    id: "rep-101",
    title: "Executive Daily P&L & Exposure Brief",
    category: "Executive",
    sourceView: "Analytics Overview",
    synopsis:
      "Consolidated gross & net realized desk performance, VAR margin utilization thresholds across Tier-1 bridge connectors, and top aggregate drawdowns.",
    scheduleLabel: "Daily 06:00 UTC",
    scheduleEnabled: true,
    cadence: "Daily at 06:00 UTC (Tokyo/London Handover)",
    owner: "Marcus Vance (You)",
    ownerInitials: "MV",
    isMine: true,
    sharedWithMe: true,
    lastRunLabel: "42m ago",
    isRecentRun: true,
    memberCount: 8,
    status: "Active",
    temporalRange: "Rolling 30 Days (Trailing Period)",
    baseCurrency: "USD ($) — Interbank Settlement",
    dimensions: DEFAULT_DIMENSIONS,
    kpis: DEFAULT_KPIS,
    visualizations: DEFAULT_VIZ,
    formats: ["PDF (Branded)", "Raw Parquet"],
    recipients: [
      "marcus.vance@terra.institutional",
      "compliance-desk@terradx.de",
      "risk-engine@terradx.internal",
    ],
    teamAccess: "Can View & Export",
    hashId: "0x9AF84..B7",
  },
  {
    id: "rep-102",
    title: "High-Risk Trader Leverage & Breach Watch",
    category: "Compliance",
    sourceView: "Trader Analytics",
    synopsis:
      "Surveillance filter isolating funded trader accounts breaching >1:85 leverage with unrealized drawdown exceeding 4.2% within current 4-hour window.",
    scheduleLabel: "Hourly",
    scheduleEnabled: true,
    cadence: "Hourly Surveillance Sweep (:00 UTC)",
    owner: "Marcus Vance (You)",
    ownerInitials: "MV",
    isMine: true,
    sharedWithMe: true,
    lastRunLabel: "14m ago",
    isRecentRun: true,
    memberCount: 14,
    status: "Active",
    temporalRange: "Rolling 24 Hours",
    baseCurrency: "USD ($) — Interbank Settlement",
    dimensions: [
      { id: "dim-201", key: "Leverage Tier", value: "> 1:85 Effective" },
      { id: "dim-202", key: "Floating DD", value: "> 4.2% Threshold" },
    ],
    kpis: ["daily_dd", "var_99", "active_accounts", "slippage_rate"],
    visualizations: DEFAULT_VIZ.slice(0, 2),
    formats: ["PDF (Branded)", "CSV Snapshot"],
    recipients: ["risk-engine@terradx.internal", "compliance-desk@terradx.de"],
    teamAccess: "Can Edit Metrics",
    hashId: "0x7CE19..D2",
  },
  {
    id: "rep-103",
    title: "Weekly Payout Settlement & Gateway Rail Audit",
    category: "Operational",
    sourceView: "Payouts Dashboard",
    synopsis:
      "De-aggregated crypto rail and SEPA fiat disbursements, gas slippage variances, failed gateway retry queues, and compliance holds.",
    scheduleLabel: "Mon 08:00 UTC",
    scheduleEnabled: true,
    cadence: "Weekly on Monday (08:00 UTC)",
    owner: "Elena Althaus",
    ownerInitials: "EA",
    isMine: false,
    sharedWithMe: true,
    lastRunLabel: "Last run: 2d ago",
    memberCount: 5,
    status: "Active",
    temporalRange: "Rolling 7 Days",
    baseCurrency: "USD ($) — Interbank Settlement",
    dimensions: [{ id: "dim-301", key: "Payout Rail", value: "USDT-TRC20 + SEPA + Wise" }],
    kpis: ["gross_revenue", "net_pnl", "active_accounts"],
    visualizations: [DEFAULT_VIZ[0]],
    formats: ["PDF (Branded)", "CSV Snapshot"],
    recipients: ["elena.althaus@terra.institutional", "treasury@terradx.de"],
    teamAccess: "Can View & Export",
    hashId: "0x4BA02..91",
  },
  {
    id: "rep-104",
    title: "Institutional Challenge Conversion & Churn Cohort",
    category: "Operational",
    sourceView: "Performance Analytics",
    synopsis:
      "Phase-1 to funded status retention rates, time-to-breach velocity across synthetic asset tiers, and trader re-subscription lifecycle valuation.",
    scheduleLabel: "Monthly (1st)",
    scheduleEnabled: true,
    cadence: "End of Month Liquidity Wrap (23:59 UTC)",
    owner: "David Sterling",
    ownerInitials: "DS",
    isMine: false,
    sharedWithMe: true,
    lastRunLabel: "Last run: May 1, 2025",
    memberCount: 9,
    status: "Active",
    temporalRange: "Monthly Cohort Window",
    baseCurrency: "USD ($) — Interbank Settlement",
    dimensions: [{ id: "dim-401", key: "Program Tier", value: "2-Step Pro + 1-Step Express" }],
    kpis: ["gross_revenue", "win_rate", "avg_rr", "active_accounts"],
    visualizations: DEFAULT_VIZ,
    formats: ["PDF (Branded)", "Raw Parquet"],
    recipients: ["david.sterling@terra.institutional"],
    teamAccess: "Can View & Export",
    hashId: "0x3F120..E4",
  },
  {
    id: "rep-105",
    title: "Weekend Crypto & Off-Hours Position Blotter",
    category: "Risk",
    sourceView: "Positions Blotter",
    synopsis:
      "Identifies open high-beta synthetic crypto contract inventory carried across Friday market close with bridge netting imbalances.",
    scheduleLabel: "Fri 21:00 UTC",
    scheduleEnabled: true,
    cadence: "Weekly on Friday (21:00 UTC)",
    owner: "Marcus Vance (You)",
    ownerInitials: "MV",
    isMine: true,
    sharedWithMe: false,
    lastRunLabel: "Last run: 3d ago",
    memberCount: 1,
    isPrivate: true,
    status: "Active",
    temporalRange: "Weekend Close Window",
    baseCurrency: "USD ($) — Interbank Settlement",
    dimensions: [{ id: "dim-501", key: "Instrument Group", value: "BTCUSD, ETHUSD, SOLUSD" }],
    kpis: ["net_pnl", "daily_dd", "var_99", "traded_lots"],
    visualizations: DEFAULT_VIZ.slice(1),
    formats: ["CSV Snapshot"],
    recipients: ["marcus.vance@terra.institutional"],
    teamAccess: "Can Edit Metrics",
    hashId: "0x8D441..A0",
  },
  {
    id: "rep-106",
    title: "Tier-1 Liquidity & Bridge Slippage Log",
    category: "Operational",
    sourceView: "Bridge Sync Log",
    synopsis:
      "Millisecond tick latency analysis, LP quote spread widening during news releases, and order rejections on NY4 cross-connects.",
    scheduleLabel: "Daily 23:59 UTC",
    scheduleEnabled: true,
    cadence: "Daily at 23:59 UTC",
    owner: "Sarah Jenkins",
    ownerInitials: "SJ",
    isMine: false,
    sharedWithMe: true,
    lastRunLabel: "Last run: 8h ago",
    memberCount: 4,
    status: "Active",
    temporalRange: "Intraday NY4 Session",
    baseCurrency: "USD ($) — Interbank Settlement",
    dimensions: [{ id: "dim-601", key: "Bridge Node", value: "Equinix NY4 + LD4" }],
    kpis: ["traded_lots", "slippage_rate"],
    visualizations: [DEFAULT_VIZ[0]],
    formats: ["Raw Parquet", "CSV Snapshot"],
    recipients: ["sarah.jenkins@terra.institutional", "lp-ops@terradx.de"],
    teamAccess: "Can View & Export",
    hashId: "0x6C902..F3",
  },
  {
    id: "rep-107",
    title: "Unprofitable Region & Sanction Geo-Surveillance",
    category: "Compliance",
    sourceView: "Risk Analytics",
    synopsis:
      "IP geolocation telemetry audit correlating proxy and VPN nodes against OFAC sanctioned territory lists and high-frequency churn hubs.",
    scheduleLabel: "Weekly (Sun)",
    scheduleEnabled: true,
    cadence: "Weekly on Sunday (12:00 UTC)",
    owner: "Marcus Vance (You)",
    ownerInitials: "MV",
    isMine: true,
    sharedWithMe: true,
    lastRunLabel: "Last run: 4d ago",
    memberCount: 11,
    status: "Active",
    temporalRange: "Rolling 7 Days",
    baseCurrency: "USD ($) — Interbank Settlement",
    dimensions: [{ id: "dim-701", key: "Sanction Lists", value: "OFAC + EU + FATF High-Risk" }],
    kpis: ["active_accounts", "daily_dd"],
    visualizations: [DEFAULT_VIZ[2]],
    formats: ["PDF (Branded)"],
    recipients: ["compliance-desk@terradx.de", "marcus.vance@terra.institutional"],
    teamAccess: "Can View & Export",
    hashId: "0x5E217..19",
  },
  {
    id: "rep-108",
    title: "Top 50 Earners Bonus & Retention Scorecard",
    category: "Custom",
    sourceView: "Trader Analytics",
    synopsis:
      "Ranked leaderboard of multi-tier prop traders by consistency index, Sharpe ratio > 2.1, and profit split thresholds for tier-bump incentives.",
    scheduleLabel: "Manual (Off)",
    scheduleEnabled: false,
    cadence: "Manual Dispatch Only",
    owner: "Sophie Dubois",
    ownerInitials: "SD",
    isMine: false,
    sharedWithMe: true,
    lastRunLabel: "Last run: 12d ago",
    memberCount: 3,
    status: "Draft",
    temporalRange: "Rolling 90 Days",
    baseCurrency: "USD ($) — Interbank Settlement",
    dimensions: [{ id: "dim-801", key: "Sharpe Ratio", value: "> 2.10" }],
    kpis: ["net_pnl", "win_rate", "avg_rr"],
    visualizations: DEFAULT_VIZ.slice(0, 2),
    formats: ["PDF (Branded)"],
    recipients: ["sophie.dubois@terra.institutional"],
    teamAccess: "Can View & Export",
    hashId: "0x1A738..C8",
  },
];

const INITIAL_RUNS: ReportRun[] = [
  {
    id: "run-901",
    timestampRelative: "Just now",
    timestampUtc: "14:22:08 UTC",
    reportName: "High-Risk Trader Leverage & Breach Watch",
    sourceView: "Trader Analytics",
    runBy: "Auto-Scheduler",
    status: "Running",
    duration: "Processing...",
    resultSummary: "Stream: #29481 (NY4)",
    hash: "sha256:9f84b2c1...pending",
    logLines: [
      "[14:22:08.004 UTC] Worker #olap-ldn-04 acquired lock rep-102",
      "[14:22:08.118 UTC] Querying ClickHouse cluster clickhouse_prod_eu (partitions: 2026-12)",
      "[14:22:08.420 UTC] Streaming real-time equity telemetry from Bridge NY4...",
    ],
  },
  {
    id: "run-902",
    timestampRelative: "14m ago",
    timestampUtc: "14:08:12 UTC",
    reportName: "Executive Daily P&L & Exposure Brief",
    sourceView: "Analytics Overview",
    runBy: "Marcus Vance",
    status: "Success",
    duration: "1.4s",
    resultSummary: "842 rows • 1.2 MB",
    hash: "sha256:4a92d0e3c78a1120f84e",
    logLines: [
      "[14:08:12.011 UTC] Initiated manual run by Marcus Vance",
      "[14:08:12.742 UTC] ClickHouse OLAP scan: 842 rows aggregated in 731ms",
      "[14:08:13.190 UTC] Signed PDF & Parquet bundle archived to WORM LDN-01A",
      "[14:08:13.410 UTC] Dispatched encrypted artifacts to 3 recipients (200 OK)",
    ],
  },
  {
    id: "run-903",
    timestampRelative: "42m ago",
    timestampUtc: "13:40:00 UTC",
    reportName: "Tier-1 Liquidity & Bridge Slippage Log",
    sourceView: "Bridge Sync Log",
    runBy: "Auto-Scheduler",
    status: "Success",
    duration: "2.8s",
    resultSummary: "14,209 rows • 8.4 MB",
    hash: "sha256:88c1f29a4e109ba00412",
    logLines: [
      "[13:40:00.002 UTC] Cron dispatch rep-106 started",
      "[13:40:01.950 UTC] Parsed 14,209 LP tick diffs from Equinix NY4/LD4",
      "[13:40:02.801 UTC] Uploaded Parquet snapshot (8.4 MB) to S3 WORM",
    ],
  },
  {
    id: "run-904",
    timestampRelative: "2h ago",
    timestampUtc: "12:15:30 UTC",
    reportName: "Unprofitable Region & Sanction Geo-Surveillance",
    sourceView: "Risk Analytics",
    runBy: "Marcus Vance",
    status: "Failed",
    duration: "820ms",
    resultSummary: "GeoIP Gateway Timeout (HTTP 504)",
    hash: "sha256:error-no-artifact",
    logLines: [
      "[12:15:30.014 UTC] Initiated compliance sweep rep-107",
      "[12:15:30.390 UTC] Connecting to MaxMind / GeoIP Gatekeeper node eu-west-2...",
      "[12:15:30.820 UTC] ERROR: Upstream GeoIP Gateway Timeout (HTTP 504 Gateway Time-out)",
      "[12:15:30.834 UTC] Aborted snapshot write; alert raised to compliance ops",
    ],
  },
  {
    id: "run-905",
    timestampRelative: "3h ago",
    timestampUtc: "11:00:00 UTC",
    reportName: "Weekly Payout Settlement & Gateway Rail Audit",
    sourceView: "Payouts Dashboard",
    runBy: "Elena Althaus",
    status: "Success",
    duration: "4.1s",
    resultSummary: "1,104 rows • 3.1 MB",
    hash: "sha256:61d2e894c19a0fe12377",
    logLines: [
      "[11:00:00.010 UTC] Initiated payout rail audit by Elena Althaus",
      "[11:00:03.501 UTC] Reconciled 1,104 disbursements (SEPA + USDT + Rise)",
      "[11:00:04.112 UTC] SHA-256 checksum sealed in WORM vault LDN-01A",
    ],
  },
  {
    id: "run-906",
    timestampRelative: "5h ago",
    timestampUtc: "09:30:18 UTC",
    reportName: "Top 50 Earners Bonus & Retention Scorecard",
    sourceView: "Trader Analytics",
    runBy: "Sophie Dubois",
    status: "Success",
    duration: "1.1s",
    resultSummary: "50 rows • 180 KB",
    hash: "sha256:3e98b712a0f2294cc10e",
    logLines: [
      "[09:30:18.005 UTC] Ad-hoc execution by Sophie Dubois",
      "[09:30:19.104 UTC] Ranked top 50 funded accounts by Sharpe > 2.1",
    ],
  },
];

function categoryBadgeClass(cat: ReportCategory): string {
  switch (cat) {
    case "Executive":
      return "bg-tertiary-container/30 text-on-tertiary-container";
    case "Compliance":
      return "bg-error-container text-destructive-foreground-container";
    case "Operational":
      return "bg-secondary-container text-on-secondary-container";
    case "Risk":
      return "bg-tertiary-fixed text-on-tertiary-fixed";
    case "Custom":
      return "bg-surface-container-highest text-on-surface-variant";
  }
}

function categoryIconName(cat: ReportCategory): string {
  switch (cat) {
    case "Executive":
      return "summarize";
    case "Compliance":
      return "policy";
    case "Operational":
      return "hub";
    case "Risk":
      return "shield";
    case "Custom":
      return "tune";
  }
}

function sourceToViewId(sourceView: string): ViewId {
  if (sourceView.includes("Trader")) return "traders" as ViewId;
  if (sourceView.includes("Payout")) return "payouts-pending";
  if (sourceView.includes("Risk") || sourceView.includes("Position")) return "risk";
  return "reports";
}

export function SavedReportsStitchPage() {
  const { navigate } = usePlatform();

  const [reports, setReports] = React.useState<SavedReport[]>(INITIAL_REPORTS);
  const [runs, setRuns] = React.useState<ReportRun[]>(INITIAL_RUNS);

  // Filters
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState("All Views");
  const [categoryFilter, setCategoryFilter] = React.useState("All Categories");
  const [sortBy, setSortBy] = React.useState<"recent" | "name" | "members">("recent");
  const [sharedOnly, setSharedOnly] = React.useState(false);

  // Overlays
  const [so0, setSo0] = React.useState(false); // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = React.useState<SavedReport | null>(null);
  const [confirmDeleteText, setConfirmDeleteText] = React.useState("");

  const [so1, setSo1] = React.useState(false); // Report Builder Drawer
  const [editingReportId, setEditingReportId] = React.useState<string | null>(null);
  const [activeStage, setActiveStage] = React.useState<number>(3);

  // Builder draft fields
  const [draftTitle, setDraftTitle] = React.useState("Executive Daily P&L & Exposure Brief");
  const [draftSource, setDraftSource] = React.useState("Analytics Overview");
  const [draftCategory, setDraftCategory] = React.useState<ReportCategory>("Executive");
  const [draftSynopsis, setDraftSynopsis] = React.useState(
    "Consolidated gross & net realized desk performance, VAR margin utilization thresholds across Tier-1 bridge connectors, and top aggregate drawdowns."
  );
  const [draftTemporalRange, setDraftTemporalRange] = React.useState("Rolling 30 Days (Trailing Period)");
  const [draftCurrency, setDraftCurrency] = React.useState("USD ($) — Interbank Settlement");
  const [draftDimensions, setDraftDimensions] = React.useState<DimensionFilter[]>(DEFAULT_DIMENSIONS);
  const [addingDimension, setAddingDimension] = React.useState(false);
  const [newDimKey, setNewDimKey] = React.useState("");
  const [newDimValue, setNewDimValue] = React.useState("");

  const [draftKpis, setDraftKpis] = React.useState<string[]>(DEFAULT_KPIS);
  const [draftViz, setDraftViz] = React.useState<VisualizationItem[]>(DEFAULT_VIZ);
  const [addingViz, setAddingViz] = React.useState(false);
  const [newVizTitle, setNewVizTitle] = React.useState("");
  const [newVizSpan, setNewVizSpan] = React.useState("Half Width (6-Col)");

  const [draftScheduleEnabled, setDraftScheduleEnabled] = React.useState(true);
  const [draftCadence, setDraftCadence] = React.useState("Daily at 06:00 UTC (Tokyo/London Handover)");
  const [draftFormats, setDraftFormats] = React.useState<string[]>(["PDF (Branded)", "Raw Parquet"]);
  const [draftRecipients, setDraftRecipients] = React.useState<string[]>([
    "marcus.vance@terra.institutional",
    "compliance-desk@terradx.de",
    "risk-engine@terradx.internal",
  ]);
  const [newRecipient, setNewRecipient] = React.useState("");
  const [draftTeamAccess, setDraftTeamAccess] = React.useState<AccessPermission>("Can View & Export");

  // Modals for Share, Run Result, and Run Logs
  const [shareTarget, setShareTarget] = React.useState<SavedReport | null>(null);
  const [shareEmailInput, setShareEmailInput] = React.useState("");
  const [resultModalRun, setResultModalRun] = React.useState<ReportRun | null>(null);
  const [logModalRun, setLogModalRun] = React.useState<ReportRun | null>(null);

  useEscapeKey(
    so0 || so1 || Boolean(shareTarget) || Boolean(resultModalRun) || Boolean(logModalRun),
    () => {
      if (so0) setSo0(false);
      else if (so1) setSo1(false);
      else if (shareTarget) setShareTarget(null);
      else if (resultModalRun) setResultModalRun(null);
      else if (logModalRun) setLogModalRun(null);
    }
  );

  const uniqueSources = React.useMemo(() => {
    const s = new Set(reports.map((r) => r.sourceView));
    return ["All Views", ...Array.from(s)];
  }, [reports]);

  const sharedCount = React.useMemo(
    () => reports.filter((r) => r.sharedWithMe).length,
    [reports]
  );

  const filteredReports = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = reports.filter((rep) => {
      if (sharedOnly && !rep.sharedWithMe) return false;
      if (sourceFilter !== "All Views" && rep.sourceView !== sourceFilter) return false;
      if (categoryFilter !== "All Categories" && rep.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        rep.title.toLowerCase().includes(q) ||
        rep.synopsis.toLowerCase().includes(q) ||
        rep.sourceView.toLowerCase().includes(q) ||
        rep.category.toLowerCase().includes(q) ||
        rep.owner.toLowerCase().includes(q)
      );
    });

    if (sortBy === "name") {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortBy === "members") {
      return [...list].sort((a, b) => b.memberCount - a.memberCount);
    }
    return list;
  }, [reports, searchQuery, sourceFilter, categoryFilter, sortBy, sharedOnly]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    sourceFilter !== "All Views" ||
    categoryFilter !== "All Categories" ||
    sharedOnly;

  const resetFilters = () => {
    setSearchQuery("");
    setSourceFilter("All Views");
    setCategoryFilter("All Categories");
    setSortBy("recent");
    setSharedOnly(false);
  };

  const openBuilderForNew = () => {
    setEditingReportId(null);
    setActiveStage(1);
    setDraftTitle("New Custom Risk & Performance Snapshot");
    setDraftSource("Analytics Overview");
    setDraftCategory("Custom");
    setDraftSynopsis(
      "Custom cross-desk query tracking exposure ratios, challenge pass cohorts, and LP execution quality."
    );
    setDraftTemporalRange("Rolling 30 Days (Trailing Period)");
    setDraftCurrency("USD ($) — Interbank Settlement");
    setDraftDimensions(DEFAULT_DIMENSIONS);
    setDraftKpis(DEFAULT_KPIS);
    setDraftViz(DEFAULT_VIZ);
    setDraftScheduleEnabled(true);
    setDraftCadence("Daily at 06:00 UTC (Tokyo/London Handover)");
    setDraftFormats(["PDF (Branded)", "Raw Parquet"]);
    setDraftRecipients(["marcus.vance@terra.institutional"]);
    setDraftTeamAccess("Can View & Export");
    setAddingDimension(false);
    setAddingViz(false);
    setSo1(true);
  };

  const openBuilderForEdit = (rep: SavedReport) => {
    setEditingReportId(rep.id);
    setActiveStage(3);
    setDraftTitle(rep.title);
    setDraftSource(rep.sourceView);
    setDraftCategory(rep.category);
    setDraftSynopsis(rep.synopsis);
    setDraftTemporalRange(rep.temporalRange);
    setDraftCurrency(rep.baseCurrency);
    setDraftDimensions(rep.dimensions);
    setDraftKpis(rep.kpis);
    setDraftViz(rep.visualizations);
    setDraftScheduleEnabled(rep.scheduleEnabled);
    setDraftCadence(rep.cadence);
    setDraftFormats(rep.formats);
    setDraftRecipients(rep.recipients);
    setDraftTeamAccess(rep.teamAccess);
    setAddingDimension(false);
    setAddingViz(false);
    setSo1(true);
  };

  const executeReportRun = (reportName: string, sourceView: string, reportId?: string) => {
    const now = new Date();
    const utcStr = `${String(now.getUTCHours()).padStart(2, "0")}:${String(
      now.getUTCMinutes()
    ).padStart(2, "0")}:${String(now.getUTCSeconds()).padStart(2, "0")} UTC`;
    const rowCount = 420 + ((reportName.length * 73) % 2400);
    const sizeMb = (0.8 + ((reportName.length * 3) % 24) / 10).toFixed(1);
    const hashHex = Math.random().toString(16).slice(2, 14);

    const newRun: ReportRun = {
      id: `run-${Date.now()}`,
      timestampRelative: "Just now",
      timestampUtc: utcStr,
      reportName,
      sourceView,
      runBy: "Marcus Vance",
      status: "Success",
      duration: "1.3s",
      resultSummary: `${rowCount.toLocaleString()} rows • ${sizeMb} MB`,
      hash: `sha256:${hashHex}...worm`,
      logLines: [
        `[${utcStr}] Operator Marcus Vance triggered execution`,
        `[${utcStr}] ClickHouse OLAP read across ${sourceView}: ${rowCount} records matched`,
        `[${utcStr}] WORM snapshot sealed (${sizeMb} MB) with SHA-256 digest`,
      ],
    };

    setRuns((prev) => [newRun, ...prev]);
    if (reportId) {
      setReports((prev) =>
        prev.map((r) =>
          r.id === reportId ? { ...r, lastRunLabel: "Just now", isRecentRun: true } : r
        )
      );
    }

    recordAudit({
      action: "run_saved_report",
      entity: "SavedReport",
      entityId: reportId ?? reportName,
      summary: `Executed saved report "${reportName}" (${rowCount} rows, ${sizeMb} MB)`,
      module: "analytics",
    });

    toast({
      title: "Report Executed",
      description: `"${reportName}" completed in 1.3s (${rowCount.toLocaleString()} rows).`,
      variant: "success",
    });
  };

  const handleDuplicateReport = (rep: SavedReport) => {
    const clone: SavedReport = {
      ...rep,
      id: `rep-${Date.now()}`,
      title: `${rep.title} (Copy)`,
      owner: "Marcus Vance (You)",
      ownerInitials: "MV",
      isMine: true,
      lastRunLabel: "Never run",
      isRecentRun: false,
      status: "Draft",
      hashId: `0x${Math.random().toString(16).slice(2, 7).toUpperCase()}..C0`,
    };
    setReports((prev) => [clone, ...prev]);
    recordAudit({
      action: "duplicate_saved_report",
      entity: "SavedReport",
      entityId: clone.id,
      summary: `Duplicated report template "${rep.title}"`,
      module: "analytics",
    });
    toast({
      title: "Report Duplicated",
      description: `Created editable draft "${clone.title}".`,
      variant: "success",
    });
  };

  const openDeleteModal = (rep: SavedReport) => {
    setDeleteTarget(rep);
    setConfirmDeleteText("");
    setSo0(true);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget || confirmDeleteText.trim() !== "DELETE") return;
    setReports((prev) => prev.filter((r) => r.id !== deleteTarget.id));
    recordAudit({
      action: "delete_saved_report",
      entity: "SavedReport",
      entityId: deleteTarget.id,
      summary: `Purged saved report template "${deleteTarget.title}" and cancelled cron`,
      severity: "warning",
      module: "analytics",
    });
    toast({
      title: "Report Configuration Deleted",
      description: `"${deleteTarget.title}" removed and recurring cron cancelled.`,
      variant: "default",
    });
    setSo0(false);
    setDeleteTarget(null);
    setConfirmDeleteText("");
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? "{}"));
        const title =
          typeof parsed.title === "string" && parsed.title.trim()
            ? parsed.title.trim()
            : file.name.replace(/\.json$/i, "");
        const imported: SavedReport = {
          id: `rep-imp-${Date.now()}`,
          title,
          category: (["Executive", "Compliance", "Operational", "Risk", "Custom"].includes(
            parsed.category
          )
            ? parsed.category
            : "Custom") as ReportCategory,
          sourceView:
            typeof parsed.sourceView === "string" && parsed.sourceView
              ? parsed.sourceView
              : "Analytics Overview",
          synopsis:
            typeof parsed.synopsis === "string" && parsed.synopsis
              ? parsed.synopsis
              : `Imported JSON specification from ${file.name}.`,
          scheduleLabel: "Manual (Off)",
          scheduleEnabled: false,
          cadence: "Manual Dispatch Only",
          owner: "Marcus Vance (You)",
          ownerInitials: "MV",
          isMine: true,
          sharedWithMe: false,
          lastRunLabel: "Imported just now",
          memberCount: 1,
          status: "Draft",
          temporalRange: "Rolling 30 Days (Trailing Period)",
          baseCurrency: "USD ($) — Interbank Settlement",
          dimensions: Array.isArray(parsed.dimensions) ? parsed.dimensions : DEFAULT_DIMENSIONS,
          kpis: Array.isArray(parsed.kpis) ? parsed.kpis : DEFAULT_KPIS,
          visualizations: DEFAULT_VIZ,
          formats: ["PDF (Branded)"],
          recipients: ["marcus.vance@terra.institutional"],
          teamAccess: "Can View & Export",
          hashId: `0x${Math.random().toString(16).slice(2, 7).toUpperCase()}..IM`,
        };
        setReports((prev) => [imported, ...prev]);
        recordAudit({
          action: "import_saved_report",
          entity: "SavedReport",
          entityId: imported.id,
          summary: `Imported report JSON definition "${imported.title}" from ${file.name}`,
          module: "analytics",
        });
        toast({
          title: "Report Definition Imported",
          description: `"${imported.title}" added to your saved reports library.`,
          variant: "success",
        });
      } catch {
        toast({
          title: "Import Failed",
          description: `Could not parse "${file.name}". Please upload a valid JSON report spec.`,
          variant: "error",
        });
      }
    };
    reader.readAsText(file);
  };

  const handleSaveBuilder = (runImmediately: boolean) => {
    const cleanTitle = draftTitle.trim() || "Untitled Institutional Report";
    const scheduleBadge = !draftScheduleEnabled
      ? "Manual (Off)"
      : draftCadence.includes("Hourly")
      ? "Hourly"
      : draftCadence.includes("Monday")
      ? "Mon 08:00 UTC"
      : draftCadence.includes("Month")
      ? "Monthly (1st)"
      : "Daily 06:00 UTC";

    const targetId = editingReportId ?? `rep-${Date.now()}`;
    const updatedReport: SavedReport = {
      id: targetId,
      title: cleanTitle,
      category: draftCategory,
      sourceView: draftSource,
      synopsis: draftSynopsis.trim() || "Custom desk telemetry snapshot.",
      scheduleLabel: scheduleBadge,
      scheduleEnabled: draftScheduleEnabled,
      cadence: draftCadence,
      owner: "Marcus Vance (You)",
      ownerInitials: "MV",
      isMine: true,
      sharedWithMe: draftTeamAccess !== "Revoke Access",
      lastRunLabel: runImmediately ? "Just now" : "Saved draft",
      isRecentRun: runImmediately,
      memberCount: Math.max(1, draftRecipients.length + (draftTeamAccess === "Revoke Access" ? 0 : 8)),
      isPrivate: draftTeamAccess === "Revoke Access",
      status: runImmediately || draftScheduleEnabled ? "Active" : "Draft",
      temporalRange: draftTemporalRange,
      baseCurrency: draftCurrency,
      dimensions: draftDimensions,
      kpis: draftKpis,
      visualizations: draftViz,
      formats: draftFormats.length > 0 ? draftFormats : ["PDF (Branded)"],
      recipients: draftRecipients,
      teamAccess: draftTeamAccess,
      hashId: `0x${Math.random().toString(16).slice(2, 7).toUpperCase()}..V1`,
    };

    if (editingReportId) {
      setReports((prev) => prev.map((r) => (r.id === editingReportId ? updatedReport : r)));
    } else {
      setReports((prev) => [updatedReport, ...prev]);
    }

    if (runImmediately) {
      executeReportRun(cleanTitle, draftSource, targetId);
    } else {
      recordAudit({
        action: editingReportId ? "update_report_draft" : "create_report_draft",
        entity: "SavedReport",
        entityId: targetId,
        summary: `Saved report specification "${cleanTitle}" as draft`,
        module: "analytics",
      });
      toast({
        title: "Report Saved as Draft",
        description: `"${cleanTitle}" stored with ${draftKpis.length} KPIs and ${draftDimensions.length} filters.`,
        variant: "success",
      });
    }

    setSo1(false);
    setEditingReportId(null);
  };

  const handleExportRunsCsv = () => {
    exportToCsv(
      runs,
      [
        { header: "Run ID", accessor: (r) => r.id },
        { header: "Timestamp (UTC)", accessor: (r) => r.timestampUtc },
        { header: "Report Name", accessor: (r) => r.reportName },
        { header: "Source View", accessor: (r) => r.sourceView },
        { header: "Run By", accessor: (r) => r.runBy },
        { header: "Status", accessor: (r) => r.status },
        { header: "Duration", accessor: (r) => r.duration },
        { header: "Snapshot Result", accessor: (r) => r.resultSummary },
        { header: "WORM Digest", accessor: (r) => r.hash },
      ],
      "saved-reports-run-history"
    );
    recordAudit({
      action: "export_report_run_history",
      entity: "ReportRun",
      summary: `Exported ${runs.length} recent report execution rows to CSV`,
      module: "analytics",
    });
    toast({
      title: "Run History Exported",
      description: `Downloaded ${runs.length} execution records as CSV.`,
      variant: "success",
    });
  };

  const toggleKpi = (kpiId: string) => {
    setDraftKpis((prev) =>
      prev.includes(kpiId) ? prev.filter((id) => id !== kpiId) : [...prev, kpiId]
    );
  };

  const toggleFormat = (fmt: string) => {
    setDraftFormats((prev) =>
      prev.includes(fmt) ? prev.filter((f) => f !== fmt) : [...prev, fmt]
    );
  };

  const addDimension = () => {
    if (!newDimKey.trim() || !newDimValue.trim()) return;
    setDraftDimensions((prev) => [
      ...prev,
      { id: `dim-${Date.now()}`, key: newDimKey.trim(), value: newDimValue.trim() },
    ]);
    setNewDimKey("");
    setNewDimValue("");
    setAddingDimension(false);
  };

  const addVisualization = () => {
    if (!newVizTitle.trim()) return;
    setDraftViz((prev) => [
      ...prev,
      {
        id: `viz-${Date.now()}`,
        title: newVizTitle.trim(),
        subtitle: "Custom Telemetry Chart • Dynamic Grouping",
        span: newVizSpan,
      },
    ]);
    setNewVizTitle("");
    setAddingViz(false);
  };

  const addRecipient = () => {
    const email = newRecipient.trim();
    if (!email || !email.includes("@")) {
      toast({
        title: "Invalid Email Address",
        description: "Enter a valid institutional email address.",
        variant: "error",
      });
      return;
    }
    if (!draftRecipients.includes(email)) {
      setDraftRecipients((prev) => [...prev, email]);
    }
    setNewRecipient("");
  };

  const stageItems = [
    { num: 1, label: "1. Source & Scope" },
    { num: 2, label: "2. Filters & Segment" },
    { num: 3, label: "3. KPI Selection" },
    { num: 4, label: "4. Visual Charts" },
    { num: 5, label: "5. Schedule Cron" },
    { num: 6, label: "6. Access & Share" },
  ];

  return (
    <>
      <div className="flex flex-col w-full pb-16 space-y-7">
        {/* Top Breadcrumb + Telemetry Strip */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-outline uppercase">
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="hover:text-primary transition-colors cursor-pointer uppercase"
            >
              OPERATIONS CORE
            </button>
            <span>/</span>
            <button
              type="button"
              onClick={() => navigate("reports")}
              className="hover:text-primary transition-colors cursor-pointer uppercase"
            >
              SURVEILLANCE &amp; INTELLIGENCE
            </button>
            <span>/</span>
            <span className="text-on-surface">SAVED REPORTS &amp; BUILDER</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-xs font-medium text-on-surface-variant">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
              <span className="text-outline">Engine:</span>
              <span className="font-bold text-primary">ACTIVE</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-xs font-medium text-on-surface-variant">
              <span className="text-outline">ClickHouse OLAP:</span>
              <span className="font-bold text-on-surface">3.1ms</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-xs font-medium text-on-surface-variant">
              <span className="text-outline">Scheduled Cron:</span>
              <span className="font-bold text-on-surface">
                {reports.filter((r) => r.scheduleEnabled).length} Active
              </span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-tertiary-container/30 text-xs font-semibold text-on-tertiary-container">
              <PortalIcon name="verified_user" className="text-[14px]" />
              <span>WORM Storage: SEC 17a-4</span>
            </div>
          </div>
        </div>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-surface-container flex items-center justify-center text-primary shadow-sm">
              <PortalIcon name="insights" className="text-3xl" fill />
            </div>
            <div>
              <h1 className="text-2xl lg:text-3xl font-headline font-bold text-on-surface tracking-tight leading-tight">
                Saved Reports
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Your saved institutional analytics snapshots, scheduled compliance digests, and operational queries.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-sm transition-all shadow-sm cursor-pointer">
              <PortalIcon name="file_upload" className="text-[18px]" />
              <span>Import Report</span>
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={handleImportJson}
              />
            </label>
            <button
              type="button"
              onClick={openBuilderForNew}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground font-semibold text-sm transition-all shadow-sm"
            >
              <PortalIcon name="add" className="text-[18px]" />
              <span>New Report</span>
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="p-4 rounded-2xl bg-surface-container-low shadow-sm flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
          <div className="relative flex-1">
            <PortalIcon
              name="search"
              className="absolute start-3.5 top-1/2 -translate-y-1/2 text-outline text-[19px]"
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-11 ps-11 pe-4 rounded-xl bg-surface-container text-sm text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-container-lowest transition-all"
              placeholder="Search saved reports by name, owner, or filter snapshot..."
              type="text"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex items-center h-11 px-3.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface">
              <span className="text-outline me-1.5">Source:</span>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                aria-label="Filter by source view"
                className="bg-transparent pe-5 text-xs font-semibold text-on-surface focus:outline-none cursor-pointer appearance-none"
              >
                {uniqueSources.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
              <PortalIcon name="expand_more" className="text-[16px] pointer-events-none -ms-4 text-outline" />
            </div>

            <div className="relative flex items-center h-11 px-3.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface">
              <span className="text-outline me-1.5">Category:</span>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="bg-transparent pe-5 text-xs font-semibold text-on-surface focus:outline-none cursor-pointer appearance-none"
              >
                <option value="All Categories">All Categories</option>
                <option value="Executive">Executive</option>
                <option value="Compliance">Compliance</option>
                <option value="Operational">Operational</option>
                <option value="Risk">Risk</option>
                <option value="Custom">Custom</option>
              </select>
              <PortalIcon name="expand_more" className="text-[16px] pointer-events-none -ms-4 text-outline" />
            </div>

            <div className="relative flex items-center h-11 px-3.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface">
              <span className="text-outline me-1.5">Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "recent" | "name" | "members")}
                aria-label="Sort saved reports"
                className="bg-transparent pe-5 text-xs font-semibold text-on-surface focus:outline-none cursor-pointer appearance-none"
              >
                <option value="recent">Recent</option>
                <option value="name">Name (A-Z)</option>
                <option value="members">Shared Team Size</option>
              </select>
              <PortalIcon name="expand_more" className="text-[16px] pointer-events-none -ms-4 text-outline" />
            </div>

            <button
              type="button"
              onClick={() => setSharedOnly((prev) => !prev)}
              className={`flex items-center gap-2 h-11 px-4 rounded-xl font-semibold text-xs transition-colors ${
                sharedOnly
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-primary-fixed text-primary-foreground-fixed hover:bg-primary-fixed/80"
              }`}
            >
              <PortalIcon name="groups" className="text-[16px]" />
              <span>Shared with me</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                  sharedOnly
                    ? "bg-on-primary text-primary"
                    : "bg-primary text-primary-foreground"
                }`}
              >
                {sharedCount}
              </span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-11 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-primary transition-colors"
              >
                Reset
              </button>
            )}

            <div className="px-2 py-2 text-xs font-semibold text-outline whitespace-nowrap">
              Showing {filteredReports.length} {filteredReports.length === 1 ? "report" : "reports"}
            </div>
          </div>
        </div>

        {/* Report Cards Grid */}
        {filteredReports.length === 0 ? (
          <div className="p-12 rounded-2xl bg-surface-container-low text-center space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-surface-container mx-auto flex items-center justify-center text-outline">
              <PortalIcon name="search_off" className="text-[26px]" />
            </div>
            <h3 className="font-headline font-bold text-base text-on-surface">
              No saved reports match your active filters
            </h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Clear your search or category filter, or launch the Report Builder to configure a new custom snapshot.
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={openBuilderForNew}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
              >
                New Report
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredReports.map((rep) => (
              <div
                key={rep.id}
                className="group p-5 rounded-2xl bg-surface-container-low hover:bg-surface-container transition-all flex flex-col justify-between shadow-sm"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold tracking-wide uppercase ${categoryBadgeClass(
                            rep.category
                          )}`}
                        >
                          {rep.category}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-surface-container text-on-surface-variant">
                          {rep.sourceView}
                        </span>
                        {rep.status === "Draft" && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-surface-container-high text-outline uppercase">
                            Draft
                          </span>
                        )}
                      </div>
                      <h2 className="text-base font-headline font-bold text-on-surface group-hover:text-primary transition-colors">
                        {rep.title}
                      </h2>
                    </div>
                    <div
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap ${
                        rep.scheduleEnabled
                          ? "bg-surface-container text-on-surface-variant"
                          : "bg-surface-container-high text-outline"
                      }`}
                    >
                      <PortalIcon
                        name={
                          !rep.scheduleEnabled
                            ? "alarm_off"
                            : rep.scheduleLabel.includes("Monthly")
                            ? "calendar_month"
                            : "schedule"
                        }
                        className={`text-[15px] ${
                          rep.scheduleEnabled
                            ? rep.category === "Compliance" || rep.category === "Risk"
                              ? "text-tertiary"
                              : "text-primary"
                            : ""
                        }`}
                      />
                      <span>{rep.scheduleLabel}</span>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground line-clamp-2">{rep.synopsis}</p>
                </div>

                <div className="mt-4 pt-3.5 space-y-3">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[10px] ${
                          rep.isMine
                            ? "bg-primary-container text-primary-foreground-container"
                            : "bg-secondary-fixed text-on-secondary-fixed"
                        }`}
                      >
                        {rep.ownerInitials}
                      </div>
                      <span className="font-medium text-on-surface">{rep.owner}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {rep.isRecentRun ? (
                        <span className="text-primary font-medium flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                          {rep.lastRunLabel}
                        </span>
                      ) : (
                        <span className="text-outline">{rep.lastRunLabel}</span>
                      )}
                      {rep.isPrivate ? (
                        <span className="flex items-center gap-1 text-outline">
                          <PortalIcon name="lock" className="text-[13px]" /> Private
                        </span>
                      ) : (
                        <span className="text-outline">👥 {rep.memberCount} members</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => executeReportRun(rep.title, rep.sourceView, rep.id)}
                        className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-container text-primary-foreground text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <PortalIcon name="bolt" className="text-[15px]" />
                        <span>Run</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openBuilderForEdit(rep)}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center gap-1 transition-colors"
                      >
                        <PortalIcon name="edit" className="text-[15px]" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateReport(rep)}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center gap-1 transition-colors"
                      >
                        <PortalIcon name="content_copy" className="text-[15px]" />
                        <span>Duplicate</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShareTarget(rep);
                          setShareEmailInput("");
                        }}
                        className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground hover:text-on-surface transition-colors"
                        title="Share Snapshot"
                      >
                        <PortalIcon name="share" className="text-[18px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openDeleteModal(rep)}
                        className="p-1.5 rounded-lg hover:bg-error-container text-muted-foreground hover:text-error transition-colors"
                        title="Delete Template"
                      >
                        <PortalIcon name="delete" className="text-[18px]" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Recent Report Runs */}
        <div className="rounded-2xl bg-surface-container-low p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-headline font-bold text-on-surface">
                Recent Report Runs
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-surface-container text-on-surface-variant">
                Last {runs.length} Executions
              </span>
            </div>
            <button
              type="button"
              onClick={handleExportRunsCsv}
              className="flex items-center gap-2 text-xs font-bold text-primary hover:text-primary-container transition-colors"
            >
              <PortalIcon name="download" className="text-[16px]" />
              <span>Export Run History (CSV)</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="text-[11px] font-bold uppercase tracking-wider text-outline border-b-0">
                  <th className="py-3 px-3">Timestamp</th>
                  <th className="py-3 px-3">Report Name</th>
                  <th className="py-3 px-3">Run By</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Duration</th>
                  <th className="py-3 px-3">Snapshot Result</th>
                  <th className="py-3 px-3 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {runs.map((run) => (
                  <tr key={run.id} className="hover:bg-surface-container transition-colors">
                    <td className="py-3 px-3 font-semibold text-on-surface whitespace-nowrap">
                      <span className="me-1.5">{run.timestampRelative}</span>
                      <span className="text-outline font-normal">{run.timestampUtc}</span>
                    </td>
                    <td className="py-3 px-3 font-bold text-on-surface">{run.reportName}</td>
                    <td className="py-3 px-3 text-on-surface-variant whitespace-nowrap">
                      {run.runBy}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {run.status === "Running" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary-container/40 text-primary-foreground-fixed-variant">
                          <span className="w-2 h-2 rounded-full bg-primary animate-ping"></span>
                          <span>Running</span>
                        </span>
                      )}
                      {run.status === "Success" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary-fixed text-primary-foreground-fixed">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                          <span>Success</span>
                        </span>
                      )}
                      {run.status === "Failed" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-error-container text-destructive-foreground-container">
                          <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                          <span>Failed</span>
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-3 px-3 font-mono ${
                        run.status === "Running" ? "text-outline" : "text-on-surface-variant"
                      }`}
                    >
                      {run.duration}
                    </td>
                    <td
                      className={`py-3 px-3 font-medium ${
                        run.status === "Failed"
                          ? "text-error"
                          : run.status === "Running"
                          ? "text-on-surface-variant font-mono text-[11px]"
                          : "text-on-surface"
                      }`}
                    >
                      {run.resultSummary}
                    </td>
                    <td className="py-3 px-3 text-end space-x-2 whitespace-nowrap">
                      {run.status === "Running" && (
                        <button
                          type="button"
                          onClick={() => setLogModalRun(run)}
                          className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors"
                        >
                          View Logs
                        </button>
                      )}
                      {run.status === "Success" && (
                        <>
                          <button
                            type="button"
                            onClick={() => setResultModalRun(run)}
                            className="font-bold text-primary hover:underline"
                          >
                            Open Result ↗
                          </button>
                          <button
                            type="button"
                            onClick={() => executeReportRun(run.reportName, run.sourceView)}
                            className="text-outline hover:text-on-surface"
                          >
                            Re-run ⚡
                          </button>
                        </>
                      )}
                      {run.status === "Failed" && (
                        <>
                          <button
                            type="button"
                            onClick={() => executeReportRun(run.reportName, run.sourceView)}
                            className="font-bold text-primary hover:underline"
                          >
                            Re-run ⚡
                          </button>
                          <button
                            type="button"
                            onClick={() => setLogModalRun(run)}
                            className="text-outline hover:text-on-surface"
                          >
                            Logs 📄
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer Compliance Banner */}
        <div className="px-5 py-4 rounded-xl bg-surface-container flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <PortalIcon name="gavel" className="text-[17px] text-primary" />
            <span className="font-semibold text-on-surface">
              SEC Rule 17a-4 / FINRA 4511 Compliant Snapshot Engine
            </span>
            <span className="text-outline">•</span>
            <span>WORM Storage Cluster: LDN-01A (Primary)</span>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-mono text-outline">
            <span>SHA-256 Hashes Verified</span>
            <span>Next Cron: 15:00 UTC</span>
          </div>
        </div>
      </div>

      {/* so0: Delete Saved Report Confirmation Modal */}
      {so0 && deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-md transition-opacity duration-200"
          id="modal-container"
        >
          <div
            aria-describedby="dialog-description"
            aria-labelledby="dialog-title"
            aria-modal="true"
            className="relative w-full max-w-[540px] bg-surface-container-lowest rounded-2xl shadow-[0_20px_50px_rgba(46,50,48,0.28)] overflow-hidden flex flex-col transition-all"
            role="dialog"
          >
            <div className="h-1.5 w-full bg-error"></div>
            <div className="p-6 md:p-8 space-y-5">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-error-container text-error flex items-center justify-center shrink-0 shadow-sm">
                  <PortalIcon name="delete_forever" className="text-[26px]" />
                </div>
                <div className="space-y-1">
                  <h2
                    className="font-headline text-xl md:text-2xl font-bold text-on-surface leading-tight"
                    id="dialog-title"
                  >
                    Delete Saved Report Configuration?
                  </h2>
                  <p
                    className="text-xs md:text-sm text-on-surface-variant font-body leading-relaxed"
                    id="dialog-description"
                  >
                    You are about to permanently remove this automated analytics report template and its recurring schedules.
                  </p>
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PortalIcon
                      name={categoryIconName(deleteTarget.category)}
                      className="text-[20px] text-tertiary"
                    />
                    <span className="font-headline font-bold text-base text-on-surface">
                      {deleteTarget.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed font-label tracking-wide uppercase">
                      {deleteTarget.category}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-container-high text-on-surface-variant font-label">
                      {deleteTarget.sourceView}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed italic bg-surface-container-lowest/60 p-2.5 rounded-lg">
                  “{deleteTarget.synopsis}”
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-on-surface-variant">
                  <div className="flex items-center gap-1.5">
                    <PortalIcon name="schedule" className="text-[15px] text-primary" />
                    <span className="font-semibold text-on-surface">
                      {deleteTarget.scheduleLabel}
                    </span>
                    <span className="text-outline">·</span>
                    <span className="text-primary font-bold">
                      {deleteTarget.scheduleEnabled ? "Active Cron" : "Manual"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PortalIcon name="group" className="text-[15px] text-muted-foreground" />
                    <span>
                      Owned by{" "}
                      <strong className="text-on-surface font-semibold">
                        {deleteTarget.owner}
                      </strong>
                    </span>
                    <span className="text-outline">·</span>
                    <span>{deleteTarget.memberCount} desk operators</span>
                  </div>
                </div>
              </div>

              <div className="bg-error-container/30 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-error font-bold text-xs uppercase tracking-wider">
                  <PortalIcon name="warning" className="text-[18px]" />
                  <span>Irreversible Action &amp; Cron Cancellation</span>
                </div>
                <ul className="space-y-2 text-xs text-on-surface-variant leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-error shrink-0 mt-1.5"></span>
                    <div>
                      <strong className="font-semibold text-on-surface">
                        Automated Schedule Deletion:
                      </strong>{" "}
                      The recurring{" "}
                      <span className="font-mono text-[11px] bg-surface-container-lowest px-1 rounded">
                        {deleteTarget.scheduleLabel}
                      </span>{" "}
                      distribution job will be immediately cancelled; recipients will no longer receive snapshots.
                    </div>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-error shrink-0 mt-1.5"></span>
                    <div>
                      <strong className="font-semibold text-on-surface">
                        Historical Results Retained:
                      </strong>{" "}
                      In compliance with SEC Rule 17a-4 and FINRA 4511 WORM retention policies, past execution snapshots remain in the cold audit archive.
                    </div>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-error shrink-0 mt-1.5"></span>
                    <div>
                      <strong className="font-semibold text-on-surface">
                        Shared Team Links Revoked:
                      </strong>{" "}
                      All {deleteTarget.memberCount} team members with access will lose this report view immediately.
                    </div>
                  </li>
                </ul>
              </div>

              <div className="pt-1">
                <label
                  className="block text-xs font-semibold text-on-surface-variant mb-1.5"
                  htmlFor="confirm-input"
                >
                  Type{" "}
                  <span className="font-mono font-bold text-error bg-error-container/40 px-1.5 py-0.5 rounded">
                    DELETE
                  </span>{" "}
                  to confirm desk-wide removal:
                </label>
                <div className="relative">
                  <input
                    autoComplete="off"
                    value={confirmDeleteText}
                    onChange={(e) => setConfirmDeleteText(e.target.value)}
                    className="w-full h-10 px-3.5 pe-20 rounded-xl bg-surface-container text-sm font-mono text-on-surface placeholder:text-outline/60 focus:outline-none focus:ring-2 focus:ring-error transition-all"
                    id="confirm-input"
                    placeholder="DELETE"
                    type="text"
                  />
                  <span
                    className={`absolute right-3 top-2.5 text-[11px] font-semibold uppercase tracking-wider ${
                      confirmDeleteText.trim() === "DELETE" ? "text-primary" : "text-outline"
                    }`}
                    id="input-status"
                  >
                    {confirmDeleteText.trim() === "DELETE" ? "Verified" : "Required"}
                  </span>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-2">
                <button
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-on-surface font-semibold text-xs tracking-wide transition-colors flex items-center justify-center gap-1.5"
                  id="cancel-btn"
                  type="button"
                  onClick={() => {
                    setSo0(false);
                    setDeleteTarget(null);
                  }}
                >
                  Cancel &amp; Keep Report
                </button>
                <button
                  className={`w-full sm:w-auto px-5 py-2.5 rounded-xl bg-error text-destructive-foreground font-semibold text-xs tracking-wide shadow-sm transition-all duration-150 flex items-center justify-center gap-2 ${
                    confirmDeleteText.trim() === "DELETE"
                      ? "hover:bg-on-error-container active:scale-[0.98] cursor-pointer"
                      : "opacity-50 cursor-not-allowed"
                  }`}
                  disabled={confirmDeleteText.trim() !== "DELETE"}
                  id="delete-btn"
                  type="button"
                  onClick={handleConfirmDelete}
                >
                  <PortalIcon name="delete" className="text-[18px]" />
                  <span>Confirm &amp; Delete Report</span>
                </button>
              </div>
            </div>
            <div className="px-6 py-2.5 bg-surface-container flex items-center justify-between text-[11px] text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span>
                  Audit Log Event: <code className="font-mono text-[10px]">REP_CFG_PURGE_INTENT</code>
                </span>
              </div>
              <span className="font-mono text-[10px]">ID: {deleteTarget.hashId}</span>
            </div>
          </div>
        </div>
      )}

      {/* so1: Report Builder & Analytics Composer Drawer */}
      {so1 && (
        <div className="fixed inset-0 z-50 flex justify-end bg-inverse-surface/40 backdrop-blur-[2px]">
          <aside
            className="h-full w-full max-w-[820px] bg-surface-container-lowest shadow-2xl flex flex-col overflow-hidden"
            id="report-builder-drawer"
          >
            {/* Drawer Header */}
            <div className="p-6 bg-surface-container-low shrink-0 relative">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-outline font-label">
                    Report Builder &amp; Analytics Composer // Custom View Configuration
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary-container text-primary-foreground-container tracking-wide">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                    {editingReportId ? "EDIT // SPECIFICATION" : "DRAFT // NEW SPECIFICATION"}
                  </span>
                </div>
                <button
                  type="button"
                  className="w-8 h-8 rounded-lg bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant transition-colors"
                  id="close-drawer-btn"
                  title="Close Drawer"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div>
                <h2 className="font-headline font-bold text-2xl text-on-surface tracking-tight">
                  Report Builder — Custom Analytics View
                </h2>
                <p className="text-xs text-on-surface-variant mt-1 max-w-xl leading-relaxed">
                  Assemble modular desk KPIs, multidimensional exposure filters, custom visualization charts, and automated distribution cron schedules.
                </p>
              </div>
              <div className="mt-4 p-3 rounded-lg bg-surface-container flex items-center justify-between shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                    <PortalIcon name="insights" className="text-[18px]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-on-surface" id="dyn-report-name">
                        {draftTitle || "Untitled Report"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider ${categoryBadgeClass(
                          draftCategory
                        )}`}
                      >
                        {draftCategory}
                      </span>
                    </div>
                    <span className="text-[11px] text-outline flex items-center gap-1.5 mt-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                      Distribution:{" "}
                      <span className="font-semibold text-on-surface-variant">
                        {draftScheduleEnabled ? draftCadence : "Manual Trigger Only"}
                      </span>{" "}
                      ({draftFormats.join(" + ") || "PDF"})
                    </span>
                  </div>
                </div>
                <div className="hidden sm:flex items-center gap-4 text-end">
                  <div className="text-end">
                    <span className="text-[10px] text-outline uppercase font-bold tracking-wider block">
                      Estimated Latency
                    </span>
                    <span className="text-xs font-bold text-primary font-headline">
                      {110 + draftKpis.length * 6}ms / Query
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive 6-Stage Stepper */}
            <div className="px-6 py-3.5 bg-surface-container shrink-0 overflow-x-auto shadow-sm">
              <div className="flex items-center justify-between min-w-[680px]">
                {stageItems.map((st, idx) => {
                  const completed = st.num < activeStage;
                  const active = st.num === activeStage;
                  return (
                    <React.Fragment key={st.num}>
                      {idx > 0 && (
                        <div
                          className={`w-6 h-0.5 ${
                            completed || active ? "bg-primary" : "bg-surface-variant"
                          }`}
                        ></div>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveStage(st.num)}
                        className={`flex items-center gap-2 text-left transition-opacity ${
                          !completed && !active ? "opacity-65 hover:opacity-100" : ""
                        }`}
                      >
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                            completed || active
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "bg-surface-variant text-on-surface-variant"
                          }`}
                        >
                          {completed ? <PortalIcon name="check" className="text-[14px]" /> : st.num}
                        </div>
                        <div className="flex flex-col">
                          <span
                            className={`text-[11px] ${
                              active
                                ? "font-extrabold text-primary"
                                : "font-bold text-on-surface"
                            }`}
                          >
                            {st.label}
                          </span>
                          <span
                            className={`text-[9px] font-semibold ${
                              active
                                ? "text-primary/80 uppercase tracking-wider"
                                : completed
                                ? "text-primary"
                                : "text-outline"
                            }`}
                          >
                            {active ? "Active Stage" : completed ? "Completed" : "Pending"}
                          </span>
                        </div>
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Builder Sections */}
            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6 bg-surface">
              {/* Stage 1 */}
              <section
                className={`p-6 rounded-xl bg-surface-container-low shadow-sm space-y-4 ${
                  activeStage === 1 ? "ring-1 ring-primary/30" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-primary-container/40 text-primary flex items-center justify-center text-[12px] font-bold">
                      1
                    </span>
                    <h4 className="font-headline font-bold text-base text-on-surface">
                      Source &amp; Identification Scope
                    </h4>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-outline">
                    Base Specifications
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5 uppercase tracking-wider">
                      Source Telemetry View
                    </label>
                    <div className="relative">
                      <select
                        value={draftSource}
                        onChange={(e) => setDraftSource(e.target.value)}
                        className="w-full h-10 px-3 pe-8 rounded-lg bg-surface-container text-xs font-semibold text-on-surface appearance-none focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                      >
                        <option value="Analytics Overview">Analytics Overview</option>
                        <option value="Trader Analytics">Trader Analytics</option>
                        <option value="Performance Analytics">Performance Analytics</option>
                        <option value="Payouts Dashboard">Payouts Dashboard</option>
                        <option value="Positions Blotter">Positions Blotter</option>
                        <option value="Bridge Sync Log">Bridge Sync Log</option>
                        <option value="Risk Analytics">Risk Analytics</option>
                      </select>
                      <PortalIcon
                        name="expand_more"
                        className="absolute end-2.5 top-2.5 text-outline pointer-events-none text-[18px]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5 uppercase tracking-wider">
                      Report Category
                    </label>
                    <div className="relative">
                      <select
                        value={draftCategory}
                        onChange={(e) => setDraftCategory(e.target.value as ReportCategory)}
                        className="w-full h-10 px-3 pe-8 rounded-lg bg-surface-container text-xs font-semibold text-on-surface appearance-none focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                      >
                        <option value="Executive">Executive</option>
                        <option value="Compliance">Compliance</option>
                        <option value="Operational">Operational</option>
                        <option value="Risk">Risk</option>
                        <option value="Custom">Custom</option>
                      </select>
                      <PortalIcon
                        name="expand_more"
                        className="absolute end-2.5 top-2.5 text-outline pointer-events-none text-[18px]"
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant mb-1.5 uppercase tracking-wider">
                    Report Title Specification
                  </label>
                  <input
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                    id="report-name-input"
                    type="text"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant mb-1.5 uppercase tracking-wider">
                    Executive Synopsis / Description
                  </label>
                  <textarea
                    value={draftSynopsis}
                    onChange={(e) => setDraftSynopsis(e.target.value)}
                    className="w-full p-3 rounded-lg bg-surface-container text-xs text-on-surface leading-relaxed focus:outline-none focus:ring-1 focus:ring-primary shadow-sm resize-none"
                    rows={2}
                  />
                </div>
              </section>

              {/* Stage 2 */}
              <section
                className={`p-6 rounded-xl bg-surface-container-low shadow-sm space-y-4 ${
                  activeStage === 2 ? "ring-1 ring-primary/30" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-primary-container/40 text-primary flex items-center justify-center text-[12px] font-bold">
                      2
                    </span>
                    <h4 className="font-headline font-bold text-base text-on-surface">
                      Dimensional Filters &amp; Segment Boundaries
                    </h4>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-container-high text-on-surface-variant">
                    {draftDimensions.length} Active Constraints
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5 uppercase tracking-wider">
                      Evaluation Temporal Range
                    </label>
                    <select
                      value={draftTemporalRange}
                      onChange={(e) => setDraftTemporalRange(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option>Rolling 30 Days (Trailing Period)</option>
                      <option>Rolling 24 Hours</option>
                      <option>Rolling 7 Days</option>
                      <option>Rolling 90 Days</option>
                      <option>Monthly Cohort Window</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5 uppercase tracking-wider">
                      Desk Base Currency
                    </label>
                    <select
                      value={draftCurrency}
                      onChange={(e) => setDraftCurrency(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option>USD ($) — Interbank Settlement</option>
                      <option>EUR (€) — SEPA Institutional</option>
                      <option>GBP (£) — LD4 Clearing</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant mb-2 uppercase tracking-wider">
                    Filtered Data Dimensions
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {draftDimensions.map((dim) => (
                      <div
                        key={dim.id}
                        className="px-3 py-1.5 rounded-lg bg-surface-container flex items-center gap-2 text-xs font-semibold text-on-surface shadow-xs"
                      >
                        <span className="text-outline">{dim.key}:</span>
                        <span className="text-primary font-bold">{dim.value}</span>
                        <button
                          type="button"
                          aria-label={`Remove dimension ${dim.key}`}
                          onClick={() =>
                            setDraftDimensions((prev) => prev.filter((d) => d.id !== dim.id))
                          }
                          className="hover:text-error transition-colors"
                        >
                          <PortalIcon name="close" className="text-[14px]" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAddingDimension((prev) => !prev)}
                      className="px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-variant text-primary text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <PortalIcon name="add" className="text-[14px]" />
                      Add Dimension Filter
                    </button>
                  </div>

                  {addingDimension && (
                    <div className="mt-3 p-3 rounded-lg bg-surface-container flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={newDimKey}
                        onChange={(e) => setNewDimKey(e.target.value)}
                        placeholder="Dimension (e.g. Region)"
                        className="h-9 px-3 rounded-lg bg-surface-container-lowest text-xs text-on-surface focus:outline-none"
                      />
                      <input
                        type="text"
                        value={newDimValue}
                        onChange={(e) => setNewDimValue(e.target.value)}
                        placeholder="Value (e.g. EMEA + APAC)"
                        className="h-9 px-3 rounded-lg bg-surface-container-lowest text-xs text-on-surface flex-1 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={addDimension}
                        className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Stage 3 */}
              <section
                className={`p-6 rounded-xl bg-surface-container-low shadow-sm space-y-5 ${
                  activeStage === 3 ? "ring-1 ring-primary/30" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-primary text-primary-foreground flex items-center justify-center text-[12px] font-bold">
                      3
                    </span>
                    <div>
                      <h4 className="font-headline font-bold text-base text-on-surface">
                        Desk Metric &amp; KPI Matrix Selection
                      </h4>
                      <p className="text-[11px] text-on-surface-variant">
                        Check items to include in primary telemetry strip, tabular aggregates, and PDF report cards.
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-primary" id="kpi-count-badge">
                    {draftKpis.length} Selected
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {KPI_GROUPS.map((grp) => {
                    const selectedInGroup = grp.items.filter((i) =>
                      draftKpis.includes(i.id)
                    ).length;
                    return (
                      <div key={grp.group} className="p-4 rounded-xl bg-surface-container space-y-3">
                        <div className="flex items-center justify-between pb-1">
                          <span
                            className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${grp.accent}`}
                          >
                            <PortalIcon name={grp.icon} className="text-[16px]" />
                            {grp.group}
                          </span>
                          <span className="text-[10px] text-outline font-semibold">
                            {selectedInGroup}/{grp.items.length}
                          </span>
                        </div>
                        <div className="space-y-2.5">
                          {grp.items.map((item) => {
                            const checked = draftKpis.includes(item.id);
                            return (
                              <label
                                key={item.id}
                                className={`flex items-start gap-2.5 cursor-pointer transition-opacity ${
                                  checked ? "opacity-100" : "opacity-75 hover:opacity-100"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleKpi(item.id)}
                                  className="mt-0.5 rounded bg-surface text-primary focus:ring-primary w-4 h-4 cursor-pointer accent-primary"
                                />
                                <div>
                                  <span
                                    className={`text-xs block ${
                                      checked
                                        ? "font-bold text-on-surface"
                                        : "font-medium text-on-surface"
                                    }`}
                                  >
                                    {item.label}
                                  </span>
                                  <span className="text-[10px] text-on-surface-variant">
                                    {item.sub}
                                  </span>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Live Synthesis Preview */}
              <div className="p-5 rounded-xl bg-surface-container border border-primary/20 space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="preview" className="text-primary text-[18px]" />
                    <span className="text-xs font-bold text-on-surface uppercase tracking-wider">
                      Live Synthesis Preview
                    </span>
                  </div>
                  <span className="text-[10px] text-outline font-semibold">
                    {draftCurrency.split(" ")[0]} • {draftKpis.length} KPIs • {draftViz.length} Charts
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="p-3 rounded-lg bg-surface-container-lowest shadow-xs">
                    <span className="text-[10px] font-bold text-outline uppercase tracking-wider block">
                      Net Desk P&amp;L
                    </span>
                    <span className="text-base font-bold text-primary font-headline mt-0.5 block">
                      +$418,920.40
                    </span>
                    <span className="text-[10px] text-primary flex items-center font-bold mt-0.5">
                      <PortalIcon name="arrow_upward" className="text-[12px]" /> +14.2% vs 30d avg
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest shadow-xs">
                    <span className="text-[10px] font-bold text-outline uppercase tracking-wider block">
                      Win Ratio
                    </span>
                    <span className="text-base font-bold text-on-surface font-headline mt-0.5 block">
                      64.2%
                    </span>
                    <span className="text-[10px] text-on-surface-variant block mt-0.5">
                      14,280 Trades
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest shadow-xs">
                    <span className="text-[10px] font-bold text-outline uppercase tracking-wider block">
                      Peak Drawdown
                    </span>
                    <span className="text-base font-bold text-error font-headline mt-0.5 block">
                      3.18%
                    </span>
                    <span className="text-[10px] text-on-surface-variant block mt-0.5">
                      Within 5% Target
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest shadow-xs">
                    <span className="text-[10px] font-bold text-outline uppercase tracking-wider block">
                      Volume Cleared
                    </span>
                    <span className="text-base font-bold text-on-surface font-headline mt-0.5 block">
                      8,940.5 Lots
                    </span>
                    <span className="text-[10px] text-on-surface-variant block mt-0.5">
                      218 Accounts
                    </span>
                  </div>
                </div>
              </div>

              {/* Stage 4 */}
              <section
                className={`p-6 rounded-xl bg-surface-container-low shadow-sm space-y-4 ${
                  activeStage === 4 ? "ring-1 ring-primary/30" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-surface-variant text-on-surface-variant flex items-center justify-center text-[12px] font-bold">
                      4
                    </span>
                    <h4 className="font-headline font-bold text-base text-on-surface">
                      Visualization Charts &amp; Layout Grid
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddingViz((prev) => !prev)}
                    className="text-xs font-bold text-primary flex items-center gap-1 hover:underline"
                  >
                    <PortalIcon name="add_chart" className="text-[16px]" />
                    Add Visualization
                  </button>
                </div>

                {addingViz && (
                  <div className="p-3 rounded-lg bg-surface-container flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      value={newVizTitle}
                      onChange={(e) => setNewVizTitle(e.target.value)}
                      placeholder="Chart title (e.g. Regional Churn Heatmap)"
                      className="h-9 px-3 rounded-lg bg-surface-container-lowest text-xs text-on-surface flex-1 focus:outline-none"
                    />
                    <select
                      value={newVizSpan}
                      onChange={(e) => setNewVizSpan(e.target.value)}
                      className="h-9 px-3 rounded-lg bg-surface-container-lowest text-xs text-on-surface focus:outline-none"
                    >
                      <option>Full Width (12-Col)</option>
                      <option>Half Width (6-Col)</option>
                    </select>
                    <button
                      type="button"
                      onClick={addVisualization}
                      className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
                    >
                      Insert Chart
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  {draftViz.map((viz, idx) => (
                    <div
                      key={viz.id}
                      className="p-3 rounded-lg bg-surface-container flex items-center justify-between shadow-xs hover:bg-surface-container-high transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <PortalIcon name="drag_indicator" className="text-outline text-[18px]" />
                        <span className="w-7 h-7 rounded-md bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                          {idx + 1}
                        </span>
                        <div>
                          <span className="text-xs font-bold text-on-surface block">
                            {viz.title}
                          </span>
                          <span className="text-[10px] text-on-surface-variant">
                            {viz.subtitle}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-container-lowest text-on-surface-variant">
                          {viz.span}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove visualization ${viz.title}`}
                          onClick={() =>
                            setDraftViz((prev) => prev.filter((item) => item.id !== viz.id))
                          }
                          className="w-7 h-7 rounded flex items-center justify-center text-outline hover:text-error transition-colors"
                        >
                          <PortalIcon name="delete" className="text-[16px]" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Stage 5 */}
              <section
                className={`p-6 rounded-xl bg-surface-container-low shadow-sm space-y-4 ${
                  activeStage === 5 ? "ring-1 ring-primary/30" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-surface-variant text-on-surface-variant flex items-center justify-center text-[12px] font-bold">
                      5
                    </span>
                    <h4 className="font-headline font-bold text-base text-on-surface">
                      Automated Cron Delivery &amp; Webhook Dispatch
                    </h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-on-surface">Schedule Enabled</span>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        checked={draftScheduleEnabled}
                        onChange={(e) => setDraftScheduleEnabled(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-10 h-5 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5 uppercase tracking-wider">
                      Recurrence Cadence
                    </label>
                    <select
                      value={draftCadence}
                      onChange={(e) => setDraftCadence(e.target.value)}
                      disabled={!draftScheduleEnabled}
                      className="w-full h-10 px-3 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
                    >
                      <option>Daily at 06:00 UTC (Tokyo/London Handover)</option>
                      <option>Hourly Surveillance Sweep (:00 UTC)</option>
                      <option>Weekly on Monday (08:00 UTC)</option>
                      <option>End of Month Liquidity Wrap (23:59 UTC)</option>
                      <option>Custom Cron Expression (* 6 * * 1-5)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5 uppercase tracking-wider">
                      Output Artifact Format
                    </label>
                    <div className="flex items-center gap-2">
                      {["PDF (Branded)", "Raw Parquet", "CSV Snapshot"].map((fmt) => (
                        <label
                          key={fmt}
                          className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface cursor-pointer flex-1"
                        >
                          <input
                            type="checkbox"
                            checked={draftFormats.includes(fmt)}
                            onChange={() => toggleFormat(fmt)}
                            className="rounded accent-primary"
                          />
                          <span className="truncate">{fmt}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-on-surface-variant mb-1.5 uppercase tracking-wider">
                    Automated Dispatch Recipients
                  </label>
                  <div className="p-3 rounded-lg bg-surface-container space-y-2.5">
                    <div className="flex flex-wrap gap-2">
                      {draftRecipients.map((email) => (
                        <span
                          key={email}
                          className="px-2.5 py-1 rounded-md bg-surface-container-lowest text-xs font-semibold text-on-surface flex items-center gap-1.5"
                        >
                          <PortalIcon name="mail" className="text-[14px] text-primary" />
                          {email}
                          <button
                            type="button"
                            aria-label={`Remove recipient ${email}`}
                            onClick={() =>
                              setDraftRecipients((prev) => prev.filter((item) => item !== email))
                            }
                            className="hover:text-error"
                          >
                            <PortalIcon name="close" className="text-[12px]" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="email"
                        value={newRecipient}
                        onChange={(e) => setNewRecipient(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addRecipient();
                          }
                        }}
                        placeholder="Add recipient email (e.g. ops@terradx.de)..."
                        className="h-8 px-3 rounded-lg bg-surface-container-lowest text-xs text-on-surface flex-1 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={addRecipient}
                        className="h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Stage 6 */}
              <section
                className={`p-6 rounded-xl bg-surface-container-low shadow-sm space-y-4 ${
                  activeStage === 6 ? "ring-1 ring-primary/30" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-surface-variant text-on-surface-variant flex items-center justify-center text-[12px] font-bold">
                      6
                    </span>
                    <h4 className="font-headline font-bold text-base text-on-surface">
                      Sharing Permissions &amp; Data Governance
                    </h4>
                  </div>
                  <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-primary-container text-primary-foreground-container">
                    {draftTeamAccess === "Revoke Access"
                      ? "Private Workspace"
                      : `Team Shared (${draftRecipients.length + 11} Members)`}
                  </span>
                </div>
                <div className="space-y-2.5">
                  <div className="p-3 rounded-lg bg-surface-container flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-bold text-xs">
                        MV
                      </div>
                      <div>
                        <span className="text-xs font-bold text-on-surface block">
                          Marcus Vance (You)
                        </span>
                        <span className="text-[10px] text-on-surface-variant">
                          Chief Risk Officer • Owner
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-primary">Full Administrator</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-surface-variant flex items-center justify-center text-on-surface-variant font-bold text-xs">
                        RO
                      </div>
                      <div>
                        <span className="text-xs font-bold text-on-surface block">
                          Risk Operations Core Team
                        </span>
                        <span className="text-[10px] text-on-surface-variant">
                          12 Internal Desk Analysts
                        </span>
                      </div>
                    </div>
                    <select
                      value={draftTeamAccess}
                      onChange={(e) => setDraftTeamAccess(e.target.value as AccessPermission)}
                      className="h-8 px-2 rounded bg-surface-container-lowest text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
                    >
                      <option value="Can View & Export">Can View &amp; Export</option>
                      <option value="Can Edit Metrics">Can Edit Metrics</option>
                      <option value="Revoke Access">Revoke Access</option>
                    </select>
                  </div>
                </div>
              </section>
            </div>

            {/* Builder Footer */}
            <div className="p-5 bg-surface-container-low shadow-2xl shrink-0 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface transition-colors"
                  id="cancel-builder-btn"
                  onClick={() => setSo1(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveBuilder(false)}
                  className="px-4 py-2.5 rounded-lg bg-secondary-container hover:bg-secondary-fixed text-xs font-bold text-on-secondary-container transition-colors flex items-center gap-1.5"
                >
                  <PortalIcon name="bookmark_border" className="text-[16px]" />
                  Save as Draft
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={activeStage <= 1}
                  onClick={() => setActiveStage((s) => Math.max(1, s - 1))}
                  className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high disabled:opacity-40 text-xs font-bold text-on-surface flex items-center gap-1 transition-colors"
                >
                  <PortalIcon name="arrow_back" className="text-[16px]" />
                  Previous Step
                </button>
                {activeStage < 6 && (
                  <button
                    type="button"
                    onClick={() => setActiveStage((s) => Math.min(6, s + 1))}
                    className="px-4 py-2.5 rounded-lg bg-surface-container-high hover:bg-surface-variant text-xs font-bold text-on-surface flex items-center gap-1 transition-colors"
                  >
                    Next Step
                    <PortalIcon name="arrow_forward" className="text-[16px]" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSaveBuilder(true)}
                  className="px-6 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-xs font-bold text-primary-foreground shadow-lg flex items-center gap-2 transition-all active:scale-95"
                >
                  <span>Save &amp; Run Now</span>
                  <PortalIcon name="bolt" className="text-[16px]" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Share Snapshot Modal */}
      {shareTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PortalIcon name="share" className="text-primary text-[20px]" />
                <h3 className="font-headline font-bold text-lg text-on-surface">
                  Share Snapshot Configuration
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShareTarget(null)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-outline"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Grant internal desk members read/export access to{" "}
              <strong className="text-on-surface">{shareTarget.title}</strong> or copy its SEC 17a-4 permalink.
            </p>
            <div className="p-3 rounded-xl bg-surface-container flex items-center justify-between gap-2 text-xs font-mono text-on-surface">
              <span className="truncate">
                https://ops.terradx.internal/reports/{shareTarget.id}?hash={shareTarget.hashId}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                    navigator.clipboard
                      .writeText(
                        `https://ops.terradx.internal/reports/${shareTarget.id}?hash=${shareTarget.hashId}`
                      )
                      .catch(() => {});
                  }
                  recordAudit({
                    action: "copy_report_permalink",
                    entity: "SavedReport",
                    entityId: shareTarget.id,
                    summary: `Copied encrypted permalink for "${shareTarget.title}"`,
                    module: "analytics",
                  });
                  toast({
                    title: "Snapshot Link Copied",
                    description: "WORM permalink copied to clipboard.",
                    variant: "success",
                  });
                }}
                className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground font-sans font-bold shrink-0"
              >
                Copy Link
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="email"
                value={shareEmailInput}
                onChange={(e) => setShareEmailInput(e.target.value)}
                placeholder="Invite analyst email..."
                className="h-10 px-3 rounded-xl bg-surface-container text-xs text-on-surface flex-1 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const email = shareEmailInput.trim();
                  if (!email.includes("@")) return;
                  setReports((prev) =>
                    prev.map((r) =>
                      r.id === shareTarget.id
                        ? {
                            ...r,
                            memberCount: r.memberCount + 1,
                            sharedWithMe: true,
                            isPrivate: false,
                            recipients: r.recipients.includes(email)
                              ? r.recipients
                              : [...r.recipients, email],
                          }
                        : r
                    )
                  );
                  recordAudit({
                    action: "share_saved_report",
                    entity: "SavedReport",
                    entityId: shareTarget.id,
                    summary: `Shared report "${shareTarget.title}" with ${email}`,
                    module: "analytics",
                  });
                  toast({
                    title: "Access Granted",
                    description: `${email} added to "${shareTarget.title}".`,
                    variant: "success",
                  });
                  setShareTarget(null);
                }}
                className="h-10 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
              >
                Invite
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Run Result Preview Modal */}
      {resultModalRun && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                  WORM Snapshot Verified • {resultModalRun.timestampUtc}
                </span>
                <h3 className="font-headline font-bold text-xl text-on-surface mt-0.5">
                  {resultModalRun.reportName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResultModalRun(null)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-outline"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-surface-container">
                <span className="text-outline block">Snapshot Output</span>
                <strong className="text-on-surface text-sm">{resultModalRun.resultSummary}</strong>
              </div>
              <div className="p-3 rounded-xl bg-surface-container">
                <span className="text-outline block">OLAP Duration</span>
                <strong className="text-on-surface text-sm font-mono">
                  {resultModalRun.duration}
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-surface-container">
                <span className="text-outline block">Source Module</span>
                <strong className="text-on-surface text-sm">{resultModalRun.sourceView}</strong>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-container font-mono text-[11px] text-on-surface-variant">
              WORM Integrity Hash: {resultModalRun.hash}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResultModalRun(null)}
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = sourceToViewId(resultModalRun.sourceView);
                  setResultModalRun(null);
                  navigate(target);
                }}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
              >
                Open Live {resultModalRun.sourceView} ↗
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Execution Logs Modal */}
      {logModalRun && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm">
          <div className="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-headline font-bold text-lg text-on-surface">
                  Execution Trace &amp; OLAP Logs
                </h3>
                <p className="text-xs text-muted-foreground">
                  {logModalRun.reportName} ({logModalRun.timestampUtc})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogModalRun(null)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-outline"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="p-4 rounded-xl bg-surface-container font-mono text-[11px] text-on-surface space-y-1.5 max-h-64 overflow-y-auto">
              {logModalRun.logLines.map((line, i) => (
                <div
                  key={i}
                  className={line.includes("ERROR") ? "text-error font-bold" : ""}
                >
                  {line}
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogModalRun(null)}
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-bold text-on-surface"
              >
                Close
              </button>
              {logModalRun.status === "Failed" && (
                <button
                  type="button"
                  onClick={() => {
                    executeReportRun(logModalRun.reportName, logModalRun.sourceView);
                    setLogModalRun(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
                >
                  Retry Execution Now ⚡
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
