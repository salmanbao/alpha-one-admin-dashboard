"use client";

/**
 * Competitive Analysis — Institutional Prop-Firm Benchmark & Positioning Console.
 *
 * Replaces the static 5-card mock with live benchmarking against our active
 * Challenge Marketplace catalog, curated named prop-firm peer intel (FTMO,
 * FundedNext, Funding Pips, The5ers, E8 Markets, BrightFunded, FXIFY),
 * Trader Value Scoring (0–100), Win/Vulnerability Radar, Counter-Offer Margin
 * Simulator, persisted peer CRUD, RBAC, audit logging, and CSV export.
 */

import * as React from "react";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Star,
  Target,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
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
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  DRAWDOWN_MODEL_LABELS,
  PROGRAM_TYPE_LABELS,
  buildMarketplaceCatalog,
  type DrawdownModel,
  type MarketplaceProgramType,
} from "@/modules/challenges/challenge-marketplace-logic";
import { useChallengeMarketplaceState } from "@/modules/challenges/challenge-marketplace-store";
import { usePublishedChallengeTemplates } from "@/modules/challenges/challenge-templates-store";
import {
  buildCompetitiveCsvRows,
  computeCompetitiveKpis,
  computeEffectiveFee,
  computeFeePer10k,
  computeSegmentComparison,
  computeTraderValueScore,
  matchOurProgramForBenchmark,
  simulateCounterOffer,
  validateCompetitorForm,
  type CompetitiveAuditItem,
  type CompetitorBenchmarkRecord,
} from "@/modules/challenges/competitive-analysis-logic";
import {
  archiveCompetitorBenchmark,
  getEffectiveBenchmarks,
  resetCompetitiveBenchmarks,
  restoreCompetitorBenchmark,
  upsertCompetitorBenchmark,
  useCompetitiveAnalysisState,
} from "@/modules/challenges/competitive-analysis-store";

interface PeerFormDraft {
  id: string;
  firmName: string;
  programName: string;
  type: MarketplaceProgramType;
  accountSize: string;
  listPriceUsd: string;
  typicalPromoPct: string;
  phase1TargetPct: string;
  phase2TargetPct: string;
  dailyLossPct: string;
  maxDrawdownPct: string;
  drawdownModel: DrawdownModel;
  minTradingDays: string;
  maxDurationDays: string;
  maxSplitPct: string;
  payoutCadence: string;
  feeRefund: boolean;
  allowWeekend: boolean;
  allowNews: boolean;
  allowEa: boolean;
  platformsText: string;
  trustScore: string;
  lastVerified: string;
  notes: string;
  source: "seeded" | "custom";
}

function emptyPeerDraft(): PeerFormDraft {
  return {
    id: "",
    firmName: "",
    programName: "",
    type: "2-step",
    accountSize: "100000",
    listPriceUsd: "549",
    typicalPromoPct: "0",
    phase1TargetPct: "8",
    phase2TargetPct: "5",
    dailyLossPct: "5",
    maxDrawdownPct: "10",
    drawdownModel: "static",
    minTradingDays: "4",
    maxDurationDays: "0",
    maxSplitPct: "90",
    payoutCadence: "Bi-weekly",
    feeRefund: true,
    allowWeekend: true,
    allowNews: true,
    allowEa: true,
    platformsText: "MT5, cTrader",
    trustScore: "4.5",
    lastVerified: new Date().toISOString().slice(0, 10),
    notes: "",
    source: "custom",
  };
}

function draftFromRecord(r: CompetitorBenchmarkRecord): PeerFormDraft {
  return {
    id: r.id,
    firmName: r.firmName,
    programName: r.programName,
    type: r.type,
    accountSize: String(r.accountSize),
    listPriceUsd: String(r.listPriceUsd),
    typicalPromoPct: String(r.typicalPromoPct),
    phase1TargetPct: r.phase1TargetPct != null ? String(r.phase1TargetPct) : "",
    phase2TargetPct: r.phase2TargetPct != null ? String(r.phase2TargetPct) : "",
    dailyLossPct: String(r.dailyLossPct),
    maxDrawdownPct: String(r.maxDrawdownPct),
    drawdownModel: r.drawdownModel,
    minTradingDays: String(r.minTradingDays),
    maxDurationDays: String(r.maxDurationDays),
    maxSplitPct: String(r.maxSplitPct),
    payoutCadence: r.payoutCadence,
    feeRefund: r.feeRefund,
    allowWeekend: r.allowWeekend,
    allowNews: r.allowNews,
    allowEa: r.allowEa,
    platformsText: r.platforms.join(", "),
    trustScore: String(r.trustScore),
    lastVerified: r.lastVerified,
    notes: r.notes,
    source: r.source,
  };
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function CompetitiveAnalysisPage() {
  const { user, runtime, navigate } = usePlatform();
  const canManage = hasPermission(user, "challenge.update");
  const actorName = user?.name ?? user?.email ?? "Strategy Desk";
  const currency = runtime.tenant?.currency ?? "USD";

  // Live catalog & persisted peer benchmarks
  const publishedTemplates = usePublishedChallengeTemplates();
  const marketplaceState = useChallengeMarketplaceState();
  const compState = useCompetitiveAnalysisState();

  const ourCatalog = React.useMemo(
    () =>
      buildMarketplaceCatalog(
        publishedTemplates,
        marketplaceState.overridesById,
      ),
    [publishedTemplates, marketplaceState.overridesById],
  );

  const { active: activeBenchmarks, archived: archivedBenchmarks } =
    React.useMemo(() => getEffectiveBenchmarks(compState), [compState]);

  const kpis = React.useMemo(
    () => computeCompetitiveKpis(activeBenchmarks, ourCatalog),
    [activeBenchmarks, ourCatalog],
  );

  // Filters & tabs
  const [activeTab, setActiveTab] = React.useState("landscape");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<
    MarketplaceProgramType | "all"
  >("all");
  const [sizeFilter, setSizeFilter] = React.useState("all");

  // Segment Radar tab state
  const [radarSegment, setRadarSegment] =
    React.useState<MarketplaceProgramType>("2-step");
  const segmentComparison = React.useMemo(
    () => computeSegmentComparison(activeBenchmarks, ourCatalog, radarSegment),
    [activeBenchmarks, ourCatalog, radarSegment],
  );

  // Counter-offer simulator state
  const [simSegment, setSimSegment] =
    React.useState<MarketplaceProgramType>("2-step");
  const [simSize, setSimSize] = React.useState(100000);
  const [simProposedFee, setSimProposedFee] = React.useState(499);
  const [simProposedTarget, setSimProposedTarget] = React.useState(8);
  const [simProposedDd, setSimProposedDd] = React.useState(10);
  const [simProposedSplit, setSimProposedSplit] = React.useState(90);

  const simPeers = React.useMemo(
    () => activeBenchmarks.filter((b) => b.type === simSegment),
    [activeBenchmarks, simSegment],
  );
  const simBaseMatch = React.useMemo(() => {
    const sample = simPeers[0];
    if (!sample) return null;
    return matchOurProgramForBenchmark(
      { ...sample, accountSize: simSize },
      ourCatalog,
    );
  }, [simPeers, simSize, ourCatalog]);

  const simResult = React.useMemo(
    () =>
      simulateCounterOffer({
        peersInSegment: simPeers,
        accountSize: simSize,
        baseOurFee: simBaseMatch?.effectiveFeeUsd ?? 549,
        proposedFee: simProposedFee,
        baseTargetPct: simBaseMatch?.offer.phase1TargetPct ?? 8,
        proposedTargetPct: simProposedTarget,
        baseMaxDdPct: simBaseMatch?.offer.maxDrawdownPct ?? 10,
        proposedMaxDdPct: simProposedDd,
        proposedSplitPct: simProposedSplit,
      }),
    [
      simPeers,
      simSize,
      simBaseMatch,
      simProposedFee,
      simProposedTarget,
      simProposedDd,
      simProposedSplit,
    ],
  );

  // Dialogs
  const [selected, setSelected] =
    React.useState<CompetitorBenchmarkRecord | null>(null);
  const [peerDialogOpen, setPeerDialogOpen] = React.useState(false);
  const [peerDraft, setPeerDraft] = React.useState<PeerFormDraft>(() =>
    emptyPeerDraft(),
  );
  const [peerErrors, setPeerErrors] = React.useState<string[]>([]);

  const filteredPeers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeBenchmarks.filter((b) => {
      if (typeFilter !== "all" && b.type !== typeFilter) return false;
      if (sizeFilter !== "all" && String(b.accountSize) !== sizeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        b.firmName.toLowerCase().includes(q) ||
        b.programName.toLowerCase().includes(q) ||
        b.platforms.join(" ").toLowerCase().includes(q)
      );
    });
  }, [activeBenchmarks, typeFilter, sizeFilter, searchQuery]);

  const segmentMedianMap = React.useMemo(() => {
    const map = new Map<MarketplaceProgramType, number>();
    for (const seg of ["2-step", "1-step", "3-step", "instant"] as const) {
      map.set(
        seg,
        computeSegmentComparison(activeBenchmarks, ourCatalog, seg)
          .peerMedianPer10k,
      );
    }
    return map;
  }, [activeBenchmarks, ourCatalog]);

  /* ---------------- Handlers ---------------- */

  const openAddPeer = () => {
    setPeerDraft(emptyPeerDraft());
    setPeerErrors([]);
    setPeerDialogOpen(true);
  };

  const openEditPeer = (r: CompetitorBenchmarkRecord) => {
    setPeerDraft(draftFromRecord(r));
    setPeerErrors([]);
    setPeerDialogOpen(true);
  };

  const handleSavePeer = () => {
    const record: CompetitorBenchmarkRecord = {
      id: peerDraft.id || `peer-custom-${Date.now().toString(36)}`,
      firmName: peerDraft.firmName.trim(),
      programName: peerDraft.programName.trim(),
      type: peerDraft.type,
      accountSize: Number(peerDraft.accountSize),
      listPriceUsd: Number(peerDraft.listPriceUsd),
      typicalPromoPct: Number(peerDraft.typicalPromoPct) || 0,
      phase1TargetPct: peerDraft.phase1TargetPct.trim()
        ? Number(peerDraft.phase1TargetPct)
        : null,
      phase2TargetPct: peerDraft.phase2TargetPct.trim()
        ? Number(peerDraft.phase2TargetPct)
        : null,
      dailyLossPct: Number(peerDraft.dailyLossPct),
      maxDrawdownPct: Number(peerDraft.maxDrawdownPct),
      drawdownModel: peerDraft.drawdownModel,
      minTradingDays: Number(peerDraft.minTradingDays) || 0,
      maxDurationDays: Number(peerDraft.maxDurationDays) || 0,
      maxSplitPct: Number(peerDraft.maxSplitPct),
      payoutCadence: peerDraft.payoutCadence.trim() || "Bi-weekly",
      feeRefund: peerDraft.feeRefund,
      allowWeekend: peerDraft.allowWeekend,
      allowNews: peerDraft.allowNews,
      allowEa: peerDraft.allowEa,
      platforms: peerDraft.platformsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      trustScore: Number(peerDraft.trustScore),
      lastVerified:
        peerDraft.lastVerified || new Date().toISOString().slice(0, 10),
      notes: peerDraft.notes.trim(),
      source: peerDraft.source,
    };

    const errs = validateCompetitorForm(record);
    if (errs.length > 0) {
      setPeerErrors(errs);
      return;
    }

    upsertCompetitorBenchmark(record, actorName);
    toast({
      title: peerDraft.id ? "Peer benchmark updated" : "Peer benchmark added",
      description: `${record.firmName} — ${record.programName}`,
    });
    setPeerDialogOpen(false);
  };

  const handleExportCsv = () => {
    const rows = buildCompetitiveCsvRows(activeBenchmarks, ourCatalog);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`competitive-benchmarks-${stamp}.csv`, rows);
  };

  /* ---------------- Columns ---------------- */

  const peerColumns: Column<CompetitorBenchmarkRecord>[] = [
    {
      key: "firm",
      header: "Peer Firm & Program",
      cell: (b) => (
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelected(b)}
              className="font-semibold text-foreground hover:underline"
            >
              {b.firmName}
            </button>
            <span className="text-xs text-muted-foreground">
              {b.programName}
            </span>
            {b.source === "custom" && (
              <Badge variant="secondary" className="text-[10px]">
                Custom
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
              <Star className="h-3 w-3 fill-current" />
              {b.trustScore.toFixed(1)}
            </span>
            <span>· Verified {b.lastVerified}</span>
          </div>
        </div>
      ),
    },
    {
      key: "model",
      header: "Model & Size",
      cell: (b) => (
        <div className="space-y-0.5 text-xs">
          <Badge variant="outline" className="text-[10px]">
            {PROGRAM_TYPE_LABELS[b.type]}
          </Badge>
          <p className="font-mono text-[11px] text-muted-foreground">
            {formatCurrency(b.accountSize, currency)}
          </p>
        </div>
      ),
    },
    {
      key: "peerPrice",
      header: "Peer Fee",
      className: "text-right",
      cell: (b) => {
        const eff = computeEffectiveFee(b.listPriceUsd, b.typicalPromoPct);
        const per10k = computeFeePer10k(eff, b.accountSize);
        return (
          <div className="space-y-0.5 text-right tabular-nums">
            <div className="font-mono font-semibold">
              {formatCurrency(eff, currency)}
              {b.typicalPromoPct > 0 && (
                <span className="ml-1 text-[10px] text-emerald-600">
                  -{b.typicalPromoPct}%
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              ${per10k}/10K
            </p>
          </div>
        );
      },
    },
    {
      key: "ourPrice",
      header: "Our Live Match",
      className: "text-right",
      cell: (b) => {
        const match = matchOurProgramForBenchmark(b, ourCatalog);
        if (!match) {
          return <StatusBadge tone="muted">No live match</StatusBadge>;
        }
        return (
          <div className="flex flex-col items-end gap-0.5 tabular-nums">
            <span className="font-mono text-xs font-medium">
              ${match.feePer10k}/10K
            </span>
            <StatusBadge
              tone={
                match.priceDeltaPct <= 0
                  ? "success"
                  : match.priceDeltaPct <= 5
                    ? "info"
                    : "warning"
              }
            >
              {match.priceDeltaPct > 0 ? "+" : ""}
              {match.priceDeltaPct}% vs peer
            </StatusBadge>
          </div>
        );
      },
    },
    {
      key: "rules",
      header: "Rules & DD Model",
      cell: (b) => (
        <div className="space-y-0.5 text-xs">
          <p className="font-mono">
            {b.phase1TargetPct != null
              ? `${b.phase1TargetPct}%${b.phase2TargetPct != null ? `/${b.phase2TargetPct}%` : ""}`
              : "Instant"}{" "}
            · {b.dailyLossPct}% / {b.maxDrawdownPct}% DD
          </p>
          <p className="text-[11px] text-muted-foreground">
            {DRAWDOWN_MODEL_LABELS[b.drawdownModel]} · {b.maxSplitPct}% split
          </p>
        </div>
      ),
    },
    {
      key: "score",
      header: "Value Score",
      className: "text-center",
      cell: (b) => {
        const eff = computeEffectiveFee(b.listPriceUsd, b.typicalPromoPct);
        const per10k = computeFeePer10k(eff, b.accountSize);
        const score = computeTraderValueScore({
          feePer10k: per10k,
          peerMedianFeePer10k: segmentMedianMap.get(b.type) ?? per10k,
          phase1TargetPct: b.phase1TargetPct,
          maxDrawdownPct: b.maxDrawdownPct,
          drawdownModel: b.drawdownModel,
          minTradingDays: b.minTradingDays,
          maxSplitPct: b.maxSplitPct,
          feeRefund: b.feeRefund,
          allowWeekend: b.allowWeekend,
          allowNews: b.allowNews,
          allowEa: b.allowEa,
        });
        return (
          <span className="font-mono text-sm font-bold tabular-nums">
            {score}
          </span>
        );
      },
    },
    {
      key: "actions",
      header: "Controls",
      className: "text-right",
      cell: (b) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => setSelected(b)}
          >
            Breakdown
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            disabled={!canManage}
            title="Edit peer benchmark"
            onClick={() => openEditPeer(b)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground hover:text-destructive"
            disabled={!canManage}
            title="Archive peer benchmark"
            onClick={() => {
              archiveCompetitorBenchmark(
                b.id,
                `${b.firmName} — ${b.programName}`,
                actorName,
              );
              toast({ title: `Archived ${b.firmName} — ${b.programName}` });
            }}
          >
            <Archive className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const auditColumns: Column<CompetitiveAuditItem>[] = [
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
      className: "w-48",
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
      className: "w-32",
      cell: (a) => (
        <span className="text-xs text-muted-foreground">{a.actor}</span>
      ),
    },
  ];

  const selectedMatch = selected
    ? matchOurProgramForBenchmark(selected, ourCatalog)
    : null;

  return (
    <Page>
      <PageHeader
        title="Competitive Analysis"
        description="Benchmark our live marketplace catalog against top prop firms, diagnose pricing & rule gaps, and simulate counter-offers."
        icon={Zap}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!canManage}
              onClick={openAddPeer}
            >
              <Plus className="me-1 h-3.5 w-3.5" /> Add Peer Intel
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="me-1 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={() => navigate("challenge-wizard")}>
              New Challenge
              <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canManage && (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="flex items-center gap-2.5 py-3 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0 text-amber-600" />
              Read-only access: adding, editing, or archiving peer benchmarks requires{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-foreground">
                challenge.update
              </code>
              .
            </CardContent>
          </Card>
        )}

        {/* 4-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Tracked Peer Offers"
            value={`${kpis.trackedPeersCount}`}
            deltaLabel={`Across ${kpis.uniqueFirmsCount} competing prop firms`}
            icon={BarChart3}
          />
          <MetricCard
            label="Avg Price Position"
            value={`${kpis.avgPriceAdvantagePct > 0 ? "+" : ""}${kpis.avgPriceAdvantagePct.toFixed(1)}%`}
            deltaLabel="Our $/10K vs peer effective fees"
            icon={kpis.avgPriceAdvantagePct <= 0 ? TrendingDown : TrendingUp}
            tone={kpis.avgPriceAdvantagePct <= 0 ? "positive" : "warning"}
          />
          <MetricCard
            label="Competitiveness Index"
            value={`${kpis.competitivenessIndex}/100`}
            deltaLabel={`${kpis.winsCount} segment advantages`}
            icon={Target}
            tone={kpis.competitivenessIndex >= 65 ? "positive" : "warning"}
          />
          <MetricCard
            label="Segment Vulnerabilities"
            value={`${kpis.vulnerabilitiesCount}`}
            deltaLabel="Pricing or rule gaps vs peers"
            icon={AlertTriangle}
            tone={kpis.vulnerabilitiesCount > 0 ? "warning" : "positive"}
          />
        </div>

        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="space-y-4"
        >
          <TabsList className="grid w-full grid-cols-2 lg:grid-cols-4">
            <TabsTrigger value="landscape" className="gap-1.5 text-xs">
              <BarChart3 className="h-3.5 w-3.5" /> Peer Benchmark Matrix
            </TabsTrigger>
            <TabsTrigger value="gaps" className="gap-1.5 text-xs">
              <Shield className="h-3.5 w-3.5" /> Win / Vulnerability Radar
            </TabsTrigger>
            <TabsTrigger value="simulator" className="gap-1.5 text-xs">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Counter-Offer Simulator
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5 text-xs">
              <Archive className="h-3.5 w-3.5" /> Archived &amp; Audit
            </TabsTrigger>
          </TabsList>

          {/* ---------------------------------------------------------- */}
          {/* TAB 1: Peer Benchmark Matrix                                */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="landscape" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Competitive Landscape
                </CardTitle>
                <CardDescription>
                  Automatically matched against our live{" "}
                  <strong>Challenge Marketplace</strong> pricing and rules (effective fees include typical peer promos).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="relative w-full md:max-w-xs">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search firm, program, platform…"
                      className="pl-8"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "2-step", label: "2-Step" },
                          { id: "1-step", label: "1-Step" },
                          { id: "3-step", label: "3-Step" },
                          { id: "instant", label: "Instant" },
                        ] as const
                      ).map((pill) => (
                        <Button
                          key={pill.id}
                          size="sm"
                          variant={
                            typeFilter === pill.id ? "default" : "outline"
                          }
                          className="h-8 text-xs"
                          onClick={() => setTypeFilter(pill.id)}
                        >
                          {pill.label}
                        </Button>
                      ))}
                    </div>
                    <Select value={sizeFilter} onValueChange={setSizeFilter}>
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Sizes</SelectItem>
                        <SelectItem value="25000">$25K</SelectItem>
                        <SelectItem value="50000">$50K</SelectItem>
                        <SelectItem value="100000">$100K</SelectItem>
                        <SelectItem value="200000">$200K</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <DataTable
                  columns={peerColumns}
                  data={filteredPeers}
                  rowKey={(b) => b.id}
                  emptyTitle="No matching peer benchmarks"
                  emptyDescription="Adjust filters or add a custom competitor offer."
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 2: Segment Win / Vulnerability Radar                    */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="gaps" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(["2-step", "1-step", "3-step", "instant"] as const).map(
                  (seg) => (
                    <Button
                      key={seg}
                      size="sm"
                      variant={radarSegment === seg ? "default" : "outline"}
                      className="text-xs"
                      onClick={() => setRadarSegment(seg)}
                    >
                      {PROGRAM_TYPE_LABELS[seg]}
                    </Button>
                  ),
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("challenge-marketplace")}
                >
                  <ExternalLink className="me-1 h-3 w-3" /> Tune Marketplace
                </Button>
                <Button
                  size="sm"
                  onClick={() => navigate("challenge-wizard")}
                >
                  <Plus className="me-1 h-3 w-3" /> Launch Counter-Offer
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label="Peer Median $/10K"
                value={`$${segmentComparison.peerMedianPer10k}`}
                deltaLabel={
                  segmentComparison.cheapestPeer
                    ? `Lowest: ${segmentComparison.cheapestPeer.firmName}`
                    : "No peers tracked"
                }
              />
              <MetricCard
                label="Our Market Price Rank"
                value={
                  segmentComparison.ourPriceRank != null
                    ? `#${segmentComparison.ourPriceRank} / ${segmentComparison.peers.length + 1}`
                    : "No live offer"
                }
                deltaLabel={
                  segmentComparison.ourPriceDeltaPct != null
                    ? `${segmentComparison.ourPriceDeltaPct > 0 ? "+" : ""}${segmentComparison.ourPriceDeltaPct}% vs median`
                    : "Publish a program in this segment"
                }
                tone={
                  segmentComparison.ourPriceRank === 1
                    ? "positive"
                    : segmentComparison.ourPriceRank != null
                      ? "info"
                      : "warning"
                }
              />
              <MetricCard
                label="Our Trader Value Score"
                value={
                  segmentComparison.ourScore != null
                    ? `${segmentComparison.ourScore}/100`
                    : "—"
                }
                deltaLabel={`Peer avg: ${segmentComparison.peerAvgScore}/100`}
                tone={
                  segmentComparison.ourScore != null &&
                  segmentComparison.ourScore >= segmentComparison.peerAvgScore
                    ? "positive"
                    : "warning"
                }
              />
              <MetricCard
                label="Matched Program"
                value={segmentComparison.ourMatch?.offer.name ?? "None"}
                deltaLabel={
                  segmentComparison.ourMatch
                    ? `$${segmentComparison.ourMatch.feePer10k}/10K live`
                    : "Coverage gap detected"
                }
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Dimension-by-Dimension Positioning —{" "}
                  {PROGRAM_TYPE_LABELS[radarSegment]}
                </CardTitle>
                <CardDescription>
                  Automated classification across pricing, drawdown rules, speed, split, refund policy, and trading permissions.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {segmentComparison.gaps.map((gap) => (
                  <div
                    key={gap.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-foreground">
                        {gap.dimension}
                      </p>
                      <p className="text-muted-foreground">{gap.summary}</p>
                    </div>
                    <StatusBadge
                      tone={
                        gap.status === "win"
                          ? "success"
                          : gap.status === "vulnerability"
                            ? "warning"
                            : "info"
                      }
                    >
                      {gap.status}
                    </StatusBadge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 3: Counter-Offer & Margin Simulator                     */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="simulator" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Proposed Counter-Offer Parameters
                  </CardTitle>
                  <CardDescription>
                    Model fee undercuts or rule loosening against peers before publishing changes.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Segment</Label>
                      <Select
                        value={simSegment}
                        onValueChange={(v) =>
                          setSimSegment(v as MarketplaceProgramType)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(
                            ["2-step", "1-step", "3-step", "instant"] as const
                          ).map((s) => (
                            <SelectItem key={s} value={s}>
                              {PROGRAM_TYPE_LABELS[s]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Account Size</Label>
                      <Select
                        value={String(simSize)}
                        onValueChange={(v) => setSimSize(Number(v))}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[25000, 50000, 100000, 200000].map((sz) => (
                            <SelectItem key={sz} value={String(sz)}>
                              {formatCurrency(sz, currency)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="sim-fee">Proposed Fee ($)</Label>
                      <Input
                        id="sim-fee"
                        type="number"
                        min={1}
                        value={simProposedFee}
                        onChange={(e) =>
                          setSimProposedFee(Number(e.target.value) || 0)
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sim-target">Phase 1 Target %</Label>
                      <Input
                        id="sim-target"
                        type="number"
                        min={1}
                        max={25}
                        step="0.5"
                        value={simProposedTarget}
                        onChange={(e) =>
                          setSimProposedTarget(Number(e.target.value) || 1)
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sim-dd">Max Drawdown %</Label>
                      <Input
                        id="sim-dd"
                        type="number"
                        min={2}
                        max={20}
                        step="0.5"
                        value={simProposedDd}
                        onChange={(e) =>
                          setSimProposedDd(Number(e.target.value) || 2)
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sim-split">Max Profit Split %</Label>
                      <Input
                        id="sim-split"
                        type="number"
                        min={50}
                        max={100}
                        value={simProposedSplit}
                        onChange={(e) =>
                          setSimProposedSplit(Number(e.target.value) || 80)
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      Elasticity &amp; Margin Forecast
                    </CardTitle>
                    <CardDescription>
                      Deterministic unit-economics proxy per 100 storefront visitors.
                    </CardDescription>
                  </div>
                  <StatusBadge
                    tone={
                      simResult.recommendation === "accretive"
                        ? "success"
                        : simResult.recommendation === "margin-dilutive"
                          ? "danger"
                          : "info"
                    }
                  >
                    {simResult.recommendation}
                  </StatusBadge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-md border bg-muted/20 p-3">
                      <p className="text-[11px] text-muted-foreground">
                        New Market Rank
                      </p>
                      <p className="font-mono text-xl font-bold tabular-nums">
                        #{simResult.newMarketRank} / {simResult.totalInSegment}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        ${simResult.proposedPer10k}/10K ({simResult.deltaVsMedianPct > 0 ? "+" : ""}
                        {simResult.deltaVsMedianPct}% vs median)
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/20 p-3">
                      <p className="text-[11px] text-muted-foreground">
                        Est. Conversion Lift
                      </p>
                      <p className="font-mono text-xl font-bold tabular-nums">
                        {simResult.estimatedConversionLiftPct > 0 ? "+" : ""}
                        {simResult.estimatedConversionLiftPct}%
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Price &amp; rule elasticity model
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/20 p-3">
                      <p className="text-[11px] text-muted-foreground">
                        Est. Pass Rate
                      </p>
                      <p className="font-mono text-xl font-bold tabular-nums">
                        {simResult.estimatedPassRatePct}%
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Calibrated on target/DD ratio
                      </p>
                    </div>
                    <div className="rounded-md border bg-muted/20 p-3">
                      <p className="text-[11px] text-muted-foreground">
                        Expected Margin Delta
                      </p>
                      <p
                        className={`font-mono text-xl font-bold tabular-nums ${
                          simResult.marginIndexDeltaPct >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {simResult.marginIndexDeltaPct > 0 ? "+" : ""}
                        {simResult.marginIndexDeltaPct}%
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Relative to current live baseline
                      </p>
                    </div>
                  </div>
                  <Button
                    className="w-full gap-1.5"
                    onClick={() => navigate("challenge-wizard")}
                  >
                    Build Counter-Offer in Challenge Wizard
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 4: Archived Peers & Audit Log                           */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="audit" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Archived Competitor Benchmarks ({archivedBenchmarks.length})
                  </CardTitle>
                  <CardDescription>
                    Restore archived peer records or reset the intelligence library to curated seeds.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canManage}
                  onClick={() => {
                    resetCompetitiveBenchmarks(actorName);
                    toast({ title: "Reset benchmarks to curated seed list" });
                  }}
                >
                  <RotateCcw className="me-1 h-3.5 w-3.5" /> Reset Benchmarks
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {archivedBenchmarks.length === 0 ? (
                  <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                    No archived peer benchmarks.
                  </p>
                ) : (
                  archivedBenchmarks.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between rounded-md border bg-muted/20 p-3 text-xs"
                    >
                      <span>
                        <strong>{b.firmName}</strong> — {b.programName} (
                        {PROGRAM_TYPE_LABELS[b.type]},{" "}
                        {formatCurrency(b.accountSize, currency)})
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        disabled={!canManage}
                        onClick={() => {
                          restoreCompetitorBenchmark(
                            b.id,
                            `${b.firmName} — ${b.programName}`,
                            actorName,
                          );
                          toast({ title: `Restored ${b.firmName}` });
                        }}
                      >
                        Restore
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Competitive Intelligence Audit Log
                </CardTitle>
                <CardDescription>
                  Tracks all peer intel additions, edits, archival, and benchmark resets.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={auditColumns}
                  data={compState.auditHistory}
                  rowKey={(a) => a.id}
                  emptyTitle="No intelligence edits recorded yet"
                  emptyDescription="Add or edit a peer benchmark to record an audit trail entry."
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* ------------------------------------------------------------ */}
      {/* Benchmark Breakdown Dialog (preserves /Benchmark Breakdown/)  */}
      {/* ------------------------------------------------------------ */}
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
      >
        <DialogContent className="sm:max-w-xl">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {selected.firmName} {selected.programName} — Benchmark Breakdown
                </DialogTitle>
                <DialogDescription>
                  Side-by-side comparison for{" "}
                  {formatCurrency(selected.accountSize, currency)}{" "}
                  {PROGRAM_TYPE_LABELS[selected.type]} · Verified{" "}
                  {selected.lastVerified} · Trustpilot{" "}
                  {selected.trustScore.toFixed(1)}/5.0.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 py-1 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                      {selected.firmName} Effective Fee
                    </p>
                    <p className="font-mono text-lg font-bold tabular-nums">
                      {formatCurrency(
                        computeEffectiveFee(
                          selected.listPriceUsd,
                          selected.typicalPromoPct,
                        ),
                        currency,
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      $
                      {computeFeePer10k(
                        computeEffectiveFee(
                          selected.listPriceUsd,
                          selected.typicalPromoPct,
                        ),
                        selected.accountSize,
                      )}
                      /10K{" "}
                      {selected.typicalPromoPct > 0
                        ? `(after -${selected.typicalPromoPct}% promo)`
                        : "(list price)"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                      Our Live Matched Offer
                    </p>
                    {selectedMatch ? (
                      <>
                        <p className="font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(
                            selectedMatch.effectiveFeeUsd,
                            currency,
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {selectedMatch.offer.name} · $
                          {selectedMatch.feePer10k}/10K (
                          {selectedMatch.priceDeltaPct > 0 ? "+" : ""}
                          {selectedMatch.priceDeltaPct}%)
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No live match in catalog
                      </p>
                    )}
                  </div>
                </div>

                <div className="divide-y rounded-lg border text-xs">
                  <div className="flex justify-between px-3 py-2">
                    <span className="text-muted-foreground">Profit Target</span>
                    <span className="font-mono font-medium">
                      {selected.phase1TargetPct != null
                        ? `${selected.phase1TargetPct}%${selected.phase2TargetPct != null ? ` / ${selected.phase2TargetPct}%` : ""}`
                        : "Instant"}{" "}
                      vs{" "}
                      {selectedMatch?.offer.phase1TargetPct != null
                        ? `${selectedMatch.offer.phase1TargetPct}%${selectedMatch.offer.phase2TargetPct != null ? ` / ${selectedMatch.offer.phase2TargetPct}%` : ""}`
                        : selectedMatch
                          ? "Instant"
                          : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between px-3 py-2">
                    <span className="text-muted-foreground">Daily / Max DD</span>
                    <span className="font-mono font-medium">
                      {selected.dailyLossPct}% / {selected.maxDrawdownPct}% (
                      {DRAWDOWN_MODEL_LABELS[selected.drawdownModel]}) vs{" "}
                      {selectedMatch
                        ? `${selectedMatch.offer.dailyLossPct}% / ${selectedMatch.offer.maxDrawdownPct}% (${DRAWDOWN_MODEL_LABELS[selectedMatch.offer.drawdownModel]})`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between px-3 py-2">
                    <span className="text-muted-foreground">
                      Min Days / Split / Cadence
                    </span>
                    <span className="font-medium">
                      {selected.minTradingDays}d · {selected.maxSplitPct}% ·{" "}
                      {selected.payoutCadence}
                    </span>
                  </div>
                  <div className="flex justify-between px-3 py-2">
                    <span className="text-muted-foreground">
                      Weekend / News / EA / Refund
                    </span>
                    <span className="font-medium">
                      {selected.allowWeekend ? "Yes" : "No"} /{" "}
                      {selected.allowNews ? "Yes" : "No"} /{" "}
                      {selected.allowEa ? "Yes" : "No"} /{" "}
                      {selected.feeRefund ? "Refundable" : "No"}
                    </span>
                  </div>
                </div>

                {selected.notes && (
                  <p className="rounded-md bg-muted/30 p-2.5 text-xs text-muted-foreground">
                    <strong className="text-foreground">Analyst Note:</strong>{" "}
                    {selected.notes}
                  </p>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>
                  Close
                </Button>
                <Button
                  onClick={() => {
                    setSelected(null);
                    navigate("challenge-wizard");
                  }}
                >
                  Create Counter-Offer Challenge
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------ */}
      {/* Add / Edit Peer Intel Dialog                                  */}
      {/* ------------------------------------------------------------ */}
      <Dialog open={peerDialogOpen} onOpenChange={setPeerDialogOpen}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {peerDraft.id ? "Edit Peer Benchmark" : "Add Peer Intelligence"}
            </DialogTitle>
            <DialogDescription>
              Saved records persist locally and feed the benchmark matrix, radar, and counter-offer simulator.
            </DialogDescription>
          </DialogHeader>

          {peerErrors.length > 0 && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
              <ul className="list-disc pl-4">
                {peerErrors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Firm Name</Label>
              <Input
                value={peerDraft.firmName}
                onChange={(e) =>
                  setPeerDraft((p) => ({ ...p, firmName: e.target.value }))
                }
                placeholder="e.g. FTMO"
              />
            </div>
            <div className="space-y-1">
              <Label>Program Name</Label>
              <Input
                value={peerDraft.programName}
                onChange={(e) =>
                  setPeerDraft((p) => ({ ...p, programName: e.target.value }))
                }
                placeholder="e.g. 2-Step Standard"
              />
            </div>
            <div className="space-y-1">
              <Label>Program Type</Label>
              <Select
                value={peerDraft.type}
                onValueChange={(v) =>
                  setPeerDraft((p) => ({
                    ...p,
                    type: v as MarketplaceProgramType,
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2-step">2-Step</SelectItem>
                  <SelectItem value="1-step">1-Step</SelectItem>
                  <SelectItem value="3-step">3-Step</SelectItem>
                  <SelectItem value="instant">Instant Funded</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Drawdown Model</Label>
              <Select
                value={peerDraft.drawdownModel}
                onValueChange={(v) =>
                  setPeerDraft((p) => ({
                    ...p,
                    drawdownModel: v as DrawdownModel,
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="static">Static</SelectItem>
                  <SelectItem value="eod_trailing">EOD Trailing</SelectItem>
                  <SelectItem value="intraday_trailing">
                    Intraday Trailing
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Account Size ($)</Label>
              <Input
                type="number"
                value={peerDraft.accountSize}
                onChange={(e) =>
                  setPeerDraft((p) => ({ ...p, accountSize: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>List Price ($)</Label>
              <Input
                type="number"
                value={peerDraft.listPriceUsd}
                onChange={(e) =>
                  setPeerDraft((p) => ({ ...p, listPriceUsd: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Typical Promo %</Label>
              <Input
                type="number"
                value={peerDraft.typicalPromoPct}
                onChange={(e) =>
                  setPeerDraft((p) => ({
                    ...p,
                    typicalPromoPct: e.target.value,
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Max Profit Split %</Label>
              <Input
                type="number"
                value={peerDraft.maxSplitPct}
                onChange={(e) =>
                  setPeerDraft((p) => ({ ...p, maxSplitPct: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Daily Loss %</Label>
              <Input
                type="number"
                step="0.5"
                value={peerDraft.dailyLossPct}
                onChange={(e) =>
                  setPeerDraft((p) => ({ ...p, dailyLossPct: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Max Drawdown %</Label>
              <Input
                type="number"
                step="0.5"
                value={peerDraft.maxDrawdownPct}
                onChange={(e) =>
                  setPeerDraft((p) => ({
                    ...p,
                    maxDrawdownPct: e.target.value,
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Phase 1 Target % (blank = instant)</Label>
              <Input
                type="number"
                value={peerDraft.phase1TargetPct}
                onChange={(e) =>
                  setPeerDraft((p) => ({
                    ...p,
                    phase1TargetPct: e.target.value,
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Trust Score (1.0–5.0)</Label>
              <Input
                type="number"
                step="0.1"
                value={peerDraft.trustScore}
                onChange={(e) =>
                  setPeerDraft((p) => ({ ...p, trustScore: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
            <label className="flex items-center gap-2 text-xs">
              <Switch
                checked={peerDraft.feeRefund}
                onCheckedChange={(v) =>
                  setPeerDraft((p) => ({ ...p, feeRefund: v }))
                }
              />
              Fee Refund
            </label>
            <label className="flex items-center gap-2 text-xs">
              <Switch
                checked={peerDraft.allowWeekend}
                onCheckedChange={(v) =>
                  setPeerDraft((p) => ({ ...p, allowWeekend: v }))
                }
              />
              Weekend
            </label>
            <label className="flex items-center gap-2 text-xs">
              <Switch
                checked={peerDraft.allowNews}
                onCheckedChange={(v) =>
                  setPeerDraft((p) => ({ ...p, allowNews: v }))
                }
              />
              News
            </label>
            <label className="flex items-center gap-2 text-xs">
              <Switch
                checked={peerDraft.allowEa}
                onCheckedChange={(v) =>
                  setPeerDraft((p) => ({ ...p, allowEa: v }))
                }
              />
              EAs
            </label>
          </div>

          <div className="space-y-1">
            <Label>Analyst Notes</Label>
            <Textarea
              rows={2}
              value={peerDraft.notes}
              onChange={(e) =>
                setPeerDraft((p) => ({ ...p, notes: e.target.value }))
              }
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPeerDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSavePeer}>Save Peer Benchmark</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
