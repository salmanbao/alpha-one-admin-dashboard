"use client";

import * as React from "react";
import { MsIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { useToast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type SegmentSource = "Trading" | "CRM" | "KYC" | "Custom";
type SegmentStatus = "Active" | "Archived";

interface SegmentPredicate {
  id: string;
  field: string;
  op: string;
  value: string;
  combinator: "AND" | "OR";
}

interface AudienceSegment {
  id: string;
  name: string;
  description: string;
  source: SegmentSource;
  recipients: number;
  lastUpdated: string;
  updatedOrder: number;
  syncedTo: string[];
  status: SegmentStatus;
  campaignUsage: number;
  cadence: string;
  predicates: SegmentPredicate[];
}

const INITIAL_SEGMENTS: AudienceSegment[] = [
  {
    id: "#SEG-2025-01",
    name: "Funded Scalpers — Tier 1 & 2",
    description: "Traders with funded $100k-$200k accounts, Win Rate > 65%, active in past 7d",
    source: "Trading",
    recipients: 14250,
    lastUpdated: "12m ago",
    updatedOrder: 2,
    syncedTo: ["Google Ads", "Meta", "Klaviyo"],
    status: "Active",
    campaignUsage: 9,
    cadence: "Dynamic Stream (Continuous)",
    predicates: [
      { id: "p1", field: "Funded Tier", op: "in", value: "$100k Pro, $200k Elite", combinator: "AND" },
      { id: "p2", field: "Avg Win Rate", op: "≥", value: "60%", combinator: "AND" },
      { id: "p3", field: "Last Trade Executed", op: "≤", value: "7 days ago", combinator: "AND" },
      { id: "p4", field: "KYC Status", op: "=", value: "Approved", combinator: "AND" },
    ],
  },
  {
    id: "#SEG-2025-04",
    name: "High-Equity Dormant VIPs",
    description: "Equity > $50k, no open positions in > 14 days, KYC Level 2 verified",
    source: "Trading",
    recipients: 2840,
    lastUpdated: "1h ago",
    updatedOrder: 3,
    syncedTo: ["Klaviyo", "Google Ads"],
    status: "Active",
    campaignUsage: 6,
    cadence: "Daily Snapshot (00:00 UTC)",
    predicates: [
      { id: "p1", field: "Account Equity", op: ">", value: "$50,000", combinator: "AND" },
      { id: "p2", field: "Idle Days", op: ">", value: "14 days", combinator: "AND" },
    ],
  },
  {
    id: "#SEG-2025-07",
    name: "Phase 1 Passed — Awaiting Phase 2",
    description: "Completed Evaluation Alpha criteria, Phase 2 purchase not yet initiated within 48h",
    source: "CRM",
    recipients: 5620,
    lastUpdated: "3h ago",
    updatedOrder: 4,
    syncedTo: ["Klaviyo", "Meta"],
    status: "Active",
    campaignUsage: 11,
    cadence: "Dynamic Stream (Continuous)",
    predicates: [
      { id: "p1", field: "Challenge Phase", op: "=", value: "Phase 1 Passed", combinator: "AND" },
      { id: "p2", field: "Hours Since Pass", op: ">", value: "48h", combinator: "AND" },
    ],
  },
  {
    id: "#SEG-2025-11",
    name: "Lookalike Seed: Top 5% P&L Earners",
    description: "Traders with realized payouts > $15,000 and Sharpe Ratio > 2.1",
    source: "Trading",
    recipients: 1180,
    lastUpdated: "Yesterday",
    updatedOrder: 5,
    syncedTo: ["Google Ads", "Meta", "TikTok"],
    status: "Active",
    campaignUsage: 14,
    cadence: "Daily Snapshot (00:00 UTC)",
    predicates: [
      { id: "p1", field: "Realized Payouts", op: ">", value: "$15,000", combinator: "AND" },
      { id: "p2", field: "Sharpe Ratio", op: ">", value: "2.1", combinator: "AND" },
    ],
  },
  {
    id: "#SEG-2025-15",
    name: "KYC Approved — Zero Deposit",
    description: "Sumsub identity verified, zero challenge purchases logged on MT5 bridge",
    source: "KYC",
    recipients: 28400,
    lastUpdated: "2 days ago",
    updatedOrder: 6,
    syncedTo: ["Klaviyo"],
    status: "Active",
    campaignUsage: 8,
    cadence: "Dynamic Stream (Continuous)",
    predicates: [
      { id: "p1", field: "KYC Provider Status", op: "=", value: "Sumsub Verified", combinator: "AND" },
      { id: "p2", field: "Challenge Orders", op: "=", value: "0", combinator: "AND" },
    ],
  },
  {
    id: "#SEG-2025-19",
    name: "Weekend Scalper Retargeting Pool",
    description: "Traders who closed Friday positions with profit on Crypto/Forex pairs",
    source: "Trading",
    recipients: 9750,
    lastUpdated: "3 days ago",
    updatedOrder: 7,
    syncedTo: ["Meta", "Google Ads"],
    status: "Active",
    campaignUsage: 5,
    cadence: "Daily Snapshot (00:00 UTC)",
    predicates: [
      { id: "p1", field: "Asset Class", op: "in", value: "Crypto, Forex", combinator: "AND" },
      { id: "p2", field: "Friday Session PnL", op: ">", value: "$0", combinator: "AND" },
    ],
  },
  {
    id: "#SEG-2025-22",
    name: "High-Risk Drawdown Warning List",
    description: "Floating drawdown between 3.5% and 4.8% (approaching 5% hard breach threshold)",
    source: "Trading",
    recipients: 840,
    lastUpdated: "5 mins ago",
    updatedOrder: 1,
    syncedTo: ["Klaviyo"],
    status: "Active",
    campaignUsage: 4,
    cadence: "Dynamic Stream (Continuous)",
    predicates: [
      { id: "p1", field: "Floating Drawdown", op: "between", value: "3.5% - 4.8%", combinator: "AND" },
    ],
  },
];

const DESTINATIONS = [
  { id: "Google Ads", label: "Google Ads Customer Match", sub: "Syncs SHA-256 hashed emails" },
  { id: "Meta", label: "Meta Custom Audiences", sub: "Graph API v19.0 direct push" },
  { id: "Klaviyo", label: "Klaviyo Email Flows", sub: "Trigger: 'High Win-rate Scalpers'" },
  { id: "TikTok", label: "TikTok Ads Audience", sub: "Programmatic pixel & hashed match" },
  { id: "LinkedIn", label: "LinkedIn Marketing API", sub: "Targeting B2B institutional traders" },
];

const DEFAULT_PREDICATES: SegmentPredicate[] = [
  { id: "p1", field: "Funded Tier", op: "in", value: "$100k Pro, $200k Elite", combinator: "AND" },
  { id: "p2", field: "Avg Win Rate", op: "≥", value: "60%", combinator: "AND" },
  { id: "p3", field: "Last Trade Executed", op: "≤", value: "7 days ago", combinator: "AND" },
  { id: "p4", field: "KYC Status", op: "=", value: "Approved", combinator: "AND" },
];

export function MarketingAudienceBuilderStitchPage() {
  const { navigate } = usePlatform();
  const { toast } = useToast();

  const [segments, setSegments] = React.useState<AudienceSegment[]>(INITIAL_SEGMENTS);
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  // Filter & Pagination State
  const [sourceFilter, setSourceFilter] = React.useState<string>("all");
  const [minSizeInput, setMinSizeInput] = React.useState<string>("500");
  const [maxSizeInput, setMaxSizeInput] = React.useState<string>("100,000");
  const [sortBy, setSortBy] = React.useState<string>("updated");
  const [currentPage, setCurrentPage] = React.useState<number>(1);
  const pageSize = 5;

  // CSV Import Modal State (so0)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [importFileName, setImportFileName] = React.useState("vip_scalpers_q2_export.csv");
  const [importFileMeta, setImportFileMeta] = React.useState("1.4 MB · 18,420 rows detected");
  const [importRowCount, setImportRowCount] = React.useState(18420);
  const [hasHeaderRow, setHasHeaderRow] = React.useState(true);
  const [skipDuplicates, setSkipDuplicates] = React.useState(true);
  const [autoKycCheck, setAutoKycCheck] = React.useState(true);
  const [targetCohortMode, setTargetCohortMode] = React.useState<"new" | "append">("new");
  const [newImportSegmentName, setNewImportSegmentName] = React.useState("Imported — VIP Scalpers Q2");
  const [appendTargetId, setAppendTargetId] = React.useState<string>(INITIAL_SEGMENTS[0].id);

  // Segment Builder Drawer State (so1)
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [segName, setSegName] = React.useState("Funded Scalpers — Tier 1 & 2 High Velocity");
  const [segDesc, setSegDesc] = React.useState(
    "Traders with funded accounts over $100k actively trading gold/indices with >65% win rates"
  );
  const [segSource, setSegSource] = React.useState<SegmentSource>("Trading");
  const [segCadence, setSegCadence] = React.useState("Dynamic Stream (Continuous)");
  const [predicates, setPredicates] = React.useState<SegmentPredicate[]>(DEFAULT_PREDICATES);
  const [selectedDestinations, setSelectedDestinations] = React.useState<string[]>([
    "Google Ads",
    "Meta",
    "Klaviyo",
  ]);
  const [newRuleField, setNewRuleField] = React.useState("Sharpe Ratio");
  const [newRuleOp, setNewRuleOp] = React.useState("≥");
  const [newRuleValue, setNewRuleValue] = React.useState("1.8");
  const [showAddRuleRow, setShowAddRuleRow] = React.useState(false);

  const parseNum = (raw: string, fallback: number) => {
    const cleaned = Number(raw.replace(/[^0-9]/g, ""));
    return Number.isFinite(cleaned) && raw.trim() !== "" ? cleaned : fallback;
  };

  const filteredSegments = React.useMemo(() => {
    const minVal = parseNum(minSizeInput, 0);
    const maxVal = parseNum(maxSizeInput, Number.MAX_SAFE_INTEGER);
    const rows = segments.filter((seg) => {
      if (sourceFilter !== "all" && seg.source.toLowerCase() !== sourceFilter) return false;
      if (seg.recipients < minVal || seg.recipients > maxVal) return false;
      return true;
    });
    rows.sort((a, b) => {
      if (sortBy === "reach_desc") return b.recipients - a.recipients;
      if (sortBy === "reach_asc") return a.recipients - b.recipients;
      if (sortBy === "campaigns") return b.campaignUsage - a.campaignUsage;
      return a.updatedOrder - b.updatedOrder;
    });
    return rows;
  }, [segments, sourceFilter, minSizeInput, maxSizeInput, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredSegments.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedSegments = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredSegments.slice(start, start + pageSize);
  }, [filteredSegments, safePage]);

  const activeSegments = segments.filter((s) => s.status === "Active");
  const totalReach = segments.reduce((sum, s) => sum + s.recipients, 0);
  const syncedSegments = segments.filter((s) => s.syncedTo.length > 0).length;

  // Estimated audience count in builder drawer
  const estimatedAudience = React.useMemo(() => {
    const base = 42000;
    const orCount = predicates.filter((p) => p.combinator === "OR").length;
    const andCount = Math.max(0, predicates.length - orCount);
    const factor = Math.pow(0.76, andCount) * Math.pow(1.18, orCount);
    return Math.max(420, Math.round(base * factor));
  }, [predicates]);
  const estimatedShare = ((estimatedAudience / 148390) * 100).toFixed(1);

  const openNewBuilder = () => {
    setEditingId(null);
    setSegName("Funded Scalpers — Tier 1 & 2 High Velocity");
    setSegDesc("Traders with funded accounts over $100k actively trading gold/indices with >65% win rates");
    setSegSource("Trading");
    setSegCadence("Dynamic Stream (Continuous)");
    setPredicates(DEFAULT_PREDICATES);
    setSelectedDestinations(["Google Ads", "Meta", "Klaviyo"]);
    setShowAddRuleRow(false);
    setSo1(true);
  };

  const openEditBuilder = (seg: AudienceSegment) => {
    setEditingId(seg.id);
    setSegName(seg.name);
    setSegDesc(seg.description);
    setSegSource(seg.source);
    setSegCadence(seg.cadence);
    setPredicates(seg.predicates.length ? seg.predicates : DEFAULT_PREDICATES);
    setSelectedDestinations(seg.syncedTo);
    setShowAddRuleRow(false);
    setSo1(true);
  };

  const handleDuplicate = (seg: AudienceSegment) => {
    const nextNum = segments.length + 23;
    const copy: AudienceSegment = {
      ...seg,
      id: `#SEG-2025-${nextNum}`,
      name: `${seg.name} (Copy)`,
      lastUpdated: "Just now",
      updatedOrder: 0,
      status: "Active",
    };
    setSegments((prev) => [copy, ...prev]);
    recordAudit({
      action: "audience.segment_duplicated",
      entity: "AudienceSegment",
      entityId: copy.id,
      summary: `Duplicated segment ${seg.id} as ${copy.id}`,
      severity: "info",
    });
    toast({ title: "Segment duplicated", description: `${copy.name} (${copy.id}) created.` });
  };

  const handleToggleArchive = (seg: AudienceSegment) => {
    const nextStatus: SegmentStatus = seg.status === "Active" ? "Archived" : "Active";
    setSegments((prev) =>
      prev.map((item) =>
        item.id === seg.id ? { ...item, status: nextStatus, lastUpdated: "Just now", updatedOrder: 0 } : item
      )
    );
    recordAudit({
      action: nextStatus === "Archived" ? "audience.segment_archived" : "audience.segment_restored",
      entity: "AudienceSegment",
      entityId: seg.id,
      summary: `${nextStatus} audience segment "${seg.name}"`,
      severity: "info",
    });
    toast({
      title: nextStatus === "Archived" ? "Segment archived" : "Segment restored",
      description: `${seg.name} marked as ${nextStatus}.`,
    });
  };

  const handleResetFilters = () => {
    setSourceFilter("all");
    setMinSizeInput("500");
    setMaxSizeInput("100,000");
    setSortBy("updated");
    setCurrentPage(1);
    toast({ title: "Filters reset", description: "Showing all configured audience segments." });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredSegments.map((s) => ({
        id: s.id,
        name: s.name,
        source: s.source,
        recipients: s.recipients,
        syncedTo: s.syncedTo.join(" | "),
        status: s.status,
        lastUpdated: s.lastUpdated,
      })),
      [
        { key: "id", label: "Segment ID" },
        { key: "name", label: "Segment Name" },
        { key: "source", label: "Source" },
        { key: "recipients", label: "Recipients" },
        { key: "syncedTo", label: "Synced Destinations" },
        { key: "status", label: "Status" },
        { key: "lastUpdated", label: "Last Updated" },
      ],
      "audience-segments.csv"
    );
    recordAudit({
      action: "audience.segments_exported",
      entity: "AudienceSegment",
      summary: `Exported ${filteredSegments.length} audience segments to CSV`,
      severity: "info",
    });
    toast({ title: "CSV exported", description: `Downloaded ${filteredSegments.length} audience segments.` });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const kb = Math.max(12, Math.round(file.size / 1024));
    const estRows = Math.max(250, Math.round(kb * 14));
    setImportFileName(file.name);
    setImportRowCount(estRows);
    setImportFileMeta(`${(file.size / (1024 * 1024) || 0.2).toFixed(1)} MB · ${estRows.toLocaleString()} rows detected`);
    setNewImportSegmentName(`Imported — ${file.name.replace(/\.[^.]+$/, "")}`);
  };

  const handleProcessImport = () => {
    if (targetCohortMode === "new") {
      const nextNum = segments.length + 24;
      const created: AudienceSegment = {
        id: `#SEG-2025-${nextNum}`,
        name: newImportSegmentName.trim() || `Imported — ${importFileName}`,
        description: `CSV ingest (${importFileName}) · ${skipDuplicates ? "deduplicated" : "raw"} · ${autoKycCheck ? "Sumsub checked" : "unverified"}`,
        source: "Custom",
        recipients: importRowCount,
        lastUpdated: "Just now",
        updatedOrder: 0,
        syncedTo: ["Klaviyo", "Meta"],
        status: "Active",
        campaignUsage: 1,
        cadence: "Static Cohort Snapshot",
        predicates: [{ id: "p-csv", field: "CSV Source", op: "=", value: importFileName, combinator: "AND" }],
      };
      setSegments((prev) => [created, ...prev]);
      recordAudit({
        action: "audience.csv_imported",
        entity: "AudienceSegment",
        entityId: created.id,
        summary: `Imported ${importRowCount.toLocaleString()} records from ${importFileName} into ${created.id}`,
        severity: "info",
      });
      toast({
        title: "CSV cohort imported",
        description: `${created.name} created with ${importRowCount.toLocaleString()} SHA-256 hashed recipients.`,
      });
    } else {
      setSegments((prev) =>
        prev.map((s) =>
          s.id === appendTargetId
            ? { ...s, recipients: s.recipients + importRowCount, lastUpdated: "Just now", updatedOrder: 0 }
            : s
        )
      );
      recordAudit({
        action: "audience.csv_appended",
        entity: "AudienceSegment",
        entityId: appendTargetId,
        summary: `Appended ${importRowCount.toLocaleString()} records from ${importFileName} into ${appendTargetId}`,
        severity: "info",
      });
      toast({
        title: "Records appended",
        description: `Merged ${importRowCount.toLocaleString()} records into ${appendTargetId}.`,
      });
    }
    setSo0(false);
  };

  const handleSaveSegment = (withLookalike: boolean) => {
    if (!segName.trim()) {
      toast({ title: "Segment name required", description: "Please enter a name for the audience segment.", variant: "destructive" });
      return;
    }
    if (editingId) {
      setSegments((prev) =>
        prev.map((s) =>
          s.id === editingId
            ? {
                ...s,
                name: segName.trim(),
                description: segDesc.trim(),
                source: segSource,
                cadence: segCadence,
                predicates,
                syncedTo: selectedDestinations,
                recipients: estimatedAudience,
                lastUpdated: "Just now",
                updatedOrder: 0,
              }
            : s
        )
      );
      recordAudit({
        action: "audience.segment_updated",
        entity: "AudienceSegment",
        entityId: editingId,
        summary: `Updated audience segment ${editingId} (${segName.trim()})`,
        severity: "info",
      });
      toast({
        title: withLookalike ? "Updated & lookalike queued" : "Segment updated",
        description: `${segName.trim()} saved with ${predicates.length} rule predicate(s).`,
      });
    } else {
      const nextNum = segments.length + 25;
      const created: AudienceSegment = {
        id: `#SEG-2025-${nextNum}`,
        name: segName.trim(),
        description: segDesc.trim() || "Custom ClickHouse audience cohort",
        source: segSource,
        recipients: estimatedAudience,
        lastUpdated: "Just now",
        updatedOrder: 0,
        syncedTo: selectedDestinations,
        status: "Active",
        campaignUsage: 1,
        cadence: segCadence,
        predicates,
      };
      setSegments((prev) => [created, ...prev]);
      recordAudit({
        action: withLookalike ? "audience.lookalike_created" : "audience.segment_created",
        entity: "AudienceSegment",
        entityId: created.id,
        summary: `Created segment ${created.id} (${created.name}) synced to ${selectedDestinations.join(", ") || "none"}`,
        severity: "info",
      });
      toast({
        title: withLookalike ? "Segment & lookalike active" : "Segment activated",
        description: `${created.name} (${estimatedAudience.toLocaleString()} reach) synced to ${selectedDestinations.length} destinations.`,
      });
    }
    setSo1(false);
  };

  const toggleDestination = (id: string) => {
    setSelectedDestinations((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const renderSourceBadge = (source: SegmentSource) => {
    if (source === "CRM") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-tertiary-container/40 text-on-tertiary-container text-[11px] font-bold">
          <MsIcon name="network_wifi_2_bar_locked" className="text-[13px]" />
          <span>CRM</span>
        </span>
      );
    }
    if (source === "KYC") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant text-[11px] font-bold">
          <MsIcon name="verified" className="text-[13px]" />
          <span>KYC</span>
        </span>
      );
    }
    if (source === "Custom") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface text-[11px] font-bold">
          <MsIcon name="upload_file" className="text-[13px]" />
          <span>Custom</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-[11px] font-bold">
        <MsIcon name="candlestick_chart" className="text-[13px]" />
        <span>Trading</span>
      </span>
    );
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 py-7 space-y-7 max-w-[1720px] mx-auto w-full">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-label">
              <button
                type="button"
                onClick={() => navigate("marketing")}
                className="text-tsc font-medium tracking-wide hover:text-primary transition-colors"
              >
                Marketing &amp; Growth
              </button>
              <MsIcon name="chevron_right" className="text-[14px] text-outline" />
              <span className="text-on-surface font-bold tracking-wide">Audiences &amp; Segments</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container text-xs font-medium text-on-surface">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                </span>
                <span className="text-[11px] font-mono tracking-wider font-semibold text-primary">
                  CLICKHOUSE SEGMENT ENGINE: LIVE
                </span>
              </div>
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container text-xs font-medium text-on-surface">
                <span className="w-2 h-2 rounded-full bg-tertiary"></span>
                <span className="text-[11px] font-mono tracking-wider font-semibold text-tsc">
                  SYNC PIPELINE: 5 DESTINATIONS NOMINAL
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-2">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center text-primary flex-shrink-0 shadow-sm">
                <MsIcon name="group_work" className="text-3xl" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <h1 className="font-headline text-3xl lg:text-4xl font-bold tracking-tight text-on-surface">
                    Audiences
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-xs font-semibold">
                    Live Fed
                  </span>
                </div>
                <p className="text-tsc text-sm md:text-base max-w-3xl leading-relaxed">
                  Build and manage reusable audience segments across CRM, live trading telemetry, and KYC records to
                  drive lifecycle email campaigns and programmatic ad-network lookalikes.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 self-start lg:self-center flex-shrink-0">
              <button
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-on-surface text-sm font-semibold transition-all duration-150 shadow-sm active:scale-95"
                type="button"
                onClick={() => setSo0(true)}
              >
                <MsIcon name="upload_file" className="text-[19px] text-tsc" />
                <span>Import CSV</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-on-primary text-sm font-bold shadow-md shadow-primary/20 transition-all duration-150 active:scale-95"
                type="button"
                onClick={openNewBuilder}
              >
                <MsIcon name="person_add" className="text-[19px]" />
                <span>+ New Segment</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-label uppercase tracking-widest text-tsc font-bold">Total Segments</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <MsIcon name="layers" className="text-[18px]" />
                </span>
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="font-headline text-3xl lg:text-4xl font-bold text-on-surface">{segments.length}</span>
                <span className="text-xs font-semibold text-primary inline-flex items-center">
                  <MsIcon name="arrow_upward" className="text-[14px]" />
                  +14%
                </span>
              </div>
              <p className="text-xs text-tsc font-medium tracking-tight">+{Math.max(1, segments.length - 5)} this month · 100% indexed</p>
              <div className="w-full bg-surface-container-high rounded-full h-1 mt-3">
                <div className="bg-primary h-1 rounded-full" style={{ width: "100%" }}></div>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-label uppercase tracking-widest text-tsc font-bold">Active Segments</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <MsIcon name="sync_alt" className="text-[18px]" />
                </span>
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="font-headline text-3xl lg:text-4xl font-bold text-on-surface">
                  {activeSegments.length}
                </span>
                <span className="text-xs text-tsc font-mono">/ {segments.length}</span>
              </div>
              <p className="text-xs text-tsc font-medium tracking-tight">
                {activeSegments.filter((s) => s.cadence.includes("Continuous")).length} Continuous stream sync
              </p>
              <div className="w-full bg-surface-container-high rounded-full h-1 mt-3">
                <div
                  className="bg-primary h-1 rounded-full"
                  style={{ width: `${segments.length ? Math.round((activeSegments.length / segments.length) * 100) : 0}%` }}
                ></div>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-label uppercase tracking-widest text-tsc font-bold">Total Reach</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-tertiary">
                  <MsIcon name="travel_explore" className="text-[18px]" />
                </span>
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="font-headline text-3xl lg:text-4xl font-bold text-on-surface">
                  {totalReach.toLocaleString()}
                </span>
              </div>
              <p className="text-xs text-tsc font-medium tracking-tight truncate">
                Unique de-duplicated traders · 94.2% match rate
              </p>
              <div className="w-full bg-surface-container-high rounded-full h-1 mt-3">
                <div className="bg-tertiary-container h-1 rounded-full" style={{ width: "94.2%" }}></div>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-label uppercase tracking-widest text-tsc font-bold">
                  Synced to Ad Accounts
                </span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <MsIcon name="hub" className="text-[18px]" />
                </span>
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="font-headline text-3xl lg:text-4xl font-bold text-on-surface">{syncedSegments}</span>
                <span className="text-xs font-semibold text-primary">Active feeds</span>
              </div>
              <p className="text-xs text-tsc font-medium tracking-tight truncate">
                Google Ads, Meta, Klaviyo, TikTok active
              </p>
              <div className="w-full bg-surface-container-high rounded-full h-1 mt-3">
                <div
                  className="bg-primary h-1 rounded-full"
                  style={{ width: `${segments.length ? Math.round((syncedSegments / segments.length) * 100) : 0}%` }}
                ></div>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[320px]">
                <div className="relative min-w-[200px]">
                  <select
                    aria-label="Filter segments by source"
                    value={sourceFilter}
                    onChange={(e) => {
                      setSourceFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="w-full h-10 pl-3.5 pr-8 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:bg-surface appearance-none cursor-pointer"
                  >
                    <option value="all">Source: All Sources</option>
                    <option value="crm">Source: CRM Events</option>
                    <option value="trading">Source: Trading Telemetry</option>
                    <option value="kyc">Source: KYC Verified</option>
                    <option value="custom">Source: Custom Upload</option>
                  </select>
                  <MsIcon
                    name="expand_more"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[16px] text-tsc pointer-events-none"
                  />
                </div>
                <div className="relative w-36">
                  <input
                    aria-label="Minimum audience size"
                    value={minSizeInput}
                    onChange={(e) => {
                      setMinSizeInput(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="w-full h-10 px-3 pr-10 rounded-lg bg-surface-container text-xs font-body text-on-surface placeholder:text-tsc focus:outline-none focus:bg-surface"
                    placeholder="Min Size: 500"
                    type="text"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-tsc font-mono">MIN</span>
                </div>
                <div className="relative w-36">
                  <input
                    aria-label="Maximum audience size"
                    value={maxSizeInput}
                    onChange={(e) => {
                      setMaxSizeInput(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="w-full h-10 px-3 pr-10 rounded-lg bg-surface-container text-xs font-body text-on-surface placeholder:text-tsc focus:outline-none focus:bg-surface"
                    placeholder="Max Size: 100,000"
                    type="text"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-tsc font-mono">MAX</span>
                </div>
                <div className="relative min-w-[210px]">
                  <select
                    aria-label="Sort segments"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="w-full h-10 pl-3.5 pr-8 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:bg-surface appearance-none cursor-pointer"
                  >
                    <option value="updated">Sort: Recently Updated</option>
                    <option value="reach_desc">Sort: Largest reach</option>
                    <option value="reach_asc">Sort: Smallest reach</option>
                    <option value="campaigns">Sort: Most used in campaigns</option>
                  </select>
                  <MsIcon
                    name="expand_more"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[16px] text-tsc pointer-events-none"
                  />
                </div>
                <button
                  onClick={handleResetFilters}
                  className="h-10 px-3 rounded-lg text-xs font-semibold text-tsc hover:text-on-surface hover:bg-surface-container transition-all"
                  type="button"
                >
                  Reset Filters
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-all"
                  type="button"
                >
                  <MsIcon name="download" className="text-[16px] text-tsc" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 bg-surface-container/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 className="font-headline text-lg font-bold text-on-surface">
                  Segments ({filteredSegments.length})
                </h2>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                  Active Cohorts
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-tsc font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span>
                  Showing {pagedSegments.length} of {filteredSegments.length} segments · ClickHouse materialized query
                  (4ms)
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-high/40 text-[11px] font-label uppercase tracking-wider text-tsc">
                    <th className="py-3.5 px-6 font-bold">Segment Name &amp; ID</th>
                    <th className="py-3.5 px-4 font-bold">Source</th>
                    <th className="py-3.5 px-4 font-bold">Size &amp; Reach</th>
                    <th className="py-3.5 px-4 font-bold">Last Updated</th>
                    <th className="py-3.5 px-4 font-bold">Synced To</th>
                    <th className="py-3.5 px-4 font-bold">Status</th>
                    <th className="py-3.5 px-6 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-xs divide-y-0">
                  {pagedSegments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-tsc">
                        No segments match the current source or audience size bounds.{" "}
                        <button type="button" onClick={handleResetFilters} className="text-primary font-semibold hover:underline">
                          Reset filters
                        </button>
                      </td>
                    </tr>
                  ) : (
                    pagedSegments.map((seg, idx) => {
                      const pct = Math.min(100, Math.max(0.5, (seg.recipients / 148920) * 100));
                      return (
                        <tr
                          key={seg.id}
                          className={`hover:bg-surface-container/70 transition-colors ${
                            idx % 2 === 1 ? "bg-surface-container-high/15" : ""
                          }`}
                        >
                          <td className="py-4 px-6 max-w-sm">
                            <div className="flex flex-col gap-0.5">
                              <div className="flex items-center gap-2">
                                <span className="font-headline font-bold text-sm text-on-surface">{seg.name}</span>
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface-container text-tsc">
                                  {seg.id}
                                </span>
                              </div>
                              <span className="text-tsc text-[11px] leading-tight line-clamp-1">{seg.description}</span>
                            </div>
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap">{renderSourceBadge(seg.source)}</td>
                          <td className="py-4 px-4 whitespace-nowrap">
                            <div className="flex flex-col gap-1">
                              <span className="font-semibold text-on-surface">
                                {seg.recipients.toLocaleString()} <span className="text-tsc font-normal">recipients</span>
                              </span>
                              <div className="flex items-center gap-2">
                                <div className="w-16 bg-surface-container-high rounded-full h-1.5 overflow-hidden">
                                  <div
                                    className="bg-primary h-full rounded-full"
                                    style={{ width: `${pct.toFixed(1)}%` }}
                                  ></div>
                                </div>
                                <span className="text-[10px] font-mono text-tsc">{pct.toFixed(1)}%</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap text-tsc font-medium">{seg.lastUpdated}</td>
                          <td className="py-4 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {seg.syncedTo.length === 0 ? (
                                <span className="text-[10px] text-tsc italic">None</span>
                              ) : (
                                seg.syncedTo.map((dest) => (
                                  <span
                                    key={dest}
                                    className="px-2 py-0.5 rounded bg-surface-container text-[10px] font-semibold text-on-surface"
                                  >
                                    {dest}
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap">
                            {seg.status === "Active" ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-fixed/50 text-on-primary-fixed-variant text-[11px] font-bold">
                                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-high text-tsc text-[11px] font-bold">
                                <span className="w-1.5 h-1.5 rounded-full bg-outline"></span>
                                Archived
                              </span>
                            )}
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => openEditBuilder(seg)}
                                className="p-1.5 rounded-lg text-tsc hover:text-on-surface hover:bg-surface-container transition-all"
                                title="Edit Segment"
                                type="button"
                              >
                                <MsIcon name="edit" className="text-[17px]" />
                              </button>
                              <button
                                onClick={() => handleDuplicate(seg)}
                                className="p-1.5 rounded-lg text-tsc hover:text-on-surface hover:bg-surface-container transition-all"
                                title="Duplicate Segment"
                                type="button"
                              >
                                <MsIcon name="content_copy" className="text-[17px]" />
                              </button>
                              <button
                                onClick={() => handleToggleArchive(seg)}
                                className="p-1.5 rounded-lg text-tsc hover:text-error hover:bg-error-container/50 transition-all"
                                title={seg.status === "Active" ? "Archive Segment" : "Restore Segment"}
                                type="button"
                              >
                                <MsIcon name={seg.status === "Active" ? "archive" : "unarchive"} className="text-[17px]" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-6 py-4 bg-surface-container/60 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs text-tsc font-medium">
                Showing{" "}
                <span className="font-bold text-on-surface">
                  {filteredSegments.length === 0 ? 0 : (safePage - 1) * pageSize + 1}
                </span>{" "}
                to{" "}
                <span className="font-bold text-on-surface">
                  {Math.min(safePage * pageSize, filteredSegments.length)}
                </span>{" "}
                of <span className="font-bold text-on-surface">{filteredSegments.length}</span> segments
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 h-8 rounded-lg flex items-center gap-1 text-xs font-semibold text-tsc hover:bg-surface-container-high disabled:opacity-40 transition-all"
                  type="button"
                >
                  <MsIcon name="chevron_left" className="text-[14px]" />
                  <span>Prev</span>
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    aria-current={safePage === pageNum ? "page" : undefined}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs transition-all ${
                      safePage === pageNum
                        ? "font-bold bg-primary text-on-primary shadow-sm"
                        : "font-semibold text-tsc hover:bg-surface-container-high"
                    }`}
                    type="button"
                  >
                    {pageNum}
                  </button>
                ))}
                <button
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 h-8 rounded-lg flex items-center gap-1 text-xs font-semibold text-tsc hover:bg-surface-container-high disabled:opacity-40 transition-all"
                  type="button"
                >
                  <span>Next</span>
                  <MsIcon name="chevron_right" className="text-[14px]" />
                </button>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low/70 rounded-xl p-4 flex items-start gap-3 text-tsc shadow-sm">
            <MsIcon name="verified_user" className="text-primary text-[20px] mt-0.5 flex-shrink-0" />
            <div className="space-y-0.5 text-xs leading-relaxed">
              <p className="font-semibold text-on-surface">
                Institutional Audience Federation &amp; Cryptographic Sync Policy
              </p>
              <p className="text-[11px] font-mono text-tsc">
                All segments refreshed continuously via ClickHouse Materialized Views. Audience syndication to ad
                networks uses SHA-256 hashed customer identifiers compliant with GDPR, CCPA, and Meta/Google Customer
                Match policies. Encryption: AES-256-GCM.
              </p>
            </div>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-on-surface/40 backdrop-blur-sm transition-all duration-300"
          id="modal-container"
          onClick={() => setSo0(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[620px] my-auto bg-surface-container-lowest rounded-xl shadow-[0_20px_60px_-15px_rgba(46,50,48,0.3)] overflow-hidden flex flex-col transition-all"
          >
            <div className="px-7 pt-7 pb-5 bg-surface-container-low">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                    <span className="text-[10px] font-label font-bold tracking-widest uppercase text-tertiary">
                      Data Ingest &amp; Enrichment
                    </span>
                  </div>
                  <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight">
                    Import Audience from CSV
                  </h2>
                  <p className="text-xs text-tsc mt-1 leading-relaxed">
                    Upload offline customer lists, event attendee lists, or legacy trader records to create a synced
                    segment.
                  </p>
                </div>
                <button
                  aria-label="Close dialog"
                  className="w-8 h-8 -mr-1 -mt-1 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  <MsIcon name="close" className="text-[20px]" />
                </button>
              </div>
            </div>

            <div className="px-7 py-6 space-y-6 max-h-[calc(85vh-160px)] overflow-y-auto">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-label font-bold uppercase tracking-wider text-on-surface">
                    1. Source File
                  </label>
                  <span className="text-[11px] font-mono text-tsc">CSV, TSV, GZ (Max 50MB)</span>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.tsv,.txt"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                <div className="p-3.5 rounded-xl bg-surface-container flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-primary-fixed flex items-center justify-center text-primary shrink-0">
                      <MsIcon name="description" className="text-[22px]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-on-surface truncate">{importFileName}</span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                          <MsIcon name="check_circle" className="text-[12px]" />
                          Ready
                        </span>
                      </div>
                      <div className="text-[11px] text-tsc font-mono mt-0.5">{importFileMeta}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-dim text-on-surface text-xs font-label font-bold tracking-wide transition-colors flex items-center gap-1"
                    type="button"
                  >
                    <MsIcon name="swap_horiz" className="text-[14px]" />
                    Replace
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-label font-bold uppercase tracking-wider text-on-surface">
                    2. Schema Auto-Mapping
                  </label>
                  <span className="text-[11px] font-label text-primary font-bold">4 of 4 Columns Mapped (100%)</span>
                </div>
                <div className="rounded-xl overflow-hidden bg-surface-container-low">
                  <div className="grid grid-cols-12 text-[10px] font-label font-bold uppercase tracking-wider text-tsc px-4 py-2.5 bg-surface-container">
                    <div className="col-span-5">CSV Header Column</div>
                    <div className="col-span-1 text-center"></div>
                    <div className="col-span-6">Platform Target Field</div>
                  </div>
                  <div className="divide-y-0 space-y-1 p-1.5">
                    {[
                      { col: "Email_Address", sample: "j.reyes@prop-alpha.io", target: "Trader Email", badge: "Required · 100% Valid", primary: true },
                      { col: "MT5_Login_ID", sample: "9021482", target: "Account Login", badge: "Optional", primary: false },
                      { col: "Country_ISO", sample: "GBR, DEU, SGP", target: "Country Code", badge: "Auto-mapped", primary: true },
                      { col: "Lifetime_Deposits", sample: "49500.00", target: "Total Deposits (USD)", badge: "Auto-mapped", primary: true },
                    ].map((row) => (
                      <div
                        key={row.col}
                        className="grid grid-cols-12 items-center px-2.5 py-2 rounded-lg hover:bg-surface-container/60 transition-colors"
                      >
                        <div className="col-span-5 min-w-0">
                          <span className="text-xs font-mono font-bold text-on-surface truncate block">{row.col}</span>
                          <span className="text-[10px] text-tsc">Sample: {row.sample}</span>
                        </div>
                        <div className="col-span-1 flex justify-center text-primary">
                          <MsIcon name="arrow_forward" className="text-[16px]" />
                        </div>
                        <div className="col-span-6 flex items-center justify-between gap-2 pl-2">
                          <span className="text-xs font-semibold text-on-surface">{row.target}</span>
                          <span
                            className={`text-[10px] uppercase font-label font-bold tracking-wider px-2 py-0.5 rounded ${
                              row.primary ? "text-primary bg-primary/10" : "text-tsc bg-surface-container-high"
                            }`}
                          >
                            {row.badge}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <label className="text-xs font-label font-bold uppercase tracking-wider text-on-surface block">
                  3. Ingest Rules &amp; Deduplication
                </label>
                <div className="space-y-2.5 bg-surface-container-low p-4 rounded-xl">
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input
                      checked={hasHeaderRow}
                      onChange={(e) => setHasHeaderRow(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-primary text-primary cursor-pointer"
                      type="checkbox"
                    />
                    <div className="text-xs">
                      <span className="font-semibold text-on-surface group-hover:text-primary transition-colors">
                        Has header row
                      </span>
                      <span className="text-tsc block text-[11px]">Ignore the first row during ingest indexing.</span>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-primary text-primary cursor-pointer"
                      type="checkbox"
                    />
                    <div className="text-xs">
                      <span className="font-semibold text-on-surface group-hover:text-primary transition-colors">
                        Skip duplicates by email and merge metadata
                      </span>
                      <span className="text-tsc block text-[11px]">
                        Update existing trader profiles with newly imported lifetime deposits &amp; country data.
                      </span>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input
                      checked={autoKycCheck}
                      onChange={(e) => setAutoKycCheck(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-primary text-primary cursor-pointer"
                      type="checkbox"
                    />
                    <div className="text-xs">
                      <span className="font-semibold text-on-surface group-hover:text-primary transition-colors">
                        Auto-subscribe to KYC verification check
                      </span>
                      <span className="text-tsc block text-[11px]">
                        Dispatch background sanction and identity validation via SumSub webhook.
                      </span>
                    </div>
                  </label>
                </div>

                <div className="space-y-2">
                  <span className="text-[11px] font-label font-bold uppercase tracking-wider text-tsc">
                    Target Cohort
                  </span>
                  <div className="grid grid-cols-1 gap-2">
                    <label
                      onClick={() => setTargetCohortMode("new")}
                      className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-colors ${
                        targetCohortMode === "new" ? "bg-surface-container ring-1 ring-primary/40" : "bg-surface-container-low"
                      }`}
                    >
                      <input
                        checked={targetCohortMode === "new"}
                        onChange={() => setTargetCohortMode("new")}
                        className="h-4 w-4 accent-primary text-primary cursor-pointer"
                        name="target_segment"
                        type="radio"
                      />
                      <div className="flex-1 text-xs flex flex-wrap items-center gap-2">
                        <span className="font-bold text-on-surface">Create new segment:</span>
                        <input
                          type="text"
                          value={newImportSegmentName}
                          onChange={(e) => setNewImportSegmentName(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          className="font-mono text-primary font-semibold bg-surface-container-lowest px-2 py-1 rounded border border-outline-variant/40 text-xs min-w-[200px]"
                        />
                      </div>
                      <span className="text-[10px] font-label uppercase font-bold text-tertiary bg-tertiary/10 px-2 py-0.5 rounded">
                        New Cohort
                      </span>
                    </label>
                    <label
                      onClick={() => setTargetCohortMode("append")}
                      className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-colors ${
                        targetCohortMode === "append" ? "bg-surface-container ring-1 ring-primary/40" : "bg-surface-container-low hover:bg-surface-container"
                      }`}
                    >
                      <input
                        checked={targetCohortMode === "append"}
                        onChange={() => setTargetCohortMode("append")}
                        className="h-4 w-4 accent-primary text-primary cursor-pointer"
                        name="target_segment"
                        type="radio"
                      />
                      <div className="flex-1 text-xs text-tsc font-medium flex flex-wrap items-center gap-2">
                        <span>Append to existing segment:</span>
                        <select
                          aria-label="Select existing target segment"
                          value={appendTargetId}
                          onChange={(e) => setAppendTargetId(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          className="bg-surface-container-lowest text-on-surface font-semibold px-2 py-1 rounded border border-outline-variant/40 text-xs"
                        >
                          {segments.map((seg) => (
                            <option key={seg.id} value={seg.id}>
                              {seg.name} ({seg.id})
                            </option>
                          ))}
                        </select>
                      </div>
                    </label>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-secondary-container/60 flex items-start gap-3 text-on-secondary-container">
                <MsIcon name="lock" className="text-[20px] text-tertiary shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <strong className="font-bold text-on-secondary-fixed">SHA-256 Hashing Enforced:</strong> All PII
                  (Personally Identifiable Information) is cryptographically hashed prior to ad platform synchronization
                  in strict accordance with GDPR and CCPA standards.
                </div>
              </div>
            </div>

            <div className="px-7 py-4 bg-surface-container-low flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                <span className="text-[11px] font-label font-bold uppercase tracking-wider text-tsc">Parser Ready</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  className="px-5 py-2.5 rounded-xl text-xs font-label font-bold uppercase tracking-wider text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  Cancel
                </button>
                <button
                  onClick={handleProcessImport}
                  className="px-6 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-label font-bold uppercase tracking-wider shadow-sm hover:bg-primary/95 transition-all flex items-center gap-2"
                  type="button"
                >
                  <MsIcon name="task_alt" className="text-[16px]" />
                  <span>Import &amp; Process {importRowCount.toLocaleString()} Records</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 bg-on-surface/40 backdrop-blur-[2px] z-50 transition-opacity duration-300"
          onClick={() => setSo1(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="fixed top-0 right-0 h-full w-full max-w-[700px] bg-background z-50 shadow-2xl flex flex-col justify-between overflow-hidden transition-transform duration-300"
          >
            <div className="px-8 pt-7 pb-6 bg-surface-container-low shadow-sm flex items-start justify-between gap-6">
              <div className="flex flex-col">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="w-2 h-2 rounded-full bg-primary"></span>
                  <span className="text-[11px] font-label uppercase font-bold tracking-widest text-primary">
                    {editingId ? `Editing ${editingId}` : "Audience Targeting & Segmentation"}
                  </span>
                </div>
                <h2 className="font-headline text-2xl font-bold tracking-tight text-on-surface">
                  {editingId ? "Edit Audience Segment" : "Build Audience Segment"}
                </h2>
                <p className="text-xs text-tsc leading-relaxed mt-1 max-w-lg">
                  Create dynamic or rule-based cohorts cross-referencing CRM, MT5/DXTrade trading telemetry, and KYC
                  records.
                </p>
              </div>
              <button
                aria-label="Close segment builder"
                className="w-9 h-9 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface flex items-center justify-center transition-colors"
                type="button"
                onClick={() => setSo1(false)}
              >
                <MsIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-8">
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-surface-container flex items-center justify-center text-xs font-bold text-primary">
                      1
                    </span>
                    <h3 className="font-headline text-base font-bold text-on-surface">Segment Basics</h3>
                  </div>
                  <span className="text-[11px] font-label uppercase tracking-wider text-tsc font-bold">
                    Metadata &amp; Ingestion
                  </span>
                </div>
                <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1.5 font-label">Segment Name</label>
                    <input
                      value={segName}
                      onChange={(e) => setSegName(e.target.value)}
                      className="w-full h-11 px-4 text-xs font-medium text-on-surface bg-surface-container-low rounded-xl focus:outline-none focus:bg-surface-container-lowest transition-all"
                      placeholder="e.g. Phase 2 Challenge Breachers"
                      type="text"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1.5 font-label">
                      Cohort Thesis &amp; Description
                    </label>
                    <textarea
                      value={segDesc}
                      onChange={(e) => setSegDesc(e.target.value)}
                      className="w-full p-3.5 text-xs text-on-surface bg-surface-container-low rounded-xl focus:outline-none focus:bg-surface-container-lowest transition-all resize-none leading-relaxed"
                      placeholder="Describe cohort qualification thresholds and downstream marketing intent..."
                      rows={2}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-on-surface mb-1.5 font-label">
                        Primary Source Ingestion
                      </label>
                      <div className="relative">
                        <select
                          aria-label="Primary source ingestion"
                          value={segSource}
                          onChange={(e) => setSegSource(e.target.value as SegmentSource)}
                          className="w-full h-11 pl-4 pr-10 text-xs font-semibold text-on-surface bg-surface-container-low rounded-xl appearance-none focus:outline-none cursor-pointer"
                        >
                          <option value="Trading">Trading Telemetry (MT5 &amp; DXTrade)</option>
                          <option value="CRM">CRM &amp; Acquisition Funnels</option>
                          <option value="KYC">KYC &amp; Identity Ledger</option>
                          <option value="Custom">Custom SQL / ClickHouse Query</option>
                        </select>
                        <MsIcon
                          name="expand_more"
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-tsc pointer-events-none text-[18px]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-on-surface mb-1.5 font-label">
                        Evaluation Cadence
                      </label>
                      <div className="relative">
                        <select
                          aria-label="Evaluation cadence"
                          value={segCadence}
                          onChange={(e) => setSegCadence(e.target.value)}
                          className="w-full h-11 pl-4 pr-10 text-xs font-semibold text-on-surface bg-surface-container-low rounded-xl appearance-none focus:outline-none cursor-pointer"
                        >
                          <option value="Dynamic Stream (Continuous)">Dynamic Stream (Continuous)</option>
                          <option value="Daily Snapshot (00:00 UTC)">Daily Snapshot (00:00 UTC)</option>
                          <option value="Static Cohort Snapshot">Static Cohort Snapshot</option>
                        </select>
                        <MsIcon
                          name="schedule"
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-tsc pointer-events-none text-[18px]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-surface-container flex items-center justify-center text-xs font-bold text-primary">
                      2
                    </span>
                    <h3 className="font-headline text-base font-bold text-on-surface">
                      Rule Logic &amp; Live Estimation
                    </h3>
                  </div>
                  <span className="text-[11px] font-label uppercase tracking-wider text-primary font-bold">
                    SQL Cross-Filter Active ({predicates.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 space-y-3">
                    {predicates.map((pred, idx) => (
                      <React.Fragment key={pred.id}>
                        <div className="bg-surface-container-lowest p-3.5 rounded-xl shadow-sm space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-mono uppercase font-bold text-tsc">
                              Predicate {String(idx + 1).padStart(2, "0")}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove ${pred.field}`}
                              disabled={predicates.length <= 1}
                              onClick={() =>
                                setPredicates((prev) => prev.filter((item) => item.id !== pred.id))
                              }
                              className="text-tsc hover:text-error disabled:opacity-30 transition-colors"
                            >
                              <MsIcon name="close" className="text-[16px]" />
                            </button>
                          </div>
                          <div className="grid grid-cols-12 gap-2 text-xs">
                            <input
                              value={pred.field}
                              onChange={(e) =>
                                setPredicates((prev) =>
                                  prev.map((item) =>
                                    item.id === pred.id ? { ...item, field: e.target.value } : item
                                  )
                                )
                              }
                              className="col-span-5 bg-surface-container-low rounded-lg px-2.5 py-1.5 font-semibold text-on-surface truncate focus:outline-none"
                            />
                            <select
                              aria-label={`Operator for ${pred.field}`}
                              value={pred.op}
                              onChange={(e) =>
                                setPredicates((prev) =>
                                  prev.map((item) => (item.id === pred.id ? { ...item, op: e.target.value } : item))
                                )
                              }
                              className="col-span-3 bg-surface-container-low rounded-lg px-2 py-1.5 text-center font-mono text-tsc focus:outline-none"
                            >
                              <option value="=">=</option>
                              <option value="in">in</option>
                              <option value="≥">≥</option>
                              <option value="≤">≤</option>
                              <option value=">">&gt;</option>
                              <option value="between">between</option>
                            </select>
                            <input
                              value={pred.value}
                              onChange={(e) =>
                                setPredicates((prev) =>
                                  prev.map((item) =>
                                    item.id === pred.id ? { ...item, value: e.target.value } : item
                                  )
                                )
                              }
                              className="col-span-4 bg-surface-container-low rounded-lg px-2.5 py-1.5 font-mono font-bold text-primary truncate focus:outline-none"
                            />
                          </div>
                        </div>
                        {idx < predicates.length - 1 && (
                          <div className="flex items-center justify-center">
                            <div className="inline-flex rounded-full bg-surface-container p-0.5 shadow-sm text-[10px] font-bold">
                              {(["AND", "OR"] as const).map((comb) => (
                                <button
                                  key={comb}
                                  type="button"
                                  onClick={() =>
                                    setPredicates((prev) =>
                                      prev.map((item) =>
                                        item.id === pred.id ? { ...item, combinator: comb } : item
                                      )
                                    )
                                  }
                                  className={`px-2.5 py-0.5 rounded-full transition-colors ${
                                    pred.combinator === comb
                                      ? "bg-primary text-on-primary"
                                      : "text-tsc hover:text-on-surface"
                                  }`}
                                >
                                  {comb}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </React.Fragment>
                    ))}

                    {showAddRuleRow && (
                      <div className="bg-surface-container p-3 rounded-xl space-y-2">
                        <div className="grid grid-cols-12 gap-2 text-xs">
                          <input
                            value={newRuleField}
                            onChange={(e) => setNewRuleField(e.target.value)}
                            placeholder="Field"
                            className="col-span-5 bg-surface-container-lowest rounded-lg px-2.5 py-1.5 font-semibold text-on-surface"
                          />
                          <select
                            aria-label="New rule operator"
                            value={newRuleOp}
                            onChange={(e) => setNewRuleOp(e.target.value)}
                            className="col-span-3 bg-surface-container-lowest rounded-lg px-2 py-1.5 font-mono"
                          >
                            <option value="≥">≥</option>
                            <option value="≤">≤</option>
                            <option value="=">=</option>
                            <option value="in">in</option>
                          </select>
                          <input
                            value={newRuleValue}
                            onChange={(e) => setNewRuleValue(e.target.value)}
                            placeholder="Value"
                            className="col-span-4 bg-surface-container-lowest rounded-lg px-2.5 py-1.5 font-mono"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowAddRuleRow(false)}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold text-tsc"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!newRuleField.trim() || !newRuleValue.trim()) return;
                              setPredicates((prev) => [
                                ...prev,
                                {
                                  id: `p-${Date.now()}`,
                                  field: newRuleField.trim(),
                                  op: newRuleOp,
                                  value: newRuleValue.trim(),
                                  combinator: "AND",
                                },
                              ]);
                              setShowAddRuleRow(false);
                            }}
                            className="px-3 py-1 rounded bg-primary text-on-primary text-[11px] font-bold"
                          >
                            Append Predicate
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowAddRuleRow((v) => !v)}
                        className="flex-1 py-2 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                      >
                        <MsIcon name="add_circle" className="text-[16px]" />
                        Add Rule
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPredicates((prev) => [
                            ...prev,
                            {
                              id: `grp-${Date.now()}`,
                              field: "Region Group",
                              op: "in",
                              value: "EU, UK, APAC",
                              combinator: "OR",
                            },
                          ])
                        }
                        className="py-2 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-tsc text-xs font-semibold flex items-center gap-1 transition-all"
                      >
                        <MsIcon name="data_object" className="text-[16px]" />
                        Add Group
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-5 flex flex-col">
                    <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between h-full space-y-4">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-label uppercase font-bold tracking-wider text-tsc">
                            Audience Size
                          </span>
                          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-primary/10">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
                            <span className="text-[10px] font-bold text-primary tracking-wide uppercase">
                              Live Sync
                            </span>
                          </div>
                        </div>
                        <div className="mt-3">
                          <div className="font-headline text-3xl font-extrabold text-on-surface tracking-tight">
                            {estimatedAudience.toLocaleString()}
                          </div>
                          <div className="text-xs font-semibold text-tsc">verified recipients</div>
                        </div>
                        <div className="mt-4 p-3 bg-surface-container-low rounded-xl">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-tsc font-medium">Population Share</span>
                            <span className="font-bold text-on-surface">{estimatedShare}%</span>
                          </div>
                          <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                            <div
                              className="bg-primary h-full rounded-full"
                              style={{ width: `${Math.min(100, Number(estimatedShare))}%` }}
                            ></div>
                          </div>
                          <span className="text-[10px] text-tsc mt-1.5 block">of 148,390 total database entries</span>
                        </div>
                        <div className="mt-4 pt-3">
                          <div className="flex items-center justify-between text-xs mb-2">
                            <span className="text-[11px] font-semibold text-tsc">30-Day Growth</span>
                            <span className="text-xs font-bold text-primary flex items-center">
                              <MsIcon name="arrow_upward" className="text-[14px]" />
                              +18.4%
                            </span>
                          </div>
                          <div className="h-16 w-full flex items-end">
                            <svg className="w-full h-14 overflow-visible" fill="none" viewBox="0 0 160 48">
                              <defs>
                                <linearGradient id="sparklineGrad" x1={0} x2={0} y1={0} y2={1}>
                                  <stop offset="0%" stopColor="#4a7c59" stopOpacity={0.25}></stop>
                                  <stop offset="100%" stopColor="#4a7c59" stopOpacity={0.0}></stop>
                                </linearGradient>
                              </defs>
                              <path
                                d="M0 42 Q 25 38 45 34 T 90 24 T 125 14 T 160 4 L 160 48 L 0 48 Z"
                                fill="url(#sparklineGrad)"
                              ></path>
                              <path
                                d="M0 42 Q 25 38 45 34 T 90 24 T 125 14 T 160 4"
                                fill="none"
                                stroke="#4a7c59"
                                strokeLinecap="round"
                                strokeWidth={2.5}
                              ></path>
                              <circle cx={160} cy={4} fill="#4a7c59" r={3.5}></circle>
                            </svg>
                          </div>
                        </div>
                      </div>
                      <div className="pt-3 border-t-0 bg-surface-container-low/60 p-3 rounded-lg flex items-start gap-2">
                        <MsIcon name="verified_user" className="text-[16px] text-primary mt-0.5" />
                        <span className="text-[11px] text-tsc leading-snug">
                          De-duplicated across <strong className="text-on-surface font-semibold">16,840</strong>{" "}
                          trading accounts via unique SSN/LEI hash.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-surface-container flex items-center justify-center text-xs font-bold text-primary">
                      3
                    </span>
                    <h3 className="font-headline text-base font-bold text-on-surface">
                      Destination Syndication &amp; Ad Sync
                    </h3>
                  </div>
                  <span className="text-[11px] font-label uppercase tracking-wider text-tsc font-bold">
                    {selectedDestinations.length} Selected Endpoints
                  </span>
                </div>
                <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-4">
                  <label className="block text-xs font-bold text-on-surface font-label">
                    Sync to External Ad &amp; Messaging Networks
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {DESTINATIONS.map((dest, idx) => {
                      const active = selectedDestinations.includes(dest.id);
                      return (
                        <label
                          key={dest.id}
                          className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all ${
                            idx === DESTINATIONS.length - 1 ? "sm:col-span-2" : ""
                          } ${active ? "bg-surface-container-low ring-1 ring-primary/30" : "bg-surface-container-low/60 hover:bg-surface-container"}`}
                        >
                          <input
                            checked={active}
                            onChange={() => toggleDestination(dest.id)}
                            className="w-4 h-4 rounded text-primary focus:ring-0 accent-primary cursor-pointer"
                            type="checkbox"
                          />
                          <div className="flex flex-col min-w-0">
                            <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                              {dest.label}
                              {active && <span className="w-2 h-2 rounded-full bg-primary"></span>}
                            </span>
                            <span className="text-[10px] text-tsc truncate">{dest.sub}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between p-3.5 bg-surface-container-low rounded-xl mt-3">
                    <div className="flex items-center gap-2">
                      <MsIcon name="bolt" className="text-[18px] text-tertiary" />
                      <span className="text-xs font-semibold text-on-surface">Auto-Refresh Cadence</span>
                    </div>
                    <span className="text-xs font-bold text-primary bg-primary/10 px-3 py-1 rounded-full">
                      Every 15 min (Continuous Materialized Ingest)
                    </span>
                  </div>
                </div>
              </section>
            </div>

            <div className="px-8 py-5 bg-surface-container-low shadow-[0_-4px_20px_rgba(46,50,48,0.04)] flex items-center justify-between gap-4">
              <button
                className="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface transition-all"
                type="button"
                onClick={() => setSo1(false)}
              >
                Cancel
              </button>
              <div className="flex items-center gap-3">
                <button
                  className="px-5 py-2.5 rounded-xl bg-secondary-container hover:bg-surface-container-high text-xs font-bold text-on-secondary-container flex items-center gap-1.5 transition-all"
                  type="button"
                  onClick={() => handleSaveSegment(true)}
                >
                  <MsIcon name="groups_3" className="text-[16px]" />
                  Save &amp; Build Lookalike
                </button>
                <button
                  className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-xs font-bold text-on-primary shadow-sm flex items-center gap-2 transition-all"
                  type="button"
                  onClick={() => handleSaveSegment(false)}
                >
                  <span>Save &amp; Activate Segment</span>
                  <MsIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
