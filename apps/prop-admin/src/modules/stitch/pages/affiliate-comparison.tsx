"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type MetricKey = "clicks" | "uniques" | "conversions" | "cr" | "revenue" | "commission" | "roi";
type TimeframeKey = "7d" | "30d" | "90d" | "custom";
type ChartMetricKey = "revenue" | "conversions" | "clicks";

interface AffiliatePartner {
  id: string;
  name: string;
  initials: string;
  handle: string;
  tier: "Platinum" | "Gold" | "Silver" | "Bronze";
  color: string;
  volShare: string;
  clicks: number;
  uniques: number;
  bounceRate: number;
  conversions: number;
  cr: number;
  repeatPurchasePct: number;
  revenue: number;
  aov: number;
  commission: number;
  effectiveCommRate: number;
  cpa: number;
  roi: number;
  momDelta: string;
  trendPath: string;
  campaigns: number;
}

interface MatrixRowDef {
  id: string;
  group: "TRAFFIC & AUDIENCE INGRESS" | "ACQUISITION EFFICIENCY & CONVERSIONS" | "FINANCIAL PERFORMANCE & NET MONETIZATION";
  filterKey: MetricKey;
  label: string;
  higherIsBetter: boolean;
  getRaw: (a: AffiliatePartner, mult: number) => number;
  format: (val: number) => string;
  varianceLabel: (peers: AffiliatePartner[], mult: number) => string;
  cohortAvgLabel: string;
  unitLabel: string;
}

const ALL_AFFILIATES: AffiliatePartner[] = [
  {
    id: "UID-8012",
    name: "Alpha Capital Media",
    initials: "AC",
    handle: "@alphacap",
    tier: "Platinum",
    color: "#4a7c59",
    volShare: "46.2%",
    clicks: 47435,
    uniques: 36120,
    bounceRate: 18.4,
    conversions: 1480,
    cr: 3.12,
    repeatPurchasePct: 28.4,
    revenue: 216400,
    aov: 146.21,
    commission: 43280,
    effectiveCommRate: 20.0,
    cpa: 29.24,
    roi: 5.0,
    momDelta: "+18.4% MoM",
    trendPath: "M0 24 Q10 20, 20 22 T40 16 T60 12 T80 8 T100 4",
    campaigns: 6,
  },
  {
    id: "UID-4419",
    name: "London Trading Desk",
    initials: "LT",
    handle: "@londontrades",
    tier: "Gold",
    color: "#b45309",
    volShare: "31.8%",
    clicks: 38174,
    uniques: 29400,
    bounceRate: 24.1,
    conversions: 920,
    cr: 2.41,
    repeatPurchasePct: 34.6,
    revenue: 148800,
    aov: 161.74,
    commission: 22320,
    effectiveCommRate: 15.0,
    cpa: 38.4,
    roi: 6.67,
    momDelta: "+9.2% MoM",
    trendPath: "M0 20 Q20 24, 35 18 T70 14 T85 10 T100 8",
    campaigns: 5,
  },
  {
    id: "UID-9921",
    name: "Apex Forex Reviews",
    initials: "AF",
    handle: "@apexforex",
    tier: "Silver",
    color: "#1d4ed8",
    volShare: "22.0%",
    clicks: 25850,
    uniques: 20890,
    bounceRate: 21.0,
    conversions: 742,
    cr: 2.87,
    repeatPurchasePct: 22.1,
    revenue: 103050,
    aov: 138.88,
    commission: 8550,
    effectiveCommRate: 8.3,
    cpa: 32.1,
    roi: 12.05,
    momDelta: "+14.1% MoM",
    trendPath: "M0 26 Q15 22, 30 20 T60 17 T80 13 T100 9",
    campaigns: 3,
  },
  {
    id: "UID-5102",
    name: "QuantDesk Global",
    initials: "QG",
    handle: "@quantdesk",
    tier: "Platinum",
    color: "#7c3aed",
    volShare: "26.4%",
    clicks: 41200,
    uniques: 32900,
    bounceRate: 17.8,
    conversions: 1088,
    cr: 2.64,
    repeatPurchasePct: 31.2,
    revenue: 184200,
    aov: 169.3,
    commission: 23465,
    effectiveCommRate: 12.7,
    cpa: 21.57,
    roi: 7.85,
    momDelta: "+21.6% MoM",
    trendPath: "M0 22 Q18 18, 36 14 T72 10 T100 5",
    campaigns: 4,
  },
  {
    id: "UID-3891",
    name: "Nordic Signals ApS",
    initials: "NS",
    handle: "@nordicsignals",
    tier: "Gold",
    color: "#0f766e",
    volShare: "19.5%",
    clicks: 28900,
    uniques: 23400,
    bounceRate: 19.2,
    conversions: 881,
    cr: 3.05,
    repeatPurchasePct: 29.8,
    revenue: 128450,
    aov: 145.8,
    commission: 15819,
    effectiveCommRate: 12.3,
    cpa: 17.95,
    roi: 8.12,
    momDelta: "+16.3% MoM",
    trendPath: "M0 25 Q20 20, 40 17 T80 11 T100 6",
    campaigns: 2,
  },
  {
    id: "UID-7714",
    name: "Prop Hub Europe",
    initials: "PH",
    handle: "@prophub",
    tier: "Gold",
    color: "#be123c",
    volShare: "16.8%",
    clicks: 30400,
    uniques: 22950,
    bounceRate: 22.7,
    conversions: 745,
    cr: 2.45,
    repeatPurchasePct: 25.0,
    revenue: 112900,
    aov: 151.54,
    commission: 17640,
    effectiveCommRate: 15.6,
    cpa: 23.68,
    roi: 6.4,
    momDelta: "+11.0% MoM",
    trendPath: "M0 23 Q15 21, 35 16 T75 12 T100 9",
    campaigns: 3,
  },
  {
    id: "UID-9204",
    name: "Falcon Trade Capital",
    initials: "FT",
    handle: "@falcontrade",
    tier: "Silver",
    color: "#4338ca",
    volShare: "14.1%",
    clicks: 26800,
    uniques: 20100,
    bounceRate: 25.4,
    conversions: 576,
    cr: 2.15,
    repeatPurchasePct: 20.5,
    revenue: 94300,
    aov: 163.72,
    commission: 15983,
    effectiveCommRate: 16.9,
    cpa: 27.75,
    roi: 5.9,
    momDelta: "+6.4% MoM",
    trendPath: "M0 26 Q25 22, 45 19 T80 15 T100 11",
    campaigns: 1,
  },
  {
    id: "UID-6180",
    name: "Zurich FX Partners",
    initials: "ZF",
    handle: "@zurichfx",
    tier: "Bronze",
    color: "#0369a1",
    volShare: "13.2%",
    clicks: 22100,
    uniques: 17900,
    bounceRate: 20.3,
    conversions: 614,
    cr: 2.78,
    repeatPurchasePct: 27.4,
    revenue: 88500,
    aov: 144.14,
    commission: 14390,
    effectiveCommRate: 16.3,
    cpa: 23.44,
    roi: 6.15,
    momDelta: "+12.8% MoM",
    trendPath: "M0 24 Q20 19, 40 16 T75 13 T100 8",
    campaigns: 2,
  },
];

const MATRIX_ROWS: MatrixRowDef[] = [
  {
    id: "total-clicks",
    group: "TRAFFIC & AUDIENCE INGRESS",
    filterKey: "clicks",
    label: "Total Ingress Clicks",
    higherIsBetter: true,
    getRaw: (a, m) => Math.round(a.clicks * m),
    format: (v) => v.toLocaleString("en-US"),
    varianceLabel: (peers, m) => {
      const vals = peers.map((p) => Math.round(p.clicks * m));
      const max = Math.max(...vals);
      const min = Math.min(...vals);
      return min > 0 ? `+${(((max - min) / min) * 100).toFixed(1)}% top vs min` : "—";
    },
    cohortAvgLabel: "34,200 avg",
    unitLabel: "Clicks",
  },
  {
    id: "unique-clicks",
    group: "TRAFFIC & AUDIENCE INGRESS",
    filterKey: "uniques",
    label: "Unique Ingress Clicks",
    higherIsBetter: true,
    getRaw: (a, m) => Math.round(a.uniques * m),
    format: (v) => v.toLocaleString("en-US"),
    varianceLabel: () => "76.1% unique ratio avg",
    cohortAvgLabel: "26,400 avg",
    unitLabel: "Unique Visitors",
  },
  {
    id: "bounce-rate",
    group: "TRAFFIC & AUDIENCE INGRESS",
    filterKey: "clicks",
    label: "Bounce Rate on Landing",
    higherIsBetter: false,
    getRaw: (a) => a.bounceRate,
    format: (v) => `${v.toFixed(1)}%`,
    varianceLabel: (peers) => {
      const vals = peers.map((p) => p.bounceRate);
      return `-${(Math.max(...vals) - Math.min(...vals)).toFixed(1)}% spread`;
    },
    cohortAvgLabel: "21.8% avg",
    unitLabel: "Bounce %",
  },
  {
    id: "funded-conversions",
    group: "ACQUISITION EFFICIENCY & CONVERSIONS",
    filterKey: "conversions",
    label: "Total Funded Conversions",
    higherIsBetter: true,
    getRaw: (a, m) => Math.round(a.conversions * m),
    format: (v) => v.toLocaleString("en-US"),
    varianceLabel: (peers, m) =>
      `${peers.reduce((s, p) => s + Math.round(p.conversions * m), 0).toLocaleString()} total cohort`,
    cohortAvgLabel: "945 acts",
    unitLabel: "Conversions",
  },
  {
    id: "cr-pct",
    group: "ACQUISITION EFFICIENCY & CONVERSIONS",
    filterKey: "cr",
    label: "Conversion Rate (CR %)",
    higherIsBetter: true,
    getRaw: (a) => a.cr,
    format: (v) => `${v.toFixed(2)}%`,
    varianceLabel: () => "2.80% blended baseline",
    cohortAvgLabel: "2.80%",
    unitLabel: "CR %",
  },
  {
    id: "repeat-eval",
    group: "ACQUISITION EFFICIENCY & CONVERSIONS",
    filterKey: "cr",
    label: "Repeat Evaluation Purchase %",
    higherIsBetter: true,
    getRaw: (a) => a.repeatPurchasePct,
    format: (v) => `${v.toFixed(1)}%`,
    varianceLabel: (peers) => {
      const vals = peers.map((p) => p.repeatPurchasePct);
      return `+${(Math.max(...vals) - Math.min(...vals)).toFixed(1)}% cohort spread`;
    },
    cohortAvgLabel: "28.2%",
    unitLabel: "Repeat %",
  },
  {
    id: "gross-revenue",
    group: "FINANCIAL PERFORMANCE & NET MONETIZATION",
    filterKey: "revenue",
    label: "Gross Challenge Revenue",
    higherIsBetter: true,
    getRaw: (a, m) => a.revenue * m,
    format: (v) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    varianceLabel: (peers, m) =>
      `$${peers.reduce((s, p) => s + p.revenue * m, 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Total`,
    cohortAvgLabel: "$141,500",
    unitLabel: "USD",
  },
  {
    id: "aov",
    group: "FINANCIAL PERFORMANCE & NET MONETIZATION",
    filterKey: "revenue",
    label: "Average Order Value (AOV)",
    higherIsBetter: true,
    getRaw: (a) => a.aov,
    format: (v) => `$${v.toFixed(2)}`,
    varianceLabel: (peers) => {
      const vals = peers.map((p) => p.aov);
      return `+$${(Math.max(...vals) - Math.min(...vals)).toFixed(2)} range`;
    },
    cohortAvgLabel: "$148.90",
    unitLabel: "USD",
  },
  {
    id: "commission-paid",
    group: "FINANCIAL PERFORMANCE & NET MONETIZATION",
    filterKey: "commission",
    label: "Paid Commission Disbursed",
    higherIsBetter: false,
    getRaw: (a, m) => a.commission * m,
    format: (v) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    varianceLabel: (peers, m) =>
      `$${peers.reduce((s, p) => s + p.commission * m, 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Total`,
    cohortAvgLabel: "$21,400",
    unitLabel: "USD",
  },
  {
    id: "eff-comm-rate",
    group: "FINANCIAL PERFORMANCE & NET MONETIZATION",
    filterKey: "commission",
    label: "Effective Commission Rate",
    higherIsBetter: false,
    getRaw: (a) => a.effectiveCommRate,
    format: (v) => `${v.toFixed(1)}%`,
    varianceLabel: (peers) => {
      const vals = peers.map((p) => p.effectiveCommRate);
      return `${(Math.max(...vals) - Math.min(...vals)).toFixed(1)}% spread delta`;
    },
    cohortAvgLabel: "14.2%",
    unitLabel: "%",
  },
  {
    id: "net-margin",
    group: "FINANCIAL PERFORMANCE & NET MONETIZATION",
    filterKey: "revenue",
    label: "Firm Net Contribution Margin",
    higherIsBetter: true,
    getRaw: (a, m) => (a.revenue - a.commission) * m,
    format: (v) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    varianceLabel: (peers, m) =>
      `$${peers.reduce((s, p) => s + (p.revenue - p.commission) * m, 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Net`,
    cohortAvgLabel: "$120,100",
    unitLabel: "USD",
  },
  {
    id: "net-roi",
    group: "FINANCIAL PERFORMANCE & NET MONETIZATION",
    filterKey: "roi",
    label: "Marketing ROI Multiple",
    higherIsBetter: true,
    getRaw: (a) => a.roi,
    format: (v) => `${v.toFixed(2)}x`,
    varianceLabel: (peers) => {
      const avg = peers.reduce((s, p) => s + p.roi, 0) / Math.max(1, peers.length);
      return `${avg.toFixed(2)}x Cohort Average`;
    },
    cohortAvgLabel: "6.31x",
    unitLabel: "Multiplier",
  },
];

const DEFAULT_SELECTED_IDS = ["UID-8012", "UID-4419", "UID-9921"];

export function AffiliateComparisonStitchPage() {
  const { navigate } = usePlatform();

  const [selectedIds, setSelectedIds] = React.useState<string[]>(DEFAULT_SELECTED_IDS);
  const [quickSearch, setQuickSearch] = React.useState("");
  const [enabledMetrics, setEnabledMetrics] = React.useState<Record<MetricKey, boolean>>({
    clicks: true,
    uniques: true,
    conversions: true,
    cr: true,
    revenue: true,
    commission: true,
    roi: true,
  });
  const [timeframe, setTimeframe] = React.useState<TimeframeKey>("30d");
  const [attributionModel, setAttributionModel] = React.useState("Blended Dual-Touch (40/40/20)");
  const [chartMetric, setChartMetric] = React.useState<ChartMetricKey>("revenue");
  const [chartGranularity, setChartGranularity] = React.useState<"daily" | "weekly">("daily");

  // Modal (`so0`): Add Affiliate to Comparison
  const [addModalOpen, setAddModalOpen] = React.useState(false);
  const [modalSearch, setModalSearch] = React.useState("");
  const [modalTierFilter, setModalTierFilter] = React.useState<"all" | "platinum" | "gold" | "silver" | "bronze">("all");
  const [modalCandidateId, setModalCandidateId] = React.useState("UID-5102");

  // Drawer (`so1`): Metric Drill-Down
  const [drillMetricId, setDrillMetricId] = React.useState<string | null>(null);

  useEscapeKey(addModalOpen || Boolean(drillMetricId), () => {
    if (addModalOpen) setAddModalOpen(false);
    else if (drillMetricId) setDrillMetricId(null);
  });

  const timeframeMult = timeframe === "7d" ? 0.25 : timeframe === "90d" ? 2.85 : timeframe === "custom" ? 1.5 : 1.0;

  const selectedAffiliates = React.useMemo(
    () =>
      selectedIds
        .map((id) => ALL_AFFILIATES.find((a) => a.id === id))
        .filter((a): a is AffiliatePartner => Boolean(a)),
    [selectedIds]
  );

  const visibleMatrixRows = React.useMemo(
    () => MATRIX_ROWS.filter((row) => enabledMetrics[row.filterKey]),
    [enabledMetrics]
  );

  const availableCandidates = React.useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    return ALL_AFFILIATES.filter((a) => {
      if (selectedIds.includes(a.id)) return false;
      if (modalTierFilter !== "all" && a.tier.toLowerCase() !== modalTierFilter) return false;
      if (q) {
        const hay = `${a.name} ${a.handle} ${a.id} ${a.tier}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedIds, modalTierFilter, modalSearch]);

  const activeCandidate = React.useMemo(
    () =>
      availableCandidates.find((c) => c.id === modalCandidateId) ??
      availableCandidates[0] ??
      ALL_AFFILIATES.find((a) => a.id === modalCandidateId) ??
      ALL_AFFILIATES[3],
    [availableCandidates, modalCandidateId]
  );

  const drillRow = React.useMemo(
    () => MATRIX_ROWS.find((r) => r.id === drillMetricId) ?? null,
    [drillMetricId]
  );

  const handleAddAffiliateById = (partnerId: string) => {
    const partner = ALL_AFFILIATES.find((a) => a.id === partnerId);
    if (!partner) return;
    if (selectedIds.includes(partner.id)) {
      toast({ title: "Already selected", description: `${partner.name} is already in the comparison bench.` });
      return;
    }
    if (selectedIds.length >= 4) {
      setSelectedIds((prev) => [...prev.slice(0, 3), partner.id]);
      toast({
        title: "Replaced slot 4",
        description: `${partner.name} added to 4-way benchmark comparison.`,
      });
    } else {
      setSelectedIds((prev) => [...prev, partner.id]);
      toast({
        title: "Affiliate added to comparison",
        description: `${partner.name} (${partner.handle}) is now plotted across cards, chart, and matrix.`,
      });
    }
    recordAudit({
      action: "Added affiliate to benchmark",
      entity: "affiliate-comparison",
      entityId: partner.id,
      summary: `Added ${partner.name} (${partner.handle}) to A/B cohort comparison`,
    });
    setAddModalOpen(false);
    setQuickSearch("");
  };

  const handleRemoveAffiliate = (partner: AffiliatePartner) => {
    if (selectedIds.length <= 1) {
      toast({
        title: "Minimum 1 partner required",
        description: "Keep at least one affiliate selected in the comparison bench.",
        variant: "destructive",
      });
      return;
    }
    setSelectedIds((prev) => prev.filter((id) => id !== partner.id));
    toast({ title: "Affiliate removed", description: `${partner.name} removed from active comparison.` });
  };

  const handleExportComparisonCsv = () => {
    exportToCsv(
      visibleMatrixRows,
      [
        { key: "category", header: "Category", value: (r) => r.group },
        { key: "metric", header: "Metric", value: (r) => r.label },
        ...selectedAffiliates.map((aff) => ({
          key: aff.id,
          header: `${aff.name} (${aff.handle})`,
          value: (r: MatrixRowDef) => r.format(r.getRaw(aff, timeframeMult)),
        })),
        {
          key: "variance",
          header: "Variance / Cohort",
          value: (r) => r.varianceLabel(selectedAffiliates, timeframeMult),
        },
      ],
      `affiliate-comparison-${timeframe}-${new Date().toISOString().slice(0, 10)}.csv`
    );
    recordAudit({
      action: "Exported affiliate comparison CSV",
      entity: "affiliate-comparison",
      summary: `Exported ${visibleMatrixRows.length} comparison metrics across ${selectedAffiliates.length} affiliates (${timeframe})`,
    });
  };

  const handleShareView = async () => {
    const shareUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/?view=affiliate-comparison&peers=${selectedIds.join(",")}&tf=${timeframe}`;
    try {
      await navigator.clipboard?.writeText(shareUrl);
      toast({ title: "Comparison link copied", description: shareUrl });
    } catch {
      toast({ title: "Comparison URL ready", description: shareUrl });
    }
  };

  const handleScheduleReport = () => {
    recordAudit({
      action: "Scheduled affiliate benchmark report",
      entity: "scheduled-export",
      summary: `Queued recurring affiliate benchmark across ${selectedAffiliates.map((a) => a.handle).join(", ")} (${timeframe})`,
    });
    toast({
      title: "Comparison report scheduled",
      description: `Weekly benchmark digest queued for ${selectedAffiliates.length} affiliates (${attributionModel}).`,
    });
  };

  const totalClicksSum = selectedAffiliates.reduce((s, a) => s + Math.round(a.clicks * timeframeMult), 0);
  const totalUniquesSum = selectedAffiliates.reduce((s, a) => s + Math.round(a.uniques * timeframeMult), 0);
  const totalConvSum = selectedAffiliates.reduce((s, a) => s + Math.round(a.conversions * timeframeMult), 0);
  const avgCr = totalClicksSum > 0 ? (totalConvSum / totalClicksSum) * 100 : 2.8;
  const totalRevSum = selectedAffiliates.reduce((s, a) => s + a.revenue * timeframeMult, 0);
  const totalCommSum = selectedAffiliates.reduce((s, a) => s + a.commission * timeframeMult, 0);
  const avgRoi = totalCommSum > 0 ? totalRevSum / totalCommSum : 6.31;

  const yAxisLabels =
    chartMetric === "revenue"
      ? ["$12,000", "$9,000", "$6,000", "$3,000", "$0"]
      : chartMetric === "conversions"
        ? ["80 conv", "60 conv", "40 conv", "20 conv", "0"]
        : ["2,400", "1,800", "1,200", "600", "0"];

  const groups: MatrixRowDef["group"][] = [
    "TRAFFIC & AUDIENCE INGRESS",
    "ACQUISITION EFFICIENCY & CONVERSIONS",
    "FINANCIAL PERFORMANCE & NET MONETIZATION",
  ];

  const primaryLead = selectedAffiliates[0] ?? ALL_AFFILIATES[0];
  const drillLeadValue = drillRow ? drillRow.format(drillRow.getRaw(primaryLead, timeframeMult)) : "3.12%";

  return (
    <>
      <div className="flex flex-col w-full space-y-6">
        {/* Top Breadcrumb + Telemetry Pills */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <nav className="flex items-center gap-2 text-muted-foreground font-medium tracking-wide">
            <button
              className="hover:text-primary cursor-pointer transition-colors"
              type="button"
              onClick={() => navigate("overview")}
            >
              OPERATIONS CORE
            </button>
            <span className="text-muted-foreground/60 text-[10px]">/</span>
            <button
              className="hover:text-primary cursor-pointer transition-colors"
              type="button"
              onClick={() => navigate("marketing")}
            >
              GROWTH &amp; ECOSYSTEM
            </button>
            <span className="text-muted-foreground/60 text-[10px]">/</span>
            <button
              className="hover:text-primary cursor-pointer transition-colors"
              type="button"
              onClick={() => navigate("affiliates")}
            >
              AFFILIATES
            </button>
            <span className="text-muted-foreground/60 text-[10px]">/</span>
            <span className="text-on-surface font-semibold">AFFILIATE COMPARISON</span>
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container font-mono text-[11px] text-on-surface">
              <span className="h-2 w-2 rounded-full bg-primary animate-pulse"></span>
              <span className="font-bold">ENGINE:</span>
              {selectedAffiliates.length}-WAY ACTIVE
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container font-mono text-[11px] text-muted-foreground">
              <span className="font-semibold text-on-surface">ATTRIBUTION:</span>
              {attributionModel.split(" ")[0].toUpperCase()}
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container font-mono text-[11px] text-muted-foreground">
              <span className="font-semibold text-on-surface">CACHE:</span>
              LIVE (30s)
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container font-mono text-[11px] text-muted-foreground">
              <span className="font-semibold text-on-surface">NODE:</span>
              LDN-01A
            </div>
          </div>
        </div>

        {/* Hero Title & Header Actions */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-2">
          <div>
            <div className="text-[11px] font-bold tracking-widest uppercase text-tertiary font-body">
              PARTNER BENCHMARKING &amp; COHORT SURVEILLANCE
            </div>
            <h1 className="text-3xl font-headline font-bold text-on-surface tracking-tight mt-1">
              Affiliate Performance Comparison
            </h1>
            <p className="text-sm text-muted-foreground mt-1 font-body">
              Side-by-side A/B comparison of up to 4 affiliates across acquisition volume, conversion efficiency, and net ROI.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold shadow-sm transition-all"
              type="button"
              onClick={handleShareView}
            >
              <PortalIcon name="link" className="text-[17px]" />
              <span>Share View</span>
            </button>
            <button
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold shadow-sm transition-all"
              type="button"
              onClick={handleScheduleReport}
            >
              <PortalIcon name="schedule" className="text-[17px]" />
              <span>Schedule Report ↗</span>
            </button>
            <button
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-[#3d694b] text-primary-foreground text-xs font-bold shadow-md transition-all"
              type="button"
              onClick={handleExportComparisonCsv}
            >
              <PortalIcon name="download" className="text-[18px]" />
              <span>Export Comparison CSV ↓</span>
            </button>
          </div>
        </div>

        {/* Selected Affiliates Bench */}
        <div className="bg-surface-container-lowest rounded-xl p-5 shadow-[0_4px_20px_rgba(46,50,48,0.06)]">
          <div className="flex items-center justify-between pb-3.5">
            <div className="flex items-center gap-2">
              <PortalIcon name="tune" className="text-primary text-[20px]" />
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface">
                Selected Affiliates ({selectedAffiliates.length} of 4 Active)
              </span>
              {selectedAffiliates.length < 4 ? (
                <button
                  className="px-2 py-0.5 rounded-full bg-surface-container-high hover:bg-primary hover:text-primary-foreground text-[10px] font-semibold text-muted-foreground transition-colors"
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                >
                  Slot {selectedAffiliates.length + 1} Available (+ Add)
                </button>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-primary/15 text-[10px] font-semibold text-primary">
                  4-Way Bench Full
                </span>
              )}
            </div>
            <button
              className="text-xs text-muted-foreground hover:text-error transition-colors font-semibold flex items-center gap-1"
              type="button"
              onClick={() => {
                setSelectedIds(DEFAULT_SELECTED_IDS);
                toast({ title: "Comparison bench reset", description: "Restored default 3 baseline partners." });
              }}
            >
              <PortalIcon name="restart_alt" className="text-[15px]" />
              <span>Reset Selection</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {selectedAffiliates.map((aff) => (
              <div
                key={aff.id}
                className="p-3.5 rounded-xl bg-surface-container-low flex flex-col justify-between relative overflow-hidden group"
              >
                <div className="absolute top-0 start-0 bottom-0 w-1.5" style={{ backgroundColor: aff.color }}></div>
                <div className="flex items-start justify-between ps-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-8 h-8 rounded-lg text-primary-foreground font-bold flex items-center justify-center text-xs"
                      style={{ backgroundColor: aff.color }}
                    >
                      {aff.initials}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                        <span>{aff.name}</span>
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: aff.color }}></span>
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono">
                        {aff.handle} · {aff.id}
                      </div>
                    </div>
                  </div>
                  <button
                    aria-label={`Remove ${aff.name}`}
                    className="text-muted-foreground hover:text-error transition-colors p-1"
                    title="Remove affiliate"
                    type="button"
                    onClick={() => handleRemoveAffiliate(aff)}
                  >
                    <PortalIcon name="close" className="text-[16px]" />
                  </button>
                </div>
                <div className="flex items-center justify-between ps-2 pt-3 mt-1">
                  <span
                    className="px-2 py-0.5 rounded bg-surface-container-highest font-semibold text-[10px] uppercase tracking-wide"
                    style={{ color: aff.color }}
                  >
                    {aff.tier} Tier
                  </span>
                  <span className="text-[11px] font-mono text-muted-foreground font-medium">{aff.volShare} Vol Share</span>
                </div>
              </div>
            ))}

            {selectedAffiliates.length < 4 && (
              <div className="p-3.5 rounded-xl bg-surface-container-low/60 flex flex-col justify-between hover:bg-surface-container-low transition-colors">
                <div className="relative">
                  <PortalIcon
                    name="add_circle"
                    className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-[16px]"
                  />
                  <input
                    aria-label="Search affiliate to add"
                    className="w-full bg-surface-container-lowest ps-8 pe-14 py-1.5 rounded-lg text-xs text-on-surface placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                    placeholder="Search affiliate, handle, UID..."
                    type="text"
                    value={quickSearch}
                    onChange={(e) => setQuickSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && quickSearch.trim()) {
                        const match = ALL_AFFILIATES.find(
                          (a) =>
                            !selectedIds.includes(a.id) &&
                            (`${a.name} ${a.handle} ${a.id}`.toLowerCase().includes(quickSearch.trim().toLowerCase()))
                        );
                        if (match) handleAddAffiliateById(match.id);
                        else {
                          setModalSearch(quickSearch);
                          setAddModalOpen(true);
                        }
                      }
                    }}
                  />
                  <button
                    className="absolute end-1.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-primary text-primary-foreground text-[10px] font-bold hover:opacity-90"
                    type="button"
                    onClick={() => {
                      setModalSearch(quickSearch);
                      setAddModalOpen(true);
                    }}
                  >
                    Browse
                  </button>
                </div>
                <div className="flex items-center gap-1.5 pt-2 text-[10px] text-muted-foreground">
                  <span className="font-medium">Quick add:</span>
                  <button
                    className="px-1.5 py-0.5 rounded bg-surface-container hover:bg-surface-container-high font-mono text-on-surface"
                    type="button"
                    onClick={() => handleAddAffiliateById("UID-5102")}
                  >
                    @quantdesk
                  </button>
                  <button
                    className="px-1.5 py-0.5 rounded bg-surface-container hover:bg-surface-container-high font-mono text-on-surface"
                    type="button"
                    onClick={() => handleAddAffiliateById("UID-3891")}
                  >
                    @nordicsignals
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Metric Filters & Timeframe Bar */}
        <div className="bg-surface-container-lowest rounded-xl p-4 shadow-[0_4px_20px_rgba(46,50,48,0.06)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider me-1">Metrics:</span>
            {(
              [
                { key: "clicks", label: "Clicks", val: `${(totalClicksSum / 1000).toFixed(1)}k` },
                { key: "uniques", label: "Uniques", val: `${(totalUniquesSum / 1000).toFixed(1)}k` },
                { key: "conversions", label: "Conversions", val: totalConvSum.toLocaleString("en-US") },
                { key: "cr", label: "CR", val: `${avgCr.toFixed(2)}%` },
                { key: "revenue", label: "Revenue", val: `$${(totalRevSum / 1000).toFixed(1)}k` },
                { key: "commission", label: "Commission", val: `$${(totalCommSum / 1000).toFixed(1)}k` },
                { key: "roi", label: "Net ROI", val: `${avgRoi.toFixed(2)}x` },
              ] as const
            ).map((m) => (
              <label
                key={m.key}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-xs font-medium text-on-surface cursor-pointer select-none"
              >
                <input
                  checked={enabledMetrics[m.key]}
                  className="accent-[#4a7c59] rounded"
                  type="checkbox"
                  onChange={(e) => setEnabledMetrics((prev) => ({ ...prev, [m.key]: e.target.checked }))}
                />
                <span>
                  {m.label} <span className="font-mono text-muted-foreground">({m.val})</span>
                </span>
              </label>
            ))}
          </div>

          <div className="flex items-center gap-2.5 shrink-0 self-end lg:self-auto">
            <div className="flex items-center rounded-lg bg-surface-container p-0.5 text-xs font-semibold text-muted-foreground">
              {(
                [
                  { id: "7d", label: "7d" },
                  { id: "30d", label: "30d" },
                  { id: "90d", label: "90d" },
                  { id: "custom", label: "Custom" },
                ] as const
              ).map((tf) => {
                const active = timeframe === tf.id;
                return (
                  <button
                    key={tf.id}
                    className={`px-2.5 py-1 rounded transition-colors flex items-center gap-1 ${
                      active
                        ? "bg-surface-container-lowest text-primary shadow-sm font-bold"
                        : "hover:text-on-surface"
                    }`}
                    type="button"
                    onClick={() => {
                      setTimeframe(tf.id);
                      toast({ title: "Comparison window updated", description: `Recalculated metrics for ${tf.label} horizon.` });
                    }}
                  >
                    <span>{tf.label}</span>
                    {tf.id === "custom" && <PortalIcon name="calendar_today" className="text-[14px]" />}
                  </button>
                );
              })}
            </div>
            <div className="h-4 w-px bg-surface-variant"></div>
            <div className="relative">
              <select
                aria-label="Attribution Model"
                className="appearance-none bg-surface-container ps-3 pe-8 py-1.5 rounded-lg text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                value={attributionModel}
                onChange={(e) => {
                  setAttributionModel(e.target.value);
                  toast({ title: "Attribution model changed", description: e.target.value });
                }}
              >
                <option>Blended Dual-Touch (40/40/20)</option>
                <option>First-Touch (100% Ingress)</option>
                <option>Last-Touch (Checkout Conversion)</option>
                <option>Linear Uniform Distribution</option>
              </select>
              <PortalIcon name="expand_more" className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground text-[16px] pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Comparison Summary Cards */}
        <div
          className={`grid grid-cols-1 gap-5 ${
            selectedAffiliates.length === 4
              ? "md:grid-cols-2 xl:grid-cols-4"
              : selectedAffiliates.length === 2
                ? "md:grid-cols-2"
                : "md:grid-cols-3"
          }`}
        >
          {selectedAffiliates.map((aff) => {
            const revScaled = aff.revenue * timeframeMult;
            const convScaled = Math.round(aff.conversions * timeframeMult);
            const commScaled = aff.commission * timeframeMult;
            const marginScaled = revScaled - commScaled;
            const dailyAvg = revScaled / (timeframe === "7d" ? 7 : timeframe === "90d" ? 90 : 30);
            return (
              <div
                key={aff.id}
                className="bg-surface-container-lowest rounded-xl p-5 shadow-[0_4px_20px_rgba(46,50,48,0.06)] flex flex-col justify-between relative overflow-hidden"
              >
                <div className="absolute top-0 inset-x-0 h-1" style={{ backgroundColor: aff.color }}></div>
                <div>
                  <div className="flex items-center justify-between pb-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-xl text-primary-foreground font-bold flex items-center justify-center text-sm shadow-sm"
                        style={{ backgroundColor: aff.color }}
                      >
                        {aff.initials}
                      </div>
                      <div>
                        <div className="font-bold text-sm text-on-surface">{aff.name}</div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {aff.handle} · {aff.tier}
                        </div>
                      </div>
                    </div>
                    <span
                      className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-surface-container"
                      style={{ color: aff.color }}
                    >
                      {aff.volShare} Vol
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 py-3">
                    <div className="bg-surface-container-low rounded-lg p-2.5">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Gross Revenue</div>
                      <div className="text-lg font-bold font-mono text-on-surface mt-0.5">
                        ${Math.round(revScaled).toLocaleString("en-US")}
                      </div>
                      <div
                        className="text-[10px] font-semibold mt-0.5 flex items-center gap-0.5"
                        style={{ color: aff.color }}
                      >
                        <PortalIcon name="trending_up" className="text-[12px]" />
                        {aff.momDelta}
                      </div>
                    </div>
                    <div className="bg-surface-container-low rounded-lg p-2.5">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Conversions</div>
                      <div className="text-lg font-bold font-mono text-on-surface mt-0.5">
                        {convScaled.toLocaleString("en-US")} <span className="text-xs text-muted-foreground font-normal">acts</span>
                      </div>
                      <div className="text-[10px] text-muted-foreground font-medium mt-0.5">
                        {((convScaled / Math.max(1, totalConvSum)) * 100).toFixed(1)}% share
                      </div>
                    </div>
                    <div className="bg-surface-container-low rounded-lg p-2.5">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                        <span>Conv. Rate</span>
                        {aff.cr >= 3.0 && <span className="text-[10px] text-[#4a7c59] font-bold">★ Top CR</span>}
                      </div>
                      <div className="text-lg font-bold font-mono text-on-surface mt-0.5">{aff.cr.toFixed(2)}%</div>
                      <div className="text-[10px] text-muted-foreground font-medium mt-0.5">
                        {aff.cr >= avgCr ? `+${(aff.cr - avgCr).toFixed(2)}%` : `${(aff.cr - avgCr).toFixed(2)}%`} vs avg
                      </div>
                    </div>
                    <div className="bg-surface-container-low rounded-lg p-2.5">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Commission</div>
                      <div className="text-lg font-bold font-mono text-on-surface mt-0.5">
                        ${Math.round(commScaled).toLocaleString("en-US")}
                      </div>
                      <div className="text-[10px] text-muted-foreground font-medium mt-0.5">
                        Tier rate {aff.effectiveCommRate.toFixed(1)}%
                      </div>
                    </div>
                    <div className="bg-surface-container-low rounded-lg p-2.5">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Blended CPA</div>
                      <div className="text-lg font-bold font-mono text-on-surface mt-0.5">${aff.cpa.toFixed(2)}</div>
                      <div className="text-[10px] text-muted-foreground font-medium mt-0.5">{aff.campaigns} campaigns</div>
                    </div>
                    <div className="bg-surface-container-low rounded-lg p-2.5">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Net ROI Multiplier</div>
                      <div className="text-lg font-bold font-mono mt-0.5" style={{ color: aff.color }}>
                        {aff.roi.toFixed(2)}x
                      </div>
                      <div className="text-[10px] text-muted-foreground font-medium mt-0.5">
                        ${(marginScaled / 1000).toFixed(1)}k margin
                      </div>
                    </div>
                  </div>
                </div>
                <div className="pt-3">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pb-1">
                    <span>{timeframe.toUpperCase()} Revenue Trend</span>
                    <span className="font-mono font-bold" style={{ color: aff.color }}>
                      ${(dailyAvg / 1000).toFixed(1)}k/day avg
                    </span>
                  </div>
                  <div className="h-8 w-full">
                    <svg className="w-full h-full" preserveAspectRatio="none" style={{ color: aff.color }} viewBox="0 0 100 30">
                      <path d={aff.trendPath} fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth={2.5}></path>
                      <path d={`${aff.trendPath} L100 30 L0 30 Z`} fill="currentColor" fillOpacity="0.12"></path>
                    </svg>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Velocity Trajectory Chart */}
        <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_4px_20px_rgba(46,50,48,0.06)] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-headline font-bold text-on-surface">
                {chartGranularity === "daily" ? "Daily" : "Weekly"}{" "}
                {chartMetric === "revenue"
                  ? "Attributed Revenue"
                  : chartMetric === "conversions"
                    ? "Funded Conversion"
                    : "Ingress Click"}{" "}
                Velocity ({timeframe.toUpperCase()})
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Overlaid comparative trajectory across selected attribution cohort nodes ({attributionModel}).
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center rounded-lg bg-surface-container p-0.5 text-xs font-semibold text-muted-foreground">
                {(
                  [
                    { id: "revenue", label: "Revenue ($)" },
                    { id: "conversions", label: "Conversions (#)" },
                    { id: "clicks", label: "Clicks (#)" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    className={`px-2.5 py-1 rounded transition-colors ${
                      chartMetric === tab.id
                        ? "bg-surface-container-lowest text-primary shadow-sm font-bold"
                        : "hover:text-on-surface"
                    }`}
                    type="button"
                    onClick={() => setChartMetric(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center rounded-lg bg-surface-container p-0.5 text-xs font-semibold text-muted-foreground">
                <button
                  className={`px-2 py-1 rounded transition-colors ${
                    chartGranularity === "daily"
                      ? "bg-surface-container-lowest text-primary shadow-sm font-bold"
                      : "hover:text-on-surface"
                  }`}
                  type="button"
                  onClick={() => setChartGranularity("daily")}
                >
                  Daily
                </button>
                <button
                  className={`px-2 py-1 rounded transition-colors ${
                    chartGranularity === "weekly"
                      ? "bg-surface-container-lowest text-primary shadow-sm font-bold"
                      : "hover:text-on-surface"
                  }`}
                  type="button"
                  onClick={() => setChartGranularity("weekly")}
                >
                  Weekly
                </button>
              </div>
            </div>
          </div>

          <div className="relative w-full h-80 bg-surface-container-low/50 rounded-xl p-4 overflow-hidden flex flex-col justify-between">
            <div className="absolute inset-x-6 top-6 bottom-10 flex flex-col justify-between pointer-events-none">
              {yAxisLabels.map((lbl, idx) => (
                <div
                  key={lbl}
                  className={`w-full flex items-center justify-between ${
                    idx < yAxisLabels.length - 1 ? "border-b border-surface-container" : ""
                  }`}
                >
                  <span className="text-[10px] font-mono text-muted-foreground">{lbl}</span>
                  <div className="w-full ms-3 border-t border-dashed border-border/30"></div>
                </div>
              ))}
            </div>

            <svg
              className="absolute inset-x-14 top-6 bottom-10 w-[calc(100%-4.5rem)] h-[calc(100%-4rem)] overflow-visible"
              preserveAspectRatio="none"
              viewBox="0 0 1000 240"
            >
              <defs>
                <linearGradient id="gradLead" x1={0} x2={0} y1={0} y2={1}>
                  <stop offset="0%" stopColor={primaryLead.color} stopOpacity={0.25}></stop>
                  <stop offset="100%" stopColor={primaryLead.color} stopOpacity={0}></stop>
                </linearGradient>
              </defs>
              {selectedAffiliates.map((aff, idx) => {
                const offset = idx * 38;
                const d =
                  chartGranularity === "weekly"
                    ? `M 0,${160 + offset * 0.4} C 200,${135 + offset * 0.4} 400,${105 + offset * 0.5} 650,${65 + offset * 0.5} C 800,${45 + offset * 0.4} 900,${30 + offset * 0.3} 1000,${22 + offset * 0.35}`
                    : `M 0,${175 + offset * 0.35} C 120,${155 + offset * 0.4} 240,${135 + offset * 0.4} 420,${110 + offset * 0.45} C 600,${85 + offset * 0.5} 800,${50 + offset * 0.4} 1000,${24 + offset * 0.45}`;
                return (
                  <React.Fragment key={aff.id}>
                    {idx === 0 && <path d={`${d} L 1000,240 L 0,240 Z`} fill="url(#gradLead)"></path>}
                    <path
                      d={d}
                      fill="none"
                      stroke={aff.color}
                      strokeDasharray={idx === 1 ? "6 4" : undefined}
                      strokeLinecap="round"
                      strokeWidth={idx === 0 ? 3 : 2.5}
                    ></path>
                    <circle
                      cx={733}
                      cy={Math.min(220, 52 + offset * 0.45)}
                      fill={aff.color}
                      r={idx === 0 ? 5 : 4}
                      stroke="#ffffff"
                      strokeWidth={2}
                    ></circle>
                  </React.Fragment>
                );
              })}
              <line stroke="#74796e" strokeDasharray="3 3" strokeWidth={1.5} x1={733} x2={733} y1={0} y2={240}></line>
            </svg>

            <div className="absolute start-[70%] top-8 bg-inverse-surface text-inverse-on-surface p-3 rounded-xl shadow-xl z-20 text-xs w-60 backdrop-blur pointer-events-none transform -translate-x-1/2">
              <div className="flex items-center justify-between pb-1.5 border-b border-surface-variant/20">
                <span className="font-bold font-mono text-[11px] text-[#f5f0e8]">May 22, 2025</span>
                <span className="text-[10px] text-tertiary-fixed font-semibold">
                  {chartGranularity === "daily" ? "Day 22 of 30" : "Week 3 Snapshot"}
                </span>
              </div>
              <div className="space-y-1.5 pt-2">
                {selectedAffiliates.map((aff) => {
                  const valLabel =
                    chartMetric === "revenue"
                      ? `$${Math.round((aff.revenue * timeframeMult) / 24).toLocaleString("en-US")}`
                      : chartMetric === "conversions"
                        ? `${Math.max(1, Math.round((aff.conversions * timeframeMult) / 24))} conv`
                        : `${Math.round((aff.clicks * timeframeMult) / 24).toLocaleString("en-US")}`;
                  return (
                    <div key={aff.id} className="flex items-center justify-between font-mono">
                      <span className="flex items-center gap-1.5 text-surface-dim truncate pe-2">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: aff.color }}></span>
                        {aff.name}
                      </span>
                      <span className="font-bold text-primary-foreground">{valLabel}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="absolute inset-x-14 bottom-3 flex justify-between text-[10px] font-mono text-muted-foreground pointer-events-none">
              <span>May 01</span>
              <span>May 05</span>
              <span>May 10</span>
              <span>May 15</span>
              <span>May 20</span>
              <span className="font-bold text-on-surface">May 22</span>
              <span>May 25</span>
              <span>May 30</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1 border-t border-surface-container">
            <div className="flex flex-wrap items-center gap-6">
              {selectedAffiliates.map((aff) => (
                <div key={aff.id} className="flex items-center gap-2">
                  <span className="w-3.5 h-1 rounded-full" style={{ backgroundColor: aff.color }}></span>
                  <span className="text-xs font-bold text-on-surface">{aff.name}:</span>
                  <span className="text-xs font-mono text-muted-foreground">
                    ${Math.round(aff.revenue * timeframeMult).toLocaleString("en-US")} Total
                  </span>
                  <span
                    className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded"
                    style={{ color: aff.color, backgroundColor: `${aff.color}1A` }}
                  >
                    {aff.momDelta}
                  </span>
                </div>
              ))}
            </div>
            <div className="text-[11px] font-mono text-muted-foreground flex items-center gap-1">
              <PortalIcon name="info" className="text-[15px]" />
              <span>Dual-touch decay: 14d half-life applied</span>
            </div>
          </div>
        </div>

        {/* Head-to-Head Metric Matrix */}
        <div className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.06)] overflow-hidden">
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-surface-container">
            <div>
              <h2 className="text-base font-headline font-bold text-on-surface">Head-to-Head Metric Matrix</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Click any metric row or cell for daily cohort telemetry and ledger audit verification.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="text-[#4a7c59] font-bold">★</span> Leader in Category
              </span>
              <span className="text-muted-foreground/60">•</span>
              <span>Values in USD ($) / Count</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-on-surface text-[11px] uppercase tracking-wider font-semibold">
                  <th className="py-3.5 px-5 min-w-[220px]">Metric Name &amp; Attribution Category</th>
                  {selectedAffiliates.map((aff) => (
                    <th key={aff.id} className="py-3.5 px-4 font-bold" style={{ backgroundColor: `${aff.color}14`, color: aff.color }}>
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: aff.color }}></span>
                        <span>{aff.name}</span>
                      </div>
                    </th>
                  ))}
                  <th className="py-3.5 px-4 text-muted-foreground">Variance / Spread</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {groups.map((grp) => {
                  const groupRows = visibleMatrixRows.filter((r) => r.group === grp);
                  if (groupRows.length === 0) return null;
                  return (
                    <React.Fragment key={grp}>
                      <tr className="bg-surface-container/60">
                        <td
                          className="py-2 px-5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground font-mono"
                          colSpan={selectedAffiliates.length + 2}
                        >
                          {grp}
                        </td>
                      </tr>
                      {groupRows.map((row) => {
                        const values = selectedAffiliates.map((aff) => row.getRaw(aff, timeframeMult));
                        const bestVal = row.higherIsBetter ? Math.max(...values) : Math.min(...values);
                        return (
                          <tr
                            key={row.id}
                            className="hover:bg-surface-container-low/60 transition-colors group cursor-pointer"
                            onClick={() => setDrillMetricId(row.id)}
                          >
                            <td className="py-3 px-5 font-semibold text-on-surface flex items-center justify-between">
                              <span>{row.label}</span>
                              <PortalIcon name="info" className="text-[15px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                            </td>
                            {selectedAffiliates.map((aff, idx) => {
                              const val = values[idx];
                              const isWinner = val === bestVal;
                              return (
                                <td
                                  key={aff.id}
                                  className={`py-3 px-4 font-mono ${isWinner ? "font-bold text-on-surface" : "text-on-surface"}`}
                                  style={isWinner ? { backgroundColor: `${aff.color}0D` } : undefined}
                                >
                                  {row.format(val)}
                                  {isWinner && (
                                    <span className="text-[10px] ms-1.5 font-sans font-bold" style={{ color: aff.color }}>
                                      ★ Winner
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="py-3 px-4 font-mono text-muted-foreground">
                              {row.varianceLabel(selectedAffiliates, timeframeMult)}
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Algorithmic Attribution Insights */}
        <div className="bg-surface-container-lowest rounded-xl p-5 shadow-[0_4px_20px_rgba(46,50,48,0.06)] space-y-4">
          <div className="flex items-center gap-2">
            <PortalIcon name="psychology" className="text-tertiary text-[20px]" />
            <h2 className="text-sm font-headline font-bold text-on-surface uppercase tracking-wide">
              Algorithmic Attribution Insights &amp; Strategic Recommendations
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="p-3.5 rounded-xl bg-surface-container-low flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#b45309]/15 text-[#b45309] flex items-center justify-center shrink-0">
                <PortalIcon name="account_balance_wallet" className="text-[18px]" />
              </div>
              <div>
                <div className="text-xs font-bold text-on-surface">High-Value Whale Acquisition · London Trading Desk</div>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  <span className="font-semibold text-on-surface">London Trading Desk (@londontrades)</span> exhibits an
                  Average Order Value of <span className="font-mono font-bold text-on-surface">$161.74</span> (+10.6% vs
                  cohort average), driven by a 42% preference for $200k Enterprise accounts.
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-surface-container-low flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#4a7c59]/15 text-[#4a7c59] flex items-center justify-center shrink-0">
                <PortalIcon name="speed" className="text-[18px]" />
              </div>
              <div>
                <div className="text-xs font-bold text-on-surface">Conversion Velocity Leader · Alpha Capital Media</div>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  <span className="font-semibold text-on-surface">Alpha Capital Media (@alphacap)</span> leads in gross
                  volume and conversion efficiency (<span className="font-mono font-bold text-[#4a7c59]">3.12%</span> vs
                  2.80% benchmark), delivering 46.2% of inbound challenge signups.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-2 text-[11px] font-mono text-muted-foreground pt-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-primary"></span>
            <span>SEC Rule 17a-4 / MiFID II Compliant Performance Ledger</span>
            <span>•</span>
            <span>Attribution Engine: LDN-01A</span>
            <span>•</span>
            <span>Merkle: 0x9f2a4b88e14d</span>
          </div>
          <div className="flex items-center gap-1.5">
            <PortalIcon name="verified_user" className="text-[13px]" />
            <span>Updated: Just now (14:32:08 UTC)</span>
          </div>
        </div>
      </div>

      {/* Modal: Add Affiliate to Comparison */}
      {addModalOpen && (
        <div
          className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-sm z-50 flex items-center justify-center p-6 overflow-y-auto"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            aria-label="Add Affiliate to Comparison"
            className="relative w-full max-w-[620px] rounded-2xl bg-surface shadow-2xl p-6 sm:p-7 flex flex-col my-auto transition-all animate-in fade-in zoom-in-95 duration-200"
            role="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4">
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-secondary-container text-on-secondary-container text-[10px] font-bold tracking-widest uppercase">
                    PARTNER COHORT SURVEILLANCE // BENCHMARK BENCH
                  </span>
                </div>
                <h2 className="font-headline text-xl sm:text-2xl font-bold tracking-tight text-on-surface pt-1">
                  Add Affiliate to Comparison{" "}
                  <span className="text-muted-foreground text-base font-normal">
                    (Slot {Math.min(4, selectedAffiliates.length + 1)} of 4)
                  </span>
                </h2>
                <p className="text-xs text-muted-foreground leading-relaxed pt-0.5">
                  Select an active institutional partner to compare alongside your active benchmark cohort.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="shrink-0 p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                id="closeModalBtn"
                title="Close modal"
                type="button"
                onClick={() => setAddModalOpen(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="space-y-3 pt-2 pb-4">
              <div className="relative w-full">
                <PortalIcon name="search" className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[18px] text-outline" />
                <input
                  aria-label="Search partners"
                  className="w-full bg-surface-container-low ps-10 pe-4 py-2.5 rounded-xl text-xs text-on-surface placeholder-tsc focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                  id="partnerSearchInput"
                  placeholder="Search partner by brand name, @handle, or UID..."
                  type="text"
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs select-none">
                {(
                  [
                    { key: "all", label: "All Tiers" },
                    { key: "platinum", label: "Platinum" },
                    { key: "gold", label: "Gold" },
                    { key: "silver", label: "Silver" },
                    { key: "bronze", label: "Bronze" },
                  ] as const
                ).map((t) => {
                  const active = modalTierFilter === t.key;
                  return (
                    <button
                      key={t.key}
                      className={`filter-chip px-3 py-1.5 rounded-full text-xs transition-colors shrink-0 ${
                        active
                          ? "font-semibold bg-primary text-primary-foreground shadow-xs"
                          : "font-medium bg-surface-container text-muted-foreground hover:bg-surface-container-high"
                      }`}
                      type="button"
                      onClick={() => setModalTierFilter(t.key)}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pe-1 py-1" id="affiliateRowsList">
              {availableCandidates.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground bg-surface-container-low rounded-xl">
                  All matching affiliates are already in the comparison bench or filtered out.
                </div>
              ) : (
                availableCandidates.map((cand) => {
                  const isSelected = activeCandidate.id === cand.id;
                  return (
                    <div
                      key={cand.id}
                      aria-checked={isSelected}
                      className={`affiliate-row group p-3 rounded-xl transition-colors cursor-pointer flex items-center justify-between gap-3 shadow-xs ${
                        isSelected ? "bg-surface-container ring-1 ring-primary/40" : "bg-surface-container-low hover:bg-surface-container"
                      }`}
                      role="radio"
                      tabIndex={0}
                      onClick={() => setModalCandidateId(cand.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setModalCandidateId(cand.id);
                        }
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          checked={isSelected}
                          className="w-4 h-4 text-primary accent-primary cursor-pointer shrink-0"
                          name="selected_affiliate"
                          readOnly
                          type="radio"
                          value={cand.id}
                        />
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-headline font-bold text-sm text-on-surface truncate">{cand.name}</span>
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider uppercase bg-primary-container text-primary-foreground-container">
                              {cand.tier.toUpperCase()} TIER
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                            <span>{cand.handle}</span>
                            <span>•</span>
                            <span className="font-mono">{cand.id}</span>
                            <span>•</span>
                            <span>{cand.campaigns} Campaigns</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0 text-end">
                        <div>
                          <div className="text-xs font-bold font-headline text-on-surface">
                            ${cand.revenue.toLocaleString("en-US")}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            CR: <span className="font-semibold text-primary">{cand.cr.toFixed(2)}%</span>
                          </div>
                        </div>
                        <PortalIcon
                          name={isSelected ? "check_circle" : "radio_button_unchecked"}
                          className={`text-[18px] ${isSelected ? "text-primary" : "text-outline opacity-30 group-hover:opacity-100"}`}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-4 p-4 rounded-xl bg-surface-container border-s-4 border-tertiary-container shadow-xs" id="quickPreviewCard">
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-tertiary"></span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Projected Line In Matrix: {activeCandidate.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                  <span className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: activeCandidate.color }}></span>
                  <span>{activeCandidate.tier} Tier</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="p-2.5 rounded-lg bg-surface-container-low">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">30-Day Gross Vol</span>
                  <span className="font-headline font-bold text-base text-on-surface" id="previewRev">
                    ${(activeCandidate.revenue / 1000).toFixed(1)}k
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface-container-low">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">Conversion Rate</span>
                  <span className="font-headline font-bold text-base text-primary" id="previewCr">
                    {activeCandidate.cr.toFixed(2)}%
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface-container-low">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">Cohort Net ROI</span>
                  <span className="font-headline font-bold text-base text-tertiary" id="previewRoi">
                    {activeCandidate.roi.toFixed(2)}x
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-3 flex items-center justify-between gap-3">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                id="cancelModalBtn"
                type="button"
                onClick={() => setAddModalOpen(false)}
              >
                Cancel
              </button>
              <button
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 shadow-sm transition-all disabled:opacity-50"
                disabled={availableCandidates.length === 0}
                id="submitAddAffiliate"
                type="button"
                onClick={() => handleAddAffiliateById(activeCandidate.id)}
              >
                <span id="submitBtnText">Add {activeCandidate.name} to Comparison</span>
                <PortalIcon name="arrow_forward" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drawer: Metric Drill-Down */}
      {drillRow && (
        <>
          <div
            className="fixed inset-0 bg-[#2e3230]/40 backdrop-blur-xs z-50 transition-opacity"
            id="drawer-backdrop"
            onClick={() => setDrillMetricId(null)}
          ></div>
          <aside
            aria-labelledby="drawer-title"
            aria-modal="true"
            className="fixed top-0 end-0 h-full w-full max-w-[660px] bg-surface z-50 shadow-[0_4px_30px_rgba(46,50,48,0.18)] flex flex-col justify-between transition-transform duration-300 ease-out transform translate-x-0"
            id="slideover-drawer"
            role="dialog"
          >
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-7 py-5 bg-surface-container-low shrink-0 flex items-start justify-between">
                <div className="space-y-1.5 pe-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-mono font-bold tracking-widest uppercase text-muted-foreground">
                      AFFILIATE BENCHMARK // GRANULAR DRILL-DOWN
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                      {primaryLead.name.toUpperCase()} × {drillRow.unitLabel.toUpperCase()}
                    </span>
                  </div>
                  <h2 className="font-headline text-xl font-bold tracking-tight text-on-surface" id="drawer-title">
                    Metric Drill-Down — {drillRow.label}
                  </h2>
                  <p className="text-xs text-muted-foreground font-medium">
                    {primaryLead.name} (<span className="font-mono text-on-surface">{primaryLead.handle}</span> ·{" "}
                    <span className="text-tertiary font-semibold">{primaryLead.tier} Tier</span>) vs Cohort Baseline ({timeframe.toUpperCase()})
                  </p>
                </div>
                <button
                  aria-label="Close Inspection Drawer"
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container-highest transition-colors cursor-pointer"
                  type="button"
                  onClick={() => setDrillMetricId(null)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-7 py-6 space-y-6">
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-surface-container-lowest p-3.5 rounded-xl shadow-[0_1px_6px_rgba(46,50,48,0.04)] flex flex-col justify-between">
                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Primary Benchmark</span>
                    <div className="flex items-baseline gap-1.5 my-1.5">
                      <span className="font-headline text-2xl font-bold text-primary">{drillLeadValue}</span>
                    </div>
                    <span className="text-[10px] text-on-surface-variant font-medium">{primaryLead.name}</span>
                  </div>
                  <div className="bg-surface-container-lowest p-3.5 rounded-xl shadow-[0_1px_6px_rgba(46,50,48,0.04)] flex flex-col justify-between">
                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Cohort Baseline</span>
                    <div className="flex items-baseline gap-1.5 my-1.5">
                      <span className="font-headline text-2xl font-bold text-on-surface">{drillRow.cohortAvgLabel}</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground font-medium">14 active peers blended</span>
                  </div>
                  <div className="bg-surface-container-lowest p-3.5 rounded-xl shadow-[0_1px_6px_rgba(46,50,48,0.04)] flex flex-col justify-between">
                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Peers Compared</span>
                    <div className="flex items-baseline gap-1.5 my-1.5">
                      <span className="font-headline text-lg font-bold text-primary">{selectedAffiliates.length} Active</span>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-tertiary">
                      <PortalIcon name="military_tech" className="text-[14px]" />
                      <span>{attributionModel.split(" ")[0]}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <PortalIcon name="query_stats" className="text-primary text-[18px]" />
                      <h3 className="font-headline font-bold text-sm text-on-surface">
                        Partner Breakdown for {drillRow.label}
                      </h3>
                    </div>
                    <span className="text-[10px] font-mono text-muted-foreground uppercase">UTC Timestamped</span>
                  </div>
                  <div className="bg-surface-container-lowest rounded-xl overflow-hidden shadow-[0_1px_6px_rgba(46,50,48,0.04)]">
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs">
                        <thead>
                          <tr className="bg-surface-container-low text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                            <th className="py-2.5 px-3 font-semibold">Partner</th>
                            <th className="py-2.5 px-2 font-semibold text-end">Clicks</th>
                            <th className="py-2.5 px-2 font-semibold text-end">Conv</th>
                            <th className="py-2.5 px-3 font-semibold text-end">{drillRow.unitLabel}</th>
                            <th className="py-2.5 px-3 font-semibold text-end">Net Margin</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-container-low text-[11px] font-mono">
                          {selectedAffiliates.map((aff) => (
                            <tr key={aff.id} className="hover:bg-surface-container transition-colors">
                              <td className="py-2.5 px-3 font-sans font-semibold text-on-surface">{aff.name}</td>
                              <td className="py-2.5 px-2 text-end text-muted-foreground">
                                {Math.round(aff.clicks * timeframeMult).toLocaleString()}
                              </td>
                              <td className="py-2.5 px-2 text-end font-bold text-on-surface">
                                {Math.round(aff.conversions * timeframeMult).toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-end font-bold text-primary">
                                {drillRow.format(drillRow.getRaw(aff, timeframeMult))}
                              </td>
                              <td className="py-2.5 px-3 text-end font-semibold text-on-surface">
                                ${Math.round((aff.revenue - aff.commission) * timeframeMult).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-5 bg-surface-container-low shrink-0 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  className="h-10 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface hover:bg-surface-container-high transition-colors text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  type="button"
                  onClick={() => {
                    exportToCsv(
                      selectedAffiliates,
                      [
                        { key: "name", header: "Affiliate", value: (a) => a.name },
                        { key: "handle", header: "Handle", value: (a) => a.handle },
                        { key: "metric", header: drillRow.label, value: (a) => drillRow.format(drillRow.getRaw(a, timeframeMult)) },
                        { key: "revenue", header: "Revenue", value: (a) => Math.round(a.revenue * timeframeMult) },
                        { key: "roi", header: "ROI", value: (a) => `${a.roi.toFixed(2)}x` },
                      ],
                      `drilldown-${drillRow.id}-${timeframe}.csv`
                    );
                    recordAudit({
                      action: "Exported metric drill-down CSV",
                      entity: "affiliate-comparison",
                      entityId: drillRow.id,
                      summary: `Exported ${drillRow.label} breakdown for ${selectedAffiliates.length} affiliates`,
                    });
                  }}
                >
                  <PortalIcon name="download" className="text-[16px] text-muted-foreground" />
                  <span>Export Metric CSV</span>
                </button>
                <button
                  className="h-10 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface hover:bg-surface-container-high transition-colors text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  type="button"
                  onClick={() => {
                    recordAudit({
                      action: "Scheduled metric deep-dive",
                      entity: "scheduled-export",
                      entityId: drillRow.id,
                      summary: `Scheduled automated cohort deep-dive on ${drillRow.label}`,
                    });
                    toast({
                      title: "Deep-dive scheduled",
                      description: `Automated ${drillRow.label} cohort report queued for Monday 00:00 UTC.`,
                    });
                  }}
                >
                  <PortalIcon name="event_repeat" className="text-[16px] text-muted-foreground" />
                  <span>Schedule Deep-Dive</span>
                </button>
              </div>
              <button
                className="h-10 px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
                type="button"
                onClick={() => setDrillMetricId(null)}
              >
                <PortalIcon name="done" className="text-[16px]" />
                <span>Close Drawer</span>
              </button>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
