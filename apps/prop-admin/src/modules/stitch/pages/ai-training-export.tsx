"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type ExportStatus = "Ready" | "Building" | "Failed" | "Cancelled";
type ExportFormat = "JSONL" | "PARQUET" | "CSV";

interface DatasetExport {
  id: string;
  source: string;
  sourceIcon: string;
  filtersSummary: string;
  rows: number;
  format: ExportFormat;
  status: ExportStatus;
  progress: number;
  owner: string;
  ownerInitials: string;
  timing: string;
  errorNote?: string;
  sha256: string;
  wormUri: string;
  samplingRange: string;
  sizeLabel: string;
}

const INITIAL_EXPORTS: DatasetExport[] = [
  {
    id: "#EXP-90412",
    source: "Chat & Reasoning",
    sourceIcon: "chat",
    filtersSummary: "min_len: 250, ex_flagged: true, PII: redacted",
    rows: 420000,
    format: "JSONL",
    status: "Ready",
    progress: 100,
    owner: "M. Vance",
    ownerInitials: "MV",
    timing: "14m / 2m ago",
    sha256: "0x8a91f4b72e01a89c91e04cfbb4669fec39d4b94182f6e917d2a714c029194182",
    wormUri: "s3://terradesk-worm-vault/exports/2025/exp-90412.tar.gz",
    samplingRange: "2025-04-01 → 05-18",
    sizeLabel: "460.4 MB",
  },
  {
    id: "#EXP-90398",
    source: "Risk Anomalies",
    sourceIcon: "warning",
    filtersSummary: "score > 0.85, loss > $2k, verified_breach: true",
    rows: 85200,
    format: "PARQUET",
    status: "Ready",
    progress: 100,
    owner: "M. Vance",
    ownerInitials: "MV",
    timing: "2h / 1h ago",
    sha256: "0x4c12f9b108d42aa90e1b22019c8e1204f9a82b7104c9102e4b9120a48102f99a",
    wormUri: "s3://terradesk-worm-vault/exports/2025/exp-90398.parquet",
    samplingRange: "2025-04-15 → 05-18",
    sizeLabel: "118.2 MB",
  },
  {
    id: "#EXP-90374",
    source: "Predictive Risk",
    sourceIcon: "query_stats",
    filtersSummary: "cohort: 2025-Q1, drawdown_exceeded: true",
    rows: 194500,
    format: "JSONL",
    status: "Building",
    progress: 64,
    owner: "E. Althaus",
    ownerInitials: "EA",
    timing: "3h ago / Building",
    sha256: "0x7e8d6411ca73f9104b901a88c42b918f519c0082a914c8810e2490b12a984c12",
    wormUri: "s3://terradesk-ai-exports/staged/exp-90374-part*",
    samplingRange: "2025-01-01 → 03-31",
    sizeLabel: "212.0 MB",
  },
  {
    id: "#EXP-90350",
    source: "AI Insights",
    sourceIcon: "lightbulb",
    filtersSummary: "domain: Payout Compliance, status: Applied",
    rows: 24800,
    format: "CSV",
    status: "Ready",
    progress: 100,
    owner: "Vance_M",
    ownerInitials: "MV",
    timing: "1d / 1d ago",
    sha256: "0x2a18f4b79c0198e41102ca884b9012fe39d4b94102a8914d201c948102a84b01",
    wormUri: "s3://terradesk-worm-vault/exports/2025/exp-90350.csv.gz",
    samplingRange: "2025-04-20 → 05-17",
    sizeLabel: "34.8 MB",
  },
  {
    id: "#EXP-90312",
    source: "Custom SQL",
    sourceIcon: "terminal",
    filtersSummary: "query_hash: 0x9f2a...88, raw_ticks: pruned",
    rows: 1250000,
    format: "PARQUET",
    status: "Ready",
    progress: 100,
    owner: "DataOps Bot",
    ownerInitials: "DO",
    timing: "3d / 3d ago",
    sha256: "0x9f2a8814c019e84b1024a98c1029d8412f90182a4c81920e49102b8814c09a12",
    wormUri: "s3://terradesk-worm-vault/exports/2025/exp-90312.parquet",
    samplingRange: "2025-02-01 → 05-15",
    sizeLabel: "1.14 GB",
  },
  {
    id: "#EXP-90288",
    source: "Chat & Reasoning",
    sourceIcon: "chat",
    filtersSummary: "raw_unfiltered_debug (validation fail)",
    rows: 0,
    format: "JSONL",
    status: "Failed",
    progress: 0,
    owner: "Vance_M",
    ownerInitials: "MV",
    timing: "Error: PII Leak",
    errorNote: "Blocked by NER PII Scanner (unredacted email string detected in debug frame)",
    sha256: "0x0000000000000000000000000000000000000000000000000000000000000000",
    wormUri: "quarantine://ld4-staging/exp-90288",
    samplingRange: "2025-05-10 → 05-14",
    sizeLabel: "0 MB",
  },
];

const TENANTS = [
  { name: "Alpha Capital Media", id: "#TNT-104" },
  { name: "Apex Funding Global", id: "#TNT-108" },
  { name: "Sovereign Desk EU", id: "#TNT-112" },
];

export function AiTrainingExportStitchPage() {
  const { navigate } = usePlatform();
  const [exportsList, setExportsList] = React.useState<DatasetExport[]>(INITIAL_EXPORTS);
  const [tenantIdx, setTenantIdx] = React.useState(0);
  const [search, setSearch] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [formatFilter, setFormatFilter] = React.useState("all");
  const [timelineFilter, setTimelineFilter] = React.useState("30d");
  const [page, setPage] = React.useState(1);

  const [builderOpen, setBuilderOpen] = React.useState(true);
  const [builderSource, setBuilderSource] = React.useState("Chat & Reasoning");
  const [startDate, setStartDate] = React.useState("2025-04-01");
  const [endDate, setEndDate] = React.useState("2025-05-18");
  const [minTokens, setMinTokens] = React.useState(120);
  const [excludeFlagged, setExcludeFlagged] = React.useState(true);
  const [traderScope, setTraderScope] = React.useState("Funded & Master Traders Only (Level 3+)");
  const [alignmentFormat, setAlignmentFormat] = React.useState<"JSONL" | "PARQUET">("JSONL");
  const [piiRedaction, setPiiRedaction] = React.useState(true);
  const [wormMirror, setWormMirror] = React.useState(true);

  const [cancelTarget, setCancelTarget] = React.useState<DatasetExport | null>(null);
  const [disposalStrategy, setDisposalStrategy] = React.useState<"prune" | "purge">("prune");
  const [cancelReason, setCancelReason] = React.useState("Data Pipeline Filter Reconfiguration / Token Limit Adjustment");
  const [cancelMemo, setCancelMemo] = React.useState(
    "Cancelling to adjust minimum token sequence length from 120 to 250 tokens and include Tier-2 trader challenge transcripts per Q2 model adaptation specs.",
  );
  const [cancelAttested, setCancelAttested] = React.useState(true);

  const [detailExport, setDetailExport] = React.useState<DatasetExport | null>(null);
  const [detailTab, setDetailTab] = React.useState<"overview" | "pii" | "tokenizer" | "worm">("overview");
  const [samplePayloadVisible, setSamplePayloadVisible] = React.useState(false);

  useEscapeKey(Boolean(cancelTarget || detailExport), () => {
    if (cancelTarget) setCancelTarget(null);
    else if (detailExport) setDetailExport(null);
  });

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return exportsList.filter((item) => {
      if (sourceFilter !== "all" && item.source !== sourceFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (formatFilter !== "all" && item.format !== formatFilter) return false;
      if (q) {
        const hay = `${item.id} ${item.source} ${item.filtersSummary} ${item.owner} ${item.sha256}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [exportsList, sourceFilter, statusFilter, formatFilter, search]);

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const totalRows = exportsList.reduce((acc, e) => acc + e.rows, 0);
  const buildingCount = exportsList.filter((e) => e.status === "Building").length;

  const handleResetFilters = () => {
    setSourceFilter("all");
    setStatusFilter("all");
    setFormatFilter("all");
    setTimelineFilter("30d");
    setSearch("");
    setPage(1);
    toast({ title: "Filters reset", description: "Displaying all dataset exports in cluster registry." });
  };

  const handleExportManifestCsv = () => {
    exportToCsv(
      `ai-training-exports-${new Date().toISOString().slice(0, 10)}.csv`,
      filtered.map((item) => ({
        ExportID: item.id,
        Source: item.source,
        Filters: item.filtersSummary,
        Rows: item.rows,
        Format: item.format,
        Status: item.status,
        Owner: item.owner,
        SHA256: item.sha256,
        WormURI: item.wormUri,
      })),
    );
  };

  const handleDownloadDataset = (item: DatasetExport, kind: "archive" | "manifest" = "archive") => {
    const payload =
      kind === "manifest"
        ? {
            exportId: item.id,
            source: item.source,
            filtersSummary: item.filtersSummary,
            rows: item.rows,
            format: item.format,
            sha256: item.sha256,
            wormUri: item.wormUri,
            sec17a4Sealed: true,
          }
        : [
            { role: "system", content: "You are a TerraDesk institutional prop risk compliance evaluator." },
            { role: "user", content: `Audit trade stream from ${item.source} (${item.id}).` },
            { role: "assistant", content: "Zero rule breaches detected. PII masked via CloudHSM salt." },
          ];
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${item.id.replace("#", "").toLowerCase()}-${kind}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: kind === "manifest" ? "Manifest exported" : "Dataset artifact downloaded",
      description: `${item.id} (${item.rows.toLocaleString()} rows) saved locally.`,
    });
  };

  const handleBuildExport = () => {
    if (!piiRedaction) {
      toast({
        title: "PII Redaction recommended",
        description: "SEC Rule 17a-4 pipeline halted: enable Cryptographic PII Redaction before export.",
        variant: "destructive",
      });
      return;
    }
    const newId = `#EXP-${90415 + exportsList.length}`;
    const newEntry: DatasetExport = {
      id: newId,
      source: builderSource,
      sourceIcon:
        builderSource === "Risk Anomalies"
          ? "warning"
          : builderSource === "Predictive Analytics"
            ? "query_stats"
            : builderSource === "AI Insights"
              ? "lightbulb"
              : "chat",
      filtersSummary: `min_tok: ${minTokens}, ex_flagged: ${excludeFlagged}, PII: ${piiRedaction ? "redacted" : "raw"}`,
      rows: 385000,
      format: alignmentFormat,
      status: "Building",
      progress: 18,
      owner: "M. Vance",
      ownerInitials: "MV",
      timing: "Just now / Building",
      sha256: "0x9b4410a288c94e0182b94102f88c1902a884102e914a88102c941288a9012f10",
      wormUri: `s3://terradesk-ai-exports/staged/${newId.replace("#", "").toLowerCase()}-part*`,
      samplingRange: `${startDate} → ${endDate}`,
      sizeLabel: "460.0 MB",
    };
    setExportsList((prev) => [newEntry, ...prev]);
    recordAudit({
      action: "Triggered AI training dataset export",
      entity: "ai-training-export",
      entityId: newId,
      summary: `Started ${alignmentFormat} pipeline from ${builderSource} (${traderScope}, WORM=${wormMirror})`,
    });
    toast({
      title: `Started build for ${newId}`,
      description: `Streaming 385,000 rows from ${builderSource} into ${alignmentFormat} shards.`,
    });
  };

  const handleDryRun = () => {
    const sample = Array.from({ length: 10 }, (_, idx) =>
      JSON.stringify({
        sample_id: idx + 1,
        source: builderSource,
        min_tokens: minTokens,
        pii_redacted: piiRedaction,
        scope: traderScope,
        verdict: "PASS",
      }),
    ).join("\n");
    const blob = new Blob([sample], { type: "application/x-ndjson" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "dry-run-10-rows.jsonl";
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Dry run complete (10 rows)", description: "Downloaded 10-row JSONL validation sample." });
  };

  const handleConfirmAbort = () => {
    if (!cancelTarget) return;
    if (!cancelAttested) {
      toast({
        title: "Operator attestation required",
        description: "Confirm ML Data Governance authority before aborting the export job.",
        variant: "destructive",
      });
      return;
    }
    const target = cancelTarget;
    setExportsList((prev) =>
      prev.map((item) =>
        item.id === target.id
          ? {
              ...item,
              status: "Cancelled",
              progress: 0,
              timing: `Aborted (${disposalStrategy})`,
            }
          : item,
      ),
    );
    recordAudit({
      action: "Aborted training dataset export",
      entity: "ai-training-export",
      entityId: target.id,
      summary: `${cancelReason} · Strategy: ${disposalStrategy} · ${cancelMemo.slice(0, 80)}`,
    });
    toast({
      title: `Aborted export ${target.id}`,
      description: `Staging shards pruned and WORM cancellation entry sealed.`,
    });
    setCancelTarget(null);
  };

  const handleRetryFailed = (item: DatasetExport) => {
    setExportsList((prev) =>
      prev.map((entry) =>
        entry.id === item.id
          ? {
              ...entry,
              status: "Building",
              progress: 24,
              timing: "Retrying / Building",
              filtersSummary: "PII_redacted: enforced, safe_retry: true",
              rows: 112000,
            }
          : entry,
      ),
    );
    recordAudit({
      action: "Retried failed dataset export",
      entity: "ai-training-export",
      entityId: item.id,
      summary: `Re-queued ${item.id} with enforced PII masking`,
    });
    toast({ title: `Retrying ${item.id}`, description: "Enforced NER PII redaction pass active." });
  };

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
    } catch {
      /* fallback noop */
    }
    toast({ title: "SHA-256 Hash copied", description: hash.slice(0, 42) + "..." });
  };

  const activeTenant = TENANTS[tenantIdx] ?? TENANTS[0];

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 py-3 bg-surface-container-low flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-outline uppercase tracking-wider text-[11px]">
              <button type="button" onClick={() => navigate("overview")} className="hover:text-primary cursor-pointer">
                Operations
              </button>
              <PortalIcon name="chevron_right" className="text-[14px]" />
              <button type="button" onClick={() => navigate("ai")} className="hover:text-primary cursor-pointer">
                AI &amp; Intelligence
              </button>
              <PortalIcon name="chevron_right" className="text-[14px]" />
              <span className="text-on-surface font-semibold">Training Data Export</span>
            </div>
            <span className="text-muted-foreground/60 font-light">|</span>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container text-on-surface text-[11px] font-medium shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
              <span className="font-semibold text-primary uppercase tracking-wider">Export Pipeline: Active</span>
              <span className="text-outline">·</span>
              <span className="text-on-surface-variant">SHA-256 Verified</span>
              <span className="text-outline">·</span>
              <span className="text-on-surface-variant">ClickHouse &amp; S3 Parquet</span>
              <span className="text-outline">·</span>
              <span className="text-tertiary font-bold tracking-tight">WORM Audit: LOCKED</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTenantIdx((i) => (i + 1) % TENANTS.length)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container-high text-xs font-medium text-on-surface shadow-sm cursor-pointer hover:bg-surface-variant transition-colors"
          >
            <PortalIcon name="domain" className="text-[16px] text-primary" />
            <span className="font-semibold">{activeTenant.name}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-container font-mono text-outline">{activeTenant.id}</span>
            <PortalIcon name="expand_more" className="text-[16px] text-outline" />
          </button>
        </div>

        <div className="px-8 py-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary-fixed flex items-center justify-center text-primary shadow-sm shrink-0">
                <PortalIcon name="dataset" className="text-[28px]" fill />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="font-headline font-bold text-2xl tracking-tight text-on-surface">Training Data Export</h1>
                  <span className="px-2.5 py-0.5 rounded-md bg-secondary-container text-on-secondary-container text-[11px] font-bold uppercase tracking-wider shadow-sm">
                    SEC 17a-4 Compliant
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-surface-container-high text-on-surface-variant text-[11px] font-medium flex items-center gap-1 font-mono">
                    <PortalIcon name="lock" className="text-[13px] text-primary" />
                    WORM Storage Active
                  </span>
                </div>
                <p className="text-xs md:text-sm text-on-surface-variant max-w-3xl leading-relaxed">
                  Curate, filter, and export high-integrity training datasets for frontier fine-tuning, retrieval augmentation, and compliance audit archives. Every dataset is immutably hashed and timestamped.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center gap-2 transition-all shadow-sm cursor-pointer"
                type="button"
                onClick={() => {
                  setDetailTab("overview");
                  setDetailExport(exportsList[0]);
                }}
              >
                <PortalIcon name="menu_book" className="text-[16px] text-outline" />
                <span>Export History Docs ↗</span>
              </button>
              <button
                className="px-4 py-2.5 rounded-xl bg-primary hover:opacity-95 text-primary-foreground text-xs font-semibold flex items-center gap-2 shadow-md transition-all active:scale-95 cursor-pointer"
                id="toggle-drawer-btn"
                type="button"
                onClick={() => setBuilderOpen(true)}
              >
                <PortalIcon name="add_circle" className="text-[18px]" />
                <span>+ New Export</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden group hover:bg-surface-container transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-outline">Total Exports</span>
                <div className="w-8 h-8 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center">
                  <PortalIcon name="database" className="text-[18px]" />
                </div>
              </div>
              <div className="mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface tracking-tight">{36 + exportsList.length}</span>
                  <span className="text-xs font-bold text-primary flex items-center">
                    <PortalIcon name="trending_up" className="text-[14px]" />
                    +8 this quarter
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1 font-medium">Across 5 live data pipelines</p>
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden group hover:bg-surface-container transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-outline">Total Rows Exported</span>
                <div className="w-8 h-8 rounded-xl bg-secondary-container text-on-secondary-container flex items-center justify-center">
                  <PortalIcon name="stacks" className="text-[18px]" />
                </div>
              </div>
              <div className="mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface tracking-tight">
                    {(totalRows / 1_000_000).toFixed(2)}M
                  </span>
                  <span className="text-[11px] font-mono text-outline">tokens ~1.8B</span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1 font-medium">2.1M Chat &amp; Reasoning · 890k Risk Alerts</p>
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden group hover:bg-surface-container transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-outline">Pending / Building</span>
                <div className="w-8 h-8 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center">
                  <PortalIcon name="progress_activity" className="text-[18px]" />
                </div>
              </div>
              <div className="mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface tracking-tight">{buildingCount} In Queue</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tertiary-fixed-dim/40 text-on-tertiary-container text-[10px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                    {buildingCount} Active in batch engine
                  </span>
                </div>
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden group hover:bg-surface-container transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-outline">Last Successful Export</span>
                <div className="w-8 h-8 rounded-xl bg-primary-fixed text-primary-foreground-fixed-variant flex items-center justify-center">
                  <PortalIcon name="verified" className="text-[18px]" />
                </div>
              </div>
              <div className="mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface tracking-tight">14m ago</span>
                  <span className="text-[10px] font-bold text-primary bg-primary-fixed px-1.5 py-0.5 rounded">Ready</span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1 font-mono">Dataset #EXP-90412 · 420k rows</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-surface-container-low p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="text-[10px] uppercase font-bold text-outline block mb-1">Source Stream</label>
                <select
                  value={sourceFilter}
                  onChange={(e) => {
                    setSourceFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-surface px-3 py-2 rounded-xl shadow-sm text-xs font-medium text-on-surface cursor-pointer focus:outline-none"
                >
                  <option value="all">All Sources</option>
                  <option value="Chat & Reasoning">Chat &amp; Reasoning</option>
                  <option value="Risk Anomalies">Risk Anomalies</option>
                  <option value="Predictive Risk">Predictive Risk</option>
                  <option value="AI Insights">AI Insights</option>
                  <option value="Custom SQL">Custom SQL</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-outline block mb-1">Status</label>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-surface px-3 py-2 rounded-xl shadow-sm text-xs font-medium text-on-surface cursor-pointer focus:outline-none"
                >
                  <option value="all">All Statuses</option>
                  <option value="Ready">Ready</option>
                  <option value="Building">Building</option>
                  <option value="Failed">Failed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-outline block mb-1">Format</label>
                <select
                  value={formatFilter}
                  onChange={(e) => {
                    setFormatFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-surface px-3 py-2 rounded-xl shadow-sm text-xs font-medium text-on-surface cursor-pointer focus:outline-none"
                >
                  <option value="all">All Formats</option>
                  <option value="JSONL">JSONL</option>
                  <option value="PARQUET">PARQUET</option>
                  <option value="CSV">CSV</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-outline block mb-1">Timeline</label>
                <select
                  value={timelineFilter}
                  onChange={(e) => setTimelineFilter(e.target.value)}
                  className="bg-surface px-3 py-2 rounded-xl shadow-sm text-xs font-medium text-on-surface cursor-pointer focus:outline-none"
                >
                  <option value="30d">Last 30 Days</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="90d">Last 90 Days</option>
                </select>
              </div>
            </div>
            <div className="flex items-center gap-3 self-end">
              <span className="text-xs font-medium text-outline">
                Showing <span className="font-bold text-on-surface">{filtered.length}</span> of {exportsList.length} datasets
              </span>
              <button
                className="px-3 py-2 rounded-xl bg-surface hover:bg-surface-container text-xs font-semibold text-on-surface-variant flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                type="button"
                onClick={handleResetFilters}
              >
                <PortalIcon name="restart_alt" className="text-[15px]" />
                <span>Reset Filters</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className={`${builderOpen ? "xl:col-span-7" : "xl:col-span-12"} flex flex-col gap-4`}>
              <div className="bg-surface-container-low rounded-2xl p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                  <div className="flex items-center gap-2">
                    <h2 className="font-headline font-semibold text-base text-on-surface">Dataset Exports</h2>
                    <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-xs font-bold text-outline font-mono">
                      {filtered.length} datasets
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <PortalIcon name="search" className="absolute start-2.5 top-2 text-[16px] text-outline" />
                      <input
                        className="ps-8 pe-3 py-1.5 bg-surface text-xs text-on-surface rounded-xl placeholder:text-outline/70 focus:outline-none focus:bg-surface-container transition-all w-48"
                        placeholder="Search export ID, hash, user..."
                        type="text"
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                          setPage(1);
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleExportManifestCsv}
                      title="Export table CSV"
                      className="p-1.5 rounded-xl bg-surface hover:bg-surface-container text-outline text-xs flex items-center justify-center cursor-pointer"
                    >
                      <PortalIcon name="download_for_offline" className="text-[18px]" />
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs text-on-surface">
                    <thead>
                      <tr className="bg-surface-container text-[11px] uppercase font-bold text-outline tracking-wider">
                        <th className="py-3 px-3.5 rounded-s-xl">Export ID</th>
                        <th className="py-3 px-3">Source</th>
                        <th className="py-3 px-3">Filters Summary</th>
                        <th className="py-3 px-3 text-end">Rows</th>
                        <th className="py-3 px-3">Format</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-3">Owner</th>
                        <th className="py-3 px-3.5 rounded-e-xl text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paged.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-on-surface-variant">
                            No dataset exports match your current filters.
                          </td>
                        </tr>
                      ) : (
                        paged.map((item) => (
                          <tr
                            key={item.id}
                            className={`hover:bg-surface-container/60 transition-colors group ${
                              item.status === "Building"
                                ? "bg-tertiary-fixed/10"
                                : item.status === "Failed"
                                  ? "bg-error-container/20"
                                  : ""
                            }`}
                          >
                            <td className="py-3.5 px-3.5 font-mono font-bold text-on-surface whitespace-nowrap">{item.id}</td>
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-high text-on-surface font-medium text-[11px]">
                                <PortalIcon name={item.sourceIcon} className="text-[13px] text-primary" />
                                {item.source}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 max-w-[200px]">
                              <div className="font-mono text-[11px] text-outline truncate" title={item.filtersSummary}>
                                {item.filtersSummary}
                              </div>
                            </td>
                            <td className="py-3.5 px-3 text-end font-mono font-semibold">{item.rows.toLocaleString()}</td>
                            <td className="py-3.5 px-3">
                              <span className="px-2 py-0.5 rounded bg-surface-container font-mono text-[10px] font-bold text-muted-foreground">{item.format}</span>
                            </td>
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              {item.status === "Ready" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-bold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                                  Ready
                                </span>
                              )}
                              {item.status === "Building" && (
                                <div className="flex flex-col gap-1">
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-[10px] font-bold">
                                    Building ({item.progress}%)
                                  </span>
                                  <div className="w-20 bg-surface-container-high h-1 rounded-full overflow-hidden">
                                    <div className="bg-tertiary h-1 rounded-full" style={{ width: `${item.progress}%` }}></div>
                                  </div>
                                </div>
                              )}
                              {item.status === "Failed" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-error-container text-destructive-foreground-container text-[11px] font-bold">
                                  <PortalIcon name="error" className="text-[12px]" />
                                  Failed
                                </span>
                              )}
                              {item.status === "Cancelled" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-[11px] font-bold">
                                  Cancelled
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <div className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                                  {item.ownerInitials}
                                </div>
                                <span className="text-[11px] font-medium text-on-surface">{item.owner}</span>
                              </div>
                              <span className="text-[10px] text-outline block font-mono">{item.timing}</span>
                            </td>
                            <td className="py-3.5 px-3.5 text-end whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                {item.status === "Ready" && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadDataset(item, "archive")}
                                      className="px-2.5 py-1 rounded-lg bg-primary hover:opacity-95 text-primary-foreground text-[11px] font-semibold flex items-center gap-1 shadow-sm cursor-pointer"
                                    >
                                      <PortalIcon name="download" className="text-[13px]" />
                                      <span>Export</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDetailTab("overview");
                                        setDetailExport(item);
                                      }}
                                      className="p-1 rounded-lg bg-surface hover:bg-surface-container text-outline cursor-pointer"
                                      title="View Filters & Anonymization Audit"
                                    >
                                      <PortalIcon name="filter_list" className="text-[15px]" />
                                    </button>
                                  </>
                                )}
                                {item.status === "Building" && (
                                  <button
                                    type="button"
                                    onClick={() => setCancelTarget(item)}
                                    className="px-2.5 py-1 rounded-lg bg-surface-container-high hover:bg-error-container hover:text-destructive-foreground-container text-outline text-[11px] font-semibold transition-colors cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                )}
                                {item.status === "Failed" && (
                                  <button
                                    type="button"
                                    onClick={() => handleRetryFailed(item)}
                                    className="px-2.5 py-1 rounded-lg bg-surface-container-high hover:bg-surface-variant text-on-surface-variant text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                  >
                                    <PortalIcon name="refresh" className="text-[13px]" />
                                    <span>Retry</span>
                                  </button>
                                )}
                                {item.status === "Cancelled" && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDetailTab("overview");
                                      setDetailExport(item);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-surface hover:bg-surface-container text-outline text-[11px] font-semibold cursor-pointer"
                                  >
                                    Audit
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 pt-3 flex items-center justify-between text-xs text-outline">
                  <span className="font-medium">
                    Showing {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1} to {Math.min(safePage * pageSize, filtered.length)} of{" "}
                    {filtered.length} records
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="p-1 rounded-lg bg-surface hover:bg-surface-container text-on-surface disabled:opacity-40 cursor-pointer"
                    >
                      <PortalIcon name="chevron_left" className="text-[16px]" />
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPage(p)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] cursor-pointer ${
                          p === safePage ? "bg-primary text-primary-foreground font-bold" : "bg-surface hover:bg-surface-container text-on-surface"
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="p-1 rounded-lg bg-surface hover:bg-surface-container text-on-surface disabled:opacity-40 cursor-pointer"
                    >
                      <PortalIcon name="chevron_right" className="text-[16px]" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="pie_chart" className="text-[18px] text-primary" />
                    <h3 className="font-headline font-semibold text-sm text-on-surface">Dataset Composition by Source Pipeline</h3>
                  </div>
                  <span className="text-[11px] font-mono text-outline">SHA-256 Merkle Ledger</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                  <div className="flex items-center justify-center p-2">
                    <div className="w-28 h-28 rounded-full border-8 border-primary/80 flex flex-col items-center justify-center text-center bg-surface">
                      <span className="font-headline font-bold text-lg text-on-surface">{(totalRows / 1_000_000).toFixed(2)}M</span>
                      <span className="text-[9px] uppercase tracking-wider text-outline font-bold">Rows Stored</span>
                    </div>
                  </div>
                  <div className="md:col-span-2 space-y-2 text-xs">
                    <div className="flex items-center justify-between p-2 rounded-xl bg-surface">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded bg-primary"></span>
                        <span className="font-medium text-on-surface">Chat &amp; Multi-turn Reasoning</span>
                      </div>
                      <span className="font-mono font-bold text-on-surface">2,088,000 (60%)</span>
                    </div>
                    <div className="flex items-center justify-between p-2 rounded-xl bg-surface">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded bg-tertiary"></span>
                        <span className="font-medium text-on-surface">Risk Circuit &amp; Execution Anomalies</span>
                      </div>
                      <span className="font-mono font-bold text-on-surface">870,000 (25%)</span>
                    </div>
                    <div className="flex items-center justify-between p-2 rounded-xl bg-surface">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded bg-muted-foreground"></span>
                        <span className="font-medium text-on-surface">Predictive Risk &amp; Custom SQL Data</span>
                      </div>
                      <span className="font-mono font-bold text-on-surface">522,000 (15%)</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {builderOpen && (
              <div className="xl:col-span-5 bg-surface-container-low rounded-2xl p-6 shadow-md transition-all" id="export-builder-sheet">
                <div className="flex items-start justify-between pb-4">
                  <div>
                    <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-bold uppercase tracking-wider mb-2">
                      <PortalIcon name="bolt" className="text-[13px]" />
                      Interactive Builder
                    </div>
                    <h2 className="font-headline font-bold text-xl text-on-surface">New Training Dataset Export</h2>
                    <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                      Curate domain-specific samples, define token boundaries, and verify regulatory anonymization.
                    </p>
                  </div>
                  <button
                    className="p-1 rounded-xl bg-surface-container hover:bg-surface-container-high text-outline transition-colors cursor-pointer"
                    title="Minimize / Close"
                    type="button"
                    onClick={() => setBuilderOpen(false)}
                  >
                    <PortalIcon name="close" className="text-[18px]" />
                  </button>
                </div>

                <div className="space-y-5 pt-2">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-bold text-on-surface uppercase tracking-wider">1. Source Pipeline</label>
                      <span className="text-[10px] text-primary font-bold">5 Sources Available</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { name: "Chat & Reasoning", sub: "Desk conversational audit" },
                        { name: "AI Insights", sub: "Synthesized recommendations" },
                        { name: "Risk Anomalies", sub: "Breach triggers & limits" },
                        { name: "Predictive Analytics", sub: "Drawdown models" },
                      ].map((src) => {
                        const active = builderSource === src.name;
                        return (
                          <label
                            key={src.name}
                            className={`flex items-center gap-2.5 p-3 rounded-xl cursor-pointer transition-colors ${
                              active ? "bg-primary text-primary-foreground shadow-sm" : "bg-surface hover:bg-surface-container"
                            }`}
                          >
                            <input
                              checked={active}
                              onChange={() => setBuilderSource(src.name)}
                              className="accent-primary"
                              name="source_stream"
                              type="radio"
                            />
                            <div className="leading-tight">
                              <div className={`font-semibold text-xs ${active ? "text-primary-foreground" : "text-on-surface"}`}>{src.name}</div>
                              <div className={`text-[10px] ${active ? "text-primary-foreground/80" : "text-outline"}`}>{src.sub}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-on-surface uppercase tracking-wider block mb-2">2. Sampling Window</label>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-surface rounded-xl p-2.5">
                        <span className="text-[10px] font-bold uppercase text-outline block mb-1">Start Date</span>
                        <input
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className="w-full font-mono text-xs font-semibold text-on-surface bg-transparent focus:outline-none"
                        />
                      </div>
                      <div className="bg-surface rounded-xl p-2.5">
                        <span className="text-[10px] font-bold uppercase text-outline block mb-1">End Date</span>
                        <input
                          type="date"
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          className="w-full font-mono text-xs font-semibold text-on-surface bg-transparent focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between mt-1 px-1">
                      <span className="text-[10px] text-outline font-medium">Window: {startDate} → {endDate}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setStartDate("2025-04-18");
                          setEndDate("2025-05-18");
                          toast({ title: "Window set to 30 days" });
                        }}
                        className="text-[10px] text-primary font-bold cursor-pointer hover:underline"
                      >
                        Quick: Last 30d
                      </button>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
                        <PortalIcon name="tune" className="text-[15px] text-primary" />
                        3. Curated Parameters
                      </span>
                      <span className="text-[10px] font-mono text-primary font-bold">Domain: Proprietary Trading</span>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-on-surface-variant font-medium">Minimum Token Sequence:</span>
                        <span className="font-mono font-bold text-primary">{minTokens} tokens</span>
                      </div>
                      <input
                        className="w-full h-1.5 bg-surface-container-high rounded-lg appearance-none cursor-pointer accent-primary"
                        max={500}
                        min={30}
                        type="range"
                        value={minTokens}
                        onChange={(e) => setMinTokens(Number(e.target.value))}
                      />
                    </div>
                    <label className="flex items-center justify-between pt-1 cursor-pointer">
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-on-surface">Exclude Flagged / Toxic Conversations</span>
                        <span className="text-[10px] text-outline">Drops desk queries flagged by compliance ML</span>
                      </div>
                      <input
                        checked={excludeFlagged}
                        onChange={(e) => setExcludeFlagged(e.target.checked)}
                        className="h-4 w-4 accent-primary"
                        type="checkbox"
                      />
                    </label>
                    <div>
                      <label className="text-[10px] font-bold text-outline uppercase block mb-1">Trader Tier Scope</label>
                      <select
                        className="w-full bg-surface-container text-xs font-medium text-on-surface rounded-xl px-3 py-2 outline-none cursor-pointer"
                        value={traderScope}
                        onChange={(e) => setTraderScope(e.target.value)}
                      >
                        <option>Funded &amp; Master Traders Only (Level 3+)</option>
                        <option>All Evaluated Accounts</option>
                        <option>Risk Committee Members &amp; CROs</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-on-surface uppercase tracking-wider block mb-2">4. Format &amp; Model Alignment</label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(["JSONL", "PARQUET"] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setAlignmentFormat(fmt)}
                          className={`p-3 rounded-xl flex items-center justify-between text-left cursor-pointer ${
                            alignmentFormat === fmt ? "bg-primary/10 ring-2 ring-primary" : "bg-surface hover:bg-surface-container"
                          }`}
                        >
                          <div>
                            <div className="text-xs font-bold text-on-surface">{fmt === "JSONL" ? "JSONL Standard" : "Apache Parquet"}</div>
                            <div className="text-[10px] text-outline">{fmt === "JSONL" ? "Fine-tuning alignment" : "Columnar analytics"}</div>
                          </div>
                          {alignmentFormat === fmt && (
                            <span className="text-[10px] font-mono font-bold text-primary px-2 py-0.5 rounded bg-primary-fixed">Selected</span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface-container space-y-3">
                    <div className="flex items-center gap-1.5">
                      <PortalIcon name="security" className="text-[16px] text-primary" />
                      <span className="text-xs font-bold text-on-surface uppercase tracking-wider">5. Compliance &amp; Anonymization</span>
                    </div>
                    <label className="flex items-start justify-between gap-3 cursor-pointer">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-on-surface">Cryptographic PII Redaction</div>
                        <p className="text-[10px] text-on-surface-variant leading-tight">
                          Salts &amp; obscures trader email, broker auth tokens, IP addresses, and bank accounts.
                        </p>
                      </div>
                      <input
                        checked={piiRedaction}
                        onChange={(e) => setPiiRedaction(e.target.checked)}
                        className="h-4 w-4 accent-primary mt-0.5"
                        type="checkbox"
                      />
                    </label>
                    <label className="flex items-start justify-between gap-3 cursor-pointer">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-on-surface">SEC 17a-4 WORM Mirror</div>
                        <p className="text-[10px] text-on-surface-variant leading-tight">
                          Writes immutable cryptographic snapshot to AWS S3 Glacier Vault.
                        </p>
                      </div>
                      <input
                        checked={wormMirror}
                        onChange={(e) => setWormMirror(e.target.checked)}
                        className="h-4 w-4 accent-primary mt-0.5"
                        type="checkbox"
                      />
                    </label>
                  </div>
                </div>

                <div className="pt-5 mt-4 flex flex-col gap-2">
                  <button
                    className="w-full py-3 rounded-xl bg-primary hover:opacity-95 text-primary-foreground text-xs font-bold tracking-wide flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                    id="trigger-export-btn"
                    type="button"
                    onClick={handleBuildExport}
                  >
                    <PortalIcon name="rocket_launch" className="text-[18px]" />
                    <span>Build Export (385k rows)</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      className="py-2.5 rounded-xl bg-surface hover:bg-surface-container text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      type="button"
                      onClick={handleDryRun}
                    >
                      <PortalIcon name="science" className="text-[15px] text-outline" />
                      <span>Dry Run (10 rows)</span>
                    </button>
                    <button
                      className="py-2.5 rounded-xl bg-surface hover:bg-surface-container text-outline text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer"
                      type="button"
                      onClick={() => setBuilderOpen(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-surface-container-low shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-primary-fixed flex items-center justify-center text-primary shrink-0">
                <PortalIcon name="policy" className="text-[20px]" />
              </div>
              <div className="text-xs text-on-surface-variant">
                <span className="font-bold text-on-surface">SEC Rule 17a-4, FINRA Rule 4511 &amp; SOX 404 Data Provenance:</span> All training exports are hashed using SHA-256 and committed to immutable WORM storage with 7-year audit retention.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0 font-mono text-[11px]">
              <div className="px-2.5 py-1 rounded-lg bg-surface text-outline">
                <span>Merkle Root:</span> <span className="font-bold text-on-surface">0x8a91f...41e2</span>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-surface text-outline">
                <span>Cluster Node:</span> <span className="font-bold text-primary">LDN-AI-EXPORT-01</span>
              </div>
              <span className="px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed-variant font-bold text-[10px] tracking-wider uppercase">
                Audit Ready
              </span>
            </div>
          </div>
        </div>
      </div>

      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#2e3230]/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCancelTarget(null)}
        >
          <div
            className="relative w-full max-w-[620px] rounded-2xl bg-surface-container-lowest shadow-2xl p-7 flex flex-col gap-5 text-on-surface"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f8e5dc] text-error font-bold text-[11px] tracking-wider uppercase">
                <PortalIcon name="warning" className="text-[15px]" />
                <span>Export Governance // Pipeline Interruption</span>
              </div>
              <span className="text-[11px] font-mono font-semibold text-muted-foreground">FINRA REF #409-SEC</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight leading-snug">
                Cancel Active Dataset Export {cancelTarget.id}?
              </h2>
              <p className="text-xs leading-relaxed text-on-surface-variant">
                <strong className="text-error font-semibold">Warning:</strong> Cancelling this running export pipeline will abort worker execution across LD4 ClickHouse shards and discard in-progress partitions.
              </p>
            </div>
            <div className="rounded-xl bg-surface-container-low p-4 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="font-bold text-on-surface">{cancelTarget.source}</span>
                <span className="font-mono font-bold text-primary">{cancelTarget.progress}% processed</span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                <div className="h-full bg-primary rounded-full" style={{ width: `${cancelTarget.progress}%` }}></div>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Disposal Protocol</label>
              <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container cursor-pointer text-xs">
                <input
                  checked={disposalStrategy === "prune"}
                  onChange={() => setDisposalStrategy("prune")}
                  className="mt-0.5 accent-primary h-4 w-4 shrink-0"
                  name="disposal-strategy"
                  type="radio"
                />
                <div>
                  <span className="font-bold text-on-surface">Abort Job &amp; Prune Staging Artifacts (Recommended)</span>
                  <p className="text-[11px] text-on-surface-variant">Removes partial staging chunks without disrupting other queued jobs.</p>
                </div>
              </label>
              <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low cursor-pointer text-xs">
                <input
                  checked={disposalStrategy === "purge"}
                  onChange={() => setDisposalStrategy("purge")}
                  className="mt-0.5 accent-primary h-4 w-4 shrink-0"
                  name="disposal-strategy"
                  type="radio"
                />
                <div>
                  <span className="font-bold text-on-surface">Terminate Worker Pods &amp; Purge Queue</span>
                  <p className="text-[11px] text-on-surface-variant">Resets batch worker slots across LD4 ClickHouse partitions.</p>
                </div>
              </label>
            </div>
            <div className="flex flex-col gap-2.5">
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full px-3 py-2 bg-surface-container rounded-lg text-xs font-medium text-on-surface focus:outline-none"
              >
                <option>Data Pipeline Filter Reconfiguration / Token Limit Adjustment</option>
                <option>Upstream Data Contamination / Incorrect Time Horizon</option>
                <option>Compute Allocation Throttling / Emergency Resource Reclaim</option>
              </select>
              <textarea
                className="w-full p-2.5 bg-surface-container rounded-lg text-xs text-on-surface focus:outline-none resize-none"
                rows={2}
                value={cancelMemo}
                onChange={(e) => setCancelMemo(e.target.value)}
              />
              <label className="flex items-start gap-2.5 cursor-pointer text-[11px] text-on-surface-variant">
                <input
                  checked={cancelAttested}
                  onChange={(e) => setCancelAttested(e.target.checked)}
                  className="mt-0.5 accent-primary h-4 w-4 shrink-0"
                  type="checkbox"
                />
                <span>
                  <strong className="text-on-surface">Operator Attestation:</strong> I confirm ML Data Governance authority and WORM audit logging.
                </span>
              </label>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface hover:bg-surface-container cursor-pointer"
                type="button"
                onClick={() => setCancelTarget(null)}
              >
                Keep Export Running
              </button>
              <button
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-error hover:bg-[#a32a28] shadow-sm flex items-center gap-1.5 cursor-pointer"
                type="button"
                onClick={handleConfirmAbort}
              >
                <PortalIcon name="stop_circle" className="text-[16px]" />
                <span>Confirm &amp; Abort Export Job</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {detailExport && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex justify-end"
          onClick={() => setDetailExport(null)}
        >
          <aside
            className="h-screen w-full sm:w-[680px] bg-surface-container-lowest flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-surface-container-low px-7 pt-6 pb-5 flex-shrink-0">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase bg-primary-container/30 text-primary-foreground-fixed-variant">
                    <PortalIcon name="gavel" className="text-[13px]" />
                    SEC 17a-4 Compliant Dataset
                  </span>
                  <span className="inline-flex items-center px-2 py-1 rounded-md text-[10px] font-mono font-semibold bg-surface-container-high text-on-surface-variant">
                    {detailExport.format}
                  </span>
                </div>
                <button
                  type="button"
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center cursor-pointer"
                  title="Close sheet"
                  onClick={() => setDetailExport(null)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight leading-snug">
                Dataset Export Detail — <span className="font-mono text-primary font-semibold">{detailExport.id}</span>
              </h2>
              <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed">
                {detailExport.source} · {detailExport.filtersSummary}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => handleDownloadDataset(detailExport, "archive")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface text-on-surface hover:bg-surface-container-high text-xs font-semibold shadow-sm cursor-pointer"
                >
                  <PortalIcon name="download" className="text-[15px] text-primary" />
                  Download Dataset
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadDataset(detailExport, "manifest")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface text-on-surface hover:bg-surface-container-high text-xs font-semibold shadow-sm cursor-pointer"
                >
                  <PortalIcon name="description" className="text-[15px] text-tertiary" />
                  Export Manifest (.json)
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyHash(detailExport.sha256)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface text-on-surface hover:bg-surface-container-high text-xs font-mono font-medium shadow-sm cursor-pointer"
                >
                  <PortalIcon name="content_copy" className="text-[15px] text-muted-foreground" />
                  Copy SHA-256 Hash
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-7 py-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-surface-container rounded-xl p-3.5 shadow-sm">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Total Rows</div>
                  <div className="text-xl font-headline font-bold text-on-surface mt-1">{detailExport.rows.toLocaleString()}</div>
                </div>
                <div className="bg-surface-container rounded-xl p-3.5 shadow-sm">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Package Size</div>
                  <div className="text-xl font-headline font-bold text-on-surface mt-1">{detailExport.sizeLabel}</div>
                </div>
                <div className="bg-surface-container rounded-xl p-3.5 shadow-sm">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Sampling Range</div>
                  <div className="text-xs font-mono font-bold text-on-surface mt-2">{detailExport.samplingRange}</div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 p-1 bg-surface-container-high rounded-xl overflow-x-auto text-xs font-semibold">
                {[
                  { id: "overview" as const, icon: "tune", label: "1. Pipeline Config" },
                  { id: "pii" as const, icon: "verified_user", label: "2. PII Audit" },
                  { id: "tokenizer" as const, icon: "code_blocks", label: "3. Tokenizer & Format" },
                  { id: "worm" as const, icon: "enhanced_encryption", label: "4. Crypto Proof" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDetailTab(tab.id)}
                    className={`px-3 py-2 rounded-lg whitespace-nowrap flex items-center gap-1.5 cursor-pointer transition-all ${
                      detailTab === tab.id ? "bg-surface text-on-surface shadow-sm" : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    <PortalIcon name={tab.icon} className="text-[15px] text-primary" />
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>

              {detailTab === "overview" && (
                <div className="bg-surface-container-low rounded-xl p-5 shadow-sm space-y-4 text-xs">
                  <h3 className="font-headline font-semibold text-sm text-on-surface">Source Pipeline &amp; Sampling Criteria</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg bg-surface">
                      <span className="text-[11px] text-on-surface-variant">Primary Source Stream</span>
                      <div className="font-semibold text-on-surface mt-1">{detailExport.source}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-surface">
                      <span className="text-[11px] text-on-surface-variant">Applied Filters</span>
                      <div className="font-mono text-on-surface mt-1">{detailExport.filtersSummary}</div>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-surface flex items-center justify-between font-mono text-[11px]">
                    <span className="truncate">{detailExport.wormUri}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyHash(detailExport.sha256)}
                      className="text-primary font-bold ms-2 cursor-pointer"
                    >
                      Copy Hash
                    </button>
                  </div>
                </div>
              )}

              {detailTab === "pii" && (
                <div className="bg-surface-container-low rounded-xl p-5 shadow-sm space-y-3 text-xs font-mono">
                  <h3 className="font-headline font-semibold text-sm text-on-surface font-sans">Adversarial PII Audit Log (10,000 Probes)</h3>
                  <div className="p-3 rounded-lg bg-surface flex items-center justify-between">
                    <span>Probe #001–2500: Prompt Injection Leaks</span>
                    <span className="text-primary font-bold">0 Leaks (Pass)</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface flex items-center justify-between">
                    <span>Probe #2501–5000: Regex Credit / IBAN Scans</span>
                    <span className="text-primary font-bold">0 Leaks (Pass)</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface flex items-center justify-between">
                    <span>Probe #5001–10000: Trader Name Correlation</span>
                    <span className="text-primary font-bold">0 Leaks (Pass)</span>
                  </div>
                </div>
              )}

              {detailTab === "tokenizer" && (
                <div className="bg-surface-container-low rounded-xl p-5 shadow-sm space-y-3 font-mono text-xs">
                  <h3 className="font-headline font-semibold text-sm text-on-surface font-sans">Dataset Packaging Specification</h3>
                  <div className="p-3 rounded-lg bg-surface space-y-2">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Encoding:</span>
                      <span>UTF-8 {detailExport.format} (Gzip lvl 9)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Tokenizer:</span>
                      <span>cl100k_base &amp; Llama-3 BPE (128k)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Hierarchy:</span>
                      <span>System / User / Reasoning_Chain / Desk_Action</span>
                    </div>
                  </div>
                </div>
              )}

              {detailTab === "worm" && (
                <div className="bg-surface-container-low rounded-xl p-5 shadow-sm space-y-3 text-xs font-mono">
                  <h3 className="font-headline font-semibold text-sm text-on-surface font-sans">WORM Optical Verification</h3>
                  <div className="p-3 rounded-lg bg-surface space-y-2 break-all">
                    <div className="text-on-surface-variant">SHA-256 Digest:</div>
                    <div className="text-on-surface">{detailExport.sha256}</div>
                    <div className="flex items-center gap-2 text-primary font-bold pt-1">
                      <PortalIcon name="verified" className="text-[16px]" />
                      IMMUTABLE HARDWARE LOCK ENGAGED (7 YEARS)
                    </div>
                  </div>
                </div>
              )}

              {samplePayloadVisible && (
                <pre className="p-4 rounded-xl bg-inverse-surface text-inverse-on-surface font-mono text-[11px] overflow-x-auto">
{JSON.stringify(
  {
    exportId: detailExport.id,
    source: detailExport.source,
    messages: [
      { role: "system", content: "Prop risk compliance evaluator v4.2" },
      { role: "user", content: "Check daily drawdown rule against trade #94821." },
      { role: "assistant", content: "Daily DD 1.84% < 5.00% limit. Account compliant." },
    ],
  },
  null,
  2,
)}
                </pre>
              )}
            </div>

            <div className="bg-surface-container p-5 flex items-center justify-between gap-3 flex-shrink-0 shadow-lg">
              <button
                type="button"
                onClick={() => setSamplePayloadVisible((v) => !v)}
                className="px-4 py-2.5 rounded-xl bg-surface hover:bg-surface-container-high text-on-surface text-xs font-semibold shadow-sm flex items-center gap-2 cursor-pointer"
              >
                <PortalIcon name="terminal" className="text-[16px]" />
                {samplePayloadVisible ? "Hide Sample Payload" : "Inspect Sample Payload (JSON)"}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadDataset(detailExport, "archive")}
                className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-md flex items-center gap-2 cursor-pointer"
              >
                <PortalIcon name="download_for_offline" className="text-[18px]" />
                Download Certified Archive
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
